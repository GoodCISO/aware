// Fully auto-detected compliance: every control assessed from signals,
// manual overrides, advisory coverage-only, org/physical ceiling.
const { test } = require('node:test');
const assert = require('node:assert');
const {
  classifyControl, autoAssessFramework, autoAssessAll, collectSignals,
} = require('../../../src/compliance/auto-detector');
const { getFrameworkMapper } = require('../../../src/compliance/framework-mapper');

const ALL_STRONG = {
  generatedAt: '2026-12-21T15:00:00Z',
  signals: Object.fromEntries(
    ['registry', 'capabilities', 'users', 'auth', 'killSwitch', 'policies',
      'shadowDetection', 'credentialClassifier', 'auditChain', 'producer',
      'alerts', 'observations', 'diary', 'history', 'monitoring',
      'complianceCatalogues', 'evidenceCollectors', 'docs', 'adrs', 'tests',
      'secretScanning', 'identityModule', 'gatewayModule', 'coordinatorModule',
      'budgetModule', 'disclosureModule', 'emergencyModule', 'governanceModule',
      'routingModule', 'trainingModule', 'acsModule', 'skillScanner',
      'mcpClassifier', 'sandbox', 'parameterValidator', 'toolIdentity',
      'engineSecret', 'deployment', 'backup',
    ].map((id) => [id, { strength: 1, evidence: `${id} strong` }])),
};
const ALL_ABSENT = {
  generatedAt: ALL_STRONG.generatedAt,
  signals: Object.fromEntries(Object.keys(ALL_STRONG.signals)
    .map((id) => [id, { strength: 0, evidence: `${id} absent` }])),
};

test('strong signals auto-detect COMPLIANT with evidence', () => {
  const r = classifyControl(
    { id: 'LOG-01', category: 'LOG', name: 'Audit logging', description: 'Log audit events' },
    ALL_STRONG);
  assert.equal(r.status, 'COMPLIANT');
  assert.equal(r.source, 'auto-detected');
  assert.ok(r.evidence.length > 0);
});

test('absent signals auto-detect NON_COMPLIANT, never NOT_ASSESSED', () => {
  const r = classifyControl(
    { id: 'LOG-01', category: 'LOG', name: 'Audit logging', description: 'Log audit events' },
    ALL_ABSENT);
  assert.equal(r.status, 'NON_COMPLIANT');
  assert.ok(r.gaps.length > 0);
});

test('organisation controls capped at PARTIAL on software evidence alone', () => {
  const r = classifyControl(
    { id: 'GRC-01', category: 'GRC', name: 'Governance policy', description: 'Governance oversight policy' },
    ALL_STRONG);
  assert.equal(r.status, 'PARTIAL');
  assert.ok(r.score <= 0.74);
});

test('manual assessment overrides auto-detection', () => {
  const framework = { id: 'TEST_FW', name: 'Test', binding: 'binding' };
  const controls = [{ id: 'LOG-01', category: 'LOG', name: 'Audit logging' }];
  const manual = new Map([['TEST_FW:LOG-01',
    { status: 'COMPLIANT', evidence: ['auditor report'], assessedAt: 1 }]]);
  const r = autoAssessFramework(framework, controls, manual, ALL_ABSENT);
  assert.equal(r.results[0].status, 'COMPLIANT');
  assert.equal(r.results[0].source, 'manual');
  assert.equal(r.counts.manual, 1);
});

test('advisory frameworks get coverage, never a compliance status', () => {
  const framework = { id: 'ADV', name: 'Advisory', binding: 'advisory' };
  const controls = [{ id: 'X-1', category: 'LOG', name: 'Audit logging' }];
  const r = autoAssessFramework(framework, controls, new Map(), ALL_STRONG);
  assert.equal(r.results[0].status, undefined);
  assert.equal(r.results[0].coverage, 'mapped');
});

test('every catalogue control has a detector (100% coverage)', () => {
  const report = autoAssessAll(getFrameworkMapper(), new Map(), ALL_STRONG);
  assert.equal(report.detectorCoverage, 1);
  assert.equal(report.totals.assessed, report.totals.controls);
  assert.ok(report.totals.controls >= 300);
  for (const f of report.frameworks) {
    assert.equal(f.controlsAssessed, f.controlsTotal, f.frameworkId);
    for (const r of f.results) {
      assert.ok(r.domains.length > 0, `${f.frameworkId}:${r.controlId} has domains`);
      if (!f.advisory) assert.ok(r.status, `${f.frameworkId}:${r.controlId} assessed`);
    }
  }
});

test('collectSignals reads real repository signals', () => {
  const { signals } = collectSignals();
  assert.ok(signals.docs.strength > 0);
  assert.ok(signals.tests.strength > 0);
  assert.ok(signals.complianceCatalogues.strength > 0);
});
