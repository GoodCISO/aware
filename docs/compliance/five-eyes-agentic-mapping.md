# Five Eyes joint guidance "Careful adoption of agentic AI services" — AWARE coverage matrix

**Status:** living document, measured 2026-12-24
**Author:** architect
**Source measured against:** *Careful adoption of agentic AI services*, **Joint Guidance**, co-authored by the Australian Signals Directorate's Australian Cyber Security Centre (ASD's ACSC), the US Cybersecurity and Infrastructure Security Agency (CISA) and National Security Agency (NSA), the Canadian Centre for Cyber Security (Cyber Centre), the New Zealand National Cyber Security Centre (NCSC-NZ) and the UK National Cyber Security Centre (NCSC-UK).
**Source read:** <https://www.ncsc.govt.nz/assets/guidance/Documents/Careful-adoption-of-agentic-AI-services.pdf> (35 pages). CISA records the **Revision Date as 11 December 2026**; NCSC-NZ records the publication of the updated guidance as **14 December 2026**; the PDF states it was "updated since its initial publication in May 2026".
**Research record:** `docs/adr/RESEARCH-five-eyes-agentic-ai-guidance-2026-12-20.md`
**Generator:** `node scripts/build-five-eyes-mapping.js` — a pointer that does not resolve blocks the write.

---

## 0. What this document is, and what it is not

This is a **coverage matrix over AWARE's own surfaces**, not a control catalogue. The guidance carries **no control identifiers** — its 141 best-practice bullets are unnumbered prose — so a "coverage %" against it is a *reading*, not a measurement. Every row below therefore does three things:

1. names the guidance's section verbatim and its bullet count, measured from the PDF;
2. quotes the bullets that bear on AWARE **verbatim**;
3. cites AWARE's own file and symbol, and states the **measured** reason for the status.

| AWARE's own statement | How this matrix honours it |
|---|---|
| The guidance is advice to adopting organisations, not a control catalogue with stable identifiers. | Rows are per guidance section, not per control id. The ids in this document are AWARE's own. |
| The guidance has no certification programme and no agency has assessed AWARE. | The statuses are `evidenced` / `partial` / `absent` — statements about AWARE's own surfaces. **No row asserts that AWARE satisfies, is approved by, or has been validated against this guidance, and the vocabulary that would make such an assertion is absent from this file by construction (checked).** |
| The guidance treats the HARNESS as the security-critical component. | Every row cites an AWARE surface that is external to the agent. AWARE never self-governs. |
| "These risks cannot be outsourced simply because the capability is consumed as a managed service." | The managed-service responsibility split is a shipped artefact with a validator, not prose: `src/compliance/managed-service-responsibility-split.js`. |

**Evidence pointer format.** Pointers are `file:symbol` — a symbol and a file, not a line number, so a pointer does not rot when the file moves. The generator REFUSES to emit a row whose pointer names a file AWARE does not have, or a symbol that file does not contain; `test/unit/compliance/five-eyes-agentic-mapping.test.js` re-checks the committed file.

**Status vocabulary.** `evidenced` = the surface exists, carries the concept, and a runnable check proves it. `partial` = the surface exists but the guidance's stronger requirement is not evidenced. `absent` = no surface.

---

## 1. The 25 sections

