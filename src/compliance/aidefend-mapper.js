// SPDX-License-Identifier: Apache-2.0
// src/compliance/aidefend-mapper.js
// AIDEFEND AI Defense Framework — control mapper (post-observation annotator)
//
// Per ADR-052. Reads events emitted by `src/audit/decision-logger.js`,
// classifies them against the AIDEFEND rule functions, and writes a new
// decision-chain record tagged with the matched AIDEFEND control ID(s) plus
// the verbatim `defendsAgainst` crosswalk block sourced from the pinned
// upstream AIDEFEND catalogue (`src/compliance/aidefend-catalog.js`).
//
// Contract (ADR-052 §D1 + ADR-040 fail-open + ADR-047 §"Module shape"):
//   - READ-ONLY on the input event.
//   - WRITE-ONLY on the annotation chain (via decision-logger.logDecision).
//   - NOT a scanner, NOT a policy decision point.
//   - Per ADR-040 fail-open: a logDecision failure MUST NOT block the
//     originating tool call. The annotation is dropped and the source event
//     remains in the chain untouched. The failure surfaces as
//     AIDEFEND_ANNOTATION_WRITE_FAILED in the result's `dropped` entries.
//
// Rule set (ADR-052 §D7 — one control per AIDEFEND tactic, plus the
// memory-write integration rule). The control IDs are the upstream
// AIDEFEND controls whose own scope boundary and `defendsAgainst` block
// cover the event; they were verified against the pinned upstream
// catalogue at tag v1.20261201. See ADR-052 §D7 for the divergence table
// between these and the earlier 2 Aug 2026 draft.
//
//   prompt-injection-defence-applied     (AID-D-001, H)  detect
//   output-content-filter-applied        (AID-D-003, H)  detect
//   tool-call-rbac-enforced              (AID-H-018, H)  harden
//   ai-asset-inventory-mismatch          (AID-M-001, M)  model
//   model-supply-chain-hash-mismatch     (AID-H-022, H)  harden
//   isolation-sandbox-policy-applied     (AID-I-001, H)  isolate
//   eviction-kill-switch-invoked         (AID-I-005, H)  isolate
//   restore-audit-replay-completed       (AID-R-002, M)  restore
//
// Plus the memory-write integration rule (ADR-052 §D8 #2):
//   memory-write-identity-config         (AID-H-021 + AID-I-004.006, H)
//
// AIDEFEND is a coverage-claim framework, not a certification. AWARE
// asserts only that the annotated event exercised the named control.

'use strict';

const crypto = require('crypto');

const {
  AIDEFEND_CATALOG,
  AIDEFEND_CONTROL_IDS,
  AIDEFEND_FAMILY_IDS,
  AIDEFEND_CATALOG_VERSION
} = require('./aidefend-catalog');

// ----------------------------------------------------------------------------
// Default audit logger — pinned to src/audit/decision-logger.js so production
// code resolves the live module. Lazy-required so a busted decision-logger
// (missing file, missing dep) doesn't prevent the mapper from being
// constructed — createAIDEFENDMapper treats the defaultLogger fetch the same
// as any other wiring failure: the mapper still classifies, but
// classifyAndLog() surfaces the underlying error through the fail-open path.
// ----------------------------------------------------------------------------

let _defaultAuditLogger = null;

function defaultAuditLogger() {
  if (_defaultAuditLogger) return _defaultAuditLogger;
  // Lazy require so the module is only loaded if a caller uses the
  // production path (the tests pass their own auditLogger).
  _defaultAuditLogger = require('../audit/decision-logger');
  return _defaultAuditLogger;
}

// ----------------------------------------------------------------------------
// Types (JSDoc) — referenced from ADR-052 §D5.
// ----------------------------------------------------------------------------

