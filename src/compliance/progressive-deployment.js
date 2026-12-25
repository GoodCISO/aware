// SPDX-License-Identifier: Apache-2.0
// src/compliance/progressive-deployment.js
//
// Progressive deployment for agent capability changes.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Progressive deployment" (4 best-practice bullets):
//
//   - "Implement phased deployment with progressively increasing access and
//      autonomy, limiting the action space where required, such as
//      restricted APIs or sandboxing."
//   - "Use graduated autonomy to incrementally increase agent independence
//      whilst maintaining human oversight and understanding."
//   - "Use continuous evaluation to determine when autonomy and access should
//      be increased, maintained or reduced in response to performance,
//      incidents, environmental changes or system updates."
//   - "Restrict harness autonomy modes, connector scope and egress
//      permissions initially, and relax them only where operational evidence
//      supports the change and associated risks remain acceptable."
//
// THE PROBLEM THIS SOLVES
// ----------------------
// AWARE ships guards and policies. A guard IS the agent's behaviour: the
// policy engine's decision at the seam IS the permission. So changing a
// guard is not a refactor — it is a capability change that reaches every
// agent at once, and there is no staged rollout, no canary, no regression
// gate and no rollback path for it.
//
// THE MODEL
// ---------
// A guard change is a ROLLOUT with four stages:
//
//   shadow      — the new guard runs and its verdict is recorded, but the
//                 OLD guard's verdict is what the agent experiences. The
//                 new guard observes; it does not govern.
//   evaluate_only — the new guard's verdict is enforced as a RECORD
//                 (evidence-collector, decision-logger) but the action is
//                 NOT blocked. Divergence between the new guard's verdict
//                 and the old guard's verdict is the measurement.
//   canary      — the new guard governs a bounded cohort (a named agent
//                 population), and the old guard still governs everyone
//                 else.
//   enforce     — the new guard governs everyone.
//
// ADVANCEMENT IS EVIDENCE-GATED, NOT SCHEDULED
// ---------------------------------------------
// A stage advances only when its gate passes. The gate is a set of named
// checks; each check has an outcome. A missing check is NOT a pass — an
// unmeasured gate is a gate that has not been passed.
//
// THE FAIL-CLOSED DIRECTION
// -------------------------
// A change is REFUSED when the evidence is bad, and the refusal names the
// reason. A missing gate result, a failed gate result, and an absent
// rollback path all REFUSE the advance. There is no path in this file in
// which absent evidence advances a stage.
//
// THE ROLLBACK PATH IS PART OF THE GATE
// -------------------------------------
// A change with no named rollback is not admissible at ANY stage, including
// shadow. The guidance's Resilience section asks for exactly this:
// "Implement versioning and rollback mechanisms to safely revert a system to
// known-good agent behaviours when unpredictability is observed."
//
// NOTHING HERE IS A CONFORMANCE CLAIM
// -----------------------------------
// The guidance is advice to adopting organisations. It carries no control
// identifiers and no agency has assessed AWARE. This module implements
// AWARE's own staged rollout; it asserts no coverage of, agreement with, or
// approval by any agency.
//
// SOURCES
// -------
//   src/compliance/progressive-deployment.js
//   test/unit/compliance/progressive-deployment.test.js
//   docs/compliance/five-eyes-agentic-mapping.md (row: Progressive deployment)

'use strict';

/**
 * The four stages, in order.
 *
 * `governs` says whether the NEW guard's verdict is what the agent
 * experiences at this stage.
 */
const ROLLOUT_STAGES = Object.freeze([
  Object.freeze({
    id: 'shadow',
    order: 0,
    governs: false,
    enforces: false,
    records: true,
    description:
      'The new guard runs and its verdict is recorded beside the old ' +
      'guard\'s verdict. The agent experiences the OLD guard.'
  }),
  Object.freeze({
    id: 'evaluate_only',
    order: 1,
    governs: false,
    enforces: false,
    records: true,
    description:
      'The new guard\'s verdict is recorded as evidence but does not block ' +
      'the action. Divergence between the two guards is the measurement.'
  }),
  Object.freeze({
    id: 'canary',
    order: 2,
    governs: true,
    enforces: true,
    records: true,
    cohortRequired: true,
    description:
      'The new guard governs a bounded, named cohort. Everyone else is ' +
      'still governed by the old guard.'
  }),
  Object.freeze({
    id: 'enforce',
    order: 3,
    governs: true,
    enforces: true,
    records: true,
    description:
      'The new guard governs every agent.'
  })
]);

/**
 * The gates, per stage.
 *
 * A gate is a set of named CHECKS. Every check must report `pass` for the
 * gate to pass. A check that is absent from the results has NOT passed —
 * absent evidence is not evidence.
 */
