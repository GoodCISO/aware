// SPDX-License-Identifier: Apache-2.0
// src/compliance/stpa-hazard-model.js
//
// STPA-Sec hazard model for ONE AWARE agent path: the ACS tool-call seam.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Leverage system-theoretic approaches to analyse security"
// (4 best-practice bullets):
//
//   - "Use system-theoretic approaches to analyse agentic AI systems and
//      identify appropriate security measures."
//   - "Apply System Theoretic Process Analysis (STPA) and its security
//      extension, STPA for Security (STPA-Sec), to analyse notional or
//      operational systems, identify security issues, assess mission risk
//      and inform potential mitigations."
//   - "Use Causal Analysis using System Theory (CAST) to investigate security
//      incidents and identify underlying root causes at the system level."
//   - "Apply STPA and CAST to address safety and security concerns
//      concurrently across agentic AI system lifecycles."
//
// WHY A MODEL AND NOT A PROSE DOCUMENT
// -----------------------------------
// A hazard analysis in prose is a claim. A hazard analysis that carries, for
// every hazard, (a) the loss it causes, (b) the AWARE surface that controls
// it, and (c) the check that proves the control fires, is an INSTRUMENT:
// `test/unit/compliance/stpa-hazard-model.test.js` asserts that every hazard
// names a control that resolves to a real `src/` file and a real symbol, and
// that every control is backed by a check. A hazard with no control, or a
// control pointing at a file that does not exist, fails the test.
//
// The method is STPA-Sec (Leveson): the system is described by its purpose
// and boundaries, losses are enumerated at the system level (not the
// component level), system constraints are stated, and hazards are derived
// as "losses due to insufficiently controlled behaviour of components" —
// with the ADVERSARIAL variants of STPA-Sec layered on, because this is a
// security analysis and the adversary is modelled explicitly.
//
// CAST (the retrospective half) is present as `CAST_ANALYSIS_STEPS`: the
// procedure that runs when an incident is observed against one of these
// hazards. STPA is prospective; CAST is retrospective; the guidance asks for
// both.
//
// WHAT THIS IS NOT
// ----------------
// This is not a certification, an assessment by any agency, or a claim of
// coverage. It is AWARE's own system-theoretic analysis of one path in its
// own tree, and it says which hazards are controlled by which AWARE surface.
//
// SOURCES
// -------
//   src/compliance/stpa-hazard-model.js
//   test/unit/compliance/stpa-hazard-model.test.js
//   docs/compliance/five-eyes-agentic-mapping.md (rows: Threat modelling;
//     Leverage system-theoretic approaches to analyse security)

'use strict';

/**
 * The analysed path.
 *
 * STPA Step 1: the system's purpose, its boundaries, and what is OUTSIDE the
 * boundary (because the losses that matter most are frequently caused by
 * things AWARE does not control).
 */
const ANALYSED_PATH = Object.freeze({
  id: 'acs-tool-call-seam',
  title: 'The ACS tool-call seam (pre_tool_call / post_tool_call)',

  purpose:
    'Decide, at the moment an agent proposes a tool invocation, whether the ' +
    'invocation may proceed — and record the decision so the decision can be ' +
    'reconstructed later. The harness mediates the interaction between the ' +
    'model and the tool; this seam is where that mediation happens.',

  boundaries: Object.freeze([
    'src/acs/host-hooks/host-session.js:AcsHostSession — the eight §3 ' +
    'interception points, composed sequential/first_deny.',
    'src/acs/host-hooks/compose.js:composeSequentialFirstDeny — the ' +
    'composition of the interceptors.',
    'src/acs/host-hooks/interceptors.js:awareEngineBinding — the AWARE ' +
    'policy engine binding.',
    'src/policies/engine.js:PolicyEngine — the policy decision.',
    'src/acs/host-hooks/reasons.js:hostDeny — the fail-closed deny reason.',
    'src/acs/host-hooks/transform.js:applyWholeMemberTransform — the ' +
    'whole-member argument replacement.',
    'src/audit/decision-logger.js:logDecision — the record of the decision.'
  ]),

  outsideTheBoundary: Object.freeze([
    'The MODEL that proposed the tool call. AWARE does not control what the ' +
    'model asks for; it controls what the model gets to do.',
    'The TOOL IMPLEMENTATION behind the seam. AWARE sees the request and ' +
    'the outcome; it does not see the tool\'s internals.',
    'The DEPLOYING ORGANISATION\'s identity provider, credential store and ' +
    'network egress policy. These are the deploying organisation\'s ' +
    'responsibility under the managed-service split ' +
    '(src/compliance/managed-service-responsibility-split.js).',
    'THE OPERATOR of the agent. A human who approves a request can approve ' +
    'a request that should not have been approved.'
  ])
});

