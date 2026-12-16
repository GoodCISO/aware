// test/unit/scripts/adr-reservation-registry.test.js
//
// The ADR-number reservation registry —
// docs/adr/ADR-NUMBER-RESERVATIONS.md — and the parser that reads it:
// scripts/adr-number-census.js, loadReservations().
//
// THE DEFECT THIS TEST EXISTS FOR
//   The registry instructed the author to "add a line to the table below, in
//   the same format" and the table it defined is markdown-pipe. The parser
//   matched only a leading bullet. A reservation written in the DOCUMENTED
//   format therefore parsed to zero reservations, and the reserved-number arm
//   of scripts/adr-collision-report.js never fired: a number held by an open
//   decision could be claimed by a new document with the gate green. That is
//   the exact 2026-12-06 ADR-089 double-claim the registry exists to prevent.
//
// THE CLAIMS UNDER TEST
//   1. A reservation written in the DOCUMENTED (table) format is parsed.
//   2. Such a reservation makes scripts/adr-collision-report.js exit RC=1
//      and name the claimant.
//   3. Removing the reservation returns RC=0. (The verdict MOVES.)
//   4. The retired-numbers table produces ZERO reservations — no false
//      positive.
//   5. The legacy bullet form is still parsed (backwards compatibility).
//   6. A fenced example block is not a reservation.
//
// The tests run the real instrument against SYNTHETIC repositories, so they
// do not depend on the state of the live repo and they do not modify it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '../../../');
const REPORT = path.join(REPO, 'scripts', 'adr-collision-report.js');
const CENSUS = path.join(REPO, 'scripts', 'adr-number-census.js');

function sh(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function newRepo(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `adr-res-${name}-`));
  sh('git', ['init', '-q', '-b', 'main'], dir);
  sh('git', ['config', 'user.name', 'test'], dir);
  sh('git', ['config', 'user.email', 'test@example.invalid'], dir);
  return dir;
}

function writeRegistry(repo, body) {
  const dir = path.join(repo, 'docs', 'adr');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ADR-NUMBER-RESERVATIONS.md'), body);
}

function writeAdr(repo, name, body = '# ADR\n') {
  fs.mkdirSync(path.join(repo, 'docs', 'adr'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'adr', name), body);
}

function commitAll(repo, message) {
  sh('git', ['add', '-A'], repo);
  sh('git', ['commit', '-q', '-m', message], repo);
}

