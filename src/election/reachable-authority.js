// SPDX-License-Identifier: Apache-2.0
// src/election/reachable-authority.js
//
// Reachable authority — the CSA Agentic Control Plane Principle 1 /
// Objective 5 computation for delegation chains.
//
// ADR-107 §D2. See docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md.
//
// The CSA Agentic Control Plane (released 12/07/2026) states, under Objective 5
// (Delegation Chain Integrity) and Principle 1:
//
//   "the ACP computes the chain's reachable authority — the union of operations
//    its known participants are authorized to execute, never asserted by an
//    agent — and detects dangerous combinations."
//
// and, on the same principle:
//
//   "no agent delegates rights it does not hold"
//
// This module is a PURE FUNCTION LIBRARY (no I/O, no clock, no randomness), per
// CONTRIBUTING.md:119-121.
//
// THE ONE RULE THIS MODULE EXISTS TO ENFORCE
// ------------------------------------------
// The authority of a chain is COMPUTED from the participants' own authorisation
// records. It is never READ from the agent. An `assertedAuthority` argument is
// accepted, recorded, and IGNORED — it is not merged, not preferred, and not
// compared against the computed union. There is no code path in this file in
// which an asserted capability can reach the returned authority.
//
// WHY THE ASSERTION IS RECORDED RATHER THAN DISCARDED
// An auditor asking "did this agent claim more than it held?" needs the claim
// to see it. Recording it is not the same as honouring it: the recorded claim
// is data ABOUT the decision, and the computed union is the decision.

'use strict';

/**
 * Capability classes used for dangerous-combination detection.
 *
 * The classes are derived from the capability string's VERB (`read`, `write`,
 * `exec`, `credential`, `network`), which is the part that says what the
 * operation does.
 */
const AuthorityClass = {
  READ: 'read',
  MUTATION: 'mutation',
  CREDENTIAL: 'credential',
  NETWORK: 'network',
  UNKNOWN: 'unknown',

  /**
   * Classify a capability string.
   *
   * @param {string} capability - e.g. `write:workspace/*`.
   * @returns {string} One of the class constants.
   */
  classify(capability) {
    if (typeof capability !== 'string' || capability.length === 0) {
      return AuthorityClass.UNKNOWN;
    }
    const verb = capability.split(':')[0].toLowerCase();
    switch (verb) {
      case 'read':
        return AuthorityClass.READ;
      case 'write':
      case 'exec':
        return AuthorityClass.MUTATION;
      case 'credential':
        return AuthorityClass.CREDENTIAL;
      case 'network':
        return AuthorityClass.NETWORK;
      default:
        return AuthorityClass.UNKNOWN;
    }
  }
};

/**
 * The trusted domain of a capability — the resource scope after the verb.
 *
 * The comparison is on the FULL resource scope, not the first path segment.
 * `read:production/secrets` and `write:production/public` share the first
 * segment but are DIFFERENT scopes, and treating them as the same domain
 * would hide the read-then-write pivot that the dangerous-combination rule
 * exists to catch.
 *
 * @param {string} capability - e.g. `read:production/secrets`.
 * @returns {string} The domain, or '' when there is none.
 */
function domainOf(capability) {
  if (typeof capability !== 'string') {
    return '';
  }
  const rest = capability.includes(':') ? capability.slice(capability.indexOf(':') + 1) : '';
  if (!rest) {
    return '';
  }
  return rest.toLowerCase();
}

/**
 * Intersect two authority sets.
 *
 * @param {string[]} a - First set.
 * @param {string[]} b - Second set.
 * @returns {string[]} The capabilities present in both, sorted.
 */
function intersectAuthority(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) {
    return [];
  }
  const other = new Set(b);
  return [...new Set(a.filter((cap) => other.has(cap)))].sort();
}

/**
 * Detect dangerous combinations in an authority set.
 *
 * TWO RULES, each with the risk it forecloses:
 *
 *   1. CREDENTIAL + NETWORK EGRESS. A chain that can both read credentials and
 *      reach the network can exfiltrate a secret. Neither capability is
 *      dangerous alone.
 *   2. READ + MUTATION ACROSS DOMAINS. A chain that can read one domain and
 *      mutate another can stage data from a restricted domain into a
 *      permissive one — the classic read-then-write pivot.
 *
 * @param {string[]} capabilities - The computed authority set.
 * @returns {Array<{rule: string, capabilities: string[], reason: string}>} The
 *   dangerous combinations found. Empty when none.
 */
