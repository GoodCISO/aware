// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/managed-service-responsibility-split.test.js
//
// Guard tests for src/compliance/managed-service-responsibility-split.js.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// "Managed AI providers" (page 6).
//
// THREE JOBS
// ---------
//   1. THE SPLIT IS A SPLIT. Both owner classes are non-empty, and every
//      control names an owner.
//
//   2. THE AWARE-SIDE CLAIMS POINT AT SURFACES AWARE HAS. Every
//      AWARE-enforced control names a `file:symbol` that resolves to a real
//      file containing that symbol. A split whose AWARE side names nothing
//      real is a claim about a split.
//
//   3. THE INSTRUMENT IS NOT DECORATIVE. Negative controls prove the
//      validator fires on a mutated split.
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
  CONTROL_OWNERS,
  RESPONSIBILITY_SPLIT,
  validateResponsibilitySplit,
  splitByOwner,
  awareSurfaces,
  retainedControls
} = require('../../../src/compliance/managed-service-responsibility-split');

test('responsibility-split: the split validates', () => {
  const result = validateResponsibilitySplit();

  assert.strictEqual(
    result.ok,
    true,
    `the responsibility split is invalid:\n${(result.problems || []).join('\n')}`
  );
});

test('responsibility-split: BOTH owner classes are populated', () => {
  // A split where AWARE owns everything is a claim of coverage. A split
  // where AWARE retains nothing is a claim of abstinence. The guidance's
  // "these risks cannot be outsourced" line requires the second class to
  // exist.
  const result = validateResponsibilitySplit();

  assert.ok(result.aware > 0, 'no control is AWARE-enforced');
  assert.ok(result.deployer > 0, 'no control is deployer-retained');
});

test('responsibility-split: every control names an owner, a control and a basis', () => {
  for (const entry of RESPONSIBILITY_SPLIT) {
    assert.ok(entry.id, 'a control carries no id');
    assert.ok(
      Object.values(CONTROL_OWNERS).includes(entry.owner),
      `control ${entry.id} names owner "${entry.owner}"`
    );
    assert.ok(entry.control && entry.control.length > 0, `control ${entry.id} names no control`);
    assert.ok(entry.basis && entry.basis.length > 0, `control ${entry.id} cites no basis`);
  }
});

test('responsibility-split: every AWARE-enforced control names an enforcing surface that RESOLVES', () => {
  const unresolved = [];

  for (const entry of RESPONSIBILITY_SPLIT) {
    if (entry.owner !== CONTROL_OWNERS.AWARE) continue;

    const [file, symbol] = entry.awareSurface.split(':');
    const leaf = symbol.split('.').pop();

    if (!fs.existsSync(path.join(REPO_ROOT, file))) {
      unresolved.push(`${entry.id}: ${entry.awareSurface} — no such file`);
      continue;
    }

    const source = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');

    if (!source.includes(leaf)) {
      unresolved.push(
        `${entry.id}: ${entry.awareSurface} — ${file} does not contain ${leaf}`
      );
    }
  }

  assert.strictEqual(
    unresolved.length,
    0,
    `AWARE-enforced controls whose enforcing surface does not resolve:\n` +
    unresolved.join('\n')
  );
});

test('responsibility-split: every deployer-retained control names what is retained and NO AWARE surface', () => {
  for (const entry of retainedControls()) {
    assert.ok(
      entry.retained && entry.retained.length > 20,
      `control ${entry.id} names nothing substantive the deploying organisation retains`
    );
    assert.strictEqual(
      entry.awareSurface,
      null,
      `control ${entry.id} is deployer-retained, so it cannot name an AWARE surface`
    );
  }
});

test('responsibility-split: the guidance\'s own lines are carried as bases', () => {
  const bases = RESPONSIBILITY_SPLIT.map((e) => e.basis).join(' ');

  // The two lines the card names verbatim.
  assert.ok(
    bases.includes('cannot be outsourced simply because the capability is ' +
      'consumed as a managed service'),
    'the split does not carry the "cannot be outsourced" line'
  );
  assert.ok(
    bases.includes('security-critical dependency'),
    'the split does not carry the "security-critical dependency" line'
  );
  assert.ok(
    bases.includes('The harness serves as the orchestration and control layer'),
    'the split does not carry the harness definition'
  );
});

test('responsibility-split: the split covers both the harness controls and the retained risks', () => {
  const ids = RESPONSIBILITY_SPLIT.map((e) => e.id);

  assert.ok(ids.includes('MSR-D-06'), 'the retained-liability control is missing');
  assert.ok(ids.includes('MSR-A-03'), 'the registry control is missing');
  assert.ok(ids.includes('MSR-A-08'), 'the progressive-deployment control is missing');
});

test('responsibility-split: the splitByOwner and awareSurfaces views agree with the entries', () => {
  const { aware, deployer } = splitByOwner();

  assert.strictEqual(aware.length + deployer.length, RESPONSIBILITY_SPLIT.length);
  assert.strictEqual(
    Object.keys(awareSurfaces()).length,
    aware.length,
    'awareSurfaces must cover every AWARE-enforced control'
  );
});

test('responsibility-split: NEGATIVE CONTROL — a control with no owner is refused', () => {
  const mutated = RESPONSIBILITY_SPLIT.map((e, i) => (
    i === 0 ? { ...e, owner: 'nobody' } : e
  ));

  const result = validateResponsibilitySplit(mutated);

  assert.strictEqual(result.ok, false, 'a control with no owner must be refused');
  assert.ok(result.problems.some((p) => p.includes(RESPONSIBILITY_SPLIT[0].id)));
});

test('responsibility-split: NEGATIVE CONTROL — an AWARE-enforced control with no surface is refused', () => {
  const mutated = RESPONSIBILITY_SPLIT.map((e, i) => (
    i === 0 ? { ...e, awareSurface: null } : e
  ));

  const result = validateResponsibilitySplit(mutated);

  assert.strictEqual(
    result.ok,
    false,
    'an AWARE-enforced control with no enforcing surface must be refused'
  );
});

test('responsibility-split: NEGATIVE CONTROL — a deployer-retained control that also names an AWARE surface is refused', () => {
  const index = RESPONSIBILITY_SPLIT.findIndex(
    (e) => e.owner === CONTROL_OWNERS.DEPLOYER
  );

  const mutated = RESPONSIBILITY_SPLIT.map((e, i) => (
    i === index
      ? { ...e, awareSurface: 'src/policies/engine.js:PolicyEngine' }
      : e
  ));

  const result = validateResponsibilitySplit(mutated);

  assert.strictEqual(
    result.ok,
    false,
    'a control that is both enforced and retained must be refused'
  );
});

test('responsibility-split: NEGATIVE CONTROL — a split where AWARE retains nothing is refused', () => {
  const mutated = RESPONSIBILITY_SPLIT.map((e) => ({
    ...e,
    owner: CONTROL_OWNERS.AWARE,
    awareSurface: e.awareSurface || 'src/policies/engine.js:PolicyEngine',
    retained: null
  }));

  const result = validateResponsibilitySplit(mutated);

  assert.strictEqual(
    result.ok,
    false,
    'a split with no deployer-retained control is not a split'
  );
  assert.ok(
    result.problems.some((p) => p.includes('claim of coverage')),
    `the refusal must name the defect: ${result.problems.join('; ')}`
  );
});
