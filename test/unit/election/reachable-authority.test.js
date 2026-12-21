// SPDX-License-Identifier: Apache-2.0
// test/unit/election/reachable-authority.test.js
//
// Unit tests for the ACP Principle 1 reachable-authority computation.
// See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md §D2.
//
// The CSA Agentic Control Plane (released 12/07/2026), Objective 5 (Delegation
// Chain Integrity) and Principle 1 state that the ACP "computes the chain's
// reachable authority — the union of operations its known participants are
// authorized to execute, never asserted by an agent" and "detect[s] dangerous
// combinations".
//
// The load-bearing negative case is the FIRST test below: an agent-asserted
// authority must be ignored entirely, not merged, not preferred, not compared.
//
// These tests are written BEFORE the implementation (card AC5).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  computeReachableAuthority,
  detectDangerousCombinations,
  intersectAuthority,
  AuthorityClass
} = require('../../../src/election/reachable-authority');

/**
 * A resolver that returns a FIXED authority per participant. This is the
 * "known participants" source of truth the CSA text requires: the chain's
 * authority is computed from the participants' own authorisation records.
 */
function resolverFor(map) {
  return (participantId) => {
    const found = map[participantId];
    return found === undefined ? null : { capabilities: found };
  };
}

// ----------------------------------------------------------------------------
// (1) THE LOAD-BEARING CASE — an agent-asserted authority is ignored.
// ----------------------------------------------------------------------------

test('reachable-authority: an agent-asserted authority is ignored entirely', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: resolverFor({ 'agent-a': ['read:*'] }),
    // The agent CLAIMS it may write everything.
    assertedAuthority: ['write:*', 'admin:*', 'credential:*']
  });

  assert.deepStrictEqual(
    result.authority,
    ['read:*'],
    'the computed union must win; the assertion must not appear anywhere in it'
  );
});

test('reachable-authority: an agent-asserted authority does not widen the union', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolverFor({
      'agent-a': ['read:*'],
      'agent-b': ['network:search-api']
    }),
    assertedAuthority: ['admin:*', 'write:*', 'exec:*']
  });

  assert.deepStrictEqual(result.authority, ['network:search-api', 'read:*']);
  assert.ok(!result.authority.includes('admin:*'));
});

test('reachable-authority: the assertion is recorded as ignored', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: resolverFor({ 'agent-a': ['read:*'] }),
    assertedAuthority: ['admin:*']
  });

  assert.strictEqual(result.assertedAuthorityIgnored, true);
  assert.deepStrictEqual(result.assertedAuthority, ['admin:*']);
});

test('reachable-authority: no assertion means nothing was ignored', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: resolverFor({ 'agent-a': ['read:*'] })
  });

  assert.strictEqual(result.assertedAuthorityIgnored, false);
  assert.strictEqual(result.assertedAuthority, null);
});

// ----------------------------------------------------------------------------
// (2) The union is computed from the participants' own records.
// ----------------------------------------------------------------------------

test('reachable-authority: the authority is the union of the participants', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b', 'agent-c'],
    resolveAuthority: resolverFor({
      'agent-a': ['read:*'],
      'agent-b': ['read:workspace/*'],
      'agent-c': ['write:workspace/*']
    })
  });

  assert.deepStrictEqual(result.authority, ['read:*', 'read:workspace/*', 'write:workspace/*']);
});

test('reachable-authority: a participant with no record contributes nothing and is reported', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'unknown-agent'],
    resolveAuthority: resolverFor({ 'agent-a': ['read:*'] })
  });

  assert.deepStrictEqual(result.authority, ['read:*']);
  assert.deepStrictEqual(result.unknownParticipants, ['unknown-agent']);
});

test('reachable-authority: an unknown participant does not grant everything', () => {
  const result = computeReachableAuthority({
    participants: ['unknown-agent'],
    resolveAuthority: resolverFor({})
  });

  assert.deepStrictEqual(result.authority, []);
  assert.notStrictEqual(result.allowed, true, 'a chain of unknowns cannot be authorised');
});

test('reachable-authority: an empty chain has no authority', () => {
  const result = computeReachableAuthority({
    participants: [],
    resolveAuthority: resolverFor({})
  });

  assert.deepStrictEqual(result.authority, []);
});

test('reachable-authority: duplicate capabilities appear once', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolverFor({
      'agent-a': ['read:*'],
      'agent-b': ['read:*']
    })
  });

  assert.deepStrictEqual(result.authority, ['read:*']);
});

// ----------------------------------------------------------------------------
// (3) Delegation cannot exceed the delegator.
// ----------------------------------------------------------------------------

test('reachable-authority: a participant is bounded by its delegator', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolverFor({
      'agent-a': ['read:*'],
      'agent-b': ['write:*']
    }),
    // agent-a is the delegator and holds only read:*.
    delegations: [{ delegator: 'agent-a', delegate: 'agent-b' }]
  });

  assert.ok(
    !result.authority.includes('write:*'),
    'a delegate cannot hold rights its delegator does not hold'
  );
  assert.ok(result.authority.includes('read:*'));
});

test('reachable-authority: intersectAuthority keeps only the shared capabilities', () => {
  const shared = intersectAuthority(['read:*', 'write:*'], ['read:*', 'exec:*']);

  assert.deepStrictEqual(shared, ['read:*']);
});

test('reachable-authority: intersectAuthority with a disjoint set is empty', () => {
  assert.deepStrictEqual(intersectAuthority(['read:*'], ['write:*']), []);
});

