/**
 * Effect verification — the "did it actually work?" check for a tool call.
 *
 * ADR-084 (Proposed). See docs/adr/ADR-084-aware-effect-verification.md.
 *
 * THE PROBLEM
 *
 * AWARE answers "was this action permitted?" and records whether the call
 * SUCCEEDED. It does not answer "did the action have the effect that was
 * intended?" A tool that returns success while leaving the system in the
 * wrong state produces a clean audit record of a wrong outcome.
 *
 * This is the defect described in neka-nat/freecad-mcp issue #142, and it
 * is not specific to CAD:
 *
 *   "A wrong boolean rarely announces itself. It leaves a valid, single
 *    solid with a plausible volume, so the model reports success and the
 *    mistake is found much later, after further edits have been built on
 *    top of it."
 *
 * The pattern adopted from it is four-part, and every part matters:
 *
 *   1. FINGERPRINT BEFORE. Capture a bounded, structural summary of the
 *      target state before the call.
 *   2. RE-CHECK AFTER. Capture it again afterwards.
 *   3. REPORT THE DIFFERENCE. Not "did it change" but "what changed, and
 *      in which direction".
 *   4. NEVER FAIL THE CALL ON THE CHECK ALONE. The verification is
 *      DIAGNOSTIC. It produces evidence; it does not gate. A check that
 *      could block a legitimate operation would eventually be disabled,
 *      and then it would protect nothing.
 *
 * WHAT THIS IS NOT
 *
 * This is not target-side enforcement and it is not independent
 * execution verification. Both are ROADMAP in the capability register
 * (1.7.3, 1.7.4), and this module does not change that. It reads state
 * the caller already has access to; it does not ask the target to
 * attest, and it does not confirm anything with a third party.
 *
 * It is the part of execution assurance that CAN be built honestly
 * today: a local, first-party, non-blocking comparison of before and
 * after, whose output is evidence in the decision chain.
 *
 * THE FINGERPRINT
 *
 * A fingerprint is a bounded structural summary of some state, not a
 * copy of it. It must be:
 *
 *   - BOUNDED. A fingerprint of an unbounded document is a denial of
 *     service waiting to happen.
 *   - STRUCTURAL. It summarises shape and magnitude, not content, so it
 *     does not become a data-exfiltration channel through the audit log.
 *   - COMPARABLE. Two fingerprints of the same state must be equal, so
 *     the summary cannot depend on iteration order or wall-clock time.
 *
 * The default fingerprint is deliberately generic: a count, a total
 * magnitude and a sorted set of type names. A domain-specific
 * fingerprint (shapes and volumes, for CAD) is supplied by the caller.
 *
 * @module policies/effect-verifier
 * @license Apache-2.0
 */

'use strict';

const crypto = require('crypto');

// ============================================================================
// Constants
// ============================================================================

/**
 * The maximum number of items a fingerprint summarises. A fingerprint
 * over a larger collection reports the count and stops; it does not
 * grow without bound.
 */
const MAX_ITEMS = 512;

/**
 * The maximum number of type names a fingerprint's summary holds.
 */
const MAX_TYPES = 64;

/**
 * The version of this module, recorded in every verification it
 * produces. A verifier that changes its meaning must change its
 * version, or old evidence becomes unreadable.
 */
const VERIFIER_VERSION = '1.0.0';

