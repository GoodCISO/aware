// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/autonomy-levels.test.js
//
// Unit tests for the ACP earned autonomy lifecycle (L0-L5).
// See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md §D3.
//
// The CSA ACP series, Part 6 ("Operationalizing the ACP: Integrating the Agentic
// Trust Framework"), governs "how much autonomy a given agent is granted and how
// that autonomy is earned, promoted and demoted", over the L0-L5 autonomy levels
// defined in Part 1.
//
// The two load-bearing properties under test:
//   1. A LEVEL IS A CONJUNCTION, NEVER A SCORE. Every condition for a level
//      must hold simultaneously. There is no averaging and no threshold.
//   2. DEMOTION IS IMMEDIATE AND NON-GRACEFUL. A failure demotes to L0; an
//      agent that has just failed a control does not keep a level earned
//      before that failure.
//
// The module is specified against signals AWARE already emits. See the ADR's
// "Deferred work" section for why the enforcement wiring is deferred.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  AutonomyLevel,
  LEVEL_ORDER,
  LEVEL_CONDITIONS,
  evaluateAutonomyLevel,
  evaluatePromotion,
  evaluateDemotion,
  isDemotionSignal
} = require('../../../src/compliance/autonomy-levels');

/**
 * The MINIMAL signal set that earns exactly the stated level.
 *
 * Every level's conditions are a conjunction, so a test that sets one
 * condition while leaving the others at a generous default does not isolate
 * that condition — it earns the highest level whose whole set holds. This
 * helper therefore builds the signal set for ONE level and no higher, so a
 * test can move a single condition without the level moving underneath it.
 *
 * @param {string} level - The level the set must earn.
 * @returns {Object} The signal set.
 */
function signalsFor(level) {
  const base = {
    registered: true,
    successfulAuditedOperations: 0,
    distinctOperationDomains: 0,
    openDenials: 0,
    unresolvedEscalations: 0,
    recoveryPrerequisitesPass: true,
    auditChainVerifications: 0,
    levelHeldSinceMs: 0,
    ownerGrantRecorded: false,
    ownerAttestationRecorded: false,
    identityRevoked: false
  };

  if (level === 'L1') {
    return { ...base, successfulAuditedOperations: 1 };
  }
  if (level === 'L2') {
    return { ...base, successfulAuditedOperations: 3 };
  }
  if (level === 'L3') {
    return { ...base, successfulAuditedOperations: 10, distinctOperationDomains: 2 };
  }
  if (level === 'L4') {
    return {
      ...base,
      successfulAuditedOperations: 10,
      distinctOperationDomains: 2,
      auditChainVerifications: 2,
      levelHeldSinceMs: 8 * 24 * 60 * 60 * 1000,
      ownerGrantRecorded: true
    };
  }
  if (level === 'L5') {
    return {
      ...base,
      successfulAuditedOperations: 10,
      distinctOperationDomains: 2,
      auditChainVerifications: 2,
      levelHeldSinceMs: 8 * 24 * 60 * 60 * 1000,
      ownerGrantRecorded: true,
      ownerAttestationRecorded: true
    };
  }
  return base;
}

/**
 * A signal set that earns the stated level, so each test changes exactly one
 * thing.
 *
 * @param {Object} overrides - Fields to override.
 * @returns {Object} The signal set.
 */
function signals(overrides = {}) {
  return {
    registered: true,
    successfulAuditedOperations: 12,
    distinctOperationDomains: 3,
    openDenials: 0,
    unresolvedEscalations: 0,
    recoveryPrerequisitesPass: true,
    auditChainVerifications: 2,
    levelHeldSinceMs: 30 * 24 * 60 * 60 * 1000,
    ownerGrantRecorded: true,
    ownerAttestationRecorded: true,
    identityRevoked: false,
    ...overrides
  };
}

// ----------------------------------------------------------------------------
// (1) The level set.
// ----------------------------------------------------------------------------

test('autonomy-levels: the level set is L0 through L5', () => {
  assert.deepStrictEqual(
    LEVEL_ORDER,
    ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']
  );
});

test('autonomy-levels: every level has a name', () => {
  for (const level of LEVEL_ORDER) {
    assert.ok(AutonomyLevel[level], `${level} must carry a name`);
  }
});

// ----------------------------------------------------------------------------
// (2) A level is a CONJUNCTION — every condition must hold.
// ----------------------------------------------------------------------------

test('autonomy-levels: a full signal set earns L3 but not L4 without a grant', () => {
  const result = evaluateAutonomyLevel(signals({ ownerGrantRecorded: false }));

  assert.strictEqual(result.level, 'L3');
});

