// test/unit/acs/host-hooks-identity.test.js
// The jcs-sha256 identity provider (AGENT-HOOKS-0.8 §10.1) must pass the
// GOLDEN IDENTITY VECTORS.
//
// These are the upstream fixtures (conformance/golden/identity.json), pinned
// by the upstream project. They are the authority for RFC 8785
// canonicalization: the exact canonical bytes AND the exact digest.
//
// ⇒⇒⇒ WHY THE GOLDEN FILE AND NOT THE CTK VECTORS: the golden file pins
// canonicalization, which is a pure function of the input. A bug in it
// changes every identity, and it is the one thing that would make an
// approval echo (§9) agree on the wrong context.
//
// The fixtures are VENDORED under docs/acs/schemas/agent-hooks-0.8/golden/ so
// the test does not depend on the network, and the drift test covers them.
//
// ⇒⇒⇒ TWO FINDINGS FROM 2026-12-12 (recorded in docs/acs/STEP0-FEASIBILITY.md):
//
//   1. THE GOLDEN FILE IS A 0.1 FIXTURE AND ITS IDENTITY SCHEME IS INCOMPATIBLE
//      WITH 0.8 §10.2 — MEASURED, not guessed:
//        * The vendored file declares `spec: agent-hooks/0.1`. Its contexts
//          carry `agent`, `session`, `sequence` and `target`, none of which
//          exist in the 0.8 wire shape.
//        * Its expected `context_identity` values are reproduced by hashing
//          the FULL context minus {trace, budgets, extensions,
//          agent.{name,version}, session.{started_at,turn}} — verified
//          empirically against all 16 positive fixtures.
//        * §10.2 instead hashes a CLOSED whitelist (spec, timestamp,
//          interception_point, plus the per-point required members and
//          their required subfields). `agent`/`session`/`sequence`/`target`
//          are excluded entirely.
//      These two schemes cannot both be satisfied. The 0.8 spec governs the
//      wire string §4 requires ("agent-hooks/0.8"), so §10.2 wins. Hence:
//        * `canonicalize()` is asserted against the fixtures' `canonical_json`
//          (RFC 8785 bytes — that part is version-independent and all 16
//          positive fixtures match, modulo finding 2).
//        * `contextIdentity()` is asserted against the §10.2 PROJECTION of
//          the same contexts, with digests computed here — and the one
//          property the fixtures exist to pin, "optional data never
//          perturbs the identity" (G-05 == G-05b), is asserted directly.
//      The 0.8 golden identity file, when upstream publishes one, replaces
//      this file wholesale; the drift test covers the vendored copy.
//
//   2. Fixture G-15 expects `f: 9.999999999999996e+22`, but that literal does
//      NOT round-trip to the parsed double (verified: JSON.parse of it
//      differs), while `9.999999999999997e+22` does. ECMA-262
//      `Number::toString` — which RFC 8785 §3.2.3 mandates — emits the
//      round-tripping form. The fixture is wrong on this one member; the
//      test asserts the standard's answer and records the discrepancy
//      below, rather than reproducing a non-round-tripping serialization.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  canonicalize,
  contextIdentity,
  projectContext,
  isSafeValue,
  MAX_SAFE_INTEGER,
} = require('../../../src/acs/host-hooks/identity');

const GOLDEN_DIR = path.join(
  __dirname, '..', '..', '..', 'docs', 'acs', 'schemas', 'agent-hooks-0.8', 'golden',
);

/**
 * The one member where the vendored fixture disagrees with ECMA-262
 * Number::toString (see the file header). Keyed by fixture id.
 */
const KNOWN_FIXTURE_DEVIATIONS = Object.freeze({
  'G-15-rfc8785-numbers': Object.freeze({
    member: 'f',
    fixtureSays: '9.999999999999996e+22',
    standardSays: '9.999999999999997e+22',
  }),
});

test('jcs-sha256: the golden canonical bytes pass (RFC 8785)', () => {
  const golden = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, 'identity.json'), 'utf8'));
  assert.ok(golden.fixtures.length > 0, 'no golden fixtures');

  let checked = 0;
  for (const fx of golden.fixtures) {
    // G-N01/G-N02 are NEGATIVE fixtures (expect = {error}); they are covered
    // by the int64/conditional tests below, not here.
    if (!fx.expect || !fx.expect.canonical_json) continue;
    checked += 1;
    const canonical = canonicalize(fx.ctx);
    const deviation = KNOWN_FIXTURE_DEVIATIONS[fx.id];
    if (deviation) {
      const actual = JSON.parse(canonical);
      // Compare the SERIALIZED FORM, not the parsed value: both literals
      // parse to nearby doubles and the point is which digits are emitted.
      assert.ok(
        canonical.includes(`"f":${deviation.standardSays}`),
        `${fx.id}: expected the ECMA-262 Number::toString form for ${deviation.member}`,
      );
      assert.ok(
        !canonical.includes(`"f":${deviation.fixtureSays}`),
        `${fx.id}: the fixture form must not be emitted`,
      );
      assert.notEqual(
        JSON.parse(deviation.fixtureSays),
        JSON.parse(deviation.standardSays),
        `${fx.id}: the fixture form and the standard form must be different doubles`,
      );
      assert.equal(
        JSON.parse(deviation.standardSays),
        fx.ctx.tool_call.args[deviation.member],
        `${fx.id}: the standard form must round-trip to the fixture's input double`,
      );
      // Everything else in the fixture must still match byte-for-byte.
      for (const k of Object.keys(actual.tool_call.args)) {
        if (k === deviation.member) continue;
        assert.equal(actual.tool_call.args[k], JSON.parse(fx.expect.canonical_json).tool_call.args[k],
          `${fx.id}: member ${k} must match the fixture`);
      }
    } else {
      assert.equal(
        canonical,
        fx.expect.canonical_json,
        `golden ${fx.id}: canonical JSON mismatch`,
      );
    }
  }
  assert.ok(checked >= 16, `expected >=16 positive fixtures checked, got ${checked}`);
});

