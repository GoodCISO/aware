#!/usr/bin/env node
/**
 * MEASUREMENT — the two scoping mechanisms for the `src/acs/` first step.
 *
 * ADR-106 §8.3 needs to say which files a scoped TypeScript check actually
 * covers. The answer is not obvious from the `include` list, because `tsc`
 * pulls in every module reachable by require()/import from the included
 * files. This script measures BOTH mechanisms on the tree it runs in and
 * prints the comparison the ADR quotes:
 *
 *   A. include: ["src/acs/" + the recursive .js glob], checkJs: true
 *      -> the checker follows the import graph out of src/acs/
 *
 *   B. checkJs: false + a `// @ts-check` pragma on each .js in src/acs/
 *      -> strictly confined to the files carrying the pragma
 *
 * The two produce DIFFERENT error populations and DIFFERENT file counts.
 * Quoting one while measuring the other is how "31 errors in 14 files" was
 * produced. This script exists so that cannot happen silently again.
 *
 * Usage:
 *   TSC_BIN=/path/to/tsc node scripts/measure-scoping-mechanisms.js
 *
 * Requires: typescript (tsc) + @types/node resolvable from the tree.
 * Writes: /tmp/scoping-mechanisms.json
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const TSC = process.env.TSC_BIN || 'tsc';
const REPO = path.resolve(__dirname, '..');
const ACS_DIR = path.join(REPO, 'src', 'acs');

// The same classification the ADR's own classify-ts-errors.py applies, so
// the two instruments agree on what "genuine" means. Kept here as literals
// rather than an import because classify-ts-errors.py is a standalone
// script with its own argv contract.
const ENV_CODES = new Set(['TS2304', 'TS2591', 'TS2307', 'TS2593']);
const ARTIFACT_CODES = new Set(['TS1127', 'TS8032', 'TS1064', 'TS8024']);

function isGenuine(code) {
  return !ENV_CODES.has(code) && !ARTIFACT_CODES.has(code);
}

function runTsc(configPath, cwd) {
  let stdout = '';
  try {
    stdout = execFileSync(TSC, ['-p', configPath], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    // tsc exits non-zero when it finds errors; stdout still holds them.
    stdout = (err.stdout || '') + (err.stderr || '');
  }
  return stdout;
}

function parse(out) {
  const rows = [];
  // tsc prints the path relative to the tsconfig's directory. From the repo
  // root that is `src/acs/x.js`; from a temp dir it is a long
  // `../../../../<tmp>/src/acs/x.js` chain. Both forms must be recognised,
  // or the temp-dir probe silently reports ZERO — which is exactly the
  // measurement defect ADR-106 §4.3 records (a diagnostic-path regex that
  // failed to match tsc's output, producing a plausible-looking false zero).
  // Match the path loosely and normalise it to a repo-relative form.
  const re = /^(.*?([\w./-]+\.js))\((\d+),(\d+)\): error (TS\d+): (.*)$/;
  for (const ln of out.split('\n')) {
    const m = re.exec(ln);
    if (!m) continue;
    const raw = m[2];
    const idx = raw.indexOf('src/');
    // Prefer the repo-relative segment; fall back to the tail after the last
    // `src/` marker, and if there is none, to the basename under src/acs/.
    let p;
    if (idx >= 0) {
      p = raw.slice(idx);
    } else if (raw.startsWith('src/')) {
      p = raw;
    } else {
      p = `src/acs/${path.basename(raw)}`;
    }
    rows.push({ file: p, line: Number(m[3]), code: m[5], msg: m[6] });
  }
  const genuine = rows.filter((r) => isGenuine(r.code));
  return {
    total: rows.length,
    genuine: genuine.length,
    files: new Set(genuine.map((r) => r.file)).size,
    inAcs: genuine.filter((r) => r.file.startsWith('src/acs/')).length,
    outAcs: genuine.filter((r) => !r.file.startsWith('src/acs/')).length,
    byFile: Object.fromEntries(
      Object.entries(
        genuine.reduce((acc, r) => {
          acc[r.file] = (acc[r.file] || 0) + 1;
          return acc;
        }, {}),
      ).sort((a, b) => b[1] - a[1]),
    ),
  };
}

const BASE_OPTS = {
  allowJs: true,
  strict: false,
  noEmit: true,
  types: ['node'],
  skipLibCheck: true,
};

// ── Mechanism A: include: ["src/acs/**/*.js"], checkJs: true ────────────────
function mechanismA() {
  const cfg = {
    compilerOptions: { ...BASE_OPTS, checkJs: true },
    include: ['src/acs/**/*.js'],
  };
  const cfgPath = path.join(REPO, 'tsconfig.scoping-a.json');
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  try {
    return parse(runTsc(cfgPath, REPO));
  } finally {
    fs.unlinkSync(cfgPath);
  }
}

