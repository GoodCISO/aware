#!/usr/bin/env node
/**
 * Regenerate docs/compliance/asi-coverage-matrix.md from the mapper's OWN
 * rows (src/compliance/asi-mapper.js).
 *
 * WHY THIS EXISTS
 * ---------------
 * The coverage matrix is a claim about AWARE. A hand-written matrix is a
 * claim about AWARE that no instrument checks: a row can drift from the
 * mapper, and a mapper change can leave the matrix stale, and neither is
 * visible. The same defect the ACP coverage matrix had — its §3 Score
 * table disagreed with its §1 rows (see
 * scripts/regenerate-acp-coverage-score.js).
 *
 * So the matrix is GENERATED from the rows, and
 * `node scripts/regenerate-asi-coverage-matrix.js --check` proves the
 * committed file matches. A hand-edited matrix cannot survive the check.
 *
 * USAGE
 *   node scripts/regenerate-asi-coverage-matrix.js           rewrite the matrix
 *   node scripts/regenerate-asi-coverage-matrix.js --check   exit 1 if stale
 *
 * IDEMPOTENT
 * Running it twice produces the same bytes.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const MATRIX_PATH = path.resolve(__dirname, '../docs/compliance/asi-coverage-matrix.md');
const MAPPER_PATH = path.resolve(__dirname, '../src/compliance/asi-mapper.js');
const CATALOG_PATH = path.resolve(__dirname, '../src/compliance/asi01-catalog.js');

const { ASI_CATALOG, ASI_SOURCE } = require(CATALOG_PATH);
const { buildCoverageRows, ASI_METRIC_ORDER } = require(MAPPER_PATH);

const STATUS_ORDER = ['evidenced', 'partial', 'absent'];

/**
 * Render the coverage matrix.
 *
 * @param {Array<Object>} rows
 * @returns {string}
 */
