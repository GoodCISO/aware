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

const {
  MAX_TYPES,
  VERIFIER_VERSION
} = require('../../../src/policies/effect-verifier');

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

/**
 * A pool of names whose DIGESTS sort in a known order.
 *
 * The type set holds DIGESTS of the discriminator values, not the names,
 * so the 64 names that survive the projection are the 64 smallest
 * DIGESTS. A name that sorts late by NAME may sort early by digest, so
 * a fixture that picks names by name order does not get the projection
 * it thinks it gets. This picks them by digest order instead, so the
 * projection of both sides is genuinely identical.
 */
function namesByDigestOrder(count) {
  const names = [];
  for (let i = 0; names.length < count; i += 1) {
    names.push(`kind-${String(i).padStart(5, '0')}`);
  }
  return names.sort((a, b) => {
    const da = discriminatorDigest(a);
    const db = discriminatorDigest(b);
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

/**
 * The digest of a discriminator value, the way `describeType` computes
 * it. Duplicated here deliberately: the test must not reach into the
 * module's internals to build its own fixture.
 */
function discriminatorDigest(value) {
  return require('node:crypto').createHash('sha256')
    .update(`discriminator:${value}`)
    .digest('hex');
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

test('the chain record carries the TRUNCATION flags, so a reader can tell a bounded type set from a changed one', async () => {
  // The card's second half. The flags were computed by the verifier and
  // then dropped on the floor: the record carried `delta` and
  // `direction` and nothing else, so a forensic reader of the chain
  // could not tell "the type set was bounded" from "the type set
  // changed" - which is what the PR's own card claimed the flags were
  // for.
  //
  // The fixture is the same one the verifier's own test uses: the type
  // set is built from the DIGEST order of the discriminator values,
  // because the type set holds digests rather than names, so a name
  // that sorts late by NAME may sort early by digest.
  const ordered = namesByDigestOrder(100);
  const base = ordered.slice(0, MAX_TYPES);
  const extras = ordered.slice(MAX_TYPES);

  const many = [...base, ...extras].map(kind => ({ kind }));
  const few = [];
  for (const kind of base) few.push({ kind });
  while (few.length < many.length) few.push({ kind: base[base.length - 1] });

  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { n += 1; return n === 1 ? many : few; }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record, 'the verification must be recorded');

  assert.ok(record.action.parameters.types_total,
    'the record must carry types_total');
  assert.ok(record.action.parameters.types_truncated,
    'the record must carry types_truncated');

  assert.strictEqual(record.action.parameters.types_total.before, 100,
    'the record must report the before side type count');
  assert.strictEqual(record.action.parameters.types_total.after, MAX_TYPES,
    'the record must report the after side\'s full type count');
  assert.strictEqual(record.action.parameters.types_truncated.before, true,
    'the record must say the before side was truncated');
  assert.strictEqual(record.action.parameters.types_truncated.after, false,
    'the record must say the after side was not truncated');

  // And the verdict must not be UNCHANGED - the whole point of the
  // flags is that the truncation was deciding the verdict.
  assert.notStrictEqual(record.action.target, 'UNCHANGED',
    'a type set that shrank must not be reported as unchanged');
});

test('the chain record carries the DELTA\'s counts and flags, so a bounded name list is checkable', async () => {
  // Card t_ce074410. The delta's type difference is computed over the
  // FULL type sets and the TRUTH is then projected for the record - so
  // the named difference is bounded, and the record must say by how
  // much.
  //
  // A reader who sees three named types and no count cannot tell
  // whether those three are the whole difference or the 64 smallest of
  // a larger one. A bounded name list that does not say it is bounded
  // is a claim the reader cannot check - and this is a TAMPER-EVIDENT
  // CHAIN, where a reader is told a specific structural fact.
  //
  // The fixture is built in DIGEST order, because the type set holds
  // digests of the discriminator values rather than the names.
  const ordered = namesByDigestOrder(300);
  const base = ordered.slice(0, 40);
  // 120 types beyond the base: the difference is larger than the
  // 64-name projection of the difference itself.
  const extras = ordered.slice(40, 160);

  const before = base.map(kind => ({ kind }));
  const after = [...before, ...extras.map(kind => ({ kind }))];

  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  let n = 0;
  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => { n += 1; return n === 1 ? before : after; }
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record, 'the verification must be recorded');

  const delta = record.action.parameters.delta;
  assert.strictEqual(delta.types_added_count, 120,
    'the record must carry the TRUE count of the difference');
  assert.strictEqual(delta.types_added.length, MAX_TYPES,
    'the named difference is still bounded');
  assert.strictEqual(delta.types_added_truncated, true,
    'the record must say the named difference is a projection');
  assert.strictEqual(delta.types_removed_count, 0);
  assert.strictEqual(delta.types_removed_truncated, false);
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

test('the chain records the GENERIC gateway status:error shape as a failure', async () => {
  // { status: 'error', statusCode: 502 } is NOT a shape this repo
  // produces - it is a generic upstream gateway envelope, kept as a
  // defensive guard. It must still be detected as a failure, and it
  // must be COVERED: removing the `rawResult.status === 'error'`
  // clause has to turn this test red (see the ablation in the card).
  //
  // Asserted on the VALUE (outcome.outcome === 'failed', outcome
  // .success === false), not on the presence of a key.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ status: 'error', statusCode: 502 })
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
  assert.strictEqual(record.outcome.outcome, 'failed',
    "the generic gateway shape must be classified as a failure");
  assert.strictEqual(record.outcome.success, false,
    'the record must not assert the call succeeded when it did not');
  assert.match(record.outcome.errorMessage, /status 502/,
    'the record must carry the gateway status code');
});

test('a NEGATIVE CONTROL: a status that is not a failure status is not a failure', async () => {
  // The status guard must key on the failure-status FAMILY, not on the
  // mere presence of a `status` key. Without this, widening the guard
  // to "any status" (or narrowing the classifier wholesale) would
  // still pass the test above.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ status: 'completed', statusCode: 200 })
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
  assert.notStrictEqual(record.outcome.outcome, 'failed',
    "a non-failure status must not be classified as a failure");
  assert.strictEqual(record.outcome.success, false,
    "an unrecognised shape is unknown, and unknown must not assert success");
});

test("the repo's OWN failure-status family is classified as a failure", async () => {
  // This repo's own producers emit `status: 'failed'` (with the text in
  // `errorMessage`) and `status: 'FAIL'` (with the text in `error`).
  // A guard keyed on the single literal 'error' let both through as
  // UNKNOWN. The guard must cover the family.
  //
  // Asserted on the VALUE, not on the presence of a key.
  const shapes = [
    { result: { status: 'failed', exitCode: 1, errorMessage: 'the trainer job died' },
      expectedMessage: /the trainer job died/ },
    { result: { status: 'FAIL', error: 'heuristic evaluation threw' },
      expectedMessage: /heuristic evaluation threw/ },
    { result: { status: 'Failed', errorMessage: 'capitalised failure status' },
      expectedMessage: /capitalised failure status/ }
  ];

  for (const { result, expectedMessage } of shapes) {
    const { proxy, auditLogger } = buildProxy({
      toolRegistry: registryWith('write_report'),
      toolExecutor: async () => result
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
    assert.strictEqual(record.outcome.outcome, 'failed',
      `status ${JSON.stringify(result.status)} must be classified as a failure`);
    assert.strictEqual(record.outcome.success, false,
      'the record must not assert the call succeeded when it did not');
    assert.match(record.outcome.errorMessage, expectedMessage,
      'the record must carry the failure text');
  }
});

test('a NEGATIVE CONTROL: a statusCode alone is not a failure marker', async () => {
  // Widening the guard to "any statusCode >= 400" was measured to leave
  // this suite green before the family guard landed. A statusCode with
  // no failure marker is an unrecognised shape: unknown, not success.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => ({ statusCode: 500 })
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
  assert.notStrictEqual(record.outcome.outcome, 'failed',
    'a statusCode with no failure marker must not be classified as a failure');
  assert.strictEqual(record.outcome.success, false,
    'an unrecognised shape is unknown, and unknown must not assert success');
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

// ============================================================================
// (7) The VERSION reaches the chain record
// ============================================================================

test('the chain record carries the verifier VERSION, so a reader can tell which meaning a digest has', async () => {
  // The version is stamped into `context.policyVersion` so that a digest
  // is READABLE: a reader comparing two records must be able to see
  // whether they are comparing across a meaning boundary. But the stamp
  // only works if the constant actually REACHES the record - and for a
  // long time nothing tested that. The proxy read
  // `effectVerification.verifier_version`, and the wiring test suite
  // would have stayed green if that line had been hardcoded to any
  // literal, because no test in this file mentioned `policyVersion` at
  // all.
  //
  // This is the test that closes that gap. It asserts the value the
  // record carries is the SAME OBJECT the module exports, and that it
  // is a version that is not `1.0.0` - the version that meant two
  // different things before the boundary was made explicit.
  const { proxy, auditLogger } = buildProxy({
    toolRegistry: registryWith('write_report'),
    toolExecutor: async () => 'ok'
  });

  await proxy.observeAndForward('write_report', {}, {
    agentId: 'agent-1',
    sessionId: 'sess-1',
    role: 'worker',
    observeState: async () => [{ volume: 3 }]
  });

  const record = auditLogger.decisions.find(
    d => d.action && d.action.type === 'effect_verification'
  );
  assert.ok(record, 'the verification must be recorded');
  assert.ok(record.context, 'the record must carry a context');
  assert.strictEqual(record.context.policyId, 'effect-verifier',
    'the record must name the verifier as the policy');

  // The version that REACHES the record is the module's own constant -
  // not a literal repeated here, which would drift the moment the
  // version moves.
  assert.strictEqual(record.context.policyVersion, VERIFIER_VERSION,
    'the record must carry the verifier\'s own version');

  // And it must not be the version whose meaning was ambiguous. The
  // literal is asserted, not "it is a string": `1.0.0` is the exact
  // label that two different meanings shipped under, so a record
  // carrying it is a record nobody can interpret.
  assert.notStrictEqual(record.context.policyVersion, '1.0.0',
    'the record must not carry the ambiguous 1.0.0 label');
});
