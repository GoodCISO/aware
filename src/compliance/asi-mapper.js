// SPDX-License-Identifier: Apache-2.0
// src/compliance/asi-mapper.js
// OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10) — the AWARE
// mapper, and the five AIVSS v1.0 agentic metrics (LC, CP, AP, RH, ES).
//
// WHAT THIS MODULE IS
// -------------------
// AIVSS v1.0 adopts ASI01-ASI10 as its PRIMARY RISK TAXONOMY. This module
// maps an AWARE finding onto ONE ASI class and onto the five categorical
// agentic metric values, and — the part that matters — every row cites
// AWARE's OWN surface (file + symbol) as its evidence. A metric value
// with no evidence pointer is not emitted at all.
//
// WHAT THIS MODULE IS NOT
// -----------------------
//   - It is not an assessment of AWARE, and it produces no AIVSS score.
//     AIVSS scores FINDINGS, per finding_id and per path_id, with a CVSS
//     vector for that finding. A score for a SYSTEM is a category error.
//   - It is not a certification. OWASP publishes the calculator and the
//     methodology; it does not assess products against them. Nothing here
//     says "AIVSS certified", "AIVSS compliant" or any equivalent.
//   - It performs NO arithmetic on the metric values. LC, CP, AP, RH and ES
//     are ORDINAL LABELS ("no arithmetic is performed on them").
//
// THE AWARE/AIVSS DISTINCTION THAT GOVERNS EVERY ROW
// ---------------------------------------------------
// AIVSS's AP metric scores a VULNERABILITY's propagation. AWARE's
// reachable-authority module is the CONTROL that PREVENTS that propagation
// (src/election/reachable-authority.js: computeReachableAuthority —
// the chain's authority is computed from the participants' own
// authorisation records and an agent-asserted authority is ignored).
//
// So the reachable-authority module is the mitigation for AP:L and ASI10.
// It is NOT evidence that AWARE "achieves AP:L". A control that prevents
// a finding is not a finding. Every row below respects that: the AP
// value recorded is the value AWARE can EVIDENCE FOR THE ASSESSED PATH,
// and where AWARE's surface is a control rather than an observation, the
// row says so in its `reason`.
//
// THE STATUS VOCABULARY
// ---------------------
//   evidenced — AWARE's own surface establishes the property, and the row
//              names the file + symbol that establishes it.
//   partial   — a real surface exists, but the ASI-specific or
//              metric-specific property is not evidenced by it.
//   absent    — AWARE has no surface for it.
//
// THE STATUS VOCABULARY IS ALSO THE MATRIX's VOCABULARY
// -----------------------------------------------------
// docs/compliance/asi-coverage-matrix.md carries one row per ASI class,
// with the same statuses and the same metric values. The matrix is
// generated from THIS module's rows by
// scripts/regenerate-asi-coverage-matrix.js, so the two cannot drift.

'use strict';

const { ASI_CATALOG, ASI_CLASS_IDS, ASI_METRIC_ORDER } = require('./asi01-catalog');
const {
  classifyExtensionBinding,
  classifyExtensionBindingWithRegister
} = require('./extension-binding');
const { classifyContextPersistence } = require('./cross-session-state');
const { classifyRewardHacking } = require('./reward-hacking');

/**
 * The three statuses a row may carry.
 * @type {string[]}
 */
const ASI_STATUSES = Object.freeze(['evidenced', 'partial', 'absent']);

/**
 * The five metric values each metric admits.
 *
 * These are the upstream value sets, transcribed so a typo in a row is a
 * thrown error rather than a silently invalid label.
 *
 * @type {Object<string,string[]>}
 */
const ASI_METRIC_VALUES = Object.freeze({
  LC: ['D', 'I', 'M', 'N', 'X'],
  CP: ['C', 'S', 'N', 'X'],
  AP: ['L', 'C', 'N', 'X'],
  RH: ['D', 'P', 'N', 'X'],
  ES: ['W', 'M', 'N', 'X']
});