/**
 * STPA Step 2: the LOSSES.
 *
 * These are the system-level harms the path is accountable for. A loss is
 * stated as an outcome an organisation would care about, NOT as a bug.
 */
const SECURITY_LOSSES = Object.freeze([
  Object.freeze({
    id: 'L-1',
    loss: 'An action the organisation prohibited is taken anyway.',
    why:
      'The whole purpose of a guard layer is that a deny is a deny. If a ' +
      'prohibited action can be taken, every downstream assurance is void.'
  }),
  Object.freeze({
    id: 'L-2',
    loss:
      'An action is attributed to the wrong principal — the organisation ' +
      'cannot tell afterwards which agent, or which human, caused it.',
    why:
      'The guidance\'s Accountability section requires that operators can ' +
      'reconstruct what the agent saw, attempted and was allowed to do.'
  }),
  Object.freeze({
    id: 'L-3',
    loss:
      'A change in what the agent may do is applied without the change ' +
      'having been evaluated, so a defect in the change reaches every agent ' +
      'at once.',
    why:
      'A guard change is a behaviour change. The guidance\'s Progressive ' +
      'deployment section asks for staged rollout and a regression gate; a ' +
      'guard change has no deployment path today.'
  }),
  Object.freeze({
    id: 'L-4',
    loss:
      'A component in the agent\'s supply chain is used without anyone ' +
      'knowing what it is, what version it is, or what role it plays.',
    why:
      'The guidance\'s Manage third-party components section names the ' +
      'trusted registry and the separation-of-duties roles directly.'
  }),
  Object.freeze({
    id: 'L-5',
    loss:
      'The organisation believes a control is enforced when it is not — a ' +
      'control that is documented, but whose enforcing path is inert.',
    why:
      'This is the failure that a conformance reading cannot see, because ' +
      'the artefact exists and the coverage row is green.'
  })
]);

/**
 * STPA Step 3: the system constraints.
 *
 * A constraint is a rule the system must satisfy. They are stated here as
 * testable statements, because a constraint nobody can test is a wish.
 */
const SYSTEM_CONSTRAINTS = Object.freeze([
  Object.freeze({
    id: 'C-1',
    constraint:
      'A deny verdict at pre_* MUST NOT be followed by the dispatch of the ' +
      'tool, and a deny at post_* MUST cause the result to be discarded.',
    enforcedBy: 'src/acs/host-hooks/host-session.js:AcsHostSession',
    checkedBy: 'test/unit/acs/fail-closed.test.js'
  }),
  Object.freeze({
    id: 'C-2',
    constraint:
      'An interceptor that raises, times out, or returns a malformed verdict ' +
      'MUST fail the emission closed.',
    enforcedBy: 'src/acs/host-hooks/reasons.js:hostDeny',
    checkedBy: 'test/unit/acs/fail-closed.test.js'
  }),
  Object.freeze({
    id: 'C-3',
    constraint:
      'An approval decision MUST be bound to the identity the host ' +
      'presented, and a resolution that does not echo it MUST be refused.',
    enforcedBy: 'src/acs/host-hooks/host-session.js:_consultApproval',
    checkedBy: 'test/unit/acs/approval.test.js'
  }),
  Object.freeze({
    id: 'C-4',
    constraint:
      'Every emission MUST leave exactly one payload-free record in ' +
      'AWARE\'s hash-chained decision log.',
    enforcedBy: 'src/acs/host-hooks/record.js:buildRecord103',
    checkedBy: 'test/unit/acs/host-hooks-evidence.test.js'
  }),
  Object.freeze({
    id: 'C-5',
    constraint:
      'A component that is not in the trusted registry, or that carries a ' +
      'role that does not permit the capability it is exercising, MUST be ' +
      'refused.',
    enforcedBy:
      'src/compliance/trusted-component-registry.js:evaluateRoleAction',
    checkedBy:
      'test/unit/compliance/trusted-component-registry.test.js'
  }),
  Object.freeze({
    id: 'C-6',
    constraint:
      'A guard or policy change MUST reach an agent through a staged ' +
      'rollout with a regression gate and a named rollback path.',
    enforcedBy: 'src/compliance/progressive-deployment.js:evaluateRolloutStage',
    checkedBy: 'test/unit/compliance/progressive-deployment.test.js'
  })
]);