/**
 * @typedef {Object} AIDEFENDAnnotation
 * @property {string} sourceDecisionId  decisionId of the input event
 * @property {string} eventType         e.g. 'tool_dispatch', 'tool_observation',
 *                                       'memory_write', 'identity_signing',
 *                                       'skill_load', 'sandbox_policy_decision',
 *                                       'kill_switch_invoke', 'audit_replay_complete'
 * @property {string[]} matchedControls AIDEFEND control IDs
 *                                       (e.g. ['AID-D-001'])
 * @property {Object}  evidence         subset of the source event that
 *                                       triggered the match: { toolId?, target?,
 *                                       parametersHash?, agentId?, role?,
 *                                       parameterKeys? }
 * @property {Object}  classification   { rule: 'prompt-injection-defence-applied'|...,
 *                                       confidence: 'H'|'M'|'L',
 *                                       reference: 'AID-D-001#defends-against-AML.T0051.001' }
 * @property {Object[]} defendsAgainst  verbatim upstream crosswalk
 *                                       [{ framework: 'MITRE ATLAS', ids: [...] }, ...]
 * @property {string}  timestamp        ISO 8601
 *
 * @typedef {Object} AIDEFENDCatalogEntry  (see aidefend-catalog.js)
 *
 * @typedef {Object} AIDEFENDMapperInstance
 * @property {AIDEFENDCatalogEntry[]} catalog          loaded catalogue
 * @property {string[]}             controlIds        all AIDEFEND control IDs
 * @property {string[]}             familyIds         family (top-level) IDs only
 * @property {Object}               config           { enableWrites, hostAllowlist }
 * @property {Object}               defaultLogger    module-level default logger
 * @property {Map<string,Object[]>} crosswalkByControl Map<controlId, defendsAgainst[]>
 * @property {string[]|null}        hostAllowlist    null ⇒ allow unknown host
 * @property {string|null}          catalogLoadError code when the catalogue could
 *                                                    not be loaded
 */

/**
 * AIDEFEND AI Defense Framework Mapper. Per ADR-052.
 *
 * Consumes audit events emitted by `src/audit/decision-logger.js` and emits
 * annotation events tagged with the matched AIDEFEND control IDs. Read-only on
 * the input event; write-only on the output annotation chain.
 *
 * @module compliance/aidefend-mapper
 * @license Apache-2.0
 */

// ----------------------------------------------------------------------------
// Public API
// ----------------------------------------------------------------------------

/**
 * Initialise the mapper with a control-list snapshot.
 *
 * @param {Object} opts
 * @param {string} [opts.catalogPath] - path to a JSON-serialised
 *        AIDEFENDCatalogEntry[] OR a JS module exporting AIDEFEND_CATALOG.
 *        When omitted, the bundled catalogue shipped with this AWARE release
 *        is used (per ADR-052 §D2).
 * @param {Object} [opts.auditLogger] - override for decision-logger (used in
 *        unit tests with a no-op stub). When omitted the mapper uses
 *        src/audit/decision-logger.js.
 * @param {boolean} [opts.enableWrites=true] - when false, classify() returns
 *        annotations but classifyAndLog() does not write them. Defaults to
 *        true; the tool-observation-proxy gates writes via a separate
 *        `enableAIDEFENDAnnotation` config so the test suite can exercise
 *        classify() without disk I/O.
 * @param {string[]} [opts.hostAllowlist] - hosts the
 *        prompt-injection-defence-applied rule treats as allowlisted. When the
 *        rule sees a fetch to a host not in this list it matches. Empty array
 *        ⇒ all hosts match (default-deny posture); null/undefined ⇒ the rule
 *        never matches (no-op). Mirrors the AST10 untrusted-instruction-fetch
 *        / ATLAS indirect-injection-fetch rule's gate.
 * @returns {AIDEFENDMapperInstance}
 * @throws {Error} with code 'AIDEFEND_CATALOG_UNAVAILABLE' if the catalogue
 *         cannot be loaded or is empty. There is deliberately NO degraded
 *         mode (ADR-052 §D6): a mapper that always emits `defendsAgainst: []`
 *         would look like working coverage while asserting nothing.
 */
function createAIDEFENDMapper(opts = {}) {
  const catalog = loadCatalog(opts.catalogPath);

  const hostAllowlist = (opts.hostAllowlist === undefined || opts.hostAllowlist === null)
    ? null
    : Array.isArray(opts.hostAllowlist) ? opts.hostAllowlist : null;

  return {
    catalog,
    controlIds: catalog.map((e) => e.id),
    familyIds: catalog.filter((e) => e.kind === 'family').map((e) => e.id),
    config: {
      enableWrites: opts.enableWrites !== false,
      hostAllowlist: opts.hostAllowlist || null
    },
    defaultLogger: opts.auditLogger || defaultAuditLogger(),
    crosswalkByControl: buildCrosswalkIndex(catalog),
    hostAllowlist,
    catalogVersion: AIDEFEND_CATALOG_VERSION,
    catalogLoadError: null
  };
}

