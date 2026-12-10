// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/fca-ai-agents-catalog.test.js
//
// Per ADR-089 — the catalogue-integrity and structural-guard tests.
//
//   - All 31 control IDs present, from the ADR-089 §D2 minted scheme only.
//   - Family counts 9 / 7 / 8 / 7 = 31; polarity per family.
//   - Every entry carries { name, description, polarity, awareness,
//     awareComponents, crosswalkConfidence, relatedObligations,
//     regulatoryContext, reference, sourceStatus, regulatorText,
//     sourceVerifiedAt }.
//   - R-D1.1 (amended): NO control description / name / relatedObligations /
//     regulatoryContext contains binding-requirement language.
//     NEGATIVE CONTROL: inject such a string, confirm the scan goes RED,
//     restore, confirm GREEN.
//   - awarenessBreakdown is DERIVED from the catalogue (4 / 7 / 20 / 31) and
//     the framework entry's breakdown equals the derived value.
//   - Every AWARE component referenced by a control exists in
//     AWARE_COMPONENT_MAPPINGS, and every component's FCA_AI_AGENTS row
//     resolves back through componentCoversControl.
//   - The framework entry carries the ADR-089 §D1 / §D5 discriminator fields.
//   - The catalogue is frozen (no runtime mutation).
//
// pattern: node:test + node:assert (matches sibling test files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS,
  FCA_AI_AGENTS_AWARENESS_BREAKDOWN,
  FCA_AI_AGENTS_PROVENANCE,
  FCA_AI_AGENTS_SOURCE_CAVEAT,
  findBindingLanguage,
  deriveAwarenessBreakdown
} = require('../../../src/compliance/fca-ai-agents-catalog');
const {
  FRAMEWORKS,
  AWARE_COMPONENT_MAPPINGS,
  getFrameworkMapper
} = require('../../../src/compliance/framework-mapper');

// ---------------------------------------------------------------------------
// Expected universe — pinned by ADR-089 §D2.
// ---------------------------------------------------------------------------

const EXPECTED_CONTROL_IDS = [
  'FCA-AG-P01', 'FCA-AG-P02', 'FCA-AG-P03', 'FCA-AG-P04', 'FCA-AG-P05',
  'FCA-AG-P06', 'FCA-AG-P07', 'FCA-AG-P08', 'FCA-AG-P09',
  'FCA-AG-PX01', 'FCA-AG-PX02', 'FCA-AG-PX03', 'FCA-AG-PX04', 'FCA-AG-PX05',
  'FCA-AG-PX06', 'FCA-AG-PX07',
  'FCA-AG-F01', 'FCA-AG-F02', 'FCA-AG-F03', 'FCA-AG-F04', 'FCA-AG-F05',
  'FCA-AG-F06', 'FCA-AG-F07', 'FCA-AG-F08',
  'FCA-AG-FX01', 'FCA-AG-FX02', 'FCA-AG-FX03', 'FCA-AG-FX04', 'FCA-AG-FX05',
  'FCA-AG-FX06', 'FCA-AG-FX07'
];

// The 20 genuine gaps (ADR-089 §D3 / §D4) — all confidence G.
// Revised 2026-12-08 (card `t_7c7659a6`): thirteen controls moved to
// `gap` because the rule that reached them named an event type with no
// producer (ADR-089 §D9.3). The gap set is now DERIVED below from the
// catalogue, and this list is the expected value it is checked against.
const EXPECTED_GAP = [
  'FCA-AG-P01', 'FCA-AG-P03', 'FCA-AG-P04',
  'FCA-AG-P05', 'FCA-AG-P06', 'FCA-AG-P07',
  'FCA-AG-PX01', 'FCA-AG-PX02', 'FCA-AG-PX03',
  'FCA-AG-PX04', 'FCA-AG-PX06', 'FCA-AG-F04',
  'FCA-AG-F05', 'FCA-AG-F08', 'FCA-AG-FX01',
  'FCA-AG-FX02', 'FCA-AG-FX04', 'FCA-AG-FX05',
  'FCA-AG-FX06', 'FCA-AG-FX07',
];

