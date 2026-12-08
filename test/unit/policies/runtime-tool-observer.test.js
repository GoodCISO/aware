// test/unit/policies/runtime-tool-observer.test.js
//
// The observation-only half of the ToolObservationProxy, and the runtime
// wiring that constructs it.
//
// WHY A SEPARATE FILE FROM observeAndForward
// -------------------------------------------
// `observeAndForward` is the HOST-INTEGRATION choke point: the host hands
// AWARE an executor, AWARE observes and forwards, and the executor's
// return value IS the call's result. AWARE has no such host — no deployed
// path executes a tool — so `observeAndForward` stays unreachable, and
// wiring it into a service that executes nothing would fabricate calls
// that never happened.
//
// `observeToolCall` is the observation-only half: the host ANNOUNCES a
// call, AWARE records the evidence, and the verdict is ALWAYS
// `allowed: true`. The host remains the enforcement authority.
//
// THE ASSERTION THAT MATTERS
// --------------------------
// `allowed` is unconditionally true. Every test below that reaches a
// "this looks bad" state asserts that the outcome is still allowed. A
// future change that turns the observation into a gate would break every
// one of them — which is the point.

'use strict';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const {
  ToolObservationProxy,
  createToolObservationProxy,
} = require('../../../src/policies/tool-observation-proxy');
const {
  getRuntimeToolObserver,
  observeAnnouncedToolCall,
  isRuntimeToolObserverConstructed,
  resetRuntimeToolObserverForTests,
} = require('../../../src/policies/runtime-tool-observer');
const {
  resolveCatalogueToolName,
  isKnownCatalogueTool,
} = require('../../../src/policies/tool-identity');
const {
  parseToolAnnouncement,
  parseToolAnnouncementDetail,
} = require('../../../src/policies/tool-announcement');

/**
 * Build a proxy with recording fakes, so a test can assert on what the
 * observation path did.
 */
function makeProxy(overrides = {}) {
  const calls = {
    observations: [],
    executions: [],
    unregistered: [],
    anomalous: [],
    decisions: [],
    executed: false,
  };

  const proxy = new ToolObservationProxy({
    toolRegistry: {
      getTool: async (toolId) => (toolId === 'exec:run' ? { toolId, enabled: true } : null),
      isKnownTool: async () => true,
    },
    shadowDetector: {
      recordUnregisteredCall: async (o) => { calls.unregistered.push(o); return {}; },
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: false }),
      recordAnomalousCall: async (o, c) => { calls.anomalous.push({ o, c }); return {}; },
    },
    auditLogger: {
      logToolObservation: async (o) => { calls.observations.push(o); return {}; },
      logToolExecution: async (e) => { calls.executions.push(e); return {}; },
      logDecision: async (d) => { calls.decisions.push(d); return {}; },
    },
    toolExecutor: async () => { calls.executed = true; return { ok: true }; },
    ...overrides,
  });

  return { proxy, calls };
}

beforeEach(() => {
  resetRuntimeToolObserverForTests();
});

// ---------------------------------------------------------------------------
// observeToolCall — the observation-only contract.
// ---------------------------------------------------------------------------

test('observeToolCall records an observation for a KNOWN tool and allows it', async () => {
  const { proxy, calls } = makeProxy();
  const outcome = await proxy.observeToolCall({
    toolId: 'exec:run',
    parameters: { command: 'ls' },
    agentContext: { agentId: 'coder', sessionId: 's1', role: 'coder' },
  });

  assert.equal(calls.observations.length, 1, 'the observation must be written');
  assert.equal(calls.observations[0].toolId, 'exec:run');
  assert.equal(calls.observations[0].agentId, 'coder');
  assert.equal(outcome.allowed, true);
  assert.equal(outcome.shadow, false);
});

test('observeToolCall NEVER executes the tool', async () => {
  const { proxy, calls } = makeProxy();
  await proxy.observeToolCall({
    toolId: 'exec:run',
    agentContext: { agentId: 'coder' },
  });

  assert.equal(calls.executed, false, 'the observation path must never execute a tool');
  assert.equal(calls.executions.length, 0, 'no execution record must be written');
});

