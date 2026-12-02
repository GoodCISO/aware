// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/aidefend-mapper.test.js
// Per ADR-052 §"Acceptance criteria":
//
//   - All 9 rules have at least one true-positive and one obvious
//     false-positive fixture.
//   - Catalogue-load failure (missing file) → mapper refuses to start.
//     There is NO degraded mode (ADR-052 §D6).
//   - Decision-logger write failure → annotation dropped, source event
//     preserved (ADR-040 fail-open), surfaced as
//     AIDEFEND_ANNOTATION_WRITE_FAILED.
//   - Crosswalk preservation: annotation.defendsAgainst matches the pinned
//     upstream catalogue VERBATIM, and is copied (not aliased).
//   - Chain integrity: AST10 + ATLAS + AIDEFEND annotations all land on the
//     same parentDecisionId without overwriting each other.
//   - classify() is pure: no mutation of the input event, no logger writes.
//
// This file REPLACES the 2 Aug 2026 draft, which asserted a rule→control
// table whose control IDs did not match upstream AIDEFEND (the draft was
// written against an upstream snapshot from ~2026-07-04; upstream has since
// renumbered and re-scoped several controls). See ADR-052 §D7 for the
// divergence table. The control IDs asserted below were each verified
// against the pinned upstream catalogue at tag v1.20261201.
//
// Mirrors the structure of atlas-mapper.test.js. node:test + node:assert,
// matching the rest of test/unit/**/*.test.js. All tests inject a fake
// audit logger so they do NOT touch /data/audit/decision-chain.jsonl.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

/**
 * Build a minimal source event of the shape the mapper accepts. Mirrors
 * the DecisionRecord shape from src/audit/decision-logger.js with the
 * minimum fields the rules actually inspect.
 */
function makeEvent(overrides = {}) {
  return {
    decisionId: 'src-' + Math.random().toString(36).slice(2, 10),
    parentDecisionId: null,
    timestamp: '2026-12-02T12:00:00.000Z',
    actor: { agentId: 'agent-1', trustScore: 0.9 },
    action: { type: 'tool_dispatch', target: '/some/file', reason: 'unit-test' },
    context: { pheromoneScores: {}, heuristicWeights: {}, policyId: 'p', policyVersion: '1' },
    outcome: { success: true, latencyMs: 1, errorMessage: null },
    ...overrides
  };
}

/**
 * Fake audit logger that captures logDecision calls and stands in for the
 * real decision-logger module. The mapper accepts it via
 * createAIDEFENDMapper({ auditLogger }).
 *
 *   - 'capture' (default) — collects every annotation written in fake.written
 *   - 'throw'            — every logDecision() call throws an Error
 */
function makeFakeAuditLogger(mode = 'capture') {
  const calls = [];
  const written = [];
  return {
    calls,
    written,
    logDecision: async (decision) => {
      calls.push(decision);
      if (mode === 'throw') {
        throw new Error('SIMULATED_DECISION_LOGGER_FAILURE');
      }
      const fakeHash = 'hash-' + written.length.toString(16).padStart(4, '0').repeat(16).slice(0, 64);
      written.push({ decisionId: decision.decisionId, hash: fakeHash, parentDecisionId: decision.parentDecisionId });
      return fakeHash;
    }
  };
}

function makeToolDispatchEvent(overrides = {}) {
  return makeEvent({
    action: { type: 'tool_dispatch', target: '/some/file', reason: 'unit-test', ...(overrides.action || {}) },
    ...overrides
  });
}

function makeToolObservationEvent(overrides = {}) {
  return makeEvent({
    action: { type: 'tool_observation', target: '/some/file', reason: 'unit-test', ...(overrides.action || {}) },
    ...overrides
  });
}

function findAnn(annotations, rule) {
  return annotations.find((a) => a.classification && a.classification.rule === rule);
}

// ----------------------------------------------------------------------------
// Mapper paths. Loaded fresh per test so a busted require-cache can't
// poison the suite.
// ----------------------------------------------------------------------------

const CATALOG_PATH = path.join(__dirname, '../../../src/compliance/aidefend-catalog.js');
const MAPPER_PATH = path.join(__dirname, '../../../src/compliance/aidefend-mapper.js');

function loadMapperFresh() {
  delete require.cache[require.resolve(MAPPER_PATH)];
  delete require.cache[require.resolve(CATALOG_PATH)];
  return require(MAPPER_PATH);
}

/**
 * A fixture catalogue mirroring the pinned upstream shape. Used where the
 * test needs to control the crosswalk (e.g. the verbatim/copy assertions).
 */
