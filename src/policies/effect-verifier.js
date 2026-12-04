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
 *
 * 1.2.0 - the digest's pre-image now carries the FULL type set and
 * `types_total`, not the bounded 64-name projection. A digest written by
 * 1.1.0 and one written by 1.2.0 are NOT comparable across the
 * boundary: the same state hashes differently under the two. The
 * version is the only thing in the record that says so.
 *
 * 1.1.0 - the type set holds digests of discriminator values, and the
 * truncation is "the 64 lexicographically smallest names".
 *
 * 1.0.0 - the original meaning.
 */
const VERIFIER_VERSION = '1.2.0';

/**
 * The outcomes a verification can produce.
 *
 * `UNCHANGED` and `CHANGED_AS_EXPECTED` are the two that mean the
 * operation behaved. `CHANGED_UNEXPECTEDLY` and
 * `EXPECTED_CHANGE_DID_NOT_HAPPEN` are the findings. `NOT_APPLICABLE`
 * is the honest answer when there was nothing to compare.
 */
const VerificationOutcome = {
  UNCHANGED: 'UNCHANGED',
  CHANGED_AS_EXPECTED: 'CHANGED_AS_EXPECTED',
  CHANGED_UNEXPECTEDLY: 'CHANGED_UNEXPECTEDLY',
  // The caller expected a change and the state did not change. This is
  // DISTINCT from CHANGED_UNEXPECTEDLY: nothing changed, so reporting
  // "changed" would contradict the delta that travels in the same
  // record. It is the freecad-mcp "wrong boolean" shape - a tool that
  // reported success and did not do the thing.
  EXPECTED_CHANGE_DID_NOT_HAPPEN: 'EXPECTED_CHANGE_DID_NOT_HAPPEN',
  NOT_APPLICABLE: 'NOT_APPLICABLE'
};

/**
 * Which outcomes are findings.
 *
 * Every outcome in `VerificationOutcome` is classified here EXPLICITLY.
 * A classification table, rather than a comparison against one
 * hard-coded outcome, because the one-outcome comparison is exactly
 * what lost an alert: when `EXPECTED_CHANGE_DID_NOT_HAPPEN` was added,
 * `isFinding` kept testing for `CHANGED_UNEXPECTEDLY` alone, and the
 * "the tool reported success and did not do the thing" case produced
 * no finding at all.
 *
 * An outcome that is NOT in this table - one this version of the module
 * does not know - is treated as a FINDING. A record whose meaning has
 * changed underneath the reader is worth looking at, and a silently
 * LOST alert is worse than an eager one.
 */
const FINDING_OUTCOMES = new Map([
  // The state did not change and nobody asked it to. The operation
  // behaved.
  [VerificationOutcome.UNCHANGED, false],
  // The state changed the way the caller wanted it to. The operation
  // behaved.
  [VerificationOutcome.CHANGED_AS_EXPECTED, false],
  // The state changed and nobody expected it to. The finding.
  [VerificationOutcome.CHANGED_UNEXPECTEDLY, true],
  // The caller expected a change and nothing changed - the tool
  // reported success and did not do the thing. The finding.
  [VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN, true],
  // Nothing was compared, so nothing was found. NOT a finding: an
  // absent observation is not an observation of a defect.
  [VerificationOutcome.NOT_APPLICABLE, false]
]);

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
  // The type set is collected WHOLE and sorted BEFORE it is truncated.
  //
  // Truncating while collecting made the surviving 64 depend on
  // iteration order: the same state presented in a different order
  // fingerprinted differently, which produced a spurious
  // CHANGED_UNEXPECTEDLY finding in a tamper-evident audit chain - the
  // worst place for a false positive. ADR-084 requires that "two
  // fingerprints of the same state must be equal, so the summary cannot
  // depend on iteration order."
  const types = new Set();
  let sampled = 0;

  for (const item of items) {
    if (sampled >= MAX_ITEMS) break;
    sampled += 1;

    types.add(describeType(item));

    magnitude += numericMagnitude(item);
  }

  // The FULL sorted type set, and the bounded projection of it.
  //
  // Both are carried because they answer different questions. The
  // projection is what the RECORD carries, so the written evidence does
  // not grow with the state. The full set is what the DIGEST is
  // computed over, because a digest computed over the projection lets
  // the truncation decide what "unchanged" means - two states whose
  // 64-name projections are identical but whose type sets differ would
  // hash the same and be reported as UNCHANGED.
  //
  // The full set is ALSO what the DELTA's type-set difference is
  // computed over, because differencing two independently truncated
  // projections is not the difference of the true sets - each side
  // would keep its own MAX_TYPES smallest names, so a type still
  // present in the after state could be dropped from the after
  // projection and reported as REMOVED.
  //
  // The two are reconciled at the point of comparison, over a SHARED
  // projection: the MAX_TYPES smallest names of the union.
  const allTypes = Array.from(types).sort();
  const summary = {
    count: items.length,
    magnitude: round(magnitude),
    // Sorted, THEN truncated - so the cap is deterministic.
    types: allTypes.slice(0, MAX_TYPES),
    // The full set's size, and whether the projection dropped anything.
    // A reader of the record can tell "the type set is bounded" from
    // "the type set changed".
    types_total: allTypes.length,
    types_truncated: allTypes.length > MAX_TYPES
  };

  summary.digest = digestOf(summary, allTypes);
  return summary;
}

