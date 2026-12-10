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
