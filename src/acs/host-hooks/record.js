// src/acs/host-hooks/record.js
// The §10.3 InterceptionRecord and its embedding into AWARE's hash chain.
//
// §10.3 — a host MUST produce one payload-free InterceptionRecord per
// emission. The record carries the PAYLOAD-FREE PROJECTION of the combined
// verdict, not the verdict verbatim:
//   - decision, reason, result_labels, warning reasons kept as-is
//   - message / warnings[].message truncated to 256 UTF-8 bytes (with …)
//   - approval presence kept, members stripped (empty object)
//   - the transform member and every replacement payload DROPPED
//   - evidence kept with its defined members
//   - unknown members of verdict/warnings/evidence are NOT carried
//
// "A host MUST NOT persist the unprojected verdict in place of the record."
//
// ⇒⇒⇒ HASH CHAIN. The record is written into AWARE's existing decision
// chain (src/audit/decision-logger.js) so the trail is tamper-evident
// without a new integrity primitive, and verifyChain() still passes. The
// Ed25519 AGENT identity is a separate concern (§10) and is NOT the context
// identity computed here (§10.1) — conflating them would let a host assert
// an agent's identity by asserting a context identity. The existing chain
// record carries the receipt; the receipt IS the §10.3 record.

'use strict';

const { truncateBytes, MAX_MESSAGE_BYTES } = require('../receipt');
const { validate } = require('../validator');
const { getVendoredSchema } = require('./wire');

/**
 * Truncate to 256 UTF-8 bytes on a character boundary, appending … when
 * truncated (§10.3). Uses receipt.truncateBytes for the byte cut, then adds
 * the ellipsis the spec requires.
 */
function truncateMessage(text) {
  if (typeof text !== 'string') return undefined;
  const cut = truncateBytes(text, MAX_MESSAGE_BYTES);
  return cut === text ? text : `${cut}…`;
}

/**
 * Project a verdict into the §10.3 payload-free projection.
 *
 * Unknown members are dropped. The transform member is dropped entirely
 * (its replacement payload must never reach the record, §14). approval is
 * presence-only.
 *
 * @param {Object} verdict - the combined verdict
 * @returns {Object} the projection
 */
function projectVerdict103(verdict) {
  const out = { decision: verdict.decision };
  if (typeof verdict.reason === 'string') out.reason = verdict.reason;
  const msg = truncateMessage(verdict.message);
  if (msg !== undefined) out.message = msg;
  if (Array.isArray(verdict.warnings)) {
    out.warnings = verdict.warnings.map((w) => {
      const proj = {};
      if (typeof w.reason === 'string') proj.reason = w.reason;
      const wm = truncateMessage(w.message);
      if (wm !== undefined) proj.message = wm;
      return proj;
    });
  }
  if (verdict.evidence && typeof verdict.evidence === 'object') {
    // evidence is kept with its defined members only (§10.3), bounded by the
    // §5.3 size cap. Unknown evidence members are not carried.
    const ev = {};
    if (typeof verdict.evidence.artefact === 'string') ev.artefact = verdict.evidence.artefact;
    if (verdict.evidence.verification_pointers
        && typeof verdict.evidence.verification_pointers === 'object') {
      ev.verification_pointers = verdict.evidence.verification_pointers;
    }
    out.evidence = ev;
  }
  if (Array.isArray(verdict.result_labels)) {
    out.result_labels = verdict.result_labels.filter((l) => typeof l === 'string');
  }
  if (verdict.approval && typeof verdict.approval === 'object') {
    out.approval = {};
  }
  // NOTE: verdict.transform is deliberately NOT copied. The decision is
  // retained; the replacement payload is dropped (§10.3, §14).
  return out;
}

/**
 * Build one VerdictSlot (§10.3).
 *
 * @param {Object} slot - {index, verdict, name?, substitutedFor?}
 * @returns {Object}
 */
function buildSlot103(slot) {
  const out = { index: slot.index, decision: slot.verdict.decision };
  if (typeof slot.verdict.reason === 'string' && !slot.substitutedFor) {
    out.reason = slot.verdict.reason;
  }
  if (typeof slot.name === 'string' && slot.name.length > 0) out.name = slot.name;
  if (slot.substitutedFor) out.substituted_for = slot.substitutedFor;
  return out;
}

/**
 * Build the §10.3 InterceptionRecord for one emission.
 *
 * @param {Object} input
 * @param {string} input.point
 * @param {string} input.mode - enforce | evaluate_only
 * @param {Object} input.verdict - the combined verdict
 * @param {string|null} input.inputIdentity - provider output before dispatch,
 *   or null iff the provider is null or the emission was rejected pre-dispatch
 * @param {string|null} input.enforcedIdentity - provider output after the fold
 * @param {string|null} input.identityProvider - 'jcs-sha256' | null
 * @param {string} [input.timestamp] - the context's timestamp, if it had one
 * @param {Object} [input.trace] - {trace_id?, span_id?} echoed from the context
 * @param {number|null} input.decidedBy
 * @param {Object} input.composition - {profile, on_approval?} resolved knobs
 * @param {Array} [input.slots] - per-interceptor slots
 * @param {boolean} [input.foldTruncated]
 * @param {string} [input.resolvedBy] - 'approval' | 'rejection'
 * @param {number} input.interceptorsRegistered
 * @returns {Object} the record (payload-free JSON data only)
 */
function buildRecord103(input) {
  const record = {
    interception_point: input.point,
    mode: input.mode,
    verdict: projectVerdict103(input.verdict),
    input_identity: input.inputIdentity === undefined ? null : input.inputIdentity,
    enforced_identity: input.enforcedIdentity === undefined ? null : input.enforcedIdentity,
    identity_provider: input.identityProvider === undefined ? null : input.identityProvider,
    decided_by: input.decidedBy === undefined ? null : input.decidedBy,
    composition: input.composition,
    interceptors_registered: input.interceptorsRegistered,
  };
  if (typeof input.timestamp === 'string') record.timestamp = input.timestamp;
  if (input.trace && (input.trace.trace_id || input.trace.span_id)) {
    const t = {};
    if (input.trace.trace_id) t.trace_id = input.trace.trace_id;
    if (input.trace.span_id) t.span_id = input.trace.span_id;
    record.trace = t;
  }
  // verdicts: REQUIRED in multi-verdict profiles and whenever a slot was
  // substituted; otherwise OPTIONAL in sequential/first_deny (§10.3). We
  // always include them when we have slots — a record with more information
  // is conformant, and an auditor needs them to count continuations.
  if (Array.isArray(input.slots) && input.slots.length > 0) {
    record.verdicts = input.slots.map(buildSlot103);
  }
  if (input.foldTruncated !== undefined) record.fold_truncated = Boolean(input.foldTruncated);
  if (input.resolvedBy) record.resolved_by = input.resolvedBy;

  // Materialise through the JSON data model: a record can never carry a
  // function, Date, class instance or undefined (§10.3 payload-free).
  return JSON.parse(JSON.stringify(record));
}

/**
 * Validate a record against the vendored 0.8 InterceptionRecord schema.
 *
 * The record schema `$ref`s the absolute InterceptionPoint URL; the loader
 * resolves it against the vendored directory, never the network.
 */
function validateRecord103(record) {
  return validate(record, getVendoredSchema('InterceptionRecord.json'), undefined, '$', {
    loader: (file) => getVendoredSchema(file),
  });
}

module.exports = {
  truncateMessage,
  projectVerdict103,
  buildSlot103,
  buildRecord103,
  validateRecord103,
};
