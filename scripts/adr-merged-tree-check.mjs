#!/usr/bin/env node
// scripts/adr-merged-tree-check.mjs
//
// Checks ADR-number uniqueness over the MERGED TREE — the tree this branch
// would produce when merged into its base — not over the working tree and not
// over the branch population.
//
// WHY A MERGED-TREE CHECK AND NOT THE WORKING TREE
//   `scripts/pre-commit-check.sh` rules (a)/(e) read the working tree. Two
//   ADRs on two different branches therefore both "own" ADR-084 and the gate
//   passes with rc=0 on every one of them. The collision only becomes real at
//   merge time, when the second document silently wins the citation key.
//
//   Measured on 2026-12-07: FOUR distinct documents claimed ADR-084 across
//   four branches, and the working-tree gate returned rc=0 on all four,
//   because each branch's working tree carried exactly one ADR-084.
//
// WHY THE BRANCH POPULATION IS NOT ENOUGH EITHER
//   A census over every ref tip (scripts/adr-number-census.js) sees a
//   conflict that exists across branches, but it cannot say whether MERGING
//   this branch would produce a conflict. Those are different questions: two
//   branches can both carry ADR-084 and still merge cleanly if one of them
//   renumbers on the way in — which is exactly what this script's own
//   branch does.
//
// THE DELTA, NOT THE ABSOLUTE
//   A branch inherits collisions from its base. The cyber-risk branch
//   inherits ADR-083 (generated-matrix vs compose-credential), which is
//   another lane's open PR and not this branch's to fix. A guard that
//   reports the inherited collision as a failure would be a guard nobody
//   could turn green, and a guard that can never go green protects nothing.
//
//   So the rule is: THIS BRANCH MUST NOT ADD A COLLISION. Concretely —
//     collisions(base tree)  = the inherited set
//     collisions(merged tree) = the result of merging
//     NEW = collisions(merged) - collisions(base)
//   A non-empty NEW set is a failure. The inherited set is reported as
//   context, not as a failure.
//
//   `--strict` flips this: it requires the merged tree to have ZERO
//   collisions, inherited ones included. Use it once the repo is clean.
//
// EXIT CODES
//   0  no new collision introduced by this branch
//   1  the merge would introduce at least one new ADR-number collision
//   2  the check could not run (no git repo, no base ref, git too old, ...)
//      A broken instrument must never read as "clean".
//
// USAGE
//   node scripts/adr-merged-tree-check.mjs
//   node scripts/adr-merged-tree-check.mjs --base=refs/remotes/github/main
//   node scripts/adr-merged-tree-check.mjs --against=HEAD
//   node scripts/adr-merged-tree-check.mjs --strict
//   node scripts/adr-merged-tree-check.mjs --json
//
// THE TWO BASELINES
// ─────────────────
//   --base   the branch this one would merge INTO. Its tip's collisions are
//            the repo's pre-existing problems.
//   --against (optional) the commit whose MERGED tree is treated as the
//            baseline for "pre-existing for this branch". Defaults to
//            --base.
//
//   The distinction matters. A branch can carry a collision it did not
//   create — the cyber-risk branch inherits ADR-083 (generated-matrix vs
//   compose-credential) from PR #34's commit, which is another lane's open
//   PR. The baseline is therefore the MERGED tree of (base, against), not
//   the `against` tree alone: a collision is "pre-existing" if it was
//   already present in the merge result before this change.
//
//   So `--against=HEAD~1` asks "does THIS commit introduce a collision?",
//   and `--against=<base>` (the default) asks "does this branch introduce
//   one relative to the base branch?".

import { execFileSync } from 'node:child_process';

// ── git helpers ─────────────────────────────────────────────────────────

function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
}

function gitOk(args) {
  try {
    git(args);
    return true;
  } catch {
    return false;
  }
}

// git's stdout as an array of non-empty lines.
function gitLines(args) {
  return git(args)
    .split('\n')
    .filter((l) => l.length > 0);
}

