// SPDX-License-Identifier: Apache-2.0
// src/compliance/autonomy-levels.js
//
// Earned autonomy lifecycle — the CSA ACP Part 6 L0-L5 model.
//
// ADR-107 §D3. See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md.
//
// The CSA ACP series, Part 6 ("Operationalizing the ACP: Integrating the Agentic
// Trust Framework"), governs "how much autonomy a given agent is granted and how
// that autonomy is earned, promoted and demoted", over the L0-L5 autonomy levels
// defined in Part 1 (AI Agents: Definition, Capabilities and Taxonomy of
// Foundation-Model Agents).
//
// This module is a PURE FUNCTION LIBRARY (no I/O, no clock, no randomness), per
// CONTRIBUTING.md §"Pure functions where possible" (lines 140-142). It reads a signal set; it does not gather one.
//
// TWO PROPERTIES THIS MODULE ENFORCES
// ------------------------------------
//   1. A LEVEL IS A CONJUNCTION, NEVER A SCORE. Every condition for a level must
//      hold SIMULTANEOUSLY. There is no averaging, no weighting, and no
//      threshold. A weighted score would let an agent trade a failed recovery
//      check against a high operation count, and an autonomy level must not be
//      tradeable.
//
//   2. DEMOTION IS IMMEDIATE AND NON-GRACEFUL. Any failure demotes the agent to
//      L0 — not to the level below its current one. An agent that has just
//      failed a control must not keep a level it earned BEFORE that failure, and
//      "one step down" would keep L4 authority for an agent whose recovery
//      check just failed.
//
// EVERY SIGNAL NAMES ITS SOURCE
// Each condition carries the module that produces the signal, so an auditor can
// trace a level decision to the artefact that produced it. A condition with no
// source is a condition nobody can audit.
//
// THE MAPPING IS A PROPOSAL AGAINST A PARTIALLY-READABLE SOURCE
// The CSA ACP Part 6 document that defines the earn/promote/demote rules in
// full is behind a login, so the thresholds below are stated against signals
// AWARE already emits and are explicitly a PROPOSAL. See the ADR's "Deferred
// work" section: the module ships specified and tested, and the enforcement
// wiring is deferred behind its own card.

'use strict';

/**
 * The six autonomy levels, with the CSA-style name for each.
 */
const AutonomyLevel = {
  L0: 'Observe',
  L1: 'Advise',
  L2: 'Act (bounded)',
  L3: 'Act (wide)',
  L4: 'Act (cross-domain)',
  L5: 'Act (unsupervised)'
};

/** The levels in ascending order of autonomy. */
const LEVEL_ORDER = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'];

/**
 * The conditions for each level.
 *
 * Each condition is `{ condition, source, test }` where `test` returns true
 * when the signal set satisfies it. `source` names the module that produces
 * the signal.
 *
 * A level is EARNED when every one of its conditions holds. There is no
 * averaging, no weighting and no threshold: a condition is satisfied or it is
 * not, so an autonomy level cannot be traded against another.
 *
 * WHY THE MODEL IS A CONJUNCTION — AND WHY IT IS NOT AN INHERITANCE
 * The levels are NOT a chain of inherited condition sets, and this table does
 * not inherit by ordering. Measured against this table:
 *
 *   - L2 does not contain L1's `successfulAuditedOperations >= 1`.
 *   - L3 does not contain L2's `successfulAuditedOperations >= 3`.
 *   - L4 does not contain L3's `recoveryPrerequisitesPass === true`.
 *
 * The numeric bounds happen to subsume one another; the recovery-prerequisite
 * condition does not, and L4's condition set has no recovery-prerequisite
 * condition at all.
 *
 * The conjunction property holds anyway, for two reasons that are structural
 * rather than inherited:
 *
 *   1. DOWNWARD EVALUATION. `evaluateAutonomyLevel` walks L5 down to L0 and
 *      stops at the FIRST level whose OWN conditions all hold. A higher level
 *      is therefore awarded only when its whole set holds, and a lower
 *      level's satisfaction never substitutes for a higher level's.
 *   2. THE DEMOTION FLOOR. `DEMOTION_CONDITIONS` is evaluated FIRST and
 *      unconditionally. `recoveryPrerequisitesPass === true` is a demotion
 *      condition, so an agent that fails it is demoted to L0 — which is what
 *      stops L4's condition set, on its own, from letting an agent hold L4
 *      with `recoveryPrerequisitesPass: false`.
 *
 * A level is therefore a conjunction of its own conditions plus a floor that
 * no level may be traded against.
 */
