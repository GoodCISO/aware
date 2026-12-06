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
  assert.strictEqual(
    BINDING_LANGUAGE_PATTERN.source,
    '\\b(required|must|mandatory|shall|obligat\\w*|non-?compliant|breach(?:es)?)\\b'
  );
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