/**
 * The type names present in `a` and not in `b`.
 *
 * Both sides are projected onto the SAME set - the MAX_TYPES smallest
 * names of the union - so the result is a real difference rather than
 * an artefact of two different truncations.
 */
function diffTypes(a, b) {
  const union = Array.from(new Set([...a, ...b])).sort().slice(0, MAX_TYPES);
  const inB = new Set(b);
  return union.filter(t => a.includes(t) && !inB.has(t));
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
 *
 * A DISCRIMINATOR's value is never stored. It is replaced by a digest
 * of that value.
 *
 * This matters more than it looks. The discriminator is a field whose
 * VALUE names the type - `kind: 'solid'`, `type: 'shell'` - and those
 * are domain type names, not content. But nothing enforced that: a
 * domain that uses `type` for user-controlled data (a document type, a
 * record type) would have put that value into the audit trail, into
 * the digest pre-image, and - via the chain record - into the evidence.
 *
 * A digest preserves the discrimination - two different type names
 * still give two different digests, so a solid and a shell still
 * fingerprint differently - while making the fingerprint content-free
 * BY CONSTRUCTION rather than by luck.
 */
function describeType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value !== 'object') return typeof value;

  for (const field of TYPE_DISCRIMINATORS) {
    const candidate = value[field];
    if (typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 64) {
      return `t:${digestValue(candidate)}`;
    }
  }

  if (value.constructor && value.constructor.name && value.constructor.name !== 'Object') {
    return `c:${value.constructor.name}`;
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
  // The keys are SORTED before the cap is applied, for the same reason
  // the type set is: Object.keys order for string keys is insertion
  // order, so slicing it directly made the magnitude depend on the
  // order the object was built in.
  const keys = Object.keys(value).sort().slice(0, MAX_TYPES);
  for (const key of keys) {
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
 * A digest over a single discriminator VALUE.
 *
 * This is separate from digestOf() because that one hashes the
 * summary's comparable fields (count, magnitude, types). Hashing a
 * discriminator through it would hash the same empty shape every time,
 * so every type name would produce the same digest and the type set
 * would stop discriminating at all - a solid and a shell would
 * fingerprint identically.
 *
 * The namespace prefix keeps it distinct from the summary digest.
 */
function digestValue(value) {
  return crypto.createHash('sha256')
    .update(`discriminator:${value}`)
    .digest('hex');
}

/**
 * A digest over a fingerprint's comparable fields.
 *
 * The pre-image carries the FULL sorted type set, not the bounded
 * projection.
 *
 * This is load-bearing, not a detail. If the digest were computed over
 * the projection, the projection would decide what "unchanged" means: two
 * states whose 64-name projections are identical but whose type sets
 * differ - one holding 100 distinct types, the other 64 - would hash
 * identically, and `verifyEffect` would report UNCHANGED for a state
 * whose type set measurably changed. The truncation would be the
 * detector, and a bounded projection silently stands in for the thing it
 * projects.
 *
 * `types_total` is in the pre-image as well. It is REDUNDANT with the
 * full set - the count of distinct types is determined by the set - and
 * the mutation test says so: removing it from the pre-image changes no
 * digest and fails no test. It is kept anyway, for two reasons that are
 * about the record rather than about collision-resistance.
 *
 * First, it is the field a reader checks by eye. A pre-image that
 * carries `types_total` says what it is over without arithmetic.
 *
 * Second, and more importantly, it is the field the RECORD's meaning
 * rests on: `types_truncated` is derived from it, and the record's
 * claim "this type set was bounded" is only meaningful if the count
 * that bounds it is part of what is hashed. A future reader comparing
 * a `types_total` in one record against a digest computed from another
 * is comparing like with like because the count is in the pre-image.
 *
 * The load-bearing field is the full set. `types_total` on its own
 * would NOT have fixed the defect: a mutation that keeps `types_total`
 * in the pre-image but restores the projection still collides, and the
 * covering test catches it.
 *
 * The digest is still a fixed-size hash, so the RECORD stays bounded:
 * `allTypes` is the full set, but it never reaches the record - only the
 * digest of it does.
 *
 * @param {Object} summary - The fingerprint summary.
 * @param {string[]} [allTypes] - The full sorted type set.
 * @returns {string} The SHA-256 hex digest.
 */
function digestOf(summary, allTypes) {
  const canonical = JSON.stringify({
    count: summary.count,
    magnitude: summary.magnitude,
    types: allTypes || summary.types,
    types_total: summary.types_total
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

  // Nothing to compare. The behaviour is right - nothing is claimed -
  // but it must be an OUTCOME rather than an omission, so a reader of
  // the chain can tell "no observation was made" from "the state did
  // not change".
  if (before === undefined || after === undefined) {
    return {
      verifier_version: VERIFIER_VERSION,
      outcome: VerificationOutcome.NOT_APPLICABLE,
      direction: ChangeDirection.UNKNOWN,
      before: null,
      after: null,
      delta: {
        count: 0,
        magnitude: 0,
        types_added: [],
        types_removed: []
      },
      toolId: toolId || null,
      agentId: agentId || null,
      diagnostic_only: true
    };
  }

  const beforeFp = fingerprint(before);
  const afterFp = fingerprint(after);

  const unchanged = beforeFp.digest === afterFp.digest;

  let outcome;
  let direction;

  if (unchanged && typeof expected !== 'function') {
    outcome = VerificationOutcome.UNCHANGED;
    direction = ChangeDirection.NONE;
  } else if (typeof expected === 'function') {
    let matched = false;
    try {
      matched = Boolean(expected(beforeFp, afterFp));
    } catch (err) {
      // A caller's expectation that throws must not break the
      // verification, and must not be reported as "the change was
      // expected".
      matched = false;
    }
    if (unchanged) {
      // The caller expected a change and nothing changed. That is the
      // freecad-mcp "wrong boolean" shape: the tool reported success
      // and did not do the thing. It must be a finding, not an
      // UNCHANGED - which is indistinguishable from a correctly
      // idempotent call.
      //
      // The outcome says "the expected change did not happen", NOT
      // "changed unexpectedly". Nothing changed, and the delta that
      // travels in the same record says so; reporting "changed" would
      // contradict it.
      outcome = matched
        ? VerificationOutcome.UNCHANGED
        : VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN;
      direction = matched ? ChangeDirection.NONE : ChangeDirection.UNEXPECTED;
    } else {
      outcome = matched
        ? VerificationOutcome.CHANGED_AS_EXPECTED
        : VerificationOutcome.CHANGED_UNEXPECTEDLY;
      direction = matched ? ChangeDirection.EXPECTED : ChangeDirection.UNEXPECTED;
    }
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
      // The set difference is computed over a SHARED projection: the
      // MAX_TYPES lexicographically smallest names of the UNION of the
      // two type sets.
      //
      // Differencing two INDEPENDENTLY truncated projections is not the
      // difference of the true sets. Each side kept its own 64 smallest
      // names, so a type still present in the after state could be
      // dropped from the after projection and reported as REMOVED -
      // and the record asserted a removal that did not happen.
      //
      // A chain that asserts a false removal is stronger evidence of a
      // falsehood, not less, and the delta now travels in the record.
      //
      // The union is truncated, so both sides are comparable, and
      // `types_truncated` says so rather than letting the truncation
      // masquerade as a difference.
      types_added: diffTypes(afterFp.types, beforeFp.types),
      types_removed: diffTypes(beforeFp.types, afterFp.types)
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
 *
 * The classification lives in `FINDING_OUTCOMES`, where every outcome
 * is listed EXPLICITLY. Comparing against one hard-coded outcome is
 * what lost this alert the first time: the
 * `EXPECTED_CHANGE_DID_NOT_HAPPEN` outcome was added, the outcome
 * changed, and the predicate kept answering "not a finding" for the
 * one case that most needed an alert.
 *
 * An outcome this module does not know is treated as a FINDING. A
 * silently lost alert is worse than an eager one.
 *
 * @param {Object} [verification] - A verification record.
 * @returns {boolean} Whether the verification is a finding.
 */
function isFinding(verification) {
  if (!verification) return false;
  // A record with no outcome at all carries no finding: there is
  // nothing to classify, and "nothing was observed" is not an
  // observation of a defect.
  if (!verification.outcome) return false;
  const classified = FINDING_OUTCOMES.get(verification.outcome);
  if (classified === undefined) {
    // An outcome this version of the module does not know. Treat it as
    // a finding rather than losing the alert.
    return true;
  }
  return classified;
}

module.exports = {
  MAX_ITEMS,
  MAX_TYPES,
  VERIFIER_VERSION,
  VerificationOutcome,
  ChangeDirection,
  FINDING_OUTCOMES,
  fingerprint,
  verifyEffect,
  isFinding
};