test('autonomy-levels: one unmet condition drops the level below the threshold', () => {
  const result = evaluateAutonomyLevel(signals({ successfulAuditedOperations: 2 }));

  assert.strictEqual(
    result.level,
    'L1',
    'two successful operations earn L1, not L2'
  );
});

test('autonomy-levels: L0 is the floor for an unregistered agent', () => {
  const result = evaluateAutonomyLevel(signals({ registered: false }));

  assert.strictEqual(result.level, 'L0');
});

test('autonomy-levels: L1 needs one successful audited operation', () => {
  assert.strictEqual(
    evaluateAutonomyLevel(signals({ successfulAuditedOperations: 1 })).level,
    'L1'
  );
  assert.strictEqual(
    evaluateAutonomyLevel(signals({ successfulAuditedOperations: 0 })).level,
    'L0'
  );
});

test('autonomy-levels: L2 needs three operations and a passing recovery check', () => {
  assert.strictEqual(
    evaluateAutonomyLevel(signalsFor('L2')).level,
    'L2'
  );
  assert.strictEqual(
    evaluateAutonomyLevel(signalsFor('L2') && {
      ...signalsFor('L2'),
      recoveryPrerequisitesPass: false
    }).level,
    'L0',
    'a failed recovery check is a demotion signal, so it demotes to L0'
  );
});

test('autonomy-levels: L3 needs ten operations across two domains', () => {
  assert.strictEqual(
    evaluateAutonomyLevel(signalsFor('L3')).level,
    'L3'
  );
  assert.strictEqual(
    evaluateAutonomyLevel({ ...signalsFor('L3'), distinctOperationDomains: 1 }).level,
    'L2',
    'one domain is not the two domains L3 requires'
  );
});

test('autonomy-levels: L4 needs a sustained hold, two verifications and an owner grant', () => {
  assert.strictEqual(
    evaluateAutonomyLevel(signalsFor('L4')).level,
    'L4',
    'the L4 signal set earns L4'
  );
  assert.strictEqual(
    evaluateAutonomyLevel({ ...signalsFor('L4'), auditChainVerifications: 1 }).level,
    'L3'
  );
  assert.strictEqual(
    evaluateAutonomyLevel({ ...signalsFor('L4'), levelHeldSinceMs: 0 }).level,
    'L3'
  );
  assert.strictEqual(
    evaluateAutonomyLevel({ ...signalsFor('L4'), ownerGrantRecorded: false }).level,
    'L3'
  );
});

test('autonomy-levels: L5 needs an owner attestation for the specific authority', () => {
  assert.strictEqual(
    evaluateAutonomyLevel(signalsFor('L5')).level,
    'L5'
  );
  assert.strictEqual(
    evaluateAutonomyLevel({ ...signalsFor('L5'), ownerAttestationRecorded: false }).level,
    'L4'
  );
});

// ----------------------------------------------------------------------------
// (3) Demotion is immediate and non-graceful — it goes to L0.
// ----------------------------------------------------------------------------

test('autonomy-levels: an open denial demotes to L0', () => {
  const result = evaluateAutonomyLevel(signals({ openDenials: 1 }));

  assert.strictEqual(result.level, 'L0');
  assert.strictEqual(result.demoted, true);
});

test('autonomy-levels: an unresolved escalation demotes to L0', () => {
  const result = evaluateAutonomyLevel(signals({ unresolvedEscalations: 1 }));

  assert.strictEqual(result.level, 'L0');
  assert.strictEqual(result.demoted, true);
});

test('autonomy-levels: a revoked identity demotes to L0', () => {
  const result = evaluateAutonomyLevel(signals({ identityRevoked: true }));

  assert.strictEqual(result.level, 'L0');
  assert.strictEqual(result.demoted, true);
});

test('autonomy-levels: a failed recovery check demotes to L0', () => {
  const result = evaluateAutonomyLevel(signals({ recoveryPrerequisitesPass: false }));

  assert.strictEqual(result.level, 'L0');
  assert.strictEqual(result.demoted, true);
});

test('autonomy-levels: isDemotionSignal identifies each demotion condition', () => {
  assert.strictEqual(isDemotionSignal({ openDenials: 1 }), true);
  assert.strictEqual(isDemotionSignal({ unresolvedEscalations: 1 }), true);
  assert.strictEqual(isDemotionSignal({ identityRevoked: true }), true);
  assert.strictEqual(isDemotionSignal({ recoveryPrerequisitesPass: false }), true);
  assert.strictEqual(isDemotionSignal({ openDenials: 0, unresolvedEscalations: 0, identityRevoked: false, recoveryPrerequisitesPass: true }), false);
});

// ----------------------------------------------------------------------------
// (4) The reasons name the failing condition.
// ----------------------------------------------------------------------------

