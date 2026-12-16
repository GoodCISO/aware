// src/policies/index.js
// Policy Module — Public API for Phase 1.2 Per-Agent Sandbox Policies + ADR (internal)

const {
  PolicyAction,
  PolicyVersion,
  ConditionType,
  ToolRiskLevel,
  DataTier,
  createPolicy,
  validatePolicy,
  generatePolicyId,
  parseFrequency
} = require('./model');

const {
  ToolCatalog,
  getToolCatalog,
  DEFAULT_TOOLS
} = require('./tool-catalog');

const {
  PolicyStore,
  getPolicyStore
} = require('./store');

const {
  PolicyEngine,
  getPolicyEngine,
  Decision,
  DEFAULT_DECISION
} = require('./engine');

// ADR (internal): Tool Access Control
const {
  ROLES,
  evaluatePermission,
  roleExists,
  getRole,
  getAllRoles,
  initializeRolePatterns
} = require('./permission-model');

const {
  ShadowDetector,
  ShadowState,
  getShadowDetector
} = require('./shadow-detector');

const {
  ToolObservationProxy,
  createToolObservationProxy
} = require('./tool-observation-proxy');

// The RUNTIME owner of the proxy. The proxy above has no caller of its
// own in `src/` (ADR-080 §3.1, ADR-084 §4.1) — the runtime is what
// constructs it, once per process, and gives it a real tool catalogue, a
// real shadow detector and a composed audit sink.
const {
  ToolObservationRuntime,
  createToolObservationRuntime,
  getToolObservationRuntime,
  isToolObservationRuntimeConstructed,
  resetToolObservationRuntime
} = require('./tool-observation-runtime');

// The coordinator's tool-observation seam (t_d5ca01a0). It parses an
// ANNOUNCED tool call out of a `/coordinate` request and routes it
// through the process-wide runtime above.
const {
  constructToolObserverAtStartup,
  isToolObserverConstructed,
  observeAnnouncedToolCall,
  observeAnnouncedRequest
} = require('./announced-tool-observation');

const {
  parseToolAnnouncement,
  parseToolAnnouncementDetail
} = require('./tool-announcement');

const {
  resolveCatalogueToolName,
  isKnownCatalogueTool
} = require('./tool-identity');

const {
  validateParameters,
  createSchemaBuilder,
  PARAMETER_VALIDATORS
} = require('./parameter-validator');

const {
  ToolAuditLogger,
  getToolAuditLogger
} = require('./tool-audit-logger');

module.exports = {
  // Model
  PolicyAction,
  PolicyVersion,
  ConditionType,
  ToolRiskLevel,
  DataTier,
  createPolicy,
  validatePolicy,
  generatePolicyId,
  parseFrequency,

  // Tool Catalog
  ToolCatalog,
  getToolCatalog,
  DEFAULT_TOOLS,

  // Policy Store
  PolicyStore,
  getPolicyStore,

  // Policy Engine
  PolicyEngine,
  getPolicyEngine,
  Decision,
  DEFAULT_DECISION,

  // ADR (internal): Tool Access Control
  // Permission Model (RBAC)
  ROLES,
  evaluatePermission,
  roleExists,
  getRole,
  getAllRoles,
  initializeRolePatterns,

  // Shadow Detection
  ShadowDetector,
  ShadowState,
  getShadowDetector,

  // Tool Observation Proxy
  ToolObservationProxy,
  createToolObservationProxy,

  // Tool Observation Runtime (the proxy's process-wide owner)
  ToolObservationRuntime,
  createToolObservationRuntime,
  getToolObservationRuntime,
  isToolObservationRuntimeConstructed,
  resetToolObservationRuntime,

  // The coordinator's tool-observation seam (t_d5ca01a0)
  constructToolObserverAtStartup,
  isToolObserverConstructed,
  observeAnnouncedToolCall,
  observeAnnouncedRequest,
  parseToolAnnouncement,
  parseToolAnnouncementDetail,
  resolveCatalogueToolName,
  isKnownCatalogueTool,

  // Parameter Validation
  validateParameters,
  createSchemaBuilder,
  PARAMETER_VALIDATORS,

  // Audit Logging
  ToolAuditLogger,
  getToolAuditLogger
};
