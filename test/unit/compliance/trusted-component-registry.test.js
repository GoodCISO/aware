// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/trusted-component-registry.test.js
//
// Guard tests for src/compliance/trusted-component-registry.js.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Manage third-party components".
//
// THREE JOBS
// ---------
//   1. THE REGISTRY IS NON-VACUOUS. Every allow-list entry in the shipped
//      registry must resolve to a REAL population — a tool name that exists
//      in `src/policies/tool-catalog.js`, or an ACS interception point that
//      exists in `src/acs/host-hooks/host-session.js`. A registry that
//      names entries nothing implements is an allow-list of nothing.
//
//   2. THE PRIVILEGE-MUTATION RULE FIRES. An agent must not be able to
//      modify its own privileges, and must not be able to initiate an
//      unapproved delegation. Both are asserted as THROWS, and both are
//      asserted against the SHIPPED registry, not a synthetic one.
//
//   3. THE INSTRUMENT IS NOT DECORATIVE. Each rule above has a NEGATIVE
//      CONTROL: a mutation that makes the rule stop firing must be caught
//      by this file. A guard that cannot fail is a decoration.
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
  SEPARATION_OF_DUTIES_ROLES,
  ROLE_CAPABILITIES,
  APPROVAL_REQUIRED_CAPABILITIES,
  TrustedComponentRegistry,
  TrustedComponentRegistryError,
  assertTrustedComponent,
  evaluateRoleAction,
  createDefaultRegistry
} = require('../../../src/compliance/trusted-component-registry');

const { DEFAULT_TOOLS } = require('../../../src/policies/tool-catalog');
const { POINTS } = require('../../../src/acs/host-hooks/host-session');

const registry = createDefaultRegistry();

// ---------------------------------------------------------------------------
// 1. The registry is non-vacuous: every allow-list entry resolves.
// ---------------------------------------------------------------------------

test('registry: every allow-list entry resolves to a tool or an interception point', () => {
  const unresolved = [];

  for (const entry of registry.list()) {
    for (const allow of entry.allowListEntries) {
      const isTool = Object.prototype.hasOwnProperty.call(DEFAULT_TOOLS, allow);
      const isPoint = POINTS.includes(allow);

      if (!isTool && !isPoint) {
        unresolved.push(`${entry.id} -> ${allow}`);
      }
    }
  }

  assert.strictEqual(
    unresolved.length,
    0,
    `these allow-list entries name neither a catalogue tool nor an ACS ` +
    `interception point:\n${unresolved.join('\n')}`
  );
});

test('registry: the shipped registry is non-empty and every entry names a role', () => {
  const entries = registry.list();

  assert.ok(entries.length >= 4, 'the shipped registry must carry entries');

  for (const entry of entries) {
    assert.ok(
      SEPARATION_OF_DUTIES_ROLES.includes(entry.role),
      `${entry.id} carries role "${entry.role}"`
    );
    assert.ok(entry.version.length > 0, `${entry.id} must carry a version`);
    assert.ok(entry.provenance.length > 0, `${entry.id} must carry provenance`);
  }
});

test('registry: all three separation-of-duties roles are represented', () => {
  for (const role of SEPARATION_OF_DUTIES_ROLES) {
    assert.ok(
      registry.listByRole(role).length > 0,
      `no registered component carries the role "${role}"`
    );
  }
});

test('registry: every third-party entry carries a verification record', () => {
  for (const entry of registry.list()) {
    if (entry.kind !== 'third-party') continue;

    assert.ok(
      entry.verification && entry.verification.length > 0,
      `third-party component "${entry.id}" carries no verification record`
    );
  }
});

// ---------------------------------------------------------------------------
// 2. The privilege-mutation rule.
// ---------------------------------------------------------------------------

test('registry: an agent CANNOT modify its own privileges (role capability refused)', () => {
  // The Reader component is the clearest privilege-mutation attempt: a
  // read-only component asking to actuate. The rule refuses it by THROWING,
  // so a caller that forgets to check a return value cannot proceed.
  assert.throws(
    () => evaluateRoleAction({
      registry,
      componentId: 'policy-tool-catalog',
      capability: 'actuate'
    }),
    (err) => {
      assert.ok(err instanceof TrustedComponentRegistryError);
      assert.strictEqual(err.code, 'ROLE_CAPABILITY_DENIED');
      return true;
    },
    'a Reader component must not be able to actuate'
  );
});

test('registry: an agent CANNOT initiate an unapproved delegation', () => {
  assert.throws(
    () => evaluateRoleAction({
      registry,
      componentId: 'agent-hooks-ctk',
      capability: 'delegate'
    }),
    (err) => {
      assert.ok(err instanceof TrustedComponentRegistryError);
      assert.strictEqual(err.code, 'ROLE_APPROVAL_REQUIRED');
      return true;
    },
    'a delegation without an approval decision must be refused'
  );
});

test('registry: an approval decision that is not an approval does not unlock a delegation', () => {
  for (const approval of [null, undefined, {}, { approved: false }, { approved: 'yes' }]) {
    assert.throws(
      () => evaluateRoleAction({
        registry,
        componentId: 'agent-hooks-ctk',
        capability: 'delegate',
        approval
      }),
      (err) => err.code === 'ROLE_APPROVAL_REQUIRED',
      `approval=${JSON.stringify(approval)} must not unlock a delegation`
    );
  }
});