/**
 * The outcomes a verification can produce.
 *
 * The outcome is the VERDICT ON THE EFFECT - "was the effect as
 * intended" - and it is driven by the caller's expectation whenever one
 * is supplied:
 *
 *   - `CHANGED_AS_EXPECTED` - the expectation was met.
 *   - `CHANGED_UNEXPECTEDLY` - the expectation was not met. THIS is the
 *     finding. It covers BOTH "it changed something nobody expected" and
 *     "it was supposed to change something and changed nothing": the
 *     expectation is what distinguishes them, so it is consulted even
 *     when the state did not change.
 *   - `UNCHANGED` - no expectation was supplied and nothing changed.
 *     There is nothing to find.
 *   - `NOT_APPLICABLE` - there was nothing to compare, so nothing is
 *     claimed. This is an explicit, greppable fact in the chain rather
 *     than an absence of a record.
 *
 * Note that the outcome is NOT a statement about whether the bytes moved.
 * Whether anything moved is carried by the `delta` and by the two
 * fingerprints, which are equal exactly when the state did not change.
 * So an outcome of `CHANGED_UNEXPECTEDLY` with an all-zero delta means
 * "nothing moved, and that was not what was intended" - a real and
 * important finding, and the exact shape this verifier exists to catch.
 */
const VerificationOutcome = {
  UNCHANGED: 'UNCHANGED',
  CHANGED_AS_EXPECTED: 'CHANGED_AS_EXPECTED',
  CHANGED_UNEXPECTEDLY: 'CHANGED_UNEXPECTEDLY',
  NOT_APPLICABLE: 'NOT_APPLICABLE'
};

/**
 * The direction a change moved in, relative to what the caller expected.
 */
const ChangeDirection = {
  NONE: 'none',
  EXPECTED: 'expected',
  UNEXPECTED: 'unexpected',
  UNKNOWN: 'unknown'
};

// ============================================================================
// Fingerprinting
// ============================================================================

/**
 * A generic, structural fingerprint of an arbitrary state.
 *
 * The summary is deliberately shallow:
 *
 *   - `count`      how many items the state holds
 *   - `magnitude`  the sum of any numeric magnitudes found
 *   - `types`      the sorted, de-duplicated set of type names
 *   - `digest`     a SHA-256 over the above, so two fingerprints can be
 *                  compared without comparing the underlying state
 *
 * It does NOT contain the content. A fingerprint goes into an audit
 * record, and an audit record is written to disk and exported; if the
 * fingerprint carried the content, the audit trail would become a copy
 * of the data the policy engine was protecting.
 *
 * @param {*} state - The state to summarise.
 * @returns {Object} A bounded, comparable summary.
 */
function fingerprint(state) {
  const items = Array.isArray(state) ? state : (state === null || state === undefined ? [] : [state]);

  let magnitude = 0;
  const types = new Set();
  let sampled = 0;

  for (const item of items) {
    if (sampled >= MAX_ITEMS) break;
    sampled += 1;

    const type = describeType(item);
    if (types.size < MAX_TYPES) types.add(type);

    magnitude += numericMagnitude(item);
  }

  const summary = {
    count: items.length,
    magnitude: round(magnitude),
    types: Array.from(types).sort()
  };

  summary.digest = digestOf(summary);
  return summary;
}

/**
 * The fields that discriminate an object's TYPE.
 *
 * A domain object usually carries a field whose value names its type -
 * `kind`, `type`, `shapeType`, `objectType`. Reading the VALUE of such
 * a field is what makes the fingerprint discriminate a solid from a
 * shell.
 *
 * It is the value, not the field name, that goes into the fingerprint,
 * so this does not become a channel for content into the audit trail.
 */
const TYPE_DISCRIMINATORS = ['kind', 'type', 'shapeType', 'objectType'];

/**
 * The type name of a value, for the fingerprint's type set.
 *
 * The constructor name alone is not enough: every plain object is
 * "Object", so a state holding a solid and a shell would fingerprint
 * identically to one holding two solids - and the difference between
 * them is exactly what the type set exists to catch.
 */
function describeType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value !== 'object') return typeof value;

  for (const field of TYPE_DISCRIMINATORS) {
    const candidate = value[field];
    if (typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 64) {
      return candidate;
    }
  }

  if (value.constructor && value.constructor.name && value.constructor.name !== 'Object') {
    return value.constructor.name;
  }
  return 'object';
}

/**
 * The numeric magnitude of a value, summed into the fingerprint.
 *
 * Deliberately shallow: it reads the obvious numeric fields of a plain
 * object and recurses a bounded number of levels. It is a magnitude, not
 * a measurement — enough to notice that something grew.
 */