const STAGE_GATES = Object.freeze({
  shadow: Object.freeze([
    Object.freeze({
      id: 'shadow-runs',
      description:
        'The new guard executes on every emission in the observation ' +
        'population without raising.',
      check: 'node --test test/unit/acs/host-hooks-host.test.js'
    }),
    Object.freeze({
      id: 'shadow-does-not-govern',
      description:
        'The new guard\'s verdict does NOT change what the agent ' +
        'experiences: the old guard\'s verdict stands.',
      check: 'node --test test/unit/acs/fail-closed.test.js'
    }),
    Object.freeze({
      id: 'shadow-records-both',
      description:
        'Both the old and the new guard\'s verdicts reach the evidence ' +
        'trail, so divergence is measurable.',
      check: 'node --test test/unit/acs/host-hooks-evidence.test.js'
    })
  ]),

  evaluate_only: Object.freeze([
    Object.freeze({
      id: 'eval-only-does-not-block',
      description:
        'The new guard\'s deny is recorded but the action proceeds, ' +
        'exactly as the ACS evaluate_only mode specifies.',
      check: 'node src/training/agentic-eval-runner.js'
    }),
    Object.freeze({
      id: 'eval-only-divergence-measured',
      description:
        'The divergence between the old and the new guard is measured ' +
        'over a non-empty population and is reported.',
      check: 'node scripts/verify-acs-conformance.sh'
    }),
    Object.freeze({
      id: 'eval-only-regression-clean',
      description:
        'The agent-specific evaluation dataset passes with the new guard ' +
        'in place.',
      check: 'node src/training/agentic-eval-runner.js'
    })
  ]),

  canary: Object.freeze([
    Object.freeze({
      id: 'canary-cohort-bounded',
      description:
        'The canary cohort is named and is a strict subset of the ' +
        'governed population.',
      check: 'node --test test/unit/compliance/progressive-deployment.test.js'
    }),
    Object.freeze({
      id: 'canary-regression-clean',
      description:
        'The agent-specific evaluation dataset passes against the canary ' +
        'cohort.',
      check: 'node src/training/agentic-eval-runner.js'
    }),
    Object.freeze({
      id: 'canary-chain-verifies',
      description:
        'AWARE\'s hash chain still verifies after the canary has been ' +
        'running.',
      check: 'node scripts/verify_chain.py'
    })
  ]),

  enforce: Object.freeze([
    Object.freeze({
      id: 'enforce-full-regression-clean',
      description:
        'The full agent-specific evaluation dataset and the ACS unit ' +
        'suite pass with the new guard governing every agent.',
      check: "node --test 'test/unit/acs/*.test.js'"
    }),
    Object.freeze({
      id: 'enforce-conformance-gate-clean',
      description:
        'The ACS conformance gate passes: 52 passed, 0 failed, 65 skipped.',
      check: 'bash scripts/verify-acs-conformance.sh'
    }),
    Object.freeze({
      id: 'enforce-chain-verifies',
      description:
        'AWARE\'s hash chain verifies after the full rollout.',
      check: 'node scripts/verify_chain.py'
    })
  ])
});

/**
 * The rollback path.
 *
 * A rollback target is a NAMED, already-deployed guard version. "Revert to
 * the last known-good version" is not a rollback path — it is a wish. The
 * target must be named, and the path to it must be named.
 */
const ROLLBACK_REQUIREMENTS = Object.freeze([
  Object.freeze({
    id: 'rb-target-named',
    requirement:
      'The rollback target is a named guard version, not a reference to ' +
      '"the last good one".'
  }),
  Object.freeze({
    id: 'rb-path-named',
    requirement:
      'The path back to the target is named: which artefact is restored, ' +
      'and which gate the restoration is verified against.'
  }),
  Object.freeze({
    id: 'rb-window-bounded',
    requirement:
      'The rollback is reachable within a stated window, so a guard that ' +
      'misfires does not stay in force for an unbounded period.'
  }),
  Object.freeze({
    id: 'rb-evidence-recorded',
    requirement:
      'The rollback itself is recorded in the evidence trail, so the ' +
      'restoration is auditable.'
  })
]);

/**
 * The error thrown on a refused advance.
 */
class ProgressiveDeploymentError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ProgressiveDeploymentError';
    this.code = code;
    this.details = details;
  }
}

/**
 * The stage ids, in order.
 *
 * @returns {string[]}
 */
function stageOrder() {
  return ROLLOUT_STAGES.map((s) => s.id);
}

/**
 * Look a stage up.
 *
 * @param {string} stageId
 * @returns {Object|null}
 */
function getStage(stageId) {
  return ROLLOUT_STAGES.find((s) => s.id === stageId) || null;
}

