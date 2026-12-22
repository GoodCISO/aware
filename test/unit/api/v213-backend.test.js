// test/unit/api/v213-backend.test.js
// v2.13 backend: measured trust, constraint tiers, assessment controls.
process.env.SECRET_KEY = process.env.SECRET_KEY || 'test-secret-key-at-least-32-chars-long!!';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { wilsonLowerBound, measuredTrustFor } = require('../../../src/api/services/observations');
const constraints = require('../../../src/api/routes/constraints');
const compliance = require('../../../src/api/routes/compliance');

test('wilson lower bound: small samples are not perfect trust', () => {
  assert.equal(wilsonLowerBound(0, 0), null);
  assert.ok(wilsonLowerBound(1, 1) < 0.3);
  assert.ok(wilsonLowerBound(990, 1000) > 0.97);
  assert.ok(wilsonLowerBound(50, 100) < 0.5);
});

test('measured trust aggregates by profile and never assigns unattributed rows', () => {
  const summary = {
    generatedAt: '2026-12-21T00:00:00Z',
    agents: [
      { framework: 'openclaw', agentId: 'coder', success: 90, failure: 10, other: 0 },
      { framework: 'hermes', agentId: 'coder', success: 10, failure: 0, other: 1 },
      { framework: 'hermes', agentId: 'unknown-agent', success: 100000, failure: 0, other: 0 },
    ],
  };
  const trust = measuredTrustFor({ name: 'coder', metadata: { profile: 'coder' } }, summary);
  assert.equal(trust.observations.success, 100);
  assert.equal(trust.observations.failure, 10);
  assert.equal(trust.successRate, 0.9091);
  assert.ok(trust.measuredTrustScore < trust.successRate);
  assert.deepEqual(trust.observations.frameworks.sort(), ['hermes', 'openclaw']);

  const none = measuredTrustFor({ name: 'ghost', metadata: {} }, summary);
  assert.equal(none.measuredTrustScore, null);
  assert.equal(none.basis, 'no-resolved-observations');
});

test('constraint tier derivation: evidence only, T3/T4 never inferred', () => {
  assert.deepEqual(
    constraints.deriveTier({ metadata: {} }, []),
    { level: 'T0', basis: 'audit-only' });
  assert.deepEqual(
    constraints.deriveTier({ metadata: { registered: true } }, []),
    { level: 'T1', basis: 'registered-identity' });
  assert.deepEqual(
    constraints.deriveTier({ metadata: { registered: true } }, [{ enabled: true }]),
    { level: 'T2', basis: 'enabled-policies' });
  assert.deepEqual(
    constraints.deriveTier({ metadata: { constraintLevel: 'T4' } }, []),
    { level: 'T4', basis: 'declared-metadata' });
  // A disabled policy does not guardrail anyone.
  assert.equal(
    constraints.deriveTier({ metadata: { registered: true } }, [{ enabled: false }]).level,
    'T1');
});

test('assessment validation against the catalogue', () => {
  const mapper = {
    getFramework: (id) => (id === 'F1' ? { id: 'F1' } : id === 'ADV' ? { id: 'ADV', binding: 'advisory' } : null),
    getFrameworkControls: () => [{ id: 'C1' }],
  };
  assert.equal(compliance.validateAssessment({}, mapper).error,
    'CONTROL_ID_AND_FRAMEWORK_ID_REQUIRED');
  assert.equal(compliance.validateAssessment(
    { frameworkId: 'NOPE', controlId: 'C1' }, mapper).error, 'FRAMEWORK_NOT_FOUND');
  assert.equal(compliance.validateAssessment(
    { frameworkId: 'ADV', controlId: 'C1' }, mapper).error, 'ADVISORY_FRAMEWORK');
  assert.equal(compliance.validateAssessment(
    { frameworkId: 'F1', controlId: 'NOPE' }, mapper).error, 'CONTROL_NOT_FOUND');
  assert.equal(compliance.validateAssessment(
    { frameworkId: 'F1', controlId: 'C1', status: 'GREAT' }, mapper).error, 'INVALID_STATUS');
  const ok = compliance.validateAssessment(
    { frameworkId: 'F1', controlId: 'C1', status: 'PARTIAL' }, mapper);
  assert.equal(ok.value.status, 'PARTIAL');
});

test('assessment writer gate: admin only', () => {
  const run = (user) => {
    let status = null; let nexted = false;
    compliance.requireAssessmentWriter(
      { user },
      { status: (s) => ({ json: () => { status = s; } }) },
      () => { nexted = true; });
    return { status, nexted };
  };
  assert.deepEqual(run({ role: 'admin' }), { status: null, nexted: true });
  assert.deepEqual(run({ complianceRole: 'compliance-officer' }), { status: null, nexted: true });
  assert.deepEqual(run({ role: 'user' }), { status: 403, nexted: false });
  assert.deepEqual(run(undefined), { status: 403, nexted: false });
});

test('diary producer: aggregates only, no params/prompts emitted', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-diary-'));
  const db = path.join(dir, 'observations.db');
  const out = path.join(dir, 'out');
  // Fixture sr2am store with the real schema columns the producer reads,
  // including a params_summary that must never reach the outputs.
  execFileSync('python3', ['-c', `
import sqlite3
con = sqlite3.connect(${JSON.stringify(db)})
con.execute("CREATE TABLE learned_stats (tenant_id TEXT, framework TEXT, agent_id TEXT, tool_name TEXT, params_hash TEXT, success_count INT, failure_count INT, other_count INT, total_count INT, last_updated INT)")
con.execute("CREATE TABLE observations (id INTEGER PRIMARY KEY AUTOINCREMENT, framework TEXT, agent_id TEXT, tool_name TEXT, params_summary TEXT, risk_class TEXT, outcome TEXT, predicted TEXT, confidence REAL, timestamp TEXT)")
con.execute("CREATE TABLE sessions (session_key TEXT PRIMARY KEY)")
con.execute("INSERT INTO learned_stats VALUES ('t','openclaw','coder','terminal','h',9,1,0,10,1797850737000)")
con.execute("INSERT INTO observations (framework,agent_id,tool_name,params_summary,risk_class,outcome,predicted,confidence,timestamp) VALUES ('openclaw','coder','terminal','SECRET-PARAMS','read_only','success','plan',0.9,'2026-12-21T10:00:00+00:00')")
con.commit()
`]);
  const stdout = execFileSync('python3', [
    path.join(__dirname, '../../../scripts/produce-diary.py'),
    '--db', db, '--out-dir', out, '--recent', '10',
  ], { encoding: 'utf8' });
  assert.equal(JSON.parse(stdout).agents, 1);
  const diary = fs.readFileSync(path.join(out, 'diary.jsonl'), 'utf8');
  const summary = fs.readFileSync(path.join(out, 'observations-summary.json'), 'utf8');
  const history = fs.readFileSync(path.join(out, 'history-summary.json'), 'utf8');
  for (const text of [diary, summary, history]) {
    assert.ok(!text.includes('SECRET-PARAMS'), 'raw params must not be emitted');
  }
  const rows = diary.trim().split('\n').map((l) => JSON.parse(l));
  const aggregate = rows.find((r) => JSON.parse(r.content).action === 'aggregate');
  assert.equal(JSON.parse(aggregate.content).score, 0.1);
  assert.equal(JSON.parse(summary).agents[0].success, 9);
  assert.equal(JSON.parse(history).sources.sr2am.resolvedOutcomes.total, 10);
});