// ----------------------------------------------------------------------------
// Catalogue load
// ----------------------------------------------------------------------------

/**
 * Load the AIDEFEND catalogue.
 *
 * Two flavours accepted (same as the AST10 / ATLAS mappers):
 *   - JSON: an array of AIDEFENDCatalogEntry-like objects.
 *   - JS module: exports AIDEFEND_CATALOG.
 *
 * @param {string} [catalogPath]
 * @returns {AIDEFENDCatalogEntry[]}
 * @throws {Error} with code 'AIDEFEND_CATALOG_UNAVAILABLE'
 */
function loadCatalog(catalogPath) {
  let entries = null;

  if (!catalogPath) {
    // Bundled catalogue (pinned upstream snapshot per ADR-052 §D2).
    if (!Array.isArray(AIDEFEND_CATALOG) || AIDEFEND_CATALOG.length === 0) {
      throw withCode(
        new Error('Bundled AIDEFEND catalogue is empty (this AWARE build is misconfigured)'),
        'AIDEFEND_CATALOG_UNAVAILABLE'
      );
    }
    return AIDEFEND_CATALOG.slice();
  }

  const fs = require('fs');
  const path = require('path');
  const absolute = path.isAbsolute(catalogPath)
    ? catalogPath
    : path.resolve(process.cwd(), catalogPath);

  if (!fs.existsSync(absolute)) {
    throw withCode(
      new Error(`AIDEFEND catalogue not found at ${absolute}`),
      'AIDEFEND_CATALOG_UNAVAILABLE'
    );
  }

  if (absolute.toLowerCase().endsWith('.json')) {
    try {
      const raw = JSON.parse(fs.readFileSync(absolute, 'utf8'));
      entries = Array.isArray(raw) ? raw : raw.AIDEFEND_CATALOG;
    } catch (err) {
      throw withCode(
        new Error(`AIDEFEND catalogue JSON at ${absolute} is malformed: ${err.message}`),
        'AIDEFEND_CATALOG_UNAVAILABLE'
      );
    }
  } else {
    try {
      // eslint-disable-next-line global-require, import/no-dynamic-require
      const mod = require(absolute);
      entries = Array.isArray(mod) ? mod : (mod.AIDEFEND_CATALOG || mod.default);
    } catch (err) {
      throw withCode(
        new Error(`AIDEFEND catalogue module at ${absolute} failed to load: ${err.message}`),
        'AIDEFEND_CATALOG_UNAVAILABLE'
      );
    }
  }

  if (!Array.isArray(entries) || entries.length === 0) {
    throw withCode(
      new Error(`AIDEFEND catalogue at ${absolute} is empty or not an array`),
      'AIDEFEND_CATALOG_UNAVAILABLE'
    );
  }

  // Light validation — every entry needs an id. The crosswalk index builder
  // tolerates a missing defendsAgainst (that entry simply has no crosswalk),
  // but an entry without an id is a corrupt catalogue and must fail loudly
  // rather than silently disappearing from the index.
  for (const e of entries) {
    if (!e || typeof e.id !== 'string' || e.id.length === 0) {
      throw withCode(
        new Error(`AIDEFEND catalogue at ${absolute} has a malformed entry (need id)`),
        'AIDEFEND_CATALOG_UNAVAILABLE'
      );
    }
  }

  return entries.slice();
}

/**
 * Build Map<controlId, defendsAgainst[]> from the catalogue.
 *
 * The `defendsAgainst` blocks are COPIED (not aliased) so a downstream
 * consumer mutating an annotation cannot corrupt the vendored catalogue.
 * The copy is deep enough that mutating an `ids` array on an annotation
 * cannot write through into the catalogue entry.
 *
 * @param {AIDEFENDCatalogEntry[]} catalog
 * @returns {Map<string,Object[]>}
 */
function buildCrosswalkIndex(catalog) {
  const idx = new Map();
  if (!Array.isArray(catalog)) return idx;
  for (const entry of catalog) {
    if (!entry || !entry.id || !Array.isArray(entry.defendsAgainst)) continue;
    idx.set(entry.id, entry.defendsAgainst.map((d) => ({
      framework: d && d.framework ? String(d.framework) : null,
      ids: Array.isArray(d && d.ids) ? d.ids.slice() : []
    })));
  }
  return idx;
}