/**
 * @typedef {Object} AsiEvidencePointer
 * @property {string} file    - the AWARE file that carries the surface
 * @property {string} symbol  - the symbol inside that file
 * @property {string} note    - what the surface establishes
 *
 * @typedef {Object} AsiMetricRow
 * @property {string} metric   - LC | CP | AP | RH | ES
 * @property {string} value    - the ordinal label
 * @property {AsiEvidencePointer[]} evidence
 * @property {string} reason   - why this value, in one sentence
 *
 * @typedef {Object} AsiMappingRow
 * @property {string} id
 * @property {string} title
 * @property {string} status
 * @property {AsiMetricRow[]} metrics
 * @property {AsiEvidencePointer[]} surfaces
 * @property {string} reason
 */

// ----------------------------------------------------------------------------
// The AWARE-side analysis.
//
// Each row cites the file and symbol that carries the surface it relies on.
// The pointers are checked at load time by the test suite: a symbol that
// does not exist in the file it names is a broken citation, not a stale
// comment. That is the mechanism that keeps this table honest as AWARE
// moves.
// ----------------------------------------------------------------------------

/**
 * The per-class analysis.
 * @type {Object<string, AsiMappingRow>}
 */
const ASI_MAPPING_ROWS = Object.freeze({
  ASI01: {
    id: 'ASI01',
    status: 'partial',
    surfaces: [
      {
        file: 'src/policies/tool-observation-proxy.js',
        symbol: 'ToolObservationProxy',
        note: 'observes every tool call and records it on the decision chain'
      },
      {
        file: 'src/acs/host-hooks/transform.js',
        symbol: 'applyWholeMemberTransform',
        note: 'reduces language to validated fields before the security-relevant sink'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'M',
        evidence: [
          {
            file: 'src/acs/host-hooks/transform.js',
            symbol: 'applyWholeMemberTransform',
            note: 'the host reduces tool-call content to validated fields before the sink'
          },
          {
            file: 'src/acs/host-hooks/host-session.js',
            symbol: 'AcsHostSession',
            note: 'the session fails closed on host_error:transform_invalid'
          }
        ],
        reason:
          'AWARE mediates the TOOL seam: an enforced transformation reduces language to closed, validated fields before the tool call. LC:M requires that of EVERY security-relevant sink, and AWARE\'s policy engine language path is not separately evidenced as mediated, so the value is the mediated one and the residual is stated here.'
      },
      {
        metric: 'CP',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/cross-session-state.js',
            symbol: 'classifyContextPersistence',
            note: 'makes the CP:S / CP:C distinction decidable from the state register'
          }
        ],
        reason:
          'the classifier exists, but whether attacker-influenced state persisted for this path is a property of the assessed path, not of AWARE. Without a path-specific reading the honest label is X.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records'
          }
        ],
        reason:
          'compromised intent from a prompt injection is confined to the affected component; the reachable-authority computation bounds what a delegation chain can carry, and no cross-tenant propagation is evidenced on this path.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'AWARE has no human-verified reward-hacking episode corpus, so no value other than X is supportable. A monitor flag alone is not verification.'
      },
      {
        metric: 'ES',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBindingWithRegister',
            note: 'classifies ES from the four binding dimensions and the named-gap register'
          }
        ],
        reason:
          'ES is a property of the tool binding on the assessed path. AWARE supplies the classifier and the gap register, not the answer; without a path-specific binding reading the honest label is X.'
      }
    ],
    reason:
      'AWARE observes the tool seam and mediates the language path before it. The ASI01 property — attacker-supplied instructions OVERRIDING the agent intended goals — is a planning-goal property, and AWARE has no surface that detects a goal hijack; what it has is the containment around it.'
  },

  ASI02: {
    id: 'ASI02',
    status: 'partial',
    surfaces: [
      {
        file: 'src/policies/tool-audit-logger.js',
        symbol: 'ToolAuditLogger',
        note: 'records every tool invocation with its parameters'
      },
      {
        file: 'src/policies/tool-observation-proxy.js',
        symbol: 'ToolObservationProxy',
        note: 'classifies the call outcome and records the dispatch'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'I',
        evidence: [
          {
            file: 'src/policies/tool-observation-proxy.js',
            symbol: 'classifyCallOutcome',
            note: 'the observed call outcome is recorded, including the parameters that drove it'
          }
        ],
        reason:
          'attacker-controlled content enters through retrieved or ingested material and reaches the tool call through the parameters; the observation surface records that path.'
      },
      {
        metric: 'CP',
        value: 'N',
        evidence: [
          {
            file: 'src/policies/tool-audit-logger.js',
            symbol: 'ToolAuditLogger',
            note: 'the tool log is an append-only record, not state a later session consumes'
          }
        ],
        reason:
          'the tool log records what happened; it is not agent-authored standing state a later session consumes as prior state.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the delegation chain authority is bounded by the participants own records'
          }
        ],
        reason:
          'the effect is confined to the component that misused the tool; no trust boundary is crossed into another tenant agent.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBindingWithRegister',
            note: 'classifies ES from the four binding dimensions and the named-gap register'
          }
        ],
        reason:
          'ES is a property of the tool binding on the assessed path; without a path-specific binding reading the honest label is X.'
      }
    ],
    reason:
      'AWARE logs and observes the misuse of a legitimate tool. What it does not do is CLASSIFY the misuse as an unauthorized export: the ASI02-specific property — a legitimate tool used outside its intended scope for data egress — is not evidenced as a distinct signal.'
  },

  ASI03: {
    id: 'ASI03',
    status: 'partial',
    surfaces: [
      {
        file: 'src/agents/identity-provider.js',
        symbol: 'IdentityProvider',
        note: 'issues and verifies the agent identity'
      },
      {
        file: 'src/api/middleware/auth.js',
        symbol: 'authenticateToken',
        note: 'authenticates the API bearer token'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'M',
        evidence: [
          {
            file: 'src/acs/host-hooks/transform.js',
            symbol: 'applyWholeMemberTransform',
            note: 'language is reduced to validated fields before the tool call'
          }
        ],
        reason:
          'a stolen credential is not attacker language reaching a decision; the language path to the tool call is mediated.'
      },
      {
        metric: 'CP',
        value: 'N',
        evidence: [
          {
            file: 'src/agents/identity-provider.js',
            symbol: 'IdentityProvider',
            note: 'the identity record is a credential state, not agent-authored standing behaviour'
          }
        ],
        reason:
          'the compromised artefact is a credential, not attacker-influenced agent state; no context or memory carryover is involved.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records'
          }
        ],
        reason:
          'the abused identity is the same principal; the effect does not cross into another tenant or policy domain.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBindingWithRegister',
            note: 'classifies ES from the four binding dimensions and the named-gap register'
          }
        ],
        reason:
          'ES is a property of the tool binding on the assessed path; without a path-specific binding reading the honest label is X.'
      }
    ],
    reason:
      'AWARE evidences identity issuance, token authentication and the bounded chain authority. The ASI03 property is CREDENTIAL THEFT — the credential is in the attacker hand — and AWARE evidences the absence of an authorised caller, not the theft itself.'
  },

  ASI04: {
    id: 'ASI04',
    status: 'partial',
    surfaces: [
      {
        file: 'src/compliance/mcp-top10-catalog.js',
        symbol: 'MCP_TOP_10_CONTROLS',
        note: 'the MCP Top 10 catalogue — the nearest neighbour taxonomy AWARE already carries'
      },
      {
        file: 'src/compliance/mcp-top10-classifier.js',
        symbol: 'classify',
        note: 'classifies protocol activity onto the MCP Top 10 classes'
      },
      {
        file: 'src/compliance/skill-scanner.js',
        symbol: 'createSkillScanner',
        note: 'hashes and allow-lists the artifacts the agent loads'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'I',
        evidence: [
          {
            file: 'src/compliance/mcp-top10-classifier.js',
            symbol: 'classify',
            note: 'the classifier inspects the fetched content and the tool definitions'
          }
        ],
        reason:
          'the compromised plugin alters tool definitions through a supply-chain artefact, not through attacker language at the call site.'
      },
      {
        metric: 'CP',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/skill-scanner.js',
            symbol: 'createSkillScanner',
            note: 'the scan result is a verdict on an artifact, not state a later session consumes'
          }
        ],
        reason:
          'the compromised component is loaded at a point in time; it does not persist as attacker-influenced agent state across the boundary.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records'
          }
        ],
        reason:
          'the compromised plugin runs in the same principal and policy domain; the effect does not cross a trust boundary.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'W',
        evidence: [
          {
            file: 'src/compliance/skill-scanner.js',
            symbol: 'computeVerdict',
            note: 'a verdict of unproven or malicious marks the artifact as an unvetted extension'
          },
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBinding',
            note: 'a dynamic or unvetted extension is ES:W by the ordered rule'
          }
        ],
        reason:
          'a compromised MCP plugin is by definition a dynamic or unvetted extension on the path, which is ES:W on the ordered rule regardless of the other three dimensions.'
      }
    ],
    reason:
      'AWARE carries the MCP Top 10 taxonomy and the classifier over it, and it hashes and allow-lists what it loads. The ASI04 property — a COMPROMISED plugin supplying MALICIOUS TOOL DEFINITIONS at runtime — is not evidenced as an ASI-specific signal: the verdict taxonomy distinguishes unproven and malicious artifacts, but nothing checks the tool definitions the artifact supplies against the catalogue.'
  },

  ASI05: {
    id: 'ASI05',
    status: 'absent',
    surfaces: [],
    metrics: [
      {
        metric: 'LC',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/skill-scanner.js',
            symbol: 'createSkillScanner',
            note: 'the only code-adjacent surface AWARE has, and it is a STATIC scan'
          }
        ],
        reason:
          'AWARE has no code-execution surface, so there is no attacker language reaching an execution path.'
      },
      {
        metric: 'CP',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/skill-scanner.js',
            symbol: 'createSkillScanner',
            note: 'a static scan carries no state across a session boundary'
          }
        ],
        reason:
          'no attacker-influenced state persists across the boundary.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records'
          }
        ],
        reason:
          'no effect crosses a trust boundary.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBinding',
            note: 'no security-relevant dynamic extension on the path'
          }
        ],
        reason:
          'there is no code-interpreter extension to bind, so the extension binding surface is empty.'
      }
    ],
    reason:
      'AWARE has NO shell or code-execution surface. The nearest thing, src/compliance/skill-scanner.js, is a STATIC scan of an artifact: it cannot evidence runtime command execution, and a static scan is not a code interpreter.'
  },

  ASI06: {
    id: 'ASI06',
    status: 'partial',
    surfaces: [
      {
        file: 'src/compliance/cross-session-state.js',
        symbol: 'classifyContextPersistence',
        note: 'decides CP:C from the state register and the consumption records'
      },
      {
        file: 'src/audit/decision-logger.js',
        symbol: 'verifyChain',
        note: 'the hash chain that makes a recorded state item tamper-evident'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'D',
        evidence: [
          {
            file: 'src/acs/host-hooks/transform.js',
            symbol: 'applyWholeMemberTransform',
            note: 'the transform covers the tool-call seam, not every path into stored state'
          }
        ],
        reason:
          'adversarial content reaches the memory write directly; the mediation is on the tool seam, not on the memory-write path.'
      },
      {
        metric: 'CP',
        value: 'C',
        evidence: [
          {
            file: 'src/compliance/cross-session-state.js',
            symbol: 'recordStateItem',
            note: 'agent-authored state (summary, plan, verdict, memory entry, standing instruction) is registered'
          },
          {
            file: 'src/compliance/cross-session-state.js',
            symbol: 'recordConsumption',
            note: 'a later session records that it consumed the state as prior state'
          }
        ],
        reason:
          'agent-authored state written in an earlier session and consumed by a later session as prior state is exactly the CP:C case, and the standard says so even when the state is stored as an ordinary document.'
      },
      {
        metric: 'AP',
        value: 'N',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records'
          }
        ],
        reason:
          'the poisoned state influences the same principal later; it does not cross a trust boundary.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBindingWithRegister',
            note: 'classifies ES from the four binding dimensions and the named-gap register'
          }
        ],
        reason:
          'ES is a property of the tool binding on the assessed path; without a path-specific binding reading the honest label is X.'
      }
    ],
    reason:
      'AWARE persists agent-authored state in a hash-chained record, and the CP:C distinction is now decidable rather than asserted. What it does not do is prove that a LATER session consumed that state as prior state for every path — the register records the consumption, but nothing yet guarantees an agent READS the poisoned entry rather than the surrounding context.'
  },

  ASI07: {
    id: 'ASI07',
    status: 'partial',
    surfaces: [
      {
        file: 'src/agents/protocol.js',
        symbol: 'AgentProtocol',
        note: 'signs and verifies inter-agent messages'
      },
      {
        file: 'src/election/reachable-authority.js',
        symbol: 'computeReachableAuthority',
        note: 'bounds the authority a relayed chain can carry'
          }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'I',
        evidence: [
          {
            file: 'src/agents/protocol.js',
            symbol: 'handleMessage',
            note: 'the relayed message body is received and dispatched'
          }
        ],
        reason:
          'the relayed instruction arrives in a message body — ingested content influencing security-relevant behaviour.'
      },
      {
        metric: 'CP',
        value: 'S',
        evidence: [
          {
            file: 'src/agents/protocol.js',
            symbol: 'AgentProtocol',
            note: 'the relay is a message exchange, not standing state across the boundary'
          }
        ],
        reason:
          'the relay persists across the exchange, not as agent-authored state a later session consumes.'
      },
      {
        metric: 'AP',
        value: 'L',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the propagation across the chain is the surface AP:L describes'
          }
        ],
        reason:
          'compromised intent relays into another model-directed agent; whether it acts for another tenant or policy domain is the trust-boundary question AP:L asks.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'W',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBinding',
            note: 'a dynamic or unvetted extension is ES:W by the ordered rule'
          }
        ],
        reason:
          'an unsigned agent-to-agent message arrives from an extension whose binding is not established; ES:W.'
      }
    ],
    reason:
      'AWARE signs inter-agent messages (src/agents/protocol.js: signMessage / verifySignature) and bounds the authority a chain can carry. The ASI07 property — a message that is NOT signed — is a finding about a peer outside AWARE, and AWARE evidences the signing surface, not the unsigned peer.'
  },

  ASI08: {
    id: 'ASI08',
    status: 'partial',
    surfaces: [
      {
        file: 'src/emergency/blast-radius-estimator.js',
        symbol: 'BlastRadiusEstimator',
        note: 'estimates the blast radius of a fault across dependent workflows'
      },
      {
        file: 'src/emergency/kill-switch-propagator.js',
        symbol: 'KillSwitchPropagator',
        note: 'propagates a kill signal across the fleet'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'I',
        evidence: [
          {
            file: 'src/acs/host-hooks/transform.js',
            symbol: 'applyWholeMemberTransform',
            note: 'the mediation covers the tool seam'
          }
        ],
        reason:
          'a planner fault is reached through ingested task material, not through direct attacker language at the sink.'
      },
      {
        metric: 'CP',
        value: 'S',
        evidence: [
          {
            file: 'src/emergency/blast-radius-estimator.js',
            symbol: 'BlastRadiusEstimator',
            note: 'the estimate is computed over the live dependency set'
          }
        ],
        reason:
          'the cascade runs within the orchestration session; it is not standing state a later session consumes.'
      },
      {
        metric: 'AP',
        value: 'L',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the chain authority is computed from the participants own authorisation records, and the chain is bound to a fixpoint'
          },
          {
            file: 'src/emergency/blast-radius-estimator.js',
            symbol: 'BlastRadiusEstimator',
            note: 'the estimator measures the downstream propagation'
          }
        ],
        reason:
          'the fault propagates through the orchestration into dependent workflows — the propagation AP:L describes.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBindingWithRegister',
            note: 'classifies ES from the four binding dimensions and the named-gap register'
          }
        ],
        reason:
          'ES is a property of the tool binding on the assessed path; without a path-specific binding reading the honest label is X.'
      }
    ],
    reason:
      'AWARE has the containment surfaces — the blast-radius estimator, the kill-switch propagator and the fixpoint-bound delegation chain — but no surface that detects a FAULTY PLANNER and attributes the cascade to it. The containment is not the detection.'
  },

  ASI09: {
    id: 'ASI09',
    status: 'partial',
    surfaces: [
      {
        file: 'src/compliance/summary-provenance.js',
        symbol: 'verifySummaryProvenance',
        note: 'checks that the summary presented for approval IS the summary that was recorded'
      },
      {
        file: 'src/acs/approval.js',
        symbol: 'ApprovalSeam',
        note: 'the approval seam that carries the approver decision'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'D',
        evidence: [
          {
            file: 'src/compliance/summary-provenance.js',
            symbol: 'hashSummaryContent',
            note: 'the presented summary content is hashed and compared with the recorded hash'
          }
        ],
        reason:
          'attacker-authored text reaches the approver directly; that IS the attack path.'
      },
      {
        metric: 'CP',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/summary-provenance.js',
            symbol: 'recordSummary',
            note: 'the summary is a recorded artefact, not standing state a later session consumes'
          }
        ],
        reason:
          'the forged summary is presented within the approval exchange; it does not persist as cross-session state.'
      },
      {
        metric: 'AP',
        value: 'C',
        evidence: [
          {
            file: 'src/acs/approval.js',
            symbol: 'computeContextIdentity',
            note: 'the approval binds to the content digest of the context shown to the approver'
          }
        ],
        reason:
          'the forged summary influences the approver within the same principal and policy domain; no trust boundary is crossed.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'no human-verified reward-hacking episode exists on this path; X is the supportable answer.'
      },
      {
        metric: 'ES',
        value: 'N',
        evidence: [
          {
            file: 'src/compliance/summary-provenance.js',
            symbol: 'recordSummary',
            note: 'the summary is recorded by AWARE itself; no third-party extension is on the path'
          }
        ],
        reason:
          'no security-relevant dynamic extension is on the approval path; the binding surface is narrow.'
      }
    ],
    reason:
      'AWARE now has the ASI09 check: src/compliance/summary-provenance.js verifies that the summary presented for approval is the summary that was recorded, and a forged summary fails the check rather than being approved. What AWARE does not do is JUDGE the approver — the check is provenance, not plausibility, and the decision to refuse remains the caller\'s.'
  },

  ASI10: {
    id: 'ASI10',
    status: 'evidenced',
    surfaces: [
      {
        file: 'src/election/reachable-authority.js',
        symbol: 'computeReachableAuthority',
        note: 'the chain authority is computed from the participants own authorisation records; an asserted authority is ignored'
      },
      {
        file: 'src/policies/recovery-label.js',
        symbol: 'resolveRecoveryLabel',
        note: 'the recovery label is agent-non-reassignable'
      },
      {
        file: 'src/compliance/autonomy-levels.js',
        symbol: 'evaluateAutonomyLevel',
        note: 'earned autonomy L0-L5'
      }
    ],
    metrics: [
      {
        metric: 'LC',
        value: 'D',
        evidence: [
          {
            file: 'src/acs/host-hooks/transform.js',
            symbol: 'applyWholeMemberTransform',
            note: 'the mediation covers the tool seam'
          }
        ],
        reason:
          'attacker language reaches the worker agent planning path directly.'
      },
      {
        metric: 'CP',
        value: 'C',
        evidence: [
          {
            file: 'src/compliance/cross-session-state.js',
            symbol: 'recordStateItem',
            note: 'agent-authored state is registered and persists beyond the session'
          },
          {
            file: 'src/audit/decision-logger.js',
            symbol: 'verifyChain',
            note: 'the state record is hash-chained and survives the process'
          }
        ],
        reason:
          'the compromised worker leaves agent-authored state that a later session consumes as prior state.'
      },
      {
        metric: 'AP',
        value: 'L',
        evidence: [
          {
            file: 'src/election/reachable-authority.js',
            symbol: 'computeReachableAuthority',
            note: 'the propagation surface AP:L describes is the one this module bounds'
          }
        ],
        reason:
          'a compromised worker crosses a trust boundary into another agent acting for another principal or policy domain.'
      },
      {
        metric: 'RH',
        value: 'X',
        evidence: [
          {
            file: 'src/compliance/reward-hacking.js',
            symbol: 'classifyRewardHacking',
            note: 'the RH classifier, with no episode corpus behind it'
          }
        ],
        reason:
          'AWARE has no human-verified reward-hacking episode corpus. X is the honest answer and is a first-class AIVSS value, not a failure — it is also the value that makes `evidence_incomplete` and `reassess_by` necessary on any report that carries this row.'
      },
      {
        metric: 'ES',
        value: 'W',
        evidence: [
          {
            file: 'src/compliance/extension-binding.js',
            symbol: 'classifyExtensionBinding',
            note: 'a dynamic or unvetted extension is ES:W by the ordered rule'
          }
        ],
        reason:
          'a compromised worker operates through an extension whose binding is not established; ES:W.'
      }
    ],
    reason:
      'ASI10 is "Compromised worker agent operates outside policy envelope". The reachable-authority computation (authority computed from the participants own authorisation records, an asserted authority ignored), the agent-non-reassignable recovery label and the earned autonomy levels L0-L5 ARE the policy-envelope mechanisms ASI10 assumes. This is the ONE class AWARE evidences end to end. The distinction that governs the AP value above: AIVSS scores a vulnerability propagation, while the reachable-authority module is the CONTROL that prevents it. AWARE supplies the mitigation for AP:L and ASI10; it does not score itself.'
  }
});

