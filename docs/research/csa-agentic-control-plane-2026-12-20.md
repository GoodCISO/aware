# CSA "Agentic Control Plane" (ACP) — authoritative definition, and what it means for AWARE

**Source (read verbatim, primary):** Cloud Security Alliance, *Securing the Agentic Control Plane: Definition, Goals, Capabilities, and Vision*, **Released 12/07/2026** (i.e. 7 December 2026), CSAI Foundation.
Artifact page: <https://cloudsecurityalliance.org/artifacts/securing-the-agentic-control-plane>
Companion artifact: <https://cloudsecurityalliance.org/artifacts/ai-agents-architecture-and-control-plane> (Part 2 of the AI Agents series).
Related CSA blog: <https://cloudsecurityalliance.org/blog/2026/04/29/securing-the-agentic-control-plane-key-progress-at-the-csai-foundation> and <https://cloudsecurityalliance.org/blog/2026/03/20/2026-securing-the-agentic-control-plane>.
Secondary coverage (used only to corroborate the date, not for content): Virtualization Review, 9 Dec 2026, "CSA Defines the Control Plane for Securing AI Agents".

**Status of this document:** research record + mapping proposal. Nothing here is a CSA certification claim, and nothing here is merged into AWARE's runtime. The catalogue/mapper change is scoped in a separate card.

**How to read the citations below.** Every objective and function name is quoted **verbatim** from the CSA artifact page as fetched on 2026-12-20. Descriptions are quoted and truncated for length; the ellipsis marks my truncation, not CSA's. Where I map AWARE onto the ACP, that mapping is **mine**, not CSA's — CSA does not certify AWARE, and AWARE does not yet implement the ACP.

---

## 1. The formal definition (normative for the CSA series)

> "The Agentic Control Plane (ACP) is the governance and management plane through which the Agent Owner—with the support of Agent Providers and other supply chain participants—designs, builds, deploys, orchestrates, monitors, and governs the layers of the AI Agent Reference Architecture across all three Operational Domains."
>
> "This definition is normative for the series. Part 2 §3.0 applies it architecturally; Parts 1 to 6 cite it, and where any paper paraphrases it this wording governs."

> "The ACP encompasses the orchestration, identity, authorization, monitoring, and governance infrastructure through which autonomous AI agents are deployed, managed, and held accountable. It must be designed with explicit fail-safe postures and graceful degradation protocols, ensuring that agents safely pause, terminate, or revert to cached, highly restrictive local policies if connectivity to the [control plane is lost]."

Two design principles govern every objective and function:

- **Principle 1 — Recoverability conditions approval, not permission.** Every operation carries a recovery record at policy time, labelled one of four: read-only, reversible, externally reversible, irreversible. The label cannot be reassigned by the agent; the runtime verifies recovery prerequisites and **narrows, never widens**, when they fail. Permission is established independently of approval: prohibition or unknown permission blocks execution, and human approval cures neither. For a delegation chain, the ACP computes the chain's **reachable authority** — the union of operations its known participants are authorized to execute, never asserted by an agent.
- **Principle 2 — AI never has final authority for consequential action.** Semantic evaluation, AI-assisted monitoring and governance agents inform decisions; deterministic gates and human escalation **outside the model path** make them. "Silence is never consent": every human approval records who approved what, under which policy version, for how long, and what happens on timeout.

**Primary goal:** "Maintain Agent Owner Authority" — ensure the Agent Owner retains meaningful, enforceable authority over all agent actions at all times, across all deployment models, and through all delegation chains.

### What the ACP is, and what it is not

The ACP manifests through four surfaces: **policy surfaces** (where policies are defined, stored, versioned, distributed — policy-as-code repos, config management, distribution mechanisms), **enforcement points** (runtime mechanisms that evaluate agent actions and make authorization decisions — identity providers, permission engines, safety guardrails, tool access gateways, delegation chain validators), **observation surfaces** (behavioral telemetry collectors, drift detectors, anomaly detection, audit trail aggregators), and **decision surfaces** (human escalation interfaces, automated response mechanisms, agent lifecycle management tools, trust metric dashboards).

CSA is explicit about four non-properties, and each one is a positioning constraint for AWARE:

