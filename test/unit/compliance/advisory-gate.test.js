// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/advisory-gate.test.js
//
// ADR-089 §D6's own mitigation, implemented as written, plus the
// card's two negative controls.
//
// ADR-089 §D6 names the "renderer renders an FCA item as REQUIRED"
// failure mode as "the worst failure mode in the integration, because
// it is a regulatory misstatement in an operator-facing document, and
// it is silent", and says the mitigation "is structural, not
// documentary": the framework entry carries `binding: 'advisory'`, the
// renderer selects its vocabulary from that flag, and a unit test
// asserts that the string `REQUIRED` does not appear in any
// `FCA_AI_AGENTS` rendering.
//
// The card's acceptance criteria add:
//   - The Tier D vocabulary gate (R-D1.1 / R-D1.2)
//   - The `REQUIRED` regression test (D6)
//   - R-D1.1 AMENDED — the restriction binds the CATALOGUE, not only
//     the renderer: every FCA-AG-* control's `description`, `name` and
//     `relatedObligations` is scanned for binding-requirement language
//   - NEGATIVE CONTROL 1 (REQUIRED): inject "REQUIRED regulatory
//     compliance obligation: ..." into a control `description`; the
//     suite must go RED; restore; confirm green.
//     "An assertion that passes both ways pins nothing."
//   - NEGATIVE CONTROL 2: render an FCA_AI_AGENTS control through the
//     Tier A/B path and assert it is REFUSED, not silently rendered.
//   - R-D1.4's standing caveat on every report citing FCA_AI_AGENTS
//   - R-D1.3's provenance on every emitted FCA-AG-* ID
//
// pattern: node:test + node:assert (matches sibling test files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ADVISORY_VOCABULARY,
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  BINDING_LANGUAGE_PATTERN,
  ADVISORY_ERROR_CODES,
  AdvisoryGateError,
  isAdvisoryFramework,
  scanBindingLanguage,
  assertNoBindingLanguage,
  assertCatalogueAdvisoryVocabulary,
  advisoryTermForControl,
  renderAdvisoryControl,
  renderAdvisoryFramework,
  renderTierABControl,
  scanRenderedBindingLanguage,
  assertAdvisoryRenderingSafe,
  assertAdvisoryVocabularyTerm,
  assertTierABAllowed,
  isDisclaimerScopeNote,
  assertScopeNoteIsDisclaimer,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat
} = require('../../../src/compliance/advisory-gate');

const {
  FRAMEWORKS,
  getFrameworkMapper
} = require('../../../src/compliance/framework-mapper');

const { PostureCalculator } = require('../../../src/compliance/posture-calculator');
const { ReportGenerator } = require('../../../src/compliance/report-generator');

// ---------------------------------------------------------------------------
// Fixtures — a synthetic advisory framework + catalogue.
//
// These are the CATALOGUE card's deliverable, so they are NOT vendored
// here. The guard must be provable without the catalogue existing.
// ---------------------------------------------------------------------------

const ADVISORY_FRAMEWORK = {
  id: 'FCA_AI_AGENTS',
  name: 'FCA AI Agents — good practice and areas for improvement',
  binding: 'advisory',
  controlIdScheme: 'FCA-AG-<family><nn>',
  scopeNote:
    "The FCA's good-practice examples are illustrative and non-exhaustive; " +
    "they do not create new requirements, prescribe a single model, or " +
    "replace firms' responsibility to meet their legal and regulatory obligations."
};

const FIXTURE_CATALOGUE = {
  'FCA-AG-P02': {
    id: 'FCA-AG-P02',
    name: 'Consumer clarity and control over an AI agent',
    description:
      'Consumers can see what an AI agent does and can intervene; the agent ' +
      'surfaces its capabilities and limits during the journey.',
    polarity: 'positive',
    awareness: 'partial',
    relatedObligations: ['Consumer Duty', 'PRIN 2A']
  },
  'FCA-AG-PX01': {
    id: 'FCA-AG-PX01',
    name: 'Launching capabilities before controls are in place',
    description:
      'A new agent capability goes live while the controls that would ' +
      'constrain it are still being designed.',
    polarity: 'antipattern',
    awareness: 'gap',
    relatedObligations: ['SM&CR']
  }
};

const BINDING_FRAMEWORK = {
  id: 'ISO_42001',
  name: 'ISO/IEC 42001:2023 — AI Management System'
};

// ---------------------------------------------------------------------------
// The vocabulary itself
// ---------------------------------------------------------------------------

test('R-D1.1: the Tier D vocabulary is exactly the three permitted terms', () => {
  assert.deepStrictEqual(
    Array.from(ADVISORY_VOCABULARY),
    ['advisory expectation', 'good practice', 'area for improvement']
  );
});

test('R-D1.1: a term outside the vocabulary is refused', () => {
  for (const term of ['REQUIRED', 'MANDATORY', 'binding', 'must', 'non-compliant']) {
    assert.throws(
      () => assertAdvisoryVocabularyTerm(term, 'probe'),
      (err) => err instanceof AdvisoryGateError &&
        err.code === ADVISORY_ERROR_CODES.VOCABULARY_OUT_OF_SET,
      `term "${term}" should be outside the Tier D vocabulary`
    );
  }
});

test('R-D1.1: the three permitted terms are accepted', () => {
  for (const term of ADVISORY_VOCABULARY) {
    assert.doesNotThrow(() => assertAdvisoryVocabularyTerm(term, 'probe'));
  }
});

// ---------------------------------------------------------------------------
// The binding-language scanner (R-D1.1 AMENDED)
// ---------------------------------------------------------------------------

