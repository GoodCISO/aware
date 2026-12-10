/**
 * ADR-089 §D9.5 — the completeness checker, run as a test.
 *
 * The checker script (scripts/check-adr-089-d9-completeness.js) is the
 * receipt for §D9.5's ten properties. This test runs it and fails the
 * suite when a property breaks.
 *
 * P8 is a KNOWN, ACCEPTED failure until the catalogue card re-words the
 * six gap-row `regulatoryContext` strings (ADR-089 §D9.5, "Out of scope"
 * item 5). It is asserted as "still failing, for the stated reason" rather
 * than skipped — a skipped property is a property nobody is looking at.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../..');
const CHECKER = path.join(ROOT, 'scripts/check-adr-089-d9-completeness.js');

function runChecker() {
  const stdout = execFileSync('node', [CHECKER], { cwd: ROOT, encoding: 'utf8' });
  return stdout;
}

test('ADR-089 §D9.5 — every completeness property except P8 holds', () => {
  const out = runChecker();
  const failing = [...out.matchAll(/^FAIL  (P\d+)/gm)].map(m => m[1]);

  // P8 is the known catalogue-card gap. Any OTHER failure is a real
  // regression and must fail this test.
  assert.deepStrictEqual(
    failing.filter(p => p !== 'P8'),
    [],
    `unexpected property failures:\n${out}`
  );
});

test('ADR-089 §D9.5 — P8 is STILL failing, and for the stated reason', () => {
  const out = runChecker();
  const p8 = out.split('\n').find(l => l.startsWith('FAIL  P8'));
  assert.ok(p8, 'P8 should still be failing — the catalogue has not been re-worded yet');
  assert.ok(
    /6 offenders/.test(out),
    'P8 should still report exactly 6 offending gap rows; a different count means the catalogue changed'
  );
});

test('ADR-089 §D9.5 — the checker measures a POPULATION, not a subset', () => {
  // A property that compares 0 rows and reports "0 disagreements" is
  // indistinguishable from a property that compares nothing. The checker
  // must REPORT the number of rows it compared, and the numbers must be
  // non-trivial.
  const out = runChecker();
  assert.ok(
    /28 disposition rows compared/.test(out),
    `P9 must report the rows it compared:\n${out}`
  );
  assert.ok(
    /15 controls at >=5 tokens, 5 anti-pattern/.test(out),
    `P10 must report the drift population it measured:\n${out}`
  );
  assert.ok(
    /11 controls with a rule, 20 without/.test(out),
    `P1 must report both sides of the comparison:\n${out}`
  );
});

test('ADR-089 §D9.5 — the checker exits non-zero only on an UNEXPECTED failure', () => {
  // Exit code contract: 0 while the only failure is the known P8.
  let code = 0;
  try {
    execFileSync('node', [CHECKER], { cwd: ROOT, encoding: 'utf8' });
  } catch (e) {
    code = e.status;
  }
  assert.strictEqual(code, 0, 'the checker must exit 0 while P8 is the only failure');
});

// ---------------------------------------------------------------------------
// The negative-control script is a GATE, not a log (card `t_1fc71c6e`)
// ---------------------------------------------------------------------------

test('the P11 negative-control script is a gate: it exits 0 only when every assertion passes', () => {
  const NC = path.join(ROOT, 'scripts/negative-control-p11.sh');
  let code = 0;
  let stdout = '';
  try {
    stdout = execFileSync('bash', [NC], { cwd: ROOT, encoding: 'utf8' });
  } catch (e) {
    code = e.status;
    stdout = (e.stdout || '') + (e.stderr || '');
  }
  assert.strictEqual(code, 0,
    `the negative-control script must exit 0 on a clean tree:\n${stdout}`);
  assert.ok(
    /negative controls: (\d+) passed, 0 failed/.test(stdout),
    `the script must report its assertion tally with zero failures:\n${stdout}`
  );
});

test('the P11 negative-control script exits NON-ZERO when an assertion fails', () => {
  // The defect on card `t_1fc71c6e`: the script printed "3 passed, 3
  // failed" and exited 0. A script that reports failures and exits 0 is a
  // log. To prove the gate, the checker is broken on purpose and the
  // script must notice.
  const CHECKER_BAK = path.join(ROOT, 'scripts/.check-adr-089-d9-completeness.js.bak');
  const CHECKER = path.join(ROOT, 'scripts/check-adr-089-d9-completeness.js');
  const original = fs.readFileSync(CHECKER, 'utf8');
  fs.writeFileSync(CHECKER_BAK, original);
  try {
    // Break P11 so it ALWAYS fails. The NC script asserts "P11 alone goes
    // red" and "restored - green"; a permanently-red P11 makes the
    // restore assertion fail, which is exactly the condition the script
    // must exit non-zero on.
    fs.writeFileSync(CHECKER, original.replace(
      "check('P11', 'every rule-bearing control carries a reachability receipt, and a zero count is explained',\n    bad.length === 0 && checked === withRule.size",
      "check('P11', 'every rule-bearing control carries a reachability receipt, and a zero count is explained',\n    false && bad.length === 0 && checked === withRule.size"
    ));
    let code = 0;
    try {
      execFileSync('bash', [path.join(ROOT, 'scripts/negative-control-p11.sh')],
        { cwd: ROOT, encoding: 'utf8' });
    } catch (e) {
      code = e.status;
    }
    assert.notStrictEqual(code, 0,
      'the negative-control script must exit non-zero when an assertion fails');
  } finally {
    fs.writeFileSync(CHECKER, original);
    fs.unlinkSync(CHECKER_BAK);
  }
});