// The 4 strong rows (confidence H).
const EXPECTED_MAPPED = [
  'FCA-AG-P08', 'FCA-AG-F02', 'FCA-AG-F03',
  'FCA-AG-F07',
];

// The fourteen AWARE components the ADR-089 §D3 mapping table names.
const EXPECTED_COMPONENTS = [
  'agent-registry', 'anomaly-detection', 'compliance-mapping', 'identity-provider',
  'kill-switch', 'permission-model', 'sandbox-policies', 'security-heuristic',
  'tool-access-control', 'tool-observation-proxy',
];

// ---------------------------------------------------------------------------
// Catalogue integrity
// ---------------------------------------------------------------------------

test('catalogue carries exactly the 31 ADR-089 §D2 control IDs', () => {
  assert.strictEqual(FCA_AI_AGENTS_CONTROL_IDS.length, 31);
  assert.deepStrictEqual(
    FCA_AI_AGENTS_CONTROL_IDS.slice().sort(),
    EXPECTED_CONTROL_IDS.slice().sort()
  );
});

test('no control ID exists outside the ADR-089 minted scheme', () => {
  const scheme = /^FCA-AG-(P|PX|F|FX)\d{2}$/;
  for (const id of FCA_AI_AGENTS_CONTROL_IDS) {
    assert.match(id, scheme, `control ID outside the minted scheme: ${id}`);
  }
});

test('family counts are 9 provider / 7 provider anti / 8 firm / 7 firm anti', () => {
  const counts = { P: 0, PX: 0, F: 0, FX: 0 };
  for (const id of FCA_AI_AGENTS_CONTROL_IDS) {
    const family = id.replace('FCA-AG-', '').replace(/\d+$/, '');
    assert.ok(Object.prototype.hasOwnProperty.call(counts, family), `unknown family: ${id}`);
    counts[family] += 1;
  }
  assert.deepStrictEqual(counts, { P: 9, PX: 7, F: 8, FX: 7 });
});

test('the X infix is the anti-pattern marker — polarity follows the family', () => {
  for (const [id, entry] of Object.entries(FCA_AI_AGENTS_CONTROLS)) {
    const family = id.replace('FCA-AG-', '').replace(/\d+$/, '');
    const expectedPolarity = (family === 'PX' || family === 'FX') ? 'antipattern' : 'positive';
    assert.strictEqual(
      entry.polarity, expectedPolarity,
      `${id} polarity ${entry.polarity} does not match family ${family}`
    );
  }
});

test('every control carries the full entry shape', () => {
  for (const [id, entry] of Object.entries(FCA_AI_AGENTS_CONTROLS)) {
    assert.strictEqual(typeof entry.name, 'string', `${id}.name`);
    assert.ok(entry.name.length > 0, `${id}.name is empty`);
    assert.strictEqual(typeof entry.description, 'string', `${id}.description`);
    assert.ok(entry.description.length > 0, `${id}.description is empty`);
    assert.ok(['positive', 'antipattern'].includes(entry.polarity), `${id}.polarity`);
    assert.ok(['mapped', 'partial', 'gap'].includes(entry.awareness), `${id}.awareness`);
    assert.ok(Array.isArray(entry.awareComponents), `${id}.awareComponents`);
    assert.ok(['H', 'M', 'L', 'G'].includes(entry.crosswalkConfidence), `${id}.crosswalkConfidence`);
    assert.ok(Array.isArray(entry.relatedObligations), `${id}.relatedObligations`);
    assert.strictEqual(typeof entry.regulatoryContext, 'string', `${id}.regulatoryContext`);
    assert.strictEqual(typeof entry.reference, 'string', `${id}.reference`);
    assert.strictEqual(entry.sourceStatus, 'VERIFIED', `${id}.sourceStatus`);
    assert.strictEqual(entry.regulatorText, null, `${id}.regulatorText must be null`);
    assert.strictEqual(entry.sourceVerifiedAt, '2026-12-05', `${id}.sourceVerifiedAt`);
  }
});

test('the catalogue is frozen — no runtime mutation', () => {
  assert.ok(Object.isFrozen(FCA_AI_AGENTS_CONTROLS));
  assert.ok(Object.isFrozen(FCA_AI_AGENTS_CONTROL_IDS));
});

