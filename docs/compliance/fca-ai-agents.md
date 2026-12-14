# FCA AI-agents guidance — AWARE Coverage

**Last updated:** 2026-12-08
**Source spec:** the FCA's *Good and poor practice* publication on personal AI
agents (30/11/2026) — "Personal AI agents: good practice and areas for
improvement" — together with the FCA's agentic-AI expectations page
("Our approach to agentic AI", 24/11/2026, updated 04/12/2026) and the DRCF
joint statement of 30/10/2026.
**Spec URL:** https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents
**Decision record:** `docs/adr/ADR-089-aware-fca-ai-agents-guidance-coverage.md`
**Evidence brief:** `docs/research/fca-ai-agents-guidance-2026-12-05.md`
**Framework entry:** `FCA_AI_AGENTS` in `src/compliance/framework-mapper.js`
**Catalogue:** `src/compliance/fca-ai-agents-catalog.js` (vendored, frozen)
**Mapper:** `src/compliance/fca-ai-agents-mapper.js`

> **Advisory good practice, not a regulatory requirement; AWARE coverage is
> not a compliance assertion.** The FCA publishes no numbered control
> identifiers. Every `FCA-AG-*` ID in this document is **AWARE-minted** over
> the FCA's enumerated themes and is not an FCA identifier.

## Why this document exists

ADR-089 decided that AWARE would support the FCA's agentic-AI guidance as a
**Tier D** framework: *advisory regulatory guidance — good-practice
publication*. That is a different kind of object from everything else in
AWARE's compliance module. ISO 27001, ISO 42001 and DORA carry binding legal
weight; CSA AI CM and NIST AI RMF are structured voluntary frameworks with
publisher-issued control IDs; OWASP AST10, MITRE ATLAS and OWASP MCP Top 10
are behaviour/risk taxonomies. The FCA publishes **unnumbered prose** and
states in its own words that its examples *"do not create new requirements,
prescribe a single model or replace firms' responsibility to meet their legal
and regulatory obligations."*

This document records, for a human reader:

1. The scope of the coverage claim, and — more importantly — what the claim
   does **not** cover.
2. The 31 enumerated themes and their AWARE awareness class.
3. The AWARE component → theme cross-walk.
4. The twenty honest gaps — seven organisational, thirteen signal — and what
   each kind means.
5. The vocabulary constraint that binds every rendering of this framework.

## Scope statement

> Coverage of the 31 enumerable themes in the FCA's personal AI-agents
> good-practice spine, plus the broader financial-services AI governance spine
> and the multi-regulator joint statement as regulatory context. AWARE does
> NOT claim coverage of "the FCA's agentic-AI expectations", which is wider
> and partly sits in unenumerated prose. Advisory good practice, not a
> regulatory requirement; AWARE coverage is not a compliance assertion.

The broader financial-services AI governance spine (governance frameworks,
monitoring and oversight, senior-management responsibility, human oversight,
risk appetite and thresholds) and the multi-regulator joint statement are
**context**, carried per-control in `relatedObligations` and
`regulatoryContext`. They are deliberately **not** enumerated into controls:
the source material publishes headings, not an item list, and minting IDs
against unenumerated prose is the failure mode ADR-089 exists to prevent.

## Coverage summary

| Metric | Value |
|---|---|
| FCA themes enumerated in the catalogue | 31 |
| Provider good practice (FCA-D2 §2.1) | 9 — `FCA-AG-P01`..`P09` |
| Provider areas for improvement (FCA-D2 §2.2) | 7 — `FCA-AG-PX01`..`PX07` |
| Firm good practice (FCA-D2 §3.1) | 8 — `FCA-AG-F01`..`F08` |
| Firm areas for improvement (FCA-D2 §3.2) | 7 — `FCA-AG-FX01`..`FX07` |
| Awareness: mapped | 4 |
| Awareness: partial | 7 |
| Awareness: gap | 20 |
| Awareness total | 31 |
| AWARE components mapped to FCA themes | 10 |
| AWARE components intentionally absent | 4 — `behavioral-baseline`, `pheromone-specialists`, `shadow-detector`, `credential-classifier` (none writes a decision-chain record, so none can evidence a theme — ADR-089 §D9.1) |
| `binding` flag | `advisory` (Tier D) |
| `controlIdScheme` | `FCA-AG-<family><nn>` |
| `controlIdProvenance` | `AWARE-minted; the FCA publishes no control identifiers` |
| Source verification | `sourceVerified: true`, `pinDate: 2026-12-05` |

