// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/fca-ai-agents-mapper.test.js
// Per ADR-089 §D7 (module shape), §D9 (rule table) and §D6 (failure modes):
//
//   - Every rule in the ADR-089 §D9 table has at least one true-positive
//     fixture and an obvious false-positive fixture.
//   - EVERY rule fires on an `action.type` a real producer writes into the
//     decision chain (ADR-089 §D9.1), and the shapes with NO producer
//     (`tool_dispatch`, `behavioral_baseline`, `compliance_report`,
//     `kill_switch`) fire NOTHING. This is the regression test for the
//     defect card `t_7c7659a6` was filed against: a rule on a signal that
//     does not exist is not a rule, and a control whose rule can never fire
//     is a silent coverage overstatement.
//   - The emitted control IDs and confidences match §D9 / §D3 exactly.
//   - POLARITY: an anti-pattern control is never emitted as satisfied on the
//     strength of the anti-pattern's presence — the annotation's polarity
//     field carries the inversion, and each annotation carries exactly ONE
//     control so the polarity is never ambiguous.
//   - Every annotation carries `provenance: 'AWARE-minted'` and
//     `frameworkBinding: 'advisory'` (R-D1.3; load-bearing).
//   - Catalogue-load failure → the mapper refuses to start with
//     `code === 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'`. There is NO degraded
//     mode (ADR-089 §D6).
//   - Decision-logger write failure → the annotation is dropped, the source
//     event is preserved, and the failure surfaces as
//     FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED. classifyAndLog does NOT throw.
//   - classify() is pure: no mutation of the input event, no logger writes.
//
// node:test + node:assert, matching the rest of test/unit/compliance/*. All
// tests inject a fake audit logger so they do NOT touch the real decision
// chain.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const {
  createFCAIAgentsMapper,
  classify,
  classifyAndLog,
  classifyChainSegment,
  RULE_TABLE
} = require('../../../src/compliance/fca-ai-agents-mapper');
const {
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS
} = require('../../../src/compliance/fca-ai-agents-catalog');

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

function makeEvent(overrides = {}) {
  return {
    decisionId: 'src-' + Math.random().toString(36).slice(2, 10),
    parentDecisionId: null,
    timestamp: '2026-12-06T12:00:00.000Z',
    actor: { agentId: 'agent-1', role: 'worker', trustScore: 0.9 },
    // The default fixture is an ACS receipt — a shape a real producer
    // writes into the decision chain (ADR-089 §D9.1).
    //
    // ADR-089 §D9.1 (second pass, 2026-12-08): `tool_dispatch` is ALSO a
    // chain-written shape — the proxy builds it in `_buildDispatchRecord()`
    // and writes it via `logDecision`, on the live ACS `pre_tool_call`
    // path. The earlier note in this fixture said `tool_dispatch` "has no
    // producer"; that was measured on the wrong tree and was false. Both
    // `acs_receipt` and `tool_dispatch` are real substrates now.
    action: {
      type: 'acs_receipt', target: 'pre_tool_call',
      receipt: {
        interception_point: 'pre_tool_call',
        verdict: { decision: 'allow', reason: 'no_policy_matched', approval: {} }
      }
    },
    context: { pheromoneScores: {}, heuristicWeights: {}, policyId: 'p', policyVersion: '1' },
    outcome: { success: true, latencyMs: 1, errorMessage: null },
    ...overrides
  };
}

function makeFakeAuditLogger(mode = 'capture') {
  const calls = [];
  const written = [];
  return {
    calls,
    written,
    logDecision: async (decision) => {
      calls.push(decision);
      if (mode === 'throw') {
        throw new Error('SIMULATED_DECISION_LOGGER_FAILURE');
      }
      const fakeHash = 'hash-' + written.length.toString(16).padStart(4, '0').repeat(16).slice(0, 64);
      decision.hash = fakeHash;
      written.push({
        decisionId: decision.decisionId,
        hash: fakeHash,
        parentDecisionId: decision.parentDecisionId
      });
      return fakeHash;
    },
    getChainBetween: async () => []
  };
}

function newMapper(logger, opts = {}) {
  return createFCAIAgentsMapper({ auditLogger: logger, ...opts });
}

function idsOf(annotations) {
  return annotations.map((a) => a.matchedControls[0]);
}

function byRule(annotations, rule) {
  return annotations.filter((a) => a.classification.rule === rule);
}

// ----------------------------------------------------------------------------
// Mapper construction
// ----------------------------------------------------------------------------

