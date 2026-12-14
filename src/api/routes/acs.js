// src/api/routes/acs.js
// The HTTP transport for the ACS adapter.
//
// This mirrors the existing precedent at src/api/routes/tools.js:132, which
// exposes POST /api/tools/evaluate. The router is mounted behind the
// existing `authenticateToken` middleware in src/api/index.js, so it needs
// no authentication of its own.
//
// THE ROUTES
// ----------
//   POST /api/acs/evaluate           evaluate one ACS intervention point
//   POST /api/acs/approvals           create an approval request
//   POST /api/acs/approvals/:id/resolve  resolve an approval request
//   GET  /api/acs/spec                the pinned upstream versions
//
// FAIL CLOSED
// ----------
// A malformed request body, an unknown intervention point and any internal
// fault all return a DENY verdict with a registered reserved reason. The
// route never returns a 2xx with an allow verdict it could not justify.

'use strict';

const express = require('express');

const {
  AcsDecisionEngine,
  AcsHostSession,
  ApprovalSeam,
  buildPolicyInput,
  getReservedReasons,
  validateManifest,
  exportManifest,
  toYaml,
  ACS_SPEC_VERSION,
  ACS_RELEASE_TAG,
  ACS_COMMIT,
  INTERVENTION_POINTS,
  ENFORCED_INTERVENTION_POINTS,
  ENFORCEMENT_MODES,
} = require('../../acs');

// The tool-observation runtime. Required directly rather than through
// '../../policies': the policies barrel pulls in the credential/identity
// chain, which calls process.exit(1) when AWARE_CREDENTIAL_PEPPER /
// SECRET_KEY are absent. This module is a plain observer and must stay
// loadable in a bare process with no secrets in the environment.
//
// The runtime is a process-wide singleton. It owns ONE ToolObservationProxy
// — the proxy holds shadow-detection state and an audit logger, so a
// per-request construction would lose the state and would write to a
// different sink than the one the chain is read from.
const {
  getToolObservationRuntime,
} = require('../../policies/tool-observation-runtime');
const router = express.Router();

/**
 * The engine and approval seam this router uses.
 *
 * They are created once and reused, so the approval requests raised through
 * the HTTP transport are resolvable through it.
 */
const approvalSeam = new ApprovalSeam();
const engine = new AcsDecisionEngine({ approvalSeam });

/**
 * Build the canonical ACS policy input from a request body.
 *
 * The body may supply the five canonical members directly, or the
 * intervention point plus the pieces a host naturally has. Both shapes are
 * accepted; the result is always the canonical five-member input.
 *
 * @param {Object} body - The request body.
 * @returns {Object} The policy input.
 */
function policyInputFromBody(body) {
  if (
    body
    && typeof body === 'object'
    && 'intervention_point' in body
    && 'policy_target' in body
    && 'snapshot' in body
    && 'annotations' in body
    && 'tool' in body
  ) {
    return {
      intervention_point: body.intervention_point,
      policy_target: body.policy_target,
      snapshot: body.snapshot,
      annotations: body.annotations,
      tool: body.tool,
    };
  }

  const interventionPoint = body && body.intervention_point;
  const snapshot = (body && body.snapshot) || {};
  const toolName = body && body.tool_name;

  const targetValue = body && Object.prototype.hasOwnProperty.call(body, 'policy_target_value')
    ? body.policy_target_value
    : (snapshot.tool_call && snapshot.tool_call.args) || null;

  return buildPolicyInput({
    interventionPoint,
    policyTargetValue: targetValue,
    snapshot,
    annotations: (body && body.annotations) || {},
    tool: toolName ? { name: toolName } : null,
  });
}

/**
 * Observe one ACS tool-call intervention point.
 *
 * The observation is ADVISORY. It records the call and the caller's own
 * verdict in the hash chain, and it runs the AST10 / ATLAS mappers over
 * the resulting `tool_dispatch` record — but it never changes the verdict
 * the ACS engine produced, and it never denies. The ACS engine owns the
 * decision; the observation adds evidence beside it (ADR-040).
 *
 * Only the TOOL-CALL intervention points are observed. `output` and the
 * other points are not tool calls, and observing them as if they were
 * would put a `tool_dispatch` record in the chain for something that was
 * not a dispatch.
 *
 * Fail-open throughout: a runtime that cannot be constructed, or an
 * observation that throws, degrades to `observed: false` and the verdict
 * stands. A broken observer must never become a broken decision.
 *
 * @param {Object} policyInput - The canonical ACS policy input.
 * @param {Object} body - The raw request body.
 * @param {Object} evaluation - The ACS engine's result.
 * @returns {Promise<Object|null>} The observation summary, or null.
 */
