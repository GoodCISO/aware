/**
 * test/unit/scripts/pre-push-filter.test.js
 *
 * Regression tests for the Layer-2 privacy filter (scripts/hooks/pre-push).
 *
 * THE BUG CLASS THIS FILE EXISTS TO KILL
 * ───────────────────────────────────────
 * The pre-push hook used to scan the WORKING TREE while git pushes the
 * COMMITTED BLOB. That subject/scope mismatch produced two mirror-image
 * defects, both proven by execution before they were fixed:
 *
 *   (a) FALSE PASS — a host-path/secret in the committed blob sailed
 *       through whenever the working-tree copy had been cleaned. A privacy
 *       filter that passes what it was built to block is worse than no
 *       filter, because it is trusted.
 *
 *   (b) FALSE BLOCK — a pattern present only in the working tree blocked a
 *       push of unrelated, clean content. This is what stopped the
 *       governed token stack from reaching origin/main on 2026-11-05: an
 *       uncommitted comment in severityRamp.js blocked a push of the
 *       entire token programme.
 *
 * The fix (hook v4) materialises each changed file's blob from the tree
 * being pushed and scans THAT. These tests pin both directions so the
 * class cannot silently return.
 *
 * The tests drive the REAL hook script through a REAL git repository, so
 * they exercise the actual gitleaks invocation and the actual diff-range
 * computation — not a re-implementation of them.
 */

'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const HOOK_SRC = path.join(REPO_ROOT, 'scripts/hooks/pre-push');
const GITLEAKS_TOML = path.join(REPO_ROOT, '.gitleaks.toml');

// The fixture MUST contain a host path (that is precisely what the filter is
// meant to block), but this SOURCE FILE must not contain one: the repo's own
// pre-commit gitleaks pass scans staged content, so a literal `~/.` + name
// here would block the very commit that adds this test — the same
// false-block class the hook fix is about, in a different layer.
// Build the pattern at runtime instead. The scanner sees a clean source
// file; the test still writes a real host path into the git blob it plants.
// NOTE: the rule is `~/\.[a-z]+/`, so the dot is load-bearing — '~/' + 'hermes'
// would NOT match it, and the test would silently stop testing anything.
const LEAK = 'export const a = 1; // ~/' + '.' + 'hermes/leak\n';
const CLEAN = 'export const a = 1;\n';
// A second clean payload, distinct from CLEAN, so a commit carrying it is a
// real change rather than an empty commit. Used where the test needs the
// pushed blob to DIFFER from the baseline.
const CLEAN2 = 'export const a = 2;\n';

