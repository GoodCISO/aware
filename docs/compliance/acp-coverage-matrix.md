# CSA Agentic Control Plane — AWARE coverage matrix

**Status:** living document, measured 2026-12-20
**Author:** architect
**Source measured against:** Cloud Security Alliance, *Securing the Agentic Control Plane: Definition, Goals, Capabilities, and Vision*, CSAI Foundation, released **12/07/2026** — <https://cloudsecurityalliance.org/artifacts/securing-the-agentic-control-plane>
**Research record:** `docs/research/csa-agentic-control-plane-2026-12-20.md`
**Design record:** `docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md`

---

## 0. What this document is, and what it is not

This is a **coverage matrix**: one row per CSA ACP objective (6) and per CSA ACP function (8), each row
naming AWARE's own surface, an evidence pointer, a status, and the measured reason for that status.

**This is not a conformance claim.** The ACP is a *definition* of what a governance plane must do.
It is **not** a certification programme, and no CSA programme audits a product against this
document. AWARE therefore makes no such claim here: this document reports per-row coverage and the
gap on each row, and nothing beyond that. CSA
states four non-properties of the ACP that constrain how any such matrix may be read, and AWARE
observes all four:

| CSA's own statement | How this matrix honours it |
|---|---|
| "The ACP is not… a particular product" | Rows are per objective/function, not per product claim. |
| "The ACP is not… a single layer" | Rows cite surfaces across `src/acs/`, `src/policies/`, `src/agents/`, `src/audit/`, `src/compliance/`, `src/emergency/`. |
| "The ACP is not… optional" | The `absent` rows are the actionable output: an implicit, fragmented control plane. |
| "The ACP is not… the agent itself" | Every AWARE surface cited below is **external** to the agent. AWARE never self-governs. |

**Status vocabulary.** `evidenced` = AWARE has the surface and a named test or runnable check proves
the behaviour. `partial` = AWARE has part of the concept and the row names precisely what is
missing. `absent` = AWARE has no surface for the concept.

**Evidence pointers** are `file:symbol` — a symbol and a file, not a line number, so a pointer does
not rot when the file moves.

---

## 1. The six strategic objectives