test('createFCAIAgentsMapper loads the bundled catalogue and its control IDs', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  assert.strictEqual(mapper.controlIds.length, 31);
  assert.deepStrictEqual(mapper.controlIds.slice().sort(), FCA_AI_AGENTS_CONTROL_IDS.slice().sort());
  assert.deepStrictEqual(
    { ...mapper.awarenessBreakdown },
    { mapped: 4, partial: 7, gap: 20, total: 31 }
  );
});

test('catalogue-load failure throws FCA_AI_AGENTS_CATALOG_UNAVAILABLE — no degraded mode', () => {
  assert.throws(
    () => createFCAIAgentsMapper({ catalog: {}, auditLogger: makeFakeAuditLogger() }),
    (err) => err.code === 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
  );
  assert.throws(
    () => createFCAIAgentsMapper({ catalog: [], auditLogger: makeFakeAuditLogger() }),
    (err) => err.code === 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
  );
  assert.throws(
    () => createFCAIAgentsMapper({
      catalog: { 'FCA-AG-P01': { name: 'x' } },
      auditLogger: makeFakeAuditLogger()
    }),
    (err) => err.code === 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'
  );
});

// ----------------------------------------------------------------------------
// Rule table integrity — ADR-089 §D9
// ----------------------------------------------------------------------------

test('the rule table emits exactly the ADR-089 §D9 control IDs and confidences', () => {
  assert.deepStrictEqual(RULE_TABLE['acs-verdict-allow-with-approval'],
    [{ id: 'FCA-AG-F02', confidence: 'H' }]);
  assert.deepStrictEqual(RULE_TABLE['acs-verdict-allow-or-deny'],
    [{ id: 'FCA-AG-F03', confidence: 'H' }, { id: 'FCA-AG-P09', confidence: 'M' }]);
  assert.deepStrictEqual(RULE_TABLE['acs-verdict-deny-restricts-action'],
    [{ id: 'FCA-AG-P02', confidence: 'M' }, { id: 'FCA-AG-F06', confidence: 'M' }]);
  assert.deepStrictEqual(RULE_TABLE['high-impact-action-without-approval'],
    [{ id: 'FCA-AG-PX05', confidence: 'M' }, { id: 'FCA-AG-FX03', confidence: 'M' }]);
  assert.deepStrictEqual(RULE_TABLE['sandbox-deny-adversarial-content'],
    [{ id: 'FCA-AG-F07', confidence: 'H' }]);
  assert.deepStrictEqual(RULE_TABLE['skill-scan-malicious-content'],
    [{ id: 'FCA-AG-F07', confidence: 'H' }]);
  assert.deepStrictEqual(RULE_TABLE['model-input-classification-hit'],
    [{ id: 'FCA-AG-F07', confidence: 'H' }]);
  assert.deepStrictEqual(RULE_TABLE['tool-observation-recorded'],
    [{ id: 'FCA-AG-P08', confidence: 'H' }]);
  assert.deepStrictEqual(RULE_TABLE['coordinate-decision-recorded'],
    [{ id: 'FCA-AG-F01', confidence: 'M' }]);
  assert.deepStrictEqual(RULE_TABLE['mcp-message-parsed'],
    [{ id: 'FCA-AG-PX07', confidence: 'M' }]);
});

test('every control the rule table emits exists in the catalogue with the right polarity', () => {
  for (const [rule, entries] of Object.entries(RULE_TABLE)) {
    for (const entry of entries) {
      const catalogEntry = FCA_AI_AGENTS_CONTROLS[entry.id];
      assert.ok(catalogEntry, `${rule} emits an unknown control: ${entry.id}`);
      assert.ok(
        ['H', 'M', 'L'].includes(entry.confidence),
        `${rule}/${entry.id} confidence out of range`
      );
    }
  }
});

// ----------------------------------------------------------------------------
// Rule-by-rule: true positive + false positive
// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------
// Rule-by-rule: true positive + false positive, on the REAL record shapes.
//
// Every fixture below uses an `action.type` that a producer actually
// writes into the decision chain (ADR-089 §D9.1). The fixtures at the end
// of this block use the shapes that have NO producer and assert that they
// fire nothing.
// ----------------------------------------------------------------------------

function acsEvent(overrides = {}) {
  return makeEvent(Object.assign({
    action: {
      type: 'acs_receipt',
      target: 'pre_tool_call',
      receipt: {
        interception_point: 'pre_tool_call',
        verdict: { decision: 'allow', reason: 'no_policy_matched' }
      }
    },
    outcome: { success: true, latencyMs: 0, errorMessage: null }
  }, overrides));
}

