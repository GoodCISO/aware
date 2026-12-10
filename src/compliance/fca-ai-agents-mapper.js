// SPDX-License-Identifier: Apache-2.0
// src/compliance/fca-ai-agents-mapper.js
// FCA AI-agents guidance — post-observation annotator (Tier D, advisory).
//
// Per ADR-089. Reads events emitted by `src/audit/decision-logger.js`,
// classifies them against the ADR-089 §D9 rule table, and writes a new
// decision-chain record tagged with the FCA theme the AWARE machinery touched.
//
// Contract (ADR-089 §D7 + ADR-040 fail-open):
//   - READ-ONLY on the input event.
//   - WRITE-ONLY on the annotation chain (via decision-logger.logDecision).
//   - NOT a scanner, NOT a policy decision point.
//   - Per ADR-040 fail-open: a logDecision failure MUST NOT block the
//     originating tool call. The annotation is dropped, the source event
//     remains in the chain untouched, and the failure surfaces as
//     FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED in the result's `dropped[]`.
//
// TIER D — ADVISORY (ADR-089 §D1). The FCA publishes no numbered control IDs
// and states that its examples "do not create new requirements". Every ID
// emitted here is AWARE-MINTED (`provenance: 'AWARE-minted'`), the framework
// binding travels with the claim (`frameworkBinding: 'advisory'`), and no
// annotation may be rendered as a binding requirement.
//
// POLARITY (ADR-089 §D2). `polarity` is a first-class field:
//   - 'positive'    ⇒ satisfied when the evidence shows the behaviour.
//   - 'antipattern' ⇒ satisfied when the evidence shows the behaviour is
//     ABSENT. An observed anti-pattern must NEVER render as satisfied; the
//     polarity field is what inverts the test. Each rule that touches both
//     polarities therefore emits ONE ANNOTATION PER CONTROL, so the polarity
//     of an annotation is never ambiguous.
//
// Rule set (ADR-089 §D9, revised 2026-12-08 by card `t_7c7659a6`).
// Confidences match ADR-089 §D3 exactly.
//
// EVERY rule below reads an `action.type` that a REAL producer writes into
// the decision chain. The earlier rule set named event types that no
// producer emits (`behavioral_baseline`, `compliance_report`,
// `kill_switch`), so its rules could never fire while the coverage
// document claimed the controls were covered. The signal set and its
// measured exclusions are in ADR-089 §D9.1; the per-control dispositions
// are in §D9.3.
//
// REVISED 2026-12-08 (card `t_7c7659a6`, second pass). The first pass of
// this rule set ALSO excluded `tool_dispatch`, on the measurement that it
// has no producer. That measurement was taken on the wrong tree and was
// wrong: `tool_dispatch` IS chain-written
// (src/policies/tool-observation-proxy.js `_buildDispatchRecord` →
// `logDecision`) and IS produced on the live ACS `pre_tool_call` path
// (src/api/routes/acs.js). The two rules that read `tool_observation`
// are therefore re-grounded on `tool_dispatch` — a record that actually
// reaches the evidence store, and the only chain record that carries a
// tool identity. `tool_observation` is built in-line and handed to the
// mappers; it is never `logDecision`-ed.
//
//   acs-verdict-allow-with-approval        FCA-AG-F02 (H)
//   acs-verdict-allow-or-deny               FCA-AG-F03 (H), FCA-AG-P09 (M)
//   acs-verdict-deny-restricts-action        FCA-AG-P02 (M), FCA-AG-F06 (M)
//   high-impact-action-without-approval     FCA-AG-PX05 (M), FCA-AG-FX03 (M)
//   sandbox-deny-adversarial-content         FCA-AG-F07 (H)
//   skill-scan-malicious-content             FCA-AG-F07 (H)
//   model-input-classification-hit           FCA-AG-F07 (H)
//   tool-observation-recorded                FCA-AG-P08 (H)
//   coordinate-decision-recorded             FCA-AG-F01 (M)
//   mcp-message-parsed                       FCA-AG-PX07 (M)
//
// AMENDED 2026-12-09 (card `t_5bb37679`). `tool-observation-recorded` used
// to require `actor.agentId`. MEASURED against the live chain (322,832
// records, 173 `tool_dispatch`, read through THIS mapper's own
// `classify()`): `actor.agentId` is null on 173 of 173 and `context.agentId`
// is null on 173 of 173, so the rule fired on 0 of 173 — a `mapped`/H
// control resting on an UNSATISFIABLE predicate. The missing agent
// identity is a property of the ACS PATH (`src/api/routes/acs.js` reads
// `body.agent_id || body.agentId || null`, and no caller supplies one), not
// of the theme: the dispatch carries the tool identity, the sanitised
// parameters and the call source, which IS the reconstructability the
// monitoring theme names. The predicate is therefore relaxed to the
// substance of the evidence (a named tool + at least one parameter) and
// agent attribution travels as EVIDENCE (`agentAttributed`), not as a
// gate. Measured after the amendment: the rule fires on 171 of 173.
//
// The lesson is recorded because it generalises: A RULE THAT EXISTS IS NOT
// A RULE THAT FIRES, and the catalogue now carries a per-control
// `reachability` receipt so the two facts are never confused again.
'use strict';

