// src/acs/host-hooks/host-session.js
// AcsHostSession — the Agent Hooks 0.8 host.
//
// It wires the eight §3 interception points, composes the two interceptors
// under sequential/first_deny with on_approval: stop (§7.4, §7.6), applies
// transforms by whole-member replacement (§5.1.2.4), consults the approval
// seam with the §9 echo rule, and writes one payload-free §10.3 record per
// emission into AWARE's hash chain (receipt.buildDecisionRecord).
//
// HOST OBLIGATIONS (§6):
//   allow     -> proceed unchanged
//   transform -> replace the member, then proceed
//   deny      -> MUST NOT proceed (pre_* not dispatched, input turn not
//                begun, output not returned)
//   post_* deny -> discard the result as if it had errored (§6.1)
//   pre_* block -> the post_* point MUST NOT be emitted (§6.2)
//   agent_startup deny -> no further points; agent_shutdown still emitted
//   agent_shutdown block -> recorded, no obligation, NO approval consult
//
// The host NEVER executes a tool. It returns what the caller must do — the
// same division as the existing AcsHostSession (src/acs/host-adapter.js),
// whose shape this mirrors so an AGT/Foundry host can adopt it.

'use strict';

const { buildRequest, isInterceptionPoint, failSafeValue } = require('./wire');
const { composeSequentialFirstDeny, COMPOSITION } = require('./compose');
const { translateAndApplyAcsTransform, applyWholeMemberTransform } = require('./transform');
const { contextIdentity, projectContext, IDENTITY_PROVIDER } = require('./identity');
const { buildRecord103, validateRecord103 } = require('./record');
const { hostDeny } = require('./reasons');

/** §3 — the eight points, in spec order. */
const POINTS = Object.freeze([
  'agent_startup', 'input', 'pre_model_call', 'post_model_call',
  'pre_tool_call', 'post_tool_call', 'output', 'agent_shutdown',
]);

/**
 * The result of one host emission.
 */
class HookResult {
  constructor(input) {
    this.point = input.point;
    this.verdict = input.verdict;
    this.mode = input.mode;
    this.request = input.request;        // the (possibly transformed) request
    this.record = input.record;          // §10.3 InterceptionRecord
    this.decidedBy = input.decidedBy;
    this.permits = input.verdict.decision === 'allow'
      || input.verdict.decision === 'transform';
    /** Whether the host may carry out the action (false in evaluate_only). */
    this.enforced = input.mode === 'enforce';
    this.mayProceed = this.enforced && this.permits;
    this.transformed = Boolean(input.transformed);
  }
}

class AcsHostSession {
  /**
   * @param {Object} config
   * @param {Array} config.bindings - [{name, on_error?, timeout_ms?, invoke}]
   * @param {string} [config.mode] - enforce | evaluate_only (default enforce)
   * @param {Function} [config.approvalResolver] - (§9) (request, denyVerdict) ->
   *   {outcome, verdict?} | null. Absent = no resolver (liftable denies stand).
   * @param {Function} [config.approvalRedactor] - (§9) (request) -> redacted
   *   request presented to the resolver; the presented identity is computed
   *   over the redacted form. A throwing redactor fails closed.
   * @param {Function} [config.onRecord] - called with each §10.3 record
   * @param {number} [config.timeoutMs] - default per-binding timeout (5000)
   * @param {string|null} [config.identityProvider] - 'jcs-sha256' (default),
   *   null (unbound), or 'ctk-fault' (throwing provider, §10.1 CTK fault).
   */
  constructor(config = {}) {
    this.bindings = config.bindings || [];
    const modeChecked = failSafeValue('mode', config.mode || 'enforce');
    this.mode = modeChecked.value;
    this.identityProviderMode = config.identityProvider === undefined
      ? 'jcs-sha256' : config.identityProvider;
    this.approvalResolver = typeof config.approvalResolver === 'function'
      ? config.approvalResolver : null;
    this.approvalRedactor = typeof config.approvalRedactor === 'function'
      ? config.approvalRedactor : null;
    this.onRecord = typeof config.onRecord === 'function' ? config.onRecord : null;
    this.timeoutMs = config.timeoutMs === undefined ? 5000 : config.timeoutMs;
    this.sequence = 0;
    this.startupDenied = false;
    this.records = [];
  }

