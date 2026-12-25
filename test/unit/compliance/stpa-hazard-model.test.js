// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/stpa-hazard-model.test.js
//
// Guard tests for src/compliance/stpa-hazard-model.js.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// sections "Threat modelling" and "Leverage system-theoretic approaches to
// analyse security".
//
// THREE JOBS
// ---------
//   1. THE MODEL IS INTERNALLY CONSISTENT. Every hazard names a control as
//      `file:symbol`, names a verification, and names a loss that exists.
//      Every constraint names an enforcing surface and a check.
//
//   2. THE POINTERS RESOLVE. Every control's `file:symbol` names a file
//      AWARE actually has, and that file contains the named symbol. A
//      hazard whose control points at nothing is a hazard nobody owns.
//
//   3. THE INSTRUMENT IS NOT DECORATIVE. A negative control proves the
//      validator fires on a mutated model.
//
// pattern: node:test + node:assert (matches sibling files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '../../..');

const {
  ANALYSED_PATH,
  SECURITY_LOSSES,
  SYSTEM_CONSTRAINTS,
  HAZARDS,
  ADVERSARIAL_APPROACHES,
  CAST_ANALYSIS_STEPS,
  CONTROL_FAILURE_MODES,
  validateHazardModel,
  hazardsForLoss,
  hazardsForPath,
  uncontrolledHazards
} = require('../../../src/compliance/stpa-hazard-model');

// ---------------------------------------------------------------------------
// 1. The model is internally consistent.
// ---------------------------------------------------------------------------

test('stpa: the model validates', () => {
  const result = validateHazardModel();

  assert.strictEqual(
    result.ok,
    true,
    `the hazard model is inconsistent:\n${(result.problems || []).join('\n')}`
  );
});

test('stpa: every hazard names a control as file:symbol, a mitigation and a verification', () => {
  for (const hazard of HAZARDS) {
    assert.ok(
      hazard.control && hazard.control.includes(':'),
      `hazard ${hazard.id} names no control as file:symbol`
    );
    assert.ok(
      hazard.mitigation && hazard.mitigation.length >= 20,
      `hazard ${hazard.id} carries no substantive mitigation`
    );
    assert.ok(
      hazard.verifiedBy && hazard.verifiedBy.length > 0,
      `hazard ${hazard.id} names no verification`
    );
    assert.ok(
      Array.isArray(hazard.losses) && hazard.losses.length > 0,
      `hazard ${hazard.id} names no loss`
    );
  }
});

test('stpa: every hazard names a loss that exists', () => {
  const lossIds = new Set(SECURITY_LOSSES.map((l) => l.id));

  for (const hazard of HAZARDS) {
    for (const lossId of hazard.losses) {
      assert.ok(
        lossIds.has(lossId),
        `hazard ${hazard.id} names loss ${lossId}, which does not exist`
      );
    }
  }
});

test('stpa: every system constraint names an enforcing surface and a check', () => {
  for (const constraint of SYSTEM_CONSTRAINTS) {
    assert.ok(
      constraint.enforcedBy && constraint.enforcedBy.includes(':'),
      `constraint ${constraint.id} names no enforcing surface as file:symbol`
    );
    assert.ok(
      constraint.checkedBy && constraint.checkedBy.length > 0,
      `constraint ${constraint.id} names no check`
    );
  }
});

test('stpa: every adversarial approach addresses a hazard that exists', () => {
  const hazardIds = new Set(HAZARDS.map((h) => h.id));

  for (const approach of ADVERSARIAL_APPROACHES) {
    assert.ok(
      approach.addressedBy.length > 0,
      `adversarial approach ${approach.id} addresses no hazard`
    );

    for (const hazardId of approach.addressedBy) {
      assert.ok(
        hazardIds.has(hazardId),
        `adversarial approach ${approach.id} addresses hazard ${hazardId}, ` +
        'which does not exist'
      );
    }
  }
});

test('stpa: every control failure mode carries a fix', () => {
  for (const mode of CONTROL_FAILURE_MODES) {
    assert.ok(
      mode.fix && mode.fix.length > 0,
      `control failure mode ${mode.id} carries no fix`
    );
  }
});

test('stpa: the CAST procedure names an artefact for every step', () => {
  assert.ok(CAST_ANALYSIS_STEPS.length >= 4, 'CAST must carry its steps');

  for (const step of CAST_ANALYSIS_STEPS) {
    assert.ok(
      step.artefact && step.artefact.includes(':'),
      `CAST step ${step.step} names no artefact as file:symbol`
    );
  }
});

test('stpa: the analysed path names its boundaries and what is outside them', () => {
  assert.ok(ANALYSED_PATH.purpose.length > 0, 'the path names no purpose');
  assert.ok(
    ANALYSED_PATH.boundaries.length >= 3,
    'the path names too few boundaries'
  );
  assert.ok(
    ANALYSED_PATH.outsideTheBoundary.length >= 3,
    'the path names too little of what is outside it'
  );
});

// ---------------------------------------------------------------------------
// 2. The pointers resolve.
// ---------------------------------------------------------------------------

test('stpa: every hazard control resolves to a file that contains its symbol', () => {
  const unresolved = [];

  for (const hazard of HAZARDS) {
    const [file, symbol] = hazard.control.split(':');
    const leaf = symbol.split('.').pop();

    if (!fs.existsSync(path.join(REPO_ROOT, file))) {
      unresolved.push(`hazard ${hazard.id}: ${hazard.control} — no such file`);
      continue;
    }

    const source = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

    if (!source.includes(leaf)) {
      unresolved.push(
        `hazard ${hazard.id}: ${hazard.control} — ${file} does not contain ${leaf}`
      );
    }
  }

  assert.strictEqual(
    unresolved.length,
    0,
    `unresolved hazard controls:\n${unresolved.join('\n')}`
  );
});

