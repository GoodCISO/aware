#!/usr/bin/env node
/**
 * ADR-089 §D9.5 — the completeness checker.
 *
 * Eight numbered properties (P1..P8). Each compares two artefacts that a
 * reviewer can read without running the product: the ADR text and the
 * catalogue/mapper modules. Run from the repo root:
 *
 *   node scripts/check-adr-089-d9-completeness.js
 *
 * Exit 0 = every property holds (P8 is expected to FAIL until the
 * catalogue card re-words the six gap-row regulatoryContext strings; see
 * ADR-089 §D9.5 and "Out of scope" item 5). Exit 1 = a property broke.
 *
 * This script READS. It never writes.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ADR_PATH = path.join(ROOT, 'docs/adr/ADR-089-aware-fca-ai-agents-guidance-coverage.md');

const cat = require(path.join(ROOT, 'src/compliance/fca-ai-agents-catalog.js'));
const mapper = require(path.join(ROOT, 'src/compliance/fca-ai-agents-mapper.js'));
const { deriveRuleShapes } = require(path.join(ROOT, 'src/compliance/fca-rule-shapes.js'));

const CONTROLS = cat.FCA_AI_AGENTS_CONTROLS;
const RULE_TABLE = mapper.RULE_TABLE;
const adr = fs.readFileSync(ADR_PATH, 'utf8');

// The rule -> record-shape map, DERIVED from the mapper's own predicates
// (src/compliance/fca-rule-shapes.js). P11 uses it so the "absent shape" a
// zero count must name is the shape the CODE reads, not a hand-kept list of
// words.
const SHAPES = deriveRuleShapes({ ruleTable: RULE_TABLE });

// The three kinds of reason a zero count may carry (ADR-089 §D9.5 P11).
// These are the KINDS, not the shapes — the shapes are derived (SHAPES).
const REASON_KINDS = [
  /ABSENT RECORD SHAPE|absent shape/i,
  /not wired|unwired/i,
  /TRAFFIC fact|traffic/i
];

const results = [];
function check(id, name, ok, detail) {
  results.push({ id, name, ok, detail });
}

// ---------------------------------------------------------------- P1
{
  const withRule = new Set();
  for (const cs of Object.values(RULE_TABLE)) for (const c of cs) withRule.add(c.id);
  const disagreements = [];
  for (const [id, e] of Object.entries(CONTROLS)) {
    const has = withRule.has(id);
    const isGap = e.awareness === 'gap';
    if (has === isGap) {
      disagreements.push(`${id} (awareness=${e.awareness}, ${has ? 'has rule' : 'no rule'})`);
    }
  }
  check('P1', 'rule set and awareness field are exactly complementary',
    disagreements.length === 0,
    disagreements.length === 0
      ? `${withRule.size} controls with a rule, ${Object.keys(CONTROLS).length - withRule.size} without`
      : `disagreements: ${disagreements.join(', ')}`);
}

// ---------------------------------------------------------------- P2
{
  const leaks = [];
  for (const [rule, cs] of Object.entries(RULE_TABLE)) {
    for (const c of cs) {
      if (CONTROLS[c.id] && CONTROLS[c.id].awareness === 'gap') leaks.push(`${rule} -> ${c.id}`);
    }
  }
  check('P2', 'no rule emits a control the catalogue marks gap',
    leaks.length === 0, leaks.length === 0 ? '0 leaks' : `leaks: ${leaks.join(', ')}`);
}

// ---------------------------------------------------------------- P3
{
  const section = adr.split('#### D9.2 — the rule table')[1].split('#### D9.3')[0];
  const adrRules = new Map();
  for (const line of section.split('\n')) {
    const m = line.match(/^\| `([a-z0-9-]+)` \|.*?\| ((?:[^|]*))\| ([HM])[^|]*\|$/);
    if (!m) continue;
    const ids = [...m[2].matchAll(/FCA-AG-([A-Z0-9]+)/g)].map(x => x[1]).sort();
    adrRules.set(m[1], ids);
  }
  const mismatches = [];
  for (const [rule, cs] of Object.entries(RULE_TABLE)) {
    const a = (adrRules.get(rule) || []).join(',');
    const b = cs.map(c => c.id.replace('FCA-AG-', '')).sort().join(',');
    if (a !== b) mismatches.push(`${rule}: ADR=${a || '(none)'} mapper=${b}`);
  }
  check('P3', 'each rule emitted-control list matches the ADR D9.2 table row',
    mismatches.length === 0,
    mismatches.length === 0 ? `0 mismatches across ${Object.keys(RULE_TABLE).length} rules`
      : `mismatches: ${mismatches.join(' | ')}`);
}

// ---------------------------------------------------------------- P4
{
  const section = adr.split('#### D9.2 — the rule table')[1].split('#### D9.3')[0];
  const adrNames = new Set([...section.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map(m => m[1]));
  const mapNames = new Set(Object.keys(RULE_TABLE));
  const onlyAdr = [...adrNames].filter(n => !mapNames.has(n));
  const onlyMap = [...mapNames].filter(n => !adrNames.has(n));
  check('P4', 'rule names in ADR D9.2 and the mapper RULE_TABLE are the same set',
    onlyAdr.length === 0 && onlyMap.length === 0,
    onlyAdr.length === 0 && onlyMap.length === 0 ? `${mapNames.size} rules, same set`
      : `only in ADR: ${onlyAdr.join(',')} | only in mapper: ${onlyMap.join(',')}`);
}

// ---------------------------------------------------------------- P5
{
  const bad = [];
  for (const [rule, cs] of Object.entries(RULE_TABLE)) {
    for (const c of cs) {
      const e = CONTROLS[c.id];
      if (!e) { bad.push(`${c.id} missing from catalogue`); continue; }
      const expected = c.confidence === 'H' ? 'mapped' : 'partial';
      if (e.awareness !== expected) bad.push(`${c.id} awareness=${e.awareness} expected=${expected}`);
      if (e.crosswalkConfidence !== c.confidence) {
        bad.push(`${c.id} crosswalkConfidence=${e.crosswalkConfidence} rule=${c.confidence}`);
      }
    }
  }
  check('P5', 'rule confidence equals catalogue crosswalkConfidence, H->mapped / M->partial',
    bad.length === 0, bad.length === 0 ? '0 mismatches' : `mismatches: ${bad.join(', ')}`);
}

// ---------------------------------------------------------------- P6
{
  const derived = cat.deriveAwarenessBreakdown(CONTROLS);
  const exported = cat.FCA_AI_AGENTS_AWARENESS_BREAKDOWN;
  const ok = JSON.stringify(derived) === JSON.stringify(exported)
    && derived.mapped === 4 && derived.partial === 7 && derived.gap === 20 && derived.total === 31;
  check('P6', 'awareness breakdown is derived and equals 4/7/20/31',
    ok, `derived=${JSON.stringify(derived)} exported=${JSON.stringify(exported)}`);
}

// ---------------------------------------------------------------- P7
{
  let pos = 0, anti = 0;
  for (const e of Object.values(CONTROLS)) (e.polarity === 'positive' ? pos++ : anti++);
  const family = {};
  for (const id of Object.keys(CONTROLS)) {
    const fam = id.replace('FCA-AG-', '').replace(/\d+$/, '');
    family[fam] = (family[fam] || 0) + 1;
  }
  const famOk = family.P === 9 && family.PX === 7 && family.F === 8 && family.FX === 7;
  const ok = pos === 17 && anti === 14 && famOk && Object.keys(CONTROLS).length === 31;
  check('P7', 'polarity split is 17 positive / 14 anti-pattern; family split 9/7/8/7',
    ok, `polarity=${pos}/${anti} families=${JSON.stringify(family)}`);
}

// ---------------------------------------------------------------- P8
{
  const CLAIM = /observable|evidences|evidenced|most directly|gates directly|sees credentials/;
  const bad = [];
  for (const [id, e] of Object.entries(CONTROLS)) {
    if (e.awareness !== 'gap') continue;
    if (CLAIM.test(e.regulatoryContext || '')) {
      bad.push(`${id}: "${e.regulatoryContext}"`);
    }
  }
  check('P8', 'no gap-row regulatoryContext asserts the theme IS observable/evidenced',
    bad.length === 0,
    bad.length === 0 ? '0 offenders'
      : `${bad.length} offenders (catalogue card work, ADR-089 "Out of scope" item 5):\n    - ${bad.join('\n    - ')}`);
}

// ---------------------------------------------------------------- P9
{
  // ADR D3's own table: the confidence letter per control.
  const d3 = adr.split('### D3 —')[1].split('### D4 —')[0];
  const d3conf = new Map();
  for (const line of d3.split('\n')) {
    const m = line.match(/^\| `(FCA-AG-[A-Z0-9]+)` \| (.*?) \| (G|H|M|L) \|$/);
    if (m) d3conf.set(m[1], m[3]);
  }
  // ADR D9.3's disposition tables: the confidence letter they claim.
  //
  // ROW SELECTOR: the two D9.3 tables have DIFFERENT column orders, so a
  // fixed cell index reads the wrong cell on one of them (a fixed index
  // compares 13 rows and misses the other 4 — a VACUOUS check). The
  // disposition cell is identified by CONTENT instead:
  //   - the cell containing the disposition arrow `→`, else
  //   - the cell matching `mapped (H)` / `partial (M)` (the "kept a rule" table).
  // The confidence letter is then read from THAT cell, with backticks
  // stripped. The number of rows actually compared is reported, so a
  // selector that silently matches nothing cannot pass.
  const d93 = adr.split('#### D9.3 —')[1].split('#### D9.4')[0];
  const bad = [];
  let compared = 0;
  for (const line of d93.split('\n')) {
    if (!line.startsWith('| `FCA-AG-')) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
    const idm = cells[0].match(/`(FCA-AG-[A-Z0-9]+)`/);
    if (!idm) continue;
    const cid = idm[1];
    let cell = cells.find(c => c.includes('→'));
    if (!cell) cell = cells.find(c => /^(mapped|partial) \([HML]\)$/.test(c.replace(/`/g, '')));
    if (!cell) continue;
    const cm = cell.replace(/`/g, '').match(/\(([GHLM])\)/);
    if (!cm) continue;
    compared++;
    if (d3conf.get(cid) !== cm[1]) {
      bad.push(`${cid}: D9.3 says (${cm[1]}), D3 says (${d3conf.get(cid) || 'absent'})`);
    }
  }
  check('P9', 'D9.3 disposition column agrees with the D3 table row for every control',
    bad.length === 0 && d3conf.size === 31 && compared >= 17,
    bad.length === 0
      ? `0 disagreements over ${d3conf.size} D3 rows (${compared} disposition rows compared)`
      : `disagreements: ${bad.join(' | ')} (${compared} rows compared)`);
}

// ---------------------------------------------------------------- P10
{
  // §D5's paraphrase-drift measurement: the longest contiguous token run
  // shared between a catalogue `description` and its FCA-D2 heading.
  // The headings live in the evidence brief, so this property needs the
  // brief — if the brief is absent, the property is SKIPPED (reported as
  // such), never silently passed.
  const briefPath = path.join(ROOT, 'docs/research/fca-ai-agents-guidance-2026-12-05.md');
  if (!fs.existsSync(briefPath)) {
    check('P10', 'description drift vs the FCA heading (>=5 contiguous tokens)',
      true, 'SKIPPED — the evidence brief is not present; the property cannot be measured here');
  } else {
    const lines = fs.readFileSync(briefPath, 'utf8').split('\n');
    const at = lines.findIndex(l => l.startsWith('D2 is the closest'));
    // Extract the 31 D2 headings: the fenced spine under "D2 is the closest".
    const heads = [];
    let cur = null, inBlock = false;
    for (let i = at; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!inBlock) { if (t.startsWith('```')) inBlock = true; continue; }
      if (t.startsWith('```')) break;
      if (t.startsWith('- ')) { if (cur) heads.push(cur); cur = t.slice(2); }
      else if (t && cur !== null) cur += ' ' + t;
    }
    if (cur) heads.push(cur);

    const order = [];
    for (let i = 1; i <= 9; i++) order.push(`FCA-AG-P0${i}`);
    for (let i = 1; i <= 7; i++) order.push(`FCA-AG-PX0${i}`);
    for (let i = 1; i <= 8; i++) order.push(`FCA-AG-F0${i}`);
    for (let i = 1; i <= 7; i++) order.push(`FCA-AG-FX0${i}`);

    const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
    const maxContig = (a, b) => {
      const A = norm(a), B = norm(b);
      let best = 0;
      for (let i = 0; i < A.length; i++) {
        for (let j = 0; j < B.length; j++) {
          let k = 0;
          while (i + k < A.length && j + k < B.length && A[i + k] === B[j + k]) k++;
          if (k > best) best = k;
        }
      }
      return best;
    };

    if (heads.length !== 31) {
      check('P10', 'description drift vs the FCA heading (>=5 contiguous tokens)',
        false, `the brief's D2 spine yielded ${heads.length} headings, expected 31 — the comparison population is wrong`);
    } else {
      const drifted = [], anti = [];
      for (let k = 0; k < 31; k++) {
        const cid = order[k], e = CONTROLS[cid];
        if (!e) continue;
        const d = maxContig(heads[k], e.description);
        if (d >= 5) { drifted.push(`${cid}:${d}`); if (e.polarity === 'antipattern') anti.push(cid); }
      }
      // §D5 states: 15 controls at >=5 tokens, 5 of them anti-pattern.
      const ok = drifted.length === 15 && anti.length === 5;
      check('P10', 'description drift vs the FCA heading (>=5 contiguous tokens)',
        ok, ok
          ? `15 controls at >=5 tokens, 5 anti-pattern — as §D5 states`
          : `drift set changed: ${drifted.length} controls at >=5 tokens (${drifted.join(', ')}), ${anti.length} anti-pattern — §D5 says 15 / 5`);
    }
  }
}

// ---------------------------------------------------------------- P11
{
  // Card `t_5bb37679`. THE PROPERTY THIS CARD WAS FILED AGAINST.
  //
  // "The rule exists" and "the rule has fired" are DIFFERENT facts, and
  // until now only the first one was recorded. A control can carry a
  // perfectly-formed rule whose predicate is UNSATISFIABLE on every record
  // that exists — and the catalogue would still say `mapped`/H.
  //
  // This property checks that every rule-bearing control carries a
  // `reachability` receipt, and that the receipt is HONEST about the
  // direction of the evidence:
  //
  //   - a control whose rule fires on live records MUST say so
  //     (firesOnLiveRecords > 0);
  //   - a control whose rule fires on NO live records MUST say why
  //     (a note that names the absent shape, the unwired producer, or the
  //     traffic fact) — a bare zero with no reason is the failure mode this
  //     property exists to prevent;
  //   - the receipt's `rules` must be the rules the mapper's RULE_TABLE
  //     actually assigns to that control.
  //
  // The live-chain counts are NOT recomputed here — the chain is a live
  // artefact and a checker that reads it would fail for reasons that have
  // nothing to do with the ADR's correctness. The counts are a MEASURED
  // receipt (2026-12-09, 322,832 records, the mapper's own `classify()`);
  // what this property checks is that the receipt EXISTS and that it is
  // consistent with the artefacts in the repo.
  const withRule = new Set();
  for (const cs of Object.values(RULE_TABLE)) for (const c of cs) withRule.add(c.id);

  const missing = [];
  const zeroWithoutReason = [];
  const ruleMismatch = [];
  let checked = 0;

  for (const id of withRule) {
    const entry = CONTROLS[id];
    if (!entry) continue;
    const r = entry.reachability;
    if (!r) { missing.push(id); continue; }
    checked++;
    if (!Array.isArray(r.rules) || r.rules.length === 0) {
      ruleMismatch.push(`${id}: reachability.rules is empty`);
    } else {
      const actual = Object.entries(RULE_TABLE)
        .filter(([, cs]) => cs.some(c => c.id === id))
        .map(([n]) => n).sort();
      const claimed = r.rules.slice().sort();
      if (JSON.stringify(actual) !== JSON.stringify(claimed)) {
        ruleMismatch.push(`${id}: reachability.rules=[${claimed}] but RULE_TABLE has [${actual}]`);
      }
    }
    if (typeof r.firesOnLiveRecords !== 'number' || r.firesOnLiveRecords < 0) {
      ruleMismatch.push(`${id}: reachability.firesOnLiveRecords is not a count`);
      continue;
    }
    if (r.firesOnLiveRecords === 0) {
      // A zero must be EXPLAINED. The reason the note must name is the
      // ABSENT SHAPE — the record type the rule reads, DERIVED from the
      // mapper's own predicate (SHAPES.byControl), so the check follows the
      // code instead of a hand-kept word list.
      //
      // The note must name the shape (e.g. `acs_receipt`) AND say which of
      // the three reasons it is: the absent shape, the unwired producer, or
      // the traffic fact. A note that names the shape but no reason is
      // still a shrug.
      const shapes = SHAPES.byControl.get(id) || [];
      const note = String(r.note || '');
      const namesShape = shapes.length === 0
        ? false
        : shapes.some(s => note.includes(s));
      if (!namesShape) {
        zeroWithoutReason.push(
          `${id}: firesOnLiveRecords is 0 and the note does not name the absent shape `
          + `[${shapes.join(', ') || 'underivable'}]`
        );
      } else if (!REASON_KINDS.some(re => re.test(note))) {
        zeroWithoutReason.push(
          `${id}: firesOnLiveRecords is 0, the note names the shape, but names no reason `
          + '(one of: absent shape, unwired producer, traffic fact)'
        );
      }
    }
    if (typeof r.note !== 'string' || r.note.trim().length < 20) {
      zeroWithoutReason.push(`${id}: reachability.note is empty or too short to be a receipt`);
    }
  }

  // The receipt's own shape fields must agree with the DERIVED shape map.
  const shapeMismatch = [];
  for (const id of withRule) {
    const entry = CONTROLS[id];
    if (!entry || !entry.reachability) continue;
    const derived = (SHAPES.byControl.get(id) || []).slice().sort();
    const claimed = Array.isArray(entry.reachability.candidateActionTypes)
      ? entry.reachability.candidateActionTypes.slice().sort()
      : null;
    if (claimed === null) {
      shapeMismatch.push(`${id}: reachability.candidateActionTypes is absent`);
    } else if (JSON.stringify(derived) !== JSON.stringify(claimed)) {
      shapeMismatch.push(
        `${id}: reachability.candidateActionTypes=[${claimed}] but the mapper's predicate reads [${derived}]`
      );
    }
    // A candidate population of 0 with a non-zero fire count is a
    // contradiction; and a population smaller than the fire count is worse.
    const pop = entry.reachability.candidatePopulation;
    const fires = entry.reachability.firesOnLiveRecords;
    if (typeof pop === 'number' && typeof fires === 'number' && fires > pop) {
      shapeMismatch.push(`${id}: firesOnLiveRecords=${fires} exceeds candidatePopulation=${pop}`);
    }
  }

  const bad = [
    ...missing.map(id => `${id}: no reachability receipt`),
    ...ruleMismatch,
    ...zeroWithoutReason,
    ...shapeMismatch,
  ];
  check('P11', 'every rule-bearing control carries a reachability receipt, and a zero count is explained',
    bad.length === 0 && checked === withRule.size
      && Object.keys(SHAPES.unresolved).length === 0
      && Object.keys(SHAPES.disagreements).length === 0,
    bad.length === 0
      ? `${checked} rule-bearing controls, each with a reachability receipt; every zero count names its absent shape and its reason; every receipt's shape matches the mapper's predicate`
      : `problems: ${bad.join(' | ')} (${checked}/${withRule.size} checked)`);
}

// ---------------------------------------------------------------- report
let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id}  ${r.name}`);
  console.log(`      ${r.detail}`);
}
console.log(`\n${results.length - failed}/${results.length} properties hold.`);

// P8 is a KNOWN, ACCEPTED failure until the catalogue card lands.
const knownFailures = results.filter(r => !r.ok).map(r => r.id);
const onlyKnown = knownFailures.every(id => id === 'P8');
console.log(knownFailures.length === 0
  ? 'RESULT: CLEAN'
  : (onlyKnown
    ? `RESULT: CLEAN except the known P8 catalogue-card gap (${knownFailures.join(', ')})`
    : `RESULT: BROKEN — unexpected failure(s): ${knownFailures.join(', ')}`));

process.exit(onlyKnown ? 0 : 1);