function detectDangerousCombinations(capabilities) {
  if (!Array.isArray(capabilities)) {
    return [];
  }

  const found = [];

  const credentials = capabilities.filter(
    (c) => AuthorityClass.classify(c) === AuthorityClass.CREDENTIAL
  );
  const egress = capabilities.filter(
    (c) => AuthorityClass.classify(c) === AuthorityClass.NETWORK
  );

  if (credentials.length > 0 && egress.length > 0) {
    found.push({
      rule: 'credential_with_network_egress',
      capabilities: [...credentials, ...egress].sort(),
      reason:
        'The chain can both read credentials and reach the network, so it can exfiltrate a secret.'
    });
  }

  const reads = capabilities.filter(
    (c) => AuthorityClass.classify(c) === AuthorityClass.READ
  );
  const mutations = capabilities.filter(
    (c) => AuthorityClass.classify(c) === AuthorityClass.MUTATION
  );

  // The pivot is only dangerous when the read and the mutation are in
  // DIFFERENT domains. Same-domain read+write is ordinary editing.
  //
  // The domain comparison uses the FULL resource scope, not just the first
  // path segment. `read:production/secrets` and `write:production/public`
  // share the first segment (`production`) but are DIFFERENT scopes, and the
  // pair is exactly the read-then-write pivot: a secret read from one scope
  // is written into another.
  const crossDomain = [];
  for (const read of reads) {
    for (const mutation of mutations) {
      const readDomain = domainOf(read);
      const mutationDomain = domainOf(mutation);
      if (readDomain && mutationDomain && readDomain !== mutationDomain) {
        crossDomain.push({ read, mutation, readDomain, mutationDomain });
      }
    }
  }

  if (crossDomain.length > 0) {
    found.push({
      rule: 'read_mutation_across_domains',
      capabilities: [...new Set(crossDomain.flatMap((p) => [p.read, p.mutation]))].sort(),
      reason:
        'The chain can read one domain and mutate another, so it can stage restricted data into a permissive domain.',
      pairs: crossDomain.map((p) => ({
        read: p.read,
        mutation: p.mutation,
        readDomain: p.readDomain,
        mutationDomain: p.mutationDomain
      }))
    });
  }

  return found;
}

/**
 * Compute the reachable authority of a delegation chain.
 *
 * THE COMPUTED UNION IS THE ANSWER. `assertedAuthority` is recorded and
 * ignored; no code path lets it widen, replace or contribute to `authority`.
 *
 * @param {Object} args
 * @param {string[]} [args.participants] - The chain's participant ids.
 * @param {Function} [args.resolveAuthority] - `(participantId) => { capabilities:
 *   string[] } | null`. The authority source of truth. A participant with no
 *   record contributes nothing and is reported as unknown.
 * @param {Array<{delegator: string, delegate: string}>} [args.delegations] -
 *   The chain's delegation edges. A delegate's authority is bounded by its
 *   delegator's.
 * @param {string[]} [args.assertedAuthority] - An agent-supplied claim. It is
 *   RECORDED AND IGNORED.
 * @returns {Object} `{ authority, allowed, dangerousCombinations,
 *   unknownParticipants, assertedAuthority, assertedAuthorityIgnored,
 *   participants, source }`.
 */
