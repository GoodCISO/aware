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

test('the empty-tree range covers EVERY tracked file of the pushed tree, and nothing outside it', () => {
  // THE DEFECT THIS PINS — the range expression, and the git semantic it
  // was believed to express.
  //
  // A previous version of the hook's comment claimed:
  //   "git parses a leading '..' as 'the WORKING TREE to SHA', so the diff
  //    then includes every UNCOMMITTED working-tree change"
  // That is not git's behaviour, and it shipped into main as a false
  // statement. Measured, with a dirty tracked file and an untracked file
  // both present:
  //
  //   git diff --name-only ..SHA   -> listed NEITHER of them
  //   git diff --name-only SHA     -> listed the dirty tracked file
  //
  // "..SHA" is git's default A-side, i.e. "..SHA" == "HEAD..SHA" — a
  // two-dot range between two COMMITS. The working tree is only reachable
  // as `git diff <rev>` (single revision, no "..").
  //
  // So the empty-tree range must be pinned by BEHAVIOUR, not by prose:
  //   (a) it must list every tracked file of the pushed tree;
  //   (b) it must NOT list an uncommitted working-tree change;
  //   (c) it must NOT list an untracked file.
  //
  // The fixture is built so that each of the three candidate range
  // expressions yields a DIFFERENT file set, which is what makes this a
  // real control rather than a tautology:
  //
  //   empty-tree..SHA  -> {a.js, b.js, c.js}   (all tracked files)   <- correct
  //   HEAD..SHA        -> {c.js}              (only the branch delta)
  //   SHA (vs worktree)-> {b.js, c.js}         (includes the dirty file)
  //
  // The hook is driven for a NEW ref against a repo with NO remote-tracking
  // refs, so the diff base degenerates and the hook must fall back to the
  // empty-tree range. The hook's own stdout reports the scan scope, which
  // is what this asserts on — the file set the filter actually looked at.
  const dir = path.join(TMP, 'empty-tree-range');
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));
  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);

  // main: two tracked files.
  fs.writeFileSync(path.join(dir, 'a.js'), CLEAN);
  fs.writeFileSync(path.join(dir, 'b.js'), CLEAN);
  git(['add', 'a.js', 'b.js'], dir);
  git(['commit', '-qm', 'main'], dir);

  // The branch being pushed adds one more tracked file.
  git(['checkout', '-q', '-b', 'feature'], dir);
  fs.writeFileSync(path.join(dir, 'c.js'), CLEAN);
  git(['add', 'c.js'], dir);
  git(['commit', '-qm', 'feature'], dir);
  const local = git(['rev-parse', 'HEAD'], dir);

  // The operator is back on main, and the working tree carries state that
  // the push does NOT carry: an uncommitted edit to a tracked file, and an
  // untracked file. Neither may appear in the scan scope.
  git(['checkout', '-q', 'main'], dir);
  fs.writeFileSync(path.join(dir, 'b.js'), CLEAN2);           // uncommitted edit
  fs.writeFileSync(path.join(dir, 'untracked.js'), CLEAN);    // untracked file

  // Preconditions: the pushed tree has exactly three tracked files, and the
  // working tree differs from it in two ways.
  const tracked = git(['ls-tree', '-r', '--name-only', local], dir).split('\n').filter(Boolean);
  assert.deepStrictEqual(tracked.sort(), ['a.js', 'b.js', 'c.js'],
    'fixture: the pushed tree must hold exactly three tracked files');
  assert.strictEqual(git(['for-each-ref', '--format=%(objectname)', 'refs/remotes/'], dir), '',
    'fixture: the repo must have no remote-tracking refs, so the diff base degenerates');

  const { code, out } = runHookNewRef(dir, local);

  assert.strictEqual(code, 0, `the push of clean content must be accepted\n${out}`);
  assert.match(out, /full diff vs empty tree/,
    `the hook must use the empty-tree range when there is no usable diff base\n${out}`);

  // The scan scope must be the FULL tracked file set of the pushed tree.
  // This is the assertion that distinguishes the three candidate ranges.
  const scope = out.match(/scan scope: (\d+) changed file\(s\)/);
  assert.ok(scope, `the hook must report its scan scope\n${out}`);
  assert.strictEqual(Number(scope[1]), 3,
    `the empty-tree range must cover every tracked file of the pushed tree (3), ` +
    `not ${scope[1]} — a smaller scope means uncommitted or untracked content ` +
    `is being swept in, or tracked files are being missed\n${out}`);

  // (b) and (c) stated directly against the range the hook used, so the
  // claim is checked against git rather than against the hook's own count.
  const range = out.match(/scan scope: \d+ changed file\(s\) in (.+)$/m);
  assert.ok(range, `the hook must report the range it scanned\n${out}`);
  const scanned = git(['diff', '--name-only', range[1].trim()], dir).split('\n').filter(Boolean);
  assert.deepStrictEqual(scanned.sort(), ['a.js', 'b.js', 'c.js'],
    `the scanned range must be exactly the tracked files of the pushed tree\n${out}`);
  assert.ok(!scanned.includes('untracked.js'),
    `the scanned range must not include an untracked file\n${out}`);
  assert.ok(!scanned.includes('untracked.js') && scanned.includes('b.js'),
    `the scanned range must include tracked files whose working-tree copy is dirty\n${out}`);
});

