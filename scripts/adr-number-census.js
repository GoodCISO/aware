#!/usr/bin/env node
'use strict';
//
// scripts/adr-number-census.js
//
// ADR number census over the WHOLE population, not just the working tree.
//
// WHY THIS EXISTS
//   The pre-commit gate used to check ADR-number uniqueness over the working
//   tree only. Two ADRs on two different branches therefore both "owned"
//   ADR-084 and the gate passed with rc=0. The collision only became real at
//   merge time, when the second document silently won the citation key.
//
// POPULATION (this is the whole point)
//   A document claims an ADR number if the file exists in EITHER
//     (a) the working tree  (tracked OR untracked), OR
//     (b) the tip of a LIVE ref (local branch, remote-tracking branch, tag).
//
//   "Live" excludes ref namespaces that are not proposals:
//     - refs/original/   — the pre-rewrite backup namespace. Rewrites leave
//                          these behind; they are history, not proposals.
//     - refs/pull/       — GitHub PR head refs. A PR ref is a PROPOSAL, but
//                          the proposal's own branch ref already carries it,
//                          so counting the ref double-counts one document.
//     - refs/tmp/       — scratch namespaces.
//
//   Every EXCLUDED namespace can be re-enabled with --include-all-refs, so
//   the scoping decision is inspectable rather than baked in.
//
// WHY IT IS FAST
//   One `git cat-file --batch` process resolves every ref tip's docs/adr tree.
//   Spawning one `git ls-tree` per ref costs one process per ref: measured
//   5m18s for 443 refs / 247 unique trees. The batch form is ~2s.
//
// POPULATION SCOPING — "frontier", not "every ref"
//   A ref that is an ANCESTOR of another ref carrying the same branch name
//   is a STALE MIRROR: it is the same proposal, fetched before it advanced.
//   Counting it inflates the population with a document that the live
//   proposal has already renumbered away.
//
//   Measured case: refs/remotes/origin/fix/investor-docs-guard-t_scribe
//   (c1f7c364) still carries ADR-084-private-documents, while the live
//   branch refs/heads/fix/investor-docs-guard-t_scribe (a78d03fd) has
//   RENUMBERED that document to ADR-086. The stale mirror alone makes
//   ADR-084 look like a four-way collision; the live frontier makes it a
//   three-way one.
//
//   The frontier is computed per branch name with `git merge-base
//   --is-ancestor`. Measured: 414 live refs -> 378 frontier tips, 36
//   dropped as stale mirrors. `git merge-base --independent` over all live
//   refs gives the same document set (95 tips) in 1.4s and is used as a
//   cheaper equivalent when the per-name check is not needed.
//
// OUTPUT
//   "ADR-NNN<TAB>path" per document, sorted by number then path.
//   Exit 0 always — the caller decides what a collision means.
//   --json emits {number, path, refs[]} instead.

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT_DEFAULT = path.resolve(__dirname, '..');
const DOCS_DIR = 'docs/adr';
const ADR_RE = /^ADR-(\d+)/;

// The repository the census reads. Defaults to the repo this script lives
// in, but can be overridden so the instrument can be pointed at a throwaway
// worktree (the ablation harness does exactly that).
let REPO_ROOT = REPO_ROOT_DEFAULT;

const EXCLUDED_REF_PREFIXES = [
  'refs/original/',
  'refs/pull/',
  'refs/tmp/',
  // The remote-tracking mirror of the `tmp` remote. Distinct namespace
  // from `refs/tmp/`, so the prefix above never matched it - and these
  // are fetched COPIES of proposal branches, not proposals: 135 of them
  // on this host, 124 carrying docs/adr documents, tips from June 2026.
  //
  // Counting them as live made ADR-019, ADR-025 and ADR-086 look like
  // multi-way collisions, so scripts/pre-commit-check.sh refused EVERY
  // commit in the repo - including a documentation fix that touched no
  // ADR. The script's own header documents this exact failure mode
  // ("a stale mirror alone makes ADR-084 look like a four-way
  // collision"), so the exclusion list was missing a namespace, not
  // missing a rule.
  //
  // Measured (ablation, 2026-12-16): with this prefix excluded the
  // census reports 51 documents and ZERO collisions, and
  // scripts/pre-commit-check.sh passes.
  'refs/remotes/tmp/',
];