function computeReachableAuthority({
  participants = [],
  resolveAuthority,
  delegations = [],
  assertedAuthority = null
} = {}) {
  const participantIds = Array.isArray(participants) ? participants : [];

  // ── The resolver is the ONLY authority source. ──────────────────────────
  //
  // If there is no resolver, there is no computable authority, and the chain
  // is blocked. This is the fail-closed default: an unanswerable question is
  // not answered permissively.
  if (typeof resolveAuthority !== 'function') {
    return {
      authority: [],
      allowed: false,
      dangerousCombinations: [],
      unknownParticipants: [...participantIds],
      assertedAuthority: Array.isArray(assertedAuthority) ? assertedAuthority : null,
      assertedAuthorityIgnored: Array.isArray(assertedAuthority),
      participants: participantIds,
      source: 'no_resolver'
    };
  }

  const unknownParticipants = [];
  const perParticipant = new Map();

  for (const participantId of participantIds) {
    let record = null;

    try {
      record = resolveAuthority(participantId);
    } catch (_err) {
      // A resolver that throws is treated exactly like a resolver that found
      // nothing: the participant contributes nothing and is reported. It is
      // never allowed to contribute something permissive.
      record = null;
    }

    if (!record || !Array.isArray(record.capabilities)) {
      unknownParticipants.push(participantId);
      perParticipant.set(participantId, []);
      continue;
    }

    perParticipant.set(participantId, [...new Set(record.capabilities)].sort());
  }

  // ── Delegation bounds: a delegate cannot exceed its delegator. ──────────
  //
  // The bound is applied to a FIXPOINT, not once per edge. A single pass over
  // the edge array makes the result depend on the ORDER the edges are listed
  // in, which is a real privilege-escalation path: for the chain a -> b -> c
  // with a holding only read:*, listing the edge (b -> c) BEFORE (a -> b)
  // bounds c by b's RAW write:* and only then bounds b by a, so c keeps the
  // write:* that a never granted. The chain's authority must not depend on how
  // the caller happened to order its edges.
  //
  // Intersecting is monotone (an authority set only ever shrinks), so
  // iterating to a fixpoint terminates: at most one pass per delegation hop.
  // The loop therefore repeats until a pass changes nothing.
  if (Array.isArray(delegations)) {
    let changed = true;
    let guard = 0;

    while (changed) {
      changed = false;
      guard += 1;

      // A malformed or cyclic edge set must not spin forever. The number of
      // participants bounds the number of hops a well-formed chain can have,
      // so a pass count above that is a cycle and the chain is left as-is.
      if (guard > participantIds.length + 1) {
        break;
      }

      for (const edge of delegations) {
        if (!edge || typeof edge.delegator !== 'string' || typeof edge.delegate !== 'string') {
          continue;
        }
        const delegatorAuthority = perParticipant.get(edge.delegator);
        if (delegatorAuthority === undefined) {
          continue;
        }
        const delegateAuthority = perParticipant.get(edge.delegate);
        if (delegateAuthority === undefined) {
          continue;
        }
        const bounded = intersectAuthority(delegateAuthority, delegatorAuthority);
        if (bounded.length !== delegateAuthority.length) {
          changed = true;
        }
        perParticipant.set(edge.delegate, bounded);
      }
    }
  }

  // ── The union. ──────────────────────────────────────────────────────────
  const union = new Set();
  for (const capabilities of perParticipant.values()) {
    for (const capability of capabilities) {
      union.add(capability);
    }
  }
  const authority = [...union].sort();

  // ── Dangerous combinations block the chain. ─────────────────────────────
  const dangerousCombinations = detectDangerousCombinations(authority);

  // ── An incomplete chain is not an authorised chain. ─────────────────────
  //
  // A participant whose authority record could not be read contributes
  // nothing. If it were the ONLY participant, the chain would compute an
  // EMPTY authority and then pass every dangerous-combination check — which
  // would read as "this chain is safe" when the truth is "this chain is
  // unknown". An unknown chain is blocked, and it says why.
  //
  // This is the fail-closed direction: an unanswered question is not answered
  // permissively, and it is not answered "no dangerous combination found"
  // either.
  const chainIncomplete = unknownParticipants.length > 0;

  const allowed = dangerousCombinations.length === 0 && !chainIncomplete;

  return {
    authority,
    allowed,
    dangerousCombinations,
    unknownParticipants,
    chainIncomplete,
    // The claim, recorded. Never used.
    assertedAuthority: Array.isArray(assertedAuthority) ? assertedAuthority : null,
    assertedAuthorityIgnored: Array.isArray(assertedAuthority),
    participants: participantIds,
    source: 'computed_from_participants'
  };
}

module.exports = {
  AuthorityClass,
  computeReachableAuthority,
  detectDangerousCombinations,
  intersectAuthority,
  domainOf
};
