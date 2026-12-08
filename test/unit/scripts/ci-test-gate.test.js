/**
 * The CI regression gate: `scripts/ci-test-gate.mjs`.
 *
 * Card t_c3a530e7. The AWARE unit suite has never been green — it has
 * measured, environmental, pre-existing failures. So the CI gate cannot
 * require "all green" (a permanently-red required check is a check that
 * gets disabled). It requires NO REGRESSION against a recorded baseline.
 *
 * These tests cover the property that matters: the gate must FAIL on a
 * failure that is not in the baseline, and PASS on the known failures. A
 * gate that cannot fail is a gate that proves nothing.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const GATE = join(REPO_ROOT, 'scripts/ci-test-gate.mjs');

function tmp() {
  return mkdtempSync(join(tmpdir(), 'aware-ci-gate-'));
}

/** Run the gate over a synthetic TAP file. Returns {status, stdout}. */
function runGate(tapText, extraArgs = []) {
  const dir = tmp();
  try {
    const tap = join(dir, 'out.tap');
    writeFileSync(tap, tapText);
    try {
      const stdout = execFileSync(
        'node',
        [GATE, '--tap-file', tap, ...extraArgs],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      );
      return { status: 0, stdout };
    } catch (err) {
      return {
        status: err.status ?? 1,
        stdout: `${err.stdout ?? ''}${err.stderr ?? ''}`,
      };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const KNOWN = 'rlm schema: validates against draft-07 metaschema';

test('a TAP file with no failures passes the gate', () => {
  const tap = ['ok 1 - something', '# tests 1', '# pass 1', '# fail 0', ''].join('\n');
  const r = runGate(tap, ['--mode=enforce']);
  assert.equal(r.status, 0, `expected pass, got:\n${r.stdout}`);
});

test('a failure that IS in the baseline passes the gate', () => {
  const tap = [`not ok 1 - ${KNOWN}`, '# tests 1', '# pass 0', '# fail 1', ''].join('\n');
  const r = runGate(tap, ['--mode=enforce']);
  assert.equal(r.status, 0, `expected pass, got:\n${r.stdout}`);
});

test('a failure that is NOT in the baseline FAILS the gate', () => {
  const tap = [
    'not ok 1 - A BRAND NEW REGRESSION',
    '# tests 1',
    '# pass 0',
    '# fail 1',
    '',
  ].join('\n');
  const r = runGate(tap, ['--mode=enforce']);
  assert.equal(r.status, 1, `expected failure, got:\n${r.stdout}`);
  assert.match(r.stdout, /A BRAND NEW REGRESSION/);
  assert.match(r.stdout, /regression/i);
});

test('a known failure PLUS a new failure still fails', () => {
  // The gate must not pass merely because a known failure is present.
  const tap = [
    `not ok 1 - ${KNOWN}`,
    'not ok 2 - A BRAND NEW REGRESSION',
    '# tests 2',
    '# pass 0',
    '# fail 2',
    '',
  ].join('\n');
  const r = runGate(tap, ['--mode=enforce']);
  assert.equal(r.status, 1, `expected failure, got:\n${r.stdout}`);
});

test('report mode never fails the build, even on a regression', () => {
  const tap = ['not ok 1 - A BRAND NEW REGRESSION', '# fail 1', ''].join('\n');
  const r = runGate(tap, ['--mode=report']);
  assert.equal(r.status, 0, `expected pass in report mode, got:\n${r.stdout}`);
  assert.match(r.stdout, /A BRAND NEW REGRESSION/);
});

test('a missing TAP file is an environment error, not a pass', () => {
  const r = runGate('', ['--tap-file', '/definitely/not/here.tap', '--mode=enforce']);
  // The gate must not silently succeed when it could not measure anything.
  assert.notEqual(r.status, 0);
});

test('an unknown mode is rejected', () => {
  const tap = '# fail 0\n';
  const r = runGate(tap, ['--mode=bogus']);
  assert.equal(r.status, 2, `expected usage error, got:\n${r.stdout}`);
});

test('the shipped baseline is valid JSON and lists known failures', () => {
  const baseline = JSON.parse(
    readFileSync(join(REPO_ROOT, '.github/ci-baseline.json'), 'utf8')
  );
  assert.ok(Array.isArray(baseline.knownFailures));
  assert.ok(baseline.knownFailures.length > 0);
  assert.ok(
    Number.isFinite(baseline.maxFailures),
    'maxFailures must be a number — it is the second ceiling on the gate'
  );
  assert.ok(
    baseline.maxFailures >= baseline.knownFailures.length,
    'maxFailures must be at least the size of knownFailures'
  );
  // No duplicate entries: a duplicate would make the count wrong.
  assert.equal(
    new Set(baseline.knownFailures).size,
    baseline.knownFailures.length,
    'knownFailures contains duplicates'
  );
});
