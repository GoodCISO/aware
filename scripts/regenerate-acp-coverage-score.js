#!/usr/bin/env node
// scripts/regenerate-acp-coverage-score.js
//
// Regenerate the §3 Score table of docs/compliance/acp-coverage-matrix.md from
// the matrix's OWN §1 and §2 row tables.
//
// WHY THIS EXISTS
// The §3 Score table was hand-written, and it disagreed with the rows it
// summarises. Measured at the reviewed sha `41458dfe`: the score counted 8
// `evidenced` rows while the rows carried 9 — objective 3 (Full-Stack
// Observability) is `evidenced` in its §1 row and was missing from the score.
// A score that miscounts its own rows is the instrument disagreeing with
// itself, and the matrix's §0 defines the vocabulary as a measuring
// instrument.
//
// So the score is no longer written by hand. It is COUNTED from the rows, by
// this script, and `test/unit/compliance/acp-coverage-matrix.test.js` asserts
// that the committed §3 equals what this script counts. Hand-editing §3
// cannot survive the test, and a row status change cannot leave the score
// stale.
//
// USAGE
//   node scripts/regenerate-acp-coverage-score.js           rewrite §3 from the rows
//   node scripts/regenerate-acp-coverage-score.js --check   exit 1 if §3 is stale
//
// `--check` is what CI and the test use: it writes nothing and reports
// whether the committed §3 matches the rows.
//
// IDEMPOTENT
// Running it twice produces the same file. Running it on an already-correct
// file changes nothing.

'use strict';

const fs = require('fs');
const path = require('path');

const MATRIX_PATH = path.resolve(__dirname, '../docs/compliance/acp-coverage-matrix.md');

/** The statuses the score counts, in the order §3 lists them. */
const STATUSES = ['evidenced', 'partial', 'absent'];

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

  // The row starts and ends with a pipe, so the first and last cells are
  // empty. Drop them.
  cells.shift();
  cells.pop();

  return cells.map((cell) => cell.trim());
}

/**
 * Is this line a row of the §1 objective table or the §2 function table?
 *
 * @param {string} line - The raw line.
 * @returns {boolean} True when the line is a numbered row.
 */
function isNumberedRow(line) {
  return /^\|\s*\d+\s*\|/.test(line);
}

/**
 * Read the matrix's row tables.
 *
 * @param {string} content - The whole matrix file.
 * @returns {Object} `{ objectives, functions }`. Each is a list of
 *   `{ number, name, status }`.
 */
function readRows(content) {
  const objectives = [];
  const functions = [];
  let section = null;

  for (const line of content.split('\n')) {
    if (/^##\s*1\.\s*The six strategic objectives/.test(line)) {
      section = 'objectives';
      continue;
    }
    if (/^##\s*2\.\s*The eight core functions/.test(line)) {
      section = 'functions';
      continue;
    }
    if (/^##\s/.test(line)) {
      section = null;
      continue;
    }
    if (!section || !isNumberedRow(line)) {
      continue;
    }

    const cells = splitCells(line);
    // | # | CSA objective | requirement | surface | evidence | status | reason |
    const number = cells[0];
    const name = cells[1].replace(/\*\*/g, '').trim();
    const status = cells[5].replace(/[`\s]/g, '');

    const row = { number, name, status };
    if (section === 'objectives') {
      objectives.push(row);
    } else {
      functions.push(row);
    }
  }

  return { objectives, functions };
}

/**
 * Count the rows by status, and name the rows in each bucket.
 *
 * @param {Object[]} rows - The rows to count.
 * @returns {Object} A map of status to `{ count, names }`.
 */
function tally(rows) {
  const result = {};

  for (const status of STATUSES) {
    result[status] = { count: 0, names: [] };
  }

  for (const row of rows) {
    if (!result[row.status]) {
      throw new Error(
        `unknown status \`${row.status}\` on row ${row.number} (${row.name}); ` +
        `expected one of ${STATUSES.join(', ')}`
      );
    }
    result[row.status].count += 1;
    result[row.status].names.push(`#${row.number} ${row.name}`);
  }

  return result;
}

/**
 * Format the name list for a score cell.
 *
 * @param {Object} bucket - A `{ count, names }` bucket.
 * @returns {string} The cell content, e.g. `2 — #2 Runtime Behavioral Governance`.
 */
function formatNames(bucket) {
  if (bucket.count === 0) {
    return '0';
  }
  return `${bucket.count} — ${bucket.names.join(', ')}`;
}

