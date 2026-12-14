// test/unit/scripts/adr-collision-ablation.test.js
//
// The anti-vacuity harness for the ADR-number uniqueness gate:
// scripts/adr-collision-ablation.js, exercised against the rule-(f)
// instrument it exists to prove (scripts/adr-collision-report.js over
// scripts/adr-number-census.js).
//
// WHY THIS FILE IS HERE
//   The harness shipped on the unmerged branch
//   fix/adr-number-uniqueness-gate-t_76448ad3 (7a84f063) while its
//   instrument landed on main via 1181c580: the proof was not durable
//   and nothing executed it. A check nobody executes is a decoration —
//   it stays green on the day the gate silently stops reading the
//   branch population. This wrapper puts the harness in the shipped
//   root suite, which `npm test` (`node --test 'test/unit/**/*.test.js'`)
//   runs — the same placement PR #35 used for
//   test/unit/scripts/adr-reservation-registry.test.js.
//
// WHAT IT ASSERTS
//   The harness exits RC=0 and prints "16/16 ablation assertions held.",
//   including the three S2 lines — the load-bearing state: a collision
//   that exists only across branches, with a clean working tree, still
//   fails rule (f). If rule (f) ever degrades into a working-tree-only
//   check (rule (a) again), S2 goes red here and this test fails.
//
//   The harness itself is the negative control: it asserts the verdict
//   MOVES in S0/S1/S2 and is quiet on a collision-free population in
//   S3/S3b. Re-running that ablation inside this wrapper would double
//   the cost to prove what the harness already proves.
//
// RUNTIME
//   On a quiet host the harness takes seconds. On this shared host it
//   measured ~109s wall for ~2s of CPU (load average ~95; every git
//   spawn is queue-bound) — the same shape as
//   adr-reservation-registry.test.js (94s here). The generous timeout
//   keeps a loaded host from flaking the suite red; it bounds a hung
//   harness, it does not budget a slow one.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '../../../');
const HARNESS = path.join(REPO, 'scripts', 'adr-collision-ablation.js');

test('ADR-collision ablation harness: 16/16, verdict moves, S2 branch-only collision still fails rule (f)', { timeout: 600_000 }, () => {
  const r = spawnSync('node', [HARNESS], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  assert.equal(r.error, undefined, `harness did not spawn: ${r.error && r.error.message}`);
  assert.equal(r.status, 0, `harness RC=${r.status} (expected 0)\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /16\/16 ablation assertions held\./);
  assert.match(r.stdout, /PASS\s+S2 rule \(f\) STILL FAILS — it reads the branch population/);
  assert.match(r.stdout, /PASS\s+S2 the failing number names the injected document/);
  assert.match(r.stdout, /PASS\s+S2 rc is 1 \(dirty\)/);
});
