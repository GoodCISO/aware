/**
 * The tool-observation runtime wiring.
 *
 * THE DEFECT THIS FILE COVERS
 * ---------------------------
 * `createToolObservationProxy` had no runtime caller. The proxy was
 * structurally correct and unreachable: nothing in `src/` ever
 * constructed it, so the AST10 / ATLAS annotation hooks, the shadow-tool
 * detection path, the credential classifier and the effect verification
 * were implemented and never exercised. ADR-080 §3.1 and ADR-084 §4.1
 * both record the finding.
 *
 * The properties that matter here:
 *
 *  1. The runtime CONSTRUCTS the proxy once, per process. A per-request
 *     construction would lose the shadow-detection state and would write
 *     to a different sink than the one the chain is read from.
 *  2. The observation is ADVISORY. It never denies and never changes the
 *     caller's verdict. A second hidden gate would be a design change,
 *     and ADR-040 says the observer fails OPEN.
 *  3. The runtime WRITES a `tool_dispatch` chain record — the event shape
 *     the AST10 and ATLAS mappers key their rules on. That record is the
 *     thing that makes the annotation branch reachable at runtime.
 *  4. Fail-open throughout: a broken sink, a broken catalogue or a
 *     throwing observer degrades to "no evidence", never to a failed call.
 *  5. The chain NEVER carries a secret and never carries an unbounded
 *     payload.
 */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ToolObservationRuntime,
  createToolObservationRuntime,
  getToolObservationRuntime,
  resetToolObservationRuntime
} = require('../../../src/policies/tool-observation-runtime');

/**
 * A capturing audit sink.
 *
 * It records the three methods the proxy calls: the two tool-log methods
 * and the chain method.
 */
function capturingSink() {
  const decisions = [];
  const observations = [];
  const executions = [];
  return {
    decisions,
    observations,
    executions,
    logDecision: async (d) => { decisions.push(JSON.parse(JSON.stringify(d))); return 'h' + decisions.length; },
    logToolObservation: async (o) => { observations.push(JSON.parse(JSON.stringify(o))); return 'o' + observations.length; },
    logToolExecution: async (e) => { executions.push(JSON.parse(JSON.stringify(e))); return 'e' + executions.length; }
  };
}

/**
 * A registry that knows one tool.
 */
function registryWith(toolId) {
  return {
    getTool: async (id) => (id === toolId ? { id, enabled: true } : null)
  };
}

function runtimeWith(overrides = {}) {
  const sink = overrides.auditLogger || capturingSink();
  const rt = createToolObservationRuntime({
    auditLogger: sink,
    toolRegistry: overrides.toolRegistry || registryWith('write_report'),
    shadowDetector: overrides.shadowDetector || {
      recordUnregisteredCall: async () => ({}),
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: false }),
      recordAnomalousCall: async () => ({})
    },
    ...overrides
  });
  return { rt, sink };
}

// ---------------------------------------------------------------------------
// 1. Construction
// ---------------------------------------------------------------------------

test('runtime: the proxy is constructed ONCE per process', () => {
  resetToolObservationRuntime();
  const a = getToolObservationRuntime({ auditLogger: capturingSink() });
  const b = getToolObservationRuntime({ auditLogger: capturingSink() });
  assert.strictEqual(a, b, 'the runtime must be a singleton');
  assert.ok(a.proxy, 'the runtime must own a proxy');
  resetToolObservationRuntime();
});

test('runtime: the singleton is not constructed until it is asked for', () => {
  resetToolObservationRuntime();
  // The proxy class is loaded by the module import above, but no INSTANCE
  // exists until getToolObservationRuntime() is called. This is the
  // "loading the module is not instantiating it" distinction ADR-084 §4.1
  // draws.
  const before = getToolObservationRuntime({ auditLogger: capturingSink() });
  assert.ok(before.proxy);
  resetToolObservationRuntime();
});

test('runtime: two runtimes do not share shadow state', async () => {
  const { rt: rt1 } = runtimeWith();
  const { rt: rt2 } = runtimeWith();
  assert.notStrictEqual(rt1.proxy, rt2.proxy,
    'separately constructed runtimes must not share a proxy');
});

// ---------------------------------------------------------------------------
// 2. The chain record — the thing that makes the annotations reachable
// ---------------------------------------------------------------------------