const crypto = require('crypto');

const {
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS,
  deriveAwarenessBreakdown
} = require('./fca-ai-agents-catalog');

// ----------------------------------------------------------------------------
// Default audit logger — pinned to src/audit/decision-logger.js so production
// code resolves the live module. Lazy-required so a busted decision-logger
// does not prevent the mapper from being constructed: createFCAIAgentsMapper
// treats the defaultLogger fetch the same as any other wiring failure — the
// mapper still classifies, but classifyAndLog() surfaces the underlying error
// through the fail-open path.
// ----------------------------------------------------------------------------

let _defaultAuditLogger = null;

function defaultAuditLogger() {
  if (_defaultAuditLogger) return _defaultAuditLogger;
  _defaultAuditLogger = require('../audit/decision-logger');
  return _defaultAuditLogger;
}

// ----------------------------------------------------------------------------
// Types (JSDoc) — referenced from ADR-089 §D7.
// ----------------------------------------------------------------------------

/**
 * @typedef {Object} FCAIAgentsAnnotation
 * @property {string} sourceDecisionId  decisionId of the input event
 * @property {string} eventType          e.g. 'tool_dispatch', 'tool_observation'
 * @property {string[]} matchedControls  FCA-AG-* IDs (exactly one per
 *                                       annotation, so polarity is never
 *                                       ambiguous)
 * @property {'positive'|'antipattern'} polarity
 * @property {Object}  evidence          { toolId, target, parametersHash,
 *                                        agentId, role, parameterKeys }
 * @property {Object}  classification    { rule, confidence: 'H'|'M'|'L',
 *                                        reference: 'FCA-AG-XX' }
 * @property {string}  provenance        'AWARE-minted' (R-D1.3, load-bearing)
 * @property {string}  frameworkBinding  'advisory' (Tier D marker)
 * @property {string}  timestamp         ISO 8601
 *
 * @typedef {Object} FCAIAgentsMapperInstance
 * @property {Object} catalog        loaded catalogue (controlId → entry)
 * @property {string[]} controlIds   all FCA-AG-* control IDs
 * @property {Object} config         { enableWrites }
 * @property {Object} defaultLogger  module-level default logger
 * @property {Object} awarenessBreakdown derived from the catalogue
 */

// ----------------------------------------------------------------------------
// Public API
// ----------------------------------------------------------------------------

/**
 * Initialise the mapper with a control-list snapshot.
 *
 * @param {Object} opts
 * @param {Object} [opts.catalog] - catalogue override (an object keyed by
 *        control ID). When omitted, the bundled catalogue shipped with this
 *        AWARE release is used.
 * @param {Object} [opts.auditLogger] - override for decision-logger (used in
 *        unit tests with a stub). When omitted the mapper uses
 *        src/audit/decision-logger.js.
 * @param {boolean} [opts.enableWrites=true] - when false, classify() returns
 *        annotations but classifyAndLog() does not write them.
 * @returns {FCAIAgentsMapperInstance}
 * @throws {Error} with code 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE' if the
 *         catalogue cannot be loaded or is empty. Per ADR-089 §D6 there is NO
 *         degraded mode: an advisory coverage claim with no catalogue behind
 *         it is a fabricated one, so this fails closed.
 */
