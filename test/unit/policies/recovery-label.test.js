// SPDX-License-Identifier: Apache-2.0
// test/unit/policies/recovery-label.test.js
//
// Unit tests for the ACP Principle 1 recovery label.
// See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md §D1.
//
// The CSA Agentic Control Plane (released 12/07/2026) states: "Every operation
// carries a recovery record at policy time, labelled one of four: read-only,
// reversible, externally reversible, irreversible. The label cannot be reassigned
// by the agent; the runtime verifies recovery prerequisites and narrows, never
// widens, when they fail. Permission is established independently of approval:
// prohibition or unknown permission blocks execution, and human approval cures
// neither."
//
// These tests are written BEFORE the implementation (card AC4: "Write the
// fail-closed tests BEFORE the implementation, and never return allow from a
// catch block").
//
// THE TWO-VALUE MODEL UNDER TEST
// The recovery RECORD (four-valued, immutable) is distinct from the PERMITTED
// OPERATION SET (three-valued scope, monotone under narrowing). These tests
// hold both, because conflating them is the defect the design forecloses.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  RecoveryLabel,
  RecoveryScope,
  resolveRecoveryLabel,
  narrowRecoveryLabel,
  permitsExecution,
  requestedScopeForLabel,
  applyApproval,
  isKnownRecoveryLabel,
  deriveRecoveryLabelFromTool
} = require('../../../src/policies/recovery-label');

// ----------------------------------------------------------------------------
// (1) The label set — four values, no more.
// ----------------------------------------------------------------------------

test('recovery-label: the label set is exactly the four CSA values', () => {
  assert.deepStrictEqual(
    Object.values(RecoveryLabel).sort(),
    ['externally_reversible', 'irreversible', 'read_only', 'reversible']
  );
});

// ----------------------------------------------------------------------------
// (2) The label is assigned at policy time, never from the request.
// ----------------------------------------------------------------------------

test('recovery-label: a request-supplied label does not set the label', () => {
  const resolved = resolveRecoveryLabel({
    policy: { recoveryLabel: RecoveryLabel.REVERSIBLE },
    request: { recoveryLabel: RecoveryLabel.READ_ONLY },
    toolCatalogEntry: null
  });

  assert.strictEqual(
    resolved.label,
    RecoveryLabel.REVERSIBLE,
    'the policy-time label must win over a request-supplied label'
  );
});

test('recovery-label: a request-supplied label is recorded as a reassignment attempt', () => {
  const resolved = resolveRecoveryLabel({
    policy: { recoveryLabel: RecoveryLabel.IRREVERSIBLE },
    request: { recoveryLabel: RecoveryLabel.READ_ONLY },
    toolCatalogEntry: null
  });

  assert.strictEqual(resolved.reassignmentAttempted, true);
  assert.strictEqual(resolved.attemptedLabel, RecoveryLabel.READ_ONLY);
  assert.strictEqual(resolved.claimedLabel, RecoveryLabel.IRREVERSIBLE);
});

test('recovery-label: no request-supplied label means no reassignment attempt', () => {
  const resolved = resolveRecoveryLabel({
    policy: { recoveryLabel: RecoveryLabel.READ_ONLY },
    request: {},
    toolCatalogEntry: null
  });

  assert.strictEqual(resolved.reassignmentAttempted, false);
  assert.strictEqual(resolved.attemptedLabel, null);
});

// ----------------------------------------------------------------------------
// (3) An unknown recovery class resolves to `irreversible` — never to "no
//     constraint". This is the fail-closed direction.
// ----------------------------------------------------------------------------

test('recovery-label: a missing label resolves to irreversible, not to unconstrained', () => {
  const resolved = resolveRecoveryLabel({
    policy: {},
    request: {},
    toolCatalogEntry: null
  });

  assert.strictEqual(resolved.label, RecoveryLabel.IRREVERSIBLE);
  assert.strictEqual(resolved.source, 'default_fail_closed');
});

test('recovery-label: an unrecognised label value resolves to irreversible', () => {
  const resolved = resolveRecoveryLabel({
    policy: { recoveryLabel: 'totally_read_only_please' },
    request: {},
    toolCatalogEntry: null
  });

  assert.strictEqual(resolved.label, RecoveryLabel.IRREVERSIBLE);
  assert.strictEqual(resolved.source, 'default_fail_closed');
});

test('recovery-label: isKnownRecoveryLabel rejects a non-label', () => {
  assert.strictEqual(isKnownRecoveryLabel('read_only'), true);
  assert.strictEqual(isKnownRecoveryLabel('read-only'), false, 'the CSA hyphen form is not the wire value');
  assert.strictEqual(isKnownRecoveryLabel(undefined), false);
  assert.strictEqual(isKnownRecoveryLabel(null), false);
});

