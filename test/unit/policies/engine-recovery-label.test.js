// SPDX-License-Identifier: Apache-2.0
// test/unit/policies/engine-recovery-label.test.js
//
// Integration tests for the recovery label ON THE ENFORCEMENT PATH.
//
// The unit tests in test/unit/policies/recovery-label.test.js prove the
// pure functions. These prove the wiring: that PolicyEngine.evaluate() —
// the function every caller reaches — actually enforces the CSA ACP
// Principle 1 rules.
//
// See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md §D1.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const { PolicyEngine, Decision } = require('../../../src/policies/engine');
const { RecoveryLabel } = require('../../../src/policies/recovery-label');

/**
 * Build an engine over an in-memory policy store.
 *
 * `PolicyEngine`'s constructor takes the store and the catalogue as CONFIG
 * for the module-level singletons, not as instances, so there is no injection
 * seam for a stub. The fields are therefore replaced on the constructed
 * instance — the narrowest change that keeps the production constructor
 * untouched.
 *
 * @param {Array<Object>} policies - Policy records to install.
 * @returns {PolicyEngine} The engine.
 */
function engineWith(policies) {
  const store = {
    findForTool(agentId, tool) {
      return policies.filter((p) => p.enabled !== false
        && (p.agentId === agentId || p.agentId === '*')
        && (p.tool === tool || p.tool === '*'));
    }
  };

  const catalog = {
    isKnownTool: (t) => t === 'http_request:GET' || t === 'http_request:POST' || t === 'http_request:DELETE',
    getRiskLevel: (t) => (t === 'http_request:DELETE' ? 'HIGH' : 'LOW'),
    requiresApproval: () => false,
    getTool: (t) => (t === 'http_request:GET'
      ? { recoveryLabel: RecoveryLabel.READ_ONLY }
      : (t === 'http_request:POST'
        ? { recoveryLabel: RecoveryLabel.REVERSIBLE }
        : { recoveryLabel: RecoveryLabel.IRREVERSIBLE }))
  };

  const engine = new PolicyEngine();
  engine.policyStore = store;
  engine.toolCatalog = catalog;
  return engine;
}

test('engine-recovery: the decision carries the resolved recovery label', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({ agentId: 'a1', tool: 'http_request:POST' });

  assert.strictEqual(decision.decision, Decision.ALLOW);
  assert.strictEqual(decision.evidence.recovery.label, RecoveryLabel.REVERSIBLE);
  assert.strictEqual(decision.evidence.recovery.source, 'tool_catalog');
});

test('engine-recovery: the decision root carries no member the ACS normaliser rejects', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({ agentId: 'a1', tool: 'http_request:POST' });

  // ACS SPEC section 13 requires the normaliser to REJECT unknown members at
  // the policy-output root. The recovery record therefore rides inside
  // `evidence`, never as a new root member.
  const ALLOWED = new Set([
    'decision', 'reason', 'message', 'transform', 'warnings', 'approval',
    'evidence', 'result_labels', 'policyId', 'riskLevel', 'requiresApproval'
  ]);
  for (const key of Object.keys(decision)) {
    assert.ok(ALLOWED.has(key), `the decision root must not carry ${key}`);
  }
});

test('engine-recovery: an agent-supplied label does not change the decision label', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:POST',
    recoveryLabel: RecoveryLabel.READ_ONLY
  });

  assert.strictEqual(
    decision.evidence.recovery.label,
    RecoveryLabel.REVERSIBLE,
    'the agent must not be able to relabel a mutation as read-only'
  );
  assert.strictEqual(decision.evidence.recovery.reassignmentAttempted, true);
  assert.strictEqual(decision.evidence.recovery.attemptedLabel, RecoveryLabel.READ_ONLY);
});

test('engine-recovery: a failed recovery prerequisite denies a permitted operation', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:POST',
    context: {
      recoveryPrerequisites: [{ name: 'backup_verified', satisfied: false }]
    }
  });

  assert.strictEqual(decision.decision, Decision.DENY);
  assert.strictEqual(decision.reason, 'recovery_prerequisites_failed');
  assert.deepStrictEqual(decision.evidence.recovery.failedPrerequisites, ['backup_verified']);
});

test('engine-recovery: a satisfied recovery prerequisite leaves the allow standing', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:POST',
    context: {
      recoveryPrerequisites: [{ name: 'backup_verified', satisfied: true }]
    }
  });

  assert.strictEqual(decision.decision, Decision.ALLOW);
  assert.strictEqual(decision.evidence.recovery.narrowed, false);
});

test('engine-recovery: an unknown permission blocks execution', () => {
  const engine = engineWith([]);

  const decision = engine.evaluate({ agentId: 'a1', tool: 'http_request:DELETE' });

  assert.strictEqual(decision.decision, Decision.DENY);
});

test('engine-recovery: a read-only operation survives a failed prerequisite', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:GET', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:GET',
    context: {
      recoveryPrerequisites: [{ name: 'cache_warm', satisfied: false }]
    }
  });

  assert.strictEqual(decision.decision, Decision.ALLOW);
  assert.strictEqual(decision.evidence.recovery.effectiveScope, 'read_only');
});

test('engine-recovery: an approval does not cure a prohibited operation', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'DENY', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:POST',
    context: {
      approval: {
        approved: true,
        approver: 'operator@example',
        policyVersion: '1.0',
        ttlSeconds: 300
      }
    }
  });

  assert.strictEqual(decision.decision, Decision.DENY, 'the prohibition stands');
  assert.strictEqual(decision.approval.curedByApproval, false);
  assert.strictEqual(decision.approval.approved, true, 'the approval is still recorded');
  assert.strictEqual(decision.approval.approver, 'operator@example');
});

test('engine-recovery: an approval does not cure a recovery failure', () => {
  const engine = engineWith([{
    policyId: 'p1', agentId: 'a1', tool: 'http_request:POST', action: 'ALLOW', enabled: true
  }]);

  const decision = engine.evaluate({
    agentId: 'a1',
    tool: 'http_request:POST',
    context: {
      recoveryPrerequisites: [{ name: 'backup_verified', satisfied: false }],
      approval: {
        approved: true,
        approver: 'operator@example'
      }
    }
  });

  assert.strictEqual(decision.decision, Decision.DENY);
  assert.strictEqual(decision.reason, 'recovery_prerequisites_failed');
});

test('engine-recovery: a catalogue failure denies rather than allowing', () => {
  const store = { findForTool: () => [{ policyId: 'p1', agentId: 'a1', tool: '*', action: 'ALLOW', enabled: true }] };
  const catalog = {
    isKnownTool: () => true,
    getRiskLevel: () => 'LOW',
    requiresApproval: () => false,
    // The catalogue throws. The engine must deny, not allow.
    getTool() {
      throw new Error('catalog unavailable');
    }
  };

  const engine = new PolicyEngine();
  engine.policyStore = store;
  engine.toolCatalog = catalog;
  const decision = engine.evaluate({ agentId: 'a1', tool: 'http_request:POST' });

  assert.strictEqual(decision.decision, Decision.DENY);
  assert.strictEqual(decision.reason, 'recovery_resolution_failed');
  assert.strictEqual(decision.evidence.recovery.executionPermitted, false);
});
