#!/usr/bin/env node
// scripts/check-capability-reachability.mjs
// AWARE capability-reachability checker — the guard against the
// "structurally correct and unreachable" defect class.
//
// THE DEFECT THIS EXISTS TO CATCH
// -------------------------------
// A capability is written, exported, documented and unit-tested — and
// nothing in a DEPLOYED runtime path ever calls it. The code is correct;
// the evidence is never produced.
//
// This repo has shipped that defect more than once, and each time it was
// found by an outside reviewer rather than by the repo's own gates:
//
//   - `createToolObservationProxy` (src/policies/tool-observation-proxy.js)
//     HAD no call site outside its own definition and its re-export in
//     src/policies/index.js. Nothing constructed a proxy at runtime.
//     WIRED 2026-12-04 (ADR-086, t_d5ca01a0): the coordinator now
//     constructs it at startup through src/policies/runtime-tool-observer.js
//     and routes announced tool calls through it.
//   - `observeMcpMessage` (src/coordinator/index.js) is exported and has
//     no caller in src/ outside test/.
//   - `MCPAdapter.emitMessage` is reachable only through
//     `observeMcpMessage`, so it is equally uncalled — even though
//     `emitMessage` IS called, inside a function nothing calls.
//
// ADR-080 measured the same shape for the `decisionChainDepth` metric.
// ADR-084 measures it again for the effect-verification path.
//
// WHY A CHECKER AND NOT A REVIEWER HABIT
// --------------------------------------
// A reviewer can only catch this by exhaustively reading the tree. That is
// exactly the check that was skipped. The checker makes the reviewer's
// finding mechanical and repeatable, and it fails LOUDLY when a capability
// that is claimed to be wired stops being wired.
//
// WHAT IT CHECKS
// --------------
// For each capability listed in config/capability-reachability.json:
//
//   1. REACHABLE — the capability's call symbol is invoked, at runtime, by
//      code that a deployed entry point actually reaches.
//   2. DOCUMENTED — a capability that is deliberately unwired says so, in
//      the manifest, with an owner and a reference. A library for external
//      hosts and a roadmap item are both legitimate states.
//
// A capability that is neither reachable nor documented FAILS. That is the
// whole point: the failure mode this repo actually had was not "the code
// is wrong" but "nobody noticed, and nothing said so".
//
// THE ANALYSIS IS A CALL GRAPH, NOT A MODULE GRAPH
// ------------------------------------------------
// Reachability is computed in two stages, because a module graph alone
// produces false PASSES:
//
//   Stage 1 — MODULE reachability. Walk the import/require graph from the
//     deployed entry points. Which files does a running service load?
//
//   Stage 2 — CALL reachability. Within a reachable module, find the
//     functions that are actually invoked, then the functions THOSE
//     functions invoke, and so on. A symbol called only from a function
//     that nothing calls is NOT live.
//
// Stage 2 is what makes `MCPAdapter.emitMessage` correctly report as
// unwired: `emitMessage` is called, but only from `observeMcpMessage`,
// and nothing calls `observeMcpMessage`.
//
// DESIGN NOTES
// ------------
//   - The check is STATIC. It does not boot the services: a boot-time
//     census cannot see a capability that is constructed lazily inside a
//     code path no request reaches.
//
//   - The reachability roots are DERIVED from the deployment — the
//     Dockerfile CMD lines, the compose `command:` lines and the
//     package.json `start` script — not hard-coded. If the deployment
//     topology changes, the checker follows it. A stale hard-coded root
//     list is exactly the kind of drift this tool exists to prevent.
//
//   - Comments and string literals are masked out, so a symbol mentioned
//     only in prose is not evidence, and a module specifier (which IS a
//     string literal) is still found where it belongs.
//
//   - The check is fail-closed on its own errors: if the checker cannot
//     parse the tree it says so and exits 2. A guard that cannot run must
//     never look green.
//
// Usage:
//   node scripts/check-capability-reachability.mjs            # check all
//   node scripts/check-capability-reachability.mjs --json     # machine-readable
//   node scripts/check-capability-reachability.mjs --verbose  # list evidence
//   node scripts/check-capability-reachability.mjs --root <dir> [--manifest <file>]
//
// Exit codes:
//   0 — every capability is reachable, or unwired-with-a-recorded-reason
//   1 — at least one capability is silently unwired
//   2 — the checker itself failed (never reported as a pass)

import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, '..');

const ARGS = process.argv.slice(2);
const AS_JSON = ARGS.includes('--json');
const VERBOSE = ARGS.includes('--verbose');

/**
 * Parse `--flag value` from argv.
 * @param {string} flag
 * @param {string} fallback
 * @returns {string}
 */
function argValue(flag, fallback) {
  const i = ARGS.indexOf(flag);
  if (i === -1 || i + 1 >= ARGS.length) return fallback;
  return ARGS[i + 1];
}