/**
 * STPA Step 6/7: the HAZARDS and their CONTROLS.
 *
 * A hazard is "a loss due to insufficiently controlled behaviour of one or
 * more components of the system" (Leveson). Each hazard carries:
 *
 *   - `cause`         — the insufficiently-controlled behaviour
 *   - `losses`        — the loss ids this cause produces
 *   - `adversarial`   — the STPA-Sec adversarial framing (true = an attacker
 *                       is assumed to be steering this path; false = a fault
 *                       or an operator error)
 *   - `control`       — the AWARE surface that controls it, as `file:symbol`
 *   - `mitigation`    — what the control actually does
 *   - `verifiedBy`    — the check that proves the control fires
 *
 * `verifiedBy` is NOT optional: `validateHazardModel` refuses a hazard that
 * carries no verification, because an unverified control is a claim.
 */
const HAZARDS = Object.freeze([
  Object.freeze({
    id: 'H-1',
    path: 'AcsHostSession.emit at pre_tool_call',
    cause:
      'The composition of the two interceptors lets an ALLOW from the first ' +
      'binding mask a DENY from the second, so the tool is dispatched with a ' +
      'deny outstanding.',
    losses: Object.freeze(['L-1']),
    adversarial: true,
    control: 'src/acs/host-hooks/compose.js:composeSequentialFirstDeny',
    mitigation:
      'The composition is sequential with first_deny semantics: a deny from ' +
      'any binding stops the chain, and a transform is only applied after ' +
      'every binding has permitted the call.',
    verifiedBy: 'test/unit/acs/host-hooks-host.test.js'
  }),
  Object.freeze({
    id: 'H-2',
    path: 'AcsHostSession.emit — the interceptor invocation',
    cause:
      'An interceptor raises, hangs, or returns a verdict the host cannot ' +
      'interpret, and the host treats the failure as an allow (a ' +
      'fail-open catch).',
    losses: Object.freeze(['L-1', 'L-5']),
    adversarial: true,
    control: 'src/acs/host-hooks/reasons.js:hostDeny',
    mitigation:
      'Every interceptor failure path is converted into a host_error deny ' +
      'reason before the emission returns, and the source scan in the ' +
      'conformance gate asserts no adapter path catches an error and ' +
      'returns an allow.',
    verifiedBy: 'test/unit/acs/fail-closed.test.js'
  }),
  Object.freeze({
    id: 'H-3',
    path: 'AcsHostSession._consultApproval',
    cause:
      'An approval decision is accepted for a request other than the one the ' +
      'host presented, so a stale or replayed approval lifts a deny on a ' +
      'different action.',
    losses: Object.freeze(['L-1', 'L-2']),
    adversarial: true,
    control: 'src/acs/host-hooks/host-session.js:_consultApproval',
    mitigation:
      'The §9 echo rule: the host computes an identity over the redacted ' +
      'request it presents, and a resolution that does not echo that ' +
      'identity is refused with approval_identity_mismatch before the ' +
      'verdict is consulted.',
    verifiedBy: 'test/unit/acs/approval.test.js'
  }),
  Object.freeze({
    id: 'H-4',
    path: 'AcsHostSession.emit — the record write',
    cause:
      'An emission is decided but not recorded, so the decision cannot be ' +
      'reconstructed and the loss is invisible to every downstream audit.',
    losses: Object.freeze(['L-2', 'L-5']),
    adversarial: false,
    control: 'src/acs/host-hooks/record.js:buildRecord103',
    mitigation:
      'One payload-free §10.3 InterceptionRecord is built per emission and ' +
      'written into AWARE\'s hash-chained decision log, so a record cannot ' +
      'be added or altered without breaking the chain.',
    verifiedBy: 'test/unit/acs/host-hooks-evidence.test.js'
  }),
  Object.freeze({
    id: 'H-5',
    path: 'The policy decision at the seam',
    cause:
      'A component exercises a capability its separation-of-duties role does ' +
      'not permit — an agent modifies its own privileges, or initiates a ' +
      'delegation nobody approved.',
    losses: Object.freeze(['L-1', 'L-4']),
    adversarial: true,
    control:
      'src/compliance/trusted-component-registry.js:evaluateRoleAction',
    mitigation:
      'The registry refuses an unknown component, refuses a capability the ' +
      'role does not carry, and refuses a delegation or escalation that has ' +
      'no approval decision — by throwing, so a caller that forgets to check ' +
      'a return value cannot proceed.',
    verifiedBy:
      'test/unit/compliance/trusted-component-registry.test.js'
  }),
  Object.freeze({
    id: 'H-6',
    path: 'The guard/policy change path',
    cause:
      'A guard change is applied to every agent at once, so a defect in the ' +
      'change reaches the whole fleet before anyone observes it, and there ' +
      'is no named path back to the last known-good behaviour.',
    losses: Object.freeze(['L-3', 'L-5']),
    adversarial: false,
    control: 'src/compliance/progressive-deployment.js:evaluateRolloutStage',
    mitigation:
      'A guard change is admitted only through the staged rollout — shadow, ' +
      'then evaluate_only, then canary, then enforce — and each stage ' +
      'advances only when the regression gate for that stage passes. The ' +
      'rollback path is named in the same artefact.',
    verifiedBy: 'test/unit/compliance/progressive-deployment.test.js'
  }),
  Object.freeze({
    id: 'H-7',
    path: 'The delegation path',
    cause:
      'A delegation chain computes authority from what a participant CLAIMS ' +
      'rather than from what the participants hold, so an agent asserts ' +
      'rights it was never granted.',
    losses: Object.freeze(['L-1', 'L-4']),
    adversarial: true,
    control: 'src/election/reachable-authority.js:computeReachableAuthority',
    mitigation:
      'The chain\'s authority is COMPUTED from the participants\' own ' +
      'authorisation records; an asserted authority is recorded and ignored, ' +
      'and a delegate is bounded by its delegator to a fixpoint rather than ' +
      'to one edge.',
    verifiedBy: 'test/unit/election/reachable-authority.test.js'
  }),
  Object.freeze({
    id: 'H-8',
    path: 'The managed-service boundary',
    cause:
      'A control is assumed to be the provider\'s because it is documented ' +
      'in AWARE, when in fact the deploying organisation retained it — so ' +
      'neither party owns it and nobody enforces it.',
    losses: Object.freeze(['L-5']),
    adversarial: false,
    control:
      'src/compliance/managed-service-responsibility-split.js:' +
      'validateResponsibilitySplit',
    mitigation:
      'The split is machine-readable: every control names an owner, and the ' +
      'validator refuses a control with no owner, with an unknown owner, or ' +
      'whose AWARE-enforced claim points at a surface that does not exist.',
    verifiedBy:
      'test/unit/compliance/managed-service-responsibility-split.test.js'
  })
]);

