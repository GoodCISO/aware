#!/usr/bin/env node
/**
 * Snapshot the AIDEFEND AI Defense Framework control catalogue into
 * `src/compliance/aidefend-catalog.js`.
 *
 * Per ADR-052 §D2 ("Source pinning"), this script:
 *   - Fetches the upstream AIDEFEND `data/data.json` from the PINNED release
 *     tag `v1.20261201` of https://github.com/edward-playground/aidefense-framework
 *     (NOT `main` — a moving target is not a pin).
 *   - Verifies the upstream artefact against the pinned SHA-256 recorded in
 *     this file. A mismatch is a hard failure: the catalogue is the
 *     load-bearing artefact behind every `defendsAgainst` claim AWARE makes,
 *     so an unpinned or drifted upstream must never be silently vendored.
 *   - Normalises the upstream `defendsAgainst` blocks. Upstream stores the
 *     display strings ("AML.T0051.001 LLM Prompt Injection: Indirect"); the
 *     identity is the leading token, matched against the upstream's own
 *     published threat catalogues (`data/integration/threat-catalogs/*.json`).
 *     Per upstream's `item_locator_rule`: "item_locator is
 *     '<external_id> <name>'. Match identity on external_id; never on the raw
 *     AIDEFEND string."
 *   - Emits only the FOUR frameworks upstream itself publishes as
 *     redistributable identifier lists (MITRE ATLAS, OWASP LLM Top 10 2026,
 *     OWASP ML Top 10 2023, OWASP Top 10 for Agentic Applications 2026).
 *     The other five frameworks (MAESTRO, NIST Adversarial ML, Cisco AI
 *     Security & Safety, Google SAIF 2.0 Risks, Databricks DASF 3.0) are
 *     DEFERRED upstream for exactly the reason we must not redistribute
 *     them: upstream's `data/integration/manifest.json` records that the
 *     "upstream license notice for redistributing the full identifier list"
 *     is not yet recorded in their `THIRD_PARTY_NOTICES.md`. Mirroring that
 *     decision keeps AWARE's licence posture clean.
 *   - Drops `'N/A'` items (upstream's marker for "no mapping in this
 *     framework"), because they are not crosswalk claims.
 *
 * Usage:
 *   node scripts/snapshot-aidefend-catalog.js              # fetch + emit
 *   node scripts/snapshot-aidefend-catalog.js --check      # verify only (exit 1 on drift)
 *   node scripts/snapshot-aidefend-catalog.js --from-file <path>
 *
 * Exit codes:
 *   0  — upstream verified, catalogue emitted (or already current under --check)
 *   1  — SHA-256 mismatch, upstream unreachable, or --check detected drift
 *   2  — upstream artefact structurally invalid (missing tactics/techniques)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const UPSTREAM_REPO = 'edward-playground/aidefense-framework';
const UPSTREAM_TAG = 'v1.20261201';
const UPSTREAM_DATA_PATH = 'data/data.json';
const UPSTREAM_DATA_URL =
  `https://raw.githubusercontent.com/${UPSTREAM_REPO}/${UPSTREAM_TAG}/${UPSTREAM_DATA_PATH}`;

// Pinned SHA-256 of `data/data.json` at tag `v1.20261201`.
// Verified 2026-12-02 against upstream's own
// `data/integration/manifest.json` → `source_data_json_sha256`
// (sha256:665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc).
const UPSTREAM_DATA_SHA256 =
  '665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc';

// The four frameworks upstream publishes as redistributable identifier
// lists. Order is the emission order (stable output → stable diffs).
const PUBLISHED_FRAMEWORKS = Object.freeze([
  'MITRE ATLAS',
  'OWASP LLM Top 10 2026',
  'OWASP ML Top 10 2023',
  'OWASP Top 10 for Agentic Applications 2026'
]);

// The frameworks upstream defers. We do NOT vendor their identifier lists.
const DEFERRED_FRAMEWORKS = Object.freeze([
  'MAESTRO',
  'NIST Adversarial Machine Learning 2025',
  'Cisco Integrated AI Security and Safety Framework',
  'Google Secure AI Framework 2.0 - Risks',
  'Databricks AI Security Framework 3.0'
]);

const CATALOG_PATH = path.join(
  __dirname, '..', 'src', 'compliance', 'aidefend-catalog.js'
);

function fetchBuffer(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error(`Too many redirects fetching ${url}`));
      return;
    }
    https
      .get(url, { headers: { 'user-agent': 'aware-snapshot-aidefend' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(fetchBuffer(res.headers.location, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      })
      .on('error', reject);
  });
}

function sha256(buf) {
  return require('crypto').createHash('sha256').update(buf).digest('hex');
}

/**
 * Split an upstream display string into its external ID.
 * Upstream format: "<external_id> <name>". The external ID is the leading
 * whitespace-delimited token. We accept it only when the token looks like an
 * identifier (contains ':' or '.'), which keeps a bare "N/A" from being
 * mistaken for an ID.
 */
