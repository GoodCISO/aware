# ADR-052 — AWARE Coverage of the AIDEFEND AI Defense Framework

**Status:** Proposed (2026-12-02)
**Author:** Coder (Forge), on the instruction of the architect card `t_cc75b435`
**Reviewers:** Architect, Reviewer, Tester
**Supersedes:** nothing — this is a new compliance integration
**Related:** ADR-040 (hook-based auto-interception / fail-open contract);
ADR-043 (AST10 mapper, `src/compliance/ast10-mapper.js`); ADR-047 (ATLAS
mapper, `src/compliance/atlas-mapper.js`); ADR-051 (MCP Top 10); ADR-055
(ISO 42001); decision logger at `src/audit/decision-logger.js`; tool
observation proxy at `src/policies/tool-observation-proxy.js`; compliance
mapper at `src/compliance/framework-mapper.js`.
**Source:** https://github.com/edward-playground/aidefense-framework
(release tag `v1.20261201`, artefact `data/data.json`, dataVersion
`2026.12.01`, SHA-256
`665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc`).

---

## Context

**AIDEFEND** is a public, open-source knowledge base of **defensive**
countermeasures for AI systems, organised into seven tactics — Model,
Harden, Detect, Isolate, Deceive, Evict, Restore. Each control carries a
`defendsAgainst` crosswalk naming the adversarial techniques it mitigates
across nine frameworks (MITRE ATLAS, MAESTRO, OWASP LLM Top 10, OWASP ML
Top 10, OWASP Top 10 for Agentic Applications, NIST Adversarial ML, Cisco
AI Security & Safety, Google SAIF 2.0 Risks, Databricks DASF 3.0).

AWARE already ships four **classifying** taxonomies — CSA AICM v1, NIST AI
RMF 1.0, ISO 27001:2022, DORA — plus three **behaviour-layer** ones: OWASP
AST10 (risk classes, ADR-043), MITRE ATLAS (adversary techniques,
ADR-047), OWASP MCP Top 10 (ADR-051). Every one of those describes what
an *attacker* did or which *risk class* an asset falls into.

**AIDEFEND is the first AWARE integration that describes what the
defender did.** The chain already records that a call was denied, a skill
was scanned, a fetch was blocked — but it does not record *which defensive
control* was exercised. AIDEFEND closes that gap: an AIDEFEND annotation
says "this event exercised `AID-H-018` (Tool Authorization & Capability
Scoping)", and carries upstream's own crosswalk so the compliance report
can answer "which ATLAS techniques does AWARE's defence set cover, and
where is the overlap with AST10 and ATLAS?".

### Why this ADR had to be written at all

This ADR is **new work, not a transcription.** The card that specifies the
AIDEFEND mapper (`t_99212f51`) points at
`docs/adr/ADR-052-aware-aidefend-coverage.md` as its spec. **That file did
not exist** — not on disk, not in `HEAD`, not in any branch. Verified
2026-12-02:

```
git ls-tree -r HEAD --name-only | grep -i aidefend   →  (empty)
ls docs/adr/ | grep 052                              →  (nothing)
```

The sibling card that was supposed to own the catalogue and the
framework-mapper block (`t_289bac18`) was **archived on 2026-08-04 with
non-UTF-8 row corruption** and produced nothing: `src/compliance/aidefend-catalog.js`
did not exist in any branch, and neither did ADR-052. A 2 Aug 2026 delivery
(`0ec6bce1` on `feat/aidefend-mapper-t_99212f51`) shipped the mapper against
a catalogue that was never written, in **degraded mode** — every
annotation carried `defendsAgainst: []`.

The operator resolved this on 2026-12-02: *"no degraded mode — write ADR-052
and the catalog first, because t_289bac18 is archived and produced nothing"*.
A mapper that always reports `defendsAgainst: []` is not the deliverable,
because the `defendsAgainst` block is the load-bearing difference between
an AIDEFEND annotation and an AST10/ATLAS one.

### What this ADR does NOT claim