| # | CSA objective (verbatim) | CSA requirement (one line) | AWARE surface | Evidence pointer (file:symbol) | Status | Measured reason |
|---|---|---|---|---|---|---|
| 1 | **Continuous Identity Assurance** | Every agent, sub-agent and interaction is uniquely identified, authenticated and authorised at every point in the execution lifecycle — identity is continuous assurance, not a one-time gate. | Agent Hooks 0.8 identity projection; per-agent asymmetric identity; RBAC permission model; agent registry | `src/acs/host-hooks/identity.js:contextIdentity` (provider `jcs-sha256`); `src/policies/permission-model.js:evaluatePermission`; `src/agents/registry.js:AgentRegistry.verify` | `partial` | Authentication and authorisation are evidenced at every interception point, and the ACS identity is a verifiable canonical projection. **Missing:** the ACP requires assurance "at every point in the execution lifecycle", and AWARE's non-ACS paths (direct tool calls outside the ACS host) are not continuously re-asserted. |
| 2 | **Runtime Behavioral Governance** | Agent behaviour is continuously evaluated against policies, safety constraints and behavioural boundaries — at the moment of each action, not only at deployment. | Policy engine with a per-tool, per-agent policy store; tool-observation proxy; effect verifier; fail-closed approval seam | `src/policies/engine.js:PolicyEngine.evaluate`; `src/policies/tool-observation-proxy.js:ToolObservationProxy`; `src/policies/effect-verifier.js:verifyEffect`; `src/acs/decision-engine.js:AcsDecisionEngine` | `evidenced` | Every tool call is evaluated against a stored policy at call time, not at deploy time. Proven by `test/unit/policies/engine-recovery-label.test.js` and `test/unit/acs/decision-engine.test.js`, and by the source scan `scripts/verify-acs-conformance.sh` check 6 ("no adapter path catches an error and returns allow" — source scan clean). |
| 3 | **Full-Stack Observability** | Visibility across all ten layers: the task, context, proposed operation, authority and policy evaluated, approvals, and observed outcome — enough to reconstruct the decision and execution path. | Hash-chained decision log; evidence collector; InterceptionRecord §10.3; receipt chain | `src/audit/decision-logger.js:verifyChain`; `src/audit/decision-logger.js:logDecision`; `src/compliance/evidence-collector.js:EvidenceCollector`; `src/acs/host-hooks/record.js:buildRecord103` | `evidenced` | The chain is *verifiable*, not merely recorded: `verifyChain()` recomputes the hash chain. Proven by `test/unit/acs/receipt.test.js` (6 receipt tests incl. "the receipt lands in the hash-chained decision log") and `test/unit/audit/`. **Scope limit stated, not hidden:** the ACP's "all ten layers" is broader than AWARE's interception points, and the record does not claim to establish the model's causal reason for selecting an operation. |
| 4 | **Supply Chain Accountability** | Clear responsibility attribution across the expanded agentic supply chain for every control at every layer — when something fails, it is immediately clear which party was responsible and what remediation is required. | AICM v1 catalogue; framework mapper with control→component bindings; gap tracker; report generator | `src/compliance/aicm-v1-catalog.js:AICM_V1_CONTROL_IDS`; `src/compliance/framework-mapper.js:FRAMEWORKS`; `src/compliance/gap-tracker.js:GapTracker`; `src/compliance/report-generator.js:ReportGenerator` | `partial` | AWARE attributes controls to its own components across all 18 AICM domains, and the gap tracker names remediation. **Missing:** the ACP's supply chain adds the **Tool Provider** role to the AICM's five, and AWARE's attribution model has no Tool Provider role. |
| 5 | **Delegation Chain Integrity** | Delegation chains maintain security properties at every hop: delegated rights stay within the delegator's authority, the chain's reachable authority is computed and bounded, and no agent delegates rights it does not hold. | Reachable-authority computation; delegation bounding; dangerous-combination detection | `src/election/reachable-authority.js:computeReachableAuthority`; `src/election/reachable-authority.js:detectDangerousCombinations`; `src/election/reachable-authority.js:intersectAuthority` | `partial` | The computation is implemented and correct: the chain's authority is the union of participants' own records, bounded by each delegator, with dangerous combinations detected and blocking, and an agent-asserted authority recorded and ignored. Proven by `test/unit/election/reachable-authority.test.js` (24 tests, incl. "an agent-asserted authority is ignored entirely", "a participant is bounded by its delegator", and "a multi-hop chain is bounded regardless of edge order"). **Missing:** the computation is **never invoked at runtime**. `src/election/reachable-authority.js` has zero non-test callers in `src/`, `harness/`, `backend/` and `scripts/` — the module is constructed nowhere. The ACP requires the security property to hold *at every hop*; a unit test proves the function, not the system property. The wiring is filed as follow-up work. |
| 6 | **Adaptive Governance** | Governance evolves with the systems it governs — policies are updated, refined and extended through operational experience, as a living governance system. | Earned autonomy lifecycle over L0–L5; posture calculator; gap tracker; policy watcher | `src/compliance/autonomy-levels.js:evaluateAutonomyLevel`; `src/compliance/autonomy-levels.js:evaluatePromotion`; `src/compliance/autonomy-levels.js:evaluateDemotion`; `src/compliance/posture-calculator.js:PostureCalculator`; `src/routing/policy-watcher.js:createPolicyWatcher` | `partial` | The earned-level model with promotion and demotion is implemented and tested (`test/unit/compliance/autonomy-levels.test.js`, 24 tests). **Missing:** the module is specified and tested but **not wired into the enforcement path** — an agent's granted autonomy does not yet constrain what the runtime will authorise. See ADR-107 §"Deferred work". |

---

## 2. The eight core functions

