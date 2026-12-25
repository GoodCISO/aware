// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/progressive-deployment.test.js
//
// Guard tests for src/compliance/progressive-deployment.js.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Progressive deployment" (4 best-practice bullets).
//
// THREE JOBS
// ---------
//   1. THE GATE IS EVIDENCE-GATED. A stage advances only when every named
//      check is PRESENT and reports 'pass'. An absent check is not a pass.
//
//   2. THE ROLLBACK PATH IS PART OF THE GATE. A change with no named
//      rollback cannot advance at ANY stage.
//
//   3. THE INSTRUMENT IS NOT DECORATIVE. Negative controls prove the gate
//      fires on a mutated input.
//
// pattern: node:test + node:assert (matches sibling files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  ROLLOUT_STAGES,
  STAGE_GATES,
  ROLLBACK_REQUIREMENTS,
  ProgressiveDeploymentError,
  stageOrder,
  getStage,
  evaluateGate,
  evaluateRolloutStage,
  evaluateRollback
} = require('../../../src/compliance/progressive-deployment');

/**
 * A complete, passing result set for a stage's gate.
 *
 * @param {string} stageId - The stage.
 * @returns {Array<{check: string, outcome: string}>}
 */
function passingResults(stageId) {
  return STAGE_GATES[stageId].map((c) => ({ check: c.check, outcome: 'pass' }));
}

/**
 * A complete rollback path.
 *
 * @returns {Object}
 */
function goodRollback() {
  return {
    target: 'guard-v2.12.6',
    path: 'restore src/policies/engine.js from tag v2.12.6 and re-run ' +
      'bash scripts/verify-acs-conformance.sh',
    window: '15 minutes',
    evidenceRecorded: true
  };
}

test('progressive-deployment: the stage order is shadow → evaluate_only → canary → enforce', () => {
  assert.deepStrictEqual(stageOrder(), [
    'shadow',
    'evaluate_only',
    'canary',
    'enforce'
  ]);
});

test('progressive-deployment: every stage names a gate with at least two checks', () => {
  for (const stage of ROLLOUT_STAGES) {
    const gate = STAGE_GATES[stage.id];

    assert.ok(gate, `stage ${stage.id} names no gate`);
    assert.ok(
      gate.length >= 2,
      `stage ${stage.id} names a gate with fewer than two checks`
    );

    for (const check of gate) {
      assert.ok(
        check.check && check.check.length > 0,
        `stage ${stage.id} names a check with no command`
      );
      assert.ok(
        check.description && check.description.length > 0,
        `stage ${stage.id} names a check with no description`
      );
    }
  }
});

test('progressive-deployment: every rollback requirement names a requirement', () => {
  assert.ok(ROLLBACK_REQUIREMENTS.length >= 3);

  for (const req of ROLLBACK_REQUIREMENTS) {
    assert.ok(req.requirement && req.requirement.length > 0);
  }
});

// ---------------------------------------------------------------------------
// 1. The gate is evidence-gated.
// ---------------------------------------------------------------------------

test('progressive-deployment: a gate PASSES when every named check is present and passes', () => {
  for (const stageId of stageOrder()) {
    const gate = evaluateGate({
      stageId,
      results: passingResults(stageId)
    });

    assert.strictEqual(gate.passed, true, `the ${stageId} gate must pass`);
    assert.strictEqual(gate.missing.length, 0);
    assert.strictEqual(gate.failed.length, 0);
  }
});

test('progressive-deployment: a MISSING check does not pass the gate', () => {
  const results = passingResults('shadow');
  results.pop();

  const gate = evaluateGate({ stageId: 'shadow', results });

  assert.strictEqual(gate.passed, false, 'a missing check must not pass');
  assert.strictEqual(gate.missing.length, 1);
});

test('progressive-deployment: an EMPTY result set does not pass the gate', () => {
  const gate = evaluateGate({ stageId: 'shadow', results: [] });

  assert.strictEqual(gate.passed, false);
  assert.strictEqual(
    gate.missing.length,
    STAGE_GATES.shadow.length,
    'every check must be reported missing'
  );
});

test('progressive-deployment: a FAILED check does not pass the gate', () => {
  const results = passingResults('shadow');
  results[0] = { check: results[0].check, outcome: 'fail' };

  const gate = evaluateGate({ stageId: 'shadow', results });

  assert.strictEqual(gate.passed, false);
  assert.strictEqual(gate.failed.length, 1);
});

