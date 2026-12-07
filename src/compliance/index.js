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

// FCA AI-agents guidance (ADR-089, Tier D — advisory). The catalogue is a
// vendored, AWARE-minted set of the FCA's enumerated good-practice themes;
// the FCA publishes no control identifiers of its own.
const {
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS,
  FCA_AI_AGENTS_AWARENESS_BREAKDOWN,
  FCA_AI_AGENTS_PROVENANCE,
  FCA_AI_AGENTS_SOURCE_CAVEAT
} = require('./fca-ai-agents-catalog');

const {
  createFCAIAgentsMapper,
  classify: classifyFCAIAgents,
  classifyAndLog: classifyAndLogFCAIAgents,
  classifyChainSegment: classifyChainSegmentFCAIAgents
} = require('./fca-ai-agents-mapper');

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

const {
  BINDING_LANGUAGE_PATTERN,
  REGULATORY_CLAIM_PATTERN,
  GUARDED_CONTROL_FIELDS,
  NonBindingGuardError,
  scanBindingLanguage,
  assertNoBindingLanguage,
  isNonBindingFramework,
  assertNonBindingControls,
  assertNonBindingDisclaimer,
  assertNonBindingFrameworks
} = require('./non-binding-guard');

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

  // FCA AI-agents guidance (ADR-089 — Tier D, advisory)
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS,
  FCA_AI_AGENTS_AWARENESS_BREAKDOWN,
  FCA_AI_AGENTS_PROVENANCE,
  FCA_AI_AGENTS_SOURCE_CAVEAT,
  createFCAIAgentsMapper,
  classifyFCAIAgents,
  classifyAndLogFCAIAgents,
  classifyChainSegmentFCAIAgents,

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
  gapsAdmin,

  // Non-binding guard — the class-level control for advisory /
  // non-binding regulatory sources. A framework is in scope by declaring
  // `binding: 'advisory'`; the guard then asserts that no per-control
  // string claims a regulatory requirement.
  BINDING_LANGUAGE_PATTERN,
  REGULATORY_CLAIM_PATTERN,
  GUARDED_CONTROL_FIELDS,
  NonBindingGuardError,
  scanBindingLanguage,
  assertNoBindingLanguage,
  isNonBindingFramework,
  assertNonBindingControls,
  assertNonBindingDisclaimer,
  assertNonBindingFrameworks
};