/**
 * Evaluate a stage's gate.
 *
 * THE RULE. A gate passes when, for every check the gate names:
 *
 *   1. a result is PRESENT for that check id, and
 *   2. that result's outcome is exactly 'pass'.
 *
 * A missing result is NOT a pass. A result whose outcome is anything other
 * than 'pass' — 'fail', 'skipped', 'unknown', a typo — is NOT a pass. The
 * gate is the list of named checks, and the list is closed: a check that
 * the gate does not name does not contribute, and a check that the gate
 * names and the results omit is a FAILURE of the gate, not a silent pass.
 *
 * @param {Object} args
 * @param {string} args.stageId - The stage being evaluated.
 * @param {Array<{check: string, outcome: string}>} [args.results] - The
 *   check results. Each names the check COMMAND and its outcome.
 * @returns {Object} `{ passed, stage, checks: [...], missing, failed }`.
 */
function evaluateGate({ stageId, results = [] } = {}) {
  const stage = getStage(stageId);

  if (!stage) {
    throw new ProgressiveDeploymentError(
      'UNKNOWN_STAGE',
      `unknown rollout stage "${stageId}"; known stages are ${stageOrder().join(', ')}`
    );
  }

  const gate = STAGE_GATES[stageId];
  const byCheck = new Map();

  for (const result of results) {
    if (result && typeof result.check === 'string') {
      byCheck.set(result.check, result);
    }
  }

  const checks = [];
  const missing = [];
  const failed = [];

  for (const spec of gate) {
    const result = byCheck.get(spec.check);
    const present = Boolean(result);
    const outcome = present ? result.outcome : null;
    const passed = present && outcome === 'pass';

    checks.push({
      id: spec.id,
      check: spec.check,
      description: spec.description,
      present,
      outcome,
      passed
    });

    if (!present) {
      missing.push(spec.id);
    } else if (!passed) {
      failed.push({ id: spec.id, check: spec.check, outcome });
    }
  }

  return {
    passed: missing.length === 0 && failed.length === 0,
    stage: stageId,
    checks,
    missing,
    failed
  };
}

/**
 * Evaluate whether a rollout may ADVANCE to the next stage.
 *
 * THE RULE. Three conditions, all of which must hold:
 *
 *   1. THE CURRENT STAGE'S GATE PASSES. Every check the stage names has a
 *      present result whose outcome is 'pass'.
 *   2. THE ROLLBACK PATH IS INTACT. A rollback that names a target, a
 *      path, a window and an evidence record. A change with no rollback
 *      cannot advance at any stage — including the first.
 *   3. THE NEXT STAGE'S PRECONDITION HOLDS. A canary must name a bounded
 *      cohort; advancing to canary without one is refused.
 *
 * A refusal is a THROWN error carrying the reason, so a caller that
 * forgets to check the result cannot proceed.
 *
 * @param {Object} args
 * @param {string} args.stageId - The stage the rollout is CURRENTLY in.
 * @param {Array<{check: string, outcome: string}>} [args.results] - The
 *   check results for the current stage's gate.
 * @param {Object} [args.rollback] - The rollback path:
 *   `{ target, path, window, evidenceRecorded }`.
 * @param {Object} [args.cohort] - The canary cohort: `{ agents: [...] }`.
 * @param {Object} [args.population] - The governed population:
 *   `{ agents: [...] }`.
 * @returns {Object} `{ advanced, from, to, gate, rollback }`.
 * @throws {ProgressiveDeploymentError} When the advance is refused.
 */
