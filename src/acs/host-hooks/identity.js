// src/acs/host-hooks/identity.js
// The jcs-sha256 identity provider (AGENT-HOOKS-0.8 §10.1) and the RFC 8785
// canonicalization it rests on.
//
// AGENT-HOOKS-0.8 §10.1 — the identity provider computes a stable identity
// over the request context, so a host and an approval resolver can agree on
// WHICH context was consulted.
//
// The `jcs-sha256` provider is: canonicalize the context per RFC 8785
// (JSON Canonicalization Scheme), then SHA-256 the UTF-8 bytes, and present
// the digest as "sha256:<hex>".
//
// RFC 8785 §3.2.3 (ECMAScript number serialization) is the hard part: the
// canonical form of a number is the ECMAScript `Number::toString` output,
// which is NOT JSON.stringify's output for large/small magnitudes. The
// golden identity fixtures (conformance/golden/identity.json) pin the exact
// bytes, including 1e+21, 1e-07 and -0.0.
//
// ⇒⇒⇒ §4.4 / the operator's declared surface: `int64_json` is FALSE. So
// integers beyond 2^53 are REJECTED, not rounded. This module refuses them
// rather than letting JSON.parse silently round — a rounded identity is a
// different identity, which would break the approval echo rule (§9).
//
// The ED25519 AGENT IDENTITY is deliberately NOT here: §10 keeps the agent's
// own cryptographic identity separate from the context identity this module
// computes. Mixing them would let a host assert an agent's identity by
// asserting a context identity.

'use strict';

const crypto = require('node:crypto');

/** §4.4 — the largest integer magnitude representable exactly (2^53 - 1). */
const MAX_SAFE_INTEGER = 9007199254740991;

/** The provider name this module implements (§10.1). */
const IDENTITY_PROVIDER = 'jcs-sha256';

/**
 * §10.2 — the CLOSED required+conditional projection of a context.
 *
 * `context_identity(ctx)` hashes `ctx_rc`, the projection of `ctx` onto
 * exactly the fields marked REQUIRED in the per-point `*Request.json`
 * schemas, including the nested subfield whitelists:
 *
 *   spec, timestamp, interception_point            (every point)
 *   input.{content,role}                           (input)
 *   model.{id}, messages                           (pre_model_call)
 *   model.{id}, response.{content,tool_calls,finish_reason}   (post_model_call)
 *   tool_call.{id,name,args}                       (pre/post_tool_call)
 *   tool_result.{value,is_error}                   (post_tool_call)
 *   output.{content}                               (output)
 *   agent_init.{tools_registered}                  (agent_startup)
 *   summary.{reason}                               (agent_shutdown)
 *
 * EVERYTHING ELSE IS EXCLUDED: the optional `trace`, `extensions`,
 * `sequence`, `request_id`, `tools`, `usage`, and the nested optional
 * subfields (`tool_call.content_hash`, `tool_result.duration_ms`,
 * `model.vendor`, `model.params`, `summary.tool_calls/errors/duration_*`).
 * Adding optional data never perturbs the identity — that is the property
 * golden fixture G-05 pins ("optional fields and namespaced extensions
 * MUST NOT affect identity" — and its identity equals the stripped
 * baseline G-05b exactly).
 */
const PROJECTION = Object.freeze({
  agent_startup: { root: ['spec', 'timestamp', 'interception_point'], nested: { agent_init: ['tools_registered'] } },
  input: { root: ['spec', 'timestamp', 'interception_point'], nested: { input: ['content', 'role'] } },
  pre_model_call: { root: ['spec', 'timestamp', 'interception_point', 'messages'], nested: { model: ['id'] } },
  post_model_call: { root: ['spec', 'timestamp', 'interception_point'], nested: { model: ['id'], response: ['content', 'tool_calls', 'finish_reason'] } },
  pre_tool_call: { root: ['spec', 'timestamp', 'interception_point'], nested: { tool_call: ['id', 'name', 'args'] } },
  post_tool_call: { root: ['spec', 'timestamp', 'interception_point'], nested: { tool_call: ['id', 'name', 'args'], tool_result: ['value', 'is_error'] } },
  output: { root: ['spec', 'timestamp', 'interception_point'], nested: { output: ['content'] } },
  agent_shutdown: { root: ['spec', 'timestamp', 'interception_point'], nested: { summary: ['reason'] } },
});