// ---------------------------------------------------------------------------
// R-D1.1 — the binding-language guard over the CATALOGUE (not only the renderer)
// ---------------------------------------------------------------------------

test('no control description, name, relatedObligations or regulatoryContext asserts a binding requirement', () => {
  const hits = findBindingLanguage(FCA_AI_AGENTS_CONTROLS);
  assert.deepStrictEqual(
    hits, [],
    `binding-requirement language found in the catalogue: ${JSON.stringify(hits, null, 2)}`
  );
});

test('NEGATIVE CONTROL — injecting binding language into a description makes the scan go red', () => {
  const corrupted = JSON.parse(JSON.stringify(FCA_AI_AGENTS_CONTROLS));
  corrupted['FCA-AG-P01'].description =
    'The firm must ensure the agent holds the appropriate FCA permission before launch.';

  const hits = findBindingLanguage(corrupted);
  assert.ok(hits.length > 0, 'the guard did not fire on injected binding language');
  assert.strictEqual(hits[0].id, 'FCA-AG-P01');
  assert.strictEqual(hits[0].field, 'description');

  // The real catalogue is still clean — the corruption was on a copy.
  assert.deepStrictEqual(findBindingLanguage(FCA_AI_AGENTS_CONTROLS), []);
});

test('the rendered control surface carries no REQUIRED / MANDATORY vocabulary', () => {
  const framework = FRAMEWORKS.FCA_AI_AGENTS;
  const mapper = getFrameworkMapper();
  const controls = mapper.getFrameworkControls('FCA_AI_AGENTS');
  assert.strictEqual(controls.length, 31);

  const forbidden = /\bREQUIRED\b|\bMANDATORY\b|\bbinding\b/i;
  for (const ctrl of controls) {
    const rendered = [
      ctrl.id, ctrl.categoryName, ctrl.description,
      ctrl.regulatoryContext,
      ...(ctrl.relatedObligations || [])
    ].join(' ');
    assert.ok(
      !forbidden.test(rendered),
      `control ${ctrl.id} renders binding vocabulary: ${rendered}`
    );
  }
  assert.strictEqual(framework.binding, 'advisory');
  assert.ok(
    /advisory good practice, not a regulatory requirement/i.test(framework.scopeNote),
    'the scope note must carry the standing advisory caveat'
  );
});

// ---------------------------------------------------------------------------
// Awareness breakdown — computed, not asserted
// ---------------------------------------------------------------------------

test('the awareness breakdown is derived from the catalogue: 4 / 7 / 20 / 31', () => {
  const derived = deriveAwarenessBreakdown(FCA_AI_AGENTS_CONTROLS);
  assert.deepStrictEqual(derived, { mapped: 4, partial: 7, gap: 20, total: 31 });
  assert.deepStrictEqual(
    { ...FCA_AI_AGENTS_AWARENESS_BREAKDOWN },
    { mapped: 4, partial: 7, gap: 20, total: 31 }
  );
});

test('the framework entry carries the DERIVED breakdown, not a hard-coded one', () => {
  const framework = FRAMEWORKS.FCA_AI_AGENTS;
  assert.deepStrictEqual(
    { ...framework.awarenessBreakdown },
    deriveAwarenessBreakdown(FCA_AI_AGENTS_CONTROLS)
  );
});

// ---------------------------------------------------------------------------
// Reachability receipts (card `t_5bb37679`)
//
// "The rule exists" and "the rule has fired" are DIFFERENT facts. A control
// can carry a perfectly-formed rule whose predicate is UNSATISFIABLE on
// every record that exists — and the catalogue would still say `mapped`/H.
// That is exactly what happened to FCA-AG-P08. Every rule-bearing control
// therefore carries a `reachability` receipt, and a zero count must say WHY.
// ---------------------------------------------------------------------------

