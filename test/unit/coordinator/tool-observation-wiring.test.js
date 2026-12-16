// test/unit/coordinator/tool-observation-wiring.test.js
//
// THE WIRING THIS FILE PROVES
// ---------------------------
// The `ToolObservationProxy` was structurally correct and unreachable:
// nothing in `src/` ever constructed one, so the AST10 / ATLAS annotation
// hooks, the shadow-tool detection path, the ADR-084 effect verification
// and the credential classifier were all implemented and never
// exercised. ADR-080 §3.1 and ADR-084 §4.1 both record the finding.
//
// These tests prove the COORDINATOR now OBSERVES announced tool calls.
// Each one is built so it FAILS if the wiring is removed or silently
// stops working — a test that passes while the capability is unreachable
// is the same defect wearing a test's clothes.
//
// WHAT EACH TEST PROVES
// ---------------------
//   1. The observation runtime is CONSTRUCTED AT STARTUP, by the
//      deployed entry point — not lazily on the first request.
//   2. The runtime is built with the REAL components, not the proxy
//      factory's placeholders.
//   3. An announced tool call produces an observation record.
//   4. The `[intercepted <tool>]` prefix carrier works too.
//   5. A request with NO announcement produces NO observation (the
//      observation is driven by the ANNOUNCEMENT, not by traffic).
//   6. The observation NEVER denies and NEVER blocks (ADR-040) —
//      including when the proxy's verdict is FORCED to false.
//   7. The observation is fail-open: an observation that throws still
//      returns a successful coordinate response.
//   8. The host's tool name is MAPPED onto AWARE's catalogue names, so
//      an ordinary tool is not mistaken for a shadow tool.
//
// The observation is captured by wrapping the real `ToolAuditLogger`'s
// `logToolObservation`, so the evidence under test is the record the
// production code actually wrote — not a mock's echo of it.

'use strict';

const { test, before, after, beforeEach } = require('node:test');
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
  // The runtime check: the env var must equal the single character 1.
  // (src/coordinator/http-server.js:129). Any other value — including a
  // redaction placeholder — leaves auth ON, and /coordinate answers 401.
  process.env.AWARE_COORDINATOR_AUTH_DISABLED='1';
  auditDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-toolobs-'));
  process.env.AUDIT_DIR = auditDir;
  // The TOOL log is a different sink from the decision chain, and it
  // defaults to `/data/tool-logs/audit` — a path that does not exist in
  // a test process. Point it at the same temp dir so the observation
  // evidence is actually written to disk during the test.
  process.env.AWARE_TOOL_LOG_DIR = path.join(auditDir, 'tool-logs');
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
 * The observations the runtime wrote during the test.
 * @type {object[]}
 */
let observations = [];

/**
 * Load the coordinator + the observation seam, and start capturing
 * observations.
 *
 * The coordinator is ESM; this file is CJS. `import()` bridges it.
 */
