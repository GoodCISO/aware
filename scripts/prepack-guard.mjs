#!/usr/bin/env node
// scripts/prepack-guard.mjs
// public-boundary: ok
//
// AWARE npm prepack gate — the gate that makes the npm channel safe.
//
// WHY THIS EXISTS
// ---------------
// `npm pack` reads the WORKING TREE, not git. That single fact is the
// root of the 2026-11-10 leak and of the 2026-11-07 audit finding
// (finding t_62a46886, work item t_8af1dea6):
//
//   - The v2.12.0 publish shipped 27 files that were neither committed
//     nor tagged, including the whole `docs/investor/` pitch deck.
//   - The audit measured 26 tarball entries that git did not track:
//     other cards' WIP ADRs, `src/coordinator/http-server.js.bak`, and
//     the investor files.
//
// No git-based gate can see untracked content, because git does not know
// it exists. So the npm channel needs its OWN gate, and it needs to
// compare the tarball against git rather than against a hand-written
// list of forbidden paths.
//
// WHAT IT DOES
// ------------
// 1. NARROWS the package's `files` array so the tarball cannot contain
//    (a) anything inside a local-only document tree, or (b) anything git
//    does not track.
// 2. ASSERTS the result: after narrowing, every tarball entry must be
//    git-tracked and outside the blocked trees. The pack aborts if not.
//
// WHY NARROWING RATHER THAN ONLY FAILING
// --------------------------------------
// A gate that only fails would make `npm pack` unusable in a working
// tree that holds any untracked file — and untracked files are NORMAL
// during development (other cards' WIP lives there). Narrowing means
// the tarball is always correct, and the operator is told on stderr
// exactly what was left out and why.
//
// WHY THE GIT-TRACKED RULE IS THE IMPORTANT ONE
// ---------------------------------------------
// The blocked-tree list can always be defeated by the next directory
// someone creates. The git-tracked rule cannot: a file git has never
// seen has not been reviewed, so it cannot be published. That inverts
// the default — publication becomes the thing you do deliberately
// (commit it) rather than the thing that happens by accident (create a
// file and run npm publish).
//
// MEASURED BEHAVIOUR THIS CODE RELIES ON (npm 11.20.0 / node 26.13.0)
// ---------------------------------------------------------------------
//   - `prepack` runs BEFORE npm computes the tarball file list, so
//     narrowing `files` inside prepack changes what gets packed.
//     (Measured: prepack narrowed `files` to one path, the tarball
//     contained exactly that path.)
//   - `--ignore-scripts` is REQUIRED for the inner pack: without it npm
//     would run `prepack` again — infinite recursion.
//   - A `prepack` that exits non-zero ABORTS the pack: npm writes no
//     tarball and exits non-zero itself. That is what makes this a gate
//     rather than a report.
//   - npm's `files` array HONOURS NEGATIONS (`"!docs/investor/"` removes
//     that tree) but IGNORES `.npmignore` and `.gitignore` for anything
//     matched by a `files` entry. This is why the narrowing is done
//     through `files` negations and not through `.npmignore`.
//   - npm always includes `package.json`, `README.md` and `LICENSE`
//     regardless of `files`.
//
// OUTPUT RULES
// ------------
// This script writes to STDERR ONLY. npm's `--json` output is parsed
// from stdout by tooling, and a stray stdout line corrupts that JSON.
// (Measured: a prepack script that printed to stdout made
// `npm pack --dry-run --json` emit text before the JSON array.)
//
// USAGE
// -----
//   node scripts/prepack-guard.mjs            # gate (runs as `prepack`)
//   node scripts/prepack-guard.mjs --restore  # restore package.json
//
// Wired into package.json as the `prepack` lifecycle script, so both
// `npm pack` and `npm publish` run it automatically. `postpack` restores
// the original `files` array.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALLOWLIST_PATH,
  BLOCKED_PREFIXES,
  REPO_ROOT,
  escapeGlob,
  findBlockedPaths,
  isBlockedPath,
  packedFileList,
  readAllowlist,
  trackedFiles,
} from './publication-surface.mjs';