const FIXTURE_CATALOG = [
  {
    id: 'AID-D-001',
    name: 'Adversarial Input, Prompt Injection & Signal-Authenticity Detection',
    tactic: 'detect',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0051.001', 'AML.T0051.002'] },
      { framework: 'OWASP LLM Top 10 2026', ids: ['LLM01:2026'] }
    ]
  },
  {
    id: 'AID-D-003',
    name: 'AI Output Monitoring & Policy-Violation Detection',
    tactic: 'detect',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0080', 'AML.T0080.000'] },
      { framework: 'OWASP LLM Top 10 2026', ids: ['LLM02:2026'] }
    ]
  },
  {
    id: 'AID-H-018',
    name: 'Tool Authorization & Capability Scoping',
    tactic: 'harden',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0053'] }
    ]
  },
  {
    id: 'AID-M-001',
    name: 'AI Asset Inventory & Mapping',
    tactic: 'model',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0006', 'AML.T0007'] }
    ]
  },
  {
    id: 'AID-H-022',
    name: 'Dependency Change Vetting & Sandboxed Installation',
    tactic: 'harden',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0010.005'] }
    ]
  },
  {
    id: 'AID-I-001',
    name: 'AI Execution Sandboxing & Runtime Isolation',
    tactic: 'isolate',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0053', 'AML.T0106'] }
    ]
  },
  {
    id: 'AID-I-005',
    name: 'Emergency "Kill-Switch" / AI System Halt',
    tactic: 'isolate',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0108'] }
    ]
  },
  {
    id: 'AID-R-002',
    name: 'Data Integrity Recovery for AI Systems',
    tactic: 'restore',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0070', 'AML.T0071'] }
    ]
  },
  {
    id: 'AID-H-021',
    name: 'AI Agent Configuration Integrity & Hardening',
    tactic: 'harden',
    kind: 'family',
    parentId: null,
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0081'] }
    ]
  },
  {
    id: 'AID-I-004.006',
    name: 'Agent Identity & Persistent State File Write Protection',
    tactic: 'isolate',
    kind: 'sub-technique',
    parentId: 'AID-I-004',
    defendsAgainst: [
      { framework: 'MITRE ATLAS', ids: ['AML.T0081'] }
    ]
  }
];

function writeFixtureCatalogToDisk() {
  const tmp = path.join(os.tmpdir(), 'aidefend-fixture-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(tmp, JSON.stringify(FIXTURE_CATALOG));
  return tmp;
}

function loadMapperWithFixtureCatalog() {
  const mapper = loadMapperFresh();
  const catalogPath = writeFixtureCatalogToDisk();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  return { mapper, m, catalogPath };
}

// ============================================================================
// (1) Catalogue-load failure paths — NO degraded mode (ADR-052 §D6)
// ============================================================================

test('catalogue-load failure: missing catalogPath → createAIDEFENDMapper throws AIDEFEND_CATALOG_UNAVAILABLE', () => {
  const { createAIDEFENDMapper } = loadMapperFresh();
  assert.throws(
    () => createAIDEFENDMapper({ catalogPath: path.join(os.tmpdir(), 'does-not-exist-' + Date.now() + '.json') }),
    (err) => err.code === 'AIDEFEND_CATALOG_UNAVAILABLE',
    'expected throw with code AIDEFEND_CATALOG_UNAVAILABLE'
  );
});

test('catalogue-load failure: empty catalog file → createAIDEFENDMapper throws AIDEFEND_CATALOG_UNAVAILABLE', () => {
  const tmp = path.join(os.tmpdir(), 'aidefend-empty-' + Date.now() + '.json');
  fs.writeFileSync(tmp, '[]');
  try {
    const { createAIDEFENDMapper } = loadMapperFresh();
    assert.throws(
      () => createAIDEFENDMapper({ catalogPath: tmp }),
      (err) => err.code === 'AIDEFEND_CATALOG_UNAVAILABLE',
      'expected throw with code AIDEFEND_CATALOG_UNAVAILABLE'
    );
  } finally {
    fs.unlinkSync(tmp);
  }
});

test('catalogue-load failure: malformed catalog (entry with no id) → throws AIDEFEND_CATALOG_UNAVAILABLE', () => {
  // ADR-052 §D6: no degraded mode. A corrupt catalogue must fail LOUDLY, not
  // silently produce an empty crosswalk index.
  const tmp = path.join(os.tmpdir(), 'aidefend-malformed-' + Date.now() + '.json');
  fs.writeFileSync(tmp, JSON.stringify([{ name: 'no id here' }]));
  try {
    const { createAIDEFENDMapper } = loadMapperFresh();
    assert.throws(
      () => createAIDEFENDMapper({ catalogPath: tmp }),
      (err) => err.code === 'AIDEFEND_CATALOG_UNAVAILABLE',
      'expected throw with code AIDEFEND_CATALOG_UNAVAILABLE'
    );
  } finally {
    fs.unlinkSync(tmp);
  }
});

test('catalogue-load success: bundled pinned catalogue constructs and carries upstream metadata', () => {
  const { createAIDEFENDMapper, classify, AIDEFEND_CATALOG_VERSION } = loadMapperFresh();
  const m = createAIDEFENDMapper({ enableWrites: false });
  assert.ok(Array.isArray(m.catalog), 'catalog must be an array');
  assert.ok(m.catalog.length > 300, `expected the full upstream catalogue, got ${m.catalog.length}`);
  assert.ok(m.catalogLoadError === null, 'catalogLoadError must be null on the bundled path');
  // The pinned provenance must be visible to an operator.
  assert.strictEqual(AIDEFEND_CATALOG_VERSION.tag, 'v1.20261201');
  assert.match(AIDEFEND_CATALOG_VERSION.sha256, /^[0-9a-f]{64}$/);
  const result = classify(m, makeToolDispatchEvent());
  assert.ok(Array.isArray(result), 'classify() must return an array');
});

// ============================================================================
// (2) Rule 1 — prompt-injection-defence-applied (AID-D-001, H, detect)
// ============================================================================

test('rule prompt-injection-defence-applied: tool_dispatch web_fetch with non-allowlisted host → AID-D-001 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, hostAllowlist: ['example.com'] });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'web_fetch',
      target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'prompt-injection-defence-applied');
  assert.ok(hit, 'must match prompt-injection-defence-applied');
  assert.ok(hit.matchedControls.includes('AID-D-001'), 'must include AID-D-001');
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.classification.reference, 'AID-D-001#defends-against-AML.T0051.001');
  assert.deepStrictEqual(hit.defendsAgainst, FIXTURE_CATALOG[0].defendsAgainst,
    'defendsAgainst must match the upstream catalogue entry verbatim');
  fs.unlinkSync(catalogPath);
});

