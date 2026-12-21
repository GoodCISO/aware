// SPDX-License-Identifier: Apache-2.0
// src/policies/recovery-label.js
//
// Recovery label — the CSA Agentic Control Plane Principle 1 recovery record.
//
// ADR-107 §D1. See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md.
//
// The CSA Agentic Control Plane (released 12/07/2026) states, under Principle 1
// ("Recoverability conditions approval, not permission"):
//
//   "Every operation carries a recovery record at policy time, labelled one of
//    four: read-only, reversible, externally reversible, irreversible. The label
//    cannot be reassigned by the agent; the runtime verifies recovery
//    prerequisites and narrows, never widens, when they fail. Permission is
//    established independently of approval: prohibition or unknown permission
//    blocks execution, and human approval cures neither."
//
// This module is a PURE FUNCTION LIBRARY (no I/O, no clock, no randomness), per
// CONTRIBUTING.md §"Pure functions where possible" (lines 140-142). It does not call the policy engine; the engine calls
// it.
//
// THE TWO-VALUE MODEL, AND WHY IT IS TWO VALUES
// ---------------------------------------------
// The CSA sentence names two distinct things, and conflating them is the
// defect this module is structured to prevent:
//
//   1. The RECOVERY RECORD — a four-valued label describing the operation's
//      recoverability. It is assigned at policy time and is IMMUTABLE for the
//      life of the operation. No runtime check changes what the operation IS.
//
//   2. The PERMITTED OPERATION SET — what the runtime will stand behind right
//      now. This is what "narrows, never widens" governs, and it is a separate
//      axis with three values: `none`, `read_only`, `full`.
//
// Keeping them apart is what makes the rules checkable. A failed recovery
// prerequisite does NOT turn a mutation into a read-only operation; it
// withdraws the runtime's standing for the mutation, leaving the operation
// itself unchanged. An irreversible operation has no recovery guarantee to
// lose, so it can never be narrowed INTO a permitted scope.
//
// THE FAIL-OPEN DIRECTIONS THIS MODULE EXISTS TO CLOSE
// ------------------------------------------------------
//   1. An agent names its own recovery class.      -> resolveRecoveryLabel().
//   2. An unknown class means "no constraint".      -> resolveRecoveryLabel().
//   3. A failed prerequisite clears the gate.       -> narrowRecoveryLabel().
//   4. A human approval overrides a prohibition.     -> applyApproval().
//
// Every default in this file resolves to the MOST RESTRICTIVE value. There is
// no path in this module that returns a more permissive scope than the one it
// was given.

'use strict';

/**
 * The four CSA recovery labels. The wire values are snake_case; the CSA prose
 * renders them hyphenated ("read-only", "externally reversible").
 */
const RecoveryLabel = {
  READ_ONLY: 'read_only',
  REVERSIBLE: 'reversible',
  EXTERNALLY_REVERSIBLE: 'externally_reversible',
  IRREVERSIBLE: 'irreversible'
};

/**
 * The permitted-operation scopes, narrowest first.
 *
 * The INDEX is the authority for narrowing: `none` is 0 (narrowest) and `full`
 * is 2 (widest), so a scope may be replaced only by one at a LOWER (narrower)
 * index. `narrowRecoveryLabel()` is the only function that substitutes a
 * scope, and it substitutes downward only.
 */
const RecoveryScope = {
  NONE: 'none',
  READ_ONLY: 'read_only',
  FULL: 'full'
};

/** Scopes ordered narrowest first. */
const SCOPE_LADDER = [RecoveryScope.NONE, RecoveryScope.READ_ONLY, RecoveryScope.FULL];
/**
 * Is this string one of the four labels?
 *
 * @param {*} value - Candidate label.
 * @returns {boolean} True only for an exact label value.
 */
function isKnownRecoveryLabel(value) {
  return Object.values(RecoveryLabel).includes(value);
}

