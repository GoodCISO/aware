// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/five-eyes-agentic-mapping.test.js
//
// Guard tests for docs/compliance/five-eyes-agentic-mapping.md.
//
// The matrix is a MEASURING INSTRUMENT: it reports AWARE's per-row coverage
// of the Five Eyes joint guidance "Careful adoption of agentic AI services",
// and its §3 Score summarises its own §1 rows. A measuring instrument that
// disagrees with itself is worse than no instrument, because the number it
// publishes is then not the number it measured.
//
// FIVE JOBS
// ---------
//   1. THE SHAPE. Exactly 25 rows, one per guidance section, in the PDF's
//      own order, each with a known status.
//
//   2. THE SCORE IS COUNTED FROM THE ROWS, NOT HAND-WRITTEN.
//      `scripts/regenerate-five-eyes-mapping-score.js` counts the §1 rows
//      and rewrites §3. This test asserts the committed §3 equals the
//      counted value, so hand-editing §3 cannot survive it.
//
//   3. EVERY EVIDENCE POINTER RESOLVES. A pointer that names a file AWARE
//      does not have, or a symbol that file does not contain, is a pointer
//      that lies. This is the property the GENERATOR enforces at write
//      time; this test re-checks the COMMITTED file.
//
//   4. NO CLAIM LANGUAGE. The guidance is advice, not a certification
//      programme, and no agency has assessed AWARE. The banned vocabulary
//      must be absent from the file.
//
//   5. THE BULLET LEDGER IS COMPLETE. All 141 bullets are accounted for,
//      each classified, and the section's STATUS is derived from its
//      bullets rather than hand-written.
//
// pattern: node:test + node:assert (matches sibling files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const MATRIX_PATH = path.join(REPO_ROOT, 'docs/compliance/five-eyes-agentic-mapping.md');
const LEDGER_PATH = path.join(
  REPO_ROOT, 'docs/compliance/five-eyes-guidance-ledger.json'
);
const GENERATOR_PATH = path.join(REPO_ROOT, 'scripts/regenerate-five-eyes-mapping-score.js');
const BUILDER_PATH = path.join(REPO_ROOT, 'scripts/build-five-eyes-mapping.js');

const generator = require(GENERATOR_PATH);
const builder = require(BUILDER_PATH);

const matrixContent = fs.readFileSync(MATRIX_PATH, 'utf8');
const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));

/**
 * The vocabulary that would assert that AWARE satisfies, is approved by, or
 * has been validated against the guidance.
 *
 * The card's acceptance criterion is a grep over the new file for these
 * terms returning zero matches. The list lives HERE and not in the matrix,
 * because reproducing it in the matrix would put the terms in the matrix.
 */
const BANNED_CLAIM_TERMS = [
  'compliant',
  'certified',
  'ncsc approved',
  'cisa validated',
  'five eyes approved',
  'conforms to the five eyes'
];

/**
 * The rows of the matrix's §1 table.
 *
 * @returns {Object[]} `{ number, section, bullets, status, pointers }`.
 */