test('progressive-deployment: a SKIPPED check does not pass the gate', () => {
  // 'skipped' is the shape a CI gate reports when it did not run. It is not
  // a pass, and treating it as one is how a gate silently stops gating.
  for (const outcome of ['skipped', 'unknown', 'PASS', '', null]) {
    const results = passingResults('shadow');
    results[0] = { check: results[0].check, outcome };

    const gate = evaluateGate({ stageId: 'shadow', results });

    assert.strictEqual(
      gate.passed,
      false,
      `outcome "${outcome}" must not pass the gate`
    );
  }
});

test('progressive-deployment: a result for a check the gate does not name does not contribute', () => {
  const results = [
    ...passingResults('shadow'),
    { check: 'some-other-command', outcome: 'pass' }
  ];

  const gate = evaluateGate({ stageId: 'shadow', results });

  assert.strictEqual(
    gate.checks.length,
    STAGE_GATES.shadow.length,
    'the gate reports on its own closed list of checks'
  );
});

test('progressive-deployment: an UNKNOWN stage is refused', () => {
  assert.throws(
    () => evaluateGate({ stageId: 'not-a-stage', results: [] }),
    (err) => err instanceof ProgressiveDeploymentError && err.code === 'UNKNOWN_STAGE'
  );
});

// ---------------------------------------------------------------------------
// 2. The rollback path is part of the gate, at EVERY stage.
// ---------------------------------------------------------------------------

test('progressive-deployment: a complete advance from shadow to evaluate_only', () => {
  const result = evaluateRolloutStage({
    stageId: 'shadow',
    results: passingResults('shadow'),
    rollback: goodRollback()
  });

  assert.strictEqual(result.advanced, true);
  assert.strictEqual(result.from, 'shadow');
  assert.strictEqual(result.to, 'evaluate_only');
});

test('progressive-deployment: an advance with NO rollback is refused', () => {
  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'shadow',
      results: passingResults('shadow')
    }),
    (err) => err instanceof ProgressiveDeploymentError
      && err.code === 'ROLLBACK_INCOMPLETE'
  );
});

test('progressive-deployment: an INCOMPLETE rollback is refused at every stage', () => {
  // Each variant is the COMPLETE rollback with exactly one field removed.
  // The field is removed by DELETING it, not by adding a default — adding a
  // default would repair the defect the test is meant to detect.
  const variants = [
    ['target', (() => {
      const r = goodRollback(); delete r.target; return r;
    })()],
    ['path', (() => {
      const r = goodRollback(); delete r.path; return r;
    })()],
    ['window', (() => {
      const r = goodRollback(); delete r.window; return r;
    })()],
    ['evidenceRecorded', (() => {
      const r = goodRollback(); delete r.evidenceRecorded; return r;
    })()]
  ];

  for (const [missingField, rollback] of variants) {
    for (const stageId of stageOrder()) {
      assert.throws(
        () => evaluateRolloutStage({
          stageId,
          results: passingResults(stageId),
          rollback
        }),
        (err) => err instanceof ProgressiveDeploymentError,
        `stage ${stageId} must refuse a rollback missing ${missingField}`
      );
    }
  }
});

test('progressive-deployment: a rollback that is not recorded in the evidence trail is refused', () => {
  const rollback = { ...goodRollback(), evidenceRecorded: false };

  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'shadow',
      results: passingResults('shadow'),
      rollback
    }),
    (err) => err.code === 'ROLLBACK_INCOMPLETE'
  );
});

test('progressive-deployment: a FAILED gate refuses the advance even with a good rollback', () => {
  const results = passingResults('shadow');
  results[0] = { check: results[0].check, outcome: 'fail' };

  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'shadow',
      results,
      rollback: goodRollback()
    }),
    (err) => err.code === 'GATE_NOT_PASSED'
  );
});

test('progressive-deployment: advancing to canary requires a NAMED cohort', () => {
  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'evaluate_only',
      results: passingResults('evaluate_only'),
      rollback: goodRollback(),
      cohort: { agents: [] }
    }),
    (err) => err.code === 'COHORT_MISSING'
  );
});

test('progressive-deployment: advancing to canary requires a BOUNDED cohort', () => {
  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'evaluate_only',
      results: passingResults('evaluate_only'),
      rollback: goodRollback(),
      cohort: { agents: ['a', 'b'] },
      population: { agents: ['a', 'b'] }
    }),
    (err) => err.code === 'COHORT_NOT_BOUNDED'
  );
});

test('progressive-deployment: advancing to canary succeeds with a bounded cohort', () => {
  const result = evaluateRolloutStage({
    stageId: 'evaluate_only',
    results: passingResults('evaluate_only'),
    rollback: goodRollback(),
    cohort: { agents: ['agent-1'] },
    population: { agents: ['agent-1', 'agent-2', 'agent-3'] }
  });

  assert.strictEqual(result.advanced, true);
  assert.strictEqual(result.to, 'canary');
});

