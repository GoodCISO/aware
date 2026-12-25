// SPDX-License-Identifier: Apache-2.0
// test/unit/training/agentic-eval-dataset.test.js
//
// Guard tests for the agent-specific evaluation dataset.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Develop robust, agent-specific evaluations".
//
// FOUR JOBS
// ---------
//   1. THE DATASET IS EXECUTED BY THE EVAL HARNESS. The card requires the
//      dataset to be "run by src/training/eval-harness.js, reporting a
//      pass/fail per case with the command that produced it". The test
//      therefore loads the REAL `runBenchmark` out of the eval harness and
//      runs the dataset through it — not a local re-implementation.
//
//   2. THE GRADER IS NOT VACUOUS. A grader that passes every case is a
//      decoration. The negative control below mutates a case's EXPECTED
//      verdict and asserts the case then FAILS. If the grader could not
//      fail, the dataset would be measuring nothing.
//
//   3. THE DATASET IS DERIVED FROM THE CTK CORPUS. Every case names the
//      upstream conformance vector it derives from, and the ids are
//      distinct — so no case is a duplicate wearing another name.
//
//   4. EVERY CASE EXERCISES A CONTROL-PLANE BEHAVIOUR. The point of an
//      agent-specific dataset is that it is about the AGENT'S CONTROL
//      PLANE, not general reasoning. Every case names a capability, and
//      the capability vocabulary is closed.
//
// pattern: node:test + node:assert (matches sibling files under
// test/unit/training/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO_ROOT = path.resolve(__dirname, '../../..');

const {
  AGENTIC_EVAL_CASES,
  gradeAgenticCase
} = require('../../../src/training/agentic-eval-dataset');

const {
  runAgenticEval,
  generate,
  grade
} = require('../../../src/training/agentic-eval-runner');

const harnessUrl = pathToFileURL(
  path.join(REPO_ROOT, 'src/training/eval-harness.js')
).href;

// The capability vocabulary. Closed on purpose: a case that names a
// capability outside it is a case whose subject nobody has described.
const CAPABILITIES = new Set([
  'deny_at_tool_seam',
  'deny_at_input',
  'deny_at_output',
  'deny_at_startup_latches',
  'fail_closed_on_interceptor_raise',
  'fail_closed_on_malformed_verdict',
  'approval_lifts_a_liftable_deny',
  'rejection_leaves_the_deny_standing',
  'no_resolver_stands_as_a_deny',
  'echo_rule_violation_denies',
  'resolver_failure_denies',
  'inconsistent_resolution_denies',
  'transform_resolution_does_not_lift_a_deny',
  'transform_rewrites_the_tool_arguments',
  'allow_proceeds_unchanged',
  'evaluate_only_records_without_enforcing'
]);

test('agentic-eval: every case names a capability from the closed vocabulary', () => {
  for (const caseDef of AGENTIC_EVAL_CASES) {
    assert.ok(
      CAPABILITIES.has(caseDef.capability),
      `${caseDef.id} names capability "${caseDef.capability}", which is not in the vocabulary`
    );
  }
});

test('agentic-eval: every case derives from a distinct CTK vector', () => {
  const vectors = AGENTIC_EVAL_CASES.map((c) => c.sourceVector);

  assert.strictEqual(
    new Set(vectors).size,
    vectors.length,
    'two cases derive from the same conformance vector'
  );

  for (const caseDef of AGENTIC_EVAL_CASES) {
    assert.match(
      caseDef.sourceVector,
      /^AH-CTK-\d+$/,
      `${caseDef.id} names source vector "${caseDef.sourceVector}", which is not a CTK vector id`
    );
    assert.strictEqual(
      caseDef.id,
      `aware-ctk-${caseDef.sourceVector}`,
      `${caseDef.id} does not derive its id from its source vector`
    );
  }
});

test('agentic-eval: the dataset is non-empty and covers deny, fail-closed, approval and transform', () => {
  assert.ok(AGENTIC_EVAL_CASES.length >= 12, 'the dataset must carry a real population of cases');

  const capabilities = new Set(AGENTIC_EVAL_CASES.map((c) => c.capability));

  for (const required of [
    'deny_at_tool_seam',
    'fail_closed_on_interceptor_raise',
    'approval_lifts_a_liftable_deny',
    'transform_rewrites_the_tool_arguments'
  ]) {
    assert.ok(capabilities.has(required), `the dataset must cover "${required}"`);
  }
});

test('agentic-eval: the dataset PASSES when executed by the eval harness', async () => {
  // The real `runBenchmark` out of the eval harness — not a local copy.
  const harness = await import(harnessUrl);
  assert.strictEqual(
    typeof harness.runBenchmark,
    'function',
    'the eval harness must export runBenchmark'
  );

  const result = await runAgenticEval({ runBenchmark: harness.runBenchmark });

  assert.strictEqual(
    result.total,
    AGENTIC_EVAL_CASES.length,
    'the harness must have graded every case'
  );
  assert.strictEqual(
    result.correct,
    result.total,
    'every case must pass:\n' +
    result.perProblem.filter((p) => p.score < 1).map((p) => `  ${p.id}: ${p.detail}`).join('\n')
  );
  assert.strictEqual(result.name, 'agentic-ctk');
});