| # | CSA function (verbatim) | CSA requirement (one line) | AWARE surface | Evidence pointer (file:symbol) | Status | Measured reason |
|---|---|---|---|---|---|---|
| 1 | **Agent Lifecycle Management** | Governs the whole lifecycle from creation through deployment, runtime operation, sub-agent spawning and decommissioning, maintaining an authoritative inventory with capabilities, permissions, data access, risk profiles and ownership. | Agent registry with state machine; node discovery; delegation revocation | `src/agents/registry.js:AgentRegistry.register`; `src/agents/registry.js:AgentRegistry.decommission`; `src/agents/registry.js:AgentRegistry.revoke`; `src/node-discovery/index.js:NodeDiscovery` | `partial` | Registration, suspension, revocation, reinstatement and decommission are implemented, and the registry holds capabilities and clearance. **Missing:** the ACP's inventory requires *data access* and *risk profile* per agent, and AWARE's registry holds `capabilities` and `clearance` but no per-agent data-access or risk-profile field. |
| 2 | **Identity and Credential Management** | Provisions and governs non-human identities for agents and sub-agents: authentication, authorisation, credential lifecycle and delegation-chain integrity. | Agent identity provider (asymmetric); credential rotation; per-agent identity; delegation-chain validator | `src/agents/identity-provider-v2.js:IdentityProviderV2`; `src/agents/registry.js:AgentRegistry.rotateCredentials`; `src/agents/registry.js:AgentRegistry.verify`; `src/election/reachable-authority.js:computeReachableAuthority` | `partial` | Authentication, authorisation and credential rotation are all present and proven by `test/unit/agents/`. **Missing:** the fourth limb the ACP names — **delegation-chain integrity** — rests on `src/election/reachable-authority.js:computeReachableAuthority`, which has zero non-test callers: the module is constructed nowhere at runtime, so the computed authority is never consulted at a delegation point. The computation is implemented and tested (`test/unit/election/reachable-authority.test.js`, 24 tests) but the system property the ACP names is not enforced. See §1 objective 5, which names the same gap. |
| 3 | **Policy Definition and Enforcement** | Translates organisational governance requirements into machine-readable policies and enforces them at runtime through distributed policy evaluation points. | Per-agent policy store with priority ordering; policy model/validation; engine; ACS policy bridge | `src/policies/store.js:PolicyStore`; `src/policies/model.js:createPolicy`; `src/policies/engine.js:PolicyEngine.evaluate`; `src/acs/policy-bridge.js:PolicyBridge.evaluate` | `evidenced` | Policies are machine-readable, validated on creation, priority-ordered and evaluated at runtime through a distributed evaluation point (the ACS bridge). Proven by `test/unit/policies/` and `test/unit/acs/host-adapter.test.js`. |
| 4 | **Safety and Security Enforcement** | Coordinates runtime safety and security controls across all operational layers, keeping agents inside behavioural boundaries and detecting and neutralising adversarial inputs. | Tool-observation proxy; effect verifier; parameter validator; output-confidence heuristic; credential classifier | `src/policies/tool-observation-proxy.js:ToolObservationProxy`; `src/policies/effect-verifier.js:verifyEffect`; `src/policies/parameter-validator.js:validateParameters`; `src/policies/output-confidence.js:evaluate`; `src/policies/credential-classifier.js:classify` | `evidenced` | Adversarial-input detection (LLM09 output confidence, parameter validation, credential classification) and runtime boundary enforcement are implemented, and each denial path is fail-closed. Proven by `test/unit/policies/output-confidence.test.js`, `test/unit/effect-verifier.test.js` and `test/unit/policies/tool-observation-proxy-*.test.js`. **Distinction honoured:** CSA separates *safety* from *security*, an... [truncated]
| 5 | **Monitoring and Observability** | Records the task, relevant context, proposed operations, authorisation decisions, execution and observed outcomes — evidence supporting reconstruction of the decision and execution path. | Hash-chained decision log; evidence collector; ACS receipt | `src/audit/decision-logger.js:logDecision`; `src/compliance/evidence-collector.js:EvidenceCollector`; `src/acs/host-hooks/record.js:buildRecord103`; `src/policies/engine.js:PolicyEngine.evaluate` (produces the recovery record) | `partial` | The ACP's named fields are recorded, and the chain is *verifiable*, not merely recorded: `verifyChain()` recomputes the hash chain. Proven by `test/unit/acs/receipt.test.js` (6 receipt tests incl. "the receipt lands in the hash-chained decision log") and `test/unit/audit/`. **Missing:** the **recovery record reaches no durable artefact**. It is produced on every evaluation as `decision.evidence.recovery` (`src/policies/engine.js:withRecovery`), but no durable artefact carries it: the ACS verdict does not (`src/acs/normalize.js:normalizeVerdict` accepts the `evidence` member and never copies it), the receipt therefore does not, and the one live chain writer (`src/policies/tool-observation-proxy.js:_buildDispatchRecord`) writes only `{decision, reason}` — measured end-to-end through the real `AcsDecisionEngine`: `recovery_in_verdict: false`, and the resulting `tool_dispatch` chain record carries neither the member nor a recovery-label value. The decision and its recoverability are therefore **not** reconstructable together from any durable artefact today. See ADR-107 §D1. |
| 6 | **Orchestration Governance** | Governs how agents coordinate, delegate tasks to sub-agents and invoke tools — multi-agent workflows keep security properties and orchestration decisions are authorised and auditable. | Coordinator HTTP server; election manager; routing; delegation-chain validation; reachable-authority computation | `src/coordinator/http-server.js:startServer`; `src/election/index.js:ElectionManager`; `src/routing/task-classifier.js:classifyTask`; `src/election/reachable-authority.js:computeReachableAuthority` | `partial` | Coordination, routing and delegation-chain validation are implemented, and orchestration decisions reach the hash-chained log. **Missing:** the ACP requires the *reachable authority* of a multi-agent workflow to be bounded — which is now computed — but the coordinator does not yet **enforce** the computed authority when it drives a delegation; it is computed and reported, not consulted at the delegation point. |
| 7 | **Compliance and Audit** | Maps agent operations to regulatory and organisational compliance requirements, automates compliance checking, collects evidence and generates audit reports. | AICM v1 catalogue (184 ids); framework mapper; FCA advisory catalogue; posture calculator; gap tracker; report generator | `src/compliance/framework-mapper.js:FRAMEWORKS`; `src/compliance/aicm-v1-catalog.js:AICM_V1_CONTROL_IDS`; `src/compliance/posture-calculator.js:PostureCalculator`; `src/compliance/gap-tracker.js:GapTracker`; `src/compliance/report-generator.js:ReportGenerator` | `evidenced` | This is AWARE's centre of gravity: a per-control mapper, an automated coverage calculation, an evidence collector and a report generator, across five frameworks. Proven by `test/unit/compliance/` and the 184-id catalogue census in §4 below. |
| 8 | **Human Oversight and Escalation** | Implements the mechanisms by which humans maintain oversight, receive escalations when agents exceed their authority, and exercise kill-switch authority. | Kill switch and revocation service; emergency kill-signal propagation; blast-radius estimator; shutdown controller; approval seam | `src/kill-switch/revocation-service.js:RevocationService`; `src/emergency/kill-switch-propagator.js:KillSwitchPropagator`; `src/emergency/blast-radius-estimator.js:BlastRadiusEstimator`; `src/emergency/shutdown-controller.js:ShutdownController`; `src/acs/approval.js:ApprovalSeam` | `evidenced` | Escalation, kill-switch issuance, propagation with blast-radius estimation, shutdown control, and a liftable approval seam all exist. The ACS `on_approval: stop` semantics make the oversight *effective* rather than merely present. Proven by `test/unit/acs/approval.test.js` and `test/unit/acs/fail-closed.test.js`. **CSA's "silence is nev... [truncated]