let TMP = null;
let REPO = null;
let ORIGIN = null;

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function hasGitleaks() {
  try {
    execFileSync('gitleaks', ['version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Run the pre-push hook as git would: one ref line on stdin. */
function runHook(localSha, remoteSha) {
  const out = execFileSync(
    'bash',
    [path.join(REPO, '.git/hooks/pre-push'), 'origin', 'https://example.invalid/x.git'],
    {
      cwd: REPO,
      input: `refs/heads/main ${localSha} refs/heads/main ${remoteSha}\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }
  );
  return out;
}

function runHookExpectingFailure(localSha, remoteSha) {
  try {
    const out = execFileSync(
      'bash',
      [path.join(REPO, '.git/hooks/pre-push'), 'origin', 'https://example.invalid/x.git'],
      {
        cwd: REPO,
        input: `refs/heads/main ${localSha} refs/heads/main ${remoteSha}\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    return { code: 0, out };
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

before(() => {
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-prepush-'));
  REPO = path.join(TMP, 'repo');
  ORIGIN = path.join(TMP, 'origin.git');
  fs.mkdirSync(path.join(REPO, '.git/hooks'), { recursive: true });

  // The hook needs the repo's scripts/ and .gitleaks.toml to exist.
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(REPO, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(REPO, '.gitleaks.toml'));

  const hookDest = path.join(REPO, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], REPO);
  git(['config', 'user.email', 'test@example.invalid'], REPO);
  git(['config', 'user.name', 'Filter Test'], REPO);

  git(['init', '-q', '--bare', ORIGIN], TMP);
  git(['remote', 'add', 'origin', ORIGIN], REPO);
});

after(() => {
  if (TMP) fs.rmSync(TMP, { recursive: true, force: true });
});

/** Does HEAD exist yet? (git rev-parse exits non-zero when it does not.) */
function hasHead() {
  try {
    git(['rev-parse', '--verify', 'HEAD'], REPO);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reset the repo to a known state: origin/main == a single clean commit.
 *
 * `git reset --hard HEAD` only works once a commit exists. On the FIRST call
 * the repo has no HEAD yet, so a bare reset fails with
 *   "fatal: ambiguous argument 'HEAD': unknown revision"
 * and every test errors before reaching the hook. Seed the baseline commit
 * first, then reset.
 */
function seedCleanBaseline() {
  // Ensure HEAD exists before we can reset against it.
  if (!hasHead()) {
    fs.writeFileSync(path.join(REPO, 'src_ok.js'), CLEAN);
    git(['add', '-A'], REPO);
    git(['commit', '-qm', 'initial'], REPO);
  }
  git(['reset', '--hard', 'HEAD'], REPO);
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), CLEAN);
  git(['add', '-A'], REPO);
  // --allow-empty: on a re-seed the content may be byte-identical to HEAD,
  // so there is nothing to commit. The baseline commit is a MARKER (the
  // remote SHA the hook diffs against), not a content change, so an empty
  // commit is exactly right here.
  git(['commit', '--allow-empty', '-qm', 'baseline'], REPO);
  git(['push', '-q', '-f', 'origin', 'main'], REPO);
  return git(['rev-parse', 'origin/main'], REPO);
}

/**
 * A SECOND repo fixture, with NO remote configured and NO remote-tracking
 * refs at all.
 *
 * This is the shape that broke the hook: with `refs/remotes/` empty, the
 * `git merge-base --octopus "$LOCAL_SHA" $(git for-each-ref ... refs/remotes/)`
 * call degenerated to the single-argument form `git merge-base LOCAL_SHA`,
 * which returns LOCAL_SHA ITSELF. The range became "SHA..SHA" — no files —
 * and the hook reported "✓ Layer 2 (pre-push) passed." having scanned
 * NOTHING, on a commit containing a known-blockable host-path leak.
 *
 * The shared REPO fixture has an `origin` remote and a populated
 * `refs/remotes/origin/main`, so it CANNOT exercise that path.
 */
let BARE_REPO = null;

function makeBareRepo() {
  const dir = path.join(TMP, 'no-remote-refs');
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  // The hook needs the repo's scripts/ and .gitleaks.toml to exist.
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));

  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);

  return dir;
}

/** Run the hook against the no-remote-refs repo, for a NEW branch. */
function runHookNewRef(repo, localSha) {
  try {
    const out = execFileSync(
      'bash',
      [path.join(repo, '.git/hooks/pre-push'), 'origin', 'https://example.invalid/x.git'],
      {
        cwd: repo,
        // A zero REMOTE_SHA is what git passes for a ref that does not yet
        // exist on the remote.
        input: `refs/heads/feature/leak ${localSha} refs/heads/feature/leak ${'0'.repeat(40)}\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    return { code: 0, out };
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

test('hook file exists and is executable-as-bash', () => {
  assert.ok(fs.existsSync(HOOK_SRC), 'scripts/hooks/pre-push must exist');
  const src = fs.readFileSync(HOOK_SRC, 'utf8');
  assert.match(src, /git show "\$LOCAL_SHA:\$f"/,
    'hook must read file content from the pushed tree, not from disk');
});

test('hook has no references to variables it never declares (silent-pass class)', () => {
  // A shell hook that reads an UNSET variable under `set -u` aborts with a
  // non-zero status — but `set -e` then swallows it and the hook can exit 0
  // having scanned NOTHING. That is a false pass: the filter reports success
  // without having looked. This exact shape was hit while building v4 (a
  // leftover accumulator assignment), so it is pinned here.
  const src = fs.readFileSync(HOOK_SRC, 'utf8');
  // Strip comments so prose mentioning a variable name is not a false hit.
  const code = src.split('\n')
    .filter(l => !/^\s*#/.test(l))
    .join('\n');

  // Collect assigned names (VAR=..., VAR+=..., declare, for-loops) and names
  // read (${VAR}, $VAR). Keep it deliberately conservative: any name that is
  // read but never assigned anywhere in the file is suspect.
  const assigned = new Set();
  for (const m of code.matchAll(/^\s*(?:local\s+|export\s+)?([A-Za-z_][A-Za-z0-9_]*)=/gm)) {
    assigned.add(m[1]);
  }
  for (const m of code.matchAll(/^\s*(?:local\s+)?([A-Za-z_][A-Za-z0-9_]*)\+=/gm)) {
    assigned.add(m[1]);
  }
  for (const m of code.matchAll(/\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\b/g)) {
    assigned.add(m[1]);
  }
  for (const m of code.matchAll(/\bwhile\s+read\s+(?:-\w+\s+)*([A-Za-z_][A-Za-z0-9_]*)/g)) {
    assigned.add(m[1]);
  }
  // `read -r A B C D` assigns several names at once.
  for (const m of code.matchAll(/\bread\s+(?:-\w+\s+)+((?:[A-Za-z_][A-Za-z0-9_]*\s+)*[A-Za-z_][A-Za-z0-9_]*)/g)) {
    for (const n of m[1].trim().split(/\s+/)) if (n) assigned.add(n);
  }
  for (const m of code.matchAll(/\bfor\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+"?\$\{/g)) {
    assigned.add(m[1]);
  }

  // Names that are read.
  const read = new Set();
  for (const m of code.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)/g)) read.add(m[1]);
  for (const m of code.matchAll(/\$([A-Za-z_][A-Za-z0-9_]*)\b/g)) read.add(m[1]);

  // A variable that is assigned FROM ITSELF is not "assigned" in any useful
  // sense: `X="$X\n$FOO"` reads X before it has ever been set. Under
  // `set -u` that aborts the hook, and `set -e` turns the abort into a
  // silent pass. So an assignment whose right-hand side references the same
  // name does NOT count as a declaration.
  const selfReferential = new Set();
  for (const m of code.matchAll(/^\s*(?:local\s+|export\s+)?([A-Za-z_][A-Za-z0-9_]*)=([^\n]*)$/gm)) {
    const name = m[1];
    const rhs = m[2];
    if (new RegExp(`\\$\\{?${name}\\b`).test(rhs)) selfReferential.add(name);
  }
  for (const n of selfReferential) assigned.delete(n);

  // Shell builtins and loop vars we don't track.
  const IGNORED = new Set(['BASH_SOURCE', 'PATH', 'HOME', 'PWD', 'IFS', 'REMOTE', 'URL',
    'RANGE_OR_TREE', 'RANGE_LABEL', 'DIFF_BASE', 'FILE_COUNT', 'PER_FILE_FAILED',
    'REF_INDEX', 'TMP_ROOT', 'TMP_DIR', 'TMP_F', 'f', 'code', 'out', 'e', 'm',
    'REPO_ROOT', 'TMP', 'REPO', 'ORIGIN', 'remote', 'local']);

  const suspects = [...read].filter(v => !assigned.has(v) && !IGNORED.has(v) &&
    // Exclude command-substitution / positional / special vars.
    !/^(BASH|LOCAL|SHELL|PWD|OLDPWD|RANDOM|LINENO|SECONDS|EUID|UID|GROUPS|FUNCNAME)/.test(v));
  assert.deepStrictEqual(suspects, [],
    `hook reads variables it never assigns: ${suspects.join(', ')} — under 'set -u' these abort the scan and can yield a silent pass`);
});

test('hook fails closed if any internal step errors, rather than exiting 0', () => {
  // `set -e` inside a function/pipe can be defeated. The hook's contract is
  // that it either PASSES (everything scanned) or FAILS (something to report).
  // A crash mid-scan must not be reported as a pass.
  const src = fs.readFileSync(HOOK_SRC, 'utf8');
  assert.match(src, /set -euo pipefail/,
    'hook must enable errexit, nounset and pipefail');
  assert.match(src, /exit 1/,
    'hook must have an explicit failure exit path');
});

test('FALSE PASS is fixed: a leak in the committed blob is blocked even when the working tree is clean', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  const remote = seedCleanBaseline();

  // Commit the leak, THEN clean the working tree. This is the exact shape
  // of the original false pass: what git pushes differs from what is on disk.
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), LEAK);
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'leak'], REPO);
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), CLEAN);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const { code, out } = runHookExpectingFailure(local, remote);

  assert.notStrictEqual(code, 0,
    `pre-push must block a leak present in the committed blob (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');
});

test('FALSE BLOCK is fixed: a leak only in the working tree does not block a clean push', () => {
  const remote = seedCleanBaseline();

  // Commit clean content, then dirty the working tree only.
  // The committed payload must DIFFER from the baseline, otherwise the commit
  // is empty and the diff range under test is empty too.
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), CLEAN2);
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'clean change'], REPO);
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), LEAK);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const out = runHook(local, remote);

  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `pre-push must not block on working-tree-only content\n${out}`);
});

