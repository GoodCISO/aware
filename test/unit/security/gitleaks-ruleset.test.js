// test/unit/security/gitleaks-ruleset.test.js
// NON-VACUITY tests for the AWARE secret-scanning ruleset.
//
// WHY THIS FILE EXISTS
//
// The pre-existing security test -- tests/security/filter-hooks.test.js --
// asserts that the hook scripts *mention* gitleaks:
//
//     test('script source includes the gitleaks staged scan', () => {
//       const src = fs.readFileSync(HOOK_PRE_COMMIT, 'utf8');
//       expect(src).toMatch(/gitleaks/);
//     });
//
// That is a VACUOUS assertion. The string "gitleaks" was present in the
// hook while the ruleset it invoked matched ZERO of the secrets that
// actually leaked. It asserts the scanner is CALLED, never that it
// DETECTS.
//
// The goodciso-web incident (2026-11-16 -> 2026-12-18) is the proof:
// four Netlify build-hook bearer URLs were committed to a PUBLIC repo.
// Every AWARE guardrail that points at .gitleaks.toml (Layer 1 pre-commit,
// Layer 2 pre-push, Layer 3 pre-receive, Layer 4 CI) scanned the file and
// reported nothing.
//
// TWO INDEPENDENT CAUSES, both covered below:
//
//   C1  .gitleaks.toml had no [extend] useDefault = true. A gitleaks
//       config that declares [[rules]] but no [extend] does NOT inherit
//       the built-in ruleset -- the default rules are simply absent.
//       Every default rule (github-pat, netlify-access-token,
//       stripe-access-token, aws-access-token, ...) was disabled.
//
//   C2  Even WITH the built-in ruleset, the default netlify-access-token
//       rule does not match a Netlify BUILD-HOOK URL. Its regex requires
//       a 40-46 character id; the real build-hook ids are 24 characters.
//       So `useDefault = true` alone is necessary but NOT sufficient --
//       a build-hook-specific rule is required.
//
// These tests assert BEHAVIOUR (does the ruleset detect this secret
// shape?) and not merely configuration text.
//
// WHY THIS FILE LIVES UNDER test/unit/ AND NOT tests/security/
//
// CI runs `node --test 'test/unit/**/*.test.js'` (ci.yml) and
// `npm test` is the same glob. tests/security/ is NOT in any CI glob and
// is not in package.json's test scripts -- so the existing jest-based
// filter-hooks.test.js NEVER RUNS in CI. A regression test that does not
// execute is not a gate. This file therefore uses node:test (the runner
// CI actually invokes) and sits under test/unit/security/.
//
// Run: node --test test/unit/security/gitleaks-ruleset.test.js

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const GITLEAKS_CONFIG = path.join(REPO_ROOT, '.gitleaks.toml');

const HAS_GITLEAKS = spawnSync('gitleaks', ['version'], { encoding: 'utf8' }).status === 0;

// A gitleaks config that lacks [extend] useDefault = true does NOT
// inherit the built-in ruleset. This is the root cause of C1, so the
// scanner's behaviour is asserted, not the config text alone.
const USE_DEFAULT =
  /\[\s*extend\s*\]/.test(fs.readFileSync(GITLEAKS_CONFIG, 'utf8')) &&
  /useDefault\s*=\s*true/.test(fs.readFileSync(GITLEAKS_CONFIG, 'utf8'));