// True when this directory is inside a git repository at all. Asked FIRST,
// so the failure message can say "this is not a git repository" instead of
// leaking a raw `fatal: not a git repository` from git.
function isGitRepo() {
  try {
    git(['rev-parse', '--git-dir']);
    return true;
  } catch {
    return false;
  }
}

// ── the base branch ─────────────────────────────────────────────────────
//
// The branch this one would merge into. Ordered by where this repository
// actually merges: the GitHub remote first (every PR in `gh pr list` targets
// it), then the gitea origin, then a local `main`.
const BASE_CANDIDATES = [
  'refs/remotes/github/main',
  'refs/remotes/origin/main',
  'refs/remotes/origin/HEAD',
  'main',
  'master',
];

function resolveBase(explicit) {
  if (explicit) {
    if (!gitOk(['rev-parse', '--verify', '-q', explicit])) {
      throw new Error(`base ref does not resolve: ${explicit}`);
    }
    return explicit;
  }
  for (const cand of BASE_CANDIDATES) {
    if (gitOk(['rev-parse', '--verify', '-q', cand])) return cand;
  }
  throw new Error(
    `no base branch found. Tried: ${BASE_CANDIDATES.join(', ')}. ` +
      'Pass one explicitly with --base=<ref>.'
  );
}

// ── the merged tree ─────────────────────────────────────────────────────
//
// `git merge-tree --write-tree <base> <head>` computes the merge result and
// prints the resulting tree OID on the first line, WITHOUT touching a
// working tree, an index, or HEAD. That matters: this script must be safe to
// run inside a hook, on a dirty checkout, and while another process is
// mid-merge elsewhere.
//
// When the merge has textual conflicts, merge-tree still prints the tree
// OID (a conflicted merge result, with conflict markers baked into the
// conflicted blobs) and then the conflict list on later lines. The
// docs/adr/ tree is only affected by a conflict if two branches add the
// SAME ADR path with different content — which is itself the failure this
// script exists to find, so we do not treat it as a tool error.
function mergedTree(base, head) {
  let out;
  try {
    out = git(['merge-tree', '--write-tree', base, head]);
  } catch (err) {
    // merge-tree exits non-zero on conflicts. The tree OID is still on
    // stdout, so read it from there rather than reporting a tool error.
    if (err.stdout) {
      out = err.stdout;
    } else {
      throw new Error(`git merge-tree failed: ${err.message}`);
    }
  }
  const tree = out.split('\n')[0].trim();
  if (!/^[0-9a-f]{40,64}$/.test(tree)) {
    throw new Error(`git merge-tree did not produce a tree OID. Output was:\n${out.slice(0, 500)}`);
  }
  return tree;
}