  /**
   * §7.1 — register an interceptor. Registration order is dispatch order.
   * @param {Object} binding {name, on_error?, timeout_ms?, invoke}
   * @returns {AcsHostSession} this
   */
  register(binding) {
    this.bindings.push({
      ...binding,
      timeout_ms: binding.timeout_ms === undefined ? this.timeoutMs : binding.timeout_ms,
    });
    return this;
  }

  /**
   * §9 — the approval seam: consult the resolver with the echo rule.
   *
   * Validation order is NORMATIVE (§9): (1) echo rule ->
   * approval_identity_mismatch; (2) outcome/verdict presence ->
   * approval_resolver_failed; (3) verdict schema -> verdict_invalid;
   * (4) outcome/verdict consistency -> verdict_invalid.
   *
   * @param {Object} request - the working (folded) request
   * @param {Object} denyVerdict - the liftable deny
   * @param {string|null} identity - the request's context identity
   * @returns {Promise<{permits:boolean, verdict:Object, resolvedBy:string}>}
   */
  async _consultApproval(request, denyVerdict, identity) {
    if (!this.approvalResolver) {
      return { permits: false, verdict: denyVerdict, resolvedBy: 'rejection' };
    }
    // §9/§14: the host's approval redactor minimizes the context egressing
    // through the seam. The identity presented to the resolver (and echoed
    // back) is computed over the REDACTED context — binding the approval to
    // what the approver saw — while the record's identities stay unredacted.
    // A throwing redactor fails the consultation closed (§9).
    let presented = request;
    let presentedIdentity = identity;
    if (typeof this.approvalRedactor === 'function') {
      try {
        presented = this.approvalRedactor(request);
      } catch (err) {
        return {
          permits: false,
          verdict: hostDeny('host_error:approval_resolver_failed', 'approval redactor raised'),
          resolvedBy: 'rejection',
        };
      }
      if (this.identityProviderMode !== null) {
        try {
          presentedIdentity = contextIdentity(presented);
        } catch (err) {
          return {
            permits: false,
            verdict: hostDeny('host_error:context_invalid', err.message),
            resolvedBy: 'rejection',
          };
        }
      } else {
        presentedIdentity = null;
      }
    }
    let resolution;
    try {
      resolution = await this.approvalResolver({
        context_identity: presentedIdentity,
        interception_point: request.interception_point,
        verdict: denyVerdict,
        context: presented,
      });
    } catch (err) {
      return {
        permits: false,
        verdict: hostDeny('host_error:approval_resolver_failed', 'approval resolver raised'),
        resolvedBy: 'rejection',
      };
    }

    // (1) Echo rule — byte for byte, null echoes as null.
    const echoed = resolution && Object.prototype.hasOwnProperty.call(resolution, 'context_identity')
      ? resolution.context_identity : undefined;
    if (echoed !== presentedIdentity) {
      return {
        permits: false,
        verdict: hostDeny(
          'host_error:approval_identity_mismatch',
          'approval resolution context_identity does not echo the request identity (§9)',
        ),
        resolvedBy: 'rejection',
      };
    }
    // (2) outcome + verdict presence.
    const outcome = resolution.outcome;
    if (outcome !== 'approve' && outcome !== 'reject' && outcome !== 'unresolved') {
      return {
        permits: false,
        verdict: hostDeny('host_error:approval_resolver_failed', `unknown approval outcome: ${String(outcome)}`),
        resolvedBy: 'rejection',
      };
    }
    if (outcome === 'unresolved') {
      if (resolution.verdict !== undefined) {
        return {
          permits: false,
          verdict: hostDeny('host_error:approval_resolver_failed', 'unresolved resolution must not carry a verdict'),
          resolvedBy: 'rejection',
        };
      }
      return {
        permits: false,
        verdict: hostDeny('host_error:approval_unresolved', 'approval resolver returned unresolved'),
        resolvedBy: 'rejection',
      };
    }
    if (!resolution.verdict || typeof resolution.verdict !== 'object') {
      return {
        permits: false,
        verdict: hostDeny('host_error:approval_resolver_failed', 'resolution is missing its verdict'),
        resolvedBy: 'rejection',
      };
    }
    // (3)+(4) verdict shape + outcome consistency.
    const rv = resolution.verdict;
    if (outcome === 'approve' && rv.decision !== 'allow') {
      return {
        permits: false,
        verdict: hostDeny('host_error:verdict_invalid', 'approve resolution must carry an allow verdict'),
        resolvedBy: 'rejection',
      };
    }
    if (outcome === 'reject' && rv.decision !== 'deny') {
      return {
        permits: false,
        verdict: hostDeny('host_error:verdict_invalid', 'reject resolution must carry a deny verdict'),
        resolvedBy: 'rejection',
      };
    }
    if (outcome === 'approve') {
      return { permits: true, verdict: rv, resolvedBy: 'approval' };
    }
    return { permits: false, verdict: rv, resolvedBy: 'rejection' };
  }