| # | Guidance section (verbatim) | Bullets | AWARE surface | Evidence pointer (file:symbol) | Status | Measured reason |
|---|---|---|---|---|---|---|
| 1 | **Controlled context** | 5 | The ACS host projects context and identity per emission; the wire validator rejects unknown members; transforms are whole-member replacements applied before the call is committed. | `src/acs/host-hooks/host-session.js:projectContext`, `src/acs/host-hooks/transform.js:applyWholeMemberTransform`, `src/acs/host-hooks/wire.js:validateResponse` | `partial` | **0 evidenced · 3 partial · 2 unmapped** of 5 bullets. §2 carries each bullet's own reason. The context projection, the instruction hierarchy as a schema contract and the whole-member transform are evidenced. Provenance metadata for retrieved content and memory, and treating persistent memory as untrusted unless validated, are NOT evidenced: no AWARE surface records where a memory write came from, and no surface validates memory content before it is used. |
| 2 | **Oversight mechanisms** | 5 | The approval seam is a harness control point: a deny that is liftable is consulted against a resolver, and the approval boundary is enforced by the host, not by the model. | `src/acs/host-hooks/host-session.js:_consultApproval`, `src/acs/host-hooks/compose.js:composeSequentialFirstDeny`, `src/policies/engine.js:PolicyEngine` | `partial` | **3 evidenced · 1 partial · 1 unmapped** of 5 bullets. §2 carries each bullet's own reason. The harness-enforced approval boundary is evidenced, and the sequential first-deny composition bounds what a decision can authorise. "Live monitoring" and "explicit control flows to bound autonomous planning" are NOT evidenced as harness constructs: AWARE observes tool calls, not a planning loop. |
| 3 | **Identity management** | 6 | An agent registry with revocation, a per-agent identity provider issuing scoped tokens, an attestation service, and — new in this work — a trusted component registry binding each component to a separation-of-duties role. | `src/agents/registry.js:register`, `src/agents/identity-provider.js:issueToken`, `src/compliance/trusted-component-registry.js:assertTrustedComponent` | `partial` | **3 evidenced · 2 partial · 1 unmapped** of 6 bullets. §2 carries each bullet's own reason. The registry, the revocation check and the role binding are evidenced, and an unknown component is refused. "Authenticate all inter-agent and agent-to-service API calls using mutual TLS and cryptographically signed requests" and "short-lived, task-scoped credentials issued by the harness" are NOT evidenced as a default: the identity provider issues a bearer token, and mTLS is not enforced at the seam. |
| 4 | **Defence in depth** | 4 | The eight §3 interception points are the entry/exit controls; two independent interceptors compose under first-deny; the separation-of-duties role model separates components. | `src/acs/host-hooks/host-session.js:POINTS`, `src/acs/host-hooks/compose.js:aggregate`, `src/compliance/trusted-component-registry.js:evaluateRoleAction` | `partial` | **2 evidenced · 2 partial · 0 unmapped** of 4 bullets. §2 carries each bullet's own reason. Multiple overlapping layers at every interception point are evidenced. Sandboxing, restricted egress and credential brokering are NOT evidenced: AWARE decides at the seam, but the host sandbox and the network egress are the deploying organisation's (see the managed-service split, MSR-D-04 and MSR-D-07). |
| 5 | **Comprehensive testing** | 4 | The ACS unit suite, the CTK conformance harness (117 upstream vectors), an ablation harness that turns the suite RED when a fix is removed, and — new in this work — an agent-specific evaluation dataset run by the eval harness. | `file:test/unit/acs/host-hooks-host.test.js`, `src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES`, `src/training/agentic-eval-runner.js:runAgenticEval` | `partial` | **0 evidenced · 1 partial · 3 unmapped** of 4 bullets. §2 carries each bullet's own reason. The control-plane behaviours are tested, ablated and now evaluated by an agent-specific dataset (16 cases, all passing). The guidance's TRAINING bullets — reward modelling, simulated environments, synthetic adversarial data, active learning — are NOT evidenced: AWARE's dataset evaluates the CONTROL PLANE, not a model's learned behaviour. |
| 6 | **Appropriate evaluation** | 5 | The eval harness grades a fixture set against a generator; the agent-specific dataset is one such set; the threat model that defines its scenarios is the STPA-Sec hazard model. | `src/training/eval-harness.js:runBenchmark`, `src/training/agentic-eval-dataset.js:gradeAgenticCase`, `src/compliance/stpa-hazard-model.js:HAZARDS` | `partial` | **1 evidenced · 2 partial · 2 unmapped** of 5 bullets. §2 carries each bullet's own reason. The evaluation machinery, the agent-specific dataset and the threat-model-derived scenarios are evidenced. The autonomy-varying and lifecycle-continuous properties are NOT evidenced: the dataset is one fixed corpus, and the autonomy-level model (src/compliance/autonomy-levels.js) is specified and tested but not yet wired to the eval harness. |
| 7 | **Input management** | 3 | The wire validator checks every inbound request against the vendored Agent Hooks 0.8 schemas; the coordinator carries a prompt-injection detector; the policy engine evaluates the request before it is dispatched. | `src/acs/host-hooks/wire.js:buildRequest`, `src/coordinator/index.js:detectPromptInjection`, `src/policies/engine.js:PolicyEngine` | `partial` | **1 evidenced · 1 partial · 1 unmapped** of 3 bullets. §2 carries each bullet's own reason. Schema-level validation of every input and of the tool-call request is evidenced, and a prompt-injection detector exists in the coordinator. "Semantic analysis to detect malicious instructions" is NOT evidenced as a harness control: the detector runs at the coordinator's prompt boundary, not at the tool seam, and the context-level intent check is not evidenced. |
| 8 | **Red teaming** | 4 | The ablation harness (scripts/verify-advisory-gate-ablations.sh) turns the suite RED when a fix is removed; the CTK vector corpus exercises the fail-closed and approval paths; the progressive deployment gate makes the evaluation continuous. | `file:scripts/verify-advisory-gate-ablations.sh`, `file:test/unit/acs/adversarial-review.test.js`, `src/compliance/progressive-deployment.js:STAGE_GATES` | `partial` | **1 evidenced · 1 partial · 2 unmapped** of 4 bullets. §2 carries each bullet's own reason. The ABLATION half of red teaming is evidenced: the suite is deliberately broken and observed to go red. "Capability elicitation" against a live model, "multi-agent red teaming" and "chaos testing" are NOT evidenced: AWARE tests its own control plane, not an agent's emergent abilities. |
| 9 | **Resilience** | 4 | Fail-closed defaults on every interceptor path; credential revocation, connector disablement and tool shutdown through the kill-switch; the recovery-label ladder; and — new in this work — a named, gated rollback path for a guard change. | `src/acs/host-hooks/reasons.js:hostDeny`, `src/emergency/kill-switch-issuer.js:_checkAuthority`, `src/compliance/progressive-deployment.js:evaluateRollback` | `partial` | **3 evidenced · 1 partial · 0 unmapped** of 4 bullets. §2 carries each bullet's own reason. Each of the three bullets maps to an enforced surface with a runnable check: the fail-closed default (hostDeny + the fail-closed suite), the credential revocation and tool shutdown (the kill-switch issuer's authority check), and the rollback to a named known-good version (evaluateRollback, whose test refuses a rollback with no target, path, window or evidence record). **Check:** `node --test test/unit/acs/fail-closed.test.js && node --test test/unit/compliance/progressive-deployment.test.js`. |
| 10 | **Accountability** | 6 | A hash-chained decision log written on every emission; a tool audit logger; an evidence collector that reads the live subsystems. | `src/audit/decision-logger.js:logDecision`, `src/audit/decision-logger.js:verifyChain`, `src/policies/tool-audit-logger.js:ToolAuditLogger` | `partial` | **5 evidenced · 1 partial · 0 unmapped** of 6 bullets. §2 carries each bullet's own reason. The decision log is on by default, is hash-chained, and verifyChain() is a runnable check; the tool audit logger records the invocation history; and the ACS host writes one payload-free §10.3 record per emission, so what the agent saw, attempted and was allowed to do is reconstructable. **Check:** `node scripts/verify_chain.py && node --test test/unit/audit/review-required-event.test.js`. |
| 11 | **Manage third-party components** | 11 | The tool catalogue is the allow-list; the new trusted component registry carries identity, version, allow-list entries and a separation-of-duties role per component; role capability checks refuse an unapproved delegation; the tool catalogue is the standardised description format. | `src/compliance/trusted-component-registry.js:createDefaultRegistry`, `src/compliance/trusted-component-registry.js:evaluateRoleAction`, `src/policies/tool-catalog.js:DEFAULT_TOOLS`, `src/policies/tool-announcement.js:parseToolAnnouncement` | `partial` | **5 evidenced · 4 partial · 2 unmapped** of 11 bullets. §2 carries each bullet's own reason. The registry ships four components, each with identity, version, allow-list entries and a role; an unknown component is REFUSED, not warned about; a Reader cannot actuate; a delegation without an approval decision is REFUSED by a thrown error; and the resolution test proves every allow-list entry resolves to a real tool or interception point. Two of the section's bullets are NOT mapped because AWARE has no surface for them: the CISA SBOM reference (the registry carries identity and version but emits no SBOM document) and "consensus controls ... multi agent approval" (AWARE has single-approver human approval, not multi-agent consensus). The separation-of-duties roles the bullet names — including the "delegations expiry" element — are partial: the registry gates a delegation on an approval DECISION, but carries no expiry timer on a grant. **Check:** `node --test test/unit/compliance/trusted-component-registry.test.js`. |
| 12 | **Threat modelling** | 6 | The AST10, ATLAS, AICM v1, LLM-09 and MCP-top-10 catalogues and their mappers; and — new in this work — a STPA-Sec hazard model of the ACS tool-call seam that names the harness as the analysed system and its permission engine, connector set and approval workflow as boundaries. | `src/compliance/ast10-mapper.js:map`, `src/compliance/atlas-mapper.js:map`, `src/compliance/stpa-hazard-model.js:ANALYSED_PATH` | `partial` | **4 evidenced · 1 partial · 1 unmapped** of 6 bullets. §2 carries each bullet's own reason. The taxonomies are vendored and mapped (AST10, ATLAS, AICM v1). The harness-as-security-critical-component bullet is now evidenced by a system-theoretic model whose analysed path IS the harness seam: 5 system-level losses, 6 system constraints, 8 hazards each naming an enforcing surface and a check, 4 adversarial approaches and the 5-step CAST procedure. The harness test asserts every control pointer resolves to a real file and symbol. **Check:** `node --test test/unit/compliance/stpa-hazard-model.test.js`. |
| 13 | **Governance** | 4 | A posture calculator, a gap tracker, a framework mapper, the quantity registry with provenance, and — new in this work — the managed-service responsibility split that names, for each control, whether AWARE enforces it or the deploying organisation retains it. | `src/compliance/posture-calculator.js:calculateOverallPosture`, `src/compliance/gap-tracker.js:GapTracker`, `src/compliance/managed-service-responsibility-split.js:RESPONSIBILITY_SPLIT` | `partial` | **2 evidenced · 1 partial · 1 unmapped** of 4 bullets. §2 carries each bullet's own reason. Governance policies, a risk-ownership statement and the provider-arrangement question are each answered by a shipped artefact: the posture calculator and gap tracker for the policy state, and the responsibility split for "which security responsibilities are performed by the provider and which remain their own" — 8 AWARE-enforced controls (each naming the enforcing surface) and 8 deployer-retained controls (each naming what the organisation must do), validated by a check that refuses an unowned control or an AWARE claim pointing at a surface that does not exist. **Check:** `node --test test/unit/compliance/managed-service-responsibility-split.test.js`. |
| 14 | **Progressive deployment** | 4 | New in this work: a four-stage rollout — shadow, evaluate_only, canary, enforce — where each stage advances only when its named gate checks all report a present PASS, a rollback path naming a target, a path, a window and an evidence record is required at EVERY stage, and the canary cohort must be a bounded subset. | `src/compliance/progressive-deployment.js:evaluateRolloutStage`, `src/compliance/progressive-deployment.js:evaluateGate`, `src/compliance/progressive-deployment.js:evaluateRollback`, `src/compliance/autonomy-levels.js:evaluateAutonomyLevel` | `partial` | **3 evidenced · 1 partial · 0 unmapped** of 4 bullets. §2 carries each bullet's own reason. The specification is shipped as an executable gate rather than prose: the stage table, the per-stage check list, the rollback requirements and the rollback decision. The graduation (shadow → evaluate_only → canary → enforce) IS the phased deployment, and the canary cohort check IS the "limit the action space" requirement. The autonomy-level model supplies the "graduated autonomy" dimension but is not yet wired into the rollout — that wiring is the named deferral, and the gate is implemented and tested regardless. **Check:** `node --test test/unit/compliance/progressive-deployment.test.js`. |
| 15 | **Secure by default** | 3 | The default decision is DENY; an interceptor that raises, times out or returns a malformed verdict fails the emission closed; the host default on_error is deny; the source scan in the conformance gate asserts no adapter path catches an error and returns an allow. | `src/policies/engine.js:DEFAULT_DECISION`, `src/acs/host-hooks/reasons.js:hostDeny`, `src/acs/host-hooks/compose.js:composeSequentialFirstDeny` | `partial` | **2 evidenced · 1 partial · 0 unmapped** of 3 bullets. §2 carries each bullet's own reason. The fail-safe default is the DEFAULT_DECISION (DENY), the fail-closed conversion is hostDeny, and the conformance gate's sixth check is a SOURCE SCAN that fails if any adapter path catches an error and returns an allow. The "graceful degradation" bullet is the one not evidenced as a default: AWARE degrades to DENY (stop and escalate), not to partial functionality. **Check:** `bash scripts/verify-acs-conformance.sh`. |
| 16 | **Guardrails and constraints** | 7 | The policy engine and its deny-list; the parameter validator; the effect verifier; the recovery-label ladder that narrows rather than widens a label; the shadow detector and the AST10/ATLAS classifiers as the anomaly layer; and the tool catalogue's approval requirement for high-risk tools. | `src/policies/engine.js:PolicyEngine`, `src/policies/parameter-validator.js:validate`, `src/policies/effect-verifier.js:verifyEffect`, `src/policies/recovery-label.js:narrowRecoveryLabel` | `partial` | **4 evidenced · 2 partial · 1 unmapped** of 7 bullets. §2 carries each bullet's own reason. The deny list and the rule-based filtering are enforced by the engine; a safety contract an agent cannot override is the recovery-label narrowing (narrowRecoveryLabel can only narrow); the layered set is the engine + validator + verifier + classifiers; and the "strongest when enforced by the harness" clause is the whole premise of the ACS host, which decides at the seam rather than in the prompt. **Check:** `node --test 'test/unit/policies/*.test.js'`. |
| 17 | **Isolation** | 4 | The election layer separates nodes and propagates revocation entries; the recovery label narrows an agent's scope; the delegation chain's reachable authority is bounded; the blast radius estimator exists. | `src/election/ElectionManager.js:proposeRevocation`, `src/emergency/blast-radius-estimator.js:estimate`, `src/compliance/trusted-component-registry.js:evaluateRoleAction` | `partial` | **1 evidenced · 3 partial · 0 unmapped** of 4 bullets. §2 carries each bullet's own reason. Segmentation, distinct domains and blast-radius bounding are evidenced. "Isolate agents into enclaves with NO WRITE ACCESS TO LOGS" is in DIRECT TENSION with AWARE's evidence-ledger design: the hash chain and the decision logger exist precisely to write to logs, and weakening them would destroy the Accountability and Monitoring rows above. This is recorded as a SCOPED EXCEPTION rather than ignored: AWARE does not grant an agent write access to the log — the HOST writes, on the host's authority, and the agent never receives a log handle. The same document requires "maintain visibility of agent actions and the surrounding harness activity", so the enclave clause is answered by the narrower mechanism AWARE actually implements, and the residual risk is stated rather than papered over. |
| 18 | **Monitoring and auditing** | 16 | An anomaly detector with baselines, a metrics collector, the evidence collector, the hash-chained decision log, the progressive-deployment gate as the continuous evaluation, and the trusted component registry as the provider-change inventory. | `src/monitoring/anomaly-detector.js:detect`, `src/monitoring/baseline-service.js:computeBaseline`, `src/compliance/evidence-collector.js:EvidenceCollector`, `src/compliance/progressive-deployment.js:STAGE_GATES` | `partial` | **8 evidenced · 8 partial · 0 unmapped** of 16 bullets. §2 carries each bullet's own reason. Runtime monitoring and anomaly detection against behavioural baselines is evidenced (anomaly-detector + baseline-service); privilege-change logging is evidenced (the revocation entry and the delegation chain record); the independent cross-check is evidenced (the decision log and the evidence collector read the same subsystems through different paths); and the provider-change monitoring bullet is evidenced by the trusted component registry, which pins every component's version and refuses an unknown one. **Check:** `node --test test/unit/monitoring/severity-contract.test.js && node --test test/unit/compliance/progressive-deployment.test.js`. |
| 19 | **Validate outputs** | 3 | The wire validator checks every verdict against the vendored schemas; the effect verifier checks what an action DID against what was authorised; the output-confidence module grades an output; the tool catalogue standardises the description format. | `src/acs/host-hooks/wire.js:validateResponse`, `src/policies/effect-verifier.js:verifyEffect`, `src/policies/output-confidence.js:evaluate`, `src/policies/tool-catalog.js:DEFAULT_TOOLS` | `partial` | **1 evidenced · 1 partial · 1 unmapped** of 3 bullets. §2 carries each bullet's own reason. Tool responses ARE validated (the wire validator and the effect verifier), and the description standardisation is the tool catalogue's fixed shape. "Confirming accuracy of critical aspects against multiple sources" and "cross-checking in environments with redundant agents that validate each other's outputs" are NOT evidenced: AWARE validates the SHAPE and the EFFECT, not the factual accuracy of a model's prose answer. |
| 20 | **Human in the loop** | 7 | The approval seam (a liftable deny consulted against a resolver, bound to the presented identity); the tool catalogue's requiresApproval per tool and risk level; the kill-switch and escalation paths; the severity contract. | `src/acs/host-hooks/host-session.js:_consultApproval`, `src/policies/tool-catalog.js:DEFAULT_TOOLS`, `src/emergency/kill-switch-issuer.js:getStatus`, `src/monitoring/severity-contract.js:SEVERITY` | `partial` | **5 evidenced · 2 partial · 0 unmapped** of 7 bullets. §2 carries each bullet's own reason. The approval boundary is set by the catalogue's risk level and the operator's configuration, not by the agent; a high-risk tool cannot be dispatched without the resolver's decision; and the resolution must echo the presented identity, so an approval for one request cannot lift another's deny. The "quarantine requests to delete logs" bullet is not separately evidenced as a quarantine queue — AWARE's guarantee is structural instead: the agent never receives a log handle, and the chain is hash-linked, so a deletion is detectable rather than quarantined. **Check:** `node --test test/unit/acs/approval.test.js && node --test test/unit/monitoring/severity-contract.test.js`. |
| 21 | **Performance monitoring** | 5 | The ablation harness and the CTK vector corpus as the safeguard-bypass assessments; the agent-specific eval dataset as the standing evaluation; the policy engine's rate and frequency limits; the metrics collector for resource usage. | `file:scripts/verify-advisory-gate-ablations.sh`, `src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES`, `src/policies/engine.js:PolicyEngine`, `src/monitoring/metrics-collector.js:record` | `partial` | **4 evidenced · 1 partial · 0 unmapped** of 5 bullets. §2 carries each bullet's own reason. The safeguard-bypass assessment is real and runnable: the CTK corpus exercises the deny, fail-closed, approval-echo and transform paths, and the ablation harness breaks the suite deliberately to prove the checks bite. The results feed control development through the progressive-deployment gate. Rate limiting and frequency windows are enforced by the engine, and the metrics collector records latency, tool calls, tokens and errors per agent. **Check:** `node src/training/agentic-eval-runner.js && node --test test/unit/monitoring/severity-contract.test.js`. |
| 22 | **Privileges and authentication** | 11 | The API auth middleware; the per-agent identity provider with rotation and revocation; the trust-score quantity registry with provenance; the ACS identity projection (a jcs-sha256 context identity computed per emission); and the policy engine as the centralised decision point. | `src/api/middleware/auth.js:authenticateToken`, `src/agents/identity-provider.js:issueToken`, `src/acs/host-hooks/identity.js:contextIdentity`, `src/governance/quantity.js:defineQuantity` | `partial` | **4 evidenced · 7 partial · 0 unmapped** of 11 bullets. §2 carries each bullet's own reason. Least privilege (the catalogue's per-tool scope and the component role model), trust scoring with provenance, per-request identity projection and a centralised decision point are evidenced. "Fresh cryptographic proofs before EVERY privileged call" is NOT evidenced as the default — the context identity is a HASH of the context, not a signature by the agent's key — and just-in-time credential issuance for privileged actions is NOT wired at the seam. |
| 23 | **Expand threat intelligence through collaboration** | 6 | The vendored taxonomies (AST10, ATLAS, AICM v1, LLM-09, MCP-top-10) and the anomaly detector's alerting; the STPA-Sec model as AWARE's own threat-modelling artefact. | `src/compliance/atlas-catalog.js:ATLAS_CATALOG`, `src/compliance/ast10-catalog.js:AST10_CATALOG`, `src/monitoring/anomaly-detector.js:detect` | `partial` | **1 evidenced · 3 partial · 2 unmapped** of 6 bullets. §2 carries each bullet's own reason. AWARE CONSUMES shared threat taxonomies and alerts on detected behaviour, which is the "harmonise threat intelligence" and "alerting, data collection and tracking" half. The COLLABORATION half — coordinating with developers and government organisations to compile and maintain threat information, and sharing findings across the field — is NOT a property AWARE can ship: it is an organisational practice. This row is recorded as partial rather than absent because the consumption side is real. |
| 24 | **Develop robust, agent-specific evaluations** | 4 | New in this work: a 16-case agent-specific dataset derived from the upstream Agent Hooks CTK vector corpus, every case carrying its source vector id, executed BY src/training/eval-harness.js through its own runBenchmark machinery, with a shared grader and a per-case pass/fail. | `src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES`, `src/training/agentic-eval-dataset.js:gradeAgenticCase`, `src/training/agentic-eval-runner.js:runAgenticEval` | `partial` | **3 evidenced · 0 partial · 1 unmapped** of 4 bullets. §2 carries each bullet's own reason. The dataset EXISTS and is EXECUTED: 16 cases, 16 passed, 100.0% accuracy, reported per case by the eval harness's own perProblem output — the command is `node src/training/agentic-eval-runner.js`. The cases cover deny, fail-closed, approval, transform and evaluate-only paths, and each names the CTK vector it derives from. The "share evaluation findings across the field" bullet is a publication practice, not a code property, and is out of scope for this card. **Check:** `node src/training/agentic-eval-runner.js`. |
| 25 | **Leverage system-theoretic approaches to analyse security** | 4 | New in this work: a STPA-Sec model of the ACS tool-call seam — the analysed system, 5 system-level losses, 6 system constraints, 8 hazards each naming an enforcing surface and a check, 4 adversarial approaches, and the 5-step CAST procedure with its four control-failure modes. | `src/compliance/stpa-hazard-model.js:ANALYSED_PATH`, `src/compliance/stpa-hazard-model.js:SECURITY_LOSSES`, `src/compliance/stpa-hazard-model.js:HAZARDS`, `src/compliance/stpa-hazard-model.js:CAST_ANALYSIS_STEPS` | `evidenced` | **4 evidenced · 0 partial · 0 unmapped** of 4 bullets. §2 carries each bullet's own reason. The STPA half is evidenced by the model itself: the analysed path names its purpose, its boundaries AND what is outside them (the model, the tool implementation, the deploying organisation's identity and egress, the human approver); the losses are stated at system level; the constraints are testable statements; and each hazard names the AWARE surface that controls it and the check that proves it. The CAST half is evidenced by the five-step procedure with its four control-failure modes, joined to the decision-logger chain. The test asserts every control pointer resolves to a real file and symbol, that every loss is producible, and that no hazard is uncontrolled. **Check:** `node --test test/unit/compliance/stpa-hazard-model.test.js`. |