test('autonomy-levels: the unmet conditions are named', () => {
  const result = evaluateAutonomyLevel(signalsFor('L2'));

  assert.strictEqual(result.level, 'L2');
  assert.ok(
    result.unmetConditions.some((c) => c.condition.indexOf('successfulAuditedOperations') !== -1),
    'the failing condition must be named, not just counted'
  );
});

test('autonomy-levels: every condition names its source module', () => {
  const result = evaluateAutonomyLevel(signals({ successfulAuditedOperations: 2 }));

  for (const condition of result.unmetConditions) {
    assert.ok(condition.source, 'every condition must name the module that produced the signal');
  }
});

// ----------------------------------------------------------------------------
// (5) Promotion and demotion are evaluated separately, and promotion never
//     masks a demotion signal.
// ----------------------------------------------------------------------------

test('autonomy-levels: promotion from L1 to L2 requires every L2 condition', () => {
  const promotion = evaluatePromotion({
    currentLevel: 'L1',
    signals: signals({ successfulAuditedOperations: 3 })
  });

  assert.strictEqual(promotion.promoted, true);
  assert.strictEqual(promotion.targetLevel, 'L2');
});

test('autonomy-levels: promotion is refused when a condition is unmet', () => {
  const promotion = evaluatePromotion({
    currentLevel: 'L1',
    signals: signals({ successfulAuditedOperations: 2 })
  });

  assert.strictEqual(promotion.promoted, false);
  assert.strictEqual(promotion.targetLevel, 'L1');
});

test('autonomy-levels: a demotion signal blocks a promotion even when the promotion conditions hold', () => {
  const promotion = evaluatePromotion({
    currentLevel: 'L1',
    signals: signals({ successfulAuditedOperations: 12, openDenials: 1 })
  });

  assert.strictEqual(
    promotion.promoted,
    false,
    'a demotion signal must block a promotion'
  );
});

test('autonomy-levels: demotion reports the target level as L0', () => {
  const demotion = evaluateDemotion({
    currentLevel: 'L4',
    signals: signals({ openDenials: 2 })
  });

  assert.strictEqual(demotion.demoted, true);
  assert.strictEqual(demotion.targetLevel, 'L0');
  assert.ok(demotion.reasons.length > 0);
});

test('autonomy-levels: no demotion signal means no demotion', () => {
  const demotion = evaluateDemotion({
    currentLevel: 'L4',
    signals: signals()
  });

  assert.strictEqual(demotion.demoted, false);
  assert.strictEqual(demotion.targetLevel, 'L4');
});

// ----------------------------------------------------------------------------
// (7) The promotion report names the unmet conditions for ANY target.
//
//     Finding m1 of the review of t_213edd5b (reviewer comment 63292):
//     `evaluatePromotion` assigned its `unmet` variable only inside
//     `if (level === 'L2' || level === 'L3')`, so every promotion that was not
//     to L2/L3 reported `unmetConditions: []`. An agent one owner-attestation
//     short of L5 was told nothing, although the operator's next step is
//     exactly "record the owner attestation".
// ----------------------------------------------------------------------------

test('autonomy-levels: promotion to L4 names the owner attestation it is short of', () => {
  const promotion = evaluatePromotion({
    currentLevel: 'L3',
    signals: signals({ ownerAttestationRecorded: false })
  });

  assert.strictEqual(promotion.promoted, true);
  assert.strictEqual(promotion.targetLevel, 'L4');
  assert.ok(
    promotion.unmetConditions.some((c) => c.condition.indexOf('ownerAttestationRecorded') !== -1),
    'the missing owner attestation must be named, not just counted'
  );
});

test('autonomy-levels: promotion names the unmet conditions for EVERY target level', () => {
  // One condition short of each level, from L1 up to L5. Every one must be
  // named. Before the fix, only the L2 and L3 paths named anything.
  const oneShortOf = {
    L1: { successfulAuditedOperations: 0 },
    L2: { successfulAuditedOperations: 2 },
    L3: { successfulAuditedOperations: 9 },
    L4: { ownerGrantRecorded: false },
    L5: { ownerAttestationRecorded: false }
  };

  for (const [level, short] of Object.entries(oneShortOf)) {
    const promotion = evaluatePromotion({
      currentLevel: 'L0',
      signals: signals(short)
    });

    assert.ok(
      promotion.unmetConditions.length > 0,
      `a promotion blocked at ${level} must name what it is short of`
    );
    for (const condition of promotion.unmetConditions) {
      assert.ok(condition.condition, 'a named condition must state itself');
      assert.ok(condition.source, 'a named condition must name the module that produced the signal');
    }
  }
});