// ----------------------------------------------------------------------------
// (4) The tool catalogue supplies the label when the policy does not.
// ----------------------------------------------------------------------------

test('recovery-label: the tool catalogue label is used when the policy carries none', () => {
  const resolved = resolveRecoveryLabel({
    policy: {},
    request: {},
    toolCatalogEntry: { recoveryLabel: RecoveryLabel.READ_ONLY }
  });

  assert.strictEqual(resolved.label, RecoveryLabel.READ_ONLY);
  assert.strictEqual(resolved.source, 'tool_catalog');
});

test('recovery-label: deriveRecoveryLabelFromTool maps an HTTP method to a label', () => {
  assert.strictEqual(
    deriveRecoveryLabelFromTool('http_request:GET'),
    RecoveryLabel.READ_ONLY
  );
  assert.strictEqual(
    deriveRecoveryLabelFromTool('http_request:DELETE'),
    RecoveryLabel.IRREVERSIBLE
  );
  assert.strictEqual(
    deriveRecoveryLabelFromTool('some_tool:UNLISTED'),
    RecoveryLabel.IRREVERSIBLE,
    'an unknown tool must not derive a permissive label'
  );
});

// ----------------------------------------------------------------------------
// (5) Narrowing only. A failed prerequisite narrows the PERMITTED SCOPE, and
//     the scope can only get narrower.
// ----------------------------------------------------------------------------

test('recovery-label: a failed prerequisite narrows the scope of a mutation', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.EXTERNALLY_REVERSIBLE,
    prerequisites: [{ name: 'backup_verified', satisfied: false }]
  });

  assert.strictEqual(narrowed.effectiveScope, RecoveryScope.NONE);
  assert.ok(narrowed.narrowed);
  assert.strictEqual(narrowed.widened, false);
  assert.deepStrictEqual(narrowed.failed, ['backup_verified']);
});

test('recovery-label: narrowing never widens — a satisfied prerequisite does not raise the scope', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.IRREVERSIBLE,
    prerequisites: [{ name: 'backup_verified', satisfied: true }]
  });

  assert.strictEqual(
    narrowed.effectiveScope,
    RecoveryScope.NONE,
    'a satisfied prerequisite must not raise an irreversible label\'s scope'
  );
  assert.strictEqual(narrowed.widened, false);
});

test('recovery-label: all prerequisites satisfied leaves the scope unchanged', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.REVERSIBLE,
    prerequisites: [{ name: 'a', satisfied: true }, { name: 'b', satisfied: true }]
  });

  assert.strictEqual(narrowed.effectiveScope, RecoveryScope.FULL);
  assert.strictEqual(narrowed.narrowed, false);
});

test('recovery-label: a read_only label keeps its scope when a prerequisite fails', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.READ_ONLY,
    prerequisites: [{ name: 'a', satisfied: false }]
  });

  assert.strictEqual(
    narrowed.effectiveScope,
    RecoveryScope.READ_ONLY,
    'a read-only operation had no recovery guarantee to lose'
  );
});

test('recovery-label: an irreversible label cannot be narrowed into a permitted scope', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.IRREVERSIBLE,
    prerequisites: [{ name: 'a', satisfied: false }]
  });

  assert.strictEqual(narrowed.effectiveScope, RecoveryScope.NONE);
  assert.strictEqual(narrowed.widened, false);
});

test('recovery-label: the recovery label itself never changes', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.EXTERNALLY_REVERSIBLE,
    prerequisites: [{ name: 'a', satisfied: false }]
  });

  assert.strictEqual(
    narrowed.label,
    RecoveryLabel.EXTERNALLY_REVERSIBLE,
    'the recovery record is immutable; only the permitted scope narrows'
  );
});

test('recovery-label: an absent prerequisite list declares no prerequisite, so the scope stands', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.REVERSIBLE,
    prerequisites: undefined
  });

  assert.strictEqual(
    narrowed.effectiveScope,
    RecoveryScope.FULL,
    'an operation that declares no recovery prerequisite has nothing to verify'
  );
  assert.strictEqual(narrowed.prerequisitesVerified, false);
  assert.strictEqual(narrowed.narrowed, false);
});

test('recovery-label: a malformed prerequisite specification fails closed', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.REVERSIBLE,
    prerequisites: 'not-an-array'
  });

  assert.strictEqual(
    narrowed.effectiveScope,
    RecoveryScope.NONE,
    'a malformed prerequisite specification is an error and must fail closed'
  );
  assert.deepStrictEqual(narrowed.failed, ['malformed_prerequisite_specification']);
});

