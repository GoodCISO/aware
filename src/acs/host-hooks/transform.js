// src/acs/host-hooks/transform.js
// Whole-member replacement transforms (AGENT-HOOKS-0.8 §5.1.2.4).
//
// §5.1.2.4 — a Transform Verdict replaces ONE complete request member:
//
//   input           -> { input:    <Input> }       (content, role)
//   pre_model_call  -> { messages: <Message[]> }   (whole array)
//   post_model_call -> { response: <Response> }    (content, tool_calls,
//                                                  finish_reason)
//   pre_tool_call   -> { args:     <object> }      (tool_call.args)
//   post_tool_call  -> { value:    <any JSON> }    (tool_result.value)
//   output          -> { output:   <Output> }      (content)
//
//   "A host MUST replace the entire indicated member atomically. It MUST NOT
//    merge objects, append messages, interpret paths, or treat omitted
//    nested properties as instructions to preserve existing values. ...
//    A member the replacement omits is removed: the host MUST NOT restore
//    it from the original, known or unknown."
//
//   "Before applying a transform, the host MUST construct a candidate
//    request using the complete replacement and validate that candidate
//    against the strict request shape for its interception_point. The host
//    MUST commit the candidate only after validation succeeds; it MUST
//    leave the original request unchanged if validation fails. A response
//    that passes its response schema but whose replacement makes the
//    candidate request invalid fails with host_error:transform_invalid."
//
// ⇒⇒⇒ THE ACS TRANSLATION. The ACS engine (an interceptor under 0.8) still
// emits the ACS `{path, value}` body rooted at `$target`, applied to the
// policy target. §5.1.2.4's legacy note is explicit: "No automatic
// path-to-whole-value conversion is defined." So the HOST does the
// translation deliberately, at this one boundary:
//
//   1. Resolve the ACS transform against the current member value
//      (existing src/acs/transform.js) to obtain the candidate member.
//   2. Build a candidate request with that member replaced WHOLESALE.
//   3. Validate the candidate against the strict §4 request schema.
//   4. Commit only on success; on failure deny with
//      host_error:transform_invalid and leave the original untouched.
//
// The ACS path grammar is never exposed on the 0.8 wire: a path/root
// failure becomes host_error:transform_invalid, not a runtime_error.

'use strict';

const { validate } = require('../validator');
const { resolveTransform } = require('../transform');
const { getVendoredSchema, REQUEST_SCHEMAS, TRANSFORM_MEMBERS } = require('./wire');
const { hostDeny } = require('./reasons');

/**
 * The request member a point's transform replaces, and where that member
 * sits in the request (`nested` under a parent, or top-level).
 *
 * pre_tool_call's `args` payload replaces `tool_call.args` — a member UNDER
 * `tool_call`. post_tool_call's `value` replaces `tool_result.value`.
 */
const MEMBER_LOCATION = Object.freeze({
  input: { parent: null, member: 'input' },
  pre_model_call: { parent: null, member: 'messages' },
  post_model_call: { parent: null, member: 'response' },
  pre_tool_call: { parent: 'tool_call', member: 'args' },
  post_tool_call: { parent: 'tool_result', member: 'value' },
  output: { parent: null, member: 'output' },
});

/**
 * Read the current value of the member a transform would replace.
 *
 * @param {Object} request - a validated HooksRequest
 * @param {string} point
 * @returns {*} the current member value (undefined if absent)
 */
function currentMemberValue(request, point) {
  const loc = MEMBER_LOCATION[point];
  if (!loc) return undefined;
  if (loc.parent === null) return request[loc.member];
  const parent = request[loc.parent];
  return parent && typeof parent === 'object' ? parent[loc.member] : undefined;
}

/**
 * Deep-clone a JSON value. Requests are JSON data by construction (§4.3).
 */
