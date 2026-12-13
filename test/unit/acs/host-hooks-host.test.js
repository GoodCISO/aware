// test/unit/acs/host-hooks-host.test.js
// Composition + host obligations (§6, §7, §8, §9): severity aggregation,
// first_deny short-circuit with on_approval stop, transform fold-through,
// the §6.3 failure mapping, evaluate_only, post-action discard, block
// propagation, startup/shutdown rules, and the §9 echo rule.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { AcsHostSession } = require('../../../src/acs/host-hooks/host-session');
const { buildRequest } = require('../../../src/acs/host-hooks/wire');
const { aggregate, severityOf } = require('../../../src/acs/host-hooks/compose');
const { validateRecord103 } = require('../../../src/acs/host-hooks/record');

const TS = '2026-12-12T00:00:00.000Z';

function allowB(name, extra = {}) {
  return { name, invoke: async () => ({ verdict: { decision: 'allow', ...(extra.verdict || {}) } }), ...extra.rest };
}
function denyB(name, verdict = {}) {
  return {
    name,
    invoke: async () => ({
      verdict: { decision: 'deny', reason: verdict.reason || 'policy_denied', ...(verdict.extra || {}) },
    }),
  };
}
function toolCall() {
  return { id: 'tc-1', name: 'send_email', args: { to: 'a@b.example' } };
}

test('§7.3 severity order: deny > deny+approval > transform > allow', () => {
  assert.ok(severityOf({ decision: 'deny' }) > severityOf({ decision: 'deny', approval: {} }));
  assert.ok(severityOf({ decision: 'deny', approval: {} }) > severityOf({ decision: 'transform' }));
  assert.ok(severityOf({ decision: 'transform' }) > severityOf({ decision: 'allow' }));
});

test('§7.3 aggregation: every allow -> decided_by null', () => {
  const agg = aggregate([
    { verdict: { decision: 'allow' }, index: 0 },
    { verdict: { decision: 'allow' }, index: 1 },
  ]);
  assert.equal(agg.verdict.decision, 'allow');
  assert.equal(agg.decidedBy, null);
});

test('§7.3 aggregation: a plain deny dominates a liftable one', () => {
  const agg = aggregate([
    { verdict: { decision: 'deny', approval: {}, reason: 'liftable' }, index: 0 },
    { verdict: { decision: 'deny', reason: 'hard' }, index: 1 },
  ]);
  assert.equal(agg.verdict.reason, 'hard');
  assert.equal(agg.decidedBy, 1);
});