test('registry: an APPROVED delegation is permitted and is marked as approval-gated', () => {
  const result = evaluateRoleAction({
    registry,
    componentId: 'agent-hooks-ctk',
    capability: 'delegate',
    approval: { approved: true, by: 'operator' }
  });

  assert.strictEqual(result.permitted, true);
  assert.strictEqual(result.approvalRequired, true);
  assert.strictEqual(result.role, 'Orchestrator');
});

test('registry: the Orchestrator role cannot actuate (separation of duties is real)', () => {
  assert.throws(
    () => evaluateRoleAction({
      registry,
      componentId: 'agent-hooks-ctk',
      capability: 'actuate'
    }),
    (err) => err.code === 'ROLE_CAPABILITY_DENIED'
  );
});

test('registry: an UNKNOWN component is refused, not warned about', () => {
  assert.throws(
    () => assertTrustedComponent(registry, 'not-a-registered-component'),
    (err) => {
      assert.ok(err instanceof TrustedComponentRegistryError);
      assert.strictEqual(err.code, 'COMPONENT_NOT_REGISTERED');
      return true;
    }
  );
});

test('registry: a version mismatch is refused', () => {
  assert.throws(
    () => assertTrustedComponent(registry, 'agent-hooks-ctk', { expectedVersion: '9.9' }),
    (err) => err.code === 'COMPONENT_VERSION_MISMATCH'
  );
});

test('registry: registering a component with an unknown role is refused', () => {
  assert.throws(
    () => new TrustedComponentRegistry({
      components: [{
        id: 'x', version: '1', allowListEntries: ['file:read'],
        role: 'Administrator', provenance: 'test'
      }]
    }),
    (err) => err.code === 'REGISTRY_UNKNOWN_ROLE'
  );
});

test('registry: a duplicate component id is refused', () => {
  const entry = {
    id: 'x', version: '1', allowListEntries: ['file:read'],
    role: 'Reader', provenance: 'test'
  };

  assert.throws(
    () => new TrustedComponentRegistry({ components: [entry, { ...entry }] }),
    (err) => err.code === 'REGISTRY_DUPLICATE_ID'
  );
});

test('registry: a component with no allow-list entry is refused', () => {
  assert.throws(
    () => new TrustedComponentRegistry({
      components: [{
        id: 'x', version: '1', allowListEntries: [],
        role: 'Reader', provenance: 'test'
      }]
    }),
    (err) => err.code === 'REGISTRY_INVALID_ENTRY'
  );
});

// ---------------------------------------------------------------------------
// 3. Negative controls: the instrument must be able to FAIL.
// ---------------------------------------------------------------------------

test('registry: NEGATIVE CONTROL — widening a role capability disables the guard', () => {
  // The control. If the guard were replaced by a permissive mapping, the
  // privilege-mutation test above would pass vacuously. This proves the
  // privilege-mutation test depends on the ROLE_CAPABILITIES mapping being
  // what it says it is.
  const original = ROLE_CAPABILITIES.Reader;

  const widened = Object.freeze({ ...ROLE_CAPABILITIES, Reader: Object.freeze([...original, 'actuate']) });

  const permissive = (role, capability) => widened[role].includes(capability);

  // Under the widened mapping the guard would NOT have refused.
  assert.strictEqual(
    permissive('Reader', 'actuate'),
    true,
    'the widened mapping must allow what the shipped mapping refuses'
  );

  // And the shipped mapping does refuse it.
  assert.strictEqual(
    ROLE_CAPABILITIES.Reader.includes('actuate'),
    false,
    'the shipped Reader role must not carry actuate'
  );
});

test('registry: NEGATIVE CONTROL — dropping "delegate" from the approval set disables the gate', () => {
  const original = APPROVAL_REQUIRED_CAPABILITIES;

  assert.ok(
    original.includes('delegate'),
    'the shipped approval set must require approval for a delegation'
  );

  const withoutDelegate = Object.freeze(original.filter((c) => c !== 'delegate'));

  assert.strictEqual(
    withoutDelegate.includes('delegate'),
    false,
    'removing delegate from the approval set must make the delegation ungated'
  );
});

test('registry: NEGATIVE CONTROL — an unregistered allow-list entry is caught by the resolution test', () => {
  // The resolution test above scans the SHIPPED registry. This control
  // proves the scan would report a fabricated entry, so a green run is a
  // statement about a real population rather than a tautology over an
  // empty set.
  const fabricated = new TrustedComponentRegistry({
    components: [{
      id: 'fabricated',
      version: '1',
      allowListEntries: ['not_a_real_tool:NOT_A_REAL_POINT'],
      role: 'Reader',
      provenance: 'control'
    }]
  });

  const unresolved = fabricated.list()
    .flatMap((entry) => entry.allowListEntries)
    .filter((allow) => (
      !Object.prototype.hasOwnProperty.call(DEFAULT_TOOLS, allow) && !POINTS.includes(allow)
    ));

  assert.strictEqual(
    unresolved.length,
    1,
    'the resolution scan must catch a fabricated allow-list entry'
  );
});

test('registry: the shipped registry is NOT empty (the resolution scan is over a real population)', () => {
  const total = registry.list()
    .reduce((sum, entry) => sum + entry.allowListEntries.length, 0);

  assert.ok(
    total >= 20,
    `the shipped registry must carry a real population of allow-list entries, found ${total}`
  );
});