// ── Mechanism B: checkJs: false + `// @ts-check` on each src/acs/*.js ───────
// The pragma variant has to run against a COPY: adding `// @ts-check` to the
// real src/acs/*.js would modify the tree under measurement.
//
// The copy must carry the modules src/acs/ imports, or the probe reports
// TS2307 "cannot find module" for each of them. TS2307 is in the
// B_environment bucket of the ADR's classifier, so those errors are
// excluded from the genuine count — but excluding them hides the fact that
// the copied tree is not the real tree. Copy the local dependencies too, so
// the probe measures the same code paths the real tree does.
function mechanismB() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aware-scoping-'));
  const acsOut = path.join(tmp, 'src', 'acs');
  fs.mkdirSync(acsOut, { recursive: true });
  const acsFiles = fs
    .readdirSync(ACS_DIR)
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(ACS_DIR, f));
  for (const f of acsFiles) {
    const body = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(
      path.join(acsOut, path.basename(f)),
      body.startsWith('// @ts-check') ? body : `// @ts-check\n${body}`,
    );
  }
  // Copy the sibling src/ directories that src/acs/ imports, so relative
  // requires resolve exactly as they do in the real tree.
  const srcDir = path.join(REPO, 'src');
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'acs' || entry.name === 'ui') continue;
    const from = path.join(srcDir, entry.name);
    const to = path.join(tmp, 'src', entry.name);
    fs.cpSync(from, to, { recursive: true, dereference: false });
  }
  // Resolve @types/node from the real tree so the probe is not missing types.
  const nm = path.join(REPO, 'node_modules');
  if (fs.existsSync(nm)) {
    try {
      fs.symlinkSync(nm, path.join(tmp, 'node_modules'));
    } catch {
      /* symlink is best-effort */
    }
  }
  const cfgPath = path.join(tmp, 'tsconfig.json');
  fs.writeFileSync(
    cfgPath,
    JSON.stringify(
      {
        compilerOptions: { ...BASE_OPTS, checkJs: false },
        include: ['src/acs/**/*.js'],
      },
      null,
      2,
    ),
  );
  try {
    return parse(runTsc(cfgPath, tmp));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const a = mechanismA();
  const b = mechanismB();
  const report = {
    tsc: TSC,
    acsDirFileCount: fs.readdirSync(ACS_DIR).filter((f) => f.endsWith('.js')).length,
    A_include_checkJs: a,
    B_pragma: b,
  };
  console.log('=== A. include:["src/acs/**/*.js"] + checkJs:true ===');
  console.log(`  genuine errors      : ${a.genuine}`);
  console.log(`  files with >=1      : ${a.files}`);
  console.log(`  inside src/acs/     : ${a.inAcs}`);
  console.log(`  outside src/acs/    : ${a.outAcs}  (pulled in transitively)`);
  console.log('=== B. checkJs:false + // @ts-check per src/acs/*.js ===');
  console.log(`  genuine errors      : ${b.genuine}`);
  console.log(`  files with >=1      : ${b.files}`);
  console.log(`  inside src/acs/     : ${b.inAcs}`);
  console.log(`  outside src/acs/    : ${b.outAcs}`);
  console.log('');
  console.log(
    '  The two mechanisms measure DIFFERENT populations. Quote the one you used.',
  );
  const out = '/tmp/scoping-mechanisms.json';
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(`  report written to ${out}`);
}

main();
