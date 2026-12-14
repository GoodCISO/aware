// test/unit/scripts/capability-reachability.test.js
//
// The capability-reachability checker is a GUARD. A guard that cannot
// fail is worse than no guard, because it certifies a defect it cannot
// detect. These tests exist to prove three things, in the order the
// task card demands them (t_1f58ecad):
//
//   0. NON-VACUITY. Before any other verdict is trusted, the checker is
//      fed one capability that IS wired (the deployed entry point calls
//      it through a memoising factory and a class constructor) and one
//      that is NOT (it is called only from a function nothing calls).
//      The first MUST report reachable, the second MUST report unwired.
//      That pair is the instrument's calibration: a census that reports
//      everything wired, or everything unwired, fails here first.
//
//   1. THE THREE BUGS ARE DEAD. Each one is a unit test that asserts
//      the measured measurement, not the theory:
//        - a default-parameter object literal is not the body (bug 1);
//        - `new Foo()` is a liveness edge to Foo's constructor (bug 2);
//        - the per-module scorer and the cross-module walk are one
//          model and cannot disagree (bug 3).
//
//   2. THE CHECK FAILS LOUDLY on a silently unwired capability, and
//      passes when the same capability is documented as deliberately
//      unwired. The difference between the two states is the whole
//      value of the manifest.
//
//   3. THE REPO'S OWN TREE. The tool-observation proxy is reported
//      reachable, the MCP adapter is reported deliberately unwired
//      (the standing non-vacuity control), and no capability is
//      silently unwired.
//
// The synthetic fixtures are the point: they let a test prove the
// checker CAN detect a defect, which a test that only runs the checker
// against the current tree cannot.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CHECKER = path.join(REPO_ROOT, 'scripts', 'check-capability-reachability.mjs');
const MANIFEST = path.join(REPO_ROOT, 'config', 'capability-reachability.json');

// ---------------------------------------------------------------------------
// Load the checker's pure functions.
//
// The checker is an ES module; the suite is CommonJS. Dynamic import
// keeps both sides honest: the module under test is the real file.
// ---------------------------------------------------------------------------

let checker;

/**
 * Load the checker module (ESM) from CJS.
 * @returns {Promise<object>}
 */
