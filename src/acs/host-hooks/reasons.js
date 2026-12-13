// src/acs/host-hooks/reasons.js
// The 0.8 reserved reason sets, and the prefix rules that govern them.
//
// AGENT-HOOKS-0.8 §11 (Reserved reasons):
//   A host MUST use the following `reason` values, and only these, when it
//   synthesizes a `deny` verdict per §6.3, §5.2, §7.5, §9, or §10.3.
//
//   Removed relative to earlier drafts:
//     host_error:approval_resolver_missing
//       (a liftable deny with no resolver is simply enforced as a deny, §9)
//     host_error:approval_action_mismatch
//       (renamed to host_error:approval_identity_mismatch)
//
// AGENT-HOOKS-0.8 §11.1 (Reserved warnings):
//   host_warning:control_failed — the one warning reason a host may
//   synthesize, on the allow it substitutes under on_error: continue (§6.3.1).
//
// PREFIX RULES (the two that a catch block can break):
//   §11    "An interceptor MUST NOT emit a `reason` beginning with
//           `host_error:`."
//   §11.1  "An interceptor MUST NOT emit a warning `reason` beginning with
//           `host_warning:`; a host that receives one treats the verdict as
//           `host_error:verdict_invalid` (§5)."
//
// ⇒⇒⇒ THE CLASS THIS MODULE EXISTS TO STOP: an interceptor that emits a
// host_error:* reason looks like a HOST-SYNTHESIZED failure, so the operator
// cannot tell a policy denial from a broken adapter. The two checks below
// are what make that impossible to do by accident.
//
// The VALUES are not hard-coded here: they are read from the VENDORED 0.8
// schemas (docs/acs/schemas/agent-hooks-0.8/), so a schema bump is caught by
// the drift test rather than silently diverging from the pin.

'use strict';

const { readEnum } = require('./schema-enums');

/** The spec wire string this adapter speaks. */
const SPEC_VERSION_0_8 = 'agent-hooks/0.8';

/** §11 — the 13 reasons a host may synthesize. */
const HOST_ERROR_REASONS = readEnum('HostErrorReason.json');

/** §11.1 — the one warning reason a host may synthesize. */
const HOST_WARNING_REASONS = readEnum('HostWarningReason.json');

const HOST_ERROR_SET = new Set(HOST_ERROR_REASONS);
const HOST_WARNING_SET = new Set(HOST_WARNING_REASONS);

const HOST_ERROR_PREFIX = 'host_error:';
const HOST_WARNING_PREFIX = 'host_warning:';

/**
 * Is this a reason the HOST may synthesize?
 * @param {string} reason
 * @returns {boolean}
 */
function isHostErrorReason(reason) {
  return typeof reason === 'string' && HOST_ERROR_SET.has(reason);
}

/**
 * Is this a warning reason the HOST may synthesize?
 * @param {string} reason
 * @returns {boolean}
 */
function isHostWarningReason(reason) {
  return typeof reason === 'string' && HOST_WARNING_SET.has(reason);
}

/**
 * §11 / §11.1 — may an INTERCEPTOR emit this reason?
 *
 * An interceptor must not emit a `host_error:`-prefixed reason, and must not
 * emit a `host_warning:`-prefixed warning reason. A host that receives one
 * treats the verdict as `host_error:verdict_invalid` (§5).
 *
 * @param {string} reason - the interceptor-supplied reason
 * @returns {boolean} true when the interceptor may emit it
 */
function mayInterceptorEmit(reason) {
  if (typeof reason !== 'string') return false;
  if (reason.startsWith(HOST_ERROR_PREFIX)) return false;
  return true;
}

/**
 * §11.1 — may an interceptor emit this WARNING reason?
 * @param {string} reason
 * @returns {boolean}
 */
function mayInterceptorEmitWarning(reason) {
  if (typeof reason !== 'string') return false;
  if (reason.startsWith(HOST_WARNING_PREFIX)) return false;
  return true;
}

/**
 * §4.5 — the fail-safe meaning of an UNKNOWN value.
 *
 * "Where a member's value set is listed by this specification (a mode, a
 *  profile, a capability, a reason code, a role), a receiver MUST accept a
 *  string outside the list without rejecting the document, and MUST give it
 *  the fail-safe meaning in the table below. A value that controls what the
 *  host does never falls back to a more permissive behaviour."
 *
 * An unknown REASON is descriptive: it is ignored or displayed verbatim; it
 * has no control effect. (The table's §11 row is about a reason the READER
 * does not know — a record consumer — not about the host's own synthesis.)
 *
 * @param {string} reason
 * @returns {boolean} true when the reason is outside the reserved sets
 */
function isUnknownReason(reason) {
  if (typeof reason !== 'string') return false;
  return !HOST_ERROR_SET.has(reason) && !HOST_WARNING_SET.has(reason);
}

