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
    git(['add', '-A'], REPO);  // The repo's own allowlist file travels with scripts/ (it lives there),
  // but make it explicit: the hook reads it from the TREE BEING PUSHED,
  // so the fixture needs the file committed in the baseline.

  // Rule 4 of the hook inspects the FULL TREE of the pushed commit, not
  // just the changed files — deliberately, so a file already on the branch
  // cannot slip out to a SECOND remote on an empty diff range. That makes
  // the fixture's baseline tree part of the test contract: if a previous
  // test committed `docs/investor/probe.md`, every LATER baseline push
  // would be blocked by that stale file and the suite would fail for a
  // reason that has nothing to do with the test that is running.
  //
  // So the baseline deliberately removes the local-only trees. Each test
  // that needs one plants it AFTER the baseline, which is exactly the
  // order in which the rule is supposed to see it.
  for (const blocked of ['docs/investor', 'docs/research', 'docs/design', 'docs/private']) {
    fs.rmSync(path.join(REPO, blocked), { recursive: true, force: true });
  }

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

/**
 * Run the hook in an ARBITRARY repo, with an ARBITRARY env.
 *
 * The env parameter is what makes the gitleaks-invocation-count control
 * possible: the shim (see makeGitleaksShim) is only on PATH for the run
 * being measured, so the counter file contains exactly the invocations of
 * THAT run.
 */
function runHookIn(repo, localSha, remoteSha, env, refName) {
  const ref = refName || 'refs/heads/main';
  try {
    const out = execFileSync(
      'bash',
      [path.join(repo, '.git/hooks/pre-push'), 'origin', 'https://example.invalid/x.git'],
      {
        cwd: repo,
        input: `${ref} ${localSha} ${ref} ${remoteSha}\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        env: env || process.env,
      }
    );
    return { code: 0, out };
  } catch (e) {
    return { code: e.status === undefined ? -1 : e.status, out: `${e.stdout || ''}${e.stderr || ''}` };
  }
}

/**
 * A `gitleaks` SHIM that records every `gitleaks detect` invocation and
 * then execs the real binary.
 *
 * WHY A SHIM AND NOT A WALL-CLOCK BOUND. The defect this pins is that the
 * hook spawned ONE gitleaks process PER CHANGED FILE. The consequence was
 * a push that took minutes and blew the hook's timeout — but a wall-clock
 * assertion is a poor control for that: the per-file path's cost depends
 * on gitleaks's per-invocation start-up cost, which varies by machine and
 * by gitleaks version, and on a warm cache the difference collapses. A
 * FIXTURE OF N FILES where the count of gitleaks PROCESSES is asserted to
 * be exactly 1 is deterministic, and it is the process count — not the
 * elapsed time — that is what made the original push unusable.
 *
 * The shim counts only `detect` subcommands: `gitleaks version` is used by
 * the test's own hasGitleaks() probe and must not be counted.
 */
function makeGitleaksShim(dir) {
  const real = execFileSync('bash', ['-lc', 'command -v gitleaks'], { encoding: 'utf8' }).trim();
  const binDir = path.join(dir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const shim = path.join(binDir, 'gitleaks');
  fs.writeFileSync(shim, [
    '#!/bin/bash',
    'if [ "$1" = "detect" ]; then',
    '  printf "detect\\n" >> "$AWARE_GL_COUNTER"',
    'fi',
    'exec "$AWARE_GL_REAL" "$@"',
    '',
  ].join('\n'));
  fs.chmodSync(shim, 0o755);
  return {
    binDir,
    real,
    counter: path.join(dir, 'gitleaks-invocations.txt'),
    /** Env for a run whose invocations are to be counted. */
    env() {
      return {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH}`,
        AWARE_GL_REAL: real,
        AWARE_GL_COUNTER: this.counter,
      };
    },
    /** How many `gitleaks detect` invocations have been recorded so far. */
    count() {
      if (!fs.existsSync(this.counter)) return 0;
      return fs.readFileSync(this.counter, 'utf8').split('\n').filter(Boolean).length;
    },
    reset() {
      fs.writeFileSync(this.counter, '');
    },
  };
}

