// SPDX-License-Identifier: Apache-2.0
// src/compliance/managed-service-responsibility-split.js
//
// The managed-service responsibility split, as a MACHINE-READABLE ARTEFACT.
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// "Managed AI providers" (page 6):
//
//   "Organisations should understand which security responsibilities are
//    performed by the provider and which remain their own."
//
//   "Organisations also retain the risks arising from their use of the
//    service, including potential impacts to security, governance, regulatory
//    and legal obligations. These risks cannot be outsourced simply because
//    the capability is consumed as a managed service."
//
//   "...the managed provider becomes another security-critical dependency
//    whose failure or compromise may affect confidentiality, integrity or
//    availability."
//
// WHY THIS IS A MODULE AND NOT A PARAGRAPH
// ---------------------------------------
// "AWARE enforces X, you retain Y" is only useful if a machine can check it.
// So every control here carries:
//
//   - `owner`        — 'aware' (AWARE enforces it) or 'deployer' (the
//                      deploying organisation retains it)
//   - `awareSurface` — for an 'aware'-owned control, the AWARE file:symbol
//                      that enforces it. For a 'deployer'-owned control,
//                      null, because AWARE does not enforce it.
//   - `retained`     — for a 'deployer'-owned control, what the deploying
//                      organisation must do itself.
//
// The validator REFUSES a control that names no owner, an unknown owner, an
// 'aware'-owned control with no enforcing surface, or an 'aware'-owned
// control whose surface names a file AWARE does not have. A split that
// cannot be checked is a claim about a split.
//
// THE SHAPE OF THE SPLIT
// ----------------------
// The guidance's own logic, applied to AWARE:
//
//   - What AWARE is: the HARNESS. "The harness serves as the orchestration
//     and control layer, managing context, tool calls, memory, retrieval,
//     permissions, approvals, credentials and logging across these
//     components." The parts of that list AWARE actually implements are
//     AWARE's.
//
//   - What the deploying organisation retains: everything AWARE does not
//     touch — the model, the agent's prompt and instruction hierarchy, the
//     credential issuance policy, the network egress, the host, and the
//     liability. "These risks cannot be outsourced simply because the
//     capability is consumed as a managed service."
//
// WHAT THIS IS NOT
// ----------------
// This is not a certification, an assessment, or a claim that any agency
// has reviewed AWARE's split. It is AWARE's own statement of which of its
// controls it enforces and which it leaves with the deploying organisation.
//
// SOURCES
// -------
//   src/compliance/managed-service-responsibility-split.js
//   test/unit/compliance/managed-service-responsibility-split.test.js
//   docs/compliance/five-eyes-agentic-mapping.md (row: Manage third-party
//     components; and the managed-service section of the research record)

'use strict';

/**
 * The owners.
 *
 * 'aware'    — AWARE enforces this control at runtime.
 * 'deployer' — the deploying organisation retains this control. AWARE does
 *              not enforce it, and cannot.
 */
const CONTROL_OWNERS = Object.freeze({
  AWARE: 'aware',
  DEPLOYER: 'deployer'
});

/**
 * The control split.
 *
 * Each entry names:
 *   - `id`          — a stable control id, AWARE-minted (the guidance has
 *                     no control identifiers of its own).
 *   - `control`     — what the control is.
 *   - `owner`       — 'aware' or 'deployer'.
 *   - `awareSurface`— `file:symbol` for an 'aware' control; null for a
 *                     'deployer' control.
 *   - `retained`    — for a 'deployer' control, what the deploying
 *                     organisation must do. null for an 'aware' control.
 *   - `basis`       — the guidance's own words this control answers.
 */
