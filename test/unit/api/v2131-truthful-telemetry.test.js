// test/unit/api/v2131-truthful-telemetry.test.js
// v2.13.1: framework-split measured trust, explicit unattributed bucket,
// freshness labels, and the framework-agnostic audit/alert producer.
process.env.SECRET_KEY = process.env.SECRET_KEY || 'test-secret-key-at-least-32-chars-long!!';

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  measuredTrustFor, unattributedBucket, trustSummary, isUnattributedId,
} = require('../../../src/api/services/observations');

const SUMMARY = {
  generatedAt: '2026-12-21T12:17:35Z',
  source: 'sr2am learned_stats (resolved outcomes only)',
  agents: [
    { framework: 'openclaw', agentId: 'coder', success: 1262, failure: 21, other: 0 },
    { framework: 'hermes', agentId: 'coder', success: 386, failure: 34, other: 0 },
    { framework: 'openclaw', agentId: 'pr', success: 13558, failure: 292, other: 0 },
    { framework: 'hermes', agentId: 'unknown-agent', success: 331322, failure: 22359, other: 0 },
    { framework: 'hermes', agentId: 'unknown-legacy', success: 4416, failure: 730, other: 0 },
    { framework: 'openclaw', agentId: 'unknown', success: 0, failure: 456, other: 1 },
  ],
};

test('framework-agnostic: overall beside per-framework counts, no special framework', () => {
  const trust = measuredTrustFor({ name: 'coder', metadata: { profile: 'coder' } }, SUMMARY);
  // Overall aggregates every framework equally.
  assert.equal(trust.observations.success, 1648);
  assert.equal(trust.observations.failure, 55);
  assert.deepEqual(trust.observations.frameworks, ['hermes', 'openclaw']);
  assert.equal(trust.hermesTrust, undefined, 'no framework is special-cased');
  assert.equal(trust.byFramework.hermes.observations.success, 386);
  assert.equal(trust.byFramework.hermes.observations.failure, 34);
  assert.equal(trust.byFramework.hermes.observations.resolved, 420);
  assert.ok(trust.byFramework.hermes.measuredTrustScore < trust.measuredTrustScore);
  assert.equal(trust.byFramework.openclaw.observations.resolved, 1283);
  assert.equal(trust.freshness.generatedAt, SUMMARY.generatedAt);
  assert.equal(trust.freshness.cadence, 'hourly');
});

test('single-framework agent: breakdown shows only that framework', () => {
  const trust = measuredTrustFor({ name: 'pr', metadata: { profile: 'pr' } }, SUMMARY);
  assert.ok(trust.measuredTrustScore > 0.9);
  assert.deepEqual(Object.keys(trust.byFramework), ['openclaw']);
  assert.equal(trust.hermesTrust, undefined);
});

test('test-framework rows never count as trust evidence', () => {
  const summary = {
    generatedAt: SUMMARY.generatedAt,
    agents: [
      { framework: 'hermes', agentId: 'orchestrator', success: 4043, failure: 700, other: 0 },
      { framework: 'test', agentId: 'orchestrator', success: 1, failure: 0, other: 0 },
      { framework: 'hermes-test', agentId: 'orchestrator', success: 5, failure: 0, other: 0 },
    ],
  };
  const trust = measuredTrustFor({ name: 'orchestrator', metadata: {} }, summary);
  assert.equal(trust.observations.resolved, 4743);
  assert.deepEqual(trust.observations.frameworks, ['hermes']);
  // ...but the summary totals still show the test rows for what they are.
  assert.equal(trustSummary(summary).totalsByFramework.test.resolved, 1);
});

test('unattributed bucket is explicit and never assigned', () => {
  assert.ok(isUnattributedId('unknown-agent'));
  assert.ok(isUnattributedId('unknown'));
  assert.ok(!isUnattributedId('coder'));
  const bucket = unattributedBucket(SUMMARY);
  assert.equal(bucket.observations.resolved, 353681 + 5146 + 456);
  assert.equal(bucket.byFramework.hermes.observations.resolved, 353681 + 5146);
  assert.equal(bucket.rows[0].agentId, 'unknown-agent');
  assert.equal(bucket.rows[0].resolved, 353681);
  // Even an agent literally named unknown-agent gets no score assigned.
  const ghost = measuredTrustFor({ name: 'unknown-agent', metadata: {} }, SUMMARY);
  assert.equal(ghost.measuredTrustScore, null);
});

