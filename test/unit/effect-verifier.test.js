/**
 * Tests for the effect verifier.
 *
 * The verifier adopts the four-part pattern from neka-nat/freecad-mcp
 * issue #142: fingerprint before, re-check after, report the difference,
 * and NEVER fail the call on the check alone.
 *
 * The assertions that matter most are the ones about what the verifier
 * must NOT do:
 *
 *  - it must not put content into the audit trail
 *  - it must not grow without bound
 *  - it must not report a change when nothing changed
 *  - it must not report "expected" when the expectation threw
 *  - it must not block the operation
 */

const { test } = require('node:test');
const assert = require('node:assert');

const verifier = require('../../src/policies/effect-verifier');

const {
  fingerprint,
  verifyEffect,
  isFinding,
  VerificationOutcome,
  ChangeDirection,
  FINDING_OUTCOMES,
  MAX_ITEMS,
  MAX_TYPES
} = verifier;

// ---------------------------------------------------------------------------
// The fingerprint
// ---------------------------------------------------------------------------

test('fingerprint of the same state is stable', () => {
  const state = [{ kind: 'solid', volume: 12.5 }, { kind: 'solid', volume: 3.25 }];
  assert.strictEqual(fingerprint(state).digest, fingerprint(state).digest);
});

test('fingerprint does not depend on array order for the digest of its type set', () => {
  // The types set is sorted, so two states holding the same types in a
  // different order produce the same type list. The magnitude may
  // differ, so only the type set is compared here.
  const a = fingerprint([{ kind: 'x' }, { kind: 'y' }]);
  const b = fingerprint([{ kind: 'y' }, { kind: 'x' }]);
  assert.deepStrictEqual(a.types, b.types);
});

test('fingerprint carries no content', () => {
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const fp = fingerprint([{ note: secret, amount: 1 }]);
  const serialised = JSON.stringify(fp);
  assert.ok(!serialised.includes(secret), 'the fingerprint must not carry the content');
  assert.ok(!serialised.includes('note'), 'the fingerprint must not carry field names');
});

test('fingerprint carries no content from a DISCRIMINATOR field', () => {
  // The previous version of this test used `note`, a field the code
  // never reads, so it passed for the wrong reason. The discriminator
  // is the field the code DOES read - so it is the field that has to
  // be tested, and the one that used to leak.
  //
  // The discriminator's value is now replaced by a digest of that
  // value, so the fingerprint discriminates a solid from a shell
  // without carrying either name.
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const fp = fingerprint([{ type: secret, amount: 1 }]);
  const serialised = JSON.stringify(fp);
  assert.ok(!serialised.includes(secret),
    'the fingerprint must not carry a discriminator value');
  // The summary HAS a field called "types" - the property is that the
  // discriminator's VALUE does not leak, not that the word "type" is
  // absent from the JSON.
  assert.ok(!fp.types.some(t => t.includes(secret)),
    'no type entry may contain the discriminator value');
  assert.ok(fp.types.every(t => t.startsWith('t:')),
    'a discriminator type must be recorded as a digest');
});

test('a discriminator still DISCRIMINATES after it is hashed', () => {
  // The digest must preserve the discrimination the type set exists
  // for: a solid and a shell still fingerprint differently.
  const solid = fingerprint([{ kind: 'solid' }]);
  const shell = fingerprint([{ kind: 'shell' }]);
  assert.notStrictEqual(solid.digest, shell.digest,
    'two different type names must fingerprint differently');
  assert.notDeepStrictEqual(solid.types, shell.types,
    'the type set must distinguish them');
});

test('the same discriminator value fingerprints identically', () => {
  const a = fingerprint([{ kind: 'solid' }]);
  const b = fingerprint([{ kind: 'solid' }]);
  assert.strictEqual(a.digest, b.digest,
    'the digest of a discriminator value must be stable');
});

test('the type set does not depend on order ABOVE the cap', () => {
  // The previous order-independence test used two items - below every
  // cap - so it could not fail. The defect was at 65+ distinct types,
  // where truncating WHILE collecting made the surviving 64 depend on
  // iteration order.
  //
  // A false positive here is the worst kind: the same state presented
  // in a different order would report CHANGED_UNEXPECTEDLY in a
  // tamper-evident chain.
  const n = 100;
  const items = Array.from({ length: n }, (_, i) => ({ kind: `type-${i}` }));
  const forward = fingerprint(items);
  const reversed = fingerprint([...items].reverse());
  assert.deepStrictEqual(forward.types, reversed.types,
    'the type set must not depend on the order of the items');
  assert.strictEqual(forward.digest, reversed.digest,
    'the digest must not depend on the order of the items');
  assert.strictEqual(forward.types.length, MAX_TYPES,
    'the type set is still bounded');
});

test('the magnitude does not depend on key order ABOVE the cap', () => {
  // Object.keys order for string keys is INSERTION order, so slicing
  // it directly made the magnitude depend on the order the object was
  // built in. The keys are now sorted before the cap is applied.
  const n = 100;
  const obj = {};
  for (let i = 0; i < n; i += 1) obj[`key-${String(i).padStart(3, '0')}`] = i;
  const reordered = {};
  for (const k of Object.keys(obj).reverse()) reordered[k] = obj[k];

  const a = fingerprint([obj]);
  const b = fingerprint([reordered]);
  assert.strictEqual(a.magnitude, b.magnitude,
    'the magnitude must not depend on the key insertion order');
  assert.strictEqual(a.digest, b.digest,
    'the digest must not depend on the key insertion order');
});

test('fingerprint is bounded on a large collection', () => {
  const big = new Array(50000).fill({ kind: 'solid', volume: 1 });
  const fp = fingerprint(big);
  assert.strictEqual(fp.count, 50000, 'the count reports the true size');
  assert.strictEqual(fp.types.length, 1, 'the type set is bounded');
  assert.ok(fp.magnitude <= MAX_ITEMS, 'the magnitude is sampled, not summed over everything');
});

test('fingerprint of nothing is well defined', () => {
  const fp = fingerprint(null);
  assert.strictEqual(fp.count, 0);
  assert.strictEqual(fp.magnitude, 0);
  assert.deepStrictEqual(fp.types, []);
  assert.strictEqual(typeof fp.digest, 'string');
});