| "The ACP is not…" | Consequence for AWARE |
|---|---|
| a particular product — "completeness is determined for the deployment through the functions, coverage and evidence actually provided (§8.4)" | AWARE can be an ACP implementation; it cannot claim to *be* the ACP. Coverage must be demonstrable per deployment. |
| a single layer — most closely Domain 3 (Layers 7–10), but "its enforcement reach extends into every layer" | A Domain-3-only product cannot satisfy the ACP. AWARE's engine and ACS interceptor both act below Domain 3, which is correct. |
| optional — "Any organization deploying AI agents has an ACP—it may simply be implicit, fragmented, and inadequate" | This is the strongest market argument AWARE can make: the question is not *whether* but whether it is "intentionally designed, consistently enforced, and continuously monitored, or … emerges by accident from disconnected tools and ad hoc processes." |
| the agent itself — "An agent that governs itself is an agent without external oversight—a condition that violates the principle of non-delegable accountability" | AWARE must remain an external enforcement point. An agent that self-governs cannot claim ACP conformance. |

---

## 2. The six strategic objectives (verbatim)

| # | Objective | Verbatim first sentence | What it operationalizes |
|---|---|---|---|
| 1 | **Continuous Identity Assurance** | "Every agent, sub-agent, and agent interaction must be uniquely identified, authenticated, and authorized at every point in the execution lifecycle. Identity is not a one-time gate but a continuous assurance mechanism." | Reference-architecture **Layer 7** (Identity and Autonomy); the **IAM domain (18 controls in AICM v1.1)**. |
| 2 | **Runtime Behavioral Governance** | "Agent behavior must be continuously evaluated against defined policies, safety constraints, and behavioral boundaries—not only at deployment time but at the moment of each action. Static pre-deployment testing is necessary but insufficient for non-deterministic systems." | **Layers 8** (Safety and Security) and **10** (Governance); AICM **TVM-13** (Guardrails), **AIS-09/10** (I/O Validation), **GRC-15** (Human Supervision). |
| 3 | **Full-Stack Observability** | "The ACP must provide visibility into agent behavior across all ten layers—not just that an action was taken, but the task, context, proposed operation, authority and policy evaluated, approvals and observed outcome that allow the decision and execution path to be reconstructed." | **Layer 9** (Evaluation…). |
| 4 | **Supply Chain Accountability** | "The ACP must enforce clear responsibility attribution across the expanded agentic supply chain (CSP, MP, OSP, AP, AIC, and Tool Providers) for every control at every layer. When something goes wrong, it must be immediately clear which party was responsible for the failed control and what remediation is required." | Agent **3SRM** default allocation (Part 3 §4.2, §4.4); the **STA domain (16 controls)** of the AICM. |
| 5 | **Delegation Chain Integrity** | "For multi-agent systems, the ACP must ensure that delegation chains maintain security properties at every hop: delegated rights remain within the authority the delegator is permitted to pass on, with further reduction where the recorded policy requires, and the reachable authority of the chain is computed and bounded (Principle 1), no agent delegates rights it does not hold…". | Principle 1; Part 3 §5.2. |
| 6 | **Adaptive Governance** | "The ACP must evolve with the systems it governs. As agents learn, adapt, and encounter novel situations, governance policies must be updated, refined, and extended. The ACP is not a static configuration but a living governance system that improves through operational experience." | An identify–classify–control–monitor–assure cycle (Part 2 §3.3; Part 1 assessment record). |

Each objective carries a **"Measurable outcomes"** clause. That is the part AWARE can satisfy concretely: measurable outcomes are a testable contract, and AWARE already emits evidence records.

## 3. The eight core functions (verbatim)

| # | Function | Verbatim "What it does" |
|---|---|---|
| 1 | **Agent Lifecycle Management** | "Governs the complete agent lifecycle from creation through deployment, runtime operation, sub-agent spawning, and decommissioning. Maintains an authoritative inventory of all agents in the environment with their capabilities, permissions, data access, risk profiles, and ownership." |
| 2 | **Identity and Credential Management** | "Provisions, manages, and governs non-human identities for all agents and sub-agents. Implements authentication, authorization, credential lifecycle, and delegation chain integrity." |
| 3 | **Policy Definition and Enforcement** | "Translates organizational governance requirements into machine-readable policies and enforces them at runtime through distributed policy evaluation points." |
| 4 | **Safety and Security Enforcement** | "Implements and coordinates runtime safety and security controls across all operational layers, ensuring that agents operate within defined behavioral boundaries and that adversarial inputs are detected and neutralized." |
| 5 | **Monitoring and Observability** | "Records, continuously and across all operational layers, the task, relevant context, proposed operations, authorization decisions, execution and observed outcomes of agent behavior. This evidence supports reconstruction of the decision and execution path, assessment of policy compliance and detection of behavioral drift; it does not necessarily establish the model's causal reason for selecting an operation." |
| 6 | **Orchestration Governance** | "Governs how agents coordinate with each other, delegate tasks to sub-agents, and invoke tools—ensuring that multi-agent workflows maintain security properties and that orchestration decisions are authorized and auditable." |
| 7 | **Compliance and Audit** | "Maps agent operations to regulatory and organizational compliance requirements, automates compliance checking, collects evidence, and generates audit reports." |
| 8 | **Human Oversight and Escalation** | "Implements the mechanisms through which humans maintain oversight of agent operations, receive escalations when agents encounter situations exceeding their authority, and exercise kill-switch authority when necessary." |

