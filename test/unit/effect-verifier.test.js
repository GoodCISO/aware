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