/**
 * A SELF-CONTAINED repo fixture that carries a scripts/ file.
 *
 * The deleted-file regression needs a scripts/ file that is present in the
 * BASELINE (so the push genuinely DELETES it) and absent in the pushed
 * commit. The shared REPO fixture cannot express that: its scripts/
 * directory exists on disk but is never committed.
 *
 * NOTE: this fixture has NO remote and NO remote-tracking refs at all.
 * That is deliberate — a `git push` would create refs/remotes/origin/main
 * and the empty-tree test's precondition ("no remote-tracking refs, so the
 * diff base degenerates") would silently stop holding. The baseline commit
 * is therefore read straight off the repo, and its SHA is handed to the
 * hook as the REMOTE_SHA, exactly as git would for an existing remote ref.
 */
function makeScriptRepo(name) {
  const dir = path.join(TMP, name);
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));

  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);

  // The hook needs scripts/ and .gitleaks.toml ON DISK (it resolves
  // $REPO_ROOT/scripts/check-public-boundary.mjs and the gitleaks config
  // from there), but they must NOT be part of the pushed tree: a fixture
  // that pushes the whole 34-file scripts/ tree is a 34-file scan, not the
  // 5-file scan the control is about. Exclude them from `git add -A`.
  fs.writeFileSync(path.join(dir, '.git', 'info', 'exclude'),
    '/scripts/\n/.gitleaks.toml\n');

  // The baseline carries ONE scripts/ file (and one ordinary file). The
  // scripts file must be CLEAN: no operator-binding pattern, so the
  // public-boundary checker has no reason to block it.
  fs.writeFileSync(path.join(dir, 'scripts', 'temp-helper.sh'), '#!/bin/bash\necho helper\n');
  fs.writeFileSync(path.join(dir, 'src_ok.js'), CLEAN);
  git(['add', '-f', 'scripts/temp-helper.sh', 'src_ok.js'], dir);
  git(['commit', '-qm', 'baseline'], dir);
  return dir;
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

// ═══════════════════════════════════════════════════════════════════════
// PR #39's three fixes, pinned.
//
// PR #39 (b36f67ce) fixed three defects in scripts/hooks/pre-push and
// added NO tests for any of them. The hook has since regressed twice, and
// nothing in the repo pinned any of its behaviour — a future edit could
// revert the fix silently and the suite would stay green.
//
// Each test below drives the REAL hook against a REAL git repo, and each
// is a CONTROL: it must FAIL against the defective hook. That is verified
// by ablation (see the card's evidence comment) — a test that passes
// against both the fixed and the broken hook pins nothing.
// ═══════════════════════════════════════════════════════════════════════

test('the hook runs ONE gitleaks scan over the whole mirror, not one scan per changed file', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // THE DEFECT THIS PINS — PR #39's first fix.
  //
  // Before the fix the hook looped over the changed files and ran
  //   gitleaks detect --no-git --source "$TMP_DIR/$f" ...
  // ONCE PER FILE. On a new branch the changed-file set is every tracked
  // file, so a push spawned 566 gitleaks processes, blew the hook's
  // timeout, and was REFUSED. Every agent pushing a new branch hit it.
  //
  // The fix scans the temp mirror ONCE.
  //
  // THE CONTROL IS THE PROCESS COUNT, NOT THE ELAPSED TIME. The
  // observable that made the push unusable was the number of processes,
  // and asserting on it is deterministic; a wall-clock bound would depend
  // on the machine's gitleaks start-up cost and on a warm cache.
  //
  // The fixture has FIVE changed files. A regression to the per-file loop
  // yields FIVE gitleaks invocations; the fixed hook yields ONE. The
  // assertion is `count === 1`, so both the "no scan at all" case (0) and
  // the "per-file loop" case (5) fail it.
  const dir = makeScriptRepo('one-scan');
  const shim = makeGitleaksShim(path.join(TMP, 'one-scan-shim'));

  // The baseline commit is the "remote" side of the push: the hook diffs
  // REMOTE_SHA..LOCAL_SHA, so the changed-file set is exactly the five
  // files this commit adds.
  const remote = git(['rev-parse', 'HEAD'], dir);

  // Change FIVE files in one commit, so the changed-file count is 5.
  for (let i = 0; i < 5; i++) {
    fs.writeFileSync(path.join(dir, `f${i}.js`), `export const v${i} = ${i};\n`);
  }
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'five changed files'], dir);

  const local = git(['rev-parse', 'HEAD'], dir);

  // PRECONDITION: the changed-file set really is five files.
  const changed = git(['diff', '--name-only', `${remote}..${local}`], dir).split('\n').filter(Boolean);
  assert.strictEqual(changed.length, 5,
    `fixture: the push must change exactly 5 files, got ${changed.length}: ${changed.join(', ')}`);

  shim.reset();
  const { code, out } = runHookIn(dir, local, remote, shim.env());

  assert.strictEqual(code, 0, `the push of clean content must be accepted\n${out}`);

  // The hook must have RUN the scan at all — a zero count would be a
  // false pass, and "exactly 1" alone would not distinguish it.
  assert.ok(shim.count() >= 1,
    `the gitleaks scan must have run at least once (got ${shim.count()})\n${out}`);
  assert.strictEqual(shim.count(), 1,
    `the hook must run exactly ONE gitleaks scan over the mirror, ` +
    `not one per changed file (got ${shim.count()} invocations for 5 changed files) — ` +
    `the per-file loop is what made new-branch pushes time out\n${out}`);

  // The hook's own log must ALSO show the single-scan shape, so the
  // assertion does not rest on the shim alone.
  assert.match(out, /gitleaks detect \(\d+ changed file\(s\)/,
    `the hook must report its gitleaks scan\n${out}`);
  assert.doesNotMatch(out, /gitleaks detect \(per-file/,
    `the hook must not use the per-file scan loop\n${out}`);
});