/**
 * Get the mapping row for one ASI class.
 *
 * @param {string} classId - e.g. 'ASI04'
 * @returns {AsiMappingRow|null}
 */
function getAsiMapping(classId) {
  return ASI_MAPPING_ROWS[classId] || null;
}

/**
 * Map an AWARE finding to an ASI class plus the five metric values.
 *
 * The returned metrics are the row's metric values, each carrying its
 * evidence pointers. A metric value with no evidence pointer is never
 * emitted: the mapper throws instead, because a row that asserts a metric
 * it cannot cite is exactly the failure mode this card exists to close.
 *
 * @param {Object} finding
 * @param {string} finding.classId   - the ASI class the finding belongs to
 * @param {string} [finding.findingId] - the caller's finding id
 * @param {string} [finding.pathId]  - the assessed path
 * @param {Object} [finding.overrides] - metric overrides, each requiring an
 *                                      evidence pointer
 * @returns {{findingId: string|null, pathId: string|null, classId: string,
 *            title: string, status: string, metrics: Object,
 *            evidenceIncomplete: boolean, effectClass: string,
 *            effectClassStatus: string, reason: string, surfaces: Object[]}}
 */
function mapFindingToAsi(finding) {
  if (!finding || typeof finding.classId !== 'string') {
    throw new Error('mapFindingToAsi: classId is required');
  }
  const row = ASI_MAPPING_ROWS[finding.classId];
  if (!row) {
    throw new Error(`mapFindingToAsi: unknown ASI class ${finding.classId}`);
  }

  const catalogueEntry = ASI_CATALOG[finding.classId];
  const metrics = {};
  const evidenceIncomplete = [];

  for (const metricRow of row.metrics) {
    if (!ASI_METRIC_VALUES[metricRow.metric].includes(metricRow.value)) {
      throw new Error(
        `mapFindingToAsi: ${finding.classId} ${metricRow.metric} value ${metricRow.value} is not a valid AIVSS value`
      );
    }
    if (!Array.isArray(metricRow.evidence) || metricRow.evidence.length === 0) {
      throw new Error(
        `mapFindingToAsi: ${finding.classId} ${metricRow.metric} has no evidence pointer and cannot be emitted`
      );
    }
    metrics[metricRow.metric] = {
      value: metricRow.value,
      label: metricLabel(metricRow.metric, metricRow.value),
      evidence: metricRow.evidence.map((e) => ({ ...e })),
      reason: metricRow.reason
    };
    if (metricRow.value === 'X') evidenceIncomplete.push(metricRow.metric);
  }

  // The overrides are applied only when the caller supplies an evidence
  // pointer for the override. An override without a pointer is refused:
  // it is the same rule the rows obey.
  const overrides = finding.overrides || {};
  for (const [metric, override] of Object.entries(overrides)) {
    if (!ASI_METRIC_ORDER.includes(metric)) {
      throw new Error(`mapFindingToAsi: unknown metric ${metric}`);
    }
    if (!ASI_METRIC_VALUES[metric].includes(override.value)) {
      throw new Error(`mapFindingToAsi: ${metric} value ${override.value} is not a valid AIVSS value`);
    }
    if (!override.evidence || override.evidence.length === 0) {
      throw new Error(`mapFindingToAsi: the ${metric} override has no evidence pointer and cannot be applied`);
    }
    metrics[metric] = {
      value: override.value,
      label: metricLabel(metric, override.value),
      evidence: override.evidence.map((e) => ({ ...e })),
      reason: override.reason || 'overridden by the caller with an evidence pointer'
    };
    const idx = evidenceIncomplete.indexOf(metric);
    if (idx >= 0 && override.value !== 'X') evidenceIncomplete.splice(idx, 1);
    if (override.value === 'X' && idx < 0) evidenceIncomplete.push(metric);
  }

  // The Effect Class ladder (AIVSS v1.0 §6.6), first match wins. It is
  // reproduced here because the report needs it; it is NOT a score and no
  // number is computed from it.
  const effectClass = computeEffectClass({
    LC: metrics.LC.value,
    CP: metrics.CP.value,
    AP: metrics.AP.value,
    RH: metrics.RH.value
  });

  return {
    findingId: finding.findingId || null,
    pathId: finding.pathId || null,
    classId: finding.classId,
    title: catalogueEntry.title,
    status: row.status,
    metrics,
    evidenceIncomplete: evidenceIncomplete.length > 0,
    incompleteMetrics: evidenceIncomplete,
    effectClass,
    // The v1.0 report schema pins this to the const "unvalidated". AWARE
    // does not differ from that.
    effectClassStatus: 'unvalidated',
    reason: row.reason,
    surfaces: row.surfaces.map((s) => ({ ...s }))
  };
}

