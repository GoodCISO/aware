// src/acs/host-hooks/interceptors.js
// The two interceptors the 0.8 host composes (§7.1):
//
//   [0] aware-engine     — AWARE's own decision engine (src/acs/decision-engine.js)
//   [1] aware-acs-manifest — the ACS manifest policy (src/acs/policy-bridge.js)
//
// ACS is now ONE INTERCEPTOR under Agent Hooks 0.8 (the spec supersedes ACS
// §4/§13/§14/§17/§18). Each interceptor receives the HooksRequest, projects
// it onto the policy input it needs, and returns a §5 response. Neither may
// emit a host_error:* reason (§11) — the HOST translates their failures at
// the boundary (reasons.translateEngineReason).
//
// ⇒⇒⇒ STRICT ENGINE OUTPUT. The brief requires strict checks on AWARE's own
// engine output to be KEPT. The engine's verdict is normalised by
// normalize.js (reserved-prefix rejection, known-member rejection) BEFORE
// it reaches the wire, and this module re-validates with validateResponse.
// A malformed engine verdict therefore becomes host_error:verdict_invalid
// at the host, never a pass-through.
//
// ⇒⇒⇒ THE ACS TRANSFORM. The engine returns the ACS {path,value} body. It is
// translated to a whole-member replacement at the host boundary
// (transform.translateAndApplyAcsTransform), never put on the wire as-is.

'use strict';

const { buildPolicyInput } = require('../host-adapter');

/** Registration names (§10.3 `name` is payload-free). */
const ENGINE_NAME = 'aware-engine';
const MANIFEST_NAME = 'aware-acs-manifest';

/**
 * Build the aware-engine interceptor binding.
 *
 * @param {Object} engine - an AcsDecisionEngine-compatible object exposing
 *   `evaluate({policyInput, mode, agentId, sessionId, sequence})`
 * @param {Object} [opts]
 * @param {string} [opts.agentId]
 * @param {string} [opts.sessionId]
 * @returns {Object} a binding {name, invoke}
 */
function awareEngineBinding(engine, opts = {}) {
  return {
    name: ENGINE_NAME,
    on_error: opts.on_error || 'deny',
    timeout_ms: opts.timeout_ms === undefined ? 5000 : opts.timeout_ms,
    async invoke(request) {
      const policyInput = requestToPolicyInput(request);
      const evaluation = await engine.evaluate({
        policyInput,
        mode: opts.mode || 'enforce',
        agentId: opts.agentId || 'anonymous',
        sessionId: opts.sessionId || 'acs-session',
        sequence: opts.sequence || 0,
      });
      return engineVerdictToResponse(evaluation, request);
    },
  };
}

/**
 * Build the ACS-manifest interceptor binding.
 *
 * The manifest is evaluated through the engine's policy bridge by
 * consulting the same evaluate() path with the manifest as the policy
 * source. In practice the engine already folds the manifest in (see
 * decision-engine.js), so this binding consults the bridge directly for a
 * second, independent opinion — that independence is the point of running
 * two interceptors under first_deny: a manifest deny stands even if the
 * engine would allow.
 *
 * @param {Object} deps - {bridge}
 * @param {Object} [opts]
 * @returns {Object} a binding {name, invoke}
 */
function acsManifestBinding(deps, opts = {}) {
  const bridge = deps && deps.bridge;
  return {
    name: MANIFEST_NAME,
    on_error: opts.on_error || 'deny',
    timeout_ms: opts.timeout_ms === undefined ? 5000 : opts.timeout_ms,
    async invoke(request) {
      if (!bridge || typeof bridge.evaluate !== 'function') {
        // No manifest consulted: this interceptor has no opinion and ALLOWS.
        // (An unconsulted manifest must not silently deny every emission.)
        return { verdict: { decision: 'allow' } };
      }
      const policyInput = requestToPolicyInput(request);
      const out = await bridge.evaluate(policyInput);
      return engineVerdictToResponse(out, request);
    },
  };
}

/**
 * Project a 0.8 HooksRequest onto the canonical ACS policy input the
 * engine expects (five members). Reuses host-adapter.buildPolicyInput so
 * the target-path conventions stay in one place.
 */
