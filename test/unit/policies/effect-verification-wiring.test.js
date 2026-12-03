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

test('the chain record carries the DIFFERENCE, not just the verdict', async () => {
  // Part 3 of the ADR-084 pattern is "report the difference - not 'did
  // it change' but 'what changed, and in which direction'". A
  // four-value enum cannot tell a reader whether the count grew or the
  // magnitude grew or a type appeared.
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
  assert.ok(record, 'the verification must be recorded');
  assert.ok(record.action.parameters.delta,
    'the record must carry the delta');
  assert.ok(record.action.parameters.direction,
    'the record must carry the direction');
  assert.strictEqual(record.action.parameters.delta.magnitude, 1,
    'the delta must report the magnitude that changed');
  assert.strictEqual(record.action.parameters.direction, 'unexpected',
    'the direction must say the change was unexpected');
});

test('the chain record reports the CALL outcome, not a constant', async () => {
  // outcome.success is read as a fact about the CALL by the CEF and
  // CSV exports. A tool that reports failure by RETURNING
  // { success: false } - the normal case - must not export as Info.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ success: false, error: 'target refused' })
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
  assert.strictEqual(record.outcome.success, false,
    'the record must not assert the call succeeded when it did not');
  assert.match(record.outcome.errorMessage, /target refused/,
    'the record must carry the call error');
});

test('the chain records the proxy own NO_EXECUTOR_CONFIGURED as a failure', async () => {
  // The proxy's own defaultExecutor returns
  // { error: 'NO_EXECUTOR_CONFIGURED', toolId } - the tool did not run
  // AT ALL. The chain must not record that as a success.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ error: 'NO_EXECUTOR_CONFIGURED', toolId: 'write_report' })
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
  assert.ok(record, 'the verification must be recorded');
  assert.strictEqual(record.outcome.success, false,
    'a call that never ran must not be recorded as a success');
  assert.match(record.outcome.errorMessage, /NO_EXECUTOR_CONFIGURED/);
});

test('the chain records the coordinator own ok:false convention as a failure', async () => {
  // src/coordinator/http-server.js returns
  // { ok: false, error: { type, message } } on failure.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ ok: false, error: { type: 'upstream_error', message: 'the model API failed' } })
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
  assert.strictEqual(record.outcome.success, false,
    "the coordinator's own failure convention must be detected");
  assert.match(record.outcome.errorMessage, /the model API failed/);
});

test('an UNRECOGNISED result shape is unknown, not a success', async () => {
  // The honest answer for a shape this repo does not define. The CEF
  // and CSV exports read outcome.success as a fact about the call, so
  // an unrecognised shape must not be reported as one.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ somethingElse: 42 })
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
  assert.strictEqual(record.outcome.outcome, 'unknown',
    'an unrecognised shape must be unknown');
  assert.notStrictEqual(record.outcome.success, true,
    'an unrecognised shape must not assert success');
});

test('the verification is written as its own decision record', async () => {
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ success: true })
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

test('with no observer, no verification is recorded', async () => {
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
  assert.equal(verification, undefined,
    'with nothing to compare, nothing may be claimed');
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