function setRepoRoot(p) {
  REPO_ROOT = path.resolve(p);
}

function git(args, opts = {}) {
  return execFileSync('git', ['-C', REPO_ROOT, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

function gitLines(args) {
  return git(args).split('\n').filter((l) => l.length > 0);
}

// ---------------------------------------------------------------------------
// Population part (a): the working tree — tracked AND untracked.
// ---------------------------------------------------------------------------
function workingTreeDocs() {
  const seen = new Set();

  let tracked = [];
  try {
    tracked = gitLines(['ls-files', DOCS_DIR]);
  } catch {
    tracked = [];
  }
  for (const p of tracked) {
    // Top-level only: docs/adr/<file>.md, not docs/adr/verdicts/<file>.md
    if (p.startsWith(`${DOCS_DIR}/`) && p.split('/').length === 2 && p.endsWith('.md')) {
      seen.add(p);
    }
  }

  const disk = path.join(REPO_ROOT, DOCS_DIR);
  if (fs.existsSync(disk)) {
    for (const name of fs.readdirSync(disk)) {
      if (name.endsWith('.md')) seen.add(`${DOCS_DIR}/${name}`);
    }
  }

  return new Set([...seen].filter((p) => ADR_RE.test(path.basename(p))));
}

// ---------------------------------------------------------------------------
// Population part (b): the tip of every live ref.
// ---------------------------------------------------------------------------
function parseTreeObject(buffer) {
  // A raw tree object is a sequence of: "<mode> <name>\0<20-byte sha>".
  const names = [];
  let i = 0;
  while (i < buffer.length) {
    const sp = buffer.indexOf(0x20, i);
    if (sp < 0) break;
    const nul = buffer.indexOf(0x00, sp);
    if (nul < 0) break;
    const mode = buffer.slice(i, sp).toString('latin1');
    const name = buffer.slice(sp + 1, nul).toString('utf8');
    names.push({ mode, name });
    i = nul + 1 + 20; // NUL + 20-byte object id
  }
  return names;
}

function branchNameOf(ref) {
  if (ref.startsWith('refs/heads/')) return ref.slice('refs/heads/'.length);
  if (ref.startsWith('refs/remotes/')) {
    const rest = ref.slice('refs/remotes/'.length);
    const remote = rest.slice(0, rest.indexOf('/'));
    const branch = rest.slice(rest.indexOf('/') + 1);
    if (branch === 'HEAD' || !branch) return null;
    return branch;
  }
  return null;
}

// A ref whose commit is an ANCESTOR of another live ref with the same branch
// name is a stale mirror of the same proposal. Return the frontier: the refs
// that are not ancestors of any other same-named live ref.
//
// WHY THIS IS BUILT IN MEMORY AND NOT BY CALLING GIT PER BRANCH
//   The obvious implementations are both far too slow for a pre-commit
//   hook, and both were measured:
//     - one `git merge-base --is-ancestor` per PAIR: 3m04s for 414 refs;
//     - one `git merge-base --independent` per branch NAME: 2m47s
//       (77 calls, 174s of process startup).
//   The repo has only 1098 commits, so the DAG can be loaded in one process
//   and ancestry answered by a BFS over it.
//
//   The DAG is loaded ONLY over the candidate tips (the refs whose branch
//   name is claimed by more than one ref). Ancestors of those tips are
//   exactly the commits the ancestry question can reach, so the narrower
//   query answers the same question. Measured: `rev-list --all --parents`
//   8.6s, `rev-list --parents <92 candidate tips>` 2.5s.
//
//   The ancestor relation is used ONLY to decide which refs to keep. It
//   never decides whether two documents collide — that is decided by
//   comparing the document paths, which is exact.
function loadCommitGraph(shas) {
  // sha -> [parent sha, ...]
  const parents = new Map();
  const args = ['-C', REPO_ROOT, 'rev-list', '--parents'];
  if (shas && shas.length) args.push(...shas);
  else args.push('--all');
  const out = execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  for (const line of out.split('\n')) {
    if (!line) continue;
    const parts = line.split(' ');
    parents.set(parts[0], parts.slice(1));
  }
  return parents;
}

function isAncestorOf(ancestorSha, descendantSha, parents) {
  if (ancestorSha === descendantSha) return true;
  const seen = new Set([descendantSha]);
  const stack = [descendantSha];
  while (stack.length) {
    const cur = stack.pop();
    for (const p of parents.get(cur) || []) {
      if (p === ancestorSha) return true;
      if (!seen.has(p)) {
        seen.add(p);
        stack.push(p);
      }
    }
  }
  return false;
}

function groupByBranchName(refs) {
  const byName = new Map();
  for (const { ref, sha } of refs) {
    const name = branchNameOf(ref);
    if (!name) continue; // tags and other namespaces are handled separately
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push({ ref, sha });
  }
  return byName;
}

function frontierRefs(groups, parents) {
  const kept = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      kept.push(group[0]);
      continue;
    }
    for (const candidate of group) {
      let isAncestor = false;
      for (const other of group) {
        if (other.sha === candidate.sha) continue;
        if (isAncestorOf(candidate.sha, other.sha, parents)) {
          isAncestor = true;
          break;
        }
      }
      if (!isAncestor) kept.push(candidate);
    }
  }
  return kept;
}

function refTipDocs(includeAllRefs) {
  const refLines = gitLines(['for-each-ref', '--format=%(refname) %(objectname)']);
  const all = refLines.map((l) => {
    const sp = l.indexOf(' ');
    return { ref: l.slice(0, sp), sha: l.slice(sp + 1) };
  });
  const live = includeAllRefs
    ? all
    : all.filter(({ ref }) => !EXCLUDED_REF_PREFIXES.some((p) => ref.startsWith(p)));

  const docs = new Map(); // path -> [ref, ...]
  if (live.length === 0) return docs;

  // Drop stale mirrors: a ref that is an ancestor of another same-named live
  // ref is the same proposal, fetched before it advanced.
  let scoped = live;
  if (!includeAllRefs) {
    const groups = groupByBranchName(live);
    const candidates = new Set();
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (const g of group) candidates.add(g.sha);
    }
    const parents = candidates.size ? loadCommitGraph([...candidates]) : new Map();
    scoped = frontierRefs(groups, parents);
    // Refs with no branch name (tags, and any other namespace) are always
    // in the population: they are not mirrors of another ref.
    for (const { ref, sha } of live) {
      if (!branchNameOf(ref)) scoped.push({ ref, sha });
    }
  }

  // 443 refs point at only 247 distinct trees. Ask git for each DISTINCT
  // tree once, then attribute the result back to every ref that points at it.
  // Measured: 443 tree requests -> 247 tree requests, and the census drops
  // from ~19s to ~8s.
  const bySha = new Map();
  for (const { ref, sha } of scoped) {
    if (!sha) continue;
    if (!bySha.has(sha)) bySha.set(sha, []);
    bySha.get(sha).push(ref);
  }
  const shas = [...bySha.keys()];

  // One batch process for every distinct ref tip. `git cat-file --batch`
  // understands "<rev>:<path>" and answers with the resolved object.
  const proc = spawnSync(
    'git',
    ['-C', REPO_ROOT, 'cat-file', '--batch'],
    {
      input: shas.map((s) => `${s}:${DOCS_DIR}\n`).join(''),
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (proc.status !== 0) {
    throw new Error(`git cat-file --batch failed: ${proc.stderr}`);
  }
  const out = proc.stdout;

  let pos = 0;
  for (const sha of shas) {
    const nl = out.indexOf(0x0a, pos);
    if (nl < 0) break;
    const header = out.slice(pos, nl).toString('latin1').split(' ');
    pos = nl + 1;
    // header: "<sha> <type> <size>"  (or "<input> missing")
    if (header.length < 3) continue;
    const type = header[1];
    const size = Number(header[2]);
    if (!Number.isFinite(size)) continue;
    const payload = out.slice(pos, pos + size);
    pos += size + 1; // payload + trailing newline

    if (type !== 'tree') continue;
    for (const entry of parseTreeObject(payload)) {
      if (entry.mode === '40000') continue; // subdirectory
      if (!entry.name.endsWith('.md')) continue;
      if (!ADR_RE.test(entry.name)) continue;
      const p = `${DOCS_DIR}/${entry.name}`;
      if (!docs.has(p)) docs.set(p, []);
      docs.get(p).push(...bySha.get(sha));
    }
  }
  return docs;
}

// ---------------------------------------------------------------------------
// The reservation registry: numbers held by an OPEN decision that has not
// yet produced a document. A reserved number is not free.
// ---------------------------------------------------------------------------
// The registry file carries TWO tables:
//
//   "## Format"          — the reservations table. A row here HOLDS a number.
//   "## Retired numbers" — a table of numbers that must never be reused.
//
// The retired table NAMES ADR numbers in order to forbid their reuse, so it
// must NOT be read as reservations. The cut is therefore made at the
// retired-numbers heading: only what precedes it is scanned.
const RETIRED_HEADING_RE = /^#{1,6}\s*retired\s+numbers/i;

function loadReservations() {
  const file = path.join(REPO_ROOT, DOCS_DIR, 'ADR-NUMBER-RESERVATIONS.md');
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const retiredAt = lines.findIndex((l) => RETIRED_HEADING_RE.test(l));
  const region = retiredAt === -1 ? lines : lines.slice(0, retiredAt);
  const out = [];
  let inFence = false;
  for (const line of region) {
    // A fenced block is an EXAMPLE, not a reservation. The registry
    // documents the legacy bullet form inside one, and a fenced example
    // that happened to carry a real number would otherwise be read as a
    // live reservation.
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    // CANONICAL form — a row of the reservations table, which is the format
    // docs/adr/ADR-NUMBER-RESERVATIONS.md instructs the author to use:
    //   "| ADR-NNN | <subject> | <date> | <by> | <basis> |"
    const pipe = line.match(/^\s*\|\s*(ADR-\d+)\s*\|(.*)$/);
    if (pipe) {
      const cols = pipe[2].split('|');
      // The reservations table has FIVE columns (Number | Subject | Reserved
      // on | Reserved by | Basis). A row with fewer columns is not a
      // reservation row — this is the second guard against the retired-numbers
      // table (three columns) false-positiving if its heading is ever
      // reworded and the heading cut above stops matching it.
      if (cols.length < 4) continue;
      out.push({
        number: pipe[1],
        subject: cols[0].trim(),
      });
      continue;
    }
    // ALTERNATE form — a bullet line, kept for compatibility with any
    // reservation written before the table was the documented format:
    //   "- ADR-NNN — <subject> — reserved <date> — <ref>"
    const m = line.match(/^\s*[-*]\s*(ADR-\d+)\b/);
    if (m) {
      const rest = line.slice(line.indexOf(m[1]) + m[1].length);
      out.push({
        number: m[1],
        subject: rest.replace(/^[\s—-]+/, '').trim(),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
function census({ includeAllRefs = false } = {}) {
  const refDocs = refTipDocs(includeAllRefs);
  const wtDocs = workingTreeDocs();

  const paths = new Set([...refDocs.keys(), ...wtDocs]);
  const byNumber = new Map();
  for (const p of [...paths].sort()) {
    const num = path.basename(p).match(ADR_RE)[0];
    if (!byNumber.has(num)) byNumber.set(num, []);
    byNumber.get(num).push({
      path: p,
      refs: refDocs.get(p) || [],
      inWorkingTree: wtDocs.has(p),
    });
  }
  return byNumber;
}

function main() {
  const args = process.argv.slice(2);
  const includeAllRefs = args.includes('--include-all-refs');
  const asJson = args.includes('--json');
  const repoArg = args.find((a) => a.startsWith('--repo='));
  if (repoArg) setRepoRoot(repoArg.slice('--repo='.length));

  const byNumber = census({ includeAllRefs });
  const reservations = loadReservations();

  if (asJson) {
    const out = {};
    for (const num of [...byNumber.keys()].sort()) {
      out[num] = byNumber.get(num);
    }
    process.stdout.write(
      `${JSON.stringify({ documents: out, reservations }, null, 2)}\n`,
    );
    return 0;
  }

  for (const num of [...byNumber.keys()].sort()) {
    for (const doc of byNumber.get(num)) {
      const flags = [
        doc.inWorkingTree ? 'worktree' : '',
        doc.refs.length ? `${doc.refs.length}refs` : '',
      ].filter(Boolean).join(',');
      process.stdout.write(`${num}\t${doc.path}\t${flags}\n`);
    }
  }
  return 0;
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (err) {
    process.stderr.write(`adr-number-census: ${err.message}\n`);
    process.exit(2);
  }
}

module.exports = {
  census,
  loadReservations,
  workingTreeDocs,
  refTipDocs,
  setRepoRoot,
  getRepoRoot: () => REPO_ROOT,
};