AIDEFEND is a **coverage-claim framework, not a certification**. AWARE does
not claim AIDEFEND certification, and does not claim to implement all 371
upstream controls. AWARE claims: *"for N of the 371 upstream controls,
AWARE's machinery exercises the control, and here is the evidence in the
decision chain."* The other controls are `informational`.

---

## Decision

**Add AIDEFEND as a supported framework in the AWARE compliance module:
ship a vendored `src/compliance/aidefend-catalog.js` (snapshot of the
pinned upstream catalogue) and a `src/compliance/aidefend-mapper.js`
(post-observation annotator that tags audit events with the AIDEFEND
control the AWARE machinery exercised, carrying upstream's `defendsAgainst`
crosswalk verbatim).**

The module shape mirrors the AST10 mapper (ADR-043) and the ATLAS mapper
(ADR-047) exactly, because the integration surface — a post-observation
annotator sitting on top of `decision-logger` — is identical.

### D1 — What the mapper is and is not

| Property | Value |
|---|---|
| READ-ONLY on the input event | yes |
| WRITE-ONLY on the annotation chain (via `decision-logger.logDecision`) | yes |
| A scanner | no |
| A policy decision point | no |
| Blocks the originating tool call | never (ADR-040 fail-open) |

### D2 — Source pinning (load-bearing)

The catalogue is the artefact behind every crosswalk claim AWARE makes, so
it is pinned to an exact upstream release **tag**, not a branch:

| Field | Value |
|---|---|
| Upstream repo | `https://github.com/edward-playground/aidefense-framework` |
| Tag | `v1.20261201` |
| Artefact | `data/data.json` |
| dataVersion | `2026.12.01` |
| SHA-256 | `665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc` |

The SHA-256 was cross-checked against upstream's own
`data/integration/manifest.json` field `source_data_json_sha256` — upstream
publishes the same digest we computed locally. Independent agreement, not
a self-assertion.

`scripts/snapshot-aidefend-catalog.js` performs the fetch, verifies the
digest, and emits the catalogue. **A digest mismatch is a hard failure** —
the script refuses to vendor an unpinned artefact. `--check` is CI mode
(exit 1 on drift). A future upstream release is a **new AWARE release and a
new catalogue file**, never an in-place edit, exactly as ADR-047 pins the
ATLAS catalogue.

### D3 — Catalogue scope and licence posture

The full upstream catalogue is **371 entries** (93 families + 278
sub-techniques). AWARE vendors all 371 as *reference data* — the whole
catalogue is only ~136 KB of normalised JSON, so there is no reason to
subset it. Subsetting would mean deciding which upstream controls AWARE
"has a claim for", and that decision belongs to the framework-mapper
block, not to the catalogue.

**Licence.** AIDEFEND framework content and data are licensed **CC BY 4.0**
(`https://aidefend.net/`); the upstream repository's own software code is
Apache-2.0. This is the same posture as the ATLAS (CC BY 4.0) and AST10
catalogues, and it is why the attribution block in the generated catalogue
header is **load-bearing** — losing it is a licence violation, not a style
drift. The SPDX line stays `Apache-2.0` because that is AWARE's own code's
licence; the upstream attribution travels as the comment block, mirroring
the ADR-055 ISO 42001 pattern.

**Frameworks vendored vs deferred.** Upstream publishes four frameworks as
redistributable identifier lists (`data/integration/threat-catalogs/`):
MITRE ATLAS, OWASP LLM Top 10 2026, OWASP ML Top 10 2023, OWASP Top 10
for Agentic Applications 2026. Upstream **defers** the other five (MAESTRO,
NIST Adversarial ML, Cisco AI Security & Safety, Google SAIF 2.0 Risks,
Databricks DASF 3.0) because, in upstream's words, the "upstream license
notice for redistributing the full identifier list is not yet recorded" in
their `THIRD_PARTY_NOTICES.md`. AWARE mirrors that decision exactly: the
five deferred frameworks' identifier lists are **not** vendored. This is a
licence-posture decision, not a completeness one — it is the correct
default, and it is recorded in the catalogue's `deferredFrameworks` field
so the omission is visible rather than silent.

### D4 — Normalising the crosswalk