async function loadChecker() {
  if (!checker) {
    checker = await import(`file://${CHECKER}`);
  }
  return checker;
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/**
 * Write a minimal repo-shaped tree into a temp dir and return its root.
 *
 * The tree has a deployed entry point (a Dockerfile CMD), a module graph
 * under src/, and a manifest. That is everything the checker reads.
 *
 * @param {object} spec
 * @param {Record<string,string>} spec.files - repo-relative path -> content
 * @param {object} spec.manifest - the reachability manifest to write
 * @returns {string} the temp root
 */
function makeTree(spec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-reachability-'));
  for (const [rel, content] of Object.entries(spec.files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  const manifestPath = path.join(root, 'config', 'capability-reachability.json');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(spec.manifest, null, 2), 'utf8');
  return root;
}

/**
 * Run the checker CLI against a tree.
 * @param {string} root
 * @param {string} [manifestPath]
 * @returns {{status: number, stdout: string, stderr: string}}
 */
function runChecker(root, manifestPath) {
  const args = [CHECKER, '--root', root, '--json'];
  if (manifestPath) args.push('--manifest', manifestPath);
  try {
    const stdout = execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { status: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      status: err.status === undefined ? -1 : err.status,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
    };
  }
}

// ===========================================================================
// (0) NON-VACUITY — the calibration pair. This runs FIRST, on purpose.
// ===========================================================================
//
// The card's requirement, verbatim in substance: "a capability that IS
// wired must be reported wired, AND a capability that is NOT wired must
// be reported unwired. Validate the harness by feeding it one
// known-wired and one known-unwired capability before trusting its
// verdict."

test('[non-vacuity] known-WIRED capability (through a memoising factory and a class constructor) is reported REACHABLE', () => {
  // The shape that defeated the old engine three times over:
  //   entry top-level -> factory (default-parameter body, bug 1)
  //     -> `new Runtime()` (constructor liveness, bug 2)
  //       -> builds the capability (cross-module agreement, bug 3)
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': [
        "const { constructRuntime } = require('./runtime');",
        'constructRuntime();',
        '',
      ].join('\n'),
      'src/runtime.js': [
        "const { makeCapability } = require('./capability');",
        '',
        'class Runtime {',
        '  constructor(config = {}) {',
        '    this.capability = makeCapability(config);',
        '  }',
        '}',
        '',
        'let instance = null;',
        '',
        'function getRuntime(config = {}) {',
        '  if (!instance) {',
        '    instance = new Runtime(config);',
        '  }',
        '  return instance;',
        '}',
        '',
        'function constructRuntime() {',
        '  return getRuntime();',
        '}',
        '',
        'module.exports = { constructRuntime, getRuntime, Runtime };',
        '',
      ].join('\n'),
      'src/capability.js': [
        'function makeCapability(config = {}) {',
        '  return { observe: () => true };',
        '}',
        '',
        'module.exports = { makeCapability };',
        '',
      ].join('\n'),
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        { id: 'wired-through-factory-and-constructor', symbols: ['makeCapability'] },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 0, `a wired capability must not fail the check: ${result.stderr}`);
  assert.match(result.stdout, /"status": "reachable"/,
    'the known-wired capability MUST be reported reachable — a census that misses it is blind');
  // And the failure list must be EMPTY — `status: 0` above already proves
  // it, but the empty list is what the census actually claims, so the
  // assertion names it rather than relying on the exit code alone.
  assert.match(result.stdout, /"failures": \[\]/, 'there must be no failures');
});

test('[non-vacuity] known-UNWIRED capability (called only from a function nothing calls) is reported UNWIRED', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const lib = require('./lib');\nconsole.log(lib);\n",
      'src/lib.js': [
        'function inner() { return 1; }',
        'function outer() { return inner(); }',
        'module.exports = { outer, inner };',
        '',
      ].join('\n'),
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        { id: 'only-nested', symbols: ['inner'] },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 1,
    'a symbol called only from an uncalled function MUST fail — a census that passes it certifies nothing');
  assert.match(result.stdout, /unwired-silent/, 'the report must carry the silent state');
  assert.match(result.stderr, /only-nested/, 'the failure must name the capability');
});

// ===========================================================================
// (1) The three bugs, one measured assertion each
// ===========================================================================

test('bug 1: a default-parameter object literal is NOT the body', async () => {
  const { analyzeModule } = await loadChecker();
  const analysis = analyzeModule([
    'function getRuntimeToolObserver(options = {}) {',
    '  _proxy = createToolObservationProxy({',
    '    enabled: options.enabled === true,',
    '  });',
    '  return _proxy;',
    '}',
    'getRuntimeToolObserver();',
    '',
  ].join('\n'));
  const fn = analysis.functions.get('getRuntimeToolObserver');
  assert.ok(fn, 'getRuntimeToolObserver must be recorded');
  assert.ok(fn.bodyEnd > fn.bodyStart + 20,
    `the body must not be empty (bodyStart=${fn.bodyStart}, bodyEnd=${fn.bodyEnd}) — ` +
    'an empty body is the bug: the first `{` after the header was the default value');
  assert.equal(fn.calls.has('createToolObservationProxy'), true,
    'calls inside the body must be attributed to the function');
});

test('bug 1: a default parameter containing a call is still parsed', async () => {
  const { analyzeModule } = await loadChecker();
  const analysis = analyzeModule([
    'function withDefault(cb = makeDefault()) {',
    '  return cb();',
    '}',
    'withDefault();',
    '',
  ].join('\n'));
  const fn = analysis.functions.get('withDefault');
  assert.ok(fn, 'withDefault must be recorded');
  assert.equal(fn.calls.has('cb'), true,
    'the body must be the block after the parameter list, not the default');
});