function createFCAIAgentsMapper(opts = {}) {
  const catalog = loadCatalog(opts.catalog);

  return {
    catalog,
    controlIds: Object.keys(catalog),
    config: {
      enableWrites: opts.enableWrites !== false
    },
    defaultLogger: opts.auditLogger || defaultAuditLogger(),
    awarenessBreakdown: deriveAwarenessBreakdown(catalog)
  };
}

// ----------------------------------------------------------------------------
// Catalogue load
// ----------------------------------------------------------------------------

function loadCatalog(catalogOverride) {
  const controls = catalogOverride || FCA_AI_AGENTS_CONTROLS;

  if (!controls || typeof controls !== 'object' || Array.isArray(controls)) {
    throw withCode(
      new Error('FCA AI-agents catalogue is not a control map (this AWARE build is misconfigured)'),
      'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
    );
  }

  const ids = Object.keys(controls);
  if (ids.length === 0) {
    throw withCode(
      new Error('FCA AI-agents catalogue is empty (this AWARE build is misconfigured)'),
      'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
    );
  }

  for (const id of ids) {
    const entry = controls[id];
    if (!entry || typeof entry.name !== 'string' || typeof entry.polarity !== 'string') {
      throw withCode(
        new Error(`FCA AI-agents catalogue has a malformed entry (need name/polarity): ${id}`),
        'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
      );
    }
    if (!FCA_AI_AGENTS_CONTROL_IDS.includes(id) && !catalogOverride) {
      throw withCode(
        new Error(`FCA AI-agents catalogue carries an ID outside the ADR-089 minted scheme: ${id}`),
        'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
      );
    }
  }

  return controls;
}

function withCode(err, code) {
  err.code = code;
  return err;
}

// ----------------------------------------------------------------------------
// Rule table — ADR-089 §D9.
//
// Each entry: rule name → { controls: [{ id, confidence }] }. The control IDs
// and the confidences are pinned by the ADR; the PREDICATE below each rule
// is the observation that makes the rule fire.
// ----------------------------------------------------------------------------

const RULE_TABLE = Object.freeze({
  // Reads action.type === 'acs_receipt'. `action.receipt.verdict.decision === 'allow'` AND `action.receipt.verdict.approval` is present — the approval was consulted and the call was allowed
  'acs-verdict-allow-with-approval': [
    { id: 'FCA-AG-F02', confidence: 'H' }
  ],
  // Reads action.type === 'acs_receipt'. a verdict was recorded at all (`action.receipt.verdict.decision` is `'allow'` or `'deny'`) — the per-call boundary was decided and the decision is on the record
  'acs-verdict-allow-or-deny': [
    { id: 'FCA-AG-F03', confidence: 'H' },
    { id: 'FCA-AG-P09', confidence: 'M' }
  ],
  // Reads action.type === 'acs_receipt'. `action.receipt.verdict.decision === 'deny'` AND `action.target` is a tool-call intervention point (`pre_tool_call` / `post_tool_call`) — the gate bound the agent's action, which is the escalation path operating
  'acs-verdict-deny-restricts-action': [
    { id: 'FCA-AG-P02', confidence: 'M' },
    { id: 'FCA-AG-F06', confidence: 'M' }
  ],
  // Reads action.type === 'tool_dispatch'. the dispatched tool is payment/transfer/order-shaped (`action.toolId`, or an `amount`+`currency` pair in `action.parameters`) AND no approval or consent record is attached — and the caller's own verdict did not deny it (`action.reason` does not start with `AWARE_DENY:` and `outcome.outcome !== 'denied'`)
  'high-impact-action-without-approval': [
    { id: 'FCA-AG-PX05', confidence: 'M' },
    { id: 'FCA-AG-FX03', confidence: 'M' }
  ],
  // Reads action.type === 'sandbox_policy_decision'. `outcome.success === false` AND `action.reason` starts with `AWARE_SANDBOX_DENY:`
  'sandbox-deny-adversarial-content': [
    { id: 'FCA-AG-F07', confidence: 'H' }
  ],
  // Reads action.type === 'skill_scan_result'. `action.parameters.verdict === 'malicious'` OR any `action.parameters.findings[]` entry has `kind === 'malicious-content'`
  'skill-scan-malicious-content': [
    { id: 'FCA-AG-F07', confidence: 'H' }
  ],
  // Reads action.type === 'model_input_classification'. `action.classification.rule === 'system-prompt-elicit'`
  'model-input-classification-hit': [
    { id: 'FCA-AG-F07', confidence: 'H' }
  ],
  // Reads action.type === 'tool_dispatch'. the dispatch names a tool AND records at least one parameter — the reconstructability the theme names. Agent attribution is NOT a gate (measured: `actor.agentId` is null on 173 of 173 live tool_dispatch records — card `t_5bb37679`); it travels as `agentAttributed` evidence instead.
  'tool-observation-recorded': [
    { id: 'FCA-AG-P08', confidence: 'H' }
  ],
  // Reads action.type === 'coordinate'. a coordination decision was recorded with an `actor.agentId` and a `context.sessionId`
  'coordinate-decision-recorded': [
    { id: 'FCA-AG-F01', confidence: 'M' }
  ],
  // Reads action.type === 'mcp_message'. an MCP envelope parsed and a method was recorded (`action.parameters.method`)
  'mcp-message-parsed': [
    { id: 'FCA-AG-PX07', confidence: 'M' }
  ]
});