const LEVEL_CONDITIONS = {
  L0: [],
  L1: [
    {
      condition: 'successfulAuditedOperations >= 1',
      source: 'src/audit/decision-logger.js:logDecision',
      test: (s) => s.successfulAuditedOperations >= 1
    }
  ],
  L2: [
    {
      condition: 'successfulAuditedOperations >= 3',
      source: 'src/audit/decision-logger.js:logDecision',
      test: (s) => s.successfulAuditedOperations >= 3
    },
    {
      condition: 'recoveryPrerequisitesPass === true',
      source: 'src/policies/recovery-label.js:narrowRecoveryLabel',
      test: (s) => s.recoveryPrerequisitesPass === true
    }
  ],
  L3: [
    {
      condition: 'successfulAuditedOperations >= 10',
      source: 'src/audit/decision-logger.js:logDecision',
      test: (s) => s.successfulAuditedOperations >= 10
    },
    {
      condition: 'distinctOperationDomains >= 2',
      source: 'src/compliance/evidence-collector.js',
      test: (s) => s.distinctOperationDomains >= 2
    },
    {
      condition: 'recoveryPrerequisitesPass === true',
      source: 'src/policies/recovery-label.js:narrowRecoveryLabel',
      test: (s) => s.recoveryPrerequisitesPass === true
    }
  ],
  L4: [
    {
      condition: 'successfulAuditedOperations >= 10',
      source: 'src/audit/decision-logger.js:logDecision',
      test: (s) => s.successfulAuditedOperations >= 10
    },
    {
      condition: 'distinctOperationDomains >= 2',
      source: 'src/compliance/evidence-collector.js',
      test: (s) => s.distinctOperationDomains >= 2
    },
    {
      condition: 'auditChainVerifications >= 2',
      source: 'src/audit/decision-logger.js:verifyChain',
      test: (s) => s.auditChainVerifications >= 2
    },
    {
      condition: 'levelHeldSinceMs >= 7d',
      source: 'src/compliance/autonomy-levels.js:evaluateAutonomyLevel',
      test: (s) => s.levelHeldSinceMs >= 7 * 24 * 60 * 60 * 1000
    },
    {
      condition: 'ownerGrantRecorded === true',
      source: 'src/agents/registry.js:register',
      test: (s) => s.ownerGrantRecorded === true
    }
  ],
  L5: [
    {
      condition: 'successfulAuditedOperations >= 10',
      source: 'src/audit/decision-logger.js:logDecision',
      test: (s) => s.successfulAuditedOperations >= 10
    },
    {
      condition: 'distinctOperationDomains >= 2',
      source: 'src/compliance/evidence-collector.js',
      test: (s) => s.distinctOperationDomains >= 2
    },
    {
      condition: 'auditChainVerifications >= 2',
      source: 'src/audit/decision-logger.js:verifyChain',
      test: (s) => s.auditChainVerifications >= 2
    },
    {
      condition: 'levelHeldSinceMs >= 7d',
      source: 'src/compliance/autonomy-levels.js:evaluateAutonomyLevel',
      test: (s) => s.levelHeldSinceMs >= 7 * 24 * 60 * 60 * 1000
    },
    {
      condition: 'ownerGrantRecorded === true',
      source: 'src/agents/registry.js:register',
      test: (s) => s.ownerGrantRecorded === true
    },
    {
      condition: 'ownerAttestationRecorded === true',
      source: 'src/agents/attestation-service.js',
      test: (s) => s.ownerAttestationRecorded === true
    }
  ]
};

/**
 * The demotion conditions.
 *
 * ANY of them demotes the agent to L0. They are not a score and they are not
 * weighted by severity.
 */