// Both trees' ADR listings in ONE git spawn.
//
// Process spawn on this host costs ~0.6s (measured: `git rev-parse HEAD`
// alone is 0.58s). Two `ls-tree` calls is 1.2s of pure spawn latency, and
// the check runs inside a pre-commit hook where that is the difference
// between usable and annoying.
//
// `git ls-tree` takes only ONE tree-ish, so it cannot be batched that way.
// `git cat-file --batch` CAN: it reads a list of object names on stdin and
// answers each with a header line ("<oid> <type> <size>") followed by
// exactly <size> bytes of content.
//
// The tree CONTENT is a binary stream: entries are
//   "<mode> <name>\0<20 raw oid bytes>"
// — there is NO type column and NO tab separator. An earlier draft of this
// script parsed it as "<mode> <type> <oid>\t<name>" and matched NOTHING,
// which would have produced a silent false pass over a population that
// demonstrably contains collisions. The parser below is covered by
// `selfCheck` below, which FAILS LOUDLY if it ever matches no entries.
function adrNumbersInBoth(treeA, treeB) {
  let raw;
  try {
    raw = execFileSync('git', ['cat-file', '--batch'], {
      input: Buffer.from(`${treeA}\n${treeB}\n`),
      maxBuffer: 256 * 1024 * 1024,
    });
  } catch (err) {
    throw new Error(`git cat-file --batch failed: ${err.message}`);
  }

  const sections = [];
  let pos = 0;
  while (pos < raw.length && sections.length < 2) {
    const nl = raw.indexOf(0x0a, pos);
    if (nl < 0) break;
    const header = raw.slice(pos, nl).toString('latin1').split(/\s+/);
    pos = nl + 1;
    if (header.length < 3) break;
    const size = Number(header[2]);
    if (!Number.isFinite(size)) break;
    const content = raw.slice(pos, pos + size);
    pos += size + 1; // payload + trailing newline

    const names = [];
    let j = 0;
    while (j < content.length) {
      const sp = content.indexOf(0x20, j);
      if (sp < 0) break;
      const nul = content.indexOf(0x00, sp);
      if (nul < 0) break;
      const mode = content.slice(j, sp).toString('latin1');
      const name = content.slice(sp + 1, nul).toString('utf8');
      j = nul + 1 + 20; // NUL + 20 raw bytes of sha1
      if (mode === '40000') continue; // subdirectory
      names.push(name);
    }
    sections.push(names);
  }

  if (sections.length !== 2) {
    throw new Error(
      `git cat-file --batch returned ${sections.length} tree(s), expected 2 — ` +
        'the tree listing could not be read, so the check cannot run'
    );
  }

  // SELF-CHECK. A parser that matches nothing yields an EMPTY section, and
  // an empty section yields ZERO collisions — which is indistinguishable
  // from a correct pass. The trees here are real docs/adr trees, so each
  // must contain at least one entry. If one does not, the parser is broken
  // and the check says so instead of lying.
  for (const [i, names] of sections.entries()) {
    if (names.length === 0) {
      throw new Error(
        `SELF-CHECK FAILED — tree ${i} parsed to zero entries. The tree parser ` +
          'is broken; a zero-collision result would be a false pass.'
      );
    }
  }

  const a = indexByNumber(sections[0]);
  const b = indexByNumber(sections[1]);
  return [a, b];
}

// The ADR number is read from the FILENAME, not from the H1 inside the file.
// The filename is the number the pre-commit gate's rule (a) checks, and it
// is the number that appears in every "per ADR-NNN §X" cross-reference. The
// H1 is checked separately by rule (e); if the two disagree that is a
// different defect, reported by a different rule.
const ADR_FILE_RE = /^ADR-(\d+)-.*\.md$/;

function indexByNumber(names) {
  const byNumber = new Map();
  for (const name of names) {
    // The tree listing holds BARE filenames ("ADR-090-x.md") because the
    // tree read is the docs/adr subtree itself. Restore the repo-relative
    // path, so every document the check names is a path a reader can open.
    const full = name.startsWith('docs/adr/') ? name : `docs/adr/${name}`;
    const base = name.split('/').pop();
    const m = ADR_FILE_RE.exec(base);
    if (!m) continue;
    const num = `ADR-${m[1]}`;
    if (!byNumber.has(num)) byNumber.set(num, []);
    byNumber.get(num).push(full);
  }
  return byNumber;
}

// ── collisions ──────────────────────────────────────────────────────────

// A collision is a number claimed by MORE THAN ONE distinct document.
// One document per number is the rule.
function collisionsIn(byNumber) {
  const out = [];
  for (const [num, files] of [...byNumber.entries()].sort()) {
    if (files.length > 1) out.push({ number: num, documents: [...files].sort() });
  }
  return out;
}

// A collision is identified by the NUMBER it collides on, not by the
// document paths. The document set of a collision can change between the
// base tree and the merged tree (a branch may rename a colliding document
// while a third document keeps the number), and that is still the SAME
// collision. Comparing on the number is the stable identity.
function collisionKey(c) {
  return c.number;
}