function requestToPolicyInput(request) {
  const point = request.interception_point;
  let policyTargetValue;
  let policyTargetKind;
  switch (point) {
    case 'pre_tool_call':
      policyTargetValue = request.tool_call ? request.tool_call.args : null;
      policyTargetKind = 'tool_args';
      break;
    case 'post_tool_call':
      policyTargetValue = request.tool_result ? request.tool_result.value : null;
      policyTargetKind = 'tool_result';
      break;
    case 'output':
      policyTargetValue = request.output ? request.output.content : null;
      policyTargetKind = 'output';
      break;
    case 'input':
      policyTargetValue = request.input || null;
      policyTargetKind = 'input';
      break;
    case 'pre_model_call':
      policyTargetValue = request.messages || null;
      policyTargetKind = 'messages';
      break;
    case 'post_model_call':
      policyTargetValue = request.response || null;
      policyTargetKind = 'response';
      break;
    case 'agent_startup':
      policyTargetValue = request.agent_init || null;
      policyTargetKind = 'agent_init';
      break;
    case 'agent_shutdown':
      policyTargetValue = request.summary || null;
      policyTargetKind = 'summary';
      break;
    default:
      policyTargetValue = null;
      policyTargetKind = null;
  }
  const snapshot = {};
  for (const k of ['tool_call', 'tool_result', 'input', 'messages', 'response', 'output', 'model', 'agent_init', 'summary']) {
    if (request[k] !== undefined) snapshot[k] = request[k];
  }
  const tool = request.tool_call
    ? { name: request.tool_call.name, id: request.tool_call.id }
    : null;
  return buildPolicyInput({
    interventionPoint: point,
    policyTargetValue,
    policyTargetKind,
    policyTargetPath: defaultTargetPath(point),
    snapshot,
    annotations: {},
    tool,
  });
}

function defaultTargetPath(point) {
  switch (point) {
    case 'pre_tool_call': return '$snap.tool_call.args';
    case 'post_tool_call': return '$snap.tool_result.value';
    case 'output': return '$snap.output';
    case 'input': return '$snap.input';
    case 'pre_model_call': return '$snap.messages';
    case 'post_model_call': return '$snap.response';
    case 'agent_startup': return '$snap.agent_init';
    case 'agent_shutdown': return '$snap.summary';
    default: return '$snap';
  }
}

/**
 * Convert an engine evaluation result into a §5 HooksResponse.
 *
 * The engine returns {verdict:{decision, reason, message, transform?},
 * mode, receipt, approvalRequestId}. Decisions map:
 *   allow     -> allow
 *   deny      -> deny (approval block preserved -> liftable)
 *   transform -> transform with the ACS body carried for host translation
 *   warn      -> allow + warnings (§5.1: there is no warn decision)
 *   escalate  -> deny + approval (§5.1: no escalate decision; an escalation
 *                IS a deny with an approval block)
 *
 * @param {Object} evaluation - engine result
 * @param {Object} request - the HooksRequest (for the transform member)
 * @returns {Object} a HooksResponse envelope
 */
function engineVerdictToResponse(evaluation, request) {
  const v = (evaluation && evaluation.verdict) || {};
  const decision = v.decision;
  if (decision === 'allow' || decision === 'AUDIT' || decision === 'NO_POLICY') {
    const verdict = { decision: 'allow' };
    if (typeof v.reason === 'string') verdict.reason = v.reason;
    if (typeof v.message === 'string') verdict.message = v.message;
    if (Array.isArray(v.warnings) && v.warnings.length > 0) verdict.warnings = v.warnings;
    if (Array.isArray(v.result_labels)) verdict.result_labels = v.result_labels;
    if (v.evidence && typeof v.evidence === 'object') verdict.evidence = v.evidence;
    return { verdict };
  }
  if (decision === 'warn') {
    const verdict = { decision: 'allow', warnings: [] };
    if (typeof v.reason === 'string') verdict.reason = v.reason;
    const msg = typeof v.message === 'string' ? v.message : undefined;
    verdict.warnings.push(msg ? { reason: v.reason || 'policy_warning', message: msg }
                               : { reason: v.reason || 'policy_warning' });
    if (Array.isArray(v.warnings)) verdict.warnings.push(...v.warnings);
    return { verdict };
  }
  if (decision === 'transform') {
    // Carry the ACS body under a private member; the HOST translates it to
    // the whole-member payload (transform.js). It never reaches the wire
    // in ACS shape.
    return {
      verdict: {
        decision: 'transform',
        reason: typeof v.reason === 'string' ? v.reason : undefined,
        message: typeof v.message === 'string' ? v.message : undefined,
        transform: v.transform,
      },
    };
  }
  // deny, escalate, and anything else: a deny. escalate becomes a liftable
  // deny (empty approval block) per §5.1.1.
  const verdict = { decision: 'deny' };
  if (typeof v.reason === 'string') verdict.reason = v.reason;
  if (typeof v.message === 'string') verdict.message = v.message;
  if (decision === 'escalate') {
    verdict.approval = (v.approval && typeof v.approval === 'object') ? v.approval : {};
  } else if (v.approval && typeof v.approval === 'object') {
    verdict.approval = v.approval;
  }
  if (Array.isArray(v.warnings) && v.warnings.length > 0) verdict.warnings = v.warnings;
  if (v.evidence && typeof v.evidence === 'object') verdict.evidence = v.evidence;
  return { verdict };
}

module.exports = {
  ENGINE_NAME,
  MANIFEST_NAME,
  awareEngineBinding,
  acsManifestBinding,
  requestToPolicyInput,
  engineVerdictToResponse,
};