test('jcs-sha256: §10.2 projection — optional data never perturbs the identity (G-05 == G-05b)', () => {
  const golden = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, 'identity.json'), 'utf8'));
  const g05 = golden.fixtures.find((f) => f.id === 'G-05-l2-l3-stripped');
  const g05b = golden.fixtures.find((f) => f.id === 'G-05b-l2-l3-baseline');
  assert.ok(g05 && g05b, 'G-05/G-05b fixtures missing');
  // G-05 carries trace/budgets/extensions/agent.name/agent.version/
  // session.started_at/session.turn that G-05b lacks. Under §10.2 both
  // project to the same closed member set, so their identities MUST agree.
  assert.equal(
    contextIdentity(g05.ctx),
    contextIdentity(g05b.ctx),
    'G-05 and G-05b must share one identity under the §10.2 projection',
  );
});

test('jcs-sha256: §10.2 projection excludes the 0.1-only members', () => {
  const golden = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, 'identity.json'), 'utf8'));
  const fx = golden.fixtures[0];
  const projected = projectContext(fx.ctx);
  assert.equal(projected.agent, undefined, 'agent must be excluded');
  assert.equal(projected.session, undefined, 'session must be excluded');
  assert.equal(projected.sequence, undefined, 'sequence must be excluded');
  assert.equal(projected.target, undefined, 'target must be excluded');
  assert.deepEqual(Object.keys(projected).sort(), [
    'agent_init', 'interception_point', 'spec', 'timestamp',
  ]);
});

test('jcs-sha256: the canonical form sorts object members by UTF-16 code unit', () => {
  // RFC 8785 §3.2.3 sorts by UTF-16 code units, NOT by code point. The
  // difference shows on a surrogate pair vs a BMP char above it.
  const a = { '\u{1F600}': 1, 'Z': 2 };
  const b = { 'Z': 2, '\u{1F600}': 1 };
  assert.equal(canonicalize(a), canonicalize(b));
  // U+1F600 is a surrogate pair (D83D DE00); 'Z' is 0x005A. In UTF-16 the
  // surrogate D83D is 0xD83D, which is greater than 0x005A, so 'Z' sorts
  // FIRST.
  assert.equal(canonicalize(a), '{"Z":2,"\u{1F600}":1}');
});

test('jcs-sha256: -0 canonicalizes to 0', () => {
  assert.equal(canonicalize({ a: -0 }), '{"a":0}');
});

test('jcs-sha256: an integer beyond 2^53 is REFUSED, not rounded', () => {
  // §4.4 with int64_json false: the value has no exact representation, so
  // the provider refuses it rather than rounding it into a different
  // identity.
  assert.throws(
    () => canonicalize({ n: 2 ** 53 }),
    /exceeds 2\^53/,
    '2^53 must be refused',
  );
  assert.equal(isSafeValue({ n: 2 ** 53 }), false);
  assert.equal(isSafeValue({ n: MAX_SAFE_INTEGER }), true);
  assert.equal(canonicalize({ n: MAX_SAFE_INTEGER }), `{"n":${MAX_SAFE_INTEGER}}`);
});

test('jcs-sha256: an undefined member is omitted, like JSON', () => {
  assert.equal(canonicalize({ a: 1, b: undefined }), '{"a":1}');
});

test('jcs-sha256: the identity is stable across key insertion order', () => {
  const base = {
    spec: 'agent-hooks/0.8',
    timestamp: '2026-01-01T00:00:00.000Z',
    interception_point: 'input',
    input: { content: 'hi', role: 'user' },
  };
  const reordered = {
    input: { role: 'user', content: 'hi' },
    interception_point: 'input',
    timestamp: '2026-01-01T00:00:00.000Z',
    spec: 'agent-hooks/0.8',
  };
  assert.equal(contextIdentity(base), contextIdentity(reordered));
});

test('jcs-sha256: a different context gives a different identity', () => {
  const one = {
    spec: 'agent-hooks/0.8',
    timestamp: '2026-01-01T00:00:00.000Z',
    interception_point: 'input',
    input: { content: 'one', role: 'user' },
  };
  const two = { ...one, input: { content: 'two', role: 'user' } };
  assert.notEqual(contextIdentity(one), contextIdentity(two));
});

test('jcs-sha256: a context with no interception point is REFUSED (§10.2)', () => {
  // No identity over a guessed preimage: a point outside the closed §3 set
  // must not mint a real-looking identity.
  assert.throws(
    () => contextIdentity({ spec: 'agent-hooks/0.8' }),
    /guessed preimage/,
  );
  assert.throws(
    () => contextIdentity({
      spec: 'agent-hooks/0.8',
      timestamp: '2026-01-01T00:00:00.000Z',
      interception_point: 'no_such_point',
    }),
    /guessed preimage/,
  );
});