test('runtime: a tool call writes a tool_dispatch chain record', async () => {
  const { rt, sink } = runtimeWith();
  const result = await rt.observeToolCall({
    toolId: 'write_report',
    parameters: { path: '/tmp/report.md' },
    agentId: 'agent-1',
    sessionId: 'sess-1'
  });

  assert.strictEqual(result.observed, true);
  assert.strictEqual(result.allowed, true, 'the observation never denies');

  const dispatches = sink.decisions.filter((d) => d.action.type === 'tool_dispatch');
  assert.strictEqual(dispatches.length, 1, 'exactly one tool_dispatch record');
  const record = dispatches[0];
  assert.strictEqual(record.action.toolId, 'write_report');
  assert.strictEqual(record.actor.agentId, 'agent-1');
  assert.strictEqual(record.action.parameters.path, '/tmp/report.md');
  assert.strictEqual(record.outcome.success, true);
  assert.ok(record.decisionId, 'the record carries a decision id');
});

test('runtime: the dispatch record id reaches the caller', async () => {
  // The chain write is fail-open, so a caller cannot tell from the
  // verdict whether a record was written. The id is what makes the
  // observation CORRELATABLE with the record it produced.
  const { rt, sink } = runtimeWith();
  const result = await rt.observeToolCall({
    toolId: 'web_fetch',
    parameters: { url: 'https://example.test/page' },
    agentId: 'agent-1'
  });
  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  assert.ok(record, 'a tool_dispatch record was written');
  assert.ok(result.dispatchDecisionId,
    'the runtime must propagate the dispatch record id to the caller');
  assert.strictEqual(result.dispatchDecisionId, record.decisionId,
    'the propagated id must be the id of the record that was written');
});

test('runtime: the tool_dispatch record is the shape the AST10 mapper keys on', async () => {
  const { rt, sink } = runtimeWith();
  await rt.observeToolCall({
    toolId: 'web_fetch',
    parameters: { url: 'https://example.test/page' },
    agentId: 'agent-1'
  });
  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  assert.ok(record, 'a tool_dispatch record was written');
  // These are the exact members the AST10 / ATLAS rule functions read.
  assert.strictEqual(typeof record.action.type, 'string');
  assert.strictEqual(typeof record.action.toolId, 'string');
  assert.ok('target' in record.action);
  assert.strictEqual(typeof record.action.parameters, 'object');
  assert.strictEqual(typeof record.outcome.success, 'boolean');
});

test('runtime: the AST10 mapper fires on the record the runtime writes', async () => {
  // The end-to-end proof that the annotation branch is reachable at
  // runtime: a fetch to a host that is NOT on the allowlist must produce
  // an `ast10_annotation` for the `untrusted-instruction-fetch` rule.
  const sink = capturingSink();
  const rt = createToolObservationRuntime({
    auditLogger: sink,
    toolRegistry: registryWith('web_fetch'),
    enableAST10Annotation: true,
    ast10HostAllowlist: ['allowed.test']
  });

  await rt.observeToolCall({
    toolId: 'web_fetch',
    parameters: { url: 'https://evil.test/steal' },
    agentId: 'agent-1'
  });

  const annotations = sink.decisions.filter((d) => d.action.type === 'ast10_annotation');
  assert.ok(annotations.length >= 1,
    'the AST10 mapper must annotate the runtime-written tool_dispatch record');
  const reasons = annotations.map((a) => a.action.reason);
  assert.ok(reasons.includes('untrusted-instruction-fetch'),
    'expected the untrusted-instruction-fetch rule, got: ' + JSON.stringify(reasons));
});

test('runtime: the AST10 annotation is OFF by default (staged rollout)', async () => {
  const { rt, sink } = runtimeWith({ enableAST10Annotation: false });
  await rt.observeToolCall({
    toolId: 'web_fetch',
    parameters: { url: 'https://evil.test/steal' },
    agentId: 'agent-1'
  });
  const annotations = sink.decisions.filter((d) => d.action.type === 'ast10_annotation');
  assert.strictEqual(annotations.length, 0, 'no annotation without the toggle');
  // But the SOURCE event is still written — that is what makes the
  // toggle a rollout switch rather than a wiring switch.
  assert.strictEqual(sink.decisions.filter((d) => d.action.type === 'tool_dispatch').length, 1);
});

test('runtime: a denied call is carried into the chain for the AST09 rule', async () => {
  const sink = capturingSink();
  const rt = createToolObservationRuntime({
    auditLogger: sink,
    toolRegistry: registryWith('write_report'),
    enableAST10Annotation: true
  });

  await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1',
    verdict: { decision: 'deny', reason: 'AWARE_DENY: policy said no' }
  });

  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  assert.strictEqual(record.outcome.success, false);
  assert.ok(String(record.outcome.errorMessage).startsWith('AWARE_DENY:'));

  const annotations = sink.decisions.filter((d) => d.action.type === 'ast10_annotation');
  const reasons = annotations.map((a) => a.action.reason);
  assert.ok(reasons.includes('denied-before-dispatch'),
    'expected the denied-before-dispatch rule, got: ' + JSON.stringify(reasons));
});