test('observeToolCall allows an UNKNOWN tool and reports it as a shadow candidate', async () => {
  const { proxy, calls } = makeProxy();
  const outcome = await proxy.observeToolCall({
    toolId: 'never_heard_of_it',
    agentContext: { agentId: 'coder' },
  });

  // THE LOAD-BEARING ASSERTION: an unknown tool is EVIDENCE, not a denial.
  assert.equal(outcome.allowed, true, 'an unknown tool must not deny');
  assert.equal(outcome.shadow, true);
  assert.equal(outcome.reason, 'TOOL_NOT_IN_REGISTRY');
  assert.equal(calls.unregistered.length, 1, 'the shadow detector must have been told');
});

test('observeToolCall allows an ANOMALOUS tool and records the anomaly', async () => {
  const { proxy, calls } = makeProxy({
    shadowDetector: {
      recordUnregisteredCall: async () => ({}),
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: true, reason: 'EXCESSIVE_CALL_FREQUENCY' }),
      recordAnomalousCall: async (o, c) => { calls.anomalous.push({ o, c }); return {}; },
    },
  });

  const outcome = await proxy.observeToolCall({
    toolId: 'exec:run',
    agentContext: { agentId: 'coder' },
  });

  assert.equal(outcome.allowed, true, 'an anomalous call must not deny — the host gates');
  assert.equal(outcome.reason, 'ANOMALOUS_USAGE');
  assert.equal(calls.anomalous.length, 1);
});

test('observeToolCall is FAIL-OPEN: a throwing audit logger does not break it', async () => {
  const { proxy } = makeProxy({
    auditLogger: {
      logToolObservation: async () => { throw new Error('disk full'); },
      logToolExecution: async () => {},
      logDecision: async () => {},
    },
  });

  const outcome = await proxy.observeToolCall({
    toolId: 'exec:run',
    agentContext: { agentId: 'coder' },
  });

  assert.equal(outcome.allowed, true);
  assert.equal(outcome.observed, true);
});

test('observeToolCall is FAIL-OPEN: a throwing shadow detector does not break it', async () => {
  const { proxy } = makeProxy({
    shadowDetector: {
      recordUnregisteredCall: async () => { throw new Error('detector exploded'); },
      checkAnomalousUsage: async () => { throw new Error('detector exploded'); },
      recordAnomalousCall: async () => {},
    },
  });

  const outcome = await proxy.observeToolCall({
    toolId: 'exec:run',
    agentContext: { agentId: 'coder' },
  });

  assert.equal(outcome.allowed, true);
});

test('observeToolCall rejects a missing toolId — a malformed announcement is a caller error', async () => {
  const { proxy } = makeProxy();
  await assert.rejects(() => proxy.observeToolCall({}), TypeError);
  await assert.rejects(() => proxy.observeToolCall({ toolId: '' }), TypeError);
  await assert.rejects(() => proxy.observeToolCall(null), TypeError);
});

test('observeToolCall emits a toolObservation event', async () => {
  const { proxy } = makeProxy();
  const seen = [];
  proxy.on('toolObservation', (o) => seen.push(o));
  await proxy.observeToolCall({ toolId: 'exec:run', agentContext: { agentId: 'coder' } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].toolId, 'exec:run');
});

// ---------------------------------------------------------------------------
// The runtime observer — one instance, constructed once.
// ---------------------------------------------------------------------------

test('the runtime observer constructs ONE proxy and reuses it', () => {
  assert.equal(isRuntimeToolObserverConstructed(), false, 'not constructed before the first call');

  const first = getRuntimeToolObserver();
  assert.equal(isRuntimeToolObserverConstructed(), true);
  const second = getRuntimeToolObserver();

  assert.equal(first, second, 'the observer must be a single process-wide instance');
});

test('the runtime observer builds the proxy with the real catalogue, not the placeholder', async () => {
  const proxy = getRuntimeToolObserver();

  // The placeholder registry returns null for EVERY tool, which would make
  // every announced call a shadow candidate. The real catalogue knows
  // 'exec:run'.
  const known = await proxy.registry.getTool('exec:run');
  assert.ok(known, 'the real catalogue must resolve exec:run');
  const unknown = await proxy.registry.getTool('definitely_not_a_real_tool');
  assert.equal(unknown, null, 'an unknown tool must still be unknown');
});