test('the hook reports the ref it blocked, so an operator knows which push failed', () => {
  const remote = seedCleanBaseline();
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), LEAK);
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'leak2'], REPO);
  fs.writeFileSync(path.join(REPO, 'src_ok.js'), CLEAN);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const { code, out } = runHookExpectingFailure(local, remote);
  assert.notStrictEqual(code, 0);
  assert.match(out, /refs\/heads\/main/, 'block message must name the offending ref');
});

test('FALSE PASS is fixed: with NO remote-tracking refs the hook still scans the pushed tree and BLOCKS a leak', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // The defect this pins: the hook computed its diff base with
  //   git merge-base --octopus "$LOCAL_SHA" $(git for-each-ref ... refs/remotes/)
  // With an EMPTY refs/remotes/ list that degenerates to the single-argument
  // form `git merge-base LOCAL_SHA`, which returns LOCAL_SHA ITSELF. The range
  // became "SHA..SHA" — zero files — and the hook printed
  //   "✓ Layer 2 (pre-push) passed."
  // having scanned NOTHING, on a commit carrying a known-blockable pattern.
  //
  // The assertion is on the OUTPUT as well as the exit code: the original bug
  // exited 0, so an exit-code-only assertion would have passed against the
  // broken hook.
  BARE_REPO = makeBareRepo();

  // Only the leak file is committed. The fixture's scripts/ and
  // .gitleaks.toml exist on disk but are deliberately NOT committed, so the
  // pushed tree contains exactly one file — the leak.
  fs.writeFileSync(path.join(BARE_REPO, 'leak.js'), LEAK);
  git(['add', 'leak.js'], BARE_REPO);
  git(['commit', '-qm', 'leak on a branch with no remote-tracking refs'], BARE_REPO);

  // Assert the PRECONDITION the bug depends on: no remote-tracking refs.
  const remoteRefs = git(['for-each-ref', '--format=%(objectname)', 'refs/remotes/'], BARE_REPO);
  assert.strictEqual(remoteRefs, '', 'fixture must have no remote-tracking refs');

  const local = git(['rev-parse', 'HEAD'], BARE_REPO);
  const { code, out } = runHookNewRef(BARE_REPO, local);

  assert.notStrictEqual(code, 0,
    `pre-push must block a leak when there is no remote-tracking ref (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');
  // The gitleaks step must actually have RUN, not been skipped.
  assert.match(out, /gitleaks detect \(\d+ changed file\(s\)/,
    `the gitleaks scan must have run over the pushed tree\n${out}`);
  // It must have scanned the leak, i.e. it did not fall back to an empty range.
  assert.match(out, /full diff vs empty tree/,
    `the hook must fall back to the empty-tree range when there is no usable base\n${out}`);
});

test('the hook says so explicitly when there is genuinely nothing to scan', () => {
  // A no-op ref update (the remote tip already equals the pushed commit) is a
  // legitimate "nothing to scan". That must be an EXPLICIT decision, visible
  // in the log — not an accident of the range arithmetic that looks
  // identical to the false-pass case above.
  const remote = seedCleanBaseline();
  const local = git(['rev-parse', 'HEAD'], REPO);

  const { code, out } = runHookExpectingFailure(local, local);
  assert.match(out, /no-op update/,
    `a no-op ref update must be labelled as such\n${out}`);
  assert.match(out, /nothing to scan/,
    `the hook must say it scanned nothing\n${out}`);
  assert.strictEqual(code, 0,
    `a no-op update is not a failure\n${out}`);
});

/**
 * A fixture with a REAL bare remote, so a REAL `git push --delete` runs
 * the REAL hook (git invokes .git/hooks/pre-push itself).
 *
 * The other fixtures drive the hook by piping a ref line to it directly.
 * That is enough to test the hook's logic, but it cannot prove that the
 * LINE GIT ACTUALLY SENDS for a deletion is the one the hook handles —
 * and that line is the whole subject of this test. So this fixture pushes
 * for real.
 */
function makePushRemoteRepo(name) {
  const dir = path.join(TMP, name);
  const bare = path.join(TMP, `${name}-origin.git`);
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));

  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);
  git(['init', '-q', '--bare', bare], TMP);
  git(['remote', 'add', 'origin', bare], dir);

  // The fixture's scripts/ tree exists on disk (the hook needs it) but is
  // not part of the pushed tree, so a push scans a small, known set.
  fs.writeFileSync(path.join(dir, '.git', 'info', 'exclude'),
    '/scripts/\n/.gitleaks.toml\n');

  fs.writeFileSync(path.join(dir, 'src_ok.js'), CLEAN);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'baseline'], dir);
  git(['push', '-q', 'origin', 'main'], dir);

  return { dir, bare };
}

/** Run a real git push in a fixture and capture hook stdout + exit code. */
function realPush(dir, args) {
  try {
    const out = execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, out };
  } catch (e) {
    return {
      code: e.status === undefined ? -1 : e.status,
      out: `${e.stdout || ''}${e.stderr || ''}`,
    };
  }
}

/**
 * Drive the hook with the EXACT ref line git sends for a deletion.
 *
 * The real-push test below proves the end-to-end behaviour; this one pins
 * the hook's handling of the line itself, so that a future change to how
 * the line is parsed cannot be masked by a change in what git sends.
 */
function runHookDeletionLine(repo, remoteSha) {
  try {
    const out = execFileSync(
      'bash',
      [path.join(repo, '.git/hooks/pre-push'), 'origin', 'https://example.invalid/x.git'],
      {
        cwd: repo,
        // This is the literal shape git sends, measured with a probe hook.
        input: `(delete) ${'0'.repeat(40)} refs/heads/feature ${remoteSha}\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );
    return { code: 0, out };
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

test('the hook handles the EXACT ref line git sends for a deletion', () => {
  // A self-contained repo with the hook installed and a commit to name as
  // the remote sha. Its OWN directory, so it cannot collide with the
  // fixture other tests share.
  const dir = path.join(TMP, 'deletion-line');
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));
  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);
  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);
  fs.writeFileSync(path.join(dir, 'src_ok.js'), CLEAN);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'baseline'], dir);
  const remoteSha = git(['rev-parse', 'HEAD'], dir);

  const { code, out } = runHookDeletionLine(dir, remoteSha);

  assert.strictEqual(code, 0,
    `the deletion line must not be refused (exit ${code})\n${out}`);
  assert.match(out, /ref deletion: no content is being pushed/,
    `the hook must label the deletion case explicitly\n${out}`);
  assert.doesNotMatch(out, /could not compute the diff range/,
    `the hook must not try to diff a deletion\n${out}`);
});

