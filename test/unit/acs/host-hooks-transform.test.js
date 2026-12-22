// test/unit/acs/host-hooks-transform.test.js
// Whole-member replacement transforms (AH 0.8 §5.1.2.4): replace atomically,
// validate the candidate BEFORE committing, fail with
// host_error:transform_invalid, never restore omitted members, never
// transform at startup/shutdown. Plus the ACS {path,value} translation at
// the host boundary.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildRequest } = require('../../../src/acs/host-hooks/wire');
const {
  applyWholeMemberTransform,
  translateAndApplyAcsTransform,
  currentMemberValue,
} = require('../../../src/acs/host-hooks/transform');

const TS = '2026-12-12T00:00:00.000Z';

function preTool(args) {
  const r = buildRequest('pre_tool_call', {
    tool_call: { id: 'tc-1', name: 'send_email', args },
  }, TS);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r.request;
}

test('§5.1.2.4: a whole-member replacement replaces args entirely (no merge, no restore)', () => {
  const request = preTool({ to: 'a@b.example', subject: 'hi', body: 'x' });
  const before = JSON.stringify(request);
  const applied = applyWholeMemberTransform(request, 'pre_tool_call', {
    args: { to: 'c@d.example' },
  });
  assert.equal(applied.ok, true, JSON.stringify(applied.errors));
  // `subject` and `body` are GONE — omitted members are removed, never
  // restored from the original (§5.1.2.4).
  assert.deepEqual(applied.request.tool_call.args, { to: 'c@d.example' });
  // The original request object is untouched.
  assert.equal(JSON.stringify(request), before);
});

test('§5.1.2.4: validate-before-commit — an invalid replacement denies and leaves the original unchanged', () => {
  const request = preTool({ to: 'a@b.example' });
  const before = JSON.stringify(request);
  // args must be an object; a string replacement makes the candidate invalid.
  const applied = applyWholeMemberTransform(request, 'pre_tool_call', {
    args: 'not-an-object',
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.decision, 'deny');
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
  assert.equal(JSON.stringify(request), before);
});

test('§5.1.2.4: a transform payload missing its member is transform_invalid', () => {
  const request = preTool({ to: 'a@b.example' });
  const applied = applyWholeMemberTransform(request, 'pre_tool_call', { wrong: {} });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
});

test('§5.2: no transform exists at agent_startup or agent_shutdown', () => {
  const startup = buildRequest('agent_startup', { agent_init: { tools_registered: ['a'] } }, TS);
  assert.equal(startup.ok, true, JSON.stringify(startup.errors));
  const applied = applyWholeMemberTransform(startup.request, 'agent_startup', { args: {} });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
});

test('§5.1.2.4: input transform replaces input wholesale including role', () => {
  const r = buildRequest('input', { input: { content: 'hi', role: 'user' } }, TS);
  assert.equal(r.ok, true);
  const applied = applyWholeMemberTransform(r.request, 'input', {
    input: { content: 'rewritten', role: 'system' },
  });
  assert.equal(applied.ok, true, JSON.stringify(applied.errors));
  assert.deepEqual(applied.request.input, { content: 'rewritten', role: 'system' });
});

test('§5.1.2.4: post_tool_call value replacement replaces tool_result.value', () => {
  const r = buildRequest('post_tool_call', {
    tool_call: { id: 'tc-1', name: 'search', args: { q: 'x' } },
    tool_result: { value: { hits: 3 }, is_error: false },
  }, TS);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const applied = applyWholeMemberTransform(r.request, 'post_tool_call', {
    value: { hits: 0 },
  });
  assert.equal(applied.ok, true, JSON.stringify(applied.errors));
  assert.deepEqual(applied.request.tool_result.value, { hits: 0 });
  assert.equal(applied.request.tool_result.is_error, false);
});

test('ACS translation: a $target path transform becomes a whole-member replacement', () => {
  const request = preTool({ to: 'a@b.example', subject: 'hi' });
  const applied = translateAndApplyAcsTransform(request, 'pre_tool_call', {
    path: '$target.to',
    value: 'c@d.example',
  });
  assert.equal(applied.ok, true, JSON.stringify(applied.errors));
  assert.deepEqual(applied.request.tool_call.args, { to: 'c@d.example', subject: 'hi' });
  assert.deepEqual(applied.transform, { args: { to: 'c@d.example', subject: 'hi' } });
});

test('ACS translation: a retired $policy_target root fails as transform_invalid (not runtime_error)', () => {
  const request = preTool({ to: 'a@b.example' });
  const applied = translateAndApplyAcsTransform(request, 'pre_tool_call', {
    path: '$policy_target.to',
    value: 'c@d.example',
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
});

test('ACS translation: a forbidden root fails as transform_invalid', () => {
  const request = preTool({ to: 'a@b.example' });
  const applied = translateAndApplyAcsTransform(request, 'pre_tool_call', {
    path: '$snap.tool_call.args.to',
    value: 'c@d.example',
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
});

test('ACS translation: a path that does not resolve fails closed and mutates nothing', () => {
  const request = preTool({ to: 'a@b.example' });
  const before = JSON.stringify(request);
  const applied = translateAndApplyAcsTransform(request, 'pre_tool_call', {
    path: '$target.absent',
    value: 'x',
  });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
  assert.equal(JSON.stringify(request), before);
});

test('ACS translation: a malformed body (missing value) fails closed', () => {
  const request = preTool({ to: 'a@b.example' });
  const applied = translateAndApplyAcsTransform(request, 'pre_tool_call', { path: '$target.to' });
  assert.equal(applied.ok, false);
  assert.equal(applied.verdict.reason, 'host_error:transform_invalid');
});

test('currentMemberValue reads the member each point would replace', () => {
  const request = preTool({ to: 'a@b.example' });
  assert.deepEqual(currentMemberValue(request, 'pre_tool_call'), { to: 'a@b.example' });
});
