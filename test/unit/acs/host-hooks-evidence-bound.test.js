// test/unit/acs/host-hooks-evidence-bound.test.js
// §5.3 — the serialized size of a verdict's `evidence` MUST NOT exceed
// 10240 bytes. A verdict whose evidence exceeds it fails §5 validation and
// is treated as deny host_error:verdict_invalid.
//
// TESTS FIRST: this file was written before the fix, and the fix is the
// size check in src/acs/host-hooks/wire.js (validateResponse).

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateResponse } = require('../../../src/acs/host-hooks/wire');

function evidenceOf(bytes) {
  // A single artefact string of the requested canonical length.
  return { artefact: 'x'.repeat(bytes) };
}

test('§5.3: evidence at exactly 10240 canonical bytes is accepted', () => {
  // {"artefact":"<n x>"} => n + len('{"artefact":""}') = n + 14
  const payload = 10240 - '{"artefact":""}'.length;
  const response = { verdict: { decision: 'allow', evidence: evidenceOf(payload) } };
  const r = validateResponse('pre_tool_call', response);
  assert.equal(r.ok, true, `expected accept, got ${JSON.stringify(r.errors)}`);
});

test('§5.3: evidence one byte over 10240 canonical bytes is verdict_invalid', () => {
  const payload = 10240 - '{"artefact":""}'.length + 1;
  const response = { verdict: { decision: 'allow', evidence: evidenceOf(payload) } };
  const r = validateResponse('pre_tool_call', response);
  assert.equal(r.ok, false, 'oversized evidence must be refused');
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§5.3: a wildly oversized evidence is verdict_invalid', () => {
  const response = { verdict: { decision: 'allow', evidence: evidenceOf(200000) } };
  const r = validateResponse('pre_tool_call', response);
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§5.3: the bound is measured over the CANONICAL serialization', () => {
  // Two members whose JSON length differs from the canonical form: the
  // canonical form sorts keys, so the measured size must be the canonical
  // one, not the insertion order.
  const small = { artefact: 'a'.repeat(100), verification_pointers: { b: 'c' } };
  const reordered = { verification_pointers: { b: 'c' }, artefact: 'a'.repeat(100) };
  const a = validateResponse('pre_tool_call', { verdict: { decision: 'allow', evidence: small } });
  const b = validateResponse('pre_tool_call', { verdict: { decision: 'allow', evidence: reordered } });
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
});

test('§5.3: evidence is absent -> the bound does not apply and the verdict stands', () => {
  const r = validateResponse('pre_tool_call', { verdict: { decision: 'allow' } });
  assert.equal(r.ok, true);
});