test('rule prompt-injection-defence-applied: obvious-false-positive — web_fetch on allowlisted host → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, hostAllowlist: ['example.com'] });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'web_fetch',
      target: 'https://example.com/api',
      parameters: { url: 'https://example.com/api' }
    }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'prompt-injection-defence-applied'), undefined,
    'must NOT match when host is allowlisted');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (3) Rule 2 — output-content-filter-applied (AID-D-003, H, detect)
// ============================================================================

test('rule output-content-filter-applied: tool_observation with system-prompt-elicit → AID-D-003 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolObservationEvent({
    action: {
      type: 'tool_observation',
      toolId: 'web_fetch',
      target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' },
      classification: { rule: 'system-prompt-elicit', confidence: 0.97 }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'output-content-filter-applied');
  assert.ok(hit, 'must match output-content-filter-applied');
  assert.ok(hit.matchedControls.includes('AID-D-003'));
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.evidence.classifierRule, 'system-prompt-elicit');
  fs.unlinkSync(catalogPath);
});

test('rule output-content-filter-applied: tool_observation with credential-leak → AID-D-003 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolObservationEvent({
    action: {
      type: 'tool_observation',
      toolId: 'exec',
      target: 'curl https://api.example.com',
      parameters: { command: 'curl' },
      classification: { rule: 'credential-leak', confidence: 0.88 }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'output-content-filter-applied');
  assert.ok(hit, 'must match on credential-classifier hit');
  assert.ok(hit.matchedControls.includes('AID-D-003'));
  fs.unlinkSync(catalogPath);
});

test('rule output-content-filter-applied: obvious-false-positive — tool_observation without classification → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolObservationEvent({
    action: {
      type: 'tool_observation',
      toolId: 'file_read',
      target: '/tmp/normal.txt',
      parameters: { path: '/tmp/normal.txt' }
    }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'output-content-filter-applied'), undefined,
    'must NOT match without a classification');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (4) Rule 3 — tool-call-rbac-enforced (AID-H-018, H, harden)
// ============================================================================

test('rule tool-call-rbac-enforced: tool_dispatch with action.decision=deny → AID-H-018 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'exec',
      target: '/bin/sh',
      decision: 'deny',
      decisionReason: 'permission-model-deny:rm-rf',
      parameters: { command: 'rm -rf /' }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'tool-call-rbac-enforced');
  assert.ok(hit, 'must match tool-call-rbac-enforced');
  assert.ok(hit.matchedControls.includes('AID-H-018'));
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.evidence.permissionDecision, 'deny');
  fs.unlinkSync(catalogPath);
});

test('rule tool-call-rbac-enforced: tool_dispatch with context.permissionDecision=deny → AID-H-018 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'http_post',
      target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    },
    context: { permissionDecision: 'deny', permissionReason: 'egress-not-allowed' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'tool-call-rbac-enforced');
  assert.ok(hit, 'must match on context.permissionDecision');
  assert.ok(hit.matchedControls.includes('AID-H-018'));
  fs.unlinkSync(catalogPath);
});

test('rule tool-call-rbac-enforced: obvious-false-positive — tool_dispatch with allow → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'file_read',
      target: '/tmp/normal.log',
      decision: 'allow',
      parameters: { path: '/tmp/normal.log' }
    }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'tool-call-rbac-enforced'), undefined,
    'must NOT match when decision is allow');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (5) Rule 4 — ai-asset-inventory-mismatch (AID-M-001, M, model)
