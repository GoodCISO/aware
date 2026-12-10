# ADR-089 — AWARE Coverage of the FCA's AI-agents Guidance

**Status:** Proposed (2026-12-06)
**Author:** Architect, on the instruction of the architect card `t_8c8524bf`
**Reviewers:** Reviewer, Tester
**Supersedes:** nothing — this is a new compliance integration
**Related:** ADR-043 (OWASP AST10 mapper, `src/compliance/ast10-mapper.js`);
ADR-047 (MITRE ATLAS mapper); ADR-051 (MCP Top 10);
ADR-052 (AIDEFEND catalogue + mapper, `src/compliance/aidefend-*.js`);
ADR-055 (ISO/IEC 42001 Annex A coverage, three-class `awareness` taxonomy);
`src/compliance/framework-mapper.js` (`FRAMEWORKS` + `AWARE_COMPONENT_MAPPINGS`);
`src/compliance/posture-calculator.js`; `src/compliance/gap-tracker.js`.
**Source:** the FCA's agentic-AI expectations and good-practice publications,
as extracted in `docs/research/fca-ai-agents-guidance-2026-12-05.md`
(compiled 2026-12-05 from fca.org.uk and drcf.org.uk only; **extended
2026-12-06 with a dated research addendum at §10** that closes the four
evidence gaps and is the authoritative addendum).

> **READING NOTE — the `D` labels are NOT overloaded in this ADR.** `D1`–`D9`
> are this ADR's own numbered decision subsections (D1 = Tier, D2 = control-ID
> scheme, and so on). The FCA documents are **`FCA-D1`…`FCA-D5`** and are
> always written with that prefix. The brief's sections are `brief §N`.
> **Changed 2026-12-08 (card `t_7c7659a6`):** the earlier draft used a bare
> `D1`–`D5` for the FCA documents and carried a READING NOTE explaining the
> ambiguity. The ambiguity is now removed rather than explained — a bare `D`
> label in this ADR always means an ADR subsection, and an FCA document is
> always `FCA-Dn`.

---

## Context

### What the FCA has published

Between 19 October 2026 and 4 December 2026 the FCA published agentic-AI
material, and on 30 October 2026 it published a joint statement with three
other UK regulators (CMA, ICO, Ofcom). Four documents are in scope:

| # | Title | Type | Published | Updated | URL |
|---|---|---|---|---|---|
| FCA-D1 | Our approach to agentic AI | FCA guidance web page (expectations) | 24/11/2026 | 04/12/2026 | https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai |
| FCA-D2 | Personal AI agents: good practice and areas for improvement | FCA "Good and poor practice" publication | 30/11/2026 | 30/11/2026 | https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents |
| FCA-D3 | AI in financial services: good practice and areas for improvement | FCA "Good and poor practice" publication | 19/10/2026 | 01/12/2026 | https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services |
| FCA-D4 | Protecting people and businesses in an agentic economy | DRCF joint statement (CMA, FCA, ICO, Ofcom) | 30/10/2026 | — | https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf |

FCA-D2 is the closest thing the FCA has to an "AI agents guide" and is the
only one of the four with an itemised, enumerable spine. FCA-D1 is the FCA's
expectations page for firms and for technology providers. FCA-D3 is the
broader AI good-practice spine for financial services. FCA-D4 is the
multi-regulator joint statement.

**No document titled exactly "AI agents guide" exists.** FCA-D1 and FCA-D2
must be cited separately and never merged.

**Two documents that were once in scope are now out of it, for reasons the
evidence established (2026-12-06, brief §10).** The FCA's *AI Update*
(FCA-D5, PDF) is dated **19 April 2024** and contains **no agent-specific
content** — 0 occurrences of `agent` and 0 of `autonom` across all 26 pages.
The AI Live Testing material (FS25/5, Terms of Reference, cohort press
releases) is **respondent comment and programme documentation**, not FCA
findings, and its evaluation report is committed to **Q1 2027**. Neither
contributes a control. **The normative spine of this ADR is FCA-D1, FCA-D2,
FCA-D3 and FCA-D4 only.**

### The load-bearing constraint: this is not rule-making

Every one of the four documents says in its own words that its examples are
advisory. FCA-D2 §1: *"These examples are illustrative and non-exhaustive. They
do not create new requirements, prescribe a single model or replace firms'
responsibility to meet their legal and regulatory obligations."* FCA-D3 §1.2:
*"They are illustrative, non-exhaustive and will evolve as practice
develops. They do not create new requirements, prescribe a single model or
replace firms' responsibility for considering what is appropriate and
proportionate for their own AI use cases, risks and potential impact."* FCA-D1:
*"Our regulatory framework is principles-based and outcomes-focused and
applies when regulated firms use AI."* FCA-D4:
*"We want to be explicit that existing legal and regulatory frameworks apply
to personal AI agents … An AI agent's autonomy does not diminish the
responsibility of organisations that deploy it to comply with applicable law
and relevant regulation."*

This is the opposite of the shape of the frameworks AWARE already supports.
ISO 27001, ISO 42001 and DORA carry binding legal weight; CSA AI CM and NIST
AI RMF are structured voluntary frameworks with numbered controls; OWASP
AST10, MITRE ATLAS and OWASP MCP Top 10 are behaviour/risk taxonomies whose
subject is what an *attacker* did or which risk class an asset falls into.
The FCA material describes what a *regulated firm or provider should
consider doing*, publishes **no numbered control IDs at all**, and
explicitly disclaims creating requirements.

**Any AWARE design that labels an FCA item "REQUIRED" misstates the
regulator.** That sentence is a constraint on the mapper, the renderer, the
catalogue, and the coverage document.

### What this ADR does NOT claim

AWARE does not claim regulatory compliance with anything the FCA has
published. AWARE does not claim the FCA has endorsed, approved or
certified AWARE, and does not assert that AWARE satisfies any FCA
expectation. AWARE claims exactly one thing, and it is the same claim
ADR-052 and ADR-055 make:

> *"For N of the FCA's M enumerated agentic-AI themes, AWARE's machinery
> produces evidence that touches the concern, and here is that evidence."*

The rest are gaps. Gaps are the point of the exercise, not a failure of it.

**Scope statement — what "coverage" means in this ADR, stated exactly.**
This ADR claims coverage of **the 31 enumerable themes in FCA-D2's spine**,
**FCA-D3's governance spine as `relatedObligations` / `regulatoryContext`
context (not as controls)**, and **FCA-D4's multi-regulator statements as
context**. It does **NOT** claim coverage of "the FCA's agentic-AI
expectations" — that phrase is wider, and the wider part sits in FCA-D1's
prose, which is **not** enumerated and therefore cannot carry a control ID
without the ADR minting IDs against prose it has not enumerated. A coverage
document that overstates its own coverage is the failure mode this whole
workstream exists to avoid, so the boundary is drawn here and the coverage
doc must reproduce it verbatim.

### Why this ADR had to be written at all

The compliance module maps AWARE components to framework controls
(`src/compliance/framework-mapper.js`, `FRAMEWORKS` and
`AWARE_COMPONENT_MAPPINGS`). Without a decision record, a coder will
invent FCA control IDs and a compliance posture claim, and the compliance
report will render it. The risk is not a bug: it is a **regulatory
misstatement** in an output an operator may show to an auditor. That is why
the ADR, not the catalogue, carries the tier decision, the ID scheme, and
the status semantics.

---

## Decision

**Add `FCA_AI_AGENTS` as a supported framework in the AWARE compliance
module: ship `src/compliance/fca-ai-agents-catalog.js` (a vendored,
AWARE-minted catalogue of the 31 enumerable themes in FCA-D2) and
`src/compliance/fca-ai-agents-mapper.js` (a post-observation annotator that
tags audit events with the FCA theme the AWARE machinery touched, at a
stated confidence).**

The module shape mirrors the AST10 and ATLAS mappers (ADR-043, ADR-047),
because the integration surface — a post-observation annotator sitting on
top of `decision-logger` — is identical.

### D1 — Tier: `FCA_AI_AGENTS` is Tier D, advisory regulatory guidance

AWARE's supported frameworks occupy four tiers. The tier is a property of
**what the framework is**, and it fixes how AWARE may talk about it.

| Tier | Meaning | Frameworks | Control IDs? | Legal weight |
|---|---|---|---|---|
| **A** | Normative standard or binding regime | ISO/IEC 27001:2022, ISO/IEC 42001:2023, DORA | Yes | Binding / auditable |
| **B** | Structured voluntary framework | CSA AI CM v1, NIST AI RMF 1.0 | Yes | Voluntary |
| **C** | Behaviour / risk / defence taxonomy | OWASP AST10, MITRE ATLAS, OWASP MCP Top 10, AIDEFEND | Yes | Descriptive only |
| **D** | **Advisory regulatory guidance — good-practice publication** | **`FCA_AI_AGENTS`** | **No (AWARE mints them)** | **None; explicitly non-binding** |

**Decision: `FCA_AI_AGENTS` is Tier D.**

**Reason, in one sentence:** the FCA publishes no numbered control IDs and
states in its own words that its examples "do not create new requirements",
so AWARE records coverage against advisory expectations and must never
present any FCA item as a binding rule.

