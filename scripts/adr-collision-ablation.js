#!/usr/bin/env node
'use strict';
//
// scripts/adr-collision-ablation.js
//
// ABLATION + NEGATIVE CONTROL for the ADR-number uniqueness gate.
//
// The claim under test: "rule (f) of scripts/pre-commit-check.sh can SEE a
// collision that rules (a)/(e) cannot, because (f) reads the branch
// population and (a)/(e) read only the working tree."
//
// A gate whose verdict does not move when the collision is introduced is not
// testing the collision. This harness proves the verdict MOVES.
//
// THE EXPERIMENT (four states, each measured). Each state runs against a
// SYNTHETIC repository built by this script, so the result does not depend
// on whatever state the real repo happens to be in, and the harness runs in
// seconds instead of minutes.
//
//   S0  BASELINE      branch A carries ADR-010, branch B carries ADR-011,
//                     the working tree is clean.
//                     => rule (a) PASSES (working tree has no duplicate),
//                        rule (f) PASSES (no number is doubly claimed).
//
//   S1  INJECTED      a second document claiming ADR-010 is written into
//                     the WORKING TREE, untracked.
//                     => rule (a) FAILS (it can see the working tree),
//                        rule (f) FAILS.
//
//   S2  BRANCH-ONLY   the injected document is COMMITTED on a third branch
//                     and then REMOVED from the working tree and the index,
//                     so the working tree is clean again but the branch
//                     population still carries the duplicate.
//                     => rule (a) PASSES again, rule (f) STILL FAILS.
//
//   S2 is the load-bearing state: it is the 2026-12-06 incident exactly —
//   a collision that exists only across branches, invisible to a
//   working-tree gate. If (f) did not read refs, (f) would pass in S2 and
//   the gate would be a decoration.
//
//   S3  NEGATIVE CONTROL — a population with NO collision reports ZERO
//   collisions and rc=0, so a green verdict is meaningful and not an
//   artefact of the instrument always failing.
//
//   S3b NEGATIVE CONTROL, DIRTY DIRECTION — the SAME population plus a
//   second document claiming ADR-001 reports exactly ONE collision and
//   rc=1, so the instrument is not merely always-green.
//
// EXIT CODES
//   0  the ablation behaved as specified (all assertions held)
//   1  the ablation FAILED — the gate does not behave as specified
//   2  the harness could not run

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..');
const REPORT = path.join(REPO, 'scripts', 'adr-collision-report.js');

function sh(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
}

function runReport(repo) {
  const r = spawnSync('node', [REPORT, '--json', `--repo=${repo}`], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  if (r.status !== 0 && r.status !== 1) {
    throw new Error(`collision report failed in ${repo}: ${r.stderr || r.stdout}`);
  }
  return { rc: r.status, collisions: JSON.parse(r.stdout).collisions };
}

// Rule (a) as the gate implements it: duplicate ADR-NNN prefixes among the
// files in the WORKING TREE only (tracked + untracked, exactly as
// scripts/pre-commit-check.sh gathers them).
function workingTreeOnlyDuplicates(repo) {
  const out = sh('git', ['-C', repo, 'ls-files', 'docs/adr/']);
  const files = new Set(
    out.split('\n').filter((l) => l.endsWith('.md')).map((l) => path.basename(l)),
  );
  const disk = path.join(repo, 'docs/adr');
  if (fs.existsSync(disk)) {
    for (const n of fs.readdirSync(disk)) if (n.endsWith('.md')) files.add(n);
  }
  const counts = new Map();
  for (const n of files) {
    const m = /^ADR-\d+/.exec(n);
    if (!m) continue;
    counts.set(m[0], (counts.get(m[0]) || 0) + 1);
  }
  return [...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n).sort();
}

function newRepo(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `adr-${name}-`));
  sh('git', ['-C', dir, 'init', '-q', '-b', 'main']);
  sh('git', ['-C', dir, 'config', 'user.name', 'ablation']);
  sh('git', ['-C', dir, 'config', 'user.email', 'ablation@example.invalid']);
  return dir;
}

