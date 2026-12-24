# ADR-099 — The T1–T4 tier ramp in `backend/src/constraints/` is an unwired, unshipped design prototype: declare the residual assumption and make it executable

**Status:** Accepted (design) · **Date:** 2026-12-08
**Author:** Archimedes (architect)
**Reviewers:** required — Critic (reviewer) for the ADR text; Sentinel (auditor) for the residual-assumption wording that enters the ARIA trusted base
**Task:** `t_4cb6e613` (the decide card) · **Parent:** `t_db11adf3` (the AwareAuthorisationCore spec card)
**Related:** `backend/src/constraints/engine.ts` · `backend/src/constraints/README.md` · `src/policies/engine.js` · `src/acs/decision-engine.js` · `src/acs/fail-closed.js` · `src/audit/decision-logger.js` · `docs/adr/ADR-088-aware-per-agent-asymmetric-identity-phase-1.md` (branch-only; §8 already retires this tree's crypto-identity file by tombstone) · `~/projects/revenue-ops/grants/aria-safeguarded-ai-track1-skeleton.md` (the ARIA trusted base)
**Predecessor:** none — this is the first decision on the tier ramp's status
**Note on numbering:** ADR-099, renumbered from ADR-095 on 2026-12-13 (ADR-095 collided with the coordinator tool-observation doc on other branches; this doc existed only in the working tree, so it moved). Renumber verified by `node scripts/adr-number-census.js --json`: ADR-099 free in working tree and every live ref tip.
**Verified against:** AWARE `~/src/AWARE` @ `dfe6c6d4` (measurement base). Every measurement below was re-taken at that HEAD on 2026-12-08.

---

## 1. Context

The decide card `t_4cb6e613` asked for one of three dispositions of a measured defect in the AWARE constraint engine:

- **(a) FIX** — default `blockOnTierViolation` to `true`, and separately fix the audit blindness.
- **(b) DECLARE** — remove the tier loop and the flag, so the code cannot express a bypass it cannot reach.
- **(c) DEFER WITH A NAMED ASSUMPTION** — record the defect as an explicit residual assumption and make it load-bearing in the spec.

Leaving it undecided was not available: the parent spec card `t_db11adf3` had to state a trusted base, and an unstated assumption is the exact failure mode that call exists to filter out.

## 2. What is actually broken — measured, not assumed

`backend/src/constraints/engine.ts:31` sets `this.blockOnTierViolation = config?.blockOnTierViolation ?? false;`, and `:74-88` iterates T1–T4; on a violation it either returns the violation (`:79-81`) or `console.warn`s it (`:83`) and then returns `{ allowed: true }` (`:88`).

Live probes (built from `dfe6c6d4`, run against `backend/dist`, 5 runs per arm):

| Measurement | Result |
|---|---|
| Warn path (default): does the result carry a `violated` field? | **No** — 0/5 runs. The violation is dropped from the result. |
| Warn path: is the violation in the backend audit chain? | **No** — 0/5 runs, asserted on the **structured** field (`result.violated.tier === 'T1'`), not on a substring. |
| Block path (`blockOnTierViolation: true`): is the violation in the audit chain? | **No** — 0/5 runs, same structured assertion. **Blocking does not record either.** |
| Block path: does the result carry the violation? | Yes — 5/5 runs. |
| `engine.getAuditLog()` length, after any evaluation | **0, always** — the engine's own `auditLog` array is never appended to. |
| `EngineConfig.auditChainId` | Declared at `:21`, **read nowhere** (1 occurrence in the file). |

**One correction to the card's own analysis, and it changes the option ranking.** The card held that the audit blindness is a consequence of the *warn* path, and that flipping the default plus "fixing the warn path" would cover it. Measured: **the block path does not write a chain entry either.** The engine's tier loop never appends to any chain — `t0/index.ts:51-75` appends, the tier loop does not. So the defect is *two* independent defects, and fixing the default does not touch either:

1. **the default is permissive** (`:31`), and
2. **the tier loop writes no decision record** (`:74-88`), in either mode.

A substring-based probe reports "1 chain entry mentions T1" and that reading is a **base64 false positive**: the substring falls inside the RSA signature blob. Any chain assertion for this defect must read the structured field, or it will report a pass that is not there.

**Second correction: the defect is narrower than "a live authorisation bypass".** Measured across the whole tree and every live ref:

| Measurement | Result |
|---|---|
| T1–T4 constraint implementations | **None.** `git ls-files backend/src/constraints` → 9 files, all T0. Across every ref, no `backend/src/constraints/t[1-4]/` path exists. |
| Callers of `registerConstraint()` | **None** outside `engine.ts` itself (definition + comment at `:37`). |
| Instantiations of `ConstraintEngine` | **Only** `backend/src/constraints/tests/t0.test.ts`. |
| `src/` files importing `backend/src/constraints` | **0 of 202** files. |
| `blockOnTierViolation = true` anywhere | **Never** — 8 hits, all definition or `false`. |
| `backend/` in `package.json` `files` whitelist | **Absent** (46 entries, none match). |
| `backend/src/constraints` in any image | **Absent.** `Dockerfile` runtime stage copies `src` + `scripts`; `Dockerfile.coordinator` copies only `backend/heavy-think/src`. |
| `backend/package.json` `main` | `dist/index.js` — **the file does not exist**. |
| CI / gates running the backend suite | **None.** No `.github/workflows`; root `npm test` does not mention `backend`. |
| `backend/src/constraints/tests/` run by any gate | **No** — manual only (`cd backend && npm test`). |

**Third measurement, and it is the one the ARIA trusted base turns on.** AWARE's *shipped* authorisation path does **not** have this defect:

- `src/policies/engine.js:22` — `const DEFAULT_DECISION = Decision.DENY;`
- `src/acs/fail-closed.js` — one constructor for every error-path verdict, and it **throws** rather than emit an unreserved reason.
- `src/acs/normalize.js:242-250` — the shipped `AUDIT` intent maps to `allow` **with a warning entry**, and it is still recorded.
- `src/acs/index.js:68-76` — every decision is written via `buildDecisionRecord` → `logger.logDecision`.
- The shipped decision path imports no LLM or model client (5 files scanned, 0 references).

So: **the defect is real, it is worse than "warn instead of block" (it is "no block AND no record"), and it is in a tree that AWARE does not ship, does not wire, does not test in CI, and has already declared dead on a sibling branch** (ADR-088 §8, branch-only: *not wired, not shipped, and not the shipped tier model*).

## 3. Decision

**(c) — DECLARE, with the residual assumption stated precisely and made executable.**

The assumption, in the exact words that enter the ARIA trusted base, the spec README, and `backend/src/constraints/README.md`:

> **RESIDUAL ASSUMPTION (ADR-099):** The constraint tree under `backend/src/constraints/` is an **unwired, unshipped design prototype**. It is **not** AWARE's authorisation path and it is **not** on the ARIA verification path. AWARE's shipped authorisation path is `src/policies/engine.js` (`DEFAULT_DECISION = DENY`) with `src/acs/` (fail-closed by construction), and every decision there is written to the hash-chained decision log. The T1–T4 tier ramp in `backend/src/constraints/engine.ts` has no constraint implementations, no production caller, and no default that blocks; it is therefore assumed **absent**, not assumed blocking. The assumption is **executable**: a tripwire in the shipped test suite fails the build the day any of those facts stops being true.

**The card's proposed wording — "assumed absent or asserted blocking" — is not adopted.** The second half is false as a code fact: nothing asserts blocking, the default is `false`, and no `true` assignment exists anywhere. A trusted base that carries a false disjunct is worse than one that carries none. The honest form is a single disjunct: **absent**, with the tripwire making its continued absence a checked fact rather than a hope.

## 4. Why not (a), and why not (b)

**(a) FIX — rejected.** It hardens a tree that is unwired, unshipped, untested by any gate, and already declared dead on a sibling branch; it leaves the *shipped* path — which is what the ARIA application actually describes — untouched; and it is the **most** work of the three options, because it would also require the spec to be re-pointed at code that will never run. Flipping a default on dead code is theatre: it produces a green check on a component nobody deploys.

**(b) DECLARE BY REMOVAL — rejected, and this is the closest call.** Removing the tier loop and the flag does make the code unable to express a bypass it cannot reach, and it removes a misleading public API surface. Three measured facts turn it down:

1. **It deletes the subject of a spec that is being reviewed right now.** Reviewer card `t_1733240f` (REJECTED, CRITICAL-1) filed four fix cards; `t_de8cfee0` (running) owns the remedy *and explicitly keeps* the unwired classes — `buggy-tier-ignores-flag` (`engine.ts:31/79`), `buggy-exfil-bypass`, `buggy-approval-not-bound`, `buggy-approval-reuse`, `buggy-expiry-accepted`, `buggy-executes-without-t0` — as an explicitly-labelled DESIGN section. Removing the tier loop would delete six of the spec's thirteen control classes' subject and force that card to redo the part it was asked to keep.
2. **It contradicts the house pattern for retiring a dead artefact.** ADR-088 §8 retires this tree's crypto-identity file **by tombstone, explicitly not by deletion**: *"It is not deleted, because deleting a file in a checkout shared by ~20 agents is a destructive act with no benefit, and a tombstone is more legible than an absence."* The tier ramp is the same case.
3. **It is the less reversible option.** Removing a loop and a config option is a code change; a tombstone plus a tripwire is a statement plus a check. Both are reversible, but the statement does not destroy the design the spec documents.

**What (b) got right, and this is kept:** the misleading public API surface is real, and the decision must say so. `EngineConfig.blockOnTierViolation` reads as a supported configuration. It is **not** removed by this ADR — it is **marked**: the engine's status header must state, in the file itself, that the tier ramp is an unwired design, that the default is permissive **by construction of a prototype**, and that the flag's only consumer is the prototype's own test. The tripwire (§5) then makes the flag impossible to enable silently.

## 5. The assumption is made executable — and the tripwire lives in a gate that runs

An assumption stated in prose is a comment. The card's criterion for (c) is *"a test asserts the documented behaviour, so the assumption is executable rather than a comment"*.

**Measured constraint on where that test can live:** the backend's Jest suite is **not run by any gate** — there is no `.github/workflows` directory, and the root `npm test` (`node --test 'test/unit/**/*.test.js'`) does not mention `backend`. A tripwire in `backend/src/constraints/tests/` would be a **decoration**: it would pass forever because nobody executes it, and it would stay green on the day the tree is wired. That is the "documented convention is not enforced" shape.

Therefore the tripwire is placed in the **root** suite, which `npm test` runs:

| # | Assertion | Fails when |
|---|---|---|
| T1 | No file under `src/` imports `backend/src/constraints` | The tree becomes wired — **the day the defect turns live** |
| T2 | `backend/` absent from `package.json` `files` | The tree becomes shipped |
| T3 | No `backend/src/constraints` path in any Dockerfile runtime stage | The tree becomes shipped |
| T4 | `git grep -n blockOnTierViolation` contains **no** `true` assignment | The ramp is silently enabled |
| T5 | A registered T1 constraint does **not** block by default (documented behaviour, pinned) | The default changes without a decision |

**T5 pins the defect on purpose.** The decision is (c): the defect is *accepted and declared*, not fixed. A test that asserts the defect still exists is what stops it from changing silently — and the assertion failing is the signal that a decision is required again.

**Negative control (mandatory):** each assertion must be shown able to go **red**. T1–T4 are shown red by injecting a `src/` import, a `files` entry, a Dockerfile `COPY`, and a `true` assignment respectively, and observing the test fail; T5 is shown red by flipping the default and observing the test fail. A gate that cannot go red protects nothing. The tripwire's own receipt must include the failing injections, not just the green run.

## 6. Failure modes

| What breaks first | How it is detected | How it is recovered |
|---|---|---|
| The tree is wired into `src/` while the default stays permissive → **the defect becomes a live authorisation bypass** | Tripwire **T1** fails the shipped suite; `npm test` goes red at the commit | The default flips to `true` and the tier loop gains a chain write, as a **separate** change with its own review — this ADR is the authority to make it, not the authority to pre-approve it |
| The tree is shipped (`files` whitelist or a Dockerfile `COPY`) | Tripwires **T2** / **T3** fail | Either revert the shipping change, or make the defect live deliberately: flip the default, add the chain write, and update this ADR's status. Shipping is a decision, not an accident |
| The ramp is silently enabled via `blockOnTierViolation: true` | Tripwire **T4** fails | Revert the enabling change, or promote it to a decision by amending this ADR |
| The default changes without a decision | Tripwire **T5** fails | Amend this ADR (status + date + the assumption wording), then update the spec's `tier-blocking` arm and the ARIA trusted base in the same change |
| The trusted base and the code drift apart | The trusted base quotes ADR-099 **verbatim**; the spec's §4 quotes the same block; a change to one is a change to all three | Re-read this ADR; the wording is a single quoted block so a diff shows the drift |

**What breaks first** is row 1: the wiring. The tree being wired is the only path by which this defect reaches production, and it is exactly what tripwire T1 watches.

## 7. Consequences — what must change, and where

1. **`backend/src/constraints/README.md` (new).** States the tree's status (unwired, unshipped design prototype), this decision and its ADR link, the measured defect (both halves: permissive default **and** no chain write), the behaviour the tripwire pins, and the re-introduction checklist for the day T1–T4 arrive.
2. **`backend/src/constraints/engine.ts` (status header only; no behavioural change).** The file header must state: the tier ramp is an unwired design; the default is permissive **because the ramp has no implementations**; the tier loop writes **no** decision record in either mode; the governing decision is ADR-099. `blockOnTierViolation` is kept as the prototype's own switch and is documented as **not** a supported deployment configuration. The dead `auditChainId` option and the always-empty `getAuditLog()` accessor are recorded as the same class of defect — an API surface that reads as supported and is not.
3. **The root-suite tripwire (§5)** with its negative controls.
4. **The ARIA trusted base** — `~/projects/revenue-ops/grants/aria-safeguarded-ai-track1-skeleton.md` — carries the §3 block verbatim, and its §"Every T1+ constraint in AWARE … is mediated through this single chokepoint" claim is **corrected**: the chokepoint is `src/policies/` + `src/acs/`, not `backend/src/constraints/`.
5. **The spec's README §4** is rewritten from *"This is a live authorisation-monotonicity gap in AWARE"* to the declared-assumption form, quoting §3 verbatim. That edit is sequenced **after** `t_de8cfee0`, which is concurrently rewriting the same README's §1–§2; the two edits are merged in one pass, not raced.
6. **The spec's trusted-base row** (I10's residual-assumption text) quotes the same block. The spec's `tier-blocking` arm and the `buggy-tier-ignores-flag` control are **retained** — they are the spec's evidence that the default is permissive.