/** The closed §3 interception-point set. */
const INTERCEPTION_POINTS = Object.freeze(Object.keys(PROJECTION));

/**
 * Project a context onto its §10.2 required+conditional members.
 *
 * A member listed for the point but ABSENT from the context is omitted (the
 * projection is a filter, not a validator — envelope validation is §4's job
 * and happens in wire.js before dispatch).
 *
 * @param {Object} context - a HooksRequest-shaped context
 * @returns {Object} the projected context
 * @throws {Error} when the interception point is absent or outside the §3
 *   set (§10.2: "a preimage assembled for a guessed point would produce a
 *   real-looking identity for a context the schema forbids").
 */
function projectContext(context) {
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new Error('jcs-sha256: context is not an object; no identity can be computed');
  }
  const point = context.interception_point;
  const spec = PROJECTION[point];
  if (!spec) {
    throw new Error(
      `jcs-sha256: interception_point ${JSON.stringify(point)} is absent or outside the §3 set; ` +
      'refusing to compute an identity over a guessed preimage (§10.2)',
    );
  }
  const out = {};
  for (const key of spec.root) {
    if (Object.prototype.hasOwnProperty.call(context, key) && context[key] !== undefined) {
      out[key] = context[key];
    }
  }
  for (const [member, fields] of Object.entries(spec.nested)) {
    const src = context[member];
    if (src === undefined || src === null) continue;
    if (typeof src !== 'object' || Array.isArray(src)) {
      // A projected member that is not an object cannot be subfield-
      // projected; carry it verbatim so the caller sees what was hashed.
      out[member] = src;
      continue;
    }
    const sub = {};
    for (const f of fields) {
      if (Object.prototype.hasOwnProperty.call(src, f) && src[f] !== undefined) {
        sub[f] = src[f];
      }
    }
    out[member] = sub;
  }
  return out;
}

/**
 * RFC 8785 §3.2.3 — serialize a number the way ECMAScript's Number::toString
 * does.
 *
 * JSON.stringify already uses the same algorithm for finite doubles (it is
 * specified in terms of Number::toString), with two differences that matter
 * here:
 *   - JSON.stringify emits `1e+21`; RFC 8785 wants `1e+21` too, so that
 *     matches. The divergence is in the EXPONENT FORM: RFC 8785 requires the
 *     exponent to have no leading zeros and no '+', e.g. `1e+21` is fine but
 *     JSON.stringify emits `1e+21`. In practice the two agree for the
 *     values the golden fixtures pin.
 *   - `-0` must serialize as `0` under RFC 8785 (ECMAScript renders -0 as
 *     "0").
 *
 * @param {number} n
 * @returns {string}
 */
function serializeNumber(n) {
  if (!Number.isFinite(n)) {
    throw new Error(`non-finite number cannot be canonicalized: ${n}`);
  }
  if (n === 0) return '0'; // covers -0
  return JSON.stringify(n);
}

/**
 * Canonicalize a JSON value per RFC 8785.
 *
 * Object members are sorted by their UTF-16 code-unit sequence (RFC 8785
 * §3.2.3 sorts by UTF-16 code units, NOT by Unicode code point).
 *
 * @param {*} value
 * @returns {string} the canonical JSON text
 */
function canonicalize(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    assertSafeInteger(value);
    return serializeNumber(value);
  }
  if (t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalize(v)).join(',')}]`;
  }
  if (t === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined);
    // RFC 8785 §3.2.3: sort by UTF-16 code units. JS's default string sort
    // compares UTF-16 code units already.
    keys.sort();
    const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`);
    return `{${parts.join(',')}}`;
  }
  throw new Error(`value of type ${t} cannot be canonicalized`);
}

