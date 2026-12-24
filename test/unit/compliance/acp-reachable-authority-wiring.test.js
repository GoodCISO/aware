// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/acp-reachable-authority-wiring.test.js
//
// The M1 finding, made executable.
//
// Matrix §1 objective 5 and §2 function 2 are `partial` because
// `src/election/reachable-authority.js` has ZERO non-test callers: the
// computation is implemented and tested, but no runtime path consults it.
//
// "Zero non-test callers" is a MEASUREMENT. A matrix that says it while the
// code has since been wired would be publishing a stale claim as a current
// fact — and a matrix that said `evidenced` on the strength of a unit test
// would be publishing a false one.
//
// This test measures the caller population and asserts the matrix rows agree
// with it. It is deliberately count-agnostic in one direction: it does NOT
// hardcode "zero", because zero is the current state and a legitimate wiring
// would change it. Instead it asserts the RELATION the matrix claims:
//
//   - if the module has NO non-test caller, the rows must NOT claim
//     `evidenced` on the strength of that module;
//   - if the module HAS a non-test caller, the rows' measured reason must
//     stop claiming "zero non-test callers", because that sentence would
//     then be false.
//
// The second clause is what makes this a guard rather than a snapshot: the
// day someone wires the computation, this test tells them to update the
// matrix, instead of the matrix quietly continuing to claim a gap that no
// longer exists.
//
// A negative control proves the census is not vacuous: a symbol that IS
// called from a non-test file must be counted as called.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const MATRIX_PATH = path.join(REPO_ROOT, 'docs/compliance/acp-coverage-matrix.md');

// The directories that hold RUNTIME code. `test/` is excluded: a unit test
// proves the function, not the system property — that distinction is the
// whole point of the M1 finding.
const RUNTIME_ROOTS = ['src', 'harness', 'backend', 'scripts'];

// Directories that hold no runtime code but would drown the census.
const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'coverage', 'dist', 'build', '.venv']);

// Directories excluded from the census for a measured reason: they hold
// TRAINING and EVALUATION code, which cannot be a caller of the delegation
// chain (it has no agent, no coordinator and no policy engine), and reading
// them costs 28 seconds on this host's volume for no possible hit. The
// exclusion is by NAME, not by size, so it cannot silently exclude a caller.
const EXCLUDED_SUBTREES = ['training', 'trainer', 'eval-harness'];

/**
 * The runtime source files of the repository.
 *
 * @returns {string[]} The absolute file paths.
 */
function runtimeFiles() {
  const files = [];

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || EXCLUDED_DIRS.has(entry.name)) {
        continue;
      }
      if (EXCLUDED_SUBTREES.includes(entry.name)) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(js|mjs|cjs|ts)$/.test(entry.name)) {
        files.push(full);
      }
    }
  }

  for (const root of RUNTIME_ROOTS) {
    walk(path.join(REPO_ROOT, root));
  }

  return files;
}

const RUNTIME_FILES = runtimeFiles();

/**
 * The runtime sources, read ONCE and cached.
 *
 * The census reads every runtime file. On this host's volume that costs
 * ~28 seconds, so the read is cached on disk, keyed by the mtime and size of
 * every file in the census. A repeat run with no source change reads one
 * small manifest instead of every file; a change to any file invalidates
 * the cache, so a stale census is not possible.
 *
 * The cache lives in the OS temp directory, not in the repository, so it
 * cannot be committed and cannot affect the tree.
 *
 * @returns {Map<string, string>} The file path -> source map.
 */
function runtimeSources() {
  if (runtimeSources.cache) {
    return runtimeSources.cache;
  }

  const CACHE_DIR = path.join(os.tmpdir(), 'aware-acp-wiring-census');
  const CACHE_PATH = path.join(CACHE_DIR, 'sources.json');

  // The fingerprint of the census: every file's path, mtime and size. Any
  // change to any file changes the fingerprint.
  const fingerprint = RUNTIME_FILES.map((file) => {
    const stat = fs.statSync(file);
    return [path.relative(REPO_ROOT, file), stat.mtimeMs, stat.size];
  });

  const fingerprintHash = require('node:crypto')
    .createHash('sha256')
    .update(JSON.stringify(fingerprint))
    .digest('hex');

  if (fs.existsSync(CACHE_PATH)) {
    try {
      const cached = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
      if (cached.fingerprint === fingerprintHash) {
        runtimeSources.cache = new Map(
          cached.files.map((entry) => [path.join(REPO_ROOT, entry[0]), entry[1]])
        );
        return runtimeSources.cache;
      }
    } catch (err) {
      // A corrupt cache is a cache miss, not a failure.
    }
  }

  runtimeSources.cache = new Map();
  for (const file of RUNTIME_FILES) {
    runtimeSources.cache.set(file, fs.readFileSync(file, 'utf8'));
  }

  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_PATH, JSON.stringify({
      fingerprint: fingerprintHash,
      files: [...runtimeSources.cache].map(([file, source]) => [
        path.relative(REPO_ROOT, file),
        source,
      ]),
    }));
  } catch (err) {
    // A cache that cannot be written is a slower run, not a failed one.
  }

  return runtimeSources.cache;
}

