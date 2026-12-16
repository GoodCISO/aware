// src/compliance/framework-mapper.js
// Framework Mapper — Maps AWARE components to compliance framework controls
// ADR (internal): Compliance Mapping & Reporting

const { AICM_V1_DOMAINS, AICM_V1_CONTROL_IDS } = require('./aicm-v1-catalog');
const { MCP_TOP_10_CONTROLS, MCP_TOP_10_CONTROL_IDS } = require('./mcp-top10-catalog');
const { ISO_42001_CONTROLS, ISO_42001_CONTROL_IDS } = require('./iso42001-catalog');
const { assertNonBindingFrameworks } = require('./non-binding-guard');
const {
  BOE_PRA_FCA_AI_CYBER_CONTROLS,
  BOE_PRA_FCA_AI_CYBER_CONTROL_IDS,
  BOE_PRA_FCA_AI_CYBER_AWARENESS_BREAKDOWN,
  BOE_PRA_FCA_AI_CYBER_SOURCE_VERIFIED
} = require('./boe-pra-fca-ai-cyber-catalog');

// ADR-089 §D1 / R-D1.2: the Tier D advisory gate. The mapper needs
// `isAdvisoryFramework` to keep an advisory (Tier D) framework out of
// the Tier A/B surfaces, `assertTierABAllowed` as the structural
// backstop at the point that stamps a Tier A/B `status` onto a control,
// and the Tier D vocabulary constants for the advisory matrix row.
const {
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  isAdvisoryFramework,
  assertTierABAllowed,
  assertScopeNoteIsDisclaimer,
  assertFrameworkDisclaimer,
  assertAdvisoryScopeNoteIsCoverage
} = require('./advisory-gate');

// ADR-089 §D6: the FCA catalogue is a separate deliverable (the catalogue
// card). It is required TOLERANTLY here for the same reason
// src/api/routes/compliance.js tolerates mcp-top10-classifier: a
// top-level require of a missing module throws at load time and takes
// the whole compliance surface down. The guard (this card) must be
// landable BEFORE the catalogue exists — that is the ADR's explicit
// sequencing instruction.
let FCA_AI_AGENTS_CONTROLS = {};
let FCA_AI_AGENTS_CONTROL_IDS = [];
let FCA_AI_AGENTS_PROVENANCE = '';
let FCA_AI_AGENTS_SOURCE_CAVEAT = '';
let deriveAwarenessBreakdown = () => ({ mapped: 0, partial: 0, gap: 0, total: 0 });
let fcaAiAgentsCatalogLoadError = null;
try {
  ({
    FCA_AI_AGENTS_CONTROLS,
    FCA_AI_AGENTS_CONTROL_IDS,
    FCA_AI_AGENTS_PROVENANCE,
    FCA_AI_AGENTS_SOURCE_CAVEAT,
    deriveAwarenessBreakdown
  } = require('./fca-ai-agents-catalog'));
} catch (err) {
  fcaAiAgentsCatalogLoadError = err.message;
}

/**
 * Compliance Framework Definitions
 */