function writeAdr(repo, name, body) {
  fs.mkdirSync(path.join(repo, 'docs/adr'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs/adr', name), body);
}

function commitAll(repo, message) {
  sh('git', ['-C', repo, 'add', '-A']);
  sh('git', ['-C', repo, 'commit', '-q', '-m', message]);
}

function main() {
  const results = [];
  let failures = 0;
  const expect = (label, cond, detail) => {
    results.push({ label, pass: Boolean(cond), detail });
    if (!cond) failures += 1;
  };

  const dirs = [];
  try {
    // ===============================================================
    // S0 BASELINE: two branches, each with its own ADR number.
    // ===============================================================
    const repo = newRepo('s0');
    dirs.push(repo);

    // `main` is the initial branch and carries ADR-010.
    writeAdr(repo, 'ADR-010-branch-a.md', '# ADR-010 — branch A document\n');
    writeAdr(repo, 'README.md', '# ablation fixture\n');
    commitAll(repo, 'branch A carries ADR-010');

    sh('git', ['-C', repo, 'checkout', '-q', '-b', 'branch-b']);
    fs.rmSync(path.join(repo, 'docs/adr/ADR-010-branch-a.md'));
    writeAdr(repo, 'ADR-011-branch-b.md', '# ADR-011 — branch B document\n');
    commitAll(repo, 'branch B carries ADR-011');

    // Back to branch A: the working tree holds ADR-010 only.
    sh('git', ['-C', repo, 'checkout', '-q', 'main']);

    const s0 = runReport(repo);
    const s0Wt = workingTreeOnlyDuplicates(repo);
    expect('S0 working tree alone has NO duplicate ADR number', s0Wt.length === 0,
      `working-tree duplicates: ${JSON.stringify(s0Wt)}`);
    expect('S0 rule (f) reports NO collision (no number is doubly claimed)',
      s0.collisions.length === 0,
      `rule (f) found ${s0.collisions.length}: ${s0.collisions.map((c) => c.number).join(', ')}`);
    expect('S0 rc is 0 (clean)', s0.rc === 0, `rc=${s0.rc}`);

    // ===============================================================
    // S1 INJECTED into the working tree (untracked).
    // ===============================================================
    writeAdr(repo, 'ADR-010-injected.md', '# ADR-010 — injected into the working tree\n');
    const s1 = runReport(repo);
    const s1Wt = workingTreeOnlyDuplicates(repo);
    expect('S1 working tree alone NOW SEES the duplicate', s1Wt.includes('ADR-010'),
      `working-tree duplicates: ${JSON.stringify(s1Wt)}`);
    expect('S1 rule (f) sees the duplicate',
      s1.collisions.some((c) => c.number === 'ADR-010'),
      `rule (f) found ${s1.collisions.map((c) => c.number).join(', ')}`);
    expect('S1 rc is 1 (dirty)', s1.rc === 1, `rc=${s1.rc}`);

    // ===============================================================
    // S2 BRANCH-ONLY: commit the duplicate on a third branch, then take
    //    it out of the working tree AND the index, so the working tree
    //    is clean again but the branch population still carries it.
    // ===============================================================
    sh('git', ['-C', repo, 'checkout', '-q', '-b', 'branch-c']);
    commitAll(repo, 'branch C carries a second ADR-010');
    sh('git', ['-C', repo, 'checkout', '-q', 'main']);

    // Remove it from the working tree and from the INDEX (not from the
    // branch): `git reset <commit> -- <path>` sets the index entry back to
    // the parent commit's state, so `git ls-files` no longer lists it while
    // the branch-c commit still carries it.
    const injected = 'docs/adr/ADR-010-injected.md';
    // Checking out `main` ALREADY removes the injected file from both the
    // index and the working tree, because `main` does not carry it: git
    // updates the index to match the target tree, and the file is absent
    // from that tree.
    //
    // An earlier version of this harness tried to force the index clean
    // with `git reset -q HEAD~1 -- <path>` (and then `HEAD^`). Both fail
    // here: at this point HEAD is `main`, whose commit is the repository's
    // ROOT commit, so there is no parent to resolve. The harness therefore
    // died BEFORE asserting anything, which means the ablation had never
    // actually run — the instrument was never exercised.
    //
    // The explicit `git rm --cached` is kept as a belt-and-braces step: it
    // guarantees the index does not list the path even if a future git
    // version keeps the entry staged as a deletion.
    sh('git', ['-C', repo, 'rm', '-q', '--cached', '--ignore-unmatch', injected]);
    fs.rmSync(path.join(repo, injected), { force: true });

    const s2Wt = workingTreeOnlyDuplicates(repo);
    const s2 = runReport(repo);
    expect('S2 working tree is CLEAN again', s2Wt.length === 0,
      `working-tree duplicates: ${JSON.stringify(s2Wt)}`);
    expect('S2 rule (f) STILL FAILS — it reads the branch population',
      s2.collisions.some((c) => c.number === 'ADR-010'),
      `rule (f) found ${s2.collisions.map((c) => c.number).join(', ')}`);
    expect('S2 the failing number names the injected document',
      s2.collisions.some((c) => c.number === 'ADR-010'
        && c.documents.some((d) => d.path.includes('ADR-010-injected'))),
      `claimants: ${JSON.stringify(s2.collisions.find((c) => c.number === 'ADR-010')?.documents)}`);
    expect('S2 rc is 1 (dirty)', s2.rc === 1, `rc=${s2.rc}`);

    // ===============================================================
    // S3 NEGATIVE CONTROL: a population with NO collision reports ZERO
    //    collisions and rc=0.
    // ===============================================================
    const clean = newRepo('s3');
    dirs.push(clean);
    writeAdr(clean, 'ADR-001-only-one.md', '# ADR-001 — the only document\n');
    commitAll(clean, 'one document, one number');

    const s3 = runReport(clean);
    expect('S3 NEGATIVE CONTROL: a collision-free population reports ZERO collisions',
      s3.collisions.length === 0,
      `rule (f) found ${s3.collisions.length}: ${s3.collisions.map((c) => c.number).join(', ')}`);
    expect('S3 NEGATIVE CONTROL: rc is 0 (clean)', s3.rc === 0, `rc=${s3.rc}`);

    // ===============================================================
    // S3b NEGATIVE CONTROL, DIRTY DIRECTION: the SAME population plus a
    //     second document claiming ADR-001 reports exactly ONE collision.
    // ===============================================================
    writeAdr(clean, 'ADR-001-second.md', '# ADR-001 — the second document\n');
    const s3b = runReport(clean);
    expect('S3b the SAME population with a second ADR-001 reports exactly ONE collision',
      s3b.collisions.length === 1 && s3b.collisions[0].number === 'ADR-001',
      `rule (f) found ${s3b.collisions.length}: ${s3b.collisions.map((c) => c.number).join(', ')}`);
    expect('S3b rc is 1 (dirty)', s3b.rc === 1, `rc=${s3b.rc}`);

    // ===============================================================
    // S4 THE LIVE REPO: the census must run against the real repository
    //    and must produce a well-formed verdict (whatever it says). This
    //    asserts the instrument is not merely wired up for fixtures.
    // ===============================================================
    const live = runReport(REPO);
    expect('S4 the census runs against the LIVE repo and returns a well-formed verdict',
      live.rc === 0 || live.rc === 1,
      `rc=${live.rc}`);
    expect('S4 every live-repo collision names the documents that claim it',
      live.collisions.every((c) => Array.isArray(c.documents) && c.documents.length >= 2
        && c.documents.every((d) => typeof d.path === 'string' && d.path.includes('/'))),
      JSON.stringify(live.collisions.map((c) => c.number)));
  } finally {
    for (const d of dirs) {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ }
    }
  }

  for (const r of results) {
    process.stdout.write(`${r.pass ? 'PASS' : 'FAIL'}  ${r.label}\n`);
    if (!r.pass) process.stdout.write(`        ${r.detail}\n`);
  }
  const passed = results.filter((r) => r.pass).length;
  process.stdout.write(`\n${passed}/${results.length} ablation assertions held.\n`);
  process.stdout.write(
    failures === 0
      ? '✅ The gate is not a decoration: its verdict MOVES when the collision is introduced,\n' +
        '   it STAYS FAILING when the collision exists only on a branch, and it is\n' +
        '   quiet on a collision-free population.\n'
      : '❌ The ablation FAILED. The gate does not behave as specified.\n',
  );
  return failures === 0 ? 0 : 1;
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (err) {
    process.stderr.write(`adr-collision-ablation: ${err.stack || err.message}\n`);
    process.exit(2);
  }
}

module.exports = { main };
