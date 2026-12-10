// SPDX-License-Identifier: Apache-2.0
// src/compliance/fca-ai-agents-catalog.js
// FCA AI-agents guidance — AWARE compliance catalogue (Tier D, advisory).
//
// Per ADR-089. The FCA publishes NO numbered control identifiers and states
// in its own words that its examples "do not create new requirements". Every
// `FCA-AG-*` identifier in this file is AWARE-MINTED over the enumerated
// themes of the FCA's "Good and poor practice" publication on personal AI
// agents. An FCA-AG-* ID is NOT an FCA identifier.
//
// PROVENANCE BLOCK (mandatory per ADR-089 §D5):
//
//   Control IDs, theme names, and section structure are derived from the FCA's
//   "Good and poor practice" publications (Personal AI agents, 30/11/2026;
//   AI in financial services, 19/10/2026) and the FCA's agentic-AI expectations
//   page (Our approach to agentic AI, 24/11/2026, updated 04/12/2026), plus the
//   DRCF joint statement of 30/10/2026. All descriptions are AWARE's own
//   paraphrase; no FCA normative text is reproduced. The FCA-AG-* identifier
//   scheme is AWARE's own and is not an FCA identifier. The FCA material is
//   advisory good practice and creates no requirements.
//
// Licence posture (ADR-089 §D5): no licence claim is made for the FCA's
// publications. The terms of the FCA site were NOT read from fca.org.uk, so
// this catalogue carries provenance only. The two verbatim status sentences
// quoted by the ADR live at framework level (FRAMEWORKS.FCA_AI_AGENTS.
// sourceCaveat / scopeNote), not per control.
//
// Pin discipline: a change in the FCA's publication is a NEW AWARE release and
// a NEW catalogue file (fca-ai-agents-catalog-v2.js) — never an in-place edit.
// The FCA-AG-* IDs for unchanged themes stay stable so downstream crosswalks
// do not break. A re-verification of the source documents against fca.org.uk is
// required before any catalogue bump.
//
// BINDING-LANGUAGE GUARD (ADR-089 §R-D1.1, amended 2026-12-06): no control
// `name`, `description` or `relatedObligations` entry may contain
// required|must|mandatory|shall|obligat*|non-compliant|breach*. The FCA
// material is advisory; a control description that says "must" misstates the
// regulator. test/unit/compliance/fca-ai-agents-catalog.test.js enforces this
// over the catalogue itself, not only over a renderer.

'use strict';

/**
 * @typedef {Object} FCAIAgentsCatalogEntry
 * @property {string} id                  - 'FCA-AG-P01' .. 'FCA-AG-FX07'
 * @property {string} name                - short factual theme heading
 * @property {string} description         - AWARE's OWN paraphrase (never FCA
 *                                          normative text, never binding
 *                                          language — see R-D1.1)
 * @property {'positive'|'antipattern'} polarity
 *                                          - 'positive'    ⇒ satisfied when the
 *                                            evidence shows the behaviour
 *                                          - 'antipattern' ⇒ satisfied when the
 *                                            evidence shows the behaviour is
 *                                            ABSENT
 * @property {'mapped'|'partial'|'gap'} awareness
 *                                          - three-class taxonomy (ADR-055 §D3)
 * @property {string[]} awareComponents   - AWARE component IDs, each of which
 *                                          exists in AWARE_COMPONENT_MAPPINGS
 * @property {'H'|'M'|'L'} crosswalkConfidence - ADR-089 §D3 confidence scale
 * @property {string[]} relatedObligations - names of the existing UK regulatory
 *                                          regimes the theme sits on top of.
 *                                          Labels only — never a statement that
 *                                          the FCA material itself binds.
 * @property {string} regulatoryContext   - AWARE's own context sentence
 * @property {string} reference           - source section (e.g. 'D2 §2.1')
 * @property {'VERIFIED'} sourceStatus    - per-control source status
 * @property {null} regulatorText         - always null: the catalogue
 *                                          paraphrases, it does not reproduce
 *                                          upstream text
 * @property {string} sourceVerifiedAt    - '2026-12-05' (brief extraction)
 * @property {Object} [reachability]      - REACHABILITY RECEIPT (card
 *                                          `t_5bb37679`). Present on every
 *                                          rule-bearing control. "The rule
 *                                          exists" and "the rule has fired"
 *                                          are DIFFERENT facts, and a control
 *                                          can carry a perfectly-formed rule
 *                                          whose predicate is unsatisfiable on
 *                                          every record that exists. This
 *                                          field says which one holds:
 *                                          { rules: string[],
 *                                            measuredAt: string,
 *                                            liveChainRecords: number,
 *                                            firesOnLiveRecords: number,
 *                                            note: string }
 *                                          A `firesOnLiveRecords` of 0 MUST
 *                                          carry a note naming the reason
 *                                          (the absent record shape, the
 *                                          unwired producer, or the traffic
 *                                          fact). Checked by ADR-089 §D9.5's
 *                                          P11.
 */