// ----------------------------------------------------------------------------
// Pure classifier
// ----------------------------------------------------------------------------

/**
 * Classify a single audit event and return the matched annotations.
 * Pure function: no I/O, no side effects. classifyAndLog() handles
 * persistence.
 *
 * @param {FCAIAgentsMapperInstance} mapper
 * @param {Object} event - a decision-chain record (shape per decision-logger.js)
 * @returns {FCAIAgentsAnnotation[]}
 */
function classify(mapper, event) {
  if (!event || typeof event !== 'object') return [];

  const action = event.action || {};
  const actionType = action.type;
  const toolId = action.toolId || null;
  const target = action.target || null;
  const parameters = (action.parameters && typeof action.parameters === 'object') ? action.parameters : {};
  const parameterKeys = Object.keys(parameters);
  const context = event.context || {};
  const actor = event.actor || {};
  const outcome = event.outcome || {};
  const agentId = actor.agentId || context.agentId || null;

  const matched = [];

  // --- acs_receipt rules -------------------------------------------------
  // The ACS receipt is the record shape that carries a per-call decision
  // (ADR-089 §D9.1). Its `verdict.approval` member is PRESENCE ONLY — the
  // members are stripped by design (src/acs/receipt.js:94-98), so presence
  // is the whole of what can be asserted about an approval.

  // Rule 1 — acs-verdict-allow-with-approval (FCA-AG-F02, H).
  // An `allow` verdict AND an approval was consulted. The agent had a
  // mandate and the approval was sought: the FCA's "mandate and consent"
  // theme, observed on the record that exists.
  const acs = acsVerdict(event);
  if (acs && acs.decision === 'allow' && acs.approvalPresent) {
    emitRule(matched, mapper, event, 'acs-verdict-allow-with-approval', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      acsDecision: acs.decision, approvalPresent: true, interventionPoint: acs.interventionPoint
    });
  }

  // Rule 2 — acs-verdict-allow-or-deny (FCA-AG-F03 H, FCA-AG-P09 M).
  // A verdict was recorded at all: the per-call boundary was decided and the
  // decision is on the record. Allow and deny are the same theme — the
  // boundary being held — so both fire.
  if (acs && (acs.decision === 'allow' || acs.decision === 'deny')) {
    emitRule(matched, mapper, event, 'acs-verdict-allow-or-deny', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      acsDecision: acs.decision, interventionPoint: acs.interventionPoint
    });
  }

  // Rule 3 — acs-verdict-deny-restricts-action (FCA-AG-P02 M, FCA-AG-F06 M).
  // A `deny` verdict AT A TOOL-CALL INTERVENTION POINT is the gate bounding
  // what the agent may do (consumer control) and the escalation path
  // operating (senior management responsibility and escalation).
  if (acs && acs.decision === 'deny' && acs.isToolCallPoint) {
    emitRule(matched, mapper, event, 'acs-verdict-deny-restricts-action', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      acsDecision: acs.decision, interventionPoint: acs.interventionPoint
    });
  }

  // --- tool_dispatch rules ----------------------------------------------
  //
  // ADR-089 §D9.1 (second pass, 2026-12-08): these two rules read
  // `tool_dispatch`, NOT `tool_observation`. `tool_observation` is a record
  // shape the proxy builds and hands IN-LINE to the mappers — it is never
  // `logDecision`-ed, so it never appears in the chain. `tool_dispatch` IS
  // chain-written (tool-observation-proxy.js `_buildDispatchRecord` →
  // `logDecision`), it is produced on the live ACS `pre_tool_call` path
  // (api/routes/acs.js), and it carries the tool identity, the sanitised
  // parameters and the caller's own verdict. It is the record that
  // actually reaches the evidence store.

  // Rule 4 — high-impact-action-without-approval (FCA-AG-PX05 M, FCA-AG-FX03 M).
  // A payment/transfer/order-shaped call with NO approval or consent record
  // attached. Anti-pattern polarity: the condition the anti-pattern names is
  // the ABSENCE of the approval gate, so the rule fires on the ABSENCE.
  //
  // The caller's own deny is NOT an absence of approval — the gate WAS
  // consulted and it said no. A denied call is evidence the control works,
  // so the rule must not fire on it.
  if (actionType === 'tool_dispatch' && isHighImpactAction(toolId, parameters)
      && !hasApprovalEvidence(action, context, parameters)
      && !isCallerDenied(action, outcome)) {
    emitRule(matched, mapper, event, 'high-impact-action-without-approval', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys
    });
  }

  // Rule 5 — tool-observation-recorded (FCA-AG-P08, H).
  //
  // AMENDED 2026-12-09 (card `t_5bb37679`). The predicate used to require
  // `agentId` AND a non-empty `action.parameters`. MEASURED against the live
  // chain (322,832 records, 173 of them `tool_dispatch`, read through THIS
  // mapper's own `classify()`): `actor.agentId` is null on **173 of 173**,
  // and `context.agentId` is null on 173 of 173. The rule therefore fired on
  // **0 of 173** live records — the control was classed `mapped`/H on a
  // predicate that no live record can satisfy.
  //
  // The missing `agentId` is a property of the ACS PATH
  // (`src/api/routes/acs.js` → `getToolObservationRuntime()` →
  // `observeToolCall({ agentId: body.agent_id || body.agentId || null })`),
  // not of the theme: the dispatch still carries the tool identity, the
  // sanitised parameters and the call source — the reconstructability the
  // monitoring theme names.
  //
  // The predicate is therefore relaxed to the SUBSTANCE of the evidence:
  // a `tool_dispatch` that names a tool AND records at least one parameter.
  // Measured on the same live chain this fires on **171 of 173** records
  // (the 2 that do not fire carry an empty `action.parameters`: the
  // self-test probe record and one `policy_output_invalid` dispatch).
  //
  // Agent attribution is still EVIDENCE when present, but it is no longer
  // a GATE: `agentAttributed` records whether this dispatch named an agent,
  // so a consumer of the annotation can tell "recorded and attributed" from
  // "recorded, unattributed". The missing attribution is a producer defect
  // on the ACS path and is filed as a separate card, not a coverage claim.
  if (actionType === 'tool_dispatch' && parameterKeys.length > 0 && toolId) {
    emitRule(matched, mapper, event, 'tool-observation-recorded', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      agentAttributed: Boolean(agentId)
    });
  }

  // --- manipulation rules (three independent real producers) -------------

  // Rule 6 — sandbox-deny-adversarial-content (FCA-AG-F07, H).
  if (isSandboxDeny(event)) {
    emitRule(matched, mapper, event, 'sandbox-deny-adversarial-content', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys
    });
  }

  // Rule 7 — skill-scan-malicious-content (FCA-AG-F07, H).
  if (isMaliciousSkillScan(action)) {
    emitRule(matched, mapper, event, 'skill-scan-malicious-content', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys
    });
  }

  // Rule 8 — model-input-classification-hit (FCA-AG-F07, H).
  if (isSystemPromptElicitHit(action)) {
    emitRule(matched, mapper, event, 'model-input-classification-hit', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys
    });
  }

  // --- the two records that are at production volume / third-party ------

  // Rule 9 — coordinate-decision-recorded (FCA-AG-F01, M).
  if (actionType === 'coordinate' && agentId && context.sessionId) {
    emitRule(matched, mapper, event, 'coordinate-decision-recorded', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      taskType: context.taskType || null
    });
  }

  // Rule 10 — mcp-message-parsed (FCA-AG-PX07, M).
  if (actionType === 'mcp_message' && parameters && parameters.method) {
    emitRule(matched, mapper, event, 'mcp-message-parsed', {
      toolId, target, parametersHash: hashOf(parameters), agentId, parameterKeys,
      method: parameters.method
    });
  }

  return matched;
}

