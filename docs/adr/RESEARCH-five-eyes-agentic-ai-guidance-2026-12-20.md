# Five Eyes joint guidance "Careful adoption of agentic AI services" — AWARE mapping

**ADR-number: skipped** (this is a research record, not a numbered architecture decision; this line is the exemption the pre-commit check recognises)

**Source (read verbatim, primary):** *Careful adoption of agentic AI services*, **Joint Guidance**, co-authored by the Australian Signals Directorate's Australian Cyber Security Centre (ASD's ACSC), the US Cybersecurity and Infrastructure Security Agency (CISA) and National Security Agency (NSA), the Canadian Centre for Cyber Security (Cyber Centre), the New Zealand National Cyber Security Centre (NCSC-NZ) and the UK National Cyber Security Centre (NCSC-UK). 35 pages.

- PDF read: <https://www.ncsc.govt.nz/assets/guidance/Documents/Careful-adoption-of-agentic-AI-services.pdf> (980,561 B, 35 pages, PDF 1.6)
- Landing page read: <https://www.ncsc.govt.nz/protect-your-organisation/careful-adoption-of-agentic-ai-services-2/> — page metadata `dateModified: 2026-12-14 14:22:03`; page text: "PUBLISHED DATE: 14 December 2026 … This updated guidance, Careful Adoption of Agentic AI Services, provides practical guidance … incorporating revised insights and security lessons learned since its original release."
- Second agency domain read: <https://www.cisa.gov/resources-tools/resources/careful-adoption-agentic-ai-services> — "PUBLICATION Careful Adoption of Agentic AI Services · **Revision Date December 11, 2026**".

**Two dates, both measured, neither contradicting the other.** CISA records the *revision* as **11 December 2026**; NCSC-NZ records the *publication of the updated guidance* as **14 December 2026**. The PDF itself says: *"This publication has been updated since its initial publication in May 2026 to reflect the evolving agentic AI security landscape and lessons learned since the original release."* So: first published **May 2026**, revised **11 December 2026** (CISA's revision date), republished **14 December 2026** (NCSC-NZ's publication date). The 11 December date is the one the operator cited, and it is corroborated on CISA's domain.

**Status:** research record + mapping. Nothing here is a compliance claim, a certification claim, or an endorsement. AWARE is not certified against this guidance by anyone, and the mapping below is this document's own analysis.

---

## 1. The document's model of an agentic AI system

Figure 1 (page 5) decomposes an agentic AI system into **LLM + Harness + Tools + External Data + Memory + Planning/Reasoning**. The harness is defined, and the definition is the part that matters for AWARE:

> "The harness serves as the orchestration and control layer, enabling the model to interact with external systems while managing context, tool calls, memory, retrieval and workflow execution."

> "The harness serves as the orchestration and control layer, managing context, tool calls, memory, retrieval, permissions, approvals, credentials and logging across these components."

> "The agent harness mediates these risks by determining how the agent interacts with tools."

> "Ensure approval boundaries are enforced by the harness or surrounding infrastructure, **not by model judgement alone**."

**AWARE is a harness** by this document's own definition — an external enforcement and evidence layer over tool calls. That is the single most important line in this mapping: the Five Eyes guidance treats the harness as the security-critical component, and AWARE implements one.

## 2. Managed-service risk (the second item named)

Verbatim, from "Managed AI providers" (page 6):

> "Agentic AI systems are increasingly consumed as managed services rather than deployed and operated directly by organisations. While this can reduce operational complexity, it introduces an additional trust relationship and expands the agentic AI supply chain. Alongside the model, harness (which connects the model to software infrastructure necessary for it to function), tools and external data sources, the managed provider becomes another security-critical dependency whose failure or compromise may affect confidentiality, integrity or availability."

> "Managed service providers operate components of an agentic AI system on behalf of an organisation, and operate, including the underlying model, harness, agent memory systems, connectors and supporting infrastructure. Organisations should understand which security responsibilities are performed by the provider and which remain their own."

> "Organisations also retain the risks arising from their use of the service, including potential impacts to security, governance, regulatory and legal obligations. **These risks cannot be outsourced simply because the capability is consumed as a managed service.**"

The document's related statement on harnesses as attack surface:

> "Harnesses, tools, external data sources and memory bases each introduce potential vulnerabilities that malicious actors may exploit. … vulnerabilities in any component may affect other parts of the system through their interconnected relationships."

> "This can be compounded by agentic AI orchestration and harness complexity, where errors, misconfigurations or compromised behaviour in one layer can propagate throughout the wider agentic AI system and amplify downstream impacts."