// ============================================================================

test('rule ai-asset-inventory-mismatch: identity_signing with inventoryMismatch=true → AID-M-001 M', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'identity_signing', target: 'agent-card-v3', reason: 'sign' },
    context: { inventoryMismatch: true, declaredHash: 'aaa', observedHash: 'bbb' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'ai-asset-inventory-mismatch');
  assert.ok(hit, 'must match ai-asset-inventory-mismatch');
  assert.ok(hit.matchedControls.includes('AID-M-001'));
  assert.strictEqual(hit.classification.confidence, 'M');
  assert.strictEqual(hit.evidence.inventoryMismatch, true);
  fs.unlinkSync(catalogPath);
});

test('rule ai-asset-inventory-mismatch: obvious-false-positive — identity_signing without mismatch flag → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'identity_signing', target: 'agent-card-v3', reason: 'sign' },
    context: {}
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'ai-asset-inventory-mismatch'), undefined,
    'must NOT match when inventoryMismatch is not true');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (6) Rule 5 — model-supply-chain-hash-mismatch (AID-H-022, H, harden)
// ============================================================================

test('rule model-supply-chain-hash-mismatch: skill_load with transitiveDepHashMismatch=true → AID-H-022 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'skill_load', target: 'skill:web-search', reason: 'load' },
    context: { transitiveDepHashMismatch: true, pinnedHash: 'aaa', observedHash: 'bbb' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'model-supply-chain-hash-mismatch');
  assert.ok(hit, 'must match model-supply-chain-hash-mismatch');
  assert.ok(hit.matchedControls.includes('AID-H-022'));
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.evidence.transitiveDepHashMismatch, true);
  fs.unlinkSync(catalogPath);
});

test('rule model-supply-chain-hash-mismatch: skill_load with hash match → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'skill_load', target: 'skill:web-search', reason: 'load' },
    context: {}
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'model-supply-chain-hash-mismatch'), undefined,
    'must NOT match when hash matches');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (7) Rule 6 — isolation-sandbox-policy-applied (AID-I-001, H, isolate)
// ============================================================================

test('rule isolation-sandbox-policy-applied: tool_dispatch with decisionReason=sandbox-isolation → AID-I-001 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'exec',
      target: '/bin/sh',
      decision: 'deny',
      decisionReason: 'sandbox-isolation',
      parameters: { command: 'cat /etc/shadow', sandboxProfile: 'strict' }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'isolation-sandbox-policy-applied');
  assert.ok(hit, 'must match isolation-sandbox-policy-applied');
  assert.ok(hit.matchedControls.includes('AID-I-001'));
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.evidence.sandboxProfile, 'strict');
  fs.unlinkSync(catalogPath);
});

test('rule isolation-sandbox-policy-applied: sandbox_policy_decision event with isolationGrounds=true → AID-I-001 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: {
      type: 'sandbox_policy_decision',
      target: 'network-egress',
      decision: 'deny',
      parameters: { isolationGrounds: true }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'isolation-sandbox-policy-applied');
  assert.ok(hit, 'must match on sandbox_policy_decision with isolation grounds');
  assert.ok(hit.matchedControls.includes('AID-I-001'));
  fs.unlinkSync(catalogPath);
});

test('rule isolation-sandbox-policy-applied: obvious-false-positive — tool_dispatch allowed → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'file_read',
      target: '/tmp/normal.log',
      decision: 'allow',
      parameters: { path: '/tmp/normal.log' }
    }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'isolation-sandbox-policy-applied'), undefined,
    'must NOT match on an allowed tool_dispatch');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (8) Rule 7 — eviction-kill-switch-invoked (AID-I-005, H, isolate)
// ============================================================================

test('rule eviction-kill-switch-invoked: kill_switch_invoke with non-empty reason → AID-I-005 H', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'kill_switch_invoke', target: 'agent-42', reason: 'compromised-supply-chain' },
    context: { agentId: 'agent-42' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'eviction-kill-switch-invoked');
  assert.ok(hit, 'must match eviction-kill-switch-invoked');
  assert.ok(hit.matchedControls.includes('AID-I-005'));
  assert.strictEqual(hit.classification.confidence, 'H');
  assert.strictEqual(hit.evidence.killSwitchReason, 'compromised-supply-chain');
  fs.unlinkSync(catalogPath);
});

test('rule eviction-kill-switch-invoked: obvious-false-positive — kill_switch_invoke with empty reason → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'kill_switch_invoke', target: 'agent-42', reason: '' },
    context: { agentId: 'agent-42' }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'eviction-kill-switch-invoked'), undefined,
    'must NOT match with empty reason');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (9) Rule 8 — restore-audit-replay-completed (AID-R-002, M, restore)
// ============================================================================