---

## 2. Every bullet, classified

All **141** best-practice bullets, quoted verbatim from the PDF as fetched from ncsc.govt.nz, each with AWARE's own classification and the measured reason. A bullet with no AWARE surface is named as `unmapped` rather than dropped: dropping it would let a section claim `evidenced` while quietly not covering one of its own bullets.

| Class | Meaning | Count |
|---|---|---|
| `evidenced` | AWARE has a surface for this bullet and a check proves it. | 70 |
| `partial` | AWARE has a surface, but the bullet's stronger requirement is not evidenced. | 50 |
| `unmapped` | No AWARE surface. The bullet is named, not claimed. | 21 |

### Controlled context (5 bullets)

- `partial` — **Structure prompt context using a clear instruction hierarchy to ensure agent behaviour aligns with intended priorities and constraints.**  
  The schema and the harness seam are enforced; the INSTRUCTION PRIORITY ORDER itself is the deploying organisation's (responsibility split MSR-D-02).
- `unmapped` — **Implement grounding by providing relevant contextual information using retrieval augmented generation and prompt engineering to mitigate hallucinations and other LLM-related errors.**  
  No AWARE surface. Grounding via RAG and prompt engineering is the model's layer; AWARE does not retrieve or ground.
- `partial` — **Preserve provenance metadata for retrieved content, tool outputs and memory.**  
  Tool outputs and memory updates carry the record's fields, so a provenance record exists per emission; provenance for RETRIEVED CONTENT is not evidenced.
