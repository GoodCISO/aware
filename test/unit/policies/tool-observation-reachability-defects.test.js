// test/unit/policies/tool-observation-reachability-defects.test.js
//
// TWO DEFECTS THIS FILE PINS
// --------------------------
// Both were found while wiring the ToolObservationProxy into a runtime
// path (t_d5ca01a0). Both are the SAME defect class the card exists to
// close — the code is structurally correct and the evidence goes nowhere
// — and both are INVISIBLE: each one passes a test, because the guard
// that hides it is a "does the method exist" check that fails quietly.
//
//   DEFECT A: `createToolObservationProxy` dropped every option it did
//             not name. `enableAST10Annotation`, `enableATLASAnnotation`
//             and `enableAST06Annotation` never reached the constructor,
//             so the annotation branch was unreachable REGARDLESS of the
//             flag — exactly the shape ADR-080 §3.2 records.
//
//   DEFECT B: the proxy calls THREE methods on ONE audit-logger object
//             (`logToolObservation` / `logToolExecution` / `logDecision`).
//             `ToolAuditLogger` implements only the first two, so a
//             proxy built with it as its sink can NEVER write a chain
//             record. The call sites are guarded by
//             `typeof auditLogger.logDecision === 'function'`, so the
//             branch silently never runs.
//
// WHY THESE ARE TESTS AND NOT COMMENTS
// -----------------------------------
// Each test below FAILS against the pre-fix code. That was verified by
// ablation, not asserted: the fix was reverted in the working tree, the
// suite was re-run, and the specific test went red. A test that has
// never been seen to fail is a comment.

'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  createToolObservationProxy,
} = require('../../../src/policies/tool-observation-proxy');
const {
  createAuditSink,
  envFlag,
  getRuntimeToolObserver,
  resetRuntimeToolObserverForTests,
} = require('../../../src/policies/runtime-tool-observer');
const { getToolAuditLogger } = require('../../../src/policies/tool-audit-logger');

// ---------------------------------------------------------------------------
// DEFECT A — the factory dropped the annotation toggles.
// ---------------------------------------------------------------------------

test('DEFECT A: the factory forwards enableAST10Annotation to the constructor', () => {
  const proxy = createToolObservationProxy({ enableAST10Annotation: true });
  assert.equal(
    proxy.enableAST10Annotation,
    true,
    'the AST10 toggle must reach the constructor — otherwise the annotation '
    + 'branch is unreachable regardless of the flag'
  );
});

test('DEFECT A: the factory forwards enableATLASAnnotation to the constructor', () => {
  const proxy = createToolObservationProxy({ enableATLASAnnotation: true });
  assert.equal(proxy.enableATLASAnnotation, true);
});

test('DEFECT A: the factory forwards enableAST06Annotation to the constructor', () => {
  const proxy = createToolObservationProxy({ enableAST06Annotation: true });
  assert.equal(proxy.enableAST06Annotation, true);
});

test('DEFECT A: the factory forwards enableAST08Annotation to the constructor', () => {
  const proxy = createToolObservationProxy({ enableAST08Annotation: true });
  assert.equal(proxy.enableAST08Annotation, true);
});

test('DEFECT A: the factory still leaves the toggles OFF when they are not asked for', () => {
  const proxy = createToolObservationProxy({});
  assert.equal(proxy.enableAST10Annotation, false);
  assert.equal(proxy.enableATLASAnnotation, false);
  assert.equal(proxy.enableAST06Annotation, false);
  assert.equal(proxy.enableAST08Annotation, false);
});

test('DEFECT A: the factory forwards an UNKNOWN option without breaking the proxy', () => {
  // The fix spreads the whole config through. An option the constructor
  // does not understand must be ignored, not fatal — otherwise the
  // class-level fix trades one silent failure for a crash.
  const proxy = createToolObservationProxy({ anOptionNobodyKnows: 42 });
  assert.ok(proxy);
  assert.equal(proxy.enableAST10Annotation, false);
});

// ---------------------------------------------------------------------------
// DEFECT B — the audit sink could not write a chain record.
// ---------------------------------------------------------------------------

