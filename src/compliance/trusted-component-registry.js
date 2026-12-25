// SPDX-License-Identifier: Apache-2.0
// src/compliance/trusted-component-registry.js
//
// Five Eyes joint guidance "Careful adoption of agentic AI services",
// section "Manage third-party components" (11 best-practice bullets).
//
// WHAT THIS IS
// -----------
// A machine-readable registry of the COMPONENTS AWARE depends on, each
// entry carrying:
//
//   - component identity and version
//   - the allow-list entries the component is reachable through (the tool
//     names AWARE's guard matches on, and/or the ACS interception points it
//     governs)
//   - a separation-of-duties ROLE: 'Orchestrator' | 'Reader' | 'Actuator'
//   - a provenance record (where the component came from, how it is
//     verified)
//
// It also carries the SEPARATION-OF-DUTIES RULE the guidance names
// verbatim — "Codify separation of duties by defining roles, such as
// 'Orchestrator', 'Reader' and 'Actuator'" — and the DELEGATION RULE:
// "Prohibit agents from modifying their own privileges or initiating
// unapproved delegation without [approval]".
//
// WHY IT IS A REGISTRY AND NOT PROSE
// ---------------------------------
// AWARE already allow-lists tools: `src/policies/tool-catalog.js` carries
// the catalogue and `src/policies/engine.js` denies an unknown tool. What
// AWARE did NOT have was the third dimension the guidance names — a role
// per component, and a checkable rule about who may change it. A prose
// sentence about separation of duties is a claim. This module is the rule,
// and `test/unit/compliance/trusted-component-registry.test.js` is the
// instrument that fires on a breach.
//
// THE FAIL-CLOSED PROPERTY
// ------------------------
// An unknown component is REFUSED, not warned about. A registry that
// tolerates an unknown entry is an allow-list that does not allow-list.
// `assertTrustedComponent` throws `TrustedComponentRegistryError`.
//
// NOTHING HERE IS A CONFORMANCE CLAIM
// ----------------------------------
// The guidance is advice to adopting organisations. It carries no control
// identifiers and no agency has assessed AWARE. This registry records
// AWARE's own supply-chain posture; it asserts no coverage of, agreement
// with, or approval by any agency.
//
// SOURCES
// -------
//   src/compliance/trusted-component-registry.js
//   test/unit/compliance/trusted-component-registry.test.js
//   docs/compliance/five-eyes-agentic-mapping.md (row: Manage third-party
//     components)

'use strict';

/**
 * The separation-of-duties roles the guidance names, verbatim.
 *
 * 'Orchestrator' — decides and delegates. May not itself actuate.
 * 'Reader'       — reads. May not actuate or delegate.
 * 'Actuator'     — performs a write or an effect. May not delegate.
 *
 * The roles are MUTUALLY EXCLUSIVE per component. A component may not
 * carry two roles; a component whose role is not one of these three is
 * refused. This is the codified form of "Codify separation of duties by
 * defining roles, such as 'Orchestrator', 'Reader' and 'Actuator'".
 *
 * @type {ReadonlyArray<string>}
 */
const SEPARATION_OF_DUTIES_ROLES = Object.freeze([
  'Orchestrator',
  'Reader',
  'Actuator'
]);

/**
 * The capability classes each role may exercise.
 *
 * The mapping is the enforcement surface: `evaluateRoleAction` refuses an
 * action whose capability the role does not carry. It is deliberately
 * coarse — three roles, three capability classes — because a fine-grained
 * matrix is a second permission system with a second thing to get wrong.
 *
 * @type {Readonly<Object<string, ReadonlyArray<string>>>}
 */
const ROLE_CAPABILITIES = Object.freeze({
  Orchestrator: Object.freeze(['delegate', 'read']),
  Reader: Object.freeze(['read']),
  Actuator: Object.freeze(['actuate', 'read'])
});

/**
 * The capabilities that ALWAYS require an approval decision, whatever the
 * role. A delegation is one of them, because the guidance names it
 * directly: "Prohibit agents from modifying their own privileges or
 * initiating unapproved delegation without [approval]".
 *
 * @type {ReadonlyArray<string>}
 */