async function loadCoordinator() {
  const coordinator = await import(
    `file://${path.join(REPO_ROOT, 'src', 'coordinator', 'http-server.js')}`
  );
  const runtime = require(path.join(REPO_ROOT, 'src', 'policies', 'tool-observation-runtime.js'));
  const seam = require(path.join(REPO_ROOT, 'src', 'policies', 'announced-tool-observation.js'));

  // Wrap the real logger's observation method ON THE PROTOTYPE, not on an
  // instance.
  //
  // An instance-level wrap would have to reach the instance first, and
  // the only way to get it is `getToolObservationRuntime()` — which
  // CONSTRUCTS the runtime. That made this helper construct the very
  // thing the "constructed at startup" test claims to measure, so the
  // control was VACUOUS: it went green with the startup construction
  // removed (measured).
  //
  // The prototype wrap captures the same records — the sink delegates to
  // the real `ToolAuditLogger` instance — and it constructs nothing.
  const { ToolAuditLogger } = require(path.join(REPO_ROOT, 'src', 'policies', 'tool-audit-logger.js'));
  if (!ToolAuditLogger.prototype.__captured) {
    ToolAuditLogger.prototype.__captured = true;
    const original = ToolAuditLogger.prototype.logToolObservation;
    ToolAuditLogger.prototype.logToolObservation = async function (observation) {
      observations.push(observation);
      return original.call(this, observation);
    };
  }

  return { coordinator, runtime, seam };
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

beforeEach(() => {
  observations = [];
});

// ---------------------------------------------------------------------------
// 1. The observer is CONSTRUCTED AT STARTUP.
// ---------------------------------------------------------------------------

test('the deployed coordinator constructs the tool-observation runtime at startup', async () => {
  const { runtime } = await loadCoordinator();

  // The coordinator module was imported above, and its module body calls
  // constructToolObserverAtStartup(). If the construction were lazy —
  // deferred to the first announced tool call — this would be false until
  // a request arrived, and the capability would still be "reachable but
  // never constructed" on a coordinator that never sees an announcement.
  assert.equal(
    runtime.isToolObservationRuntimeConstructed(),
    true,
    'the coordinator must construct the observer at startup, not lazily on first use'
  );
});

test('the runtime is built with the REAL components, not the proxy factory placeholders', async () => {
  const { runtime } = await loadCoordinator();

  // `createToolObservationProxy` falls back to placeholder components
  // when the caller passes none:
  //   getTool: async () => null
  //   recordUnregisteredCall: async () => ({})
  //   logToolObservation: async () => {}
  // A proxy built on the placeholders is constructed and observes
  // nothing.
  const instance = runtime.getToolObservationRuntime();
  assert.ok(instance.proxy, 'a proxy must exist');
  assert.equal(typeof instance.proxy.registry.getTool, 'function');

  // The REAL catalogue answers for a known tool; the placeholder answers
  // null for EVERY tool, which makes every call a shadow candidate.
  const known = await instance.proxy.registry.getTool('exec:run');
  assert.ok(known, 'the real tool catalogue must know exec:run');

  // The COMPOSED sink writes a chain record as well as a tool log. The
  // proxy's own default logger implements only the latter two methods,
  // so a proxy built from the defaults could NEVER write a chain record.
  assert.equal(typeof instance.auditLogger.logToolObservation, 'function');
  assert.equal(typeof instance.auditLogger.logToolExecution, 'function');
  assert.equal(typeof instance.auditLogger.logDecision, 'function');
});

// ---------------------------------------------------------------------------
// 1b. The FACTORY forwards every option.
//
// `createToolObservationProxy` used to destructure a hand-picked list of
// options and pass only those to the constructor. Every option it did NOT
// name was silently dropped: `enableAST10Annotation`,
// `enableATLASAnnotation`, `enableAST06Annotation` and
// `enableAST08Annotation` never reached the constructor, so the
// annotation branches were unreachable REGARDLESS of the flag — the
// exact shape ADR-080 §3.2 records for this path.
//
// The credential-classification toggle was added to that list later, for
// the same reason: a name that is missing from the list is a name that
// dies. A hand-picked list is a place where a new option silently dies,
// so the list is now the whole object.
//
// This test is the control for that defect, and it is why the runtime
// builds its proxy through the FACTORY rather than through `new
// ToolObservationProxy(...)`: a factory nobody calls is a factory whose
// bugs nobody can reach.
// ---------------------------------------------------------------------------

test('the proxy factory forwards EVERY option to the constructor', () => {
  const { createToolObservationProxy } = require(
    path.join(REPO_ROOT, 'src', 'policies', 'tool-observation-proxy.js')
  );

  const toggles = [
    'enableAST10Annotation',
    'enableATLASAnnotation',
    'enableAST06Annotation',
    'enableAST08Annotation',
    'enableCredentialClassification',
    'enableEffectVerification',
  ];

  for (const toggle of toggles) {
    const proxy = createToolObservationProxy({ [toggle]: true });
    assert.equal(
      proxy[toggle],
      true,
      `the factory must forward ${toggle}; it was dropped, so the toggle was unreachable`
    );
  }
});

test('the runtime builds its proxy through the FACTORY, not the bare constructor', () => {
  // The control is a SPY on the factory, installed BEFORE the runtime
  // module is required — the runtime destructures
  // `createToolObservationProxy` at require time.
  //
  // Why this matters: a factory nobody calls is a factory whose bugs
  // nobody can reach. The hand-picked option list that dropped the
  // annotation toggles lived in the factory; while the runtime built
  // its proxy with `new ToolObservationProxy(...)`, that defect was
  // unreachable — i.e. unobservable, and therefore unfixable by anyone
  // reading the tree.
  //
  // THE REQUIRE CACHE IS RESTORED EXACTLY.
  //
  // An earlier version of this test deleted the runtime module from
  // `require.cache` and re-required it at the end. That created a
  // SECOND module instance with a SECOND singleton — so the coordinator
  // (which constructed its observer from the FIRST instance) and the
  // tests (which patched the SECOND) were operating on different
  // objects. Measured: the "the coordinator IGNORES a deny verdict"
  // control went GREEN under a coordinator that read the verdict,
  // because the deny was applied to an instance the coordinator never
  // used. A control that cannot fail is not a control.
  const proxyModulePath = path.join(REPO_ROOT, 'src', 'policies', 'tool-observation-proxy.js');
  const runtimeModulePath = path.join(REPO_ROOT, 'src', 'policies', 'tool-observation-runtime.js');

  const savedRuntime = require.cache[require.resolve(runtimeModulePath)];
  const savedProxy = require.cache[require.resolve(proxyModulePath)];

  delete require.cache[require.resolve(runtimeModulePath)];
  const proxyModule = require(proxyModulePath);
  const originalFactory = proxyModule.createToolObservationProxy;
  const calls = [];
  proxyModule.createToolObservationProxy = function (config) {
    calls.push(config);
    return originalFactory.call(this, config);
  };

  try {
    const freshRuntime = require(runtimeModulePath);
    freshRuntime.resetToolObservationRuntime();
    freshRuntime.getToolObservationRuntime();

    assert.ok(
      calls.length >= 1,
      'the runtime must build its proxy through createToolObservationProxy; ' +
      'a bare `new ToolObservationProxy(...)` leaves the factory dead code'
    );
  } finally {
    proxyModule.createToolObservationProxy = originalFactory;
    delete require.cache[require.resolve(runtimeModulePath)];
    delete require.cache[require.resolve(proxyModulePath)];
    // Restore the ORIGINAL module instances, so the singleton the
    // coordinator constructed at startup is the singleton everything
    // else sees.
    if (savedRuntime) require.cache[require.resolve(runtimeModulePath)] = savedRuntime;
    if (savedProxy) require.cache[require.resolve(proxyModulePath)] = savedProxy;
  }
});

// ---------------------------------------------------------------------------
// 2. An announcement produces an observation.
// ---------------------------------------------------------------------------

test('an announced tool call produces a tool observation', async () => {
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
// This control forces the verdict to be `false` and asserts the
// coordinator still answers 200. If the coordinator ever reads the
// verdict, this goes red.
// ---------------------------------------------------------------------------

test('the coordinator IGNORES a deny verdict — the observation is never a gate', async () => {
  const { runtime } = await loadCoordinator();

  // Force the observation to return a DENY verdict.
  //
  // The mutation is applied to the RUNTIME, not to the proxy: the
  // runtime hardcodes `allowed: true` in its return value and never
  // reads the proxy's verdict, so patching the proxy's method could
  // never make a deny reach the coordinator. Measured: the control was
  // VACUOUS — it stayed green with the coordinator reading the verdict.
  //
  // Patching the runtime is the strongest form of the mutation: it
  // makes the deny visible to the coordinator no matter which layer the
  // coordinator reads.
  const instance = runtime.getToolObservationRuntime();
  const original = instance.observeToolCall.bind(instance);
  instance.observeToolCall = async (...args) => ({
    ...(await original(...args)),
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
    instance.observeToolCall = original;
  }
});

// ---------------------------------------------------------------------------
// 5. Fail-open.
// ---------------------------------------------------------------------------

test('an observation failure does NOT break the coordinate response', async () => {
  const { runtime } = await loadCoordinator();
  const logger = runtime.getToolObservationRuntime().auditLogger;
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
// 7. The prefix parser is not a ReDoS (js/redos).
//
//    CodeQL flagged the original
//    `/^\[intercepted\s+([^\]]+)\]/i` as a POLYNOMIAL regular expression:
//    `\s+` and `[^\]]+` both match whitespace, so a problem that starts
//    `[intercepted ` and then carries many spaces is matched ambiguously
//    and backtracks quadratically. The problem text is UNCONTROLLED — it
//    comes straight off the wire — and the parser sits on the request
//    path of a service that must stay up.
//
//    The parser is now a hand-written forward scan with no backtracking.
//    These tests pin BOTH halves: the adversarial input is fast, and the
//    parser still accepts every shape the old regex accepted.
// ---------------------------------------------------------------------------

test('a whitespace-flooded problem does not stall the prefix parser', () => {
  const { parseInterceptedPrefix } = require(
    path.join(REPO_ROOT, 'src', 'policies', 'tool-announcement.js')
  );

  // The adversarial shape: the prefix, then a long run of whitespace, and
  // NO closing bracket. Under the old regex this is the quadratic case —
  // MEASURED: 20,000 spaces took 1,062ms and 50,000 took 5,902ms, because
  // `\s+` and `[^\]]+` both match whitespace and the match backtracks.
  // The hand-written scan is a single forward pass: 50,000 spaces takes
  // ~0.2ms.
  const flood = '[intercepted ' + ' '.repeat(50000);
  const started = process.hrtime.bigint();
  const result = parseInterceptedPrefix(flood);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;

  assert.equal(result, null, 'a flood of whitespace is not a tool name');
  assert.ok(
    elapsedMs < 1000,
    `the parse must be linear, not quadratic (took ${elapsedMs.toFixed(1)}ms)`
  );
});

test('the prefix parser accepts exactly the shapes the old regex accepted', () => {
  const { parseInterceptedPrefix } = require(
    path.join(REPO_ROOT, 'src', 'policies', 'tool-announcement.js')
  );

  // A corpus of inputs with the verdict the OLD regex produced, recorded
  // by hand. The old regex is NOT reproduced here: it is the thing this
  // change removes, and reproducing it would re-introduce the very
  // pattern CodeQL flagged (js/redos) into the test file.
  const corpus = [
    ['[intercepted exec] {"command":"ls"}', 'exec'],
    ['[INTERCEPTED exec] x', 'exec'],
    ['[intercepted\texec] x', 'exec'],
    ['[intercepted\nexec] x', 'exec'],
    ['[intercepted   exec   ] x', 'exec'],
    ['[intercepted exec] x', 'exec'],
    ['[intercepted a]b] x', 'a'],
    ['[intercepted  a b ] x', 'a b'],
    // No closing bracket, no name, no separator, not a prefix at all.
    ['[intercepted exec', null],
    ['[intercepted ] x', null],
    ['[intercepted]', null],
    ['[interceptedexec] x', null],
    ['[intercepted', null],
    ['not a prefix', null],
    ['', null],
  ];

  for (const [input, expected] of corpus) {
    assert.equal(
      parseInterceptedPrefix(input),
      expected,
      `unexpected verdict for ${JSON.stringify(input)}`
    );
  }
});
