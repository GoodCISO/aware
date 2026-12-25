#!/usr/bin/env node
// scripts/regenerate-five-eyes-mapping-score.js
//
// Regenerate the §3 Score table of docs/compliance/five-eyes-agentic-mapping.md
// from the matrix's OWN §1 row table.
//
// WHY THIS EXISTS
// ---------------
// The same discipline the CSA ACP matrix uses. A score that is hand-written
// drifts from the rows it summarises the moment a row's status changes, and
// a score that miscounts its own rows is the instrument disagreeing with
// itself. So the score is COUNTED from the rows, by this script, and
// `test/unit/compliance/five-eyes-agentic-mapping.test.js` asserts that the
// committed §3 equals what this script counts.
//
// USAGE
//   node scripts/regenerate-five-eyes-mapping-score.js           rewrite §3
//   node scripts/regenerate-five-eyes-mapping-score.js --check   exit 1 if stale
//
// IDEMPOTENT
// Running it twice produces the same file.

'use strict';

const fs = require('fs');
const path = require('path');

const MATRIX_PATH = path.resolve(
  __dirname, '../docs/compliance/five-eyes-agentic-mapping.md'
);

const LEDGER_PATH = path.resolve(
  __dirname, '../docs/compliance/five-eyes-guidance-ledger.json'
);

/**
 * The bullet ledger.
 *
 * The row's STATUS is DERIVED from the ledger's bullets, not read from the
 * committed cell. A regenerator that read the committed status would be
 * counting the rows' own claims rather than the bullets they summarise —
 * and a hand-written status can disagree with its bullets.
 */
const LEDGER = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));

/**
 * Derive a section's status from its bullets.
 *
 * Mirrors `deriveStatus` in scripts/build-five-eyes-mapping.js. The two
 * implementations must agree, and the matrix test asserts that the
 * committed status equals the derived one.
 *
 * @param {Object[]} bullets - The section's ledger entries.
 * @returns {string} The derived status.
 */
function deriveStatus(bullets) {
  if (!Array.isArray(bullets) || bullets.length === 0) {
    return 'absent';
  }

  const mapped = bullets.filter((b) => b.class !== 'u');

  if (mapped.length === 0) {
    return 'absent';
  }
  if (mapped.length < bullets.length) {
    return 'partial';
  }
  if (mapped.some((b) => b.class === 'p')) {
    return 'partial';
  }

  return 'evidenced';
}

/**
 * The statuses the score counts, in the order §3 lists them.
 *
 * `absent` means NO bullet in the section has an AWARE surface. It is
 * stronger than "some bullets are unmapped", which is `partial`.
 */
const STATUSES = ['evidenced', 'partial', 'absent'];

/**
 * Split a markdown table row into its cells.
 *
 * @param {string} line - The raw table row.
 * @returns {string[]} The cell contents, trimmed.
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
 * Read the matrix's §1 row table.
 *
 * @param {string} content - The whole matrix file.
 * @returns {Object[]} `{ number, section, bullets, status }`.
 */
function readRows(content) {
  const rows = [];

  let inSection = false;

  for (const line of content.split('\n')) {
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

    const cells = splitCells(line);

    // | # | section | bullets | surface | evidence | status | reason |
    const section = cells[1].replace(/\*\*/g, '').trim();
    const ledgerSection = LEDGER.sections.find((s) => s.name === section);

    if (!ledgerSection) {
      throw new Error(
        `the ledger has no section named "${section}"; the matrix and the ` +
        'ledger disagree'
      );
    }

    const derived = deriveStatus(ledgerSection.bullets);
    const committed = cells[5].replace(/[`\s]/g, '');

    if (committed !== derived) {
      throw new Error(
        `row "${section}" states "${committed}" but its bullets derive ` +
        `"${derived}". Run: node scripts/build-five-eyes-mapping.js`
      );
    }

    rows.push({
      number: cells[0],
      section,
      bullets: cells[2],
      status: derived
    });
  }

  return rows;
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
        `unknown status \`${row.status}\` on row ${row.number} ` +
        `(${row.section}); expected one of ${STATUSES.join(', ')}`
      );
    }
    result[row.status].count += 1;
    result[row.status].names.push(`#${row.number} ${row.section}`);
  }

  return result;
}

/**
 * Format the name list for a score cell.
 *
 * @param {Object} bucket - A `{ count, names }` bucket.
 * @returns {string} The cell content.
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
 * @param {Object[]} rows - The rows.
 * @returns {string} The markdown table, ending with a newline.
 */
function buildScoreTable(rows) {
  const tallyResult = tally(rows);

  const lines = [
    '| | Sections | Total |',
    '|---|---|---|'
  ];

  for (const status of STATUSES) {
    const bucket = tallyResult[status];

    lines.push(
      `| \`${status}\` | ${formatNames(bucket)} | **${bucket.count}** |`
    );
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Locate the §3 score table in the matrix content.
 *
 * @param {string} content - The whole matrix file.
 * @returns {Object} `{ start, end }` absolute offsets, or null.
 */
function findScoreTable(content) {
  const heading = '## 3. Score';
  const headingIndex = content.indexOf(heading);

  if (headingIndex === -1) {
    return null;
  }

  const afterHeading = content.slice(headingIndex + heading.length);
  const tableStart = afterHeading.indexOf('| | Sections | Total |');

  if (tableStart === -1) {
    return null;
  }

  const start = headingIndex + heading.length + tableStart;
  const end = content.indexOf('\n\n', start);

  if (end === -1) {
    return null;
  }

  return { start, end };
}

/**
 * Replace the §3 Score table in the matrix content.
 *
 * @param {string} content - The whole matrix file.
 * @param {string} table - The regenerated table.
 * @returns {string} The content with §3's table replaced.
 */
function replaceScoreTable(content, table) {
  const found = findScoreTable(content);

  if (!found) {
    throw new Error('could not find the §3 score table in the matrix');
  }

  return content.slice(0, found.start) + table + content.slice(found.end + 1);
}

/**
 * The matrix's §3 table as committed.
 *
 * @param {string} content - The whole matrix file.
 * @returns {string} The committed table, with a trailing newline.
 */
function readScoreTable(content) {
  const found = findScoreTable(content);

  if (!found) {
    throw new Error('could not find the §3 score table in the matrix');
  }

  return `${content.slice(found.start, found.end)}\n`;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const content = fs.readFileSync(MATRIX_PATH, 'utf8');
  const rows = readRows(content);

  if (rows.length !== 25) {
    throw new Error(
      `expected 25 rows in §1, found ${rows.length}; the matrix parser ` +
      'needs updating'
    );
  }

  const table = buildScoreTable(rows);
  const committed = readScoreTable(content);

  if (checkOnly) {
    if (committed !== table) {
      process.stderr.write(
        'The §3 score table is STALE — it does not match the rows.\n\n' +
        `committed:\n${committed}\ncounted:\n${table}\n\n` +
        'Run: node scripts/regenerate-five-eyes-mapping-score.js\n'
      );
      return 1;
    }

    process.stdout.write('The §3 score table matches the rows.\n');
    return 0;
  }

  fs.writeFileSync(MATRIX_PATH, replaceScoreTable(content, table));
  process.stdout.write(
    `Regenerated the §3 score table from ${rows.length} rows.\n`
  );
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

module.exports = {
  LEDGER,
  deriveStatus,
  readRows,
  tally,
  buildScoreTable,
  readScoreTable,
  splitCells,
  findScoreTable,
  MATRIX_PATH
};