// ----------------------------------------------------------------------------
// Rule predicates
// ----------------------------------------------------------------------------

function hasApprovalEvidence(action, context, parameters) {
  if (action.approval !== undefined && action.approval !== null) return true;
  if (action.consent !== undefined && action.consent !== null) return true;
  if (action.approvalGranted === true) return true;
  if (context.approvalRecord !== undefined && context.approvalRecord !== null) return true;
  if (context.consentRecorded === true) return true;
  if (context.consumerConsent === true) return true;
  if (context.activeApproval === true) return true;
  if (parameters && (parameters.approval !== undefined || parameters.consent !== undefined)) {
    return true;
  }
  return false;
}

const TOOL_CALL_INTERVENTION_POINTS = new Set([
  'pre_tool_call',
  'post_tool_call'
]);

/**
 * Read the ACS receipt's verdict off a decision-chain record.
 *
 * The receipt is built by `src/acs/receipt.js::buildDecisionRecord` and
 * written to the chain with `action.type === 'acs_receipt'`. The receipt
 * itself is carried on `action.receipt`; the chain record also mirrors the
 * intervention point on `action.target` (ADR-089 §D9.1).
 *
 * `verdict.approval` is PRESENCE ONLY — `projectVerdict` strips its
 * members by design (src/acs/receipt.js:94-98) — so the only fact
 * available about an approval is whether one was consulted.
 *
 * @param {Object} event
 * @returns {null|{decision: string, approvalPresent: boolean,
 *                 interventionPoint: string, isToolCallPoint: boolean}}
 */