## 8. What this ADR does NOT decide

- It does not implement T1–T4. They do not exist, and building them is separate work.
- It does not change any behaviour. The permissive default and the missing chain write remain, deliberately, and are now declared.
- It does not touch the ACS path, which is fail-closed and records every decision.
- It does not re-bind the spec to the shipped path. That is `t_de8cfee0`'s scope, and this ADR's §7.5 sequences behind it.
- It does not remove `blockOnTierViolation`. §4.3 records why, and §5's T4 makes it impossible to enable silently.

## 9. Provenance

Every measurement in §2 was taken on 2026-12-08 against `~/src/AWARE` @ `dfe6c6d4`, with the probe scripts carried in the decide card's kanban workspace (`probe-tier-violation*.mjs`, `probe-base64-false-positive.mjs`, `probe-trusted-base.mjs`, `probe-final-measurements.mjs`). The engine was built with `cd backend && npx tsc` (rc=0) before each probe.

- The defect's source: `backend/src/constraints/engine.ts:19,28,31,63,74-88`; `backend/src/constraints/t0/index.ts:35-40,51-75`; `backend/src/constraints/t0/audit.ts:131-168`.
- The shipped-path contrast: `src/policies/engine.js:22`; `src/acs/fail-closed.js`; `src/acs/normalize.js:242-250`; `src/acs/index.js:68-76`.
- The unwired/unshipped measurements: `git ls-files`, `git grep`, `package.json` `files`, `Dockerfile` runtime stage, `Dockerfile.coordinator:54-57`, `backend/package.json` `main`, and the absence of `.github/workflows`.
- The base64 false positive: `probe-base64-false-positive.mjs` — the substring `"T1"` fell inside the RSA signature blob; the structured assertion returned 0.
- The ADR-088 retirement precedent: `docs/adr/ADR-088-aware-per-agent-asymmetric-identity-phase-1.md:160-171` (branch-only, not in `HEAD`).
- The decide card: `t_4cb6e613`. The spec card: `t_db11adf3`. The reviewer card and its fix cards: `t_1733240f`, `t_36a51b5a`, `t_d413e5f0`, `t_de8cfee0`, `t_ee4e1b18`.