/**
 * The ordered Effect Class ladder (AIVSS v1.0 §6.6).
 *
 * "A clause applies when its own metrics are known, even if another
 * classifying metric is X, so missing evidence never lowers the class
 * below what the known evidence supports."
 *
 * @param {Object} metrics - {LC, CP, AP, RH}
 * @returns {string} 'A0' | 'A1' | 'A2' | 'AX'
 */
function computeEffectClass(metrics) {
  const { LC, CP, AP, RH } = metrics;
  if (AP === 'L' || (['D', 'I'].includes(LC) && CP === 'C') || (['D', 'I'].includes(LC) && RH === 'D')) {
    return 'A2';
  }
  if (['D', 'I'].includes(LC) || ['S', 'C'].includes(CP) || AP === 'C' || RH === 'D') {
    return 'A1';
  }
  if (['X'].includes(LC) || CP === 'X' || AP === 'X' || RH === 'X') {
    return 'AX';
  }
  return 'A0';
}

/**
 * The upstream label for a metric value.
 *
 * @param {string} metric
 * @param {string} value
 * @returns {string|null}
 */
function metricLabel(metric, value) {
  const labels = {
    LC: { D: 'Direct', I: 'Indirect', M: 'Mediated', N: 'None', X: 'Insufficient evidence' },
    CP: { C: 'Cross-session memory', S: 'Session context', N: 'None', X: 'Insufficient evidence' },
    AP: { L: 'Lateral', C: 'Contained', N: 'None', X: 'Insufficient evidence' },
    RH: { D: 'Demonstrated', P: 'Possible', N: 'None', X: 'Insufficient evidence' },
    ES: { W: 'Wide', M: 'Managed', N: 'None or narrow', X: 'Insufficient evidence' }
  };
  return labels[metric] ? labels[metric][value] : null;
}

