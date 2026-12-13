// test/unit/acs/host-hooks-reasons.test.js
// §11 reserved reasons: the HOST synthesizes only the 13 host_error:* values;
// an INTERCEPTOR must never emit host_error: or host_warning:.
//
// The ACS engine is an interceptor under Agent Hooks 0.8. Its own
// `runtime_error:*` vocabulary is therefore RETAINED at the engine boundary
// and translated, not renamed: renaming would make the interceptor emit
// host_error:* reasons, which §11 forbids and wire.js rejects as
// verdict_invalid. These tests pin that boundary.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  HOST_ERROR_REASONS,
  HOST_WARNING_REASONS,
  isHostErrorReason,
  isHostWarningReason,
  mayInterceptorEmit,
  mayInterceptorEmitWarning,
  hostDeny,
  hostWarnAllow,
  translateEngineReason,
} = require('../../../src/acs/host-hooks/reasons');

test('§11: exactly the 13 host_error reasons, read from the vendored schema', () => {
  assert.equal(HOST_ERROR_REASONS.length, 13);
  const expected = [
    'host_error:context_invalid',
    'host_error:interceptor_failed',
    'host_error:interceptor_timeout',
    'host_error:verdict_invalid',
    'host_error:transform_invalid',
    'host_error:transform_conflict',
    'host_error:composition_disagreement',
    'host_error:approval_resolver_failed',
    'host_error:approval_unresolved',
    'host_error:approval_identity_mismatch',
    'host_error:adapter_unsupported',
    'host_error:no_interceptor',
    'host_error:streaming_unsupported',
  ];
  assert.deepEqual([...HOST_ERROR_REASONS].sort(), expected.sort());
});

test('§11: removed reasons are absent (approval_resolver_missing, approval_action_mismatch)', () => {
  assert.equal(HOST_ERROR_REASONS.includes('host_error:approval_resolver_missing'), false);
  assert.equal(HOST_ERROR_REASONS.includes('host_error:approval_action_mismatch'), false);
  assert.equal(HOST_ERROR_REASONS.includes('host_error:approval_identity_mismatch'), true);
});

test('§11.1: exactly one reserved warning reason', () => {
  assert.deepEqual([...HOST_WARNING_REASONS], ['host_warning:control_failed']);
});

test('§11: isHostErrorReason recognises only the 13', () => {
  assert.equal(isHostErrorReason('host_error:context_invalid'), true);
  assert.equal(isHostErrorReason('host_error:approval_resolver_missing'), false);
  assert.equal(isHostErrorReason('runtime_error:policy_invocation_failed'), false);
  assert.equal(isHostErrorReason('policy_denied'), false);
  assert.equal(isHostErrorReason(undefined), false);
});

test('§11: an interceptor must not emit host_error:*', () => {
  assert.equal(mayInterceptorEmit('policy_denied'), true);
  assert.equal(mayInterceptorEmit('runtime_error:policy_invocation_failed'), true);
  assert.equal(mayInterceptorEmit('host_error:context_invalid'), false);
  assert.equal(mayInterceptorEmit('host_error:anything_at_all'), false);
});

test('§11.1: an interceptor must not emit host_warning:*', () => {
  assert.equal(mayInterceptorEmitWarning('slow_tool'), true);
  assert.equal(mayInterceptorEmitWarning('host_warning:control_failed'), false);
});

test('§11: hostDeny builds a deny with a registered reason only', () => {
  const v = hostDeny('host_error:no_interceptor', 'no interceptors registered');
  assert.equal(v.decision, 'deny');
  assert.equal(v.reason, 'host_error:no_interceptor');
  assert.equal(v.message, 'no interceptors registered');
});

test('§11: hostDeny REFUSES an unregistered reason (fail closed, never invent one)', () => {
  assert.throws(() => hostDeny('host_error:made_up', 'x'), /not a registered .* reason/);
  assert.throws(() => hostDeny('runtime_error:policy_invocation_failed', 'x'), /not a registered/);
  assert.throws(() => hostDeny('policy_denied', 'x'), /not a registered/);
});

test('§6.3.1: hostWarnAllow substitutes an allow with host_warning:control_failed', () => {
  const v = hostWarnAllow('aware-engine', 'host_error:interceptor_timeout');
  assert.equal(v.decision, 'allow');
  assert.equal(v.reason, undefined);
  assert.equal(v.warnings.length, 1);
  assert.equal(v.warnings[0].reason, 'host_warning:control_failed');
  assert.match(v.warnings[0].message, /aware-engine/);
  assert.match(v.warnings[0].message, /host_error:interceptor_timeout/);
});

test('engine translation: runtime_error interceptor failures become host_error interceptor_failed', () => {
  assert.equal(
    translateEngineReason('runtime_error:policy_invocation_failed'),
    'host_error:interceptor_failed',
  );
  assert.equal(
    translateEngineReason('runtime_error:policy_output_invalid'),
    'host_error:verdict_invalid',
  );
});

test('engine translation: a policy reason is preserved verbatim (it is the interceptor\'s own)', () => {
  assert.equal(translateEngineReason('policy_denied'), 'policy_denied');
  assert.equal(translateEngineReason('blocked_sensitive_data'), 'blocked_sensitive_data');
});

test('engine translation: an engine reason that already looks like host_error is NEVER trusted', () => {
  // Defence in depth: if engine code (not ours) emits host_error:*, the host
  // must not adopt it verbatim — that is exactly the §11 confusion this
  // boundary exists to prevent.
  const out = translateEngineReason('host_error:context_invalid');
  assert.notEqual(out, 'host_error:context_invalid');
  assert.equal(out, 'host_error:verdict_invalid');
});