Three distinctions CSA draws that matter to AWARE's design:

- **Safety is not security.** "An operation may satisfy every security requirement placed on it—authenticated, encrypted, authorized—and still cause unacceptable harm through misaligned behavior, hallucinated output…". AWARE's advisory guard already encodes this separation for the FCA (a Tier D advisory framework must never render as a regulatory requirement).
- **Monitoring is not causal explanation.** "it does not necessarily establish the model's causal reason for selecting an operation". AWARE's InterceptionRecord language should not claim to explain why the model chose an operation.
- **Human oversight must be designed to be effective, not merely present** — which is exactly what AWARE's `on_approval` stop semantics and kill-switch are for.

## 4. Where the ACP sits in the CSA series

The ACP is **Part 0/foundation of a seven-part CSAI Foundation "AI Agents" series**, and it is the hub:

- **Part 1** — *AI Agents: Definition, Capabilities and Taxonomy of Foundation-Model Agents* (v1.0). Membership rule with functional/architectural/governance views, the **fourteen-capability inventory (C1–C14)**, seven characterization facets, the assessment record (Table 10) with operation cases, permission states, human-release obligations **P / C / S**, recovery records, and derived autonomy level **L0–L5**.
- **Part 2** — *AI Agents: Architecture and Control Plane* (v1.0). The **ten-layer reference architecture** in three operational domains; the agentic control loop **PERCEIVE → REMEMBER → THINK → AUTHENTICATE AND AUTHORIZE → ACT → REFLECT**; the integrated security controls matrix. The ACP is the operational realization of **Domain 3 (Agency, Governance, and Accountability)** with enforcement reach into Domains 1 and 2.
- **Part 3** — *AI Agents: Shared Security and Safety Responsibility Model* (Agent 3SRM, v1.0). Keeps the AICM's five supply-chain roles, adds a **Tool Provider** designation, maps the Agent Delivery Model (five as-a-Service layers plus the tools the agent consumes) to the ten layers with a default responsibility allocation, and establishes delegation-chain accountability. The **Agent Owner** is defined in Part 1 §2.3.
- **Part 4** — *MAESTRO v2.0: Enterprise Threat Modeling Framework for Agentic AI* (v2.0). The threat model the ACP defends against. "MAESTRO's Trust Control Plane is MAESTRO's term for the ACP's enforcement construct, not a separate construct."
- **Part 5** — *Operationalizing the ACP: Integrating the AARM Specification* (v1.0).
- **Part 6** — *Operationalizing the ACP: Integrating the Agentic Trust Framework* (v1.0). The operating model deciding "how much autonomy a given agent is granted and how that autonomy is earned, promoted and demoted", governing the **L0–L5** autonomy levels.
- Related: **AI Controls Matrix (AICM) v1.1** (22 June 2026, **18 domains, 247 control objectives**), **AI-CAIQ v1.1.0**, **CCM v4.1**, **AI Security Maturity Model (AISMM)**.

The four CSA reading surfaces:

> "Read together: this paper defines what the Agent Owner must be able to do; Part 6 decides how much a given agent may do; Part 5 decides whether this action may take effect now and provides evidence of the decision, the release and the observed outcome; Part 4 states what can go wrong at each layer."

The ACP also organizes itself by **three operational domains** (Domain 1: Infrastructure, Intelligence & Knowledge; Domain 2: Environment and Execution; Domain 3: Agency, Governance, and Accountability), **three deployment models** (self-operated stack; agent on a managed platform; agent consumed as a service), and includes a **capability dependency ordering** and a section on **securing the ACP itself**.

---

## 5. Mapping AWARE onto the ACP — my proposal, not CSA's

### 5.1 The overlap is unusually direct