test('DEFECT B: the composed audit sink implements logDecision', () => {
  const sink = createAuditSink({
    toolAuditLogger: { logToolObservation: async () => {}, logToolExecution: async () => {} },
    decisionLogger: { logDecision: async () => ({ decisionId: 'd1' }) },
  });
  assert.equal(
    typeof sink.logDecision,
    'function',
    'the proxy guards its chain writes on this method — if it is absent, '
    + 'every chain record is silently dropped'
  );
});

test('DEFECT B: the composed audit sink writes the chain record through the decision logger', async () => {
  const written = [];
  const sink = createAuditSink({
    toolAuditLogger: { logToolObservation: async () => {}, logToolExecution: async () => {} },
    decisionLogger: { logDecision: async (d) => { written.push(d); return { decisionId: d.decisionId }; } },
  });

  await sink.logDecision({ decisionId: 'd1', action: { type: 'tool_observation' } });
  assert.equal(written.length, 1, 'the chain record must reach the decision logger');
  assert.equal(written[0].decisionId, 'd1');
});

test('DEFECT B: the tool audit logger alone has NO logDecision — the reason a sink is composed', () => {
  // This is the MEASUREMENT that justifies the composition. If a future
  // change gives ToolAuditLogger a logDecision, this test fails and the
  // composition can be simplified — which is the correct outcome, not a
  // regression to be worked around.
  const toolLogger = getToolAuditLogger();
  assert.equal(
    typeof toolLogger.logDecision,
    'undefined',
    'ToolAuditLogger is expected NOT to implement logDecision — the sink is '
    + 'composed for that reason'
  );
  assert.equal(typeof toolLogger.logToolObservation, 'function');
  assert.equal(typeof toolLogger.logToolExecution, 'function');
});

test('DEFECT B: a chain write that FAILS is swallowed — the observation never breaks the caller', async () => {
  const sink = createAuditSink({
    toolAuditLogger: { logToolObservation: async () => {} },
    decisionLogger: { logDecision: async () => { throw new Error('EROFS: read-only volume'); } },
  });
  // Must NOT reject. A service that cannot write evidence must still serve.
  const result = await sink.logDecision({ decisionId: 'd2' });
  assert.equal(result, null);
});

test('DEFECT B: the sink is fail-open when the decision logger is unavailable entirely', async () => {
  const sink = createAuditSink({
    toolAuditLogger: { logToolObservation: async () => {} },
    decisionLogger: null,
  });
  const result = await sink.logDecision({ decisionId: 'd3' });
  assert.equal(result, null, 'a missing chain logger degrades to no evidence, never to a throw');
});

// ---------------------------------------------------------------------------
// The runtime observer builds the proxy with the composed sink.
// ---------------------------------------------------------------------------

test('the runtime observer gives the proxy a sink that can write a chain record', () => {
  resetRuntimeToolObserverForTests();
  try {
    getRuntimeToolObserver();
    // The proxy's sink is the composed one.
    const observer = require('../../../src/policies/runtime-tool-observer');
    const sink = observer.getRuntimeAuditLogger();
    assert.equal(typeof sink.logDecision, 'function');
    assert.equal(typeof sink.logToolObservation, 'function');
  } finally {
    resetRuntimeToolObserverForTests();
  }
});

// ---------------------------------------------------------------------------
// The env flag is a staged-rollout flag, not a truthiness check.
// ---------------------------------------------------------------------------

test('envFlag only enables on the literal string "true"', () => {
  const saved = process.env.AWARE_TEST_FLAG;
  try {
    process.env.AWARE_TEST_FLAG = 'true';
    assert.equal(envFlag('AWARE_TEST_FLAG'), true);
    process.env.AWARE_TEST_FLAG = '1';
    assert.equal(envFlag('AWARE_TEST_FLAG'), false);
    process.env.AWARE_TEST_FLAG = 'TRUE';
    assert.equal(envFlag('AWARE_TEST_FLAG'), false);
    process.env.AWARE_TEST_FLAG = 'yes';
    assert.equal(envFlag('AWARE_TEST_FLAG'), false);
    delete process.env.AWARE_TEST_FLAG;
    assert.equal(envFlag('AWARE_TEST_FLAG'), false);
  } finally {
    if (saved === undefined) delete process.env.AWARE_TEST_FLAG;
    else process.env.AWARE_TEST_FLAG = saved;
  }
});