The `awarenessBreakdown` above is **derived from the catalogue at load**, not
asserted in the source. A hard-coded count would misstate coverage and could
not be checked against the catalogue.

### The awareness classes

| Class | Meaning | Rendered as |
|---|---|---|
| `mapped` | AWARE directly emits the evidence for this theme (confidence H) | green |
| `partial` | AWARE touches the theme but is one hop away (confidence M or L) | amber |
| `gap` | No AWARE surface (confidence G) | red |

An advisory framework's gap is still a gap. "AWARE has no surface here" and
"AWARE partly addresses this" are different facts, and folding them together
would make "we have nothing here" look like "we have assessed this and it is
fine".

### The `X` infix and polarity

The `X` infix marks an anti-pattern: `PX` is provider, `FX` is firm. Every
catalogue entry carries `polarity: 'positive' | 'antipattern'`.

- A **positive** control is satisfied when the evidence shows the behaviour.
- An **anti-pattern** control is satisfied when the evidence shows the
  behaviour is **absent**.

The mapper emits one annotation per control so the polarity of an annotation
is never ambiguous. An observed anti-pattern must never render as satisfied —
getting this backwards would make a report read "consumer protections
bypassed: COMPLIANT".

## The 31 themes

Provider — good practice (FCA D2 §2.1):

| ID | Theme | Polarity | Awareness | Confidence | AWARE components |
|---|---|---|---|---|---|
| `FCA-AG-P01` | Agent authorisation boundary and early regulator engagement | positive | **gap** | G |  —  |
| `FCA-AG-P02` | Consumer clarity and meaningful control | positive | partial | M | `permission-model`, `kill-switch` |
| `FCA-AG-P03` | Financial promotion rules for agent-led promotions | positive | **gap** | G |  —  |
| `FCA-AG-P04` | Consumer disclosures in the user journey | positive | **gap** | G |  —  |
| `FCA-AG-P05` | Reputable sources for financial information | positive | **gap** | G |  —  |
| `FCA-AG-P06` | Protection of personal and financial information | positive | **gap** | G |  —  |
| `FCA-AG-P07` | Controls mitigating fraud and crime risk | positive | **gap** | G |  —  |
| `FCA-AG-P08` | Monitoring agent behaviour in practice | positive | **mapped** | H | `tool-observation-proxy`, `anomaly-detection`, `kill-switch`, `compliance-mapping` |
| `FCA-AG-P09` | Understanding the payment journey | positive | partial | M | `tool-access-control`, `permission-model` |

Provider — areas for improvement (FCA D2 §2.2):

| ID | Theme | Polarity | Awareness | Confidence | AWARE components |
|---|---|---|---|---|---|
| `FCA-AG-PX01` | Launching capability ahead of controls and regulator engagement | antipattern | **gap** | G |  —  |
| `FCA-AG-PX02` | Consumers not given relevant risk information | antipattern | **gap** | G |  —  |
| `FCA-AG-PX03` | Agent behaviour departing from customer instructions | antipattern | **gap** | G |  —  |
| `FCA-AG-PX04` | Different consumer needs not considered | antipattern | **gap** | G |  —  |
| `FCA-AG-PX05` | Active approval not considered where it fits | antipattern | partial | M | `permission-model`, `tool-access-control` |
| `FCA-AG-PX06` | Consumer protections bypassed by an agent | antipattern | **gap** | G |  —  |
| `FCA-AG-PX07` | Accountability and protections unclear or hard to find | antipattern | partial | M | `compliance-mapping` |

Firm — good practice (FCA D2 §3.1):