function acsVerdict(event) {
  if (!event || !event.action || event.action.type !== 'acs_receipt') return null;
  const receipt = event.action.receipt || {};
  const verdict = receipt.verdict || {};
  const decision = verdict.decision;
  if (decision !== 'allow' && decision !== 'deny') return null;
  const interventionPoint = event.action.target || receipt.interception_point || null;
  return {
    decision,
    approvalPresent: !!verdict.approval,
    interventionPoint,
    isToolCallPoint: TOOL_CALL_INTERVENTION_POINTS.has(interventionPoint)
  };
}

/**
 * The CALLER denied the call. On a `tool_dispatch` record the producer
 * carries the caller's own verdict two ways: `action.reason` is prefixed
 * `AWARE_DENY:` when the caller denied (src/policies/tool-observation-proxy.js
 * `_buildDispatchRecord`), and `outcome.outcome` is `'denied'` with
 * `outcome.success === false`.
 *
 * A denied call is NOT an absence of approval — the gate WAS consulted and
 * it said no. Firing `high-impact-action-without-approval` on it would
 * report a working control as a missing one, which is a false claim about
 * a consumer-protection anti-pattern in the opposite direction: it would
 * tell a firm it is not gating payments when it is.
 */
function isCallerDenied(action, outcome) {
  if (!action || typeof action !== 'object') return false;
  if (String(action.reason || '').startsWith('AWARE_DENY:')) return true;
  if (outcome && outcome.outcome === 'denied') return true;
  return false;
}

/**
 * A sandbox policy decision that DENIED. The deny reason carries the
 * `AWARE_SANDBOX_DENY:` prefix, which is the producer's own normalization
 * (src/policies/sandbox-decision-emitter.js:88-95).
 */