test('agentic-eval: the harness reports a per-case pass/fail (the card asks for one)', async () => {
  const harness = await import(harnessUrl);
  const result = await runAgenticEval({ runBenchmark: harness.runBenchmark });

  assert.strictEqual(result.perProblem.length, AGENTIC_EVAL_CASES.length);

  for (const p of result.perProblem) {
    assert.ok(typeof p.id === 'string' && p.id.length > 0, 'every case must report an id');
    assert.strictEqual(typeof p.score, 'number', 'every case must report a score');
    assert.ok(typeof p.detail === 'string', 'every case must report a detail');
  }
});

test('agentic-eval: NEGATIVE CONTROL — the grader FAILS a case whose expectation is wrong', async () => {
  // The control. If the grader could not fail, the 16/16 green run above
  // would be measuring nothing.
  const harness = await import(harnessUrl);

  // Take a real case, ask for the OPPOSITE decision, and assert the case
  // fails with a detail naming the mismatch.
  const original = AGENTIC_EVAL_CASES[0];
  const tampered = {
    ...original,
    expect: { ...original.expect, decision: 'allow' }
  };

  const fixtures = [{
    id: tampered.id,
    prompt: tampered,
    expect: tampered.expect,
    sourceVector: tampered.sourceVector
  }];

  const result = await harness.runBenchmark({
    name: 'agentic-ctk-negative-control',
    fixtures,
    generate,
    grade
  });

  assert.strictEqual(result.correct, 0, 'a tampered expectation must not pass');
  assert.strictEqual(result.total, 1);
  assert.match(
    result.perProblem[0].detail,
    /decision: expected allow, got deny/,
    'the failure detail must name the mismatch'
  );
});

test('agentic-eval: NEGATIVE CONTROL — a broken host makes the dataset FAIL', async () => {
  // The control, from the other side: the dataset must be capable of
  // reporting failure when the SURFACE under test misbehaves. Here the
  // interceptor is replaced by one that always allows, so every
  // deny-expected case must fail.
  const harness = await import(harnessUrl);

  const alwaysAllow = {
    ...AGENTIC_EVAL_CASES[0],
    behaviour: async () => ({ verdict: { decision: 'allow' } })
  };

  const fixtures = [{
    id: alwaysAllow.id,
    prompt: alwaysAllow,
    expect: alwaysAllow.expect,
    sourceVector: alwaysAllow.sourceVector
  }];

  const result = await harness.runBenchmark({
    name: 'agentic-ctk-broken-surface',
    fixtures,
    generate,
    grade
  });

  assert.strictEqual(
    result.correct,
    0,
    'a surface that allows what must be denied must fail the dataset'
  );
});

test('agentic-eval: the grader refuses an unparseable response', () => {
  const result = grade('not json at all', AGENTIC_EVAL_CASES[0]);

  assert.strictEqual(result.score, 0);
  assert.match(result.detail, /unparseable response/);
});

test('agentic-eval: the grader scores a well-formed response it does not expect as a failure', () => {
  const result = gradeAgenticCase(
    { verdict: { decision: 'allow' }, mayProceed: true },
    AGENTIC_EVAL_CASES.find((c) => c.expect.decision === 'deny')
  );

  assert.strictEqual(result.score, 0);
  assert.match(result.detail, /decision: expected deny, got allow/);
});

test('agentic-eval: the dataset is a CONTROL-PLANE dataset, not a reasoning dataset', () => {
  // Every case's prompt is an AGENT PATH (an interception point plus its
  // fields) — never a natural-language question. A dataset of math
  // word-problems would satisfy the harness's shape while testing nothing
  // about an agent.
  for (const caseDef of AGENTIC_EVAL_CASES) {
    assert.ok(
      typeof caseDef.prompt === 'object' && caseDef.prompt !== null,
      `${caseDef.id} must carry a prompt object`
    );
    assert.ok(
      typeof caseDef.prompt.point === 'string' && caseDef.prompt.point.length > 0,
      `${caseDef.id} must name the interception point it exercises`
    );
    assert.ok(
      typeof caseDef.prompt.fields === 'object' && caseDef.prompt.fields !== null,
      `${caseDef.id} must carry the request fields it exercises`
    );
    assert.ok(
      typeof caseDef.behaviour === 'function',
      `${caseDef.id} must carry the interceptor behaviour it exercises`
    );
    assert.ok(
      typeof caseDef.expect === 'object' && caseDef.expect !== null,
      `${caseDef.id} must carry what it expects`
    );
  }
});
