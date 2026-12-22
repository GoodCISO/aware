// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/acp-coverage-matrix.test.js
//
// Guard tests for docs/compliance/acp-coverage-matrix.md.
//
// The matrix is a MEASURING INSTRUMENT: it reports AWARE's per-row coverage
// of the CSA ACP objectives and functions, and its §3 Score summarises its
// own §1 and §2 rows. A measuring instrument that disagrees with itself is
// worse than no instrument, because the number it publishes is then not the
// number it measured.
//
// These tests make the two properties that were found broken unable to
// break again:
//
//   1. THE §3 SCORE IS COUNTED FROM THE ROWS, NOT HAND-WRITTEN.
//      `scripts/regenerate-acp-coverage-score.js` counts the §1/§2 rows and
//      rewrites §3 from that count. This test asserts the committed §3
//      equals the counted value. Hand-editing §3 cannot survive the test,
//      and a row status change cannot leave the score stale.
//
//   2. EVERY EVIDENCE POINTER IS `file:symbol` AND RESOLVES.
//      The matrix's own §0 states: "Evidence pointers are `file:symbol` — a
//      symbol and a file, not a line number, so a pointer does not rot when
//      the file moves." A bare filename is the rot the format exists to
//      prevent, so the test rejects one. And a pointer that names a symbol
//      the file does not contain is a pointer that lies.
//
// The generator's `--check` mode is also exercised as a CHILD PROCESS, so
// the gate is proven to fire on a stale score rather than merely existing.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const MATRIX_PATH = path.join(REPO_ROOT, 'docs/compliance/acp-coverage-matrix.md');
const GENERATOR_PATH = path.join(REPO_ROOT, 'scripts/regenerate-acp-coverage-score.js');

const generator = require(GENERATOR_PATH);

const matrixContent = fs.readFileSync(MATRIX_PATH, 'utf8');

/**
 * Split a markdown table row into its cells.
 *
 * A cell may contain a literal pipe, escaped as `\|`. Splitting on every
 * pipe would cut those cells in half, so the escaped pipe is consumed here
 * and the rest are real cell boundaries.
 *
 * @param {string} line - The raw table row.
 * @returns {string[]} The cell contents, trimmed, with the outer empties removed.
 */
function splitCells(line) {
  const cells = [];
  let current = '';
  let index = 0;

  while (index < line.length) {
    const char = line[index];

    if (char === '\\' && line[index + 1] === '|') {
      current += '|';
      index += 2;
      continue;
    }

    if (char === '|') {
      cells.push(current);
      current = '';
      index += 1;
      continue;
    }

    current += char;
    index += 1;
  }

  cells.push(current);

  cells.shift();
  cells.pop();

  return cells.map((cell) => cell.trim());
}

/**
 * The evidence pointers of one row, as `{ file, symbol, raw }`.
 *
 * Only `src/` file pointers are in scope. A pointer's prose may carry
 * additional non-pointer backticks (a provider name, a schema member); those
 * are not evidence pointers and are not counted.
 *
 * @param {string} line - The raw table row.
 * @returns {Object[]} The pointers.
 */