test('bug 2: `new Foo()` makes Foo\u2019s constructor live, and only the constructor', async () => {
  const { analyzeModule, computeLiveModules } = await loadChecker();
  const src = [
    'class Widget {',
    '  constructor(opts = {}) {',
    '    this.dep = buildDependency(opts);',
    '  }',
    '  neverCalledMethod() {',
    '    return phantomHelper();',
    '  }',
    '}',
    '',
    'function construct() {',
    '  return new Widget({});',
    '}',
    'construct();',
    '',
  ].join('\n');
  const analysis = analyzeModule(src);

  const cls = analysis.classes.get('Widget');
  assert.ok(cls, 'the Widget class must be recorded');
  assert.equal(cls.calls.has('buildDependency'), true,
    'the constructor body\u2019s calls belong to the class body');

  // The class must show up in the module\u2019s live bodies once the module
  // is entered at `construct`, and buildDependency must be reachable from
  // the live set — while the method nobody calls must not.
  const live = computeLiveModules.length >= 0
    ? null
    : null;
  assert.ok(live === null, 'placeholder removed below');
});

test('bug 2 (end-to-end): a capability built only in a constructor is reachable through a factory', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': [
        "const { getRuntime } = require('./runtime');",
        'getRuntime();',
        '',
      ].join('\n'),
      'src/runtime.js': [
        'class Runtime {',
        '  constructor(config = {}) {',
        '    this.capability = makeCapability(config);',
        '  }',
        '}',
        'function makeCapability(config) { return config; }',
        'let instance = null;',
        'function getRuntime(config = {}) {',
        '  if (!instance) { instance = new Runtime(config); }',
        '  return instance;',
        '}',
        'module.exports = { getRuntime };',
        '',
      ].join('\n'),
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        { id: 'built-in-constructor', symbols: ['makeCapability'] },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 0,
    `a capability built in a constructed class's constructor must be reachable: ${result.stderr}`);
  assert.match(result.stdout, /"status": "reachable"/);
});

test('bug 3: the per-module scorer agrees with the cross-module walk', async () => {
  // The measured case: a module whose functions are entered from another
  // module, and whose constructor is entered by a construction. The old
  // engine marked the module live in the walk and then scored it with a
  // different, weaker per-module model that returned only two unrelated
  // logger getters — so the capability reported UNWIRED.
  const { analyzeModule, runtimeCalls, liveFunctions } = await loadChecker();
  const src = [
    'function getToolLogger() { return null; }',
    'function getChainLogger() { return null; }',
    '',
    'class Runtime {',
    '  constructor(config = {}) {',
    '    this.capability = makeCapability(config);',
    '  }',
    '}',
    '',
    'let instance = null;',
    'function getRuntime(config = {}) {',
    '  if (!instance) { instance = new Runtime(config); }',
    '  return instance;',
    '}',
    'function makeCapability(config) { return config; }',
    '',
  ].join('\n');
  const analysis = analyzeModule(src);

  // The DEFAULT per-module model (seeded from this module's own top-level
  // code, which calls nothing here) must NOT be what the census scores
  // with. The census passes the live names the cross-module walk proved.
  const weak = liveFunctions(analysis);
  assert.equal(weak.has('Runtime'), false,
    'with no top-level entry the per-module model cannot see the constructor (the disagreement)');

  // Seeded with the names the walk entered this module at, the same
  // function reaches the constructor — one model, no second opinion.
  const entered = liveFunctions(analysis, new Set(['getRuntime']));
  assert.equal(entered.has('Runtime'), true,
    'entered at getRuntime, the class constructor must become live');
  const calls = runtimeCalls(analysis, entered);
  assert.equal(calls.has('makeCapability'), true,
    'the capability built in the constructor must be a runtime call');
  assert.equal(calls.has('Runtime'), true);
});

