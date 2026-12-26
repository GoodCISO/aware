#!/usr/bin/env node
/**
 * Regenerate src/compliance/asi01-catalog.js from the OWASP AIVSS v1.0
 * per-class exemplar data files.
 *
 * Source: https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system
 *   Pinned commit: 834b50cc9a4731ca82aff2edb4269c4fe50c1b45 (AIVSS v1.0,
 *   22 December 2026; SPEC_VERSION 1.0, RUBRIC_VERSION 1.5.0).
 *   Per-class files: calculator/data/asi01.json .. asi10.json — one worked
 *   exemplar finding per ASI class, carrying the class's verbatim title, the
 *   CVSS v4.0 exemplar vector/score/band, the Agentic Effect Class and the
 *   five categorical agentic metric values (LC, CP, AP, RH, ES).
 *
 * WHY A GENERATOR AND NOT A HAND COPY
 * -----------------------------------
 * AIVSS v1.0 "adopts the OWASP Top 10 for Agentic Applications 2026
 * (ASI01-ASI10) as its primary risk taxonomy". A hand-copied catalogue would
 * be an unverifiable claim about upstream's content: it could drift, and
 * nothing in the tree would notice. The committed file is therefore
 * rendered from the upstream artefacts at a pinned commit, and
 * `node scripts/regenerate-asi-catalog.js --check` proves the committed file
 * still matches upstream. The same pattern as
 * scripts/regenerate-mcp-top10-catalog.js and
 * scripts/regenerate-aicm-catalog.js.
 *
 * USAGE
 *   node scripts/regenerate-asi-catalog.js                 write the catalogue
 *   node scripts/regenerate-asi-catalog.js --check         exit 1 on drift
 *   node scripts/regenerate-asi-catalog.js --source <dir>  read a local
 *                                                         checkout instead of
 *                                                         the network
 *
 * --source accepts either a clone root (containing calculator/data/) or a
 * directory that holds the asiNN.json files directly.
 *
 * IDEMPOTENT
 * Running it twice produces the same bytes. The rendered file contains no
 * timestamp, no ordering that depends on the filesystem and no machine path.
 *
 * UPSTREAM LICENCE
 * -----------------
 * The AIVSS specification text and lookup tables are CC BY-SA 4.0. The
 * reference calculator, including the bundled calculator/data/asiNN.json
 * exemplars read here, is Apache-2.0 (upstream LICENSE.md). The upstream
 * LICENSE.md states that storing AIVSS metric values, vectors, scores and the
 * specification version used, with attribution, is intended use. This
 * catalogue stores exactly those fields and attributes them.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');

const PINNED_SHA = '834b50cc9a4731ca82aff2edb4269c4fe50c1b45';
const REPO_OWNER = 'OWASP';
const REPO_NAME = 'www-project-artificial-intelligence-vulnerability-scoring-system';
const RAW_BASE = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${PINNED_SHA}/calculator/data`;
const OUT_PATH = path.join(__dirname, '..', 'src', 'compliance', 'asi01-catalog.js');
const CACHE_DIR = path.join(os.tmpdir(), 'aware-aivss-fetch', PINNED_SHA);

const CLASS_IDS = Object.freeze([
  'ASI01', 'ASI02', 'ASI03', 'ASI04', 'ASI05',
  'ASI06', 'ASI07', 'ASI08', 'ASI09', 'ASI10'
]);

const METRIC_ORDER = Object.freeze(['LC', 'CP', 'AP', 'RH', 'ES']);

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'aware-asi-catalog-generator' } }, (res) => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(new Error(`unparseable JSON from ${url}: ${err.message}`));
        }
      });
    }).on('error', reject);
  });
}

/**
 * Read one class's upstream exemplar file.
 *
 * The local-source path is tried first (so the generator works offline and
 * so a reviewer can point it at a checkout they trust), then the pinned raw
 * URL, then the local cache.
 *
 * @param {string} classId - e.g. 'ASI01'
 * @param {string|null} sourceDir - a local checkout or data directory
 * @returns {Promise<Object>} the parsed upstream JSON
 */