/**
 * @type {string}
 */
const FCA_AI_AGENTS_PROVENANCE =
  "Control IDs, theme names, and section structure are derived from the FCA's " +
  '"Good and poor practice" publications (Personal AI agents, 30/11/2026; ' +
  'AI in financial services, 19/10/2026) and the FCA\'s agentic-AI expectations ' +
  'page (Our approach to agentic AI, 24/11/2026, updated 04/12/2026), plus the ' +
  'DRCF joint statement of 30/10/2026. All descriptions are AWARE\'s own ' +
  'paraphrase; no FCA normative text is reproduced. The FCA-AG-* identifier ' +
  'scheme is AWARE\'s own and is not an FCA identifier. The FCA material is ' +
  'advisory good practice and creates no requirements.';

/**
 * @type {string}
 */
const FCA_AI_AGENTS_SOURCE_CAVEAT =
  'These examples are illustrative and non-exhaustive. They do not create new ' +
  'requirements, prescribe a single model or replace firms\' responsibility to ' +
  'meet their legal and regulatory obligations.';

/**
 * FCA AI-agents catalogue — 31 enumerated themes from the FCA's personal
 * AI-agents good-practice publication, per ADR-089 §D2.
 *
 * Field provenance:
 *   - id / name / reference            → ADR-089 §D2 (AWARE-minted scheme over
 *                                         the enumerated theme headings)
 *   - description                      → AWARE's own prose (paraphrase, no
 *                                         upstream normative text)
 *   - polarity / awareness / awareComponents / crosswalkConfidence
 *                                       → ADR-089 §D2 / §D3 / §D4
 *   - relatedObligations / regulatoryContext
 *                                       → AWARE's own labels, per ADR-089 §D2
 *                                         ("D3's and D1's material lands as
 *                                         per-control relatedObligations and
 *                                         regulatoryContext fields, not as extra
 *                                         controls")
 *   - sourceStatus / regulatorText / sourceVerifiedAt
 *                                       → ADR-089 §D5 (VERIFIED / null /
 *                                         2026-12-05)
 *
 * DO NOT invent new control IDs. Per ADR-089 §D6, an upstream FCA change is a
 * NEW catalogue file and a NEW AWARE release.
 *
 * @type {Object<string, FCAIAgentsCatalogEntry>}
 */