test('every rule-bearing control carries a reachability receipt', () => {
  const { RULE_TABLE } = require('../../../src/compliance/fca-ai-agents-mapper');
  const withRule = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const e of entries) withRule.add(e.id);
  }
  assert.strictEqual(withRule.size, 11, 'the rule table carries 11 controls');

  for (const id of withRule) {
    const r = FCA_AI_AGENTS_CONTROLS[id].reachability;
    assert.ok(r, `${id} carries a rule but has no reachability receipt`);
    assert.ok(Array.isArray(r.rules) && r.rules.length > 0, `${id}.reachability.rules`);
    assert.strictEqual(typeof r.measuredAt, 'string', `${id}.reachability.measuredAt`);
    assert.strictEqual(typeof r.liveChainRecords, 'number', `${id}.reachability.liveChainRecords`);
    assert.strictEqual(
      typeof r.firesOnLiveRecords, 'number', `${id}.reachability.firesOnLiveRecords`
    );
    assert.ok(r.firesOnLiveRecords >= 0, `${id}.reachability.firesOnLiveRecords`);
    assert.ok(
      typeof r.note === 'string' && r.note.trim().length >= 20,
      `${id}.reachability.note must be a receipt, not a shrug`
    );
  }
});

test('a zero reachability count names its reason — the failure mode this card was filed against', () => {
  const { RULE_TABLE } = require('../../../src/compliance/fca-ai-agents-mapper');
  const withRule = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const e of entries) withRule.add(e.id);
  }
  // The reason words a zero must be able to point at: the absent record
  // shape, the unwired producer, or the traffic fact.
  const REASONS = [
    /acs_receipt/,
    /unwired|not wired/i,
    /no MCP traffic|mcp_message/,
    /payment-shaped|TRAFFIC/i,
    /sandbox_policy_decision|skill_scan_result|model_input_classification/,
  ];
  for (const id of withRule) {
    const r = FCA_AI_AGENTS_CONTROLS[id].reachability;
    if (r.firesOnLiveRecords !== 0) continue;
    assert.ok(
      REASONS.some(re => re.test(r.note)),
      `${id} fires on 0 live records and its note names no reason: ${r.note}`
    );
  }
});

test('FCA-AG-P08 is reachable — its rule fires on live records', () => {
  // The card's central claim: P08's rule fired on 0 of 173 live
  // tool_dispatch records because the predicate required `actor.agentId`.
  // After the amendment it fires on 171 of 173. If this drops back to 0,
  // the control's `mapped`/H class is an overstatement again.
  const r = FCA_AI_AGENTS_CONTROLS['FCA-AG-P08'].reachability;
  assert.ok(r.firesOnLiveRecords > 0,
    'FCA-AG-P08 carries no reachable rule — its `mapped` class is overstated');
  assert.strictEqual(r.rules[0], 'tool-observation-recorded');
  assert.strictEqual(
    FCA_AI_AGENTS_CONTROLS['FCA-AG-P08'].awareness, 'mapped',
    'P08 keeps its class — the predicate was relaxed, not the coverage'
  );
});

test('the gap rows are exactly the 20 ADR-089 §D3 G rows', () => {
  const gaps = Object.entries(FCA_AI_AGENTS_CONTROLS)
    .filter(([, e]) => e.awareness === 'gap')
    .map(([id]) => id)
    .sort();
  assert.deepStrictEqual(gaps, EXPECTED_GAP.slice().sort());
  for (const id of EXPECTED_GAP) {
    assert.strictEqual(
      FCA_AI_AGENTS_CONTROLS[id].crosswalkConfidence, 'G',
      `${id} must carry the G confidence`
    );
    assert.deepStrictEqual(
      FCA_AI_AGENTS_CONTROLS[id].awareComponents, [],
      `${id} is a gap and must name no AWARE component`
    );
  }
});

test('the mapped rows are exactly the 4 ADR-089 §D3 H rows', () => {
  const mapped = Object.entries(FCA_AI_AGENTS_CONTROLS)
    .filter(([, e]) => e.awareness === 'mapped')
    .map(([id]) => id)
    .sort();
  assert.deepStrictEqual(mapped, EXPECTED_MAPPED.slice().sort());
  for (const id of EXPECTED_MAPPED) {
    assert.strictEqual(
      FCA_AI_AGENTS_CONTROLS[id].crosswalkConfidence, 'H',
      `${id} must carry the H confidence`
    );
  }
});