| ID | Theme | Polarity | Awareness | Confidence | AWARE components |
|---|---|---|---|---|---|
| `FCA-AG-F01` | Understanding agent interaction with the firm | positive | partial | M | `compliance-mapping` |
| `FCA-AG-F02` | Agent mandate and consumer consent | positive | **mapped** | H | `agent-registry`, `identity-provider`, `permission-model`, `tool-access-control` |
| `FCA-AG-F03` | Actions an agent may take on a consumer's behalf | positive | **mapped** | H | `permission-model`, `tool-access-control` |
| `FCA-AG-F04` | Consumer consent to payment transactions | positive | **gap** | G |  —  |
| `FCA-AG-F05` | Consumer support within existing expectations | positive | **gap** | G |  —  |
| `FCA-AG-F06` | Senior management responsibility and escalation | positive | partial | M | `kill-switch`, `compliance-mapping` |
| `FCA-AG-F07` | Protection of systems and journeys from manipulation | positive | **mapped** | H | `sandbox-policies`, `anomaly-detection`, `security-heuristic` |
| `FCA-AG-F08` | Fraud and financial crime risk arising from agents | positive | **gap** | G |  —  |

Firm — areas for improvement (FCA D2 §3.2):

| ID | Theme | Polarity | Awareness | Confidence | AWARE components |
|---|---|---|---|---|---|
| `FCA-AG-FX01` | Agent involvement treated as transferring responsibility | antipattern | **gap** | G |  —  |
| `FCA-AG-FX02` | Agents connecting without appropriate controls | antipattern | **gap** | G |  —  |
| `FCA-AG-FX03` | Payments without considered consumer consent | antipattern | partial | M | `tool-access-control` |
| `FCA-AG-FX04` | Not working through what happens if something goes wrong | antipattern | **gap** | G |  —  |
| `FCA-AG-FX05` | Consumer protections bypassed by an agent on the firm side | antipattern | **gap** | G |  —  |
| `FCA-AG-FX06` | Agents able to access security credentials | antipattern | **gap** | G |  —  |
| `FCA-AG-FX07` | Risks of agent interaction not considered | antipattern | **gap** | G |  —  |

### The duplicate anti-pattern

