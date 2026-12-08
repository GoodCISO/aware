// test/unit/scripts/capability-reachability.test.js
//
// The capability-reachability checker is a GUARD. A guard that cannot fail
// is worse than no guard, because it certifies a defect it cannot detect.
//
// These tests exist to prove three things:
//
//   1. The checker DETECTS the defect it exists to catch. The repo's own
//      defect — `createToolObservationProxy` has no runtime caller — is
//      used as the live specimen. If the checker ever reports that symbol
//      as reachable, the checker is broken and these tests fail.
//
//   2. The checker is NOT VACUOUS. Each analysis rule is exercised
//      against a synthetic source in which the rule MUST fire, and in
//      which it MUST NOT. A rule that never fires is not a rule.
//
//   3. The checker FAILS LOUDLY on a capability that is silently
//      unwired, and PASSES when the same capability is documented as
//      deliberately unwired. The difference between the two states is the
//      whole value of the manifest.
//
// The synthetic fixtures are the point: they let a test prove the checker
// CAN detect a defect, which a test that only runs the checker against the
// current (defective) tree cannot.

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
// (1) The checker detects the repo's ACTUAL defect — and now, its ACTUAL fix
// ===========================================================================

test('the checker reports the tool-observation proxy as REACHABLE (the fix landed)', async () => {
  const { runCensus } = await loadChecker();
  const { results } = runCensus(REPO_ROOT, MANIFEST);

  const proxy = results.find((r) => r.id === 'tool-observation-proxy');
  assert.ok(proxy, 'the proxy must be listed in the manifest');

  // The defect this card closed: `createToolObservationProxy` had no
  // runtime caller. The coordinator now constructs the proxy at startup
  // and routes announced tool calls through it, so the census MUST see
  // real live call sites.
  //
  // This assertion is the PROOF that the wiring is real, not decorative:
  // it is checked by walking the module graph from the DEPLOYED entry
  // points and looking for an actual call.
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

test('the checker still detects the repo\'s REAL unwired capability (non-vacuity control)', async () => {
  const { runCensus } = await loadChecker();
  const { results } = runCensus(REPO_ROOT, MANIFEST);

  // The non-vacuity control. Once the proxy became reachable, the proxy
  // itself can no longer be the specimen for "the checker still sees an
  // unwired capability" — a checker that reported everything reachable
  // would also pass that assertion. The specimen is now a capability
  // that is STILL genuinely unwired: the MCP adapter (ADR-051 — a
  // parser with no transport). If the census reported it as reachable,
  // the census would be measuring nothing.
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

test('a construction `new Foo()` is detected', async () => {
  const { analyzeModule, runtimeCalls } = await loadChecker();
  const analysis = analyzeModule('const p = new Proxy();\n');
  const calls = runtimeCalls(analysis);
  assert.equal(calls.has('Proxy'), true, 'a construction is a call');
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