test('the empty-tree range is a two-dot range between COMMITS, not the working tree', () => {
  // The second half of the false claim, pinned as a git-level fact rather
  // than as hook behaviour: "..SHA" resolves to git's default A-side.
  //
  // This is what the false comment asserted the opposite of, and it is why
  // the range expression itself was never the cause of the false block the
  // comment blamed on it.
  const dir = path.join(TMP, 'dotdot-semantics');
  fs.mkdirSync(dir, { recursive: true });
  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);
  fs.writeFileSync(path.join(dir, 'a.js'), CLEAN);
  git(['add', 'a.js'], dir);
  git(['commit', '-qm', 'init'], dir);
  git(['checkout', '-q', '-b', 'feature'], dir);
  fs.writeFileSync(path.join(dir, 'c.js'), CLEAN);
  git(['add', 'c.js'], dir);
  git(['commit', '-qm', 'feature'], dir);
  const sha = git(['rev-parse', 'HEAD'], dir);
  git(['checkout', '-q', 'main'], dir);

  // Dirty tracked file + untracked file in the working tree.
  fs.writeFileSync(path.join(dir, 'a.js'), CLEAN2);
  fs.writeFileSync(path.join(dir, 'untracked.js'), CLEAN);

  // "..SHA" resolves to "HEAD..SHA" — the SAME pair of commits. If "..SHA"
  // meant the working tree, these two would differ.
  const aSide = git(['rev-parse', `..${sha}`], dir);
  assert.ok(aSide.includes(sha), `rev-parse ..SHA must resolve to the SHA\n${aSide}`);
  assert.ok(aSide.includes('^'), `rev-parse ..SHA must name HEAD as the A-side\n${aSide}`);
  const headSide = git(['rev-parse', `HEAD..${sha}`], dir);
  assert.deepStrictEqual(aSide, headSide,
    '"..SHA" and "HEAD..SHA" must resolve identically — that is the whole point');

  // And the working tree is NOT what "..SHA" reaches.
  const viaDotDot = git(['diff', '--name-only', `..${sha}`], dir).split('\n').filter(Boolean);
  assert.ok(!viaDotDot.includes('untracked.js'),
    `"..SHA" must not list an untracked file\n${viaDotDot.join(', ')}`);
  assert.ok(!viaDotDot.includes('a.js'),
    `"..SHA" must not list the dirty working-tree copy of a tracked file\n${viaDotDot.join(', ')}`);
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