test('trust summary: framework totals and unattributed share', () => {
  const summary = trustSummary(SUMMARY);
  assert.equal(summary.totalsByFramework.hermes.resolved, 420 + 353681 + 5146);
  assert.equal(summary.totalsByFramework.openclaw.resolved, 1283 + 13850 + 456);
  assert.equal(summary.totalResolved,
    summary.totalsByFramework.hermes.resolved
    + summary.totalsByFramework.openclaw.resolved);
  assert.ok(summary.unattributedShare > 0.9);
  assert.equal(summary.freshness.cadence, 'hourly');
});

function makeSr2amFixture(dir) {
  const db = path.join(dir, 'observations.db');
  execFileSync('python3', ['-c', `
import sqlite3
con = sqlite3.connect(${JSON.stringify(db)})
con.execute("CREATE TABLE observations (id INTEGER PRIMARY KEY AUTOINCREMENT, framework TEXT, agent_id TEXT, tool_name TEXT, params_summary TEXT, risk_class TEXT, outcome TEXT, predicted TEXT, confidence REAL, timestamp TEXT, exit_code INT, error_message TEXT)")
rows = [
  ('hermes','coder','terminal','SECRET-PARAMS','read_only','success','plan',0.9,'2026-12-21T10:00:00+00:00',0,None),
  ('hermes','coder','terminal','SECRET-PARAMS','read_only','failure','plan',0.9,'2026-12-21T10:01:00+00:00',1,'SECRET-ERROR'),
]
con.executemany("INSERT INTO observations (framework,agent_id,tool_name,params_summary,risk_class,outcome,predicted,confidence,timestamp,exit_code,error_message) VALUES (?,?,?,?,?,?,?,?,?,?,?)", rows)
con.commit()
`]);
  return db;
}

function runProducer(db, dataDir, auditDir) {
  const stdout = execFileSync('python3', [
    path.join(__dirname, '../../../scripts/produce-audit-alerts.py'),
    '--db', db, '--data-dir', dataDir, '--audit-dir', auditDir,
  ], { encoding: 'utf8' });
  return JSON.parse(stdout);
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
    .map((l) => JSON.parse(l));
}

// Recompute a record hash exactly as decision-logger.js does.
function jsRecordHash(record) {
  const fieldOrder = ['action', 'actor', 'context', 'decisionId', 'outcome',
    'parentDecisionId', 'prevHash', 'timestamp'];
  const ordered = {};
  for (const key of fieldOrder) {
    if (key in record && key !== 'hash') ordered[key] = record[key];
  }
  return crypto.createHash('sha256')
    .update(JSON.stringify(ordered) + record.prevHash, 'utf8').digest('hex');
}