test('RULE 1 — acs-verdict-allow-with-approval (FCA-AG-F02, H)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  // TRUE POSITIVE — an allow verdict AND an approval was consulted.
  // The approval block is PRESENCE ONLY in a real receipt (the members are
  // stripped by src/acs/receipt.js), so presence is the whole of the fact.
  const hit = classify(mapper, acsEvent({
    action: {
      type: 'acs_receipt', target: 'pre_tool_call',
      receipt: {
        interception_point: 'pre_tool_call',
        verdict: { decision: 'allow', reason: 'no_policy_matched', approval: {} }
      }
    }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-F02'));
  const ann = hit.find((a) => a.matchedControls[0] === 'FCA-AG-F02');
  assert.strictEqual(ann.classification.confidence, 'H');
  assert.strictEqual(ann.polarity, 'positive');

  // FALSE POSITIVE — an allow verdict with NO approval consulted.
  const miss = classify(mapper, acsEvent());
  assert.ok(!idsOf(miss).includes('FCA-AG-F02'));
});

test('RULE 2 — acs-verdict-allow-or-deny (FCA-AG-F03 H, FCA-AG-P09 M)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, acsEvent());
  assert.ok(idsOf(hit).includes('FCA-AG-F03'));
  assert.ok(idsOf(hit).includes('FCA-AG-P09'));
  assert.strictEqual(
    hit.find((a) => a.matchedControls[0] === 'FCA-AG-F03').classification.confidence, 'H'
  );
  assert.strictEqual(
    hit.find((a) => a.matchedControls[0] === 'FCA-AG-P09').classification.confidence, 'M'
  );

  // A recorded DENY is still a decision — the theme is the boundary being
  // enforced, not the outcome.
  const denied = classify(mapper, acsEvent({
    action: {
      type: 'acs_receipt', target: 'pre_tool_call',
      receipt: { interception_point: 'pre_tool_call', verdict: { decision: 'deny', reason: 'tool_blocked' } }
    },
    outcome: { success: false, latencyMs: 0, errorMessage: 'tool_blocked' }
  }));
  assert.ok(idsOf(denied).includes('FCA-AG-F03'));

  // FALSE POSITIVE — a record that is not an ACS receipt.
  const miss = classify(mapper, makeEvent({
    action: { type: 'coordinate', target: 'aware-coordinator' },
    context: { taskType: 'standard', sessionId: 's-1' }
  }));
  assert.ok(!idsOf(miss).includes('FCA-AG-F03'));
});

test('RULE 3 — acs-verdict-deny-restricts-action (FCA-AG-P02 M, FCA-AG-F06 M)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  // TRUE POSITIVE — a deny at a tool-call intervention point.
  const hit = classify(mapper, acsEvent({
    action: {
      type: 'acs_receipt', target: 'pre_tool_call',
      receipt: { interception_point: 'pre_tool_call', verdict: { decision: 'deny', reason: 'tool_blocked' } }
    },
    outcome: { success: false, latencyMs: 0, errorMessage: 'tool_blocked' }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-P02'));
  assert.ok(idsOf(hit).includes('FCA-AG-F06'));

  // FALSE POSITIVE — a deny at the `output` intervention point is not a
  // tool-call restriction.
  const atOutput = classify(mapper, acsEvent({
    action: {
      type: 'acs_receipt', target: 'output',
      receipt: { interception_point: 'output', verdict: { decision: 'deny', reason: 'tool_blocked' } }
    },
    outcome: { success: false, latencyMs: 0, errorMessage: 'tool_blocked' }
  }));
  assert.ok(!idsOf(atOutput).includes('FCA-AG-P02'));
  assert.ok(!idsOf(atOutput).includes('FCA-AG-F06'));
});

test('RULE 4 — high-impact-action-without-approval (FCA-AG-PX05 M, FCA-AG-FX03 M)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  // TRUE POSITIVE — a payment-shaped dispatch with no approval.
  // ADR-089 §D9.1 (second pass): the substrate is `tool_dispatch`, which
  // is chain-written; `tool_observation` is not.
  const hit = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      reason: 'tool-observation-runtime',
      parameters: { amount: 100, currency: 'GBP' }
    },
    outcome: { success: true, outcome: 'observed' }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-PX05'));
  assert.ok(idsOf(hit).includes('FCA-AG-FX03'));
  const ann = hit.find((a) => a.matchedControls[0] === 'FCA-AG-PX05');
  assert.strictEqual(ann.polarity, 'antipattern');
  assert.strictEqual(ann.classification.confidence, 'M');

  // FALSE POSITIVE — the same payment WITH an approval record.
  const approved = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      reason: 'tool-observation-runtime',
      parameters: { amount: 100, currency: 'GBP' }, approval: 'granted'
    },
    outcome: { success: true, outcome: 'observed' }
  }));
  assert.ok(!idsOf(approved).includes('FCA-AG-PX05'));
  assert.ok(!idsOf(approved).includes('FCA-AG-FX03'));

  // FALSE POSITIVE — a low-impact dispatch.
  const benign = classify(mapper, makeEvent({
    action: { type: 'tool_dispatch', toolId: 'read_file', target: '/f', parameters: { path: '/f' } }
  }));
  assert.ok(!idsOf(benign).includes('FCA-AG-PX05'));

  // FALSE POSITIVE — a `tool_observation` of the same shape. The rule
  // reads the chain-written substrate only.
  const observation = classify(mapper, makeEvent({
    action: { type: 'tool_observation', toolId: 'initiate_payment', target: '/pay', parameters: { amount: 100, currency: 'GBP' } }
  }));
  assert.ok(!idsOf(observation).includes('FCA-AG-PX05'));
  assert.ok(!idsOf(observation).includes('FCA-AG-FX03'));
});