const REPO_ROOT = resolve(argValue('--root', DEFAULT_ROOT));
const MANIFEST_PATH = resolve(argValue('--manifest', join(REPO_ROOT, 'config', 'capability-reachability.json')));

// ---------------------------------------------------------------------------
// Source masking
// ---------------------------------------------------------------------------

/**
 * Mask out comments ONLY, preserving string literals verbatim.
 *
 * The same-length guarantee holds, so offsets align with the source.
 *
 * @param {string} src
 * @returns {string} same-length source with comments blanked
 */
export function maskComments(src) {
  const out = src.split('');
  const n = src.length;
  let mode = 'code';
  let tplDepth = 0;

  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (out[k] !== '\n') out[k] = ' ';
    }
  };

  let i = 0;
  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];

    if (mode === 'code') {
      if (c === '/' && c2 === '/') { blank(i, i + 2); mode = 'line'; i += 2; continue; }
      if (c === '/' && c2 === '*') { blank(i, i + 2); mode = 'block'; i += 2; continue; }
      if (c === "'") { mode = 'sq'; i += 1; continue; }
      if (c === '"') { mode = 'dq'; i += 1; continue; }
      if (c === '`') { mode = 'tpl'; tplDepth = 0; i += 1; continue; }
      i += 1;
      continue;
    }

    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; i += 1; continue; }
      out[i] = ' ';
      i += 1;
      continue;
    }

    if (mode === 'block') {
      if (c === '*' && c2 === '/') { blank(i, i + 2); mode = 'code'; i += 2; continue; }
      out[i] = (c === '\n') ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (mode === 'sq' || mode === 'dq') {
      const closer = mode === 'sq' ? "'" : '"';
      if (c === '\\') { i += 2; continue; }
      if (c === closer) mode = 'code';
      i += 1;
      continue;
    }

    if (mode === 'tpl') {
      if (c === '\\') { i += 2; continue; }
      if (c === '$' && c2 === '{') { tplDepth += 1; i += 2; continue; }
      if (c === '}' && tplDepth > 0) { tplDepth -= 1; i += 1; continue; }
      if (c === '`' && tplDepth === 0) mode = 'code';
      i += 1;
      continue;
    }
  }

  return out.join('');
}

/**
 * Mask out comments AND string/template CONTENTS, preserving every byte
 * OFFSET. A masked string has the same length as the input, so a match at
 * index i in the mask is the same position in the source.
 *
 * The string's QUOTES are also masked. That matters for the call-graph
 * stage: `foo('bar')` must not read as a call to `bar`.
 *
 * @param {string} src
 * @returns {string} same-length masked source
 */
export function maskSource(src) {
  const out = src.split('');
  const n = src.length;
  // 'code' | 'line' | 'block' | 'sq' | 'dq' | 'tpl'
  let mode = 'code';
  let tplDepth = 0;

  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (out[k] !== '\n') out[k] = ' ';
    }
  };

  let i = 0;
  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];

    if (mode === 'code') {
      if (c === '/' && c2 === '/') { blank(i, i + 2); mode = 'line'; i += 2; continue; }
      if (c === '/' && c2 === '*') { blank(i, i + 2); mode = 'block'; i += 2; continue; }
      if (c === "'") { out[i] = ' '; mode = 'sq'; i += 1; continue; }
      if (c === '"') { out[i] = ' '; mode = 'dq'; i += 1; continue; }
      if (c === '`') { out[i] = ' '; mode = 'tpl'; tplDepth = 0; i += 1; continue; }
      i += 1;
      continue;
    }

    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; i += 1; continue; }
      out[i] = ' ';
      i += 1;
      continue;
    }

    if (mode === 'block') {
      if (c === '*' && c2 === '/') { blank(i, i + 2); mode = 'code'; i += 2; continue; }
      out[i] = (c === '\n') ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (mode === 'sq' || mode === 'dq') {
      const closer = mode === 'sq' ? "'" : '"';
      if (c === '\\') { out[i] = ' '; if (i + 1 < n && src[i + 1] !== '\n') out[i + 1] = ' '; i += 2; continue; }
      if (c === closer) { out[i] = ' '; mode = 'code'; i += 1; continue; }
      out[i] = (c === '\n') ? '\n' : ' ';
      i += 1;
      continue;
    }

    if (mode === 'tpl') {
      if (c === '\\') { out[i] = ' '; if (i + 1 < n && src[i + 1] !== '\n') out[i + 1] = ' '; i += 2; continue; }
      // A template substitution `${ ... }` is CODE, but it is code that
      // lives inside a string literal. The masker blanks the string's
      // literal parts, so the substitution's BRACES must be blanked too
      // — otherwise the brace count goes out of balance and every
      // `matchBrace` after this point computes the wrong function extent.
      //
      // THE BUG THIS FIXES (2026-12-04, t_d5ca01a0): the `${` was blanked
      // but the matching `}` was left as a REAL `}`. A template literal
      // therefore contributed one unmatched `}` to the masked source.
      // `matchBrace` counts depth from the opening `{` of a function and
      // returns the first point where depth hits 0 — so an extra `}`
      // truncates the function body early and the REST of the function
      // leaks into the "top-level" region. The consequence was concrete:
      // `observeAndForward`'s body was excluded from top-level, but
      // `verifyEffect` (which lives AFTER it) was counted as a TOP-LEVEL
      // call, so the census reported the effect-verification capability
      // as REACHABLE while the proxy that reaches it was never
      // constructed. A false PASS in the guard that exists to catch
      // exactly that.
      if (c === '$' && c2 === '{') { out[i] = ' '; out[i + 1] = ' '; tplDepth += 1; i += 2; continue; }
      if (c === '{' && tplDepth > 0) { out[i] = ' '; tplDepth += 1; i += 1; continue; }
      if (c === '}' && tplDepth > 0) { out[i] = ' '; tplDepth -= 1; i += 1; continue; }
      if (c === '`' && tplDepth === 0) { out[i] = ' '; mode = 'code'; i += 1; continue; }
      out[i] = (c === '\n') ? '\n' : ' ';
      i += 1;
      continue;
    }
  }

  return out.join('');
}