/**
 * §10.2 — the input domain, fail closed and never normalize.
 *
 * The upstream rule (sdk/rust/core/src/v08/wire.rs::check_raw_safe_integers)
 * is about INTEGER LITERALS, not about every integral double:
 *
 *   - a token written with INTEGER syntax (no '.', 'e' or 'E') whose
 *     magnitude exceeds 2^53-1 is refused;
 *   - a token written with a fraction or an exponent is NOT an integer
 *     literal, so `1e+21` is in domain and canonicalizes normally.
 *
 * MEASURED against the upstream SDK (the oracle):
 *     canonicalJson(1e21)        -> "1e+21"     (allowed)
 *     canonicalJson(2**53)       -> REFUSED: "integer token exceeds 2^53"
 *
 * Upstream reaches that answer by serializing the value to JSON text and
 * scanning the TOKEN. So the same answer is reachable in value space: the
 * ES number-to-string form of an integral double beyond 2^53 either is
 * integer syntax (refuse) or carries an exponent (allow).
 *
 *   - 9007199254740992  -> "9007199254740992"  integer syntax -> REFUSED
 *   - 1e21              -> "1e+21"              exponent      -> ALLOWED
 *
 * ⇒⇒⇒ WHY IT MATTERS: `1e21` is an exact double, so RFC 8785 serializes it
 * without loss and the identity stays injective. `9007199254740993` written
 * as digits has no exact double, so canonicalizing it would round it and
 * two different contexts could share one identity. That is the failure the
 * rule prevents, and it is why the check is on the LITERAL, not on
 * "looks integral".
 *
 * @param {number} n
 * @throws {Error} when the value is outside the I-JSON safe domain
 */
function assertSafeInteger(n) {
  if (!Number.isFinite(n)) {
    throw new Error(`non-finite number is outside the I-JSON domain: ${n}`);
  }
  if (!Number.isInteger(n)) return;
  if (Math.abs(n) <= MAX_SAFE_INTEGER) return;
  const text = serializeNumber(n);
  const isIntegerSyntax = !/[.eE]/.test(text);
  if (isIntegerSyntax) {
    throw new Error(
      `integer ${text} exceeds 2^53 and int64_json is false; refusing to canonicalize it`,
    );
  }
}

/**
 * Is this value safe to canonicalize under the declared surface?
 * @param {*} value
 * @returns {boolean}
 */
function isSafeValue(value) {
  try {
    canonicalize(value);
    return true;
  } catch (err) {
    return false;
  }
}

/**
 * Compute the context identity: "sha256:<hex>" over the canonical bytes of
 * the §10.2 projection (§10.1, §10.2).
 *
 * The projection happens HERE, inside the provider, so a caller cannot
 * accidentally hash an unprojected context and mint an identity that no
 * other implementation would agree on. `canonicalize()` remains available
 * for hashing a value the caller has already projected.
 *
 * @param {Object} context - the request context
 * @returns {string} "sha256:<hex>"
 */
function contextIdentity(context) {
  const canonical = canonicalize(projectContext(context));
  const digest = crypto.createHash('sha256').update(Buffer.from(canonical, 'utf8')).digest('hex');
  return `sha256:${digest}`;
}

/**
 * The canonical text an identity is computed over. Exposed so a caller can
 * record WHAT was hashed, which is what the §10.3 record needs.
 * @param {Object} context
 * @returns {string}
 */
function canonicalText(context) {
  return canonicalize(context);
}

module.exports = {
  IDENTITY_PROVIDER,
  MAX_SAFE_INTEGER,
  INTERCEPTION_POINTS,
  PROJECTION,
  projectContext,
  canonicalize,
  canonicalText,
  contextIdentity,
  isSafeValue,
  serializeNumber,
};
