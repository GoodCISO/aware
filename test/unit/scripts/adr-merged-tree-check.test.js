// test/unit/scripts/adr-merged-tree-check.test.js
//
// Tests for scripts/adr-merged-tree-check.mjs — the guard that checks ADR
// number uniqueness over the MERGED TREE.
//
// THE DEFECT THIS GUARDS AGAINST
// ───────────────────────────────
// An ADR number is a CITATION KEY. This repo cites decisions at section
// granularity ("per ADR-084 §D6"), so two documents claiming one number make
// every reference ambiguous — and the ambiguity lands on the exact clause
// being relied on.
//
// `scripts/pre-commit-check.sh` implements the ADR-uniqueness rule, but rules
// (a)/(e) read the WORKING TREE. Measured on 2026-12-07: FOUR distinct
// documents claimed ADR-084 across four branches, and the working-tree gate
// returned rc=0 on every one of them, because each branch's working tree
// carried exactly one ADR-084. The collision only becomes real at MERGE time,
// when the second document silently wins the key.
//
// THE THREE CONTROLS
// ──────────────────
// A detector that reports a collision for everything is a noise source that
// trains its readers to ignore it. A detector that reports nothing is worse.
//
//   1. NEGATIVE CONTROL — a merged tree that carries two documents claiming
//      one number MUST be reported (exit 1), and the number and BOTH
//      documents MUST be named.
//   2. POSITIVE CONTROL — a merged tree with one document per number MUST be
//      reported clean (exit 0).
//   3. ABLATION — the verdict MUST MOVE. A guard whose verdict does not change
//      when the collision is introduced is not testing the collision. This is
//      the control that distinguishes a real instrument from a decoration.
//
// THE DELTA IS THE POINT
// ──────────────────────
// A branch inherits collisions from its base. The cyber-risk branch inherits
// ADR-083 (generated-matrix vs compose-credential) from PR #34, which is
// another lane's open PR. A guard that reported inherited collisions as
// failures would be a guard nobody could turn green — and a guard that can
// never go green protects nothing. So the rule is: THIS BRANCH MUST NOT ADD
// A COLLISION. These tests pin that distinction from both sides.
//
// These tests are STATIC: they need no network, no credentials, no daemon.
// They do shell out to `git`, against a synthetic repository in a temp dir.

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const CHECK = path.join(REPO_ROOT, 'scripts', 'adr-merged-tree-check.mjs');

// ── helpers ────────────────────────────────────────────────────────────

function makeRepo(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const git = (args, opts = {}) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8', ...opts });
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 'test@local']);
  git(['config', 'user.name', 'test']);
  git(['config', 'commit.gpgsign', 'false']);
  return { dir, git };
}

function writeAdr(dir, name, body) {
  fs.mkdirSync(path.join(dir, 'docs', 'adr'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'adr', name), body || `# ${name}\n`);
}