function externalIdOf(item) {
  if (typeof item !== 'string') return null;
  const trimmed = item.trim();
  if (!trimmed || trimmed === 'N/A') return null;
  const sp = trimmed.indexOf(' ');
  const token = sp === -1 ? trimmed : trimmed.slice(0, sp);
  if (!token.includes(':') && !token.includes('.')) return null;
  return token;
}

function normaliseDefendsAgainst(blocks) {
  const out = [];
  for (const block of blocks || []) {
    if (!block || !block.framework) continue;
    if (!PUBLISHED_FRAMEWORKS.includes(block.framework)) continue;
    const ids = [];
    for (const item of block.items || []) {
      const id = externalIdOf(item);
      if (id && !ids.includes(id)) ids.push(id);
    }
    if (ids.length === 0) continue;
    out.push({ framework: block.framework, ids });
  }
  // Stable order: published-framework order, then first-seen id order.
  out.sort((a, b) => {
    const ai = PUBLISHED_FRAMEWORKS.indexOf(a.framework);
    const bi = PUBLISHED_FRAMEWORKS.indexOf(b.framework);
    return ai - bi;
  });
  return out;
}

function buildCatalog(data) {
  if (!data || !Array.isArray(data.tactics) || data.tactics.length === 0) {
    throw new Error('upstream artefact has no `tactics` array — structurally invalid');
  }
  const catalog = [];
  for (const tactic of data.tactics) {
    if (!tactic || !tactic.id || !Array.isArray(tactic.techniques)) continue;
    for (const tech of tactic.techniques) {
      if (!tech || !tech.id) continue;
      const family = {
        id: tech.id,
        name: tech.name,
        tactic: tactic.id,
        kind: 'family',
        parentId: null,
        defendsAgainst: normaliseDefendsAgainst(tech.defendsAgainst)
      };
      catalog.push(family);
      for (const sub of tech.subTechniques || []) {
        if (!sub || !sub.id) continue;
        catalog.push({
          id: sub.id,
          name: sub.name,
          tactic: tactic.id,
          kind: 'sub-technique',
          parentId: tech.id,
          defendsAgainst: normaliseDefendsAgainst(sub.defendsAgainst)
        });
      }
    }
  }
  return catalog;
}

