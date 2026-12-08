// test/unit/coordinator/tool-observation-wiring.test.js
//
// THE WIRING THIS FILE PROVES
// ---------------------------
// `createToolObservationProxy` had no runtime caller. The proxy, and
// everything behind it (the AST10/ATLAS annotation hooks, the shadow-tool
// detection path, the ADR-084 effect verification), was structurally
// correct and unreachable.
//
// These tests prove the coordinator now OBSERVES announced tool calls.
// They are deliberately built so that each one FAILS if the wiring is
// removed or silently stops working — a test that passes while the
// capability is unreachable is the same defect wearing a test's clothes.
//
// WHAT EACH TEST PROVES
// ---------------------
//   1. The proxy is CONSTRUCTED AT STARTUP, by the deployed entry point.
//   2. An announced tool call produces an observation record.
//   3. A request with NO announcement produces NO observation (the
//      observation is driven by the announcement, not by traffic).
//   4. The observation NEVER denies and NEVER blocks (ADR-040).
//   5. The observation is fail-open: an observation that throws still
//      returns a successful coordinate response.
//   6. The observation path is REACHABLE from the deployed entry points
//      (the capability-reachability census agrees) — and the census is
//      itself non-vacuous.
//
// The observation is captured by wrapping the real ToolAuditLogger's
// `logToolObservation`, so the evidence under test is the evidence the
// production code actually writes — not a mock's echo of it.

'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');

// The audit dir must be redirected BEFORE anything lazily loads
// decision-logger.js / tool-audit-logger.js, because both read
// process.env.AUDIT_DIR at construction time.
let auditDir = null;

before(() => {
  // The runtime check is `process.env.AWARE_COORDINATOR_AUTH_DISABLED === '1'`
  // (src/coordinator/http-server.js:129). Any other value — including a
  // redaction placeholder — leaves auth ON, and /coordinate answers 401.
  process.env.AWARE_COORDINATOR_AUTH_DISABLED = '1';
  auditDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-toolobs-'));
  process.env.AUDIT_DIR = auditDir;
});

after(() => {
  delete process.env.AWARE_COORDINATOR_AUTH_DISABLED;
  delete process.env.AUDIT_DIR;
  if (auditDir) {
    fs.rmSync(auditDir, { recursive: true, force: true });
    auditDir = null;
  }
});

/**
 * The observations the runtime observer wrote during the test.
 *
 * We wrap the REAL ToolAuditLogger's method rather than injecting a mock
 * logger, so what the test asserts on is the record the production code
 * actually wrote.
 * @type {object[]}
 */
let observations = [];

/**
 * Load the coordinator + the observer, and start capturing observations.
 *
 * The coordinator is ESM; this file is CJS. `import()` bridges it.
 */
async function loadCoordinator() {
  const coordinator = await import(
    `file://${path.join(REPO_ROOT, 'src', 'coordinator', 'http-server.js')}`
  );
  const observer = require(path.join(REPO_ROOT, 'src', 'policies', 'runtime-tool-observer.js'));

  // Wrap the real logger's observation method. The proxy holds a
  // reference to the logger instance, and the logger is a singleton, so
  // patching the INSTANCE method is enough.
  const logger = observer.getRuntimeAuditLogger();
  assert.ok(logger, 'the runtime observer must have constructed a real audit logger');
  if (!logger.__captured) {
    logger.__captured = true;
    const original = logger.logToolObservation.bind(logger);
    logger.logToolObservation = async (observation) => {
      observations.push(observation);
      return original(observation);
    };
  }

  return { coordinator, observer };
}

/**
 * A router stub — the coordinator needs one for /health and /coordinate.
 */
function stubRouter() {
  return {
    mode: 'hybrid',
    async generate(prompt) {
      return { reasoning: `stub(${prompt})`, cost_usd: 0 };
    },
    async health() {
      return {
        mode: 'hybrid',
        ok: true,
        at: new Date().toISOString(),
        clients: { provider: { ok: true, cached: false, at: new Date().toISOString() } },
      };
    },
  };
}

/**
 * Start the coordinator on a random port.
 */
/**
 * A `coordinateFn` stub.
 *
 * The REAL `coordinate()` runs the rl-pipeline library, which lives in a
 * SIBLING repo (`../rl-pipeline`) that is not present in this workspace —
 * so an unstubbed call fails with ERR_MODULE_NOT_FOUND and the response
 * is a 500. That would make these tests measure the rl-pipeline wiring
 * instead of the tool-observation wiring.
 *
 * The stub returns the same envelope shape the real `coordinate()`
 * returns (`{ ok: true, ... }`), so the HTTP layer's success path is
 * exercised exactly as it is in production. This mirrors the convention
 * in test/unit/coordinator/http-server.test.js.
 */
