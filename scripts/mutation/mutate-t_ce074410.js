#!/usr/bin/env node
'use strict';

// Mutation-test the t_ce074410 fix.
//
// The negative control: each mutation restores a defective behaviour and
// the suite MUST go red. A mutation that leaves the suite green is a
// test that does not test what it claims.
//
// THE HARNESS IS VALIDATED FIRST. A harness that silently fails to
// apply its mutation reports "green" for every mutation - a false green
// that certifies nothing. So each mutation is VERIFIED to have changed
// the source bytes before the suite is run, and the run ABORTS if it did
// not. The restoration is from git HEAD of a COMMITTED tree, so no
// uncommitted work can be lost.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Resolved from THIS file's location, so the harness runs in any
// checkout rather than only in the one it was written in.
// scripts/mutation/ -> repo root
const WT = path.resolve(__dirname, '..', '..');
const SRC = `${WT}/src/policies/effect-verifier.js`;
const TESTS = `${WT}/test/unit/effect-verifier.test.js`;

process.chdir(WT);

function runSuite() {
  try {
    return execFileSync('node', ['--test', 'test/unit/effect-verifier.test.js'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    // node --test exits non-zero when tests fail; the output is on stdout.
    return `${err.stdout || ''}${err.stderr || ''}`;
  }
}

function summarise(out) {
  const pass = (out.match(/^ℹ pass (\d+)/m) || [])[1];
  const fail = (out.match(/^ℹ fail (\d+)/m) || [])[1];
  const failing = [...out.matchAll(/^✖ (.+?) \(/gm)].map(m => m[1]);
  return { pass: Number(pass), fail: Number(fail), failing: [...new Set(failing)] };
}

function hash(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function restore() {
  execFileSync('git', ['checkout', 'HEAD', '--', SRC, TESTS]);
}

// --- the mutations -------------------------------------------------------
// Each is { label, file, from, to }. `from` must be present in the file
// or the mutation is REJECTED (not silently skipped).

const MUTATIONS = [
  {
    label: 'M1 - the difference over the 64 smallest names of the UNION (the exact 1.2.0 defect)',
    file: SRC,
    from: `function diffTypeSets(a, b) {
  const inB = new Set(b);
  const difference = a.filter(t => !inB.has(t));
  return {
    names: difference.slice(0, MAX_TYPES),
    count: difference.length,
    truncated: difference.length > MAX_TYPES
  };
}`,
    to: `function diffTypeSets(a, b) {
  const union = Array.from(new Set([...a, ...b])).sort().slice(0, MAX_TYPES);
  const inB = new Set(b);
  const difference = union.filter(t => a.includes(t) && !inB.has(t));
  return {
    names: difference,
    count: difference.length,
    truncated: false
  };
}`
  },
  {
    label: 'M2 - the difference over the two sides own projections (the pre-PR41 t_12eabdad defect)',
    file: SRC,
    from: `  const added = diffTypeSets(afterFull.allTypes, beforeFull.allTypes);
  const removed = diffTypeSets(beforeFull.allTypes, afterFull.allTypes);`,
    to: `  const added = diffTypeSets(afterFp.types, beforeFp.types);
  const removed = diffTypeSets(beforeFp.types, afterFp.types);`
  },
  {
    label: 'M3 - the count reports the projected length, not the true count',
    file: SRC,
    from: `    count: difference.length,
    truncated: difference.length > MAX_TYPES`,
    to: `    count: Math.min(difference.length, MAX_TYPES),
    truncated: difference.length > MAX_TYPES`
  },
  {
    label: 'M4 - the truncation flag never fires',
    file: SRC,
    from: `    count: difference.length,
    truncated: difference.length > MAX_TYPES`,
    to: `    count: difference.length,
    truncated: false`
  },
  {
    label: 'M5 - the truncation flag is always true',
    file: SRC,
    from: `    count: difference.length,
    truncated: difference.length > MAX_TYPES`,
    to: `    count: difference.length,
    truncated: true`
  },
  {
    label: 'M6 - the counts and flags are dropped from the delta',
    file: SRC,
    from: `      types_added_count: added.count,
      types_removed_count: removed.count,
      // Whether each named difference is a projection of a larger one.
      types_added_truncated: added.truncated,
      types_removed_truncated: removed.truncated`,
    to: `      types_added_count: 0,
      types_removed_count: 0,
      types_added_truncated: false,
      types_removed_truncated: false`
  },
  {
    label: 'M7 - the difference is not truncated (the record grows with the state)',
    file: SRC,
    from: `    names: difference.slice(0, MAX_TYPES),`,
    to: `    names: difference,`
  },
  {
    label: 'M8 - the digest is computed over the projection, not the full set',
    file: SRC,
    from: `  summary.digest = digestOf(summary, allTypes);`,
    to: `  summary.digest = digestOf(summary, summary.types);`
  },
  {
    label: 'M9 - the NOT_APPLICABLE delta drops the counts and flags (shape depends on the case)',
    file: SRC,
    from: `        types_added_count: 0,
        types_removed_count: 0,
        types_added_truncated: false,
        types_removed_truncated: false`,
    to: `        types_added_count: undefined,
        types_removed_count: undefined,
        types_added_truncated: undefined,
        types_removed_truncated: undefined`
  }
];

// --- the run -------------------------------------------------------------

restore();

console.log('=== BASELINE (unmutated, committed tree) ===');
const base = summarise(runSuite());
console.log(`  pass: ${base.pass}  fail: ${base.fail}`);
if (base.fail !== 0) {
  console.error('BASELINE IS RED - aborting, the mutation results would be meaningless');
  process.exit(1);
}

const vacuous = [];

for (const m of MUTATIONS) {
  console.log('');
  console.log(`=== MUTATION: ${m.label} ===`);
  restore();

  const original = fs.readFileSync(m.file, 'utf8');
  if (!original.includes(m.from)) {
    console.error(`  *** ANCHOR NOT FOUND in ${m.file} - HARNESS BUG, aborting ***`);
    process.exit(2);
  }
  const originalHash = hash(m.file);
  fs.writeFileSync(m.file, original.replace(m.from, m.to));

  // The mutation MUST have changed the bytes on disk. A harness that
  // silently fails to apply its mutation reports "green" for every
  // mutation - a false green that certifies nothing.
  if (hash(m.file) === originalHash) {
    console.error('  *** THE MUTATION DID NOT CHANGE ANY BYTES - HARNESS BUG, aborting ***');
    process.exit(2);
  }
  // Re-read from disk and confirm the replacement is really there.
  const onDisk = fs.readFileSync(m.file, 'utf8');
  if (onDisk === original || !onDisk.includes(m.to)) {
    console.error('  *** THE MUTATION DID NOT LAND - HARNESS BUG, aborting ***');
    process.exit(2);
  }

  const result = summarise(runSuite());
  console.log(`  pass: ${result.pass}  fail: ${result.fail}`);
  if (result.fail === 0) {
    console.log('  *** VACUOUS - the suite stayed GREEN. This mutation is NOT covered. ***');
    vacuous.push(m.label);
  } else {
    console.log('  covered. Failing tests:');
    for (const f of result.failing) console.log(`    - ${f}`);
  }
  restore();
}

console.log('');
console.log('=== RESTORED - re-checking the baseline ===');
restore();
const final = summarise(runSuite());
console.log(`  pass: ${final.pass}  fail: ${final.fail}`);

console.log('');
if (vacuous.length) {
  console.log(`*** ${vacuous.length} VACUOUS MUTATION(S) - the suite does not cover: ***`);
  for (const v of vacuous) console.log(`  - ${v}`);
  process.exit(1);
}
console.log('*** every mutation was covered. ***');
