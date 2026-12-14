# Merge resolution — the FCA AI-agents catalogue + the advisory guard

**Card:** `t_46868563` · **Branch:** `feat/fca-advisory-merge-t_46868563`
**Merged:** `feat/fca-advisory-gate-t_4989fe9d` @ `6307bceb` (the guard) into the
live tree's `dfe6c6d4` (the catalogue), plus the catalogue's own files.

This note records the decisions the merge made. It is the "written record" the
card asked for, and it is the evidence a reviewer needs to re-measure.

---

## 1. The field-name decision — `scopeNote` vs `sourceCaveat`

The two sides of the merge each put a **different string** on `scopeNote`, and
the two strings do different jobs:

| field | guard branch `6307bceb` | catalogue side (live tree) |
|---|---|---|
| `scopeNote` | the **D2 §1 status sentence** (the regulator's own disclaimer) | a **coverage-scope statement** — what AWARE does and does not cover, ending with the standing advisory caveat |

They need two names. **The resolution follows ADR-089 §D5**, whose field table
names `sourceCaveat` as *"the FCA-D2 §1 status sentence, verbatim"* — and the
coverage doc (`docs/compliance/fca-ai-agents.md`) already carries it there.

**So:**

- **`sourceCaveat`** = the regulator's D2 §1 status sentence (verbatim).
- **`scopeNote`** = the coverage-scope statement, ending with the standing
  advisory caveat R-D1.4 requires.

**The contract was RE-POINTED, not loosened.** `assertScopeNoteIsDisclaimer`
was joined by `assertFrameworkDisclaimer` (which asserts the `sourceCaveat`
field) and `assertAdvisoryScopeNoteIsCoverage` (which asserts the coverage
statement does not itself assert a requirement). All three use the **same
clause-level scan** (`scanTextBindings`) with the **same** per-clause
disclaimer exemption. Nothing was made more permissive.

### The ADR consequence — R-D1.2 needs amending

ADR-089 §D1 R-D1.2 says *"the framework entry carries `binding: 'advisory'`
and a `scopeNote` that reproduces the FCA-D2 §1 status sentence"*. Under this
merge the D2 §1 sentence lives on `sourceCaveat`, so **R-D1.2's field name is
amended**. Its **intent** — "the entry carries the regulator's disclaimer and
the guard checks it structurally" — is preserved and is now enforced at two
points (load and emission). The ADR amendment is filed as a separate architect
card; the code change here implements the amended reading.

### A correction to the card's premise

The card states the guard's `assertScopeNoteIsDisclaimer` *"currently asserts a
shape the coder's note does not match"*. **Measured, that is false**: the
catalogue's coverage `scopeNote` **passes** `isDisclaimerScopeNote`
(`scanTextBindings(scopeNote) === []`). Both strings happen to be
disclaimer-shaped. The conflict was real — the two sides asserted *different
things* about the same field — but it was not a shape mismatch, and the fix
was not "make one of them match". The fix was to give them two names.

---

## 2. The guard — ONE module, the union of both branches

The card and the orchestrator's comment both flag a **third** side:
`fix/compliance-guard-per-control-descriptions-t_b52e6306` @ `7a31b578`,
carrying `src/compliance/non-binding-guard.js` (405 lines) — a **class-level**
guard, in scope by `binding: 'advisory'` **declaration**.

**Shape chosen: the class-level guard's SCOPE MODEL, the FCA-specific guard's
SCANNING COVERAGE, in ONE module (`src/compliance/advisory-gate.js`).**
Rationale: the card's instruction was *"do not weaken any scan to make the
merge easy"* — and a merge that lands only one of the two guards leaves two
implementations of the same rule, which is the defect class the workstream
exists to prevent.

What was folded in from the class-level guard:

| capability | folded in | where |
|---|---|---|
| `REGULATORY_CLAIM_PATTERN` (the noun/attributed-verb layer) | ✅ | `scanBindingLanguage` now runs **both** patterns |
| `GUARDED_CONTROL_FIELDS` — `paragraphTheme` added | ✅ | the scanned field set is now the **union**: `name`, `description`, `paragraphTheme`, `regulatoryContext` |
| declaration-based scope (`'advisory'` / `'non-binding'`) | ✅ | `isAdvisoryFramework` now reads `ADVISORY_BINDING_VALUES` |

What was **kept** from the FCA-specific guard: the clause-level scan
(`splitSentences` / `splitClauses` / `isDisclaimerClause`), the
`regulatoryContext` coverage, the sanitised-framework-entry emitted-field
whitelist, the `relatedObligations` handling, and every Tier A/B backstop.

### One measured conflict between the two pattern sets

The regulatory-claim layer's noun form (`regulatory obligation(s)`) matches the
**D2 §1 status sentence**, which NAMES obligations precisely in order to
**DENY** them. The clause-level scan exempts the clause the disclaimer shape
covers, but the D2 §1 sentence spans **three** sentences and the noun sits in
the third, so the negation scope does not reach it.

The class-level guard never hit this because it never ran the regulatory-claim
layer against a **disclaimer field** — it used the layer on control fields and
matched the scope note by **shape**.

**Resolution: the layer is switched OFF for the disclaimer field only**
(`scanBindingLanguage(text, { includeRegulatoryClaim: false })`), and stays ON
everywhere else, including every control field where it was measured to catch
real false-compliance claims (`"a regulatory requirement"`, `"the regulator
requires"`). It is **not** dropped.

Two further measured fixes fell out of the union and are recorded here because
they are behaviour changes, not refactors:

- `clauseAssertsRequirement` now **threads the options through**, so the
  regulatory-claim layer is off inside it too. Without this the layer was
  still on inside the negation-scope check and the D2 §1 sentence scanned as a
  finding.
- `OBLIGATION_NOUN_PATTERN` now tolerates the **compound** noun
  (`regulatory obligations`): the clause split breaks on ` and `, so the noun
  arrives as two words, not one. The old `/^obligat(ion|ions)?$/` did not
  match it.

---

## 3. Other merge resolutions (each measured, none taken wholesale)

- **`framework-mapper.js` — the merged entry** carries **both** sides' fields:
  `binding`, `sourceCaveat` (D2 §1), `attribution`, `pinDate`,
  `sourceVerified`, `version: 'v1.0-2026-12-06'` (the guard branch carried the
  `pinDate` as the `version`; §D5's table names them as different facts),
  **derived** `awarenessBreakdown`, and the coverage `scopeNote`.
- **The 10 `AWARE_COMPONENT_MAPPINGS` rows** were taken from the catalogue
  side — the guard branch shipped **zero** FCA rows.
- **`getFrameworkControls('FCA_AI_AGENTS')`** is the **union**: the guard's
  load-bearing `name` field (the R-D1.1 AMENDED name scan was vacuous without
  it) plus the catalogue's `awareComponents`, `crosswalkConfidence`,
  `reference`, `sourceStatus`, `regulatorText`, `sourceVerifiedAt`, `binding`,
  `sourceCaveat`, `scopeNote`, `controlIdProvenance`, `provenance`.
- **A duplicate `tool-observation-proxy` key** existed in the **guard branch**
  (15 component keys vs the live tree's 14). In JS the second literal silently
  discards the first, so six crosswalk rows were dead and the FCA row would
  have been swallowed. The live tree had already fixed this; that fix was
  taken.
- **`controlCount` precedence was inverted.** The sanitiser counted
  `controlIds` first, so a stub catalogue (1 control) reported 31. The control
  **objects** are the catalogue; the id list is a projection of them, so the
  objects are counted first.
- **`src/compliance/index.js`** carries the union of both sides' exports (the
  guard's 27 advisory exports + the catalogue's 9 FCA exports).

---

## 4. What the merged suite measures

| check | result |
|---|---|
| `advisory-gate` + `fca-ai-agents-catalog` + `fca-ai-agents-mapper` | **157 / 157 pass** |
| `scripts/verify-advisory-gate-ablations.sh` | **20 / 20** — every fix still turns the suite RED when removed |
| `scripts/verify-advisory-gate-negative-control.sh` | **PASS** — green → RED → green, exit 0 |
| full `node --test 'test/unit/**/*.test.js'` | 1763 tests, 1742 pass, **21 fail — all pre-existing** |

The 21 full-suite failures are **UI/theme/live-route tests**, and they are
**pre-existing**: the guard branch `6307bceb` alone measures **1699 tests,
1677 pass, 21 fail** — the same 21. No compliance test fails on the merged
branch.

### The card said "the merged suite must be 123/123"

It is not, and it cannot be: the two sides ship **different** test counts
(the guard branch alone carries 93 in `advisory-gate.test.js`; the catalogue
side carries 55). The merged suite is the **union**, and the number is larger.
What the card's intent — *the merge is the deliverable, and it is green* — is
what is measured above.

---

## 5. The two remaining open items (NOT swallowed by this merge)

1. **ADR-089 §D1 R-D1.2** names `scopeNote` for the D2 §1 sentence. This merge
   implements the amended reading (`sourceCaveat`). **The ADR itself is the
   architect's to change** — filed as a separate card, not done here.
2. **ADR-089 §D9's rule table has no rule for `FCA-AG-FX04` or
   `FCA-AG-PX03`**, though the catalogue carries both as controls. A control
   with no rule can never fire, so it is permanently `gap` — which misstates
   coverage in the operator's favour. Either the ADR gains two rules or the
   catalogue moves both to `gap` with the reason recorded. **Also an ADR
   amendment, also the architect's.** (A separate card, `t_e9ec71e3`, already
   covers this.)