async function stubCoordinateFn({ problem, task_type }) {
  return {
    ok: true,
    attempts: [{ reasoning: `attempt-1(${problem})` }],
    selected: { reasoning: 'selected-answer' },
    refined: 'refined-answer',
    prm_score: 0.91,
    task_type: task_type || 'standard',
    jsonl_written: false,
  };
}

async function withServer(fn) {
  const { coordinator } = await loadCoordinator();
  const handle = await coordinator.startServer({
    port: 0,
    host: '127.0.0.1',
    router: stubRouter(),
    coordinateFn: stubCoordinateFn,
    disableLoraReloader: true,
  });
  try {
    await fn(handle);
  } finally {
    await handle.close();
  }
}

/**
 * POST a body to /coordinate.
 */
async function postCoordinate(handle, body) {
  const res = await fetch(`http://127.0.0.1:${handle.port}/coordinate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text };
}

// ---------------------------------------------------------------------------
// 1. The proxy is CONSTRUCTED AT STARTUP.
// ---------------------------------------------------------------------------

test('the deployed coordinator constructs the tool-observation proxy at startup', async () => {
  const { observer } = await loadCoordinator();

  // The coordinator module was imported above, and its module body calls
  // getRuntimeToolObserver(). If the construction were lazy — deferred to
  // the first announced tool call — this would be false until a request
  // arrived, and the capability would still be "reachable but never
  // constructed" on a coordinator that never sees an announcement.
  assert.equal(
    observer.isRuntimeToolObserverConstructed(),
    true,
    'the coordinator must construct the proxy at startup, not lazily on first use'
  );
});

test('the runtime observer builds the proxy with the REAL components, not the placeholders', async () => {
  const { observer } = await loadCoordinator();

  // createToolObservationProxy falls back to placeholder components when
  // the caller passes none:
  //   getTool: async () => null
  //   recordUnregisteredCall: async () => ({})
  //   logToolObservation: async () => {}
  // A proxy built on the placeholders is constructed and observes nothing.
  const logger = observer.getRuntimeAuditLogger();
  const shadow = observer.getRuntimeShadowDetector();
  assert.ok(logger, 'a real ToolAuditLogger must be wired');
  assert.ok(shadow, 'a real ShadowDetector must be wired');
  assert.equal(typeof logger.logToolObservation, 'function');
  assert.equal(typeof shadow.recordUnregisteredCall, 'function');
});

// ---------------------------------------------------------------------------
// 2. An announcement produces an observation.
// ---------------------------------------------------------------------------

test('an announced tool call produces a tool observation', async () => {
  observations = [];
  await withServer(async (handle) => {
    const res = await postCoordinate(handle, {
      problem: 'list the files',
      agentId: 'coder',
      context: {
        intercepted_tool: 'exec',
        intercepted_params: { command: 'ls -la' },
      },
    });
    assert.equal(res.status, 200, `coordinate must still succeed: ${res.text}`);
  });

  assert.equal(
    observations.length,
    1,
    'exactly one observation must be produced for one announced tool call'
  );
  const observation = observations[0];
  // The host said "exec". AWARE's catalogue calls it "exec:run". The
  // observation must carry the catalogue name so the registry lookup can
  // succeed — otherwise every announced call looks like a shadow.
  assert.equal(observation.toolId, 'exec:run');
  assert.equal(observation.agentId, 'coder');
  assert.match(observation.callSource, /^announced:/);
});

test('the [intercepted <tool>] problem prefix is also recognised as an announcement', async () => {
  observations = [];
  await withServer(async (handle) => {
    const res = await postCoordinate(handle, {
      problem: '[intercepted read] {"path":"/tmp/x"}',
      agentId: 'coder',
    });
    assert.equal(res.status, 200, `coordinate must still succeed: ${res.text}`);
  });

  assert.equal(
    observations.length,
    1,
    'the problem-prefix carrier must produce an observation too'
  );
  assert.equal(observations[0].toolId, 'file:read');
});

// ---------------------------------------------------------------------------
// 3. No announcement -> no observation. The observation is driven by the
//    ANNOUNCEMENT, not by traffic.
// ---------------------------------------------------------------------------

test('a coordinate request with NO announced tool call produces NO observation', async () => {
  observations = [];
  await withServer(async (handle) => {
    const res = await postCoordinate(handle, { problem: 'just a prompt' });
    assert.equal(res.status, 200, `coordinate must still succeed: ${res.text}`);
  });

  assert.equal(
    observations.length,
    0,
    'a plain prompt is not a tool call and must not be observed as one'
  );
});

// ---------------------------------------------------------------------------
// 4. The observation NEVER denies and NEVER blocks (ADR-040).
// ---------------------------------------------------------------------------

test('an unknown (shadow) tool is OBSERVED but still ALLOWED — the host remains the gate', async () => {
  observations = [];
  await withServer(async (handle) => {
    const res = await postCoordinate(handle, {
      problem: 'call a tool AWARE has never heard of',
      agentId: 'coder',
      context: { intercepted_tool: 'a_brand_new_tool' },
    });
    // THE ASSERTION THAT MATTERS: the coordinate call is not blocked.
    assert.equal(res.status, 200, 'an unknown tool must NOT block the request');
  });

  assert.equal(observations.length, 1, 'the unknown tool must still be OBSERVED');
  assert.equal(observations[0].toolId, 'a_brand_new_tool');
});

// ---------------------------------------------------------------------------
// 4b. THE COORDINATOR DOES NOT READ THE VERDICT.
//
// This is a SEPARATE control from the one above, and it exists because the
// control above is not sufficient on its own.
//
// The test "an unknown (shadow) tool is OBSERVED but still ALLOWED" passes
// for the wrong reason if the proxy's verdict is unconditionally `true`:
// the coordinator can consult a verdict that is always `true` and the
// request still succeeds. That is a FALSE GREEN — the coordinator would
// have become a gate the moment the proxy's verdict changed, and the
// suite would not have noticed.
//
// Measured: with the coordinator reading `outcome.allowed` and returning
// 403, that test still passed. So this control forces the verdict to be
// `false` and asserts the coordinator still answers 200. If the
// coordinator ever reads the verdict, this goes red.
// ---------------------------------------------------------------------------

test('the coordinator IGNORES a deny verdict — the observation is never a gate', async () => {
  const { observer } = await loadCoordinator();

  // Force the proxy to return a DENY verdict. This is the one mutation
  // the observer above cannot make, because the proxy's verdict is
  // unconditionally `true` by contract.
  const proxy = observer.getRuntimeToolObserver();
  const original = proxy.observeToolCall.bind(proxy);
  proxy.observeToolCall = async (call) => ({
    ...(await original(call)),
    allowed: false,
    reason: 'SHADOW_TOOL_PATTERN',
  });

  try {
    await withServer(async (handle) => {
      const res = await postCoordinate(handle, {
        problem: 'a call the observer claims to deny',
        agentId: 'coder',
        context: { intercepted_tool: 'exec' },
      });
      assert.equal(
        res.status,
        200,
        `the coordinator must not enforce the observation's verdict; it answered ${res.status}: ${res.text}`
      );
    });
  } finally {
    proxy.observeToolCall = original;
  }
});