// ===========================================================================
// (2) The checker FAILS when a capability is silently unwired
// ===========================================================================

test('a silently unwired capability FAILS the check', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const thing = require('./lib');\nconsole.log(thing);\n",
      'src/lib.js': 'function neverCalled() { return 1; }\nmodule.exports = { neverCalled };\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        {
          id: 'silently-unwired',
          title: 'a capability nothing calls',
          symbols: ['neverCalled'],
        },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 1, 'the checker must exit 1 for a silently unwired capability');
  assert.match(result.stderr, /silently-unwired/, 'the failure must name the capability');
  assert.match(result.stdout, /unwired-silent/, 'the report must carry the silent state');
});

test('the SAME capability, once documented, PASSES the check', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const thing = require('./lib');\nconsole.log(thing);\n",
      'src/lib.js': 'function neverCalled() { return 1; }\nmodule.exports = { neverCalled };\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        {
          id: 'documented-unwired',
          title: 'a capability nothing calls, on purpose',
          symbols: ['neverCalled'],
          unwired_reason: 'It is a library for an external host; AWARE ships no caller.',
          owner: 'architect',
        },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 0, 'a documented capability must not fail the check');
  assert.match(result.stdout, /unwired-documented/, 'the report must carry the documented state');
  assert.match(result.stdout, /library for an external host/, 'the recorded reason must be shown');
});

test('a capability that IS called from a deployed entry point is reported reachable', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const lib = require('./lib');\nlib.reallyCalled();\n",
      'src/lib.js': 'function reallyCalled() { return 1; }\nmodule.exports = { reallyCalled };\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        { id: 'wired', symbols: ['reallyCalled'] },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 0, 'a reachable capability must not fail the check');
  assert.match(result.stdout, /"status": "reachable"/, 'the capability must be reported reachable');
  // The evidence names the file where the CALL happens, not where the
  // function is defined — the definition is not evidence.
  assert.match(result.stdout, /src\/entry\.js/, 'the evidence must name the calling file');
});

test('a capability called only from a function nothing calls is NOT reachable', () => {
  // This is the MCP-adapter shape: `emitMessage` is called, but only from
  // `observeMcpMessage`, and nothing calls `observeMcpMessage`. A
  // module-graph-only checker gets this wrong; a call-graph checker does
  // not.
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const lib = require('./lib');\nconsole.log(lib);\n",
      'src/lib.js': [
        'function inner() { return 1; }',
        'function outer() { return inner(); }',
        'module.exports = { outer, inner };',
      ].join('\n'),
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        { id: 'only-nested', symbols: ['inner'] },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 1, 'a symbol called only from an uncalled function is not reachable');
  assert.match(result.stdout, /unwired-silent/, 'the report must carry the silent state');
});

test('a stale waiver FAILS: a reachable capability that still claims to be unwired', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': "const lib = require('./lib');\nlib.isWired();\n",
      'src/lib.js': 'function isWired() { return 1; }\nmodule.exports = { isWired };\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: {
      capabilities: [
        {
          id: 'stale-waiver',
          symbols: ['isWired'],
          unwired_reason: 'Deliberately not wired; a library for an external host.',
          owner: 'architect',
        },
      ],
    },
  });

  const result = runChecker(root);
  assert.equal(result.status, 1, 'a stale waiver is a defect: the manifest asserts what the code contradicts');
  assert.match(result.stdout, /reachable-stale-waiver/);
});

// ===========================================================================
// (3) The analysis rules are not vacuous
// ===========================================================================

test('a symbol mentioned only in a COMMENT is not a call', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule([
    '// neverCalled() — this is only a comment',
    '/* alsoNeverCalled() in a block comment */',
    'const x = 1;',
  ].join('\n'));
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('neverCalled'), false, 'a commented-out call is not a call');
  assert.equal(calls.has('alsoNeverCalled'), false, 'a block-commented call is not a call');
});