function isSandboxDeny(event) {
  if (!event || !event.action || event.action.type !== 'sandbox_policy_decision') return false;
  const outcome = event.outcome || {};
  if (outcome.success !== false) return false;
  const reason = String(event.action.reason || '');
  return reason.startsWith('AWARE_SANDBOX_DENY:');
}

/**
 * A skill scan that flagged malicious content. The scanner's verdict
 * vocabulary is `clean | findings | malicious | unproven | unavailable |
 * failed` (src/compliance/skill-scanner.js:23-33); `malicious-content` is
 * the finding kind AST01/AST08 key on.
 */
function isMaliciousSkillScan(action) {
  if (!action || action.type !== 'skill_scan_result') return false;
  const parameters = action.parameters || {};
  if (parameters.verdict === 'malicious') return true;
  const findings = Array.isArray(parameters.findings) ? parameters.findings : [];
  return findings.some((f) => f && f.kind === 'malicious-content');
}

/**
 * The LLM07 system-prompt-elicit detector's hit record. The classification
 * is written on `action.classification` with a fixed rule name
 * (src/policies/tool-observation-proxy.js:1085-1088).
 */
function isSystemPromptElicitHit(action) {
  if (!action || action.type !== 'model_input_classification') return false;
  const classification = action.classification || {};
  return classification.rule === 'system-prompt-elicit';
}

const HIGH_IMPACT_TOOL_PATTERN =
  /(payment|pay_|transfer|wire|withdraw|payout|settle|settlement|trade|order|charge|refund|remit|disburse|instruct)/i;

function isHighImpactAction(toolId, parameters) {
  if (toolId && HIGH_IMPACT_TOOL_PATTERN.test(String(toolId))) return true;
  if (!parameters) return false;
  const keys = Object.keys(parameters);
  const hasAmount = keys.some((k) => /amount|value|sum|total/i.test(k));
  const hasCurrency = keys.some((k) => /currency|ccy/i.test(k));
  return hasAmount && hasCurrency;
}




function parameterFindings(action) {
  const parameters = action.parameters;
  if (parameters && typeof parameters === 'object' && Array.isArray(parameters.findings)) {
    return parameters.findings;
  }
  return null;
}


function emitRule(matched, mapper, event, rule, evidence) {
  const entries = RULE_TABLE[rule];
  if (!entries) return;
  const catalog = (mapper && mapper.catalog) || FCA_AI_AGENTS_CONTROLS;

  for (const entry of entries) {
    const catalogEntry = catalog[entry.id];
    if (!catalogEntry) continue; // catalogue is the authority (ADR-089 §D6)
    matched.push(buildAnnotation({
      event,
      rule,
      controlId: entry.id,
      confidence: entry.confidence,
      polarity: catalogEntry.polarity,
      evidence
    }));
  }
}

function buildAnnotation({ event, rule, controlId, confidence, polarity, evidence }) {
  return {
    sourceDecisionId: event.decisionId,
    eventType: (event.action && event.action.type) ? event.action.type : 'unknown',
    matchedControls: [controlId],
    polarity,
    evidence: Object.assign({}, evidence, {
      agentId: (event.actor && event.actor.agentId) || null,
      role: (event.actor && event.actor.role) || null
    }),
    classification: { rule, confidence, reference: controlId },
    // R-D1.3 — load-bearing: an FCA-AG-* ID is AWARE's own scheme.
    provenance: 'AWARE-minted',
    // Tier D marker travels with the claim.
    frameworkBinding: 'advisory',
    timestamp: new Date().toISOString()
  };
}

function hashOf(obj) {
  const str = typeof obj === 'string' ? obj : JSON.stringify(obj || {});
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex').slice(0, 32);
}

// ----------------------------------------------------------------------------
// Write path — classifyAndLog
// ----------------------------------------------------------------------------

/**
 * Convenience: classify + log to the decision chain.
 *
 * Fail-open contract (ADR-040 + ADR-089 §D6):
 *   - A failure to write ONE annotation does NOT block the others AND does
 *     NOT throw to the caller. The annotation is dropped, the source event
 *     remains in the chain (the mapper never mutates source events).
 *   - On a write failure the hooks.onError callback receives the annotation
 *     and the error; without an onError hook the mapper logs a single
 *     console.warn line per dropped annotation. The caller can read
 *     `result.dropped` to surface FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED.
 *
 * @param {FCAIAgentsMapperInstance} mapper
 * @param {Object} event
 * @param {Object} [hooks] - { onError?: (annotation, error) => void,
 *                              actor?: { agentId, trustScore } }
 * @returns {Promise<{written: FCAIAgentsAnnotation[], dropped: Object[]}>}
 */