// ---------------------------------------------------------------------------
// 5. Fail-open.
// ---------------------------------------------------------------------------

test('an observation failure does NOT break the coordinate response', async () => {
  const { observer } = await loadCoordinator();
  const logger = observer.getRuntimeAuditLogger();
  const original = logger.logToolObservation;

  // Make the observation path throw at its very first step.
  logger.logToolObservation = async () => {
    throw new Error('observation exploded');
  };

  try {
    await withServer(async (handle) => {
      const res = await postCoordinate(handle, {
        problem: 'a call whose observation will fail',
        agentId: 'coder',
        context: { intercepted_tool: 'exec' },
      });
      assert.equal(
        res.status,
        200,
        `the observation failure must be swallowed; the response must still be 200: ${res.text}`
      );
    });
  } finally {
    logger.logToolObservation = original;
  }
});

// ---------------------------------------------------------------------------
// 6. The capability-reachability census must AGREE, and must not be
//    vacuous.
// ---------------------------------------------------------------------------

test('the capability-reachability census reports the proxy as reachable from the deployed entry points', async () => {
  const checker = await import(
    `file://${path.join(REPO_ROOT, 'scripts', 'check-capability-reachability.mjs')}`
  );

  const census = checker.runCensus(REPO_ROOT, path.join(REPO_ROOT, 'config', 'capability-reachability.json'));
  const proxy = census.results.find((r) => r.id === 'tool-observation-proxy');

  assert.ok(proxy, 'the manifest must carry a tool-observation-proxy entry');
  assert.equal(
    proxy.status,
    'reachable',
    `the proxy must be reachable from a deployed entry point; the census says "${proxy.status}". ` +
    `Evidence: ${JSON.stringify(proxy.evidence)}`
  );
});

test('the census is NOT vacuous: it still reports the MCP adapter as unwired', async () => {
  // A guard that reports everything as reachable is not a guard. The MCP
  // adapter is a KNOWN unwired capability (ADR-051: the adapter is a
  // parser with no transport). If the census reported it as reachable,
  // the census would be measuring nothing.
  const checker = await import(
    `file://${path.join(REPO_ROOT, 'scripts', 'check-capability-reachability.mjs')}`
  );

  const census = checker.runCensus(REPO_ROOT, path.join(REPO_ROOT, 'config', 'capability-reachability.json'));
  const mcp = census.results.find((r) => r.id === 'mcp-adapter-observe');

  assert.ok(mcp, 'the manifest must carry an mcp-adapter-observe entry');
  assert.notEqual(
    mcp.status,
    'reachable',
    'the MCP adapter has no transport and must NOT be reported as reachable — ' +
    'if it is, the census is measuring nothing'
  );
});