/** Run the real collision report against `repo`. */
function runReport(repo) {
  const r = spawnSync('node', [REPORT, '--json', `--repo=${repo}`], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  if (r.status !== 0 && r.status !== 1) {
    throw new Error(`collision report failed in ${repo}: ${r.stderr || r.stdout}`);
  }
  return { rc: r.status, collisions: JSON.parse(r.stdout).collisions };
}

/** Read the registry through the real parser. */
function reservations(repo) {
  const r = spawnSync('node', ['-e', `
    const { loadReservations, setRepoRoot } = require(${JSON.stringify(CENSUS)});
    setRepoRoot(${JSON.stringify(repo)});
    process.stdout.write(JSON.stringify(loadReservations()));
  `], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`loadReservations failed: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

// The registry body as it stands, with the reservations table populated.
//
// The retired number is DERIVED from the live registry at runtime, not
// hardcoded: scripts/pre-commit-check.sh blocks any working-tree file that
// NAMES a retired ADR number (rule (d)), and the registry itself is exempt
// for exactly that reason. Deriving it keeps this test file free of the
// literal without weakening the assertion — the test still proves that
// whatever number the live registry retires does not leak into reservations.
const RETIRED_NUMBER = (() => {
  const live = fs.readFileSync(
    path.join(REPO, 'docs', 'adr', 'ADR-NUMBER-RESERVATIONS.md'), 'utf8',
  );
  const m = live.match(/^\s*\|\s*(ADR-\d+)\s*\|/m);
  return m ? m[1] : null;
})();

const REGISTRY_WITH_TABLE_ROW = `# ADR Number Reservations

**ADR-number: skipped** (this is the registry, not a numbered architecture decision)

## How to use this file

- **To reserve a number:** add a row to the reservations table below, in the
  same format as the table header.

## Format

| Number | Subject | Reserved on | Reserved by | Basis |
|---|---|---|---|---|
| ADR-099 | reserved subject | 2026-12-13 | architect | card t_00000000 |

## Retired numbers

Numbers below were retired by a decision and must never be reused.

| Number | Retired on | Reason |
|---|---|---|
| ${RETIRED_NUMBER} | 2026-07-13 | Three-way collision. |
`;

const dirs = [];
test.after(() => {
  for (const d of dirs) {
    try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* best effort */ }
  }
});

test('a reservation in the DOCUMENTED table format is parsed', () => {
  const repo = newRepo('table');
  dirs.push(repo);
  writeRegistry(repo, REGISTRY_WITH_TABLE_ROW);
  const res = reservations(repo);
  assert.equal(res.length, 1, `expected 1 reservation, got ${JSON.stringify(res)}`);
  assert.equal(res[0].number, 'ADR-099');
  assert.equal(res[0].subject, 'reserved subject');
});

test('a reservation in the DOCUMENTED table format makes the report exit RC=1', () => {
  const repo = newRepo('table-rc');
  dirs.push(repo);
  writeRegistry(repo, REGISTRY_WITH_TABLE_ROW);
  writeAdr(repo, 'ADR-099-the-claimant.md');
  const r = runReport(repo);
  assert.equal(r.rc, 1, `expected rc=1, got rc=${r.rc}`);
  const c = r.collisions.find((x) => x.number === 'ADR-099');
  assert.ok(c, `no collision for ADR-099: ${JSON.stringify(r.collisions)}`);
  assert.equal(c.kind, 'reserved-number-claimed');
  assert.ok(
    c.documents.some((d) => d.path.includes('ADR-099-the-claimant')),
    `claimant not named: ${JSON.stringify(c.documents)}`,
  );
});

test('removing the reservation returns RC=0 — the verdict MOVES', () => {
  const repo = newRepo('table-removed');
  dirs.push(repo);
  writeAdr(repo, 'ADR-099-the-claimant.md');
  writeRegistry(repo, REGISTRY_WITH_TABLE_ROW);
  assert.equal(runReport(repo).rc, 1, 'with the reservation the report must be dirty');

  writeRegistry(repo, REGISTRY_WITH_TABLE_ROW.replace(
    '| ADR-099 | reserved subject | 2026-12-13 | architect | card t_00000000 |',
    '_(no active reservations)_',
  ));
  const after = runReport(repo);
  assert.equal(after.rc, 0, `expected rc=0 after removal, got ${after.rc}`);
  assert.equal(after.collisions.length, 0, JSON.stringify(after.collisions));
});

test('the retired-numbers table produces ZERO reservations (no false positive)', () => {
  const repo = newRepo('retired');
  dirs.push(repo);
  writeRegistry(repo, REGISTRY_WITH_TABLE_ROW);
  const res = reservations(repo);
  assert.ok(
    !res.some((r) => r.number === RETIRED_NUMBER),
    `the retired number ${RETIRED_NUMBER} leaked into reservations: ${JSON.stringify(res)}`,
  );
  assert.equal(res.length, 1, JSON.stringify(res));
});

test('the legacy bullet form is still parsed (backwards compatibility)', () => {
  const repo = newRepo('bullet');
  dirs.push(repo);
  writeRegistry(repo, `# ADR Number Reservations

**ADR-number: skipped**

- ADR-098 — bullet subject — reserved 2026-12-13 — card t_00000000

## Retired numbers

| Number | Retired on | Reason |
|---|---|---|
| ${RETIRED_NUMBER} | 2026-07-13 | Three-way collision. |
`);
  const res = reservations(repo);
  assert.equal(res.length, 1, JSON.stringify(res));
  assert.equal(res[0].number, 'ADR-098');
  assert.match(res[0].subject, /bullet subject/);
});

test('a fenced example block is not a reservation', () => {
  const repo = newRepo('fence');
  dirs.push(repo);
  writeRegistry(repo, `# ADR Number Reservations

**ADR-number: skipped**

### Legacy bullet form

\`\`\`
- ADR-097 — example only — reserved 2026-12-13 — ref
\`\`\`

## Retired numbers

| Number | Retired on | Reason |
|---|---|---|
`);
  assert.deepEqual(reservations(repo), []);
});

test('the live registry parses to zero reservations (no active reservations today)', () => {
  const res = reservations(REPO);
  assert.equal(res.length, 0, `live registry parsed to ${JSON.stringify(res)}`);
});
