/**
 * The mirror-divergence guard: `scripts/ci/check-mirror-divergence.sh`.
 *
 * Card t_c3a530e7. The class defect this closes: a fix merged to the gitea
 * dev mirror is silently absent from the published repository. The CORS
 * case (2026-12-06) was the instance; this guard is the class.
 *
 * The property that matters: the guard must FAIL on a real divergence and
 * PASS when the published remote contains every mirror commit. A guard
 * that cannot fail proves nothing — which is exactly the failure mode
 * that let the CORS defect sit for a day.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const GUARD = join(REPO_ROOT, 'scripts/ci/check-mirror-divergence.sh');

/**
 * Build a throwaway git repo with two branches that stand in for the two
 * remotes:
 *
 *   main   — the "published" side
 *   mirror — the "dev mirror" side
 *
 * `mirror` is created from `main` plus one extra commit, so it is
 * AHEAD of main by exactly one commit. That is the divergence the guard
 * must catch.
 */
function makeRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'aware-mirror-guard-'));
  const run = (args, cwd = dir) =>
    execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.invalid',
      },
    });
  run(['init', '-q', '-b', 'main']);
  run(['config', 'user.name', 'test']);
  run(['config', 'user.email', 'test@example.invalid']);
  execFileSync('bash', ['-c', 'echo base > base.txt'], { cwd: dir });
  run(['add', '.']);
  run(['commit', '-q', '-m', 'base commit']);
  // The mirror branch: main + one commit.
  run(['checkout', '-q', '-b', 'mirror']);
  execFileSync('bash', ['-c', 'echo extra > extra.txt'], { cwd: dir });
  run(['add', '.']);
  run(['commit', '-q', '-m', 'mirror-only commit']);
  // Return to main (the published side).
  run(['checkout', '-q', 'main']);
  return { dir, run };
}

function runGuard(repo, args) {
  try {
    const stdout = execFileSync('bash', [GUARD, ...args], {
      cwd: repo.dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout };
  } catch (err) {
    return {
      status: err.status ?? 1,
      stdout: `${err.stdout ?? ''}${err.stderr ?? ''}`,
    };
  }
}

test('the guard FAILS when the mirror has a commit the published side lacks', () => {
  const repo = makeRepo();
  try {
    const r = runGuard(repo, [
      '--mirror-ref',
      'mirror',
      '--publish-ref',
      'main',
      '--label',
      'test divergence',
    ]);
    assert.equal(r.status, 1, `expected divergence to be caught, got:\n${r.stdout}`);
    assert.match(r.stdout, /DIVERGENCE/);
    assert.match(r.stdout, /mirror-only commit/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('the guard PASSES when the published side contains every mirror commit', () => {
  const repo = makeRepo();
  try {
    // Make the mirror a strict ancestor of the published side.
    repo.run(['merge', '-q', '--no-ff', 'mirror', '-m', 'publish the mirror commit']);
    const r = runGuard(repo, ['--mirror-ref', 'mirror', '--publish-ref', 'main']);
    assert.equal(r.status, 0, `expected pass, got:\n${r.stdout}`);
    assert.match(r.stdout, /mirror tip is already contained/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('the guard PASSES when the two sides are identical', () => {
  const repo = makeRepo();
  try {
    const r = runGuard(repo, ['--mirror-ref', 'main', '--publish-ref', 'main']);
    assert.equal(r.status, 0, `expected pass, got:\n${r.stdout}`);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('an exemption removes the divergence from the report', () => {
  const repo = makeRepo();
  try {
  const sha = repo.run(['rev-parse', 'mirror']).trim();
    const r = runGuard(repo, [
      '--mirror-ref',
      'mirror',
      '--publish-ref',
      'main',
      '--allow-divergence',
      sha,
    ]);
    assert.equal(r.status, 0, `expected pass with exemption, got:\n${r.stdout}`);
    assert.match(r.stdout, /\(exempt\)/);
    assert.match(r.stdout, /all exempted/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('an exemption does NOT hide a DIFFERENT divergence', () => {
  // The exemption must exempt exactly the named commit, not everything.
  const repo = makeRepo();
  try {
    // A second, un-exempt commit on the mirror.
    repo.run(['checkout', '-q', 'mirror']);
    execFileSync('bash', ['-c', 'echo more > more.txt'], { cwd: repo.dir });
    repo.run(['add', '.']);
    repo.run(['commit', '-q', '-m', 'second mirror-only commit']);
    repo.run(['checkout', '-q', 'main']);

    const first = repo.run(['rev-parse', 'mirror~1']).trim();
    const r = runGuard(repo, [
      '--mirror-ref',
      'mirror',
      '--publish-ref',
      'main',
      '--allow-divergence',
      first,
    ]);
    assert.equal(r.status, 1, `expected the un-exempt divergence to be caught:\n${r.stdout}`);
    assert.match(r.stdout, /second mirror-only commit/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('an unresolvable ref is an environment error, not a pass', () => {
  const repo = makeRepo();
  try {
    const r = runGuard(repo, ['--mirror-ref', 'no-such-ref', '--publish-ref', 'main']);
    assert.equal(r.status, 2, `expected usage error, got:\n${r.stdout}`);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test('the guard reports the count of commits it examined', () => {
  // Non-vacuity: a silent success is indistinguishable from an inert
  // guard, so the guard must always print what it compared.
  const repo = makeRepo();
  try {
    const r = runGuard(repo, ['--mirror-ref', 'mirror', '--publish-ref', 'main']);
    assert.match(r.stdout, /mirror-only commits examined: \d+/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});