const RESPONSIBILITY_SPLIT = Object.freeze([
  // ── AWARE-ENFORCED ────────────────────────────────────────────────────
  Object.freeze({
    id: 'MSR-A-01',
    control:
      'Every agent tool invocation is decided at a harness seam before the ' +
      'tool runs, and a deny is not dispatched.',
    owner: 'aware',
    awareSurface: 'src/acs/host-hooks/host-session.js:AcsHostSession',
    retained: null,
    basis:
      '"The harness serves as the orchestration and control layer, managing ' +
      'context, tool calls, memory, retrieval, permissions, approvals, ' +
      'credentials and logging across these components."'
  }),
  Object.freeze({
    id: 'MSR-A-02',
    control:
      'A tool is refused when it is not on the allow-list, and its risk ' +
      'level and approval requirement are read from the catalogue.',
    owner: 'aware',
    awareSurface: 'src/policies/engine.js:PolicyEngine',
    retained: null,
    basis:
      '"Restrict tool use to an approved allow list of tools and versions ' +
      'that are regularly verified as secure."'
  }),
  Object.freeze({
    id: 'MSR-A-03',
    control:
      'A component that is not in the trusted registry, or that exercises a ' +
      'capability its separation-of-duties role does not carry, is refused.',
    owner: 'aware',
    awareSurface:
      'src/compliance/trusted-component-registry.js:evaluateRoleAction',
    retained: null,
    basis:
      '"Maintain a trusted registry of third-party components." / ' +
      '"Codify separation of duties by defining roles, such as ' +
      '\'Orchestrator\', \'Reader\' and \'Actuator\'."'
  }),
  Object.freeze({
    id: 'MSR-A-04',
    control:
      'A delegation chain\'s authority is computed from the participants\' ' +
      'own authorisation records, and an agent\'s asserted authority is ' +
      'recorded and ignored.',
    owner: 'aware',
    awareSurface:
      'src/election/reachable-authority.js:computeReachableAuthority',
    retained: null,
    basis:
      '"Prohibit agents from modifying their own privileges or initiating ' +
      'unapproved delegation without explicit expiry timers and recorded ' +
      'grant chains."'
  }),
  Object.freeze({
    id: 'MSR-A-05',
    control:
      'Every decision is written into a hash-chained log that can be ' +
      'verified, so the decision and its outcome can be reconstructed.',
    owner: 'aware',
    awareSurface: 'src/audit/decision-logger.js:logDecision',
    retained: null,
    basis:
      '"Ensure operators can reconstruct what the agent saw, attempted and ' +
      'was allowed to do."'
  }),
  Object.freeze({
    id: 'MSR-A-06',
    control:
      'A high-impact action requires a human approval decision, and the ' +
      'approval is bound to the request the operator was shown.',
    owner: 'aware',
    awareSurface:
      'src/acs/host-hooks/host-session.js:_consultApproval',
    retained: null,
    basis:
      '"Ensure approval boundaries are enforced by the harness or ' +
      'surrounding infrastructure, not by model judgement alone."'
  }),
  Object.freeze({
    id: 'MSR-A-07',
    control:
      'An interceptor failure, a malformed verdict, or an approval resolver ' +
      'that raises, fails the emission closed.',
    owner: 'aware',
    awareSurface: 'src/acs/host-hooks/reasons.js:hostDeny',
    retained: null,
    basis:
      '"Set system configurations to fail-safe by default requiring agents ' +
      'to stop and escalate issues to human reviewers in uncertain ' +
      'scenarios."'
  }),
  Object.freeze({
    id: 'MSR-A-08',
    control:
      'A guard change reaches an agent through a staged rollout with a ' +
      'regression gate and a named rollback path.',
    owner: 'aware',
    awareSurface:
      'src/compliance/progressive-deployment.js:evaluateRolloutStage',
    retained: null,
    basis:
      '"Implement phased deployment with progressively increasing access ' +
      'and autonomy, limiting the action space where required, such as ' +
      'restricted APIs or sandboxing."'
  }),

  // ── DEPLOYER-RETAINED ─────────────────────────────────────────────────
  Object.freeze({
    id: 'MSR-D-01',
    control:
      'The model itself — its weights, its training, its fine-tuning, and ' +
      'the data it was trained on.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation selects the model, vets the provider, ' +
      'and owns the risks that follow from the model\'s behaviour. AWARE ' +
      'does not see or control the model.',
    basis:
      '"Alongside the model, harness ... tools and external data sources, ' +
      'the managed provider becomes another security-critical dependency ' +
      'whose failure or compromise may affect confidentiality, integrity ' +
      'or availability."'
  }),
  Object.freeze({
    id: 'MSR-D-02',
    control:
      'The agent\'s instruction hierarchy — the system prompt, the ' +
      'organisation\'s own policy documents, and the content of the ' +
      'context window.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation owns what the agent is told to do and ' +
      'in what priority order. AWARE enforces the decision at the seam; ' +
      'it does not author the objective the decision is about.',
    basis:
      '"Structure prompt context using a clear instruction hierarchy to ' +
      'ensure agent behaviour aligns with intended priorities and ' +
      'constraints."'
  }),
  Object.freeze({
    id: 'MSR-D-03',
    control:
      'Credential issuance, storage and rotation — the secret material ' +
      'the agent uses to authenticate outward.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation runs the credential store, decides what ' +
      'the agent may authenticate as, and owns the consequences of a ' +
      'leaked credential. AWARE can broker and constrain, but the ' +
      'credential itself is the organisation\'s.',
    basis:
      '"Recommend short-lived, task-scoped credentials issued by the ' +
      'harness rather than standing broad privileges."'
  }),
  Object.freeze({
    id: 'MSR-D-04',
    control:
      'Network egress — what the host and the agent may reach, and from ' +
      'where.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation owns its network perimeter, its DNS and ' +
      'proxy policy, and its data-exfiltration risk. AWARE can restrict ' +
      'egress at the tool seam; it cannot restrict a network it does not ' +
      'administer.',
    basis:
      '"Use sandboxing, restricted egress and credential brokering so ' +
      'compromise of the model does not automatically become system ' +
      'compromise."'
  }),
  Object.freeze({
    id: 'MSR-D-05',
    control:
      'The agent\'s identity lifecycle — who the agent is, when its ' +
      'identity is revoked, and who may re-onboard it.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation owns the identity provider and the ' +
      'revocation decision. AWARE\'s registry and kill-switch act on the ' +
      'organisation\'s identity records; they do not issue them.',
    basis:
      '"Embed strong identity management mechanisms into agents using ' +
      'managed identity services, decentralised identifiers or public key ' +
      'infrastructure."'
  }),
  Object.freeze({
    id: 'MSR-D-06',
    control:
      'Legal accountability, regulatory obligation, and the liability for ' +
      'an outcome the agent caused.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation retains the risk. This is the guidance\'s ' +
      'sharpest line: "These risks cannot be outsourced simply because the ' +
      'capability is consumed as a managed service." AWARE produces ' +
      'evidence; it does not carry liability.',
    basis:
      '"Organisations also retain the risks arising from their use of the ' +
      'service, including potential impacts to security, governance, ' +
      'regulatory and legal obligations. These risks cannot be outsourced ' +
      'simply because the capability is consumed as a managed service."'
  }),
  Object.freeze({
    id: 'MSR-D-07',
    control:
      'The host the agent runs on — its patch level, its OS hardening, and ' +
      'the integrity of the code the agent executes.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation owns the host. AWARE can attest to a ' +
      'component\'s identity and version; it cannot patch the machine.',
    basis:
      '"Ensure mechanisms are in place to verify that agents are running ' +
      'expected and unmodified code."'
  }),
  Object.freeze({
    id: 'MSR-D-08',
    control:
      'The human decisions — what the operator approves, and whether the ' +
      'approval was a good one.',
    owner: 'deployer',
    awareSurface: null,
    retained:
      'The deploying organisation owns the approval outcome and the ' +
      'approval-fatigue risk. AWARE requires the approval to be present ' +
      'and correctly bound; it cannot make it correct.',
    basis:
      '"Clearly assign responsibility and accountability for errors or ' +
      'adverse outcomes caused by the system."'
  })
]);