function cloneJson(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

/**
 * Build the candidate request with `replacement` substituted for the whole
 * member. Pure: never mutates the original.
 *
 * @param {Object} request
 * @param {string} point
 * @param {*} replacement - the complete replacement member value
 * @returns {Object} the candidate request
 */
function buildCandidate(request, point, replacement) {
  const loc = MEMBER_LOCATION[point];
  const candidate = cloneJson(request);
  if (loc.parent === null) {
    candidate[loc.member] = replacement;
    return candidate;
  }
  if (!candidate[loc.parent] || typeof candidate[loc.parent] !== 'object') {
    candidate[loc.parent] = {};
  }
  candidate[loc.parent][loc.member] = replacement;
  return candidate;
}

/**
 * Apply a 0.8 whole-member transform: validate the candidate, then commit.
 *
 * @param {Object} request - the original (validated) HooksRequest
 * @param {string} point
 * @param {Object} transform - the §5.1.2.4 payload, e.g. {args:{...}}
 * @returns {{ok:true, request:Object}|{ok:false, verdict:Object, errors:Array}}
 *   On failure the verdict is host_error:transform_invalid and the original
 *   request is untouched (this function never mutates its input).
 */
function applyWholeMemberTransform(request, point, transform) {
  const loc = MEMBER_LOCATION[point];
  const fail = (why) => ({
    ok: false,
    verdict: hostDeny('host_error:transform_invalid', why),
    errors: [why],
  });
  if (!loc) return fail(`no transform member is defined for ${point}`);
  const payloadMember = TRANSFORM_MEMBERS[point];
  if (!transform || typeof transform !== 'object' || Array.isArray(transform)
      || !Object.prototype.hasOwnProperty.call(transform, payloadMember)) {
    return fail(`transform payload is missing the "${payloadMember}" member`);
  }
  const replacement = transform[payloadMember];
  const candidate = buildCandidate(request, point, replacement);
  const schema = getVendoredSchema(REQUEST_SCHEMAS[point]);
  const result = validate(candidate, schema);
  if (!result.valid) {
    return fail(`replacement fails the strict ${point} shape: ${(result.errors || []).join('; ')}`);
  }
  return { ok: true, request: candidate };
}

/**
 * Translate an ACS `{path, value}` transform (rooted at `$target` over the
 * policy target) into a 0.8 whole-member replacement, with
 * validate-before-commit.
 *
 * This is the ONLY place the ACS path grammar is interpreted at the 0.8
 * boundary, and it is deliberate: §5.1.2.4 defines no automatic conversion,
 * so the ACS interceptor computes the new member value by applying its own
 * transform to the current member, and the host accepts or rejects the
 * whole member.
 *
 * @param {Object} request - a validated HooksRequest
 * @param {string} point
 * @param {Object} acsTransform - the ACS {path, value} body
 * @returns {{ok:true, request:Object, transform:Object}|{ok:false, verdict:Object, errors:Array}}
 *   `transform` is the 0.8 payload that was committed, for the record.
 */
function translateAndApplyAcsTransform(request, point, acsTransform) {
  const loc = MEMBER_LOCATION[point];
  const fail = (why) => ({
    ok: false,
    verdict: hostDeny('host_error:transform_invalid', why),
    errors: [why],
  });
  if (!loc) return fail(`no transform member is defined for ${point}`);
  if (!acsTransform || typeof acsTransform !== 'object' || Array.isArray(acsTransform)) {
    return fail('ACS transform body is missing or is not an object');
  }
  const current = currentMemberValue(request, point);
  // The ACS transform is resolved against the CURRENT MEMBER VALUE — for
  // pre_tool_call that is tool_call.args, which is exactly the policy
  // target the engine was given.
  const resolved = resolveTransform(acsTransform, current);
  if (!resolved.ok) {
    return fail(`ACS transform cannot be applied: ${resolved.message}`);
  }
  const applied = applyWholeMemberTransform(request, point, {
    [TRANSFORM_MEMBERS[point]]: resolved.value,
  });
  if (!applied.ok) return applied;
  return {
    ok: true,
    request: applied.request,
    transform: { [TRANSFORM_MEMBERS[point]]: resolved.value },
  };
}

module.exports = {
  MEMBER_LOCATION,
  currentMemberValue,
  buildCandidate,
  applyWholeMemberTransform,
  translateAndApplyAcsTransform,
};