---

## 3. Score

| | Objectives | Functions | Total |
|---|---|---|---|
| `evidenced` | 2 — #2 Runtime Behavioral Governance, #3 Full-Stack Observability | 4 — #3 Policy Definition and Enforcement, #4 Safety and Security Enforcement, #7 Compliance and Audit, #8 Human Oversight and Escalation | **6** |
| `partial` | 4 — #1 Continuous Identity Assurance, #4 Supply Chain Accountability, #5 Delegation Chain Integrity, #6 Adaptive Governance | 4 — #1 Agent Lifecycle Management, #2 Identity and Credential Management, #5 Monitoring and Observability, #6 Orchestration Governance | **8** |
| `absent` | 0 | 0 | **0** |

**Read this honestly:** the concepts the research record identified as ABSENT — the recovery
label, reachable-authority computation and the earned autonomy lifecycle — were the substance of
this work. Each now has an implementation, and each row's own measured reason carries its status:
the matrix records what is measured, it does not manufacture coverage. No row was `absent` at the
start of this card and is `absent` now.

**The score above is computed from the rows, not written by hand.**
`scripts/regenerate-acp-coverage-score.js` counts the status of every row in §1 and §2 and
rewrites this table from that count, and `test/unit/compliance/acp-coverage-matrix.test.js`
asserts that the committed table equals the count. A hand-edited score therefore cannot survive
the test, and a row status change cannot leave the score stale. Read the table as a census of the
rows, and read each row's measured reason for why it carries the status it carries.