/**
 * Build the §3 Score table from the rows.
 *
 * @param {Object} rows - `{ objectives, functions }`.
 * @returns {string} The markdown table, ending with a newline.
 */
function buildScoreTable(rows) {
  const objectiveTally = tally(rows.objectives);
  const functionTally = tally(rows.functions);

  const lines = [
    '| | Objectives | Functions | Total |',
    '|---|---|---|---|'
  ];

  for (const status of STATUSES) {
    const objectiveBucket = objectiveTally[status];
    const functionBucket = functionTally[status];
    const total = objectiveBucket.count + functionBucket.count;

    lines.push(
      `| \`${status}\` | ${formatNames(objectiveBucket)} | ${formatNames(functionBucket)} | **${total}** |`
    );
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Replace the §3 Score table in the matrix content.
 *
 * @param {string} content - The whole matrix file.
 * @param {string} table - The regenerated table.
 * @returns {string} The content with §3's table replaced.
 */
function replaceScoreTable(content, table) {
  const heading = '## 3. Score';
  const headingIndex = content.indexOf(heading);

  if (headingIndex === -1) {
    throw new Error(`could not find the "${heading}" heading in the matrix`);
  }

  // The §3 table is the first markdown table after the heading.
  const afterHeading = content.slice(headingIndex + heading.length);
  const tableStart = afterHeading.indexOf('| | Objectives | Functions | Total |');

  if (tableStart === -1) {
    throw new Error(`could not find the §3 score table after the "${heading}" heading`);
  }

  const tableStartAbsolute = headingIndex + heading.length + tableStart;
  const tableEnd = content.indexOf('\n\n', tableStartAbsolute);

  if (tableEnd === -1) {
    throw new Error('could not find the end of the §3 score table');
  }

  return content.slice(0, tableStartAbsolute) + table + content.slice(tableEnd + 1);
}

/**
 * The matrix's §3 table as committed.
 *
 * @param {string} content - The whole matrix file.
 * @returns {string} The committed table.
 */
function readScoreTable(content) {
  const heading = '## 3. Score';
  const headingIndex = content.indexOf(heading);

  if (headingIndex === -1) {
    throw new Error(`could not find the "${heading}" heading in the matrix`);
  }

  const afterHeading = content.slice(headingIndex + heading.length);
  const tableStart = afterHeading.indexOf('| | Objectives | Functions | Total |');

  if (tableStart === -1) {
    throw new Error(`could not find the §3 score table after the "${heading}" heading`);
  }

  const tableStartAbsolute = headingIndex + heading.length + tableStart;
  const tableEnd = content.indexOf('\n\n', tableStartAbsolute);

  // The committed table is read back WITHOUT its trailing newline, because the
  // `\n\n` that ends it is the separator to the paragraph after it. The
  // generated table carries a trailing newline, so the two are compared on the
  // same footing before they are diffed. Comparing them raw would report
  // every correct file as STALE — a false positive that trains the reader to
  // ignore the gate.
  return `${content.slice(tableStartAbsolute, tableEnd)}\n`;
}

/**
 * Run the script.
 *
 * @returns {number} The process exit code.
 */
function main() {
  const checkOnly = process.argv.includes('--check');
  const content = fs.readFileSync(MATRIX_PATH, 'utf8');
  const rows = readRows(content);

  if (rows.objectives.length !== 6) {
    throw new Error(
      `expected 6 objective rows in §1, found ${rows.objectives.length}; ` +
      'the matrix parser needs updating'
    );
  }
  if (rows.functions.length !== 8) {
    throw new Error(
      `expected 8 function rows in §2, found ${rows.functions.length}; ` +
      'the matrix parser needs updating'
    );
  }

  const table = buildScoreTable(rows);
  const committed = readScoreTable(content);

  if (checkOnly) {
    if (committed !== table) {
      process.stderr.write(
        'The §3 score table is STALE — it does not match the rows.\n\n' +
        `committed:\n${committed}\ncounted:\n${table}\n\n` +
        'Run: node scripts/regenerate-acp-coverage-score.js\n'
      );
      return 1;
    }

    process.stdout.write('The §3 score table matches the rows.\n');
    return 0;
  }

  const updated = replaceScoreTable(content, table);
  fs.writeFileSync(MATRIX_PATH, updated);
  process.stdout.write(`Regenerated the §3 score table from ${rows.objectives.length + rows.functions.length} rows.\n`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { readRows, tally, buildScoreTable, readScoreTable, splitCells, MATRIX_PATH };