// The tree this check evaluates.
//
// Normally HEAD — the committed state. But a pre-commit hook runs BEFORE the
// commit exists, so HEAD does not contain the change being committed. A
// check that only ever looked at HEAD would therefore never see the change
// it is supposed to vet, and a fix for a collision could not pass its own
// gate.
//
// So the subject is the INDEX (the staged tree) when there is one. `git
// write-tree` writes the index out as a tree object without touching HEAD
// or the working tree. In a pre-commit hook the index holds exactly the
// content about to be committed, which is the right subject.
//
// Outside a hook (a plain `node scripts/adr-merged-tree-check.mjs`), the
// index may not match HEAD. `--head` forces HEAD; `--staged` forces the
// index. The default is the index when the index differs from HEAD, and
// HEAD otherwise — so the standalone invocation reports the committed
// state of a clean tree and the staged state of a dirty one.
function subjectTree(mode) {
  if (mode === 'head') return git(['rev-parse', 'HEAD^{tree}']).trim();
  if (mode === 'staged') return git(['write-tree']).trim();

  // Default: prefer the index when it differs from HEAD.
  const headTree = git(['rev-parse', 'HEAD^{tree}']).trim();
  try {
    const indexTree = git(['write-tree']).trim();
    if (indexTree !== headTree) return indexTree;
  } catch {
    // No index (bare repo, or an unborn branch): fall back to HEAD.
  }
  return headTree;
}

// A COMMIT whose tree is the given tree, with the given parents.
//
// `git merge-tree --write-tree` requires COMMITS on both sides — it will
// not merge a bare tree object ("expected commit type"). The index is a
// tree, so to evaluate the staged state we need a commit that carries it.
//
// `git commit-tree` writes such a commit object and prints its id. It
// creates NO ref and touches neither HEAD nor the working tree, so it is
// safe inside a hook. The commit is unreferenced and will be garbage
// collected.
//
// The parents matter: the commit must have the same parent as HEAD,
// otherwise it is a root commit and the merge base computation changes.
function commitForTree(tree, parents) {
  const args = ['commit-tree', tree];
  for (const p of parents) args.push('-p', p);
  args.push('-m', 'adr-merged-tree-check: synthetic subject');
  return git(args).trim();
}

// ── main ────────────────────────────────────────────────────────────────