test('the gap rows carry no AWARE component and the mapped rows carry at least one', () => {
  for (const [id, entry] of Object.entries(FCA_AI_AGENTS_CONTROLS)) {
    if (entry.awareness === 'gap') {
      assert.strictEqual(entry.awareComponents.length, 0, `${id}`);
    } else {
      assert.ok(entry.awareComponents.length > 0, `${id} names no AWARE component`);
    }
  }
});

// ---------------------------------------------------------------------------
// Mapping integrity — components exist, and the crosswalk round-trips
// ---------------------------------------------------------------------------

test('every AWARE component named by a control exists in AWARE_COMPONENT_MAPPINGS', () => {
  for (const [id, entry] of Object.entries(FCA_AI_AGENTS_CONTROLS)) {
    for (const component of entry.awareComponents) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(AWARE_COMPONENT_MAPPINGS, component),
        `${id} names a component that does not exist in AWARE_COMPONENT_MAPPINGS: ${component}`
      );
    }
  }
});

test('the ADR-089 §D3 component set is exactly the set the controls name', () => {
  const named = new Set();
  for (const entry of Object.values(FCA_AI_AGENTS_CONTROLS)) {
    for (const component of entry.awareComponents) named.add(component);
  }
  // Every named component is one of the fourteen AWARE components.
  for (const component of named) {
    assert.ok(
      EXPECTED_COMPONENTS.includes(component),
      `component outside the ADR-089 §D3 list: ${component}`
    );
  }
  // pheromone-specialists is the one component with no ADR-089 row, by design.
  assert.ok(!named.has('pheromone-specialists'));
});

test('every control↔component relation round-trips through componentCoversControl', () => {
  const mapper = getFrameworkMapper();
  for (const [id, entry] of Object.entries(FCA_AI_AGENTS_CONTROLS)) {
    for (const component of entry.awareComponents) {
      assert.ok(
        mapper.componentCoversControl(component, 'FCA_AI_AGENTS', id),
        `${component} does not cover ${id} in the framework mapper`
      );
    }
  }
});

test('every FCA_AI_AGENTS ID named by a component row exists in the catalogue', () => {
  for (const [component, row] of Object.entries(AWARE_COMPONENT_MAPPINGS)) {
    const ids = row['FCA_AI_AGENTS'] || [];
    for (const id of ids) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(FCA_AI_AGENTS_CONTROLS, id),
        `${component} names a control that is not in the catalogue: ${id}`
      );
    }
  }
});

// Revised 2026-12-08 (card `t_7c7659a6`): 13 -> 10. Four components
// (`behavioral-baseline`, `pheromone-specialists`, `shadow-detector`,
// `credential-classifier`) now name no FCA control, because none of them
// writes a decision-chain record and so none can evidence a theme
// (ADR-089 §D9.1, §D9.3).
test('ten component rows carry an FCA_AI_AGENTS mapping', () => {
  const rows = Object.values(AWARE_COMPONENT_MAPPINGS)
    .filter((row) => Array.isArray(row['FCA_AI_AGENTS']));
  assert.strictEqual(rows.length, 10);
});

// ---------------------------------------------------------------------------
// Framework entry — the ADR-089 §D1 / §D5 shape
// ---------------------------------------------------------------------------

test('the framework entry carries the ADR-089 §D1 Tier D markers', () => {
  const framework = FRAMEWORKS.FCA_AI_AGENTS;
  assert.strictEqual(framework.id, 'FCA_AI_AGENTS');
  assert.strictEqual(framework.binding, 'advisory');
  assert.strictEqual(framework.catalogRef, './fca-ai-agents-catalog');
  assert.strictEqual(framework.controlIdScheme, 'FCA-AG-<family><nn>');
  assert.strictEqual(
    framework.controlIdProvenance,
    'AWARE-minted; the FCA publishes no control identifiers'
  );
  assert.ok(
    /do not create new requirements/i.test(framework.sourceCaveat),
    'the sourceCaveat must carry the D2 §1 status sentence'
  );
  assert.ok(
    /advisory good practice, not a regulatory requirement/i.test(framework.scopeNote),
    'the scope note must carry the standing caveat'
  );
});