  /**
   * Emit one interception point.
   *
   * @param {string} point
   * @param {Object} fields - per-point conditional fields (already shaped)
   * @param {Object} [opts] - {timestamp}
   * @returns {Promise<HookResult>}
   */
  async emit(point, fields, opts = {}) {
    this.sequence += 1;

    // §6.1a: a denied startup means no further points may be emitted — in
    // ENFORCE mode. In evaluate_only nothing is enforced (§8), so a startup
    // deny is recorded but does not latch: the session proceeds and each
    // later point gets its own verdict (AH-CTK-101: evaluate_only with zero
    // interceptors records host_error:no_interceptor at EVERY point, with
    // every action proceeding).
    if (this.startupDenied && point !== 'agent_shutdown' && this.mode === 'enforce') {
      const v = hostDeny('host_error:context_invalid', 'agent_startup was denied; session must not process input (§6.1a)');
      const record = this._record(point, v, null, null, null, [], undefined, undefined);
      return this._finish(point, v, null, record, null, false);
    }

    const built = buildRequest(point, fields, opts.timestamp);
    if (!built.ok) {
      // §6.3: invalid envelope -> context_invalid, no interceptor runs, no
      // identity is computed, the record carries null identities.
      const v = hostDeny('host_error:context_invalid',
        `request envelope failed validation: ${(built.errors || []).join('; ')}`);
      const record = this._record(point, v, null, null, null, [], undefined, undefined);
      if (point === 'agent_startup') this.startupDenied = v.decision === 'deny';
      return this._finish(point, v, null, record, null, false);
    }
    const request = built.request;

    // §10.2: compute the identity over the projection BEFORE dispatch. A
    // provider rejection is a context_invalid deny (§10.2).
    //
    // Provider modes (config.identityProvider):
    //   'jcs-sha256' (default) — compute as below.
    //   null — unbound provider: identities are null, dispatch proceeds, and
    //          the record names no provider (§10.1; AH-CTK-089).
    //   'ctk-fault' — a THROWING provider: every emission is
    //          context_invalid pre-dispatch (AH-CTK-096). Modelled here as a
    //          config value rather than a wrapper so the failure is total
    //          and cannot be bypassed by a binding.
    let inputIdentity = null;
    const providerMode = this.identityProviderMode;
    if (providerMode === 'ctk-fault') {
      const v = hostDeny('host_error:context_invalid', 'identity provider failed (ctk-fault)');
      const record = this._record(point, v, null, null, null, [], undefined, undefined);
      if (point === 'agent_startup') this.startupDenied = true;
      return this._finish(point, v, request, record, null, false);
    }
    if (providerMode !== null) {
      try {
        inputIdentity = contextIdentity(request);
      } catch (err) {
        const v = hostDeny('host_error:context_invalid', err.message);
        const record = this._record(point, v, null, null, null, [], undefined, undefined);
        if (point === 'agent_startup') this.startupDenied = true;
        return this._finish(point, v, request, record, null, false);
      }
    }

    const atPoint = this._bindingsFor(point);
    if (atPoint.length === 0 && this.mode === 'enforce') {
      const v = hostDeny('host_error:no_interceptor', 'no interceptor is bound at this point (§7)');
      const record = this._record(point, v, inputIdentity, inputIdentity, null, [], undefined, undefined, 0);
      if (point === 'agent_startup') this.startupDenied = true;
      return this._finish(point, v, request, record, null, false);
    }

    const self = this;
    const applyTransform = (req, pt, transform) => self._applyTransform(req, pt, transform);

    const composed = await composeSequentialFirstDeny({
      bindings: atPoint,
      request,
      point,
      mode: this.mode,
      applyTransform,
      approve: (this.approvalResolver && point !== 'agent_shutdown')
        ? async (workingReq, denyVerdict) => {
            const res = await self._consultApproval(workingReq, denyVerdict, inputIdentity);
            return res;
          }
        : null,
    });

    // The §11 boundary translation happened per-slot in compose.js, the
    // only place that knows whether a slot is host-synthesized or an
    // interceptor's own verdict.
    const verdict = composed.verdict;

    // enforced_identity: after the fold; equal to input when nothing was
    // transformed, and always equal in evaluate_only (§10.3).
    let enforcedIdentity = inputIdentity;
    if (composed.working !== request && this.mode === 'enforce' && this.identityProviderMode !== null) {
      try {
        enforcedIdentity = contextIdentity(composed.working);
      } catch (err) {
        enforcedIdentity = null;
      }
    }
    const transformed = composed.working !== request;

    if (point === 'agent_startup' && verdict.decision === 'deny') {
      this.startupDenied = true;
    }

    const record = this._record(
      point, verdict, inputIdentity, enforcedIdentity, opts.trace,
      composed.slots, composed.decidedBy, composed.resolvedBy, atPoint.length,
      composed.foldTruncated,
    );
    return this._finish(point, verdict, composed.working, record, composed.decidedBy, transformed);
  }