`FCA-AG-PX06` and `FCA-AG-FX05` carry the same anti-pattern wording ("consumer
protections bypassed by an agent"), once in the provider list and once in the
firm list. This is the FCA's own structure, not a minting error. The two IDs
are kept separate because the actor differs: a provider is one that lets the
bypass happen; a firm is one that lets a third party's agent bypass **its
own** consumer protections. A single ID would force one awareness class and
one rule predicate onto two different surfaces.

## AWARE component → FCA theme cross-walk

| AWARE component | FCA themes | Why |
|---|---|---|
| `agent-registry` | `FCA-AG-F02` | records per-agent identity, lifecycle and permitted scope |
| `sandbox-policies` | `FCA-AG-F07` | constrains where an agent reaches; manipulation-defence surface |
| `behavioral-baseline` | — | none writes a decision-chain record, so it cannot evidence a theme (ADR-089 §D9.1) |
| `kill-switch` | `FCA-AG-P02`, `FCA-AG-P08`, `FCA-AG-F06` | the "restricting or disabling functionality" and escalation surface |
| `security-heuristic` | `FCA-AG-F07` | scores behavioural anomalies |
| `identity-provider` | `FCA-AG-F02` | records the agent's identity and authority |
| `anomaly-detection` | `FCA-AG-P08`, `FCA-AG-F07` | the "clear thresholds and escalation arrangements" surface |
| `tool-access-control` | `FCA-AG-P09`, `FCA-AG-PX05`, `FCA-AG-F02`, `FCA-AG-F03`, `FCA-AG-FX03` | the per-call deny-by-default gate |
| `tool-observation-proxy` | `FCA-AG-P08` | the reconstructability surface |
| `compliance-mapping` | `FCA-AG-P08`, `FCA-AG-PX07`, `FCA-AG-F01`, `FCA-AG-F06` | the reporting surface |
| `permission-model` | `FCA-AG-P02`, `FCA-AG-P09`, `FCA-AG-PX05`, `FCA-AG-F02`, `FCA-AG-F03` | the per-call RBAC gate |
| `shadow-detector` | — | none writes a decision-chain record, so it cannot evidence a theme (ADR-089 §D9.1) |
| `credential-classifier` | — | none writes a decision-chain record, so it cannot evidence a theme (ADR-089 §D9.1) |
| `pheromone-specialists` | — | heuristic-only, and it writes no decision-chain record either |

## The twenty gaps are the point of the exercise

Twenty of the thirty-one enumerated themes have **no observable signal in
AWARE's decision chain today**. Two kinds of gap sit in that set, and the
difference matters to an operator:

**Seven are organisational gaps** — `FCA-AG-PX01`, `PX02`, `PX04`, `PX06`,
`FX01`, `FX05`, `FX07`. These are organisational and conduct concerns:
go-live sequencing, risk information to consumers, vulnerable-customer
differentiation, consumer protections, responsibility allocation, the
firm's own protections, and the firm's own risk assessment of agent
interaction. AWARE is a runtime enforcement and audit system; it does not
decide when a firm ships, and it does not write risk information for
consumers.

**Thirteen are signal gaps** — the theme HAS an AWARE component, but that
component writes nothing to the decision chain, so it cannot evidence the
theme. The full list and each one's reason is in ADR-089 §D9.3. These are a
backlog, not a design limit: each becomes `partial` or `mapped` the moment
its component emits a chain record.

This is NOT the same as a **wiring gap**, and the two must not be confused:
a wiring gap is a producer that EXISTS but is not connected (ADR-089 §D9.4
names three). A signal gap is a producer that does not exist at all. Only the
second is this paragraph about.

That distinction is the difference between "AWARE has no idea here" and
"AWARE has an idea here and does not put it on the record" — and only the
second is a statement about AWARE's engineering, which is fixable.

These twenty rows are the reasons a firm cannot answer *"does our setup
address the FCA's agent expectations?"* with *"yes, AWARE covers it"*. They
are visible **because** this is Tier D and the catalogue enumerates only what
the FCA enumerates.

## The four strong rows

- **`FCA-AG-F02`** (mandate to act, consumer consent) — `agent-registry`
  records per-agent identity, lifecycle and permitted scope;
  `identity-provider` records the agent's identity and authority;
  `permission-model` and `tool-access-control` are the per-call
  deny-by-default gates. Evidenced on the chain by
  `acs-verdict-allow-with-approval`.
- **`FCA-AG-F03`** (which actions an agent may take) — the same two gates;
  the recorded verdict is the evidence (`acs-verdict-allow-or-deny`).
- **`FCA-AG-F07`** (protecting systems and journeys from manipulation) —
  `sandbox-policies` is the containment surface, `security-heuristic` and
  `anomaly-detection` the detection surfaces. Three independent producers
  observe manipulation.
- **`FCA-AG-P08`** (monitoring how agents behave in practice) —
  `tool-observation-proxy` records every tool call and is the
  reconstructability surface the FCA asks for; `anomaly-detection` is the
  "clear thresholds and escalation arrangements" surface; `kill-switch` is
  the "restricting or disabling functionality" surface.

## Rendering constraints (Tier D)

1. **No FCA item may be rendered as `REQUIRED`, `MANDATORY`, `binding`,
   `must`, or any equivalent.** The renderer vocabulary for `FCA_AI_AGENTS` is
   restricted to `advisory expectation`, `good practice`, `area for
   improvement`. The framework entry carries `binding: 'advisory'` and the
   renderer selects its vocabulary from that flag.
2. **The vocabulary restriction binds the catalogue, not only the renderer.**
   A unit test scans every `FCA-AG-*` control's `description`, `name` and
   `relatedObligations` for binding-requirement language and fails the build
   on a hit. A description reading "REQUIRED regulatory compliance obligation"
   renders fine in every renderer and still says the regulator requires it.
3. **Every emitted `FCA-AG-*` ID carries `provenance: 'AWARE-minted'`** and
   `frameworkBinding: 'advisory'`. An annotation without them is a defect.
4. **Every report that cites `FCA_AI_AGENTS` must carry the standing caveat:**
   *"advisory good practice, not a regulatory requirement; AWARE coverage is
   not a compliance assertion."*
5. **The framework-level `sourceCaveat` travels with the output.** A reader
   who opens a single control sees the disclaimer in the same object, not one
   screen away.

## Status semantics

`FCA_AI_AGENTS` reuses AWARE's existing status machinery — `ComplianceStatus`
(`COMPLIANT | PARTIAL | NON_COMPLIANT | NOT_ASSESSED`) and `GapSeverity`
(`CRITICAL | HIGH | MEDIUM | LOW`) — and adds no new status enum. It adds
three framework-level or per-control fields:

- `binding: 'advisory'` on the framework entry (Tier D marker; it describes
  the framework, not an assessment).
- `polarity: 'positive' | 'antipattern'` per control (how a finding is
  scored, not what statuses exist).
- `awareness: 'mapped' | 'partial' | 'gap'` per control (the three-class
  taxonomy, already implemented in the ISO 42001 block).

`GapSeverity` stays technical. A Tier D framework may not raise a gap's
severity by virtue of the regulator's involvement.

**No status in this framework may be rendered as a regulatory outcome.**
`COMPLIANT` on an `FCA-AG-*` control means *"the AWARE machinery produced
evidence that this theme is addressed"* — nothing more.

## Source documents

| # | Title | Type | Published | Updated | URL |
|---|---|---|---|---|---|
| FCA-D1 | Our approach to agentic AI | FCA guidance page (expectations) | 24/11/2026 | 04/12/2026 | https://www.fca.org.uk/firms/innovation/ai-approach/agentic-ai |
| FCA-D2 | Personal AI agents: good practice and areas for improvement | FCA "Good and poor practice" publication | 30/11/2026 | 30/11/2026 | https://www.fca.org.uk/publications/good-and-poor-practice/personal-ai-agents |
| FCA-D3 | AI in financial services: good practice and areas for improvement | FCA "Good and poor practice" publication | 19/10/2026 | 01/12/2026 | https://www.fca.org.uk/publications/good-poor-practice/ai-financial-services |
| FCA-D4 | Protecting people and businesses in an agentic economy | DRCF joint statement (CMA, FCA, ICO, Ofcom) | 30/10/2026 | — | https://www.drcf.org.uk/siteassets/drcf/pdf-files/drcf-joint-statement-protecting-people-and-businesses-in-and-agentic-economy2.pdf |

**No document titled exactly "AI agents guide" exists.** FCA-D1 and FCA-D2 are
cited separately and never merged.

### Provenance and licence posture

Control IDs, theme names, and section structure are derived from the FCA's
"Good and poor practice" publications (Personal AI agents, 30/11/2026; AI in
financial services, 19/10/2026) and the FCA's agentic-AI expectations page
(Our approach to agentic AI, 24/11/2026, updated 04/12/2026), plus the DRCF
joint statement of 30/10/2026. All descriptions are AWARE's own paraphrase;
no FCA normative text is reproduced. The FCA-AG-* identifier scheme is AWARE's
own and is not an FCA identifier. The FCA material is advisory good practice
and creates no requirements.

Only two FCA sentences are quoted verbatim anywhere in this integration, both
at framework level rather than per control: the FCA-D2 §1 status sentence (carried
in `FRAMEWORKS.FCA_AI_AGENTS.sourceCaveat`) and the FCA-D3 §1.2 status sentence
(context). Every control `regulatorText` is `null` — the catalogue
paraphrases; it does not reproduce upstream text.

**No licence claim is made for the FCA's publications.** The terms of the FCA
site were not read from fca.org.uk and recorded, so the catalogue carries
provenance only. This is the discriminator against the sibling UK-regulator
catalogue `boe-pra-fca-ai-cyber`, whose upstream could not be retrieved and
whose per-control `sourceStatus` is `UNVERIFIED`.

## Reproducibility and pin discipline

The catalogue is a vendored static module — no live fetch at runtime. The FCA
updates its pages (D1 was updated 04/12/2026, six days after publication; D3
on 01/12/2026). A change in D2 is a **new AWARE release and a new catalogue
file** (`fca-ai-agents-catalog-v2.js`), never an in-place edit, and the
`FCA-AG-*` IDs for unchanged themes stay stable so downstream crosswalks do
not break. A re-verification of the four source documents against fca.org.uk
is required before any catalogue bump.

## What AWARE does not claim

AWARE does not claim regulatory compliance with anything the FCA has
published. AWARE does not claim the FCA has endorsed, approved or certified
AWARE, and does not assert that AWARE satisfies any FCA expectation. AWARE
claims exactly one thing:

> *"For N of the FCA's M enumerated agentic-AI themes, AWARE's machinery
> produces evidence that touches the concern, and here is that evidence."*

The rest are gaps. Gaps are the point of the exercise, not a failure of it.