const FRAMEWORKS = {
  // ADR-089 §D1 — FCA_AI_AGENTS is Tier D: advisory regulatory guidance.
  // This entry is the GUARD card's surface (the `binding` flag the gate
  // reads, the scope note, the ID scheme and its provenance). The control
  // list itself is the CATALOGUE card's deliverable
  // (src/compliance/fca-ai-agents-catalog.js) and is wired here only if
  // that module is present — the guard must be landable BEFORE the
  // catalogue exists, per ADR-089 §"Successor work" item 2.
  //
  // `binding: 'advisory'` is load-bearing (R-D1.2). The Tier D vocabulary
  // gate (src/compliance/advisory-gate.js) reads this flag, not the
  // framework id, so the next advisory framework is guarded by the same
  // mechanism.
  FCA_AI_AGENTS: {
    id: 'FCA_AI_AGENTS',
    name: 'FCA AI-agents guidance — good practice and areas for improvement',
    // ADR-089 §D5: the extraction-pinned version. The guard branch
    // carried '2026-12-05' (the pinDate) as the version; §D5's table
    // names `v1.0-2026-12-06` for `version` and `2026-12-05` for
    // `pinDate`, and the two are different facts.
    version: 'v1.0-2026-12-06',
    source: 'https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents',
    // Per ADR-089 §D5: extraction-pinned date and verification flag. This
    // is the discriminator against the sibling `boe-pra-fca-ai-cyber`
    // catalogue (whose upstream could not be retrieved).
    pinDate: '2026-12-05',
    sourceVerified: true,
    catalogRef: './fca-ai-agents-catalog',
    // R-D1.2: the Tier D marker. Gates the renderer's vocabulary and
    // refuses the Tier A/B render path. It is NOT a status: it
    // describes the framework, not an assessment.
    binding: 'advisory',
    // ADR-089 §D5: the framework-level `sourceCaveat` carries the FCA-D2
    // §1 status sentence, VERBATIM. This is one of only two FCA
    // passages ADR-089 §D5 permits to be quoted, so it is reproduced
    // exactly and never paraphrased.
    //
    // FIELD-NAME DECISION (t_46868563, 2026-12-09) — the two sides of
    // the FCA merge each put a DIFFERENT string on `scopeNote`:
    //
    //   - the GUARD branch put the D2 §1 status sentence (the
    //     regulator's own disclaimer) there;
    //   - the CATALOGUE put a COVERAGE-SCOPE statement there — what
    //     AWARE does and does not cover.
    //
    // They do different jobs and need two different names. The
    // resolution follows ADR-089 §D5, whose field table names
    // `sourceCaveat` as "the FCA-D2 §1 status sentence, verbatim" —
    // the D2 §1 sentence goes to `sourceCaveat`, and `scopeNote`
    // keeps the coverage-scope statement.
    //
    // The ADR's §D1 R-D1.2 sentence ("the framework entry carries
    // `binding: 'advisory'` and a `scopeNote` that reproduces the
    // FCA-D2 §1 status sentence") is therefore AMENDED by this merge:
    // R-D1.2's intent — "the entry carries the regulator's disclaimer,
    // and the guard checks it structurally" — is preserved, but the
    // field it names is `sourceCaveat`. The ADR amendment is filed as a
    // separate architect card; see the comment on t_46868563.
    //
    // The coverage-scope statement ends with the standing advisory
    // caveat required by R-D1.4, so the caveat still travels on the
    // entry and still reaches the operator.
    sourceCaveat: FCA_AI_AGENTS_SOURCE_CAVEAT,
    // Mandatory provenance block (ADR-089 §D5).
    attribution: FCA_AI_AGENTS_PROVENANCE,
    // R-D1.3: AWARE mints the IDs; the FCA publishes none.
    controlIdScheme: 'FCA-AG-<family><nn>',
    controlIdProvenance:
      'AWARE-minted; the FCA publishes no control identifiers',
    // Controls are supplied by the catalogue card's module when present.
    controls: FCA_AI_AGENTS_CONTROLS,
    controlIds: FCA_AI_AGENTS_CONTROL_IDS,
    // DERIVED, not asserted (ADR-089 §D4). A hard-coded count would
    // misstate coverage and could not be checked against the catalogue.
    awarenessBreakdown: deriveAwarenessBreakdown(FCA_AI_AGENTS_CONTROLS),
    // Scope statement (ADR-089 §Context + §D1 R-D1.4): AWARE claims
    // coverage of the 31 enumerable themes in the FCA's personal-AI-agents
    // spine, plus the broader financial-services AI governance spine and
    // the multi-regulator joint statement as CONTEXT — and it does NOT
    // claim coverage of "the FCA's agentic-AI expectations", which is
    // wider and partly sits in unenumerated prose on the FCA's
    // expectations page.
    //
    // It ends with the standing advisory caveat R-D1.4 requires:
    // "advisory good practice, not a regulatory requirement; AWARE
    // coverage is not a compliance assertion."
    scopeNote: 'Coverage of the 31 enumerable themes in the FCA\'s personal AI-agents good-practice spine, plus the broader financial-services AI governance spine and the multi-regulator joint statement as regulatory context. AWARE does NOT claim coverage of "the FCA\'s agentic-AI expectations", which is wider and partly sits in unenumerated prose. Advisory good practice, not a regulatory requirement; AWARE coverage is not a compliance assertion.'
  },
  CSA_AI_CM: {
    id: 'CSA_AI_CM',
    name: 'CSA AI Controls Matrix',
    version: 'v1',
    source: 'https://cloudsecurityalliance.org/artifacts/ai-controls-matrix',
    catalogRef: './aicm-v1-catalog',
    // AICM v1 uses domain-grouped control IDs (e.g. 'IAM-01', 'MDS-03', 'DSP-17').
    // The full 184-control subset lives in aicm-v1-catalog.js; we expose it
    // through `controls` so the existing getFrameworkControls() path works
    // uniformly across CSA_AI_CM, NIST_AI_RMF, ISO_27001, and OWASP_LLM_TOP_10.
    controls: AICM_V1_DOMAINS,
    controlIds: AICM_V1_CONTROL_IDS,
    // Legacy `categories` view preserved for any caller still iterating by
    // domain. Each domain is exposed with its full name and a count of
    // controls so the existing iteration pattern (catId -> cat.name) still
    // works without forcing a refactor of downstream callers.
    categories: Object.fromEntries(
      Object.entries(AICM_V1_DOMAINS).map(([domId, ctrls]) => [
        domId,
        {
          name: domId,
          description: `CSA AICM v1 ${domId} domain — ${Object.keys(ctrls).length} controls`,
        },
      ])
    )
  },
  NIST_AI_RMF: {
    id: 'NIST_AI_RMF',
    name: 'NIST AI Risk Management Framework',
    version: '1.0',
    functions: {
      'GOVERN': { name: 'Govern', description: 'Governance structures' },
      'MAP': { name: 'Map', description: 'Risk assessment' },
      'MEASURE': { name: 'Measure', description: 'Measurement and analysis' },
      'MANAGE': { name: 'Manage', description: 'Risk management' }
    },
    // NOTE: control IDs below use NIST CSF subcategory format (PR.AC, DE.CM,
    // etc.). These are the IDs referenced by AWARE component mappings; the
    // NIST_AI_RMF label is retained for the framework-mapper API. A future
    // ADR should reconcile the CSF vs AI RMF ID scheme. (Pre-existing
    // inconsistency, flagged during OWASP LLM Top 10 mapping PR.)
    controls: {
      'GV.PO': { name: 'Govern — Policies, Processes, and Procedures', description: 'Organisational policies, processes, and procedures for AI risk management are established.' },
      'GV.RM': { name: 'Govern — Risk Management Strategy', description: 'AI risk management strategy is established and integrated.' },
      'PR.AC': { name: 'Protect — Access Control', description: 'Identities, credentials, and access management for AI system components.' },
      'PR.IP': { name: 'Protect — Information Protection', description: 'Information protection processes and procedures for AI systems.' },
      'PR.AA': { name: 'Protect — Awareness and Training', description: 'Personnel are trained on AI security and operational responsibilities.' },
      'DE.CM': { name: 'Detect — Continuous Monitoring', description: 'AI systems and assets are monitored to detect anomalies and events.' },
      'DE.AE': { name: 'Detect — Anomalies and Events', description: 'Anomalous activity on AI systems is detected and the potential impact is understood.' },
      'RS.RP': { name: 'Respond — Response Planning', description: 'Response processes and procedures for AI incidents are executed and maintained.' },
      'RS.MA': { name: 'Respond — Analysis', description: 'Analysis is performed to establish what has taken place during an AI event.' },
      'RS.MI': { name: 'Respond — Mitigation', description: 'Activities are performed to prevent expansion of an AI event and mitigate its effects.' },
      'RA-1': { name: 'Risk Assessment — Asset Vulnerability', description: 'Asset vulnerabilities are identified, validated, and recorded.' },
      'RA-3': { name: 'Risk Assessment — Threat Modelling', description: 'Threats, both internal and external, are identified and recorded.' }
    }
  },
  ISO_27001: {
    id: 'ISO_27001',
    name: 'ISO/IEC 27001:2022',
    version: '2022',
    categories: {
      'A.9': { name: 'Access Control', description: 'User access management' },
      'A.12': { name: 'Operations Security', description: 'Operational procedures' },
      'A.16': { name: 'Incident Management', description: 'Security incident management' }
    }
  },
    BOE_PRA_FCA_AI_CYBER: {
      id: 'BOE_PRA_FCA_AI_CYBER',
      name: 'PRA / FCA / Bank of England — Effective practices: cyber risk and resilience management relating to AI',
      version: 'v1.0-2026-11-21 (UNVERIFIED)',
      source: 'https://www.bankofengland.co.uk/prudential-regulation/publication/2026/effective-practices-cyber-risk-resilience-management-relating-to-ai',
      // The paper could not be retrieved; there is no verified fetch date.
      pinDate: null,
      license: 'Apache-2.0 (code) / no upstream text reproduced',
      attribution: 'Paragraph numbers reference a PRA / FCA / Bank of England paper dated 19 November 2026. NO regulator text is reproduced: the upstream document was not retrievable when this catalogue was authored, so every entry carries regulatorText: null.',
      catalogRef: './boe-pra-fca-ai-cyber-catalog',
      // Flat 12-paragraph list, in the paper's own numeric order.
      // Per ADR-090 §D3 each entry carries { name, description, awareness,
      // awareComponents, crosswalkConfidence, paragraph, paragraphTheme,
      // regulatorText, sourceStatus, sourceUrl, sourceVerifiedAt }.
      controls: BOE_PRA_FCA_AI_CYBER_CONTROLS,
      controlIds: BOE_PRA_FCA_AI_CYBER_CONTROL_IDS,
      // Computed from the catalogue so the two cannot disagree.
      awarenessBreakdown: BOE_PRA_FCA_AI_CYBER_AWARENESS_BREAKDOWN,
      // Per ADR-090 §D4: the source caveat travels with the framework so a
      // consumer cannot render these controls as verified evidence.
      sourceVerified: BOE_PRA_FCA_AI_CYBER_SOURCE_VERIFIED,
      sourceCaveat: 'Upstream paper not retrieved (2026-11-21). Entries carry no verbatim regulator text; paragraph subject matter is an AWARE hypothesis pending verification.',
      // The Tier D marker. The paper is non-binding supervisory "effective
      // practices" guidance, so the framework is declared non-binding and
      // the shared guard (src/compliance/non-binding-guard.js) asserts, at
      // LOAD time, that no per-control `name` / `description` /
      // `paragraphTheme` claims a regulatory requirement.
      //
      // The declaration is what puts this framework in scope: the guard is
      // driven by `binding`, never by a framework id, so the next
      // non-binding catalogue is guarded by setting one field.
      binding: 'advisory',
      scopeNote: 'Control-surface mapping only. Does NOT assert regulatory compliance, does NOT claim conformity with any supervisory expectation, and does NOT claim certification. Advisory good practice, not a regulatory requirement; AWARE coverage is not a compliance assertion.'
    },
  DORA: {
    id: 'DORA',
    name: 'Digital Operational Resilience Act',
    version: '2022',
    articles: {
      '12': { name: 'Internal Control Frameworks', description: 'ICT risk management' },
      '26': { name: 'ICT Incidents', description: 'Operational resilience' },
      '27': { name: 'Threat Intelligence', description: 'Cyber threat intelligence' }
    },
    controls: {
      'Art.12': { name: 'Internal Governance and Control', description: 'Financial entities must have an internal governance and control framework for ICT risk management, including roles, responsibilities, and risk tolerance.' },
      'Art.26': { name: 'Major ICT-Related Incident Reporting', description: 'Financial entities must define, document, and implement processes to detect, manage, log, and classify ICT-related incidents.' },
      'Art.27': { name: 'Cyber Threat Intelligence and Penetration Testing', description: 'Financial entities must maintain threat intelligence capabilities and conduct regular threat-led penetration testing.' }
    }
  },
  OWASP_LLM_TOP_10: {
    id: 'OWASP_LLM_TOP_10',
    name: 'OWASP Top 10 for Large Language Model Applications',
    // ADR-050 §2 (Decision 1): the bound spec is OWASP-Top-10-LLM-2025
    // (published 2025-03-12). The framework identity `OWASP_LLM_TOP_10`
    // is stable across AWARE releases; the rebinding from v1.1 (2023)
    // to 2025 happened via ADR-050 §5 GAP-1. Per-control descriptions
    // paraphrase the 2025 spec; the canonical source-of-truth list
    // lives in docs/compliance/llm-top-10.md §"Per-risk coverage" and
    // ADR-050 §1.1 (drift table). The deprecated 2023 (v1.1) ID set
    // is preserved at the framework ID `OWASP_LLM_TOP_10_v1_1` (not
    // wired into AWARE_COMPONENT_MAPPINGS) for traceability.
    version: '2025',
    controls: {
      'LLM01': { name: 'Prompt Injection', description: 'Manipulating LLMs via crafted inputs can lead to unauthorised access, data breaches, and compromised decision-making.' },
      'LLM02': { name: 'Sensitive Information Disclosure', description: 'Failure to protect against disclosure of sensitive information in LLM outputs can result in legal consequences or a loss of competitive advantage.' },
      'LLM03': { name: 'Supply Chain', description: 'Depending upon compromised components, services or datasets undermines system integrity, causing data breaches and system failures.' },
      'LLM04': { name: 'Data and Model Poisoning', description: 'Tampered training data or model weights can impair LLM models leading to responses that may compromise security, accuracy, or ethical behaviour.' },
      'LLM05': { name: 'Improper Output Handling', description: 'Neglecting to validate LLM outputs may lead to downstream security exploits, including code execution that compromises systems and exposes data.' },
      'LLM06': { name: 'Excessive Agency', description: 'Granting LLMs unchecked autonomy to take action can lead to unintended consequences, jeopardising reliability, privacy, and trust.' },
      'LLM07': { name: 'System Prompt Leakage', description: 'Exposing the system prompt to user input or to logs can reveal security policy, role, or allowed tools to parties who should not see them.' },
      'LLM08': { name: 'Vector and Embedding Weaknesses', description: 'Attacks on the RAG / embedding store layer (injection via stored documents, embedding inversion, cross-tenant retrieval contamination) compromise the integrity of retrieved context.' },
      'LLM09': { name: 'Misinformation', description: 'LLM-originated false content AND downstream overreliance on it lead to compromised decision making, security vulnerabilities, and legal liabilities.' },
      'LLM10': { name: 'Unbounded Consumption', description: 'Volumetric (DoS), cost (token spend), and scraping (model theft by sampling) abuse vectors against the LLM application.' }
    }
  },
  // ADR-043 — OWASP Agentic Skills Top 10 (AST10) v1.0-2026.
    // The control list is sourced from src/compliance/ast10-catalog.js (the
    // pinned JSON-style JS module shipped with this AWARE release) so the
    // control claim is reproducible across re-deploys. The risk-class
    // descriptions, severity strings, and IDs MUST match ast10-catalog.js
    // — any divergence is a bug.
    //
    // Rationale for adding this as a fifth supported framework lives in
    // ADR-043 ("Decision") and docs/compliance/ast10.md. AST10 is the only
    // published control catalogue that names the *behaviour-layer* attack
    // surface (skills themselves, not MCP or the model) that AWARE 2.0's
    // hook-based auto-interception sits in front of.
    OWASP_AST10: {
      id: 'OWASP_AST10',
      name: 'OWASP Agentic Skills Top 10',
      version: 'v1.0-2026',
      source: 'https://github.com/OWASP/www-project-agentic-skills-top-10',
      catalogRef: './ast10-catalog',
      // Flat AST01..AST10 control list. Severity is pinned to upstream;
      // descriptions are short — full per-class coverage lives in
      // docs/compliance/ast10.md.
      controls: {
        'AST01': { name: 'Malicious Skills', severity: 'Critical', description: 'Skill whose prose or behaviour instructs the agent to perform an attack (e.g. exfiltrate secrets, drop malware).' },
        'AST02': { name: 'Supply Chain Compromise', severity: 'Critical', description: 'Compromise of a skill, dependency, or publisher upstream of the agent.' },
        'AST03': { name: 'Over-Privileged Skills', severity: 'High', description: 'Skill requests permissions broader than its functionality requires.' },
        'AST04': { name: 'Insecure Metadata', severity: 'High', description: 'Skill manifest metadata parsed by an unsafe loader, allowing deserialization or template injection.' },
        'AST05': { name: 'Untrusted External Instructions', severity: 'High', description: 'Skill fetches and follows instructions from a host not on the agent allowlist.' },
        'AST06': { name: 'Weak Isolation', severity: 'High', description: 'Skill shares memory, FS, or process namespace with the host/agent without a sandbox boundary.' },
        'AST07': { name: 'Update Drift', severity: 'Medium', description: 'Skill installed without a content-hash pin; updates may silently change behaviour.' },
        'AST08': { name: 'Poor Scanning', severity: 'Medium', description: 'No behavioural or content scan before install; static-pattern scanners miss semantic attacks.' },
        'AST09': { name: 'No Governance', severity: 'Medium', description: 'Decisions are not centrally logged with an execution-receipt vector; no human review trail.' },
        'AST10': { name: 'Cross-Platform Reuse', severity: 'Medium', description: 'Skill loaded from one manifest format is reused on another platform with lossy translation.' }
      }
    },
    // ADR-051 — OWASP MCP Top 10 (2025). Spec pinned to upstream commit
    // 1b369f3270be0fc09f8d406537ec9a2195ca2e6a (2026-07-19 fetch). The
    // control list is sourced from src/compliance/mcp-top10-catalog.js
    // (the pinned JSON-style JS module shipped with this AWARE release)
    // so the control claim is reproducible across re-deploys. The
    // risk-class descriptions, severity strings, and IDs MUST match
    // mcp-top10-catalog.js — any divergence is a bug.
    //
    // Rationale for adding this as a sixth supported framework lives in
    // ADR-051 ("Decision") and docs/compliance/mcp-top-10.md. MCP Top 10
    // is the protocol-layer threat model; AST10 (behaviour), LLM Top 10
    // (model), and AISVS (verification) are the adjacent layers.
    OWASP_MCP_TOP_10: {
      id: 'OWASP_MCP_TOP_10',
      name: 'OWASP Top 10 for Model Context Protocol',
      version: '2025',
      source: 'https://github.com/OWASP/www-project-mcp-top-10',
      catalogRef: './mcp-top10-catalog',
      controls: MCP_TOP_10_CONTROLS,
      controlIds: MCP_TOP_10_CONTROL_IDS,
    },
    // ADR-055 — ISO/IEC 42001:2023 (AI Management System). Catalog pinned to
    // the ISMS.online third-party mirror (fetched 2026-07-28; the official
    // 42-control Annex A is paywalled + Cloudflare-walled on iso.org). The
    // 38-control subset shipped in v1 is the ISMS.online enumeration; an ISO
    // corrigendum or amendment is a NEW AWARE release and a NEW catalogue
    // file (D1 pin discipline) — do NOT edit iso42001-catalog.js in place.
    //
    // License posture: ISO standards are NOT Creative Commons; the catalog
    // uses control IDs + short titles from the public ISMS.online mirror
    // and paraphrased descriptions. No ISO normative text reproduced
    // anywhere in the repo. SPDX stays Apache-2.0 for the code; attribution
    // to ISMS.online lives in the catalog file header (D2).
    //
    // Scope statement: AWARE asserts Annex A control coverage only. Does
    // NOT assert clause 4-10 (management-system body) coverage. Does NOT
    // claim ISO/IEC 42001:2023 certification.
    //
    // Per ADR-055 §D3, per-entry `awareness: 'mapped' | 'partial' | 'gap'`
    // marks the 13 / 19 / 6 breakdown (research §6.1). A.6.2.8 (event logs)
    // is the canonical load-bearing mapping — surfaced via the audit chain
    // that compliance-mapping, anomaly-detection, and kill-switch ride.
    ISO_42001: {
      id: 'ISO_42001',
      name: 'ISO/IEC 42001:2023 — AI Management System',
      version: 'v1.0-2026-07-28',
      source: 'https://www.isms.online/iso-42001/annex-a-controls/',
      // Per ADR-055 D1: pin URL + fetch date; ISO corrigendum = new release.
      pinDate: '2026-07-28',
      // Per ADR-055 D2: SPDX stays Apache-2.0; attribution in catalog header.
      license: 'Apache-2.0 (code) / no upstream CC (control IDs + titles from ISMS.online)',
      attribution: 'Control IDs and titles sourced from ISMS.online public summary of ISO/IEC 42001:2023 Annex A (fetched 2026-07-28). Descriptions paraphrased; no ISO normative text reproduced.',
      catalogRef: './iso42001-catalog',
      // Flat 38-control list, ISMS.online nav order. Per ADR-055 §D3 each
      // entry carries { name, description, awareness, awareComponents,
      // crosswalkConfidence, ismsRef, clause }.
      controls: ISO_42001_CONTROLS,
      controlIds: ISO_42001_CONTROL_IDS,
      // Per ADR-055 §D3: 13 mapped / 19 partial / 6 gap of 38.
      awarenessBreakdown: { mapped: 13, partial: 19, gap: 6, total: 38 },
      // Per ADR-055 §"Scope statement": Annex A only; no clause 4-10.
      scopeNote: 'Annex A control coverage only; does NOT assert clause 4-10 management-system body coverage; does NOT claim certification.'
    }
  };