test('producer: no backfill, then real failure/blocked -> audit + alert, deduplicated', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-producer-'));
  const db = makeSr2amFixture(dir);
  const dataDir = path.join(dir, 'data');
  const auditDir = path.join(dataDir, 'audit');
  const auditFile = path.join(auditDir, 'decision-chain.jsonl');
  const alertsFile = path.join(dataDir, 'alerts.jsonl');

  // First run: watermark at max id, one producer-started entry, the
  // pre-existing failure is NOT backfilled as if new.
  const first = runProducer(db, dataDir, auditDir);
  assert.equal(first.firstRun, true);
  assert.equal(first.emittedAlerts, 0);
  let audit = readJsonl(auditFile);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action.type, 'producer-started');
  assert.equal(audit[0].hash, jsRecordHash(audit[0]));

  // New outcomes arrive from multiple frameworks: failure, blocked
  // (mutating), success, pending, unattributed failure, an OpenClaw
  // failure (framework-agnostic: included) and a test-framework
  // failure (excluded).
  execFileSync('python3', ['-c', `
import sqlite3
con = sqlite3.connect(${JSON.stringify(db)})
rows = [
  ('hermes','coder','terminal','SECRET-PARAMS','read_only','failure','plan',0.8,'2026-12-21T11:00:00+00:00',1,'SECRET-ERROR'),
  ('hermes','pr','execute_code','SECRET-PARAMS','mutating','blocked','react',0.7,'2026-12-21T11:01:00+00:00',None,None),
  ('hermes','coder','terminal','x','read_only','success','plan',0.9,'2026-12-21T11:02:00+00:00',0,None),
  ('hermes','coder','terminal','x','read_only','pending','plan',0.9,'2026-12-21T11:03:00+00:00',None,None),
  ('hermes','unknown-agent','terminal','x','read_only','failure','react',0.6,'2026-12-21T11:04:00+00:00',1,None),
  ('openclaw','coder','terminal','x','read_only','failure','plan',0.9,'2026-12-21T11:05:00+00:00',1,None),
  ('hermes-test','coder','terminal','x','read_only','failure','plan',0.9,'2026-12-21T11:06:00+00:00',1,None),
]
con.executemany("INSERT INTO observations (framework,agent_id,tool_name,params_summary,risk_class,outcome,predicted,confidence,timestamp,exit_code,error_message) VALUES (?,?,?,?,?,?,?,?,?,?,?)", rows)
con.commit()
`]);

  const second = runProducer(db, dataDir, auditDir);
  assert.equal(second.events, 4);
  assert.equal(second.emittedAudit, 4);
  assert.equal(second.emittedAlerts, 4);
  assert.deepEqual(second.frameworksSeen, { hermes: 5, openclaw: 1 });
  audit = readJsonl(auditFile);
  assert.equal(audit.length, 5);
  assert.ok(audit.some((r) => r.actor.framework === 'openclaw'
    && r.action.type === 'tool-outcome'));
  // Hash chain intact under the backend's own recomputation.
  let prev = '0'.repeat(64);
  for (const record of audit) {
    assert.equal(record.prevHash, prev);
    assert.equal(record.hash, jsRecordHash(record));
    prev = record.hash;
  }
  const alerts = readJsonl(alertsFile);
  assert.equal(alerts.length, 4);
  assert.equal(alerts.find((a) => a.source === 'pr').level, 'ERROR');
  assert.ok(alerts.find((a) => a.source === 'unknown-agent').unattributed);
  for (const text of [fs.readFileSync(auditFile, 'utf8'),
    fs.readFileSync(alertsFile, 'utf8')]) {
    assert.ok(!text.includes('SECRET-PARAMS'), 'raw params must not be emitted');
    assert.ok(!text.includes('SECRET-ERROR'), 'error text must not be emitted');
  }

  // Re-run with nothing new: deduplicated, no growth.
  const third = runProducer(db, dataDir, auditDir);
  assert.equal(third.emittedAudit, 0);
  assert.equal(third.emittedAlerts, 0);
  assert.equal(readJsonl(auditFile).length, 5);
  assert.equal(readJsonl(alertsFile).length, 4);

  // State file carries freshness for the API.
  const state = JSON.parse(fs.readFileSync(
    path.join(dataDir, 'audit-producer-state.json'), 'utf8'));
  assert.ok(state.lastRunAt);
  assert.equal(state.frameworkAgnostic, true);
  assert.equal(state.lastObservationId, 9);
});

test('alerts store is file-backed and deduplicates by id', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-alerts-'));
  const file = path.join(dir, 'alerts.jsonl');
  fs.writeFileSync(file, [
    JSON.stringify({ id: 'a1', timestamp: '2026-12-21T11:00:00Z', level: 'WARNING', source: 'coder', message: 'm1', resolved: false }),
    JSON.stringify({ id: 'a1', timestamp: '2026-12-21T11:00:00Z', level: 'WARNING', source: 'coder', message: 'm1', resolved: true }),
    JSON.stringify({ id: 'a2', timestamp: '2026-12-21T12:00:00Z', level: 'ERROR', source: 'pr', message: 'm2', resolved: false }),
    'not json',
  ].join('\n') + '\n');
  process.env.AWARE_ALERTS_FILE = file;
  try {
    delete require.cache[require.resolve('../../../src/api/routes/alerts')];
    const alerts = require('../../../src/api/routes/alerts');
    const all = alerts._allAlerts();
    assert.equal(all.length, 2);
    assert.equal(all[0].id, 'a2'); // newest first
    assert.equal(all.find((a) => a.id === 'a1').resolved, true); // superseding row wins
  } finally {
    delete process.env.AWARE_ALERTS_FILE;
  }
});