/**
 * §11 — build a HOST-SYNTHESIZED deny.
 *
 * The host may synthesize a deny only with one of the 13 §11 reasons.
 * Anything else is a programming error in the host, not a runtime
 * condition, so it throws rather than inventing a reason: an invented
 * `host_error:` value would be indistinguishable from a real one to every
 * downstream reader.
 *
 * @param {string} reason - one of HOST_ERROR_REASONS
 * @param {string} [message] - human-readable, no sensitive values (§19)
 * @returns {{decision:'deny', reason:string, message:string}}
 * @throws {Error} when the reason is not registered
 */
function hostDeny(reason, message) {
  if (!HOST_ERROR_SET.has(reason)) {
    throw new Error(
      `hostDeny: ${JSON.stringify(reason)} is not a registered §11 host reason. ` +
      'The host may synthesize a deny only with one of the 13 host_error:* values.',
    );
  }
  return {
    decision: 'deny',
    reason,
    message: message || `host denied: ${reason}`,
  };
}

/**
 * §6.3.1 — the substituted ALLOW for `on_error: continue`.
 *
 * The slot's verdict is an allow carrying exactly one warning,
 * `host_warning:control_failed`, whose message names the binding and the
 * host_error reason that would have denied. The substituted allow carries
 * NO reason of its own — §10.3 wants the entry's `reason` absent and the
 * cause in `substituted_for`, so a reader that treats a host_error:* reason
 * as a deny is not misled.
 *
 * NOTE: our declared posture is `on_error: deny`, so this is not used on
 * the default path. It exists so a binding that declares `continue` gets
 * the spec shape rather than an improvised one.
 *
 * @param {string} bindingName
 * @param {string} hostErrorReason - the §11 reason the deny would have carried
 * @returns {Object} an allow verdict with the control_failed warning
 */
function hostWarnAllow(bindingName, hostErrorReason) {
  if (!HOST_ERROR_SET.has(hostErrorReason)) {
    throw new Error(
      `hostWarnAllow: ${JSON.stringify(hostErrorReason)} is not a registered §11 host reason.`,
    );
  }
  return {
    decision: 'allow',
    warnings: [{
      reason: 'host_warning:control_failed',
      message: `control "${bindingName}" failed (${hostErrorReason}); continued past it (§6.3.1)`,
    }],
  };
}

/**
 * The interceptor→host reason boundary.
 *
 * The ACS engine is an INTERCEPTOR under Agent Hooks 0.8, and its
 * `runtime_error:*` reasons are its own vocabulary. Renaming them to
 * `host_error:*` at the source would make the interceptor emit reserved
 * reasons, which §11 forbids and wire.js rejects. Instead the HOST
 * translates at the boundary, and only for failures:
 *
 *   runtime_error:policy_invocation_failed  -> host_error:interceptor_failed
 *   runtime_error:policy_output_invalid     -> host_error:verdict_invalid
 *   runtime_error:transform_invalid         -> host_error:verdict_invalid
 *        (the engine's transform failures are verdict-shape failures;
 *         host_error:transform_invalid is reserved for a validated
 *         whole-member replacement that cannot be applied, §5.1.2.4)
 *   any other runtime_error:*               -> host_error:interceptor_failed
 *
 * A POLICY reason (no reserved prefix) is the interceptor's own decision
 * and is preserved verbatim — it is not a failure and the host must not
 * rewrite it.
 *
 * A reason that arrives already carrying `host_error:` from the engine
 * side is NEVER adopted: it becomes `host_error:verdict_invalid`. That is
 * the confusion §11 exists to prevent, and trusting it would let a buggy
 * interceptor impersonate the host.
 *
 * @param {*} reason - the engine-supplied reason
 * @returns {string} the reason the host surfaces
 */
function translateEngineReason(reason) {
  if (typeof reason !== 'string' || reason.length === 0) return 'host_error:interceptor_failed';
  if (reason.startsWith(HOST_ERROR_PREFIX)) return 'host_error:verdict_invalid';
  if (reason.startsWith(HOST_WARNING_PREFIX)) return 'host_error:verdict_invalid';
  if (reason.startsWith('runtime_error:')) {
    if (reason === 'runtime_error:policy_output_invalid'
        || reason === 'runtime_error:transform_invalid'
        || reason === 'runtime_error:transform_target_forbidden') {
      return 'host_error:verdict_invalid';
    }
    return 'host_error:interceptor_failed';
  }
  return reason;
}

module.exports = {
  SPEC_VERSION_0_8,
  HOST_ERROR_REASONS,
  HOST_WARNING_REASONS,
  HOST_ERROR_SET,
  HOST_WARNING_SET,
  HOST_ERROR_PREFIX,
  HOST_WARNING_PREFIX,
  isHostErrorReason,
  isHostWarningReason,
  mayInterceptorEmit,
  mayInterceptorEmitWarning,
  isUnknownReason,
  hostDeny,
  hostWarnAllow,
  translateEngineReason,
};