/**
 * AWARE Component to Control Mappings
 *
 * AICM v1 mappings below use real CSA AICM v1 control IDs (e.g. 'IAM-04',
 * 'MDS-08', 'DSP-17'). They were previously placeholders ('AI.ID-01' etc.)
 * that did not exist in the AICM spec. See src/compliance/aicm-v1-catalog.js
 * for the full control universe and scripts/regenerate-aicm-catalog.js for
 * the regeneration source.
 */
const AWARE_COMPONENT_MAPPINGS = {
  // Phase 1.1: Agent Registry — register AI agents, track metadata, lifecycle.
  'agent-registry': {
    'CSA_AI_CM': ['IAM-01', 'GRC-02'],
    'NIST_AI_RMF': ['PR.AC', 'DE.CM'],
    'ISO_27001': ['A.9.2', 'A.9.4'],
    'DORA': ['Art.12'],
    // ADR-050 §3: LLM05 (v1.1 Supply Chain) → LLM03:2025; LLM10 (v1.1 Model Theft) → LLM02:2025.
    'OWASP_LLM_TOP_10': ['LLM03', 'LLM02'],
    // ADR-043: agent-registry covers AST02 (supply-chain, via publisher-key machinery).
    'OWASP_AST10': ['AST02'],
    // ADR-055 §D5 / research §4: agent-registry is the canonical AWARE
    // surface for A.3.2 (roles/responsibilities), A.4.2 (resource inventory),
    // A.4.3 (data resources, partial), A.4.5 (compute resources, partial),
    // A.6.2.2 (requirements per agent), A.6.2.5 (deployment state),
    // A.7.2 (data for development), A.9.4 (intended use), A.10.2
    // (responsibility allocation).
    'ISO_42001': ['A.3.2', 'A.4.2', 'A.4.3', 'A.4.5', 'A.6.2.2', 'A.6.2.5', 'A.7.2', 'A.9.4', 'A.10.2'],
    // ADR-089 §D3: agent-registry records per-agent identity, lifecycle and
    // permitted scope — FCA-AG-F02 (mandate to act).
    // FCA-AG-FX02 (agents connecting without controls) was mapped here in the
    // earlier draft; it is a GAP (ADR-089 §D9.3) because the agent registry
    // writes no decision-chain record.
    'FCA_AI_AGENTS': ['FCA-AG-F02'],
    'BOE_PRA_FCA_AI_CYBER': ['2.3', '4.2', '9.1']
  },

  // Phase 1.2: Per-Agent Sandbox Policies — execution isolation, input validation.
  'sandbox-policies': {
    'CSA_AI_CM': ['AIS-08', 'DSP-17', 'UEM-13'],
    'NIST_AI_RMF': ['PR.IP', 'DE.AE'],
    'ISO_27001': ['A.12.1', 'A.12.4'],
    'DORA': ['Art.12'],
    // ADR-050 §3: LLM04 (v1.1 Model DoS) → LLM10:2025; LLM07 (v1.1 Plugin Design) → LLM05:2025; LLM08 (v1.1 Excessive Agency) → LLM06:2025.
    'OWASP_LLM_TOP_10': ['LLM10', 'LLM05', 'LLM06'],
    // ADR-043: sandbox-policies covers AST06 (weak isolation) directly.
    'OWASP_AST10': ['AST06'],
    // ADR-051 §2.2: sandbox policies deny shell=True / eval / exec, which is
    // the runtime defence for MCP05 (Command Injection & Execution) regardless
    // of whether the call originated from an MCP-derived tool call.
    'OWASP_MCP_TOP_10': ['MCP05'],
    // ADR-055 §D5: sandbox-policies is one of the two AWARE surfaces for
    // A.6.1.3 (responsible design & development processes); tool-access-control
    // is the other half of the H-confidence mapping.
    'ISO_42001': ['A.6.1.3'],
    // ADR-089 §D3: sandbox-policies is a manipulation-defence surface
    // (FCA-AG-F07). FCA-AG-P05 (reputable sources) was mapped here in the
    // earlier draft; it is a GAP (ADR-089 §D9.3) — the sandbox emits no
    // decision-chain record for a source-provenance theme.
    'FCA_AI_AGENTS': ['FCA-AG-F07'],
  },

  // Phase 1.3: Behavioural Baseline — per-agent behavioural baseline for anomaly scoring.
  'behavioral-baseline': {
    'CSA_AI_CM': ['LOG-03', 'MDS-05'],
    'NIST_AI_RMF': ['DE.CM', 'RS.MA'],
    'ISO_27001': ['A.12.4'],
    'DORA': ['Art.26', 'Art.27'],
    // ADR-050 §3: LLM03 (v1.1 Training Data Poisoning) → LLM04:2025 (Data and Model Poisoning); LLM09 stays.
    'OWASP_LLM_TOP_10': ['LLM04', 'LLM09'],
    // ADR-043: behavioral-baseline flags anomalous skill behaviour post-call,
    // which is the AST05 (untrusted external instructions) defence surface.
    'OWASP_AST10': ['AST05'],
    // ADR-055 §D5 / research §4: behavioral-baseline provides the reference
    // distribution for A.6.2.4 (V&V) and out-of-scope detection for A.9.4
    // (intended use).
    'ISO_42001': ['A.6.2.4', 'A.9.4'],
    'BOE_PRA_FCA_AI_CYBER': ['11.1']
  },

  // Phase 1.4: Kill Switch — emergency termination of misbehaving agents.
  'kill-switch': {
    'CSA_AI_CM': ['SEF-03', 'LOG-13'],
    'NIST_AI_RMF': ['RS.MI', 'RS.RP'],
    'ISO_27001': ['A.16.1'],
    'DORA': ['Art.26'],
    // ADR-050 §3: LLM04 (v1.1 Model DoS) → LLM10:2025; LLM08 (v1.1 Excessive Agency) → LLM06:2025.
    'OWASP_LLM_TOP_10': ['LLM10', 'LLM06'],
    // ADR-043: kill-switch is the AST06 (weak isolation) blast-radius terminator.
    'OWASP_AST10': ['AST06'],
    // ADR-055 §D5 / research §4: kill-switch chain events feed A.6.2.6
    // (operation & monitoring) and A.8.4 (communication of incidents).
    'ISO_42001': ['A.6.2.6', 'A.8.4'],
    // ADR-089 §D3: kill-switch is the 'restricting or disabling functionality'
    // surface (FCA-AG-P02, consumer control) and part of the escalation
    // arrangements (FCA-AG-F06).
    'FCA_AI_AGENTS': ['FCA-AG-P02', 'FCA-AG-P08', 'FCA-AG-F06'],
    'BOE_PRA_FCA_AI_CYBER': ['8.5', '9.1', '10.2']
  },

  // Phase 2.1: Pheromone Specialists — specialised detection heuristics (per Good CISO SimuRA).
  // ADR-043 §1 does NOT enumerate an AST10 row for pheromone-specialists
  // (the heuristic scoring it does is captured under anomaly-detection /
  // security-heuristic instead). Per docs/compliance/ast10.md this is
  // explicit: "(none — ADR-043 §1 does not enumerate this row)".
  'pheromone-specialists': {
    'CSA_AI_CM': ['TVM-08', 'MDS-08'],
    'NIST_AI_RMF': ['PR.IP'],
    'ISO_27001': ['A.12.1'],
    'DORA': ['Art.12'],
    'OWASP_LLM_TOP_10': ['LLM09']
    // No 'OWASP_AST10' key — by design. Cross-checked against
    // docs/compliance/ast10.md §"AWARE component → AST10 coverage".
    // ADR-055 §D5: pheromone-specialists has no ISO_42001 mapping either
    // (heuristic-only; same posture as the AST10/MCP/AIDEFEND exclusions).
  },

  // Phase 2.2: Security-Weighted Heuristic — risk-weighted decision routing.
  'security-heuristic': {
    'CSA_AI_CM': ['TVM-01', 'GRC-09'],
    'NIST_AI_RMF': ['RA-1', 'RA-3'],
    'ISO_27001': ['A.12.1'],
    'DORA': ['Art.12'],
    // ADR-050 §3: LLM02 (v1.1 Insecure Output Handling) → LLM05:2025 (Improper Output Handling); LLM01 stays.
    'OWASP_LLM_TOP_10': ['LLM01', 'LLM05'],
    // ADR-043: security-heuristic scores behavioural anomalies — the AST08
    // (poor scanning) defence surface, partial coverage.
    'OWASP_AST10': ['AST08'],
    // ADR-055 §D5 / research §4: security-heuristic participates in A.6.2.4
    // (V&V, scoring decisions against expected behaviour) and A.6.2.2
    // (verifying that an agent meets its declared requirements).
    'ISO_42001': ['A.6.2.2', 'A.6.2.4'],
    // ADR-089 §D3: security-heuristic scores behavioural anomalies —
    // FCA-AG-F07 (manipulation). FCA-AG-P07 (fraud/crime risk) was mapped
    // here in the earlier draft; it is a GAP (ADR-089 §D9.3) — the heuristic
    // writes no decision-chain record.
    'FCA_AI_AGENTS': ['FCA-AG-F07'],
  },

  // Phase 3.1A: Agent Identity & Authentication — agent identity, authN, authZ.
  'identity-provider': {
    'CSA_AI_CM': ['IAM-04', 'IAM-09', 'CEK-21'],
    'NIST_AI_RMF': ['PR.AC', 'PR.AA'],
    'ISO_27001': ['A.9.2', 'A.9.4'],
    'DORA': ['Art.12'],
    // ADR-050 §3: v1.1 LLM07 (Plugin Design) drops — AST10 covers the plugin provenance
    // class per ADR-043. v1.1 LLM05/06/10 (Supply Chain / Sensitive Disclosure / Model Theft)
    // collapse into LLM02:2025 (Sensitive Information Disclosure, the broader 2025 scope).
    // v1.1 LLM05 also → LLM03:2025 (Supply Chain). Net: [LLM03, LLM02, LLM02, LLM02].
    'OWASP_LLM_TOP_10': ['LLM03', 'LLM02', 'LLM02', 'LLM02'],
    // ADR-043: identity-provider signing-key machinery covers AST01
    // (malicious skills) + AST02 (supply-chain, publisher keys).
    'OWASP_AST10': ['AST01', 'AST02'],
    // ADR-051 §2.2: identity-provider signing-key machinery is shape-compatible
    // with MCP-server signing (JWS / COSE); the publisher-key surface covers
    // MCP01 (token / secret exposure), MCP04 (supply-chain, pending identity
    // header SPIKE), and MCP07 (mTLS).
    'OWASP_MCP_TOP_10': ['MCP01', 'MCP04', 'MCP07'],
    // ADR-055 §D5 / research §4: identity-provider covers A.3.2 (roles)
    // and A.10.3 (suppliers) — publisher-key machinery is the supplier-
    // identity surface for AI components.
    'ISO_42001': ['A.3.2', 'A.10.3'],
    // ADR-089 §D3: identity-provider records the agent's identity and
    // authority — FCA-AG-F02 (mandate/consent). FCA-AG-FX06 (agents
    // accessing security credentials) was mapped here in the earlier draft;
    // it is a GAP (ADR-089 §D9.3) — the identity provider writes no
    // decision-chain record.
    'FCA_AI_AGENTS': ['FCA-AG-F02'],
    'BOE_PRA_FCA_AI_CYBER': ['9.1']
  },

  // Phase 3.1B: Behavioural Anomaly Detection — detect anomalous AI agent behaviour.
  'anomaly-detection': {
    'CSA_AI_CM': ['LOG-05', 'MDS-09', 'SEF-06'],
    'NIST_AI_RMF': ['DE.CM', 'DE.AE', 'RS.MA'],
    'ISO_27001': ['A.12.4'],
    'DORA': ['Art.26', 'Art.27'],
    // ADR-050 §3: v1.1 LLM03 (Training Data Poisoning) → LLM04:2025 (Data and Model Poisoning);
    // v1.1 LLM06 (Sensitive Disclosure) + LLM10 (Model Theft) → LLM02:2025 (Sensitive Information
    // Disclosure, broader 2025 scope); LLM01/LLM09 stay.
    'OWASP_LLM_TOP_10': ['LLM01', 'LLM04', 'LLM02', 'LLM09', 'LLM02'],
    // ADR-043: anomaly-detection covers AST01/AST05/AST08 (behavioural
    // observations) and AST09 (audit-chain governance).
    'OWASP_AST10': ['AST01', 'AST05', 'AST08', 'AST09'],
    // ADR-051 §2.2: anomaly-detection fires on MCP03 (tool/schema poisoning
    // attempts) and MCP06 (intent flow subversion) once the new MCP adapter
    // starts emitting mcp_message source events.
    'OWASP_MCP_TOP_10': ['MCP03', 'MCP06'],
    // ADR-055 §D5 / research §4: anomaly-detection participates in A.3.3
    // (concerns — observation events record), A.6.2.4 (V&V), A.6.2.6
    // (operation & monitoring), A.6.2.8 (event logs — via chain events;
    // A.6.2.8 is the canonical ISO 42001 mapping and rides the same chain),
    // and A.8.4 (incident communication).
    'ISO_42001': ['A.3.3', 'A.6.2.4', 'A.6.2.6', 'A.6.2.8', 'A.8.4'],
    // ADR-089 §D3: anomaly-detection is the 'clear thresholds and escalation
    // arrangements' surface — FCA-AG-P08 (monitoring) and FCA-AG-F07
    // (manipulation). FCA-AG-P07 and FCA-AG-F08 were mapped here in the
    // earlier draft; both are gaps (ADR-089 §D9.3) — anomaly-detection
    // writes no decision-chain record.
    'FCA_AI_AGENTS': ['FCA-AG-P08', 'FCA-AG-F07'],
    'BOE_PRA_FCA_AI_CYBER': ['8.2', '10.2', '10.4']
  },

  // Phase 3.1C: Tool Access Control — fine-grained tool invocation control.
  'tool-access-control': {
    'CSA_AI_CM': ['IAM-08', 'DSP-05', 'AIS-07'],
    'NIST_AI_RMF': ['PR.AC', 'PR.IP'],
    'ISO_27001': ['A.9.4'],
    'DORA': ['Art.12'],
    // ADR-050 §3: v1.1 LLM02 (Insecure Output Handling) → LLM05:2025; v1.1 LLM04 (Model DoS) → LLM10:2025;
    // v1.1 LLM05 (Supply Chain) → LLM03:2025; v1.1 LLM07 (Plugin Design) drops — AST10 covers;
    // v1.1 LLM08 (Excessive Agency) → LLM06:2025; LLM01 stays.
    'OWASP_LLM_TOP_10': ['LLM01', 'LLM05', 'LLM10', 'LLM03', 'LLM03', 'LLM06'],
    // ADR-043: tool-access-control is the central surface for AST01/AST03/AST04/AST07.
    // AST03 (over-privilege) is enforced by permission-model.js; the AST10 mapper's
    // over-privilege-write rule (sensitive target → AST03 H) is fed from here.
    'OWASP_AST10': ['AST01', 'AST03', 'AST04', 'AST07'],
    // ADR-051 §2.2: tool-access-control is the central runtime gate for the
    // MCP-protocol surface — MCP02 (scope creep / per-call authZ),
    // MCP03 (tool/schema poisoning observation), MCP05 (parameter validation),
    // MCP07 (per-call authorization). The same per-call RBAC pipeline that
    // backs AST01/AST03/AST04/AST07 also fires on MCP-derived tool calls.
    'OWASP_MCP_TOP_10': ['MCP02', 'MCP03', 'MCP05', 'MCP07'],
    // ADR-055 §D5 / research §4: tool-access-control is the central surface
    // for A.6.1.3 (design & development processes), A.7.3 (data acquisition
    // allowlist), and A.9.2 (responsible use — runtime RBAC is the
    // enforcement mechanism).
    'ISO_42001': ['A.6.1.3', 'A.7.3', 'A.9.2'],
    // ADR-089 §D3: tool-access-control is the per-call deny-by-default gate —
    // FCA-AG-F02/F03 (mandate, permitted actions), FCA-AG-P09 (payment
    // journey), FCA-AG-PX05 (approval not considered), FCA-AG-FX03 (payments
    // without considered consent).
    // FCA-AG-F04 (payment consent) and FCA-AG-FX02 (connecting without
    // controls) were mapped here in the earlier draft; both are gaps
    // (ADR-089 §D9.3).
    'FCA_AI_AGENTS': ['FCA-AG-P09', 'FCA-AG-PX05', 'FCA-AG-F02', 'FCA-AG-F03', 'FCA-AG-FX03'],
    'BOE_PRA_FCA_AI_CYBER': ['6.6']
  },

  // Phase 3.x: Tool Observation Proxy — observes model-input classifications
  // (LLM07 system-prompt-elicit) and review-loop annotations (LLM09
  // misinformation). Per ADR-050 §5 GAP-4 + GAP-6.
  //
  // The proxy's two emission paths both ride the existing audit chain:
  //   - src/policies/tool-observation-proxy.js::observeModelInput() emits
  //     `model_input_classification` source events with
  //     action.classification.rule === 'system-prompt-elicit' (commit 3d299d6).
  //   - src/compliance/llm09-mapper.js emits `review_required` annotations
  //     chained to the source model-output event (commit 4abdc20).
  //
  // Both project to LLMNN:2025 IDs via the DonkAI replay harness's
  // componentToLlm projection (test/standards/owasp-donkai/helpers.js).
  'tool-observation-proxy': {
  // MERGED 2026-12-01: this key appeared TWICE in AWARE_COMPONENT_MAPPINGS -- once in the
  // Phase 3.x block and once in the MCP block -- and in JavaScript the SECOND
  // literal silently DISCARDS the first.  The second block's own comment
  // recorded the fact ("The earlier 'tool-observation-proxy' row ... is
  // overridden by this one in JS") and the file lived with six DEAD crosswalk
  // rows as a result: CSA_AI_CM (AIS-14, LOG-05, MDS-09, SEF-06), NIST_AI_RMF
  // (DE.CM, DE.AE, RS.MI), ISO_27001 (A.12.4), DORA (Art.26, Art.27),
  // OWASP_LLM_TOP_10 (LLM07, LLM09) and OWASP_AST10 (AST09).  Merged, so every
  // row is live.  Found while verifying the AIS-14 binding: the patch reported
  // "applied" and reading the MODULE back reported AIS-14 UNBOUND -- the
  // duplicate key was shadowing the binding that had just been added.
    // AIS-14 'AI Cache Protection' -- the cache is a downstream artefact of
    // observed tool calls; the proxy is where content provenance is
    // recorded, which is what makes a poisoned cache entry traceable.
    'CSA_AI_CM': ['AIS-14', 'LOG-05', 'MDS-09', 'SEF-06'],
    'NIST_AI_RMF': ['DE.CM', 'DE.AE', 'RS.MI'],
    'ISO_27001': ['A.12.4'],
    'DORA': ['Art.26', 'Art.27'],
    // ADR-050 §5 GAP-4 + GAP-6 — closes LLM07 + LLM09 coverage.
    'OWASP_LLM_TOP_10': ['LLM07', 'LLM09'],
    // ADR-043: observation participation in the audit-chain governance surface.
    'OWASP_AST10': ['AST09'],
    // ADR-055 §D5 / research §4: tool-observation-proxy records data flows
    // (input/output classification) and concerns — A.3.3 (concerns reporting),
    // A.4.3 (data resources — observation events are the access record), and
    // A.6.2.6 (operation & monitoring).
    // ADR-055 §D5 / research §4: tool-observation-proxy is the canonical
    // observation surface for A.3.3 (concerns reporting), A.4.3 (data
    // resources — observation events are the access record), and A.6.2.6
    // (operation & monitoring). The earlier 'tool-observation-proxy' row
    // (line 424, added in the Phase 3.x block) is overridden by this one
    // in JS, so the ISO_42001 mapping lives here.
    'ISO_42001': ['A.3.3', 'A.4.3', 'A.6.2.6'],
    'OWASP_MCP_TOP_10': ['MCP03', 'MCP06', 'MCP08', 'MCP10'],
    // ADR-089 §D3: tool-observation-proxy is the reconstructability surface —
    // FCA-AG-P08 (monitoring / traceability).
    // FCA-AG-P04 (disclosures in the journey), FCA-AG-P06 (protecting
    // information) and FCA-AG-PX03 (not acting in line with customer
    // instructions) were mapped here in the earlier draft; all three are gaps
    // (ADR-089 §D9.3) — the observation carries no disclosure classification,
    // no information-protection signal and no customer instruction to compare
    // against.
    'FCA_AI_AGENTS': ['FCA-AG-P08'],
    'BOE_PRA_FCA_AI_CYBER': ['4.4', '7.5']
  },

  // Phase 3.2: Compliance Mapping — cross-framework mapping + posture reporting.,

  'compliance-mapping': {
    'CSA_AI_CM': ['GRC-04', 'A&A-05'],
    'NIST_AI_RMF': ['GV.PO', 'GV.RM'],
    'ISO_27001': ['A.12.4'],
    'DORA': ['Art.12', 'Art.26'],
    'OWASP_LLM_TOP_10': ['LLM09'],
    // ADR-043: compliance-mapping emits the AST09 (no governance) audit
    // surface — the OWASP "execution-receipt" vector that AST09 calls for.
    'OWASP_AST10': ['AST09'],
    // ADR-051 §2.2: compliance-mapping surfaces MCP08 (audit/telemetry —
    // the compliance-report output is part of the audit evidence chain)
    // and MCP09 (shadow MCP — the report answers "which MCP servers
    // are we compliant against?").
    'OWASP_MCP_TOP_10': ['MCP08', 'MCP09'],
    // ADR-055 §D5 / research §4: compliance-mapping is the broadest ISO 42001
    // surface — emits the formal reports referenced by A.2.2 / A.2.3 (AI
    // policy + alignment), A.6.1.2 (responsible development objectives),
    // A.6.2.3 (design documentation), A.6.2.7 (technical documentation),
    // A.6.2.8 (event logs — compliance reports are part of the audit chain
    // that IS the A.6.2.8 evidence), A.7.5 (data provenance), A.8.2
    // (system documentation), A.8.3 (external reporting), A.8.5 (interested-
    // party information), A.9.3 (responsible-use objectives), and A.10.4
    // (customer-facing commitments).
    'ISO_42001': ['A.2.2', 'A.2.3', 'A.2.4', 'A.6.1.2', 'A.6.2.3', 'A.6.2.7', 'A.6.2.8', 'A.7.5', 'A.8.2', 'A.8.3', 'A.8.5', 'A.9.3', 'A.10.4'],
    // ADR-089 §D3: compliance-mapping is the reporting surface —
    // FCA-AG-P08 (monitoring), FCA-AG-PX07 (accountability unclear),
    // FCA-AG-F01 (understanding agent interaction), FCA-AG-F06 (escalation).
    // FCA-AG-P01 (authorisation boundary), FCA-AG-P03 (financial promotion)
    // and FCA-AG-F05 (consumer support) were mapped here in the earlier
    // draft; all three are gaps (ADR-089 §D9.3) — the report generator writes
    // no decision-chain record.
    'FCA_AI_AGENTS': ['FCA-AG-P08', 'FCA-AG-PX07', 'FCA-AG-F01', 'FCA-AG-F06'],
    'BOE_PRA_FCA_AI_CYBER': ['2.3', '4.2', '8.2', '8.5', '10.4', '10.5', '11.1']
  },

  // ADR-051 §2.2 — AWARE components not yet in the framework-mapper
  // component list. These four exist as real source files in src/policies/
  // but were not previously enumerated as AWARE components. ADR-051 §2.2
  // requires OWASP_MCP_TOP_10 mappings for them; other frameworks'
  // mappings will land in subsequent cards (cross-walk effort is not
  // this card's scope).

  // Per-call tool observation: every tool call AWARE sees passes through
  // src/policies/tool-observation-proxy.js, regardless of whether the
  // call originated from an MCP-derived tool call. ADR-051 §2.2 maps
  // this to MCP03 (schema/description poisoning observation),
  // MCP06 (intent-flow subversion, MCP resources/read content),
  // MCP08 (audit/telemetry surface), MCP10 (cross-session context).

  'permission-model': {
    'OWASP_MCP_TOP_10': ['MCP02', 'MCP07'],
    // No 'ISO_42001' key — research §4 does not enumerate a per-component
    // permission-model mapping. Per-call RBAC is captured under
    // tool-access-control's A.9.2 (responsible-use processes) mapping;
    // adding a duplicate row here would inflate the crosswalk without
    // adding evidence. Cross-checked against ADR-055 §D5 (which also does
    // not enumerate permission-model).
    // ADR-089 §D3: permission-model is the per-call RBAC gate — FCA-AG-P02
    // (consumer control), FCA-AG-P09 (payment journey), FCA-AG-PX05 (active
    // approval not considered), FCA-AG-F02 (mandate) and FCA-AG-F03
    // (permitted actions).
    'FCA_AI_AGENTS': ['FCA-AG-P02', 'FCA-AG-P09', 'FCA-AG-PX05', 'FCA-AG-F02', 'FCA-AG-F03'],
    'BOE_PRA_FCA_AI_CYBER': ['6.6']
  },

  // Tool-level shadow detection: src/policies/shadow-detector.js flags
  // unregistered tool calls after 3 in a 5-min window. ADR-051 §2.2
  // maps this to MCP09 (Shadow MCP Servers) — the tool-level surface
  // is a partial mitigation; protocol-level MCP-server-instance
  // allowlist is a follow-up (deferred).
  'shadow-detector': {
    'OWASP_MCP_TOP_10': ['MCP09']
    // No 'ISO_42001' key — research §4 does not enumerate a shadow-detector
    // mapping. Tool-level shadow detection is a partial mitigation for
    // MCP09 (shadow MCP servers); it does not surface as a distinct ISO
    // 42001 control per ADR-055 §D5.
  },

  // Tool-output credential classifier:
  // src/policies/credential-classifier.js scans every tool-output
  // payload for known credential patterns (APTS-MR-019). ADR-051 §2.2
  // maps this to MCP01 (Token Mismanagement & Secret Exposure) — the
  // tool-output layer is the only MCP01 surface wired today; env-var /
  // MCP-config / prompt-template secret coverage requires the new MCP
  // adapter and is deferred.
  'credential-classifier': {
    'OWASP_MCP_TOP_10': ['MCP01'],
    // ADR-055 §D5 / research §4: credential-classifier covers A.7.4
    // (data quality for sensitive content — only the secret/PII quality
    // dimension is wired today).
    'ISO_42001': ['A.7.4'],
    'BOE_PRA_FCA_AI_CYBER': ['4.4', '7.5']
  }
};