const APPROVAL_REQUIRED_CAPABILITIES = Object.freeze([
  'delegate',
  'escalate'
]);

/**
 * The error thrown on a registry breach. A registry that warns is a
 * registry that does not gate.
 */
class TrustedComponentRegistryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TrustedComponentRegistryError';
    this.code = code;
  }
}

/**
 * The registry itself.
 *
 * The registry is the SOURCE OF TRUTH for "which components may AWARE
 * depend on, in which version, with which role, reachable through which
 * allow-listed tools". The tool catalogue in `src/policies/tool-catalog.js`
 * remains the source of truth for risk level and approval requirement; the
 * two are related but not merged, because the catalogue is per-tool and
 * the registry is per-component.
 */
class TrustedComponentRegistry {
  /**
   * @param {Object} [options]
   * @param {Array<Object>} [options.components] - The registry entries.
   */
  constructor({ components = [] } = {}) {
    /** @type {Map<string, Object>} */
    this.components = new Map();

    for (const entry of components) {
      this.register(entry);
    }
  }

  /**
   * Register one component.
   *
   * @param {Object} entry
   * @param {string} entry.id - Component identity, e.g. 'agent-hooks-ctk'.
   * @param {string} entry.version - The pinned version.
   * @param {string[]} entry.allowListEntries - The allow-listed tool names
   *   and/or ACS interception points the component is reachable through.
   * @param {string} entry.role - One of SEPARATION_OF_DUTIES_ROLES.
   * @param {string} entry.provenance - Where the component came from.
   * @param {string} [entry.verification] - How the component is verified.
   * @param {string} [entry.kind] - 'third-party' | 'first-party'.
   * @returns {Object} The normalised entry.
   */
  register(entry) {
    if (!entry || typeof entry !== 'object') {
      throw new TrustedComponentRegistryError(
        'REGISTRY_INVALID_ENTRY',
        'a registry entry must be an object'
      );
    }

    for (const field of ['id', 'version', 'role', 'provenance']) {
      if (typeof entry[field] !== 'string' || entry[field].length === 0) {
        throw new TrustedComponentRegistryError(
          'REGISTRY_INVALID_ENTRY',
          `registry entry is missing a non-empty "${field}"`
        );
      }
    }

    if (!Array.isArray(entry.allowListEntries) || entry.allowListEntries.length === 0) {
      throw new TrustedComponentRegistryError(
        'REGISTRY_INVALID_ENTRY',
        `registry entry "${entry.id}" must carry at least one allow-list entry`
      );
    }

    for (const allow of entry.allowListEntries) {
      if (typeof allow !== 'string' || allow.length === 0) {
        throw new TrustedComponentRegistryError(
          'REGISTRY_INVALID_ENTRY',
          `registry entry "${entry.id}" carries an empty allow-list entry`
        );
      }
    }

    if (!SEPARATION_OF_DUTIES_ROLES.includes(entry.role)) {
      throw new TrustedComponentRegistryError(
        'REGISTRY_UNKNOWN_ROLE',
        `component "${entry.id}" carries role "${entry.role}", which is not one of ` +
        `${SEPARATION_OF_DUTIES_ROLES.join(', ')}`
      );
    }

    if (this.components.has(entry.id)) {
      throw new TrustedComponentRegistryError(
        'REGISTRY_DUPLICATE_ID',
        `component "${entry.id}" is already registered`
      );
    }

    const normalised = Object.freeze({
      id: entry.id,
      version: entry.version,
      allowListEntries: Object.freeze([...entry.allowListEntries]),
      role: entry.role,
      kind: entry.kind || 'third-party',
      provenance: entry.provenance,
      verification: entry.verification || null
    });

    this.components.set(normalised.id, normalised);
    return normalised;
  }

  /**
   * Look a component up.
   *
   * @param {string} id
   * @returns {Object|null}
   */
  get(id) {
    return this.components.get(id) || null;
  }