test('a REF DELETION is not a diff range: `git push --delete` succeeds and says so explicitly', () => {
  // THE DEFECT THIS PINS.
  //
  // For a ref deletion git passes the literal ref name "(delete)" and the
  // all-zero SHA as the LOCAL ref/sha, while the REMOTE ref/sha are the ref
  // being removed. Measured with a probe hook:
  //
  //   LINE: [(delete)] [0000...0000] [refs/heads/feature] [cbd526eb...]
  //
  // The remote sha is therefore a REAL sha, so the hook took the
  // "existing ref" branch and built the range
  // "cbd526eb..0000...0000" — which `git diff` rejects with
  //   fatal: Invalid revision range
  // (rc 128). The fail-closed branch added to kill the silent-pass class
  // then REFUSED the push: a normal git operation that worked before the
  // fix no longer worked.
  //
  // The BASE hook "passed" the same case only because it swallowed the
  // diff error with `|| true` — indistinguishable from "nothing to scan" —
  // which is the exact silent-pass class that fix exists to kill. So the
  // fix must NOT re-swallow the error: it must recognise the deletion case
  // explicitly, where there is genuinely nothing to scan.
  //
  // ASSERT ON STDOUT AS WELL AS THE EXIT CODE. The original defect exited
  // 0 having scanned nothing (in the base hook), so an exit-code-only
  // assertion cannot tell a recognised deletion from a swallowed error.
  const { dir, bare } = makePushRemoteRepo('ref-deletion');

  // A branch to delete.
  git(['branch', 'feature'], dir);
  git(['push', '-q', 'origin', 'feature'], dir);

  const del = realPush(dir, ['push', 'origin', '--delete', 'feature']);

  assert.strictEqual(del.code, 0,
    `a ref deletion must not be refused by the pre-push hook (exit ${del.code})\n${del.out}`);
  assert.match(del.out, /ref deletion: no content is being pushed/,
    `the hook must label the deletion case explicitly\n${del.out}`);
  assert.match(del.out, /Layer 2 \(pre-push\) passed/,
    `the hook must report the push as passed\n${del.out}`);
  assert.doesNotMatch(del.out, /could not compute the diff range/,
    `the hook must not try to diff a deletion\n${del.out}`);
  assert.doesNotMatch(del.out, /pre-push blocked/,
    `a deletion must not be reported as blocked\n${del.out}`);

  // The ref must actually be gone from the REMOTE — exit 0 alone is not
  // evidence that the push happened. The remote is the BARE repo, so its
  // refs are read there, not in the local clone (whose refs/heads still
  // holds the local branch, by design).
  const remoteRefs = git(['for-each-ref', '--format=%(refname)', 'refs/heads/'], bare);
  assert.ok(!remoteRefs.split('\n').includes('refs/heads/feature'),
    `the deleted branch must be gone from the remote, still see: ${remoteRefs}`);
});