  _bindingsFor(point) {
    return this.bindings.filter((b) => {
      if (!b.at) return true;
      // §7.7.5: an omitted `at` defaults to every point on the declared
      // surface; a limited `at` limits dispatch to those points.
      return Array.isArray(b.at) && b.at.includes(point);
    });
  }

  _applyTransform(request, point, transform) {
    // ACS-shaped transforms ({path, value}) are translated; 0.8 whole-member
    // payloads are applied directly. Both go through validate-before-commit.
    //
    // ⇒⇒⇒ DISPATCH IS ON `path`, NOT `value`. The 0.8 post_tool_call payload
    //     member IS named `value` (§5.1.2.4), so testing for a `value` member
    //     misroutes a legitimate whole-member replacement into the retired
    //     ACS path grammar (AH-CTK-168: {value:"rewritten-result"} denied as
    //     "missing a path or value member"). The ACS grammar's unique marker
    //     is `path`.
    if (transform && typeof transform === 'object'
        && Object.prototype.hasOwnProperty.call(transform, 'path')) {
      return translateAndApplyAcsTransform(request, point, transform);
    }
    return applyWholeMemberTransform(request, point, transform);
  }

  _record(point, verdict, inputIdentity, enforcedIdentity, trace, slots, decidedBy, resolvedBy, registered, foldTruncated) {
    const record = buildRecord103({
      point,
      mode: this.mode,
      verdict,
      inputIdentity,
      enforcedIdentity,
      identityProvider: this.identityProviderMode === 'jcs-sha256' ? IDENTITY_PROVIDER : this.identityProviderMode,
      timestamp: this._lastTimestamp,
      trace,
      decidedBy: decidedBy === undefined ? null : decidedBy,
      composition: { ...COMPOSITION },
      slots,
      foldTruncated,
      resolvedBy,
      interceptorsRegistered: registered === undefined ? this.bindings.length : registered,
    });
    return record;
  }

  _finish(point, verdict, request, record, decidedBy, transformed) {
    this.records.push(record);
    if (this.onRecord) {
      try { this.onRecord(record); } catch (err) { /* a record sink failure must not change the verdict */ }
    }
    return new HookResult({
      point, verdict, mode: this.mode, request, record, decidedBy, transformed,
    });
  }

  // ---- Point-specific conveniences (mirror the existing ACS session) ----

  async agentStartup(agentInit, opts) { return this.emit('agent_startup', { agent_init: agentInit }, opts); }
  async input(input, opts) { return this.emit('input', { input }, opts); }
  async preModelCall(fields, opts) { return this.emit('pre_model_call', fields, opts); }
  async postModelCall(fields, opts) { return this.emit('post_model_call', fields, opts); }
  async preToolCall(toolCall, opts) { return this.emit('pre_tool_call', { tool_call: toolCall }, opts); }
  async postToolCall(fields, opts) { return this.emit('post_tool_call', fields, opts); }
  async output(output, opts) { return this.emit('output', { output }, opts); }
  async agentShutdown(summary, opts) { return this.emit('agent_shutdown', { summary }, opts); }
}

module.exports = { AcsHostSession, HookResult, POINTS, isInterceptionPoint };