test('fingerprint ignores non-finite magnitudes', () => {
  const fp = fingerprint([{ amount: Number.NaN }, { amount: Infinity }, { amount: 2 }]);
  assert.ok(Number.isFinite(fp.magnitude));
});

// ---------------------------------------------------------------------------
// The verification
// ---------------------------------------------------------------------------

test('unchanged state reports UNCHANGED', () => {
  const v = verifyEffect({ before: [{ a: 1 }], after: [{ a: 1 }] });
  assert.strictEqual(v.outcome, VerificationOutcome.UNCHANGED);
  assert.strictEqual(v.direction, ChangeDirection.NONE);
  assert.strictEqual(isFinding(v), false);
});

test('an unexplained change is reported as a finding', () => {
  const v = verifyEffect({ before: [{ a: 1 }], after: [{ a: 2 }] });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.strictEqual(v.direction, ChangeDirection.UNEXPECTED);
  assert.strictEqual(isFinding(v), true);
});

test('a change the caller expected is reported as expected', () => {
  // `count` on a fingerprint is the ITEM COUNT - how many items the
  // state holds. The thing that changed here is the magnitude, which is
  // the sum of the numeric fields.
  const v = verifyEffect({
    before: [{ volume: 1 }],
    after: [{ volume: 2 }],
    expected: (beforeFp, afterFp) => afterFp.magnitude === beforeFp.magnitude + 1
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_AS_EXPECTED);
  assert.strictEqual(v.direction, ChangeDirection.EXPECTED);
  assert.strictEqual(isFinding(v), false);
});

test('a change that does not match the expectation is a finding', () => {
  const v = verifyEffect({
    before: [{ volume: 1 }],
    after: [{ volume: 99 }],
    expected: (beforeFp, afterFp) => afterFp.magnitude === beforeFp.magnitude + 1
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.strictEqual(isFinding(v), true);
});

test('the item count is the count of items, not of fields', () => {
  const fp = fingerprint([{ volume: 1 }, { volume: 2 }]);
  assert.strictEqual(fp.count, 2);
});

test('an expectation that throws is not treated as satisfied', () => {
  const v = verifyEffect({
    before: [{ count: 1 }],
    after: [{ count: 2 }],
    expected: () => { throw new Error('caller bug'); }
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.strictEqual(isFinding(v), true);
});

test('the delta reports what changed', () => {
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 10 }],
    after: [{ kind: 'solid', volume: 25 }]
  });
  assert.strictEqual(v.delta.count, 0);
  assert.strictEqual(v.delta.magnitude, 15);
  assert.deepStrictEqual(v.delta.types_added, []);
  assert.deepStrictEqual(v.delta.types_removed, []);
});

test('the delta reports a type appearing', () => {
  const v = verifyEffect({
    before: [{ kind: 'solid' }],
    after: [{ kind: 'solid' }, { kind: 'shell' }]
  });
  assert.strictEqual(v.delta.count, 1);
  // The type set holds DIGESTS of the discriminator values, not the
  // values - so a type appearing is reported as a digest appearing.
  // The digest of 'shell' is what the "before" set does NOT contain.
  const beforeTypes = fingerprint([{ kind: 'solid' }]).types;
  const shellDigest = fingerprint([{ kind: 'shell' }]).types[0];
  assert.ok(!beforeTypes.includes(shellDigest),
    'the new type must not be in the before set');
  assert.deepStrictEqual(v.delta.types_added, [shellDigest],
    'the delta must report the type that appeared');
  assert.strictEqual(v.delta.types_removed.length, 0);
  // And the NAME is not in the delta - that is the no-content property.
  assert.ok(!JSON.stringify(v.delta).includes('shell'),
    'the delta must not carry the type name');
});

// ---------------------------------------------------------------------------
// The properties that matter most
// ---------------------------------------------------------------------------

test('an unmet expectation on an UNCHANGED state is a finding', () => {
  // A tool that was authorised to change something, reported success,
  // and changed nothing is the freecad-mcp "wrong boolean" shape - the
  // exact defect this exists to catch. It must be a finding, not an
  // UNCHANGED, which is indistinguishable from a correctly idempotent
  // call.
  const r = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (b, a) => a.magnitude === b.magnitude + 1
  });
  assert.strictEqual(r.outcome, VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN,
    'an unmet expectation must be a finding even when nothing changed');
  assert.strictEqual(r.direction, ChangeDirection.UNEXPECTED);
  // AND the predicate must agree. The outcome was renamed to stop
  // contradicting the delta, but `isFinding` kept comparing against
  // `CHANGED_UNEXPECTEDLY` alone - so the alert was SILENTLY LOST for
  // the one case that most needed it. A caller that alerts on
  // `isFinding` would never hear about a tool that reported success
  // and did not do the thing.
  assert.strictEqual(isFinding(r), true,
    'the unmet-expectation outcome must still be a finding');
});

test('a MET expectation on an UNCHANGED state is not a finding', () => {
  // The counterpart: a caller whose expectation IS satisfied by an
  // unchanged state has told us that no change was correct.
  const r = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (b, a) => a.magnitude === b.magnitude
  });
  assert.strictEqual(r.outcome, VerificationOutcome.UNCHANGED);
  assert.strictEqual(r.direction, ChangeDirection.NONE);
});

test('an expectation is not consulted when there is none', () => {
  const r = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }]
  });
  assert.strictEqual(r.outcome, VerificationOutcome.UNCHANGED);
  assert.strictEqual(r.direction, ChangeDirection.NONE);
});

test('no observation is reported as NOT_APPLICABLE, not as unchanged', () => {
  // "Nothing to compare" and "nothing changed" are different facts.
  const r = verifyEffect({ before: undefined, after: undefined });
  assert.strictEqual(r.outcome, VerificationOutcome.NOT_APPLICABLE);
  assert.strictEqual(r.direction, ChangeDirection.UNKNOWN);
  assert.strictEqual(r.before, null);
  assert.strictEqual(r.after, null);
});