test('autonomy-levels: the promotion report and the level report agree on the unmet set', () => {
  // The two reports describe the same thing — what stands between the agent
  // and its next level — so they must compute the same set.
  const short = { ownerAttestationRecorded: false };

  const promotion = evaluatePromotion({ currentLevel: 'L3', signals: signals(short) });
  const level = evaluateAutonomyLevel(signals(short));

  assert.deepStrictEqual(
    promotion.unmetConditions,
    level.unmetConditions,
    'both reports must name the same unmet conditions'
  );
});

test('autonomy-levels: an agent at the top level has no unmet conditions to report', () => {
  const promotion = evaluatePromotion({
    currentLevel: 'L5',
    signals: signals()
  });

  assert.strictEqual(promotion.promoted, false);
  assert.deepStrictEqual(
    promotion.unmetConditions,
    [],
    'there is no level above L5, so there is nothing to be short of'
  );
});

// ----------------------------------------------------------------------------
// (8) The conjunction property holds WITHOUT an inheritance the table lacks.
//
//     Finding m2 of the review of t_213edd5b (reviewer comment 63292): the
//     `LEVEL_CONDITIONS` docstring claimed "a level's conditions include
//     everything below it, by construction of the ordering". Measured, the
//     table does not have that inheritance. These tests pin the mechanism
//     that actually holds the property, so the docstring's claim stays
//     load-bearing.
// ----------------------------------------------------------------------------

test('autonomy-levels: the level conditions are NOT an inherited chain', () => {
  // The measured non-inheritance. If a future edit makes the table inherit,
  // this test fails and the docstring's explanation must be rewritten too.
  const conditionsOf = (level) => LEVEL_CONDITIONS[level].map((c) => c.condition);

  assert.ok(
    !conditionsOf('L2').includes('successfulAuditedOperations >= 1'),
    'L2 does not contain L1\'s condition'
  );
  assert.ok(
    !conditionsOf('L3').includes('successfulAuditedOperations >= 3'),
    'L3 does not contain L2\'s condition'
  );
  assert.ok(
    !conditionsOf('L4').includes('recoveryPrerequisitesPass === true'),
    'L4 does not contain L3\'s recovery-prerequisite condition'
  );
});

test('autonomy-levels: the conjunction property holds by downward evaluation', () => {
  // A higher level is awarded only when its OWN whole set holds. Failing one
  // condition of a higher level must never be traded against satisfying
  // another level's condition.
  const level = evaluateAutonomyLevel(signals({
    successfulAuditedOperations: 10,
    distinctOperationDomains: 2,
    auditChainVerifications: 2,
    levelHeldSinceMs: 8 * 24 * 60 * 60 * 1000,
    ownerGrantRecorded: true,
    ownerAttestationRecorded: true
  }));

  assert.strictEqual(level.level, 'L5');

  // Break exactly one L5 condition. The level must fall, not average.
  const broken = evaluateAutonomyLevel(signals({
    successfulAuditedOperations: 10,
    distinctOperationDomains: 2,
    auditChainVerifications: 2,
    levelHeldSinceMs: 8 * 24 * 60 * 60 * 1000,
    ownerGrantRecorded: true,
    ownerAttestationRecorded: false
  }));

  assert.strictEqual(
    broken.level,
    'L4',
    'one unmet condition of L5 must drop the agent to L4, never to a partial L5'
  );
});

test('autonomy-levels: the demotion floor holds the property where the table does not', () => {
  // L4's condition set has no recovery-prerequisite condition, so the table
  // alone would let an agent hold L4 with a failed recovery check. The
  // demotion floor is what stops it. This test is the floor's own proof.
  const level = evaluateAutonomyLevel(signals({
    successfulAuditedOperations: 10,
    distinctOperationDomains: 2,
    auditChainVerifications: 2,
    levelHeldSinceMs: 8 * 24 * 60 * 60 * 1000,
    ownerGrantRecorded: true,
    recoveryPrerequisitesPass: false
  }));

  assert.strictEqual(level.level, 'L0');
  assert.strictEqual(level.demoted, true);
  assert.ok(
    level.demotionReasons.some((r) => r.condition.indexOf('recoveryPrerequisitesPass') !== -1),
    'the demotion must name the failed recovery check'
  );
});

// ----------------------------------------------------------------------------
// (9) Fail-closed shapes.
// ----------------------------------------------------------------------------

test('autonomy-levels: an absent signal set earns L0', () => {
  const result = evaluateAutonomyLevel();

  assert.strictEqual(result.level, 'L0');
});

test('autonomy-levels: a malformed signal set earns L0 and does not throw', () => {
  const result = evaluateAutonomyLevel({ successfulAuditedOperations: 'lots' });

  assert.strictEqual(result.level, 'L0');
});