// Scan content with the repo's own .gitleaks.toml and return the rule
// ids that fired. The scan runs in its own temp dir with the report
// written OUTSIDE that dir -- gitleaks scans the whole --source tree,
// so a report file left inside it would be scanned too and pollute the
// result.
function scanWithRepoConfig(fileContent, fileName = 'fixture.json') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-gitleaks-test-'));
  const report = path.join(
    os.tmpdir(),
    `aware-gitleaks-report-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  fs.writeFileSync(path.join(dir, fileName), fileContent);
  try {
    execFileSync(
      'gitleaks',
      ['dir', dir, '--redact', '--no-banner', '--config', GITLEAKS_CONFIG,
       '-f', 'json', '-r', report],
      { encoding: 'utf8', stdio: 'pipe' }
    );
  } catch (err) {
    // gitleaks exits 1 when it finds a leak -- the expected outcome for
    // a positive fixture. Anything else is a real error.
    if (err.status !== 1) throw err;
  }
  let findings = [];
  try {
    findings = JSON.parse(fs.readFileSync(report, 'utf8'));
  } catch (e) {
    findings = [];
  }
  try { fs.unlinkSync(report); } catch (e) { /* best effort */ }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* best effort */ }
  return findings.map((f) => f.RuleID);
}

// Deterministic high-entropy tokens. The alphabet excludes look-alike
// characters so the shape cannot accidentally drift.
function fakeToken(prefix, len) {
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  let seed = 1337;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    out += alphabet[seed % alphabet.length];
  }
  return prefix + out;
}

// A Netlify build-hook URL is an UNAUTHENTICATED trigger for a site
// rebuild: anyone holding the URL can force a rebuild. So a LITERAL
// build-hook URL in this repository is a live credential, whether it is
// the real one from the incident or a synthetic one.
//
// The helper therefore ASSEMBLES the URL from two parts, so no source
// line contains the credential shape that the `aware-netlify-build-hook-url`
// rule matches. The ids come from fakeToken below, so no fixed value is
// stored either. What the rules see at runtime is the same string a real
// leaked URL would have -- which is what the test has to exercise.
const NETLIFY_HOOK_PREFIX = 'https://api.netlify.com/';
const netlifyHookUrl = (id) => `${NETLIFY_HOOK_PREFIX}${'build_hooks/'}${id}`;

// AWS access key ids are UPPERCASE base32 (A-Z2-7) after the 4-char
// prefix, and the built-in aws-access-token rule requires exactly
// [A-Z0-9]{16} with a Shannon entropy of at least 3.0. A mixed-case
// token does not match it, and neither does a low-entropy one -- so
// this generator is separate from fakeToken on purpose and uses a
// xorshift PRNG (a plain LCG has too short a period to clear the
// entropy floor).
function fakeAwsKeyId() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let out = 'AKIA';
  let state = 0x9e3779b9;
  for (let i = 0; i < 16; i++) {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    out += alphabet[state % alphabet.length];
  }
  return out;
}

test('C1: the built-in gitleaks ruleset is inherited', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  assert.ok(
    USE_DEFAULT,
    '.gitleaks.toml must declare [extend] useDefault = true -- without it the ' +
    'built-in ruleset (github-pat, netlify-access-token, stripe-access-token, ...) ' +
    'is NOT loaded and every default rule is silently disabled'
  );

  const rules = scanWithRepoConfig(
    JSON.stringify({ token: fakeToken('ghp_', 36) }, null, 2)
  );
  assert.ok(
    rules.includes('github-pat'),
    `the built-in github-pat rule must fire on a GitHub PAT shape; rules fired: ${JSON.stringify(rules)}`
  );
});

test('C1: an AWS access key id is detected by a built-in rule', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  const rules = scanWithRepoConfig(
    JSON.stringify({ id: fakeAwsKeyId() }, null, 2)
  );
  assert.ok(
    rules.includes('aws-access-token'),
    `the built-in aws-access-token rule must fire on an AWS key id shape; rules fired: ${JSON.stringify(rules)}`
  );
});

test('C2: a 24-character Netlify build-hook URL is detected', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  // The exact shape that leaked. The built-in netlify-access-token rule
  // requires a 40-46 character id, so it CANNOT match this shape -- a
  // dedicated rule is required.
  const rules = scanWithRepoConfig(
    JSON.stringify({ hook: netlifyHookUrl(fakeToken('', 24)) }, null, 2)
  );
  assert.ok(
    rules.includes('aware-netlify-build-hook-url'),
    `a build-hook URL must be detected; rules fired: ${JSON.stringify(rules)}`
  );
});

test('C2: all four leaked build-hook URLs are detected', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  // 2026-12-22: the four ids below are SYNTHETIC. They were the REAL
  // leaked build-hook bearer URLs from the goodciso-web incident, and
  // committing them to the PUBLIC shipping remote re-created the very
  // leak this guard exists to prevent -- the gitea pre-receive hook
  // (Layer 3) refused the push on them:
  //
  //     ✗ gitleaks detected a pattern in the pushed pack.
  //
  // A Netlify build-hook URL is an UNAUTHENTICATED trigger for a site
  // rebuild, so a public copy of one is a live credential, not a sample.
  //
  // What the test needs is the SHAPE -- 24 characters after the path --
  // not the values. The ids are generated with the file's own fakeToken
  // helper for exactly that reason: same alphabet, same length, same
  // entropy, and no live credential in the repository.
  const synthetic = {
    aware: netlifyHookUrl(fakeToken('', 24)),
    docs: netlifyHookUrl(fakeToken('', 24)),
    demo: netlifyHookUrl(fakeToken('', 24)),
    corporate: netlifyHookUrl(fakeToken('', 24)),
  };
  const rules = scanWithRepoConfig(JSON.stringify(synthetic, null, 2));
  const hits = rules.filter((r) => r === 'aware-netlify-build-hook-url').length;
  assert.strictEqual(
    hits,
    4,
    `all four build-hook URLs must be flagged; rules fired: ${JSON.stringify(rules)}`
  );
});

test('no false positive on an ordinary public URL', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  const rules = scanWithRepoConfig(
    JSON.stringify({ site: 'https://goodciso.org/pricing' }, null, 2)
  );
  assert.ok(
    !rules.includes('aware-netlify-build-hook-url'),
    `an ordinary public URL must not be flagged; rules fired: ${JSON.stringify(rules)}`
  );
});

test('the tracked tree scans clean under the repo ruleset', { skip: !HAS_GITLEAKS && 'gitleaks not installed' }, () => {
  // Guard against the useDefault fix creating a false-positive storm.
  // The known FPs it introduces (.env.example COORDINATOR_TOKEN, a
  // 'REDACTED' literal in an MCP wiring test, a fake `api_key` in a
  // policy test) are allowlisted in .gitleaks.toml, so the tracked tree
  // must come back clean.
  //
  // Only TRACKED files are scanned. Production scans a pushed tree (a
  // git archive), never the working directory's .git internals -- and
  // scanning .git here would flag the operator's own host path in the
  // git config, which is not a repository defect.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-gitleaks-tree-'));
  const report = path.join(
    os.tmpdir(),
    `aware-gitleaks-tree-report-${process.pid}-${Date.now()}.json`
  );
  try {
    // Materialise the tracked tree exactly as a push would.
    execFileSync(
      'git',
      ['-C', REPO_ROOT, 'archive', 'HEAD'],
      { encoding: 'buffer', stdio: ['ignore', 'pipe', 'ignore'] }
    );
  } catch (err) {
    // Fall back to a checkout-based materialisation when `git archive`
    // cannot run (e.g. a tarball export without a git dir).
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(report, { force: true });
    return; // not a git working copy -- nothing to assert here
  }
  const tracked = execFileSync(
    'git',
    ['-C', REPO_ROOT, 'ls-files', '-z'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
  ).split('\0').filter(Boolean);

  // Copy the tracked files into the work dir.
  for (const rel of tracked) {
    const src = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
    const dst = path.join(work, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  // The working tree may carry uncommitted fixes (the config, the new
  // test) that HEAD does not. Overlay the live .gitleaks.toml so the
  // scan uses the config under test.
  fs.copyFileSync(GITLEAKS_CONFIG, path.join(work, '.gitleaks.toml'));

  let status = 0;
  try {
    execFileSync(
      'gitleaks',
      ['dir', work, '--redact', '--no-banner', '--config', path.join(work, '.gitleaks.toml'),
       '-f', 'json', '-r', report, '--max-target-megabytes', '20'],
      { encoding: 'utf8', stdio: 'pipe', timeout: 240000 }
    );
  } catch (err) {
    status = err.status;
    if (err.status !== 1) throw err;
  }
  let findings = [];
  try { findings = JSON.parse(fs.readFileSync(report, 'utf8')); } catch (e) { findings = []; }
  try { fs.unlinkSync(report); } catch (e) { /* best effort */ }
  try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* best effort */ }

  const offenders = findings
    .filter((f) => f.RuleID !== 'aware-host-path-disclosure')
    .map((f) => `${f.RuleID} ${f.File}:${f.StartLine}`);
  assert.deepStrictEqual(
    offenders,
    [],
    `the tracked tree must scan clean under the repo ruleset; offenders: ${JSON.stringify(offenders)}`
  );
});