And on visibility across the harness:

> "Organisations should maintain visibility of agent actions and the surrounding harness activity, including tool invocations, permission decisions, network requests, agent memory updates and connector behaviour."

**AWARE relevance:** AWARE is itself frequently consumed as a managed service (a hosted compliance/guard layer over someone else's agent). The guidance's sharpest point for AWARE-as-a-service is *"these risks cannot be outsourced simply because the capability is consumed as a managed service"* — the operator keeps the risk, the provider only carries part of the control. AWARE's own deployment story should therefore ship an explicit **responsibility split** (what AWARE enforces vs what the deploying organisation still owns) as a first-class artefact, not as documentation prose. AWARE's compliance mapper, decision logger and evidence collector are the surfaces that make such a split demonstrable.

## 3. The control structure (25 sections, 141 best-practice bullets)

The document organises recommendations under **Designing secure agents** (Controlled context; Oversight mechanisms; Identity management), **Developing secure agents** (Defence in depth; Comprehensive testing; Appropriate evaluation; Input management; Red teaming; Resilience), **Deploying agents securely** (Accountability; Manage third-party components; Threat modelling; Governance; Progressive deployment; Secure by default; Guardrails and constraints; Isolation), **Operating agents securely** (Monitoring and auditing; Validate outputs; Human in the loop; Performance monitoring), and **Defend against future risks** (Expand threat intelligence through collaboration; Develop robust, agent-specific evaluations; system-theoretic analysis).

Selected bullets, verbatim, that bear directly on AWARE's surfaces:

| Section | Verbatim bullet |
|---|---|
| Controlled context | "Structure prompt context using a clear instruction hierarchy…" · "Preserve provenance metadata for retrieved content, tool outputs and memory." · "Treat tool responses and agent persistent memory as untrusted unless validated." · "Require approval or integrity checks before writing to memory, rules files or long-lived…" |
| Oversight mechanisms | "Include mechanisms to facilitate human control and oversight…" · "Implement human control points throughout the agent workflow, such as live monitoring and…" · "Design systems to support both human and automated oversight…" · "Define explicit control flows to bound autonomous planning…" |
| Identity management | "Authenticate agents with fresh cryptographic proofs before every privileged call." · "Require cryptographic signing for authorised commands and instructions." · "Continuously verify identity and authorisation at runtime using a centralised policy decision…" · "Recommend short-lived, task-scoped credentials issued by the harness rather than standing…" |
| Defence in depth | "Avoid reliance on a single security mechanism by implementing multiple, overlapping layers of…" · "Use sandboxing, restricted egress and credential brokering so compromise of the model does…" |
| Comprehensive testing | "Deploy sandbox environments to test agent behaviour before production deployment." · "Conduct red teaming exercises to identify potential loopholes and unintended behaviour." · "Use capability elicitation techniques to probe for unexpected or emergent abilities…" · "Implement agent simulation tests, such as multi-agent red teaming or chaos testing." |
| Appropriate evaluation | (5 bullets) |
| Resilience | "Embed agen[t]…" — resilience bullets (4) |
| Accountability | (6 bullets) |
| Manage third-party components | "Verify all external third-party components originate from trusted sources and are up to date." · "Maintain a trusted registry of third-party components." · "Reference CISA's joint guidance *Software Bill of Materials for SI — Minimum Elements*" · "Restrict tool use to an approved allow list of tools and versions that are regularly verified as…" · "Codify separation of duties by defining roles, such as 'Orchestrator', 'Reader' and 'Actuator'" · "Implement consensus controls for actions based on risk; use multi agent approval for moderate…" · "Prohibit agents from modifying their own privileges or initiating unapproved delegation without…" · "Standardise tool descriptions using a consistent format that avoids persuasive language." |
| Threat modelling | (6 bullets) · **"Apply System Theoretic Process Analysis (STPA) and its security extension, STPA for Security"** · "Use Causal Analysis using System Theory (CAST) to investigate security incidents" |
| Progressive deployment | (4 bullets) |
| Secure by default | (3 bullets) |
| Guardrails and constraints | (7 bullets) |
| Isolation | "Implement isolation and segmentation to limit blast radius of agent failure scenarios." · "Separate high-risk agents into distinct domains." · "Isolate agents into enclaves with **no write access to logs**." · "Test, monitor and reassess isolation and segmentation processes." |
| Monitoring and auditing | **16 bullets** — the largest section |
| Human in the loop | (7 bullets) |
| Privileges and authentication | (11 bullets) |
| Expand threat intelligence through collaboration | (6 bullets) |
| Develop robust, agent-specific evaluations | "Develop robust evaluation methods to address the gaps in validating agentic AI systems." · "Generate benchmark datasets to cover new domains and represent realistic deployment…" · "Use evaluation results to validate emerging security practices and identify failure points in agents." · "Share evaluation findings to strengthen security assessments…" |

The document also names **NIST AI RMF**, **MITRE ATLAS**, **ISO/IEC 42001** and CSA frameworks in its Further Information section, and Appendix A lists "Cyber security prerequisites before implementation of AI agents" (identity, logging, monitoring, patch management, network segregation, backup/recovery).

## 4. AWARE mapping — measured, per control

Evidence is AWARE's own code at the **released v2.12.6 tree** (`8b23eb21`) for the ACS surfaces, and the current main tree for the rest. "Present" means the surface exists and carries the concept; "Partial" means the surface exists but the guidance's stronger requirement is not evidenced; "Absent" means no surface.

| Five Eyes section | AWARE surface | Evidence | Verdict |
|---|---|---|---|
| Controlled context | `src/acs/host-hooks/host-session.js` (50 hits: transform/context), `src/acs/host-hooks/wire.js` | whole-member transforms, validated before commit; §10.3 record carries context | **Partial** — provenance metadata for retrieved content/memory and "treat memory as untrusted unless validated" are not evidenced |
| Oversight mechanisms | `src/acs/host-hooks/compose.js` (26 hits: on_approval/approval) | `on_approval: stop`, human control point at the tool seam | **Partial** — "live monitoring" and bounded autonomous-planning control flows not evidenced |
| Identity management | `src/agents/identity-provider.js` (7), `src/agents/attestation-service.js`, `src/acs/host-hooks/identity.js` (jcs-sha256 per §10.1) | non-human identity + attestation | **Partial** — "fresh cryptographic proofs before every privileged call" and "short-lived, task-scoped credentials issued by the harness" are not evidenced |
| Defence in depth | `src/acs/host-hooks/compose.js` (27 hits: intercept) | two interceptors, sequential/first_deny | **Partial** — "sandboxing, restricted egress and credential brokering" not evidenced |
| Comprehensive testing | `test/unit/acs/host-hooks-host.test.js` (25), `scripts/verify-advisory-gate-ablations.sh` (81) | host unit suite + ablation harness | **Partial** — no "sandbox environments", "capability elicitation" or "multi-agent red teaming / chaos testing" |
| Appropriate evaluation | `src/training/eval-harness.js` (17) | eval harness exists | **Partial** — no agent-specific benchmark datasets (see §5) |
| Input management | `src/acs/host-hooks/wire.js` (73 hits: valid/schema) | vendored 0.8 schemas + drift pins; open members ignored per §4.5 | **Partial** — no prompt-injection-shaped input screening evidenced |
| Red teaming | `scripts/verify-advisory-gate-ablations.sh` (81) | ablation turns the suite RED when a fix is removed | **Partial** — ablation ≠ adversarial red teaming of the agent |
| Resilience | `src/acs/host-hooks/host-session.js` (11 hits: timeout) | 5000 ms timeout, `on_error: deny` default, fail-closed | **Partial** — "graceful degradation" and "revert to cached, highly restrictive local policies" (the ACP's Principle-1 recovery posture) not evidenced |
| Accountability | `src/audit/decision-logger.js` (77 hits) | decision records | **Present** |
| Manage third-party components | `src/compliance/aicm-v1-catalog.js` (6), `src/compliance/` mappers | allow-lists exist in the guard; but no trusted registry of components, no SBOM reference, no separation-of-duties role model | **Partial** |
| Threat modelling | `src/policies/`, `src/routing/task-classifier.js` | policy classification | **Absent** — no STPA/CAST surface |
| Governance | `src/compliance/posture-calculator.js` (27), `src/compliance/framework-mapper.js` | posture + framework mapping | **Present** |
| Progressive deployment | — | — | **Absent** — no staged rollout / canary concept for agent capability changes |
| Secure by default | `src/acs/host-hooks/host-session.js` (36 hits: deny) | `on_error: deny` default, fail-closed source scan | **Present** |
| Guardrails and constraints | `src/policies/` | policy engine | **Present** |
| Isolation | `src/election/`, `src/coordinator/` | agent separation, multi-agent routing | **Partial** — "no write access to logs" (the enclave requirement) is the opposite of AWARE's evidence-ledger design and is a deliberate tension to state, not hide |
| Monitoring and auditing | `src/compliance/evidence-collector.js` (91), `src/audit/` | evidence collection + hash chain | **Present** — the strongest AWARE area |
| Validate outputs | `src/acs/host-hooks/wire.js` (40) | verdict/schema validation | **Present** |
| Human in the loop | `src/kill-switch/`, `src/emergency/` | kill-switch + escalation | **Present** |
| Performance monitoring | `src/monitoring/` | monitoring service | **Present** |
| Privileges and authentication | `src/api/middleware/auth.js` (18), `src/api/middleware/compliance-access-control.js` | API auth + access control | **Present** |
| Expand threat intelligence through collaboration | — | — | **Absent** |
| Develop robust, agent-specific evaluations | `src/training/eval-harness.js` (17) | generic eval harness | **Partial** — no agent-specific benchmark datasets |

**Score: 9 Present, 12 Partial, 3 Absent** (of 25 sections; "security" heading from the STPA/CAST subsection excluded as a stray heading).

## 5. The five gaps worth closing, in order

1. **Trusted component registry + separation of duties** ("Manage third-party components", 11 bullets). AWARE already allow-lists tools in the guard; the guidance wants a *trusted registry* of components with versions, CISA's SBOM-for-SI reference, and codified roles ("Orchestrator", "Reader", "Actuator"). AWARE's `src/election/` and `src/routing/` already distinguish agent roles, so the registry has a natural home.
2. **Agent-specific evaluation datasets** ("Develop robust, agent-specific evaluations"). The guidance is explicit that generic evals do not validate agentic systems. AWARE's `src/training/eval-harness.js` plus the Agent Hooks CTK harness are the substrate: the CTK's 117 vectors are already an agent-specific conformance corpus and can seed agent-specific behaviour evaluations.
3. **STPA / CAST threat modelling** ("Threat modelling", and the "system-theoretic approaches" subsection). AWARE has no surface. The Five Eyes guidance names STPA for Security and CAST explicitly.
4. **Progressive deployment for agent capability changes** ("Progressive deployment"). AWARE ships guards and policies; changing them changes an agent's behaviour. There is no staged rollout, canary, or regression-gate concept for a policy change.
5. **The managed-service responsibility split** (§2 above). Because AWARE is itself sold and often deployed as a managed layer, the guidance's "these risks cannot be outsourced" line means AWARE should ship an explicit split of controls: what AWARE enforces vs what the deploying organisation retains.

## 6. What AWARE must not claim

- No "Five Eyes compliant", "NCSC approved", "CISA-validated", or any certification wording — this is guidance, not a certification programme, and no agency has assessed AWARE.
- The guidance is **advice to adopting organisations**, not a control catalogue with stable identifiers. Its bullets carry no IDs, so a "coverage %" against it is a *reading*, not a measurement — unless each row cites AWARE's own file and symbol, exactly as the CSA ACP matrix must.
- The document's own first-page warning applies to AWARE's own conformance work too: a conformance pass is not a security certification.

## 7. Spec ambiguities found (for a later, operator-gated upstream question)

1. **Two dates for one revision** — 11 December 2026 (CISA "Revision Date") vs 14 December 2026 (NCSC-NZ "PUBLISHED DATE") for the same document. Worth asking the authoring agencies which is the canonical revision date.
2. The revision's **delta from the May 2026 original is not stated** — the document says it was "updated … to reflect the evolving agentic AI security landscape" but does not enumerate what changed. So a reader cannot diff the revision; the "adding harness controls and managed-service risk" framing cannot be confirmed from the document alone (both topics are present in the current text, but the prior text is unknown).
3. **No control identifiers.** Bullets are unnumbered prose, so machine-checkable coverage requires an editorial mapping — the same issue the CSA ACP matrix has, and the reason the ACP document's per-objective "measurable outcomes" is more tractable.
4. Appendix A's "cyber security prerequisites" are stated as prerequisites, not as numbered controls, and their relationship to Appendix B's case study ("Keeping agents within scope") is not cross-referenced.
5. The document's footnote defines agentic AI as "agentic super intelligence (SI) systems" in the US government — a naming collision with the acronym SI elsewhere; noted so AWARE's own docs do not reuse "SI" ambiguously.

---

*Research record written 2026-12-20 by the orchestrator lane. All guidance content quoted from the PDF as fetched from ncsc.govt.nz on that date; the 11 December revision date cross-checked on cisa.gov. All AWARE mapping is this document's own analysis, measured against the released v2.12.6 tree. Verify against the source before any external use.*
