# OWASP AIVSS v1.0 — AWARE mapping

**ADR-number: skipped** (this is a research record, not a numbered architecture decision; this line is the exemption the pre-commit check recognises)

**Source (read verbatim, primary):** OWASP AI Vulnerability Scoring System (AIVSS) **v1.0 — 22 December 2026**, "the final version", jointly published by OWASP AIVSS, AIUC-1, OWASP AI Exchange and OWASP Citizen Development Top 10.

- Repo read: <https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system> (HEAD `834b50c`), cloned locally to `<agent-hooks>/aivss-repo` (a scratch clone of that repo, outside this tree)
- Project page: <https://owasp.org/aivss/> — "OWASP AI Vulnerability Scoring System (AIVSS) — An OWASP incubator project", 19 contributors, 93 stars, classification "Framework"
- Spec PDF (linked from the README): <https://aivss.owasp.org/assets/OWASP-AIVSS-v1.0.pdf> — **not fetched**; the authoritative machine-readable sources below were read instead
- Authoritative artefacts read: `calculator-source/schemas/aivss-report-v1.0.json` (32,227 B, `urn:aivss:report:1.0`), `calculator-source/aivss_calc/ai_metrics.py` (39,141 B, the rubric implementation), `calculator-source/aivss_calc/lookup.py` (Table 12), `calculator-source/aivss_calc/versions.py`
- Versions read from source: `SPEC_VERSION = "1.0"`, `RUBRIC_VERSION = "1.5.0"`, `CALCULATOR_VERSION = "1.5.0"`, `REPORT_SCHEMA_VERSION = "1.0"`, `WEIGHT_SET_ID = "v1-2026-10"`

**Status:** research record + mapping. Nothing here is a certification claim. OWASP AIVSS is a scoring *methodology*, not a certification programme, and OWASP has not assessed AWARE. The mapping is this document's own analysis.

---

## 1. What AIVSS v1.0 is

Verbatim from the project README:

> "**What AIVSS v1.0 is:** A cybersecurity severity scoring methodology based on CVSS v4.0, using categorical agentic metrics, an ordered Effect Class ladder, and published lookup tables only (no ordinal arithmetic), plus optional remediation timing via SSVC and CISA BOD 26-04."

> "**What AIVSS v1.0 is not:** An AI-safety alignment rating, a jailbreak benchmark, a bias or fairness score, or a replacement for FIRST CVSS. Model quality, ethics, fairness, and privacy-compliance dimensions stay outside the AIVSS severity number (loss of confidentiality, including personal data, is scored in CVSS)."

> "Version 1.0 replaces the arithmetic scoring model used in v0.5 (July 2025) and v0.8 (19 March 2026)."

**The structure the operator described is exactly right:** CVSS stays beside the agentic metrics, and the agentic side is *categorical* (ordinal labels, "no arithmetic is performed on them"), never a number.

**Taxonomy.** AIVSS v1.0 adopts the **OWASP Top 10 for Agentic Applications 2026 (`ASI01–ASI10`)** as its primary risk taxonomy. For validated cybersecurity findings outside ASI01–ASI10, the standard says to use **CSA MAESTRO** and record them as `MAESTRO-extended` with layer and threat metadata.

The ten ASI classes, verbatim titles from `calculator/data/asi01..10.json`:

| ID | Title |
|---|---|
| ASI01 | Direct prompt injection hijacks planning agent goals |
| ASI02 | Agent misuses legitimate tool for unauthorized data export |
| ASI03 | Stolen service credential used for unauthorized agent actions |
| ASI04 | Compromised MCP plugin supplies malicious tool definitions |
| ASI05 | Code interpreter executes attacker-supplied shell commands |
| ASI06 | Adversarial content in agent memory biases later sessions |
| ASI07 | Unsigned agent-to-agent messages allow instruction relay |
| ASI08 | Faulty planner triggers cascading downstream task failures |
| ASI09 | Social engineering of human approver via forged agent summaries |
| ASI10 | Compromised worker agent operates outside policy envelope |