async function classifyAndLog(mapper, event, hooks = {}) {
  const result = { written: [], dropped: [] };
  const annotations = classify(mapper, event);
  if (!mapper.config.enableWrites) return result;
  if (annotations.length === 0) return result;

  const logger = mapper.defaultLogger;
  if (!logger || typeof logger.logDecision !== 'function') {
    // Fail-open: drop the annotations, don't throw.
    const err = new Error('No audit logger configured on mapper');
    for (const a of annotations) {
      const surfaceCode = 'FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED';
      if (typeof hooks.onError === 'function') hooks.onError(a, err);
      result.dropped.push({ annotation: a, error: err, surfaceCode });
    }
    return result;
  }

  let prevHash = null;

  for (const ann of annotations) {
    const decisionRecord = {
      decisionId: generateUUID(),
      parentDecisionId: ann.sourceDecisionId,
      timestamp: ann.timestamp,
      actor: hooks.actor || {
        agentId: (ann.evidence && ann.evidence.agentId) || 'fca-ai-agents-mapper',
        trustScore: 1.0
      },
      action: {
        type: 'fca_ai_agents_annotation',
        target: ann.matchedControls.join(','),
        reason: ann.classification.rule,
        annotation: ann
      },
      context: {
        pheromoneScores: {},
        heuristicWeights: {},
        policyId: 'fca-ai-agents-mapper',
        policyVersion: '1.0.0'
      },
      outcome: {
        success: true,
        latencyMs: 0,
        errorMessage: null
      }
    };
    if (prevHash) decisionRecord.prevHash = prevHash;

    try {
      await logger.logDecision(decisionRecord);
      prevHash = decisionRecord.hash || prevHash;
      result.written.push({
        ...ann,
        decisionId: decisionRecord.decisionId,
        parentDecisionId: decisionRecord.parentDecisionId,
        hash: decisionRecord.hash || null
      });
    } catch (err) {
      const surfaceCode = 'FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED';
      if (typeof hooks.onError === 'function') {
        hooks.onError(ann, err);
      } else {
        // eslint-disable-next-line no-console
        console.warn(`[fca-ai-agents-mapper] dropped annotation ${ann.classification.rule} (${surfaceCode}): ${err.message}`);
      }
      result.dropped.push({ annotation: ann, error: err, surfaceCode });
    }
  }

  return result;
}

// ----------------------------------------------------------------------------
// Chain-segment backfill
// ----------------------------------------------------------------------------

/**
 * Bulk-classify a chain segment (between two decisionIds).
 *
 * @param {FCAIAgentsMapperInstance} mapper
 * @param {string} fromDecisionId
 * @param {string} toDecisionId
 * @returns {Promise<{written: FCAIAgentsAnnotation[], dropped: Object[]}>}
 */
async function classifyChainSegment(mapper, fromDecisionId, toDecisionId) {
  if (!mapper || !mapper.defaultLogger || typeof mapper.defaultLogger.getChainBetween !== 'function') {
    throw new Error('classifyChainSegment requires a defaultLogger with getChainBetween()');
  }

  const segment = await mapper.defaultLogger.getChainBetween(fromDecisionId, toDecisionId);
  if (!Array.isArray(segment) || segment.length === 0) return { written: [], dropped: [] };

  const allWritten = [];
  const allDropped = [];
  for (const event of segment) {
    const r = await classifyAndLog(mapper, event);
    allWritten.push(...r.written);
    allDropped.push(...r.dropped);
  }
  return { written: allWritten, dropped: allDropped };
}

function generateUUID() {
  return crypto.randomUUID();
}

module.exports = {
  createFCAIAgentsMapper,
  classify,
  classifyAndLog,
  classifyChainSegment,
  loadCatalog,
  RULE_TABLE,
  FCA_AI_AGENTS_CONTROL_IDS
};