function runCheck(dir, extraArgs = []) {
  try {
    const stdout = execFileSync('node', [CHECK, ...extraArgs], {
      cwd: dir,
      encoding: 'utf8',
    });
    return { code: 0, stdout };
  } catch (err) {
    // A non-zero exit is a legitimate outcome of the check; capture it.
    return { code: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}

// ── the instrument exists and declares its own failure mode ───────────

test('adr-merged-tree-check: the check script exists', () => {
  assert.ok(fs.existsSync(CHECK), 'scripts/adr-merged-tree-check.mjs must exist');
});

test('adr-merged-tree-check: the check exits 2 (not 0) when it cannot run', () => {
  // A broken instrument must never read as "clean". Point it at a directory
  // that is not a git repository and assert it FAILS LOUDLY.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adr-not-a-repo-'));
  try {
    const { code, stderr } = runCheck(dir);
    assert.strictEqual(
      code,
      2,
      `a check that cannot run must exit 2, not ${code} — a non-zero-but-not-2 exit ` +
        'means the failure mode itself is untested'
    );
    assert.ok(
      stderr.includes('adr-merged-tree-check'),
      'the failure must be reported on stderr with the script name\n' + stderr
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── the base must resolve, and a bad base must fail loudly ────────────

test('adr-merged-tree-check: an unresolvable --base exits 2, never 0', () => {
  const { dir, git } = makeRepo('adr-merged-badbase-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: ADR-100']);

    const { code, stderr } = runCheck(dir, ['--base=refs/heads/no-such-branch']);
    assert.strictEqual(
      code,
      2,
      `a base ref that does not resolve must exit 2, not ${code} — otherwise a ` +
        'typo in the base silently degrades the guard to "no collisions"\n' + stderr
    );
    assert.ok(
      stderr.includes('no-such-branch'),
      'the failure must name the unresolvable base ref\n' + stderr
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── NEGATIVE CONTROL — the detector must detect ────────────────────────

test('adr-merged-tree-check: NEGATIVE CONTROL — a merged tree with two documents claiming one number is reported', () => {
  const { dir, git } = makeRepo('adr-merged-negative-');
  try {
    // main carries ONE ADR-100.
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: ADR-100']);

    // A branch adds a SECOND document claiming ADR-100.
    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a second ADR-100']);

    const { code, stdout } = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      code,
      1,
      `the check must exit 1 when the merge introduces an ADR-number collision; got ${code}.\n${stdout}`
    );
    assert.ok(
      stdout.includes('ADR-100'),
      'the check must name the colliding number\n' + stdout
    );
    assert.ok(
      stdout.includes('docs/adr/ADR-100-aware-first-decision.md') &&
        stdout.includes('docs/adr/ADR-100-aware-second-decision.md'),
      'the check must name BOTH colliding documents\n' + stdout
    );
    assert.ok(
      !stdout.includes('✅'),
      'the check must not report success when a collision exists\n' + stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── POSITIVE CONTROL — a clean population reports clean ────────────────

test('adr-merged-tree-check: POSITIVE CONTROL — one document per number reports clean', () => {
  const { dir, git } = makeRepo('adr-merged-positive-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: ADR-100']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    const { code, stdout } = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      code,
      0,
      `the check must exit 0 when every number is claimed once; got ${code}.\n${stdout}`
    );
    assert.ok(
      stdout.includes('✅'),
      'the check must report success on a clean population\n' + stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── ABLATION — the verdict must MOVE ──────────────────────────────────
//
// This is the control that distinguishes a real instrument from a
// decoration. The SAME branch is checked BEFORE and AFTER a colliding
// document is introduced, and the verdict must change. If the verdict did
// not move, the check would be reading something other than the collision.

test('adr-merged-tree-check: ABLATION — the verdict MOVES when the collision is introduced', () => {
  const { dir, git } = makeRepo('adr-merged-ablation-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: ADR-100']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    // STATE A — before the collision exists.
    const before = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      before.code,
      0,
      'STATE A (no collision) must be clean\n' + before.stdout
    );

    // Introduce the collision on the SAME branch.
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: now a second ADR-100']);

    // STATE B — after.
    const after = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      after.code,
      1,
      'STATE B (collision introduced) must fail — if the verdict did not MOVE, ' +
        'the check is not testing the collision\n' + after.stdout
    );

    // The verdicts must genuinely DIFFER, not merely both be non-empty.
    assert.notStrictEqual(
      before.code,
      after.code,
      'the verdict must change between STATE A and STATE B'
    );
    assert.ok(
      after.stdout.includes('ADR-100') && !before.stdout.includes('ADR-100-aware-second'),
      'STATE B must name the newly introduced collision\n' + after.stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── THE DELTA — inherited collisions are not this branch's fault ───────

test('adr-merged-tree-check: a collision present in the BASE is inherited, not introduced', () => {
  const { dir, git } = makeRepo('adr-merged-inherited-');
  try {
    // The BASE already carries two documents claiming ADR-100. That is a
    // pre-existing problem the base has, and the branch does not introduce.
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: already collided']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    const { code, stdout } = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      code,
      0,
      'a collision inherited from the base must NOT fail the branch — a guard ' +
        'that can never go green protects nothing\n' + stdout
    );
    assert.ok(
      stdout.includes('Inherited'),
      'the inherited collision must still be REPORTED, as context\n' + stdout
    );
    assert.ok(
      stdout.includes('ADR-100'),
      'the inherited collision must be named\n' + stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('adr-merged-tree-check: --strict DOES fail on an inherited collision', () => {
  const { dir, git } = makeRepo('adr-merged-strict-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: already collided']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    const { code, stdout } = runCheck(dir, ['--base=main', '--strict']);
    assert.strictEqual(
      code,
      1,
      '--strict must fail when the merged tree carries ANY collision\n' + stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── --against attributes a collision to the change that introduced it ──

test('adr-merged-tree-check: --against=HEAD~1 attributes a collision to the commit that added it', () => {
  const { dir, git } = makeRepo('adr-merged-against-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: ADR-100']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    // A LATER commit adds the collision.
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: now a second ADR-100']);

    // Against the branch's whole history: the branch introduces it.
    const branchLevel = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      branchLevel.code,
      1,
      'against the base, the branch introduces the collision\n' + branchLevel.stdout
    );

    // Against the PREVIOUS commit: HEAD~1 does NOT have the collision, so
    // the LAST commit is what introduced it. The check must say so.
    const commitLevel = runCheck(dir, ['--base=main', '--against=HEAD~1']);
    assert.strictEqual(
      commitLevel.code,
      1,
      'against HEAD~1 the last commit is what introduced the collision, so it ' +
        'must be reported\n' + commitLevel.stdout
    );
    assert.ok(
      commitLevel.stdout.includes('ADR-100'),
      'the collision must be named\n' + commitLevel.stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('adr-merged-tree-check: a commit that REMOVES a collision reports clean', () => {
  const { dir, git } = makeRepo('adr-merged-removes-');
  try {
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: two documents claim ADR-100']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    // The renumber: the second ADR-100 document becomes ADR-102.
    fs.renameSync(
      path.join(dir, 'docs', 'adr', 'ADR-100-aware-second-decision.md'),
      path.join(dir, 'docs', 'adr', 'ADR-102-aware-second-decision.md')
    );
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'renumber: second ADR-100 becomes ADR-102']);

    // The whole branch no longer carries the collision, and the base DOES
    // carry it — so the branch REMOVED an inherited collision. The guard
    // must not report that as a failure.
    const branchLevel = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      branchLevel.code,
      0,
      'the branch REMOVED the inherited collision, so it must not be reported ' +
        'as introduced\n' + branchLevel.stdout
    );

    // --strict is the discriminating observation: the MERGED tree carries no
    // collision, while the BASE does. That is the removal, measured.
    const strictMerged = runCheck(dir, ['--base=main', '--strict']);
    assert.strictEqual(
      strictMerged.code,
      0,
      'the merged tree must carry no collision after the renumber\n' +
        strictMerged.stdout
    );

    // ...and the BASE's collision IS there, so the removal is real and the
    // guard is not simply blind. Measured directly with git, so the claim
    // does not rest on the script under test.
    const baseTree = git(['rev-parse', 'main^{tree}']).trim();
    const baseAdrs = git(['ls-tree', '--name-only', baseTree, 'docs/adr/'])
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    assert.strictEqual(
      baseAdrs.filter((f) => f.includes('ADR-100')).length,
      2,
      'the base must really carry two ADR-100 documents, or this test proves ' +
        'nothing\n' + baseAdrs.join(', ')
    );
    assert.strictEqual(
      baseAdrs.filter((f) => f.includes('ADR-102')).length,
      0,
      'the base must not carry ADR-102\n' + baseAdrs.join(', ')
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── the SUBJECT is the index, so a fix can pass its own gate ──────────
//
// A pre-commit hook runs BEFORE the commit exists. If the check only ever
// looked at HEAD, it would never see the change it is meant to vet, and a
// commit that FIXES a collision could not pass the gate that flagged it.
// That is not hypothetical: it is exactly what happened while building
// this — the ADR-092 renumber was blocked by the check it had just made
// green.

test('adr-merged-tree-check: the check evaluates the INDEX, so a staged fix is seen', () => {
  const { dir, git } = makeRepo('adr-merged-index-');
  try {
    // main carries two documents claiming ADR-100.
    writeAdr(dir, 'ADR-100-aware-first-decision.md');
    writeAdr(dir, 'ADR-100-aware-second-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'base: two documents claim ADR-100']);

    git(['checkout', '-q', '-b', 'feature']);
    writeAdr(dir, 'ADR-101-aware-distinct-decision.md');
    git(['add', '-A']);
    git(['commit', '-q', '-m', 'feature: a distinct ADR-101']);

    // HEAD still carries the collision. It is INHERITED (the base carries it
    // too), so the default delta verdict is clean — but --strict must see it,
    // which is the discriminating observation.
    const atHead = runCheck(dir, ['--base=main', '--head', '--strict']);
    assert.strictEqual(
      atHead.code,
      1,
      'the committed state carries the collision\n' + atHead.stdout
    );

    // Stage the FIX without committing it — exactly the pre-commit state.
    fs.renameSync(
      path.join(dir, 'docs', 'adr', 'ADR-100-aware-second-decision.md'),
      path.join(dir, 'docs', 'adr', 'ADR-102-aware-second-decision.md')
    );
    git(['add', '-A']);

    const atIndex = runCheck(dir, ['--base=main']);
    assert.strictEqual(
      atIndex.code,
      0,
      'the STAGED state carries no collision, so the check must report clean — ' +
        'a fix must be able to pass the gate that flagged it\n' + atIndex.stdout
    );

    // ...and --head must still report the committed state as colliding.
    const stillAtHead = runCheck(dir, ['--base=main', '--head', '--strict']);
    assert.strictEqual(
      stillAtHead.code,
      1,
      '--head must still evaluate HEAD, not the index\n' + stillAtHead.stdout
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── THE INVARIANT THIS CARD WAS FILED FOR ─────────────────────────────
//
// The specific defect: the cyber-risk catalogue ADR and the
// effect-verification ADR both claimed ADR-084. The catalogue has been
// renumbered to ADR-090 on its branch. This asserts the renumber landed
// where it was supposed to, in the three places that matter: the filename,
// the H1, and every cross-reference in the branch's source.

test('adr-merged-tree-check: the cyber-risk catalogue ADR is ADR-090, not ADR-084', () => {
  const adrDir = path.join(REPO_ROOT, 'docs', 'adr');
  const names = fs.readdirSync(adrDir);

  assert.ok(
    !names.includes('ADR-084-aware-uk-regulator-ai-cyber-catalog.md'),
    'the cyber-risk catalogue ADR must no longer be filed under ADR-084'
  );
  assert.ok(
    names.includes('ADR-090-aware-uk-regulator-ai-cyber-catalog.md'),
    'the cyber-risk catalogue ADR must be filed under ADR-090'
  );

  const adrPath = path.join(adrDir, 'ADR-090-aware-uk-regulator-ai-cyber-catalog.md');
  const h1 = fs.readFileSync(adrPath, 'utf8').split('\n')[0];
  assert.ok(
    h1.startsWith('# ADR-090 '),
    `the ADR-090 H1 must match its filename; got: ${h1}`
  );

  // Every source file that cited the old number must now cite the new one.
  const cited = [
    'src/compliance/boe-pra-fca-ai-cyber-catalog.js',
    'src/compliance/boe-pra-fca-ai-cyber-evidence.js',
    'src/compliance/evidence-collector.js',
    'src/compliance/framework-mapper.js',
    'docs/compliance/boe-pra-fca-ai-cyber.md',
    'test/unit/compliance/boe-pra-fca-ai-cyber-catalog.test.js',
  ];
  for (const rel of cited) {
    const p = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, 'utf8');
    assert.ok(
      !src.includes('ADR-084'),
      `${rel} still references ADR-084; the renumber must update every cross-reference`
    );
  }
});