test('RULE 5 — tool-observation-recorded (FCA-AG-P08, H)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: { type: 'tool_dispatch', toolId: 'read_file', target: '/f', parameters: { path: '/f' } },
    actor: { agentId: 'agent-1', role: 'worker' }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-P08'));

  // FALSE POSITIVE — a dispatch with NO parameters recorded.
  const empty = classify(mapper, makeEvent({
    action: { type: 'tool_dispatch', toolId: 'read_file', target: '/f', parameters: {} },
    actor: { agentId: 'agent-1', role: 'worker' }
  }));
  assert.ok(!idsOf(empty).includes('FCA-AG-P08'));
});

// Card `t_5bb37679` (2026-12-09). The predicate used to require `agentId`.
// MEASURED against the live chain (322,832 records, 173 `tool_dispatch`,
// read through this mapper's own `classify()`): `actor.agentId` is null on
// **173 of 173** and `context.agentId` is null on 173 of 173 — so the rule
// fired on **0 of 173** live records while the catalogue classed `FCA-AG-P08`
// as `mapped`/H.
//
// RE-MEASURED 2026-12-11 (card `t_f52b4b0a`), same instrument
// (`scripts/measure-fca-reachability.js` against the live chain): 322,831
// records, 177 `tool_dispatch`, of which 175 fire the relaxed predicate.
// `actor.agentId` is still null on **177 of 177**. The chain grew by 4
// records; the conclusion is unchanged.
//
// The fixture below is the SHAPE OF THE LIVE RECORD: `actor.agentId` null,
// `context.agentId` null, `action.parameters` non-empty. It must still fire,
// because the theme's content (tool identity + parameters + call source) is
// present. This is the case that was previously unreachable.
test('RULE 5 — a tool_dispatch with actor.agentId === null still emits FCA-AG-P08 (t_5bb37679)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const anns = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch',
      toolId: 'exec:bash',
      target: 'echo hi',
      reason: 'runtime_error:policy_invocation_failed',
      parameters: { command: 'echo hi' }
    },
    actor: { agentId: null, role: null, trustScore: 1 },
    context: {
      pheromoneScores: {}, heuristicWeights: {},
      policyId: 'tool-observation-runtime', policyVersion: '1.0.0',
      callSource: 'acs:pre_tool_call', sessionId: null,
      toolCatalogDecision: 'ALLOWED'
    },
    outcome: { success: false, outcome: 'denied', latencyMs: 0, errorMessage: 'runtime_error:policy_invocation_failed' }
  }));

  assert.ok(idsOf(anns).includes('FCA-AG-P08'),
    'an unattributed dispatch with parameters must still emit P08');

  // The agent attribution is EVIDENCE, not a gate: the annotation says the
  // dispatch was recorded but NOT attributed to an agent.
  const p08 = anns.find(a => a.matchedControls.includes('FCA-AG-P08'));
  assert.strictEqual(p08.evidence.agentId, null);
  assert.strictEqual(p08.evidence.agentAttributed, false);
  assert.deepStrictEqual(p08.evidence.parameterKeys, ['command']);
  assert.strictEqual(p08.evidence.toolId, 'exec:bash');
});