**`partial` is a named gap, not a defect.** Every `partial` row states in its measured reason what
is missing. The five `partial` rows name four distinct gaps, and each is follow-up work rather
than a defect in what exists:

- **Objective 6** (autonomy does not yet constrain the runtime) and **function 6** (the computed
  reachable authority is not yet consulted at the delegation point) are the same underlying gap —
  **the last mile of enforcement** — and both are named in ADR-107 §"Deferred work".
- **Objective 5** and **function 2** are the same gap seen from two sides: the reachable-authority
  computation is implemented and tested but has **zero non-test callers**, so the delegation-chain
  property the ACP names is computed and never consulted.
- **Function 5** is a third gap: the recovery record is produced on every evaluation but reaches
  **no durable artefact** — see §"What this matrix does NOT say" and ADR-107 §D1.

Each is named in ADR-107 as follow-up work. The count above is computed from the rows, so it
cannot drift from them.

---

## 4. The AICM gap-check (the adjacent finding, reported first)

The card asked whether AWARE's **169** AICM ids leave a hole against AICM v1.1's **247** control
objectives. **The premise does not reproduce, and there is no hole.**

### 4.1 The measured numbers

| Claim | Measured | Source |
|---|---|---|
| AWARE carries **169** AICM ids | **184** | `src/compliance/aicm-v1-catalog.js:AICM_V1_CONTROL_IDS` — 184 ids, 18 domains. The file has carried 184 since it was introduced (`7db54021`); `git log -S"169"` finds "169" only in the research record, never in the catalogue. |
| The universe is **247** | **243 for AICM v1**, **247 for AICM v1.1** | CSA AICM v1 artifact page: "The AICM contains 243 control objectives distributed across 18 security domains" (released 07/09/2025, updated 10/30/2025). CSA AICM v1.1 artifact page: "The AICM contains 247 control objectives distributed across 18 security domains" (released 06/22/2026). |
| The gap is **169 → 247** | **59 ids absent** (184 of 243 carried) | Two independent measurements that agree exactly — see §4.2. |

### 4.2 The absent 59 are absent BY CONSTRUCTION

AWARE's catalogue header names its own source: the **OpenCRE-exported subset** of CSA AICM v1
(243), which carries the controls that have been cross-mapped to other frameworks. The 59
controls with no cross-framework mapping are **not in the OpenCRE export at all** — they were never
in the file AWARE consumes, so they are not "missing from" it.

**Two independent measurements agree exactly** on the set of 59:

1. **Computed here**: the full 243-id AICM v1 universe (scraped from the Open Security
   Architecture CSA-AICM mirror of AICM v1.0.3) minus AWARE's 184 carried ids.
2. **Published by the source itself**: the TRACT export manifest's `coverage_gaps.json`, which
   lists `exported_controls: 184`, `coverage_pct: 75.7`, and exactly 59 `missing_controls` —
   each with a reason: 55 `below_confidence_floor`, 4 `null_confidence`.

