#!/usr/bin/env node
// scripts/publication-surface.mjs
// public-boundary: ok
//
// Shared definitions for AWARE's publication-surface gates.
//
// THREE GATES CONSUME THIS MODULE
// -------------------------------
//   scripts/hooks/pre-push               — Layer 2, the git-push channel
//   scripts/prepack-guard.mjs            — Layer 4a, the npm channel
//   scripts/check-publication-surface.mjs — Layer 4b, CI over the pushed tree
//
// WHY A SHARED MODULE
// -------------------
// The 2026-11-07 audit (finding t_62a46886, work item t_8af1dea6) found
// the npm channel and the git-push channel enforcing DIFFERENT — or no —
// rules about the same directory. `docs/investor/` was blocked by neither,
// and the npm channel shipped working-tree content that git had never
// seen at all.
//
// The fix for a class like that is ONE definition of the class, not two
// implementations of it that drift apart. Everything below is that single
// definition. The git channel calls into this module rather than
// re-implementing the path rules in bash, so the two channels cannot
// disagree about what is publishable.
//
// THE REVIEWED ALLOWLIST
// ----------------------
// Blocked trees are blocked OUTRIGHT by default. The only way past is an
// explicit entry in the allowlist file naming the EXACT path, added by a
// deliberate, reviewed card. An empty allowlist is the safe state, so the
// default needs no configuration to be correct.
//
// The git channel reads the allowlist FROM THE TREE BEING PUSHED, so the
// reviewed decision travels with the commit that authorises it. The npm
// channel reads it from the working tree, which in every release path is a
// clean checkout of the release tag.
//
// CLI
// ---
//   node scripts/publication-surface.mjs --check-paths <file> [--allowlist <file>] [--json]
//
//   <file> holds one repo-relative path per line. Exits 1 if any path is
//   inside a blocked tree and is not named by the allowlist.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

/**
 * Path prefixes that must never reach a published channel unless the
 * reviewed allowlist names the exact file.
 *
 * These are the local-only document trees. `docs/investor/` holds the pitch
 * deck, the seed-fund pitch and the conference submission — material that
 * is deliberately NOT public (disposition recorded on t_62a46886). The
 * others are working documents that were never reviewed for publication;
 * the v2.12.1 release notes already declare all four non-publishable, so
 * these gates enforce what the repo already claims.
 */
export const BLOCKED_PREFIXES = [
  'docs/investor/',
  'docs/research/',
  'docs/design/',
  'docs/private/',
];

/**
 * The reviewed allowlist. One repo-relative path per line; '#' comments
 * and blank lines are ignored.
 *
 * The same path is referenced by the bash pre-push hook and by this module.
 * test/unit/scripts/pre-push-filter.test.js asserts the two agree, so the
 * git channel and the npm channel cannot drift apart.
 */
export const ALLOWLIST_PATH = 'scripts/public-publish-allowlist.txt';

/** Is this repo-relative path inside a blocked tree? */
export function isBlockedPath(relPath) {
  return BLOCKED_PREFIXES.some((prefix) => relPath.startsWith(prefix));
}

/**
 * Parse allowlist content: one repo-relative path per line, '#' comments
 * and blank lines ignored.
 */
export function parseAllowlist(text) {
  return new Set(
    String(text || '')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
  );
}

/**
 * Read an allowlist from an explicit file. A missing file means an EMPTY
 * allowlist — i.e. everything blocked. Fail closed.
 */
export function readAllowlistFile(filePath) {
  if (!filePath || !existsSync(filePath)) return new Set();
  return parseAllowlist(readFileSync(filePath, 'utf8'));
}

/** Read the allowlist from the repo (working tree). */
export function readAllowlist(root = REPO_ROOT) {
  return readAllowlistFile(join(root, ALLOWLIST_PATH));
}

/**
 * Every file git tracks, repo-relative.
 *
 * This is the definition of "a file that has been reviewed". npm packs the
 * working tree, so this is the only list that can answer "is this file
 * supposed to be public?".
 */
export function trackedFiles(root = REPO_ROOT) {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return new Set(out.split('\0').filter(Boolean));
}

/**
 * The files npm WOULD pack, according to npm itself.
 *
 * `--ignore-scripts` is mandatory: this is called from inside a `prepack`
 * hook, and without the flag npm would run `prepack` again — infinite
 * recursion. Measured on npm 11.20.0 / node 26.13.0.
 */