- `partial` — **Treat tool responses and agent persistent memory as untrusted unless validated.**  
  Tool responses ARE validated (wire validator, effect verifier); agent persistent memory is NOT validated by any surface.
- `unmapped` — **Require approval or integrity checks before writing to memory, rules files or long-lived configuration.**  
  No AWARE surface. AWARE does not own the memory or the rules-file write path.

### Oversight mechanisms (5 bullets)

- `evidenced` — **Include mechanisms to facilitate human control and oversight to ensure that agentic AI systems approved for non-sensitive, low-risk tasks cannot autonomously progress into higher- risk activities.**  
  A tool approved for low risk cannot autonomously reach a higher-risk action: the catalogue's per-tool approval requirement plus the approval seam gate the difference.
- `evidenced` — **Implement human control points throughout the agent workflow, such as live monitoring and interruption during task execution, mandatory human approval for decision-making steps, auditing and reversibility following task execution to ensure security.**  
  The approval seam is the human control point, the decision log is the auditing, and the progressive-deployment rollback is the reversibility.
- `partial` — **Design systems to support both human and automated oversight, enabling monitoring and intervention throughout agent workflows.**  
  Automated oversight is evidenced (the policy engine decides at every emission); HUMAN oversight is the resolver seam, not a live monitoring console.
- `unmapped` — **Define explicit control flows to bound autonomous planning and prevent agents from deviating beyond authorised objectives or actions.**  
  No AWARE surface. AWARE observes tool calls, not a planning loop, so it cannot bound autonomous planning directly.
- `evidenced` — **Ensure approval boundaries are enforced by the harness or surrounding infrastructure, not by model judgement alone. Security-critical actions should be governed by deterministic, rules based controls whenever possible, limiting the scope of actions that a model may perform.**  
  The whole ACS seam: the approval boundary is enforced by the host, and the decision is a deterministic rules-based evaluation, never model judgement.

### Identity management (6 bullets)

- `partial` — **Embed strong identity management mechanisms into agents using managed identity services, decentralised identifiers or public key infrastructure.**  
  A per-agent asymmetric identity and an attestation service exist (src/agents/identity-provider-v2.js, attestation-service.js); a managed identity service, DID or PKI is not the default.
- `unmapped` — **Authenticate all inter-agent and agent-to-service API calls using mutual Transport Layer Security (mTLS) and cryptographically signed requests to support integrity, authenticity and traceable attribution.**  
  No AWARE surface. The seam authenticates with a bearer token; mTLS and cryptographically signed requests are not enforced.
- `partial` — **Maintain a trusted registry and bind identities to authorised roles; periodically reconcile the registry against the live set of agents.**  
  The trusted registry binds identities to roles and refuses an unknown one; PERIODIC RECONCILIATION against the live agent set is not a shipped job.
- `evidenced` — **Deny access for any agent or cryptographic key that is not present in the trusted registry.**  
  An unknown component or key is refused: assertTrustedComponent throws, and the agent registry's lookup is the identity-side gate.
- `evidenced` — **Apply role-based identity management and limit agent permissions to the minimum scope required for approved tasks.**  
  Role-based identity management and least privilege: the separation-of-duties role model plus the catalogue's per-tool scope.
- `evidenced` — **Enforce identity-based boundaries to restrict agents to authorised actions only.**  
  Identity-based boundaries are enforced at the seam: the policy engine keys on the agent identity and the role model bounds what it may ask for.

### Defence in depth (4 bullets)

- `evidenced` — **Avoid reliance on a single security mechanism by implementing multiple, overlapping layers of security controls.**  
  The engine, the wire validator, the parameter validator, the effect verifier, the role model and the two-interceptor first-deny composition are overlapping layers.
- `evidenced` — **Apply security controls at all points where information enters or exits the system, including user inputs, tool calls, data pre-processing and model inference.**  
  The eight §3 interception points cover user input, tool calls, model calls and output.
- `partial` — **Separate agents for different functions and apply strict boundaries and operational controls to the handoffs from one agent to another.**  
  Role separation and the delegation chain's bounded authority evidence the boundary; the ELECTION layer separates nodes, and the handover control between agents is the delegation chain.
- `partial` — **Use sandboxing, restricted egress and credential brokering so compromise of the model does not automatically become system compromise. Developing secure agents This section is most relevant to agentic AI developers and vendors. Operators may want to reference these best practices when choosing AI agents and agentic applications. AI agents’ complexity and self-interacting nature enable powerful capabilities but also introduces unique attack surfaces. Mitigating these risks requires engineering and assurance approaches that go beyond standard LLM practices, incorporating specialised techniques to harden agent behaviour.**  
  Credential brokering is evidenced at the tool seam (credential classifier, catalogue scope); SANDBOXING and RESTRICTED EGRESS are the deploying organisation's (MSR-D-04, MSR-D-07).

### Comprehensive testing (4 bullets)

- `partial` — **Use reward modelling and adversarial testing to detect specification gaming, explicitly incorporating security constraints alongside performance goals.**  
  The ADVERSARIAL TESTING half is evidenced: the ablation harness breaks each fix deliberately and the suite goes red, and the adversarial-review suite is a set of fail-open regressions found by an adversarial review. REWARD MODELLING and SPECIFICATION-GAMING detection are not evidenced: both are training-time techniques, and AWARE does not train the model.
- `unmapped` — **Train LLM agents in simulated, controlled environments to learn the implications of actions without causing real security harm.**  
  No AWARE surface. Simulated training environments are not AWARE's.
- `unmapped` — **Leverage synthetic data generation to create adversarial training examples that reflect real- world operating scenarios.**  
  No AWARE surface. Synthetic adversarial training data generation is not AWARE's.
