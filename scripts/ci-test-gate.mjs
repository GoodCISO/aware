#!/usr/bin/env node
// scripts/ci-test-gate.mjs
// The CI test gate: fail on a REGRESSION against a recorded baseline, not
// on a pre-existing failure.
//
// WHY THIS EXISTS
// ---------------
// The AWARE unit suite does NOT pass clean, and it never has. The failures
// are environmental (an external `rl-pipeline` checkout that is not in this
// repository and not on every host; the `src/ui` React dependency tree;
// `python3` present or absent). A workflow that requires "all green" can
// therefore never be made required on `main` — it would be red forever, and
// a permanently-red required check is a check that gets disabled.
//
// So the gate is a REGRESSION gate:
//
//   * `knownFailures` — the test names that are allowed to fail. These are
//     the measured pre-existing failures. A failure NOT in this list is a
//     regression and fails the build.
//   * `maxFailures`   — a numeric ceiling on the total failure count, so a
//     change that turns one known failure into twenty also fails.
//
// Two modes:
//
//   * `--mode=report`  — measure and print, exit 0. Used to BOOTSTRAP the
//     baseline on a new environment: the first run records what fails
//     there, and a human reviews the list before it is promoted to
//     `enforce`.
//   * `--mode=enforce`  — the gate. Exits 1 on any failure outside the
//     baseline, or if the failure count exceeds `maxFailures`.
//
// The baseline file is `.github/ci-baseline.json`. It is DELIBERATELY
// separate from the workflow: a reviewer can see the exact set of tolerated
// failures in a diff, and changing it is a visible act rather than an
// invisible edit to a workflow file.
//
// Usage:
//   node scripts/ci-test-gate.mjs --tap-file /tmp/tap.log --mode=enforce
//   node scripts/ci-test-gate.mjs --tap-file /tmp/tap.log --mode=report
//
// Exit codes:
//   0  gate passed (or report mode)
//   1  gate FAILED — a regression against the baseline
//   2  usage / environment error (no TAP file, no baseline file)

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE_PATH = resolve(REPO_ROOT, '.github/ci-baseline.json');

// ── Argument parsing ─────────────────────────────────────────────────────
function parseArgs(argv) {
  const args = { tapFile: null, mode: 'enforce', baseline: BASELINE_PATH };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tap-file') {
      args.tapFile = argv[++i];
    } else if (a.startsWith('--tap-file=')) {
      args.tapFile = a.slice('--tap-file='.length);
    } else if (a === '--mode') {
      args.mode = argv[++i];
    } else if (a.startsWith('--mode=')) {
      args.mode = a.slice('--mode='.length);
    } else if (a === '--baseline') {
      args.baseline = resolve(argv[++i]);
    } else if (a.startsWith('--baseline=')) {
      args.baseline = resolve(a.slice('--baseline='.length));
    } else if (a === '--help' || a === '-h') {
      console.log(
        'usage: node scripts/ci-test-gate.mjs --tap-file <file> [--mode=report|enforce] [--baseline <file>]'
      );
      process.exit(0);
    } else {
      console.error(`✗ unknown argument: ${a}`);
      process.exit(2);
    }
  }
  return args;
}