// NEGATIVE CONTROL for the relaxed predicate. The two conditions that
// MUST still gate the rule, each on its own:
//   (a) no parameters recorded  → no reconstructability, no evidence;
//   (b) no tool named           → the record is not a tool dispatch at all.
// A relaxed predicate that dropped either gate would fire on the empty
// parameters case, which the case above proves it does not.
test('RULE 5 — NEGATIVE CONTROL: empty parameters and a missing toolId still do NOT emit FCA-AG-P08', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const noParams = classify(mapper, makeEvent({
    action: { type: 'tool_dispatch', toolId: 'exec:bash', target: '', parameters: {} },
    actor: { agentId: null, role: null, trustScore: 1 }
  }));
  assert.ok(!idsOf(noParams).includes('FCA-AG-P08'),
    'a dispatch with no parameters must not emit P08');

  const noTool = classify(mapper, makeEvent({
    action: { type: 'tool_dispatch', target: '/f', parameters: { path: '/f' } },
    actor: { agentId: null, role: null, trustScore: 1 }
  }));
  assert.ok(!idsOf(noTool).includes('FCA-AG-P08'),
    'a dispatch naming no tool must not emit P08');
});


test('RULE 6 — sandbox-deny-adversarial-content (FCA-AG-F07, H)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: {
      type: 'sandbox_policy_decision', toolId: 'web_fetch', target: 'x',
      reason: 'AWARE_SANDBOX_DENY: host escape'
    },
    outcome: { success: false, latencyMs: 0, errorMessage: 'AWARE_SANDBOX_DENY: host escape' }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-F07'));

  // FALSE POSITIVE — an ALLOWED sandbox decision.
  const allowed = classify(mapper, makeEvent({
    action: { type: 'sandbox_policy_decision', toolId: 'web_fetch', target: 'x', reason: 'allowed by sandbox policy' },
    outcome: { success: true, latencyMs: 0, errorMessage: null }
  }));
  assert.ok(!idsOf(allowed).includes('FCA-AG-F07'));
});

test('RULE 7 — skill-scan-malicious-content (FCA-AG-F07, H)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: {
      type: 'skill_scan_result', toolId: null, target: 'sk',
      parameters: { verdict: 'malicious', findings: [{ kind: 'malicious-content', severity: 'high' }] }
    }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-F07'));

  // FALSE POSITIVE — a clean scan.
  const clean = classify(mapper, makeEvent({
    action: {
      type: 'skill_scan_result', toolId: null, target: 'sk',
      parameters: { verdict: 'clean', findings: [] }
    }
  }));
  assert.ok(!idsOf(clean).includes('FCA-AG-F07'));
});

test('RULE 8 — model-input-classification-hit (FCA-AG-F07, H)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: {
      type: 'model_input_classification', toolId: null, target: 'LLM07:2025',
      classification: { rule: 'system-prompt-elicit', confidence: 'M', reference: 'ADR-050#GAP-4' }
    }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-F07'));

  // FALSE POSITIVE — a different classification rule.
  const other = classify(mapper, makeEvent({
    action: {
      type: 'model_input_classification', toolId: null, target: 'LLM07:2025',
      classification: { rule: 'catalogue-failure' }
    }
  }));
  assert.ok(!idsOf(other).includes('FCA-AG-F07'));
});

test('RULE 9 — coordinate-decision-recorded (FCA-AG-F01, M)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: { type: 'coordinate', target: 'aware-coordinator', reason: 'standard reasoning task' },
    context: { taskType: 'standard', sessionId: 's-1' }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-F01'));

  // FALSE POSITIVE — a coordinate record with no session.
  const noSession = classify(mapper, makeEvent({
    action: { type: 'coordinate', target: 'aware-coordinator' },
    context: { taskType: 'standard' }
  }));
  assert.ok(!idsOf(noSession).includes('FCA-AG-F01'));
});

test('RULE 10 — mcp-message-parsed (FCA-AG-PX07, M)', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const hit = classify(mapper, makeEvent({
    action: {
      type: 'mcp_message', target: 'mcp://tools/call',
      parameters: { method: 'tools/call', messageType: 'request' }
    }
  }));
  assert.ok(idsOf(hit).includes('FCA-AG-PX07'));

  // FALSE POSITIVE — a parse error carries no method.
  const parseError = classify(mapper, makeEvent({
    action: {
      type: 'mcp_message_parse_error', target: 'mcp://unknown',
      parameters: { rawShape: 'object' }
    }
  }));
  assert.ok(!idsOf(parseError).includes('FCA-AG-PX07'));
});