// ---------------------------------------------------------------------------
// Module reachability (stage 1)
// ---------------------------------------------------------------------------

/**
 * Read a file as UTF-8, returning null when it cannot be read.
 * @param {string} p - absolute path
 * @returns {string|null}
 */
function readTextOrNull(p) {
  try {
    return readFileSync(p, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Resolve a require()/import specifier to a repo-relative file path.
 * Returns null when the specifier is not a repo-local module (a package
 * name, a node builtin, a URL).
 *
 * @param {string} specifier
 * @param {string} fromFileAbs - absolute path of the importing file
 * @param {string} root - repo root
 * @returns {string|null} repo-relative path with forward slashes
 */
function resolveSpecifier(specifier, fromFileAbs, root) {
  if (!specifier) return null;
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return null;

  const base = specifier.startsWith('/')
    ? join(root, specifier)
    : resolve(dirname(fromFileAbs), specifier);

  const candidates = [];
  const ext = extname(base);
  if (ext === '.js' || ext === '.cjs' || ext === '.mjs' || ext === '.json') {
    candidates.push(base);
  } else {
    candidates.push(`${base}.js`, `${base}.cjs`, `${base}.mjs`, `${base}.json`);
    candidates.push(join(base, 'index.js'), join(base, 'index.cjs'), join(base, 'index.mjs'));
  }

  for (const cand of candidates) {
    try {
      if (existsSync(cand) && statSync(cand).isFile()) {
        return relative(root, cand).split(/[\\/]/).join('/');
      }
    } catch {
      // Unreadable path — treat as unresolved.
    }
  }
  return null;
}

/**
 * Derive the deployed entry points from the deployment descriptors.
 *
 * Three sources:
 *   - Dockerfile*           `CMD ["node", "<path>"]`
 *   - docker-compose*.yml   `command: ["node", "<path>"]`
 *   - package.json          `scripts.start` -> `node <path>`
 *
 * A file that is not launched by any of these is not a runtime path, and a
 * capability reachable only from it does not count.
 *
 * @param {string} root
 * @returns {{file: string, via: string}[]}
 */
export function deriveRoots(root) {
  const found = new Map();

  /**
   * @param {string} file
   * @param {string} via
   */
  const add = (file, via) => {
    if (!file || found.has(file)) return;
    if (!existsSync(join(root, file))) return;
    found.set(file, via);
  };

  let dockerfiles = [];
  try {
    dockerfiles = readdirSync(root).filter((f) => /^Dockerfile(\..+)?$/.test(f)).sort();
  } catch {
    dockerfiles = [];
  }
  for (const df of dockerfiles) {
    const src = readTextOrNull(join(root, df));
    if (src === null) continue;
    const cmdRe = /^\s*CMD\s+\[([^\]]*)\]/gm;
    let m;
    while ((m = cmdRe.exec(src)) !== null) {
      const parts = m[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      const nodeIdx = parts.indexOf('node');
      if (nodeIdx !== -1 && parts[nodeIdx + 1]) add(parts[nodeIdx + 1], `${df} CMD`);
    }
  }

  let composeFiles = [];
  try {
    composeFiles = readdirSync(root).filter((f) => /^docker-compose.*\.ya?ml$/.test(f)).sort();
  } catch {
    composeFiles = [];
  }
  for (const cf of composeFiles) {
    const src = readTextOrNull(join(root, cf));
    if (src === null) continue;
    const cmdRe = /^\s*command:\s*\[([^\]]*)\]/gm;
    let m;
    while ((m = cmdRe.exec(src)) !== null) {
      const parts = m[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      const nodeIdx = parts.indexOf('node');
      if (nodeIdx !== -1 && parts[nodeIdx + 1]) add(parts[nodeIdx + 1], `${cf} command`);
    }
  }

  const pkgRaw = readTextOrNull(join(root, 'package.json'));
  if (pkgRaw !== null) {
    try {
      const pkg = JSON.parse(pkgRaw);
      const start = pkg && pkg.scripts && pkg.scripts.start;
      if (typeof start === 'string') {
        const m = start.match(/node\s+([^\s;&|]+)/);
        if (m) add(m[1], 'package.json scripts.start');
      }
    } catch {
      // A malformed package.json is reported by the manifest loader.
    }
  }

  return [...found.entries()].map(([file, via]) => ({ file, via }));
}

/**
 * Extract the require()/import specifiers from a source file.
 *
 * Uses the COMMENT-ONLY mask: a module specifier IS a string literal, so
 * the string-masking form would delete the very thing we look for.
 *
 * @param {string} src
 * @returns {string[]}
 */
export function extractSpecifiers(src) {
  const specs = [];
  // Comments only — a module specifier IS a string literal, so the
  // string-masking form would delete the very thing we look for.
  const stripped = maskComments(src);

  const push = (re) => {
    let m;
    while ((m = re.exec(stripped)) !== null) specs.push(m[1]);
  };

  // require('x') / require("x")
  push(/require\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
  // import ... from 'x'  /  import 'x'
  push(/\bimport\s+(?:[^'"();]*?\bfrom\s*)?['"]([^'"]+)['"]/g);
  // dynamic import('x')
  push(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
  // createRequire(...)('x') — the coordinator's ESM->CJS bridge.
  push(/\b_createRequire\s*\([^)]*\)\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
  // _require('x') — the same bridge under a different local name.
  push(/\b_require\s*\(\s*['"]([^'"]+)['"]\s*\)/g);
  // The bridge under ANY local name (2026-12-04, t_d5ca01a0).
  //
  // The coordinator names its bridge `_decisionLoggerRequire`, and the
  // tool-observation wiring it introduced reuses that bridge. The
  // previous two patterns only matched `_createRequire` and `_require`,
  // so the bridge's OTHER names were invisible to the module walk — the
  // CJS module the coordinator loads through it was not in the reachable
  // set, and a capability that lives in it could not be reported as
  // reachable even when it was. The pattern now matches any identifier
  // ending in `Require` (or `require`) that is CALLED with a string
  // literal, which covers every local name the bridge is given.
  push(/\b[A-Za-z_$][\w$]*[Rr]equire\s*\(\s*['"]([^'"]+)['"]\s*\)/g);

  return specs;
}

/**
 * Walk the module graph from the deployed entry points.
 *
 * @param {string} root
 * @returns {{reachable: Set<string>, roots: {file: string, via: string}[]}}
 */
export function computeReachable(root) {
  const reachable = new Set();
  const roots = deriveRoots(root);
  const queue = roots.map((r) => r.file);

  while (queue.length > 0) {
    const rel = queue.shift();
    if (reachable.has(rel)) continue;
    reachable.add(rel);

    const abs = join(root, rel);
    const src = readTextOrNull(abs);
    if (src === null) continue;

    for (const spec of extractSpecifiers(src)) {
      const target = resolveSpecifier(spec, abs, root);
      if (target && !reachable.has(target)) queue.push(target);
    }
  }

  return { reachable, roots };
}

// ---------------------------------------------------------------------------
// Call reachability (stage 2)
// ---------------------------------------------------------------------------

/** Keywords that look like a call but are not. */
const CONTROL_KEYWORDS = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'class',
  'typeof', 'void', 'delete', 'in', 'of', 'do', 'else', 'try', 'finally',
  'new', 'await', 'yield', 'case', 'default', 'throw', 'instanceof',
]);

/**
 * Find the matching close brace for the open brace at `openIdx`.
 * @param {string} masked
 * @param {number} openIdx
 * @returns {number} index of the matching `}`, or -1
 */
function matchBrace(masked, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < masked.length; i++) {
    const c = masked[i];
    if (c === '{') depth += 1;
    else if (c === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Find the call sites in a region of masked source.
 *
 * Returns the set of NAMES that are invoked. A member call `obj.foo()` is
 * recorded as `foo` as well as `.foo`, because a capability may be reached
 * through an object (`proxy.observeAndForward(...)`).
 *
 * @param {string} masked
 * @param {number} from
 * @param {number} to
 * @returns {Set<string>}
 */
export function callsIn(masked, from, to) {
  const calls = new Set();
  if (to <= from) return calls;

  const region = masked.slice(from, to);
  // An identifier followed by `(`.
  const re = /([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = re.exec(region)) !== null) {
    const name = m[1];
    if (CONTROL_KEYWORDS.has(name)) continue;
    calls.add(name);
  }
  // `new Foo(` — Foo is a construction.
  const newRe = /\bnew\s+([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = newRe.exec(region)) !== null) {
    calls.add(m[1]);
  }
  return calls;
}

/**
 * Analyse one module: find its functions, their bodies, and the calls
 * each makes.
 *
 * @param {string} src - raw source
 * @returns {{
 *   functions: Map<string, {name: string, bodyStart: number, bodyEnd: number, calls: Set<string>}>,
 *   topLevelCalls: Set<string>,
 *   topLevelRanges: Array<[number, number]>
 * }}
 */
export function analyzeModule(src) {
  const masked = maskSource(src);
  const functions = new Map();
  const excluded = [];

  /**
   * Record a function whose body is the brace block starting at `openIdx`.
   * @param {string} name
   * @param {number} headerStart
   * @param {number} openIdx
   */
  const addFunction = (name, headerStart, openIdx) => {
    const close = matchBrace(masked, openIdx);
    if (close === -1) return;
    const bodyStart = openIdx + 1;
    const bodyEnd = close;
    excluded.push([headerStart, bodyEnd]);
    if (!functions.has(name)) {
      functions.set(name, {
        name,
        headerStart,
        bodyStart,
        bodyEnd,
        calls: callsIn(masked, bodyStart, bodyEnd),
      });
    }
  };

  // 1. function declarations: `function name(` / `async function name(`.
  const fnRe = /\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = fnRe.exec(masked)) !== null) {
    const open = masked.indexOf('{', m.index);
    if (open === -1) continue;
    addFunction(m[1], m.index, open);
  }

  // 2. method shorthand: `name(...) {` at the start of a line.
  const methodRe = /^[ \t]*(?:static\s+|async\s+|get\s+|set\s+)*([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{/gm;
  while ((m = methodRe.exec(masked)) !== null) {
    if (CONTROL_KEYWORDS.has(m[1])) continue;
    const open = masked.indexOf('{', m.index + m[0].length - 1);
    if (open === -1) continue;
    addFunction(m[1], m.index, open);
  }

  // 3. arrow functions with a block body: `const name = (...) => {`.
  const arrowRe = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>\s*\{/g;
  while ((m = arrowRe.exec(masked)) !== null) {
    const open = masked.indexOf('{', m.index + m[0].length - 1);
    if (open === -1) continue;
    addFunction(m[1], m.index, open);
  }

  // 4. object-literal / class methods written as `name: function (...) {`.
  const propFnRe = /\b([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?function\s*\*?\s*\(/g;
  while ((m = propFnRe.exec(masked)) !== null) {
    const open = masked.indexOf('{', m.index);
    if (open === -1) continue;
    addFunction(m[1], m.index, open);
  }

  // Top-level code = the source minus every function header+body.
  excluded.sort((a, b) => a[0] - b[0]);
  const topLevelRanges = [];
  let cursor = 0;
  for (const [s, e] of excluded) {
    if (s > cursor) topLevelRanges.push([cursor, s]);
    cursor = Math.max(cursor, e + 1);
  }
  if (cursor < masked.length) topLevelRanges.push([cursor, masked.length]);

  const topLevelCalls = new Set();
  for (const [s, e] of topLevelRanges) {
    for (const c of callsIn(masked, s, e)) topLevelCalls.add(c);
  }

  return { functions, topLevelCalls, topLevelRanges };
}

/**
 * The functions in a module that are actually INVOKED at runtime: the
 * ones called from top-level code, plus everything they transitively call.
 *
 * @param {ReturnType<typeof analyzeModule>} analysis
 * @returns {Set<string>} names of live functions
 */
export function liveFunctions(analysis) {
  const live = new Set();
  const queue = [];

  for (const name of analysis.topLevelCalls) {
    if (analysis.functions.has(name) && !live.has(name)) {
      live.add(name);
      queue.push(name);
    }
  }

  while (queue.length > 0) {
    const name = queue.shift();
    const fn = analysis.functions.get(name);
    if (!fn) continue;
    for (const callee of fn.calls) {
      if (analysis.functions.has(callee) && !live.has(callee)) {
        live.add(callee);
        queue.push(callee);
      }
    }
  }

  return live;
}

/**
 * The symbols that are invoked at runtime in this module: the calls made
 * from top-level code, plus the calls made by every live function.
 *
 * @param {ReturnType<typeof analyzeModule>} analysis
 * @returns {Set<string>}
 */
export function runtimeCalls(analysis) {
  const calls = new Set(analysis.topLevelCalls);
  const live = liveFunctions(analysis);
  for (const name of live) {
    const fn = analysis.functions.get(name);
    if (!fn) continue;
    for (const c of fn.calls) calls.add(c);
  }
  return calls;
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

/**
 * Load and validate the reachability manifest.
 * @param {string} path
 * @returns {{capabilities: object[], errors: string[]}}
 */
export function loadManifest(path) {
  const errors = [];
  if (!existsSync(path)) {
    return { capabilities: [], errors: [`missing manifest: ${path}`] };
  }
  let parsed;
  try {
    parsed = JSON.parse(readTextOrNull(path) || 'null');
  } catch (err) {
    return { capabilities: [], errors: [`manifest is not valid JSON: ${err.message}`] };
  }
  if (!parsed || !Array.isArray(parsed.capabilities)) {
    return { capabilities: [], errors: ['manifest has no "capabilities" array'] };
  }
  for (const [i, cap] of parsed.capabilities.entries()) {
    if (!cap || typeof cap !== 'object') {
      errors.push(`capabilities[${i}] is not an object`);
      continue;
    }
    if (!cap.id) errors.push(`capabilities[${i}] has no "id"`);
    const hasSymbols = (Array.isArray(cap.symbols) && cap.symbols.length > 0) || typeof cap.symbol === 'string';
    if (!hasSymbols) errors.push(`capabilities[${i}] (${cap.id}) has no "symbol" or "symbols"`);
    if (cap.unwired_reason !== undefined && typeof cap.unwired_reason !== 'string') {
      errors.push(`capabilities[${i}] (${cap.id}) has a non-string "unwired_reason"`);
    }
  }
  return { capabilities: parsed.capabilities, errors };
}

// ---------------------------------------------------------------------------
// Stage 2b — cross-module live-module propagation
// ---------------------------------------------------------------------------

/**
 * The modules whose functions are actually invoked at runtime.
 *
 * A module being LOADED is not the same as a module's code being RUN.
 * `src/policies/tool-observation-proxy.js` is loaded by the coordinator
 * (through the runtime observer), so it is in the reachable set — but if
 * nobody calls `observeToolCall` or `observeAndForward`, none of its
 * behaviour happens. Counting its call sites as "runtime calls" is what
 * produced the false "effect-verification is reachable" verdict.
 *
 * THE ALGORITHM
 * -------------
 * 1. A ROOT module's top-level code runs when the module is loaded, so
 *    every function it calls is live.
 * 2. A NON-ROOT module's functions become live when a live function in
 *    ANOTHER module calls one of them. The call is matched by NAME; the
 *    candidate module is one that (a) is reachable and (b) DEFINES a
 *    function of that name.
 * 3. Live-ness propagates transitively.
 *
 * WHY THIS IS CONSERVATIVE IN THE SAFE DIRECTION
 * -----------------------------------------------
 * Where the exact target of a call is ambiguous — several reachable
 * modules define the same name — the module is credited. That can only
 * make a capability look MORE reachable, never less. A capability the
 * census reports as reachable is therefore backed by a real call site in
 * a module the deployment loads, and the census never reports a
 * capability as reachable purely because it sits in a loaded file.
 *
 * @param {string} root - The repo root.
 * @param {Set<string>} reachable - The module-reachable set.
 * @param {Map<string, object>} analyses - Per-module analysis.
 * @returns {Set<string>} The live-module set.
 */
export function computeLiveModules(root, reachable, analyses) {
  // The roots: their top-level code runs on load.
  const roots = deriveRoots(root).map((r) => r.file);
  const rootSet = new Set(roots.filter((f) => reachable.has(f)));

  // The live functions per module, seeded from the roots' top-level code.
  const live = new Map();
  for (const rel of rootSet) {
    const analysis = analyses.get(rel);
    if (!analysis) continue;
    live.set(rel, new Set(liveFunctions(analysis)));
  }

  // A name -> the modules that DEFINE a function of that name.
  const definers = new Map();
  for (const rel of reachable) {
    const analysis = analyses.get(rel);
    if (!analysis) continue;
    for (const name of analysis.functions.keys()) {
      if (!definers.has(name)) definers.set(name, []);
      definers.get(name).push(rel);
    }
  }

  // The queue of newly-live functions, and the modules they live in.
  const queue = [];
  for (const [rel, names] of live) {
    for (const name of names) queue.push({ from: rel, name });
  }

  // THE ROOT'S OWN TOP-LEVEL CALLS (2026-12-04, t_d5ca01a0).
  //
  // A root module's top-level code runs when the module is loaded. Every
  // function it calls is therefore live — including functions defined in
  // OTHER modules.
  //
  // This seed was missing, and it is what made the whole propagation a
  // no-op: the coordinator calls `getRuntimeToolObserver()` at its top
  // level, but the queue only carried functions DEFINED in the root
  // module, so the call never reached `runtime-tool-observer.js` and
  // every module below it stayed dead. The census then reported the
  // tool-observation proxy as unwired even though the coordinator
  // constructs it at startup — a false NEGATIVE, which is the other
  // half of the same defect class.
  const seen = new Set();
  for (const rel of rootSet) {
    const analysis = analyses.get(rel);
    if (!analysis) continue;
    for (const name of analysis.topLevelCalls) {
      const key = `${rel}::${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ from: rel, name });
    }
  }
  for (const { from, name } of queue) seen.add(`${from}::${name}`);

  while (queue.length > 0) {
    const { from, name } = queue.shift();

    // The modules that define a function of this name become live in
    // that function. A module that is merely LOADED does not.
    const candidates = definers.get(name) || [];
    for (const target of candidates) {
      if (target === from) continue; // same-module call: already handled
      const analysis = analyses.get(target);
      if (!analysis) continue;
      const fn = analysis.functions.get(name);
      if (!fn) continue;

      let liveNames = live.get(target);
      if (!liveNames) {
        liveNames = new Set();
        live.set(target, liveNames);
      }
      if (liveNames.has(name)) continue;
      liveNames.add(name);

      // Propagate: everything this live function calls is live too.
      for (const callee of fn.calls) {
        const key = `${target}::${callee}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ from: target, name: callee });
      }
    }
  }

  // A module is live if it has at least one live function, OR it is a
  // root (its top-level code runs even if it calls nothing).
  const liveModules = new Set();
  for (const rel of live.keys()) {
    const names = live.get(rel);
    if (names && names.size > 0) liveModules.add(rel);
  }
  for (const rel of rootSet) liveModules.add(rel);

  return liveModules;
}

// ---------------------------------------------------------------------------
// Census
// ---------------------------------------------------------------------------

/**
 * Run the census.
 * @param {string} root
 * @param {string} manifestPath
 * @returns {{results: object[], failures: object[], reachable: Set<string>, roots: object[]}}
 */
export function runCensus(root, manifestPath) {
  const manifest = loadManifest(manifestPath);
  if (manifest.errors.length > 0) {
    const err = new Error(manifest.errors.join('; '));
    err.manifestErrors = manifest.errors;
    throw err;
  }

  const { reachable, roots } = computeReachable(root);

  // Analyse every reachable module ONCE.
  const analyses = new Map();
  for (const rel of reachable) {
    const raw = readTextOrNull(join(root, rel));
    if (raw === null) continue;
    analyses.set(rel, analyzeModule(raw));
  }

  // Stage 2b — CROSS-MODULE call reachability (2026-12-04, t_d5ca01a0).
  //
  // The first version of this census computed reachability PER MODULE
  // and unioned the results: a capability was "reachable" if ANY
  // reachable module mentioned the symbol in a live function. That is
  // wrong in a specific, measurable way.
  //
  // Consider `src/policies/runtime-tool-observer.js`. It is in the
  // reachable module set (the coordinator loads it through the
  // createRequire bridge), and it calls `createToolObservationProxy`.
  // But the module's OWN functions are only live if something calls
  // THEM. A module that is loaded but whose exported function is never
  // invoked contributes nothing.
  //
  // The concrete false positive this produced: `src/policies/
  // tool-observation-proxy.js` was reachable, and its `observeAndForward`
  // contained a `verifyEffect(...)` call, so the census reported the
  // EFFECT-VERIFICATION capability as reachable — while the function
  // containing that call (`observeAndForward`) was itself never called
  // by anyone. The census reported "reachable" for a capability that
  // could not execute.
  //
  // The fix: a capability is reachable only if the symbol is called from
  // a function that is live IN THE MODULE THAT CALLS IT, AND that
  // module's live-ness is itself established. The propagation below
  // walks the whole graph from the deployed entry points, following
  // call edges ACROSS module boundaries.
  //
  // IMPLEMENTATION NOTE — this is a CONSERVATIVE approximation, and it
  // is deliberately conservative in the SAFE direction. A module's
  // exported functions are treated as live if the module is reachable AND
  // the symbol is called from a live function of that module. Where the
  // exact entry into a module is ambiguous (several exports, several
  // callers), the analysis credits the most permissive reading that is
  // still backed by an actual call site. A capability reported as
  // reachable is therefore backed by a real call site in a module the
  // deployment actually loads.
  const liveModules = computeLiveModules(root, reachable, analyses);

  const results = [];
  for (const cap of manifest.capabilities) {
    const symbols = Array.isArray(cap.symbols) && cap.symbols.length > 0
      ? cap.symbols
      : [cap.symbol];

    const evidence = [];
    for (const rel of liveModules) {
      const analysis = analyses.get(rel);
      if (!analysis) continue;
      const calls = runtimeCalls(analysis);
      for (const symbol of symbols) {
        if (calls.has(symbol)) {
          evidence.push({ file: rel, symbol });
          break;
        }
      }
    }

    const live = evidence.length > 0;
    const waived = typeof cap.unwired_reason === 'string' && cap.unwired_reason.trim().length > 0;

    // A capability that IS reachable but still claims to be unwired is a
    // STALE waiver: the manifest is asserting something the code no
    // longer supports. That is its own defect — the manifest is the
    // record the register and the ADRs point at, and a stale record is
    // worse than an absent one, because it is believed.
    let status;
    if (live && waived) status = 'reachable-stale-waiver';
    else if (live) status = 'reachable';
    else if (waived) status = 'unwired-documented';
    else status = 'unwired-silent';

    results.push({
      id: cap.id,
      title: cap.title || cap.id,
      symbols,
      status,
      evidence,
      unwired_reason: waived ? cap.unwired_reason : null,
      owner: cap.owner || null,
      reference: cap.reference || null,
    });
  }

  const failures = results.filter(
    (r) => r.status === 'unwired-silent' || r.status === 'reachable-stale-waiver'
  );
  return { results, failures, reachable, roots };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function main() {
  let census;
  try {
    census = runCensus(REPO_ROOT, MANIFEST_PATH);
  } catch (err) {
    process.stderr.write('✗ capability-reachability: the checker itself failed\n');
    for (const e of (err.manifestErrors || [err.message])) process.stderr.write(`  - ${e}\n`);
    process.exit(2);
  }

  const { results, failures, reachable, roots } = census;

  const payload = {
    roots,
    reachableFileCount: reachable.size,
    capabilities: results.map((r) => ({
      id: r.id,
      status: r.status,
      evidence: r.evidence.map((e) => e.file),
      unwired_reason: r.unwired_reason,
      owner: r.owner,
      reference: r.reference,
    })),
    failures: failures.map((f) => f.id),
  };

  if (AS_JSON) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stdout.write('AWARE capability-reachability census\n');
    process.stdout.write(`  deployed entry points: ${roots.length}\n`);
    for (const r of roots) process.stdout.write(`      ${r.file}  (${r.via})\n`);
    process.stdout.write(`  reachable modules:      ${reachable.size}\n\n`);
    for (const r of results) {
      const mark = r.status === 'reachable' ? '✓' : (r.status === 'unwired-documented' ? '·' : '✗');
      process.stdout.write(`  ${mark} ${r.id} — ${r.status}\n`);
      if (r.status === 'reachable') {
        if (VERBOSE) {
          for (const e of r.evidence.slice(0, 6)) {
            process.stdout.write(`      ${e.file}  (${e.symbol})\n`);
          }
          if (r.evidence.length > 6) {
            process.stdout.write(`      ... and ${r.evidence.length - 6} more\n`);
          }
        } else {
          process.stdout.write(`      ${r.evidence.length} live call site(s)\n`);
        }
      } else if (r.status === 'unwired-documented') {
        process.stdout.write(`      documented: ${r.unwired_reason}\n`);
        if (r.owner) process.stdout.write(`      owner: ${r.owner}\n`);
        if (r.reference) process.stdout.write(`      reference: ${r.reference}\n`);
      } else if (r.status === 'reachable-stale-waiver') {
        process.stdout.write('      REACHABLE, but the manifest still says it is unwired.\n');
        process.stdout.write('      The waiver is STALE: the code no longer matches the record.\n');
        for (const e of r.evidence.slice(0, 6)) {
          process.stdout.write(`      ${e.file}  (${e.symbol})\n`);
        }
        process.stdout.write('      Remove the "unwired_reason" — the capability IS wired.\n');
      } else {
        process.stdout.write('      NO runtime call site from any deployed entry point, and NO recorded reason.\n');
        process.stdout.write('      This is the defect this check exists to catch: a capability that is\n');
        process.stdout.write('      written, exported and tested, but never reached at runtime.\n');
        if (r.owner) process.stdout.write(`      owner: ${r.owner}\n`);
      }
      process.stdout.write('\n');
    }
  }

  if (failures.length > 0) {
    process.stderr.write(`✗ capability-reachability: ${failures.length} capability/capabilities are not in a valid state:\n`);
    for (const f of failures) {
      process.stderr.write(`  - ${f.id}  (${f.status})\n`);
    }
    process.stderr.write('  Either wire it, or record why it is deliberately unwired by adding an\n');
    process.stderr.write('  "unwired_reason" to its entry in config/capability-reachability.json.\n');
    process.stderr.write('  A capability that is reachable but carries an "unwired_reason" has a STALE\n');
    process.stderr.write('  waiver — remove the reason, because the capability IS wired.\n');
    process.exit(1);
  }

  process.exit(0);
}

// Only run the CLI when executed directly, so the test suite can import the
// pure functions above.
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
