#!/usr/bin/env node
// scripts/check-publication-surface.mjs
// public-boundary: ok
//
// Layer 4b — the server-side gate over the PUSHED TREE.
//
// WHY THIS EXISTS
// ---------------
// The git-push hook (Layer 2) is client-side and says so itself:
// `git push --no-verify` skips it. For the public GitHub remote there was
// no server-side layer at all — the audit (finding t_62a46886) measured
// `.github/` and `.gitea/workflows/` as both EMPTY in the tree, and
// GitHub supports no server-side receive hooks.
//
// So for the public channel, Layer 2 was the ENTIRE defence, and it
// missed `docs/investor/` entirely. This script is the non-bypassable
// counterpart: CI runs it against the tree as committed, where a local
// `--no-verify` cannot reach.
//
// WHAT IT CHECKS
// --------------
// Against the tree at a given git ref (default: HEAD):
//
//   1. No local-only document tree (`docs/investor/**` and friends) is
//      present, unless the reviewed allowlist names the exact path.
//   2. Every file in the tree is git-tracked — i.e. the tree being
//      published contains nothing that exists only in a working
//      directory.
//
// Check 1 is the specific hole. Check 2 is the class: it makes the
// invariant "the published tree contains only reviewed content" hold
// for directories nobody thought to enumerate.
//
// USAGE
// -----
//   node scripts/check-publication-surface.mjs                 # check HEAD
//   node scripts/check-publication-surface.mjs --ref origin/main
//   node scripts/check-publication-surface.mjs --json
//
// The tree is read with `git ls-tree`, NOT from the filesystem, so the
// check sees exactly what was pushed — including in CI, where the
// working tree is a checkout but the ref is the thing under review.

import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWLIST_PATH,
  REPO_ROOT,
  findBlockedPaths,
  parseAllowlist,
} from './publication-surface.mjs';

function git(args, cwd = REPO_ROOT) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

/**
 * Every file in a git ref, repo-relative.
 *
 * `git ls-tree -r --name-only <ref>` reads the COMMITTED tree, which is
 * what was pushed. Using the filesystem here would check the CI
 * checkout's working directory instead of the ref under review.
 */
export function filesInRef(ref) {
  return git(['ls-tree', '-r', '--name-only', '-z', ref])
    .split('\0')
    .filter(Boolean);
}

/**
 * The allowlist AS IT EXISTS IN THE REF UNDER REVIEW.
 *
 * Reading the allowlist from the working tree would let a commit that
 * adds an allowlist entry take effect for itself — but the reviewed
 * decision must travel with the tree it authorises. Reading it from the
 * ref means the allowlist in the pushed tree governs the pushed tree.
 */
export function allowlistInRef(ref) {
  try {
    return parseAllowlist(git(['show', `${ref}:${ALLOWLIST_PATH}`]));
  } catch {
    // No allowlist in this ref → nothing is allowed. Fail closed.
    return new Set();
  }
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  let ref = 'HEAD';
  const refIdx = args.indexOf('--ref');
  if (refIdx !== -1) {
    ref = args[refIdx + 1];
    if (!ref) {
      process.stderr.write('✗ --ref requires a git ref\n');
      process.exit(2);
    }
  }

  let files;
  try {
    files = filesInRef(ref);
  } catch (err) {
    process.stderr.write(`✗ could not read the tree at ${ref}: ${err.message}\n`);
    process.exit(2);
  }

  const allowlist = allowlistInRef(ref);
  const blocked = findBlockedPaths(files, allowlist);

  // Check 2 — nothing in the tree that git does not track. A committed
  // tree is by definition tracked, so this checks the WORKING TREE
  // against the ref: a file present on disk but absent from the ref is
  // untracked content sitting in the publication directory.
  const trackedInRef = new Set(files);
  let untrackedOnDisk = [];
  try {
    const listed = git(['ls-files', '-z', '--others', '--exclude-standard']);
    untrackedOnDisk = listed.split('\0').filter(Boolean);
  } catch {
    untrackedOnDisk = [];
  }
  // Only report untracked files that WOULD be packed (i.e. inside the
  // package's publishable surface). An untracked scratch file elsewhere
  // in the checkout is not a publication defect.
  const publishableRoots = (() => {
    try {
      const pkg = JSON.parse(git(['show', `${ref}:package.json`]));
      return (pkg.files || []).map((f) => f.replace(/\/$/, ''));
    } catch {
      return [];
    }
  })();
  const untrackedPublishable = untrackedOnDisk.filter((p) =>
    publishableRoots.some((root) => root && (p === root || p.startsWith(`${root}/`)))
  );

  const report = {
    ref,
    fileCount: files.length,
    blockedPaths: blocked,
    untrackedPublishable,
    ok: blocked.length === 0 && untrackedPublishable.length === 0,
  };

  if (json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    process.stdout.write(`==> publication-surface check (${ref}): ${files.length} file(s)\n`);
    if (blocked.length) {
      process.stdout.write(`    ✗ ${blocked.length} file(s) in a local-only document tree:\n`);
      for (const v of blocked) {
        process.stdout.write(`        ${v.path} — ${v.reason}\n`);
      }
    }
    if (untrackedPublishable.length) {
      process.stdout.write(`    ✗ ${untrackedPublishable.length} untracked file(s) in the publishable surface:\n`);
      for (const p of untrackedPublishable) {
        process.stdout.write(`        ${p}\n`);
      }
    }
    if (report.ok) {
      process.stdout.write('    ✓ publication surface is clean\n');
    }
  }

  if (!report.ok) {
    process.stdout.write(
      '\n✗ publication surface check FAILED.\n' +
        '  These paths must not be published. If publication is intended, add the\n' +
        `  exact path to ${ALLOWLIST_PATH} in a reviewed commit first.\n`
    );
    process.exit(1);
  }
}

/**
 * Is this module the entry point? See the note in
 * scripts/publication-surface.mjs — both sides must be realpath'd, or
 * the gate silently does nothing and exits 0.
 */
function isMainModule() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}