test('stpa: every hazard verification names a test file that exists', () => {
  const missing = [];

  for (const hazard of HAZARDS) {
    const file = path.join(REPO_ROOT, hazard.verifiedBy);

    if (!fs.existsSync(file)) {
      missing.push(`hazard ${hazard.id}: ${hazard.verifiedBy} — no such file`);
    }
  }

  assert.strictEqual(
    missing.length,
    0,
    `hazard verifications that name no real test:\n${missing.join('\n')}`
  );
});

test('stpa: every constraint check names a test file that exists', () => {
  const missing = [];

  for (const constraint of SYSTEM_CONSTRAINTS) {
    const file = path.join(REPO_ROOT, constraint.checkedBy);

    if (!fs.existsSync(file)) {
      missing.push(
        `constraint ${constraint.id}: ${constraint.checkedBy} — no such file`
      );
    }
  }

  assert.strictEqual(
    missing.length,
    0,
    `constraint checks that name no real test:\n${missing.join('\n')}`
  );
});

test('stpa: the analysed path names only surfaces AWARE has', () => {
  for (const boundary of ANALYSED_PATH.boundaries) {
    const [file] = boundary.split(':');

    assert.ok(
      fs.existsSync(path.join(REPO_ROOT, file)),
      `the analysed path names ${file}, which does not exist`
    );
  }
});

test('stpa: the CAST artefact pointers resolve', () => {
  const unresolved = [];

  for (const step of CAST_ANALYSIS_STEPS) {
    const [file] = step.artefact.split(':');

    if (!fs.existsSync(path.join(REPO_ROOT, file))) {
      unresolved.push(`CAST step ${step.step}: ${step.artefact} — no such file`);
    }
  }

  assert.strictEqual(unresolved.length, 0, unresolved.join('\n'));
});

// ---------------------------------------------------------------------------
// 3. The model is non-vacuous, and the instrument can fail.
// ---------------------------------------------------------------------------

test('stpa: the hazard set is non-empty and covers the analysed path', () => {
  assert.ok(HAZARDS.length >= 5, 'the hazard set must carry hazards');

  const seam = hazardsForPath('pre_tool_call');
  assert.ok(
    seam.length > 0,
    'no hazard is anchored at the analysed path\'s tool-call seam'
  );
});

test('stpa: every loss is producible by at least one hazard', () => {
  for (const loss of SECURITY_LOSSES) {
    const producers = hazardsForLoss(loss.id);

    assert.ok(
      producers.length > 0,
      `loss ${loss.id} has no hazard that produces it`
    );
  }
});

test('stpa: no hazard is uncontrolled', () => {
  assert.strictEqual(
    uncontrolledHazards().length,
    0,
    'every hazard must name a controlling surface'
  );
});

test('stpa: NEGATIVE CONTROL — the validator FAILS a hazard with no control', () => {
  // The control. If the validator could not fail, the green run above would
  // be a statement about a tautology rather than about the model.
  const mutated = {
    hazards: [
      {
        id: 'H-X',
        path: 'somewhere',
        cause: 'a cause',
        losses: [SECURITY_LOSSES[0].id],
        adversarial: false,
        control: null,
        mitigation: 'a mitigation that is long enough to pass the length check',
        verifiedBy: 'test/unit/acs/fail-closed.test.js'
      }
    ],
    losses: SECURITY_LOSSES,
    constraints: [],
    approaches: [],
    failureModes: CONTROL_FAILURE_MODES,
    castSteps: CAST_ANALYSIS_STEPS
  };

  const result = validateHazardModel(mutated);

  assert.strictEqual(result.ok, false, 'a hazard with no control must be refused');
  assert.ok(
    result.problems.some((p) => p.includes('H-X')),
    `the refusal must name the offending hazard: ${result.problems.join('; ')}`
  );
});

test('stpa: NEGATIVE CONTROL — the validator FAILS a hazard naming an unknown loss', () => {
  const mutated = {
    hazards: [
      {
        id: 'H-Y',
        path: 'somewhere',
        cause: 'a cause',
        losses: ['L-NOT-A-LOSS'],
        adversarial: false,
        control: 'src/policies/engine.js:PolicyEngine',
        mitigation: 'a mitigation that is long enough to pass the length check',
        verifiedBy: 'test/unit/acs/fail-closed.test.js'
      }
    ],
    losses: SECURITY_LOSSES,
    constraints: [],
    approaches: [],
    failureModes: CONTROL_FAILURE_MODES,
    castSteps: CAST_ANALYSIS_STEPS
  };

  const result = validateHazardModel(mutated);

  assert.strictEqual(result.ok, false, 'a hazard naming an unknown loss must be refused');
});

test('stpa: NEGATIVE CONTROL — the validator FAILS a constraint with no check', () => {
  const mutated = {
    hazards: [],
    losses: SECURITY_LOSSES,
    constraints: [
      {
        id: 'C-X',
        constraint: 'a constraint',
        enforcedBy: 'src/policies/engine.js:PolicyEngine',
        checkedBy: null
      }
    ],
    approaches: [],
    failureModes: CONTROL_FAILURE_MODES,
    castSteps: CAST_ANALYSIS_STEPS
  };

  const result = validateHazardModel(mutated);

  assert.strictEqual(result.ok, false, 'a constraint with no check must be refused');
});
