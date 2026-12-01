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
  MAX_ITEMS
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

// ---------------------------------------------------------------------------
// An unmet expectation on an UNCHANGED state is a FINDING
//
// A tool that was authorised to change something, reported success, and
// changed nothing is the defect this verifier exists to catch. Before the
// fix, `unchanged` short-circuited to UNCHANGED BEFORE `expected` was
// consulted, so such a call was reported as UNCHANGED - indistinguishable
// from a correctly idempotent call, which is exactly the "wrong boolean"
// shape the freecad-mcp issue describes.
// ---------------------------------------------------------------------------

test('an unmet expectation on an UNCHANGED state is a finding, not UNCHANGED', () => {
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (beforeFp, afterFp) => afterFp.magnitude === beforeFp.magnitude + 1
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY,
    'an unmet expectation must be reported as a finding');
  assert.strictEqual(v.direction, ChangeDirection.UNEXPECTED);
  assert.strictEqual(isFinding(v), true);
});

test('the unmet-expectation finding survives a genuinely unchanged state', () => {
  // The delta proves the state did NOT move. The finding and the delta
  // are two different facts and both must be carried.
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (beforeFp, afterFp) => afterFp.magnitude > beforeFp.magnitude
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
  assert.strictEqual(v.delta.count, 0);
  assert.strictEqual(v.delta.magnitude, 0);
  assert.deepStrictEqual(v.delta.types_added, []);
});

test('a MET expectation on an UNCHANGED state is not a finding', () => {
  // The negative control: the fix must not turn every unchanged state
  // into a finding. An expectation that is satisfied - here, "the state
  // did not change", which is what an idempotent tool expects - must
  // still report CHANGED_AS_EXPECTED.
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (beforeFp, afterFp) => afterFp.magnitude === beforeFp.magnitude
  });
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_AS_EXPECTED);
  assert.strictEqual(v.direction, ChangeDirection.EXPECTED);
  assert.strictEqual(isFinding(v), false);
});

test('the expectation IS consulted on an unchanged state', () => {
  // Assert the CALL, not just the outcome: a fix that returns
  // CHANGED_UNEXPECTEDLY without consulting the expectation would also
  // satisfy the outcome assertions above. This proves the expectation
  // was actually reached.
  let consulted = 0;
  const v = verifyEffect({
    before: [{ kind: 'solid', volume: 1 }],
    after: [{ kind: 'solid', volume: 1 }],
    expected: (beforeFp, afterFp) => {
      consulted += 1;
      return false;
    }
  });
  assert.strictEqual(consulted, 1,
    'the expectation must be consulted even when the state did not change');
  assert.strictEqual(v.outcome, VerificationOutcome.CHANGED_UNEXPECTEDLY);
});

test('an unchanged state with NO expectation is still UNCHANGED', () => {
  // The negative control for the no-expectation path: the fix must not
  // turn an ordinary no-op with no expectation into a finding.
  const v = verifyEffect({
    before: [{ a: 1 }],
    after: [{ a: 1 }]
  });
  assert.strictEqual(v.outcome, VerificationOutcome.UNCHANGED);
  assert.strictEqual(v.direction, ChangeDirection.NONE);
  assert.strictEqual(isFinding(v), false);
});

// ---------------------------------------------------------------------------
// NOT_APPLICABLE - there is nothing to compare, so nothing is claimed
// ---------------------------------------------------------------------------

test('nothing to compare is reported as NOT_APPLICABLE', () => {
  const v = verifyEffect({ before: undefined, after: undefined });
  assert.strictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
  assert.strictEqual(v.direction, ChangeDirection.UNKNOWN,
    'nothing moved is not what was measured - nothing could be measured');
});

test('a missing baseline is NOT_APPLICABLE, not a comparison against nothing', () => {
  const v = verifyEffect({ before: undefined, after: [{ a: 1 }] });
  assert.strictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
});

test('a missing observation is NOT_APPLICABLE', () => {
  const v = verifyEffect({ before: [{ a: 1 }], after: undefined });
  assert.strictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
});

test('an EMPTY state is not NOT_APPLICABLE', () => {
  // The negative control that matters: `[]` is a real state that was
  // observed. It must NOT be confused with "no observation", which is
  // what an absent value means.
  const v = verifyEffect({ before: [], after: [] });
  assert.strictEqual(v.outcome, VerificationOutcome.UNCHANGED);
  assert.notStrictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
});

test('NOT_APPLICABLE carries no difference and says why', () => {
  const v = verifyEffect({ before: null, after: null });
  assert.strictEqual(v.outcome, VerificationOutcome.NOT_APPLICABLE);
  assert.strictEqual(v.delta.count, 0);
  assert.strictEqual(v.delta.magnitude, 0);
  assert.deepStrictEqual(v.delta.types_added, []);
  assert.deepStrictEqual(v.delta.types_removed, []);
  assert.ok(typeof v.not_applicable_reason === 'string'
    && v.not_applicable_reason.length > 0,
  'the reason the comparison could not be made must be stated');
});

test('the verification never throws', () => {
  // Whatever the caller passes, the verifier returns evidence.
  const inputs = [undefined, null, {}, { before: undefined, after: undefined }];
  for (const input of inputs) {
    assert.doesNotThrow(() => verifyEffect(input));
  }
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
  assert.deepStrictEqual(v.delta.types_added, ['shell']);
});

// ---------------------------------------------------------------------------
// The properties that matter most
// ---------------------------------------------------------------------------

test('the verification is diagnostic only', () => {
  const v = verifyEffect({ before: [], after: [{ a: 1 }] });
  assert.strictEqual(v.diagnostic_only, true,
    'the verification must never be a gate');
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
