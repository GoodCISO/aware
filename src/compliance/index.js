// src/compliance/index.js
// Compliance Module — Public API for ADR (internal) Compliance Mapping & Reporting

const {
  FrameworkMapper,
  getFrameworkMapper,
  FRAMEWORKS,
  AWARE_COMPONENT_MAPPINGS
} = require('./framework-mapper');

const {
  EvidenceCollector,
  getEvidenceCollector,
  EvidenceSourceType,
  EvidenceStatus
} = require('./evidence-collector');

const {
  PostureCalculator,
  getPostureCalculator,
  ComplianceStatus,
  GapSeverity
} = require('./posture-calculator');

const {
  GapTracker,
  getGapTracker,
  GapStatus
} = require('./gap-tracker');

const {
  ReportGenerator,
  getReportGenerator,
  ReportType
} = require('./report-generator');

// ADR-089 §D1 / §D6 — the Tier D advisory gate. Exported so the
// catalogue card, the coverage-doc card and the tests can all reach the
// same guard rather than each re-implementing a scan.
const {
  ADVISORY_VOCABULARY,
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  BINDING_LANGUAGE_PATTERN,
  ADVISORY_ERROR_CODES,
  ADVISORY_FRAMEWORK_EMITTED_FIELDS,
  AdvisoryGateError,
  isAdvisoryFramework,
  scanBindingLanguage,
  assertNoBindingLanguage,
  assertCatalogueAdvisoryVocabulary,
  advisoryTermForControl,
  assertTierABAllowed,
  renderAdvisoryControl,
  renderAdvisoryFramework,
  renderTierABControl,
  scanRenderedBindingLanguage,
  assertAdvisoryRenderingSafe,
  assertAdvisoryVocabularyTerm,
  isDisclaimerScopeNote,
  isDisclaimerClause,
  splitSentences,
  splitClauses,
  scanTextBindings,
  assertScopeNoteIsDisclaimer,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat,
  sanitiseAdvisoryFrameworkEntry
} = require('./advisory-gate');

const {
  COMPLIANCE_ROLES,
  checkPermission,
  createComplianceAccessControl,
  getComplianceRoles,
  getRolePermissions,
  complianceRead,
  complianceWrite,
  complianceAdmin,
  reportsRead,
  reportsWrite,
  reportsApprove,
  gapsRead,
  gapsWrite,
  gapsAdmin
} = require('../api/middleware/compliance-access-control');

module.exports = {
  // Framework Mapping
  FrameworkMapper,
  getFrameworkMapper,
  FRAMEWORKS,
  AWARE_COMPONENT_MAPPINGS,

  // Evidence Collection
  EvidenceCollector,
  getEvidenceCollector,
  EvidenceSourceType,
  EvidenceStatus,

  // Posture Calculation
  PostureCalculator,
  getPostureCalculator,
  ComplianceStatus,
  GapSeverity,

  // Gap Tracking
  GapTracker,
  getGapTracker,
  GapStatus,

  // Report Generation
  ReportGenerator,
  getReportGenerator,
  ReportType,

  // ADR-089 Tier D Advisory Gate
  ADVISORY_VOCABULARY,
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  BINDING_LANGUAGE_PATTERN,
  ADVISORY_ERROR_CODES,
  ADVISORY_FRAMEWORK_EMITTED_FIELDS,
  AdvisoryGateError,
  isAdvisoryFramework,
  scanBindingLanguage,
  assertNoBindingLanguage,
  assertCatalogueAdvisoryVocabulary,
  advisoryTermForControl,
  assertTierABAllowed,
  renderAdvisoryControl,
  renderAdvisoryFramework,
  renderTierABControl,
  scanRenderedBindingLanguage,
  assertAdvisoryRenderingSafe,
  assertAdvisoryVocabularyTerm,
  isDisclaimerScopeNote,
  isDisclaimerClause,
  splitSentences,
  splitClauses,
  scanTextBindings,
  assertScopeNoteIsDisclaimer,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat,
  sanitiseAdvisoryFrameworkEntry,

  // Access Control
  COMPLIANCE_ROLES,
  checkPermission,
  createComplianceAccessControl,
  getComplianceRoles,
  getRolePermissions,
  complianceRead,
  complianceWrite,
  complianceAdmin,
  reportsRead,
  reportsWrite,
  reportsApprove,
  gapsRead,
  gapsWrite,
  gapsAdmin
};