test('the delta does not report a removal that did not happen', () => {
  // The two sides' type sets were each truncated to MAX_TYPES on their
  // own, so they were not subsets of one another and their set
  // difference was not the difference of the true sets. A type still
  // present in the after state could be dropped from the after
  // projection and reported as REMOVED.
  //
  // A chain that asserts a removal which did not occur is stronger
  // evidence of a falsehood, not less.
  const n = 64;
  const before = Array.from({ length: n }, (_, i) => ({ kind: `kind-${String(i).padStart(2, '0')}` }));
  // The same 64, PLUS one more - so the after side has 65 distinct
  // types and its projection differs from the before side's.
  const after = [...before, { kind: 'kind-00-extra' }];

  const v = verifyEffect({ before, after });
  assert.strictEqual(v.delta.types_removed.length, 0,
    'no type may be reported as removed while it is still present');
  assert.ok(v.delta.types_added.length >= 0);
});

test('the type difference is computed over a SHARED projection', () => {
  // The mirror case: a new type that sorts late is dropped from the
  // after projection, so the real addition is not reported at all and
  // a false removal is reported in its place.
  const before = Array.from({ length: 60 }, (_, i) => ({ kind: `kind-${String(i).padStart(2, '0')}` }));
  const after = [...before, { kind: 'zzz-new' }];

  const v = verifyEffect({ before, after });
  assert.strictEqual(v.delta.types_removed.length, 0,
    'no type may be reported as removed while it is still present');
});

test('a real removal IS reported', () => {
  // The control: the fix must not suppress genuine removals.
  const v = verifyEffect({
    before: [{ kind: 'solid' }, { kind: 'shell' }],
    after: [{ kind: 'solid' }]
  });
  assert.strictEqual(v.delta.types_removed.length, 1,
    'a type that really is gone must be reported as removed');
});

test('the verifier version was bumped when its meaning changed', () => {
  // The type set now holds digests rather than names, and the
  // truncation semantics changed. A verifier that changes its meaning
  // must change its version, or old evidence becomes unreadable.
  //
  // 1.3.0 is the THIRD meaning change: the DELTA's type difference is
  // now the difference of the FULL type sets, projected onto its own
  // 64 smallest names, with the difference's true counts and
  // truncation flags beside them. Under 1.2.0 the difference was
  // computed over the 64 smallest names of the UNION of the two sets,
  // so a real addition or removal beyond that union projection was not
  // reported at all.
  //
  // The DIGEST's meaning did NOT change in 1.3.0 - it still hashes the
  // full type set and `types_total` - so digests ARE comparable across
  // the 1.2.0 / 1.3.0 boundary. The DELTA's are not: a reader
  // comparing `types_added` across the boundary is comparing two
  // different things.
  assert.strictEqual(verifier.VERIFIER_VERSION, '1.3.0',
    'the verifier version must record the change in meaning');
});

test('the verifier version is never the AMBIGUOUS 1.0.0 label', () => {
  // `1.0.0` is the one label that was in use under TWO different
  // meanings during BRANCH history. PR #38 changed what the type set
  // holds - from the type names to digests of the discriminator values
  // - but did NOT move the label, so on that branch a record written
  // before the change and a record written after it both claimed
  // `policyVersion: "1.0.0"` while carrying digests that are NOT
  // comparable. A verifier comparing them reports a change where
  // there is none, and nothing in the record says why.
  //
  // The scope is BRANCH history, not `main`: `main`'s first-parent line
  // never carried the names-only meaning (ADR-084 §7.1), so no `main`
  // record is affected. The prohibition is kept anyway, because the
  // label stays forbidden and the guard is load-bearing.
  //
  // The rule the module itself states is that a verifier which changes
  // its meaning must change its version. This test is the DURABLE
  // form of that rule: it does not pin the current version (which
  // moves), it forbids the one label that has already been ambiguous.
  // A future meaning change that reuses `1.0.0` turns this RED, which
  // is the point - the failure mode this card was filed for is silent
  // unless something forbids it.
  //
  // Unlike the literal assertion above, this survives the version
  // moving to `2.0.0` (ADR-085 D2) without needing to be edited.
  assert.notStrictEqual(verifier.VERIFIER_VERSION, '1.0.0',
    '1.0.0 was ambiguous in branch history and must never be reused');
});

// ---------------------------------------------------------------------------
// The truncation must not decide what "unchanged" means
//
// The defect: the digest was computed over the BOUNDED 64-name
// projection, while `types_total` / `types_truncated` were computed and
// then ignored by the only consumer that compares two fingerprints.
//
// Two states with the same 64-name projection but different `types_total`
// therefore produced the SAME digest, and `verifyEffect` reported
// UNCHANGED for a state whose type set measurably changed.
//
// The fixtures below are built from the digest of the discriminator
// value, because the type set holds DIGESTS rather than the names: the
// 64 names that survive the projection are the 64 smallest DIGESTS, so
// a name that sorts late by NAME may sort early by digest. The fixture
// therefore picks names by their DIGEST order, so that the projection
// of both sides is genuinely identical.
// ---------------------------------------------------------------------------

const crypto = require('node:crypto');

/**
 * The digest of a discriminator value, the way `describeType` computes
 * it. Duplicated here deliberately: the test must not reach into the
 * module's internals to build its own fixture.
 */
function discriminatorDigest(value) {
  return crypto.createHash('sha256')
    .update(`discriminator:${value}`)
    .digest('hex');
}

/**
 * A pool of names whose DIGESTS sort in a known order, so a fixture can
 * choose names that survive (or fall outside) a 64-name projection.
 */