const FCA_AI_AGENTS_CONTROLS = Object.freeze({

  // -------------------------------------------------------------------------
  // Provider — good practice (FCA D2 §2.1)
  // -------------------------------------------------------------------------

  'FCA-AG-P01': {
    name: 'Agent authorisation boundary and early regulator engagement',
    description: 'Assessing whether the activity an agent performs falls inside an activity that needs FCA authorisation, and engaging with the regulator early in the design.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['FCA Principles for Businesses', 'Financial Services and Markets Act 2000 (Part IV permission)'],
    regulatoryContext: 'The FCA states its framework is principles-based and outcomes-focused, and it can intervene where financial services are offered without authorisation.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P02': {
    name: 'Consumer clarity and meaningful control',
    description: 'Giving consumers clarity about what the agent does and a meaningful way to control, pause or stop its use.',
    polarity: 'positive',
    awareness: 'partial',
    awareComponents: ['permission-model', 'kill-switch'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Consumer-facing expectations around clarity and control sit inside the existing Consumer Duty outcomes.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['acs-verdict-deny-restricts-action'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['acs_receipt'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `acs_receipt` records. The live chain carried 0 '
        + '`acs_receipt` records at this measurement, so the rule had no candidate to '
        + 'fire on - the ABSENT RECORD SHAPE, not a predicate defect. The producer '
        + 'exists (`src/acs/index.js` `wireEvidenceTrail`, `src/acs/receipt.js`) but '
        + 'nothing calls `onReceipt` outside `src/acs/index.js`, so the receipt is '
        + 'never written to the chain - ADR-089 D9.4 owns that gap.'
    }
  },
  'FCA-AG-P03': {
    name: 'Financial promotion rules for agent-led promotions',
    description: 'Advertising that is driven by or delivered through an agent stays inside the applicable financial-promotion rules.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Financial Promotion Rules (FPD/BCAP)'],
    regulatoryContext: 'The financial-promotion regime applies to agent-led promotions in the same way it applies to any other promotion.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P04': {
    name: 'Consumer disclosures in the user journey',
    description: 'Making clear and prominent disclosures in the user journey, so the consumer can tell what the agent can and cannot do.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Disclosure quality is a communications concern; AWARE observes the journey but does not write the disclosure copy.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P05': {
    name: 'Reputable sources for financial information',
    description: 'Pointing consumers towards reputable sources when an agent answers a financial question.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['FCA Principles for Businesses', 'Financial Promotion Rules (FPD/BCAP)'],
    regulatoryContext: 'A curation concern rather than an enforcement control; AWARE can constrain where an agent reaches but does not rank sources.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P06': {
    name: 'Protection of personal and financial information',
    description: 'Protecting the personal and financial information an agent handles, including the data an agent carries into and out of a tool surface.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['UK GDPR / Data Protection Act 2018', 'Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Data-protection law applies independently of the FCA guidance; the guidance points at the agent-specific surface.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P07': {
    name: 'Controls mitigating fraud and crime risk',
    description: 'Putting controls in place to reduce the risk of agents being used for fraud or crime.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Proceeds of Crime Act 2002', 'Money Laundering Regulations 2017'],
    regulatoryContext: 'Financial-crime risk from an agent is the theme AWARE\'s anomaly, heuristic and baseline surfaces most directly evidence.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-P08': {
    name: 'Monitoring agent behaviour in practice',
    description: 'Monitoring how agents behave in practice, with thresholds and escalation routes where issues arise, so agentic interactions can be reconstructed.',
    polarity: 'positive',
    awareness: 'mapped',
    awareComponents: ['tool-observation-proxy', 'anomaly-detection', 'kill-switch', 'compliance-mapping'],
    crosswalkConfidence: 'H',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'Senior Managers and Certification Regime'],
    regulatoryContext: 'Traceability, thresholds and escalation arrangements are the operational form of the monitoring theme.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    // Reachability receipt (card `t_5bb37679`, receipt added by card `t_1fc71c6e`). The rule EXISTS and the rule HAS FIRED are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['tool-observation-recorded'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['tool_dispatch'],
      candidatePopulation: 177,
      firesOnLiveRecords: 175,
      zeroReason: null,
      note:
        'The rule reads the 177 live `tool_dispatch` records and fires on 175 of '
        + 'them. The 2 records it does not fire on carry an EMPTY `action.parameters` '
        + 'and are named here rather than asserted: `probe-1796708860377` (the '
        + 'self-test probe) and `tdisp-9381b3dc-7b49-4c41-8207-4da61e179693` '
        + '(`runtime_error:policy_output_invalid`). SEPARATELY: the attribution '
        + 'clause of the theme is NOT satisfied on this path - `actor.agentId` is '
        + 'null on 177 of 177 and `context.agentId` is null on 177 of 177 - so the '
        + 'annotation carries `agentAttributed: false` rather than gating on it.'
    }

  },
  'FCA-AG-P09': {
    name: 'Understanding the payment journey',
    description: 'Understanding how the agent fits into the payment journey, including which steps move money and which ones the customer authorises.',
    polarity: 'positive',
    awareness: 'partial',
    awareComponents: ['tool-access-control', 'permission-model'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Payment Services Regulations 2017', 'Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Payments-specific rules apply on their own terms; the guidance asks firms to see the whole journey.',
    reference: 'FCA-D2 §2.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['acs-verdict-allow-or-deny'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['acs_receipt'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `acs_receipt` records. The live chain carried 0 '
        + '`acs_receipt` records at this measurement, so the rule had no candidate to '
        + 'fire on - the ABSENT RECORD SHAPE, not a predicate defect. The producer '
        + 'exists (`src/acs/index.js` `wireEvidenceTrail`, `src/acs/receipt.js`) but '
        + 'nothing calls `onReceipt` outside `src/acs/index.js`, so the receipt is '
        + 'never written to the chain - ADR-089 D9.4 owns that gap.'
    }
  },

  // -------------------------------------------------------------------------
  // Provider — areas for improvement (FCA D2 §2.2)
  // -------------------------------------------------------------------------

  'FCA-AG-PX01': {
    name: 'Launching capability ahead of controls and regulator engagement',
    description: 'Launching an agent capability before appropriate controls are in place and before early regulator engagement.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['FCA Principles for Businesses'],
    regulatoryContext: 'A go-live sequencing concern that sits with product governance; AWARE does not decide when a firm ships.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-PX02': {
    name: 'Consumers not given relevant risk information',
    description: 'Not giving consumers the risk information they need to make an informed decision about using the agent.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'A communications concern; AWARE does not write risk information for consumers.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-PX03': {
    name: 'Agent behaviour departing from customer instructions',
    description: 'The agent acting in a way that departs from the instructions the customer gave it.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Whether the agent honoured the instruction is observable in the recorded call and its outcome.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-PX04': {
    name: 'Different consumer needs not considered',
    description: 'Treating every consumer the same way, without considering differing needs.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'A vulnerable-customer differentiation concern that sits with conduct policy, not with runtime enforcement.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-PX05': {
    name: 'Active approval not considered where it fits',
    description: 'Carrying out an action with an impact on the consumer without considering whether active approval from the consumer was called for.',
    polarity: 'antipattern',
    awareness: 'partial',
    awareComponents: ['permission-model', 'tool-access-control'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Payment Services Regulations 2017', 'Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'The theme AWARE can observe is the absence of an approval record on a high-impact action.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['high-impact-action-without-approval'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['tool_dispatch'],
      candidatePopulation: 177,
      firesOnLiveRecords: 0,
      zeroReason: 'traffic-fact',
      note:
        'The rule reads the 177 live `tool_dispatch` records and fires on 0 of '
        + 'them. This is a TRAFFIC fact, not a predicate defect: every one of the 177 '
        + 'dispatches the tool `exec:bash` and none carries an `amount` + `currency` '
        + 'pair, so no record is payment-shaped. The substrate is chain-written and '
        + 'the predicate is satisfiable.'
    }
  },
  'FCA-AG-PX06': {
    name: 'Consumer protections bypassed by an agent',
    description: 'An agent able to bypass consumer protections that the provider has put in place.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'The actor here is the provider that lets the bypass happen; AWARE has no surface for it.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-PX07': {
    name: 'Accountability and protections unclear or hard to find',
    description: 'Leaving accountability for the agent, and the protections around it, unclear or difficult for a consumer to find.',
    polarity: 'antipattern',
    awareness: 'partial',
    awareComponents: ['compliance-mapping'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'A communications and disclosure concern; a compliance report is the surface that makes accountability visible.',
    reference: 'FCA-D2 §2.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['mcp-message-parsed'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['mcp_message'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `mcp_message` records. The live chain carried 0 '
        + '`mcp_message` records at this measurement - no MCP traffic - so the rule '
        + 'had no candidate to fire on: the ABSENT RECORD SHAPE. The producer exists '
        + '(`src/coordinator/adapters/mcp.js`) but no MCP call was observed.'
    }
  },

  // -------------------------------------------------------------------------
  // Firm — good practice (FCA D2 §3.1)
  // -------------------------------------------------------------------------

  'FCA-AG-F01': {
    name: 'Understanding agent interaction with the firm',
    description: 'Understanding when and how agents interact with the firm and with its systems.',
    polarity: 'positive',
    awareness: 'partial',
    awareComponents: ['compliance-mapping'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'Senior Managers and Certification Regime'],
    regulatoryContext: 'Visibility of third-party agent interaction is a prerequisite for the firm\'s own risk assessment.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['coordinate-decision-recorded'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['coordinate'],
      candidatePopulation: 322653,
      firesOnLiveRecords: 55548,
      zeroReason: null,
      note:
        'The rule reads the 322,653 live `coordinate` records and fires on 55,548 '
        + 'of them. The 267,105 records it does not fire on carry no '
        + '`context.sessionId`; all 322,653 carry an `actor.agentId`.'
    }
  },
  'FCA-AG-F02': {
    name: 'Agent mandate and consumer consent',
    description: 'Checking that the agent has a clear mandate to act and that the consumer has consented, including time-limited permissions and limits on actions or transactions.',
    polarity: 'positive',
    awareness: 'mapped',
    awareComponents: ['agent-registry', 'identity-provider', 'permission-model', 'tool-access-control'],
    crosswalkConfidence: 'H',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'Payment Services Regulations 2017'],
    regulatoryContext: 'The theme the FCA names most concretely, and the one AWARE\'s per-agent identity and per-call gates implement most directly.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['acs-verdict-allow-with-approval'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['acs_receipt'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `acs_receipt` records. The live chain carried 0 '
        + '`acs_receipt` records at this measurement, so the rule had no candidate to '
        + 'fire on - the ABSENT RECORD SHAPE, not a predicate defect. The producer '
        + 'exists (`src/acs/index.js` `wireEvidenceTrail`, `src/acs/receipt.js`) but '
        + 'nothing calls `onReceipt` outside `src/acs/index.js`, so the receipt is '
        + 'never written to the chain - ADR-089 D9.4 owns that gap.'
    }
  },
  'FCA-AG-F03': {
    name: 'Actions an agent may take on a consumer’s behalf',
    description: 'Considering which actions the firm lets an agent take on a consumer\'s behalf, and holding that boundary at the point of call.',
    polarity: 'positive',
    awareness: 'mapped',
    awareComponents: ['permission-model', 'tool-access-control'],
    crosswalkConfidence: 'H',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'FCA Principles for Businesses'],
    regulatoryContext: 'The advice perimeter, suitability and financial-crime expectations continue to apply when an agent acts.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['acs-verdict-allow-or-deny'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['acs_receipt'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `acs_receipt` records. The live chain carried 0 '
        + '`acs_receipt` records at this measurement, so the rule had no candidate to '
        + 'fire on - the ABSENT RECORD SHAPE, not a predicate defect. The producer '
        + 'exists (`src/acs/index.js` `wireEvidenceTrail`, `src/acs/receipt.js`) but '
        + 'nothing calls `onReceipt` outside `src/acs/index.js`, so the receipt is '
        + 'never written to the chain - ADR-089 D9.4 owns that gap.'
    }
  },
  'FCA-AG-F04': {
    name: 'Consumer consent to payment transactions',
    description: 'Being confident the consumer consents to the transaction, whether the consent sits inside the agent journey or in an agreed process with the payment provider.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Payment Services Regulations 2017', 'Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Consent is observable where the payment tool call carries an approval or consent record.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-F05': {
    name: 'Consumer support within existing expectations',
    description: 'Supporting consumers in line with the expectations that already apply to the firm, including the treatment of vulnerable consumers.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Existing consumer-outcome expectations apply to the agent journey as they do to any other journey.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-F06': {
    name: 'Senior management responsibility and escalation',
    description: 'Establishing clear senior-management responsibility for agent activity, with escalation arrangements when something needs intervention.',
    polarity: 'positive',
    awareness: 'partial',
    awareComponents: ['kill-switch', 'compliance-mapping'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Senior Managers and Certification Regime', 'FCA Principles for Businesses'],
    regulatoryContext: 'Accountability runs through the SM&CR; the escalation route is the operational part.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['acs-verdict-deny-restricts-action'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['acs_receipt'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `acs_receipt` records. The live chain carried 0 '
        + '`acs_receipt` records at this measurement, so the rule had no candidate to '
        + 'fire on - the ABSENT RECORD SHAPE, not a predicate defect. The producer '
        + 'exists (`src/acs/index.js` `wireEvidenceTrail`, `src/acs/receipt.js`) but '
        + 'nothing calls `onReceipt` outside `src/acs/index.js`, so the receipt is '
        + 'never written to the chain - ADR-089 D9.4 owns that gap.'
    }
  },
  'FCA-AG-F07': {
    name: 'Protection of systems and journeys from manipulation',
    description: 'Protecting systems and customer journeys from manipulation of, or by, the agent.',
    polarity: 'positive',
    awareness: 'mapped',
    awareComponents: ['sandbox-policies', 'anomaly-detection', 'security-heuristic'],
    crosswalkConfidence: 'H',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'Operational resilience standards'],
    regulatoryContext: 'Manipulation risk is the theme AWARE\'s sandbox and security-heuristic surfaces evidence most directly.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['sandbox-deny-adversarial-content', 'skill-scan-malicious-content', 'model-input-classification-hit'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['model_input_classification', 'sandbox_policy_decision', 'skill_scan_result'],
      candidatePopulation: 0,
      firesOnLiveRecords: 0,
      zeroReason: 'absent-shape',
      note:
        'The rule reads `sandbox_policy_decision`, `skill_scan_result` and '
        + '`model_input_classification` records. The live chain carried 0 of each at '
        + 'this measurement, so the rule had no candidate to fire on: the ABSENT '
        + 'RECORD SHAPE. The producers exist in '
        + '`src/policies/tool-observation-proxy.js` but are not wired into the '
        + 'running service - ADR-089 D9.4 owns that gap.'
    }
  },
  'FCA-AG-F08': {
    name: 'Fraud and financial crime risk arising from agents',
    description: 'Managing the fraud and financial-crime risk that arises when agents act for, or against, the firm\'s customers.',
    polarity: 'positive',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Proceeds of Crime Act 2002', 'Money Laundering Regulations 2017'],
    regulatoryContext: 'Financial-crime expectations apply to agent activity on the same footing as any other customer activity.',
    reference: 'FCA-D2 §3.1',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },

  // -------------------------------------------------------------------------
  // Firm — areas for improvement (FCA D2 §3.2)
  // -------------------------------------------------------------------------

  'FCA-AG-FX01': {
    name: 'Agent involvement treated as transferring responsibility',
    description: 'Treating the involvement of an AI agent as moving responsibility away from the firm.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['FCA Principles for Businesses', 'Senior Managers and Certification Regime'],
    regulatoryContext: 'The FCA and the other UK regulators in the joint statement are explicit that an agent\'s autonomy does not move the responsibility.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-FX02': {
    name: 'Agents connecting without appropriate controls',
    description: 'An agent connecting to the firm\'s systems without appropriate controls in place.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Operational resilience standards', 'FCA Principles for Businesses'],
    regulatoryContext: 'The firm-side counterpart of the provider-side launch-sequencing concern, and the one AWARE gates directly.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-FX03': {
    name: 'Payments without considered consumer consent',
    description: 'An agent making payments without considering when or how the customer consented to the transaction.',
    polarity: 'antipattern',
    awareness: 'partial',
    awareComponents: ['tool-access-control'],
    crosswalkConfidence: 'M',
    relatedObligations: ['Payment Services Regulations 2017', 'Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Observable where a payment-shaped tool call carries no consent or approval record.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05',
    // Reachability receipt (card `t_5bb37679`). The rule EXISTS and the rule HAS FIRED
    // are different facts; this says which one holds, measured against the live chain.
    reachability: {
      rules: ['high-impact-action-without-approval'],
      measuredAt: '2026-12-10',
      liveChainRecords: 322831,
      candidateActionTypes: ['tool_dispatch'],
      candidatePopulation: 177,
      firesOnLiveRecords: 0,
      zeroReason: 'traffic-fact',
      note:
        'The rule reads the 177 live `tool_dispatch` records and fires on 0 of '
        + 'them. This is a TRAFFIC fact, not a predicate defect: every one of the 177 '
        + 'dispatches the tool `exec:bash` and none carries an `amount` + `currency` '
        + 'pair, so no record is payment-shaped. The substrate is chain-written and '
        + 'the predicate is satisfiable.'
    }
  },
  'FCA-AG-FX04': {
    name: 'Not working through what happens if something goes wrong',
    description: 'Not working through what happens if something goes wrong when an agent acts for the firm or for a consumer.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Operational resilience standards', 'FCA Principles for Businesses'],
    regulatoryContext: 'Contingency and escalation are the theme; AWARE evidences the restriction and escalation surfaces.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-FX05': {
    name: 'Consumer protections bypassed by an agent on the firm side',
    description: 'An agent able to bypass the consumer protections the firm itself operates.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)'],
    regulatoryContext: 'Same wording as the provider-side theme but a different actor: the firm lets a third party\'s agent bypass its own protections.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-FX06': {
    name: 'Agents able to access security credentials',
    description: 'An agent able to reach security credentials it has no reason to hold.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Operational resilience standards', 'FCA Principles for Businesses'],
    regulatoryContext: 'The credential classifier is the AWARE surface that sees credentials at all, so this is the row it evidences best.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  },
  'FCA-AG-FX07': {
    name: 'Risks of agent interaction not considered',
    description: 'Not considering the risks to consumers, or to the business, of interacting with AI agents.',
    polarity: 'antipattern',
    awareness: 'gap',
    awareComponents: [],
    crosswalkConfidence: 'G',
    relatedObligations: ['Consumer Duty (PRIN 2A)', 'Senior Managers and Certification Regime'],
    regulatoryContext: 'The firm\'s own risk assessment of agent interaction; AWARE does not perform enterprise risk assessment.',
    reference: 'FCA-D2 §3.2',
    sourceStatus: 'VERIFIED',
    regulatorText: null,
    sourceVerifiedAt: '2026-12-05'
  }
});

/**
 * Flat, stable control-ID list. Order is catalogue order (P, PX, F, FX).
 * @type {string[]}
 */
const FCA_AI_AGENTS_CONTROL_IDS = Object.freeze(
  Object.keys(FCA_AI_AGENTS_CONTROLS)
);

/**
 * Derive the awareness breakdown FROM THE CATALOGUE (ADR-089 §D4 — the
 * breakdown is computed, never asserted; a hard-coded count would misstate
 * coverage and could not be checked against the catalogue).
 *
 * H → mapped, M and L → partial, G → gap.
 *
 * @param {Object<string, FCAIAgentsCatalogEntry>} [controls]
 * @returns {{mapped:number, partial:number, gap:number, total:number}}
 */
function deriveAwarenessBreakdown(controls = FCA_AI_AGENTS_CONTROLS) {
  const breakdown = { mapped: 0, partial: 0, gap: 0, total: 0 };
  for (const entry of Object.values(controls)) {
    if (!entry) continue;
    breakdown.total += 1;
    if (entry.awareness === 'mapped') breakdown.mapped += 1;
    else if (entry.awareness === 'partial') breakdown.partial += 1;
    else if (entry.awareness === 'gap') breakdown.gap += 1;
  }
  return Object.freeze(breakdown);
}

/**
 * @type {{mapped:number, partial:number, gap:number, total:number}}
 */
const FCA_AI_AGENTS_AWARENESS_BREAKDOWN = deriveAwarenessBreakdown();

/**
 * Binding-requirement language that may not appear in any FCA-AG-* control's
 * `name`, `description`, `relatedObligations` or `regulatoryContext`
 * (ADR-089 §R-D1.1, amended 2026-12-06). The FCA's own vocabulary is "good
 * practice" and "areas for improvement"; a paraphrase that drifts to "must"
 * misstates the regulator.
 *
 * @type {RegExp}
 */
const FCA_AI_AGENTS_BINDING_LANGUAGE =
  /required|must|mandatory|shall|obligat*|non-compliant|breach*/i;

/**
 * Scan a control map for binding-requirement language. Exported so the unit
 * test can exercise the guard against a deliberately corrupted control — the
 * negative control that proves the test is not vacuous.
 *
 * @param {Object<string, FCAIAgentsCatalogEntry>} [controls]
 * @returns {Array<{id: string, field: string, text: string}>} hits
 */
function findBindingLanguage(controls = FCA_AI_AGENTS_CONTROLS) {
  const hits = [];
  for (const [id, entry] of Object.entries(controls || {})) {
    if (!entry) continue;
    const fields = ['name', 'description', 'regulatoryContext'];
    for (const field of fields) {
      const text = entry[field];
      if (typeof text === 'string' && FCA_AI_AGENTS_BINDING_LANGUAGE.test(text)) {
        hits.push({ id, field, text });
      }
    }
    for (const obl of entry.relatedObligations || []) {
      if (typeof obl === 'string' && FCA_AI_AGENTS_BINDING_LANGUAGE.test(obl)) {
        hits.push({ id, field: 'relatedObligations', text: obl });
      }
    }
  }
  return hits;
}

module.exports = {
  FCA_AI_AGENTS_CONTROLS,
  FCA_AI_AGENTS_CONTROL_IDS,
  FCA_AI_AGENTS_AWARENESS_BREAKDOWN,
  FCA_AI_AGENTS_PROVENANCE,
  FCA_AI_AGENTS_SOURCE_CAVEAT,
  FCA_AI_AGENTS_BINDING_LANGUAGE,
  findBindingLanguage,
  deriveAwarenessBreakdown
};