/**
 * The error thrown on an invalid split.
 */
class ResponsibilitySplitError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ResponsibilitySplitError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Validate the responsibility split.
 *
 * THE RULES, and why each is a rule:
 *
 *   1. Every control names an owner, and the owner is one of 'aware' /
 *      'deployer'. A control with no owner is a control nobody enforces.
 *   2. An 'aware'-owned control names an enforcing surface as `file:symbol`.
 *      The surface is what makes the ownership claim checkable rather than
 *      decorative.
 *   3. A 'deployer'-owned control names what is retained and has NO
 *      enforcing surface. If AWARE enforced it, it would not be retained.
 *   4. The two owner classes are both non-empty. A split where AWARE owns
 *      everything, or retains nothing, is not a split — it is a claim of
 *      coverage or a claim of abstinence.
 *   5. Every control cites a basis. A control with no basis is AWARE's
 *      invention presented as a requirement.
 *
 * This validator is PURE. The check that an 'aware'-owned control's
 * surface actually EXISTS lives in the test, because that needs the
 * filesystem.
 *
 * @param {Object} [split] - The split to validate. Defaults to this file's.
 * @returns {Object} `{ ok: true, aware, deployer, total }` or
 *   `{ ok: false, problems: [...] }`.
 */
function validateResponsibilitySplit(split = RESPONSIBILITY_SPLIT) {
  const problems = [];
  const seen = new Set();

  for (const entry of split) {
    if (!entry.id) {
      problems.push('a control carries no id');
      continue;
    }

    if (seen.has(entry.id)) {
      problems.push(`control ${entry.id} appears more than once`);
    }
    seen.add(entry.id);

    if (!Object.values(CONTROL_OWNERS).includes(entry.owner)) {
      problems.push(
        `control ${entry.id} names owner "${entry.owner}", which is not one of ` +
        `${Object.values(CONTROL_OWNERS).join(' / ')}`
      );
      continue;
    }

    if (entry.owner === CONTROL_OWNERS.AWARE) {
      if (!entry.awareSurface || !entry.awareSurface.includes(':')) {
        problems.push(
          `control ${entry.id} is AWARE-enforced but names no enforcing ` +
          'surface as file:symbol'
        );
      }
      if (entry.retained !== null && entry.retained !== undefined) {
        problems.push(
          `control ${entry.id} is AWARE-enforced, so it cannot also be ` +
          'retained by the deploying organisation'
        );
      }
    } else {
      if (!entry.retained || entry.retained.length === 0) {
        problems.push(
          `control ${entry.id} is deployer-retained but names nothing the ` +
          'deploying organisation must do'
        );
      }
      if (entry.awareSurface !== null && entry.awareSurface !== undefined) {
        problems.push(
          `control ${entry.id} is deployer-retained, so it cannot name an ` +
          'AWARE-enforcing surface'
        );
      }
    }

    if (!entry.basis || entry.basis.length === 0) {
      problems.push(`control ${entry.id} cites no basis`);
    }

    if (!entry.control || entry.control.length === 0) {
      problems.push(`control ${entry.id} names no control`);
    }
  }

  const aware = split.filter(
    (e) => e.owner === CONTROL_OWNERS.AWARE
  ).length;
  const deployer = split.filter(
    (e) => e.owner === CONTROL_OWNERS.DEPLOYER
  ).length;

  if (aware === 0) {
    problems.push('no control is AWARE-enforced: this is not a split');
  }
  if (deployer === 0) {
    problems.push(
      'no control is deployer-retained: this is a claim of coverage, not a ' +
      'split'
    );
  }

  if (problems.length > 0) {
    return { ok: false, problems };
  }

  return { ok: true, aware, deployer, total: split.length };
}