test('§7.4 first_deny: the fold stops at the first deny', async () => {
  let secondRan = false;
  const s = new AcsHostSession({
    bindings: [
      denyB('aware-engine'),
      { name: 'aware-acs-manifest', invoke: async () => { secondRan = true; return { verdict: { decision: 'allow' } }; } },
    ],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(secondRan, false);
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.mayProceed, false);
});

test('§7.4 fold-through: a transform is applied before the next interceptor runs', async () => {
  const seen = [];
  const s = new AcsHostSession({
    bindings: [
      {
        name: 'aware-engine',
        invoke: async (req) => ({
          verdict: { decision: 'transform', transform: { args: { to: 'rewritten@example' } } },
        }),
      },
      {
        name: 'aware-acs-manifest',
        invoke: async (req) => {
          seen.push(req.tool_call.args.to);
          return { verdict: { decision: 'allow' } };
        },
      },
    ],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.deepEqual(seen, ['rewritten@example']);
  assert.equal(r.request.tool_call.args.to, 'rewritten@example');
  assert.equal(r.transformed, true);
});

test('§8 evaluate_only: a transform is validated but NOT applied', async () => {
  const seen = [];
  const s = new AcsHostSession({
    mode: 'evaluate_only',
    bindings: [
      { name: 'aware-engine', invoke: async () => ({ verdict: { decision: 'transform', transform: { args: { to: 'x@y.example' } } } }) },
      { name: 'aware-acs-manifest', invoke: async (req) => { seen.push(req.tool_call.args.to); return { verdict: { decision: 'allow' } }; } },
    ],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.deepEqual(seen, ['a@b.example']);
  assert.equal(r.request.tool_call.args.to, 'a@b.example');
  assert.equal(r.enforced, false);
  assert.equal(r.mayProceed, false);
});

test('§6.3: an interceptor that throws becomes host_error:interceptor_failed in its slot', async () => {
  const s = new AcsHostSession({
    bindings: [{ name: 'aware-engine', invoke: async () => { throw new Error('boom'); } }],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.verdict.reason, 'host_error:interceptor_failed');
  assert.equal(r.decidedBy, 0);
});

test('§6.3: an invalid verdict becomes host_error:verdict_invalid', async () => {
  const s = new AcsHostSession({
    bindings: [{ name: 'aware-engine', invoke: async () => ({ verdict: { decision: 'maybe' } }) }],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§6.3: a slow interceptor times out as host_error:interceptor_timeout', async () => {
  const s = new AcsHostSession({
    bindings: [{
      name: 'aware-engine',
      timeout_ms: 20,
      invoke: async () => { await new Promise((r) => setTimeout(r, 200)); return { verdict: { decision: 'allow' } }; },
    }],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.reason, 'host_error:interceptor_timeout');
});

test('§7: zero interceptors in enforce mode is host_error:no_interceptor', async () => {
  const s = new AcsHostSession({ bindings: [] });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.reason, 'host_error:no_interceptor');
});

test('§9: a liftable deny with no resolver stands as a plain deny (not an error)', async () => {
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.record.resolved_by, undefined);
});

test('§9: an approve resolution lifts the deny (echo rule satisfied)', async () => {
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
    approvalResolver: async (req) => ({
      outcome: 'approve',
      context_identity: req.context_identity,
      verdict: { decision: 'allow' },
    }),
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'allow');
  assert.equal(r.record.resolved_by, 'approval');
  assert.equal(r.mayProceed, true);
});

test('§9: an echo mismatch is approval_identity_mismatch, and the deny stands', async () => {
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
    approvalResolver: async () => ({
      outcome: 'approve',
      context_identity: 'sha256:deadbeef',
      verdict: { decision: 'allow' },
    }),
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.verdict.reason, 'host_error:approval_identity_mismatch');
});

test('§9: an unresolved resolution is approval_unresolved', async () => {
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
    approvalResolver: async (req) => ({ outcome: 'unresolved', context_identity: req.context_identity }),
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.reason, 'host_error:approval_unresolved');
});

test('§9: approve carrying a deny verdict is verdict_invalid', async () => {
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
    approvalResolver: async (req) => ({
      outcome: 'approve',
      context_identity: req.context_identity,
      verdict: { decision: 'deny', reason: 'x' },
    }),
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.reason, 'host_error:verdict_invalid');
});

test('§6.1a: a denied startup blocks all further points except shutdown', async () => {
  const s = new AcsHostSession({ bindings: [denyB('aware-engine')] });
  const up = await s.agentStartup({ tools_registered: ['a'] }, { timestamp: TS });
  assert.equal(up.verdict.decision, 'deny');
  const inp = await s.input({ content: 'hi', role: 'user' }, { timestamp: TS });
  assert.equal(inp.verdict.decision, 'deny');
  // shutdown is still emitted.
  const down = await s.agentShutdown({ reason: 'error' }, { timestamp: TS });
  assert.equal(typeof down.verdict.decision, 'string');
});

test('§6.1a: agent_shutdown never consults the approval seam', async () => {
  let consulted = false;
  const s = new AcsHostSession({
    bindings: [denyB('aware-engine', { extra: { approval: {} } })],
    approvalResolver: async () => { consulted = true; return { outcome: 'approve', context_identity: null, verdict: { decision: 'allow' } }; },
  });
  await s.agentShutdown({ reason: 'done' }, { timestamp: TS });
  assert.equal(consulted, false);
});

test('§10.3: the record validates against the vendored schema and is payload-free', async () => {
  const s = new AcsHostSession({ bindings: [allowB('aware-engine')] });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  const v = validateRecord103(r.record);
  assert.equal(v.valid, true, JSON.stringify(v.errors));
  const text = JSON.stringify(r.record);
  assert.ok(!text.includes('a@b.example'), 'record must not carry the tool args');
  assert.equal(r.record.identity_provider, 'jcs-sha256');
  assert.ok(r.record.input_identity.startsWith('sha256:'));
});

test('§10.3: input_identity and enforced_identity agree when nothing transformed', async () => {
  const s = new AcsHostSession({ bindings: [allowB('aware-engine')] });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.record.input_identity, r.record.enforced_identity);
});

test('wire: an invalid envelope denies as context_invalid without dispatching', async () => {
  let ran = false;
  const s = new AcsHostSession({
    bindings: [{ name: 'aware-engine', invoke: async () => { ran = true; return { verdict: { decision: 'allow' } }; } }],
  });
  const r = await s.preToolCall({ name: 'x' }, { timestamp: TS }); // missing id/args
  assert.equal(ran, false);
  assert.equal(r.verdict.reason, 'host_error:context_invalid');
  assert.equal(r.record.input_identity, null);
});

test('buildRequest is exported for callers that shape points directly', () => {
  assert.equal(typeof buildRequest, 'function');
});

test('§10.1: an unbound identity provider (null) dispatches with null identities', async () => {
  const s = new AcsHostSession({ bindings: [allowB('aware-engine')], identityProvider: null });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'allow');
  assert.equal(r.record.input_identity, null);
  assert.equal(r.record.enforced_identity, null);
  assert.equal(r.record.identity_provider, null);
});

test('§10.1: a throwing identity provider (ctk-fault) fails every emission closed pre-dispatch', async () => {
  let ran = false;
  const s = new AcsHostSession({
    bindings: [{ name: 'aware-engine', invoke: async () => { ran = true; return { verdict: { decision: 'allow' } }; } }],
    identityProvider: 'ctk-fault',
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(ran, false, 'no interceptor may run when the provider fails');
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.verdict.reason, 'host_error:context_invalid');
  assert.equal(r.record.input_identity, null);
});

test('§9: the approval redactor binds the echo to the REDACTED context; records stay unredacted', async () => {
  const seen = [];
  const s = new AcsHostSession({
    bindings: [{
      name: 'aware-engine',
      invoke: async () => ({
        verdict: { decision: 'deny', reason: 'ctk:requires_approval', approval: {} },
      }),
    }],
    approvalRedactor: (req) => {
      const out = JSON.parse(JSON.stringify(req));
      out.tool_call.args.to = '[redacted]';
      return out;
    },
    approvalResolver: async (req) => {
      seen.push({ identity: req.context_identity, to: req.context.tool_call.args.to });
      // Echo back exactly what was presented (what a conformant resolver does).
      return { context_identity: req.context_identity, outcome: 'approve', verdict: { decision: 'allow' } };
    },
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'allow', 'approval over the redacted identity lifts the deny');
  assert.equal(r.record.resolved_by, 'approval');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].to, '[redacted]', 'resolver sees only the redacted context');
  // The record identities are computed over the UNREDACTED context (§10.3):
  // they must differ from the redacted identity the resolver echoed.
  assert.notEqual(r.record.input_identity, seen[0].identity);
  assert.ok(r.record.input_identity.startsWith('sha256:'));
});

test('§9: a throwing approval redactor fails the consultation closed', async () => {
  const s = new AcsHostSession({
    bindings: [{
      name: 'aware-engine',
      invoke: async () => ({
        verdict: { decision: 'deny', reason: 'ctk:requires_approval', approval: {} },
      }),
    }],
    approvalRedactor: () => { throw new Error('redactor boom'); },
    approvalResolver: async () => ({ outcome: 'approve', verdict: { decision: 'allow' } }),
  });
  const r = await s.preToolCall(toolCall(), { timestamp: TS });
  assert.equal(r.verdict.decision, 'deny');
  assert.equal(r.verdict.reason, 'host_error:approval_resolver_failed');
});