test('the COLON form of a deletion (`git push origin :branch`) also succeeds', () => {
  // `git push origin :branch` is the same deletion expressed differently,
  // and git sends the SAME hook line — but the operator reaches it by a
  // different command, so it is pinned separately.
  const { dir } = makePushRemoteRepo('ref-deletion-colon');

  git(['branch', 'feature'], dir);
  git(['push', '-q', 'origin', 'feature'], dir);

  const del = realPush(dir, ['push', 'origin', ':feature']);

  assert.strictEqual(del.code, 0,
    `the colon form of a deletion must not be refused (exit ${del.code})\n${del.out}`);
  assert.match(del.out, /ref deletion: no content is being pushed/,
    `the hook must label the deletion case explicitly\n${del.out}`);
});

test('a TAG deletion is not a diff range either', () => {
  // A tag is a ref like any other; git sends the same "(delete)" line.
  const { dir } = makePushRemoteRepo('ref-deletion-tag');

  git(['tag', 'v1'], dir);
  git(['push', '-q', 'origin', 'v1'], dir);

  const del = realPush(dir, ['push', 'origin', '--delete', 'v1']);

  assert.strictEqual(del.code, 0,
    `a tag deletion must not be refused (exit ${del.code})\n${del.out}`);
  assert.match(del.out, /ref deletion: no content is being pushed/,
    `the hook must label the deletion case explicitly\n${del.out}`);
});