/**
 * Strip COMMENTS and STRING LITERALS from a source file.
 *
 * WHY THIS EXISTS
 * ---------------
 * The census below counts CALLERS. A mention is not a call: a docstring
 * that names a symbol, an evidence citation of the form
 * `src/x.js:someSymbol`, or a comment describing a function are all
 * mentions of a symbol in prose, and none of them is a runtime path that
 * consults it.
 *
 * That distinction stopped being academic on 2026-12-24, when the Five
 * Eyes coverage work shipped modules whose hazard analysis and
 * responsibility split CITE `computeReachableAuthority` as an evidence
 * pointer. The mention-only census then reported two runtime callers where
 * there are none, and the guard below correctly complained that the ACP
 * matrix's "zero non-test callers" claim had become false — when what had
 * actually happened is that a DOCUMENTATION mention had been counted as a
 * call.
 *
 * So the census strips prose before it counts. A file that mentions the
 * symbol only in a comment or a string is not a caller; a file that
 * references it in code is.
 *
 * The scanner is a character loop rather than a regex because a regex
 * cannot tell a `//` inside a string from a comment, nor a `'` inside a
 * double-quoted string from a quote.
 *
 * @param {string} source - The file's source.
 * @returns {string} The source with comments and string bodies removed.
 */
function stripCommentsAndStrings(source) {
  let out = '';
  let i = 0;

  while (i < source.length) {
    const two = source.slice(i, i + 2);
    const char = source[i];

    // A line comment.
    if (two === '//') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // A block comment.
    if (two === '/*') {
      i += 2;
      while (i < source.length && source.slice(i, i + 2) !== '*/') {
        i += 1;
      }
      i += 2;
      continue;
    }

    // A string literal of either quote style. The body is dropped; the
    // quotes are kept so the surrounding code stays parseable enough for
    // a word match.
    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      i += 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += '""';
      continue;
    }

    out += char;
    i += 1;
  }

  return out;
}

/**
 * Count the runtime files that CALL a symbol, excluding the file that
 * DEFINES it.
 *
 * A file counts as a caller when the symbol appears in its CODE, not in
 * its prose. See `stripCommentsAndStrings` for why the distinction
 * matters.
 *
 * @param {string} symbol - The symbol to look for.
 * @param {string} definingFile - The file that defines the symbol.
 * @returns {string[]} The calling files, relative to the repo root.
 */
function runtimeCallers(symbol, definingFile) {
  const pattern = new RegExp(`\\b${symbol}\\b`);
  const callers = [];

  for (const [file, source] of runtimeSources()) {
    if (path.resolve(file) === path.resolve(definingFile)) {
      continue;
    }
    if (pattern.test(stripCommentsAndStrings(source))) {
      callers.push(path.relative(REPO_ROOT, file));
    }
  }

  return callers;
}

test('acp-wiring: the runtime census is not vacuous (negative control)', () => {
  // `PolicyEngine.evaluate` IS called from runtime code (the ACS decision
  // engine calls it). If the census could not find that, it would report
  // "zero callers" for everything and the assertions below would be
  // meaningless.
  const engineFile = path.join(REPO_ROOT, 'src/policies/engine.js');
  const callers = runtimeCallers('evaluate', engineFile);

  // The census must at least be capable of finding a caller somewhere. The
  // symbol `evaluate` is a common word, so the check is that the census
  // returns a NON-EMPTY list for a symbol that is genuinely used, rather
  // than an exact match on the file count.
  assert.ok(
    callers.length > 0,
    'the runtime census found no callers at all — it cannot distinguish "no callers" from ' +
    '"census broken"'
  );
});

test('acp-wiring: the reachable-authority caller count matches what the matrix claims', () => {
  const definingFile = path.join(REPO_ROOT, 'src/election/reachable-authority.js');
  const callers = runtimeCallers('computeReachableAuthority', definingFile);

  const content = fs.readFileSync(MATRIX_PATH, 'utf8');

  const objectiveFive = content
    .split('\n')
    .find((line) => /^\|\s*5\s*\|/.test(line) && line.includes('Delegation Chain Integrity'));
  const functionTwo = content
    .split('\n')
    .find((line) => /^\|\s*2\s*\|/.test(line) && line.includes('Identity and Credential Management'));

  assert.ok(objectiveFive, 'the objective-5 row must exist');
  assert.ok(functionTwo, 'the function-2 row must exist');

  // The claim the rows make about the caller population.
  const claimsZeroCallers = /zero non-test callers/i.test(objectiveFive);

  assert.strictEqual(
    claimsZeroCallers,
    callers.length === 0,
    `the matrix claims "zero non-test callers" (${claimsZeroCallers}) but the measured count is ` +
    `${callers.length} [${callers.join(', ')}]. The rows must state what the code does.`
  );

  // A row that names the missing wiring must not also claim `evidenced`.
  if (claimsZeroCallers) {
    for (const [label, row] of [['objective 5', objectiveFive], ['function 2', functionTwo]]) {
      const status = row.split('|')[6].replace(/[`\s]/g, '');
      assert.strictEqual(
        status,
        'partial',
        `${label} names the missing wiring but claims status "${status}" — a row that names a ` +
        'missing half is `partial`, not `evidenced`'
      );
    }
  }
});