async function observeToolCallInterception(policyInput, body, evaluation) {
  const point = policyInput && policyInput.intervention_point;
  if (point !== 'pre_tool_call' && point !== 'post_tool_call') {
    return null;
  }

  const snapshot = (policyInput && policyInput.snapshot) || {};
  const toolCall = snapshot.tool_call || {};
  const toolId = (policyInput.tool && policyInput.tool.name)
    || toolCall.name
    || null;
  if (!toolId) {
    // No tool name: there is no dispatch to observe. Claiming one would
    // put a `tool_dispatch` record in the chain with no dispatch in it.
    return null;
  }

  try {
    const runtime = getToolObservationRuntime();
    const verdict = evaluation && evaluation.verdict ? evaluation.verdict : null;

    const result = await runtime.observeToolCall({
      toolId,
      parameters: toolCall.args || (policyInput.policy_target && policyInput.policy_target.value) || {},
      agentId: body.agent_id || body.agentId || null,
      sessionId: body.session_id || body.sessionId || null,
      role: body.role || null,
      callId: body.call_id || body.callId || null,
      callSource: 'acs:' + point,
      // The caller's OWN verdict. A deny is carried into the chain so the
      // AST10 `denied-before-dispatch` rule can fire on it.
      verdict: verdict ? { decision: verdict.decision, reason: verdict.reason } : null
    });

    return {
      observed: result.observed === true,
      observation_findings: result.findings || [],
      dispatch_decision_id: result.dispatchDecisionId || null
    };
  } catch (err) {
    // Fail-open: the observation never breaks the decision path.
    // eslint-disable-next-line no-console
    console.error('[acs] tool observation failed:', err.message);
    return { observed: false, observation_findings: [] };
  }
}

/**
 * POST /api/acs/evaluate
 * Evaluate one ACS intervention point.
 */
router.post('/evaluate', async (req, res) => {
  try {
    const body = req.body || {};
    const mode = body.mode === undefined ? 'enforce' : body.mode;

    if (!ENFORCEMENT_MODES.includes(mode)) {
      return res.status(400).json({
        error: 'INVALID_MODE',
        message: `mode must be one of ${ENFORCEMENT_MODES.join(', ')}`,
        verdict: {
          decision: 'deny',
          reason: 'runtime_error:request_invalid',
          message: 'Unknown enforcement mode.',
        },
      });
    }

    const policyInput = policyInputFromBody(body);

    const result = await engine.evaluate({
      policyInput,
      mode,
      agentId: body.agent_id || body.agentId || null,
      sessionId: body.session_id || body.sessionId || null,
      sequence: typeof body.sequence === 'number' ? body.sequence : 0,
    });

    // The tool-observation runtime. This is the RUNTIME path the
    // observation proxy never had: an ACS tool-call intervention point
    // IS a tool-call dispatch, and the `tool_dispatch` chain record
    // written here is the event the AST10 and ATLAS mappers key their
    // rules on. Before this, nothing in the tree produced that event at
    // runtime (ADR-080 §3.1, ADR-084 §4.1).
    //
    // It is ADVISORY. The observation never changes the verdict and never
    // denies — the ACS engine's verdict stands exactly as it was. The
    // observation adds evidence beside the decision, it does not become a
    // second gate (ADR-040).
    const observation = await observeToolCallInterception(policyInput, body, result);

    return res.json({
      verdict: result.verdict,
      mode: result.mode,
      enforced: result.enforced,
      receipt: result.receipt,
      approval_request_id: result.approvalRequestId,
      spec_version: ACS_SPEC_VERSION,
      // The observation's findings, when there are any. `observed: false`
      // means the observation degraded (fail-open) and no claim is made.
      ...(observation || {}),
    });
  } catch (err) {
    // An unexpected internal fault fails closed.
    // eslint-disable-next-line no-console
    console.error(`[acs] evaluate route fault: ${err.message}`);
    return res.status(500).json({
      error: 'ACS_EVALUATION_FAILED',
      verdict: {
        decision: 'deny',
        reason: 'runtime_error:policy_invocation_failed',
        message: 'The ACS evaluation failed closed.',
      },
    });
  }
});