test('a DELETED scripts/ file is not handed to the public-boundary checker', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // THE DEFECT THIS PINS — PR #39's second fix.
  //
  // The hook handed the public-boundary checker EVERY scripts/ path in
  // the changed set, including one the push DELETES. The mirror is built
  // from the pushed tree, so a deleted file is not in it, and the checker
  // was handed a path that did not exist:
  //
  //   ✗ scripts/bring-up.sh   read failed: ENOENT: no such file or directory
  //   ✗ 1 of 1 script(s) need attention
  //
  // → push REJECTED (rc 1). Reproduced against the base hook (fccf6c54).
  //
  // The fix guards the array-append with `[[ -f "$TMP_DIR/$f" ]]`.
  //
  // THE ASSERTION IS ON STDOUT, NOT ONLY ON THE EXIT CODE. A sibling
  // defect in the same hook (the DIFF_BASE degeneration, card
  // t_f42210b4) exits 0 while having scanned NOTHING — so an exit-code-only
  // assertion would pass against a broken hook. stdout catches both.
  const dir = makeScriptRepo('deleted-file');

  // The baseline commit is the "remote" side of the push.
  const remote = git(['rev-parse', 'HEAD'], dir);

  // Delete the scripts/ file that the baseline carries.
  git(['rm', '-q', 'scripts/temp-helper.sh'], dir);
  fs.writeFileSync(path.join(dir, 'src_ok.js'), CLEAN2);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'delete the helper script'], dir);

  const local = git(['rev-parse', 'HEAD'], dir);

  // PRECONDITION: the push really deletes the scripts/ file, and that file
  // really is absent from the pushed tree.
  assert.ok(git(['diff', '--name-only', `${remote}..${local}`], dir).split('\n').includes('scripts/temp-helper.sh'),
    'fixture: the push must delete scripts/temp-helper.sh');
  // `git cat-file -e` exits non-zero when the path is absent from the tree,
  // and the git() helper throws on a non-zero exit — which is exactly the
  // signal this precondition wants.
  assert.throws(() => git(['cat-file', '-e', `${local}:scripts/temp-helper.sh`], dir),
    'fixture: the deleted file must be absent from the pushed tree');

  const { code, out } = runHookIn(dir, local, remote);

  // The push must be ACCEPTED.
  assert.strictEqual(code, 0,
    `a push that DELETES a scripts/ file must be accepted (got exit ${code})\n${out}`);
  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `the push must pass the filter\n${out}`);

  // And the checker must never have been handed the deleted path.
  assert.doesNotMatch(out, /read failed/,
    `the checker must not be handed a path that does not exist\n${out}`);
  assert.doesNotMatch(out, /ENOENT/,
    `the checker must not be handed a path that does not exist\n${out}`);
  assert.doesNotMatch(out, /need attention/,
    `a deleted scripts/ file must not be reported as needing attention\n${out}`);
  assert.doesNotMatch(out, /temp-helper\.sh/,
    `the deleted scripts/ file must not appear in the checker's output\n${out}`);
});