const DEMOTION_CONDITIONS = [
  {
    condition: 'openDenials === 0',
    source: 'src/audit/decision-logger.js',
    test: (s) => s.openDenials === 0
  },
  {
    condition: 'unresolvedEscalations === 0',
    source: 'src/emergency/',
    test: (s) => s.unresolvedEscalations === 0
  },
  {
    condition: 'identityRevoked === false',
    source: 'src/agents/registry.js:isRevoked',
    test: (s) => s.identityRevoked === false
  },
  {
    condition: 'recoveryPrerequisitesPass === true',
    source: 'src/policies/recovery-label.js:narrowRecoveryLabel',
    test: (s) => s.recoveryPrerequisitesPass === true
  }
];

/**
 * Normalise a signal set, failing closed on anything malformed.
 *
 * A malformed signal set produces a set where NO promotion condition can be
 * satisfied, so the agent earns L0. Absent signals are NOT defaults: they are
 * "unknown", and unknown is not satisfied.
 *
 * @param {Object} [raw] - The raw signal set.
 * @returns {Object} The normalised signal set.
 */
function normaliseSignals(raw) {
  const s = (raw && typeof raw === 'object') ? raw : {};

  const count = (value) => (typeof value === 'number' && Number.isFinite(value)) ? value : 0;
  const bool = (value) => value === true;

  return {
    registered: bool(s.registered),
    successfulAuditedOperations: count(s.successfulAuditedOperations),
    distinctOperationDomains: count(s.distinctOperationDomains),
    openDenials: count(s.openDenials),
    unresolvedEscalations: count(s.unresolvedEscalations),
    recoveryPrerequisitesPass: bool(s.recoveryPrerequisitesPass),
    auditChainVerifications: count(s.auditChainVerifications),
    levelHeldSinceMs: count(s.levelHeldSinceMs),
    ownerGrantRecorded: bool(s.ownerGrantRecorded),
    ownerAttestationRecorded: bool(s.ownerAttestationRecorded),
    identityRevoked: bool(s.identityRevoked)
  };
}

/**
 * Does the signal set trip any demotion condition?
 *
 * @param {Object} [raw] - The signal set.
 * @returns {boolean} True when the agent must be demoted.
 */
function isDemotionSignal(raw) {
  const s = normaliseSignals(raw);
  return DEMOTION_CONDITIONS.some((c) => !c.test(s));
}

/**
 * Evaluate the demotion of an agent.
 *
 * @param {Object} args
 * @param {string} [args.currentLevel] - The agent's current level.
 * @param {Object} [args.signals] - The signal set.
 * @returns {Object} `{ demoted, targetLevel, reasons }`.
 */
function evaluateDemotion({ currentLevel = 'L0', signals } = {}) {
  const s = normaliseSignals(signals);
  const reasons = DEMOTION_CONDITIONS
    .filter((c) => !c.test(s))
    .map((c) => ({ condition: c.condition, source: c.source }));

  if (reasons.length === 0) {
    return { demoted: false, targetLevel: currentLevel, reasons: [] };
  }

  // Demotion is non-graceful: the floor is L0, never "one step down".
  return { demoted: true, targetLevel: 'L0', reasons };
}

/**
 * Evaluate the promotion of an agent.
 *
 * A promotion is refused when ANY demotion signal is present, even if every
 * promotion condition holds. The two are evaluated independently and the
 * demotion wins.
 *
 * @param {Object} args
 * @param {string} [args.currentLevel] - The agent's current level.
 * @param {Object} [args.signals] - The signal set.
 * @returns {Object} `{ promoted, targetLevel, unmetConditions, demotion }`.
 */
function evaluatePromotion({ currentLevel = 'L0', signals } = {}) {
  const demotion = evaluateDemotion({ currentLevel, signals });

  if (demotion.demoted) {
    return {
      promoted: false,
      targetLevel: demotion.targetLevel,
      unmetConditions: [],
      demotion
    };
  }

  const s = normaliseSignals(signals);
  const currentIndex = LEVEL_ORDER.indexOf(currentLevel);

  // Promotion targets the highest level whose conditions all hold, and only
  // ever a level ABOVE the current one.
  let target = LEVEL_ORDER[0];

  for (const level of [...LEVEL_ORDER].reverse()) {
    const conditions = LEVEL_CONDITIONS[level];
    const failed = conditions.filter((c) => !c.test(s));
    if (failed.length === 0) {
      target = level;
      break;
    }
  }

  const targetIndex = LEVEL_ORDER.indexOf(target);
  const promoted = targetIndex > currentIndex;

  // The report must name what stands between the agent and the NEXT level it
  // could reach. It is the SAME set `evaluateAutonomyLevel` reports, computed
  // by the same helper, so the two reports cannot drift apart.
  //
  // It is computed from the earned target rather than from the loop's
  // last-failing level: the last-failing level is the highest NEAR-MISS, which
  // for an agent already at its maximum reachable level is a level it has
  // already passed, not the level it is trying to reach.
  const { unmetConditions } = unmetConditionsForNextLevel(target, s);

  return {
    promoted,
    targetLevel: promoted ? target : currentLevel,
    unmetConditions,
    demotion
  };
}