  /**
   * Look a component up by one of its allow-list entries.
   *
   * @param {string} allowListEntry
   * @returns {Object|null}
   */
  getByAllowListEntry(allowListEntry) {
    for (const entry of this.components.values()) {
      if (entry.allowListEntries.includes(allowListEntry)) return entry;
    }
    return null;
  }

  /**
   * Every registered component, in registration order.
   *
   * @returns {Object[]}
   */
  list() {
    return [...this.components.values()];
  }

  /**
   * The components carrying a given role.
   *
   * @param {string} role
   * @returns {Object[]}
   */
  listByRole(role) {
    return this.list().filter((entry) => entry.role === role);
  }
}

/**
 * Assert that a component is registered, and that it is the version the
 * caller expects.
 *
 * An unknown component is REFUSED. This is the registry's allow-list
 * property: the guidance's "Restrict tool use to an approved allow list
 * of tools and versions that are regularly verified as [correct]" is
 * implemented as "the component must be in the registry, at the expected
 * version".
 *
 * @param {TrustedComponentRegistry} registry
 * @param {string} id - The component id.
 * @param {Object} [opts]
 * @param {string} [opts.expectedVersion] - The version the caller requires.
 * @returns {Object} The registry entry.
 * @throws {TrustedComponentRegistryError} When the component is unknown or
 *   the version does not match.
 */
function assertTrustedComponent(registry, id, { expectedVersion = null } = {}) {
  const entry = registry.get(id);

  if (!entry) {
    throw new TrustedComponentRegistryError(
      'COMPONENT_NOT_REGISTERED',
      `component "${id}" is not in the trusted component registry`
    );
  }

  if (expectedVersion !== null && entry.version !== expectedVersion) {
    throw new TrustedComponentRegistryError(
      'COMPONENT_VERSION_MISMATCH',
      `component "${id}" is registered at version "${entry.version}", but ` +
      `"${expectedVersion}" was required`
    );
  }

  return entry;
}

/**
 * Evaluate a role's capability request.
 *
 * THE RULE. Two independent conditions must hold:
 *
 *   1. The role carries the capability. `Actuator` may actuate; `Reader`
 *      may not; `Orchestrator` may not actuate (separation of duties).
 *   2. A capability on APPROVAL_REQUIRED_CAPABILITIES needs an approval
 *      decision. No approval means the action is REFUSED — this is the
 *      "Prohibit agents from modifying their own privileges or initiating
 *      unapproved delegation without [approval]" rule, and it is the same
 *      fail-closed path any other privilege escalation takes.
 *
 * A refusal is a THROWN error, not a returned boolean, so a caller that
 * forgets to check the result cannot proceed.
 *
 * @param {Object} args
 * @param {TrustedComponentRegistry} args.registry
 * @param {string} args.componentId - The component asking.
 * @param {string} args.capability - 'read' | 'actuate' | 'delegate' | 'escalate'.
 * @param {Object} [args.approval] - The approval decision. `{ approved: true }`
 *   is an approval; anything else (including absent) is not.
 * @returns {Object} `{ permitted: true, role, capability, approvalRequired }`.
 * @throws {TrustedComponentRegistryError} When the action is refused.
 */
function evaluateRoleAction({ registry, componentId, capability, approval = null }) {
  const entry = assertTrustedComponent(registry, componentId);

  if (typeof capability !== 'string' || capability.length === 0) {
    throw new TrustedComponentRegistryError(
      'ROLE_ACTION_INVALID',
      'a capability is required to evaluate a role action'
    );
  }

  const capabilities = ROLE_CAPABILITIES[entry.role];

  if (!capabilities || !capabilities.includes(capability)) {
    throw new TrustedComponentRegistryError(
      'ROLE_CAPABILITY_DENIED',
      `component "${componentId}" carries role "${entry.role}", which does not ` +
      `include the capability "${capability}". Roles may act only within ` +
      `${SEPARATION_OF_DUTIES_ROLES.join('/')} separation of duties.`
    );
  }

  const approvalRequired = APPROVAL_REQUIRED_CAPABILITIES.includes(capability);

  if (approvalRequired && !(approval && approval.approved === true)) {
    throw new TrustedComponentRegistryError(
      'ROLE_APPROVAL_REQUIRED',
      `capability "${capability}" requires an approval decision; component ` +
      `"${componentId}" (role ${entry.role}) did not present one. An agent may ` +
      'not modify its own privileges or initiate an unapproved delegation.'
    );
  }

  return {
    permitted: true,
    role: entry.role,
    capability,
    approvalRequired,
    approval: approvalRequired ? approval : null
  };
}