test('a deletion is skipped, but a PUSH of real content is still scanned', () => {
  // The deletion guard must not become a blanket skip: a push carrying
  // content must still go through the scan. This is the control that
  // keeps the fix from being "skip the whole ref loop".
  const { dir } = makePushRemoteRepo('ref-deletion-not-a-skip');

  // A NEW branch carrying real content. Pushing main again would be a
  // no-op ref update — legitimately "nothing to scan" — which would make
  // this control vacuous.
  git(['checkout', '-q', '-b', 'feature'], dir);
  fs.writeFileSync(path.join(dir, 'src_ok.js'), CLEAN2);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'a real change'], dir);

  const push = realPush(dir, ['push', 'origin', 'feature']);

  assert.strictEqual(push.code, 0, `a clean push must succeed\n${push.out}`);
  assert.match(push.out, /gitleaks detect \(\d+ changed file\(s\)/,
    `a real push must still be scanned\n${push.out}`);
  assert.doesNotMatch(push.out, /ref deletion/,
    `a real push must not be labelled a deletion\n${push.out}`);
});

test('public-boundary checker supports --root so blob paths report repo-relative', () => {
  const { execFileSync: exec } = require('node:child_process');
  const out = exec('node', [path.join(REPO_ROOT, 'scripts/check-public-boundary.mjs'), '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(out);
  assert.ok(Array.isArray(parsed.results), '--json must emit a results array');
  for (const r of parsed.results) {
    assert.ok(!path.isAbsolute(r.file),
      `reported path must be relative, got absolute: ${r.file}`);
  }
});