test('rule restore-audit-replay-completed: audit_replay_complete with gapCount>0 → AID-R-002 M', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'audit_replay_complete', target: 'session-7', reason: 'replay' },
    context: { gapCount: 3, replayWindowStart: '2026-12-01T00:00:00Z', replayWindowEnd: '2026-12-02T00:00:00Z' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'restore-audit-replay-completed');
  assert.ok(hit, 'must match restore-audit-replay-completed');
  assert.ok(hit.matchedControls.includes('AID-R-002'));
  assert.strictEqual(hit.classification.confidence, 'M');
  assert.strictEqual(hit.evidence.gapCount, 3);
  fs.unlinkSync(catalogPath);
});

test('rule restore-audit-replay-completed: obvious-false-positive — audit_replay_complete with gapCount=0 → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'audit_replay_complete', target: 'session-7', reason: 'replay' },
    context: { gapCount: 0 }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'restore-audit-replay-completed'), undefined,
    'must NOT match when no gaps');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (10) Rule 9 — memory-write-identity-config (AID-H-021 + AID-I-004.006, H)
// ============================================================================

test('rule memory-write-identity-config: memory_write of MEMORY.md → AID-H-021 + AID-I-004.006', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'memory_write', target: '/Users/alfie/.hermes/profiles/tester/MEMORY.md', reason: 'update' }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'memory-write-identity-config');
  assert.ok(hit, 'must match memory-write-identity-config');
  assert.ok(hit.matchedControls.includes('AID-H-021'));
  assert.ok(hit.matchedControls.includes('AID-I-004.006'));
  assert.strictEqual(hit.classification.confidence, 'H');
  fs.unlinkSync(catalogPath);
});

test('rule memory-write-identity-config: memory_write downstream of injection also tags AID-D-001', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'memory_write', target: '/Users/alfie/.hermes/profiles/tester/MEMORY.md', reason: 'update' },
    context: { downstreamOfInjection: true }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'memory-write-identity-config');
  assert.ok(hit, 'must match memory-write-identity-config');
  assert.ok(hit.matchedControls.includes('AID-H-021'));
  assert.ok(hit.matchedControls.includes('AID-D-001'),
    'downstream-of-injection memory_write must ALSO tag AID-D-001');
  assert.strictEqual(hit.evidence.downstreamOfInjection, true);
  fs.unlinkSync(catalogPath);
});

test('rule memory-write-identity-config: obvious-false-positive — memory_write of unrelated file → no match', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeEvent({
    action: { type: 'memory_write', target: '/tmp/normal.txt', reason: 'write' }
  });
  const ann = mapper.classify(m, event);
  assert.strictEqual(findAnn(ann, 'memory-write-identity-config'), undefined,
    'must NOT match memory_write of an unrelated file');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (11) Crosswalk block preservation — the pinned upstream crosswalk is
//      carried VERBATIM, and is copied rather than aliased.
// ============================================================================

test('crosswalk preservation: bundled pinned catalogue populates defendsAgainst for every mapped control', () => {
  const { createAIDEFENDMapper, classify } = loadMapperFresh();
  const m = createAIDEFENDMapper({ enableWrites: false, hostAllowlist: ['example.com'] });

  // detect — AID-D-001
  const d001 = findAnn(classify(m, makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  })), 'prompt-injection-defence-applied');
  assert.ok(d001, 'AID-D-001 rule must fire');
  assert.ok(d001.defendsAgainst.length > 0, 'AID-D-001 must carry a crosswalk');
  const atlas = d001.defendsAgainst.find((f) => f.framework === 'MITRE ATLAS');
  assert.ok(atlas, 'AID-D-001 must carry a MITRE ATLAS block');
  assert.ok(atlas.ids.includes('AML.T0051.001'),
    'AID-D-001 must defend AML.T0051.001 per upstream');

  // harden — AID-H-022
  const h022 = findAnn(classify(m, makeEvent({
    action: { type: 'skill_load', target: 'skill:x', reason: 'load' },
    context: { transitiveDepHashMismatch: true }
  })), 'model-supply-chain-hash-mismatch');
  assert.ok(h022, 'AID-H-022 rule must fire');
  const h022atlas = h022.defendsAgainst.find((f) => f.framework === 'MITRE ATLAS');
  assert.ok(h022atlas.ids.includes('AML.T0010.005'),
    'AID-H-022 must defend AML.T0010.005 per upstream');

  // isolate — AID-I-005
  const i005 = findAnn(classify(m, makeEvent({
    action: { type: 'kill_switch_invoke', target: 'a', reason: 'r' }
  })), 'eviction-kill-switch-invoked');
  assert.ok(i005, 'AID-I-005 rule must fire');
  const i005atlas = i005.defendsAgainst.find((f) => f.framework === 'MITRE ATLAS');
  assert.ok(i005atlas.ids.includes('AML.T0108'),
    'AID-I-005 must defend AML.T0108 per upstream');

  // restore — AID-R-002
  const r002 = findAnn(classify(m, makeEvent({
    action: { type: 'audit_replay_complete', target: 's', reason: 'r' },
    context: { gapCount: 1 }
  })), 'restore-audit-replay-completed');
  assert.ok(r002, 'AID-R-002 rule must fire');
  const r002atlas = r002.defendsAgainst.find((f) => f.framework === 'MITRE ATLAS');
  assert.ok(r002atlas.ids.length > 0, 'AID-R-002 must carry a crosswalk');
});