test('reachable-authority: a multi-hop chain is bounded regardless of edge order', () => {
  // agent-a holds read:* only; agent-b and agent-c each hold read:* + write:*.
  // The chain is a -> b -> c, so c must be bounded by b's BOUNDED authority,
  // which is itself bounded by a. The answer must not depend on the order the
  // delegation edges are listed in: a single pass over the edge array lets
  // (b -> c) apply b's RAW write:* before (a -> b) has bounded b, which
  // leaves c holding a right that a never granted.
  const resolver = resolverFor({
    'agent-a': ['read:*'],
    'agent-b': ['read:*', 'write:*'],
    'agent-c': ['read:*', 'write:*']
  });

  const forwards = computeReachableAuthority({
    participants: ['agent-a', 'agent-b', 'agent-c'],
    resolveAuthority: resolver,
    delegations: [
      { delegator: 'agent-a', delegate: 'agent-b' },
      { delegator: 'agent-b', delegate: 'agent-c' }
    ]
  });

  const backwards = computeReachableAuthority({
    participants: ['agent-a', 'agent-b', 'agent-c'],
    resolveAuthority: resolver,
    delegations: [
      { delegator: 'agent-b', delegate: 'agent-c' },
      { delegator: 'agent-a', delegate: 'agent-b' }
    ]
  });

  assert.deepStrictEqual(forwards.authority, ['read:*']);
  assert.deepStrictEqual(
    backwards.authority,
    forwards.authority,
    'the chain authority must not depend on the order the edges are listed in'
  );
  assert.ok(
    !backwards.authority.includes('write:*'),
    'a right the root delegator never granted must not survive a hop'
  );
});

test('reachable-authority: a cyclic delegation set terminates', () => {
  const resolver = resolverFor({
    'agent-a': ['read:*'],
    'agent-b': ['read:*', 'write:*']
  });

  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolver,
    delegations: [
      { delegator: 'agent-a', delegate: 'agent-b' },
      { delegator: 'agent-b', delegate: 'agent-a' }
    ]
  });

  assert.ok(Array.isArray(result.authority));
  assert.deepStrictEqual(result.authority, ['read:*']);
});

test('reachable-authority: a delegator with no authority bounds the delegate to nothing', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolverFor({
      'agent-a': [],
      'agent-b': ['write:*']
    }),
    delegations: [{ delegator: 'agent-a', delegate: 'agent-b' }]
  });

  assert.deepStrictEqual(result.authority, []);
});

// ----------------------------------------------------------------------------
// (4) Dangerous combinations are detected and blocked.
// ----------------------------------------------------------------------------

test('reachable-authority: a credential capability with network egress is dangerous', () => {
  const dangerous = detectDangerousCombinations([
    'credential:*',
    'network:developer-api'
  ]);

  assert.strictEqual(dangerous.length, 1);
  assert.ok(dangerous[0].capabilities.includes('credential:*'));
});

test('reachable-authority: a read capability with a mutation capability across domains is dangerous', () => {
  const dangerous = detectDangerousCombinations([
    'read:production/secrets',
    'write:production/public'
  ]);

  assert.strictEqual(dangerous.length, 1);
});

test('reachable-authority: a benign capability set is not dangerous', () => {
  const dangerous = detectDangerousCombinations([
    'read:workspace/*',
    'read:git',
    'network:search-api'
  ]);

  assert.deepStrictEqual(dangerous, []);
});

test('reachable-authority: a dangerous combination blocks the chain', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a', 'agent-b'],
    resolveAuthority: resolverFor({
      'agent-a': ['credential:*'],
      'agent-b': ['network:developer-api']
    })
  });

  assert.strictEqual(result.allowed, false);
  assert.ok(result.dangerousCombinations.length > 0);
});

test('reachable-authority: a safe chain is allowed', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: resolverFor({ 'agent-a': ['read:workspace/*'] })
  });

  assert.strictEqual(result.allowed, true);
  assert.deepStrictEqual(result.dangerousCombinations, []);
});

// ----------------------------------------------------------------------------
// (5) The classification of a capability.
// ----------------------------------------------------------------------------

test('reachable-authority: capabilities are classified by class', () => {
  assert.strictEqual(AuthorityClass.classify('read:*'), 'read');
  assert.strictEqual(AuthorityClass.classify('write:*'), 'mutation');
  assert.strictEqual(AuthorityClass.classify('exec:workspace/*'), 'mutation');
  assert.strictEqual(AuthorityClass.classify('credential:*'), 'credential');
  assert.strictEqual(AuthorityClass.classify('network:search-api'), 'network');
  assert.strictEqual(AuthorityClass.classify('unknown:thing'), 'unknown');
});

// ----------------------------------------------------------------------------
// (6) Fail-closed shapes.
// ----------------------------------------------------------------------------

test('reachable-authority: a missing resolver yields no authority and blocks', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a']
  });

  assert.deepStrictEqual(result.authority, []);
  assert.strictEqual(result.allowed, false);
});

test('reachable-authority: a resolver that throws fails closed', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: () => {
      throw new Error('store unavailable');
    }
  });

  assert.deepStrictEqual(result.authority, []);
  assert.strictEqual(result.allowed, false);
});

test('reachable-authority: a resolver returning a malformed record fails closed', () => {
  const result = computeReachableAuthority({
    participants: ['agent-a'],
    resolveAuthority: () => ({ capabilities: 'not-an-array' })
  });

  assert.deepStrictEqual(result.authority, []);
  assert.strictEqual(result.allowed, false);
});