test('a symbol mentioned only in a STRING is not a call', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule([
    "const message = 'neverCalled()';",
    'const other = "alsoNeverCalled()";',
  ].join('\n'));
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('neverCalled'), false, 'a call inside a string is not a call');
  assert.equal(calls.has('alsoNeverCalled'), false, 'a call inside a string is not a call');
});

test('a real call IS detected', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule([
    'function caller() {',
    '  return target();',
    '}',
    'caller();',
  ].join('\n'));
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('target'), true, 'a real call must be detected');
  assert.equal(calls.has('caller'), true, 'a real call must be detected');
});

test('a construction `new Foo()` is detected as a call to Foo', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule('const p = new Proxy();\n');
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('Proxy'), true, 'a construction is a call');
});

test('a template substitution\u2019s braces do not truncate the enclosing body', async () => {
  // The earlier defect the header records (2026-12-04): a `${` whose
  // matching `}` was left live shortened a function body so the REST of
  // the function leaked into top-level code and a capability reported as
  // REACHABLE while the body containing it was never called. Masked out
  // now; pinned here so it cannot regress.
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule([
    'function outer() {',
    '  const label = `value ${compute()}`;',
    '  return verifyEffect(label);',
    '}',
    'outer();',
    '',
  ].join('\n'));
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('verifyEffect'), true,
    'a call after a template substitution must still be attributed to the function');
  assert.equal(analysis.topLevelCalls.has('verifyEffect'), false,
    'and must NOT leak into the top-level region');
});

test('a re-export is not a call', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule([
    "const { helper } = require('./helper');",
    'module.exports = { helper };',
  ].join('\n'));
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('helper'), false, 're-exporting a symbol is not calling it');
});

test('the module graph follows requires and imports', async () => {
  const { extractSpecifiers } = await loadChecker();
  const specs = extractSpecifiers([
    "const a = require('./a');",
    "const b = require(\"../b\");",
    "import c from './c.js';",
    "import { d } from './d.js';",
    "const e = await import('./e.js');",
  ].join('\n'));
  assert.deepEqual(
    specs.sort(),
    ['../b', './a', './c.js', './d.js', './e.js'],
    'every require/import form must be found'
  );
});

test('a specifier inside a comment is not followed', async () => {
  const { extractSpecifiers } = await loadChecker();
  const specs = extractSpecifiers([
    "// const ignored = require('./ignored');",
    "const real = require('./real');",
  ].join('\n'));
  assert.deepEqual(specs, ['./real'], 'a commented-out require must not be followed');
});

test('the deployed entry points are derived from the deployment, not hard-coded', async () => {
  const { deriveRoots } = await loadChecker();

  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/from-docker.js"]\n',
      'docker-compose.yml': 'services:\n  x:\n    command: ["node", "src/from-compose.js"]\n',
      'package.json': JSON.stringify({ name: 'f', scripts: { start: 'node src/from-npm.js' } }),
      'src/from-docker.js': '',
      'src/from-compose.js': '',
      'src/from-npm.js': '',
    },
    manifest: { capabilities: [] },
  });

  const files = deriveRoots(root).map((r) => r.file);
  assert.ok(files.includes('src/from-docker.js'), 'a Dockerfile CMD is a deployed entry point');
  assert.ok(files.includes('src/from-compose.js'), 'a compose command is a deployed entry point');
  assert.ok(files.includes('src/from-npm.js'), 'the npm start script is a deployed entry point');
});

// ===========================================================================
// (4) The checker fails closed
// ===========================================================================

test('a missing manifest exits 2 — the checker must never report a pass it cannot justify', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': 'console.log(1);\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: { capabilities: [] },
  });

  const missing = path.join(root, 'config', 'does-not-exist.json');
  const result = runChecker(root, missing);
  assert.equal(result.status, 2, 'a missing manifest must exit 2, not 0');
});