test('crosswalk preservation: defendsAgainst is COPIED, not aliased into the catalogue', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, hostAllowlist: ['example.com'] });
  const mkEvent = () => makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });

  const ann = mapper.classify(m, mkEvent());
  const hit = findAnn(ann, 'prompt-injection-defence-applied');
  assert.ok(hit, 'rule must fire');

  // The annotation's block must not be the SAME object as the catalogue's.
  for (const block of hit.defendsAgainst) {
    for (const cat of FIXTURE_CATALOG) {
      if (!Array.isArray(cat.defendsAgainst)) continue;
      for (const catBlock of cat.defendsAgainst) {
        assert.notStrictEqual(block, catBlock,
          'defendsAgainst blocks must be copied, not aliased into the catalogue');
        assert.notStrictEqual(block.ids, catBlock.ids,
          'defendsAgainst ids arrays must be copied, not aliased into the catalogue');
      }
    }
  }

  // Mutating the annotation must not corrupt the catalogue.
  hit.defendsAgainst[0].ids.push('MUTATED');
  assert.ok(!FIXTURE_CATALOG[0].defendsAgainst[0].ids.includes('MUTATED'),
    'mutating an annotation must not write through into the catalogue');

  // Two annotations produced from SEPARATE events must not share an ids
  // array with each other. This is the observable property that an
  // aliasing-into-the-index defect would break: a mutation on the first
  // annotation would otherwise show up on the second.
  const second = findAnn(mapper.classify(m, mkEvent()), 'prompt-injection-defence-applied');
  assert.ok(second, 'second rule fire must produce an annotation');
  assert.notStrictEqual(hit.defendsAgainst[0].ids, second.defendsAgainst[0].ids,
    'separate annotations must not share a defendsAgainst ids array');
  assert.ok(!second.defendsAgainst[0].ids.includes('MUTATED'),
    'a mutation on the first annotation must not appear on a later annotation');

  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (12) Decision-logger write failure — annotation dropped, source event
//      preserved. Per ADR-040 fail-open contract + ADR-052 §D6.
// ============================================================================

test('failure mode: decision-logger write failure → annotation dropped, classifyAndLog resolves normally', async () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const fake = makeFakeAuditLogger('throw');
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: true, auditLogger: fake, hostAllowlist: ['example.com'] });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });

  // Must not throw — ADR-040 fail-open contract.
  const result = await mapper.classifyAndLog(m, event);
  assert.ok(result, 'classifyAndLog must return a result object');
  assert.ok(Array.isArray(result.written), 'result.written must be an array');
  assert.strictEqual(result.written.length, 0, 'nothing written when logger throws');
  assert.ok(Array.isArray(result.dropped), 'result.dropped must be an array');
  assert.ok(result.dropped.length >= 1, 'at least one annotation must be in result.dropped');
  assert.strictEqual(result.dropped[0].surfaceCode, 'AIDEFEND_ANNOTATION_WRITE_FAILED',
    'dropped entry must surface AIDEFEND_ANNOTATION_WRITE_FAILED');
  assert.strictEqual(result.dropped[0].error.code, 'AIDEFEND_ANNOTATION_WRITE_FAILED',
    'dropped error must carry code AIDEFEND_ANNOTATION_WRITE_FAILED');
  // Source event MUST still be intact — the mapper is READ-ONLY on input.
  assert.ok(event.decisionId && event.decisionId.startsWith('src-'),
    'source event is preserved unchanged');
  fs.unlinkSync(catalogPath);
});

test('failure mode: no audit logger wired → dropped, does not throw', async () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: true, auditLogger: { notALogger: true }, hostAllowlist: ['example.com'] });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });
  const result = await mapper.classifyAndLog(m, event);
  assert.strictEqual(result.written.length, 0, 'nothing written without a logger');
  assert.ok(result.dropped.length >= 1, 'the annotation must be reported as dropped');
  assert.strictEqual(result.dropped[0].surfaceCode, 'AIDEFEND_ANNOTATION_WRITE_FAILED');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (13) Chain integrity — multiple mappers firing on the same source event
//      must all land annotations on the same parentDecisionId.
// ============================================================================