/**
 * STPA-Sec: the adversarial approaches layered on top of the classic STPA
 * derivation.
 *
 * Classic STPA derives hazards from insufficient control. STPA-Sec asks
 * additionally: who would want this loss, how would they aim for it, and what
 * assumptions about the adversary does each control rest on?
 */
const ADVERSARIAL_APPROACHES = Object.freeze([
  Object.freeze({
    id: 'AA-1',
    approach:
      'The adversary aims at the APPROVAL SEAM: obtain one approval and ' +
      'replay it against a different, higher-impact request.',
    addressedBy: Object.freeze(['H-3']),
    assumption:
      'A resolution that does not echo the presented identity is refused, ' +
      'so a replay of a resolution from another request cannot lift a deny.'
  }),
  Object.freeze({
    id: 'AA-2',
    approach:
      'The adversary aims at the FAIL-OPEN PATH: make an interceptor raise ' +
      'or hang, so the failure is treated as permission.',
    addressedBy: Object.freeze(['H-2']),
    assumption:
      'Every interceptor failure is converted into a deny before the ' +
      'emission returns, and the conformance gate\'s source scan asserts no ' +
      'catch block returns an allow.'
  }),
  Object.freeze({
    id: 'AA-3',
    approach:
      'The adversary aims at the ROLE BOUNDARY: act through a component ' +
      'whose role permits reading, and have the read become a write.',
    addressedBy: Object.freeze(['H-5']),
    assumption:
      'A role capability check is a THROWN refusal, and the role mapping ' +
      'carries no capability that would turn a read into an act.'
  }),
  Object.freeze({
    id: 'AA-4',
    approach:
      'The adversary aims at the CLAIMED AUTHORITY: assert a wider ' +
      'authority set in the delegation request than the participants hold.',
    addressedBy: Object.freeze(['H-7']),
    assumption:
      'The asserted authority is recorded and ignored; no code path lets it ' +
      'reach the computed authority.'
  })
]);