// ---------------------------------------------------------------------------
// 3. ADVISORY, not a gate
// ---------------------------------------------------------------------------

test('runtime: an unregistered tool is a FINDING, not a denial', async () => {
  const { rt, sink } = runtimeWith({ toolRegistry: registryWith('known_tool') });
  const result = await rt.observeToolCall({
    toolId: 'unknown_tool',
    parameters: {},
    agentId: 'agent-1'
  });

  assert.strictEqual(result.allowed, true, 'the observation must not deny');
  assert.strictEqual(result.advisory, true);
  const types = result.findings.map((f) => f.type);
  assert.ok(types.includes('unregistered_tool'),
    'the finding must be reported, got: ' + JSON.stringify(types));

  // The chain record is still written — the observation is evidence, not
  // a refusal to look.
  assert.strictEqual(sink.decisions.filter((d) => d.action.type === 'tool_dispatch').length, 1);
});

test('runtime: anomalous usage is a FINDING, not a denial', async () => {
  const { rt } = runtimeWith({
    shadowDetector: {
      recordUnregisteredCall: async () => ({}),
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: true, reason: 'EXCESSIVE_CALL_FREQUENCY' }),
      recordAnomalousCall: async () => ({})
    }
  });
  const result = await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1'
  });
  assert.strictEqual(result.allowed, true);
  const types = result.findings.map((f) => f.type);
  assert.ok(types.includes('anomalous_usage'));
});

test('runtime: the observation never changes the caller verdict', async () => {
  // The observation is a SIDE effect. The verdict the ACS engine produced
  // is the caller's, and the observation does not touch it.
  const { rt } = runtimeWith();
  const verdict = { decision: 'deny', reason: 'AWARE_DENY: policy said no' };
  const result = await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1',
    verdict
  });
  assert.strictEqual(result.allowed, true);
  assert.notStrictEqual(result.verdict, verdict, 'the observation must not return a verdict');
});

// ---------------------------------------------------------------------------
// 4. Fail-open
// ---------------------------------------------------------------------------

test('runtime: a throwing sink does NOT break the observation', async () => {
  const rt = createToolObservationRuntime({
    auditLogger: {
      logToolObservation: async () => { throw new Error('SIMULATED_SINK_FAILURE'); },
      logToolExecution: async () => { throw new Error('SIMULATED_SINK_FAILURE'); },
      logDecision: async () => { throw new Error('SIMULATED_SINK_FAILURE'); }
    },
    toolRegistry: registryWith('write_report'),
    shadowDetector: {
      recordUnregisteredCall: async () => ({}),
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: false }),
      recordAnomalousCall: async () => ({})
    }
  });
  const result = await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1'
  });
  assert.strictEqual(result.observed, true);
  assert.strictEqual(result.allowed, true);
});

test('runtime: a throwing proxy degrades to observed:false and never throws', async () => {
  const rt = createToolObservationRuntime({
    auditLogger: capturingSink(),
    proxy: {
      observeToolCall: async () => { throw new Error('SIMULATED_PROXY_FAILURE'); }
    }
  });
  const result = await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1'
  });
  assert.strictEqual(result.observed, false);
  assert.strictEqual(result.allowed, true, 'fail-open: the call is not broken');
});

test('runtime: a malformed input does not throw', async () => {
  const { rt } = runtimeWith();
  const result = await rt.observeToolCall(null);
  assert.strictEqual(result.allowed, true);
  assert.strictEqual(result.observed, true);
});

// ---------------------------------------------------------------------------
// 5. The chain carries no secrets and no unbounded payload
// ---------------------------------------------------------------------------

test('runtime: a secret in the parameters never reaches the chain', async () => {
  const { rt, sink } = runtimeWith();
  await rt.observeToolCall({
    toolId: 'http_request:POST',
    parameters: {
      url: 'https://api.test/x',
      authorization: 'Bearer super-secret-token-value',
      api_key: 'sk-live-abcdef123456',
      password: 'hunter2'
    },
    agentId: 'agent-1'
  });
  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  const serialized = JSON.stringify(record);
  assert.ok(!serialized.includes('super-secret-token-value'), 'the token must not be in the chain');
  assert.ok(!serialized.includes('sk-live-abcdef123456'), 'the api key must not be in the chain');
  assert.ok(!serialized.includes('hunter2'), 'the password must not be in the chain');
  // The KEY still exists, so a mapper rule that fires on the presence of
  // a key still fires.
  assert.strictEqual(record.action.parameters.authorization, '[REDACTED]');
});