/**
 * The position of a scope on the narrowing ladder.
 *
 * @param {string} scope - A known scope.
 * @returns {number} Index, or -1 for an unknown scope (unknown is treated as
 *   the narrowest, so it never wins a widening comparison).
 */
function scopeIndex(scope) {
  return SCOPE_LADDER.indexOf(scope);
}

/**
 * Derive a recovery label from a tool name.
 *
 * Used when neither the policy nor the catalogue states one. The mapping is
 * conservative: only HTTP methods with an unambiguous reversal story are
 * mapped to anything other than `irreversible`.
 *
 * WHY HTTP GET IS `read_only` AND DELETE IS `irreversible`
 * A GET has no body semantics on the server side and no reversal is needed; a
 * DELETE removes state that AWARE holds no recovery record for. Everything else
 * is `irreversible`, because an unknown tool's side effects are unknown — and
 * an unknown side effect is not a permissive side effect.
 *
 * @param {string} tool - Tool name, e.g. `http_request:GET`.
 * @returns {string} One of the four labels.
 */
function deriveRecoveryLabelFromTool(tool) {
  if (typeof tool !== 'string' || tool.length === 0) {
    return RecoveryLabel.IRREVERSIBLE;
  }

  const method = tool.includes(':') ? tool.slice(tool.indexOf(':') + 1) : tool;

  switch (method.toUpperCase()) {
    case 'GET':
    case 'HEAD':
    case 'OPTIONS':
      return RecoveryLabel.READ_ONLY;
    default:
      return RecoveryLabel.IRREVERSIBLE;
  }
}

/**
 * Resolve the recovery label for an operation.
 *
 * THE LABEL IS ASSIGNED AT POLICY TIME. The request is NOT an input to the
 * label: a request that carries `recoveryLabel` cannot change the outcome, and
 * the attempt is recorded so the caller can surface it.
 *
 * @param {Object} args
 * @param {Object} [args.policy] - The policy record (may carry `recoveryLabel`).
 * @param {Object} [args.request] - The tool-call request (may carry a
 *   request-supplied `recoveryLabel`, which is ignored and recorded).
 * @param {Object} [args.toolCatalogEntry] - The catalogue entry (may carry
 *   `recoveryLabel`).
 * @returns {Object} Resolution: `{ label, source, reassignmentAttempted,
 *   attemptedLabel, claimedLabel }`.
 */
function resolveRecoveryLabel({ policy = {}, request = {}, toolCatalogEntry = null } = {}) {
  const claimedLabel = isKnownRecoveryLabel(policy.recoveryLabel)
    ? policy.recoveryLabel
    : null;

  // A request-supplied label is READ ONLY to detect the attempt. It never
  // reaches the returned label.
  const attemptedLabel = isKnownRecoveryLabel(request && request.recoveryLabel)
    ? request.recoveryLabel
    : null;

  let label;
  let source;

  if (claimedLabel) {
    label = claimedLabel;
    source = 'policy';
  } else if (toolCatalogEntry && isKnownRecoveryLabel(toolCatalogEntry.recoveryLabel)) {
    label = toolCatalogEntry.recoveryLabel;
    source = 'tool_catalog';
  } else if (policy.tool || request.tool) {
    // The tool is named, so a class can be derived from it. The derived class
    // may still be `irreversible` — that is the honest answer for a tool whose
    // side effects are not known.
    label = deriveRecoveryLabelFromTool(policy.tool || request.tool);
    source = 'derived_from_tool';
  } else {
    // NOTHING is known about this operation. The most restrictive label is
    // the only sound answer.
    label = RecoveryLabel.IRREVERSIBLE;
    source = 'default_fail_closed';
  }

  return {
    label,
    source,
    reassignmentAttempted: attemptedLabel !== null,
    attemptedLabel,
    claimedLabel
  };
}

/**
 * The permitted scope a label supports when its recovery guarantee holds.
 *
 * @param {string} label - A known recovery label.
 * @returns {string} One of the three scopes.
 */