AWARE already carries a **CSA AICM v1.1** catalogue (`src/compliance/aicm-v1-catalog.js`, 282 lines) with **169 distinct AICM control ids** (AIS-*, TVM-*, GRC-*, BCR-*, IAM-*, STA-* and others). The ACP objectives cite **AICM controls by id** — TVM-13, AIS-09/10, GRC-15, the IAM domain, the STA domain — so the vocabulary is already shared, not merely adjacent.

More importantly, the ACP's own words describe AWARE's existing shape:

| ACP concept (verbatim) | AWARE's existing surface | Status |
|---|---|---|
| "Enforcement points: … identity providers, permission engines, safety guardrails, tool access gateways, and delegation chain validators" | `src/acs/host-hooks/` — the Agent Hooks 0.8 host session, wire contract, compose, identity (jcs-sha256), record (hash chain, `verifyChain()`) | **Strong match.** AWARE is an enforcement point by CSA's definition. |
| "Observation surfaces: … behavioral telemetry collectors … and audit trail aggregators" | `src/audit/decision-logger.js`, `src/compliance/evidence-collector.js`, the §10.3 InterceptionRecord in a verifiable hash chain | **Strong match**, and stronger than typical: the chain is *verifiable*, not just recorded. |
| "Policy surfaces: … policy-as-code repositories … and policy distribution mechanisms that propagate rules to enforcement points across all layers" | `src/policies/`, `src/compliance/framework-mapper.js`, `src/compliance/aicm-v1-catalog.js` | **Match.** AWARE already is a policy surface. |
| Function 7, "Compliance and Audit: Maps agent operations to regulatory and organizational compliance requirements, automates compliance checking, collects evidence, and generates audit reports" | `src/compliance/` mappers (FCA AI-agents catalogue, AICM), `report-generator.js`, `gap-tracker.js`, `posture-calculator.js` | **Match.** This is AWARE's centre of gravity. |
| Function 8, "Human Oversight and Escalation … exercise kill-switch authority when necessary" | `src/kill-switch/`, `src/emergency/`, ACS `on_approval: stop` | **Match.** |
| Function 4, "Safety and Security Enforcement … adversarial inputs are detected and neutralized" | `src/disclosure/`, `src/policies/tool-observation-proxy.js`, the FCA advisory guard's fail-closed scan | **Match.** |
| Function 1, "Agent Lifecycle Management … authoritative inventory of all agents … with their capabilities, permissions, data access, risk profiles, and ownership" | `src/agents/`, `src/node-discovery/`, `src/election/` | **Partial** — needs verification against the ACP's inventory requirements. |
| Function 2, "Identity and Credential Management … non-human identities … delegation chain integrity" | `src/acs/host-hooks/identity.js` (jcs-sha256), Ed25519 agent identity, `src/routing/` | **Partial** — the ACS identity is an *interception* identity; credential lifecycle and delegation-chain validation are not obviously present. |
| Function 5, "Monitoring and Observability … records … the task, relevant context, proposed operations, authorization decisions, execution and observed outcomes" | the §10.3 record | **Strong match** in fields, **unproven** in coverage across all layers. |
| Function 6, "Orchestration Governance … how agents coordinate … delegate tasks to sub-agents … invoke tools" | `src/coordinator/http-server.js`, `src/election/`, ACS `pre_tool_call`/`post_tool_call` | **Partial.** |

### 5.2 The three sharpest gaps

1. **Recoverability labels (Principle 1) are absent.** CSA requires every operation to carry a recovery record at policy time, labelled read-only / reversible / externally reversible / irreversible, **not reassignable by the agent**, with the runtime verifying prerequisites and **narrowing** (never widening) on failure. AWARE's policy engine has no such label dimension as far as this review could determine. This is the single most load-bearing missing concept, and it is *implementable* — it is a four-valued field on a policy decision plus a precondition check.
2. **Reachable-authority computation for delegation chains (Objective 5).** CSA: the chain's reachable authority is "the union of operations its known participants are authorized to execute, never asserted by an agent", and "dangerous combinations" must be detected. AWARE's `src/election/` and `src/coordinator/` coordinate agents but the union-and-combine semantics is not evidenced.
3. **Autonomy levels L0–L5 and the earn/promote/demote lifecycle (Part 6).** AWARE has `posture-calculator.js` and `gap-tracker.js`, but nothing that binds an agent's granted autonomy to an *earned* level with promotion and demotion. This is the clearest "AWARE could implement this" gap and the clearest product differentiation: an ACP whose autonomy is earned and demotable.

### 5.3 What AWARE should NOT claim