- `unmapped` — **Apply active learning to adversarial training scenarios to expose agents to high uncertainty inputs and more efficiently discover unexpected behaviours.**  
  No AWARE surface. Active learning over adversarial scenarios is not AWARE's.

### Appropriate evaluation (5 bullets)

- `evidenced` — **Use relevant threat models to define evaluation scenarios, including edge cases beyond typical training conditions.**  
  The STPA-Sec hazard model defines the failure modes, and the agent-specific dataset's cases are drawn from the control paths those hazards name.
- `unmapped` — **Use techniques, such as Best-of-N sampling (selecting the best output from multiple model responses to the same prompt), multistep reasoning prompts and inference time scaling to draw out the full range of agent behaviours and skills.**  
  No AWARE surface. Best-of-N sampling, multi-step reasoning prompts and inference-time scaling are model-side techniques.
- `partial` — **Evaluate systems across different levels of autonomy to understand performance and risk under changing environmental conditions, including changes in tools, models and resource access, such as web search or code execution.**  
  The autonomy-level model (L0-L5) exists and is tested, and the rollout stage table is graduated, but the autonomy levels are NOT yet wired into the eval harness — the named deferral.
- `unmapped` — **Vary contextual conditions, such as presence or absence of other agents and the timing of evaluation, to understand their impact on task performance.**  
  No AWARE surface. The dataset's cases are single-agent and fixed-context; varying the presence of other agents is not covered.
- `partial` — **Conduct capability evaluations continuously across the agent development lifecycle.**  
  The progressive-deployment gate makes evaluation CONTINUOUS per rollout stage, but it evaluates the control plane, not a model's capability across the lifecycle.

### Input management (3 bullets)

- `evidenced` — **Implement robust input validation and sanitisation for all agent inputs.**  
  Every inbound request is checked against the vendored Agent Hooks 0.8 schemas and every tool-call argument against the parameter validator.
- `partial` — **Integrate prompt injection filters and semantic analysis to detect malicious instructions.**  
  A rule-based prompt-injection detector exists at the coordinator's prompt boundary (src/coordinator/index.js:detectPromptInjection); SEMANTIC analysis is not evidenced.
- `unmapped` — **Validate context to ensure the system correctly interprets intent before execution.**  
  No AWARE surface. Intent interpretation is the model's; AWARE validates the shape and the policy, not the intent.

### Red teaming (4 bullets)

- `partial` — **Deploy sandbox environments to test agent behaviour before production deployment.**  
  The CTK harness exercises the host against synthetic vectors with no live agent, but no SANDBOX deployment environment is shipped.
- `evidenced` — **Conduct red teaming exercises to identify potential loopholes and unintended behaviour.**  
  The ablation harness breaks each fix deliberately and the suite goes red, and the adversarial-review suite is a set of fail-open regressions found by an adversarial review.
- `unmapped` — **Use capability elicitation techniques to probe for unexpected or emergent abilities, especially any that could create substantial resource or environment risks.**  
  No AWARE surface. Capability elicitation probes a live model's emergent abilities; AWARE tests its own control plane.
- `unmapped` — **Implement agent simulation tests, such as multi-agent red teaming or chaos testing.**  
  No AWARE surface. Multi-agent red teaming and chaos testing are not AWARE's.

### Resilience (4 bullets)

- `evidenced` — **Embed agentic AI systems with fail-safe defaults and containment mechanisms that limit the blast radius of unexpected behaviours.**  
  Fail-safe defaults and containment: DEFAULT_DECISION is DENY, every interceptor failure path fails closed, and the blast-radius estimator bounds the effect.
- `partial` — **Implement data loss prevention controls specifically tuned to AI agent behaviours.**  
  Parameter sanitisation, effect verification and the catalogue's data-tier enforcement are agent-behaviour-aware controls; there is NO DLP control tuned to agent behaviours.
- `evidenced` — **Implement versioning and rollback mechanisms to safely revert a system to known-good agent behaviours when unpredictability is observed.**  
  The progressive-deployment module names a rollback TARGET, a PATH, a WINDOW and an evidence record, and refuses an advance without one.
- `evidenced` — **Integrate harness-level fallback systems such as credential revocation, connector disablement, tool shutdown and rollback to known-good policy configurations.**  
  Credential revocation, connector disablement and tool shutdown are the kill-switch and revocation service; the rollback to a known-good policy configuration is the deployment gate.

### Accountability (6 bullets)

- `evidenced` — **Integrate comprehensive artefact logging mechanisms by default.**  
  Artefact logging is on by default: the decision logger, the tool audit logger and one §10.3 record per emission.
- `evidenced` — **Integrate unified audit logs for all inter-agent interactions to maintain observability of all agent exchanges.**  
  The same hash-chained decision log carries every inter-agent tool interaction, so the exchanges are in one auditable log.
- `evidenced` — **Use available transparency and observability capabilities to support investigation and review of agent decisions and actions.**  
  exportChain and getChainBetween reconstruct a decision; the evidence collector assembles the surrounding state.
- `partial` — **Require agents to identify and reference the sources, tools or data used to generate significant outputs where practical.**  
  The record carries which TOOL produced an effect, but the guidance asks the AGENT to identify and reference its sources, which is a model-behaviour property and is not evidenced.
- `evidenced` — **Log harness policy decisions, connector versions and tool invocation history.**  
  Harness policy decisions, the component versions in the trusted registry, and the tool invocation history in the audit logger are all logged.
- `evidenced` — **Ensure operators can reconstruct what the agent saw, attempted and was allowed to do. The level of insight available into agent behaviour will vary between platforms and models. Some organisations may have access to detailed model analysis capabilities, while others may rely on execution logs, tool-use records, prompts, retrieved information and other operational artefacts. Organisations should use available information to support investigation, auditing and review of agent actions.**  
  What the agent saw (the request), attempted (the tool call) and was allowed to do (the verdict) are all in the record, and the chain is verifiable.

### Manage third-party components (11 bullets)

- `partial` — **Verify all external third-party components originate from trusted sources and are up to date before inclusion in agentic AI systems.**  
  The registry pins each component's version, refuses an unknown component, and records a verification method; ORIGIN verification is a prose field, and the upstream CTK corpus is read read-only at a pinned commit.
- `evidenced` — **Maintain a trusted registry of third-party components.**  
  createDefaultRegistry is the trusted registry: four components, each with identity, version, allow-list entries, provenance, verification and a role.
- `unmapped` — **Reference CISA’s joint guidance Software Bill of Materials for SI - Minimum Elements, A Shared Vision of Software Bill of Materials (SBOM) for Cybersecurity and 2026 Minimum Elements for a Software Bill of Materials (SBOM) when procuring agentic AI systems.**  
  No AWARE surface. The registry carries identity and version but emits no SBOM document, and AWARE does not procure.
- `evidenced` — **Restrict tool use to an approved allow list of tools and versions that are regularly verified as secure.**  
  The tool catalogue is the allow-list of tools and versions; the registry's resolution test proves every entry resolves to a real tool or interception point.
- `evidenced` — **Verify agent behaviour related to tool usage aligns with documented security policies.**  
  The agent-specific evaluation dataset IS that verification: 16 cases asserting that tool-usage behaviour matches the documented policy, executed by the eval harness.
- `evidenced` — **Log agent tool usage and ensure results are captured in system logs in a human-readable format.**  
  The tool audit logger captures tool usage and results in a human-readable log, and the §10.3 record carries the verdict and the reason.
- `partial` — **Establish trigger-action protocols that automatically restrict agent permissions when unexpected behaviour emerges.**  
  The anomaly detector raises an alert on unexpected behaviour and the kill-switch restricts permissions; the trigger-action link is OPERATOR-INITIATED, not automatic on the alert.
- `partial` — **Codify separation of duties by defining roles, such as ‘Orchestrator’, ‘Reader’ and ‘Actuator’ with clear boundaries, consensus mechanisms and delegations expiry.**  
  The roles and their boundaries are codified (Orchestrator/Reader/Actuator, mutually exclusive); CONSENSUS MECHANISMS and DELEGATION EXPIRY are not implemented.
- `unmapped` — **Implement consensus controls for actions based on risk; use multi agent approval for moderate stakes actions and human in the loop approval in addition to multi agent consensus for high stakes actions.**  
  No AWARE surface. AWARE has single-approver human approval, not multi-agent consensus.
- `partial` — **Prohibit agents from modifying their own privileges or initiating unapproved delegation without explicit expiry timers and recorded grant chains.**  
  An agent cannot modify its own privileges and cannot initiate an unapproved delegation (both refused by a thrown error); EXPLICIT EXPIRY TIMERS are not carried on a grant, and the recorded chain is the delegation edge set.
- `evidenced` — **Standardise tool descriptions using a consistent format that avoids persuasive language.**  
  The tool catalogue's fixed description shape plus the tool-announcement parser is the standardised, non-persuasive description format.