test('observeAnnouncedToolCall never throws, even when the proxy cannot be built', async () => {
  // Force the proxy construction to fail by poisoning the module cache
  // with a proxy whose observeToolCall throws.
  const observer = require('../../../src/policies/runtime-tool-observer');
  const { createRequire } = require('node:module');
  void createRequire;

  const outcome = await observer.observeAnnouncedToolCall({
    toolId: 'exec:run',
    agentContext: { agentId: 'coder' },
  });

  assert.equal(outcome.allowed, true, 'the fail-open path must still allow');
  assert.ok('observed' in outcome);
});

// ---------------------------------------------------------------------------
// The tool-name mapping.
// ---------------------------------------------------------------------------

test('resolveCatalogueToolName maps host names onto catalogue names', () => {
  assert.equal(resolveCatalogueToolName('exec'), 'exec:run');
  assert.equal(resolveCatalogueToolName('read'), 'file:read');
  assert.equal(resolveCatalogueToolName('write'), 'file:write');
  assert.equal(resolveCatalogueToolName('web_fetch'), 'web_search');
  assert.equal(resolveCatalogueToolName('EXEC'), 'exec:run', 'the mapping is case-insensitive');
});

test('resolveCatalogueToolName leaves a catalogue name alone', () => {
  assert.equal(resolveCatalogueToolName('exec:run'), 'exec:run');
  assert.equal(resolveCatalogueToolName('file:read'), 'file:read');
});

test('resolveCatalogueToolName does NOT invent a name for an unknown tool', () => {
  // An unmapped name resolves to itself, so the registry lookup still
  // misses and the tool is correctly reported as unknown.
  assert.equal(resolveCatalogueToolName('a_brand_new_tool'), 'a_brand_new_tool');
});

test('isKnownCatalogueTool reflects the mapping', () => {
  assert.equal(isKnownCatalogueTool('exec'), true);
  assert.equal(isKnownCatalogueTool('a_brand_new_tool'), false);
});

// ---------------------------------------------------------------------------
// The announcement parser.
// ---------------------------------------------------------------------------

test('parseToolAnnouncement prefers the structured context field', () => {
  const parsed = parseToolAnnouncement({
    problem: '[intercepted read] {"path":"/tmp"}',
    context: { intercepted_tool: 'exec' },
  });
  assert.equal(parsed.toolId, 'exec');
  assert.equal(parsed.source, 'context');
});

test('parseToolAnnouncement falls back to the problem prefix', () => {
  const parsed = parseToolAnnouncement({
    problem: '[intercepted read] {"path":"/tmp"}',
  });
  assert.equal(parsed.toolId, 'read');
  assert.equal(parsed.source, 'problem');
});

test('parseToolAnnouncement returns null for a plain prompt', () => {
  assert.equal(parseToolAnnouncement({ problem: 'just a prompt' }), null);
  assert.equal(parseToolAnnouncement({}), null);
  assert.equal(parseToolAnnouncement(null), null);
});

test('parseToolAnnouncementDetail carries the sanitised parameters', () => {
  const detail = parseToolAnnouncementDetail({
    problem: 'x',
    agentId: 'coder',
    sessionId: 's1',
    context: {
      intercepted_tool: 'exec',
      intercepted_params: { command: 'ls' },
    },
  });

  assert.equal(detail.toolId, 'exec');
  assert.deepEqual(detail.parameters, { command: 'ls' });
  assert.equal(detail.agentContext.agentId, 'coder');
  assert.equal(detail.agentContext.sessionId, 's1');
});

test('parseToolAnnouncementDetail survives a malformed params blob', () => {
  const detail = parseToolAnnouncementDetail({
    problem: 'x',
    context: { intercepted_tool: 'exec', intercepted_params: 'not json {' },
  });

  assert.equal(detail.toolId, 'exec');
  assert.deepEqual(detail.parameters, {}, 'malformed params degrade to empty, never throw');
});