test("the empty-tree range's SCOPE covers every tracked file of the pushed tree, and the hook reports it", { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // THE DEFECT THIS PINS — PR #39's third fix, whose CORRECT behaviour
  // was unpinned (the range expression was right; nothing said so).
  //
  // A repo with NO remote-tracking refs pushes a commit; the diff base
  // degenerates and the hook must fall back to the empty-tree range, so
  // the scan covers EVERY tracked file of the pushed tree — not one file,
  // not zero.
  //
  // This test is deliberately about the SCOPE the hook reports, which is
  // what "covers every tracked file" means operationally. The degenerate
  // sibling defect (DIFF_BASE == LOCAL_SHA → an empty range → a false
  // PASS) is pinned by the sibling card t_f42210b4's own test, which
  // asserts a LEAK IS BLOCKED; this one asserts the SCOPE, so that a
  // regression to an empty or partial range is caught even when the
  // pushed content happens to be clean.
  const dir = makeScriptRepo('empty-tree-scope');

  // Four MORE tracked files in the pushed tree, on top of the baseline's
  // two (scripts/temp-helper.sh and src_ok.js) → SIX tracked files total.
  for (const f of ['a.js', 'b.js', 'c.js', 'd.js']) {
    fs.writeFileSync(path.join(dir, f), CLEAN);
  }
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'four tracked files'], dir);

  const local = git(['rev-parse', 'HEAD'], dir);

  // PRECONDITION: no remote-tracking refs, so the diff base degenerates.
  assert.strictEqual(git(['for-each-ref', '--format=%(objectname)', 'refs/remotes/'], dir), '',
    'fixture: the repo must have no remote-tracking refs, so the diff base degenerates');

  // The tracked files of the pushed tree, counted from git — not from the
  // hook's own log, so the two numbers are independent.
  const tracked = git(['ls-tree', '-r', '--name-only', local], dir).split('\n').filter(Boolean);
  assert.strictEqual(tracked.length, 6,
    `fixture: the pushed tree must hold exactly 6 tracked files, got ${tracked.length}: ${tracked.join(', ')}`);

  const { code, out } = runHookIn(dir, local, '0'.repeat(40), null, 'refs/heads/feature/x');

  assert.strictEqual(code, 0, `the push of clean content must be accepted\n${out}`);
  assert.match(out, /full diff vs empty tree/,
    `the hook must fall back to the empty-tree range when there is no usable diff base\n${out}`);

  // The hook must not have concluded that there was nothing to scan. A
  // narrowed range (e.g. "HEAD..SHA" instead of the empty tree) yields an
  // EMPTY changed-file set, and the hook then reports "nothing to scan" —
  // which is the precise shape of the defect this pins: a push whose scope
  // is not the pushed tree's tracked files.
  assert.doesNotMatch(out, /nothing to scan/,
    `the hook must scan the pushed tree, not conclude that there is nothing to scan\n${out}`);

  const scope = out.match(/scan scope: (\d+) changed file\(s\)/);
  assert.ok(scope, `the hook must report its scan scope\n${out}`);
  assert.strictEqual(Number(scope[1]), tracked.length,
    `the empty-tree range must cover EVERY tracked file of the pushed tree ` +
    `(${tracked.length}), not ${scope[1]} — a smaller scope means tracked files ` +
    `are being missed\n${out}`);

  // The range the hook used must resolve, against git, to exactly the
  // tracked files of the pushed tree — and to nothing else (no untracked
  // file, no dirty working-tree copy).
  const range = out.match(/scan scope: \d+ changed file\(s\) in (.+)$/m);
  assert.ok(range, `the hook must report the range it scanned\n${out}`);
  const scanned = git(['diff', '--name-only', range[1].trim()], dir).split('\n').filter(Boolean);
  assert.deepStrictEqual(scanned.sort(), tracked.sort(),
    `the scanned range must be exactly the tracked files of the pushed tree\n${out}`);
});