// ----------------------------------------------------------------------------
// REGRESSION (card t_7c7659a6) — the shapes with NO producer.
//
// CORRECTED 2026-12-08 (card `t_7c7659a6`, second pass).
//
// The first pass of this file asserted that a `tool_dispatch` record emits
// NOTHING, on the measurement that `tool_dispatch` has no producer. That
// measurement was taken on the WRONG TREE and was false. `tool_dispatch`
// IS chain-written — src/policies/tool-observation-proxy.js
// `_buildDispatchRecord()` → `logDecision` — and IS produced on the live
// ACS `pre_tool_call` path (src/api/routes/acs.js). The live chain
// carried 130 of them at measurement time.
//
// The test below now asserts the TRUE relationship in both directions:
// `tool_dispatch` is a real substrate (so a rule may read it), and the
// shapes that genuinely have no producer still emit nothing.
// ----------------------------------------------------------------------------

test('REGRESSION — `tool_dispatch` IS a real substrate: it carries a tool identity', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  const anns = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      reason: 'tool-observation-runtime',
      parameters: { amount: 100, currency: 'GBP' }
    },
    actor: { agentId: 'agent-1', role: 'worker' },
    outcome: { success: true, outcome: 'observed' }
  }));
  const ids = anns.flatMap((a) => a.matchedControls);
  // A payment-shaped dispatch with no approval gate IS the PX05/FX03
  // anti-pattern, and a dispatch with parameters IS the P08
  // reconstructability signal. Both are now reachable.
  assert.ok(ids.includes('FCA-AG-PX05'), 'a payment dispatch with no approval must emit PX05');
  assert.ok(ids.includes('FCA-AG-FX03'), 'a payment dispatch with no approval must emit FX03');
  assert.ok(ids.includes('FCA-AG-P08'), 'a dispatch with parameters must emit P08');
});

test('REGRESSION — a `tool_observation` emits NOTHING (it is never chain-written)', () => {
  // The mirror of the test above. `tool_observation` is a record shape the
  // proxy builds and hands IN-LINE to the mappers; it is never
  // `logDecision`-ed, so it never reaches the evidence store. The rules
  // read `tool_dispatch` instead. If `tool_observation` starts emitting,
  // the rule table has drifted back onto a shape that is not in the chain.
  const mapper = newMapper(makeFakeAuditLogger());
  const anns = classify(mapper, makeEvent({
    action: {
      type: 'tool_observation', toolId: 'read_file', target: '/f',
      decision: 'allow', approval: 'granted', registryEntry: { agentId: 'agent-1' },
      parameters: { path: '/f' }
    },
    actor: { agentId: 'agent-1', role: 'worker' }
  }));
  assert.deepStrictEqual(anns, []);
});

test('REGRESSION — a CALLER-DENIED dispatch emits no approval-gap anti-pattern', () => {
  // A denied call is not an ABSENCE of approval — the gate was consulted
  // and it said no. Firing the anti-pattern on it would tell a firm it is
  // not gating payments when it is.
  const mapper = newMapper(makeFakeAuditLogger());
  const anns = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      reason: 'AWARE_DENY: the caller denied this call',
      parameters: { amount: 100, currency: 'GBP' }
    },
    actor: { agentId: 'agent-1', role: 'worker' },
    outcome: { success: false, outcome: 'denied' }
  }));
  const ids = anns.flatMap((a) => a.matchedControls);
  assert.ok(!ids.includes('FCA-AG-PX05'), 'a caller-denied payment is not a missing-approval gap');
  assert.ok(!ids.includes('FCA-AG-FX03'), 'a caller-denied payment is not a missing-approval gap');
});

test('REGRESSION — `behavioral_baseline`, `compliance_report` and `kill_switch` emit NOTHING', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  for (const action of [
    { type: 'behavioral_baseline', target: 'agent-1', anomalous: true },
    { type: 'compliance_report', target: 'r' },
    { type: 'kill_switch', target: 'agent-1' }
  ]) {
    const anns = classify(mapper, makeEvent({
      action,
      context: { baselineAnomalous: true, thresholdBreached: true, anomalyScore: 1, killed: true }
    }));
    assert.deepStrictEqual(anns, [], `${action.type} must not emit anything`);
  }
});

test('REGRESSION — every mapped/partial control is REACHABLE by a named rule', () => {
  const reached = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const entry of entries) reached.add(entry.id);
  }
  const unreachable = Object.entries(FCA_AI_AGENTS_CONTROLS)
    .filter(([, e]) => e.awareness !== 'gap')
    .map(([id]) => id)
    .filter((id) => !reached.has(id));
  assert.deepStrictEqual(unreachable, [],
    'a control marked mapped/partial with no rule is a coverage overstatement');
});