const PACKAGE_JSON = join(REPO_ROOT, 'package.json');
const BACKUP_FILE = join(REPO_ROOT, '.prepack-files-backup.json');

function log(msg) {
  process.stderr.write(`${msg}\n`);
}

function fail(msg) {
  log(`✗ prepack-guard: ${msg}`);
  process.exit(1);
}

/** Read package.json as raw text, so the rewrite can preserve formatting. */
function readPackageText() {
  return readFileSync(PACKAGE_JSON, 'utf8');
}

/**
 * Replace the `files` array in package.json's raw text, preserving
 * everything else byte-for-byte. A full JSON.stringify round-trip would
 * reformat the whole file and bury the actual change in noise.
 */
function replaceFilesArray(text, files) {
  const keyIdx = text.indexOf('"files"');
  if (keyIdx === -1) fail('package.json has no "files" array');
  const arrStart = text.indexOf('[', keyIdx);
  if (arrStart === -1) fail('package.json "files" is not an array');
  // Find the matching closing bracket, ignoring brackets inside strings.
  let depth = 0;
  let inString = false;
  let escaped = false;
  let arrEnd = -1;
  for (let i = arrStart; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) { arrEnd = i; break; }
    }
  }
  if (arrEnd === -1) fail('could not find the end of the "files" array');
  return `${text.slice(0, arrStart)}${JSON.stringify(files, null, 2)}${text.slice(arrEnd + 1)}`;
}

function readFilesArray() {
  const pkg = JSON.parse(readPackageText());
  return Array.isArray(pkg.files) ? pkg.files : [];
}

/**
 * Restore the original `files` array if a previous run was interrupted
 * after narrowing.
 *
 * SAFETY: the restore only happens when the CURRENT `files` array still
 * equals the narrowed array this guard wrote. If somebody edited
 * package.json between runs, their edit is the truth and is left alone —
 * an earlier version of this guard restored unconditionally and silently
 * reverted the edit, which is a worse defect than the one it was
 * guarding against.
 */
function recoverIfNeeded() {
  if (!existsSync(BACKUP_FILE)) return;
  let backup;
  try {
    backup = JSON.parse(readFileSync(BACKUP_FILE, 'utf8'));
  } catch (err) {
    log(`  (could not read ${BACKUP_FILE}: ${err.message})`);
    return;
  }
  if (!Array.isArray(backup.original) || !Array.isArray(backup.narrowed)) return;
  const current = readFilesArray();
  if (JSON.stringify(current) !== JSON.stringify(backup.narrowed)) {
    // package.json was changed since the interrupted run — leave it alone.
    log('  ↩ an interrupted prepack run left a backup, but package.json has');
    log('      been edited since; leaving it untouched.');
    return;
  }
  writeFileSync(PACKAGE_JSON, replaceFilesArray(readPackageText(), backup.original));
  log('  ↩ restored the original "files" array from an interrupted run');
}

/**
 * Undo the narrowing. Called from the `postpack` lifecycle script.
 *
 * Same safety rule as recoverIfNeeded(): if the `files` array is not the
 * one this guard wrote, it is not ours to overwrite.
 */
function restore() {
  if (!existsSync(BACKUP_FILE)) {
    log('prepack-guard: nothing to restore');
    return;
  }
  let backup;
  try {
    backup = JSON.parse(readFileSync(BACKUP_FILE, 'utf8'));
  } catch (err) {
    log(`✗ prepack-guard: could not read ${BACKUP_FILE}: ${err.message}`);
    process.exit(1);
  }
  if (!Array.isArray(backup.original) || !Array.isArray(backup.narrowed)) {
    log('prepack-guard: nothing to restore');
    return;
  }
  const current = readFilesArray();
  if (JSON.stringify(current) !== JSON.stringify(backup.narrowed)) {
    log('prepack-guard: package.json was edited after narrowing; leaving it as-is');
    return;
  }
  writeFileSync(PACKAGE_JSON, replaceFilesArray(readPackageText(), backup.original));
  log('  ↩ restored the original "files" array');
  // The backup has served its purpose. If a later run is interrupted, it
  // writes a fresh one.
  writeFileSync(
    BACKUP_FILE,
    JSON.stringify({ original: backup.original, narrowed: backup.original }, null, 2)
  );
}