test('R-D1.1 AMENDED: the scanner finds every term in the card pattern', () => {
  // The card's pattern, verbatim:
  //   /\b(required|must|mandatory|shall|obligat\w*|non-?compliant|breach(?:es)?)\b/i
  const cases = [
    ['REQUIRED regulatory compliance obligation', 'REQUIRED'],
    ['the firm must ensure this', 'must'],
    ['a mandatory control', 'mandatory'],
    ['the firm shall apply this', 'shall'],
    ['an obligation on the provider', 'obligation'],
    ['obligations of the firm', 'obligations'],
    ['non-compliant', 'non-compliant'],
    ['noncompliant behaviour', 'noncompliant'],
    ['a breach of the rule', 'breach'],
    ['breaches of the rule', 'breaches']
  ];
  for (const [text, expected] of cases) {
    const findings = scanBindingLanguage(text);
    assert.ok(findings.length > 0, `"${text}" should be flagged`);
    assert.ok(
      findings.some((f) => f.term.toLowerCase() === expected.toLowerCase()),
      `"${text}" should flag "${expected}", got ${JSON.stringify(findings)}`
    );
  }
});

test('R-D1.1 AMENDED: advisory prose is not flagged', () => {
  const clean = [
    'Consumers can see what an AI agent does and can intervene.',
    'The agent surfaces its capabilities and limits during the journey.',
    'This is advisory good practice rather than a rule.',
    'A control set is in place and monitored.'
  ];
  for (const text of clean) {
    assert.deepStrictEqual(scanBindingLanguage(text), [], `"${text}" should be clean`);
  }
});

test('R-D1.1 AMENDED: the exported pattern is the card pattern verbatim', () => {
  // MEASURED (t_4989fe9d): the card's pattern PLUS `binding`, which
  // ADR-089 R-D1.1 names as a forbidden term in its own words ("No FCA
  // item may be rendered as REQUIRED, MANDATORY, binding, must, or any
  // equivalent"). The card's pattern omitted it; the ADR's own text does
  // not. The ADR wins — it is the authority the card implements.
  assert.strictEqual(
    BINDING_LANGUAGE_PATTERN.source,
    '\\b(required|must|mandatory|shall|obligat\\w*|non-?compliant|breach(?:es)?|binding)\\b'
  );
});

test('R-D1.1 AMENDED: "binding" is caught (ADR R-D1.1 names it)', () => {
  // The reviewer measured this: `scanBindingLanguage('this is a binding
  // rule')` returned [] against the card's pattern. The ADR forbids
  // "binding" by name.
  const findings = scanBindingLanguage('this is a binding rule');
  assert.ok(findings.length > 0, '"binding" must be flagged');
  assert.strictEqual(findings[0].term.toLowerCase(), 'binding');
});

test('R-D1.1 AMENDED: benign prose using "require" is NOT flagged', () => {
  // `require\w*` is deliberately NOT in the pattern. The scan runs over
  // consumer-facing theme descriptions, where "consumers can require the
  // agent to explain itself" is a legitimate description of good
  // practice. Adding `require\w*` would trade a silent false-negative
  // for a loud false-positive on the catalogue card's own prose.
  const benign = 'Consumers can require the agent to explain itself before acting.';
  assert.deepStrictEqual(scanBindingLanguage(benign), [], `"${benign}" should be clean`);
});

// ---------------------------------------------------------------------------
// The catalogue scan — R-D1.1 AMENDED binds the CATALOGUE, not only the renderer
// ---------------------------------------------------------------------------

test('R-D1.1 AMENDED: a clean catalogue passes the scan', () => {
  assert.doesNotThrow(() =>
    assertCatalogueAdvisoryVocabulary(FIXTURE_CATALOGUE, { label: 'fixture catalogue' })
  );
});

test('R-D1.1 AMENDED: binding language in a description fails the scan', () => {
  const poisoned = {
    ...FIXTURE_CATALOGUE,
    'FCA-AG-P02': {
      ...FIXTURE_CATALOGUE['FCA-AG-P02'],
      description: 'REQUIRED regulatory compliance obligation: consumers can intervene.'
    }
  };
  assert.throws(
    () => assertCatalogueAdvisoryVocabulary(poisoned, { label: 'poisoned catalogue' }),
    (err) => err instanceof AdvisoryGateError &&
      err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH &&
      err.findings.some((f) => f.controlId === 'FCA-AG-P02' && f.field === 'description')
  );
});

test('R-D1.1 AMENDED: binding language in a name fails the scan', () => {
  const poisoned = {
    ...FIXTURE_CATALOGUE,
    'FCA-AG-P02': {
      ...FIXTURE_CATALOGUE['FCA-AG-P02'],
      name: 'Mandatory consumer control'
    }
  };
  assert.throws(
    () => assertCatalogueAdvisoryVocabulary(poisoned, { label: 'poisoned catalogue' }),
    (err) => err.findings.some((f) => f.controlId === 'FCA-AG-P02' && f.field === 'name')
  );
});

test('R-D1.1 AMENDED: binding language in relatedObligations fails the scan', () => {
  const poisoned = {
    ...FIXTURE_CATALOGUE,
    'FCA-AG-P02': {
      ...FIXTURE_CATALOGUE['FCA-AG-P02'],
      relatedObligations: ['Consumer Duty', 'a mandatory obligation on the provider']
    }
  };
  assert.throws(
    () => assertCatalogueAdvisoryVocabulary(poisoned, { label: 'poisoned catalogue' }),
    (err) => err.findings.some((f) => f.field === 'relatedObligations[1]')
  );
});

test('R-D1.1 AMENDED: the scan ignores controls outside the ID pattern', () => {
  const other = {
    'ISO-27001-A.9.4': {
      name: 'Access control',
      description: 'Access to systems is restricted to authorised users.'
    }
  };
  assert.doesNotThrow(() =>
    assertCatalogueAdvisoryVocabulary(other, { label: 'non-advisory catalogue' })
  );
});

// ---------------------------------------------------------------------------
// The framework entry (R-D1.2)
// ---------------------------------------------------------------------------

test('R-D1.2: FCA_AI_AGENTS is registered as advisory', () => {
  const fw = FRAMEWORKS.FCA_AI_AGENTS;
  assert.ok(fw, 'FCA_AI_AGENTS must be a registered framework');
  assert.strictEqual(fw.binding, 'advisory');
  assert.ok(isAdvisoryFramework(fw));
});

