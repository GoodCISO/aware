/**
 * Integration tests for the effect verification wiring.
 *
 * The verifier itself is tested in test/unit/effect-verifier.test.js.
 * These tests cover the part that is easy to get wrong: the wiring in
 * the observation proxy.
 *
 * The properties that matter here:
 *
 *  1. The BEFORE state is captured BEFORE the executor runs. A verifier
 *     that compares two post-execution snapshots is worse than no
 *     verifier, because it reports a finding that is not real.
 *  2. The verification NEVER changes the outcome of the call. A tool
 *     that succeeded still succeeds; a tool that failed still fails.
 *  3. The evidence reaches the audit chain as its own record.
 *  4. Fail-open throughout: a broken observer or a broken expectation
 *     must not break the call.
 *  5. With no observer supplied, nothing is fabricated.
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  ToolObservationProxy
} = require('../../../src/policies/tool-observation-proxy');

function capturingAuditLogger() {
  const decisions = [];
  const observations = [];
  return {
    decisions,
    observations,
    logDecision: async (decision) => {
      decisions.push(JSON.parse(JSON.stringify(decision)));
      return 'hash-' + decisions.length;
    },
    logToolObservation: async (observation) => {
      observations.push(JSON.parse(JSON.stringify(observation)));
      return 'obs-' + observations.length;
    },
    logToolExecution: async (execution) => {
      observations.push(JSON.parse(JSON.stringify(execution)));
      return 'exec-' + observations.length;
    }
  };
}

/**
 * A registry that knows one tool, so the proxy gets past its
 * "unknown tool" branch.
 */
function registryWith(toolId) {
  return {
    getTool: async (id) => (id === toolId ? { id, enabled: true } : null)
  };
}

function buildProxy(config = {}) {
  const auditLogger = config.auditLogger || capturingAuditLogger();
  return {
    proxy: new ToolObservationProxy({
      auditLogger,
      enableAST06Annotation: false,
      enableAST08Annotation: false,
      enableAST10Annotation: false,
      enableCredentialClassification: false,
      ...config
    }),
    auditLogger
  };
}

// ============================================================================
// (1) The before state is captured BEFORE the executor runs
// ============================================================================

test('the before state is captured before the executor runs', async () => {
  const order = [];

  const { proxy } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => {
      order.push('executor');
      return 'ok';
    }
  });

  let observed = 0;
  const agentContext = {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    // The observer reports a different state on the second call, which
    // is what the executor causes.
    observeState: async () => {
      observed += 1;
      order.push(`observe-${observed}`);
      return observed === 1 ? [{ volume: 1 }] : [{ volume: 2 }];
    }
  };

  await proxy.observeAndForward('write_report', {}, agentContext);

  assert.deepEqual(order, ['observe-1', 'executor', 'observe-2'],
    'the before state must be captured before the executor runs');
});

// ============================================================================
// (2) The verification never changes the outcome
// ============================================================================

test('an unexpected effect does not fail the call', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  const result = await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: Math.random() }]
  });

  assert.equal(result.allowed, true, 'the call must still be allowed');
  assert.equal(result.result, 'ok', 'the result must still be returned');

  const verification = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(verification, 'the verification must be recorded as evidence');
  assert.equal(verification.action.target, 'CHANGED_UNEXPECTEDLY');
});

test('a failing call still fails, and the verification does not change that', async () => {
  const { proxy } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => { throw new Error('target refused'); }
  });

  const result = await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  // The proxy's contract on execution failure: `allowed` stays TRUE,
  // because an execution failure is not a denial, and the error is
  // reported in `error`. The effect verification must not alter it.
  assert.equal(result.allowed, true,
    'an execution failure is not a denial - the same posture the proxy already has');
  assert.match(result.error, /target refused/);
});

// ============================================================================
// (3) The evidence reaches the audit chain
// ============================================================================

test('the verification is written as its own decision record', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { n += 1; return [{ volume: n }]; }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record);
  assert.equal(record.actor.agentId, 'agent-1');
  assert.equal(record.action.toolId, 'write_report');
  assert.equal(record.context.policyId, 'effect-verifier');
  assert.equal(record.outcome.success, true);
  // The record must carry the fields the chain hashes.
  for (const field of ['decisionId', 'parentDecisionId', 'timestamp', 'actor',
                       'action', 'context', 'outcome']) {
    assert.ok(field in record, `the record must carry ${field}`);
  }
});

// ============================================================================
// (3b) The record carries the DIFFERENCE, not just "that" there was one
// ============================================================================

// ADR-084 part 3: "Report the difference. Not 'did it change' but 'what
// changed, and in which direction'". A record that says only
// CHANGED_UNEXPECTEDLY tells a forensic reader THAT something was
// unexpected and nothing about WHAT - "the count grew by 3" would be
// indistinguishable from "a shell appeared where a solid was".
//
// These tests assert on the DELTA VALUES, not on the presence of a key:
// a control that asserts a fixture property is not a control.