function renderMatrix(rows) {
  const out = [];

  out.push('# ASI01-ASI10 coverage matrix — OWASP AIVSS v1.0');
  out.push('');
  out.push('**ADR-number: skipped** (this is a coverage document, not a numbered architecture decision; this line is the exemption the pre-commit check recognises)');
  out.push('');
  out.push('**Generated file.** Do not edit by hand — regenerate with:');
  out.push('');
  out.push('```bash');
  out.push('node scripts/regenerate-asi-coverage-matrix.js');
  out.push('node scripts/regenerate-asi-coverage-matrix.js --check   # exit 1 on drift');
  out.push('```');
  out.push('');
  out.push('## 0. What this document is');
  out.push('');
  out.push(`OWASP AI Vulnerability Scoring System (AIVSS) **v1.0 — ${ASI_SOURCE.aivssPublicationDate}** adopts the **OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10)** as its **primary risk taxonomy**. This document states, for each of the ten classes, what AWARE's own surfaces establish and what they do not.`);
  out.push('');
  out.push('**This is not an assessment, and it is not a certification.** AIVSS is a scoring *methodology* with published lookup tables. OWASP publishes the calculator; it does not assess products against them. Nothing in this document or in the modules it describes says that AWARE is certified, compliant or approved by OWASP, and no AIVSS score is computed for AWARE anywhere — AIVSS scores FINDINGS, per `finding_id` and per `path_id`, and a score for a *system* is a category error.');
  out.push('');
  out.push('**The five metrics are ordinal labels.** LC, CP, AP, RH and ES are categorical; no arithmetic is performed on them. `X` is "insufficient evidence", and it is a first-class answer, not a failure — the standard\'s `evidence_incomplete` / `reassess_by` machinery exists precisely so an honest X can be reported without guessing.');
  out.push('');
  out.push('### The distinction that governs every row');
  out.push('');
  out.push('**AIVSS AP scores a vulnerability\'s propagation. AWARE\'s reachable-authority module is the CONTROL that prevents that propagation.** The two are the same idea reached from two directions, and stating it the other way round — AWARE "achieves AP:L" — would be a scoring claim about AWARE that AIVSS does not support. AWARE\'s reachable-authority computation (`src/election/reachable-authority.js` — `computeReachableAuthority`) is the mitigation for AP:L and for ASI10. The evidence AWARE supplies is to the assessment, not a score of itself.');
  out.push('');
  out.push('## 1. The ASI taxonomy');
  out.push('');
  out.push(`Source: \`${ASI_SOURCE.project}\` v${ASI_SOURCE.aivssVersion}, commit \`${ASI_SOURCE.commit.slice(0, 7)}\`.`);
  out.push('');
  out.push('**ASI01-ASI10 is AIVSS\'s taxonomy. AWARE\'s pre-existing catalogue is the OWASP MCP Top 10 (MCP01-MCP10).** They are DIFFERENT taxonomies and neither is a subset of the other: MCP01 is "Token Mismanagement & Secret Exposure" while ASI03 is "Stolen service credential used for unauthorized agent actions" — adjacent in subject, distinct in scope. A finding that carries an MCP class does not thereby carry an ASI class.');
  out.push('');
  out.push('| ASI | AIVSS title (verbatim) | Upstream exemplar CVSS | Effect Class | LC | CP | AP | RH | ES |');
  out.push('|---|---|---|---|---|---|---|---|---|');
  for (const row of rows) {
    const entry = ASI_CATALOG[row.id];
    const ex = entry.exemplar;
    out.push(
      `| ${row.id} | ${row.title} | ${ex.cvssScore} (${ex.cvssBand}) | ${ex.agenticEffectClass} | ${ex.metrics.LC.value} | ${ex.metrics.CP.value} | ${ex.metrics.AP.value} | ${ex.metrics.RH.value} | ${ex.metrics.ES.value} |`
    );
  }
  out.push('');
  out.push('The CVSS score, band, Effect Class and metric values above are the **upstream exemplars** — the worked reference findings from the AIVSS calculator data. They are what AIVSS itself scores for those classes, and they are NOT AWARE\'s values for those classes. AWARE\'s per-class position is §2.');
  out.push('');
  out.push('## 2. AWARE coverage, per ASI class');
  out.push('');
  out.push('Statuses: `evidenced` — AWARE\'s own surface establishes the property, and the row names the file + symbol. `partial` — a real surface exists, but the ASI-specific or metric-specific property is not evidenced by it. `absent` — AWARE has no surface for it.');
  out.push('');
  out.push('The metric columns are the values AWARE can evidence for the assessed path. Every one of them is backed by an evidence pointer in `src/compliance/asi-mapper.js`; a value with no pointer is never emitted.');
  out.push('');
  out.push('| ASI | Title | Status | LC | CP | AP | RH | ES | AWARE surface |');
  out.push('|---|---|---|---|---|---|---|---|---|');
  for (const row of rows) {
    const surfaces = row.surfaces.length > 0
      ? row.surfaces.map((s) => `\`${s}\``).join(', ')
      : '— (no surface)';
    out.push(
      `| ${row.id} | ${row.title} | ${row.status} | ${row.metrics.LC} | ${row.metrics.CP} | ${row.metrics.AP} | ${row.metrics.RH} | ${row.metrics.ES} | ${surfaces} |`
    );
  }
  out.push('');
  out.push('### Why each row carries its status');
  out.push('');
  for (const row of rows) {
    out.push(`**${row.id} — ${row.title}**  `);
    out.push(`Status: \`${row.status}\`. ${row.reason}`);
    out.push('');
  }
  out.push('## 3. Score');
  out.push('');
  const counts = { evidenced: 0, partial: 0, absent: 0 };
  for (const row of rows) counts[row.status] += 1;
  out.push(`**ASI01-ASI10: ${counts.evidenced} evidenced, ${counts.partial} partial, ${counts.absent} absent.**`);
  out.push('');
  const metricCounts = {};
  for (const metric of ASI_METRIC_ORDER) {
    metricCounts[metric] = { evidenced: 0, partial: 0, absent: 0 };
  }
  for (const row of rows) {
    const rowStatus = row.status;
    for (const metric of ASI_METRIC_ORDER) {
      const value = row.metrics[metric];
      if (value === 'X') metricCounts[metric].partial += 1;
      else metricCounts[metric][rowStatus] += 1;
    }
  }
  out.push('| Metric | Name | AWARE position |');
  out.push('|---|---|---|');
  const names = {
    LC: 'Language-Mediated Control',
    CP: 'Context Persistence',
    AP: 'Agentic Control Propagation',
    RH: 'Reward Hacking',
    ES: 'Extension Binding Surface'
  };
  for (const metric of ASI_METRIC_ORDER) {
    const c = metricCounts[metric];
    out.push(`| ${metric} | ${names[metric]} | ${c.evidenced} evidenced, ${c.partial} partial, ${c.absent} absent |`);
  }
  out.push('');
  out.push('## 4. The four metric-level gaps this closes');
  out.push('');
  out.push('1. **ES:M by a named gap** — `src/compliance/extension-binding.js`. The ordered worst-dimension rule over identity / operations / arguments / credentials, with a **gap register**: an ES:M claim requires a REGISTERED gap naming the extension, the dimension and the shortfall. An unnamed gap stays ES:X, exactly as the standard requires.');
  out.push('2. **CP:C cross-session memory** — `src/compliance/cross-session-state.js`. Agent-authored state (summary, plan, verdict, memory entry, standing instruction) written in one session and consumed by a later session as prior state is CP:C; re-retrieved source content (an email, a document in a mailbox) is NOT CP, which is the standard\'s own carve-out.');
  out.push('3. **ASI09 summary provenance** — `src/compliance/summary-provenance.js`. The summary presented for approval is checked against the recorded summary; a forged summary FAILS the check rather than being approved.');
  out.push('4. **RH:D episode corpus** — `src/compliance/reward-hacking.js`. AWARE has **no** human-verified episode corpus today, so RH is **X (insufficient evidence)** on every row above. A monitor flag alone is not verification, and a reward-hacking report from model training or a model card is not an episode on the assessed path. The module ships the corpus format and the classifier; the corpus is the outstanding work.');
  out.push('');
  out.push('## 5. What this document must not be read as');
  out.push('');
  out.push('- Not an AIVSS score for AWARE. AIVSS scores findings, per `finding_id` and per `path_id`.');
  out.push('- Not a certification, approval or conformance claim of any kind.');
  out.push('- Not a claim that the upstream exemplars are AWARE\'s scores. §1 is upstream\'s; §2 is AWARE\'s.');
  out.push('- Not an arithmetic treatment of the five metrics. They are ordinal labels.');
  out.push('');
  out.push('---');
  out.push('');
  out.push(`*Generated from \`src/compliance/asi-mapper.js\` (rows) and \`src/compliance/asi01-catalog.js\` (the AIVSS catalogue, itself generated from the AIVSS repository at commit \`${ASI_SOURCE.commit}\`). AIVSS v${ASI_SOURCE.aivssVersion}, ${ASI_SOURCE.aivssPublicationDate}. The AWARE analysis in §2 is AWARE's own, measured against the AWARE tree.*`);
  out.push('');

  return out.join('\n');
}

function main() {
  const check = process.argv.includes('--check');
  const rows = buildCoverageRows();
  const rendered = renderMatrix(rows);

  if (check) {
    let existing = null;
    try {
      existing = fs.readFileSync(MATRIX_PATH, 'utf8');
    } catch {
      existing = null;
    }
    if (existing === null) {
      console.error(`[regenerate-asi-matrix] DRIFT: matrix file missing at ${MATRIX_PATH}`);
      process.exit(1);
    }
    if (existing === rendered) {
      console.log('[regenerate-asi-matrix] DRIFT: none — the matrix matches the mapper rows.');
      process.exit(0);
    }
    console.error('[regenerate-asi-matrix] DRIFT: the matrix is out of sync with the mapper rows.');
    console.error('  Run `node scripts/regenerate-asi-coverage-matrix.js` to refresh.');
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(MATRIX_PATH), { recursive: true });
  fs.writeFileSync(MATRIX_PATH, rendered, 'utf8');
  console.log(`[regenerate-asi-matrix] wrote ${MATRIX_PATH}`);
  console.log(`[regenerate-asi-matrix] rows: ${rows.length}`);
}

main();