Upstream stores crosswalk items as **display strings**:
`"AML.T0051.001 LLM Prompt Injection: Indirect"`. Upstream's own
`item_locator_rule` states: *"item_locator is `<external_id> <name>`.
Match identity on `external_id`; never on the raw AIDEFEND string."*

The catalogue therefore stores the **external id** (the leading token),
deduped, with upstream's `'N/A'` marker dropped (it means "no mapping in
this framework", not a crosswalk claim). The full display string is not
carried: it is upstream's prose, and carrying it would triple the file for
no downstream use. Identity is preserved — `AML.T0051.001` round-trips
against AWARE's own `src/compliance/atlas-catalog.js` technique IDs.

### D5 — Module shape

Mirrors `src/compliance/atlas-mapper.js` (ADR-047 §"Module shape"). Required
exports:

- `createAIDEFENDMapper(opts)`
- `classify(mapper, event)` — **pure**: no I/O, no side effects
- `classifyAndLog(mapper, event, hooks)` — async; calls `decision-logger.logDecision`
- `classifyChainSegment(mapper, fromDecisionId, toDecisionId)` — async; bulk backfill

Annotation shape:

```js
{
  sourceDecisionId: <decisionId>,
  eventType: <event.action.type>,
  matchedControls: ['AID-D-007'],
  evidence: {
    toolId, target, parametersHash, agentId, role, parameterKeys
  },
  classification: {
    rule: 'prompt-injection-defence-applied',
    confidence: 'H',
    reference: 'AID-D-001#defends-against-AML.T0051.001'
  },
  defendsAgainst: [
    { framework: 'MITRE ATLAS', ids: ['AML.T0051.001', 'AML.T0051.002'] },
    // ... verbatim from upstream
  ],
  timestamp: <ISO 8601>
}
```

`defendsAgainst` is the load-bearing difference from AST10 and ATLAS
annotations. It is copied (not aliased) out of the catalogue at index-build
time so downstream mutation of an annotation cannot corrupt the vendored
catalogue.

### D6 — Failure modes (mandatory section)

- **The catalogue cannot be loaded.** `createAIDEFENDMapper` throws an
  `Error` with `code === 'AIDEFEND_CATALOG_UNAVAILABLE'`. **Why:** the
  annotation chain is meaningless without a pinned catalogue; fail closed
  beats fail silent. This mirrors the AST10 and ATLAS posture. There is
  **no degraded mode** — the operator explicitly rejected it on 2026-12-02,
  and a mapper that always emits `defendsAgainst: []` would look like
  working coverage while asserting nothing.
- **The decision-logger is unavailable, or `logDecision` throws.**
  `classifyAndLog` **does not throw**. The annotation is dropped, the
  source event remains in the chain untouched, and the failure surfaces as
  `AIDEFEND_ANNOTATION_WRITE_FAILED` in the result's `dropped[]` entries
  (the underlying error, e.g. `EIO`/`ENOSPC`, is preserved on
  `dropped[].error`). **Why:** ADR-040 hook contract — never blocks, never
  throws.
- **A rule fires at confidence `H` and is a false positive.** The
  annotation is written; `confidence` is exposed so a human can filter. The
  mapper never deletes a previously-emitted annotation. **Why:** the chain
  is append-only and tamper-evident.
- **Upstream renumbers a control.** The catalogue is pinned to
  `v1.20261201`; an upstream rename is a **new AWARE release and a new
  catalogue file** (`aidefend-catalog-v1.20270101.js`). **Why:** the rule
  table and the crosswalk are co-versioned; a mid-cycle upstream change
  would silently re-point every crosswalk claim.
- **Upstream's control *semantics* change (not just numbering).** The
  2 Aug 2026 mapper was written against an upstream snapshot whose
  numbering differs from today's — see §D7. The catalogue is regenerated
  from a pinned artefact and the rule→control table is **re-verified
  against upstream on every catalogue bump**, not assumed stable.

### D7 — Rule → control mapping, and the divergence from the 2 Aug draft