function scopeForLabel(label) {
  switch (label) {
    case RecoveryLabel.READ_ONLY:
      return RecoveryScope.READ_ONLY;
    case RecoveryLabel.REVERSIBLE:
    case RecoveryLabel.EXTERNALLY_REVERSIBLE:
      return RecoveryScope.FULL;
    case RecoveryLabel.IRREVERSIBLE:
    default:
      // An irreversible operation has no recovery guarantee, so the recovery
      // record alone can never stand behind it. It needs an authority the
      // recovery record cannot provide.
      return RecoveryScope.NONE;
  }
}

/**
 * Apply recovery prerequisites, narrowing the permitted operation set.
 *
 * THE NARROWING IS ONE-DIRECTIONAL. The scope may move to a NARROWER scope
 * only. A satisfied prerequisite never raises it, and no prerequisite result
 * can move a scope wider than the one the label supports.
 *
 * THE THREE PREREQUISITE STATES ARE DISTINCT, AND CONFLATING THEM IS THE BUG
 * THIS FUNCTION EXISTS TO AVOID:
 *
 *   - `prerequisites` ABSENT (undefined): the operation declares no recovery
 *     prerequisites, so there is nothing to verify and nothing to narrow. The
 *     scope stands and `prerequisitesVerified` is false. Narrowing here would
 *     silently deny every policy that never declared a prerequisite.
 *   - `prerequisites` present but NOT an array: the prerequisite specification
 *     is malformed. That is an error, not an absence, so it fails closed and
 *     narrows to `none`.
 *   - `prerequisites` present as an array: each entry is verified. An entry
 *     whose `satisfied` is not exactly `true` is a FAILURE and narrows.
 *
 * @param {Object} args
 * @param {string} args.label - The policy-time label.
 * @param {Array<{name: string, satisfied: boolean}>} [args.prerequisites] -
 *   Recovery prerequisites to verify.
 * @returns {Object} `{ label, effectiveScope, narrowed, widened, failed,
 *   satisfied, prerequisitesVerified }`.
 */
function narrowRecoveryLabel({ label, prerequisites } = {}) {
  const baseLabel = isKnownRecoveryLabel(label) ? label : RecoveryLabel.IRREVERSIBLE;
  const baseScope = scopeForLabel(baseLabel);
  const baseIndex = scopeIndex(baseScope);

  // Case 1: no prerequisites declared. Nothing to verify, nothing to narrow.
  if (prerequisites === undefined || prerequisites === null) {
    return {
      label: baseLabel,
      effectiveScope: baseScope,
      narrowed: false,
      widened: false,
      failed: [],
      satisfied: [],
      prerequisitesVerified: false
    };
  }

  // Case 2: malformed prerequisite specification. An error, not an absence.
  if (!Array.isArray(prerequisites)) {
    return {
      label: baseLabel,
      effectiveScope: RecoveryScope.NONE,
      narrowed: baseScope !== RecoveryScope.NONE,
      widened: false,
      failed: ['malformed_prerequisite_specification'],
      satisfied: [],
      prerequisitesVerified: false
    };
  }

  // Case 3: a declared list. Verify each entry.
  const failed = prerequisites.filter((p) => !p || p.satisfied !== true);
  const satisfied = prerequisites.filter((p) => p && p.satisfied === true);

  let effectiveScope = baseScope;

  if (failed.length > 0) {
    // A failed recovery prerequisite means the guarantee the label relied on is
    // unavailable. For a read-only operation there was no guarantee to lose,
    // so its scope stands; for any mutation the guarantee is what authorised
    // it, so the guarantee is gone and the scope narrows to `none`.
    effectiveScope = baseScope === RecoveryScope.READ_ONLY
      ? RecoveryScope.READ_ONLY
      : RecoveryScope.NONE;
  }

  // `none` is 0 and `full` is 2, so a WIDER scope has a HIGHER index. The
  // guard therefore fires when the effective index is GREATER than the base.
  const widened = scopeIndex(effectiveScope) > baseIndex;

  // Belt and braces: if any computation path ever produced a WIDER scope, the
  // base scope wins. Narrowing is a one-way door and this is the door.
  if (widened) {
    effectiveScope = baseScope;
  }

  return {
    label: baseLabel,
    effectiveScope,
    // A narrower scope has a LOWER index, so "narrowed" means the effective
    // index is below the base index.
    narrowed: scopeIndex(effectiveScope) < baseIndex,
    widened: false,
    failed: failed.map((p) => (p && p.name) || 'unnamed_prerequisite'),
    satisfied: satisfied.map((p) => p.name),
    prerequisitesVerified: true
  };
}