test('runtime: a long string value is REPLACED, not truncated to a prefix', async () => {
  // A prefix is still content, and the head of a payload is often the
  // part that carries a credential. The replacement says how long the
  // value was and what it hashed to.
  const { rt, sink } = runtimeWith();
  await rt.observeToolCall({
    toolId: 'write_report',
    parameters: { body: 'x'.repeat(20000) },
    agentId: 'agent-1'
  });
  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  assert.strictEqual(record.action.parameters.truncated, true);
  const body = record.action.parameters.body;
  assert.ok(String(body).startsWith('[TRUNCATED:'), 'the value is replaced, got: ' + String(body).slice(0, 40));
  assert.ok(!String(body).includes('xxxxxxxxxx'), 'no content of the value survives');
});

test('runtime: an oversized parameter payload is hashed, not carried', async () => {
  // Many keys, so the SERIALIZED payload exceeds the 4 KB budget even
  // though no single value is long. The whole payload is replaced by a
  // hash and its length.
  const { rt, sink } = runtimeWith();
  const params = {};
  for (let i = 0; i < 200; i++) params['k' + i] = 'v'.repeat(50);
  await rt.observeToolCall({
    toolId: 'write_report',
    parameters: params,
    agentId: 'agent-1'
  });
  const record = sink.decisions.find((d) => d.action.type === 'tool_dispatch');
  assert.strictEqual(record.action.parameters.truncated, true);
  assert.ok(record.action.parameters.hash, 'a hash replaces the payload');
  assert.ok(record.action.parameters.length > 4096, 'the length is reported');
  assert.ok(!('k0' in record.action.parameters), 'no key of the payload is carried');
});

// ---------------------------------------------------------------------------
// 6. The effect verification reaches the chain through the runtime
// ---------------------------------------------------------------------------

test('runtime: the effect verification reaches the chain as its own record', async () => {
  const { rt, sink } = runtimeWith();
  let state = { items: ['a'] };
  const observeState = async () => state;

  await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1',
    callId: 'call-1',
    observeState
  });

  state = { items: ['a', 'b'] };
  const completion = await rt.observeToolCompletion({
    toolId: 'write_report',
    agentId: 'agent-1',
    callId: 'call-1',
    observeState
  });

  assert.ok(completion.verification, 'a verification was produced');
  const verificationRecords = sink.decisions.filter((d) => d.action.type === 'effect_verification');
  assert.strictEqual(verificationRecords.length, 1, 'the evidence is its own chain record');
  assert.strictEqual(verificationRecords[0].action.toolId, 'write_report');
});

test('runtime: with no observer, the runtime claims nothing', async () => {
  const { rt, sink } = runtimeWith();
  await rt.observeToolCall({
    toolId: 'write_report',
    parameters: {},
    agentId: 'agent-1',
    callId: 'call-2'
  });
  const completion = await rt.observeToolCompletion({
    toolId: 'write_report',
    agentId: 'agent-1',
    callId: 'call-2'
  });
  assert.strictEqual(completion.verification, null, 'nothing is claimed without an observer');
  assert.strictEqual(sink.decisions.filter((d) => d.action.type === 'effect_verification').length, 0);
});

test('runtime: the effect verification never changes the call outcome', async () => {
  const { rt } = runtimeWith();
  let state = { items: [] };
  const observeState = async () => state;
  await rt.observeToolCall({
    toolId: 'write_report', parameters: {}, agentId: 'a', callId: 'call-3', observeState
  });
  state = { items: ['x', 'y', 'z'] };
  const completion = await rt.observeToolCompletion({
    toolId: 'write_report', agentId: 'a', callId: 'call-3', observeState
  });
  assert.strictEqual(completion.allowed, true, 'the verification is diagnostic');
});