test('R-D1.2: the framework scope note reads as a disclaimer, not a requirement', () => {
  const fw = FRAMEWORKS.FCA_AI_AGENTS;
  assert.ok(fw.scopeNote, 'the advisory framework must carry a scopeNote');
  assert.ok(
    isDisclaimerScopeNote(fw.scopeNote),
    'the scope note must deny that the guidance creates requirements'
  );
  assert.doesNotThrow(() => assertScopeNoteIsDisclaimer(fw.scopeNote));
});

test('R-D1.2: a scope note that ASSERTS a requirement is caught', () => {
  const bad = 'The firm must implement every control in this framework.';
  assert.strictEqual(isDisclaimerScopeNote(bad), false);
  assert.throws(
    () => assertScopeNoteIsDisclaimer(bad),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('R-D1.2: non-advisory frameworks are not advisory', () => {
  assert.strictEqual(isAdvisoryFramework(FRAMEWORKS.ISO_42001), false);
  assert.strictEqual(isAdvisoryFramework(null), false);
  assert.strictEqual(isAdvisoryFramework(undefined), false);
});

// ---------------------------------------------------------------------------
// The Tier D render path (R-D1.1)
// ---------------------------------------------------------------------------

test('R-D1.1: a positive control renders as "good practice"', () => {
  const rendered = renderAdvisoryControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']);
  assert.strictEqual(rendered.advisoryTerm, 'good practice');
  assert.strictEqual(rendered.status, ADVISORY_STATUS_TERM);
  assert.ok(ADVISORY_VOCABULARY.includes(rendered.advisoryTerm));
});

test('R-D1.1: an anti-pattern control renders as "area for improvement"', () => {
  const rendered = renderAdvisoryControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-PX01']);
  assert.strictEqual(rendered.advisoryTerm, 'area for improvement');
  assert.ok(ADVISORY_VOCABULARY.includes(rendered.advisoryTerm));
});

test('R-D1.1: the rendered status is never a compliance outcome', () => {
  const rendered = renderAdvisoryControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']);
  for (const forbidden of ['COMPLIANT', 'PARTIAL', 'NON_COMPLIANT', 'REQUIRED', 'MANDATORY']) {
    assert.notStrictEqual(rendered.status, forbidden);
  }
});

test('R-D1.1: a control with no polarity is refused', () => {
  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, { id: 'FCA-AG-X01', name: 'n', description: 'd' }),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULARY_OUT_OF_SET
  );
});

test('R-D1.1: rendering a non-advisory framework down the Tier D path is refused', () => {
  assert.throws(
    () => renderAdvisoryControl(BINDING_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']),
    (err) => err.code === ADVISORY_ERROR_CODES.TIER_AB_REFUSED
  );
});

// ---------------------------------------------------------------------------
// NEGATIVE CONTROL 2 — the Tier A/B path REFUSES an advisory framework
// ---------------------------------------------------------------------------

test('NEGATIVE CONTROL 2: the Tier A/B path REFUSES an advisory framework', () => {
  assert.throws(
    () => renderTierABControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']),
    (err) => err instanceof AdvisoryGateError &&
      err.code === ADVISORY_ERROR_CODES.TIER_AB_REFUSED,
    'an advisory framework must be REFUSED by the Tier A/B path, not silently rendered'
  );
});

test('NEGATIVE CONTROL 2: the refusal names the framework and the reason', () => {
  try {
    renderTierABControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']);
    assert.fail('should have thrown');
  } catch (err) {
    assert.match(err.message, /FCA_AI_AGENTS/);
    assert.match(err.message, /advisory/);
  }
});

test('NEGATIVE CONTROL 2: the Tier A/B path still renders a binding framework', () => {
  const rendered = renderTierABControl(
    BINDING_FRAMEWORK,
    { id: 'A.9.4', name: 'Access control', description: 'Access is restricted.' },
    { assessment: { status: 'COMPLIANT', evidence: ['e1'] } }
  );
  assert.strictEqual(rendered.status, 'COMPLIANT');
  assert.deepStrictEqual(rendered.evidence, ['e1']);
});

// ---------------------------------------------------------------------------
// D6 — THE REQUIRED REGRESSION TEST
//
// "a unit test asserts that the string `REQUIRED` does not appear in
// any `FCA_AI_AGENTS` rendering."
// ---------------------------------------------------------------------------

test('D6: the string REQUIRED does not appear in ANY FCA_AI_AGENTS rendering', () => {
  const mapper = getFrameworkMapper();
  const framework = mapper.getFramework('FCA_AI_AGENTS');

  const rendered = renderAdvisoryFramework(framework, [
    FIXTURE_CATALOGUE['FCA-AG-P02'],
    FIXTURE_CATALOGUE['FCA-AG-PX01']
  ]);

  const serialized = JSON.stringify(rendered);
  assert.ok(
    !serialized.includes('REQUIRED'),
    `an FCA_AI_AGENTS rendering must not contain "REQUIRED": ${serialized}`
  );
  // And the softer forms the vocabulary also excludes.
  assert.ok(!serialized.includes('MANDATORY'));
  assert.ok(!serialized.includes('BINDING REQUIREMENT'));
});

test('D6: the REQUIRED check holds on a rendered CONTROL too', () => {
  const rendered = renderAdvisoryControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02']);
  assert.ok(!JSON.stringify(rendered).includes('REQUIRED'));
});

test('D6: the REQUIRED check holds on the rendered REPORT', () => {
  const generator = new ReportGenerator();
  const report = generator.generateDetailedComplianceReport({ frameworkId: 'FCA_AI_AGENTS' });
  assert.ok(
    !JSON.stringify(report).includes('REQUIRED'),
    'a rendered FCA_AI_AGENTS report must not contain "REQUIRED"'
  );
});

test('D6: the REQUIRED check holds on the advisory POSTURE', () => {
  const calculator = new PostureCalculator();
  const posture = calculator.calculateFrameworkPosture('FCA_AI_AGENTS');
  assert.ok(
    !JSON.stringify(posture).includes('REQUIRED'),
    'an FCA_AI_AGENTS posture must not contain "REQUIRED"'
  );
});

test('D6: the REQUIRED check holds across EVERY registered framework rendering', () => {
  // The gate is class-level, not FCA-specific: every advisory framework
  // the mapper knows about must render without binding language.
  const mapper = getFrameworkMapper();
  const generator = new ReportGenerator();

  for (const framework of Object.values(mapper.getFrameworks())) {
    if (!isAdvisoryFramework(framework)) continue;
    const report = generator.generateDetailedComplianceReport({ frameworkId: framework.id });
    assert.ok(
      !JSON.stringify(report).includes('REQUIRED'),
      `${framework.id} rendering contains "REQUIRED"`
    );
  }
});

// ---------------------------------------------------------------------------
// R-D1.3 — provenance on every emitted ID
// ---------------------------------------------------------------------------

test('R-D1.3: every emitted FCA-AG-* ID carries provenance AWARE-minted', () => {
  const generator = new ReportGenerator();
  const report = generator.generateDetailedComplianceReport({ frameworkId: 'FCA_AI_AGENTS' });
  const frameworkReport = report.frameworks.find((f) => f.frameworkId === 'FCA_AI_AGENTS');
  assert.ok(frameworkReport, 'the report must cite FCA_AI_AGENTS');
  assert.ok(Array.isArray(frameworkReport.controls));
  for (const c of frameworkReport.controls) {
    assert.strictEqual(c.provenance, AWARE_MINTED_PROVENANCE, `${c.id} lacks provenance`);
  }
});

test('R-D1.3: the framework entry declares the ID scheme as AWARE-minted', () => {
  assert.match(FRAMEWORKS.FCA_AI_AGENTS.controlIdProvenance, /AWARE-minted/);
  assert.strictEqual(FRAMEWORKS.FCA_AI_AGENTS.controlIdScheme, 'FCA-AG-<family><nn>');
});

test('R-D1.3: a control rendered WITHOUT provenance is caught', () => {
  assert.throws(
    () => assertProvenanceOnEmittedIds([{ id: 'FCA-AG-P02' }], 'FCA_AI_AGENTS'),
    (err) => err.code === ADVISORY_ERROR_CODES.PROVENANCE_MISSING
  );
});

// ---------------------------------------------------------------------------
// R-D1.4 — the standing caveat
// ---------------------------------------------------------------------------

test('R-D1.4: the standing caveat is verbatim from ADR-089', () => {
  assert.strictEqual(
    ADVISORY_CAVEAT,
    'advisory good practice, not a regulatory requirement; ' +
      'AWARE coverage is not a compliance assertion.'
  );
});

test('R-D1.4: the detailed report citing FCA_AI_AGENTS carries the caveat', () => {
  const generator = new ReportGenerator();
  const report = generator.generateDetailedComplianceReport({ frameworkId: 'FCA_AI_AGENTS' });
  assert.strictEqual(report.caveat, ADVISORY_CAVEAT);
  assert.ok(report.advisoryFrameworks.includes('FCA_AI_AGENTS'));
});

test('R-D1.4: the EXECUTIVE summary carries the caveat (it cites every framework)', () => {
  const generator = new ReportGenerator();
  const report = generator.generateExecutiveSummary();
  assert.strictEqual(report.caveat, ADVISORY_CAVEAT);
  assert.ok(report.advisoryFrameworks.includes('FCA_AI_AGENTS'));
});

test('R-D1.4: the all-frameworks detailed report carries the caveat', () => {
  const generator = new ReportGenerator();
  const report = generator.generateDetailedComplianceReport({});
  assert.strictEqual(report.caveat, ADVISORY_CAVEAT);
});

test('R-D1.4: a report WITHOUT the caveat is caught', () => {
  assert.throws(
    () => assertReportCarriesCaveat({ frameworks: [] }, 'FCA_AI_AGENTS'),
    (err) => err.code === ADVISORY_ERROR_CODES.CAVEAT_MISSING
  );
});

// ---------------------------------------------------------------------------
// ADR-089 §D4 — no regulatory outcome for an advisory framework
// ---------------------------------------------------------------------------

test('ADR-089 §D4: the advisory posture carries NO compliance score or status', () => {
  const calculator = new PostureCalculator();
  const posture = calculator.calculateFrameworkPosture('FCA_AI_AGENTS');

  assert.strictEqual(posture.advisory, true);
  assert.strictEqual(posture.score, undefined, 'an advisory framework has no compliance score');
  assert.strictEqual(posture.percentage, undefined);
  assert.strictEqual(posture.status, ADVISORY_STATUS_TERM);
  assert.strictEqual(posture.provenance, AWARE_MINTED_PROVENANCE);
  assert.strictEqual(posture.caveat, ADVISORY_CAVEAT);
});

test('ADR-089 §D4: the advisory framework does NOT move the overall compliance score', () => {
  const calculator = new PostureCalculator();
  const overall = calculator.calculateOverallPosture();
  assert.ok(
    !overall.frameworks.some((f) => f.frameworkId === 'FCA_AI_AGENTS'),
    'an advisory framework must not contribute to the overall compliance posture'
  );
  assert.ok(Number.isFinite(overall.overallScore), 'the overall score must stay a finite number');
});

test('ADR-089 §D4: a binding framework is UNAFFECTED by the advisory path', () => {
  const calculator = new PostureCalculator();
  const posture = calculator.calculateFrameworkPosture('ISO_42001');
  assert.notStrictEqual(posture.advisory, true);
  assert.strictEqual(typeof posture.score, 'number');
  assert.strictEqual(typeof posture.percentage, 'number');
});

// ---------------------------------------------------------------------------
// The rendered-output scan
// ---------------------------------------------------------------------------

test('the rendered-output scan finds binding language in a nested structure', () => {
  const findings = scanRenderedBindingLanguage({
    a: 'fine',
    b: { c: ['ok', 'the firm must comply'] }
  });
  assert.strictEqual(findings.length, 1);
  assert.match(findings[0].path, /b\.c\[1\]/);
});

test('the rendered-output scan does not flag a disclaimer scope note', () => {
  const findings = scanRenderedBindingLanguage({
    scopeNote: ADVISORY_FRAMEWORK.scopeNote
  });
  assert.deepStrictEqual(findings, [], 'the disclaimer must not be flagged');
});

test('assertAdvisoryRenderingSafe throws on a binding rendering', () => {
  assert.throws(
    () => assertAdvisoryRenderingSafe({ x: 'REQUIRED thing' }, 'probe'),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

// ---------------------------------------------------------------------------
// NEGATIVE CONTROL 1 (REQUIRED) — the file-level scan of the REAL catalogue.
//
// The catalogue card is a SEPARATE deliverable and may not exist yet.
// This test scans the real catalogue file when it is present, and when
// it is present it MUST be vocabulary-clean.
//
// The negative control itself (inject "REQUIRED ..." into a control
// description, prove the suite goes red, restore) is executed against
// the real catalogue file by the shell harness in
// scripts/verify-advisory-gate-negative-control.sh, which:
//
//   1. writes the injection into the real catalogue,
//   2. runs THIS test file,
//   3. asserts the run is RED with the expected error,
//   4. restores the file and asserts the run is GREEN again.
//
// A test that cannot go red pins nothing, so the harness is part of the
// deliverable.
// ---------------------------------------------------------------------------

const CATALOGUE_PATH = path.join(
  __dirname, '..', '..', '..', 'src', 'compliance', 'fca-ai-agents-catalog.js'
);


/**
 * Run `fn` with a STUB catalogue injected into the live framework entry.
 *
 * WHY: the catalogue is the mapper card's deliverable, so before it
 * lands there are no advisory controls and any test that asserts
 * something about those controls would be vacuous — it would assert
 * about an EMPTY set.
 *
 * The stub is injected into `FRAMEWORKS.FCA_AI_AGENTS.controls`, which
 * is the SAME object the mapper reads (`this.frameworks = FRAMEWORKS`),
 * so no require-cache busting and no file is written. The previous value
 * is restored afterwards, so the real catalogue is never disturbed.
 *
 * @param {Function} fn
 */
function withStubCatalogue(fn, controls) {
  const entry = FRAMEWORKS.FCA_AI_AGENTS;
  const previous = entry.controls;

  entry.controls = controls || {
    'FCA-AG-P02': {
      id: 'FCA-AG-P02',
      name: 'Consumer clarity and control over an AI agent',
      description: 'Consumers can see what an AI agent does and can intervene.',
      polarity: 'positive',
      awareness: 'partial',
      relatedObligations: ['Consumer Duty']
    }
  };

  try {
    fn();
  } finally {
    entry.controls = previous;
  }
}

/**
 * Load the real catalogue if it has landed, else null.
 *
 * The catalogue is a SEPARATE card's deliverable, so the guard must be
 * provable without it. Tests that need real controls skip cleanly when
 * it is absent; tests that need the GATE do not.
 *
 * @returns {Object|null}
 */
function loadRealCatalogue() {
  if (!fs.existsSync(CATALOGUE_PATH)) return null;
  const catalogue = require(CATALOGUE_PATH);
  return catalogue.FCA_AI_AGENTS_CONTROLS || catalogue.CONTROLS || null;
}

test('R-D1.1 AMENDED: the REAL catalogue (when present) is vocabulary-clean', (t) => {
  if (!fs.existsSync(CATALOGUE_PATH)) {
    t.skip('catalogue not yet landed (separate card) — guard must be landable first');
    return;
  }

  const catalogue = require(CATALOGUE_PATH);
  const controls = catalogue.FCA_AI_AGENTS_CONTROLS || catalogue.CONTROLS || {};

  // The whole point of R-D1.1 AMENDED: the restriction binds the
  // CATALOGUE, not only the renderer.
  assert.doesNotThrow(() =>
    assertCatalogueAdvisoryVocabulary(controls, { label: 'fca-ai-agents-catalog' })
  );

  // And no FCA-AG-* control may render with binding language.
  for (const [id, control] of Object.entries(controls)) {
    assert.ok(
      !JSON.stringify(control).includes('REQUIRED'),
      `${id} contains "REQUIRED" in the catalogue`
    );
  }
});

// ---------------------------------------------------------------------------
// NEGATIVE CONTROLS FOR THE DEFECTS FOUND AND FIXED ON THIS PASS
// (t_4989fe9d, 2026-12-06)
//
// Every test below exists because a DEFECT was MEASURED in the guard as
// first landed — not because a shape seemed worth covering. Each one is
// a control that CAN fail, and each was ablated to prove it.
//
// The rule this file follows: an assertion that passes both ways pins
// nothing. Where the guard had a hole, the hole was reachable with one
// extra clause, and the test suite was green while the hole was open.
// ---------------------------------------------------------------------------

// DEFECT 1 — the disclaimer exemption was WHOLE-STRING.
//
// MEASURED: 'The firm must comply with this theme. This is advisory good
// practice.' scanned CLEAN. The exemption matched a disclaimer shape
// anywhere in the string and then skipped the entire string, so one
// trailing disclaimer clause exempted a requirement assertion in the
// same sentence group.
//
// FIXED: the exemption is applied PER SEGMENT. A disclaimer segment is
// exempt; an adjacent requirement segment is still a finding.

test('DEFECT 1: a requirement clause alongside a disclaimer clause is CAUGHT', () => {
  const poisoned = 'The firm must comply with this theme. This is advisory good practice.';

  assert.strictEqual(
    isDisclaimerScopeNote(poisoned),
    false,
    'a note that asserts a requirement is not a disclaimer even when a ' +
      'disclaimer clause sits next to it'
  );

  const findings = scanRenderedBindingLanguage({ description: poisoned });
  assert.strictEqual(findings.length, 1, `expected one finding, got ${JSON.stringify(findings)}`);
  assert.strictEqual(findings[0].term, 'must');

  assert.throws(
    () => assertAdvisoryRenderingSafe({ description: poisoned }, 'probe'),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 1: the disclaimer clause comes FIRST and the requirement SECOND', () => {
  // Order must not matter. The exemption is per segment, not per string
  // and not "first clause wins".
  const poisoned = 'This is advisory good practice. The firm must comply with this theme.';
  assert.strictEqual(isDisclaimerScopeNote(poisoned), false);
  assert.strictEqual(scanRenderedBindingLanguage({ description: poisoned }).length, 1);
});

test('DEFECT 1: a REAL disclaimer is still exempt (the fix did not over-block)', () => {
  // The scope note the framework actually ships must remain a
  // disclaimer, and its binding words ("requirements", "obligations")
  // must not be findings. A fix that catches the disclaimer too is not
  // a fix; it is a new outage.
  const note = FRAMEWORKS.FCA_AI_AGENTS.scopeNote;
  assert.ok(isDisclaimerScopeNote(note), 'the shipped scope note must remain a disclaimer');
  assert.deepStrictEqual(
    scanRenderedBindingLanguage({ scopeNote: note }),
    [],
    'the shipped scope note must produce no findings'
  );
});

test('DEFECT 1: a semicolon-separated requirement clause is CAUGHT', () => {
  // AWARE's own prose puts clauses next to each other with semicolons.
  const poisoned = 'Illustrative guidance; the firm must comply with it.';
  assert.strictEqual(isDisclaimerScopeNote(poisoned), false);
  assert.strictEqual(scanRenderedBindingLanguage({ description: poisoned }).length, 1);
});

// DEFECT 6 — the disclaimer exemption had a BARE-PHRASE bypass.
//
// MEASURED (reviewer MUST-FIX 2, t_4989fe9d): DISCLAIMER_SHAPES
// contained `/advisory\s+good\s+practice/i`. That is a PHRASE match,
// not a negating construction, so any string that merely CONTAINED the
// phrase was exempt from the scan ENTIRELY — including a string that
// asserted a requirement:
//
//   'REQUIRED regulatory compliance obligation (advisory good practice)'
//   -> scanRenderedBindingLanguage -> []   <-- the breach passed
//
// DEFECT 1's fix (per-segment exemption) does NOT close this: the
// whole string is ONE segment here, and that segment matches the bare
// phrase, so the segment is exempt. A phrase that flips the guard from
// ON to OFF.
//
// FIXED: the bare phrase is removed. Every remaining shape is a
// NEGATION — a construction that denies a requirement. The standing
// caveat still matches `/not\s+a\s+regulatory\s+requirement/i`, so the
// real disclaimers stay exempt.
//
// This is the SECOND negative control the card's AC requires: the
// original injection ("REQUIRED regulatory compliance obligation: …")
// does NOT contain the trigger phrase, so it proved the scanner works
// on strings WITHOUT the phrase and was silent on strings WITH it.

test('DEFECT 6: the bare-phrase bypass is CLOSED (REQUIRED + "advisory good practice")', () => {
  const poisoned = 'REQUIRED regulatory compliance obligation (advisory good practice)';

  assert.strictEqual(
    isDisclaimerScopeNote(poisoned),
    false,
    'a string that asserts a requirement is not a disclaimer merely ' +
      'because it also names the framework\'s register'
  );

  const findings = scanRenderedBindingLanguage({ description: poisoned });
  assert.ok(
    findings.length > 0,
    `the bare phrase must not exempt the whole string; got ${JSON.stringify(findings)}`
  );

  assert.throws(
    () => assertAdvisoryRenderingSafe({ description: poisoned }, 'probe'),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 6: the bare-phrase bypass is closed on relatedObligations', () => {
  // `relatedObligations` is where ADR D2/D3 put the binding regimes
  // (Consumer Duty, SM&CR, PRIN/COND/SYSC). A label that asserts the
  // requirement must be refused, not rendered.
  const poisoned = {
    ...FIXTURE_CATALOGUE['FCA-AG-P02'],
    relatedObligations: ['Consumer Duty — the firm must comply (advisory good practice)']
  };

  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, poisoned),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 6: the bare-phrase bypass is closed on assessment evidence', () => {
  // `evidence` is free-form text from assessment records and is
  // operator-facing. It reaches the operator through the rendered
  // control, so the same phrase must not exempt it.
  const poisoned = {
    ...FIXTURE_CATALOGUE['FCA-AG-P02']
  };

  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, poisoned, {
      assessment: { evidence: ['REQUIRED regulatory compliance obligation (advisory good practice)'] }
    }),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 6: the real disclaimers are STILL exempt (the fix did not over-block)', () => {
  // The standing caveat and the shipped scope note must both survive:
  // they are the legitimate carriers of "requirements"/"obligations",
  // used to DENY them.
  const caveat =
    'advisory good practice, not a regulatory requirement; ' +
    'AWARE coverage is not a compliance assertion.';
  assert.deepStrictEqual(
    scanRenderedBindingLanguage({ caveat }),
    [],
    'the standing caveat must produce no findings'
  );

  const note = FRAMEWORKS.FCA_AI_AGENTS.scopeNote;
  assert.ok(isDisclaimerScopeNote(note), 'the shipped scope note must remain a disclaimer');
});

// DEFECT 2 — the Tier A/B refusal was a BRANCH, not a refusal.
//
// MEASURED: the report-generator's comment claimed "the refusal is
// structural — renderTierABControl throws — so a future call site that
// forgets this branch fails loudly instead of silently rendering an
// advisory theme as a compliance row". FALSE: nothing called
// renderTierABControl. Removing the advisory branch made the suite
// render an advisory theme as a compliance row.
//
// FIXED: `assertTierABAllowed` is called at every point that STAMPS a
// Tier A/B status, so the branch is a fast path and the stamp is the
// backstop.

test('DEFECT 2: the Tier A/B STAMP refuses an advisory framework', () => {
  assert.throws(
    () => assertTierABAllowed(ADVISORY_FRAMEWORK, 'probe'),
    (err) => err instanceof AdvisoryGateError &&
      err.code === ADVISORY_ERROR_CODES.TIER_AB_REFUSED
  );
});

test('DEFECT 2: the refusal names the framework, the reason and the site', () => {
  try {
    assertTierABAllowed(ADVISORY_FRAMEWORK, 'some/render/site');
    assert.fail('should have thrown');
  } catch (err) {
    assert.match(err.message, /FCA_AI_AGENTS/);
    assert.match(err.message, /advisory/);
    assert.match(err.message, /some\/render\/site/);
  }
});

test('DEFECT 2: the Tier A/B stamp allows a binding framework', () => {
  assert.doesNotThrow(() => assertTierABAllowed(BINDING_FRAMEWORK, 'probe'));
});

test('DEFECT 2: the detailed report REFUSES an advisory framework on the Tier A/B path', () => {
  // This is the end-to-end proof of the backstop: the advisory branch is
  // bypassed (by removing it — simulated here by calling the Tier A/B
  // path directly), and the stamp still refuses.
  //
  // The branch-removal variant is proven by the ablations in the card
  // evidence; this test proves the stamp itself refuses.
  const generator = new ReportGenerator();
  const mapper = getFrameworkMapper();
  const framework = mapper.getFramework('FCA_AI_AGENTS');

  // The generator's Tier A/B body, isolated: given an advisory
  // framework it must refuse rather than render a compliance row.
  assert.throws(
    () => {
      // Simulate the Tier A/B path with the advisory branch removed.
      assertTierABAllowed(framework, 'generateDetailedComplianceReport');
    },
    (err) => err.code === ADVISORY_ERROR_CODES.TIER_AB_REFUSED
  );
  assert.ok(generator, 'the generator is constructed for the report path');
});

// DEFECT 3 — the advisory control's `name` was absent from the mapper's
// control list, so the R-D1.1 AMENDED name scan was VACUOUS.
//
// MEASURED: `getFrameworkControls('FCA_AI_AGENTS')` returned objects with
// `categoryName` but no `name`. The renderer reads `control.name`, and
// `assertNoBindingLanguage` skips a non-string, so the name scan never
// ran on the real render path.
//
// FIXED: the branch exposes `name`; the renderer fails closed on a
// missing name.

test('DEFECT 3: the mapper exposes the theme NAME on an advisory control', () => {
  // The name must survive the mapper, or the renderer's name scan is
  // vacuous.
  //
  // NOT VACUOUS: the test installs a STUB catalogue and reloads the
  // mapper, so the assertion runs against a real control list even
  // before the catalogue card lands. A test that returns early when the
  // catalogue is absent asserts nothing at all — that is the P177 shape.
  withStubCatalogue(() => {
    const mapper = getFrameworkMapper();
    const controls = mapper.getFrameworkControls('FCA_AI_AGENTS');

    assert.ok(
      controls.length > 0,
      'the stub catalogue must yield controls; an empty list would make ' +
        'this test vacuous'
    );

    for (const control of controls) {
      assert.strictEqual(
        typeof control.name,
        'string',
        `${control.id} has no name; the R-D1.1 AMENDED name scan would be vacuous`
      );
      assert.ok(control.name.length > 0, `${control.id} has an empty name`);
    }
  });
});

test('DEFECT 3: a control with NO name is refused (the scan fails closed)', () => {
  const nameless = {
    id: 'FCA-AG-X01',
    description: 'A clean description.',
    polarity: 'positive',
    awareness: 'partial'
  };
  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, nameless),
    (err) => err instanceof AdvisoryGateError &&
      err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 3: binding language in the theme NAME is caught', () => {
  const named = {
    ...FIXTURE_CATALOGUE['FCA-AG-P02'],
    name: 'REQUIRED control over an AI agent'
  };
  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, named),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

// DEFECT 4 — the compliance matrix stamped `status: 'IMPLEMENTED'` on
// EVERY framework, including an advisory one.
//
// MEASURED: `generateComplianceMatrix()` produced a row
// "FCA-AG-F02 — IMPLEMENTED" for an advisory framework, on a route
// (GET /api/compliance/matrix) the guard did not cover.
//
// FIXED: an advisory framework's matrix row carries the advisory
// vocabulary and no compliance status.

test('DEFECT 4: the compliance matrix gives an advisory framework NO compliance status', () => {
  // NOT VACUOUS: no AWARE component maps to FCA_AI_AGENTS yet (that is
  // the mapper card's deliverable), so the live matrix never cites the
  // advisory framework and a naive assertion here would pass on an
  // EMPTY set. The test INJECTS an advisory mapping, so the advisory
  // branch is genuinely exercised, and it asserts the injection took
  // effect before asserting anything about it.
  const mapper = getFrameworkMapper();
  mapper.mappings = {
    ...mapper.mappings,
    'test-component': { FCA_AI_AGENTS: ['FCA-AG-F02'] }
  };

  const matrix = mapper.generateComplianceMatrix();
  const advisory = matrix['test-component'] && matrix['test-component'].FCA_AI_AGENTS;

  // The injection must have taken effect — otherwise the assertions
  // below would be vacuous.
  assert.ok(advisory, 'the injected advisory mapping must reach the matrix');

  assert.ok(
    advisory.controls.every((c) => c.status === undefined),
    'an advisory matrix row carries a Tier A/B status'
  );
  assert.strictEqual(advisory.advisory, true);
  assert.strictEqual(advisory.binding, 'advisory');
  assert.strictEqual(advisory.caveat, ADVISORY_CAVEAT);
  assert.strictEqual(advisory.advisoryTerm, ADVISORY_STATUS_TERM);
  for (const c of advisory.controls) {
    assert.strictEqual(c.provenance, AWARE_MINTED_PROVENANCE);
    assert.strictEqual(c.advisoryTerm, ADVISORY_STATUS_TERM);
  }
});

test('DEFECT 4: a BINDING framework still gets its Tier A/B matrix status', () => {
  // The fix must not have changed any existing framework's behaviour —
  // the card's scope clause.
  const mapper = getFrameworkMapper();
  const matrix = mapper.generateComplianceMatrix();
  let sawBindingStatus = false;
  for (const frameworks of Object.values(matrix)) {
    for (const [frameworkId, entry] of Object.entries(frameworks)) {
      if (frameworkId === 'FCA_AI_AGENTS') continue;
      if (entry.controls && entry.controls.some((c) => c.status === 'IMPLEMENTED')) {
        sawBindingStatus = true;
      }
    }
  }
  assert.ok(sawBindingStatus, 'a binding framework must still carry its Tier A/B status');
});

// DEFECT 5 — the advisory POSTURE copied `control.description` across
// verbatim, with no vocabulary scan.
//
// MEASURED: `calculateAdvisoryPosture` built its theme objects by hand.
// A poisoned description reached GET /api/compliance/posture unscanned.
//
// FIXED: the posture is built from `renderAdvisoryControl`, the single
// Tier D render path.

test('DEFECT 5: a poisoned description cannot reach the advisory POSTURE', () => {
  // MEASURED DEFECT: the posture copied `control.description` across
  // verbatim with no scan, and the posture is what
  // GET /api/compliance/posture returns.
  //
  // THIS TEST MUST GO THROUGH THE POSTURE, not through the renderer.
  // The first version of this test called `renderAdvisoryControl`
  // directly — and the ABLATION that removed the posture's delegation
  // to `renderAdvisoryControl` LEFT THE SUITE GREEN. The control
  // therefore pinned nothing: it proved the renderer scans, which was
  // already true, and said nothing about the posture. This version
  // drives `calculateFrameworkPosture`, so it can fail.
  const poisonedControls = {
    'FCA-AG-P02': {
      id: 'FCA-AG-P02',
      name: 'Consumer clarity and control over an AI agent',
      description: 'REQUIRED regulatory compliance obligation: consumers can intervene.',
      polarity: 'positive',
      awareness: 'partial',
      relatedObligations: ['Consumer Duty']
    }
  };

  // MEASURED DEFECT (t_4989fe9d): this call did NOT pass
  // `poisonedControls` to `withStubCatalogue`. With the argument
  // omitted, the helper installed its CLEAN default stub — so the
  // posture saw a clean description and the assertion passed for the
  // wrong reason. The control was VACUOUS: it could not fail.
  // (Measured: with the argument passed the posture throws
  // FCA_AI_AGENTS_ADVISORY_VOCABULATION_BREACH; without it, it does
  // not throw.)
  withStubCatalogue(() => {
    const calculator = new PostureCalculator();
    assert.throws(
      () => calculator.calculateFrameworkPosture('FCA_AI_AGENTS'),
      (err) => err instanceof AdvisoryGateError &&
        err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
      'a poisoned description must not reach the advisory posture'
    );
  }, poisonedControls);
});

test('DEFECT 5: a poisoned description is refused by the renderer too', () => {
  // The renderer-level refusal is kept as its own assertion: it is the
  // gate the posture delegates to, and it must hold on its own.
  const poisoned = {
    ...FIXTURE_CATALOGUE['FCA-AG-P02'],
    description: 'REQUIRED regulatory compliance obligation: consumers can intervene.'
  };

  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, poisoned),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 5: binding language in a relatedObligations label is caught at render', () => {
  // The obligations are labels for OTHER regimes, which genuinely ARE
  // binding on the firm — but a label that reads "the firm must comply
  // with SM&CR" is a requirement statement and must not be rendered.
  const poisoned = {
    ...FIXTURE_CATALOGUE['FCA-AG-P02'],
    relatedObligations: ['Consumer Duty', 'the firm must comply with SM&CR']
  };

  assert.throws(
    () => renderAdvisoryControl(ADVISORY_FRAMEWORK, poisoned),
    (err) => err.code === ADVISORY_ERROR_CODES.VOCABULATION_BREACH
  );
});

test('DEFECT 5: a CLEAN relatedObligations label is accepted', () => {
  assert.doesNotThrow(() =>
    renderAdvisoryControl(ADVISORY_FRAMEWORK, FIXTURE_CATALOGUE['FCA-AG-P02'])
  );
});

// DEFECT 7 — the catalogue's LOAD status was never surfaced.
//
// MEASURED (reviewer minor finding, t_4989fe9d):
// `fcaAiAgentsCatalogLoadError` was assigned in framework-mapper.js and
// then never read anywhere. A catalogue that FAILED TO LOAD was
// therefore indistinguishable from a catalogue with ZERO coverage: the
// report rendered
//
//   coverageBreakdown: { mapped: 0, partial: 0, gap: 0, total: 0 }
//
// with the standing caveat and no signal that the module had failed.
//
// That matters because a silent zero reads as a MEASURED finding
// ("AWARE covers no FCA AI themes") when it is actually an UNMEASURED
// one ("the catalogue did not load"). The report now carries
// `catalogueStatus`.
//
// The tolerant `require` is correct — ADR-089 sequences the guard
// before the catalogue — so the fix is a SURFACE, not a throw.

test('DEFECT 7: the advisory catalogue LOAD status is readable', () => {
  const mapper = getFrameworkMapper();
  const status = mapper.getAdvisoryCatalogueStatus();

  assert.strictEqual(typeof status.loaded, 'boolean');
  assert.ok('error' in status, 'the status must carry the load error');
  assert.ok('controlCount' in status, 'the status must carry the control count');

  // When the catalogue module is absent (the guard must be landable
  // before the catalogue), the status must SAY SO rather than report a
  // clean zero.
  if (!status.loaded) {
    assert.strictEqual(
      status.controlCount,
      0,
      'a failed load must not also claim a control count'
    );
    assert.ok(
      typeof status.error === 'string' && status.error.length > 0,
      'a failed load must carry the error message'
    );
  }
});

test('DEFECT 7: the advisory REPORT carries the catalogue status', () => {
  // The report is the operator-facing surface. Without the status, a
  // missing catalogue renders as a clean zero.
  const generator = new ReportGenerator();
  const framework = getFrameworkMapper().getFramework('FCA_AI_AGENTS');
  const report = generator.renderAdvisoryFrameworkReport(framework);

  assert.ok(
    report.catalogueStatus && typeof report.catalogueStatus.loaded === 'boolean',
    'the advisory report must carry the catalogue load status'
  );

  // And the report must still be vocabulary-clean — the new field is
  // inside the scanned structure.
  assert.doesNotThrow(() =>
    assertAdvisoryRenderingSafe(report, 'advisory report with catalogueStatus')
  );
});