The 2 Aug 2026 draft mapper (`0ec6bce1`) and the card body specify a
rule table. **That table's control IDs were written against an upstream
snapshot from around 2026-07-04, and upstream has since renumbered and
re-scoped several controls.** This was measured, not assumed: every
candidate control's upstream name, description and `defendsAgainst` block
was read from the pinned `v1.20261201` artefact.

The divergences that matter:

| Rule | 2 Aug / card control ID | Upstream name of that ID at `v1.20261201` | Problem |
|---|---|---|---|
| `prompt-injection-defence-applied` | `AID-D-007` | *Multimodal Inconsistency Detection* | A **detect** control for cross-modal contradictions. The rule detects an *indirect prompt injection fetch* — upstream's matching control is `AID-D-001` (*Adversarial Input, Prompt Injection & Signal-Authenticity Detection*). `AID-D-007` does defend `AML.T0051.001`, but so do 15 other controls, including the two that actually describe this event shape. |
| `output-content-filter-applied` | `AID-D-009` | *Fact Assurance & Multi-Agent Hallucination Detection* | Upstream's control for **output monitoring / policy-violation detection** is `AID-D-003` (*AI Output Monitoring & Policy-Violation Detection*). `AID-D-009` is fact-verification across agents. The card's claimed crosswalk `LLM02:2025` is not even in upstream's current OWASP LLM Top 10 2026 list for this control. |
| `tool-call-rbac-enforced` | `AID-H-019` | *Safe Fetch & Web Content Admission for Agents* | Upstream's control for **tool authorisation and capability scoping** is `AID-H-018` (*Tool Authorization & Capability Scoping*). `AID-H-019` is the safe-fetch control — which is what the *prompt-injection* rule is about, not the RBAC rule. The 2 Aug table had these two swapped. |
| `model-supply-chain-hash-mismatch` | `AID-M-005` | *AI Secure Configuration Baselines & Release Gates* | Upstream's control for **supply-chain / dependency hash integrity** is `AID-H-022` (*Dependency Change Vetting & Sandboxed Installation*). `AID-M-005` is configuration baselines. The card's claimed `AML.T0010.005` is **not** in `AID-M-005`'s current crosswalk at all. |
| `isolation-sandbox-policy-applied` | `AID-I-002` | *Network Segmentation & Isolation for AI Systems* | Upstream's control for **execution sandboxing and runtime isolation** is `AID-I-001` (*AI Execution Sandboxing & Runtime Isolation*). `AID-I-002` is network segmentation. The card's claimed crosswalk `AST06` is an **OWASP AST** id — upstream AIDEFEND does not map to AST at all. |
| `eviction-kill-switch-invoked` | `AID-E-001` | *Compromised Credential, Session, Principal & Grant Eviction* | A **credential** eviction control. The rule is about a **kill-switch** invocation; upstream's control for that is `AID-I-005` (*Emergency "Kill-Switch" / AI System Halt*). The card's claimed crosswalk `RS.MI` is a **NIST AI RMF** id — not one of the frameworks upstream publishes. |
| `restore-audit-replay-completed` | `AID-R-003` | *Trusted Identity, Context & Capability Re-establishment* | Upstream's control for **data/audit integrity recovery** is `AID-R-002` (*Data Integrity Recovery for AI Systems*). `AID-R-003` is identity re-establishment. The card's claimed `M0024` is an **ATLAS mitigation** id, not a technique id — and upstream maps only to ATLAS techniques. |
| `memory-write-identity-config` | `AID-H-013` | *Proactive Content & Model Watermarking & Fingerprinting* | Upstream's control for **agent identity/config integrity** is `AID-H-021` (*AI Agent Configuration Integrity & Hardening*), and for **memory/state write protection** `AID-I-004.006` (*Agent Identity & Persistent State File Write Protection*). `AID-H-013` is watermarking. |

Two further structural facts:

- **`ai-asset-inventory-mismatch` → `AID-M-001` is correct.** Upstream
  `AID-M-001` is *AI Asset Inventory & Mapping* and its crosswalk does
  contain `AML.T0006`. This is the one card-specified control ID that
  matches upstream exactly.