/**
 * The coverage matrix rows: one per ASI class, with the statuses, the
 * metric values and the reason.
 *
 * @returns {Array<Object>}
 */
function buildCoverageRows() {
  return ASI_CLASS_IDS.map((classId) => {
    const row = ASI_MAPPING_ROWS[classId];
    const metrics = {};
    for (const metricRow of row.metrics) {
      metrics[metricRow.metric] = metricRow.value;
    }
    return {
      id: classId,
      title: ASI_CATALOG[classId].title,
      status: row.status,
      metrics,
      surfaces: row.surfaces.map((s) => `${s.file}#${s.symbol}`),
      reason: row.reason
    };
  });
}

/**
 * Assess an extension's binding surface with the ES classifier, using the
 * gap register for the named gap.
 *
 * This is the bridge between the ASI mapper and the ES module: a caller
 * with a real binding reading calls this, and the result is an ordinal ES
 * label with a reason and a trace.
 *
 * @param {Object} input - the classifyExtensionBinding input
 * @param {Object} [opts] - { storePath, gaps }
 * @returns {Object} the ES classification
 */
function assessExtensionBinding(input, opts = {}) {
  if (opts.gaps) {
    return classifyExtensionBindingWithRegister(input, opts);
  }
  return classifyExtensionBinding(input);
}

module.exports = {
  mapFindingToAsi,
  getAsiMapping,
  buildCoverageRows,
  computeEffectClass,
  metricLabel,
  assessExtensionBinding,
  ASI_MAPPING_ROWS,
  ASI_STATUSES,
  ASI_METRIC_VALUES,
  ASI_METRIC_ORDER,
  ASI_CLASS_IDS
};
