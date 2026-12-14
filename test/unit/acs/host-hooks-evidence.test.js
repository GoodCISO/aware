// test/unit/acs/host-hooks-evidence.test.js
// §5.3 — the evidence size cap. A verdict whose `evidence` exceeds 10240
// bytes (measured as the UTF-8 byte length of the RFC 8785 canonical JSON
// serialization of the `evidence` member) fails §5 validation, and the host
// MUST treat the whole verdict as
// {"decision": "deny", "reason": "host_error:verdict_invalid"}.
//
// Test-first: this file exists BEFORE the check in wire.js.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateResponse } = require('../../../src/acs/host-hooks/wire');

const POINT = 'pre_tool_call';

/** A response envelope whose evidence is `size` bytes of canonical JSON. */
function envelopeWithEvidence(size) {
  return {
    verdict: {
      decision: 'allow',
      evidence: { artefact: 'x'.repeat(size) },
    },
  };
}

test('§5.3: evidence under the cap validates', () => {
  const r = validateResponse(POINT, envelopeWithEvidence(1000));
  assert.equal(r.ok, true);
  assert.equal(r.verdict.decision, 'allow');
});

test('§5.3: evidence over 10240 bytes fails the §5 gate as verdict_invalid', () => {
  const r = validateResponse(POINT, envelopeWithEvidence(20000));
  assert.equal(r.ok, false);
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§5.3: the cap is measured in CANONICAL bytes, not raw member bytes', () => {
  // A member whose raw length is over the cap but whose canonical form is
  // not cannot happen for strings; what matters is that the measurement is
  // the canonical serialization of the EVIDENCE MEMBER alone (not the whole
  // verdict), so a small evidence with a long sibling message still passes.
  const r = validateResponse(POINT, {
    verdict: { decision: 'allow', evidence: { artefact: 'sha256:' + 'a'.repeat(64) } },
  });
  assert.equal(r.ok, true);
});

test('§5.3: evidence exactly AT the cap is accepted, one byte over is refused', () => {
  // Canonical JSON of {"artefact":"<s>"} is len(s) + 13 bytes of framing
  // ({"artefact":"..."} -> 2 braces + 11 key/punct + quotes). Measure by
  // canonicalizing rather than guessing, so the boundary is exact.
  const { canonicalize } = require('../../../src/acs/host-hooks/identity');
  const fit = (budget) => {
    let n = budget;
    let ev = { artefact: 'x'.repeat(n) };
    while (Buffer.byteLength(canonicalize(ev), 'utf8') > budget) {
      n -= 1;
      ev = { artefact: 'x'.repeat(n) };
    }
    return ev;
  };
  const at = fit(10240);
  assert.equal(Buffer.byteLength(canonicalize(at), 'utf8'), 10240);
  assert.equal(validateResponse(POINT, { verdict: { decision: 'allow', evidence: at } }).ok, true);

  const over = { artefact: 'x'.repeat(at.artefact.length + 1) };
  assert.ok(Buffer.byteLength(canonicalize(over), 'utf8') > 10240);
  const r = validateResponse(POINT, { verdict: { decision: 'allow', evidence: over } });
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§5.3: a deny verdict with over-size evidence is ALSO refused (the whole verdict fails)', () => {
  const r = validateResponse(POINT, {
    verdict: { decision: 'deny', reason: 'policy', evidence: { artefact: 'x'.repeat(20000) } },
  });
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});