function numericMagnitude(value, depth = 0) {
  if (depth > 4) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'object' || value === null) return 0;

  if (Array.isArray(value)) {
    let total = 0;
    const limit = Math.min(value.length, MAX_ITEMS);
    for (let i = 0; i < limit; i += 1) {
      total += numericMagnitude(value[i], depth + 1);
    }
    return total;
  }

  let total = 0;
  for (const key of Object.keys(value).slice(0, MAX_TYPES)) {
    const child = value[key];
    if (typeof child === 'number' && Number.isFinite(child)) {
      total += child;
    } else if (typeof child === 'object' && child !== null) {
      total += numericMagnitude(child, depth + 1);
    }
  }
  return total;
}

/**
 * A digest over a fingerprint's comparable fields.
 */
function digestOf(summary) {
  const canonical = JSON.stringify({
    count: summary.count,
    magnitude: summary.magnitude,
    types: summary.types
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Round a magnitude so that float noise does not register as a change.
 *
 * Without this, a fingerprint of the same state could differ between
 * two reads because of floating-point representation, and every
 * verification would report a spurious change.
 */
function round(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1e6) / 1e6;
}

// ============================================================================
// The verification
// ============================================================================

/**
 * Verify that a tool call had the effect it was expected to have.
 *
 * The caller supplies:
 *
 *   - `before`      the state before the call
 *   - `after`       the state after the call
 *   - `expected`    what the caller expected to change (optional)
 *
 * `expected` may be a function, which receives the two fingerprints and
 * returns whether the change was the expected one. It may be absent, in
 * which case any change is reported as UNEXPECTED — because a change
 * that nobody expected is exactly the finding, and calling it
 * "unknown" would hide it.
 *
 * The expectation is consulted WHENEVER IT IS SUPPLIED, including when
 * the state did not change. That is the whole point: a tool that was
 * authorised to change something, reported success, and changed nothing
 * is the defect this verifier exists to catch, and the expectation is
 * the only thing that distinguishes it from a correctly idempotent
 * call. `UNCHANGED` is therefore only ever reported when NO expectation
 * was supplied.
 *
 * If `before` or `after` is absent there is nothing to compare, and the
 * result is `NOT_APPLICABLE` — an explicit statement that no comparison
 * was made, rather than a comparison that was silently faked.
 *
 * The result is DIAGNOSTIC. It never blocks and it never fails the call.
 *
 * @param {Object} options
 * @param {*} options.before - The state before the call.
 * @param {*} options.after - The state after the call.
 * @param {Function} [options.expected] - (beforeFp, afterFp) => boolean.
 * @param {string} [options.toolId] - The tool, for the evidence record.
 * @param {string} [options.agentId] - The agent, for the evidence record.
 * @returns {Object} The verification evidence.
 */
function verifyEffect(options) {
  const { before, after, expected, toolId, agentId } = options || {};

  // Nothing to compare. A missing baseline or a missing observation is
  // NOT an empty state - it is the absence of the thing the comparison
  // is made against. Reporting a comparison we cannot make is a false
  // statement about the effect, so the honest answer is NOT_APPLICABLE.
  //
  // This is why the absent case is checked BEFORE fingerprinting: an
  // absent state and an empty one fingerprint identically (count 0,
  // magnitude 0, no types), so once they are fingerprinted the
  // difference is gone.
  const hasBaseline = before !== undefined && before !== null;
  const hasObservation = after !== undefined && after !== null;

  if (!hasBaseline || !hasObservation) {
    const absentFp = fingerprint(undefined);
    return {
      verifier_version: VERIFIER_VERSION,
      outcome: VerificationOutcome.NOT_APPLICABLE,
      // UNKNOWN, not NONE: nothing moved is not what was measured here -
      // nothing could be measured.
      direction: ChangeDirection.UNKNOWN,
      before: absentFp,
      after: absentFp,
      delta: {
        count: 0,
        magnitude: 0,
        types_added: [],
        types_removed: []
      },
      toolId: toolId || null,
      agentId: agentId || null,
      diagnostic_only: true,
      // Why the comparison could not be made, so a reader does not have to
      // infer it from the absence of a difference.
      not_applicable_reason: !hasBaseline
        ? 'no baseline to compare against'
        : 'no observation to compare with'
    };
  }

  const beforeFp = fingerprint(before);
  const afterFp = fingerprint(after);

  const unchanged = beforeFp.digest === afterFp.digest;

  let outcome;
  let direction;

  if (typeof expected === 'function') {
    // The expectation is consulted FIRST, whether or not the state
    // changed.
    //
    // The state not changing is NOT by itself the answer. A tool that was
    // authorised to change something, reported success, and changed
    // nothing is the defect this verifier exists to catch - and the
    // expectation is the only thing that distinguishes it from a
    // correctly idempotent call. Short-circuiting to UNCHANGED before
    // consulting `expected` made a no-op call with an unmet expectation
    // indistinguishable from a no-op call nobody expected anything of,
    // which is exactly the "wrong boolean" shape the freecad-mcp issue
    // describes.
    //
    // For an unchanged state the two fingerprints are equal, so "I
    // expected the count to grow" is expressible and correctly returns
    // false.
    let matched = false;
    try {
      matched = Boolean(expected(beforeFp, afterFp));
    } catch (err) {
      // A caller's expectation that throws must not break the
      // verification, and must not be reported as "the change was
      // expected".
      matched = false;
    }
    if (matched) {
      outcome = VerificationOutcome.CHANGED_AS_EXPECTED;
      direction = ChangeDirection.EXPECTED;
    } else if (unchanged) {
      // The expectation was supplied, it was not met, and nothing moved.
      // That is a finding, not a quiet UNCHANGED: the caller asked for a
      // change that did not happen.
      outcome = VerificationOutcome.CHANGED_UNEXPECTEDLY;
      direction = ChangeDirection.UNEXPECTED;
    } else {
      outcome = VerificationOutcome.CHANGED_UNEXPECTEDLY;
      direction = ChangeDirection.UNEXPECTED;
    }
  } else if (unchanged) {
    // No expectation was supplied and nothing changed. There is nothing
    // to find: the state is what it was.
    outcome = VerificationOutcome.UNCHANGED;
    direction = ChangeDirection.NONE;
  } else {
    // No expectation was supplied. The change is real and unexplained.
    outcome = VerificationOutcome.CHANGED_UNEXPECTEDLY;
    direction = ChangeDirection.UNEXPECTED;
  }

  return {
    verifier_version: VERIFIER_VERSION,
    outcome,
    direction,
    before: beforeFp,
    after: afterFp,
    // The difference, in terms a reader can act on.
    delta: {
      count: afterFp.count - beforeFp.count,
      magnitude: round(afterFp.magnitude - beforeFp.magnitude),
      types_added: afterFp.types.filter(t => !beforeFp.types.includes(t)),
      types_removed: beforeFp.types.filter(t => !afterFp.types.includes(t))
    },
    toolId: toolId || null,
    agentId: agentId || null,
    // The audit record's outcome.success records that the CALL
    // succeeded. This records whether the EFFECT was as intended. They
    // are different facts and both are needed.
    diagnostic_only: true
  };
}

/**
 * Whether a verification found something worth looking at.
 *
 * A caller that wants to alert on this should use this predicate, not
 * compare the outcome string directly, so that a future outcome does
 * not silently stop being alerted on.
 */
function isFinding(verification) {
  if (!verification) return false;
  return verification.outcome === VerificationOutcome.CHANGED_UNEXPECTEDLY;
}

module.exports = {
  MAX_ITEMS,
  MAX_TYPES,
  VERIFIER_VERSION,
  VerificationOutcome,
  ChangeDirection,
  fingerprint,
  verifyEffect,
  isFinding
};