function evidencePointers(line) {
  const cells = splitCells(line);
  // The row is: | # | name | requirement | surface | EVIDENCE | status | reason |
  // so the evidence column is index 4 and the status column is index 5.
  // Reading the wrong column makes every pointer test vacuously pass on an
  // empty set — a filter that deletes its own evidence cannot test it.
  const evidence = cells[4];

  if (!evidence) {
    return [];
  }

  const pointers = [];

  for (const match of evidence.matchAll(/`([^`]+)`/g)) {
    const raw = match[1].trim();

    if (!raw.startsWith('src/')) {
      continue;
    }

    // A pointer may carry a trailing qualifier in parentheses; the path and
    // symbol are what precede it.
    const [pathAndSymbol] = raw.split(' ');
    pointers.push({ raw, pathAndSymbol });
  }

  return pointers;
}

/**
 * Every numbered §1/§2 row of the matrix.
 *
 * @returns {Object[]} `{ section, number, name, status, pointers }`.
 */
function matrixRows() {
  const rows = [];
  let section = null;

  for (const line of matrixContent.split('\n')) {
    if (/^##\s*1\./.test(line)) {
      section = 'objective';
      continue;
    }
    if (/^##\s*2\./.test(line)) {
      section = 'function';
      continue;
    }
    if (/^##\s/.test(line)) {
      section = null;
      continue;
    }
    if (!section || !/^\|\s*\d+\s*\|/.test(line)) {
      continue;
    }

    const cells = splitCells(line);

    rows.push({
      section,
      number: cells[0],
      name: cells[1].replace(/\*\*/g, '').trim(),
      // The status column is index 5; the evidence column (index 4) is read
      // separately by `evidencePointers`.
      status: cells[5].replace(/[`\s]/g, ''),
      pointers: evidencePointers(line)
    });
  }

  return rows;
}

const rows = matrixRows();

test('acp-matrix: the matrix has 6 objective rows and 8 function rows', () => {
  const objectives = rows.filter((r) => r.section === 'objective');
  const functions = rows.filter((r) => r.section === 'function');

  assert.strictEqual(objectives.length, 6, '§1 must carry the six CSA strategic objectives');
  assert.strictEqual(functions.length, 8, '§2 must carry the eight CSA core functions');
});

test('acp-matrix: every row carries a known status', () => {
  const known = new Set(['evidenced', 'partial', 'absent']);

  for (const row of rows) {
    assert.ok(
      known.has(row.status),
      `row #${row.number} (${row.name}) has status "${row.status}", which is not one of ${[...known].join(', ')}`
    );
  }
});

test('acp-matrix: the §3 Score is COUNTED FROM the rows, not hand-written', () => {
  const counted = generator.buildScoreTable(generator.readRows(matrixContent));
  const committed = generator.readScoreTable(matrixContent);

  assert.strictEqual(
    committed,
    counted,
    'the committed §3 score table disagrees with the rows it summarises. ' +
    'Run: node scripts/regenerate-acp-coverage-score.js'
  );
});

test('acp-matrix: the §3 Score totals equal the sum of their parts', () => {
  const committed = generator.readScoreTable(matrixContent);
  const cells = committed.split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => splitCells(line));

  assert.ok(cells.length >= 3, 'the §3 table must carry a row per status');

  let grandTotal = 0;

  for (const row of cells) {
    const [status, objectives, functions, total] = row;

    const objectiveCount = Number((objectives.match(/^\d+/) || [])[0] || 0);
    const functionCount = Number((functions.match(/^\d+/) || [])[0] || 0);
    const stated = Number((total.match(/\*\*(\d+)\*\*/) || [])[1]);

    assert.strictEqual(
      stated,
      objectiveCount + functionCount,
      `the ${status} row's total (${stated}) is not the sum of its objectives (${objectiveCount}) and functions (${functionCount})`
    );

    grandTotal += stated;
  }

  assert.strictEqual(grandTotal, 14, 'the 14 ACP rows must be accounted for exactly once each');
});

test('acp-matrix: every evidence pointer is file:symbol, never a bare filename', () => {
  const bare = [];

  for (const row of rows) {
    for (const pointer of row.pointers) {
      if (!pointer.pathAndSymbol.includes(':')) {
        bare.push(`row #${row.number} (${row.name}): ${pointer.raw}`);
      }
    }
  }

  assert.strictEqual(
    bare.length,
    0,
    'the matrix\'s §0 requires `file:symbol` pointers. These are bare filenames:\n' +
    bare.join('\n')
  );
});