export function packedFileList(root = REPO_ROOT) {
  const raw = execFileSync(
    'npm',
    ['pack', '--dry-run', '--json', '--ignore-scripts'],
    {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  return parsePackJson(raw);
}

/**
 * npm writes its JSON to stdout. Be tolerant of leading noise (npm has
 * changed what it prints around lifecycle scripts across versions) by
 * starting at the first JSON bracket.
 */
export function parsePackJson(raw) {
  const start = raw.search(/[[{]/);
  if (start === -1) {
    throw new Error(`npm pack produced no JSON output:\n${raw}`);
  }
  const parsed = JSON.parse(raw.slice(start));
  const entry = Array.isArray(parsed) ? parsed[0] : parsed;
  return (entry.files || []).map((f) => f.path);
}

/**
 * Escape glob metacharacters so an exact path can be used as a negation
 * pattern in npm's `files` array.
 *
 * npm matches `files` entries as glob patterns, so a path containing
 * `*`, `?`, `(`, `)` or `[` would otherwise be interpreted as a pattern
 * and could exclude more than the one file it names. (Measured on npm
 * 11.20.0: an unescaped negation for `docs/we ird/a(b).md` was needed
 * escaping to exclude exactly that one file.)
 *
 * THE BACKSLASH MUST BE ESCAPED FIRST, AND THAT ORDER MATTERS.
 *
 * A backslash is the glob language's own escape character, so a path
 * containing one produces a pattern that does not match its own literal
 * path: `docs/we\ird.md` compiles to a pattern that matches `docs/weird.md`
 * (the backslash escapes the `i`) and NOT the literal path it names.
 * For a NEGATION pattern that is the dangerous direction: the pattern
 * fails to exclude the file it was written to exclude, so the local-only
 * file SHIPS in the npm tarball - the opposite of what the pattern says.
 *
 * Measured with minimatch (the matcher npm uses for `files`):
 *   before (backslash not escaped): matches its own literal path = false
 *   after  (backslash escaped)     : matches its own literal path = true
 *                                    matches a different path     = false
 *
 * Escaping the backslash first is what makes the rest correct: if the
 * metacharacters were escaped first, the backslash this function itself
 * introduces would then be escaped again, turning `\*` into `\\*`.
 *
 * CodeQL js/incomplete-sanitization (alert 25) flagged the missing
 * backslash escape.
 */
export function escapeGlob(relPath) {
  return relPath.replace(/([\\*?[\]{}()!+@])/g, '\\$1');
}

/**
 * Find blocked paths among a list of repo-relative paths.
 *
 * @param {string[]} paths
 * @param {Set<string>} allowlist exact paths permitted to be published
 * @returns {Array<{path: string, reason: string}>} violations
 */
export function findBlockedPaths(paths, allowlist) {
  const violations = [];
  for (const p of paths) {
    if (!isBlockedPath(p)) continue;
    if (allowlist && allowlist.has(p)) continue;
    violations.push({
      path: p,
      reason: 'path is inside a local-only document tree',
    });
  }
  return violations;
}

// ── CLI ─────────────────────────────────────────────────────────────────
function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error(
      'Usage: node scripts/publication-surface.mjs --check-paths <file> [--allowlist <file>] [--json]'
    );
    process.exit(2);
  }
  const json = args.includes('--json');
  let pathsFile = null;
  let allowlistFile = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--check-paths') {
      pathsFile = args[i + 1];
      i += 1;
    } else if (args[i] === '--allowlist') {
      allowlistFile = args[i + 1];
      i += 1;
    }
  }
  if (!pathsFile) {
    console.error('✗ --check-paths <file> is required');
    process.exit(2);
  }
  if (!existsSync(pathsFile)) {
    console.error(`✗ path list not found: ${pathsFile}`);
    process.exit(2);
  }
  const paths = readFileSync(pathsFile, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const allowlist = readAllowlistFile(allowlistFile || join(REPO_ROOT, ALLOWLIST_PATH));
  const violations = findBlockedPaths(paths, allowlist);

  if (json) {
    process.stdout.write(
      JSON.stringify({ checked: paths.length, violations }, null, 2) + '\n'
    );
  } else if (violations.length) {
    console.error('✗ local-only document tree(s) in the pushed tree:');
    for (const v of violations) {
      console.error(`    ${v.path} — ${v.reason}`);
    }
    console.error(
      `\n  These paths must not be pushed. If publication is intended, add the\n` +
        `  exact path to ${ALLOWLIST_PATH} in a reviewed commit first.`
    );
  } else {
    console.log(`✓ no local-only document tree among ${paths.length} path(s)`);
  }
  process.exit(violations.length ? 1 : 0);
}

/**
 * Is this module the entry point?
 *
 * Both sides are resolved with `realpathSync`. Comparing a plain
 * `resolve(process.argv[1])` against `import.meta.url` is NOT sufficient:
 * on macOS the temp directory is reached through the `/var` symlink, so
 * the two spell the same file differently and the comparison fails. The
 * gate then does nothing and exits 0 — a silent pass, which is the
 * worst possible failure mode for a gate.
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