- **No certification claim.** CSA's ACP is a definition, not a certification programme for this document. Nothing in this artifact supports "AWARE is CSA-compliant" or "CSA-certified". Any such wording would repeat the error §1.4 of Agent Hooks 0.8 forbids ("conformance is not a security certification").
- **Not a layer.** CSA explicitly says the ACP is not a single layer. AWARE should describe itself as an enforcement point / policy surface / observation surface *within* an ACP, or as a reference implementation of the ACP functions it evidences — and it should evidence only what it measures.
- **No "we cover the ACP" claim without a coverage matrix.** The ACP has measurable outcomes per objective. A claim needs a per-objective, per-function coverage table with evidence pointers, exactly like AWARE's existing per-control mapper.

---

## 6. Spec ambiguities and open questions for CSA (for a later, operator-gated issue)

1. The artifact page says "Unlock the full resource by signing in" — the **full PDF** is behind a login. The six objectives and eight functions were read verbatim from the public artifact page; the **"Measurable outcomes"** clauses and the function descriptions are truncated in that rendering. The full text may qualify them.
2. The ACP document is **Part 0 in practice but unnumbered** in the series: the artifact list shows Parts 1–6 plus MAESTRO as Part 4, while this artifact is presented as the series' definitional hub ("This definition is normative for the series"). Its own part number is not stated on the artifact page.
3. **"release"** is used in two senses: the paper's release date (12/07/2026) and the human-release obligation **P / C / S** from Part 1. The ACP does not define which releases are in scope for the recovery-label requirement.
4. §8.4 is referenced for how completeness is determined ("functions, coverage and evidence actually provided (§8.4)") but the artifact page does not carry a section numbered 8.4 — the visible section list ends at §7 ("Securing the ACP itself") before the Vision section. The full document's numbering is needed to resolve this.
5. The ACP names **"Tool Provider"** as a sixth supply-chain role (beyond the AICM's five: CSP, MP, OSP, AP, AIC). The practical boundary — when a tool vendor is a "Tool Provider" versus an ordinary third party — is not defined in the ACP text.

---

## 7. Recommended next steps (each needs its own card; nothing here is merged)

| # | Step | Why | Risk if skipped |
|---|---|---|---|
| 1 | Add an **ACP coverage matrix** to `docs/compliance/` — one row per objective (6) and per function (8), each with: AWARE's surface, the evidence pointer (file + symbol), and status (`evidenced` / `partial` / `absent`). No claim language, no certification wording. | Turns the ACP into a measurable gap list using AWARE's own evidence model. | AWARE's ACP story stays anecdotal. |
| 2 | Implement the **recovery label** (read-only / reversible / externally reversible / irreversible) on policy decisions, with agent-non-reassignability and runtime narrowing. | Highest-value gap; directly satisfies Principle 1; it is a small, well-specified change to the policy engine. | AWARE cannot evidence Principle 1 at all. |
| 3 | Implement **reachable-authority computation** for delegation chains, including dangerous-combination detection. | Satisfies Objective 5, which AWARE's multi-agent coordinator is closest to. | Objective 5 stays unsupported. |
| 4 | Bind **autonomy level L0–L5** to an earned/promoted/demoted lifecycle (Part 6). | Biggest differentiation vs. generic guardrails; connects `posture-calculator.js` to the ACP model. | AWARE has a posture score but not an autonomy lifecycle. |
| 5 | Reuse the ACP's **"measurable outcomes"** language in AWARE's report generator, so the evidence AWARE already emits is shaped like the ACP's own contract. | Cheap; raises the chance an auditor can read AWARE's output as ACP-relevant. | AWARE's evidence remains framework-agnostic. |
| 6 | Review AWARE's **AICM v1.1** catalogue against AICM **v1.1 (22 June 2026, 247 control objectives)** — AWARE carries 169 ids; establish whether the remaining ids are deliberately out of scope or simply missing. | A gap inside an existing CSA-mapped catalogue is more urgent than a new framework. | A silent hole inside a shipped CSA mapping. |

**One-sentence summary for the operator:** the CSA ACP is the authoritative "what a governance plane must do" definition for agentic systems, and AWARE already implements five of its eight functions in substance — but it is missing the *recoverability label*, *reachable-authority computation*, and the *earned autonomy lifecycle*, which are exactly the three parts CSA treats as load-bearing, and each of them is implementable in AWARE's existing policy engine.

---

*Research record written 2026-12-20 by the orchestrator lane. All CSA content quoted from the artifact pages as fetched on that date; all AWARE mapping is this document's own proposal. Verify against the source before any external use — and see §6 for what could not be verified from the public rendering.*