function main() {
  const args = process.argv.slice(2);
  const strict = args.includes('--strict');
  const asJson = args.includes('--json');
  const baseArg = args.find((a) => a.startsWith('--base='));
  const againstArg = args.find((a) => a.startsWith('--against='));
  const subjectMode = args.includes('--head')
    ? 'head'
    : args.includes('--staged')
      ? 'staged'
      : 'auto';

  let base;
  let head;
  let against;
  let baseTree;
  let merged;
  let baselineByNumber;
  let mergedByNumber;

  try {
    if (!isGitRepo()) {
      throw new Error('this directory is not inside a git repository');
    }
    head = git(['rev-parse', 'HEAD']).trim();
    base = resolveBase(baseArg ? baseArg.slice('--base='.length) : undefined);

    // The BASELINE is the merged tree of (base, against). It answers
    // "what would the repository look like before this change?".
    //
    //   against = base (default)  ->  the baseline is the base branch alone
    //   against = HEAD~1          ->  the baseline is the merge of base with
    //                                 the previous commit — so the check asks
    //                                 whether THIS COMMIT introduces a
    //                                 collision
    against = againstArg ? againstArg.slice('--against='.length) : base;
    if (!gitOk(['rev-parse', '--verify', '-q', against])) {
      throw new Error(`--against ref does not resolve: ${against}`);
    }

    // The SUBJECT is the tree being evaluated: the index when it differs
    // from HEAD (a pre-commit hook's case), else HEAD.
    const subjectTreeOid = subjectTree(subjectMode);
    let subjectCommit = head;
    if (subjectTreeOid !== git(['rev-parse', 'HEAD^{tree}']).trim()) {
      // The subject is a tree, and merge-tree needs a commit. Synthesise one
      // with HEAD's parent, so the merge base is computed the same way.
      const parents = gitLines(['rev-list', '--parents', '-n', '1', head]);
      const parentList = parents.length ? parents[0].split(' ').slice(1) : [];
      subjectCommit = commitForTree(subjectTreeOid, parentList);
    }

    const baselineTree = against === base ? base : mergedTree(base, against);
    const mergedTreeOid = mergedTree(base, subjectCommit);
    baseTree = baselineTree;
    merged = mergedTreeOid;

    // Read the docs/adr SUBTREE of each, in one git spawn. The path
    // "docs/adr" resolves to that subtree's object id.
    const [baselineIdx, mergedIdx] = adrNumbersInBoth(
      `${baselineTree}:docs/adr`,
      `${mergedTreeOid}:docs/adr`
    );
    baselineByNumber = baselineIdx;
    mergedByNumber = mergedIdx;
  } catch (err) {
    process.stderr.write(`adr-merged-tree-check: ${err.message}\n`);
    process.exit(2);
  }

  const baseCollisions = collisionsIn(baselineByNumber);
  const mergedCollisions = collisionsIn(mergedByNumber);

  const inheritedKeys = new Set(baseCollisions.map(collisionKey));
  const introduced = mergedCollisions.filter((c) => !inheritedKeys.has(collisionKey(c)));
  const inherited = mergedCollisions.filter((c) => inheritedKeys.has(collisionKey(c)));

  const failing = strict ? mergedCollisions : introduced;

  if (asJson) {
    process.stdout.write(
      `${JSON.stringify(
        {
          base,
          against,
          head,
          baselineTree: baseTree,
          mergedTree: merged,
          strict,
          introduced,
          inherited,
          baseCollisions,
          mergedCollisions,
          ok: failing.length === 0,
        },
        null,
        2
      )}\n`
    );
    process.exit(failing.length === 0 ? 0 : 1);
  }

  process.stdout.write(`adr-merged-tree-check: base=${base}\n`);
  process.stdout.write(`adr-merged-tree-check: against=${against}\n`);
  process.stdout.write(`adr-merged-tree-check: baseline tree=${baseTree}\n`);
  process.stdout.write(`adr-merged-tree-check: merged tree=${merged}\n`);
  process.stdout.write(
    `adr-merged-tree-check: ${mergedByNumber.size} distinct ADR number(s) in the merged tree\n`
  );

  if (inherited.length > 0) {
    process.stdout.write(
      `\n   Inherited from the base (NOT introduced by this branch, not a failure` +
        `${strict ? ' under --strict' : ''}):\n`
    );
    for (const c of inherited) {
      process.stdout.write(`     ${c.number} — ${c.documents.join(' , ')}\n`);
    }
  }

  if (failing.length === 0) {
    process.stdout.write(
      '\n✅ No ADR number collision is introduced by this branch.\n'
    );
    process.exit(0);
  }

  const kind = strict ? 'the merged tree carries' : 'this branch introduces';
  process.stdout.write(`\n❌ ${failing.length} ADR number collision(s) — ${kind}:\n`);
  for (const c of failing) {
    process.stdout.write(`\n   ${c.number}\n`);
    for (const d of c.documents) process.stdout.write(`     ${d}\n`);
  }
  process.stdout.write(
    '\n   An ADR number is a citation key. Two documents claiming one make every\n' +
      '   "per ADR-NNN §D<n>" reference ambiguous, and the second to merge silently\n' +
      '   wins the key. Renumber one of them (per-file, never a global sed).\n' +
      '   See docs/adr/ADR-NUMBER-RESERVATIONS.md for the numbering rule.\n'
  );
  process.exit(1);
}

main();