// ── TAP parsing ──────────────────────────────────────────────────────────
// `node --test --test-reporter=tap` emits one `not ok N - <name>` line per
// failing test, at any indentation. The SUITE-level summary is the
// `# fail <n>` line. A file that crashes the whole process (an uncaught
// exception) shows up as a single failing "test" whose name is the file
// path, so it is counted here too.
function parseTap(text) {
  const failures = [];
  let total = null;
  let passed = null;
  for (const line of text.split('\n')) {
    const failMatch = line.match(/^\s*not ok \d+ - (.*)$/);
    if (failMatch) {
      failures.push(failMatch[1].trim());
      continue;
    }
    const failCount = line.match(/^# fail (\d+)$/);
    if (failCount) {
      total = Number(failCount[1]);
      continue;
    }
    const passCount = line.match(/^# pass (\d+)$/);
    if (passCount) {
      passed = Number(passCount[1]);
    }
  }
  return { failures, reportedFailCount: total, reportedPassCount: passed };
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.tapFile) {
    console.error('✗ --tap-file is required (the captured TAP output).');
    process.exit(2);
  }
  if (!existsSync(args.tapFile)) {
    console.error(`✗ TAP file not found: ${args.tapFile}`);
    process.exit(2);
  }
  if (!['report', 'enforce'].includes(args.mode)) {
    console.error(`✗ --mode must be "report" or "enforce", got "${args.mode}".`);
    process.exit(2);
  }

  const tap = parseTap(readFileSync(args.tapFile, 'utf8'));
  const uniqueFailures = [...new Set(tap.failures)];

  console.log('==> AWARE CI test gate');
  console.log(`    mode: ${args.mode}`);
  console.log(`    TAP file: ${args.tapFile}`);
  if (tap.reportedPassCount !== null) {
    console.log(`    reporter summary: ${tap.reportedPassCount} passed`);
  }
  if (tap.reportedFailCount !== null) {
    console.log(`    reporter summary: ${tap.reportedFailCount} failed`);
  }
  console.log(`    distinct failing test names: ${uniqueFailures.length}`);

  if (!existsSync(args.baseline)) {
    if (args.mode === 'report') {
      console.log('');
      console.log('==> No baseline file yet — reporting the measured failures.');
      console.log('    Failing test names (promote these into .github/ci-baseline.json');
      console.log('    ONLY after a human has reviewed them):');
      for (const name of uniqueFailures) console.log(`      - ${name}`);
      process.exit(0);
    }
    console.error(`✗ Baseline file not found: ${args.baseline}`);
    console.error('    Run with --mode=report to measure, then commit the baseline.');
    process.exit(2);
  }

  let baseline;
  try {
    baseline = JSON.parse(readFileSync(args.baseline, 'utf8'));
  } catch (err) {
    console.error(`✗ Baseline file is not valid JSON: ${args.baseline}`);
    console.error(`    ${err.message}`);
    process.exit(2);
  }

  const known = new Set(Array.isArray(baseline.knownFailures) ? baseline.knownFailures : []);
  const maxFailures = Number.isFinite(baseline.maxFailures) ? baseline.maxFailures : known.size;

  const regressions = uniqueFailures.filter((name) => !known.has(name));
  const overCount = uniqueFailures.length > maxFailures;

  if (args.mode === 'report') {
    console.log('');
    console.log('==> Report mode — the gate did not run.');
    console.log(`    baseline knownFailures: ${known.size}`);
    console.log(`    baseline maxFailures:   ${maxFailures}`);
    console.log(`    measured failures:      ${uniqueFailures.length}`);
    if (regressions.length) {
      console.log('    NOT in the baseline (candidate regressions):');
      for (const name of regressions) console.log(`      - ${name}`);
    } else {
      console.log('    every measured failure is already in the baseline.');
    }
    if (overCount) {
      console.log(
        `    ✗ failure count ${uniqueFailures.length} exceeds baseline maxFailures ${maxFailures}`
      );
    }
    process.exit(0);
  }

  if (regressions.length === 0 && !overCount) {
    console.log('');
    console.log(`✓ No regression against the baseline (${uniqueFailures.length} known failures).`);
    process.exit(0);
  }

  console.log('');
  if (regressions.length) {
    console.error(`✗ ${regressions.length} failure(s) NOT in the CI baseline — this is a regression:`);
    for (const name of regressions) console.error(`    - ${name}`);
  }
  if (overCount) {
    console.error(
      `✗ failure count ${uniqueFailures.length} exceeds the baseline maxFailures ${maxFailures}`
    );
  }
  console.error('');
  console.error('    If these failures are legitimate, they are a BASELINE change:');
  console.error('    update .github/ci-baseline.json in a separate, reviewed commit.');
  console.error('    Do NOT delete or skip the failing tests to make the run green.');
  process.exit(1);
}

main();