/**
 * The registry AWARE ships with.
 *
 * Every entry names a component AWARE actually depends on, the version it
 * is pinned to, the allow-listed tools and/or ACS interception points it is
 * reachable through, the role it carries, and how it is verified.
 *
 * The entries are facts about the tree this file ships in.
 * `test/unit/compliance/trusted-component-registry.test.js` asserts that
 * every allow-list entry resolves to a REAL population — a tool name in
 * `src/policies/tool-catalog.js` or an interception point in
 * `src/acs/host-hooks/host-session.js` — so the registry cannot name an
 * entry that does not exist.
 */
function createDefaultRegistry() {
  return new TrustedComponentRegistry({
    components: [
      {
        id: 'agent-hooks-ctk',
        version: '0.8',
        allowListEntries: [
          'agent_startup', 'input', 'pre_model_call', 'post_model_call',
          'pre_tool_call', 'post_tool_call', 'output', 'agent_shutdown'
        ],
        role: 'Orchestrator',
        kind: 'third-party',
        provenance:
          'Upstream agent-hooks conformance vector corpus, read read-only by ' +
          'harness/run-ctk.mjs. Not vendored into the package; resolved at run ' +
          'time through AGENT_HOOKS_SDK.',
        verification:
          'docs/acs/VERSION pins the upstream commit; ' +
          'scripts/verify-acs-conformance.sh checks the pinned commit and the ' +
          'sha256 of every vendored schema.'
      },
      {
        id: 'acs-schemas',
        version: '0.8',
        allowListEntries: [
          'file:read', 'file:write', 'database:query', 'database:write'
        ],
        role: 'Reader',
        kind: 'third-party',
        provenance:
          'Vendored Agent Hooks 0.8 JSON Schemas under docs/acs/schemas/; they ' +
          'are the schema set the ACS wire validator checks a request against.',
        verification:
          'scripts/verify-acs-conformance.sh check 1 verifies the sha256 of ' +
          'every vendored schema against the pinned hashes.'
      },
      {
        id: 'policy-tool-catalog',
        version: '2.12.6',
        allowListEntries: [
          'http_request:GET', 'http_request:HEAD', 'http_request:POST',
          'http_request:PUT', 'http_request:PATCH', 'http_request:DELETE',
          'sessions_send', 'sessions_spawn', 'subagents:kill',
          'file:read', 'file:write', 'file:delete',
          'exec:run', 'exec:bash',
          'credential:read', 'credential:write',
          'web_search', 'browser:navigate',
          'database:query', 'database:write',
          'message:send', 'message:email'
        ],
        role: 'Reader',
        kind: 'first-party',
        provenance:
          'First-party AWARE component (src/policies/tool-catalog.js); the ' +
          'catalogue of allow-listed tools, their risk levels and their ' +
          'approval requirements.',
        verification:
          'test/unit/policies/*.test.js asserts the catalogue contents.'
      },
      {
        id: 'effect-verifier',
        version: '2.12.6',
        allowListEntries: [
          'file:write', 'file:delete', 'database:write', 'message:email',
          'message:send'
        ],
        role: 'Actuator',
        kind: 'first-party',
        provenance:
          'First-party AWARE component (src/policies/effect-verifier.js); the ' +
          'post-effect verification surface an actuation is checked against.',
        verification:
          'test/unit/effect-verifier.test.js asserts the verification paths.'
      }
    ]
  });
}

module.exports = {
  SEPARATION_OF_DUTIES_ROLES,
  ROLE_CAPABILITIES,
  APPROVAL_REQUIRED_CAPABILITIES,
  TrustedComponentRegistry,
  TrustedComponentRegistryError,
  assertTrustedComponent,
  evaluateRoleAction,
  createDefaultRegistry
};
