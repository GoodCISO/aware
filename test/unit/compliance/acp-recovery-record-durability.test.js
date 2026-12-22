// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/acp-recovery-record-durability.test.js
//
// The C2 finding, made executable.
//
// The ACP coverage matrix's function-5 row says the recovery record "reaches
// no durable artefact". That sentence is a MEASUREMENT, and a measurement
// that can silently become false is worse than no measurement — the matrix
// would then publish a stale claim as a current fact.
//
// This test therefore MEASURES the hops the record would have to survive,
// through the REAL modules, and asserts that the matrix's claim still matches
// what the code does.
//
// THE DISCRIMINATION, which is what makes this a measurement and not a
// restatement:
//
//   1. THE RECORD IS PRESENT IN THE SOURCE. The AWARE policy decision that
//      feeds the engine carries `evidence.recovery`. This is asserted, so a
//      probe whose INPUT lost the record cannot pass the "absent" assertions
//      below by measuring the wrong thing.
//
//   2. THE RECORD IS ABSENT FROM THE VERDICT AND THE RECEIPT. Measured
//      through the real `AcsDecisionEngine`.
//
//   3. THE PROBE CAN OBSERVE PRESENCE. `buildReceipt` DOES carry an
//      `evidence` member when the verdict it is handed has one — asserted
//      with a hand-built verdict. Without this, a probe that always returned
//      "absent" would satisfy (2) forever.
//
//   4. THE MATRIX MATCHES THE MEASUREMENT. If a future change makes the
//      record survive, the probe observes it and the test FAILS — telling the
//      next author to raise the matrix row and ADR-107 §D1 to match.
//
// This test makes NO claim about what the durable artefact should be. It
// claims only that the matrix's current sentence is true of the current code.

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { AcsDecisionEngine } = require('../../../src/acs/decision-engine');
const { buildReceipt } = require('../../../src/acs/receipt');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const MATRIX_PATH = path.join(REPO_ROOT, 'docs/compliance/acp-coverage-matrix.md');

/**
 * The recovery record the real `PolicyEngine.evaluate()` produces.
 *
 * @returns {Object} The recovery record.
 */
function recoveryRecord() {
  return {
    label: 'irreversible',
    source: 'derived_from_tool',
    reassignmentAttempted: false,
    attemptedLabel: null,
    claimedLabel: null,
    effectiveScope: 'none',
    requestedScope: 'none',
    narrowed: false,
    failedPrerequisites: [],
    prerequisitesVerified: false,
    executionPermitted: true,
  };
}

/**
 * The canonical five-member ACS policy input, from the decision-engine's own
 * test suite.
 *
 * @returns {Object} The policy input.
 */
function policyInput() {
  return {
    intervention_point: 'pre_tool_call',
    policy_target: {
      kind: 'tool_args',
      path: '$snap.tool_call.args',
      value: { to: 'customer@example.com', body: 'hello' },
    },
    snapshot: {
      tool_call: { name: 'send_email', args: { to: 'customer@example.com', body: 'hello' } },
    },
    annotations: {},
    tool: { name: 'send_email', clearance: 'internal' },
  };
}

/**
 * Measure where the recovery record survives, through the real modules.
 *
 * @returns {Promise<Object>} The measurement.
 */
async function measure() {
  const recovery = recoveryRecord();
  const decision = {
    decision: 'DENY',
    reason: 'No policy found for send_email (default deny for HIGH risk)',
    policyId: null,
    riskLevel: 'HIGH',
    requiresApproval: true,
    evidence: { recovery },
  };

  const engine = new AcsDecisionEngine({
    policyEngine: { evaluate: () => decision },
    killSwitch: { isRevoked: () => false },
  });

  const result = await engine.evaluate({ policyInput: policyInput(), agentId: 'a1' });
  const verdict = result.verdict;

  const receipt = buildReceipt({
    verdict,
    interceptionPoint: 'pre_tool_call',
    mode: 'enforce',
    sessionId: 'probe-session',
    sequence: 0,
  });

  return {
    // (1) The source carries it.
    recoveryInDecision: Boolean(decision.evidence && decision.evidence.recovery),
    // (2) The verdict and the receipt do not.
    recoveryInVerdict: Boolean(verdict.evidence && verdict.evidence.recovery),
    recoveryInReceipt: Boolean(receipt.verdict.evidence && receipt.verdict.evidence.recovery),
  };
}