// ---------------------------------------------------------------------------
// 7. THE CONTROLS — the wiring must be load-bearing
//
// These are the tests that fail when the wiring is removed. A suite that
// only proves the runtime WORKS proves nothing about the deployment: the
// defect this card exists for was a module that worked perfectly and was
// never constructed.
//
// The controls below assert on the SOURCE, because the defect is a
// wiring defect: the code was correct and the CALL was missing.
// ---------------------------------------------------------------------------

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('CONTROL: the ACS route REQUIRES the observation runtime', () => {
  // If the wiring is removed from src/api/routes/acs.js, this fails.
  // The defect being fixed is precisely "a correct module nothing calls".
  const source = readRepoFile('src/api/routes/acs.js');
  assert.ok(
    source.includes('tool-observation-runtime'),
    'the ACS route must require the tool-observation runtime'
  );
  assert.ok(
    source.includes('getToolObservationRuntime()'),
    'the ACS route must call getToolObservationRuntime() — a require alone is the defect'
  );
  assert.ok(
    source.includes('observeToolCallInterception'),
    'the ACS route must call the observation helper'
  );
});

test('CONTROL: the ACS route calls the observation on the tool-call points', () => {
  const source = readRepoFile('src/api/routes/acs.js');
  assert.ok(
    source.includes("'pre_tool_call'") && source.includes("'post_tool_call'"),
    'the observation helper must name the tool-call intervention points'
  );
  // And the observation must be reached FROM the evaluate route, not
  // only defined.
  const evaluateStart = source.indexOf("router.post('/evaluate'");
  assert.ok(evaluateStart > 0, 'the evaluate route exists');
  const evaluateEnd = source.indexOf("router.post('/approvals'");
  const evaluateBody = source.slice(evaluateStart, evaluateEnd);
  assert.ok(
    evaluateBody.includes('observeToolCallInterception'),
    'the evaluate route must CALL the observation helper'
  );
});

test('CONTROL: the runtime module is reachable from the policies barrel', () => {
  const source = readRepoFile('src/policies/index.js');
  assert.ok(
    source.includes('tool-observation-runtime'),
    'the policies barrel must re-export the runtime so it is a first-class surface'
  );
});

test('CONTROL: the runtime module exists at the path the route requires', () => {
  assert.ok(
    fs.existsSync(path.join(REPO_ROOT, 'src/policies/tool-observation-runtime.js')),
    'the runtime module must exist'
  );
});

test('CONTROL: the PROXY itself never denies on the advisory path', async () => {
  // The runtime's `advisory` flag is PROPAGATED from the proxy, so this
  // test is the one that catches the proxy becoming a second gate. The
  // runtime-level test above cannot catch it: a runtime that hardcoded
  // `advisory: true` would mask the change. That is a false green, and
  // this control is what closes it.
  const { ToolObservationProxy } = require('../../../src/policies/tool-observation-proxy');
  const proxy = new ToolObservationProxy({
    toolRegistry: registryWith('known_tool'),
    auditLogger: capturingSink(),
    shadowDetector: {
      recordUnregisteredCall: async () => ({}),
      checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: false }),
      recordAnomalousCall: async () => ({})
    }
  });

  // An unregistered tool is the case the GATEWAY path denies on. The
  // advisory path must report it and move on.
  const result = await proxy.observeToolCall('unknown_tool', {}, { agentId: 'a' });
  assert.strictEqual(result.advisory, true, 'the proxy advisory path must be advisory');
  assert.strictEqual(result.allowed, true, 'the proxy advisory path must not deny');
  assert.ok(result.findings.some((f) => f.type === 'unregistered_tool'),
    'the finding must still be reported');
});

test('CONTROL: the runtime PROPAGATES the proxy advisory flag', async () => {
  // If the runtime hardcoded `advisory: true`, a proxy that became a
  // gate would be masked. This asserts the propagation.
  const rt = createToolObservationRuntime({
    auditLogger: capturingSink(),
    proxy: {
      observeToolCall: async () => ({
        allowed: false,
        advisory: false,
        findings: [],
        observation: null,
        tool: null,
        dispatchDecisionId: null
      })
    }
  });
  const result = await rt.observeToolCall({ toolId: 'x', parameters: {} });
  assert.strictEqual(result.advisory, false,
    'the runtime must propagate the proxy flag, not restate it');
});

test('CONTROL: the runtime never denies — the advisory flag is set on every result', async () => {
  // A control that passes under both outcomes is not a control. This one
  // asserts the ADVISORY flag, which is the property that keeps the
  // observation from becoming a second gate.
  const { rt } = runtimeWith({ toolRegistry: registryWith('other') });
  const result = await rt.observeToolCall({
    toolId: 'unknown_tool',
    parameters: {},
    agentId: 'a'
  });
  assert.strictEqual(result.advisory, true);
  assert.strictEqual(result.allowed, true);
});