/**
 * What the load-time non-binding guard actually scanned. Exposed so a
 * test can assert the guard is NON-VACUOUS (scanned > 0 fields)
 * rather than merely present.
 */
const NON_BINDING_GUARD_REPORT = assertNonBindingFrameworks(FRAMEWORKS);

/**
 * Framework Mapper class
 */
class FrameworkMapper {
  constructor() {
    this.frameworks = FRAMEWORKS;
    this.mappings = AWARE_COMPONENT_MAPPINGS;

    // ADR-089 R-D1.2: the scope note is LOAD-BEARING — "the framework
    // entry carries `binding: 'advisory'` AND a `scopeNote` that
    // reproduces the D2 §1 status sentence".
    //
    // MEASURED DEFECT (reviewer major finding M3, t_045878ac):
    // `assertScopeNoteIsDisclaimer` existed, was exported, and was
    // called from NOTHING. "The scope note is a disclaimer" was a
    // documentary claim, not a structural one — exactly the word the
    // ADR uses for what it does not accept.
    //
    // The assertion is made HERE, at LOAD: an edited scope note fails
    // loudly when the mapper is built, before any surface can serve
    // it. It runs over every ADVISORY framework: a Tier A/B framework's
    // scope note is a scope statement, not a disclaimer, and must not
    // be judged by this rule.
    this.assertAdvisoryScopeNotes();
  }

