// src/acs/host-hooks/wire.js
// The Agent Hooks 0.8 wire contract: request construction (§4), response
// validation (§5), and the §4.5 open-member / fail-safe rules.
//
// §4.1 — every HooksRequest carries `spec: "agent-hooks/0.8"`,
// `interception_point` and a `timestamp`, plus the per-point conditional
// fields. The per-point request schemas are the vendored 0.8 schemas, and
// the host VALIDATES the envelope before dispatching any emission: an
// invalid envelope is a §6.3 `host_error:context_invalid` deny — no
// interceptor runs, no identity is computed (§10.2).
//
// §5.1 — a verdict that is not an object, whose decision is absent/invalid,
// whose reason starts with `host_error:`, whose warnings are not an array,
// whose warning reason starts with `host_warning:`, or whose evidence/
// result_labels are ill-typed MUST be treated as
// {decision:"deny", reason:"host_error:verdict_invalid"}.
//
// §4.5 — objects and value sets are OPEN. Unknown members are ignored.
// Unknown VALUES take the fail-safe meaning in the table: `on_error` ->
// deny, `mode` -> enforce, on_disagreement/on_transform_conflict -> deny.
// The three variant-selecting members (decision, outcome,
// interception_point) are CLOSED sets.
//
// ⇒⇒⇒ STRICTNESS SPLIT. This module is TOLERANT about unknown members and
// unknown descriptive values (per §4.5) and STRICT about everything that
// controls behaviour: decision, outcome, interception_point, and the engine's
// own output shape. AWARE's engine output is validated strictly by
// normalize.js before it reaches here; this module never loosens that.

'use strict';

const { validate } = require('../validator');
const { readEnum } = require('./schema-enums');
const { canonicalize } = require('./identity');
const { mayInterceptorEmit, mayInterceptorEmitWarning } = require('./reasons');
const { SPEC_VERSION_0_8 } = require('./reasons');

/** §5.3 — the evidence size cap, in bytes of canonical JSON. */
const MAX_EVIDENCE_BYTES = 10240;

/** The per-point request schema files, vendored under agent-hooks-0.8/. */
const REQUEST_SCHEMAS = Object.freeze({
  agent_startup: 'AgentStartupRequest.json',
  input: 'InputRequest.json',
  pre_model_call: 'PreModelCallRequest.json',
  post_model_call: 'PostModelCallRequest.json',
  pre_tool_call: 'PreToolCallRequest.json',
  post_tool_call: 'PostToolCallRequest.json',
  output: 'OutputRequest.json',
  agent_shutdown: 'AgentShutdownRequest.json',
});

/** The per-point response schema files. */
const RESPONSE_SCHEMAS = Object.freeze({
  agent_startup: 'AgentStartupHookResponse.json',
  input: 'InputHookResponse.json',
  pre_model_call: 'PreModelHookResponse.json',
  post_model_call: 'PostModelHookResponse.json',
  pre_tool_call: 'PreToolHookResponse.json',
  post_tool_call: 'PostToolHookResponse.json',
  output: 'OutputHookResponse.json',
  agent_shutdown: 'AgentShutdownHookResponse.json',
});

/** §3 — the closed interception-point set. */
const INTERCEPTION_POINTS = Object.freeze(Object.keys(REQUEST_SCHEMAS));

/** §5.1.2.4 — the six points that may return a transform verdict. */
const TRANSFORM_POINTS = Object.freeze([
  'input', 'pre_model_call', 'post_model_call',
  'pre_tool_call', 'post_tool_call', 'output',
]);

/** §5.1.2.4 — the whole request member each point's transform replaces. */
const TRANSFORM_MEMBERS = Object.freeze({
  input: 'input',
  pre_model_call: 'messages',
  post_model_call: 'response',
  pre_tool_call: 'args',
  post_tool_call: 'value',
  output: 'output',
});

const SCHEMA_DIR = require('node:path').join(__dirname, '..', '..', '..', 'docs', 'acs', 'schemas', 'agent-hooks-0.8');
const _schemaCache = new Map();

function getVendoredSchema(file) {
  if (_schemaCache.has(file)) return _schemaCache.get(file);
  const fs = require('node:fs');
  const p = require('node:path').join(SCHEMA_DIR, file);
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (err) {
    throw new Error(`vendored 0.8 schema is unreadable: ${file}: ${err.message}`);
  }
  _schemaCache.set(file, parsed);
  return parsed;
}

/** §5.4 — result labels are strings. */
function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

/**
 * §4.5 fail-safe meaning for an unknown VALUE in a control member.
 *
 *   failure.on_error / binding on_error  -> deny
 *   mode                                 -> enforce
 *   on_disagreement / on_transform_conflict -> deny
 *
 * A value that controls what the host does never falls back to a more
 * permissive behaviour.
 *
 * @param {string} member - the member name
 * @param {*} value - the supplied value
 * @returns {{value: *, fellBack: boolean}}
 */
function failSafeValue(member, value) {
  switch (member) {
    case 'on_error':
      return value === 'continue' || value === 'deny'
        ? { value, fellBack: false }
        : { value: 'deny', fellBack: true };
    case 'mode':
      return value === 'enforce' || value === 'evaluate_only'
        ? { value, fellBack: false }
        : { value: 'enforce', fellBack: true };
    case 'on_disagreement':
    case 'on_transform_conflict':
      return value === 'deny' || value === 'approval'
        ? { value, fellBack: false }
        : { value: 'deny', fellBack: true };
    default:
      return { value, fellBack: false };
  }
}

/**
 * Build one HooksRequest (§4).
 *
 * @param {string} point - the interception point
 * @param {Object} fields - the per-point conditional fields (already shaped
 *   to the vendored schema by the caller)
 * @param {string} [timestamp] - RFC 3339 UTC timestamp; defaults to now
 * @returns {{ok:true, request:Object}|{ok:false, reason:string, errors:Array}}
 */