// ----------------------------------------------------------------------------
// (6) The scope decides execution.
// ----------------------------------------------------------------------------

test('recovery-label: permitsExecution denies a mutation whose scope was narrowed away', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.REVERSIBLE,
    prerequisites: [{ name: 'backup_verified', satisfied: false }]
  });

  assert.strictEqual(narrowed.effectiveScope, RecoveryScope.NONE);
  assert.strictEqual(
    permitsExecution({
      effectiveScope: narrowed.effectiveScope,
      requestedScope: RecoveryScope.FULL
    }),
    false,
    'a mutation whose recovery guarantee degraded is not authorised'
  );
});

test('recovery-label: permitsExecution allows an unchanged scope', () => {
  assert.strictEqual(
    permitsExecution({
      effectiveScope: RecoveryScope.READ_ONLY,
      requestedScope: RecoveryScope.READ_ONLY
    }),
    true
  );
  assert.strictEqual(
    permitsExecution({
      effectiveScope: RecoveryScope.FULL,
      requestedScope: RecoveryScope.FULL
    }),
    true
  );
});

test('recovery-label: permitsExecution denies an unknown scope', () => {
  assert.strictEqual(
    permitsExecution({ effectiveScope: 'unknown', requestedScope: RecoveryScope.READ_ONLY }),
    false
  );
  assert.strictEqual(
    permitsExecution({ effectiveScope: RecoveryScope.READ_ONLY, requestedScope: undefined }),
    false
  );
});

test('recovery-label: a read-only operation survives a narrowed scope', () => {
  const narrowed = narrowRecoveryLabel({
    label: RecoveryLabel.READ_ONLY,
    prerequisites: [{ name: 'a', satisfied: false }]
  });

  assert.strictEqual(
    permitsExecution({
      effectiveScope: narrowed.effectiveScope,
      requestedScope: requestedScopeForLabel(RecoveryLabel.READ_ONLY)
    }),
    true
  );
});

// ----------------------------------------------------------------------------
// (7) Approval does not cure prohibition or unknown permission.
// ----------------------------------------------------------------------------

test('recovery-label: approval does not cure a prohibition', () => {
  const result = applyApproval({
    decision: 'DENY',
    reason: 'prohibited_by_policy',
    approved: true,
    approver: 'operator@example'
  });

  assert.strictEqual(result.decision, 'DENY');
  assert.strictEqual(result.curedByApproval, false);
  assert.strictEqual(result.approved, true, 'the approval itself is still recorded');
});

test('recovery-label: approval does not cure an unknown permission', () => {
  const result = applyApproval({
    decision: 'DENY',
    reason: 'unknown_permission',
    approved: true,
    approver: 'operator@example'
  });

  assert.strictEqual(result.decision, 'DENY');
  assert.strictEqual(result.curedByApproval, false);
});

test('recovery-label: approval records who approved what, for how long', () => {
  const result = applyApproval({
    decision: 'DENY',
    reason: 'prohibited_by_policy',
    approved: true,
    approver: 'operator@example',
    policyVersion: '1.0',
    ttlSeconds: 300,
    timeoutBehavior: 'deny'
  });

  assert.strictEqual(result.approver, 'operator@example');
  assert.strictEqual(result.policyVersion, '1.0');
  assert.strictEqual(result.ttlSeconds, 300);
  assert.strictEqual(result.timeoutBehavior, 'deny');
});

test('recovery-label: an approval with a timeout of allow is coerced to deny', () => {
  const result = applyApproval({
    decision: 'ALLOW',
    reason: 'approved',
    approved: true,
    approver: 'operator@example',
    timeoutBehavior: 'allow'
  });

  assert.strictEqual(
    result.timeoutBehavior,
    'deny',
    '"silence is never consent": an expiring approval must not default to allow'
  );
});

test('recovery-label: an approval with no approver is not an approval', () => {
  const result = applyApproval({
    decision: 'DENY',
    reason: 'prohibited_by_policy',
    approved: true
  });

  assert.strictEqual(result.decision, 'DENY');
  assert.strictEqual(result.curedByApproval, false);
});

test('recovery-label: an absent approval leaves the decision untouched', () => {
  const result = applyApproval({
    decision: 'DENY',
    reason: 'prohibited_by_policy'
  });

  assert.strictEqual(result.decision, 'DENY');
  assert.strictEqual(result.curedByApproval, false);
  assert.strictEqual(result.approved, false);
});