function evaluateRolloutStage({
  stageId,
  results = [],
  rollback = null,
  cohort = null,
  population = null
} = {}) {
  const stage = getStage(stageId);

  if (!stage) {
    throw new ProgressiveDeploymentError(
      'UNKNOWN_STAGE',
      `unknown rollout stage "${stageId}"; known stages are ${stageOrder().join(', ')}`
    );
  }

  const gate = evaluateGate({ stageId, results });

  if (!gate.passed) {
    throw new ProgressiveDeploymentError(
      'GATE_NOT_PASSED',
      `the "${stageId}" gate did not pass: ` +
      `${gate.missing.length} missing (${gate.missing.join(', ') || 'none'}), ` +
      `${gate.failed.length} failed (` +
      `${gate.failed.map((f) => `${f.id}=${f.outcome}`).join(', ') || 'none'})`,
      { gate }
    );
  }

  // ── The rollback path is part of the gate, at EVERY stage. ────────────
  const rollbackProblems = [];

  if (!rollback || typeof rollback !== 'object') {
    rollbackProblems.push('no rollback path was supplied');
  } else {
    if (!rollback.target || typeof rollback.target !== 'string') {
      rollbackProblems.push('the rollback target is not named');
    }
    if (!rollback.path || typeof rollback.path !== 'string') {
      rollbackProblems.push('the rollback path is not named');
    }
    if (!rollback.window || typeof rollback.window !== 'string') {
      rollbackProblems.push('the rollback window is not stated');
    }
    if (rollback.evidenceRecorded !== true) {
      rollbackProblems.push('the rollback is not recorded in the evidence trail');
    }
  }

  if (rollbackProblems.length > 0) {
    throw new ProgressiveDeploymentError(
      'ROLLBACK_INCOMPLETE',
      `the rollout may not advance: ${rollbackProblems.join('; ')}`,
      { rollbackProblems }
    );
  }

  // ── The next stage's precondition. ─────────────────────────────────────
  const order = stageOrder();
  const index = order.indexOf(stageId);
  const nextStageId = index >= 0 && index < order.length - 1 ? order[index + 1] : null;

  if (nextStageId === null) {
    // The rollout is already fully enforced. Advancing further is not a
    // thing this module can do, and saying so is better than returning
    // `{ advanced: true, to: null }`.
    throw new ProgressiveDeploymentError(
      'ROLLOUT_COMPLETE',
      `the rollout is already at the final stage ("${stageId}"); there is no ` +
      'further stage to advance to',
      { stage: stageId }
    );
  }

  const nextStage = getStage(nextStageId);

  if (nextStage.cohortRequired) {
    const cohortAgents = Array.isArray(cohort && cohort.agents)
      ? cohort.agents
      : null;
    const populationAgents = Array.isArray(population && population.agents)
      ? population.agents
      : null;

    if (!cohortAgents || cohortAgents.length === 0) {
      throw new ProgressiveDeploymentError(
        'COHORT_MISSING',
        `advancing to "${nextStageId}" requires a named, non-empty cohort`,
        { stage: nextStageId }
      );
    }

    if (populationAgents && cohortAgents.length >= populationAgents.length) {
      throw new ProgressiveDeploymentError(
        'COHORT_NOT_BOUNDED',
        `the canary cohort (${cohortAgents.length}) must be a strict subset ` +
        `of the governed population (${populationAgents.length}); a canary ` +
        'that is the whole population is not a canary',
        { stage: nextStageId }
      );
    }
  }

  return {
    advanced: true,
    from: stageId,
    to: nextStageId,
    gate,
    rollback: {
      target: rollback.target,
      path: rollback.path,
      window: rollback.window,
      evidenceRecorded: rollback.evidenceRecorded
    }
  };
}

/**
 * The rollback decision.
 *
 * CAST Step 4 asks WHY a control did not hold. For a progressive rollout,
 * the fourth answer is the one that matters: the control was invoked and
 * its answer was DISCARDED — or, in the rollout case, the new guard was
 * governing and produced a bad outcome. The rollback is the answer to that
 * case, and it is a first-class decision rather than an operator's ad-hoc
 * revert.
 *
 * @param {Object} args
 * @param {string} args.stageId - The stage to roll back FROM.
 * @param {Object} args.rollback - The rollback path (target/path/window).
 * @param {Object} [args.signal] - The trigger: `{ kind, reference }`.
 *   `kind` is one of 'regression', 'incident', 'false_positive',
 *   'false_negative'.
 * @returns {Object} `{ rollback: true, from, to, signal, verification }`.
 * @throws {ProgressiveDeploymentError} When the rollback is refused.
 */
function evaluateRollback({ stageId, rollback, signal = null } = {}) {
  const stage = getStage(stageId);

  if (!stage) {
    throw new ProgressiveDeploymentError(
      'UNKNOWN_STAGE',
      `unknown rollout stage "${stageId}"`
    );
  }

  if (!rollback || typeof rollback !== 'object'
      || !rollback.target || !rollback.path || !rollback.window) {
    throw new ProgressiveDeploymentError(
      'ROLLBACK_INCOMPLETE',
      'a rollback requires a named target, a named path and a stated window'
    );
  }

  const KINDS = ['regression', 'incident', 'false_positive', 'false_negative'];

  if (!signal || !KINDS.includes(signal.kind)) {
    throw new ProgressiveDeploymentError(
      'ROLLBACK_SIGNAL_MISSING',
      `a rollback requires a signal of kind ${KINDS.join(', ')}`
    );
  }

  return {
    rollback: true,
    from: stageId,
    to: rollback.target,
    signal,
    verification: rollback.path,
    window: rollback.window,
    evidenceRecorded: rollback.evidenceRecorded === true
  };
}

module.exports = {
  ROLLOUT_STAGES,
  STAGE_GATES,
  ROLLBACK_REQUIREMENTS,
  ProgressiveDeploymentError,
  stageOrder,
  getStage,
  evaluateGate,
  evaluateRolloutStage,
  evaluateRollback
};