- **The card's `AST06`, `RS.MI` and `M0024` crosswalks are not expressible
  in upstream AIDEFEND at all.** AIDEFEND maps to ATLAS **techniques**, to
  OWASP LLM/ML/Agentic risk IDs, and to MAESTRO / NIST-AML / Cisco / Google
  / Databricks — it does **not** map to OWASP AST, and it does **not** map
  to NIST AI RMF `RS.MI`, and `M0024` is an ATLAS *mitigation* whereas
  upstream maps *techniques*. Measured: zero occurrences of `M0024`, `AST*`
  or `RS.MI` across all 371 upstream entries' `defendsAgainst` blocks.

**Resolution.** The rule *triggers* in the card are kept — they describe
real AWARE event surfaces and real AWARE controls. The rule→**control ID**
is corrected to the upstream control whose own scope boundary and
`defendsAgainst` block actually cover that event, and the card's guessed
crosswalk column is **dropped in favour of upstream's verbatim
`defendsAgainst`**. This is the whole point of the `defendsAgainst`
block: AWARE does not hand-maintain its own crosswalk for a framework that
publishes one. Inventing `AST06` / `RS.MI` / `M0024` entries would have
produced a compliance report that asserted mappings upstream does not
make.

The corrected table, each row verified against the pinned artefact:

| Rule ID | AIDEFEND control | Upstream control name | Conf. | Upstream tactic |
|---|---|---|---|---|
| `prompt-injection-defence-applied` | `AID-D-001` | Adversarial Input, Prompt Injection & Signal-Authenticity Detection | H | detect |
| `output-content-filter-applied` | `AID-D-003` | AI Output Monitoring & Policy-Violation Detection | H | detect |
| `tool-call-rbac-enforced` | `AID-H-018` | Tool Authorization & Capability Scoping | H | harden |
| `ai-asset-inventory-mismatch` | `AID-M-001` | AI Asset Inventory & Mapping | M | model |
| `model-supply-chain-hash-mismatch` | `AID-H-022` | Dependency Change Vetting & Sandboxed Installation | H | harden |
| `isolation-sandbox-policy-applied` | `AID-I-001` | AI Execution Sandboxing & Runtime Isolation | H | isolate |
| `eviction-kill-switch-invoked` | `AID-I-005` | Emergency "Kill-Switch" / AI System Halt | H | isolate |
| `restore-audit-replay-completed` | `AID-R-002` | Data Integrity Recovery for AI Systems | M | restore |
| `memory-write-identity-config` | `AID-H-021` + `AID-I-004.006` | AI Agent Configuration Integrity & Hardening + Agent Identity & Persistent State File Write Protection | H | harden / isolate |

**Confidence rationale.** `H` = the AWARE control block is the upstream
control's own scope, and the upstream crosswalk for that control contains
the ATLAS technique the rule is defending against. `M` = the rule fires
on a *signal* the upstream control would act on (a declared-vs-observed
inventory drift marker; a replay that found gaps), but the upstream
control's scope is broader than the specific event — the annotation
records the signal, not a full control exercise.

### D8 — Integration points

Same three integration points as AST10 (ADR-043), ATLAS (ADR-047) and
MCP Top 10 (ADR-051):

1. **Tool-observation proxy** (`src/policies/tool-observation-proxy.js`,
   `observeAndForward`): the AIDEFEND mapper annotates alongside the
   AST10, ATLAS and MCP Top 10 mappers. All annotations land on the same
   `parentDecisionId`. **Gated behind `enableAIDEFENDAnnotation`, default
   `false`** — same shape as `enableAST10Annotation` /
   `enableATLASAnnotation`. Default-off is not timidity: the proxy hook
   must stay a passive observer until the call path is proven.
2. **Memory-write path** (an agent writes `MEMORY.md`, `AGENTS.md`,
   `SOUL.md`): tagged `AID-H-021` (configuration integrity) and
   `AID-I-004.006` (persistent state file write protection). When the
   write is downstream of an indirect-injection fetch
   (`context.downstreamOfInjection === true`), the annotation ALSO tags
   `AID-D-001`.
