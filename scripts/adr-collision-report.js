#!/usr/bin/env node
'use strict';
//
// scripts/adr-collision-report.js
//
// Reports ADR-number collisions across the WHOLE population — the working
// tree AND every live ref tip — and against the reservation registry.
//
// Exit codes:
//   0  no collision
//   1  at least one collision (each one printed, with the documents that
//      claim it)
//   2  the report itself could not be produced (a broken instrument must
//      not read as "clean")
//
// A collision is: two OR MORE DISTINCT documents claiming the same ADR-NNN,
// OR one document claiming a number that is RESERVED in
// docs/adr/ADR-NUMBER-RESERVATIONS.md.
//
// The reserved-number case is deliberately counted: a reservation is a claim
// made by an open decision, and it is invisible to a file census.

const { census, loadReservations, setRepoRoot } = require('./adr-number-census');

function comparePaths(a, b) {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function buildReport({ includeAllRefs = false } = {}) {
  const byNumber = census({ includeAllRefs });
  const reservations = loadReservations();

  const collisions = [];

  for (const num of [...byNumber.keys()].sort()) {
    const docs = byNumber.get(num).slice().sort(comparePaths);
    if (docs.length > 1) {
      collisions.push({
        number: num,
        kind: 'duplicate-document',
        documents: docs.map((d) => ({
          path: d.path,
          refs: d.refs.length,
          inWorkingTree: d.inWorkingTree,
        })),
      });
    }
  }

  for (const res of reservations) {
    const claimants = (byNumber.get(res.number) || []).slice().sort(comparePaths);
    if (claimants.length === 0) continue;
    collisions.push({
      number: res.number,
      kind: 'reserved-number-claimed',
      reservation: res.subject,
      documents: claimants.map((d) => ({
        path: d.path,
        refs: d.refs.length,
        inWorkingTree: d.inWorkingTree,
      })),
    });
  }

  collisions.sort((a, b) => (a.number < b.number ? -1 : a.number > b.number ? 1 : 0));
  return { collisions, byNumber, reservations };
}

function main() {
  const args = process.argv.slice(2);
  const includeAllRefs = args.includes('--include-all-refs');
  const asJson = args.includes('--json');
  const repoArg = args.find((a) => a.startsWith('--repo='));
  if (repoArg) setRepoRoot(repoArg.slice('--repo='.length));

  let report;
  try {
    report = buildReport({ includeAllRefs });
  } catch (err) {
    process.stderr.write(
      `❌ adr-collision-report: the census could not be produced: ${err.message}\n`,
    );
    process.stderr.write('   A broken instrument must not read as "no collision".\n');
    return 2;
  }

  if (asJson) {
    process.stdout.write(`${JSON.stringify({ collisions: report.collisions }, null, 2)}\n`);
    return report.collisions.length ? 1 : 0;
  }

  const { collisions } = report;
  if (collisions.length === 0) {
    process.stdout.write(
      '✅ ADR numbers: every number is claimed by exactly one document across the working tree and every live ref.\n',
    );
    return 0;
  }

  process.stdout.write(
    `❌ ADR number collision(s) across the working tree AND every live ref (${collisions.length}):\n`,
  );
  for (const c of collisions) {
    if (c.kind === 'duplicate-document') {
      process.stdout.write(`\n    ${c.number} — claimed by ${c.documents.length} documents:\n`);
      for (const d of c.documents) {
        const where = [];
        if (d.inWorkingTree) where.push('working tree');
        if (d.refs) where.push(`${d.refs} ref(s)`);
        process.stdout.write(`        ${d.path}  [${where.join(', ') || 'no ref'}]\n`);
      }
    } else {
      process.stdout.write(
        `\n    ${c.number} — RESERVED (${c.reservation}) but claimed by ${c.documents.length} document(s):\n`,
      );
      for (const d of c.documents) {
        process.stdout.write(`        ${d.path}\n`);
      }
    }
  }
  process.stdout.write(
    '\n   An ADR number is a citation key. Two documents claiming one number make\n' +
      '   "per ADR-NNN §X" ambiguous, and the second to merge silently wins it.\n' +
      '   Renumber ONE of the claimants (per-file, never a global sed).\n' +
      '   See docs/adr/ADR-NUMBER-RESERVATIONS.md for the numbering rule.\n',
  );
  return 1;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = { buildReport };