test('the framework entry carries the ADR-089 §D5 discriminator fields', () => {
  const framework = FRAMEWORKS.FCA_AI_AGENTS;
  assert.strictEqual(framework.version, 'v1.0-2026-12-06');
  assert.strictEqual(framework.pinDate, '2026-12-05');
  assert.strictEqual(framework.sourceVerified, true);
  assert.ok(
    framework.attribution.includes('AWARE'),
    'the attribution must state that the ID scheme is AWARE\'s own'
  );
  assert.ok(
    /not an FCA identifier/i.test(framework.attribution),
    'the attribution must state that FCA-AG-* is not an FCA identifier'
  );
});

test('the catalogue header carries the mandatory provenance block', () => {
  assert.ok(
    /not an FCA identifier/i.test(FCA_AI_AGENTS_PROVENANCE),
    'the provenance block must state that FCA-AG-* is not an FCA identifier'
  );
  assert.ok(
    /advisory good practice and creates no requirements/i.test(FCA_AI_AGENTS_PROVENANCE),
    'the provenance block must state the advisory status'
  );
  assert.ok(
    /no FCA normative text is reproduced/i.test(FCA_AI_AGENTS_PROVENANCE),
    'the provenance block must state the paraphrase posture'
  );
});

test('the source caveat quotes the D2 §1 status sentence verbatim', () => {
  assert.strictEqual(
    FCA_AI_AGENTS_SOURCE_CAVEAT,
    'These examples are illustrative and non-exhaustive. They do not create new '
      + 'requirements, prescribe a single model or replace firms\' responsibility to '
      + 'meet their legal and regulatory obligations.'
  );
});

// ---------------------------------------------------------------------------
// getFrameworkControls() — the FCA branch
// ---------------------------------------------------------------------------

test('getFrameworkControls(\'FCA_AI_AGENTS\') returns the 31 controls with polarity and awareness', () => {
  const controls = getFrameworkMapper().getFrameworkControls('FCA_AI_AGENTS');
  assert.strictEqual(controls.length, 31);
  for (const ctrl of controls) {
    assert.match(ctrl.id, /^FCA-AG-/);
    assert.ok(['positive', 'antipattern'].includes(ctrl.polarity), `${ctrl.id}.polarity`);
    assert.ok(['mapped', 'partial', 'gap'].includes(ctrl.awareness), `${ctrl.id}.awareness`);
    assert.ok(Array.isArray(ctrl.awareComponents), `${ctrl.id}.awareComponents`);
    assert.strictEqual(ctrl.binding, 'advisory', `${ctrl.id}.binding`);
    assert.strictEqual(ctrl.provenance, 'AWARE-minted', `${ctrl.id}.provenance`);
    assert.strictEqual(ctrl.regulatorText, null, `${ctrl.id}.regulatorText`);
    // ADR-089 §D5: the framework-level sourceCaveat travels with a SINGLE
    // control — a reader who opens one control sees the disclaimer in the
    // same object, not one screen away.
    assert.ok(
      /do not create new requirements/i.test(ctrl.sourceCaveat || ''),
      `${ctrl.id}.sourceCaveat must carry the D2 §1 status sentence`
    );
    assert.ok(
      /advisory good practice, not a regulatory requirement/i.test(ctrl.scopeNote || ''),
      `${ctrl.id}.scopeNote must carry the standing advisory caveat`
    );
    assert.strictEqual(
      ctrl.controlIdProvenance,
      'AWARE-minted; the FCA publishes no control identifiers',
      `${ctrl.id}.controlIdProvenance`
    );
  }
});

// ---------------------------------------------------------------------------
// Public API surface
// ---------------------------------------------------------------------------

test('the public API surface exports the catalogue and the mapper', () => {
  const api = require('../../../src/compliance');
  assert.strictEqual(api.FCA_AI_AGENTS_CONTROL_IDS.length, 31);
  assert.strictEqual(typeof api.createFCAIAgentsMapper, 'function');
  assert.strictEqual(typeof api.classifyFCAIAgents, 'function');
  assert.strictEqual(typeof api.classifyAndLogFCAIAgents, 'function');
  assert.strictEqual(typeof api.classifyChainSegmentFCAIAgents, 'function');
  assert.deepStrictEqual(
    { ...api.FCA_AI_AGENTS_AWARENESS_BREAKDOWN },
    { mapped: 4, partial: 7, gap: 20, total: 31 }
  );
});