async function loadClassDocument(classId, sourceDir) {
  const fileName = `${classId.toLowerCase()}.json`;

  if (sourceDir) {
    const candidates = [
      path.join(sourceDir, 'calculator', 'data', fileName),
      path.join(sourceDir, 'data', fileName),
      path.join(sourceDir, fileName)
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, 'utf8'));
      }
    }
    throw new Error(`--source ${sourceDir} does not contain ${fileName}`);
  }

  try {
    return await fetchJson(`${RAW_BASE}/${fileName}`);
  } catch (err) {
    const cached = path.join(CACHE_DIR, fileName);
    if (fs.existsSync(cached)) {
      console.warn(`[regenerate-asi] WARN: ${fileName} not fetched (${err.message}); using the cached copy`);
      return JSON.parse(fs.readFileSync(cached, 'utf8'));
    }
    throw err;
  }
}

/**
 * Pull the fields the catalogue carries out of one upstream exemplar.
 *
 * Only upstream's own fields are read. Nothing is inferred here: the
 * catalogue states what the upstream artefact says, and the AWARE-side
 * analysis lives in src/compliance/asi-mapper.js.
 *
 * @param {string} classId
 * @param {Object} doc - the parsed upstream JSON
 * @returns {Object} the catalogue entry
 */
function toCatalogEntry(classId, doc) {
  const input = doc.input || {};
  const report = doc.report || {};
  const scores = report.scores || {};
  const profile = report.agentic_ai_profile || {};
  const metrics = profile.metrics || {};

  if (!input.title) {
    throw new Error(`${classId}: upstream document has no input.title`);
  }

  const metricValues = {};
  for (const metric of METRIC_ORDER) {
    const entry = metrics[metric];
    if (!entry || !entry.value) {
      throw new Error(`${classId}: upstream document has no ${metric} metric value`);
    }
    metricValues[metric] = {
      value: entry.value,
      label: entry.label || null
    };
  }

  const effectClass = scores.agentic_effect_class || null;

  return {
    id: classId,
    // The AIVSS title, VERBATIM. The taxonomy names are the taxonomy.
    title: input.title,
    summary: input.summary || null,
    exemplar: {
      findingId: input.finding_id || null,
      cvssVector: input.cvss_vector || null,
      cvssScore: typeof scores.cvss_score === 'number' ? scores.cvss_score : null,
      cvssBand: scores.cvss_band || null,
      cvssNomenclature: scores.cvss_nomenclature || null,
      aivssVector: input.aivss_vector || null,
      agenticEffectClass: effectClass,
      // The v1.0 report schema pins this to the const "unvalidated". The
      // catalogue does not assert more than upstream asserts.
      agenticEffectClassStatus: report.agentic_effect_class_status || 'unvalidated',
      metrics: metricValues,
      publiclyExposed: typeof input.publicly_exposed === 'boolean' ? input.publicly_exposed : null,
      automatable: typeof input.automatable === 'boolean' ? input.automatable : null,
      technicalImpact: input.technical_impact || null
    },
    source: {
      repository: `https://github.com/${REPO_OWNER}/${REPO_NAME}`,
      commit: PINNED_SHA,
      path: `calculator/data/${classId.toLowerCase()}.json`,
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  };
}

function jsString(value) {
  if (value === null || value === undefined) return 'null';
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function renderCatalogue(entries) {
  const out = [];

  out.push('// SPDX-License-Identifier: Apache-2.0');
  out.push('// src/compliance/asi01-catalog.js');
  out.push('// OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10) — GENERATED FILE.');
  out.push('//');
  out.push('// Do not edit by hand — regenerate with:');
  out.push('//   node scripts/regenerate-asi-catalog.js');
  out.push('//   node scripts/regenerate-asi-catalog.js --check   (exit 1 on drift)');
  out.push('//');
  out.push('// Source: OWASP AI Vulnerability Scoring System (AIVSS) v1.0 — 22 December 2026.');
  out.push(`//   Repository: https://github.com/${REPO_OWNER}/${REPO_NAME}`);
  out.push(`//   Pinned commit: ${PINNED_SHA}`);
  out.push('//   Per-class artefacts: calculator/data/asi01.json .. asi10.json');
  out.push('//   SPEC_VERSION 1.0, RUBRIC_VERSION 1.5.0, CALCULATOR_VERSION 1.5.0');
  out.push('//');
  out.push('// WHAT THIS FILE IS');
  out.push('//   AIVSS v1.0 adopts the OWASP Top 10 for Agentic Applications 2026');
  out.push('//   (ASI01-ASI10) as its PRIMARY RISK TAXONOMY. This module carries that');
  out.push('//   taxonomy: for each class, the AIVSS title verbatim, and the upstream');
  out.push('//   exemplar finding\'s CVSS v4.0 vector/score/band, its Agentic Effect');
  out.push('//   Class, and the five categorical agentic metric values (LC, CP, AP, RH,');
  out.push('//   ES) — all as upstream states them.');
  out.push('//');
  out.push('// WHAT THIS FILE IS NOT');
  out.push('//   - Not an assessment of AWARE. The AWARE-side analysis (which surfaces');
  out.push('//     evidence what, and which do not) is src/compliance/asi-mapper.js.');
  out.push('//   - Not a scoring function. AIVSS scores FINDINGS, per finding_id and');
  out.push('//     path_id; it does not score a product. No number is computed here.');
  out.push('//   - Not a certification. OWASP publishes the calculator and the');
  out.push('//     methodology; it does not assess products against them.');
  out.push('//   - The five metric values are ORDINAL LABELS. No arithmetic is performed');
  out.push('//     on them, here or anywhere else in AWARE.');
  out.push('//');
  out.push('// UPSTREAM LICENCE');
  out.push('//   The AIVSS specification text and lookup tables are CC BY-SA 4.0. The');
  out.push('//   reference calculator, including the bundled calculator/data/asiNN.json');
  out.push('//   exemplars read by the generator, is Apache-2.0. The upstream LICENSE.md');
  out.push('//   states that storing AIVSS metric values, vectors, scores and the');
  out.push('//   specification version used, with attribution, is intended use.');
  out.push('//');
  out.push('// Attribution: OWASP AI Vulnerability Scoring System (AIVSS) project.');
  out.push('');
  out.push("'use strict';");
  out.push('');
  out.push('/**');
  out.push(' * @typedef {Object} AsiMetricValue');
  out.push(' * @property {string} value  - the ordinal label (LC D|I|M|N|X, CP C|S|N|X,');
  out.push(' *                           AP L|C|N|X, RH D|P|N|X, ES W|M|N|X)');
  out.push(' * @property {string|null} label - the upstream label for that value');
  out.push(' *');
  out.push(' * @typedef {Object} AsiCatalogEntry');
  out.push(' * @property {string} id');
  out.push(' * @property {string} title        - the AIVSS title, verbatim');
  out.push(' * @property {string|null} summary');
  out.push(' * @property {Object} exemplar     - the upstream worked exemplar');
  out.push(' * @property {Object} source       - upstream attribution for the entry');
  out.push(' */');
  out.push('');
  out.push('/**');
  out.push(' * ASI01-ASI10 — the OWASP Top 10 for Agentic Applications 2026, as');
  out.push(' * adopted by AIVSS v1.0 as its primary risk taxonomy.');
  out.push(' *');
  out.push(' * @type {Object<string, AsiCatalogEntry>}');
  out.push(' */');
  out.push('const ASI_CATALOG = Object.freeze({');

  for (const entry of entries) {
    out.push(`  '${entry.id}': {`);
    out.push(`    id: '${entry.id}',`);
    out.push(`    title: ${jsString(entry.title)},`);
    out.push(`    summary: ${jsString(entry.summary)},`);
    out.push('    exemplar: {');
    out.push(`      findingId: ${jsString(entry.exemplar.findingId)},`);
    out.push(`      cvssVector: ${jsString(entry.exemplar.cvssVector)},`);
    out.push(`      cvssScore: ${entry.exemplar.cvssScore === null ? 'null' : entry.exemplar.cvssScore},`);
    out.push(`      cvssBand: ${jsString(entry.exemplar.cvssBand)},`);
    out.push(`      cvssNomenclature: ${jsString(entry.exemplar.cvssNomenclature)},`);
    out.push(`      aivssVector: ${jsString(entry.exemplar.aivssVector)},`);
    out.push(`      agenticEffectClass: ${jsString(entry.exemplar.agenticEffectClass)},`);
    out.push(`      agenticEffectClassStatus: ${jsString(entry.exemplar.agenticEffectClassStatus)},`);
    out.push('      metrics: {');
    for (const metric of METRIC_ORDER) {
      const m = entry.exemplar.metrics[metric];
      out.push(`        '${metric}': { value: '${m.value}', label: ${jsString(m.label)} },`);
    }
    out.push('      },');
    out.push(`      publiclyExposed: ${entry.exemplar.publiclyExposed === null ? 'null' : entry.exemplar.publiclyExposed},`);
    out.push(`      automatable: ${entry.exemplar.automatable === null ? 'null' : entry.exemplar.automatable},`);
    out.push(`      technicalImpact: ${jsString(entry.exemplar.technicalImpact)}`);
    out.push('    },');
    out.push('    source: {');
    out.push(`      repository: ${jsString(entry.source.repository)},`);
    out.push(`      commit: '${entry.source.commit}',`);
    out.push(`      path: ${jsString(entry.source.path)},`);
    out.push(`      aivssVersion: '${entry.source.aivssVersion}',`);
    out.push(`      rubricVersion: '${entry.source.rubricVersion}'`);
    out.push('    }');
    out.push('  },');
  }

  out.push('});');
  out.push('');
  out.push('/**');
  out.push(' * @type {string[]}');
  out.push(' */');
  out.push('const ASI_CLASS_IDS = Object.freeze(Object.keys(ASI_CATALOG));');
  out.push('');
  out.push('/**');
  out.push(' * The five categorical agentic metrics, in the AIVSS metric order.');
  out.push(' *');
  out.push(' * @type {string[]}');
  out.push(' */');
  out.push("const ASI_METRIC_ORDER = Object.freeze(['LC', 'CP', 'AP', 'RH', 'ES']);");
  out.push('');
  out.push('/**');
  out.push(' * Upstream attribution for the whole catalogue.');
  out.push(' *');
  out.push(' * @type {Object}');
  out.push(' */');
  out.push('const ASI_SOURCE = Object.freeze({');
  out.push('  project: \'OWASP AI Vulnerability Scoring System (AIVSS)\',');
  out.push('  aivssVersion: \'1.0\',');
  out.push('  aivssPublicationDate: \'2026-12-22\',');
  out.push(`  repository: ${jsString(`https://github.com/${REPO_OWNER}/${REPO_NAME}`)},`);
  out.push(`  commit: '${PINNED_SHA}',`);
  out.push('  specificationLicence: \'CC BY-SA 4.0\',');
  out.push('  calculatorLicence: \'Apache-2.0\'');
  out.push('});');
  out.push('');
  out.push('module.exports = {');
  out.push('  ASI_CATALOG,');
  out.push('  ASI_CLASS_IDS,');
  out.push('  ASI_METRIC_ORDER,');
  out.push('  ASI_SOURCE');
  out.push('};');
  out.push('');

  return out.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const sourceIndex = argv.indexOf('--source');
  const sourceDir = sourceIndex >= 0 ? argv[sourceIndex + 1] : null;
  if (sourceIndex >= 0 && !sourceDir) {
    console.error('[regenerate-asi] FATAL: --source needs a directory');
    process.exit(2);
  }

  if (!sourceDir && !check) {
    try {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
    } catch { /* the cache is an optimisation, not a requirement */ }
  }

  console.log(`[regenerate-asi] reading 10 upstream exemplars (AIVSS v1.0, commit ${PINNED_SHA.slice(0, 7)})`);

  const entries = [];
  for (const classId of CLASS_IDS) {
    const doc = await loadClassDocument(classId, sourceDir);
    if (!sourceDir) {
      try {
        fs.writeFileSync(
          path.join(CACHE_DIR, `${classId.toLowerCase()}.json`),
          JSON.stringify(doc, null, 2),
          'utf8'
        );
      } catch { /* the cache is an optimisation, not a requirement */ }
    }
    const entry = toCatalogEntry(classId, doc);
    entries.push(entry);
    console.log(`[regenerate-asi] ${entry.id}: ${entry.title}`);
  }

  const rendered = renderCatalogue(entries);

  if (check) {
    let existing = null;
    try {
      existing = fs.readFileSync(OUT_PATH, 'utf8');
    } catch {
      existing = null;
    }
    if (existing === null) {
      console.error(`[regenerate-asi] DRIFT: catalogue file missing at ${OUT_PATH}`);
      process.exit(1);
    }
    if (existing === rendered) {
      console.log('[regenerate-asi] DRIFT: none — catalogue file matches upstream.');
      process.exit(0);
    }
    console.error('[regenerate-asi] DRIFT: catalogue file out of sync with upstream.');
    console.error('  Run `node scripts/regenerate-asi-catalog.js` to refresh.');
    process.exit(1);
  }

  fs.writeFileSync(OUT_PATH, rendered, 'utf8');
  console.log(`[regenerate-asi] wrote ${OUT_PATH}`);
  console.log(`[regenerate-asi] classes: ${entries.length}`);
}

main().catch((err) => {
  console.error('[regenerate-asi] FATAL:', err.message);
  process.exit(1);
});