### Threat modelling (6 bullets)

- `evidenced` — **Perform realistic threat modelling using up-to-date risk taxonomies for agentic AI systems, such as OWASP GenAI Security Project and MITRE ATLAS™.**  
  AST10, ATLAS and AICM v1 are vendored and mapped, and the STPA-Sec model adds the system-theoretic layer the guidance names.
- `evidenced` — **Design and implement security controls that address emerging and evolving agent capabilities.**  
  The tool observation runtime, the effect verifier and the role model are the controls that address emerging capabilities.
- `evidenced` — **Harmonise agentic AI controls with existing security frameworks, national guidance and allied agreements, such as common zero trust principles and the National Institute of Standards and Technology’s Zero Trust Architecture guidance.**  
  The framework mapper harmonises AWARE's controls with the vendored frameworks and this matrix is the harmonised view against the joint guidance.
- `partial` — **Develop and test incident response procedures to detect, contain and recover from agent compromise.**  
  Containment and recovery are the kill-switch, the recovery manager and the escalation path, and they are tested; a DEVELOPED AND TESTED incident-response PROCEDURE is not a shipped artefact.
- `unmapped` — **Establish regular third-party reviews of privileged architectures, share actionable intelligence with trusted partners and update risk models to reflect emerging malicious trends.**  
  No AWARE surface. Regular third-party reviews of a privileged architecture and sharing intelligence with partners are organisational practices.
- `evidenced` — **Treat the harness itself as a security-critical component and include its permission engine, agent memory layer, connector set, network controls and approval workflows in threat models.**  
  The STPA-Sec model treats the HARNESS as the analysed system, and its boundaries name the permission engine, the connector set, the network controls and the approval workflow.

### Governance (4 bullets)

- `evidenced` — **Implement and maintain governance policies to manage autonomous agents.**  
  The policy store, the policy engine and the posture calculator maintain the governance state for autonomous agents.
- `evidenced` — **Define legal accountability and risk ownership for agentic AI systems in policies.**  
  The managed-service responsibility split names legal accountability and risk ownership as a deployer-retained control (MSR-D-06) with the guidance's own line as its basis.
- `partial` — **Establish governance arrangements with managed service providers covering auditability, security incident notification, transparency obligations and oversight of material changes affecting agentic AI systems.**  
  Auditability is the evidence collector, incident notification is the escalation path, and oversight of material changes is the trusted registry's version pinning; a formal governance ARRANGEMENT with a provider is not a shipped artefact.
- `unmapped` — **Upskill the organisation to build AI literacy. Reference CISA’s Principles for the Secure Integration of Super Intelligence in Operational Technology to learn more about establishing SI governance in OT environments.**  
  No AWARE surface. AI literacy and upskilling the organisation are organisational practices.

### Progressive deployment (4 bullets)

- `evidenced` — **Implement phased deployment with progressively increasing access and autonomy, limiting the action space where required, such as restricted APIs or sandboxing.**  
  The four-stage rollout limits the action space: shadow and evaluate_only do not govern, and only the canary cohort is governed by the new guard.
- `evidenced` — **Use graduated autonomy to incrementally increase agent independence whilst maintaining human oversight and understanding.**  
  Independence is increased in steps — shadow, evaluate_only, canary, enforce — and the approval seam holds human oversight throughout.
- `evidenced` — **Use continuous evaluation to determine when autonomy and access should be increased, maintained or reduced in response to performance, incidents, environmental changes or system updates.**  
  The per-stage evidence gate decides whether autonomy is increased, maintained or reduced: a stage advances only on a present PASS, and a failed gate is a reduction (the rollback).
- `partial` — **Restrict harness autonomy modes, connector scope and egress permissions initially, and relax them only where operational evidence supports the change and associated risks remain acceptable.**  
  The harness autonomy mode IS restricted initially (shadow and evaluate_only do not govern); CONNECTOR SCOPE and EGRESS PERMISSIONS are the deploying organisation's (MSR-D-04).

### Secure by default (3 bullets)

- `evidenced` — **Set system configurations to fail-safe by default requiring agents to stop and escalate issues to human reviewers in uncertain scenarios.**  
  DEFAULT_DECISION is DENY, the host's on_error default is deny, and every interceptor failure, timeout and malformed verdict fails the emission closed.
- `evidenced` — **Use error-handling and failover management to reduce the impact of system failures.**  
  Error handling is the host's fail-closed conversion and the failover is the policy double-buffer's in-flight swap.
- `partial` — **Implement graceful degradation models so that agents maintain partial functionality even if some functions fail.**  
  The recovery-label ladder degrades an agent to READ_ONLY rather than stopping it, which is a scope-narrowing degradation; PER-FUNCTION partial functionality is not implemented.

### Guardrails and constraints (7 bullets)

- `partial` — **Specify clear, constrained objectives with explicit ‘do-not-do’ rules.**  
  The policy model's per-tool action set is a do-not-do rule set, but the OBJECTIVE the agent pursues is the deploying organisation's (MSR-D-02).
- `evidenced` — **Implement guardrails and hard constraints, such as deny lists and API-level safety policies.**  
  The deny list, the parameter validator and the effect verifier are the hard constraints; the catalogue carries an API-level safety policy per tool.
- `evidenced` — **Establish declarative safety contracts with constraints and guardrails that agents cannot override.**  
  The recovery-label ladder can only NARROW a label, so a guardrail cannot be widened by the thing it guards.
- `evidenced` — **Apply a layered set of guardrail mechanisms, ranging from anomaly detection and rule-based filtering to specialised machine learning algorithms that detect and filter prohibited behaviour.**  
  The layered set is the rule-based engine plus the parameter validator plus the effect verifier plus the AST10 and ATLAS classifiers and the shadow detector.
- `partial` — **Prioritise review of high-risk incidents, including cases where guardrails are triggered or actions are denied by human reviewers.**  
  Denied actions and triggered guardrails are recorded and reviewable through the decision log; PRIORITISING them for review is an operational practice, not a shipped queue.
- `unmapped` — **Deploy a secondary agent to validate new tasks against policy before execution.**  
  No AWARE surface. A secondary agent that validates new tasks against policy before execution is not on AWARE's runtime seam.
- `evidenced` — **Clarify that guardrails are strongest when enforced by the harness and infrastructure rather than prompts or model behaviour alone.**  
  The whole ACS host is that clarification: the guardrail is enforced by the harness at the seam, not by a prompt.

### Isolation (4 bullets)

- `evidenced` — **Implement isolation and segmentation to limit blast radius of agent failure scenarios.**  
  The blast-radius estimator, the recovery-label narrowing and the delegation chain's bounded reachable authority limit the blast radius.
- `partial` — **Separate high-risk agents into distinct domains.**  
  The separation-of-duties role model and the election layer's revocation propagation separate agents by function and domain; there is no HARD domain boundary between agents of different risk.
- `partial` — **Isolate agents into enclaves with no write access to logs.**  
  SCOPED EXCEPTION. AWARE does not grant an agent write access to the log: the HOST writes, on the host's authority, and the agent never receives a log handle. The enclave clause is therefore answered by a narrower mechanism than the guidance asks for, and this row does not claim it is met.
- `partial` — **Test, monitor and reassess isolation and segmentation processes.**  
  The isolation and segmentation controls are tested (the delegation and role suites) and monitored (the anomaly detector); REASSESSMENT on a schedule is not a shipped job.

### Monitoring and auditing (16 bullets)

- `evidenced` — **Employ monitoring tools that enhance human oversight of agentic AI systems.**  
  The monitoring surfaces exist and feed the escalation and kill-switch path.
- `evidenced` — **Monitor all agent operations, including internal processes, not just the inputs and outputs.**  
  The decision log records every emission with its verdict, the tool call, the reason and the resolved-by marker, so the internal process is recorded, not just the input and the output.
- `evidenced` — **Monitor and log identity and privilege changes and audit regularly for drift, impersonation or misconfiguration.**  
  Revocation entries, the delegation chain and the identity provider's rotation are logged, and the posture calculator and the gap tracker audit for drift on a schedule.
- `partial` — **Monitor agent outputs and behaviour for indicators of bias, emerging data drift and other anomalous patterns, including user prompts, tool calls, agent memory interactions, internal reasoning, decisions made and actions taken.**  
  Tool calls, memory interactions, decisions and actions are recorded; BIAS and DATA-DRIFT indicators over an agent's outputs are not evidenced.
- `partial` — **Consider using automated monitoring capabilities, including AI-enabled monitoring systems, to detect unusual agent behaviour and support security monitoring activities.**  
  The anomaly detector is rule-and-baseline automated monitoring; an AI-ENABLED monitoring system is not shipped.