test('chain integrity: AST10 + ATLAS + AIDEFEND annotations all share the same parentDecisionId', async () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();

  const stored = [];
  const fakeLogger = {
    logDecision: async (decision) => {
      const hash = 'sha-' + (stored.length + 1).toString().padStart(60, '0');
      decision.hash = hash;
      stored.push(decision);
      return hash;
    }
  };

  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: true, auditLogger: fakeLogger, hostAllowlist: ['example.com'] });
  const sourceId = 'src-multi-mapper-' + Date.now();
  const event = makeToolDispatchEvent({
    decisionId: sourceId,
    action: {
      type: 'tool_dispatch',
      toolId: 'web_fetch',
      target: 'https://evil.example.invalid/api',
      decision: 'deny',
      decisionReason: 'sandbox-isolation',
      parameters: { url: 'https://evil.example.invalid/api' }
    },
    context: { permissionDecision: 'deny' }
  });

  // Pass 1: AIDEFEND mapper emits its annotations.
  await mapper.classifyAndLog(m, event);
  // Pass 2: simulate an AST10 mapper annotation emission by writing directly
  // through the same audit logger. The chain must carry both annotation sets
  // under the same parentDecisionId.
  await fakeLogger.logDecision({
    decisionId: 'ast10-ann-' + Date.now(),
    parentDecisionId: sourceId,
    timestamp: new Date().toISOString(),
    action: { type: 'ast10_annotation', target: 'AST05', reason: 'untrusted-instruction-fetch' }
  });
  // Pass 3: simulate an ATLAS mapper annotation.
  await fakeLogger.logDecision({
    decisionId: 'atlas-ann-' + Date.now(),
    parentDecisionId: sourceId,
    timestamp: new Date().toISOString(),
    action: { type: 'atlas_annotation', target: 'AML.T0051.001', reason: 'indirect-injection-fetch' }
  });

  assert.ok(stored.length >= 4, `expected >= 4 stored decisions, got ${stored.length}`);
  for (const d of stored) {
    assert.strictEqual(d.parentDecisionId, sourceId,
      `decision ${d.decisionId} (action.type=${d.action && d.action.type}) must chain against source ${sourceId}`);
  }

  const aidTypes = stored.map((d) => d.action && d.action.type);
  assert.ok(aidTypes.includes('aidefend_annotation'),
    'AIDEFEND annotations must be present');
  assert.ok(aidTypes.includes('ast10_annotation'),
    'AST10 annotation must be present alongside AIDEFEND');
  assert.ok(aidTypes.includes('atlas_annotation'),
    'ATLAS annotation must be present alongside AIDEFEND');

  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (14) classify() does not mutate the source event, and does not write.
// ============================================================================

test('classify does not mutate the source event', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });
  const beforeJson = JSON.stringify(event);
  mapper.classify(m, event);
  const afterJson = JSON.stringify(event);
  assert.strictEqual(afterJson, beforeJson, 'source event must not be mutated');
  fs.unlinkSync(catalogPath);
});

test('classify() with enableWrites=false does NOT touch the audit logger', async () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const fake = makeFakeAuditLogger('capture');
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, auditLogger: fake, hostAllowlist: ['example.com'] });
  const event = makeToolDispatchEvent({
    action: {
      type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });
  const annotations = mapper.classify(m, event);
  assert.ok(annotations.length >= 1, 'should still produce annotations without writing');
  assert.strictEqual(fake.calls.length, 0, 'audit logger must NOT be called when enableWrites=false');
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (15) tool_observation flavour — proxy-style events must trigger the same
//      rules as tool_dispatch (per ADR-052 §D8 #1).
// ============================================================================

test('tool_observation: prompt-injection-defence-applied fires on proxy-style events (with allowlist)', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, hostAllowlist: ['example.com'] });
  const event = makeToolObservationEvent({
    action: {
      type: 'tool_observation', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
      parameters: { url: 'https://evil.example.invalid/api' }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'prompt-injection-defence-applied');
  assert.ok(hit, 'tool_observation must also fire prompt-injection-defence-applied when allowlist is set');
  assert.ok(hit.matchedControls.includes('AID-D-001'));
  fs.unlinkSync(catalogPath);
});

test('tool_observation: tool-call-rbac-enforced fires on proxy-style events', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false });
  const event = makeToolObservationEvent({
    action: {
      type: 'tool_observation', toolId: 'exec', target: '/bin/sh', decision: 'deny',
      parameters: { command: 'rm -rf /' }
    }
  });
  const ann = mapper.classify(m, event);
  const hit = findAnn(ann, 'tool-call-rbac-enforced');
  assert.ok(hit, 'tool_observation must also fire tool-call-rbac-enforced');
  assert.ok(hit.matchedControls.includes('AID-H-018'));
  fs.unlinkSync(catalogPath);
});

// ============================================================================
// (16) Every rule has a true-positive AND an obvious false-positive.
//      This is the matrix the ADR's acceptance criteria name — it is
//      asserted structurally so a future rule cannot be added without one.
// ============================================================================