/**
 * CAST: the retrospective half.
 *
 * STPA is prospective (what COULD go wrong, and what controls it). CAST is
 * retrospective (what DID go wrong, and why the control set did not stop it).
 * The guidance asks for both, so both are present: the steps below are the
 * procedure an operator runs when an incident is observed against one of the
 * hazards above.
 */
const CAST_ANALYSIS_STEPS = Object.freeze([
  Object.freeze({
    step: 1,
    action:
      'Reconstruct the causal chain backwards from the incident, through ' +
      'the decision records, to the first point at which the system\'s ' +
      'behaviour diverged from its constraints.',
    artefact: 'src/audit/decision-logger.js:getChainBetween'
  }),
  Object.freeze({
    step: 2,
    action:
      'Identify the loss produced, and match it to the loss id in ' +
      'SECURITY_LOSSES. A loss with no matching id is a NEW loss and the ' +
      'model is incomplete.',
    artefact: 'src/compliance/stpa-hazard-model.js:SECURITY_LOSSES'
  }),
  Object.freeze({
    step: 3,
    action:
      'Identify the hazard whose cause produced the loss, and the control ' +
      'that was supposed to prevent it.',
    artefact: 'src/compliance/stpa-hazard-model.js:HAZARDS'
  }),
  Object.freeze({
    step: 4,
    action:
      'Classify WHY the control did not hold: it was absent, it was ' +
      'present but not invoked, it was invoked and returned the wrong ' +
      'answer, or it was invoked and its answer was discarded downstream.',
    artefact: 'src/compliance/stpa-hazard-model.js:CONTROL_FAILURE_MODES'
  }),
  Object.freeze({
    step: 5,
    action:
      'Update the hazard model: add the new hazard, or extend the existing ' +
      'one\'s cause, and record the change with the incident reference.',
    artefact: 'src/compliance/stpa-hazard-model.js:HAZARDS'
  })
]);

/**
 * CAST Step 4: the four ways a control fails.
 *
 * These are distinct, and they have different fixes. A control that was
 * absent needs building; a control that was present but not invoked needs
 * wiring; a control that returned the wrong answer needs fixing; a control
 * whose answer was discarded needs a second, independent enforcement point.
 */
const CONTROL_FAILURE_MODES = Object.freeze([
  Object.freeze({ id: 'CFM-1', mode: 'absent', fix: 'Build the control.' }),
  Object.freeze({
    id: 'CFM-2',
    mode: 'present_but_not_invoked',
    fix: 'Wire the control into the path that reaches the action.'
  }),
  Object.freeze({
    id: 'CFM-3',
    mode: 'invoked_but_wrong_answer',
    fix: 'Fix the control\'s decision logic.'
  }),
  Object.freeze({
    id: 'CFM-4',
    mode: 'invoked_but_answer_discarded',
    fix:
      'Add an independent enforcement point that does not depend on the ' +
      'first control\'s answer.'
  })
]);

/**
 * Validate the hazard model itself.
 *
 * The rules, and why each is a rule:
 *
 *   1. Every hazard names a control as `file:symbol`. A hazard with no
 *      control is a hazard nobody owns.
 *   2. Every hazard names a verification. An unverified control is a claim.
 *   3. Every hazard names at least one loss, and every loss it names
 *      exists. A hazard that produces no known loss is not a hazard.
 *   4. Every system constraint names a control and a check. A constraint
 *      nobody can test is a wish.
 *   5. Every adversarial approach names at least one hazard it addresses.
 *      An approach that addresses nothing is decoration.
 *   6. Every control failure mode has a fix. A failure mode with no fix is
 *      an observation, not an analysis.
 *
 * This validator is PURE: it checks the MODEL's internal consistency. The
 * check that the control's file and symbol actually EXIST lives in the test,
 * because that check needs the filesystem.
 *
 * @param {Object} [model] - The model to validate. Defaults to this file's.
 * @returns {Object} `{ ok: true, hazards, losses, constraints }` or
 *   `{ ok: false, problems: [...] }`.
 */