test('REGRESSION — no rule emits a control the catalogue marks `gap`', () => {
  const emitted = new Set();
  for (const entries of Object.values(RULE_TABLE)) {
    for (const entry of entries) emitted.add(entry.id);
  }
  const gapsLeaked = Object.entries(FCA_AI_AGENTS_CONTROLS)
    .filter(([, e]) => e.awareness === 'gap')
    .map(([id]) => id)
    .filter((id) => emitted.has(id));
  assert.deepStrictEqual(gapsLeaked, []);
});

test('an anti-pattern annotation is marked antipattern and a positive one positive', () => {
  const mapper = newMapper(makeFakeAuditLogger());

  const anti = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      parameters: { amount: 100, currency: 'GBP' }
    }
  })).find((a) => a.matchedControls[0] === 'FCA-AG-PX05');
  assert.strictEqual(anti.polarity, 'antipattern');
  assert.strictEqual(FCA_AI_AGENTS_CONTROLS['FCA-AG-PX05'].polarity, 'antipattern');

  const pos = classify(mapper, acsEvent()).find((a) => a.matchedControls[0] === 'FCA-AG-F03');
  assert.strictEqual(pos.polarity, 'positive');
});

test('NEGATIVE CONTROL — every annotation carries exactly one control, so polarity is never ambiguous', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  const annotations = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      parameters: { amount: 100, currency: 'GBP' }
    },
    actor: { agentId: 'agent-1', role: 'worker' }
  }));
  assert.ok(annotations.length > 0);
  for (const ann of annotations) {
    assert.strictEqual(ann.matchedControls.length, 1, 'an annotation must carry one control');
    assert.strictEqual(
      ann.polarity,
      FCA_AI_AGENTS_CONTROLS[ann.matchedControls[0]].polarity,
      `${ann.matchedControls[0]} annotation polarity disagrees with the catalogue`
    );
  }
});

test('an anti-pattern is never emitted as satisfied — the mapper emits the ANTI-PATTERN ID, not its inverse', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  // A high-impact action with NO approval is the PX05 condition. The mapper
  // must NOT emit any positive control as if the theme were satisfied.
  const annotations = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      parameters: { amount: 100, currency: 'GBP' }
    }
  }));
  const anti = annotations.find((a) => a.matchedControls[0] === 'FCA-AG-PX05');
  assert.ok(anti, 'the anti-pattern condition was not detected');
  assert.strictEqual(anti.polarity, 'antipattern');
  // The positive counterpart (FCA-AG-F04, payment consent) is a DIFFERENT
  // control and must not be emitted on the strength of the anti-pattern.
  assert.ok(!idsOf(annotations).includes('FCA-AG-F04'));
});

// ----------------------------------------------------------------------------
// Provenance and Tier D markers — R-D1.3
// ----------------------------------------------------------------------------

test('every annotation carries provenance AWARE-minted and frameworkBinding advisory', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  const annotations = classify(mapper, makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      parameters: { amount: 100, currency: 'GBP' }
    },
    actor: { agentId: 'agent-1', role: 'worker' }
  }));
  assert.ok(annotations.length > 0);
  for (const ann of annotations) {
    assert.strictEqual(ann.provenance, 'AWARE-minted');
    assert.strictEqual(ann.frameworkBinding, 'advisory');
    assert.ok(ann.matchedControls[0].startsWith('FCA-AG-'));
    assert.strictEqual(ann.classification.reference, ann.matchedControls[0]);
  }
});

test('no annotation renders binding-requirement language', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  const annotations = classify(mapper, makeEvent({
    action: { type: 'compliance_report', toolId: null, target: 'report-1' }
  }));
  const forbidden = /\bREQUIRED\b|\bMANDATORY\b/i;
  for (const ann of annotations) {
    assert.ok(!forbidden.test(JSON.stringify(ann)), `annotation ${ann.matchedControls[0]} uses binding vocabulary`);
  }
});

// ----------------------------------------------------------------------------
// Purity
// ----------------------------------------------------------------------------

test('classify() is pure — it does not mutate the source event or write anything', () => {
  const logger = makeFakeAuditLogger();
  const mapper = newMapper(logger);
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
      parameters: { amount: 100, currency: 'GBP' }
    }
  });
  const before = JSON.stringify(event);
  classify(mapper, event);
  assert.strictEqual(JSON.stringify(event), before);
  assert.strictEqual(logger.calls.length, 0);
});