function buildRequest(point, fields, timestamp) {
  if (!Object.prototype.hasOwnProperty.call(REQUEST_SCHEMAS, point)) {
    return {
      ok: false,
      reason: 'host_error:context_invalid',
      errors: [`unknown interception point: ${point}`],
    };
  }
  const request = {
    spec: SPEC_VERSION_0_8,
    interception_point: point,
    timestamp: timestamp || new Date().toISOString(),
    ...(fields || {}),
  };
  const schema = getVendoredSchema(REQUEST_SCHEMAS[point]);
  const result = validate(request, schema);
  if (!result.valid) {
    return { ok: false, reason: 'host_error:context_invalid', errors: result.errors || [] };
  }
  return { ok: true, request };
}

/**
 * Validate an interceptor's HooksResponse (§5) for a point.
 *
 * Returns {ok:true, verdict} with the verdict normalised to the defined
 * members only (unknown members dropped per §4.5 — "ignoring is the whole
 * receiving requirement"), or {ok:false, reason:'host_error:verdict_invalid'}
 * for any of the §5.1 invalid shapes.
 *
 * @param {string} point
 * @param {*} response - the interceptor's raw response
 * @returns {{ok:boolean, verdict:Object, errors:Array}}
 */
function validateResponse(point, response) {
  const invalid = (why) => ({
    ok: false,
    verdict: { decision: 'deny', reason: 'host_error:verdict_invalid' },
    errors: [why],
  });

  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    return invalid('response is not a JSON object');
  }
  const verdict = response.verdict;
  if (!verdict || typeof verdict !== 'object' || Array.isArray(verdict)) {
    return invalid('verdict is not an object');
  }

  const decision = verdict.decision;
  if (decision !== 'allow' && decision !== 'deny' && decision !== 'transform') {
    return invalid(`decision is absent or outside the closed set: ${String(decision)}`);
  }
  if (decision === 'transform' && !TRANSFORM_POINTS.includes(point)) {
    return invalid(`transform is not permitted at ${point} (§5.2)`);
  }
  if (typeof verdict.reason === 'string' && !mayInterceptorEmit(verdict.reason)) {
    return invalid(`interceptor emitted a reserved reason: ${verdict.reason}`);
  }
  if (verdict.warnings !== undefined) {
    if (!Array.isArray(verdict.warnings)) return invalid('warnings is not an array');
    for (const w of verdict.warnings) {
      if (!w || typeof w !== 'object' || Array.isArray(w)) return invalid('warning is not an object');
      if (typeof w.reason === 'string' && !mayInterceptorEmitWarning(w.reason)) {
        return invalid(`interceptor emitted a reserved warning reason: ${w.reason}`);
      }
    }
  }
  if (verdict.evidence !== undefined
      && (verdict.evidence === null || typeof verdict.evidence !== 'object' || Array.isArray(verdict.evidence))) {
    return invalid('evidence is not an object');
  }
  // §5.3 — the evidence size cap. Measured as the UTF-8 byte length of the
  // RFC 8785 canonical JSON serialization of the EVIDENCE MEMBER alone. A
  // verdict whose evidence exceeds 10240 bytes fails §5 validation and the
  // host MUST treat the WHOLE verdict as
  // {decision:"deny", reason:"host_error:verdict_invalid"} — so this check
  // applies to a deny exactly as it does to an allow.
  if (verdict.evidence !== undefined) {
    const evidenceBytes = Buffer.byteLength(canonicalize(verdict.evidence), 'utf8');
    if (evidenceBytes > MAX_EVIDENCE_BYTES) {
      return invalid(`evidence exceeds the ${MAX_EVIDENCE_BYTES}-byte §5.3 cap (${evidenceBytes} bytes)`);
    }
  }
  if (verdict.result_labels !== undefined && !isStringArray(verdict.result_labels)) {
    return invalid('result_labels is not an array of strings');
  }
  if (decision === 'deny' && verdict.approval !== undefined
      && (verdict.approval === null || typeof verdict.approval !== 'object' || Array.isArray(verdict.approval))) {
    return invalid('approval is not an object');
  }
  if (decision === 'transform') {
    const member = TRANSFORM_MEMBERS[point];
    const t = verdict.transform;
    if (!t || typeof t !== 'object' || Array.isArray(t)
        || !Object.prototype.hasOwnProperty.call(t, member)) {
      return invalid(`transform is missing the ${member} payload`);
    }
  }

  // Schema validation of the whole envelope (strict shapes win over
  // tolerance where the schema is closed).
  const schema = getVendoredSchema(RESPONSE_SCHEMAS[point]);
  const result = validate(response, schema);
  if (!result.valid) {
    return invalid(`response does not validate: ${(result.errors || []).join('; ')}`);
  }

  // Drop unknown members (§4.5): keep only the defined verdict members.
  const cleaned = { decision };
  for (const k of ['reason', 'message', 'warnings', 'evidence', 'result_labels', 'approval', 'transform']) {
    if (verdict[k] !== undefined) cleaned[k] = verdict[k];
  }
  return { ok: true, verdict: cleaned, errors: [] };
}

/** §3 — is this a defined interception point? */
function isInterceptionPoint(point) {
  return INTERCEPTION_POINTS.includes(point);
}

module.exports = {
  REQUEST_SCHEMAS,
  RESPONSE_SCHEMAS,
  SCHEMA_DIR,
  getVendoredSchema,
  INTERCEPTION_POINTS,
  TRANSFORM_POINTS,
  TRANSFORM_MEMBERS,
  buildRequest,
  validateResponse,
  failSafeValue,
  isInterceptionPoint,
  readEnum,
};