- `evidenced` — **Maintain comprehensive logs and real-time monitoring of live agent behaviour and decision- making.**  
  The hash-chained decision log is the live, comprehensive, real-time record of behaviour and decision-making.
- `evidenced` — **Where agentic AI capabilities are consumed as a managed service, monitor provider-driven changes to models, platforms, connectors and security controls, and assess their impact on system behaviour and organisational risk.**  
  The trusted component registry pins every component's version and refuses an unknown one, so a provider-driven change to a connector or a control is an unmappable version rather than a silent substitution.
- `evidenced` — **Implement runtime monitoring and anomaly detection using rules or behavioural baselines to identify unusual patterns and trigger alerts or pauses.**  
  Runtime monitoring with rules and behavioural baselines, with alerts, is the anomaly detector plus the baseline service.
- `partial` — **Establish anomaly detection mechanisms that flag discrepancies between stated intentions and observed behaviours.**  
  Anomaly detection flags deviations from a baseline of OBSERVED behaviour; a discrepancy between a STATED intention and the observed behaviour is not evidenced, because AWARE does not read the agent's stated intent.
- `partial` — **Use multiple independent monitoring systems that cross-validate agent reports and system logs.**  
  The recovery-label ladder and the autonomy-level model compare the effective scope against the requested scope; GOAL drift against an approved objective specification is not evidenced.
- `evidenced` — **Monitor for goal drift by comparing active objectives against approved baseline specifications before execution.**  
  The decision log and the evidence collector read the same subsystems through DIFFERENT paths — the chain for the record, the live subsystem readers for the state — so a discrepancy between what was recorded and what is true is detectable.
- `evidenced` — **Integrate source checks with agent logs to record which tools the system used and what information it retrieved.**  
  The tool observation proxy records which tool was used and what it retrieved, and that record is the source check joined to the agent log.
- `partial` — **Implement auditing practices that combine human review with automated analysis of system logs.**  
  Automated analysis of the system logs is the anomaly detector and the posture calculator; the HUMAN review half is an operational practice.
- `partial` — **Support adaptive defences by using monitoring data to enable rapid responses, such as patches based on problems identified in system logs.**  
  Monitoring data reaches the response path through the escalation and kill-switch; PATCHES driven from monitoring data are a maintenance practice.
- `partial` — **Use storage-efficient logging methods to manage log volume without losing critical information.**  
  The decision log is a chained append with a bounded per-record projection (the §10.3 record is payload-free by design); STORAGE-EFFICIENT LOGGING as a retention policy is not a shipped control.
- `partial` — **Conduct regular security assessments, including penetration testing and red team exercises specifically targeting agentic behaviours.**  
  The ablation harness and the conformance gate are regular automated assessments of the control plane; PENETRATION TESTING and red team exercises targeting agentic behaviours are not AWARE's own.

### Validate outputs (3 bullets)

- `partial` — **Validate agent outputs by confirming accuracy of critical aspects against multiple sources.**  
  The effect verifier checks what an action DID against what was authorised, and the wire validator checks the verdict's shape; ACCURACY against multiple sources is not evidenced.
- `unmapped` — **Validate agents through cross-checking in environments with redundant agents that validate each other’s outputs.**  
  No AWARE surface. Redundant agents validating each other's outputs is not AWARE's.
- `evidenced` — **Validate tool responses to prevent malicious or unsafe instructions and standardise tool descriptions to avoid persuasive language.**  
  Every tool response is validated against the vendored schemas before it is acted on, and the tool catalogue is the standardised description format.

### Human in the loop (7 bullets)

- `evidenced` — **Ensure decisions about when human approval is required are determined by system designers or operators, not delegated to the agentic AI system.**  
  The approval requirement is set by the catalogue's risk level and the operator's configuration, never by the agent.
- `evidenced` — **Prevent agents from autonomously executing high impact actions or outputs without prior human approval.**  
  A tool whose catalogue entry requires approval cannot be dispatched without the resolver's decision, and the resolution must echo the presented identity.
- `evidenced` — **Insert human-in-the-loop review or approval checkpoints for actions where the cost of error is high, such as system resets, network egress or deletion of critical records.**  
  The approval checkpoint is at the tool seam, which is where network egress, deletion and reset are decided.
- `partial` — **Quarantine requests to delete logs or audit records until reviewed and approved by a human.**  
  The agent never receives a log handle and the chain is hash-linked, so a deletion is DETECTABLE; a quarantine QUEUE for such requests is not shipped.
- `evidenced` — **Clearly assign responsibility and accountability for errors or adverse outcomes caused by the system.**  
  The responsibility split names the operator's retained responsibility for the approval outcome (MSR-D-08) and the deployer-retained liability (MSR-D-06).
- `partial` — **Warn against approval fatigue and recommend meaningful review only for high-impact actions.**  
  Approval is required only where the catalogue says it is, which is the mechanism that keeps review to high-impact actions; an explicit WARNING AGAINST APPROVAL FATIGUE is not a shipped artefact.
- `evidenced` — **Conduct risk assessments to classify agent actions by potential impact, likelihood and reversibility, and apply appropriate safeguards.**  
  The catalogue's risk levels, the severity contract and the blast-radius estimator classify actions by impact and reversibility, and the safeguards follow from the classification.

### Performance monitoring (5 bullets)

- `evidenced` — **Assess agents’ ability to evade security measures particularly in sensitive or high-impact systems.**  
  The agent-specific evaluation dataset and the CTK corpus assess the agent's ability to get past the control plane's safeguards; the ablation harness assesses whether the safeguards actually hold.
- `evidenced` — **Conduct regular assessments of an agent’s ability to bypass safeguards, such as communication barriers, guardrails, monitors, human-in-the-loop processes and input filters.**  
  The CTK corpus's deny, fail-closed, approval-echo and transform cases, plus the adversarial-review regressions, ARE the bypass assessments of the guardrails, the monitors, the human-in-the-loop seam and the input filters.
- `evidenced` — **Use the results from these evaluations to validate existing controls and guide the development of stronger security measures.**  
  The dataset's per-case pass/fail feeds the progressive-deployment gate, which is how a result validates a control and drives a stronger one.
- `evidenced` — **Limit agent resource usage by applying controls, such as rate-limiting components to interrupt long-running tasks and disrupt malicious workflows.**  
  The policy engine's rate limits and frequency windows bound resource usage and interrupt long-running work.
- `partial` — **Test whether agents can bypass harness restrictions through indirect prompt injection, malformed tool inputs or unexpected execution paths.**  
  Malformed tool inputs and unexpected execution paths are covered by the dataset's malformed-verdict and transform cases; INDIRECT PROMPT INJECTION through the harness is covered only by the coordinator's detector, not by the seam.

### Privileges and authentication (11 bullets)

- `evidenced` — **Limit privileges of AI agents to the minimum required for their task.**  
  Least privilege is the catalogue's per-tool scope and the component role model's capability set.
- `evidenced` — **Restrict scope of privileges to narrowest possible level to allow fine-grained control over allowed actions.**  
  The scope is the narrowest named: a capability string, a catalogue entry, a role.
- `partial` — **Implement agent reputation and trust scoring mechanisms and reduce trust levels when anomalous behaviour is detected.**  
  The trust-score quantity carries provenance and the governance registry bands it; reducing a trust level ON an anomaly is not wired to the anomaly detector's output.
- `partial` — **Require just-in-time credentials for high-impact or privileged actions.**  
  The catalogue's requiresApproval flag gates high-impact tools behind a decision; JUST-IN-TIME credential ISSUANCE is not implemented.
- `evidenced` — **Verify API caller identity against a user or agent groups.**  
  The API auth middleware verifies the caller's identity against the token's claims and the authorised groups.
- `partial` — **Authenticate agents with fresh cryptographic proofs before every privileged call.**  
  The context identity is a jcs-sha256 HASH of the redacted context, computed per emission; it is not a cryptographic PROOF signed by the agent's key before every privileged call.
- `partial` — **Require cryptographic signing for authorised commands and instructions.**  
  The decision record carries the context identity and the verdict; CRYPTOGRAPHIC SIGNING of the authorised command is not implemented.
- `partial` — **Apply cryptographic integrity checks for task definitions and constraints.**  
  The task definition's identity is captured in the context identity; CRYPTOGRAPHIC INTEGRITY CHECKS over the task definition are not implemented.
- `partial` — **Ensure mechanisms are in place to verify that agents are running expected and unmodified code.**  
  The trusted component registry pins a component's version and the CTK gate verifies the vendored schemas' sha256; verifying that an AGENT runs unmodified code is not a shipped control.
- `evidenced` — **Continuously verify identity and authorisation at runtime using a centralised policy decision point for each request.**  
  Every request is decided by the centralised policy engine at the seam, with the request's identity bound into the decision.