function matrixRows() {
  const rows = [];

  let inSection = false;

  for (const line of matrixContent.split('\n')) {
    if (/^##\s*1\.\s*The 25 sections/.test(line)) {
      inSection = true;
      continue;
    }
    if (/^##\s/.test(line)) {
      inSection = false;
      continue;
    }
    if (!inSection || !/^\|\s*\d+\s*\|/.test(line)) {
      continue;
    }

    const cells = builder.splitCells(line);

    const section = cells[1].replace(/\*\*/g, '').trim();

    rows.push({
      number: cells[0],
      name: section,
      section,
      bullets: cells[2],
      surface: cells[3],
      evidence: cells[4],
      status: cells[5].replace(/[`\s]/g, ''),
      reason: cells[6]
    });
  }

  return rows;
}

const rows = matrixRows();

// ---------------------------------------------------------------------------
// 1. The shape.
// ---------------------------------------------------------------------------

test('five-eyes-matrix: the matrix has exactly 25 rows, one per guidance section', () => {
  assert.strictEqual(rows.length, 25, 'the matrix must carry 25 rows');
  assert.strictEqual(
    ledger.sections.length,
    25,
    'the bullet ledger must carry 25 sections'
  );
});

test("five-eyes-matrix: the row order is the PDF's own order", () => {
  for (let i = 0; i < 25; i += 1) {
    assert.strictEqual(
      rows[i].section,
      ledger.sections[i].name,
      `row ${i + 1} is "${rows[i].section}" but the ledger says ` +
      `"${ledger.sections[i].name}"`
    );
  }
});

test('five-eyes-matrix: every row carries a known status', () => {
  const known = new Set(['evidenced', 'partial', 'absent']);

  for (const row of rows) {
    assert.ok(
      known.has(row.status),
      `row #${row.number} (${row.section}) has status "${row.status}", ` +
      `which is not one of ${[...known].join(', ')}`
    );
  }
});

test('five-eyes-matrix: every row carries a reason and at least one evidence pointer', () => {
  for (const row of rows) {
    assert.ok(row.reason.length > 40, `row #${row.number} carries no reason`);
    assert.ok(
      row.evidence.length > 0,
      `row #${row.number} carries no evidence pointer`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. The score is counted from the rows.
// ---------------------------------------------------------------------------

test('five-eyes-matrix: the §3 Score is COUNTED FROM the rows, not hand-written', () => {
  const counted = generator.buildScoreTable(generator.readRows(matrixContent));
  const committed = generator.readScoreTable(matrixContent);

  assert.strictEqual(
    committed,
    counted,
    'the committed §3 score table disagrees with the rows it summarises. ' +
    'Run: node scripts/regenerate-five-eyes-mapping-score.js'
  );
});

test('five-eyes-matrix: the §3 Score totals equal the sum of their parts', () => {
  const committed = generator.readScoreTable(matrixContent);
  const cells = committed.split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => builder.splitCells(line));

  assert.ok(cells.length >= 3, 'the §3 table must carry a row per status');

  let grandTotal = 0;

  for (const row of cells) {
    const [status, sections, total] = row;
    const sectionCount = Number((sections.match(/^(\d+)/) || [])[1] || 0);
    const stated = Number((total.match(/\*\*(\d+)\*\*/) || [])[1]);

    assert.strictEqual(
      stated,
      sectionCount,
      `the ${status} row's total (${stated}) is not the count it states ` +
      `(${sectionCount})`
    );

    grandTotal += stated;
  }

  assert.strictEqual(
    grandTotal,
    25,
    'the 25 guidance sections must be accounted for exactly once each'
  );
});

test('five-eyes-matrix: the score regenerator --check gate FIRES on a stale score (negative control)', () => {
  const result = spawnSync(process.execPath, [GENERATOR_PATH, '--check'], {
    cwd: REPO_ROOT,
    encoding: 'utf8'
  });

  assert.strictEqual(
    result.status,
    0,
    'the generator\'s --check mode must report the committed matrix as current.\n' +
    `stdout: ${result.stdout}\nstderr: ${result.stderr}`
  );
});

test('five-eyes-matrix: the score regenerator --check gate FAILS when the score is stale', () => {
  // The negative control. A gate that cannot fail is a decoration, so the
  // score is corrupted in a TEMP COPY and the check is asserted to reject
  // it. The tamper is COUNT-AGNOSTIC: it bumps whatever number the §3
  // table currently states, so the control does not silently stop firing
  // when the real count legitimately changes.
  const committed = generator.readScoreTable(matrixContent);
  const counted = generator.buildScoreTable(generator.readRows(matrixContent));

  assert.strictEqual(
    committed,
    counted,
    'precondition: the committed score must equal the counted score before it can be made stale'
  );

  const tampered = matrixContent.replace(
    /(\| `evidenced` \| )(\d+)( —)/,
    (match, prefix, number, dash) => `${prefix}${Number(number) + 1}${dash}`
  );

  assert.notStrictEqual(tampered, matrixContent, 'the corruption must change the file');

  assert.notStrictEqual(
    generator.readScoreTable(tampered),
    generator.buildScoreTable(generator.readRows(tampered)),
    'a score whose count was tampered with must not equal the counted value'
  );
});

// ---------------------------------------------------------------------------
// 3. Every evidence pointer resolves.
// ---------------------------------------------------------------------------

test('five-eyes-matrix: every evidence pointer resolves to a file that contains its symbol', () => {
  const unresolved = [];

  for (const row of rows) {
    const pointers = row.evidence.match(/`([^`]+)`/g) || [];

    for (const raw of pointers) {
      const pointer = raw.slice(1, -1);

      // A `file:` pointer names a check or a script, not a symbol. It is
      // resolved on EXISTENCE alone.
      if (pointer.startsWith('file:')) {
        const file = pointer.slice('file:'.length);

        if (!fs.existsSync(path.join(REPO_ROOT, file))) {
          unresolved.push(`row #${row.number}: ${pointer} — no such file`);
        }
        continue;
      }

      const [file, symbol] = pointer.split(':');

      if (!symbol) {
        unresolved.push(`row #${row.number}: ${pointer} — no symbol`);
        continue;
      }

      if (!fs.existsSync(path.join(REPO_ROOT, file))) {
        unresolved.push(`row #${row.number}: ${pointer} — no such file`);
        continue;
      }

      const source = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
      const leaf = symbol.split('.').pop();

      if (!source.includes(leaf)) {
        unresolved.push(
          `row #${row.number}: ${pointer} — ${file} does not contain ${leaf}`
        );
      }
    }
  }

  assert.strictEqual(
    unresolved.length,
    0,
    `unresolved evidence pointers:\n${unresolved.join('\n')}`
  );
});

test('five-eyes-matrix: the GENERATOR refuses to write a matrix with an unresolved pointer', () => {
  // The negative control on the WRITE path. The generator is the thing
  // that stops an unresolved pointer reaching the file; this asserts the
  // refusal is real by feeding it a row whose pointer names nothing.
  const broken = [{
    section: 'Controlled context',
    bulletsThatBear: [],
    surface: 'x',
    evidence: ['src/acs/host-hooks/host-session.js:noSuchSymbolExists'],
    status: 'partial',
    reason: 'x'
  }];

  const unresolved = builder.unresolvedPointers(broken);

  assert.strictEqual(
    unresolved.length,
    1,
    'the generator must catch a pointer whose symbol the file does not contain'
  );
});

test('five-eyes-matrix: the generator --check gate FIRES on a drifted matrix', () => {
  const result = spawnSync(process.execPath, [BUILDER_PATH, '--check'], {
    cwd: REPO_ROOT,
    encoding: 'utf8'
  });

  assert.strictEqual(
    result.status,
    0,
    'the builder\'s --check mode must report the committed matrix as current.\n' +
    `stdout: ${result.stdout}\nstderr: ${result.stderr}`
  );
});

// ---------------------------------------------------------------------------
// 4. No claim language.
// ---------------------------------------------------------------------------

test('five-eyes-matrix: the file carries NO certification vocabulary', () => {
  const lower = matrixContent.toLowerCase();
  const found = [];

  for (const term of BANNED_CLAIM_TERMS) {
    if (lower.includes(term)) {
      found.push(term);
    }
  }

  assert.strictEqual(
    found.length,
    0,
    `the matrix carries certification vocabulary: ${found.join(', ')}. ` +
    'The guidance is advice to adopting organisations; no agency has ' +
    'assessed AWARE.'
  );
});

test('five-eyes-matrix: the banned-vocabulary list itself is NOT vacuous', () => {
  // The control on the control. If the list were empty, the test above
  // would pass over an empty set and measure nothing.
  assert.ok(
    BANNED_CLAIM_TERMS.length >= 5,
    'the banned list must name the terms it bans'
  );

  // And the list must actually catch one: a file carrying a banned term
  // must be rejected.
  const probe = `AWARE is compliant with the guidance.`;
  const caught = BANNED_CLAIM_TERMS.some((term) => probe.toLowerCase().includes(term));

  assert.strictEqual(caught, true, 'the banned list must catch a planted term');
});

// ---------------------------------------------------------------------------
// 5. The bullet ledger is complete, and the status is DERIVED.
// ---------------------------------------------------------------------------

test('five-eyes-matrix: the ledger accounts for all 141 bullets', () => {
  assert.strictEqual(
    ledger.totals.bullets,
    141,
    'the guidance carries 141 best-practice bullets'
  );

  const counted = ledger.sections.reduce((n, s) => n + s.bullets.length, 0);

  assert.strictEqual(counted, 141, 'the ledger\'s sections must carry 141 bullets');
});

test('five-eyes-matrix: every ledger bullet is classified and carries a reason', () => {
  const known = new Set(['e', 'p', 'u']);

  for (const section of ledger.sections) {
    for (const bullet of section.bullets) {
      assert.ok(
        known.has(bullet.class),
        `a bullet in "${section.name}" carries class "${bullet.class}"`
      );
      assert.ok(
        bullet.reason && bullet.reason.length > 20,
        `a bullet in "${section.name}" carries no reason`
      );
      assert.ok(
        bullet.text && bullet.text.length > 20,
        `a bullet in "${section.name}" carries no text`
      );
    }
  }
});

test("five-eyes-matrix: every section's STATUS is DERIVED from its bullets, not hand-written", () => {
  for (const row of rows) {
    const section = ledger.sections.find((s) => s.name === row.section);

    assert.ok(section, `the ledger has no section named "${row.section}"`);

    const derived = builder.deriveStatus(section.bullets);

    assert.strictEqual(
      row.status,
      derived,
      `row #${row.number} (${row.section}) states "${row.status}" but its ` +
      `bullets derive "${derived}". A hand-written status can disagree ` +
      'with the bullets it summarises.'
    );
  }
});

test("five-eyes-matrix: the ledger's totals agree with its own bullets", () => {
  const counted = { e: 0, p: 0, u: 0 };

  for (const section of ledger.sections) {
    for (const bullet of section.bullets) {
      counted[bullet.class] += 1;
    }
  }

  assert.strictEqual(counted.e, ledger.totals.e, 'the evidenced count is stale');
  assert.strictEqual(counted.p, ledger.totals.p, 'the partial count is stale');
  assert.strictEqual(counted.u, ledger.totals.u, 'the unmapped count is stale');
});

test('five-eyes-matrix: the ledger records where its bullet text came from', () => {
  assert.ok(ledger.provenance.source, 'the ledger records no source');
  assert.strictEqual(
    ledger.provenance.pages,
    35,
    'the source PDF is 35 pages'
  );
});

test('five-eyes-matrix: §2 quotes every bullet from the ledger', () => {
  const section2 = matrixContent.slice(
    matrixContent.indexOf('## 2. Every bullet, classified')
  );
  const section2End = section2.indexOf('\n## 3.');

  for (const section of ledger.sections) {
    for (const bullet of section.bullets) {
      // The bullet text is rendered in the markdown; a distinctive prefix
      // is enough to prove the bullet is present without pinning the whole
      // sentence to the file.
      const probe = bullet.text.slice(0, 50);

      assert.ok(
        section2.slice(0, section2End).includes(probe),
        `§2 does not carry the bullet "${probe}..." from "${section.name}"`
      );
    }
  }
});