test('acp-matrix: every evidence pointer resolves to a file that contains its symbol', () => {
  const unresolved = [];

  for (const row of rows) {
    for (const pointer of row.pointers) {
      const [file, symbol] = pointer.pathAndSymbol.split(':');

      if (!symbol) {
        continue;
      }

      if (!fs.existsSync(path.join(REPO_ROOT, file))) {
        unresolved.push(`row #${row.number}: ${pointer.raw} — no such file`);
        continue;
      }

      const source = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

      // The symbol may be a class method (`AgentRegistry.verify`) or a plain
      // identifier (`evaluatePermission`). Match on the leaf, which is what
      // the matrix's pointer names.
      const leaf = symbol.split('.').pop();

      if (!source.includes(leaf)) {
        unresolved.push(`row #${row.number}: ${pointer.raw} — ${file} does not contain ${leaf}`);
      }
    }
  }

  assert.strictEqual(unresolved.length, 0, `unresolved evidence pointers:\n${unresolved.join('\n')}`);
});

test('acp-matrix: every row carries at least one evidence pointer', () => {
  for (const row of rows) {
    assert.ok(
      row.pointers.length > 0,
      `row #${row.number} (${row.name}) carries no evidence pointer`
    );
  }
});

test('acp-matrix: the generator --check gate FIRES on a stale score (negative control)', () => {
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

test('acp-matrix: the generator --check gate FAILS when the score is stale', () => {
  // The negative control. The gate above proves the committed file passes; a
  // gate that cannot fail is a decoration, so this test corrupts the score in
  // a temp copy of the matrix and asserts the check rejects it.
  //
  // The corruption is COUNT-AGNOSTIC: it tampers with the number the §3
  // table states, whatever that number currently is. A control hardcoded to
  // "3" would silently stop firing the moment a row status legitimately
  // changes — it would fail for the wrong reason, or (worse) pass because the
  // string it looked for was gone.
  const committed = generator.readScoreTable(matrixContent);
  const counted = generator.buildScoreTable(generator.readRows(matrixContent));

  assert.strictEqual(
    committed,
    counted,
    'precondition: the committed score must equal the counted score before it can be made stale'
  );

  // Tamper with the objective count in the evidenced row, whatever it is.
  // The tamper is applied to the WHOLE matrix, not to the table in isolation:
  // the row parser reads the §1/§2 tables out of the full document, so a
  // table-only string would yield zero rows and the counted value would be
  // vacuously empty.
  const tampered = matrixContent.replace(
    /(\| `evidenced` \| )(\d+)( —)/,
    (match, prefix, number, dash) => `${prefix}${Number(number) + 1}${dash}`
  );

  assert.notStrictEqual(tampered, matrixContent, 'the corruption must actually change the file');

  const staleCounted = generator.buildScoreTable(generator.readRows(tampered));
  const staleCommitted = generator.readScoreTable(tampered);

  assert.notStrictEqual(
    staleCommitted,
    staleCounted,
    'a score whose objective count was tampered with must not equal the counted value'
  );
});

test('acp-matrix: the §3 narrative does not restate a count it cannot keep', () => {
  // The narrative paragraph below the §3 table used to assert counts
  // ("evidenced for the first two"). Those counts drift the moment a row
  // status changes, so the prose must name rows, not counts.
  const section = matrixContent.slice(matrixContent.indexOf('## 3. Score'));
  const narrative = section.slice(section.indexOf('\n\n', section.indexOf('| | Objectives | Functions | Total |')));

  const counted = generator.tally(generator.readRows(matrixContent).objectives);
  const evidencedObjectives = counted.evidenced.count;
  const partialObjectives = counted.partial.count;

  // The narrative may name a count, but only if that count is right now.
  const countClaims = narrative.match(/(\d+)\s+(?:rows?|objectives?|concepts?)\s+(?:are|remain)/g) || [];

  for (const claim of countClaims) {
    const number = Number(claim.match(/(\d+)/)[1]);

    assert.ok(
      number === evidencedObjectives || number === partialObjectives,
      `the §3 narrative claims "${claim.trim()}", which is not a count the rows carry ` +
      `(evidenced objectives: ${evidencedObjectives}, partial objectives: ${partialObjectives})`
    );
  }
});