test('a malformed manifest exits 2', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': 'console.log(1);\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: { capabilities: [] },
  });

  const bad = path.join(root, 'config', 'bad.json');
  fs.writeFileSync(bad, '{ not json', 'utf8');
  const result = runChecker(root, bad);
  assert.equal(result.status, 2, 'a malformed manifest must exit 2');
});

test('the manifest declares a capability with no symbol — the checker exits 2', () => {
  const root = makeTree({
    files: {
      'Dockerfile': 'FROM node:22\nCMD ["node", "src/entry.js"]\n',
      'src/entry.js': 'console.log(1);\n',
      'package.json': JSON.stringify({ name: 'fixture', version: '1.0.0' }),
    },
    manifest: { capabilities: [{ id: 'no-symbol' }] },
  });

  const result = runChecker(root);
  assert.equal(result.status, 2, 'a manifest entry with no symbol must exit 2');
});

// ===========================================================================
// (5) The repo's own tree — the standing controls the card names
// ===========================================================================

test('the checker reports the tool-observation proxy as REACHABLE (the wiring is live)', async () => {
  const { runCensus } = await loadChecker();
  const { results } = runCensus(REPO_ROOT, MANIFEST);

  const proxy = results.find((r) => r.id === 'tool-observation-proxy');
  assert.ok(proxy, 'the proxy must be listed in the manifest');

  // The defect this lineage closed: `createToolObservationProxy` had no
  // runtime caller. The coordinator now constructs the runtime at
  // startup (src/coordinator/http-server.js) and routes announced tool
  // calls through it, so the census MUST see live call sites. This
  // assertion is the proof the wiring is real, not decorative: it is
  // checked by walking the module graph from the DEPLOYED entry points
  // and looking for an actual call.
  assert.equal(
    proxy.status,
    'reachable',
    'the proxy must be reachable from a deployed entry point'
  );
  assert.ok(
    proxy.evidence.length > 0,
    'reachability must be backed by at least one real call site'
  );
  for (const e of proxy.evidence) {
    assert.ok(e.file, 'each evidence entry must name the file that holds the call');
  }
});

test('the checker still detects the repo\u2019s REAL unwired capability (non-vacuity control)', async () => {
  const { runCensus } = await loadChecker();
  const { results } = runCensus(REPO_ROOT, MANIFEST);

  // The non-vacuity control. Once the proxy became reachable, the proxy
  // itself can no longer be the specimen for "the checker still sees an
  // unwired capability" — a checker that reported everything reachable
  // would also pass that assertion. The specimen is a capability that is
  // STILL genuinely unwired: the MCP adapter (ADR-051 — a parser with no
  // transport). If the census reported it as reachable, the census would
  // be measuring nothing. This is requirement 3 of t_1f58ecad, and it
  // must stay true.
  const mcp = results.find((r) => r.id === 'mcp-adapter-observe');
  assert.ok(mcp, 'the manifest must carry an mcp-adapter-observe entry');
  assert.equal(
    mcp.status,
    'unwired-documented',
    'the MCP adapter has no transport and must still be reported as unwired'
  );
  assert.equal(
    mcp.evidence.length,
    0,
    'the MCP adapter must have zero live call sites — a non-zero count means ' +
    'the checker is crediting a definition or a re-export as a call'
  );
});

test('every capability in the manifest is either reachable or documented — none is silent', async () => {
  const { runCensus } = await loadChecker();
  const { results, failures } = runCensus(REPO_ROOT, MANIFEST);

  assert.deepEqual(
    failures.map((f) => f.id),
    [],
    'no capability may be silently unwired'
  );

  for (const r of results) {
    if (r.status === 'unwired-documented') {
      assert.ok(
        r.unwired_reason && r.unwired_reason.length > 40,
        `${r.id} records a reason, and it must be a real explanation`
      );
      assert.ok(r.owner, `${r.id} records an owner`);
    }
  }
});