/**
 * The unmet conditions of the level immediately above `level`.
 *
 * This is the set an operator needs to see to promote an agent: it names the
 * conditions that stand between the agent and its next level.
 *
 * `evaluateAutonomyLevel` and `evaluatePromotion` both report this set, so
 * the computation lives here once. Two copies of this rule is how the two
 * reports drift apart — and they did: `evaluatePromotion` returned an empty
 * set for every promotion that was not to L2/L3.
 *
 * @param {string} level - The level the agent holds.
 * @param {Object} s - The normalised signal set.
 * @returns {Object} `{ nextLevel, unmetConditions }`. `nextLevel` is null at
 *   the top level, and the unmet set is empty there.
 */
function unmetConditionsForNextLevel(level, s) {
  const index = LEVEL_ORDER.indexOf(level);
  const nextLevel = index < LEVEL_ORDER.length - 1 ? LEVEL_ORDER[index + 1] : null;

  const unmetConditions = nextLevel
    ? LEVEL_CONDITIONS[nextLevel]
      .filter((c) => !c.test(s))
      .map((c) => ({ condition: c.condition, source: c.source }))
    : [];

  return { nextLevel, unmetConditions };
}

/**
 * Evaluate an agent's earned autonomy level.
 *
 * @param {Object} [raw] - The signal set.
 * @returns {Object} `{ level, levelName, demoted, demotionReasons,
 *   unmetConditions, nextLevel }`.
 */
function evaluateAutonomyLevel(raw) {
  const s = normaliseSignals(raw);

  // Demotion is evaluated FIRST and unconditionally. A demoted agent earns L0
  // regardless of how many successful operations it has recorded.
  const demotion = evaluateDemotion({ currentLevel: 'L0', signals: s });

  if (demotion.demoted) {
    return {
      level: 'L0',
      levelName: AutonomyLevel.L0,
      demoted: true,
      demotionReasons: demotion.reasons,
      unmetConditions: [],
      nextLevel: null
    };
  }

  // An unregistered agent earns nothing above L0.
  if (!s.registered) {
    return {
      level: 'L0',
      levelName: AutonomyLevel.L0,
      demoted: false,
      demotionReasons: [],
      unmetConditions: LEVEL_CONDITIONS.L1.map((c) => ({ condition: c.condition, source: c.source })),
      nextLevel: 'L1'
    };
  }

  // The highest level whose conditions ALL hold.
  let earned = 'L0';

  for (const level of [...LEVEL_ORDER].reverse()) {
    const conditions = LEVEL_CONDITIONS[level];
    const failed = conditions.filter((c) => !c.test(s));
    if (failed.length === 0) {
      earned = level;
      break;
    }
  }

  // The report names what stands between the agent and its NEXT level. It is
  // the unmet set of the level immediately above the earned one — which is
  // exactly the set an operator needs to see to promote the agent.
  const { nextLevel, unmetConditions } = unmetConditionsForNextLevel(earned, s);

  return {
    level: earned,
    levelName: AutonomyLevel[earned],
    demoted: false,
    demotionReasons: [],
    unmetConditions,
    nextLevel
  };
}

module.exports = {
  AutonomyLevel,
  LEVEL_ORDER,
  LEVEL_CONDITIONS,
  DEMOTION_CONDITIONS,
  evaluateAutonomyLevel,
  evaluatePromotion,
  evaluateDemotion,
  isDemotionSignal,
  normaliseSignals
};