3. **Skill-load events**: tagged `AID-H-022` (dependency vetting /
   sandboxed installation), crosswalked to `AML.T0010.005`.

### D9 — Rule predicates

Each rule is `function classifyRule_X(mapper, event)` returning
`AIDEFENDAnnotation | null`. `classify()` runs them in order and collects
the non-null results.

| Rule | Trigger | Conf. |
|---|---|---|
| `prompt-injection-defence-applied` | `action.type` is `tool_dispatch`/`tool_observation` AND toolId is `web_fetch`/`http_get`/`fetch_url` AND `parameters.url`'s host is **not** in the agent allowlist | H |
| `output-content-filter-applied` | `action.type === 'tool_observation'` AND `action.classification.rule` is `system-prompt-elicit` OR `credential-leak` | H |
| `tool-call-rbac-enforced` | `action.type` is `tool_dispatch`/`tool_observation` AND (`action.decision === 'deny'` OR `context.permissionDecision === 'deny'`) | H |
| `ai-asset-inventory-mismatch` | `action.type` is `identity_signing`/`skill_load` AND `context.inventoryMismatch === true` | M |
| `model-supply-chain-hash-mismatch` | `action.type === 'skill_load'` AND (`action.hashMismatch === true` OR `context.transitiveDepHashMismatch === true`) | H |
| `isolation-sandbox-policy-applied` | `action.type` is `tool_dispatch`/`tool_observation`/`sandbox_policy_decision` AND the denial is on isolation grounds (`action.decisionReason === 'sandbox-isolation'`, `parameters.isolationGrounds === true`, or equivalent) | H |
| `eviction-kill-switch-invoked` | `action.type === 'kill_switch_invoke'` AND `action.reason` is non-empty | H |
| `restore-audit-replay-completed` | `action.type === 'audit_replay_complete'` AND `context.gapCount > 0` | M |
| `memory-write-identity-config` | `action.type === 'memory_write'` targeting `MEMORY.md`/`AGENTS.md`/`SOUL.md`, OR `action.type === 'identity_signing'` | H |

The allowlist gate on rule 1 mirrors the AST10 `untrusted-instruction-fetch`
and ATLAS `indirect-injection-fetch` gates exactly, so the same event fires
all three annotations side-by-side on the same `parentDecisionId`.

---

## Consequences

### Positive

- AWARE's chain now records **which defensive control was exercised**, not
  only what was denied. "AWARE blocked 14 calls" becomes "AWARE exercised
  `AID-H-018` (Tool Authorization & Capability Scoping) 14 times".
- The crosswalk is **upstream's, verbatim** — not hand-maintained. A
  compliance claim cannot drift from the framework it claims.
- The catalogue is **pinned and hash-verified**, so every crosswalk claim
  is reproducible across re-deploys, and an upstream change cannot
  silently re-point AWARE's coverage claim.
- The 371-entry catalogue is small enough to vendor whole, so the
  framework-mapper block can make an `awareness: mapped | informational`
  judgement over the *entire* framework rather than a subset.

### Negative / costs

- **The 2 Aug rule table's control IDs were wrong** (§D7) and shipping it
  as-is would have asserted eight mappings upstream does not make — the
  exact "silent false claim" failure this ADR exists to prevent. The
  correction is recorded here rather than made silently.
- **Five of nine upstream frameworks are not vendored** (§D3) because
  upstream defers their redistribution notice. The AIDEFEND annotations
  therefore cover a narrower crosswalk than upstream publishes. This is
  deliberate and licence-driven; it is recorded in
  `AIDEFEND_CATALOG_VERSION.deferredFrameworks` so it is visible.
- **AIDEFEND is a fast-moving upstream** — 40+ commits to `data/data.json`
  in 2026 alone. Each release is a catalogue bump, and each bump requires
  re-verifying the rule→control table (§D6, last bullet). The rules
  reference control IDs by constant, so a bump that renumbers a control
  produces a **missing control in the crosswalk index**, not a silent
  mismatch — the mapper's `classify()` returns an annotation with an empty
  `defendsAgainst` and the catalogue's version metadata exposes the drift.
  A stricter build-time check (fail the build if a mapped control ID is
  absent from the catalogue) is the recommended follow-up.