The two sets are **identical** (set difference empty in both directions). AWARE carries **every**
id the OpenCRE export contains: `AWARE ∖ OSA = ∅`.

### 4.3 The absent ids and the deliberate-vs-gap verdict per id

The verdict is **per id**, and it is uniform: every one of the 59 is **DELIBERATE — out of the
export's scope**, with the source's own reason attached. The reason column is the OpenCRE export's
own `missing_controls[].detail`, not AWARE's judgement.

| Absent id | Verdict | Reason (from the export's `coverage_gaps.json`) |
|---|---|---|
| AIS-01 | DELIBERATE — out of export scope | Best confidence 0.254 < floor 0.30 |
| AIS-04 | DELIBERATE — out of export scope | Best confidence 0.232 < floor 0.30 |
| AIS-12 | DELIBERATE — out of export scope | Best confidence 0.082 < floor 0.30 |
| AIS-13 | DELIBERATE — out of export scope | Best confidence 0.211 < floor 0.30 |
| BCR-10 | DELIBERATE — out of export scope | Best confidence 0.268 < floor 0.30 |
| CCC-02 | DELIBERATE — out of export scope | Best confidence 0.245 < floor 0.30 |
| CCC-09 | DELIBERATE — out of export scope | Best confidence 0.206 < floor 0.30 |
| CEK-04 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-10 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-11 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-15 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-16 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-19 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| CEK-20 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DCS-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DCS-13 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DSP-11 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DSP-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DSP-15 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DSP-16 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| DSP-19 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-04 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-05 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-09 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-10 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-11 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| GRC-13 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| HRS-02 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| HRS-04 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| HRS-06 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| HRS-08 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| HRS-15 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-03 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-06 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-07 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-13 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-14 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-15 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-17 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IAM-19 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IPY-03 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| IPY-04 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| LOG-01 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| LOG-05 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| LOG-07 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| LOG-09 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| LOG-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| MDS-01 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| MDS-02 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| MDS-06 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| MDS-11 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| SEF-02 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| STA-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| STA-16 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| UEM-10 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| UEM-12 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |
| UEM-13 | DELIBERATE — out of export scope | Best confidence below floor 0.30 |

**Count: 59 absent, 59 DELIBERATE (out of the export's scope), 0 gaps.**

**Per-domain count of the absent 59:** AIS 4, BCR 1, CCC 2, CEK 7, DCS 2, DSP 5, GRC 7, HRS 5,
IAM 9, IPY 2, LOG 5, MDS 4, SEF 1, STA 2, UEM 3.

### 4.4 The AICM v1 → v1.1 delta is a SEPARATE, UNRESOLVED question

The 243 → 247 delta between AICM v1 and AICM v1.1 is **4 control objectives**, and it is **not
addressed by this matrix**. The public AICM v1.1 artifact page states the count but not the id
list, and the CSA spreadsheet download is behind a registration form. The OpenCRE export carries
v1, not v1.1. So the four v1.1 additions are **not verifiable from the public surfaces available
here**, and this card does not guess at them. That is a real open item: a 4-control delta between
the catalogue's version and the newest CSA version, whose ids are not yet known.

**Deliberate scope decision:** AWARE's catalogue is labelled `AICM v1` throughout
(`aicm-v1-catalog.js`, `docs/compliance/aicm-v1.md` states "AICM version supported: v1 (243
controls across 18 domains per CSA's published count)"). It does not claim v1.1. The gap-check
therefore answers the question that was asked — "are the ids AWARE carries deliberately out of
scope or simply missing?" — with **no gaps**, and separately records the v1 → v1.1 delta as an
open, unverified item.

---

## 5. The three gaps this matrix existed to close

| CSA Principle 1 concept | Before | After | Proof |
|---|---|---|---|
| **Recovery record** (four-valued, agent-non-reassignable, runtime-narrowing) | ABSENT — AWARE's policy engine had no recovery dimension | IMPLEMENTED as a **decision member** — `src/policies/recovery-label.js` + engine wiring; produced on every evaluation as `decision.evidence.recovery`. **Not yet durable:** the record reaches no evidence trail (see §6). | `test/unit/policies/recovery-label.test.js` (27 tests) + `test/unit/policies/engine-recovery-label.test.js` (10 tests) |
| **Reachable authority** (union of participants' own authority, never asserted by an agent, dangerous combinations) | ABSENT — `src/election/` and `src/coordinator/` coordinated agents with no union-and-combine semantics | SPECIFIED + IMPLEMENTED as a tested pure module; **not wired into any runtime caller** (zero non-test callers), so the chain property is computed and never consulted. Enforcement wiring deferred. | `test/unit/election/reachable-authority.test.js` (24 tests) |
| **Earned autonomy** (L0–L5, earned, promoted, demoted) | ABSENT — `posture-calculator.js` and `gap-tracker.js` bound no agent's granted autonomy to an earned level | SPECIFIED + IMPLEMENTED as a tested pure module; enforcement wiring deferred | `test/unit/compliance/autonomy-levels.test.js` (24 tests) |

**85 tests added, all passing.**

**Each of the three is IMPLEMENTED and each is UNWIRED, in the same way and for the same reason:**
the module is a tested pure function with no runtime caller that consults it. Two of the three are
now `partial` rows in §1/§2 on that basis (objective 5 and function 2), and the third (the recovery
record) is named in function 5's row and in §6. The honest summary is that AWARE gained the
*capability* for all three concepts and none of the three *enforcement* yet.

---

## 6. What this matrix does NOT say

- It does not say AWARE conforms to, implements, covers, or satisfies the ACP. It says which of
  the ACP's named objectives and functions AWARE has a surface for, with a pointer, and what is
  missing on each.
- It does not claim CSA certification, approval, endorsement or audit. No CSA programme certifies
  against the ACP document.
- It does not claim the CSA AICM v1.1 control ids are carried. §4.4 records the 4-control delta as
  unresolved.
- It does not claim the ACP's "all ten layers" observability. Objective 3's row names the scope
  limit in its measured reason.
- It does not claim the autonomy lifecycle is enforced. Objective 6's row says so in its measured
  reason.
- It does not claim the delegation-chain property is enforced at any hop. Objective 5 and function 2
  say so in their measured reasons: the reachable-authority computation has zero non-test callers.
- **It does not claim the recovery record rides in the evidence trail.** The record is produced on
  every policy evaluation as `decision.evidence.recovery`, and that is where it lives today. It
  reaches **no durable artefact**: not the ACS verdict (the normaliser accepts the `evidence` member
  and never copies it), not the receipt built from that verdict, and not the chain record written by
  the one live writer — all measured end-to-end through the real `AcsDecisionEngine`. The decision
  and its recoverability are therefore **not** reconstructable together from any durable artefact
  today. ADR-107 §D1 states the same boundary.

## References

- CSA, *Securing the Agentic Control Plane*, released 12/07/2026 —
  <https://cloudsecurityalliance.org/artifacts/securing-the-agentic-control-plane>
- CSA, *AI Controls Matrix v1*, released 07/09/2025 (243 control objectives, 18 domains) —
  <https://cloudsecurityalliance.org/artifacts/ai-controls-matrix>
- CSA, *AI Controls Matrix v1.1*, released 06/22/2026 (247 control objectives, 18 domains) —
  <https://cloudsecurityalliance.org/artifacts/ai-controls-matrix-v1-1>
- Open Security Architecture CSA-AICM control mirror (AICM v1.0.3) —
  <https://www.opensecurityarchitecture.org/frameworks/csa-aicm/controls/>
- OpenCRE TRACT export manifest and coverage gaps —
  <https://github.com/rocklambros/TRACT/blob/main/opencre_export/export_manifest.json> ·
  <https://github.com/rocklambros/TRACT/blob/main/opencre_export/coverage_gaps.json>
- AWARE research record: `docs/research/csa-agentic-control-plane-2026-12-20.md`
- AWARE design record: `docs/adr/ADR-107-aware-agentic-control-plane-recovery-authority-autonomy.md`