test('progressive-deployment: advancing past the final stage is refused', () => {
  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'enforce',
      results: passingResults('enforce'),
      rollback: goodRollback()
    }),
    (err) => err.code === 'ROLLOUT_COMPLETE'
  );
});

// ---------------------------------------------------------------------------
// 3. The rollback decision is a first-class, checked decision.
// ---------------------------------------------------------------------------

test('progressive-deployment: a rollback with a valid signal names the target and the path', () => {
  const result = evaluateRollback({
    stageId: 'canary',
    rollback: goodRollback(),
    signal: { kind: 'regression', reference: 'incident-123' }
  });

  assert.strictEqual(result.rollback, true);
  assert.strictEqual(result.from, 'canary');
  assert.strictEqual(result.to, 'guard-v2.12.6');
  assert.strictEqual(result.signal.kind, 'regression');
});

test('progressive-deployment: a rollback with NO signal is refused', () => {
  assert.throws(
    () => evaluateRollback({
      stageId: 'canary',
      rollback: goodRollback()
    }),
    (err) => err.code === 'ROLLBACK_SIGNAL_MISSING'
  );
});

test('progressive-deployment: a rollback with an unknown signal kind is refused', () => {
  assert.throws(
    () => evaluateRollback({
      stageId: 'canary',
      rollback: goodRollback(),
      signal: { kind: 'because' }
    }),
    (err) => err.code === 'ROLLBACK_SIGNAL_MISSING'
  );
});

test('progressive-deployment: a rollback with an incomplete path is refused', () => {
  assert.throws(
    () => evaluateRollback({
      stageId: 'canary',
      rollback: { target: 'guard-v2.12.6' },
      signal: { kind: 'incident' }
    }),
    (err) => err.code === 'ROLLBACK_INCOMPLETE'
  );
});

// ---------------------------------------------------------------------------
// 4. Negative controls — the instrument must be able to FAIL.
// ---------------------------------------------------------------------------

test('progressive-deployment: NEGATIVE CONTROL — dropping a check from the gate is DETECTED', () => {
  // The control. If the gate's check list could be silently shortened, a
  // green run would say nothing about the checks that were dropped.
  const original = STAGE_GATES.shadow;
  const shortened = original.slice(0, original.length - 1);

  const results = shortened.map((c) => ({ check: c.check, outcome: 'pass' }));
  const gate = evaluateGate({ stageId: 'shadow', results });

  assert.strictEqual(
    gate.passed,
    false,
    'a gate whose list was shortened must still require the dropped check'
  );
  assert.strictEqual(gate.missing.length, 1);
});

test('progressive-deployment: NEGATIVE CONTROL — a permissive outcome does not pass', () => {
  // The control. A grader that accepted anything but an exact 'pass' would
  // let a 'skipped' gate read as green.
  const permissive = (outcome) => outcome !== 'fail';
  const results = passingResults('shadow');
  results[0] = { check: results[0].check, outcome: 'skipped' };

  assert.strictEqual(
    permissive(results[0].outcome),
    true,
    'the permissive predicate must accept what the shipped gate refuses'
  );
  assert.strictEqual(
    evaluateGate({ stageId: 'shadow', results }).passed,
    false,
    'the shipped gate must refuse it'
  );
});

test('progressive-deployment: NEGATIVE CONTROL — a permissive rollback check is DETECTED', () => {
  // The control. A rollback check that accepted a nameless target would
  // let "revert to the last good version" pass as a rollback path.
  const permissive = (rollback) => Boolean(rollback && rollback.target);

  assert.strictEqual(
    permissive({ target: 'x' }),
    true,
    'the permissive predicate must accept what the shipped check refuses'
  );

  assert.throws(
    () => evaluateRolloutStage({
      stageId: 'shadow',
      results: passingResults('shadow'),
      rollback: { target: 'x' }
    }),
    (err) => err.code === 'ROLLBACK_INCOMPLETE',
    'the shipped check must refuse a nameless rollback path'
  );
});

test('progressive-deployment: the stage table is not empty and each stage names its governing behaviour', () => {
  for (const stage of ROLLOUT_STAGES) {
    assert.strictEqual(
      typeof stage.governs,
      'boolean',
      `stage ${stage.id} does not say whether it governs`
    );
    assert.strictEqual(
      typeof stage.enforces,
      'boolean',
      `stage ${stage.id} does not say whether it enforces`
    );
  }

  // The shadow stage must NOT govern: that is the whole point of it.
  assert.strictEqual(getStage('shadow').governs, false);
  assert.strictEqual(getStage('enforce').governs, true);
});