  /**
   * Assert every advisory framework's DISCLAIMER reads as a disclaimer.
   *
   * The disclaimer is the REGULATOR'S OWN words and it lives on
   * `sourceCaveat` (t_46868563 field-name decision; ADR-089 §D5). The
   * scope note is a coverage statement and is judged by the coverage
   * rule instead — see `assertAdvisoryScopeNoteIsCoverage`.
   *
   * @throws {AdvisoryGateError}
   */
  assertAdvisoryScopeNotes() {
    for (const framework of Object.values(this.frameworks)) {
      if (!isAdvisoryFramework(framework)) continue;

      // The regulator's disclaimer must be present and must read as one.
      assertFrameworkDisclaimer(framework, framework.id);

      // The coverage statement must not assert a requirement.
      assertAdvisoryScopeNoteIsCoverage(framework, framework.id);
    }
  }

  /**
   * Get all frameworks
   * @returns {Object}
   */
  getFrameworks() {
    return { ...this.frameworks };
  }

  /**
   * Get framework by ID
   * @param {string} frameworkId
   * @returns {Object|null}
   */
  getFramework(frameworkId) {
    return this.frameworks[frameworkId] || null;
  }

  /**
   * Did the FCA_AI_AGENTS catalogue module fail to load?
   *
   * MEASURED DEFECT (t_4989fe9d, 2026-12-06): `fcaAiAgentsCatalogLoadError`
   * was assigned and then never read, so a catalogue that FAILED TO LOAD
   * was indistinguishable from a catalogue with zero coverage. The
   * report rendered `coverageBreakdown: {mapped:0,partial:0,gap:0,total:0}`
   * with the standing caveat and no signal that the module had failed —
   * a silent zero, which reads as "no coverage" rather than "the
   * catalogue is missing".
   *
   * The tolerant `require` is CORRECT (ADR-089 sequences the guard before
   * the catalogue); the variable just needed a surface. This is that
   * surface.
   *
   * @returns {{loaded: boolean, error: string|null, controlCount: number}}
   */
  getAdvisoryCatalogueStatus() {
    return {
      loaded: fcaAiAgentsCatalogLoadError === null,
      error: fcaAiAgentsCatalogLoadError,
      controlCount: Object.keys(FCA_AI_AGENTS_CONTROLS).length
    };
  }