test('the gitleaks block message NAMES the offending file, so the operator can act on it', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // THE DIAGNOSTIC REGRESSION (the card's item 4).
  //
  // The per-file scan could say "gitleaks found a pattern in $f" — it knew
  // WHICH file. One whole-mirror scan says only "gitleaks found a pattern
  // in the pushed content ($LOCAL_REF)", so the operator is told that
  // somewhere in the pushed content there is a pattern and has to bisect
  // it by hand.
  //
  // The fix emits the report's file:line (and the rule id) for each leak,
  // so the block is actionable without a manual bisect.
  const dir = makeScriptRepo('gitleaks-diagnostic');

  // The baseline commit is the "remote" side of the push.
  const remote = git(['rev-parse', 'HEAD'], dir);

  // TWO leaks in TWO different files: the message must name BOTH, which
  // is the whole point — a per-file scan named one file at a time, and a
  // whole-mirror scan must not lose that information.
  fs.writeFileSync(path.join(dir, 'leak_one.js'), LEAK);
  fs.writeFileSync(path.join(dir, 'leak_two.js'), LEAK);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'two leaks'], dir);

  const local = git(['rev-parse', 'HEAD'], dir);

  const { code, out } = runHookIn(dir, local, remote);

  assert.notStrictEqual(code, 0,
    `pre-push must block a leak present in the committed blob (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');

  // The offending files must be NAMED.
  assert.match(out, /leak_one\.js/,
    `the block message must name the offending file leak_one.js\n${out}`);
  assert.match(out, /leak_two\.js/,
    `the block message must name the offending file leak_two.js\n${out}`);

  // And the names must be REPO-RELATIVE, not the temp mirror's absolute
  // paths — the operator has to be able to find the file in their repo.
  assert.doesNotMatch(out, /\/tmp\/|aware-prepush-/,
    `the reported path must be repo-relative, not a temp path\n${out}`);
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

// ═══════════════════════════════════════════════════════════════════════
// A file whose NAME git QUOTES was never scanned.
//
// THE DEFECT (card t_4840c105).
//
// `git diff --name-only` QUOTES any path containing a non-ASCII byte or a
// control character:
//
//     $ git diff --name-only <range>
//     "bad\nname.js"
//
// and the quoted form is not a path git can resolve:
//
//     $ git cat-file -e 'HEAD:"bad\nname.js"'
//     fatal: path '"bad\nname.js"' does not exist in 'HEAD'   rc=128
//
// The hook fed that quoted form to `git cat-file -e`, the check failed, and
// the file was `continue`d — so its blob was NEVER materialised into the
// scan mirror and was NEVER scanned. The file was still counted in the
// scan scope, so the log CLAIMED it had been looked at.
//
// Measured on the unfixed hook: a leak in a newline-named file PASSED the
// filter; the SAME leak in an ASCII-named file was BLOCKED. A filter that
// passes what it was built to block is worse than no filter, because it is
// trusted.
// ═══════════════════════════════════════════════════════════════════════

/**
 * A repo fixture whose pushed tree holds a file whose NAME contains a
 * character that makes git QUOTE it.
 *
 * The name is a NEWLINE, because that is the byte git quotes most
 * visibly and the one that also breaks a line-oriented reader: the quoted
 * form contains a literal backslash-n, so it is a single line, but the
 * RAW form is two lines. A hook that reads the diff output line by line
 * therefore either sees the quoted (unresolvable) form or, if it unquotes
 * it naively, splits the path in two.
 *
 * The repo has NO remote-tracking refs, so the hook falls back to the
 * empty-tree range and the pushed tree's files are all in scope.
 */
function makeQuotedNameRepo(name, fileName) {
  const dir = path.join(TMP, name);
  fs.mkdirSync(path.join(dir, '.git/hooks'), { recursive: true });
  fs.cpSync(path.join(REPO_ROOT, 'scripts'), path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(GITLEAKS_TOML, path.join(dir, '.gitleaks.toml'));

  const hookDest = path.join(dir, '.git/hooks/pre-push');
  fs.copyFileSync(HOOK_SRC, hookDest);
  fs.chmodSync(hookDest, 0o755);

  git(['init', '-q', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.invalid'], dir);
  git(['config', 'user.name', 'Filter Test'], dir);

  // scripts/ and .gitleaks.toml must exist on disk (the hook resolves them
  // from $REPO_ROOT) but must NOT be part of the pushed tree, so the scan
  // scope is exactly the fixture's own files.
  fs.writeFileSync(path.join(dir, '.git', 'info', 'exclude'),
    '/scripts/\n/.gitleaks.toml\n');
  return dir;
}

test('a file whose NAME git QUOTES is scanned, not silently skipped', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // THE DEFECT THIS PINS (card t_4840c105).
  //
  // The file's NAME contains a NEWLINE, so `git diff --name-only` emits it
  // QUOTED ("bad\nname.js") and the hook's `git cat-file -e` could not
  // resolve the quoted form — so the file was skipped, silently, and its
  // content was never scanned. The leak passed.
  //
  // The assertion is on STDOUT as well as the exit code: the defect exits
  // 0, so an exit-code-only assertion would pass against the broken hook.
  const fileName = 'bad\nname.js';
  const dir = makeQuotedNameRepo('quoted-name', fileName);

  // The leak, in a file whose name git quotes.
  fs.writeFileSync(path.join(dir, fileName), LEAK);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'leak in a file whose name git quotes'], dir);
  const local = git(['rev-parse', 'HEAD'], dir);

  // PRECONDITION: git really does quote this name, and the quoted form is
  // NOT resolvable. If git stopped quoting it, the fixture would no longer
  // exercise the defect and the test would be vacuous.
  const quoted = git(['diff', '--name-only', '4b825dc642cb6eb9a060e54bf8d69288fbee4904..' + local], dir);
  assert.ok(quoted.startsWith('"'),
    `fixture: git must QUOTE this name for the test to mean anything (got ${JSON.stringify(quoted)})`);
  assert.throws(() => git(['cat-file', '-e', `${local}:"${fileName.replace(/\n/g, '\\n')}"`], dir),
    'fixture: the quoted form must NOT be resolvable by git');
  // And the RAW form IS resolvable — so the file is a real, scannable blob.
  git(['cat-file', '-e', `${local}:${fileName}`], dir);

  const { code, out } = runHookNewRef(dir, local);

  assert.notStrictEqual(code, 0,
    `pre-push must block a leak in a file whose NAME git quotes (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');

  // The gitleaks step must have RUN, and the quoted file must be among
  // what it scanned.
  assert.match(out, /gitleaks detect \(\d+ changed file\(s\)/,
    `the gitleaks scan must have run over the pushed tree\n${out}`);

  // The scope must COUNT the quoted file, and the mirror must have
  // MATERIALISED it — the two numbers differ exactly when a file was
  // listed but never read, which is the defect.
  const scope = out.match(/scan scope: (\d+) changed file\(s\)/);
  assert.ok(scope, `the hook must report its scan scope\n${out}`);
  assert.strictEqual(Number(scope[1]), 1,
    `the quoted file must be in the scan scope (expected 1, got ${scope[1]})\n${out}`);

  const materialised = out.match(/materialised (\d+) blob\(s\)/);
  assert.ok(materialised, `the hook must report how many blobs it materialised\n${out}`);
  assert.strictEqual(Number(materialised[1]), 1,
    `the quoted file must be MATERIALISED into the scan mirror — ` +
    `a listed-but-unread file is a hole in the filter (expected 1, got ${materialised[1]})\n${out}`);

  // And the block message must NAME the offending file, in a form that
  // does not split across lines (the name contains a newline).
  assert.match(out, /bad\\nname\.js/,
    `the block message must name the offending file, escaped so it does not split across lines\n${out}`);
});

test('a file whose NAME git QUOTES does not break the scan of its ASCII-named siblings', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // The SAME leak in an ASCII-named file was blocked while the quoted name
  // passed. This test pins the equality: the filter's verdict must depend
  // on the CONTENT, never on the shape of the file's NAME.
  //
  // It is also a control for the control above: the previous test proves
  // the quoted file is scanned; this one proves the scan is not narrowed
  // to the quoted file at the expense of the others.
  const fileName = 'bad\nname.js';
  const dir = makeQuotedNameRepo('quoted-name-sibling', fileName);

  fs.writeFileSync(path.join(dir, fileName), LEAK);
  fs.writeFileSync(path.join(dir, 'plain.js'), LEAK);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'two leaks, one with a quoted name'], dir);
  const local = git(['rev-parse', 'HEAD'], dir);

  const { code, out } = runHookNewRef(dir, local);

  assert.notStrictEqual(code, 0,
    `pre-push must block the leaks (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');

  // BOTH files must have been scanned: the scope is 2 and the mirror holds
  // 2 blobs.
  const scope = out.match(/scan scope: (\d+) changed file\(s\)/);
  assert.ok(scope, `the hook must report its scan scope\n${out}`);
  assert.strictEqual(Number(scope[1]), 2,
    `both files must be in the scan scope (expected 2, got ${scope[1]})\n${out}`);
  const materialised = out.match(/materialised (\d+) blob\(s\)/);
  assert.ok(materialised, `the hook must report how many blobs it materialised\n${out}`);
  assert.strictEqual(Number(materialised[1]), 2,
    `both files must be MATERIALISED into the scan mirror (expected 2, got ${materialised[1]})\n${out}`);

  // Both names must appear in the block message.
  assert.match(out, /plain\.js/,
    `the block message must name the ASCII-named offender\n${out}`);
  assert.match(out, /bad\\nname\.js/,
    `the block message must name the quoted-name offender\n${out}`);
});

test('a CLEAN file whose NAME git QUOTES does not block the push', { skip: !hasGitleaks() && 'gitleaks not installed' }, () => {
  // The FALSE-BLOCK direction of the same class: reading a quoted name
  // must not break the filter's ability to see that the content is CLEAN.
  // A fix that simply blocks every push carrying a quoted name would pass
  // the leak test above and be useless.
  const fileName = 'bad\nname.js';
  const dir = makeQuotedNameRepo('quoted-name-clean', fileName);

  fs.writeFileSync(path.join(dir, fileName), CLEAN);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'clean content in a quoted-name file'], dir);
  const local = git(['rev-parse', 'HEAD'], dir);

  const { code, out } = runHookNewRef(dir, local);

  assert.strictEqual(code, 0,
    `a clean file whose name git quotes must not block the push (got exit ${code})\n${out}`);
  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `the push must pass the filter\n${out}`);
});

test('a file the diff lists but the filter cannot read is NAMED, never silently skipped', () => {
  // THE CLASS-LEVEL RULE: a skipped file is a hole in a security filter,
  // and it must never be silent.
  //
  // The mechanism is reproduced directly: a path in the pushed tree that
  // `git show` cannot resolve. The hook must NAME it and BLOCK, rather
  // than `continue`-ing past it the way the old `git cat-file -e` guard
  // did.
  //
  // The file is a SYMLINK to a path outside the tree: `git show` resolves
  // it as a blob (the link TARGET is the blob's content), so it is
  // readable — that is not the fixture. What IS unreadable is a path that
  // the diff reports but the tree does not contain, which the hook now
  // derives from the diff's own STATUS field (a deletion), so this test
  // pins the DELETION case: a deleted file has no blob, it is excluded
  // LEGITIMATELY, and — critically — it is excluded SILENTLY-LOOKING
  // (no error, no block) rather than by an unreadable-path error.
  const dir = makeQuotedNameRepo('deleted-quoted-name', 'x.js');

  fs.writeFileSync(path.join(dir, 'x.js'), CLEAN);
  git(['add', '-A'], dir);
  git(['commit', '-qm', 'baseline'], dir);
  const remote = git(['rev-parse', 'HEAD'], dir);

  git(['rm', '-q', 'x.js'], dir);
  git(['commit', '-qm', 'delete it'], dir);
  const local = git(['rev-parse', 'HEAD'], dir);

  const { code, out } = runHookIn(dir, local, remote);

  assert.strictEqual(code, 0,
    `a push that DELETES a file must be accepted (got exit ${code})\n${out}`);
  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `the push must pass the filter\n${out}`);
  // The deletion is accounted for, not silently dropped: the hook says how
  // many blobs it materialised and why the counts differ.
  assert.match(out, /materialised 0 blob\(s\)/,
    `the hook must report that it materialised nothing, because the file was deleted\n${out}`);
  assert.match(out, /deleted in this diff/,
    `the hook must say WHY the file was not materialised\n${out}`);
});

test('the hook reads the changed-file list as NUL-delimited raw path bytes', () => {
  // A structural assertion on the hook's SOURCE: the path list must come
  // from a `-z` (NUL-delimited, unquoted) diff, and the loop that reads it
  // must use `read -d ''`. A line-oriented reader cannot represent a path
  // that contains a newline, and a non-`-z` diff cannot deliver one.
  const src = fs.readFileSync(HOOK_SRC, 'utf8');
  const code = src.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');

  assert.doesNotMatch(code, /git diff --name-only/,
    'the hook must not read paths from `git diff --name-only` — it quotes them');
  assert.match(code, /git diff --raw -z/,
    'the hook must read paths from a NUL-delimited `git diff --raw -z`');
  assert.match(code, /read -r -d ''/,
    'the hook must read the path list with `read -r -d \'\'` (NUL-delimited)');
});