function main() {
  if (process.argv.includes('--restore')) {
    restore();
    return;
  }

  recoverIfNeeded();

  const originalFiles = readFilesArray();
  const tracked = trackedFiles(REPO_ROOT);
  const allowlist = readAllowlist(REPO_ROOT);

  // ── What npm WOULD pack with the current configuration ──────────────
  let candidate;
  try {
    candidate = packedFileList(REPO_ROOT);
  } catch (err) {
    fail(`could not determine the npm tarball contents: ${err.message}`);
  }

  // ── What must not be packed ──────────────────────────────────────────
  // (a) local-only document trees, minus anything the reviewed allowlist
  //     names explicitly.
  const blocked = findBlockedPaths(candidate, allowlist);
  // (b) anything git does not track — i.e. anything never reviewed.
  const untracked = candidate.filter((p) => !tracked.has(p));

  const excluded = new Set();
  for (const v of blocked) excluded.add(v.path);
  for (const p of untracked) excluded.add(p);

  if (excluded.size === 0) {
    log(`==> prepack-guard: ${candidate.length} file(s) would be packed — all git-tracked and publishable`);
    return;
  }

  // ── Narrow the `files` array ─────────────────────────────────────────
  // A blocked TREE is excluded wholesale (one negation per prefix); an
  // untracked file is excluded individually. Negations are npm's own
  // mechanism and are honoured for files matched by a `files` entry,
  // unlike `.npmignore`.
  const negations = [];
  for (const prefix of BLOCKED_PREFIXES) {
    const hit = [...excluded].some((p) => p.startsWith(prefix));
    if (hit && !negations.includes(prefix)) negations.push(prefix);
  }
  for (const p of excluded) {
    if (BLOCKED_PREFIXES.some((prefix) => p.startsWith(prefix))) continue;
    negations.push(p);
  }
  const narrowed = [...originalFiles, ...negations.map((n) => `!${escapeGlob(n)}`)];

  writeFileSync(
    BACKUP_FILE,
    JSON.stringify({ original: originalFiles, narrowed }, null, 2)
  );
  writeFileSync(PACKAGE_JSON, replaceFilesArray(readPackageText(), narrowed));
  log(`==> prepack-guard: narrowed "files" — ${excluded.size} path(s) excluded`);

  // ── ASSERT the result ────────────────────────────────────────────────
  // Re-read what npm would now pack, from the narrowed configuration, and
  // verify the invariant holds. This is the check that makes the gate a
  // gate: if narrowing did not actually remove the offending paths, the
  // pack is refused rather than shipped.
  let after;
  try {
    after = packedFileList(REPO_ROOT);
  } catch (err) {
    fail(`could not re-read the npm tarball contents after narrowing: ${err.message}`);
  }
  const stillBlocked = findBlockedPaths(after, allowlist);
  const stillUntracked = after.filter((p) => !tracked.has(p));

  for (const v of blocked) log(`    − excluded (local-only tree): ${v.path}`);
  for (const p of untracked) log(`    − excluded (not tracked by git): ${p}`);

  if (stillBlocked.length || stillUntracked.length) {
    for (const v of stillBlocked) log(`    ✗ still present: ${v.path}`);
    for (const p of stillUntracked) log(`    ✗ still present: ${p}`);
    fail(
      'the tarball still contains disallowed paths after narrowing. ' +
        'Refusing to pack.'
    );
  }

  log(
    `    ✓ ${after.length} file(s) remain — every one git-tracked and outside the blocked trees`
  );
  log(
    `    (${ALLOWLIST_PATH} governs the local-only trees; add an exact path there\n` +
      '     in a reviewed commit if publication is intended.)'
  );
}

main();