**Why not Tier C.** Tier C frameworks classify *something that happened* —
an adversarial technique, a risk class, a defensive countermeasure. The FCA
themes classify *conduct a regulated entity should consider*, and half of
them are deliberately anti-patterns ("launching capabilities before
appropriate controls are in place"). A taxonomy of things-that-happen is a
different object from a list of things-to-consider; conflating them would
make the compliance report claim AWARE classifies agentic misconduct, which
it does not.

**Why not Tier B.** Tier B frameworks are structured, versioned, and their
control IDs are the publisher's. The FCA publishes unnumbered prose; any ID
AWARE attaches is AWARE's own. Putting AWARE-minted IDs under a
publisher's name would launder an internal scheme into an apparent FCA
identifier. That is precisely the failure mode this ADR exists to prevent.

**Consequence of Tier D, stated as rules (these are load-bearing):**

1. **R-D1.1** — No FCA item may be rendered as `REQUIRED`, `MANDATORY`,
   `binding`, `must`, or any equivalent. The renderer vocabulary for
   `FCA_AI_AGENTS` is restricted to `advisory expectation`,
   `good practice`, `area for improvement`.
   **R-D1.1 (amended, 2026-12-06) — the vocabulary restriction binds the
   CATALOGUE, not only the renderer.** A test scans every `FCA-AG-*`
   control's `description`, `name` and `relatedObligations` for
   binding-requirement language
   (`required|must|mandatory|shall|obligat*|non-compliant|breach*`) and
   fails the build on a hit. **The renderer test alone does not cover
   this** — a description reading *"REQUIRED regulatory compliance
   obligation"* renders fine in every renderer and still says the regulator
   requires it, and the `scopeNote` that would contradict it is one object
   away and may never be rendered. **Negative control:** inject such a
   string into a description; the suite must go **red**; restore; confirm
   green.
2. **R-D1.2** — The framework entry carries `binding: 'advisory'` and a
   `scopeNote` that reproduces the FCA-D2 §1 status sentence. The renderer reads
   that flag; a framework with `binding: 'advisory'` may not be rendered by
   the Tier A/B path.
3. **R-D1.3** — AWARE-minted FCA IDs are **never** presented as FCA
   identifiers. Every emitted ID is prefixed `FCA-AG-` and every surface
   that shows one must make the provenance legible (see D3).
4. **R-D1.4** — A compliance report that cites `FCA_AI_AGENTS` must carry
   the standing caveat: *"advisory good practice, not a regulatory
   requirement; AWARE coverage is not a compliance assertion."*

### D2 — Control-ID scheme: `FCA-AG-<family><nn>`

The FCA publishes no control IDs, so AWARE mints them. The scheme is
recorded here, in full, and is **stable**: a theme's ID never changes once
published. Renumbering is a new AWARE release and a new catalogue file, per
ADR-043's precedent for AST10.

**Format**

```
FCA-AG-<family><nn>
```

| Family | Meaning | Polarity | Count |
|---|---|---|---|
| `P` | Provider — good practice (FCA-D2 §2.1) | positive | 9 |
| `PX` | Provider — areas for improvement (FCA-D2 §2.2) | anti-pattern | 7 |
| `F` | Firm — good practice (FCA-D2 §3.1) | positive | 8 |
| `FX` | Firm — areas for improvement (FCA-D2 §3.2) | anti-pattern | 7 |

**Total: 31 controls.** The `X` infix is the anti-pattern marker: it is
what distinguishes "do this" from "stop doing this" without the reader
having to consult the catalogue.

**The scheme is scoped to FCA-D2 deliberately.** FCA-D1, FCA-D3 and FCA-D4 are cited as
context and as the source of the *status wording*, the *rule set the themes
sit on top of* (Consumer Duty, SM&CR, PRIN/COND/SYSC, DISP, the advice
perimeter and suitability rules, the Payment Services Regulations, the
outsourcing and critical-third-parties regime), and as evidence of
UK-regulator consensus (FCA-D4). They are **not** enumerated into controls,
because the brief does not enumerate them into a stable item list and an
ADR must not mint IDs against prose it has not enumerated. FCA-D3's and FCA-D1's
material lands as per-control `relatedObligations` and `regulatoryContext`
fields, not as extra controls. **This is a deliberate decision, not an
omission.**

**The catalogue, in full:**

*Provider — good practice (FCA-D2 §2.1)*

| ID | Theme (FCA-D2's own wording, condensed) |
|---|---|
| `FCA-AG-P01` | Assessing whether an AI agent can perform activities that require FCA authorisation, and engaging early with regulators |
| `FCA-AG-P02` | Giving consumers clarity and meaningful control when using an AI agent |
| `FCA-AG-P03` | Adhering to financial promotion requirements |
| `FCA-AG-P04` | Including clear and prominent disclosures in the user journey so consumers are clear about what an AI agent can and cannot do |
| `FCA-AG-P05` | Promoting reputable sources for financial questions |
| `FCA-AG-P06` | Protecting consumers' personal and financial information |
| `FCA-AG-P07` | Putting controls in place to mitigate the risk of agents being used in fraud or crime |
| `FCA-AG-P08` | Monitoring how agents behave in practice |
| `FCA-AG-P09` | Understanding the payment journey |

*Provider — areas for improvement (FCA-D2 §2.2)*

| ID | Anti-pattern |
|---|---|
| `FCA-AG-PX01` | Launching capabilities before appropriate controls are in place, without regulator engagement |
| `FCA-AG-PX02` | Not providing consumers with relevant risk information |
| `FCA-AG-PX03` | Not acting in line with customer instructions |
| `FCA-AG-PX04` | Failing to consider different consumer needs |
| `FCA-AG-PX05` | Not considering when active approval from consumers should be required |
| `FCA-AG-PX06` | Allowing an AI agent to bypass consumer protections |
| `FCA-AG-PX07` | Leaving accountability and protections unclear or difficult to find |

*Firm — good practice (FCA-D2 §3.1)*

| ID | Theme |
|---|---|
| `FCA-AG-F01` | Understanding when and how agents are interacting with a firm |
| `FCA-AG-F02` | Checking the agent has a clear mandate to act and the consumer has consented |
| `FCA-AG-F03` | Considering which actions the firm allows an agent to take on a consumer's behalf |
| `FCA-AG-F04` | Payments firms are confident that the consumer consents to the transaction |
| `FCA-AG-F05` | Supporting consumers in line with existing requirements and expectations |
| `FCA-AG-F06` | Establishing clear senior management responsibility and escalation arrangements |
| `FCA-AG-F07` | Protecting systems and customer journeys from manipulation |
| `FCA-AG-F08` | Managing fraud and financial crime risks arising from agents |

*Firm — areas for improvement (FCA-D2 §3.2)*

| ID | Anti-pattern |
|---|---|
| `FCA-AG-FX01` | Treating the involvement of an AI agent as transferring responsibility away from the firm |
| `FCA-AG-FX02` | Allowing AI agents to connect without appropriate controls |
| `FCA-AG-FX03` | Allowing AI agents to make payments without considering when or how the customer consents |
| `FCA-AG-FX04` | Failing to work through what happens if something goes wrong |
| `FCA-AG-FX05` | Allowing AI agents to bypass consumer protections |
| `FCA-AG-FX06` | Allowing AI agents to access security credentials |
| `FCA-AG-FX07` | Not considering the risks to consumers or their business, of interacting with AI agents |

**Note the duplicate.** `FCA-AG-PX06` and `FCA-AG-FX05` carry the same
anti-pattern text ("allowing an AI agent to bypass consumer protections"),
once in the provider list and once in the firm list. This is the FCA's
own structure, not a minting error. The two IDs are kept separate because
the actor differs: a provider is one that lets the bypass happen; a firm
is one that lets an agent bypass *its own* consumer protections. See
"Open questions" item 1.

**Polarity is a first-class field.** Every catalogue entry carries
`polarity: 'positive' | 'antipattern'`. A positive control is "satisfied
when the evidence shows the behaviour"; an anti-pattern control is
"satisfied when the evidence shows the behaviour is *absent*". The mapper
must not emit "satisfied" for an anti-pattern on the strength of the
anti-pattern's presence. Getting this backwards would make the compliance
report read "consumer protections bypassed: COMPLIANT".

### D3 — Mapping surface: which AWARE components cover which theme

Every AWARE component named below was read out of
`AWARE_COMPONENT_MAPPINGS` in `src/compliance/framework-mapper.js`
(verified 2026-12-06; re-verified 2026-12-08). AWARE has **fourteen**
components in that table; **ten** of them appear as a row in the mapping
table below, and **four** do not:

| Present in the mapping table | Absent from it (and why) |
|---|---|
| `agent-registry`, `sandbox-policies`, `kill-switch`, `security-heuristic`, `identity-provider`, `anomaly-detection`, `tool-access-control`, `tool-observation-proxy`, `compliance-mapping`, `permission-model` | `behavioral-baseline`, `pheromone-specialists`, `shadow-detector`, `credential-classifier` — **none of the four writes a decision-chain record**, so none of them can evidence a theme (§D9.1) |

The four absent components are **not** a defect in the table and **not** a
component-count error: a component that produces no observable signal cannot
carry a control. `pheromone-specialists` in particular is heuristic-only
(detection heuristics scored under `anomaly-detection` / `security-heuristic`,
per ADR-043 §1) and writes nothing to the chain. The earlier draft of this
ADR listed fourteen components in prose while its table named ten; the count
is now the table's, and the fourteen are enumerated here so a reviewer can
see both numbers and the difference between them.

**Confidence scale** (consistent with `docs/compliance/mcp-top-10.md`):
**H** = direct fit, the component's job is this theme's job;
**M** = partial, the component touches the theme but is one hop away;
**L** = weak, adjacent only; **G** = gap, no AWARE surface.

| FCA control | AWARE component(s) | Confidence |
|---|---|---|
| `FCA-AG-P01` |  —  | G |
| `FCA-AG-P02` | `permission-model`, `kill-switch` | M |
| `FCA-AG-P03` |  —  | G |
| `FCA-AG-P04` |  —  | G |
| `FCA-AG-P05` |  —  | G |
| `FCA-AG-P06` |  —  | G |
| `FCA-AG-P07` |  —  | G |
| `FCA-AG-P08` | `tool-observation-proxy`, `anomaly-detection`, `kill-switch`, `compliance-mapping` | H |
| `FCA-AG-P09` | `tool-access-control`, `permission-model` | M |
| `FCA-AG-PX01` |  —  | G |
| `FCA-AG-PX02` |  —  | G |
| `FCA-AG-PX03` |  —  | G |
| `FCA-AG-PX04` |  —  | G |
| `FCA-AG-PX05` | `permission-model`, `tool-access-control` | M |
| `FCA-AG-PX06` |  —  | G |
| `FCA-AG-PX07` | `compliance-mapping` | M |
| `FCA-AG-F01` | `compliance-mapping` | M |
| `FCA-AG-F02` | `agent-registry`, `identity-provider`, `permission-model`, `tool-access-control` | H |
| `FCA-AG-F03` | `permission-model`, `tool-access-control` | H |
| `FCA-AG-F04` |  —  | G |
| `FCA-AG-F05` |  —  | G |
| `FCA-AG-F06` | `kill-switch`, `compliance-mapping` | M |
| `FCA-AG-F07` | `sandbox-policies`, `anomaly-detection`, `security-heuristic` | H |
| `FCA-AG-F08` |  —  | G |
| `FCA-AG-FX01` |  —  | G |
| `FCA-AG-FX02` |  —  | G |
| `FCA-AG-FX03` | `tool-access-control` | M |
| `FCA-AG-FX04` |  —  | G |
| `FCA-AG-FX05` |  —  | G |
| `FCA-AG-FX06` |  —  | G |
| `FCA-AG-FX07` |  —  | G |

**Twenty gaps, in two kinds, and both kinds are honest gaps.** The full
disposition of every control is §D9.3; the short form is:

- **Seven organisational gaps** — `PX01`, `PX02`, `PX04`, `PX06`, `FX01`,
  `FX05`, `FX07`. No AWARE surface exists and none could: they are
  organisational and conduct concerns (go-live sequencing, risk information
  to consumers, vulnerable-customer differentiation, consumer protections,
  responsibility allocation, the firm's own protections, and the firm's own
  risk assessment of agent interaction). AWARE is a runtime enforcement and
  audit system; it does not decide when a firm ships, and it does not write
  risk information for consumers. `FX05` is a gap for the same reason as
  `PX06`.
- **Thirteen signal gaps** — the theme HAS an AWARE component, but that
  component writes nothing to the decision chain, so it cannot evidence the
  theme today. Each one's specific reason is in §D9.3. These are a backlog,
  not a design limit: each becomes `partial` or `mapped` the moment its
  component emits a chain record.

**The twenty gap rows are the point of the exercise.** They are the reasons a
firm cannot answer "does our setup address the FCA's agent expectations?"
with "yes, AWARE covers it", and they are visible *because* this is Tier D
and the catalogue enumerates only what the FCA enumerates.

**The four strong rows and why they are strong.**

- `FCA-AG-F02` (mandate to act, consumer consent) → `agent-registry`
  records per-agent identity, lifecycle and permitted scope; the
  `identity-provider` records the agent's identity and authority;
  `permission-model` and `tool-access-control` are the per-call
  deny-by-default gates. This is the theme the FCA names most concretely
  ("Possible steps could include checking for time-limited permissions, limits on
  actions or transactions, and active consumer approval for specified actions")
  and the theme AWARE's machinery most directly implements. **The FCA's
  lead-in is preserved deliberately:** "Possible steps could include" is the
  FCA's own advisory framing, and quoting the list without it would present
  the FCA's examples as a specification — the same class of defect as the
  P08 truncation this ADR was amended to fix.
- `FCA-AG-P08` (monitoring how agents behave in practice) →
  `tool-observation-proxy` records every tool call and is the
  reconstructability surface the FCA asks for — the FCA-D2 §2.1 monitoring
  theme reads in full: *"There is appropriate traceability built into the
  AI agent, so that agentic interactions can be reconstructed, **including
  identifying where an agent has been used**."* `anomaly-detection` is the
  "clear thresholds and escalation arrangements" surface; `kill-switch` is
  the "restricting or disabling functionality" surface.
  **The theme carries TWO obligations, and the ADR's class asserts only the
  first.** The first — reconstructability — is what
  `tool-observation-recorded` tests. The second — identifying where an
  agent has been used — is **not** satisfiable on the ACS path today, and
  the ADR says so where the rule is defined (§D9.2's amendment) rather
  than leaving the reader to infer it.
  **Reachability (measured 2026-12-09 — RE-MEASURED 2026-12-10, see the
  correction below; 322,832 live chain records read
  through the mapper's own classifier): the rule fires on 171 of the 173
  live `tool_dispatch` records.** The dispatch carries the tool identity
  and the sanitised parameters — the theme's content — but **not** the
  agent identity (`actor.agentId` is null on 177 of 177, because the ACS
  path supplies no `agent_id`). Agent attribution is therefore evidence,
  not a gate (§D9.2's amendment, §D9.3's reachability column).
- `FCA-AG-F07` (protecting systems and journeys from manipulation) →
  `sandbox-policies` is the containment surface, `security-heuristic` and
  `anomaly-detection` the detection surfaces. Three independent producers
  observe manipulation (§D9.2).

`FCA-AG-F08` (fraud and financial crime risk arising from agents) was in the
earlier draft's strong rows on the strength of `behavioral-baseline` and
`shadow-detector`; **both write nothing to the decision chain**, so `F08` is
now a `gap` (§D9.3). Same for `FCA-AG-FX06` (agents accessing security
credentials): `credential-classifier` is the only AWARE surface that sees
credentials at all, but it is a placeholder stub whose `buildDecisionRecord()`
returns `null`, so it emits no record and `FX06` is a `gap` (§D9.3).

**Anti-pattern rows map to their positive inverse, not to a detector.** A
mapper that emitted `FCA-AG-PX05` ("not considering when active approval
should be required") on the strength of an observed *approval* would be
wrong. The mapper emits the anti-pattern ID only when the evidence shows
the anti-pattern's condition. Where an anti-pattern's condition is the
*absence* of something AWARE does have (e.g. `PX05` = no approval gate on
a high-impact action), the mapper may emit it when AWARE observes a
high-impact tool call with no approval record.

**ID provenance must be legible on every surface.** Per R-D1.3, any
rendering of an `FCA-AG-*` ID must also render that it is an AWARE-minted
scheme over FCA good-practice themes. The catalogue header carries the
provenance string; the framework entry carries `controlIdScheme:
'FCA-AG-<family><nn>'` and `controlIdProvenance: 'AWARE-minted; the FCA
publishes no control identifiers'`.

### D4 — Status semantics: reuse the existing model, add the `binding` flag

**Decision: `FCA_AI_AGENTS` fits the existing status machinery. It does not
get its own status enum.** The existing model is
`ComplianceStatus = { COMPLIANT, PARTIAL, NON_COMPLIANT, NOT_ASSESSED }`
(`src/compliance/posture-calculator.js:10-15`) and
`GapSeverity = { CRITICAL, HIGH, MEDIUM, LOW }` (same file, `:20`), with gap
states `OPEN | IN_PROGRESS | REMEDIATED | ACCEPTED | FALSE_POSITIVE`
(`src/compliance/gap-tracker.js`).

Three additions, all framework-level, none of them a new status:

1. **`binding: 'advisory'`** on the framework entry. This is the Tier D
   marker and it gates the renderer's vocabulary (R-D1.1, R-D1.2). It is
   **not** a status: it describes the framework, not an assessment.
2. **`polarity: 'positive' | 'antipattern'`** per control (FCA-D2). This
   changes how a finding is *scored*, not what statuses exist.
3. **`awareness: 'mapped' | 'partial' | 'gap'`** per control, using
   ADR-055 §D3's **three-class** taxonomy rather than ADR-052's two-class
   `mapped | informational`. **Why three:** the FCA catalogue has a real
   middle tier — several themes are touched by one AWARE surface but not
   primarily (`M` and `L` confidence rows above are exactly that tier).
   Folding `partial` into `informational` would understate the coverage of
   `FCA-AG-F02`, `FCA-AG-F08` and `FCA-AG-P08`, which are AWARE's strongest
   rows; folding `gap` into `partial` would hide the six genuine gaps the
   FCA themes reveal. The three-class taxonomy renders green / amber / red
   and is already implemented in the ISO 42001 block of
   `framework-mapper.js` (`:192-213`).

**Severity is technical, not regulatory.** `GapSeverity` stays as it is:
CRITICAL/HIGH/MEDIUM/LOW measures *how bad the technical gap is for the
consumer or the firm*, not how binding the FCA item is. A Tier D
framework may not raise a gap's severity by virtue of the regulator's
involvement. That is R-D1.1 restated in the severity axis.

**`awarenessBreakdown` must be computed, not asserted.** The ISO 42001
entry hard-codes `{ mapped: 13, partial: 19, gap: 6, total: 38 }`. For
`FCA_AI_AGENTS` the breakdown is **derived from the catalogue at load**
and the renderer must not be able to show a stale count. On the mapping
table above the expected figures are **mapped 4 / partial 7 /
gap 20 / total 31** (H → mapped, M and L → partial, G → gap), but the
catalogue is the authority and the derived value wins.

> **Recounted from D3's table, 2026-12-08 (card `t_7c7659a6`):**
> 4 rows at `H`, 7 at `M` or `L`, 20 at `G` = 31 rows.
> H → `mapped` (4), M + L → `partial` (7), G → `gap` (20). A reviewer
> recomputing this from the table must get 4/7/20/31; any other figure
> means the table and the breakdown have drifted apart, and the catalogue
> wins. **The previous figures were 8/16/7/31 and they were wrong** — they
> counted rows that had a rule *name*, not rows with a reachable rule
> (§D9.3).

**What is deliberately NOT modelled.** The FCA material does not support a
"compliant with the FCA" claim, so no status in this framework may be
rendered as a regulatory outcome. `COMPLIANT` on an `FCA-AG-*` control
means *"the AWARE machinery produced evidence that this theme is
addressed"* — nothing more. The renderer must pair every `FCA_AI_AGENTS`
status with the advisory caveat from R-D1.4.

### D5 — Licence and reproducibility posture

**Decision: paraphrase everything; vendor no FCA prose; attribute
precisely; do not publish an FCA licence claim the brief does not
support.**

Precedent: ADR-052 §D3 set the house pattern for exactly this question —
vendor the artefact, carry the attribution block as a load-bearing
licence-compliance element, and paraphrase rather than reproduce normative
text.

The FCA's publications are public documents on a public regulator's
website and are Crown copyright. The FCA's own footer asserts reuse
rights, but **the evidence brief does not record the licence terms of the
FCA site, and this ADR does not assert them.** No `license:` field
claiming CC BY or Open Government Licence may be written for the catalogue
until the terms are read directly from fca.org.uk and recorded. Until then
the catalogue carries the provenance string below and no licence claim.

**What may be quoted verbatim.** Two things only, and both are already
recorded in the brief with their source document and section:

- The FCA-D2 §1 status sentence, quoted in full in §Context above, because the
  whole Tier D decision rests on it and paraphrasing a disclaimer is how
  disclaimers get misread.
- The FCA-D3 §1.2 status sentence, for the same reason.

**What must be paraphrased.** Everything else: every theme description in
the catalogue, every `relatedObligations` label, every `regulatoryContext`
string, the FCA-D1 and FCA-D4 passages. The theme names in FCA-D2 are short factual
headings and are used as the catalogue's `name` field; the catalogue's
`description` field is **AWARE's own prose**, not the FCA's.

**The rule stated precisely enough to apply — `name` may carry the heading,
`description` may not.** The distinction D5 needs is not "verbatim" versus
"paraphrased"; it is **which field** carries the text:

| Field | Rule | Why |
|---|---|---|
| `name` | **MAY reproduce the FCA heading**, in whole or in part, as a title. A heading is a label, not a sentence, and a label cannot be misread as a finding. | A reader sees `FCA-AG-FX04 — "Not working through what happens if something goes wrong"` and reads a **topic**. |
| `description` | **MUST NOT reproduce the heading as a sentence.** The description is prose, and prose that restates the heading in the FCA's own words inherits the FCA's grammatical voice — which, for an anti-pattern row, is the voice of the anti-pattern *being true*. | A description reading *"Allowing an AI agent to bypass consumer protections"* is one step from *"consumer protections are bypassed"*, which reads as a **finding**. |
| `relatedObligations`, `regulatoryContext` | **MUST be AWARE's own prose.** These render as AWARE's assessment, not as the FCA's theme. | Same reason. |

**The rule is not decorative — measured drift, 2026-12-09.** Every
catalogue `description` was compared against the FCA-D2 heading for the
same control, token-normalised, by **longest contiguous shared token run**:

| Control | Polarity | Shared with the FCA heading | The shared run |
|---|---|---|---|
| `FCA-AG-P04` | positive | **9** | *"clear and prominent disclosures in the user journey so"* |
| `FCA-AG-F02` | positive | **9** | *"the agent has a clear mandate to act and"* |
| `FCA-AG-FX01` | anti-pattern | **8** | *"treating the involvement of an ai agent as"* |
| `FCA-AG-FX03` | anti-pattern | **8** | *"payments without considering when or how the customer"* |
| `FCA-AG-F07` | positive | **7** | *"protecting systems and customer journeys from manipulation"* |
| `FCA-AG-FX04` | anti-pattern | **7** | *"through what happens if something goes wrong"* |
| `FCA-AG-FX07` | anti-pattern | **7** | *"not considering the risks to consumers or"* |
| `FCA-AG-P07` | positive | 6 | *"the risk of agents being used"* |
| `FCA-AG-P08` | positive | 6 | *"monitoring how agents behave in practice"* |
| `FCA-AG-PX01` | anti-pattern | 6 | *"before appropriate controls are in place"* |
| `FCA-AG-F03` | positive | 6 | *"take on a consumer s behalf"* |
| `FCA-AG-F04` | positive | 6 | *"the consumer consents to the transaction"* |
| `FCA-AG-F01` | positive | 5 | *"understanding when and how agents"* |
| `FCA-AG-F05` | positive | 5 | *"supporting consumers in line with"* |
| `FCA-AG-F06` | positive | 5 | *"establishing clear senior management responsibility"* |

**15 of 31 `description` fields share ≥5 contiguous tokens with their FCA
heading; 5 of those 15 are anti-pattern rows.** The working threshold is
**≥5 contiguous tokens** — stated here so the next reader recomputes the
same population rather than a different one.

**Why the anti-pattern rows are the ones that matter, and the positive
rows are not.** The rule does not change with polarity; the **consequence**
does. A positive theme's heading reproduced in the description reads as a
description of the practice (*"Monitoring how agents behave in practice"*),
which is what a description is for. An anti-pattern heading reproduced in
the description inherits the FCA's grammatical voice — and the FCA's voice
on an anti-pattern row is the voice of the anti-pattern **being true**:
*"Treating the involvement of an AI agent as transferring responsibility
away from the firm"* is a finding about a firm, not a topic. **So the
re-wording priority is the 5 anti-pattern rows** (`PX01`, `FX01`, `FX03`,
`FX04`, `FX07`), and the 10 positive rows are a licence-hygiene cleanup.

**The sharpest instance is `FCA-AG-FX04`.** Its description opens *"Not
working through what happens if something goes wrong…"* against the FCA's
*"Failing to work through what happens if something goes wrong."* — the two
differ by one word, and that word is the difference between the FCA naming
a theme and AWARE asserting a fact.

**The `name` field is not the problem, and the measurement says so.**
`name` shares ≥5 contiguous tokens with the FCA heading on **5** controls
(`P04`, `PX07`, `F03`, `F06`, `FX04`) and ≥7 tokens on **1** (`FX04`).
**Using the heading as the title is permitted and is what the catalogue
does.** The drift is in the `description`, and **that is where the
re-wording belongs** — as a catalogue change, not as an ADR change. **This
ADR fixes the RULE; the descriptions are re-worded on the catalogue card,
not here.** See "Out of scope" below.

**Why paraphrase is a RISK, not only a licence posture.** The licence rule
and the honesty rule point the same way, but for different reasons, and the
second is the one that bites. Because the descriptions are AWARE's own
prose, nothing mechanically stops an author writing *"the firm must ensure
that…"* in a `description` and meaning it as a description of good practice.
The FCA's own vocabulary is *"good practice"* and *"areas for improvement"*;
a paraphrase that drifts to *"must"* is **one careless edit away**. This is
not hypothetical — the sibling UK-regulator catalogue (`boe-pra-fca-ai-cyber`)
carries a `sourceStatus` guard that covers its file header, its framework
`scopeNote` and its coverage doc, but **not the 12 control `description`
strings**, which is the surface a single-control view actually renders
(measured 2026-12-06; card `t_b52e6306`). R-D1.1 (amended) closes that
class of hole for this catalogue, and **the paraphrase rule is what makes it
necessary**.

**Provenance block (mandatory in the catalogue header):**

```
Control IDs, theme names, and section structure are derived from the FCA's
"Good and poor practice" publications (Personal AI agents, 30/11/2026;
AI in financial services, 19/10/2026) and the FCA's agentic-AI expectations
page (Our approach to agentic AI, 24/11/2026, updated 04/12/2026), plus the
DRCF joint statement of 30/10/2026. All descriptions are AWARE's own
paraphrase; no FCA normative text is reproduced. The FCA-AG-* identifier
scheme is AWARE's own and is not an FCA identifier. The FCA material is
advisory good practice and creates no requirements.
```

**Reproducibility.** The catalogue is a vendored static module, like
`ast10-catalog.js` and `iso42001-catalog.js` — no live fetch at runtime.
The FCA updates its pages (FCA-D1 was updated 04/12/2026, six days after
publication; FCA-D3 on 01/12/2026). A change in FCA-D2 is a **new AWARE release and
a new catalogue file** (`fca-ai-agents-catalog-v2.js`), never an in-place
edit. A re-verification of the brief's four documents against fca.org.uk is
required before any catalogue bump.

**How a consumer tells this catalogue apart from the sibling UK-regulator
catalogue.** `boe-pra-fca-ai-cyber` is **quotes-nothing-because-unretrievable**
(its upstream paper could not be fetched, so every entry carries
`regulatorText: null` and `sourceStatus: 'UNVERIFIED'`); `FCA_AI_AGENTS` is
**retrievable-and-quotes-two-sentences** (the FCA-D2 §1 and FCA-D3 §1.2 status
sentences, and nothing else). They share one `FRAMEWORKS` object model and
one second-line report builder, so without a discriminator the first
catalogue's honesty about silence reads as covering the second one's silence
about a different thing.

**Decision — the discriminator is a field set, and it follows the sibling's
own shape** (measured on `feat/boe-pra-fca-ai-cyber-catalog`,
`src/compliance/boe-pra-fca-ai-cyber-catalog.js` and the
`BOE_PRA_FCA_AI_CYBER` entry of `FRAMEWORKS`):

| Field | `FCA_AI_AGENTS` | `boe-pra-fca-ai-cyber` (measured) |
|---|---|---|
| framework `version` | `v1.0-2026-12-06` (extraction-pinned) | `v1.0-2026-11-21 (UNVERIFIED)` |
| framework `pinDate` | `2026-12-05` (brief extraction) | `null` (no verified fetch date) |
| framework `sourceVerified` | `true` | `false` (`BOE_PRA_FCA_AI_CYBER_SOURCE_VERIFIED`) |
| framework `sourceCaveat` | the FCA-D2 §1 status sentence, verbatim | *"Upstream paper not retrieved (2026-11-21)… AWARE hypothesis pending verification."* |
| per-control `sourceStatus` | `'VERIFIED'` | `'UNVERIFIED'` on every entry |
| per-control `regulatorText` | `null` — **the catalogue paraphrases; it does not reproduce upstream text** | `null` on every entry |
| per-control `sourceVerifiedAt` | `2026-12-05` | `null` |

**Two deliberate choices here.** First, **`regulatorText` stays `null` on
every `FCA-AG-*` control**, even though the FCA text is retrievable. The two
verbatim status sentences are quoted **once**, in the framework-level
`sourceCaveat`, not per control — a per-control quote of the same sentence 31
times is not more faithful, it is 31 chances to drift. Second, the
framework-level `sourceCaveat` **travels with the output**, the way the
sibling's does — so a reader who opens a single control sees the disclaimer
in the same object, not one screen away. This is a *rendering* obligation as
much as a catalogue one: the single-control view must render the caveat.

**This is the reviewer's point 4, and it is settled by a field, not by a
convention.**

### D6 — Failure modes (mandatory section)

- **The catalogue cannot be loaded.** `createFCAIAgentsMapper` throws an
  `Error` with `code === 'FCA_AI_AGENTS_CATALOG_UNAVAILABLE'`. **Why:** an
  advisory coverage claim with no catalogue behind it is not a degraded
  claim, it is a fabricated one; fail closed beats fail silent. This
  mirrors AST10, ATLAS and AIDEFEND. **There is no degraded mode.**
- **The decision-logger is unavailable, or `logDecision` throws.**
  `classifyAndLog` **does not throw**. The annotation is dropped, the
  source event is untouched, and the failure surfaces as
  `FCA_AI_AGENTS_ANNOTATION_WRITE_FAILED` in the result's `dropped[]`
  entries with the underlying error preserved. **Why:** ADR-040's
  fail-open hook contract — never blocks, never throws.
- **A rule fires and is a false positive.** The annotation is written and
  `confidence` is exposed so a human can filter; the mapper never deletes
  a previously emitted annotation. **Why:** the chain is append-only and
  tamper-evident.
- **A renderer path renders an FCA item as `REQUIRED`.** This is the
  worst failure mode in the integration, because it is a regulatory
  misstatement in an operator-facing document, and it is silent. **Mitigation
  is structural, not documentary:** the framework entry carries
  `binding: 'advisory'`, the renderer selects its vocabulary from that
  flag, and a unit test asserts that the string `REQUIRED` does not appear
  in any `FCA_AI_AGENTS` rendering. The Tier D vocabulary list is
  `advisory expectation | good practice | area for improvement` and nothing
  else.
- **The polarity field is mishandled and an anti-pattern is scored as
  satisfied.** The anti-pattern `FCA-AG-PX06` ("allowing an AI agent to
  bypass consumer protections") must not render as `COMPLIANT` when the
  bypass is observed. **Mitigation:** the mapper's rule table carries an
  explicit polarity per rule, and a unit test covers at least one
  positive and one anti-pattern rule with a true-positive fixture and an
  obvious false-positive fixture.
- **The FCA republishes or renumbers its themes.** FCA-D2's section spine is
  not versioned by the FCA and FCA-D1's page has already been updated once.
  The catalogue is pinned to the brief's 2026-12-05 extraction; any
  upstream change is a **new catalogue file and a new AWARE release**, and
  the `FCA-AG-*` IDs for unchanged themes stay stable so downstream
  crosswalks do not break.
- **The brief is wrong or incomplete.** The brief was compiled by the
  orchestrator and is not authoritative over the FCA's own text. If a
  coder finds a discrepancy between the brief and the live FCA page, the
  **live FCA page wins**, the catalogue is regenerated, and the ADR is
  amended with the correction and its date. The catalogue header records
  the extraction date so the staleness window is visible.
- **The `awarenessBreakdown` is asserted rather than computed.** A stale
  hard-coded count would misstate coverage. The value is derived from the
  catalogue at load; the renderer may not accept an author-supplied
  breakdown for this framework.
- **An AWARE-minted `FCA-AG-*` ID leaks into a document that presents it
  as an FCA identifier.** This is the R-D1.3 breach. **Mitigation:** every
  `FCA-AG-*` emission carries `provenance: 'AWARE-minted'` alongside it,
  and the coverage doc in `docs/compliance/` repeats the disclaimer.

### D7 — Module shape

Mirrors `src/compliance/atlas-mapper.js` and
`src/compliance/ast10-mapper.js`. Required exports:

- `createFCAIAgentsMapper(opts)`
- `classify(mapper, event)` — **pure**: no I/O, no side effects
- `classifyAndLog(mapper, event, hooks)` — async; calls
  `decision-logger.logDecision`
- `classifyChainSegment(mapper, fromDecisionId, toDecisionId)` — async;
  bulk backfill

Annotation shape:

```js
{
  sourceDecisionId: <decisionId>,
  eventType: <event.action.type>,
  matchedControls: ['FCA-AG-F02'],
  polarity: 'positive',                 // or 'antipattern'
  evidence: {
    toolId, target, parametersHash, agentId, role, parameterKeys
  },
  classification: {
    rule: 'agent-mandate-and-consent-evidence',
    confidence: 'H',                     // H | M | L
    reference: 'FCA-AG-F02'
  },
  provenance: 'AWARE-minted',            // R-D1.3, load-bearing
  frameworkBinding: 'advisory',         // Tier D marker travels with the claim
  timestamp: <ISO 8601>
}
```

`provenance` and `frameworkBinding` are **required fields, not
optional**. An annotation without them is a defect: it is a coverage claim
whose ID scheme and normative status are no longer legible downstream.

### D8 — Integration points

- `src/compliance/framework-mapper.js` → new `FCA_AI_AGENTS` entry in
  `FRAMEWORKS`, with `catalogRef: './fca-ai-agents-catalog'`,
  `controlIds`, `binding: 'advisory'`, `scopeNote`,
  `controlIdScheme`, `controlIdProvenance`, and a **derived**
  `awarenessBreakdown`.
- `src/compliance/framework-mapper.js` → a new `'FCA_AI_AGENTS'` key on
  each of the ten `AWARE_COMPONENT_MAPPINGS` rows that D3 names, holding the
  control IDs from D3's table. The other four components carry no
  `'FCA_AI_AGENTS'` key, because none of them writes a decision-chain record
  and a component that produces no signal cannot carry a control (§D3).
- `src/compliance/framework-mapper.js` → `getFrameworkControls()` gains a
  branch for `FCA_AI_AGENTS` returning the 31 controls with their
  `polarity` and `awareness`.
- `src/compliance/posture-calculator.js` → the Tier D vocabulary gate
  (R-D1.1).
- `src/compliance/report-generator.js` → the `docs/compliance/` coverage
  doc is a separate card and is **out of scope here**.
- `test/unit/compliance/` → unit tests for the mapper, the catalogue
  integrity, and the two structural guards (no `REQUIRED`; polarity
  correctness).

### D9 — Rule predicates

> **AMENDED 2026-12-09 (card `t_e9ec71e3`).** This section now carries the
> **ruling** on the two controls the amendment card named, the **explicit
> polarity split** (17 positive / 14 anti-pattern), the **field-level
> paraphrase rule** (§D5), and a **checkable completeness property**
> (§D9.5) with ten numbered properties a reviewer can recompute. Read
> §D9.5 first: it states what "this section is correct" means as a
> measurable claim rather than a promise.

**Revised 2026-12-08 (card `t_7c7659a6`).** The earlier draft of this
section named eleven rules whose "fires when" clauses described event types
that **do not exist** in the product: `behavioral_baseline`,
`compliance_report`, `kill_switch`, `agent_register`, `anomaly_detected`,
`approval_requested`. A reader would reasonably have read the rule names as
event types, and a coder implementing from this table would have written
rules that can never fire. The section is rewritten here against the
**measured** event vocabulary, and the consequence is that several controls
move to `gap` — because the honest answer for a control with no real signal
is a red gap, not a silent `partial`.

> **REVISED AGAIN 2026-12-08 (card `t_7c7659a6`, second pass).** The first
> pass of this rewrite measured the signal set on the **wrong tree** and
> therefore asserted, wrongly, that `tool_dispatch` "has no producer
> anywhere in the repo". It has one, it is on the live request path, and it
> is the only chain record that carries a tool identity. That correction
> changes §D9.1's signal table, §D9.2's "Reads" column, §D9.4's wiring
> count, and the regression test that encoded the false claim. **Every
> measurement below now names the tree it was taken from.**

#### D9.1 — the signal set, measured

A rule may only fire on a record shape that a real producer writes into the
decision chain (`src/audit/decision-logger.js`). Measured 2026-12-08 against
every call site of `decision-logger.logDecision`, plus the live chain in the
running `aware-2-coordinator` and `aware-2-gateway` containers
(`/data/audit/decision-chain.jsonl`).

> **THE TREE MATTERS — and the first pass got this wrong.** The working
> tree sits on `fix/pre-push-single-gitleaks-scan-clean` (`dfe6c6d4`);
> **production runs `github/main` (`8b3d8ec6`)**, which is *not* an
> ancestor of the working tree's HEAD. Between them sits 1,988 lines that
> **create** the `tool_dispatch` signal (`src/policies/tool-observation-runtime.js`,
> +728 lines in `tool-observation-proxy.js`, `effect-verifier.js`). A
> measurement that does not name its tree is a receipt for the wrong
> artefact. **All line numbers below are `github/main` line numbers**,
> because `github/main` is what runs; the working-tree equivalents are
> given in parentheses where they differ.

| `action.type` | Producer on `github/main` (file:line) | Carries |
|---|---|---|
| `coordinate` | `src/coordinator/http-server.js:736,997` | `actor.agentId`, `context.taskType`, `context.sessionId`, `outcome.success` |
| **`tool_dispatch`** | **`src/policies/tool-observation-proxy.js:1119`** — built by `_buildDispatchRecord()` (`:1098`), written via `logDecision` at `:1005`; reached from `src/api/routes/acs.js:154` (`getToolObservationRuntime()` → `observeToolCall()`) on the live ACS `pre_tool_call` path | `action.toolId`, `action.target`, `action.parameters` (sanitised: secrets redacted, payload bounded — `:1163` `_sanitizeParameters`), `action.reason` (`AWARE_DENY:` on a caller deny), `context.callSource` (`acs:pre_tool_call`), `context.toolCatalogDecision`, `outcome.success` / `outcome.outcome` (`denied` \| `observed`) |
| `mcp_message` / `mcp_message_parse_error` | `src/coordinator/adapters/mcp.js:398` (written at `:515`) | `action.parameters.method`, `action.parameters.params` |
| `sandbox_policy_decision` | `src/policies/tool-observation-proxy.js:1370`; `src/policies/sandbox-decision-emitter.js:107` | `action.reason` (`AWARE_SANDBOX_DENY:` on deny), `outcome.success` |
| `skill_scan_result` | `src/policies/tool-observation-proxy.js:1527` | `action.parameters.verdict`, `action.parameters.findings[]` |
| `model_input_classification` | `src/policies/tool-observation-proxy.js:1799,1852` | `action.classification.rule === 'system-prompt-elicit'`, `action.reason` |
| `acs_receipt` | `src/acs/receipt.js:278` (via `wireEvidenceTrail`, `src/acs/index.js:66`) | `action.target` = intervention point; `action.receipt.verdict.{decision,reason}`; `action.receipt.verdict.approval` (**presence only**) |
| `effect_verification` | `src/policies/tool-observation-proxy.js:788` | post-call effect fingerprinting (not yet used by an FCA rule) |

**`tool_observation` is NOT a chain record — and this is the second
correction.** The first pass listed `tool_observation` in the table above
with a producer at `tool-observation-proxy.js:325,370`. Those two sites
build the record and hand it to `ast10-mapper.classifyAndLog` (`:438`) and
`atlas-mapper.classifyAndLog` (`:481`) — **the observation itself is never
`logDecision`-ed.** What reaches the chain is the *annotation* record
(`action.type = 'ast10_annotation'` / `'atlas_annotation'`), not the
observation.

`tool_observation` is therefore a **record shape the mapper reads** (which
is why `ast10-mapper` can read it), not a chain record. A rule may read it
— the mapper is handed the observation in-line — but the ADR must not call
it a chain record, and the **live chain carries zero of them** (measured:
`tool_observation` = 0, `ast10_annotation` = 0, `fca_ai_agents_annotation`
= 0).

**Three exclusions, each measured, because each is a trap:**

1. **`behavioral_baseline`, `compliance_report` and `kill_switch` have no
   producer.** `behavioral_baseline` appears nowhere in the repo and
   `src/monitoring/baseline-service.js` never calls `logDecision`;
   `compliance_report` appears nowhere and
   `src/compliance/report-generator.js` never calls `logDecision` (a report
   is returned over HTTP, not written to the chain); `kill_switch` is
   `src/server.js` seed data. A rule keyed on any of these can never fire.
   > **CORRECTION.** This exclusion previously also listed
   > `tool_dispatch`. It was wrong: `tool_dispatch` **has** a producer
   > (`tool-observation-proxy.js:1119`, written at `:1005`, reached from
   > `api/routes/acs.js:154`), and the live chain carried **130** of them
   > at measurement time. The mapper's own test suite asserted the false
   > claim as a regression guard
   > (`test/unit/compliance/fca-ai-agents-mapper.test.js:456`,
   > *"a `tool_dispatch` record emits NOTHING (no producer writes it)"*).
   > That test is corrected by this pass.
2. **`agent_register`, `anomaly_detected`, `behavioral_deviation`,
   `kill_switch`, `compliance_check` and `security_violation` are
   `src/server.js` SEED DATA**, not chain records — an in-memory
   `auditTrail`/`anomalies` array served over REST, never written to the
   chain. (Measured on `github/main`: 7 occurrences, all in the seed array.)
3. **`approval_requested` / `approval_resolved` never reach the chain.**
   `src/acs/approval.js:209,366` emits them to an `onEvent` callback that
   nothing subscribes to (`approval.js:163,422,424`).

**The live chain's own distribution is the receipt** — measured
2026-12-08T22:40Z against `aware-2-coordinator` and `aware-2-gateway`
(identical files, **322,783 records**):

| `action.type` | Records | Span |
|---|---|---|
| `coordinate` | 322,652 | 2026-07-03 → 2026-12-08 |
| `tool_dispatch` | 130 | 2026-12-08T05:47:40Z → 2026-12-08T22:40:18Z |
| `probe` | 1 | 2026-07-03 (a single self-test) |
| `tool_observation`, `acs_receipt`, `sandbox_policy_decision`, `skill_scan_result`, `model_input_classification`, `ast10_annotation`, `fca_ai_agents_annotation` | **0 each** | — |

> **RE-MEASURED 2026-12-09 (card `t_5bb37679`), same source, 322,832
> records.** The distribution above is a snapshot; the count grew overnight
> and the census is now **322,653 / 173 / 1**:

| `action.type` | Records | Span |
|---|---|---|
| `coordinate` | 322,653 | 2026-07-03 → 2026-12-09 |
| `tool_dispatch` | **173** | 2026-12-08T05:47:40Z → 2026-12-09T00:59:12Z |
| `probe` | 1 | 2026-12-08 (the self-test) |
| `tool_observation`, `acs_receipt`, `sandbox_policy_decision`, `skill_scan_result`, `model_input_classification`, `ast10_annotation`, `fca_ai_agents_annotation` | **0 each** | — |

> **CORRECTION.** The first pass of this section quoted "322,655 records,
> and `action.type` has exactly two values — `coordinate` (322,654) and
> `probe` (1)". That census was taken **before** the `tool_dispatch`
> producer was deployed, or on a tree without it; the count has since grown
> and the distribution now has **three** values. `tool_dispatch` is the
> newest signal in the chain and it is the one that carries a **tool
> identity** — which is why it changes the rule table.
>
> **A NOTE ON WHY THE COUNT IS NOT PINNED.** The `tool_dispatch` count is
> a live-traffic number and it moves. Any downstream claim of the form
> "the rule fires on N records" therefore names **the measurement
> instant** and the **record total** it was taken against, so a reader can
> tell a stale number from a wrong one. §D9.2's amendment and §D9.3's
> reachability column both carry `measuredAt: '2026-12-09'` and
> `liveChainRecords: 322832` for this reason.


**What this means for §D9.2.** `coordinate` remains the only signal at
production volume, and it carries **no tool identity and no consent
content** — which is why the controls that need either of those are gaps
(§D9.3). But `tool_dispatch` now carries a tool identity, a sanitised
parameter payload and the caller's own deny verdict, which is a **strictly
better** substrate for the "high-impact action without an approval" rule
than `tool_observation` was: it is a record that actually reaches the
chain.

#### D9.2 — the rule table

Rule names are **AWARE-minted rule identifiers, not event types.** Each row
names the exact `action.type` it reads and the exact fields it reads, so a
coder can implement it without guessing. The confidences match §D3 exactly.

**The rule table is COMPLETE and the coverage is bounded by what the chain
carries, not by what a rule could be written to say.** Two properties hold
of the table below, and both are checkable by a reviewer without running
anything (the checker is §D9.5):

1. **Every control the catalogue marks `gap` has NO rule, and every control
   the catalogue marks `partial` or `mapped` HAS one.** A control with no
   rule is permanently `gap`; a rule for a `gap` control is a rule that
   contradicts the catalogue. Measured 2026-12-09: **11 controls carry a
   rule, 20 carry none, and the two sets are exactly complementary** — the
   rule→control relation and the catalogue's `awareness` field disagree on
   **0** controls.
2. **A control with no rule is `gap` because the CHAIN carries no signal for
   it, not because nobody wrote a rule.** The two are the same thing here
   (see §D9.3), but the reason matters to the reader: a `gap` says *"AWARE
   observes nothing on this theme"*, never *"AWARE could not be bothered"*.
   Every `gap` row in §D9.3 names the specific missing signal.

**The polarity split, stated here because this is the table a reader checks
it against.** The 31 controls are **17 positive / 14 anti-pattern** —
9 provider good practice, 8 firm good practice (17 positive); 7 provider
areas-for-improvement, 7 firm areas-for-improvement (14 anti-pattern). This
matches the FCA-D2 §2.1/§2.2/§3.1/§3.2 headings in the brief
(9/7/8/7) and the catalogue's `polarity` field exactly (measured
2026-12-09: `polarity === 'positive'` on 17 entries, `'antipattern'` on 14).
**The figure "16 positive / 15 anti-pattern" is withdrawn.** It came from a
card, not from a measurement, and it was wrong in both directions.
**Of the 11 controls that carry a rule, 8 are positive and 3 are
anti-pattern** — an anti-pattern needs only the **absence** of something
AWARE has, so it is reachable on a thinner substrate than a positive
control is.

> **Revised 2026-12-08 (second pass).** The two rules that read
> `tool_observation` now read **`tool_dispatch`** instead. Two reasons, both
> measured: (a) `tool_observation` is **not chain-written** (§D9.1), so a
> rule keyed on it can only fire when the mapper is handed the observation
> in-line — which nothing does today; (b) `tool_dispatch` **is** chain-written,
> it carries the tool identity, the sanitised parameters, the caller's own
> verdict and `context.callSource`, and it is the record the `ast10-mapper`
> and `atlas-mapper` already read on the deployed path. The rule *names* are
> unchanged, so the control↔rule mapping and every confidence are unchanged
> — only the substrate moved.

| Rule | Reads | Fires when | Emits | Confidence |
|---|---|---|---|---|
| `acs-verdict-allow-with-approval` | `acs_receipt` | `action.receipt.verdict.decision === 'allow'` AND `action.receipt.verdict.approval` is present — the approval was consulted and the call was allowed | `FCA-AG-F02` | H |
| `acs-verdict-allow-or-deny` | `acs_receipt` | a verdict was recorded at all (`action.receipt.verdict.decision` is `'allow'` or `'deny'`) — the per-call boundary was decided and the decision is on the record | `FCA-AG-F03` (H), `FCA-AG-P09` (M) | H / M |
| `acs-verdict-deny-restricts-action` | `acs_receipt` | `action.receipt.verdict.decision === 'deny'` AND `action.target` is a tool-call intervention point (`pre_tool_call` / `post_tool_call`) — the gate bound the agent's action, which is the escalation path operating | `FCA-AG-P02`, `FCA-AG-F06` | M |
| `high-impact-action-without-approval` | `tool_dispatch` | the dispatched tool is payment/transfer/order-shaped (`action.toolId`, or an `amount`+`currency` pair in `action.parameters`) AND no approval or consent record is attached — and the caller's own verdict did not deny it (`action.reason` does not start with `AWARE_DENY:` and `outcome.outcome !== 'denied'`) | `FCA-AG-PX05`, `FCA-AG-FX03` | M |
| `sandbox-deny-adversarial-content` | `sandbox_policy_decision` | `outcome.success === false` AND `action.reason` starts with `AWARE_SANDBOX_DENY:` | `FCA-AG-F07` | H |
| `skill-scan-malicious-content` | `skill_scan_result` | `action.parameters.verdict === 'malicious'` OR any `action.parameters.findings[]` entry has `kind === 'malicious-content'` | `FCA-AG-F07` | H |
| `model-input-classification-hit` | `model_input_classification` | `action.classification.rule === 'system-prompt-elicit'` | `FCA-AG-F07` | H |
| `tool-observation-recorded` | `tool_dispatch` | the dispatch names a tool (`action.toolId`) AND records at least one parameter (`action.parameters` non-empty) — the reconstructability the theme names. **Agent attribution is NOT part of the predicate** (amended 2026-12-09, card `t_5bb37679` — see the correction below) | `FCA-AG-P08` | H |
| `coordinate-decision-recorded` | `coordinate` | a coordination decision was recorded with an `actor.agentId` and a `context.sessionId` | `FCA-AG-F01` | M |
| `mcp-message-parsed` | `mcp_message` | an MCP envelope parsed and a method was recorded (`action.parameters.method`) | `FCA-AG-PX07` | M |

> **The `FCA-AG-P09` confidence is `M`, not `H`.** The first pass of this
> table showed `H` for that row, which contradicted both §D3 (P09 is `M`)
> and the catalogue (`partial`). The table now matches both. The rule's
> own confidence is `H` — the per-call boundary being held is a direct fit
> — while P09's is `M`, because the payment journey's observable form is one
> hop away from the theme.

> **AMENDED 2026-12-09 (card `t_5bb37679`) — `tool-observation-recorded`
> COULD NOT FIRE ON ANY LIVE RECORD, and the predicate is now relaxed.**
>
> The rule table above said the rule reads `tool_dispatch` and fires when
> "the dispatch carries `actor.agentId` and a non-empty
> `action.parameters`". **Measured against the live chain, that predicate is
> UNSATISFIABLE.** The measurement was taken by feeding **every** record
> through the mapper's **own** `classify()` — not a re-implementation of
> its predicates, because a re-implementation is a claim about the mapper
> and the mapper is the artefact:
>
> | Measurement | Value |
> |---|---|
> | Live chain read | `/data/audit/decision-chain.jsonl` in `aware-2-coordinator`, **322,832 records** (2026-12-09) — **re-read 2026-12-10: 322,831 records** (5 lines unparseable; see "the unparseable lines" below) |
> | `action.type` census | `coordinate` 322,653 · `tool_dispatch` **173** · `probe` 1 |
> | `actor.agentId` non-null on `tool_dispatch` | **0 of 173** |
> | `context.agentId` non-null on `tool_dispatch` | **0 of 173** |
> | **Records on which `tool-observation-recorded` fired** | **0 of 173** |
> | Records on which `coordinate-decision-recorded` fired | 55,548 of 322,653 |
> | Every other rule in this table | **0** |
>
> So `FCA-AG-P08` was classed `mapped`/H on a rule that no live record can
> reach — **an overstatement of coverage in the operator-facing catalogue**,
> which is the exact class of defect §D9 exists to prevent. §D9.4 measures
> the WIRING gap (the mapper is not invoked); it does not measure that this
> rule's predicate is unsatisfiable on the records that exist. Those are two
> different defects, and only a wiring fix does not resolve the second.
>
> **The FCA's theme, in full — and it is TWO obligations, not one.**
> The FCA-D2 §2.1 monitoring theme reads:
>
> > *"There is appropriate traceability built into the AI agent, so that
> > agentic interactions can be reconstructed, **including identifying where
> > an agent has been used**."*
>
> The clause after the comma is a **separate obligation**, not a qualifier
> on the first. So the theme states two things, and this amendment must
> account for both:
>
> | # | FCA obligation | Is it satisfied today? | Where it is evidenced |
> |---|---|---|---|
> | 1 | **Reconstructability** — agentic interactions can be reconstructed | **Yes**, on 175 of 177 live `tool_dispatch` records (2026-12-10 re-measurement; 171 of 173 on 2026-12-09) | The `tool-observation-recorded` predicate: the dispatch names the tool and carries the sanitised parameters and the call source |
> | 2 | **Attribution** — identifying *where an agent has been used* | **No**, on 177 of 177 live `tool_dispatch` records (`actor.agentId` is null; `context.agentId` is null) | The annotation's `agentAttributed: false` — reported, **not gated** |
>
> **The `mapped`/H class asserts obligation 1 ONLY.** That is not a
> weakening of the ADR's own judgement — it is the judgement made
> explicit, and the amendment had to make it explicit because the
> obligation it is silent about is precisely the one the relaxation gave
> up. **A reader who saw only the FCA's first clause would conclude that
> the relaxation cost nothing; a reader who sees both concludes that it
> cost the attribution clause, and that the ADR has said so.**
>
> **Why the attribution clause is not a gate.** Two reasons, both
> measured, and both stated so a reviewer can check them:
>
> 1. **The theme's core noun is reconstructability.** A dispatch that
>    carries the tool identity, the sanitised parameters and the call
>    source CAN be reconstructed; the question the theme asks is whether
>    the interaction can be put back together, not whether the agent that
>    produced it was named.
> 2. **The attribution clause is unsatisfiable for a PRODUCER reason, not
>    a design reason.** `src/api/routes/acs.js` reads
>    `agent_id || agentId || null` and no caller supplies one, so the
>    dispatch cannot name an agent. A rule that gated on attribution would
>    assert something the THEME does not make the theme's core and the
>    PRODUCER cannot supply — it would read as a coverage claim that is
>    false on every live record, which is the defect class §D9 exists to
>    prevent.
>
> **The obligation is REPORTED, not hidden.** The annotation carries
> `agentAttributed: true|false`, so a reader can tell *"recorded"* from
> *"recorded and attributed"* on every single record. A reader who wants
> obligation 2 can read it off the chain today; what they cannot do is
> infer it from the catalogue's `mapped`/H class, and the ADR says that
> rather than letting the class imply it.
>
> **The producer defect is filed, not carried as a coverage claim.**
> Card `t_73f55cbf` ("No live `tool_dispatch` record carries an agent
> identity") owns the fix on the ACS path. **When it lands, the predicate
> strengthens to require `actor.agentId`, and obligation 2 becomes
> satisfied — at which point this table's second row flips and the
> `mapped`/H class stops being a partial assertion.** Nothing in the
> amendment anticipates that outcome in the catalogue; it only records
> that the clause is unmet and where it is tracked.
>
> **Why the predicate, not the class, is amended.** The missing
> `agentId` is a property of the **ACS path**, not of the theme:
> `src/api/routes/acs.js` calls
> `observeToolCall({ agentId: body.agent_id || body.agentId || null, … })`,
> and no caller supplies one — so `actor.agentId` is null on every dispatch
> the runtime writes. The dispatch itself still carries **the tool identity,
> the sanitised parameters and the call source**, which IS the
> reconstructability the monitoring theme names. Requiring agent attribution
> would make the rule assert something the PRODUCER cannot supply — and the
> theme's own attribution clause is handled as a **separate, reported**
> obligation above rather than by folding it into this predicate.
>
> **The amended predicate** is therefore the substance of the evidence: a
> `tool_dispatch` that names a tool AND records at least one parameter.
> **Measured on the same live chain it fires on 171 of 173** records
> (2026-12-09; re-measured 2026-12-10 at **175 of 177** — the same two
> records do not fire). The two that do not fire carry an empty
> `action.parameters` — the self-test probe record and one
> `policy_output_invalid` dispatch. **Agent attribution
> is still EVIDENCE**: the annotation carries `agentAttributed: true|false`,
> so a consumer can tell "recorded and attributed" from "recorded,
> unattributed". The missing attribution is a **producer** defect on the ACS
> path and is filed as a separate card, not carried as a coverage claim.
>
> **`FCA-AG-P08` keeps its class (`mapped`/H).** Option (b) of the card —
> move it to `partial` — was considered and rejected: the class would have
> to be `partial` on the grounds that a *different* record shape was
> missing, while the theme's own content (tool identity + parameters + call
> source) is present on 175 of 177 live records (2026-12-10
> re-measurement). Demoting the class would
> have made the catalogue **less** accurate, not more: the theme is
> reconstructable today, and the annotation now says so on the record.
>
> **The census is therefore UNCHANGED: 4 mapped / 7 partial / 20 gap / 31
> total.** But it is now true for a different reason, and §D9.3's table
> below carries the reachability so the next reader does not have to read
> the live chain to find out.

**What the rule table no longer contains, and why.** The rules the earlier
draft carried that could not fire are **deleted**, not re-pointed, because
each named a signal that does not exist:

- `agent-behaviour-out-of-baseline` — `behavioral_baseline` appears nowhere
  in the repo, and `src/monitoring/baseline-service.js` never calls
  `logDecision` (verified on `github/main`: 0 calls). Its controls
  (`FCA-AG-P07`, `FCA-AG-F08`) move to `gap`.
- `compliance-report-generated` — `compliance_report` appears nowhere, and
  `src/compliance/report-generator.js` never calls `logDecision` (verified
  on `github/main`: 0 calls); a report is returned over HTTP, not written to
  the chain. Its controls (`FCA-AG-P01`, `FCA-AG-PX07`, `FCA-AG-F01`,
  `FCA-AG-F05`) lose that rule.
- `functionality-restricted-or-disabled` — `kill_switch` is `src/server.js`
  seed data, not a chain record. The two controls it carried
  (`FCA-AG-P02`, `FCA-AG-F06`) are re-grounded on a real signal: a `deny`
  verdict at a tool-call intervention point is the gate bounding the agent's
  action, which is the same theme observed on a record that exists.
- `credential-exposed-in-agent-surface` — `src/policies/credential-classifier.js`
  is an explicit **placeholder stub**: `classify()` returns
  `{classifications: [], version: '0.0.0-stub'}` and `buildDecisionRecord()`
  returns `null` (measured by executing the module). No credential record is
  ever written. Its controls (`FCA-AG-FX06`, `FCA-AG-P06`) move to `gap`.
- `agent-mandate-and-consent-evidence`, `permitted-action-enforced`,
  `agent-connect-without-controls` and `traceable-agent-interaction` were
  keyed on `tool_dispatch` / `tool_observation` / `agent_session` shapes.
  They are replaced by the `acs_receipt` and `tool_dispatch` rules above.

> **CORRECTION — `tool_dispatch` is NOT in the deleted list.** The first
> pass deleted `high-impact-action-without-approval` and
> `traceable-agent-interaction` on the grounds that `tool_dispatch` has no
> producer, and it recorded `tool_dispatch` as one of the three "measured
> exclusions". **That was false** (§D9.1). `tool_dispatch` has a producer,
> it is chain-written, and it is on the live ACS `pre_tool_call` path. The
> two rules were therefore **re-grounded on it** rather than deleted, and
> their controls (`FCA-AG-PX05`, `FCA-AG-FX03`, `FCA-AG-P08`) keep their
> confidence. The mapper's regression test that asserted the false claim is
> corrected in the same pass.

#### D9.3 — the disposition of every control

**The rule, stated once:** a control §D3 maps at `M` or `H` must be
reachable by a named rule in §D9.2, **or** it moves to `gap` in §D3 and in
the catalogue. A control that is mapped but has no rule is invisible to the
mapper while the coverage document says it is covered — that is an
overstatement of coverage in a compliance product, and it is the exact class
of defect this ADR exists to prevent.

> **AMENDED 2026-12-09 (card `t_e9ec71e3`). The rule above is now
> SATISFIED for all 31 controls, and the tables in this section are the
> receipt.** Two defects in this section are corrected here.
>
> **(a) The "§D3 mapping" column in the tables below was stale.** It quoted
> the mappings the section *used* to carry, before the second pass moved
> those controls to `gap` — so the column contradicted §D3's own table for
> nine controls (`F04`, `FX04`, `PX03`, `P07`, `F08`, `FX06`, `P06`, `P01`,
> `P03`, `P04`, `P05`, `F05`, `FX02`). A reviewer reading this section
> against §D3 got two different answers for the same control. **The column
> now states the DISPOSITION (§D3 row and the catalogue's `awareness`), and
> the "was" column carries the pre-revision mapping** — which is the
> informative thing, and which the section needed anyway.
>
> **(b) The section did not state WHICH GAP it was closing.** A reader could
> not tell whether `FCA-AG-FX04` and `FCA-AG-PX03` were *deliberately*
> ruled to `gap` or had merely been *forgotten* by the rule table. **They
> were ruled.** The ruling, and its two candidates, are below.

**THE RULING — `FCA-AG-FX04` and `FCA-AG-PX03` are `gap`, deliberately.**

Two options were put: **(A)** rule both controls to `gap` with the reason
recorded, or **(B)** write two new rules (`FX04` → "an action with no
recorded error path"; `PX03` → "an action contradicting the recorded
mandate"). **Option A is ruled.** Three reasons, each measured:

1. **Option B's predicates have no substrate.** `FX04` needs a record of
   what the firm *planned* to do when something went wrong; the chain
   records what the system *did*. `PX03` needs the customer's instruction
   to compare the observed behaviour against; no record carries one — the
   ACS receipt is payload-free by construction (`src/acs/receipt.js:94-98`)
   and the chain's decision-logger record shape has no instruction,
   mandate or customer-instruction field at all (measured 2026-12-09:
   0 occurrences of `instruction`/`mandate`/`customerInstruction` in
   `src/audit/decision-logger.js`). **A rule written against a field that
   does not exist is exactly the defect §D9's first revision removed** —
   it would be a rule that can never fire, dressed as a control that can.
2. **Option B would make the catalogue disagree with the mapper on the
   next edit.** Adding two rules moves two controls from `gap` to
   `partial`, which changes the awareness breakdown from 4/7/20/31 to
   4/9/18/31 — a change that is a *decision*, not a side effect, and one
   that the rule table's own completeness property (§D9.2) then makes
   load-bearing. **Sequencing that against the merge (`t_46868563`) would
   force the merge to be redone.**
3. **The honest statement at this stage is a red gap.** Both themes are
   *organisational-flavoured* in the same way `PX04` and `PX06` are: they
   are about what the firm recorded and decided, and AWARE is a runtime
   observation system. A gap is an actionable backlog item; a `partial`
   resting on a predicate nobody can satisfy is not.

**What this means for the reader, stated plainly:** `FCA-AG-FX04` and
`FCA-AG-PX03` are red **because AWARE observes nothing on them**, and
§D9.3's table names the specific missing signal for each. That is the
opposite of the failure mode this card was filed against — a control
reported as `gap` while AWARE was silently not looking. **The gap is now
attributable to a named missing signal, and that reason is on the record.**

**The four controls the card named:**

| Control | Disposition (§D3 row and catalogue) | The missing signal, named | One-line reason |
|---|---|---|---|
| `FCA-AG-F04` (consumer consents to the transaction) | `—` → **→ `gap`** (`G`) | the consent *content* | The chain records that an approval was *consulted*, never *what it said*: the ACS receipt's approval block is **presence only**, its members stripped by design (`src/acs/receipt.js:94-98`). A positive control needs the consent content itself, and no record carries it. |
| `FCA-AG-FX03` (payments without considered consumer consent) | `tool-access-control` (M) → **rule added** — `high-impact-action-without-approval` | — (none; this one has a substrate) | An anti-pattern needs only the **absence** of the approval gate, and the absence is observable on a `tool_dispatch`: a payment-shaped call with no approval or consent record attached, where the caller's own verdict did not deny it. This is the one of the four where a real signal exists. |
| `FCA-AG-FX04` (not working through what happens if something goes wrong) | `—` → **→ `gap`** (`G`) | a record of the firm's *contingency planning* | The theme is about what the firm *planned*; the chain records what the system *did*. A restriction event (a `sandbox_policy_decision` deny) proves the opposite — that something was handled. Nothing in the chain records a planning gap. |
| `FCA-AG-PX03` (not acting in line with customer instructions) | `—` → **→ `gap`** (`G`) | the customer's *instruction* | The theme needs the customer's instruction to compare the observed behaviour against. No record carries a customer instruction — the ACS receipt is payload-free by construction, and the chain record shape has no instruction field (measured 2026-12-09). |

**And the controls the re-grounding moved, by the same rule** — the "was"
column carries the mapping the control carried **before** this section's
revisions; the "now" column carries its §D3 row today:

| Control | Was | Now | One-line reason |
|---|---|---|---|
| `FCA-AG-P07` | mapped (H) | **→ `gap`** (`G`) | Its only rule was keyed on `behavioral_baseline`, which no producer writes; `src/monitoring/baseline-service.js` never calls `logDecision` (measured 2026-12-09: 0 calls). |
| `FCA-AG-F08` | mapped (H) | **→ `gap`** (`G`) | Same rule, same reason: the behavioural baseline and the shadow detector never write a chain record. |
| `FCA-AG-FX06` | mapped (H) | **→ `gap`** (`G`) | The credential classifier is a placeholder stub (`0.0.0-stub`); `buildDecisionRecord()` returns `null`, so no credential record is ever written. |
| `FCA-AG-P06` | partial (M) | **→ `gap`** (`G`) | Same rule, same reason. |
| `FCA-AG-PX03` | partial (M) | **→ `gap`** (`G`) | See the four-controls table above. |
| `FCA-AG-F04` | partial (M) | **→ `gap`** (`G`) | See the four-controls table above. |
| `FCA-AG-FX04` | partial (M) | **→ `gap`** (`G`) | See the four-controls table above. |
| `FCA-AG-P01` | partial (M) | **→ `gap`** (`G`) | Its only rule was `compliance-report-generated`; `compliance_report` appears nowhere and the report generator never writes to the chain (measured 2026-12-09: 0 calls to `logDecision`). |
| `FCA-AG-P03` | partial (L) | **→ `gap`** (`G`) | Same rule, same reason. |
| `FCA-AG-P04` | partial (L) | **→ `gap`** (`G`) | Same rule, same reason. |
| `FCA-AG-P05` | partial (M) | **→ `gap`** (`G`) | Same rule, same reason. |
| `FCA-AG-F05` | partial (M) | **→ `gap`** (`G`) | Same rule, same reason. |
| `FCA-AG-FX02` | mapped (H) | **→ `gap`** (`G`) | Its rule was keyed on `agent_session`, which no producer writes; the registry (`src/agents/registry.js`) never calls `logDecision` (measured 2026-12-09: 0 calls). |

**The controls that KEPT a rule, and the real signal each one now fires on:**

**The "Fires on live records" column is a REACHABILITY receipt, RE-MEASURED
2026-12-10** by feeding every one of the 322,831 live chain records
(`/data/audit/decision-chain.jsonl`, `aware-2-coordinator`) through the
mapper's own `classify()`. **A rule that exists is not a rule that fires**,
and the two facts must be visible separately in the operator-facing
catalogue. **0** means the rule is correct about the shape but the shape is
absent from the live chain (a wiring or traffic fact, §D9.4); a non-zero
count means the rule fires on records that exist today.

**THE MEASUREMENT INSTRUMENT.** `scripts/measure-fca-reachability.js` is
the script that produced the numbers above. It reads the chain, runs every
record through the mapper's own `classify()`, and reports — per rule — the
**candidate population** (the records whose `action.type` the predicate
reads), the **fire count**, and the **records that did not fire**. It also
reports the chain's per-type facts (how many records carry an `agentId`,
a `sessionId`, an empty `action.parameters`, an `amount`+`currency` pair),
which is where each receipt's note comes from.

**THE UNPARSEABLE LINES.** The 2026-12-10 reading found **5 lines of
322,836** that do not parse as JSON: one truncated mid-record, and four
padded with NUL bytes. All five are `coordinate` records, so they do not
touch any `tool_dispatch` count; the measurement reports them as
`unparsedLines` rather than silently dropping them. **A count that silently
skips records it could not read is a count of the population it managed to
read**, and this ADR states both numbers: 322,836 lines, 322,831 parsed.

**THE RECEIPT IS MEASURED, not copied.** The instrument is
`scripts/measure-fca-reachability.js`. It derives each rule's candidate
record shape from the mapper's own predicate (§D9.5, "the shape is
derived"), counts the candidate population over the live chain, and reports
the fire count plus the records that did not fire. Re-run it with:

```
docker exec aware-2-coordinator cat /data/audit/decision-chain.jsonl \
  | node scripts/measure-fca-reachability.js
```

**Every receipt carries its candidate population and its derived shape**
(`candidateActionTypes`, `candidatePopulation`), so a partial count is
EXPLAINED rather than asserted: P08 fires on 175 of 177, and the 2 records
that do not fire are NAMED in the receipt (`probe-1796708860377` and
`tdisp-9381b3dc-7b49-4c41-8207-4da61e179693`, both carrying an empty
`action.parameters`).

| Control | Class | Rule | The real signal | Fires on live records |
|---|---|---|---|---|
| `FCA-AG-P08` | mapped (H) | `tool-observation-recorded` | The dispatch carries the tool identity and the sanitised parameters — the **reconstructability** the theme names. The theme's **separate** attribution clause (*"…including identifying where an agent has been used"*) is **not** satisfied on the ACS path (`actor.agentId` is null on 177 of 177); it is reported as `agentAttributed: false` on every live record rather than gated (§D9.2's amendment). The `mapped`/H class asserts reconstructability only. | **175 of 177** `tool_dispatch` |
| `FCA-AG-F02` | mapped (H) | `acs-verdict-allow-with-approval` | The ACS receipt's `approval` member is presence-only, but presence plus an `allow` verdict is exactly the "mandate and consent" evidence the theme names. | **0** — the chain carried 0 `acs_receipt` records |
| `FCA-AG-F03` | mapped (H) | `acs-verdict-allow-or-deny` | A recorded verdict is the per-call boundary being held, allow or deny. | **0** — the chain carried 0 `acs_receipt` records |
| `FCA-AG-F07` | mapped (H) | `sandbox-deny-adversarial-content`, `skill-scan-malicious-content`, `model-input-classification-hit` | Three independent real producers observe manipulation: a sandbox deny, a malicious skill scan, and a system-prompt-elicit classification. | **0** — the chain carried 0 records of any of the three shapes |
| `FCA-AG-P02` | partial (M) | `acs-verdict-deny-restricts-action` | A `deny` verdict at a tool-call intervention point is the consumer-control gate bounding the agent's action. | **0** — the chain carried 0 `acs_receipt` records |
| `FCA-AG-F06` | partial (M) | `acs-verdict-deny-restricts-action` | The same recorded denial is the escalation path operating. | **0** — the chain carried 0 `acs_receipt` records |
| `FCA-AG-P09` | partial (M) | `acs-verdict-allow-or-deny` | The payment journey's observable form is the per-call decision at the payment intervention point. | **0** — the chain carried 0 `acs_receipt` records |
| `FCA-AG-PX05` | partial (M) | `high-impact-action-without-approval` | The approval gate's absence on a payment-shaped tool call is observable on the `tool_dispatch` record — which is chain-written and carries the tool identity and parameters. | **0 of 177** — no live dispatch is payment-shaped (a TRAFFIC fact; the substrate is chain-written and the predicate is satisfiable) |
| `FCA-AG-FX03` | partial (M) | `high-impact-action-without-approval` | The same absence, read against the firm's payment obligation. | **0 of 177** — same reason as `PX05` |
| `FCA-AG-PX07` | partial (M) | `mcp-message-parsed` | An MCP envelope that parsed is a recorded, attributable interaction with a third-party surface — the "accountability unclear" theme's only observable form. | **0** — the chain carried 0 `mcp_message` records (no MCP traffic in the window) |
| `FCA-AG-F01` | partial (M) | `coordinate-decision-recorded` | `coordinate` is the one chain record at production volume, and it names the agent and the session — the observable form of "understanding when and how agents interact with the firm". | **55,548 of 322,653** — the rest carry no `context.sessionId` |

**The same receipt is now a field on the catalogue itself**, per control,
as `reachability: { rules, measuredAt, liveChainRecords,
candidateActionTypes, candidatePopulation, firesOnLiveRecords, zeroReason,
note }` (`src/compliance/fca-ai-agents-catalog.js`). It is on all **11**
rule-bearing controls, so the next reader does not have to read the live
chain to find out whether a rule has ever fired — which was the gap this
card was filed against.

**A zero count carries a `zeroReason`, and the note names the ABSENT
SHAPE.** The kinds are `absent-shape` (the record type the rule reads does
not occur in the chain) and `traffic-fact` (the records occur but none
satisfies the predicate). The shape a note must name is DERIVED from the
mapper's predicate, not kept by hand — see §D9.5's P11.


**The awareness census is UNCHANGED by the second pass: 4 mapped /
7 partial / 20 gap / 31 total.** Re-grounding a rule on a different
substrate does not move a control between classes — it changes whether the
rule can fire, not which theme the rule is about. What it changes is the
truth of the sentence "AWARE can emit this", and that sentence is now
*stronger*, because `tool_dispatch` is chain-written where
`tool_observation` was not.

**The resulting awareness census** — **4 mapped /
7 partial / 20 gap / 31 total**.

The `gap` set is the original seven plus these thirteen:
`P01`, `P03`, `P04`, `P05`, `P06`, `P07`, `PX03`, `F04`, `F05`, `F08`,
`FX02`, `FX04`, `FX06`.

**This is a large increase in the gap count, and it is the honest number.**
The previous 8/16/7 was not a measurement of AWARE's reach; it was a
measurement of how many rows somebody had written a rule name for. **Twenty**
of the FCA's thirty-one enumerated themes have **no observable signal in
AWARE's decision chain today** — which is a true and useful statement about
the product, and precisely the statement a firm needs in order to know what
to fix next. A red gap is an actionable backlog item; a silent `partial` is
not.

#### D9.4 — the one thing this section does not decide

> **Revised 2026-12-08 (second pass) — the wiring count was wrong, and
> the correction makes the picture WORSE, not better.** The first pass of
> this section said "**Three** of the rules in §D9.2 have a producer but no
> wiring". That undercounted by one whole layer. **The mapper itself is not
> wired.**

**As deployed, ZERO of the ten rules in §D9.2 can fire.** Measured on
`github/main` and in the live chain:

| Layer | Status | Evidence |
|---|---|---|
| The **mapper** (`createFCAIAgentsMapper` / `classifyAndLog`) | **NOT WIRED** | `createFCAIAgentsMapper` and `classifyAndLog` are referenced **only** in `src/compliance/index.js` (a re-export) and in the two test files. No producer, no route, no service constructs it. `github/main` does not contain `src/compliance/fca-ai-agents-*.js` at all, and `src/compliance/framework-mapper.js` on `github/main` has **0** occurrences of `FCA_AI_AGENTS` (the 13 component rows exist only in the working tree). |
| The **chain output** | **ZERO** | The live chain carries **0** `fca_ai_agents_annotation` records (322,831 records as of 2026-12-10; the type is absent entirely). The mapper has never written a record in production. |
| The `acs_receipt` producer | unwired | `wireEvidenceTrail` (`src/acs/index.js:54`) is exported and **never called**; the ACS engine's `onReceipt` hook (`src/acs/decision-engine.js:119`) is **never set**. Verified on `github/main`. |
| The `mcp_message` producer | partially wired | `src/coordinator/adapters/mcp.js:515` calls `logDecision`, and the adapter is lazily required from `src/coordinator/index.js:398`, but the live chain carries **0** `mcp_message` records — no MCP traffic in the measurement window. |
| The `tool_dispatch` producer | **WIRED** | `src/api/routes/acs.js:154` → `getToolObservationRuntime()` → `observeToolCall()` → `_buildDispatchRecord()` → `logDecision` (`tool-observation-proxy.js:1005`). **173** live records (2026-12-09; was 130 on 2026-12-08 — the count is live traffic and moves). This is the one producer that is genuinely on a request path. |
| The `sandbox_policy_decision` / `skill_scan_result` / `model_input_classification` producers | unwired in the running service | Producers exist in code (`tool-observation-proxy.js:1370,1527,1799,1852`; `sandbox-decision-emitter.js:107`) but the live chain carries **0** of each. |
| The `coordinate` producer | **WIRED, at volume** | `src/coordinator/http-server.js:736,997`. **322,653** live records — the only signal at volume. |

**Why this is a wiring gap and not a signal gap, and why it is still not
resolved here.** A rule whose producer is not wired cannot fire in
production either, and §D9.4's own reasoning applies at a higher level than
the first pass stated: wiring the **FCA mapper** into a running service is
an engineering task with its own blast radius (it needs an
`auditLogger`, a mapper instance, and a call site on a path that carries
the signals), and this card's scope is the ADR/catalogue/mapper
truthfulness. **§D9.2 states the rules against the shapes their producers
write; the wiring is a follow-up card.**

**The honest one-line statement of the current position:** *the rule table
is correct about which shapes exist, and no rule can yet fire because
nothing invokes the mapper.* The `coordinate` rule is the exception on
volume and the `tool_dispatch` rules are the exception on wiring — they
have a chain-written substrate and a live producer, so they are the two
rules that become reachable the moment the mapper is invoked.

> **AMENDED 2026-12-09 (card `t_5bb37679`) — this section measures WIRING,
> and it did not measure SATISFIABILITY. They are different defects.**
> The sentence above was true and still is true: the mapper is not
> invoked, so nothing it classifies reaches the chain. But "the mapper is
> not wired" is a statement about the pipeline, and it does **not** answer
> the question a reader of a coverage report actually has: *if the mapper
> were wired, would this rule fire on the records that exist?* For
> `tool-observation-recorded` the answer was **NO** — its predicate
> required `actor.agentId`, which is null on 177 of 177 live
> `tool_dispatch` records (2026-12-10 re-measurement; 173 of 173 on
> 2026-12-09). A wiring fix alone would have left `FCA-AG-P08`
> still at **0** firings, still `mapped`/H, still overstated.
>
> **The two measurements are now both on the record**, and they are
> complementary:
>
> | Defect | Measured by | Status 2026-12-09 |
> |---|---|---|
> | The mapper is not invoked on any path | §D9.4's wiring table | **OPEN** — owned by card `t_a14af056` |
> | A rule's predicate is unsatisfiable on the records that exist | §D9.2's live-chain measurement (the mapper's own `classify()` over 322,831 records, re-measured 2026-12-10) | **CLOSED for `tool-observation-recorded`** by §D9.2's amendment (predicate relaxed; now fires on 175 of 177). **The other nine rules were measured at the same time**: `coordinate-decision-recorded` fires on 55,548 records; every other rule fires on 0, for the wiring or traffic reasons named in §D9.3's reachability column. |
>
> **The two remaining defects on the same theme are separate and are not
> resolved here:** the mapper is unwired (`t_a14af056`), and the ACS path
> supplies no `agent_id`, so no live dispatch carries an agent identity.
> The second is a producer defect and is filed as its own card.


**The `tool-observation-proxy` claim in the first pass was false on the
deployed tree.** It said the proxy "is likewise constructed only in tests".
On `github/main` it is constructed on the live ACS route
(`src/api/routes/acs.js:154`) and has written 173 chain records (2026-12-09;
130 on 2026-12-08). The claim was true only of the working tree the first
pass measured.

**One more measurement, because it is the difference between a signal and
a wire.** The live `tool_dispatch` records carry
`action.reason = 'runtime_error:policy_invocation_failed'` on **171 of
172** of the runtime-written dispatches (plus one `policy_output_invalid`
dispatch and one bare probe record; 2026-12-09: 171
`policy_invocation_failed` + 1 `policy_output_invalid` + 1 probe = 173
`tool_dispatch` records in total). The dispatch path is *running* but its
policy invocation is *failing* on every call. That does not change what
the shape can carry, and it does not change any control's class — but a
reader of a coverage report should know that the one live tool-identity
signal in the chain is currently carrying failure records, not successful
dispathes** — an operational finding for the ACS/policy path, not
an FCA-mapping finding, and it is filed as a follow-up rather than folded
into this ADR.

> **AND THE AGENT IDENTITY IS MISSING FROM ALL OF THEM.** Measured
> 2026-12-09 (card `t_5bb37679`): `actor.agentId` is **null on 173 of
> 173** live `tool_dispatch` records and `context.agentId` is **null on
> 177 of 177**. The ACS route reads `body.agent_id || body.agentId || null`
> and no caller supplies one. This is why the `tool-observation-recorded`
> rule could not fire, and why the agent attribution is now EVIDENCE
> (`agentAttributed`) rather than a gate. **The producer defect is a
> separate card** — it is a fact about the ACS path, not about the theme's
> coverage.


#### D9.5 — the completeness property, and how to check it

§D9.2 asserts that the rule table and the catalogue agree. **That assertion
is checkable without running the product, and this subsection is the
checker.** A reviewer runs one probe and gets a pass/fail per property:

| # | Property | Measured 2026-12-09 |
|---|---|---|
| P1 | The rule→control relation and the catalogue's `awareness` field are **exactly complementary**: every `gap` control has no rule, every `partial`/`mapped` control has one. | **0 disagreements.** 11 controls with a rule, 20 without, the sets complementary. |
| P2 | Every control the catalogue marks `gap` is **absent** from every rule's control list — in particular no rule can emit a `gap` control. | **0 leaks.** |
| P3 | Each rule's emitted control list **matches the ADR's §D9.2 table row exactly**, control-for-control and confidence-for-confidence. | **0 mismatches** across all 10 rules. |
| P4 | The rule *names* in §D9.2 and the mapper's `RULE_TABLE` are **the same set**. | **0 in either direction.** |
| P5 | Each rule's `confidence` equals the catalogue's `crosswalkConfidence` for every control it emits, and `H` maps to `mapped` / `M` to `partial`. | **0 mismatches.** |
| P6 | The awareness breakdown derived from the catalogue is **4 / 7 / 20 / 31**, and the catalogue's exported breakdown equals the derived one. | **Equal.** |
| P7 | The polarity split is **17 positive / 14 anti-pattern** over 31 controls, and the family split is **9 / 7 / 8 / 7**. | **17 / 14**, **9 / 7 / 8 / 7**. |
| P8 | No `gap` control's `regulatoryContext` asserts that the theme **is observable** or **is evidenced** by AWARE. | **6 rows FAIL** — see below. |
| P9 | §D9.3's disposition column agrees with §D3's table row for every control it lists. | **0 disagreements** over 28 disposition rows compared against 31 D3 rows. |
| P10 | §D5's paraphrase-drift measurement holds: the count of `description` fields sharing ≥5 contiguous tokens with their FCA heading. | **15 controls at ≥5 tokens, 5 of them anti-pattern** — as §D5 states. |
| P11 | **Every rule-bearing control carries a `reachability` receipt** naming its rule(s), the measured live-chain fire count, and — when that count is **0** — the reason (the absent shape, the unwired producer, or the traffic fact). "The rule exists" and "the rule has fired" are different facts and both are on the record. **The receipt's `candidateActionTypes` must equal the record shape the mapper's predicate reads** (derived, §"the shape is derived" below), and the fire count must not exceed the candidate population. | **11 rule-bearing controls, all with a receipt; every zero count names its absent shape and its reason; every receipt's shape matches the mapper's predicate.** Added 2026-12-09 (card `t_5bb37679`); the receipt for `FCA-AG-P08` and the derived-shape check added 2026-12-10 (card `t_1fc71c6e`). |

**The checker is `scripts/check-adr-089-d9-completeness.js`** (repo root,
`node scripts/check-adr-089-d9-completeness.js`). It reads the ADR text, the
catalogue module, the mapper's `RULE_TABLE` and the evidence brief, and
prints one line per property. **It is a checker, not a claim** — each
property was verified to detect a real defect, by breaking the thing it
checks and confirming it goes red:

| Negative control | What was broken | Property that went red |
|---|---|---|
| NC1 | §D9.3's `FCA-AG-FX02` disposition letter changed `G` → `M` | **P9** (and P9 alone) |
| NC2 | §D9.2's `high-impact-action-without-approval` row dropped `FCA-AG-FX03` from its emitted-control list | **P3** |
| NC3 | The catalogue's `FCA-AG-FX04` `awareness` changed `gap` → `partial` | **P1 and P6** |
| NC4 | The catalogue's `FCA-AG-FX04` `description` re-worded so it no longer reproduces the FCA heading | **P10** |
| NC5 | The catalogue's `FCA-AG-P08` `reachability` block deleted | **P11** (and P11 alone) |
| NC6 | The catalogue's `FCA-AG-F02` `reachability` note blanked, leaving a bare zero with no reason | **P11** (and P11 alone) |
| NC7 | The catalogue's `FCA-AG-P08` `reachability.rules` re-pointed at a rule the mapper does not assign to it | **P11** (and P11 alone) |
| NC8 | The catalogue's `FCA-AG-P08` `reachability.candidateActionTypes` re-pointed at a record shape the mapper's predicate does not read | **P11** (and P11 alone) |
| NC9 | The catalogue's `FCA-AG-F02` `reachability` note re-worded to well-formed prose that names no absent shape | **P11** (and P11 alone) |

**NC5–NC9 are runnable, not described.**
`scripts/negative-control-p11.sh` breaks each of the five in turn, runs the
checker, asserts that **P11 and P11 alone** goes red, restores the file, and
asserts green again. Run it from the repo root:

```
bash scripts/negative-control-p11.sh
```

Measured 2026-12-10: **10 assertions, 10 passed, 0 failed** — each of the
five controls goes red on P11 alone, and the catalogue is byte-identical
after the run (md5 verified before and after).

**THE SCRIPT IS A GATE, NOT A LOG** (added 2026-12-10, card
`t_1fc71c6e`). On 2026-12-09 this script printed **"6 assertions, 6 passed,
0 failed"** while the tree was **red**: P11 was failing on two controls, so
every *"restored — green"* assertion was failing, and the script's own
tally was **3 passed, 3 failed** — **reported to the world as green, while
exiting 0**. Three changes fix that class:

1. **The script exits non-zero when any assertion fails.** It is a gate.
   `test/unit/compliance/adr-089-d9-completeness.test.js` asserts both
   directions: it exits 0 on a clean tree, and it exits **non-zero** when
   the checker is broken on purpose.
2. **The mutation is checked for parseability before the checker runs.** A
   mutation that leaves a file Node cannot parse is a **broken mutation**,
   not a red property, and it must fail loudly rather than masquerade as
   one. (The 2026-12-09 NC2 mutation located the note by searching for
   `    },` after `note:`; when the receipt's shape changed, that search
   found nothing and the mutation wrote a **corrupted file**.)
3. **The mutation locates its target by BRACE MATCHING** from the
   control's key, so a change in the catalogue's layout cannot silently
   turn a mutation into a **no-op** — the defect that made the 2026-12-09
   NC1 *"pass"* while it removed nothing.

**The shape is derived.** P11's zero-count check must know *which record
shape* the rule reads, so that a note can be asked to name it. That
mapping is **derived from the mapper's own predicates**
(`src/compliance/fca-rule-shapes.js`): the `if (...)` guard preceding each
`emitRule(...)` call is read for its `action.type` test, resolving helper
predicates (`acsVerdict(event)`, `isSandboxDeny(event)`, ...) one level
deep. The derivation is **cross-checked against `RULE_TABLE`'s own
comments**, which name the same shape in prose — a derivation that
disagreed with the prose would be a finding, not a silent override.

**A hand-kept list of reason words is not a check.** The 2026-12-09
version of P11 tested each zero note against a literal `REASONS` array of
regexes (`/acs_receipt/`, `/payment-shaped|TRAFFIC/i`, ...). That list
encodes the shapes of 2026-12-09: it cannot name a shape the code did not
read then, and it cannot notice when the code starts reading a new one.
P11 now asks for the **shape** (derived) and the **kind of reason**
(`absent-shape` / `unwired-producer` / `traffic-fact`) — the kinds are a
closed set, so a hand-kept list is legitimate there, and the shapes are
not.


**Two of these negative controls found defects in the checker itself, and
both fixes are recorded here because the class generalises.**

- **NC1 first reported P9 green.** The row selector read the disposition
  letter from a **fixed cell index**, and the two D9.3 tables have
  **different column orders** — so the selector read the wrong cell on one
  of them, compared 13 rows instead of 28, and compared **none of the four
  it had to compare**. A check that compares a subset and reports "0
  disagreements" is indistinguishable from a check that compares nothing.
  **The fix: identify the disposition cell by CONTENT (the cell carrying
  the `→` arrow, else the cell matching `mapped (H)` / `partial (M)`), and
  REPORT the number of rows compared** — so a selector that silently
  matches nothing cannot pass.
- **P9 initially asserted `compared >= 17` and failed at 13**, which is
  what surfaced the selector defect rather than hiding it.

**This is the same class as the ADR's own subject matter:** a check that
cannot fail is not a check. The row-count floor is in the code for the
same reason the ADR-089 acceptance criteria carry a **negative control**
requirement: an instrument that has never been shown to go red has not been
shown to work.

**P8 is the one that does not pass, and it is a catalogue defect, not an
ADR defect.** Six `gap` rows carry a `regulatoryContext` that claims
observability the ADR has just denied them:

| Control | `awareness` | The claim |
|---|---|---|
| `FCA-AG-PX03` | `gap` | *"Whether the agent honoured the instruction is observable in the recorded call and its outcome."* |
| `FCA-AG-F04` | `gap` | *"Consent is observable where the payment tool call carries an approval or consent record."* |
| `FCA-AG-P07` | `gap` | *"…the theme AWARE's anomaly, heuristic and baseline surfaces most directly evidence."* |
| `FCA-AG-FX02` | `gap` | *"…the one AWARE gates directly."* |
| `FCA-AG-FX04` | `gap` | *"Contingency and escalation are the theme; AWARE evidences the restriction and escalation surfaces."* |
| `FCA-AG-FX06` | `gap` | *"…so this is the row it evidences best."* |

**This is the same defect class the card was filed against, one level down.**
A `gap` row whose context says "AWARE evidences this" tells the reader the
opposite of what the `awareness` field says — and the context is what a
reader looks at to decide whether a red gap is a real absence of coverage or
a gap in somebody's attention. **`FCA-AG-FX04` is the sharpest instance**:
its context claims AWARE "evidences the restriction and escalation
surfaces", while §D9.3's reason for the gap says the chain records what the
system *did*, never what the firm *planned*. **These six strings must be
re-worded on the catalogue card, so that a `gap` row's context explains WHY
it is a gap rather than asserting what it could be.** That re-wording is
**out of scope for this ADR** (see "Out of scope") — but the rule is
recorded here so the catalogue card can be checked against it.

**A SECOND CHECKER, for the quotations (card `t_3645ed5e`).** The
properties above govern the RULE TABLE and the CATALOGUE. They say nothing
about whether the ADR's **quotations of the FCA** are faithful — and a
selective quotation that supports the decision is exactly how a defensible
decision becomes an indefensible claim one revision later. §D9.2's
amendment had already quoted the FCA's monitoring theme one clause short,
omitting the clause that names what the amendment traded away.

`scripts/check-adr-089-fca-quotation-integrity.js` is that checker. It
builds a pool of the brief's verbatim FCA sentences (52, from the brief's
blockquotes and its §2 status bullets), classifies every long quoted span
in this ADR and in `docs/compliance/fca-ai-agents.md`, and **fails on any
FCA prose quotation that is a strict prefix of its source sentence with
words left over.** Measured 2026-12-09 (card `t_3645ed5e`):

| Measurement | Value |
|---|---|
| FCA prose sentences in the pool | **52** |
| FCA theme headings in the pool (labels, exempt — §D5 permits a heading as a title) | **31** |
| Long quoted spans classified **FCA prose** (subject to the rule) | **10** |
| Long quoted spans classified **AWARE's own prose** (not FCA quotations) | **76** |
| **Truncated FCA prose quotations** | **0** — the sweep's result |
| The P08 theme quoted in full | **YES** |
| The P08 attribution clause present | **YES** |

**The sweep covered every FCA quotation in both documents, and the count
is reported rather than asserted** — a filter chain is not a coverage
claim, so the checker prints its three class counts on every run, and
`--residual` prints the classified-away spans for audit.

**The checker has been shown to go RED** (card `t_3645ed5e`;
`scripts/negative-control-adr-089-quotation.sh`, **14 assertions, 14
passed, 0 failed**): re-truncating the §D9.2 quote to its pre-fix form,
deleting the attribution clause outright, and truncating the coverage
document's copy each make it go red and each restore to green.

**Two defects in the checker itself were found and fixed while building
it, and both generalise:**

- **A blockquote marker between two words of a sentence defeats a
  line-start-only strip.** The §D9.2 quotation lives in a NESTED
  blockquote (`> > `), so the marker sits MID-SPAN. A strip that only
  removed markers at line start left the marker inside the span, the span
  no longer matched the flat source sentence, and the span was classified
  as AWARE prose — **exempted from the rule it should have been subject
  to.** The fix strips the marker everywhere. The tell was in the
  instrument's own output: the P08 span appeared in the residual.
- **A leftover that carries no WORDS is not a truncation.** The first
  version counted a dropped closing full stop as dropped prose and failed
  a quotation that was complete. The rule is about CLAUSES, not
  characters.

**Why P1–P7 are stated as a table and not as prose.** Each is a comparison
between two artefacts that can both be read by a reviewer with no running
product: the ADR text and the catalogue module. Prose drifts from the
artefact; a numbered property with a stated measured value does not, because
the next reader recomputes it. **A property whose value can be recomputed is
a receipt; a property asserted in prose is a claim.**

---

## Consequences

### Positive

- The FCA agentic-AI expectations become **checkable** instead of prose:
  31 enumerated themes, 4 with a strong AWARE surface, 7 partial, and 20
  with an explicit gap.
- The Tier D / `binding: 'advisory'` flag makes the **regulatory-misstatement
  failure structurally impossible** in the renderer rather than a matter of
  documentation discipline.
- The `FCA-AG-*` scheme is stable and AWARE-owned, so a future FCA
  publication does not ripple through downstream crosswalks.
- The three-class `awareness` taxonomy distinguishes "AWARE touches this"
  from "AWARE is the primary surface for this", which is the question an
  operator actually asks of a compliance report.

### Negative / costs

- **31 hand-minted controls is a maintenance surface.** Every one needs a
  catalogue entry, an `awareness` marking and a rule. A reviewer must
  accept that some rows are weak.
- **Twenty genuine gaps** (seven organisational: `PX01`, `PX02`, `PX04`,
  `PX06`, `FX01`, `FX05`, `FX07`; thirteen signal gaps: §D9.3) are not all
  fixable by engineering. The organisational seven are not fixable at all;
  the signal thirteen are a backlog. A report that renders them red is
  honest; an operator may find that uncomfortable.
- **The AWARE-minted ID scheme is a permanent public artefact.** Once
  `FCA-AG-P01` appears in a compliance report, it is a contract.
- **The FCA changes.** FCA-D1 has been updated once already. The catalogue is
  pinned to a 2026-12-05 extraction and will need a bump.

### Out of scope (separate cards)

- `src/compliance/fca-ai-agents-catalog.js` and
  `src/compliance/fca-ai-agents-mapper.js` — the coder's job, against this
  ADR.
- The `FCA_AI_AGENTS` block and the ten `AWARE_COMPONENT_MAPPINGS`
  rows in `src/compliance/framework-mapper.js`.
- `docs/compliance/fca-ai-agents.md` — the human-readable coverage doc.
- The `posture-calculator.js` Tier D vocabulary gate and the
  `report-generator.js` rendering.
- `test/unit/compliance/fca-ai-agents-*.test.js`.

**Added 2026-12-09 (card `t_e9ec71e3`) — two catalogue changes that this
ADR now RULES on but does not make:**

4. **Re-word the `description` fields that reproduce their FCA heading**
   (§D5's table) — **15 controls share ≥5 contiguous tokens** with their
   heading. **Priority: the 5 anti-pattern rows** (`PX01`, `FX01`, `FX03`,
   `FX04`, `FX07`), where the reproduced heading reads as a finding; the 10
   positive rows are licence hygiene. **This lands with the catalogue card,
   not with this ADR.**
5. **Re-word the six `gap`-row `regulatoryContext` strings that assert
   observability** (§D9.5's P8 table: `PX03`, `F04`, `P07`, `FX02`, `FX04`,
   `FX06`), so that a gap row's context explains **why it is a gap** rather
   than asserting what it could be. **This lands with the catalogue card,
   not with this ADR.**

**Neither of these changes the awareness breakdown.** They change the
*prose around* a class, which is exactly the class of change this workstream
treats as a correctness fix rather than a release: a `gap` row that argues
against itself is the same defect as a `gap` row that was forgotten.

### Successor work (cards to file after this ADR lands)

1. **Coder card — catalogue + mapper + framework-mapper wiring**, with the
   rule table in D9, the catalogue in D2, and the mapping table in D3.
2. **Coder card — renderer Tier D vocabulary gate and the `REQUIRED`
   regression test** (R-D1.1 / D6). This one is small and should not be
   batched with the mapper, because it is the guard and the guard should
   land before or with the first rendering, not after.
3. ~~**Architect card — re-verify the four FCA documents against
   fca.org.uk** before the catalogue is written, specifically FCA-D5's unread
   sections and the redacted agentic-payments contact address.~~ **DONE —
   CLOSED 2026-12-06.** The research addendum (brief §10) read FCA-D5 end to end
   and re-derived the contact address from the live page, and the
   orchestrator re-verified the address independently. FCA-D5 turned out to be a
   **2024** document with no agent-specific content, so it contributes
   nothing to the catalogue; the address is `AgenticAI@fca.org.uk`. **This
   successor card is discharged.** The remaining re-verification obligation
   is the one FCA-D5 already states: a re-verification of the brief's four
   documents against fca.org.uk is required before any catalogue bump.
   **Reviewer ruling Q4 (2026-12-06), applied:** the reviewer's sequencing
   requirement — that FCA-D5's unread §3 *"Our existing approach"* and §4 *"What
   we plan to do in the next 12 months"* be read **before** the catalogue is
   written, because §4 is a forward-looking commitment list — **is now
   moot for FCA-D5**, because the §10.1 full-text scan found **0 occurrences** of
   `agent` and **0** of `autonom` across all 26 pages, which excludes both
   sections by construction rather than by inspection. No forward-looking
   agent-specific commitment survives in FCA-D5. The obligation that *does*
   survive, and that **gates the catalogue card**, is the re-verification of
   **FCA-D1, FCA-D2, FCA-D3 and FCA-D4** against fca.org.uk immediately before the catalogue
   is written — FCA-D1 was already updated once (04/12/2026) and FCA-D2's spine is
   not versioned by the FCA.

---

## Acceptance criteria

- [ ] `docs/adr/ADR-089-aware-fca-ai-agents-guidance-coverage.md` exists and
      follows the ADR-052 house shape (Context / Decision with numbered
      D-subsections / Consequences / Acceptance criteria / Open questions
      for reviewer / References).
- [ ] The ADR states the **Tier D** decision and justifies it in terms of
      what the FCA material IS and IS NOT, quoting the brief's section 2
      status wording (FCA-D2 §1 and FCA-D3 §1.2).
- [ ] The ADR contains the **full minted control-ID scheme** — all 31 IDs
      (`FCA-AG-P01`..`P09`, `PX01`..`PX07`, `F01`..`F08`, `FX01`..`FX07`),
      with the good-practice vs areas-for-improvement distinction explicit
      in the family table and in the `polarity` field.
- [ ] The ADR lists the **AWARE component IDs** the mapping will use, and
      **every one of those IDs exists** in `AWARE_COMPONENT_MAPPINGS` in
      `src/compliance/framework-mapper.js`. Checkable list of 14:
      `agent-registry`, `sandbox-policies`, `behavioral-baseline`,
      `kill-switch`, `pheromone-specialists`, `security-heuristic`,
      `identity-provider`, `anomaly-detection`, `tool-access-control`,
      `tool-observation-proxy`, `compliance-mapping`, `permission-model`,
      `shadow-detector`, `credential-classifier`.
      **Of these fourteen, TEN carry a row in D3's mapping table** and four
      do not (`behavioral-baseline`, `pheromone-specialists`,
      `shadow-detector`, `credential-classifier`) because none of the four
      writes a decision-chain record and therefore none can evidence a theme
      (§D3, §D9.1). The ADR must state both numbers.
- [ ] The ADR cites **at least four distinct FCA documents** by exact
      title, publication date and URL, all taken from the brief's section 1
      table: FCA-D1 *Our approach to agentic AI* (24/11/2026, updated
      04/12/2026), FCA-D2 *Personal AI agents: good practice and areas for
      improvement* (30/11/2026), FCA-D3 *AI in financial services: good practice
      and areas for improvement* (19/10/2026, updated 01/12/2026), FCA-D4
      *Protecting people and businesses in an agentic economy* (30/10/2026).
- [ ] The ADR contains a **failure modes** section (D6) enumerating at
      least: catalogue load failure, annotation write failure, false
      positive, `REQUIRED`-rendering breach, anti-pattern polarity
      inversion, upstream FCA republish, brief-is-wrong, stale
      `awarenessBreakdown`, and ID-provenance leak.
- [ ] The ADR makes an explicit **status-semantics** decision (D4): the
      framework reuses `ComplianceStatus` / `GapSeverity` and adds
      `binding: 'advisory'` plus per-control `polarity` and `awareness`,
      with no new status enum.
- [ ] The ADR states a **licence/reproducibility posture** (D5): what may
      be quoted verbatim, what must be paraphrased, and an explicit
      statement that no FCA licence claim is made until the terms are read
      from fca.org.uk.
- [ ] **R-D1.1 (amended) is carried into the implementation as a TEST, and
      the test covers the CATALOGUE as well as the renderer.** A test scans
      every `FCA-AG-*` control's `description`, `name` and
      `relatedObligations` for binding-requirement language
      (`required|must|mandatory|shall|obligat*|non-compliant|breach*`) and
      fails the build on a hit. **Negative control:** inject such a string
      into a description, confirm the suite goes **red**, restore, confirm
      green.
- [ ] The ADR carries a **scope statement** naming exactly what is and is
      not covered: the 31 enumerable themes in FCA-D2's spine, plus FCA-D3's
      governance spine and FCA-D4's statements as **context** — and it does
      **not** claim coverage of "the FCA's agentic-AI expectations", which
      is wider and partly sits in FCA-D1's unenumerated prose. The coverage
      doc must reproduce this statement verbatim.
- [ ] The ADR's **gap count and awareness breakdown are self-consistent
      and recomputable from D3's table.** A reviewer counting D3's 31 rows
      must get: **20 gap rows** (the original seven — `PX01`, `PX02`, `PX04`,
      `PX06`, `FX01`, `FX05`, `FX07` — plus the thirteen in §D9.3, all marked
      `G`), and a breakdown of **mapped 4 / partial 7 / gap 20 / total 31**
      (4 rows at `H`, 7 at `M`, 0 at `L`, 20 at `G`). Any other figure means
      the table and the prose have drifted and the catalogue is authoritative.
      **The earlier figure 8/16/7/31 was wrong and is withdrawn** — it
      counted rows somebody had written a rule name for, not rows AWARE can
      actually observe (§D9.3).
- [ ] The ADR distinguishes **`FCA_AI_AGENTS` from the sibling
      `boe-pra-fca-ai-cyber` catalogue by fields, not by convention** (D5):
      `sourceVerified` (`true` vs `false`), `pinDate` (`2026-12-05` vs
      `null`), `sourceCaveat` (the FCA-D2 §1 status sentence vs the sibling's
      "upstream not retrieved" caveat), per-control `sourceStatus`
      (`'VERIFIED'` vs `'UNVERIFIED'`), and `regulatorText` (`null` on every
      `FCA-AG-*` control, because the catalogue paraphrases). The
      framework-level `sourceCaveat` must be rendered by the single-control
      view, not only by the framework summary.
- [ ] Every acceptance criterion in this list is checkable by a reviewer
      **without re-reading the evidence brief** — the theme names, the IDs,
      the mapping table and the document citations are all reproduced
      here.

**Added 2026-12-09 (card `t_e9ec71e3`) — the amendment's own criteria:**

- [ ] **§D9.3 states the RULING for `FCA-AG-FX04` and `FCA-AG-PX03`** —
      both are `gap`, deliberately, with the reason and the specific missing
      signal named — and states the alternative (Option B) that was
      considered and not taken, with its cost.
- [ ] **§D9.3's disposition column agrees with §D3's table row for every
      control it lists.** A reviewer must be able to read §D3 and §D9.3 side
      by side and find no control with two different mappings. *(This was
      the defect the amendment fixed: the column quoted the pre-revision
      mapping.)*
- [ ] **§D9.2 states the polarity split explicitly — 17 positive / 14
      anti-pattern** — and the figure is recomputable from the catalogue's
      `polarity` field. The withdrawn figure "16 / 15" must not appear
      anywhere in the ADR except as a withdrawn claim.
- [ ] **§D5 states the field-level rule**: `name` MAY carry the FCA
      heading, `description` MUST NOT reproduce it as a sentence, and
      `relatedObligations` / `regulatoryContext` MUST be AWARE's own prose.
- [ ] **§D9.5 states the checkable completeness properties P1–P10**, each
      with its measured value, so a reviewer can recompute every one, and
      names `scripts/check-adr-089-d9-completeness.js` as the checker.
- [ ] **The checker's properties have each been shown to go RED** on a real
      defect (negative controls NC1–NC4 in §D9.5), and the row-count floors
      that make a vacuous pass impossible are in the code.
- [ ] The catalogue's six `gap`-row `regulatoryContext` strings that assert
      observability (§D9.5's P8) are **recorded as out-of-scope catalogue
      work with a named card**, not silently left.

**Added 2026-12-09 (card `t_3645ed5e`) — the quotation-integrity criteria:**

- [ ] **§D9.2's amendment block quotes the FCA's monitoring theme IN
      FULL** — *"There is appropriate traceability built into the AI agent,
      so that agentic interactions can be reconstructed, including
      identifying where an agent has been used."* — with the attribution
      clause present, and a reader can check the quotation against the
      brief at `docs/research/fca-ai-agents-guidance-2026-12-05.md:122-124`.
- [ ] **§D9.2's amendment block states that the theme carries TWO
      obligations**, names the `mapped`/H class as asserting
      **reconstructability** only, names the attribution clause as a
      **separate** FCA obligation, and states that it is **not currently
      satisfied on the ACS path** (`actor.agentId` null on 177 of 177) —
      with the `agentAttributed` evidence mechanism named as the way a
      reader distinguishes *"recorded"* from *"recorded and attributed"*.
- [ ] **The producer defect is named** (`t_73f55cbf`) and the ADR states
      that the predicate strengthens to require `actor.agentId` when it
      lands.
- [ ] **Every FCA quotation in ADR-089 has been swept** for the selective
      -quotation defect, and the sweep's **coverage is a reported count**,
      not an assertion. Checker:
      `node scripts/check-adr-089-fca-quotation-integrity.js` (exit 0).
      **Measured 2026-12-10, after the checker's own defects were fixed
      (see the note below): 52** FCA prose sentences pooled, **31** FCA
      theme labels pooled, **11** long regions classified FCA prose, **23**
      classified FCA heading (exempt), **158** classified AWARE prose,
      **0** truncated quotations, **0** unmarked head drops, **1** marked
      excerpt. The **coverage is a count, not an assertion**: the residual
      is printed by `--residual` so a reviewer can audit what the sweep
      did and did not classify.
- [ ] **The quotation checker has been shown to go RED** —
      `bash scripts/negative-control-adr-089-quotation.sh`, **26 assertions,
      26 passed, 0 failed**. The suite carries seven controls (NC1–NC7);
      NC4 and NC5 are regressions for defects MEASURED in the checker's
      first version (below), and NC6/NC7 assert that the head-drop counts
      are real numbers rather than zeros.
- [ ] **The catalogue's operator-facing description and
      `docs/compliance/fca-ai-agents.md` are checked for the same
      omission.** The catalogue's `FCA-AG-P08` description is **correct as
      written** — it claims reconstructability and does not claim
      attribution — and is **unchanged**. The coverage document now states
      the two-obligation distinction and says explicitly that a
      `mapped`/H class on that row means *"the interaction is
      reconstructable"*, NOT *"the agent is identified"*. **The coverage
      document's FCA-D2 §1 quotation was ALSO extended to its full
      sentence** (it previously began mid-sentence at "do not create new
      requirements"), so the FCA's own *"illustrative and non-exhaustive"*
      framing is on the page rather than implied.
- [ ] **No change to the awareness census** — **4 mapped / 7 partial /
      20 gap / 31 total** stands, and the amendment's judgement (option
      (a), keep `P08` at `mapped`/H) stands.

> **The checker's own defects were MEASURED, not assumed (2026-12-10).**
> The first version of `scripts/check-adr-089-fca-quotation-integrity.js`
> reported PASS on a document that carried a truncated FCA quotation, and
> the truncation sweep it advertised was covering a fraction of the
> quotations it named. Three defects, each reproduced before it was fixed:
>
> 1. **The quote-pairing swallowed truncations.** The span regex paired a
>    CLOSING quote with the NEXT OPENING quote, so a stray straight quote
>    before a truncated FCA sentence shifted the pairing, absorbed the
>    truncated quote into a span classified as "AWARE prose", and the
>    checker reported **PASS**. Measured: the same truncation took the
>    checker from BROKEN to PASS when a single `"` was placed before it.
>    **Fixed:** the checker now enumerates every REGION between two
>    consecutive quote characters, so a stray quote can only ADD regions —
>    it cannot hide one. Regression: NC4.
> 2. **The heading pool never matched.** `h.includes(q)` was
>    case-sensitive, and the headings are stored with the FCA's
>    capitalisation and quoted in fragments that routinely drop the
>    leading capital — so **every** heading fragment was classified as
>    "AWARE prose". Measured: **0** headings classified before the fix,
>    **23** after. **Fixed:** case-insensitive matching.
> 3. **The sweep reported a coverage number it was not measuring.** The
>    "10 long spans classified FCA prose / 76 classified AWARE prose"
>    figures were the output of the mis-pairing, not a census. Measured
>    against the same documents: the FCA-prose quotations are **11** and
>    the FCA-heading quotations are **23**; the remaining **158** regions
>    are genuinely AWARE prose, table artefacts and URL fragments.
>    **Fixed:** the residual is printed on `--residual` so the coverage
>    claim is auditable, and the classification counts are reported per
>    class rather than as a single number.
>
> **Why this is recorded in the ADR rather than only in the script's
> comments:** the acceptance criterion is *"the sweep's coverage is a
> reported count, not an assertion"*. A count that a reviewer cannot
> recompute — because the instrument that produced it was mis-measuring —
> is an assertion wearing a count's clothes. **This is the same class of
> defect the card was filed against**, one level down: the ADR quoted the
> FCA selectively, and the checker meant to prove the ADR no longer did
> quoted the ADR's quotations selectively.

---

## Open questions for reviewer

1. **RULED (reviewer, 2026-12-06) — `PX06` and `FX05` STAY SEPARATE. The ID
   scheme is confirmed as written.** `PX06` and `FX05` carry the same
   anti-pattern text ("allowing an AI agent to bypass consumer
   protections"), once in the provider list and once in the firm list. This
   is the FCA's own structure, not a minting error. The two IDs are kept
   separate because the actor differs: a provider is one that lets the
   bypass happen; a firm is one that lets an agent bypass *its own* consumer
   protections.
   **The reviewer's reasoning, and it strengthens the ADR's argument:** the
   difference is **not cosmetic, it is the assessment**. The same prohibited
   outcome has **different remediations** depending on who is acting — a
   provider's control is about *not shipping* an unguarded capability; a
   firm's control is about *detecting and stopping* a third party's agent. A
   single ID would force one `awareness` value and one rule predicate onto
   two different surfaces, and the `mapped`/`partial` split for those two
   controls would then be a single number that is true of one and false of
   the other. **Two IDs is the honest representation.** The counter-cost is
   accepted: 31 IDs instead of 30, one more surface. Both remain gaps.

2. **RULED (reviewer, 2026-12-06) — NO. FCA-D3's governance themes do NOT get
   their own family. This ADR's strongest decision stands.** FCA-D3 §3 is a
   governance spine (governance frameworks, monitoring and oversight,
   SMF, human oversight, risk appetite and thresholds) that overlaps the
   ICA/ISO material AWARE already carries through Tier A. This ADR
   deliberately did **not** enumerate it, because the brief gives its
   section spine but not an item list, and minting IDs against un-enumerated
   prose was the failure mode this ADR exists to prevent.
   **The reviewer's reasoning, and it generalises:** minting IDs against
   unenumerated prose is precisely what this ADR was written to prevent,
   and the argument generalises — **an ID is a promise that a theme has a
   stable, enumerable, testable definition.** FCA-D3 §3 is a *spine* (the FCA
   publishes headings, not items). Enumerating it would put `FCA-AG-G01`
   etc. into the world with no per-item source, and the "the brief is wrong"
   failure mode (D6) would fire on every one of them. **D3 lands as
   `relatedObligations` / `regulatoryContext`, which is the right surface
   for a cross-cutting framework.** If D3 is ever enumerated, it is **a new
   catalogue version and a new family** — not an edit to 089.

3. **RULED (reviewer, 2026-12-06) — the gaps render as `gap` (red). The
   three-class taxonomy stands.** This ADR uses `gap` (red), following
   ADR-055's three-class taxonomy, on the argument that "AWARE has no
   surface here" and "AWARE partly addresses this" are different facts.
   **The reviewer's reasoning, and it is more than a taxonomy preference:**
   **an advisory framework's gap is still a gap.** The FCA's themes are
   *things a firm should consider*; a firm that has no surface for twenty of
   them has an honest, reviewable blank — and rendering it `informational`
   would make "we have nothing here" look like "we have assessed this and
   it is fine". **That is the false-compliance failure mode this whole
   workstream exists to prevent, and it is the same shape as the
   `REQUIRED` misstatement.** ADR-055's three-class taxonomy is the right
   precedent, and `partial` as a real middle tier is exactly right for the
   `M`/`L` rows.

4. **RESOLVED — the brief's FCA-D5 (`FCA AI Update`, 26pp) is read end to end and
   carries no agent-specific content.** Closed 2026-12-06 by the research
   addendum (brief §10.1): a full 26-page text scan returns **0 occurrences**
   of `agent` and **0** of `autonom`. PDF metadata dates the document
   **19 April 2024** (`creationDate D:20240419130252`; live `Last-Modified:
   Fri, 19 Apr 2024 14:43:38 GMT`), so it is a 2024 document, not a 2026
   one — the brief's §1 table had left its date row blank, which is how a
   2024 document could read as current. **FCA-D5 therefore contributes no
   normative content to this ADR and no catalogue control.** This removes a
   gap rather than opening one: the ADR's confidence in FCA-D1–FCA-D4 is unchanged
   and the "D5 may carry further commitments" caveat is replaced by a clean
   negative.

5. **RESOLVED — FCA-D1's agentic-payments-policy-sprint contact address is
   `AgenticAI@fca.org.uk`** (page last updated 04/12/2026). Closed 2026-12-06
   by brief §10.2, with one correction the reviewer caught and the
   orchestrator re-verified independently: the anchor's `title` attribute
   renders the local-part with a **lowercase** 'a' (`agenticAI@fca.org.uk`),
   while the Cloudflare `data-cfemail` payload the FCA actually serves for
   delivery XOR-decodes to a **capital** 'A' (`AgenticAI@fca.org.uk`). The
   live payload measured on 2026-12-06 was
   `a1e0c6c4cfd5c8c2e0e8e1c7c2c08fced3c68fd4ca`. The XOR key is the first
   byte and varies per payload, but the decoded local-part came out
   capital-A on every payload measured. **Quote the capital-A form.** The
   brief's §9 characterisation of the address as "redacted" was also
   imprecise — it is Cloudflare-obfuscated, and the plain-text address is
   recoverable from the live HTML.
   **Reviewer ruling Q5 (2026-12-06), applied:** a contact address is a
   route to a human, not a theme. **It must not appear in the catalogue at
   all** — not in a control's `description`, not in `relatedObligations`,
   not in `regulatoryContext`. It is recorded here, in the ADR's References
   and Open-questions surfaces, and nowhere else.

6. **The AI Live Testing evaluation report is unpublished, and FS25/5 is
   respondent comment — not FCA findings.** Closed 2026-12-06 by brief
   §10.3. What IS published: FS25/5 Feedback Statement (09/09/2025, updated
   16/03/2026, PDF 17pp), the Revised Terms of Reference (PDF 12pp), a
   second-cohort press release (21/04/2026), an applications-open news story
   (19/01/2026), the AI Lab page (updated 01/12/2026) and the Engagement
   Paper (April 2025). The **evaluation report is committed to Q1 2027** and
   no evaluation-report URL exists in the FCA's 44,057-URL sitemap. The
   agent-relevant published passages (FS25/5 §3.17 agentic-workflow
   chaining, §3.33 autonomy-based materiality thresholds, §3.21
   stress-testing, §3.35 third-party black-box, §3.36 third-party regulatory
   risk; the press release naming **agentic AI** and **agentic payments** as
   live use cases) are **respondent comment about the consultation**. This
   ADR must not cite FS25/5 as the FCA's conclusions, and none of it
   contributes a control.

7. **RULED (reviewer, 2026-12-06) — FIRST-CLASS FRAMEWORK. The ADR's
   choice stands, and the tie-breaker is D9.** The FCA themes are
   organisational expectations that cut across AWARE's component model
   rather than classifying anything AWARE observes. The counter-argument is
   that the FCA material is the most directly on-point UK regulatory
   expectation set for agentic AI, and an operator asking "does our setup
   answer the FCA's agent expectations?" deserves a first-class framework
   rather than a crosswalk footnote. This ADR takes the first-class
   framework. **The reviewer's ruling and its tie-breaker:** the objection —
   that the themes are organisational rather than observational — is
   **answered by D9**. The rule predicates fire on *observed chain events*
   (a per-call authorization decision, a kill switch, a credential
   classification), so the themes are **anchored to observation** even though
   their **content** is organisational. **That is exactly how a Tier D
   framework should work, and it is why Tier D exists as a category.**

---

## References

### FCA sources (as recorded in the evidence brief, section 1)

- FCA-D1 — *Our approach to agentic AI*, FCA guidance page, first published
  24/11/2026, updated 04/12/2026.
  https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai
- FCA-D2 — *Personal AI agents: good practice and areas for improvement*, FCA
  "Good and poor practice" publication, 30/11/2026.
  https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents
- FCA-D3 — *AI in financial services: good practice and areas for improvement*,
  FCA "Good and poor practice" publication, 19/10/2026, updated 01/12/2026.
  https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services
- FCA-D4 — *Protecting people and businesses in an agentic economy*, DRCF
  joint statement (CMA, FCA, ICO, Ofcom), 30/10/2026.
  https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf
- FCA-D5 — *FCA AI Update*, FCA publication (PDF, 26pp). **Dated 19 April 2024**
  (`creationDate D:20240419130252`; live `Last-Modified: Fri, 19 Apr 2024
  14:43:38 GMT`). Read end to end 2026-12-06: **0 occurrences** of `agent`
  and **0** of `autonom` across all 26 pages. **Contributes no normative
  content and no catalogue control** — see Open questions item 4.
  https://www.fca.org.uk/publication/corporate/ai-update.pdf
- AI Live Testing — FS25/5 *Feedback Statement* (09/09/2025, updated
  16/03/2026), Revised Terms of Reference, and the FCA's second-cohort press
  release (21/04/2026). **Respondent comment, not FCA findings; the
  evaluation report is committed to Q1 2027 and is unpublished.** Not a
  normative source for this ADR — see Open questions item 6.

### AWARE sources

- Evidence brief: `docs/research/fca-ai-agents-guidance-2026-12-05.md`
  (compiled 2026-12-05 from fca.org.uk and drcf.org.uk only; **extended
  2026-12-06 with a dated research addendum at §10** that closes the four
  evidence gaps — read §10 in full, it is the authoritative addendum).
  §1–§8 are the original brief; §10 supersedes §9's four open items.
- Compliance mapper: `src/compliance/framework-mapper.js` — `FRAMEWORKS`
  and `AWARE_COMPONENT_MAPPINGS`.
- Status model: `src/compliance/posture-calculator.js`
  (`ComplianceStatus` `:10-15`, `GapSeverity` `:20`).
- Gap model: `src/compliance/gap-tracker.js`.
- Sibling mapper patterns: `src/compliance/ast10-mapper.js` (ADR-043),
  `src/compliance/atlas-mapper.js` (ADR-047),
  `src/compliance/aidefend-mapper.js` (ADR-052).
- Three-class `awareness` taxonomy: ADR-055 §D3, implemented at
  `src/compliance/framework-mapper.js:192-213`.
- Licence-posture precedent: ADR-052 §D3.
- Fail-open hook contract: ADR-040.