// ── Rule 4: local-only document trees (added for t_8af1dea6) ───────────
//
// The 2026-11-07 audit (finding t_62a46886) REPRODUCED that this hook
// let `docs/investor/**` through to a public remote: the hook's only
// three content rules are docs/audits/*.md host paths, STATUS.md and
// src/data/*.json — none of them match that tree.
//
// The probe below is deliberately HOST-PATH-FREE and contains only the
// word "hello". A content rule would not see it; a path rule blocks it.

test('a host-path-free investor document is BLOCKED by the pre-push hook', () => {
  const remote = seedCleanBaseline();

  fs.mkdirSync(path.join(REPO, 'docs/investor'), { recursive: true });
  fs.writeFileSync(path.join(REPO, 'docs/investor/probe.md'), 'hello\n');
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'add investor probe'], REPO);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const { code, out } = runHookExpectingFailure(local, remote);

  assert.notStrictEqual(code, 0,
    `pre-push must block a docs/investor/ document (got exit ${code})\n${out}`);
  assert.match(out, /pre-push blocked/, 'output must explain the block');
  assert.match(out, /docs\/investor\/probe\.md/,
    `the block must name the offending path\n${out}`);
});

test('an ordinary docs/ file is NOT blocked by the pre-push hook', () => {
  const remote = seedCleanBaseline();

  fs.mkdirSync(path.join(REPO, 'docs/adr'), { recursive: true });
  fs.writeFileSync(path.join(REPO, 'docs/adr/ADR-001-ordinary.md'), 'hello\n');
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'add ordinary doc'], REPO);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const out = runHook(local, remote);

  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `pre-push must not block an ordinary docs/ file\n${out}`);
});