test('acp-recovery: the SOURCE decision carries the record, so the absence below is measured', async () => {
  // Without this, an "absent" measurement could be an artefact of a probe
  // whose input never had the record — which would prove nothing about the
  // hops under test.
  const m = await measure();

  assert.strictEqual(
    m.recoveryInDecision,
    true,
    'precondition: the AWARE policy decision must carry evidence.recovery, or the absence ' +
    'measured below says nothing about the ACS hops'
  );
});

test('acp-recovery: the probe can OBSERVE the record at the receipt hop (negative control)', () => {
  // (3) `buildReceipt` DOES carry an evidence member when the verdict it is
  // handed has one. So "absent at the receipt" is a fact about the VERDICT
  // being empty, not about the receipt being unable to carry it.
  const verdictWithRecord = {
    decision: 'deny',
    reason: 'r',
    message: 'm',
    evidence: { recovery: recoveryRecord() },
  };

  const receipt = buildReceipt({
    verdict: verdictWithRecord,
    interventionPoint: 'pre_tool_call',
    mode: 'enforce',
    sessionId: 'probe-session',
    sequence: 0,
  });

  assert.ok(
    receipt.verdict.evidence && receipt.verdict.evidence.recovery,
    'the receipt must carry a recovery record when the verdict carries one — otherwise the ' +
    '"absent at the receipt" measurement below proves nothing'
  );
});

test('acp-recovery: the recovery record does NOT reach the verdict or the receipt', async () => {
  const m = await measure();

  assert.strictEqual(
    m.recoveryInVerdict,
    false,
    'the ACS verdict now carries the recovery record. The matrix function-5 row and ADR-107 §D1 ' +
    'must be updated to say where it reaches, and the row status reconsidered.'
  );

  assert.strictEqual(
    m.recoveryInReceipt,
    false,
    'the receipt now carries the recovery record. The matrix function-5 row and ADR-107 §D1 ' +
    'must be updated to say where it reaches, and the row status reconsidered.'
  );
});

test('acp-recovery: the matrix function-5 row states the boundary the code has', async () => {
  const m = await measure();
  const content = fs.readFileSync(MATRIX_PATH, 'utf8');

  const functionFive = content
    .split('\n')
    .find((line) => /^\|\s*5\s*\|/.test(line) && line.includes('Monitoring and Observability'));

  assert.ok(functionFive, 'the function-5 row must exist');

  // The row must state the measured boundary. If the record became durable
  // and the row still says it did not, the matrix is lying; if the row says
  // the record does not reach a durable artefact while the code now makes it
  // reach one, the matrix is also lying. The test asserts the row and the
  // measurement agree.
  const claimsNoDurableArtefact = /reaches no durable artefact/i.test(functionFive);

  assert.strictEqual(
    claimsNoDurableArtefact,
    !m.recoveryInVerdict && !m.recoveryInReceipt,
    'the matrix function-5 row and the measured behaviour disagree about whether the recovery ' +
    'record reaches a durable artefact. The row must state what the code does.'
  );

  // And the row's status must follow from its own measured reason: a row
  // that names a missing half is `partial`, not `evidenced`.
  const status = functionFive.split('|')[6].replace(/[`\s]/g, '');
  if (claimsNoDurableArtefact) {
    assert.strictEqual(
      status,
      'partial',
      'a function-5 row that names the recovery record as missing from the evidence trail ' +
      'cannot also claim `evidenced`'
    );
  }
});