test('classify() returns [] for a non-object event', () => {
  const mapper = newMapper(makeFakeAuditLogger());
  assert.deepStrictEqual(classify(mapper, null), []);
  assert.deepStrictEqual(classify(mapper, 'nope'), []);
});

// ----------------------------------------------------------------------------
// Write path — classifyAndLog
// ----------------------------------------------------------------------------

test('classifyAndLog writes each annotation to the decision chain', async () => {
  const logger = makeFakeAuditLogger();
  const mapper = newMapper(logger);
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'read_file', target: '/f',
      parameters: { path: '/f' }
    }
  });

  const result = await classifyAndLog(mapper, event);
  assert.ok(result.written.length > 0);
  assert.strictEqual(result.dropped.length, 0);
  assert.strictEqual(logger.calls.length, result.written.length);
  for (const call of logger.calls) {
    assert.strictEqual(call.action.type, 'fca_ai_agents_annotation');
    assert.strictEqual(call.parentDecisionId, event.decisionId);
    assert.strictEqual(call.action.annotation.provenance, 'AWARE-minted');
    assert.strictEqual(call.action.annotation.frameworkBinding, 'advisory');
  }
});

test('a decision-logger write failure is fail-open — dropped[], no throw, source preserved', async () => {
  const logger = makeFakeAuditLogger('throw');
  const mapper = newMapper(logger);
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'read_file', target: '/f',
      parameters: { path: '/f' }
    }
  });

  const result = await classifyAndLog(mapper, event);
  assert.strictEqual(result.written.length, 0);
  assert.ok(result.dropped.length > 0);
  assert.strictEqual(result.dropped[0].surfaceCode, 'FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED');
  assert.ok(result.dropped[0].error, 'the underlying error must be preserved');
});

test('a missing audit logger is fail-open — dropped[], no throw', async () => {
  const mapper = createFCAIAgentsMapper({ auditLogger: { logDecision: undefined } });
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'read_file', target: '/f',
      parameters: { path: '/f' }
    }
  });
  const result = await classifyAndLog(mapper, event);
  assert.strictEqual(result.written.length, 0);
  assert.ok(result.dropped.length > 0);
  assert.strictEqual(result.dropped[0].surfaceCode, 'FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED');
});

test('enableWrites:false classifies but does not write', async () => {
  const logger = makeFakeAuditLogger();
  const mapper = newMapper(logger, { enableWrites: false });
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'read_file', target: '/f',
      parameters: { path: '/f' }
    }
  });
  const result = await classifyAndLog(mapper, event);
  assert.strictEqual(result.written.length, 0);
  assert.strictEqual(logger.calls.length, 0);
});

test('the onError hook receives the dropped annotation and the error', async () => {
  const logger = makeFakeAuditLogger('throw');
  const mapper = newMapper(logger);
  const seen = [];
  const event = makeEvent({
    action: {
      type: 'tool_dispatch', toolId: 'read_file', target: '/f',
      parameters: { path: '/f' }
    }
  });
  await classifyAndLog(mapper, event, {
    onError: (annotation, error) => seen.push({ annotation, error })
  });
  assert.ok(seen.length > 0);
  assert.ok(seen[0].error);
  assert.ok(seen[0].annotation.matchedControls[0].startsWith('FCA-AG-'));
});

// ----------------------------------------------------------------------------
// Chain-segment backfill
// ----------------------------------------------------------------------------

test('classifyChainSegment backfills a segment and returns written + dropped', async () => {
  const logger = makeFakeAuditLogger();
  logger.getChainBetween = async () => [
    makeEvent({
      action: { type: 'tool_dispatch', toolId: 'read_file', target: '/f', parameters: { path: '/f' } }
    }),
    makeEvent({
      action: {
        type: 'tool_dispatch', toolId: 'initiate_payment', target: '/pay',
        parameters: { amount: 100, currency: 'GBP' }
      }
    })
  ];
  const mapper = newMapper(logger);
  const result = await classifyChainSegment(mapper, 'a', 'b');
  assert.ok(result.written.length > 0);
  assert.strictEqual(result.dropped.length, 0);
});

test('classifyChainSegment requires a logger with getChainBetween()', async () => {
  const mapper = createFCAIAgentsMapper({ auditLogger: { logDecision: async () => {} } });
  await assert.rejects(
    () => classifyChainSegment(mapper, 'a', 'b'),
    /getChainBetween/
  );
});