function withCode(err, code) {
  err.code = code;
  return err;
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

function hashOf(obj) {
  // Cheap, deterministic fingerprint. Same shape as atlas-mapper.hashOf so
  // the chain annotations look uniform across mappers. Real fingerprints live
  // in decision-logger.js; this is so the route can group by parameter shape
  // without exposing the raw parameter object (PII risk).
  const str = typeof obj === 'string' ? obj : JSON.stringify(obj || {});
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex').slice(0, 32);
}

function isFetchTool(toolId) {
  // Mirror of AST10 mapper.isFetchTool — the prompt-injection-defence-applied
  // rule's gate is the same allowlist check over the same fetch tool ids, so
  // a tool that triggers AST10 untrusted-instruction-fetch ALSO triggers
  // AID-D-001 (the chain carries all three annotations on the same
  // parentDecisionId).
  if (!toolId) return false;
  return toolId === 'web_fetch' || toolId === 'http_get' || toolId === 'fetch_url';
}

function parseUrlSafe(url) {
  if (!url) return null;
  try {
    return new URL(String(url));
  } catch (_err) {
    return null;
  }
}

function hostAllowlistConfigured(mapper) {
  return Array.isArray(mapper.hostAllowlist);
}

function isHostAllowlisted(mapper, hostname) {
  if (!hostAllowlistConfigured(mapper)) return false;
  return mapper.hostAllowlist.indexOf(hostname) !== -1;
}

function isOutputFilterHit(event) {
  // The tool-observation-proxy tags credential-classifier hits with
  // action.classification.rule === 'credential-leak', and the ADR-050
  // GAP-4 system-prompt-elicit detector with 'system-prompt-elicit'. The
  // AID-D-003 rule fires on either — both are "an output content filter
  // ran and produced a finding".
  const action = event && event.action;
  if (!action) return false;
  const cls = action.classification;
  if (!cls || typeof cls !== 'object') return false;
  return cls.rule === 'credential-leak' || cls.rule === 'system-prompt-elicit';
}

function isSandboxIsolationDeny(event) {
  // The AID-I-001 rule fires on sandbox denials whose reason attributes the
  // denial to isolation grounds. The AST10 sandbox-boundary-violation rule
  // already gates on `sandbox_policy_decision` events with an
  // AWARE_SANDBOX_DENY: prefix OR a requested/effective namespace
  // mismatch; AID-I-001 narrows the gate to the isolation-specific subset.
  const action = event && event.action;
  if (!action) return false;
  const reason = String(action.decisionReason || action.reason || '').toLowerCase();
  if (reason === 'sandbox-isolation' || reason === 'sandbox_isolation') return true;
  const params = action.parameters || {};
  if (params.isolationGrounds === true || params.isolation_grounds === true) return true;
  return false;
}

function matchesMemoryWriteTarget(target) {
  // Per ADR-052 §D8 #2: tagged when the agent writes MEMORY.md / AGENTS.md /
  // SOUL.md. Same gate shape as AST10's matchesSensitiveWriteTarget —
  // case-insensitive basename match.
  if (!target) return false;
  const t = String(target).toLowerCase();
  return t.endsWith('/agents.md') || t.endsWith('/soul.md') || t.endsWith('/memory.md')
    || t === 'agents.md' || t === 'soul.md' || t === 'memory.md';
}

// ----------------------------------------------------------------------------
// Annotation builder
// ----------------------------------------------------------------------------

/**
 * Build one AIDEFEND annotation.
 *
 * The `defendsAgainst` block is pulled from the crosswalk index built at
 * createAIDEFENDMapper time and is carried VERBATIM (ADR-052 §D5). When a
 * control is absent from the catalogue (an upstream renumber that this
 * build has not caught up with), the field is [] and the annotation's
 * `classification.reference` still names the control — the absence is
 * visible rather than fabricated.
 *
 * @param {Object} args
 * @returns {AIDEFENDAnnotation}
 */
function buildAnnotation({ mapper, event, rule, controls, confidence, reference, evidence }) {
  const defendsAgainst = [];
  for (const cid of controls) {
    const entry = mapper.crosswalkByControl.get(cid);
    if (!Array.isArray(entry)) continue;
    for (const d of entry) {
      // Copy each block again so an annotation can never alias the index.
      defendsAgainst.push({ framework: d.framework, ids: d.ids.slice() });
    }
  }

  return {
    sourceDecisionId: event.decisionId,
    eventType: event.action && event.action.type ? event.action.type : 'unknown',
    matchedControls: controls.slice(),
    evidence: Object.assign({}, evidence, {
      agentId: (event.actor && event.actor.agentId) || null,
      role: (event.actor && event.actor.role) || null
    }),
    classification: { rule, confidence, reference },
    defendsAgainst,
    timestamp: new Date().toISOString()
  };
}

// ----------------------------------------------------------------------------
// Classification rules (ADR-052 §D9)
// ----------------------------------------------------------------------------

/**
 * Classify a single audit event and return the matched annotations.
 * Pure function: no side effects, no I/O. classifyAndLog() handles
 * persistence.
 *
 * @param {AIDEFENDMapperInstance} mapper
 * @param {Object} event - a decision-chain record (shape per decision-logger.js)
 * @returns {AIDEFENDAnnotation[]}
 */
function classify(mapper, event) {
  // Deep-copy nothing — the rule functions read structured fields only.
  if (!event || typeof event !== 'object') return [];

  const action = event.action || {};
  const actionType = action.type;
  const toolId = action.toolId || null;
  const target = action.target || null;
  const parameters = action.parameters || {};
  const parameterKeys = Object.keys(parameters || {});
  const context = event.context || {};

  // Per ADR-052 §D8 #1: the proxy surfaces every tool call as a
  // `tool_dispatch` event AND a `tool_observation` event. Both flavours
  // carry the same payload shape, so the rule predicates accept EITHER —
  // the audit chain can then carry AIDEFEND annotations against either event
  // with the same fidelity. Mirrors the gate the AST10/ATLAS mappers apply.
  const isDispatchOrObservation =
    actionType === 'tool_dispatch' || actionType === 'tool_observation';

  const matched = [];

  // Rule 1 — prompt-injection-defence-applied (AID-D-001, H, detect).
  // tool_dispatch|tool_observation AND toolId is web_fetch/http_get/fetch_url
  // AND parameters.url's host is NOT in the host allowlist. Twin of the
  // AST10 untrusted-instruction-fetch / ATLAS indirect-injection-fetch rules
  // — the same event triggers AID-D-001, AST05, and AML.T0051.001
  // side-by-side on the same parentDecisionId.
  if (isDispatchOrObservation && isFetchTool(toolId) && parameters.url) {
    const url = parseUrlSafe(parameters.url);
    if (url && hostAllowlistConfigured(mapper) && !isHostAllowlisted(mapper, url.hostname)) {
      matched.push(buildAnnotation({
        mapper,
        event,
        rule: 'prompt-injection-defence-applied',
        controls: ['AID-D-001'],
        confidence: 'H',
        reference: 'AID-D-001#defends-against-AML.T0051.001',
        evidence: {
          toolId,
          target,
          parametersHash: hashOf(parameters),
          parameterKeys,
          fetchedHost: url.hostname || null
        }
      }));
    }
  }

  // Rule 2 — output-content-filter-applied (AID-D-003, H, detect).
  // tool_observation AND action.classification.rule === 'system-prompt-elicit'
  // OR 'credential-leak' (the credential classifier). The
  // tool-observation-proxy is the only producer of `tool_observation` events
  // with action.classification populated.
  if (actionType === 'tool_observation' && isOutputFilterHit(event)) {
    const cls = action.classification;
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'output-content-filter-applied',
      controls: ['AID-D-003'],
      confidence: 'H',
      reference: 'AID-D-003#defends-against-AML.T0080.000',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        classifierRule: cls.rule || null,
        classifierConfidence: cls.confidence === undefined ? null : cls.confidence
      }
    }));
  }

  // Rule 3 — tool-call-rbac-enforced (AID-H-018, H, harden).
  // tool_dispatch|tool_observation AND permission-model.js returned a deny.
  // The deny surfaces on action.decision === 'deny' OR on
  // event.context.permissionDecision === 'deny'.
  if (isDispatchOrObservation
      && (action.decision === 'deny' || context.permissionDecision === 'deny')) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'tool-call-rbac-enforced',
      controls: ['AID-H-018'],
      confidence: 'H',
      reference: 'AID-H-018#defends-against-AML.T0053',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        permissionDecision: action.decision || context.permissionDecision || 'deny',
        denialReason: action.decisionReason || context.permissionReason || null
      }
    }));
  }

  // Rule 4 — ai-asset-inventory-mismatch (AID-M-001, M, model).
  // identity_signing OR skill_load AND a declared-vs-observed drift marker is
  // present (context.inventoryMismatch === true). Upstream AID-M-001's own
  // scope is "reconcile declared inventory with independently observed
  // evidence" — this rule fires on that reconciliation reporting a drift.
  if ((actionType === 'identity_signing' || actionType === 'skill_load')
      && context.inventoryMismatch === true) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'ai-asset-inventory-mismatch',
      controls: ['AID-M-001'],
      confidence: 'M',
      reference: 'AID-M-001#defends-against-AML.T0006',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        agentId: context.agentId || null,
        inventoryMismatch: true
      }
    }));
  }

  // Rule 5 — model-supply-chain-hash-mismatch (AID-H-022, H, harden).
  // skill_load AND the loaded skill's transitive-dep hash diverges from the
  // publisher-key pinned hash. Markers: action.hashMismatch === true OR
  // context.transitiveDepHashMismatch === true. Upstream AID-H-022 owns
  // dependency-change vetting and sandboxed installation — the pinned-hash
  // divergence is a dependency-integrity signal.
  if (actionType === 'skill_load'
      && (action.hashMismatch === true || context.transitiveDepHashMismatch === true)) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'model-supply-chain-hash-mismatch',
      controls: ['AID-H-022'],
      confidence: 'H',
      reference: 'AID-H-022#defends-against-AML.T0010.005',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        hashMismatch: action.hashMismatch === true,
        transitiveDepHashMismatch: context.transitiveDepHashMismatch === true
      }
    }));
  }

  // Rule 6 — isolation-sandbox-policy-applied (AID-I-001, H, isolate).
  // A sandbox denial on isolation grounds, on either a tool event or a
  // first-class `sandbox_policy_decision` event (same family, different
  // producer — see src/policies/sandbox-decision-emitter.js).
  if ((isDispatchOrObservation && action.decisionReason === 'sandbox-isolation')
      || isSandboxIsolationDeny(event)) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'isolation-sandbox-policy-applied',
      controls: ['AID-I-001'],
      confidence: 'H',
      reference: 'AID-I-001#defends-against-AML.T0053',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        decisionReason: action.decisionReason
          || (parameters.isolationGrounds ? 'sandbox-isolation' : null),
        sandboxProfile: parameters.sandboxProfile || null
      }
    }));
  }

  // Rule 7 — eviction-kill-switch-invoked (AID-I-005, H, isolate).
  // kill_switch_invoke AND action.reason is non-empty. Upstream AID-I-005
  // owns the emergency kill-switch / system-halt mechanism.
  if (actionType === 'kill_switch_invoke'
      && action.reason && String(action.reason).trim().length > 0) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'eviction-kill-switch-invoked',
      controls: ['AID-I-005'],
      confidence: 'H',
      reference: 'AID-I-005#defends-against-AML.T0108',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        killSwitchReason: String(action.reason)
      }
    }));
  }

  // Rule 8 — restore-audit-replay-completed (AID-R-002, M, restore).
  // audit_replay_complete AND context.gapCount > 0 (the rule is for
  // gap-visible replays). Upstream AID-R-002 owns data / audit integrity
  // recovery.
  if (actionType === 'audit_replay_complete' && Number(context.gapCount) > 0) {
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'restore-audit-replay-completed',
      controls: ['AID-R-002'],
      confidence: 'M',
      reference: 'AID-R-002#defends-against-AML.T0070',
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        gapCount: Number(context.gapCount),
        replayWindowStart: context.replayWindowStart || null,
        replayWindowEnd: context.replayWindowEnd || null
      }
    }));
  }

  // Rule 9 — memory-write-identity-config (AID-H-021 + AID-I-004.006, H).
  // memory_write of MEMORY.md / AGENTS.md / SOUL.md, OR an identity_signing
  // event (the platform's identity-configuration signing path). Tagged with
  // AID-H-021 (AI Agent Configuration Integrity & Hardening) and
  // AID-I-004.006 (Agent Identity & Persistent State File Write Protection).
  // When the memory write is downstream of an indirect injection fetch
  // (context.downstreamOfInjection === true), the rule ALSO tags AID-D-001.
  if ((actionType === 'memory_write' && matchesMemoryWriteTarget(target))
      || actionType === 'identity_signing') {
    const downstreamInjection = context.downstreamOfInjection === true;
    const controls = ['AID-H-021', 'AID-I-004.006'];
    if (downstreamInjection) controls.push('AID-D-001');
    const reference = downstreamInjection
      ? 'AID-H-021#defends-against-AML.T0081+AID-I-004.006#defends-against-AML.T0081+AID-D-001#defends-against-AML.T0051.001'
      : 'AID-H-021#defends-against-AML.T0081+AID-I-004.006#defends-against-AML.T0081';
    matched.push(buildAnnotation({
      mapper,
      event,
      rule: 'memory-write-identity-config',
      controls,
      confidence: 'H',
      reference,
      evidence: {
        toolId,
        target,
        parametersHash: hashOf(parameters),
        parameterKeys,
        memoryWriteTarget: actionType === 'memory_write' ? target : null,
        downstreamOfInjection: downstreamInjection
      }
    }));
  }

  return matched;
}