/**
 * The split as a reportable structure.
 *
 * @param {Object} [split] - The split to render.
 * @returns {Object} `{ aware: [...], deployer: [...] }`.
 */
function splitByOwner(split = RESPONSIBILITY_SPLIT) {
  return {
    aware: split.filter((e) => e.owner === CONTROL_OWNERS.AWARE),
    deployer: split.filter((e) => e.owner === CONTROL_OWNERS.DEPLOYER)
  };
}

/**
 * The controls AWARE enforces, as `id → file:symbol`.
 *
 * @param {Object} [split] - The split to render.
 * @returns {Object<string, string>}
 */
function awareSurfaces(split = RESPONSIBILITY_SPLIT) {
  const out = {};

  for (const entry of split) {
    if (entry.owner === CONTROL_OWNERS.AWARE) {
      out[entry.id] = entry.awareSurface;
    }
  }

  return out;
}

/**
 * The controls the deploying organisation retains.
 *
 * @param {Object} [split] - The split to render.
 * @returns {Object[]}
 */
function retainedControls(split = RESPONSIBILITY_SPLIT) {
  return split.filter((e) => e.owner === CONTROL_OWNERS.DEPLOYER);
}

module.exports = {
  CONTROL_OWNERS,
  RESPONSIBILITY_SPLIT,
  ResponsibilitySplitError,
  validateResponsibilitySplit,
  splitByOwner,
  awareSurfaces,
  retainedControls
};
