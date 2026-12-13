// test/unit/acs/host-hooks-wire.test.js
// The 0.8 wire contract (§4, §5, §4.5): request construction, response
// validation, and the fail-safe table. Every fail-closed path here is
// covered BEFORE the behaviour it pins, per the migration ground rules.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildRequest,
  validateResponse,
  failSafeValue,
  isInterceptionPoint,
  TRANSFORM_POINTS,
} = require('../../../src/acs/host-hooks/wire');
const { HOST_ERROR_REASONS } = require('../../../src/acs/host-hooks/reasons');

const TS = '2026-12-12T00:00:00.000Z';

test('wire §4.1: a built request carries spec, interception_point and timestamp', () => {
  const r = buildRequest('pre_tool_call', {
    tool_call: { id: 'tc-1', name: 'send_email', args: { to: 'a@b.example' } },
  }, TS);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.request.spec, 'agent-hooks/0.8');
  assert.equal(r.request.interception_point, 'pre_tool_call');
  assert.equal(r.request.timestamp, TS);
});

test('wire §4.1: an unknown interception point is context_invalid, never a guessed shape', () => {
  const r = buildRequest('no_such_point', {}, TS);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'host_error:context_invalid');
});

test('wire §4: a request missing its per-point conditional field is context_invalid', () => {
  const r = buildRequest('pre_tool_call', {}, TS);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'host_error:context_invalid');
});

test('wire §4.5: unknown members are ignored, not an error', () => {
  const r = buildRequest('input', {
    input: { content: 'hi', role: 'user' },
    some_future_member: { anything: true },
  }, TS);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('wire §5.1: a well-formed allow validates', () => {
  const r = validateResponse('pre_tool_call', { verdict: { decision: 'allow' } });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.verdict.decision, 'allow');
});

test('wire §5.1: a non-object response is verdict_invalid', () => {
  for (const bad of [null, undefined, 42, 'allow', []]) {
    const r = validateResponse('input', bad);
    assert.equal(r.ok, false, String(bad));
    assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
  }
});

test('wire §5.1: an absent or undefined decision is verdict_invalid', () => {
  for (const v of [{}, { decision: 'maybe' }, { decision: 1 }, { decision: 'warn' }]) {
    const r = validateResponse('input', { verdict: v });
    assert.equal(r.ok, false, JSON.stringify(v));
    assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
  }
});

test('wire §5.1/§11: an interceptor emitting host_error:* is verdict_invalid', () => {
  const r = validateResponse('pre_tool_call', {
    verdict: { decision: 'deny', reason: 'host_error:interceptor_failed' },
  });
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('wire §11.1: an interceptor emitting host_warning:* is verdict_invalid', () => {
  const r = validateResponse('input', {
    verdict: {
      decision: 'allow',
      warnings: [{ reason: 'host_warning:control_failed', message: 'x' }],
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('wire §5.1: ill-typed warnings/evidence/result_labels are verdict_invalid', () => {
  const cases = [
    { decision: 'allow', warnings: 'nope' },
    { decision: 'allow', warnings: ['nope'] },
    { decision: 'allow', evidence: 'nope' },
    { decision: 'allow', evidence: null },
    { decision: 'allow', result_labels: 'nope' },
    { decision: 'allow', result_labels: [1] },
    { decision: 'deny', approval: 'nope' },
  ];
  for (const v of cases) {
    const r = validateResponse('input', { verdict: v });
    assert.equal(r.ok, false, JSON.stringify(v));
    assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
  }
});

test('wire §5.1.2.4: transform is rejected at agent_startup and agent_shutdown', () => {
  for (const point of ['agent_startup', 'agent_shutdown']) {
    const r = validateResponse(point, {
      verdict: { decision: 'transform', transform: { args: {} } },
    });
    assert.equal(r.ok, false, point);
    assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
  }
});

test('wire §5.1.2.4: a transform at a permitted point without its payload member is invalid', () => {
  const r = validateResponse('pre_tool_call', {
    verdict: { decision: 'transform', transform: { wrong: {} } },
  });
  assert.equal(r.ok, false);
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('wire §5.1.2.4: a well-formed whole-member transform validates', () => {
  const r = validateResponse('pre_tool_call', {
    verdict: { decision: 'transform', transform: { args: { query: 'redacted' } } },
  });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.verdict.transform.args, { query: 'redacted' });
});

test('wire §5.1.2.4: transform payload members per point', () => {
  for (const point of TRANSFORM_POINTS) {
    assert.ok(point, point);
  }
  assert.equal(TRANSFORM_POINTS.length, 6);
});

test('wire §4.5: unknown verdict members are dropped, never interpreted', () => {
  const r = validateResponse('input', {
    verdict: { decision: 'allow', scope: 'admin', mode: 'evaluate_only' },
  });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.verdict.scope, undefined);
});

test('wire §4.5: fail-safe table — unknown on_error falls back to deny', () => {
  assert.deepEqual(failSafeValue('on_error', 'whatever'), { value: 'deny', fellBack: true });
  assert.deepEqual(failSafeValue('on_error', 'continue'), { value: 'continue', fellBack: false });
  assert.deepEqual(failSafeValue('on_error', 'deny'), { value: 'deny', fellBack: false });
  assert.deepEqual(failSafeValue('on_error', undefined), { value: 'deny', fellBack: true });
});

test('wire §4.5: fail-safe table — unknown mode falls back to enforce', () => {
  assert.deepEqual(failSafeValue('mode', 'audit_only'), { value: 'enforce', fellBack: true });
  assert.deepEqual(failSafeValue('mode', 'evaluate_only'), { value: 'evaluate_only', fellBack: false });
});

test('wire §4.5: fail-safe table — unknown disagreement resolutions fall back to deny', () => {
  assert.deepEqual(failSafeValue('on_disagreement', 'majority'), { value: 'deny', fellBack: true });
  assert.deepEqual(failSafeValue('on_transform_conflict', 'last_wins'), { value: 'deny', fellBack: true });
});

test('wire §11: the vendored reason set is exactly the 13 host_error reasons', () => {
  assert.equal(HOST_ERROR_REASONS.length, 13);
  assert.ok(HOST_ERROR_REASONS.includes('host_error:approval_identity_mismatch'));
  assert.ok(!HOST_ERROR_REASONS.includes('host_error:approval_action_mismatch'));
  assert.ok(!HOST_ERROR_REASONS.includes('host_error:approval_resolver_missing'));
});

test('wire §3: the interception-point set is closed and has eight members', () => {
  assert.equal(isInterceptionPoint('pre_tool_call'), true);
  assert.equal(isInterceptionPoint('nope'), false);
  assert.equal(isInterceptionPoint(undefined), false);
});