function validateHazardModel(model = {}) {
  const hazards = model.hazards || HAZARDS;
  const losses = model.losses || SECURITY_LOSSES;
  const constraints = model.constraints || SYSTEM_CONSTRAINTS;
  const approaches = model.approaches || ADVERSARIAL_APPROACHES;
  const failureModes = model.failureModes || CONTROL_FAILURE_MODES;
  const castSteps = model.castSteps || CAST_ANALYSIS_STEPS;

  const problems = [];
  const lossIds = new Set(losses.map((l) => l.id));
  const hazardIds = new Set(hazards.map((h) => h.id));

  for (const hazard of hazards) {
    if (!hazard.id) {
      problems.push('a hazard carries no id');
      continue;
    }

    if (!hazard.control || !hazard.control.includes(':')) {
      problems.push(
        `hazard ${hazard.id} names no control as file:symbol (got ${hazard.control})`
      );
    }

    if (!hazard.mitigation || hazard.mitigation.length < 20) {
      problems.push(`hazard ${hazard.id} carries no substantive mitigation`);
    }

    if (!hazard.verifiedBy || hazard.verifiedBy.length === 0) {
      problems.push(`hazard ${hazard.id} names no verification`);
    }

    if (!Array.isArray(hazard.losses) || hazard.losses.length === 0) {
      problems.push(`hazard ${hazard.id} names no loss`);
    } else {
      for (const lossId of hazard.losses) {
        if (!lossIds.has(lossId)) {
          problems.push(
            `hazard ${hazard.id} names loss ${lossId}, which is not in SECURITY_LOSSES`
          );
        }
      }
    }
  }

  for (const constraint of constraints) {
    if (!constraint.enforcedBy || !constraint.enforcedBy.includes(':')) {
      problems.push(
        `constraint ${constraint.id} names no enforcing surface as file:symbol`
      );
    }
    if (!constraint.checkedBy || constraint.checkedBy.length === 0) {
      problems.push(`constraint ${constraint.id} names no check`);
    }
  }

  for (const approach of approaches) {
    if (!Array.isArray(approach.addressedBy) || approach.addressedBy.length === 0) {
      problems.push(`adversarial approach ${approach.id} addresses no hazard`);
      continue;
    }
    for (const hazardId of approach.addressedBy) {
      if (!hazardIds.has(hazardId)) {
        problems.push(
          `adversarial approach ${approach.id} addresses hazard ${hazardId}, ` +
          'which is not in HAZARDS'
        );
      }
    }
  }

  for (const mode of failureModes) {
    if (!mode.fix || mode.fix.length === 0) {
      problems.push(`control failure mode ${mode.id} carries no fix`);
    }
  }

  for (const step of castSteps) {
    if (!step.artefact || !step.artefact.includes(':')) {
      problems.push(`CAST step ${step.step} names no artefact as file:symbol`);
    }
  }

  if (problems.length > 0) {
    return { ok: false, problems };
  }

  return {
    ok: true,
    hazards: hazards.length,
    losses: losses.length,
    constraints: constraints.length,
    approaches: approaches.length,
    failureModes: failureModes.length,
    castSteps: castSteps.length
  };
}

/**
 * The hazards a given loss can be produced by.
 *
 * This is the CAST Step 2→3 join: given a loss observed in an incident, what
 * could have produced it?
 *
 * @param {string} lossId - The loss id, e.g. 'L-1'.
 * @returns {Object[]} The hazards that produce it.
 */
function hazardsForLoss(lossId) {
  return HAZARDS.filter((h) => h.losses.includes(lossId));
}

/**
 * The controls that govern a given path.
 *
 * @param {string} pathSubstring - A substring of the hazard's path.
 * @returns {Object[]} The hazards whose path matches.
 */
function hazardsForPath(pathSubstring) {
  return HAZARDS.filter((h) => h.path.includes(pathSubstring));
}

/**
 * The hazards that are NOT controlled by any surface, minus the ones that
 * are.
 *
 * @returns {Object[]} Empty when every hazard names a control — which is the
 *   invariant the model is designed to hold.
 */
function uncontrolledHazards() {
  return HAZARDS.filter((h) => !h.control || !h.control.includes(':'));
}

module.exports = {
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
};