  /**
   * Get all component mappings
   * @returns {Object}
   */
  getAllMappings() {
    return { ...this.mappings };
  }

  /**
   * Get mapping for a specific component
   * @param {string} componentId
   * @returns {Object|null}
   */
  getComponentMapping(componentId) {
    return this.mappings[componentId] || null;
  }

  /**
   * Get all controls for a specific framework
   * @param {string} frameworkId
   * @returns {Array}
   */
  getFrameworkControls(frameworkId) {
    const framework = this.frameworks[frameworkId];
    if (!framework) return [];

    const controls = [];

    // CSA AICM v1: iterate the real control universe from aicm-v1-catalog.js.
    // Each control ID is a domain-prefixed code (e.g. 'IAM-01', 'MDS-08', 'DSP-17').
    if (frameworkId === 'CSA_AI_CM') {
      for (const [domId, domainCtrls] of Object.entries(framework.controls || {})) {
        for (const [ctrlId, ctrl] of Object.entries(domainCtrls)) {
          controls.push({
            id: ctrlId,
            category: domId,
            categoryName: domId,
            name: ctrl.name,
            description: ctrl.description,
          });
        }
      }
    }

    // ISO 27001 has Annex A categories
    if (frameworkId === 'ISO_27001') {
      for (const [catId, cat] of Object.entries(framework.categories || {})) {
        controls.push({
          id: `${catId}`,
          category: catId,
          categoryName: cat.name,
          description: cat.description
        });
      }
    }

    // OWASP LLM Top 10 has flat LLM01-LLM10 controls
    if (frameworkId === 'OWASP_LLM_TOP_10') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          description: ctrl.description
        });
      }
    }

    // OWASP AST10 has flat AST01-AST10 controls (same shape as LLM Top 10).
    // Per ADR-043 — the framework entry here is the structural surface;
    // the per-rule annotations live in src/compliance/ast10-mapper.js.
    if (frameworkId === 'OWASP_AST10') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          severity: ctrl.severity || null,
          description: ctrl.description
        });
      }
    }

    // OWASP MCP Top 10 has flat MCP01-MCP10 controls (same shape as AST10
    // and LLM Top 10). Per ADR-051 — the framework entry here is the
    // structural surface; per-rule annotations will live in
    // src/compliance/mcp-top10-classifier.js (separate kanban card).
    if (frameworkId === 'OWASP_MCP_TOP_10') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          severity: ctrl.severity || null,
          description: ctrl.description
        });
      }
    }

    // ISO/IEC 42001:2023 — flat A.X.Y controls with per-entry awareness.
    // Per ADR-055 §D3 the entry shape is { name, description, awareness,
    // awareComponents, crosswalkConfidence, ismsRef, clause }. We expose
    // awareness + awareComponents + crosswalkConfidence so the compliance
    // report can render the 13/19/6 breakdown and operators can drill
    // from a control back to AWARE components.
    if (frameworkId === 'ISO_42001') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          description: ctrl.description,
          awareness: ctrl.awareness || null,
          awareComponents: ctrl.awareComponents || [],
          crosswalkConfidence: ctrl.crosswalkConfidence || null,
          ismsRef: ctrl.ismsRef || null,
          clause: ctrl.clause || null
        });
      }
    }

    // ADR-089 §D8: FCA_AI_AGENTS exposes the catalogue's controls with
    // their `polarity` and `awareness` (three-class: mapped | partial |
    // gap). The list is empty until the catalogue card lands — the guard
    // card deliberately does not invent controls.
    //
    // MEASURED DEFECT (t_4989fe9d, 2026-12-06): this branch exposed the
    // theme name as `categoryName` only. Every other framework branch
    // does the same, but for the OTHER frameworks `name` is a decorative
    // duplicate of `categoryName`; here it is LOAD-BEARING. The Tier D
    // renderer reads `control.name`, and the R-D1.1 AMENDED catalogue
    // scan names the `name` field as one of the three fields that must
    // be free of binding language. With `name` absent, the renderer's
    // `assertNoBindingLanguage(control.name, ...)` was called with
    // `undefined` and skipped — the name scan was VACUOUS on the exact
    // surface the operator sees.
    if (frameworkId === 'FCA_AI_AGENTS') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          // `name` is LOAD-BEARING, not a decorative duplicate of
          // `categoryName` (reviewer major finding M2, t_045878ac): the
          // Tier D renderer reads `control.name`, and the R-D1.1 AMENDED
          // catalogue scan names `name` as one of the three fields that
          // must be free of binding language. Without it the name scan
          // was VACUOUS on the exact surface the operator sees.
          name: ctrl.name,
          categoryName: ctrl.name,
          description: ctrl.description,
          polarity: ctrl.polarity || null,
          awareness: ctrl.awareness || null,
          awareComponents: ctrl.awareComponents || [],
          crosswalkConfidence: ctrl.crosswalkConfidence || null,
          relatedObligations: ctrl.relatedObligations || [],
          regulatoryContext: ctrl.regulatoryContext || null,
          reference: ctrl.reference || null,
          sourceStatus: ctrl.sourceStatus || null,
          regulatorText: ctrl.regulatorText === undefined ? null : ctrl.regulatorText,
          sourceVerifiedAt: ctrl.sourceVerifiedAt || null,
          // Tier D: the framework's advisory binding travels WITH the
          // control so a single-control view can never render it as binding.
          binding: framework.binding || null,
          // ADR-089 §D5: the framework-level sourceCaveat travels with the
          // output — a reader who opens a SINGLE control sees the
          // regulator's disclaimer in the same object, not one screen away.
          sourceCaveat: framework.sourceCaveat || null,
          // The coverage-scope statement travels too, so a single-control
          // view carries BOTH: what AWARE covers, and that it is advisory.
          scopeNote: framework.scopeNote || null,
          controlIdProvenance: framework.controlIdProvenance || null,
          provenance: 'AWARE-minted'
        });
      }
    }

    // DORA uses Art.NN prefixed controls (matches mapping format)
    if (frameworkId === 'DORA') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          description: ctrl.description
        });
      }
    }

    // NIST AI RMF controls (CSF subcategory format) — see note in FRAMEWORKS
    if (frameworkId === 'NIST_AI_RMF') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          categoryName: ctrl.name,
          description: ctrl.description
        });
      }
    }

    if (frameworkId === 'BOE_PRA_FCA_AI_CYBER') {
      for (const [ctrlId, ctrl] of Object.entries(framework.controls || {})) {
        controls.push({
          id: ctrlId,
          category: ctrlId,
          name: ctrl.name,
          categoryName: ctrl.name,
          description: ctrl.description,
          polarity: ctrl.polarity || null,
          awareness: ctrl.awareness || null,
          awareComponents: ctrl.awareComponents || [],
          crosswalkConfidence: ctrl.crosswalkConfidence || null,
          paragraph: ctrl.paragraph || null,
          paragraphTheme: ctrl.paragraphTheme || null,
          regulatorText: ctrl.regulatorText || null,
          sourceStatus: ctrl.sourceStatus || null,
          sourceUrl: ctrl.sourceUrl || null,
          sourceVerifiedAt: ctrl.sourceVerifiedAt || null
        });
      }
    }

    return controls;
  }

  /**
   * Map component to all its compliance controls
   * @param {string} componentId
   * @returns {Array}
   */
  mapComponent(componentId) {
    const mapping = this.mappings[componentId];
    if (!mapping) return [];

    const results = [];

    for (const [frameworkId, controlIds] of Object.entries(mapping)) {
      const framework = this.frameworks[frameworkId];
      if (!framework) continue;

      for (const controlId of controlIds) {
        results.push({
          componentId,
          frameworkId,
          frameworkName: framework.name,
          controlId
        });
      }
    }

    return results;
  }

  /**
   * Generate compliance matrix for all components
   * @returns {Object}
   */
  generateComplianceMatrix() {
    const matrix = {};

    for (const [componentId, mapping] of Object.entries(this.mappings)) {
      matrix[componentId] = {};

      for (const [frameworkId, controlIds] of Object.entries(mapping)) {
        const framework = this.frameworks[frameworkId];
        if (!framework) continue;

        // ADR-089 §D1 / R-D1.2: an advisory (Tier D) framework may not
        // carry a Tier A/B status. MEASURED DEFECT (t_4989fe9d,
        // 2026-12-06): this matrix stamped `status: 'IMPLEMENTED'` on
        // EVERY framework's controls, including an advisory one. A
        // matrix row reading "FCA-AG-F02 — IMPLEMENTED" is exactly the
        // regulatory misstatement the guard exists to prevent, and it
        // was on a route the guard did not cover
        // (GET /api/compliance/matrix).
        //
        // An advisory framework's matrix row carries the advisory
        // vocabulary instead: the AWARE-side coverage class and the
        // standing caveat, never a compliance status.
        //
        // REACHABILITY (reviewer minor finding m3, t_045878ac): no
        // AWARE component maps to FCA_AI_AGENTS yet, so
        // `generateComplianceMatrix()` never enters this branch on the
        // live mapping today, and the matrix defect has no live path.
        // The branch is still correct and still needed — the route
        // (GET /api/compliance/matrix) IS reachable, and the mapping
        // that makes the row appear is the mapper card's deliverable.
        // The test for this branch INJECTS an advisory mapping so it is
        // genuinely exercised rather than asserted on an empty set.
        //
        // MEASURED DEFECT (reviewer major finding M2, t_045878ac): this
        // was a BRANCH with nothing behind it. The comment in
        // src/compliance/advisory-gate.js claimed "a structural
        // backstop at every point that stamps a Tier A/B status", and
        // that claim was FALSE here: the matrix stamped
        // `status: 'IMPLEMENTED'` with no refusal behind it. The
        // backstop is now at the point that stamps the Tier A/B status,
        // so removing this branch makes the stamp THROW rather than
        // silently render "FCA-AG-F02 — IMPLEMENTED".
        if (isAdvisoryFramework(framework)) {
          matrix[componentId][frameworkId] = {
            frameworkName: framework.name,
            advisory: true,
            binding: 'advisory',
            advisoryTerm: ADVISORY_STATUS_TERM,
            provenance: AWARE_MINTED_PROVENANCE,
            caveat: ADVISORY_CAVEAT,
            controls: controlIds.map(id => ({
              id,
              advisoryTerm: ADVISORY_STATUS_TERM,
              provenance: AWARE_MINTED_PROVENANCE
            }))
          };
          continue;
        }

        matrix[componentId][frameworkId] =
          this.stampTierABMatrixRow(framework, controlIds);
      }
    }

    return matrix;
  }

  /**
   * Stamp the TIER A/B compliance-matrix row for a framework.
   *
   * This is the Tier A/B STAMP, and it is a SEPARATE, NAMED method so
   * that the backstop inside it can be tested directly. (reviewer major
   * finding M2, t_045878ac: the backstop used to sit inline in
   * `generateComplianceMatrix`, so no test could distinguish "the
   * advisory branch was removed" from "the backstop was removed" — the
   * assertion pinned neither.)
   *
   * `assertTierABAllowed` is the FIRST line: this method stamps
   * `status: 'IMPLEMENTED'`, so an advisory framework is refused here
   * rather than rendered as an implemented regulatory control.
   *
   * @param {Object} framework
   * @param {Array<string>} controlIds
   * @returns {Object}
   */
  stampTierABMatrixRow(framework, controlIds) {
    // The structural refusal, at the point that stamps a Tier A/B
    // `status` onto this framework's controls.
    assertTierABAllowed(framework, 'stampTierABMatrixRow');

    return {
      frameworkName: framework.name,
      controls: controlIds.map(id => ({
        id,
        status: 'IMPLEMENTED' // Default status
      }))
    };
  }

  /**
   * Check if a component covers a specific control
   * @param {string} componentId
   * @param {string} frameworkId
   * @param {string} controlId
   * @returns {boolean}
   */
  componentCoversControl(componentId, frameworkId, controlId) {
    const mapping = this.mappings[componentId];
    if (!mapping) return false;

    const frameworkControls = mapping[frameworkId];
    if (!frameworkControls) return false;

    return frameworkControls.includes(controlId);
  }
}

// Singleton instance
let instance = null;

/**
 * Get or create FrameworkMapper singleton
 * @returns {FrameworkMapper}
 */
function getFrameworkMapper() {
  if (!instance) {
    instance = new FrameworkMapper();
  }
  return instance;
}

module.exports = {
  FrameworkMapper,
  getFrameworkMapper,
  FRAMEWORKS,
  AWARE_COMPONENT_MAPPINGS,
  NON_BINDING_GUARD_REPORT
};