function renderCatalog(catalog, dataVersion) {
  const lines = [];
  lines.push('// SPDX-License-Identifier: Apache-2.0');
  lines.push('// src/compliance/aidefend-catalog.js');
  lines.push('// AIDEFEND AI Defense Framework — vendored control catalogue.');
  lines.push('//');
  lines.push('// GENERATED FILE — do not hand-edit. Regenerate with:');
  lines.push('//   node scripts/snapshot-aidefend-catalog.js');
  lines.push('//');
  lines.push('// Per ADR-052 §D2 (source pinning):');
  lines.push(`//   upstream   https://github.com/${UPSTREAM_REPO}`);
  lines.push(`//   tag        ${UPSTREAM_TAG}`);
  lines.push(`//   artefact   ${UPSTREAM_DATA_PATH}`);
  lines.push(`//   dataVer    ${dataVersion}`);
  lines.push(`//   sha256     ${UPSTREAM_DATA_SHA256}`);
  lines.push('//');
  lines.push('// LICENCE (load-bearing — do not delete this block):');
  lines.push('//   AIDEFEND framework content and data are licensed under CC BY 4.0');
  lines.push('//   (https://aidefend.net/). The upstream repository\'s own software');
  lines.push('//   code is Apache-2.0. This file redistributes upstream DATA — control');
  lines.push('//   identifiers, names, tactic assignment, and the `defendsAgainst`');
  lines.push('//   crosswalk — under CC BY 4.0. Attribution: AIDEFEND™ AI Security');
  lines.push('//   Defense Framework, Edward Lee / Edward Lee (aidefend.net).');
  lines.push('//');
  lines.push('// SCOPE: only the four frameworks upstream publishes as redistributable');
  lines.push('// identifier lists are vendored. MAESTRO, NIST Adversarial ML, Cisco');
  lines.push('// AI Security & Safety, Google SAIF 2.0 Risks and Databricks DASF 3.0');
  lines.push('// are DEFERRED upstream (their redistribution licence notice is not yet');
  lines.push('// recorded upstream), so this file omits their identifier lists.');
  lines.push('//');
  lines.push('// Field provenance:');
  lines.push('//   id / name / tactic / kind / parentId  → upstream data.json');
  lines.push('//   defendsAgainst[].ids                   → upstream item_locator');
  lines.push('//                                            external_id (leading token),');
  lines.push('//                                            deduped, \'N/A\' dropped');
  lines.push('');
  lines.push("'use strict';");
  lines.push('');
  lines.push('/**');
  lines.push(' * @typedef {Object} AIDEFENDCatalogEntry');
  lines.push(' * @property {string} id              - e.g. \'AID-H-019\', \'AID-H-019.001\'');
  lines.push(' * @property {string} name            - upstream control name');
  lines.push(' * @property {string} tactic          - upstream tactic id (model/harden/');
  lines.push(' *                                        detect/isolate/deceive/evict/');
  lines.push(' *                                        restore)');
  lines.push(' * @property {string} kind            - \'family\' | \'sub-technique\'');
  lines.push(' * @property {string|null} parentId   - owning family id for sub-techniques');
  lines.push(' * @property {Object[]} defendsAgainst [{ framework, ids }] — verbatim');
  lines.push(' *                                        upstream crosswalk, normalised to');
  lines.push(' *                                        external ids');
  lines.push(' */');
  lines.push('');
  lines.push('const AIDEFEND_CATALOG = Object.freeze([');
  for (const e of catalog) {
    lines.push('  {');
    lines.push(`    id: ${JSON.stringify(e.id)},`);
    lines.push(`    name: ${JSON.stringify(e.name)},`);
    lines.push(`    tactic: ${JSON.stringify(e.tactic)},`);
    lines.push(`    kind: ${JSON.stringify(e.kind)},`);
    lines.push(`    parentId: ${e.parentId === null ? 'null' : JSON.stringify(e.parentId)},`);
    if (e.defendsAgainst.length === 0) {
      lines.push('    defendsAgainst: []');
    } else {
      lines.push('    defendsAgainst: [');
      e.defendsAgainst.forEach((f, i) => {
        const comma = i === e.defendsAgainst.length - 1 ? '' : ',';
        lines.push(`      { framework: ${JSON.stringify(f.framework)}, ids: ${JSON.stringify(f.ids)} }${comma}`);
      });
      lines.push('    ]');
    }
    lines.push('  },');
  }
  lines.push(']);');
  lines.push('');
  lines.push('/**');
  lines.push(' * Flat control-ID list (families + sub-techniques).');
  lines.push(' *');
  lines.push(' * @type {string[]}');
  lines.push(' */');
  lines.push('const AIDEFEND_CONTROL_IDS = Object.freeze(AIDEFEND_CATALOG.map((e) => e.id));');
  lines.push('');
  lines.push('/**');
  lines.push(' * Family (top-level control) IDs only.');
  lines.push(' *');
  lines.push(' * @type {string[]}');
  lines.push(' */');
  lines.push('const AIDEFEND_FAMILY_IDS = Object.freeze(');
  lines.push('  AIDEFEND_CATALOG.filter((e) => e.kind === \'family\').map((e) => e.id)');
  lines.push(');');
  lines.push('');
  lines.push('/**');
  lines.push(' * Upstream catalogue version + provenance (surfaced in /health and in');
  lines.push(' * the compliance report so an operator can see what was pinned).');
  lines.push(' */');
  lines.push('const AIDEFEND_CATALOG_VERSION = Object.freeze({');
  lines.push(`  source: 'https://github.com/${UPSTREAM_REPO}',`);
  lines.push(`  tag: ${JSON.stringify(UPSTREAM_TAG)},`);
  lines.push(`  artefact: ${JSON.stringify(UPSTREAM_DATA_PATH)},`);
  lines.push(`  dataVersion: ${JSON.stringify(dataVersion)},`);
  lines.push(`  sha256: ${JSON.stringify(UPSTREAM_DATA_SHA256)},`);
  lines.push("  licence: 'CC BY 4.0 (data)',");
  lines.push("  attribution: 'AIDEFEND AI Security Defense Framework (aidefend.net) — Edward Lee. Framework content and data licensed under CC BY 4.0.',");
  lines.push('  publishedFrameworks: Object.freeze([');
  for (const f of PUBLISHED_FRAMEWORKS) {
    lines.push(`    ${JSON.stringify(f)},`);
  }
  lines.push('  ]),');
  lines.push('  deferredFrameworks: Object.freeze([');
  for (const f of DEFERRED_FRAMEWORKS) {
    lines.push(`    ${JSON.stringify(f)},`);
  }
  lines.push('  ])');
  lines.push('});');
  lines.push('');
  lines.push('module.exports = {');
  lines.push('  AIDEFEND_CATALOG,');
  lines.push('  AIDEFEND_CONTROL_IDS,');
  lines.push('  AIDEFEND_FAMILY_IDS,');
  lines.push('  AIDEFEND_CATALOG_VERSION');
  lines.push('};');
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const fromFileIdx = args.indexOf('--from-file');
  const fromFile = fromFileIdx !== -1 ? args[fromFileIdx + 1] : null;

  let raw;
  if (fromFile) {
    raw = fs.readFileSync(fromFile);
  } else {
    try {
      raw = await fetchBuffer(UPSTREAM_DATA_URL);
    } catch (err) {
      process.stderr.write(`FATAL: cannot fetch upstream catalogue: ${err.message}\n`);
      process.exit(1);
    }
  }

  const digest = sha256(raw);
  if (digest !== UPSTREAM_DATA_SHA256) {
    process.stderr.write(
      `FATAL: upstream artefact SHA-256 mismatch.\n` +
      `  expected ${UPSTREAM_DATA_SHA256}\n` +
      `  actual   ${digest}\n` +
      `  The pinned upstream tag ${UPSTREAM_TAG} changed. Do NOT vendor an\n` +
      `  unpinned artefact — bump the pin deliberately (new catalogue file,\n` +
      `  new AWARE release) per ADR-052 §D2.\n`
    );
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(raw.toString('utf8'));
  } catch (err) {
    process.stderr.write(`FATAL: upstream artefact is not valid JSON: ${err.message}\n`);
    process.exit(2);
  }

  const catalog = buildCatalog(data);
  const rendered = renderCatalog(catalog, data.version.dataVersion);

  if (checkOnly) {
    let current = null;
    try {
      current = fs.readFileSync(CATALOG_PATH, 'utf8');
    } catch (_e) {
      /* missing */
    }
    if (current === rendered) {
      process.stdout.write(`OK: catalogue is current at ${data.version.dataVersion}\n`);
      process.exit(0);
    }
    process.stderr.write(
      'DRIFT: src/compliance/aidefend-catalog.js differs from the pinned upstream.\n' +
      `  upstream dataVersion ${data.version.dataVersion}\n` +
      '  run: node scripts/snapshot-aidefend-catalog.js\n'
    );
    process.exit(1);
  }

  fs.writeFileSync(CATALOG_PATH, rendered, 'utf8');
  process.stdout.write(
    `Wrote ${CATALOG_PATH}\n` +
    `  upstream tag   ${UPSTREAM_TAG}\n` +
    `  dataVersion    ${data.version.dataVersion}\n` +
    `  sha256         ${digest}\n` +
    `  entries        ${catalog.length}\n` +
    `  frameworks     ${PUBLISHED_FRAMEWORKS.length} published, ${DEFERRED_FRAMEWORKS.length} deferred\n`
  );
}

main().catch((err) => {
  process.stderr.write(`FATAL: ${err.stack || err.message}\n`);
  process.exit(2);
});