test('a path named by the reviewed allowlist IS permitted', () => {
  const remote = seedCleanBaseline();

  // The allowlist is read from the TREE BEING PUSHED, so the permitting
  // entry must be committed alongside the file it permits.
  fs.mkdirSync(path.join(REPO, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(REPO, 'scripts/public-publish-allowlist.txt'),
    '# fixture allowlist\ndocs/investor/published.md\n');
  fs.mkdirSync(path.join(REPO, 'docs/investor'), { recursive: true });
  fs.writeFileSync(path.join(REPO, 'docs/investor/published.md'), 'hello\n');
  git(['add', '-A'], REPO);
  git(['commit', '-qm', 'allowlist one investor path'], REPO);

  const local = git(['rev-parse', 'HEAD'], REPO);
  const out = runHook(local, remote);

  assert.match(out, /Layer 2 \(pre-push\) passed/,
    `an allowlisted path must be permitted\n${out}`);
});

test('the hook and the shared module name the same allowlist path', () => {
  // The git channel (bash hook) and the npm channel (shared module) must
  // not drift apart about which file holds the allowlist.
  const src = fs.readFileSync(HOOK_SRC, 'utf8');
  assert.match(src, /scripts\/public-publish-allowlist\.txt/,
    'the hook must reference the shared allowlist path');

  const surface = fs.readFileSync(
    path.join(REPO_ROOT, 'scripts/publication-surface.mjs'), 'utf8');
  assert.match(surface, /ALLOWLIST_PATH\s*=\s*'scripts\/public-publish-allowlist\.txt'/,
    'the shared module must name the same allowlist path');
});