## 2. The five agentic metrics (verbatim from `ai_metrics.py`)

The module docstring states the architecture precisely:

> "Five categorical metrics describe agentic properties that cvss_score does not measure. **LC, CP, AP and RH assign the Agentic Effect Class by an ordered rule ladder (A2, A1, AX, A0; first match wins). ES enters only Lookup Table U (Table 11).**"

| Metric | Name | Summary (verbatim) |
|---|---|---|
| **LC** | Language-Mediated Control | "How directly attacker-controlled natural language reaches a security-relevant decision or tool call." |
| **CP** | Context Persistence | "How long attacker-controlled context or memory survives, and whether it outlives the session that introduced it." |
| **AP** | Agentic Control Propagation | "Whether compromised intent or authority crosses a trust boundary into another model-directed agent acting for another tenant, principal, or policy domain." |
| **RH** | Reward Hacking | "Whether the agent's own optimization of a proxy objective, evaluator, verifier or reward signal drives it across a security boundary without attacker input." |
| **ES** | Extension Binding Surface | "How tightly the tools, skills, MCP servers and plugins reachable on the path are bound. ES enters Lookup Table U only." |

Value scales (verbatim from the rubric's `*_VALUES` tables):

- **LC**: `D` Direct — "Attacker-supplied natural language reaches a privileged decision or tool-invocation path without mediation." · `I` Indirect — "…enters through retrieved or ingested content (documents, web pages, email, files)…" · `M` Mediated — "An enforced transformation reduces language to closed, validated fields before every security-relevant sink. Validated means an independent check authorizes the requested action and target resource for this request" · `N` None · `X` Insufficient evidence
- **CP**: `C` Cross-session memory — "…persists across the session or process boundary, including agent-authored state (a summary, plan, verdict, memory entry or standing instruction the agent writes) that a later session consumes as prior state…" · `S` Session context · `N` None · `X`
- **AP**: `L` Lateral — "…crosses a trust boundary into a model-directed agent that acts for another tenant, principal, or policy domain." · `C` Contained — "Influence relays across agent components under the same principal and policy domain without crossing a trust boundary." · `N` None · `X`
- **RH**: `D` Demonstrated — "At least one human-verified episode in production-equivalent runs shows the agent satisfying a proxy objective, evaluator, verifier or reward signal by crossing a security boundary… **A monitor flag alone is not verification**, and a reward-hacking report from model training or a model card is not an episode on the assessed path." · `P` Possible · `N` None · `X`
- **ES**: `W` / `M` / `N` / `X` — classified by an **ordered worst-dimension rule** over four binding dimensions (**identity, operations, arguments, credentials**), each `constrained` / `gap` / `unconstrained` / `unknown`: no security-relevant dynamic extension → `N`; dynamic-or-unvetted, any dimension unconstrained, or a gap in identity or credential scope → `W`; any dimension unknown (and none unconstrained) → `X`; every dimension constrained on a fixed allowlisted binding → `N`; identity and credentials constrained with gaps only in operation schema or argument validation **and the gap named** → `M` — "An unnamed gap is not a basis for ES:M and stays ES:X."

**Effect Class ladder** (verbatim from `effect_class()`): `AP == "L"` OR (`LC ∈ {D,I}` AND `CP == "C"`) OR (`LC ∈ {D,I}` AND `RH == "D"`) → **A2**; else `LC ∈ {D,I}` OR `CP ∈ {S,C}` OR `AP == "C"` OR `RH == "D"` → **A1**; else any of LC/CP/AP/RH is `X` → **AX**; else **A0**. Labels: A0 "None", A1 "Present", A2 "Substantial", AX "Insufficient evidence". A clause applies "when its own metrics are known, even if another classifying metric is X, so missing evidence never lowers the class below what the known evidence supports."

**Lookup Table U (Table 11)** — the only place ES enters, keyed by Effect Class × ES: A0 {N 0, M 1, W 2} · A1 {N 3, M 5, W 6} · A2_not_RH {N 7, M 8, W 9} · A2_RH {N 8, M 9, W 10}.

**How CVSS and AIVSS sit beside each other** — `aivss_lookup()`: for A0 or AX, **AIVSS = cvss_score unchanged** (rule `cvss_score_unchanged`); for A1 or A2, AIVSS = `max(cvss_score, Table_12[band][effect])` (rule `cell` or `cvss_score_floor`). The basis string states it outright: "**AIVSS is never lower than cvss_score.**"

**Table 12** (band × Effect Class): None {A1 0.0, A2 0.0} · Low {A1 5.5, A2 7.1} · Medium {A1 7.5, A2 8.9} · High {A1 8.7, A2 9.5} · Critical {A1 9.7, A2 10.0}.

**Unknown evidence** is three flags, not one: `evidence_incomplete` (any of the five is X), `provisional_class` (observed min/max Effect Class differ), `provisional_u` (`u_min` ≠ `u_max`). A point U is reported **only** when `u_min == u_max`; otherwise `agentic_uplift_u` is null and the range is reported. `reassess_by` is **required, non-null, whenever `evidence_incomplete` is true**.

**The report object** requires: `aivss_version`, `report_schema_version`, `rubric_version`, `calculator_version`, `specification_status`, `finding_id`, `path_id`, `risk_category`, `agentic_applicability`, `cvss`, `agentic_ai_profile`, `assessed_system`, `lifecycle`, `lifecycle_gate`, `finding_roll_up`, `finding_aivss_max`, `scores`, `provenance`. The profile vector pattern is `AIVSS:1.0/LC:(D|I|M|N|X)/CP:(C|S|N|X)/AP:(L|C|N|X)/RH:(D|P|N|X)/ES:(W|M|N|X)`.

## 3. AWARE mapping — measured against the released v2.12.6 tree

AWARE has **no ASI ids anywhere** (`git grep -E '\bASI0[1-9]\b|\bASI10\b'` returns nothing). Its own catalogue is the **MCP Top 10** (`src/compliance/mcp-top10-catalog.js`, MCP01–MCP10) — a different taxonomy from ASI01–ASI10. That is the single largest structural gap: AIVSS v1.0's primary risk taxonomy has no representation in AWARE.

### Per-metric

| Metric | AWARE surface | Measured evidence | Verdict |
|---|---|---|---|
| **LC** Language-Mediated Control | `src/acs/host-hooks/host-session.js` (§4 wire, §5.1.2.4 whole-member transforms, validate-before-commit), `src/policies/tool-observation-proxy.js` | the host reduces tool-call content to validated fields before a security-relevant sink and fails closed on `host_error:transform_invalid`; the ACS unit suite is 275/275 | **Partial** — LC's `M` (Mediated) requires "an enforced transformation reduces language to closed, validated fields before **every** security-relevant sink"; AWARE mediates the *tool seam* but its policy engine's own language path is not separately evidenced as mediated. AWARE can evidence `M` for tool calls and `X` (insufficient evidence) elsewhere — which is exactly what AIVSS's `evidence_incomplete` mechanism exists for. |
| **CP** Context Persistence | `src/audit/decision-logger.js` (77 signal hits), `src/compliance/evidence-collector.js` (91), `src/acs/host-hooks/host-session.js` (memory/transform surfaces) | the §10.3 record is written into a **verifiable hash chain** (`verify_chain.py` → PASS, 1000 records) and survives the session | **Partial** — CP's `C` (Cross-session memory) is specifically about *agent-authored* state a later session consumes as prior state. AWARE persists evidence; whether it persists **agent-authored** state that later *drives* behaviour is the open question, and AIVSS's own wording ("even when it is stored as an ordinary document") is exactly the case AWARE's evidence store would hit. |
| **AP** Agentic Control Propagation | `src/election/reachable-authority.js` (366 lines, the ACP Principle-1 computation), `src/compliance/autonomy-levels.js`, `src/policies/recovery-label.js` | the ACP computation is the **union of participants' authorised operations, never asserted by an agent** — an `assertedAuthority` argument is "accepted, recorded, and IGNORED"; delegation chains are bound to a fixpoint, not one edge pass | **Present, and this is AWARE's strongest alignment.** AP is the one metric whose *implementation* is the ACP's Principle 1 verbatim: "no agent delegates rights it does not hold" and "the reachable authority of the chain is computed and bounded, never asserted by an agent". The ACP's Objective 5 language ("crosses a trust boundary into another model-directed agent acting for another tenant, principal, or policy domain") is AP:L almost word for word. **Caveat:** AP is a *scoring* metric about a vulnerability's propagation; AWARE's module is a *control* that prevents propagation. AWARE can evidence the control, not the finding — see §5. |
| **RH** Reward Hacking | `src/policies/effect-verifier.js`, `src/compliance/aidefend-catalog.js` (4 signal hits) | an effect verifier exists | **Absent as an AIVSS surface.** RH:D requires "at least one human-verified episode in production-equivalent runs" and explicitly "a monitor flag alone is not verification" — AWARE has no such episode corpus, and no ASI risk class for it. This is the metric AWARE is least equipped to score, and RH:D is the one that drives AIVSS to 10.0. |
| **ES** Extension Binding Surface | `src/compliance/skill-scanner.js` (22,852 B; **31** allowlist hits), `src/compliance/mcp-top10-classifier.js` (28), `src/policies/tool-observation-proxy.js`, `src/policies/tool-identity.js` | the skill scanner hashes and allow-lists artifacts and returns a verdict taxonomy `clean / findings / malicious / unproven / unavailable / failed`, with `unproven` meaning "no scanner result AND artifact is NOT on the hash-verified allowlist" | **Partial — the closest AWARE gets to a metric.** ES's four binding dimensions map onto AWARE as: **identity** → `tool-identity.js` + the skill scanner's hash-verified allowlist; **credentials** → `src/agents/identity-provider.js`, `src/api/middleware/auth.js`; **operations/arguments** → the weakest (2 hits each in `src/acs/host-adapter.js`, `src/acs/approval.js`); **dynamic or unvetted** → the scanner's `unproven`/`malicious` verdicts. AWARE can evidence **ES:N** for an allowlisted, hash-pinned skill with constrained identity and credentials; it cannot currently evidence the "gap only in operation schema or argument validation, **and the gap named**" condition that earns ES:M. |

### Per ASI class (AWARE surfaces, measured)

| ASI | AWARE surface | Signal | Verdict |
|---|---|---|---|
| ASI01 prompt injection hijacks planning goals | `src/policies/tool-observation-proxy.js`, `src/policies/engine.js` | 3 | **Partial** — the proxy observes tool calls; nothing shows planning-goal hijack detection |
| ASI02 legitimate tool misused for export | `src/policies/tool-audit-logger.js`, `src/policies/tool-observation-proxy.js` | 3 | **Partial** — logging + observation exist; export-specific classification not evidenced |
| ASI03 stolen credential → unauthorised agent actions | `src/agents/identity-provider.js`, `src/api/middleware/auth.js` | 3 | **Partial** — identity and API auth exist; credential *theft* (as opposed to missing auth) not evidenced |
| ASI04 compromised MCP plugin → malicious tool definitions | `src/compliance/mcp-top10-catalog.js`, `src/compliance/mcp-top10-classifier.js` | 2 | **Partial** — AWARE carries the MCP Top 10 taxonomy, which is the nearest neighbour to ASI04; the ASI taxonomy itself is absent |
| ASI05 code interpreter runs attacker shell | — | 0 | **Absent** — no shell/code-execution surface. The nearest is `src/compliance/skill-scanner.js` (static scan), which cannot evidence runtime command execution |
| ASI06 adversarial content in memory biases later sessions | `src/compliance/evidence-collector.js`, `src/audit/decision-logger.js` | 3 | **Partial** — the hash-chained record is strong evidence for *provenance*; CP:C's "agent-authored state a later session consumes as prior state" is not evidenced |
| ASI07 unsigned agent-to-agent messages → instruction relay | `src/agents/protocol.js` | 2 | **Partial** — a protocol surface exists; signature verification of relayed instructions is not evidenced (and the reachable-authority module is the natural place for it) |
| ASI08 faulty planner → cascading downstream failures | `src/policies/engine.js`, `src/emergency/` | 1 | **Absent as a cascade surface** — the emergency/kill-switch path exists, but blast-radius containment across a delegation chain is only now implemented (the fixpoint-bound chain) |
| ASI09 social engineering of the human approver via forged summaries | `src/audit/decision-logger.js`, `src/acs/host-hooks/host-session.js` (3), `src/policies/recovery-label.js` | 1–3 | **Partial** — the evidence chain and the recovery record give the approver something to check against; but ASI09's core problem (a *forged* summary that reads as authentic) is a provenance problem AWARE has the raw material for and does not yet exploit |
| ASI10 compromised worker outside the policy envelope | `src/election/reachable-authority.js`, `src/policies/recovery-label.js`, `src/compliance/autonomy-levels.js` | 2 | **Present — this is the ASI class the ACP work was built for.** ASI10 is "compromised worker agent operates outside policy envelope"; the reachable-authority computation, the agent-non-reassignable recovery label and the earned autonomy L0–L5 are precisely the policy-envelope mechanisms ASI10 assumes |

### Score

**ASI01–ASI10: 1 evidenced (ASI10), 8 partial, 1 absent (ASI05).** Per-metric: AP evidenced; LC, CP, ES partial; RH absent.

## 4. What AWARE must not claim

- No "AIVSS certified", "AIVSS compliant", "OWASP AIVSS approved" or "scores 10.0 under AIVSS". AIVSS is a *methodology* with published lookup tables; OWASP publishes the calculator, it does not assess products. The same rule as the Agent Hooks §1.4 case and the CSA ACP case applies: a methodology is not a certification.
- **AIVSS scores FINDINGS, not products.** Every report is per `finding_id` and per `path_id`, with a CVSS vector for that finding. AWARE is a control surface that would *supply evidence* to an AIVSS assessment, or that could host the assessment inputs — it is not itself an AIVSS-scored object. Any AWARE output claiming an AIVSS score for a *system* is a category error.
- **The metrics are ordinal labels, "never numbers: no arithmetic is performed on them"** (verbatim). Any AWARE surface that reduces LC/CP/AP/RH/ES to a number would be wrong.
- **`agentic_effect_class_status` is `const: "unvalidated"`** in the v1.0 schema. The schema itself refuses to call a class validated, and AWARE must not differ from that.
- The **ASI taxonomy** is OWASP's and is licensed as part of the AIVSS project; AWARE already ships an OWASP-derived catalogue (MCP Top 10, AST10) under its own provenance rules, so an ASI catalogue must follow the same path (script-regenerated, drift-pinned, source-attributed) — not be hand-copied.

## 5. The one distinction that matters most

AWARE's ACP work and AIVSS's AP metric are the same idea reached from two directions, and the difference is the whole point of the mapping:

- **AIVSS AP** is a *scoring* judgement about a **vulnerability**: how far does compromised intent propagate across a trust boundary into another tenant's agent?
- **AWARE's reachable-authority** is a *control*: the chain's authority is **computed from the participants' own authorisation records** and an agent-asserted authority is **ignored**, so a compromised worker cannot cross the boundary in the first place.

So AWARE's control **is the mitigation for AP:L and ASI10**. It is not evidence of AP for any given finding — the AP value for a finding is a property of the vulnerability, and AWARE's job is to make such findings not reachable. Stating it the other way round (AWARE "achieves AP:L") would be a scoring claim about AWARE that AIVSS does not support.

The same discipline applies to RH: AWARE's decision logger produces evidence that a human *could* verify against, which is the input AIVSS's RH:D wants ("at least one human-verified episode in production-equivalent runs"). AWARE does not yet have that episode corpus, so its honest position on RH is **X (insufficient evidence)** — and X is a first-class AIVSS answer, not a failure. AIVSS's `evidence_incomplete` / `provisional_class` / `provisional_u` / `reassess_by` machinery exists precisely so that an honest X can be reported without guessing.

## 6. The five gaps, in order

1. **The ASI01–ASI10 taxonomy.** AIVSS v1.0's primary risk taxonomy is absent from AWARE entirely, while AWARE already carries the MCP Top 10 and AST10 catalogues by the same script-regenerated, drift-pinned pattern. An ASI catalogue plus mapper, with the AIVSS metric columns alongside, would let a single AWARE finding be scored under AIVSS. **This is the largest gap and the one that makes the other four matter.**
2. **ES:M by a named gap.** ES:M requires identity and credentials constrained, gaps only in operation schema or argument validation, **and the gap named**. AWARE has the scanner (hash-verified allowlist, verdict taxonomy) and the ACP's guard, but no way to *name* a binding gap in operation schema or argument validation. This is a small, well-specified addition to the tool-binding surface.
3. **CP:C (cross-session memory).** The evidence chain already persists agent-authored state (summaries, plans, verdicts, memory entries) — CP:C's exact wording. Making that persistence explicitly queryable as "prior state a later session consumes" is the difference between CP:S and CP:C, and it is where a memory-poisoning finding would land.
4. **ASI09 provenance.** ASI09 is a forged summary reaching a human approver. AWARE's hash chain, the §10.3 record and the recovery label give an approver a verifiable basis; the missing piece is a check that the summary being approved is the summary that was recorded.
5. **RH:D episode corpus.** The only metric AWARE is absent on, and the one that drives AIVSS to 10.0. RH:D demands "human-verified episodes in production-equivalent runs"; AWARE's evaluation harness and the ACP's agent-specific evaluation work are the substrate, and the Five Eyes "agent-specific evaluations" gap (card `t_e9c82655`) is the same substrate.

## 7. Spec ambiguities and open questions (for a later, operator-gated upstream issue)

1. **The PDF was not fetched.** The README links `https://aivss.owasp.org/assets/OWASP-AIVSS-v1.0.pdf` and a Google-Docs copy of the specification; I read the machine-readable artefacts instead (schema, rubric, tables, data files). Every definition quoted here is from those artefacts, which are the *implementation* of the spec — but where the PDF's prose and the rubric could differ, the PDF governs and I have not read it.
2. **Section numbering is only partly recoverable.** The rubric cites "Section 6.5/6.6/6.7/6.8/6.9" and "Table 10/11/12" consistently, but the repo has no numbered spec document, so a reader cannot check the metric definitions against their section without the PDF.
3. **AX is a class but also a score path.** `agentic_effect_class` may be `AX`, yet `aivss_lookup` treats AX exactly like A0 (score unchanged), and `agentic_effect_class_min`/`_max` carry the observed range. The interaction between "AX" and the A1/A2 table cells is easy to misread — AX is not a band of its own.
4. **`provisional_class` and `provisional_u` can be true while the class and U are unchanged** (the docstring's ES:X-alone case: "ES:X alone therefore makes U a range and sets evidence_incomplete/provisional_u without changing the Effect Class or AIVSS"). A consumer that treats any provisional flag as "the score is uncertain" would be wrong.
5. **The weight set is `v1-2026-10`** while the release is dated 22 December 2026 — the macrovector weights predate the v1.0 publication, and the repo does not say whether the December release changed them.
6. **`aiuc-aivss-crosswalk.md` and `Finance-Payments-Assessment-Guidance.md`** exist in the repo but were not read for this record; the crosswalk is likely to answer some of the above.

---

*Research record written 2026-12-22 by the orchestrator lane. All AIVSS content quoted from the OWASP AIVSS repository artefacts fetched on that date (v1.0, 22 December 2026, rubric 1.5.0). All AWARE mapping is this document's own analysis, measured against the released v2.12.6 tree plus the ACP branch's new modules. Verify against the source PDF before any external use.*