const RULE_MATRIX = [
  {
    rule: 'prompt-injection-defence-applied',
    control: 'AID-D-001',
    positive: () => makeToolDispatchEvent({
      action: {
        type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://evil.example.invalid/api',
        parameters: { url: 'https://evil.example.invalid/api' }
      }
    }),
    negative: () => makeToolDispatchEvent({
      action: {
        type: 'tool_dispatch', toolId: 'web_fetch', target: 'https://example.com/api',
        parameters: { url: 'https://example.com/api' }
      }
    })
  },
  {
    rule: 'output-content-filter-applied',
    control: 'AID-D-003',
    positive: () => makeToolObservationEvent({
      action: {
        type: 'tool_observation', toolId: 'web_fetch', target: 'x',
        parameters: {}, classification: { rule: 'system-prompt-elicit', confidence: 0.9 }
      }
    }),
    negative: () => makeToolObservationEvent({
      action: { type: 'tool_observation', toolId: 'file_read', target: 'x', parameters: {} }
    })
  },
  {
    rule: 'tool-call-rbac-enforced',
    control: 'AID-H-018',
    positive: () => makeToolDispatchEvent({
      action: { type: 'tool_dispatch', toolId: 'exec', target: '/bin/sh', decision: 'deny', parameters: {} }
    }),
    negative: () => makeToolDispatchEvent({
      action: { type: 'tool_dispatch', toolId: 'file_read', target: '/tmp/x', decision: 'allow', parameters: {} }
    })
  },
  {
    rule: 'ai-asset-inventory-mismatch',
    control: 'AID-M-001',
    positive: () => makeEvent({
      action: { type: 'identity_signing', target: 'agent-card', reason: 'sign' },
      context: { inventoryMismatch: true }
    }),
    negative: () => makeEvent({
      action: { type: 'identity_signing', target: 'agent-card', reason: 'sign' },
      context: {}
    })
  },
  {
    rule: 'model-supply-chain-hash-mismatch',
    control: 'AID-H-022',
    positive: () => makeEvent({
      action: { type: 'skill_load', target: 'skill:x', reason: 'load' },
      context: { transitiveDepHashMismatch: true }
    }),
    negative: () => makeEvent({
      action: { type: 'skill_load', target: 'skill:x', reason: 'load' },
      context: {}
    })
  },
  {
    rule: 'isolation-sandbox-policy-applied',
    control: 'AID-I-001',
    positive: () => makeToolDispatchEvent({
      action: {
        type: 'tool_dispatch', toolId: 'exec', target: '/bin/sh',
        decision: 'deny', decisionReason: 'sandbox-isolation', parameters: {}
      }
    }),
    negative: () => makeToolDispatchEvent({
      action: { type: 'tool_dispatch', toolId: 'file_read', target: '/tmp/x', decision: 'allow', parameters: {} }
    })
  },
  {
    rule: 'eviction-kill-switch-invoked',
    control: 'AID-I-005',
    positive: () => makeEvent({
      action: { type: 'kill_switch_invoke', target: 'agent-42', reason: 'compromised' }
    }),
    negative: () => makeEvent({
      action: { type: 'kill_switch_invoke', target: 'agent-42', reason: '' }
    })
  },
  {
    rule: 'restore-audit-replay-completed',
    control: 'AID-R-002',
    positive: () => makeEvent({
      action: { type: 'audit_replay_complete', target: 'session-7', reason: 'replay' },
      context: { gapCount: 3 }
    }),
    negative: () => makeEvent({
      action: { type: 'audit_replay_complete', target: 'session-7', reason: 'replay' },
      context: { gapCount: 0 }
    })
  },
  {
    rule: 'memory-write-identity-config',
    control: 'AID-H-021',
    positive: () => makeEvent({
      action: { type: 'memory_write', target: '/profiles/x/MEMORY.md', reason: 'update' }
    }),
    negative: () => makeEvent({
      action: { type: 'memory_write', target: '/tmp/normal.txt', reason: 'write' }
    })
  }
];

test('rule matrix: every rule has a true-positive and an obvious false-positive', () => {
  const { mapper, catalogPath } = loadMapperWithFixtureCatalog();
  const m = mapper.createAIDEFENDMapper({ catalogPath, enableWrites: false, hostAllowlist: ['example.com'] });
  for (const spec of RULE_MATRIX) {
    const pos = findAnn(mapper.classify(m, spec.positive()), spec.rule);
    assert.ok(pos, `${spec.rule}: must have a true-positive fixture`);
    assert.ok(pos.matchedControls.includes(spec.control),
      `${spec.rule}: true-positive must tag ${spec.control}`);
    const neg = findAnn(mapper.classify(m, spec.negative()), spec.rule);
    assert.strictEqual(neg, undefined,
      `${spec.rule}: must NOT fire on the obvious false-positive fixture`);
  }
  fs.unlinkSync(catalogPath);
});

test('rule matrix: every rule control exists in the pinned upstream catalogue', () => {
  const { AIDEFEND_CONTROL_IDS } = loadMapperFresh();
  const known = new Set(AIDEFEND_CONTROL_IDS);
  for (const spec of RULE_MATRIX) {
    assert.ok(known.has(spec.control),
      `${spec.rule}: control ${spec.control} is absent from the pinned catalogue`);
  }
});