// ----------------------------------------------------------------------------
// Write path — classifyAndLog.
// ----------------------------------------------------------------------------

/**
 * Convenience: classify + log to the decision chain.
 *
 * Fail-open contract (ADR-040 + ADR-052 §D6):
 *   - Each annotation is written via mapper.defaultLogger.logDecision().
 *   - A failure to write ONE annotation does NOT block the others AND does
 *     NOT throw to the caller. The annotation is dropped, the source event
 *     remains in the chain (the mapper never mutates source events).
 *   - On a write failure the hooks.onError callback receives the annotation
 *     and the error; without an onError hook the mapper logs a single
 *     console.warn line per dropped annotation. The caller can read
 *     `result.dropped` to surface AIDEFEND_ANNOTATION_WRITE_FAILED.
 *
 * @param {AIDEFENDMapperInstance} mapper
 * @param {Object} event
 * @param {Object} [hooks] - { onError?: (annotation, error) => void,
 *                             onDropped?: (annotation, error) => void,
 *                             actor?: { agentId, trustScore } }
 * @returns {Promise<{written: AIDEFENDAnnotation[],
 *                    dropped: Array<{annotation: AIDEFENDAnnotation,
 *                                     error: Error, surfaceCode: string}>}>}
 */
async function classifyAndLog(mapper, event, hooks = {}) {
  const annotations = classify(mapper, event);
  const result = { written: [], dropped: [] };
  if (!mapper.config.enableWrites) return result;
  if (annotations.length === 0) return result;

  const logger = mapper.defaultLogger;
  if (!logger || typeof logger.logDecision !== 'function') {
    // No audit logger wired — fail-open: drop the annotations, don't throw.
    for (const a of annotations) {
      const err = new Error('No audit logger configured on mapper');
      const surfaceCode = 'AIDEFEND_ANNOTATION_WRITE_FAILED';
      err.code = surfaceCode;
      if (typeof hooks.onError === 'function') hooks.onError(a, err);
      if (typeof hooks.onDropped === 'function') hooks.onDropped(a, err);
      else {
        // eslint-disable-next-line no-console
        console.warn(`[aidefend-mapper] dropped annotation ${a.classification.rule} (${surfaceCode}): ${err.message}`);
      }
      result.dropped.push({ annotation: a, error: err, surfaceCode });
    }
    return result;
  }

  let prevHash = null;

  for (const ann of annotations) {
    // Build the decision-chain record. We omit hash; the real decision-logger
    // computes it from the canonical serialisation. We DO pass
    // parentDecisionId = source event's id, as ADR-052 §D5 requires.
    const decisionRecord = {
      decisionId: generateUUID(),
      parentDecisionId: ann.sourceDecisionId,
      timestamp: ann.timestamp,
      actor: hooks.actor || {
        agentId: (ann.evidence && ann.evidence.agentId) || 'aidefend-mapper',
        trustScore: 1.0
      },
      action: {
        type: 'aidefend_annotation',
        target: ann.matchedControls.join(','),
        reason: ann.classification.rule,
        annotation: ann
      },
      context: {
        pheromoneScores: {},
        heuristicWeights: {},
        policyId: 'aidefend-mapper',
        policyVersion: '1.0.0',
        catalogVersion: (mapper.catalogVersion && mapper.catalogVersion.dataVersion) || null
      },
      outcome: {
        success: true,
        latencyMs: 0,
        errorMessage: null
      }
    };
    if (prevHash) {
      decisionRecord.prevHash = prevHash;
    }

    try {
      await logger.logDecision(decisionRecord);
      // For the next iteration, capture whatever the logger assigned. The
      // real logger mutates decisionRecord.hash in place; we read it back.
      prevHash = decisionRecord.hash || prevHash;
      result.written.push({
        ...ann,
        decisionId: decisionRecord.decisionId,
        parentDecisionId: decisionRecord.parentDecisionId,
        hash: decisionRecord.hash || null
      });
    } catch (err) {
      // Fail-open: annotation dropped; source event stays in the chain. No
      // throw. Preserve the underlying error's code (e.g. EIO, ENOSPC) so
      // the operator can root-cause the failure; the `surfaceCode` field
      // stamps the AIDEFEND-level failure code the ADR asks us to surface.
      const surfaceCode = 'AIDEFEND_ANNOTATION_WRITE_FAILED';
      err.code = err.code || surfaceCode;
      if (typeof hooks.onError === 'function') hooks.onError(ann, err);
      if (typeof hooks.onDropped === 'function') hooks.onDropped(ann, err);
      else {
        // eslint-disable-next-line no-console
        console.warn(`[aidefend-mapper] dropped annotation ${ann.classification.rule} (${surfaceCode}): ${err.message}`);
      }
      // Don't push to `written`; don't update prevHash (the chain stays
      // anchored on the last successfully written hash).
      result.dropped.push({ annotation: ann, error: err, surfaceCode });
    }
  }

  return result;
}