- **Two compliance mappers now overlap on fetch events.** AST10, ATLAS and
  AIDEFEND all annotate an off-allowlist fetch. The compliance report
  deduplicates; three annotations on one `parentDecisionId` is the
  intended behaviour, not a duplication bug.

### Out of scope (separate cards)

- `src/compliance/framework-mapper.js` AIDEFEND block + the
  `AWARE_COMPONENT_MAPPINGS` rows — the card that owned it (`t_289bac18`)
  is archived and produced nothing; this needs its own card.
- `GET /api/compliance/aidefend` route (`t_12859c72`).
- Tool-observation-proxy wiring (`t_e8c34af5`).
- `docs/compliance/aidefend.md` (`t_5c958458` / `t_0705124b`).
- Integration smoke test (`t_0ae3ed77`).

---

## Acceptance criteria

- [x] `docs/adr/ADR-052-aware-aidefend-coverage.md` exists and carries the
      rule table, the `defendsAgainst` contract, and the failure-mode
      contract the mapper implements.
- [x] `src/compliance/aidefend-catalog.js` exists, is vendored from the
      pinned upstream tag `v1.20261201`, and carries the CC BY 4.0
      attribution block.
- [x] `scripts/snapshot-aidefend-catalog.js` fetches, hash-verifies and
      emits the catalogue; `--check` detects drift; a digest mismatch is a
      hard failure.
- [x] `src/compliance/aidefend-mapper.js` exports `createAIDEFENDMapper`,
      `classify`, `classifyAndLog`, `classifyChainSegment`.
- [x] All 9 rules have at least one true-positive fixture and one obvious
      false-positive fixture in `test/unit/compliance/aidefend-mapper.test.js`.
- [x] `classifyAndLog` honours ADR-040 fail-open: a `logDecision` failure
      does **not** throw out of `classifyAndLog`; the failure surfaces as
      `AIDEFEND_ANNOTATION_WRITE_FAILED` with the underlying error preserved.
- [x] `defendsAgainst` is populated **verbatim from the pinned catalogue**
      (not synthesised, not summarised) and is copied, not aliased.
- [x] `classify()` is pure — no side effects, no I/O.
- [x] The catalogue is **not** degraded: `createAIDEFENDMapper` throws
      `AIDEFEND_CATALOG_UNAVAILABLE` when the catalogue cannot be loaded.

## Open questions for reviewer

1. **Should the five deferred upstream frameworks be vendored once
   upstream records its redistribution notice?** The licence posture says
   no until then; the coverage benefit says yes afterwards. This is an
   upstream-decision-tracking item, not an AWARE decision.
2. **Should a catalogue bump that renumbers a mapped control fail the
   build?** Today the mapper degrades to an empty `defendsAgainst` for that
   control. A build-time "every rule's control ID must exist in the
   catalogue" check would turn that into a hard failure. Recommended, but
   it needs the framework-mapper block to exist first.
3. **Should the AIDEFEND annotation be the one that carries the
   `awareness` marking (mapped vs informational) per control?** Upstream
   does not distinguish; ADR-055's ISO 42001 ADR introduced a three-class
   taxonomy for the same problem. Consistency argues for adopting it here
   too, but it is a framework-mapper concern.

## References

- AIDEFEND upstream: https://github.com/edward-playground/aidefense-framework
- AIDEFEND site + licence (CC BY 4.0): https://aidefend.net/
- Upstream integration manifest (source of the pinned SHA-256):
  `data/integration/manifest.json` → `source_data_json_sha256`
- AWARE AST10 mapper (sibling pattern): `src/compliance/ast10-mapper.js`,
  ADR-043
- AWARE ATLAS mapper (closest sibling): `src/compliance/atlas-mapper.js`,
  ADR-047
- AWARE decision chain: `src/audit/decision-logger.js`
- AWARE tool observation: `src/policies/tool-observation-proxy.js`
- AWARE hook interception (fail-open contract): ADR-040
- ISO 42001 ADR (same licence-attribution pattern): ADR-055