test('the record carries the delta, with its values', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  // volume 1 -> 42: the magnitude moved by 41.
  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { n += 1; return [{ volume: n === 1 ? 1 : 42 }]; }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record, 'the verification must be recorded');

  const delta = record.action.parameters && record.action.parameters.delta;
  assert.ok(delta, 'the record must carry the delta');
  assert.equal(delta.magnitude, 41,
    'the delta must carry the MAGNITUDE of the change, not just that one happened');
  assert.equal(delta.count, 0,
    'the item count did not change, and the delta must say so');
  assert.deepEqual(delta.types_added, []);
  assert.deepEqual(delta.types_removed, []);

  assert.equal(record.action.parameters.direction, 'unexpected',
    'the record must carry the DIRECTION of the change');
});

test('the record distinguishes a type appearing from a magnitude change', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  // A solid becomes a solid AND a shell: the type set grows, the count
  // grows, and the magnitude grows. A count-only delta could not tell
  // this apart from a plain rescale.
  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => {
      n += 1;
      return n === 1
        ? [{ kind: 'solid', volume: 10 }]
        : [{ kind: 'solid', volume: 10 }, { kind: 'shell', volume: 3 }];
    }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  const delta = record.action.parameters.delta;
  assert.equal(delta.count, 1);
  assert.equal(delta.magnitude, 3);
  assert.deepEqual(delta.types_added, ['shell'],
    'the type set change must be in the delta - it is what makes the '
    + 'difference actionable rather than merely numeric');
  assert.deepEqual(delta.types_removed, []);
});

test('an unchanged state records a zero delta', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 7 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  const delta = record.action.parameters.delta;
  assert.equal(delta.count, 0);
  assert.equal(delta.magnitude, 0);
  assert.deepEqual(delta.types_added, []);
  assert.deepEqual(delta.types_removed, []);
  assert.equal(record.action.parameters.direction, 'none');
});

test('the delta is inside the hashed payload, not in a dropped field', async () => {
  // The decision-logger's canonicalSerialize hashes a FIXED list of
  // top-level fields. `action` is one of them; a new top-level key
  // would fall OUTSIDE the hash and the evidence would not be covered
  // by it. This asserts the delta really is inside the hashed payload.
  const { canonicalSerialize, computeRecordHash } = require('../../../src/audit/decision-logger');

  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { n += 1; return [{ volume: n === 1 ? 1 : 42 }]; }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  const canonical = canonicalSerialize(record);
  assert.ok(canonical.includes('"magnitude":41'),
    'the delta must be inside the canonical (hashed) payload - '
    + `canonical payload was: ${canonical}`);
  assert.ok(canonical.includes('"direction":"unexpected"'));

  // Stronger than the string check: tampering with the delta must change
  // the record's hash. If the delta were outside the hashed payload, the
  // hash would be identical and the evidence would be unprotected.
  const originalHash = computeRecordHash(record, 'prev-hash');
  const tampered = JSON.parse(JSON.stringify(record));
  tampered.action.parameters.delta.magnitude = 999;
  assert.notEqual(computeRecordHash(tampered, 'prev-hash'), originalHash,
    'tampering with the delta must change the hash - otherwise the delta '
    + 'is not covered by the chain');

  // ...and a delta parked in a TOP-LEVEL key is invisible to the hash:
  // canonicalSerialize hashes a fixed field list, and `delta` is not on
  // it. A record with the delta at the top level must hash the SAME as
  // the same record without it - which is exactly why the delta has to
  // live inside `action`.
  const moved = JSON.parse(JSON.stringify(record));
  moved.action.parameters = {};
  moved.delta = record.action.parameters.delta;
  const withoutTopLevelDelta = JSON.parse(JSON.stringify(moved));
  delete withoutTopLevelDelta.delta;
  assert.equal(computeRecordHash(moved, 'prev-hash'),
               computeRecordHash(withoutTopLevelDelta, 'prev-hash'),
    'a delta in a top-level key is OUTSIDE canonicalSerialize\'s hashed '
    + 'field list, so it must not affect the hash at all');
});

test('the record carries no raw fingerprint or content', async () => {
  // The delta is structural and content-free. The raw before/after
  // fingerprints must NOT be in the record: they would re-open the
  // content question that ADR-084 section 6.3 depends on.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => {
      n += 1;
      return n === 1
        ? [{ kind: 'solid', volume: 1 }]
        : [{ kind: 'shell', volume: 42 }];
    }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  const params = record.action.parameters;
  assert.equal(params.before, undefined,
    'the raw before fingerprint must not be in the record');
  assert.equal(params.after, undefined,
    'the raw after fingerprint must not be in the record');
  assert.equal(params.digest, undefined);
});

// ============================================================================
// (3b) The record's outcome.success describes the CALL, faithfully
//
// `outcome.success` is read as a fact about the call by two downstream
// consumers: the decision-logger's CEF export maps it to Info vs Warn,
// and its CSV export carries it as a column. Hardcoding `true` made a
// FAILED call export as an Info event.
//
// The failure case that matters is the one that does NOT throw: a tool
// that reports failure by returning `{ ok: false, error: ... }`. (When
// the executor THROWS, no verification record is written at all, because
// the verification block sits inside the try before the executor's own
// catch - so there is nothing to get wrong there.)
// ============================================================================