// ---------------------------------------------------------------------------
// The catalogue file header — pin discipline and provenance live in the source
// ---------------------------------------------------------------------------

test('the catalogue file header records the pin discipline and the provenance block', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../../src/compliance/fca-ai-agents-catalog.js'),
    'utf8'
  );
  assert.ok(src.includes('PROVENANCE BLOCK'), 'the header must carry the provenance block');
  assert.ok(
    src.includes('fca-ai-agents-catalog-v2.js'),
    'the header must record the pin discipline (new file, not an in-place edit)'
  );
  assert.ok(
    src.includes('DO NOT invent new control IDs'),
    'the header must forbid inventing control IDs'
  );
});

// ---------------------------------------------------------------------------
// Reachability receipts — the DERIVED shape (cards `t_5bb37679`, `t_1fc71c6e`)
// ---------------------------------------------------------------------------

test('every receipt\'s candidateActionTypes is the shape the mapper\'s predicate reads', () => {
  const { deriveRuleShapes } = require('../../../src/compliance/fca-rule-shapes');
  const { RULE_TABLE } = require('../../../src/compliance/fca-ai-agents-mapper');
  const shapes = deriveRuleShapes({ ruleTable: RULE_TABLE });

  // The derivation must be COMPLETE: a rule with no derivable shape is a
  // hole, and a checker that treated a hole as "no candidates" would pass
  // vacuously.
  assert.deepStrictEqual(
    Object.keys(shapes.unresolved), [],
    'every rule must have a derivable record shape'
  );
  assert.deepStrictEqual(
    Object.keys(shapes.disagreements), [],
    'the derived shape must agree with the rule\'s own documented shape'
  );

  const withRule = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const e of entries) withRule.add(e.id);
  }
  for (const id of withRule) {
    const r = FCA_AI_AGENTS_CONTROLS[id].reachability;
    const derived = (shapes.byControl.get(id) || []).slice().sort();
    assert.deepStrictEqual(
      r.candidateActionTypes.slice().sort(),
      derived,
      `${id}.reachability.candidateActionTypes does not match the mapper's predicate`
    );
    assert.strictEqual(
      typeof r.candidatePopulation, 'number',
      `${id}.reachability.candidatePopulation must be a measured count`
    );
    assert.ok(
      r.firesOnLiveRecords <= r.candidatePopulation,
      `${id} fires on ${r.firesOnLiveRecords} of a candidate population of ${r.candidatePopulation}`
    );
  }
});

test('no receipt carries the placeholder note — a zero count is a receipt, not a shrug', () => {
  const { RULE_TABLE } = require('../../../src/compliance/fca-ai-agents-mapper');
  const withRule = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const e of entries) withRule.add(e.id);
  }
  for (const id of withRule) {
    const r = FCA_AI_AGENTS_CONTROLS[id].reachability;
    assert.notStrictEqual(
      r.note.trim(), 'no reason given',
      `${id} carries the placeholder note`
    );
    assert.ok(r.note.trim().length >= 20, `${id}.reachability.note is too short to be a receipt`);
  }
});

test('a zero count names the absent shape AND the kind of reason', () => {
  const { RULE_TABLE } = require('../../../src/compliance/fca-ai-agents-mapper');
  const { deriveRuleShapes } = require('../../../src/compliance/fca-rule-shapes');
  const shapes = deriveRuleShapes({ ruleTable: RULE_TABLE });
  const REASON_KINDS = [
    /ABSENT RECORD SHAPE|absent shape/i,
    /not wired|unwired/i,
    /TRAFFIC fact|traffic/i
  ];
  const withRule = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const e of entries) withRule.add(e.id);
  }
  for (const id of withRule) {
    const r = FCA_AI_AGENTS_CONTROLS[id].reachability;
    if (r.firesOnLiveRecords !== 0) continue;
    const derived = shapes.byControl.get(id) || [];
    assert.ok(
      derived.some(s => r.note.includes(s)),
      `${id} fires on 0 live records but its note does not name the absent shape [${derived.join(', ')}]`
    );
    assert.ok(
      REASON_KINDS.some(re => re.test(r.note)),
      `${id} fires on 0 live records and its note names no reason: ${r.note}`
    );
  }
});