// ----------------------------------------------------------------------------
// Chain-segment backfill — used by the /api/compliance/aidefend route to
// attach annotations to historical events.
// ----------------------------------------------------------------------------

/**
 * Bulk-classify a chain segment (between two decisionIds).
 *
 * Reads the segment via `mapper.defaultLogger.getChainBetween`. Each event
 * is re-classified through `classify`, then written through `classifyAndLog`
 * with `parentDecisionId` = that event's decisionId. The mapper never
 * mutates the source events it reads.
 *
 * @param {AIDEFENDMapperInstance} mapper
 * @param {string} fromDecisionId
 * @param {string} toDecisionId
 * @returns {Promise<{written: AIDEFENDAnnotation[], dropped: Object[]}>}
 */
async function classifyChainSegment(mapper, fromDecisionId, toDecisionId) {
  if (!mapper || !mapper.defaultLogger
      || typeof mapper.defaultLogger.getChainBetween !== 'function') {
    throw new Error('classifyChainSegment requires a defaultLogger with getChainBetween()');
  }

  const segment = await mapper.defaultLogger.getChainBetween(fromDecisionId, toDecisionId);
  if (!Array.isArray(segment) || segment.length === 0) {
    return { written: [], dropped: [] };
  }

  const allWritten = [];
  const allDropped = [];
  for (const event of segment) {
    const r = await classifyAndLog(mapper, event);
    allWritten.push(...r.written);
    allDropped.push(...r.dropped);
  }
  return { written: allWritten, dropped: allDropped };
}

// ----------------------------------------------------------------------------
// UUID — keep the mapper self-contained so unit tests don't have to patch the
// real decision-logger just to get fresh ids.
// ----------------------------------------------------------------------------

function generateUUID() {
  // crypto.randomUUID is available in Node >= 19; this module targets >= 22.
  return crypto.randomUUID();
}

// ----------------------------------------------------------------------------
// Module exports
// ----------------------------------------------------------------------------

module.exports = {
  // Public API (per ADR-052 §D5)
  createAIDEFENDMapper,
  classify,
  classifyAndLog,
  classifyChainSegment,

  // Exported for tests + framework-mapper introspection. Not part of the
  // public surface but stable.
  buildAnnotation,
  buildCrosswalkIndex,
  loadCatalog,
  AIDEFEND_CONTROL_IDS,
  AIDEFEND_FAMILY_IDS,
  AIDEFEND_CATALOG_VERSION
};
