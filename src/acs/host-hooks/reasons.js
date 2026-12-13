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

const fs = require('node:fs');
const path = require('node:path');

const SCHEMA_DIR = path.join(__dirname, '..', '..', '..', 'docs', 'acs', 'schemas', 'agent-hooks-0.8');

/** The spec wire string this adapter speaks. */
const SPEC_VERSION_0_8 = 'agent-hooks/0.8';

function readEnum(file) {
  const p = path.join(SCHEMA_DIR, file);
  const raw = fs.readFileSync(p, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed.enum)) {
    throw new Error(`vendored schema ${file} has no enum; the pin is corrupt`);
  }
  return Object.freeze(parsed.enum.slice());
}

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
};