/**
 * POST /api/acs/approvals
 * Create an approval request for a liftable deny.
 */
router.post('/approvals', (req, res) => {
  try {
    const body = req.body || {};
    const request = approvalSeam.createRequest({
      verdict: body.verdict || { decision: 'deny' },
      interventionPoint: body.intervention_point || 'pre_tool_call',
      context: body.context,
      contextIdentity: body.context_identity,
      sessionId: body.session_id,
    });
    return res.status(201).json({
      request_id: request.requestId,
      context_identity: request.contextIdentity,
      intervention_point: request.interventionPoint,
      status: request.status,
      expires_at: new Date(request.expiresAt).toISOString(),
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[acs] approval request fault: ${err.message}`);
    return res.status(500).json({
      error: 'ACS_APPROVAL_REQUEST_FAILED',
      verdict: {
        decision: 'deny',
        reason: 'runtime_error:approval_resolver_failed',
        message: 'The approval request could not be created.',
      },
    });
  }
});

/**
 * POST /api/acs/approvals/:id/resolve
 * Resolve an approval request.
 */
router.post('/approvals/:id/resolve', (req, res) => {
  try {
    const body = req.body || {};
    const outcome = approvalSeam.resolve(req.params.id, {
      outcome: body.outcome,
      resolvedBy: body.resolved_by,
      contextIdentity: body.context_identity,
    });
    return res.status(outcome.ok ? 200 : 409).json({
      ok: outcome.ok,
      verdict: outcome.verdict,
      reason: outcome.reason,
      request_id: req.params.id,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[acs] approval resolve fault: ${err.message}`);
    return res.status(500).json({
      error: 'ACS_APPROVAL_RESOLVE_FAILED',
      verdict: {
        decision: 'deny',
        reason: 'runtime_error:approval_resolver_failed',
        message: 'The approval could not be resolved.',
      },
    });
  }
});

/**
 * GET /api/acs/spec
 * The pinned upstream versions and the vocabulary this adapter accepts.
 */
router.get('/spec', (req, res) => {
  res.json({
    spec_version: ACS_SPEC_VERSION,
    release_tag: ACS_RELEASE_TAG,
    commit: ACS_COMMIT,
    intervention_points: INTERVENTION_POINTS,
    enforced_intervention_points: ENFORCED_INTERVENTION_POINTS,
    enforcement_modes: ENFORCEMENT_MODES,
    reserved_reasons: Array.from(getReservedReasons()),
  });
});

/**
 * POST /api/acs/manifest/validate
 * Validate a manifest against the pinned schema and the adapter rules.
 */
router.post('/manifest/validate', (req, res) => {
  try {
    const body = req.body || {};
    const manifest = body.manifest || body;
    const result = validateManifest(manifest);
    if (!result.ok) {
      return res.status(400).json({
        valid: false,
        errors: result.errors,
      });
    }
    return res.json({ valid: true, errors: [] });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[acs] manifest validation fault: ${err.message}`);
    return res.status(500).json({
      valid: false,
      errors: [{ path: '$', message: 'The manifest could not be validated.' }],
    });
  }
});

/**
 * POST /api/acs/manifest/export
 * Export AWARE's policy binding as an ACS manifest.
 */
router.post('/manifest/export', (req, res) => {
  try {
    const body = req.body || {};
    const manifest = exportManifest({
      name: body.name,
      version: body.version,
      interventionPoints: body.intervention_points,
      policyId: body.policy_id,
    });
    const result = validateManifest(manifest);
    if (!result.ok) {
      return res.status(500).json({
        error: 'ACS_EXPORT_INVALID',
        errors: result.errors,
      });
    }
    return res.json({
      manifest,
      yaml: toYaml(manifest),
      spec_version: ACS_SPEC_VERSION,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[acs] manifest export fault: ${err.message}`);
    return res.status(500).json({ error: 'ACS_EXPORT_FAILED' });
  }
});

module.exports = router;
module.exports.engine = engine;
module.exports.approvalSeam = approvalSeam;
module.exports.policyInputFromBody = policyInputFromBody;