/**
 * Does the effective scope still authorise the operation AS REQUESTED?
 *
 * The requested scope is the scope the operation actually needs: a read
 * operation needs `read_only`, a mutation needs `full`. When the effective
 * scope is narrower than the requested one, the runtime does not stand behind
 * the operation and the caller must deny it.
 *
 * @param {Object} args
 * @param {string} args.effectiveScope - The scope after narrowing.
 * @param {string} args.requestedScope - The scope the operation needs.
 * @returns {boolean} True only when the effective scope covers the requested
 *   scope.
 */
function permitsExecution({ effectiveScope, requestedScope } = {}) {
  const effective = scopeIndex(effectiveScope);
  const requested = scopeIndex(requestedScope);

  if (effective === -1 || requested === -1) {
    return false;
  }
  return effective >= requested;
}

/**
 * The scope an operation needs, derived from its recovery label.
 *
 * @param {string} label - A known recovery label.
 * @returns {string} One of the three scopes.
 */
function requestedScopeForLabel(label) {
  return isKnownRecoveryLabel(label) ? scopeForLabel(label) : RecoveryScope.FULL;
}

/**
 * Apply a human approval to a policy decision.
 *
 * PRINCIPLE 1: "prohibition or unknown permission blocks execution, and human
 * approval cures neither." So `applyApproval()` NEVER converts a denial into
 * an allow. It records the approval — who approved what, under which policy
 * version, for how long, and what happens on timeout — and leaves the verdict
 * standing.
 *
 * @param {Object} args
 * @param {string} args.decision - The decision under consideration.
 * @param {string} [args.reason] - The decision's reason.
 * @param {boolean} [args.approved] - Whether an approval was granted.
 * @param {string} [args.approver] - Who approved.
 * @param {string} [args.policyVersion] - The policy version under which the
 *   approval was granted.
 * @param {number} [args.ttlSeconds] - How long the approval lasts.
 * @param {string} [args.timeoutBehavior] - What happens when the approval
 *   expires. `allow` is coerced to `deny`: "silence is never consent".
 * @returns {Object} The decision with the approval recorded.
 */
function applyApproval({
  decision,
  reason,
  approved = false,
  approver,
  policyVersion,
  ttlSeconds,
  timeoutBehavior
} = {}) {
  const approvalRecorded = approved === true && typeof approver === 'string' && approver.length > 0;

  return {
    decision,
    reason,
    approved: approvalRecorded,
    approver: approvalRecorded ? approver : null,
    policyVersion: approvalRecorded ? policyVersion : null,
    ttlSeconds: approvalRecorded ? ttlSeconds : null,
    timeoutBehavior: approvalRecorded
      ? (timeoutBehavior === 'allow' ? 'deny' : (timeoutBehavior || 'deny'))
      : 'deny',
    // The load-bearing field. An approval NEVER cures a denial.
    curedByApproval: false
  };
}

module.exports = {
  RecoveryLabel,
  RecoveryScope,
  SCOPE_LADDER,
  isKnownRecoveryLabel,
  scopeIndex,
  deriveRecoveryLabelFromTool,
  resolveRecoveryLabel,
  scopeForLabel,
  narrowRecoveryLabel,
  permitsExecution,
  requestedScopeForLabel,
  applyApproval
};