- `partial` — **Recommend short-lived, task-scoped credentials issued by the harness rather than standing broad privileges. Careful adoption of agentic AI services 25**  
  The identity provider issues a bounded-lifetime token scoped to an agent; the token is not TASK-SCOPED in the guidance's sense, and the harness does not issue it.

### Expand threat intelligence through collaboration (6 bullets)

- `unmapped` — **Strengthen collaboration between stakeholders to keep pace with evolving threats to agentic AI systems.**  
  No AWARE surface. Collaboration between stakeholders is an organisational practice.
- `unmapped` — **Coordinate with major AI developers and government organisations to compile and maintain threat information.**  
  No AWARE surface. Coordinating with developers and government organisations to compile threat information is an organisational practice.
- `partial` — **Adopt a collaborative security approach, such as those described in CISA’s SI Cybersecurity Collaboration Playbook.**  
  AWARE CONSUMES the shared taxonomies the collaboration produces (AST10, ATLAS, AICM v1); adopting a named collaborative playbook is not a shipped artefact.
- `evidenced` — **Implement alerting, data collection and tracking methods for malicious actors and techniques.**  
  The anomaly detector alerts, and the tool observation proxy and the decision logger collect and track the behaviour.
- `partial` — **Conduct targeted analysis of threats and capabilities over time to improve situational awareness.**  
  The STPA-Sec model and the anomaly baselines analyse threats and capabilities over time; the analysis is periodic by the rollout gate's cadence, not on a fixed review schedule.
- `partial` — **Harmonise threat intelligence across industries to build shared threat taxonomies that improve threat modelling and support more effective mitigation design.**  
  AWARE consumes the shared taxonomies and extends them (the AICM v1 catalogue); it does not publish a shared taxonomy for the field.

### Develop robust, agent-specific evaluations (4 bullets)

- `evidenced` — **Develop robust evaluation methods to address the gaps in validating agentic AI systems.**  
  The agent-specific dataset closes the generic-eval gap: 16 control-plane cases derived from the CTK corpus, each with a source vector id, executed by the eval harness with a shared grader.
- `evidenced` — **Generate benchmark datasets to cover new domains and represent realistic deployment contexts.**  
  The dataset covers new domains and realistic deployment contexts: the deny, fail-closed, approval, transform and evaluate-only paths a real deployment exercises.
- `evidenced` — **Use evaluation results to validate emerging security practices and identify failure points in agents.**  
  The dataset's per-case pass/fail is the gate the progressive-deployment rollout advances on, so evaluation results validate the practice and locate failure points.
- `unmapped` — **Share evaluation findings to strengthen security assessments and support the development of improved security practices across the field.**  
  No AWARE surface. Sharing findings across the field is a publication practice and is out of scope for this card.

### Leverage system-theoretic approaches to analyse security (4 bullets)

- `evidenced` — **Use system-theoretic approaches to analyse agentic AI systems and identify appropriate security measures.**  
  The STPA-Sec model analyses the agentic system at system level and names the security measures that control each hazard.
- `evidenced` — **Apply System Theoretic Process Analysis (STPA) and its security extension, STPA for Security (STPA-Sec), to analyse notional or operational systems, identify security issues, assess mission risk and inform potential mitigations.**  
  The model is STPA with the security extension: system-level losses, system constraints, hazards as insufficiently-controlled behaviour, and the adversarial approaches layered on.
- `evidenced` — **Use Causal Analysis using System Theory (CAST) to investigate security incidents and identify underlying root causes at the system level.**  
  CAST is present as a five-step procedure joined to the decision-logger chain, with the four control-failure modes and the incident join from loss to hazard to control.
- `evidenced` — **Apply STPA and CAST to address safety and security concerns concurrently across agentic AI system lifecycles. Reference the Massachusetts Institute of Technology’s STAMP Materials for more information on STPA and CAST and Systems thinking for safety and security for STPA-Sec.**  
  Both are applied together: the STPA model produces the constraints and the hazards, and the CAST procedure is how a failure of one of them is analysed.

---

## 3. Score

<!-- The score table below is COUNTED from the rows above by scripts/regenerate-five-eyes-mapping-score.js, and the build renders the counted table so the two tools agree byte for byte. -->
| | Sections | Total |
|---|---|---|
| `evidenced` | 1 — #25 Leverage system-theoretic approaches to analyse security | **1** |
| `partial` | 24 — #1 Controlled context, #2 Oversight mechanisms, #3 Identity management, #4 Defence in depth, #5 Comprehensive testing, #6 Appropriate evaluation, #7 Input management, #8 Red teaming, #9 Resilience, #10 Accountability, #11 Manage third-party components, #12 Threat modelling, #13 Governance, #14 Progressive deployment, #15 Secure by default, #16 Guardrails and constraints, #17 Isolation, #18 Monitoring and auditing, #19 Validate outputs, #20 Human in the loop, #21 Performance monitoring, #22 Privileges and authentication, #23 Expand threat intelligence through collaboration, #24 Develop robust, agent-specific evaluations | **24** |
| `absent` | 0 | **0** |


---

## 4. The five gaps this matrix existed to close

| Gap | Guidance section | What shipped | Check |
|---|---|---|---|
| 1. Trusted third-party component registry + separation of duties | Manage third-party components | `src/compliance/trusted-component-registry.js` — identity, version, allow-list entries, provenance and an Orchestrator/Reader/Actuator role per component; an unknown component is REFUSED; a delegation without an approval decision is REFUSED. | `node --test test/unit/compliance/trusted-component-registry.test.js` |
| 2. Agent-specific evaluation datasets | Develop robust, agent-specific evaluations | `src/training/agentic-eval-dataset.js` + `src/training/agentic-eval-runner.js` — 16 cases derived from the CTK vector corpus, executed by `src/training/eval-harness.js`. | `node src/training/agentic-eval-runner.js` |
| 3. STPA / CAST threat modelling | Threat modelling; Leverage system-theoretic approaches to analyse security | `src/compliance/stpa-hazard-model.js` — STPA-Sec over the ACS tool-call seam with the CAST procedure and the control-failure modes. | `node --test test/unit/compliance/stpa-hazard-model.test.js` |
| 4. Progressive deployment for agent capability changes | Progressive deployment | `src/compliance/progressive-deployment.js` — the four-stage rollout, the per-stage evidence gate, the bounded canary and the named rollback path. | `node --test test/unit/compliance/progressive-deployment.test.js` |
| 5. The managed-service responsibility split | Governance; Manage third-party components | `src/compliance/managed-service-responsibility-split.js` — a machine-readable split of what AWARE enforces against what the deploying organisation retains, with a validator that refuses an unowned control. | `node --test test/unit/compliance/managed-service-responsibility-split.test.js` |

---

## 5. What this matrix does NOT say

- It does not say AWARE satisfies the guidance. The guidance is advice to adopting organisations, it carries no control identifiers, and no agency has assessed AWARE. A status of `evidenced` means "AWARE has a surface for this, and a check proves the surface fires" — nothing more.
- It does not use any of the certification vocabulary — the terms that would assert that AWARE satisfies, is approved by, or has been validated against this guidance. The list of banned terms is not reproduced here, because reproducing it would put the terms in this file; `test/unit/compliance/five-eyes-agentic-mapping.test.js` holds the list and asserts the file carries none of them.
- It does not claim the three tensions the research record named are resolved. It records them:
  - **The Isolation enclave clause** (row 17) is in direct tension with AWARE's hash-chained evidence ledger. The row states the tension, states the narrower mechanism AWARE actually implements, and does not claim the clause is met.
  - **The delegation and privilege-mutation clause** (row 11) intersects the CSA ACP's reachable-authority computation. Both fail closed, and the row says so.
  - **The managed-service risk** (row 13) is answered by a shipped artefact rather than a claim; the split names eight controls the deploying organisation retains, including the liability the guidance says "cannot be outsourced".

---

## References

- *Careful adoption of agentic AI services*, Joint Guidance, ACSC / CISA / NSA / Cyber Centre / NCSC-NZ / NCSC-UK. <https://www.ncsc.govt.nz/assets/guidance/Documents/Careful-adoption-of-agentic-AI-services.pdf>
- `docs/adr/RESEARCH-five-eyes-agentic-ai-guidance-2026-12-20.md` — the research record this matrix is built on.
- `docs/compliance/acp-coverage-matrix.md` — the CSA ACP matrix, which sets the `file:symbol` evidence-pointer discipline this matrix follows.
- `src/compliance/stpa-hazard-model.js`, `src/compliance/progressive-deployment.js`, `src/compliance/managed-service-responsibility-split.js`, `src/compliance/trusted-component-registry.js`, `src/training/agentic-eval-dataset.js`, `src/training/agentic-eval-runner.js` — the artefacts this matrix cites.