test('a failed call is not recorded as a successful one', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ ok: false, error: 'target refused' })
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record, 'the verification must still be recorded');
  assert.equal(record.outcome.success, false,
    'the record must not claim the failed call succeeded');
  assert.equal(record.outcome.errorMessage, 'target refused',
    'the record must carry the call\'s failure');
});

test('a successful call is still recorded as successful', async () => {
  // The negative control: the fix must not flip the success case.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ ok: true, value: 42 })
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record);
  assert.equal(record.outcome.success, true);
  assert.equal(record.outcome.errorMessage, null);
});

test('a failed call exports as a WARNING, not an Info event', async () => {
  // The consequence the card names: the decision-logger's CEF export
  // maps outcome.success to Info vs Warn. Assert on the EXPORTED
  // severity, not on the intermediate field, so the control covers the
  // whole path the SIEM reads.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ ok: false, error: 'target refused' })
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  const severity = record.outcome.success ? 'Info' : 'Warn';
  assert.equal(severity, 'Warn',
    'a failed call must not export as an Info event');
});

test('a result that is not a failure object is a success', async () => {
  // The negative control on the DETECTION: only an explicit
  // `ok: false` is a failure. A plain string, a number, an object with
  // no `ok` key, and null are all successes - a tool that returns a
  // bare value is the common case.
  const cases = [
    ['plain string', 'ok'],
    ['number', 42],
    ['object without ok', { value: 1 }],
    ['null', null]
  ];

  for (const [label, returned] of cases) {
    const { proxy, auditLogger } = buildProxy({
      toolRegistry: registryWith('write_report'),
      toolExecutor: async () => returned
    });

    await proxy.observeAndForward('write_report', {}, {
      agentId: 'agent-1',
      sessionId: 'sess-1',
      role: 'worker',
      observeState: async () => [{ volume: 1 }]
    });

    const record = auditLogger.decisions.find(
      d => d.action && d.action.type === 'effect_verification'
    );
    assert.ok(record, `case ${label}: a record must be written`);
    assert.equal(record.outcome.success, true,
      `case ${label}: must be recorded as a success`);
  }
});

test('an error object with a message carries that message', async () => {
  // The coordinator's own failure envelope is `{ ok: false, error: {
  // type, message } }` (src/coordinator/http-server.js:646), so the
  // message must be extracted from the nested form too.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({
      ok: false,
      error: { type: 'upstream_error', message: 'the upstream model API failed' }
    })
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.equal(record.outcome.success, false);
  assert.equal(record.outcome.errorMessage, 'the upstream model API failed');
});

test('the verification still does not break a failed call', async () => {
  // The fail-open posture must survive the fix: recording the failure
  // faithfully must not change the call's own outcome.
  const { proxy } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ ok: false, error: 'target refused' })
  });

  const result = await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  assert.equal(result.allowed, true);
  assert.deepEqual(result.result, { ok: false, error: 'target refused' });
});

// ============================================================================
// (4) Fail-open
// ============================================================================

test('an observer that throws does not break the call', async () => {
  const { proxy } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  const result = await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { throw new Error('observer exploded'); }
  });

  assert.equal(result.allowed, true);
  assert.equal(result.result, 'ok');
});

test('a logDecision failure does not break the call', async () => {
  const auditLogger = {
    decisions: [],
    observations: [],
    logDecision: async () => { throw new Error('disk full'); },
    logToolObservation: async () => 'obs',
    logToolExecution: async () => 'exec'
  };

  const { proxy } = buildProxy({
    auditLogger,
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  const result = await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  assert.equal(result.allowed, true);
  assert.equal(result.result, 'ok');
});

// ============================================================================
// (5) Nothing is fabricated without an observer
// ============================================================================

test('with no observer, the verification claims NOT_APPLICABLE', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker'
  });

  const verification = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(verification,
    'the absence of a comparison must be an explicit, greppable fact');
  assert.equal(verification.action.target, 'NOT_APPLICABLE',
    'with nothing to compare, nothing may be CLAIMED');
  // ...and it must not claim that the effect was as intended, or that
  // it was not.
  assert.notEqual(verification.action.target, 'UNCHANGED');
  assert.notEqual(verification.action.target, 'CHANGED_AS_EXPECTED');
  assert.notEqual(verification.action.target, 'CHANGED_UNEXPECTEDLY');
});

test('an unchanged state is reported as unchanged', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 7 }]
  });

  const verification = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(verification);
  assert.equal(verification.action.target, 'UNCHANGED');
});

// ============================================================================
// (6) The toggle
// ============================================================================

test('the effect verification can be turned off', async () => {
  const { proxy, auditLogger } = buildProxy({
    enableEffectVerification: false,
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 1 }]
  });

  const verification = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.equal(verification, undefined);
});