function namesByDigestOrder(count) {
  const names = [];
  for (let i = 0; names.length < count; i += 1) {
    names.push(`kind-${String(i).padStart(5, '0')}`);
  }
  return names.sort((a, b) => {
    const da = discriminatorDigest(a);
    const db = discriminatorDigest(b);
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

/**
 * Two states with the SAME 64-name projection and the SAME item count
 * and magnitude, but a DIFFERENT `types_total`.
 *
 * `many` holds 100 items of 100 distinct types. `few` holds 100 items
 * of 64 distinct types (one of them repeated). The 64 smallest digests
 * are the same names in both, so both projections are identical.
 */
function sameProjectionDifferentTotals() {
  const ordered = namesByDigestOrder(100);
  const base = ordered.slice(0, MAX_TYPES);
  const extras = ordered.slice(MAX_TYPES);

  const many = [...base, ...extras].map(kind => ({ kind }));
  const few = [];
  for (const kind of base) few.push({ kind });
  while (few.length < many.length) few.push({ kind: base[base.length - 1] });

  return { many, few };
}

test('two states with the same projection but different types_total do NOT collide', () => {
  // THE COVERING TEST. The fixture is built so that the two states are
  // indistinguishable to the 64-name projection - same count, same
  // magnitude, same projected names - and differ ONLY in the type set
  // the projection hides.
  const { many, few } = sameProjectionDifferentTotals();
  const a = fingerprint(many);
  const b = fingerprint(few);

  // The fixture really is a collision candidate: the projection cannot
  // tell them apart. If this stops holding, the test below is no
  // longer testing what it claims to test.
  assert.deepStrictEqual(a.types, b.types,
    'the fixture must have the SAME 64-name projection on both sides');
  assert.strictEqual(a.count, b.count, 'the fixture must have the same item count');
  assert.strictEqual(a.magnitude, b.magnitude, 'the fixture must have the same magnitude');

  // And they really do differ in the field the projection hides.
  assert.strictEqual(a.types_total, 100);
  assert.strictEqual(b.types_total, MAX_TYPES);
  assert.strictEqual(a.types_truncated, true);
  assert.strictEqual(b.types_truncated, false);

  assert.notStrictEqual(a.digest, b.digest,
    'the truncation must not decide what "unchanged" means');
});

test('a type-set change hidden by the projection is NOT reported as UNCHANGED', () => {
  // The consequence of the collision, end to end. Before the fix this
  // returned UNCHANGED with an empty delta for a state whose type set
  // measurably changed.
  const { many, few } = sameProjectionDifferentTotals();
  const v = verifyEffect({ before: many, after: few });

  assert.notStrictEqual(v.outcome, VerificationOutcome.UNCHANGED,
    'a type set that shrank must not be reported as unchanged');
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
});

test('the digest is computed over the FULL type set, not the projection', () => {
  // The structural property, asserted directly rather than through the
  // collision: the digest must change when a type BEYOND the projection
  // is added, even though the projection is unchanged.
  const ordered = namesByDigestOrder(200);
  const base = ordered.slice(0, MAX_TYPES);
  const beyond = ordered[MAX_TYPES];

  const withoutBeyond = base.map(kind => ({ kind }));
  const withBeyond = [...withoutBeyond, { kind: beyond }];

  const a = fingerprint(withoutBeyond);
  const b = fingerprint(withBeyond);

  assert.strictEqual(a.types.length, MAX_TYPES);
  assert.strictEqual(b.types.length, MAX_TYPES);
  assert.deepStrictEqual(a.types, b.types,
    'the projection is unchanged - only the full set differs');
  assert.notStrictEqual(a.digest, b.digest,
    'a type beyond the projection must still change the digest');
  assert.strictEqual(a.types_total, MAX_TYPES);
  assert.strictEqual(b.types_total, MAX_TYPES + 1);
});

test('the digest still changes when the PROJECTION itself changes', () => {
  // The negative control for the fix. Putting the full set into the
  // digest must not stop the projection from discriminating: a type
  // that sorts INSIDE the projection still has to change the digest.
  const ordered = namesByDigestOrder(100);
  const base = ordered.slice(0, MAX_TYPES);
  const inside = ordered[10];

  const withoutInside = base.filter(k => k !== inside).map(kind => ({ kind }));
  const withInside = [...withoutInside, { kind: inside }];

  assert.notStrictEqual(fingerprint(withoutInside).digest, fingerprint(withInside).digest,
    'a type inside the projection must still change the digest');
});

test('two states with the same projection AND the same types_total still collide', () => {
  // The other half of the negative control: the fix must not make every
  // pair of states collide. Two states that agree on the FULL type set
  // must still hash the same, or every verification would report a
  // change.
  const { many } = sameProjectionDifferentTotals();
  const a = fingerprint(many);
  const b = fingerprint([...many].reverse());

  assert.strictEqual(a.types_total, b.types_total);
  assert.deepStrictEqual(a.types, b.types);
  assert.strictEqual(a.digest, b.digest,
    'the same state must still fingerprint identically');
});

test('the digest is computed over the FULL type set, not just types_total', () => {
  // The stricter fixture, and the one that separates the FULL SET from
  // the `types_total` COUNT.
  //
  // The previous fixture differed in `types_total` (100 vs 64), so
  // `types_total` alone in the pre-image was enough to break the
  // collision - which means it did NOT prove that the full type set
  // reaches the digest. This fixture holds the type COUNT constant and
  // varies only the types BEYOND the projection:
  //
  //   both sides: 100 items, 100 distinct types, the SAME 64 smallest
  //   digests, and the SAME types_total (100) - but the remaining 36
  //   types are different names.
  //
  // Only the full set can tell these apart. `types_total` is 100 on
  // both sides and the projection is identical on both sides, so a
  // digest computed over either of those alone collides.
  const ordered = namesByDigestOrder(200);
  const base = ordered.slice(0, MAX_TYPES);          // the shared projection
  const extrasA = ordered.slice(MAX_TYPES, 100);      // 36 extras, side A
  const extrasB = ordered.slice(100, 136);            // 36 different extras, side B

  const a = fingerprint([...base, ...extrasA].map(kind => ({ kind })));
  const b = fingerprint([...base, ...extrasB].map(kind => ({ kind })));

  // The fixture must be a collision candidate for BOTH cheap fields.
  assert.deepStrictEqual(a.types, b.types, 'the projection must be identical');
  assert.strictEqual(a.types_total, b.types_total, 'the type count must be identical');
  assert.strictEqual(a.types_truncated, b.types_truncated);
  assert.strictEqual(a.count, b.count, 'the item count must be identical');
  assert.strictEqual(a.magnitude, b.magnitude, 'the magnitude must be identical');

  assert.notStrictEqual(a.digest, b.digest,
    'only the FULL type set can tell these two states apart');
});

test('the digest carries types_total, so a changed type COUNT is detected', () => {
  // `types_total` is in the pre-image as well as the full set. This
  // asserts the field is load-bearing on its own: two states whose
  // full type sets agree in NAME but differ in COUNT cannot - but two
  // states that differ in count of DISTINCT types must.
  const three = fingerprint([{ kind: 'a' }, { kind: 'b' }, { kind: 'c' }]);
  const two = fingerprint([{ kind: 'a' }, { kind: 'b' }]);
  assert.strictEqual(three.types_total, 3);
  assert.strictEqual(two.types_total, 2);
  assert.notStrictEqual(three.digest, two.digest);
});

test('types_total counts the SAMPLED types, so it is bounded by the sample window', (t) => {
  // ADR-084 §2.2's field table used to call `types_total` "unbounded".
  // It is not: the type set is collected over the first `MAX_ITEMS`
  // items only, so the count is bounded by the SAMPLE, not by the
  // state. This test is the falsifiable control for that row.
  //
  // Two cases, both measured:
  //
  //   1000 items, 1000 distinct types  -> types_total = 512
  //   600 items, first 512 all 'common',
  //          last 88 distinct 'lateN'    -> types_total = 1
  //
  // The second case is the one that matters: the state holds 89
  // distinct types, but the count says 1 - and `types_truncated` is
  // FALSE, because the projection bound was not reached. A reader
  // taking `types_total: 1` as "the state holds one type" is wrong,
  // and the flag does not warn them.
  //
  // WHAT THIS TEST CONSTRAINS: the ADR's §2.2 row, which states the
  // sample window as the literal 512. The expectation is pinned to
  // that LITERAL - not to the imported `MAX_ITEMS` - because an
  // assertion that reads the constant it is measuring tracks whatever
  // the constant is, and pins nothing. If `MAX_ITEMS` moves, this test
  // goes RED and the ADR's row has to be re-stated to match.
  //
  // `t_ddae3fc0` (fingerprint v2) DELETES the cap. This test must not
  // obstruct that: when `MAX_ITEMS` is gone the sampled-types claim
  // this card makes no longer describes the module, so the test skips
  // and the ADR's row is the thing that has to change.
  if (MAX_ITEMS === undefined) {
    t.skip('the sample cap has been removed (fingerprint v2) - the ADR row must be re-stated');
    return;
  }

  const SAMPLE = 512;
  assert.strictEqual(MAX_ITEMS, SAMPLE,
    'the sample window the ADR states as 512 must not move without the ADR being re-stated');

  const many = Array.from({ length: 1000 }, (_, i) => ({ kind: `t${i}` }));
  assert.strictEqual(fingerprint(many).types_total, SAMPLE,
    'the count must be bounded by the sample window, not by the state');

  const late = [];
  for (let i = 0; i < SAMPLE; i += 1) late.push({ kind: 'common' });
  for (let i = 0; i < 88; i += 1) late.push({ kind: `late${i}` });

  const fp = fingerprint(late);
  assert.strictEqual(fp.types_total, 1,
    'the types beyond the sample window must not be counted');
  assert.strictEqual(fp.types_truncated, false,
    'the projection bound was not reached, so the flag stays false even ' +
    'though the sample window was');

  // The state really does hold 89 distinct types - the count is not
  // measuring the state, it is measuring the sample.
  const distinct = new Set(late.map((item) => item.kind));
  assert.strictEqual(distinct.size, 89,
    'the fixture must hold more distinct types than the count reports');
});

test('removing types_total from the pre-image changes the digest VALUE', () => {
  // The NEGATIVE CONTROL for the `digestOf` comment, which used to say
  // that removing `types_total` from the pre-image "changes no digest
  // and fails no test". The first half of that was false: the mutation
  // re-hashes every state, so a digest written under one pre-image is
  // not reproducible under the other.
  //
  // The comment now claims two separate things:
  //
  //   1. the digest VALUE changes (this test), and
  //   2. the digest's ability to tell two states apart does not.
  //
  // HALF 1 is discharged here. The pre-image is reconstructed so the
  // VALUE claim can be checked against the module's OWN digest - if the
  // pre-image ever stops carrying the count, `hash(preImage(true))`
  // stops equalling `fp.digest` and this test goes RED.
  //
  // HALF 2 is discharged by the module's own digest, NOT by comparing
  // two locally reconstructed hashes. An earlier version of this test
  // compared two reconstructions, so the module's digest was never an
  // operand: the assertion could not fail for the reason it named
  // (it stayed green even with the digest computed over the
  // PROJECTION). The assertion below therefore asks the MODULE to
  // fingerprint two states that only the FULL type set can tell apart.
  const crypto = require('node:crypto');
  const state = [{ kind: 'a' }, { kind: 'b' }];
  const fp = fingerprint(state);

  assert.ok(fp.types.length <= MAX_TYPES,
    'the fixture must hold fewer types than the projection bound, so the ' +
    'summary carries the FULL type set');

  const preImage = (withTotal) => JSON.stringify({
    count: fp.count,
    magnitude: fp.magnitude,
    types: fp.types,
    ...(withTotal ? { types_total: fp.types_total } : {})
  });
  const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

  // The reconstruction must be FAITHFUL: the module's own digest has to
  // be the hash of the pre-image WITH types_total. If the pre-image's
  // shape ever changes, this fails here rather than silently passing a
  // comparison between two reconstructions that are both wrong.
  assert.strictEqual(hash(preImage(true)), fp.digest,
    'the digest must be the hash of the pre-image that carries types_total');

  // THE CLAIM. Removing `types_total` from the pre-image changes the
  // digest's VALUE.
  assert.notStrictEqual(hash(preImage(false)), fp.digest,
    'removing types_total from the pre-image must change the digest value - ' +
    'if this ever passes, the digest is not carrying the count');

  // And the SECOND half of the comment's claim, which is the one that
  // makes the field REDUNDANT: without the count, two states with
  // different SAMPLED type sets still do not collide. The full set is
  // what discriminates, not the count.
  //
  // This asks the MODULE. The fixture is built in digest order so the
  // 64-name projection is identical on both sides while the type sets
  // beyond it differ: if the digest were computed over the projection
  // (the defect PR #41 fixed), the module would return the SAME digest
  // for both states and this assertion would fail.
  const ordered = namesByDigestOrder(136);
  const base = ordered.slice(0, MAX_TYPES);
  const extrasA = ordered.slice(MAX_TYPES, 100);
  const extrasB = ordered.slice(100, 136);

  const a = fingerprint([...base, ...extrasA].map(kind => ({ kind })));
  const b = fingerprint([...base, ...extrasB].map(kind => ({ kind })));

  // The fixture must be a collision candidate for the cheap fields, or
  // the assertion below would pass for the wrong reason.
  assert.deepStrictEqual(a.types, b.types, 'the projection must be identical');
  assert.strictEqual(a.types_total, b.types_total, 'the type count must be identical');
  assert.strictEqual(a.count, b.count, 'the item count must be identical');

  assert.notStrictEqual(a.digest, b.digest,
    'only the FULL sampled type set can tell these two states apart - ' +
    'the count does not');
});

test('the fingerprint says whether the type set was truncated', () => {
  const many = Array.from({ length: 100 }, (_, i) => ({ kind: `kind-${i}` }));
  const fp = fingerprint(many);
  assert.strictEqual(fp.types_total, 100);
  assert.strictEqual(fp.types_truncated, true);
  assert.strictEqual(fp.types.length, MAX_TYPES);

  const few = fingerprint([{ kind: 'a' }]);
  assert.strictEqual(few.types_total, 1);
  assert.strictEqual(few.types_truncated, false);
});

test('an expected change that did not happen is its own outcome', () => {
  // The enum must not contradict the delta that travels with it.
  // Nothing changed, so reporting "changed" would contradict a delta
  // that says nothing changed.
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (b, a) => a.magnitude === b.magnitude + 1
  });
  assert.strictEqual(v.outcome, VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN);
  assert.strictEqual(v.delta.count, 0);
  assert.strictEqual(v.delta.magnitude, 0);
});

test('the verification is diagnostic only', () => {
  const v = verifyEffect({ before: [], after: [{ a: 1 }] });
  assert.strictEqual(v.diagnostic_only, true,
    'the verification must never be a gate');
});

test('the verification never throws', () => {
  // Whatever the caller passes, the verifier returns evidence.
  const inputs = [undefined, null, {}, { before: undefined, after: undefined }];
  for (const input of inputs) {
    assert.doesNotThrow(() => verifyEffect(input));
  }
});

test('the verification records the verifier version', () => {
  const v = verifyEffect({ before: [], after: [] });
  assert.strictEqual(v.verifier_version, verifier.VERIFIER_VERSION);
});

test('the verification carries the tool and agent for the evidence record', () => {
  const v = verifyEffect({
    before: [], after: [], toolId: 'get_order_status', agentId: 'agent-support-01'
  });
  assert.strictEqual(v.toolId, 'get_order_status');
  assert.strictEqual(v.agentId, 'agent-support-01');
});

test('a fingerprint of a large state stays cheap', () => {
  const big = new Array(200000).fill({ kind: 'x', volume: 1 });
  const started = Date.now();
  fingerprint(big);
  const elapsed = Date.now() - started;
  assert.ok(elapsed < 2000, `fingerprinting 200k items took ${elapsed}ms`);
});

// ---------------------------------------------------------------------------
// isFinding - the predicate that decides whether an alert is raised
// ---------------------------------------------------------------------------
//
// The defect this section covers: the outcome was RENAMED to
// `EXPECTED_CHANGE_DID_NOT_HAPPEN` so it would stop contradicting the
// delta travelling in the same record, and `isFinding` was left
// comparing against `CHANGED_UNEXPECTEDLY` alone. The rename was
// correct; the predicate was not updated to match. The alert was
// silently lost.
//
// The tests below are written so that they FAIL against the defective
// predicate, and so that they FAIL against an over-correction that
// makes the predicate answer "true" for everything.

test('isFinding is true for EVERY outcome that is a finding', () => {
  // The positive side of the predicate, one case per finding outcome.
  assert.strictEqual(isFinding({ outcome: VerificationOutcome.CHANGED_UNEXPECTEDLY }), true,
    'an unexplained change is a finding');
  assert.strictEqual(isFinding({ outcome: VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN }), true,
    'an expected change that did not happen is a finding');
});

test('isFinding is false for EVERY outcome that is not a finding', () => {
  // The NEGATIVE CONTROL. The predicate must not be "widened" to
  // "always true" - a predicate that fires on a correctly idempotent
  // call and on a change the caller asked for is not an alert, it is
  // noise, and it would be switched off.
  assert.strictEqual(isFinding({ outcome: VerificationOutcome.UNCHANGED }), false,
    'an unchanged state with no expectation is not a finding');
  assert.strictEqual(isFinding({ outcome: VerificationOutcome.CHANGED_AS_EXPECTED }), false,
    'a change the caller expected is not a finding');
  assert.strictEqual(isFinding({ outcome: VerificationOutcome.NOT_APPLICABLE }), false,
    'nothing was compared, so nothing was found');
});

test('isFinding agrees with the outcome the verifier actually produced', () => {
  // The end-to-end shape: every outcome `verifyEffect` can produce is
  // classified the way the classification table says, and the two
  // never disagree. If the verifier starts producing a new outcome and
  // the table is not updated, this FAILS rather than silently losing
  // the alert.
  const cases = [
    // no expectation, nothing changed
    { before: [{ a: 1 }], after: [{ a: 1 }] },
    // no expectation, something changed
    { before: [{ a: 1 }], after: [{ a: 2 }] },
    // expectation, change happened and matched
    {
      before: [{ volume: 1 }],
      after: [{ volume: 2 }],
      expected: (b, a) => a.magnitude === b.magnitude + 1
    },
    // expectation, change happened and did NOT match
    {
      before: [{ volume: 1 }],
      after: [{ volume: 99 }],
      expected: (b, a) => a.magnitude === b.magnitude + 1
    },
    // expectation, nothing changed and the expectation was met
    {
      before: [{ volume: 1 }],
      after: [{ volume: 1 }],
      expected: (b, a) => a.magnitude === b.magnitude
    },
    // expectation, nothing changed and the expectation was NOT met
    {
      before: [{ volume: 1 }],
      after: [{ volume: 1 }],
      expected: (b, a) => a.magnitude === b.magnitude + 1
    },
    // nothing to compare
    { before: undefined, after: undefined }
  ];

  const expectedClassification = new Map([
    [VerificationOutcome.UNCHANGED, false],
    [VerificationOutcome.CHANGED_AS_EXPECTED, false],
    [VerificationOutcome.CHANGED_UNEXPECTEDLY, true],
    [VerificationOutcome.EXPECTED_CHANGE_DID_NOT_HAPPEN, true],
    [VerificationOutcome.NOT_APPLICABLE, false]
  ]);

  const seen = new Set();
  for (const options of cases) {
    const v = verifyEffect(options);
    seen.add(v.outcome);
    assert.strictEqual(isFinding(v), expectedClassification.get(v.outcome),
      `isFinding must classify ${v.outcome} the way the table does`);
  }

  // Every outcome the verifier can produce must have been exercised
  // here. If the verifier grows an outcome, this test fails until the
  // classification and this list are updated - which is the point.
  assert.deepStrictEqual([...seen].sort(), [...expectedClassification.keys()].sort(),
    'every outcome the verifier can produce must be covered here');
});

test('every outcome is EXPLICITLY classified', () => {
  // The robust shape: a classification table, not a comparison against
  // one outcome. The next outcome added must be consciously classified
  // rather than silently defaulting to "not a finding".
  for (const outcome of Object.values(VerificationOutcome)) {
    assert.ok(FINDING_OUTCOMES.has(outcome),
      `${outcome} must be explicitly classified as a finding or not`);
  }
  assert.strictEqual(FINDING_OUTCOMES.size, Object.keys(VerificationOutcome).length,
    'the classification table must cover every outcome exactly once');
});

test('an outcome this module does not know is treated as a finding', () => {
  // The backstop. If a newer producer emits an outcome this module has
  // never heard of, the alert must still fire: a silently lost alert
  // is worse than an eager one.
  assert.strictEqual(isFinding({ outcome: 'SOME_FUTURE_OUTCOME' }), true,
    'an unknown outcome must not silently lose the alert');
});

test('isFinding of nothing is false', () => {
  assert.strictEqual(isFinding(null), false);
  assert.strictEqual(isFinding(undefined), false);
  assert.strictEqual(isFinding({}), false,
    'a record with no outcome carries no finding');
});

// ---------------------------------------------------------------------------
// The delta must report WHICH type changed, not merely THAT one did
//
// The defect (card t_ce074410): the delta's type difference was computed
// over the 64 smallest names of the UNION of the two type sets. A type
// whose name sorts beyond that union projection was ABSENT from the
// projection, so it could never appear in the difference. Measured at
// the 1.2.0 head:
//
//   a real ADDITION at digest rank 201 -> types_added was EMPTY
//   a real REMOVAL at digest rank 201 -> types_removed was EMPTY
//
// The verdict (CHANGED_UNEXPECTEDLY) was right; the CONTENT of the
// delta was wrong, and the delta is what travels in the chain record.
// A forensic reader of a tamper-evident chain was told a specific
// structural fact, and it was false.
//
// The fix: the difference is computed over the FULL type sets, and the
// TRUTH is then projected for the record - with the true count and a
// truncation flag beside the names, so the projection is not silent.
//
// FIXTURE DISCIPLINE (learned the hard way on t_755cec24): the type
// set holds DIGESTS of the discriminator values, not the names. The 64
// names that survive a projection are the 64 smallest DIGESTS. A
// fixture that picks names by NAME order does not get the projection it
// thinks it gets. Every fixture below is built in DIGEST order, and
// each asserts the projection-equality it depends on INSIDE the test,
// so the test cannot silently stop testing what it claims to.
// ---------------------------------------------------------------------------

/**
 * The type name the module records for a discriminator value: `t:` plus
 * the digest. Duplicated deliberately - the test must not reach into
 * the module's internals to build its own expectation.
 */
function recordedTypeName(kind) {
  return `t:${discriminatorDigest(kind)}`;
}

/**
 * A base state of `count` distinct types, chosen by DIGEST order, plus
 * the type at digest rank `rank`.
 *
 * The base is the `count` SMALLEST digests, so the base is exactly
 * what the 64-name projection keeps - and the extra type at a higher
 * rank is exactly what it drops.
 *
 * `count` must be MAX_TYPES for the "beyond" type to be outside the
 * projection. With fewer base types the projection is not yet full,
 * so the extra type still fits inside it and the fixture does not
 * exercise the defect. The tests assert that property inside
 * themselves rather than trusting the count.
 */
function baseAndBeyond(count, rank, poolSize = 300) {
  const ordered = namesByDigestOrder(poolSize);
  const base = ordered.slice(0, count);
  const beyond = ordered[rank];
  return { base, beyond, ordered };
}

test('a real ADDITION beyond the projection IS reported', () => {
  // THE COVERING TEST for the addition half of the defect.
  //
  // The extra type sits at digest rank 201 - far outside the 64-name
  // projection of the union - so under the shared-union projection it
  // could not appear in the difference at all.
  const { base, beyond } = baseAndBeyond(MAX_TYPES, 200);
  const before = base.map(kind => ({ kind }));
  const after = [...before, { kind: beyond }];

  // The fixture must really be outside the projection, or the test is
  // not testing what it claims to.
  const projected = fingerprint(after).types;
  assert.strictEqual(projected.length, MAX_TYPES,
    'the after side\'s projection must be full');
  assert.ok(!projected.includes(recordedTypeName(beyond)),
    'the added type must be OUTSIDE the projection - otherwise this fixture is not the defect');

  const v = verifyEffect({ before, after });

  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.ok(v.delta.types_added.includes(recordedTypeName(beyond)),
    'a real addition beyond the projection MUST be reported');
  assert.strictEqual(v.delta.types_removed.length, 0,
    'no type may be reported as removed while it is still present');
  assert.strictEqual(v.delta.types_added_count, 1,
    'the true count of the difference must be 1');
});

test('a real REMOVAL beyond the projection IS reported', () => {
  // The mirror half of the covering test. Under the shared-union
  // projection the removed type was outside the projection, so the
  // removal was reported as NOTHING - and the delta said "a type
  // changed" without saying which, or said nothing at all.
  const { base, beyond } = baseAndBeyond(MAX_TYPES, 200);
  const before = [...base, beyond].map(kind => ({ kind }));
  const after = base.map(kind => ({ kind }));

  const projected = fingerprint(before).types;
  assert.ok(!projected.includes(recordedTypeName(beyond)),
    'the removed type must be OUTSIDE the projection - otherwise this fixture is not the defect');

  const v = verifyEffect({ before, after });

  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.ok(v.delta.types_removed.includes(recordedTypeName(beyond)),
    'a real removal beyond the projection MUST be reported');
  assert.strictEqual(v.delta.types_added.length, 0,
    'no type may be reported as added that was always present');
  assert.strictEqual(v.delta.types_removed_count, 1,
    'the true count of the difference must be 1');
});

test('the difference is computed over the FULL type sets, not a projection', () => {
  // The STRUCTURAL property, asserted directly rather than through one
  // fixture: the difference must be the difference of the true sets.
  //
  // Sweeping the extra type across a range of digest ranks and
  // asserting the difference at EVERY rank is what distinguishes this
  // from a test that passes by luck at one rank. Measured at the 1.2.0
  // head, the addition was missed at every rank from 64 upward.
  const { ordered } = baseAndBeyond(60, 200);
  const base = ordered.slice(0, MAX_TYPES).map(kind => ({ kind }));

  for (let rank = MAX_TYPES; rank < 140; rank += 1) {
    const beyond = ordered[rank];
    const after = [...base, { kind: beyond }];

    const v = verifyEffect({ before: base, after });
    assert.ok(v.delta.types_added.includes(recordedTypeName(beyond)),
      `the addition at digest rank ${rank} must be reported`);
    assert.strictEqual(v.delta.types_removed.length, 0,
      `no false removal at digest rank ${rank}`);
  }
});

test('the delta carries the TRUE count of the difference, not the projected length', () => {
  // The count is what makes the bounded name list CHECKABLE. A reader
  // who sees 64 names and a count of 200 knows the names are a
  // projection; a reader who sees 64 names and no count cannot tell.
  const ordered = namesByDigestOrder(300);
  const base = ordered.slice(0, 40).map(kind => ({ kind }));
  // 120 new types, all beyond the 64-name projection of the difference.
  const extras = ordered.slice(40, 160);
  const after = [...base, ...extras.map(kind => ({ kind }))];

  const v = verifyEffect({ before: base, after });

  assert.strictEqual(v.delta.types_added_count, 120,
    'the true count of the additions must be reported');
  assert.strictEqual(v.delta.types_added.length, MAX_TYPES,
    'the NAMES are still bounded');
  assert.strictEqual(v.delta.types_added_truncated, true,
    'a projection of a larger difference must SAY it is a projection');
  // And the projected names are the smallest of the true difference -
  // the same "64 lexicographically smallest" rule the fingerprint uses.
  const expected = extras
    .map(kind => recordedTypeName(kind))
    .sort()
    .slice(0, MAX_TYPES);
  assert.deepStrictEqual(v.delta.types_added, expected,
    'the projected difference must be the 64 smallest names of the true difference');
});

test('a difference that fits entirely within the bound is not flagged as truncated', () => {
  // The NEGATIVE half of the flag's contract: a difference of 3 is not
  // a projection of a larger one, and must not be reported as one. A
  // flag that is always `true` is as useless as no flag.
  const v = verifyEffect({
    before: [{ kind: 'solid' }, { kind: 'shell' }],
    after: [{ kind: 'solid' }, { kind: 'shell' }, { kind: 'plate' }]
  });

  assert.strictEqual(v.delta.types_added_count, 1);
  assert.strictEqual(v.delta.types_added.length, 1);
  assert.strictEqual(v.delta.types_added_truncated, false);
  assert.strictEqual(v.delta.types_removed_count, 0);
  assert.strictEqual(v.delta.types_removed_truncated, false);
});

test('the counts and flags are present even when nothing was compared', () => {
  // The delta's SHAPE must not depend on whether a comparison happened.
  // A consumer (or a reader) must not have to know which case it is in
  // to read the record.
  const v = verifyEffect({ before: undefined, after: undefined });
  assert.strictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
  assert.strictEqual(v.delta.types_added_count, 0);
  assert.strictEqual(v.delta.types_removed_count, 0);
  assert.strictEqual(v.delta.types_added_truncated, false);
  assert.strictEqual(v.delta.types_removed_truncated, false);
});

test('the delta still reports NO removal for a type that is still present', () => {
  // The control the fix must not break - the t_12eabdad class. A type
  // still present in the after state must never be reported as
  // REMOVED, however the difference is computed.
  const { base, beyond } = baseAndBeyond(60, 200);
  const before = base.map(kind => ({ kind }));
  const after = [...before, { kind: beyond }];

  const v = verifyEffect({ before, after });
  const stillPresent = before.map(o => recordedTypeName(o.kind));
  const falseRemovals = v.delta.types_removed.filter(t => stillPresent.includes(t));
  assert.deepStrictEqual(falseRemovals, [],
    'a type that is still present must never be reported as removed');
});

test('the delta still reports a removal that really happened', () => {
  // The other control: the fix must not suppress genuine removals.
  const v = verifyEffect({
    before: [{ kind: 'solid' }, { kind: 'shell' }],
    after: [{ kind: 'solid' }]
  });
  assert.strictEqual(v.delta.types_removed.length, 1,
    'a type that really is gone must be reported as removed');
  assert.strictEqual(v.delta.types_removed_count, 1);
  assert.ok(v.delta.types_removed.includes(recordedTypeName('shell')));
});

test('the difference names are digests, not discriminator values', () => {
  // The no-content property must survive the fix: the delta names a
  // type by its DIGEST, so it still carries no content into the audit
  // trail.
  const secret = 'CUSTOMER-SECRET-VALUE-12345';
  const v = verifyEffect({
    before: [{ kind: 'solid' }],
    after: [{ kind: 'solid' }, { type: secret }]
  });
  assert.ok(v.delta.types_added.length > 0,
    'the addition must be reported');
  assert.ok(!JSON.stringify(v.delta).includes(secret),
    'the delta must not carry the discriminator value');
});

test('the digest is UNCHANGED by the delta fix', () => {
  // The delta's meaning changed in 1.3.0; the DIGEST's did not. The
  // digest still hashes the full type set and `types_total`, so a
  // digest written under 1.2.0 and one written under 1.3.0 ARE
  // comparable. This asserts the fix did not accidentally change what
  // the digest means - which would have made the version bump
  // dishonest in the other direction.
  const state = [{ kind: 'solid', volume: 12.5 }, { kind: 'shell', volume: 3.25 }];
  assert.strictEqual(fingerprint(state).digest,
    'b78cc26145f31723cd127d6f43ea9fcf6c39fd624aad9fafdf9c791919138b4a',
    'the digest of a given state must be the same as it was at 1.2.0');
});

