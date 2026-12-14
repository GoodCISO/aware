# `backend/src/constraints/` — an unwired, unshipped DESIGN prototype

**Status:** design prototype. **Not** AWARE's authorisation path. **Not** on
the ARIA verification path.

**Governing decision:** [`ADR-099`](../../docs/adr/ADR-099-aware-constraint-tier-ramp-unwired-design-prototype.md)

---

## 1. What this tree is

A prototype of a T0–T4 constraint engine: a fail-fast T0 bundle
(`t0/index.ts`) with four constraints — exfiltration allowlist, human gate,
crypto identity, append-only hash-chained audit — and an engine
(`engine.ts`) that evaluates an action against every registered constraint.

**It is not wired.** Measured 2026-12-08 at `dfe6c6d4`:

- 0 of 202 files under `src/` import `backend/src/constraints`.
- The only `ConstraintEngine` instantiations are in this tree's own test file.
- The only `registerConstraint()` callers are `engine.ts` itself.

**It is not shipped.**

- `backend/` is absent from `package.json`'s `files` whitelist.
- No Dockerfile runtime stage copies it. `Dockerfile.coordinator:54-57` copies
  only `backend/heavy-think/src`.
- `backend/package.json`'s `main` is `dist/index.js`, which does not exist.

**It is not tested by any gate.** There is no `.github/workflows`; the root
`npm test` does not mention `backend`. The suite here runs only if a human
runs `cd backend && npm test`.

**AWARE has already declared this tree dead on a sibling branch.**
`ADR-088` §8 (branch-only, not in `HEAD`) retires this tree's
`t0/crypto-id.ts` by tombstone: *"not wired, not shipped, and not the shipped
tier model"*.

## 2. AWARE's actual authorisation path

For contrast, because the distinction is the whole point of this file:

| Concern | Shipped path | This tree |
|---|---|---|
| Decision | `src/policies/engine.js` — `DEFAULT_DECISION = Decision.DENY` (`:22`) | `engine.ts` — T0 blocks, T1–T4 configurable (`:31`) |
| Failure | `src/acs/fail-closed.js` — one constructor for every error-path verdict; it **throws** rather than emit an unreserved reason | no error-path construction |
| Warn intent | `src/acs/normalize.js:242-250` — `AUDIT` → `allow` **with a warning entry**, still recorded | `engine.ts:83` — `console.warn`, **not recorded** |
| Record | `src/acs/index.js:68-76` — every decision → `buildDecisionRecord` → `logger.logDecision` | tier loop writes **nothing**; `engine.getAuditLog()` is always empty |

**A tier violation in this tree is therefore invisible to any chain.** It is
not a `console.warn` that reaches an operator; it is a value that is
computed and discarded.

## 3. The defect ADR-099 declares

Two independent defects. Fixing one does not fix the other.

1. **The default is permissive.** `engine.ts:31` —
   `config?.blockOnTierViolation ?? false`. No `true` assignment exists
   anywhere in the tree. On a tier violation the engine warns and returns
   `{ allowed: true }` with **no `violated` field** (`:88`), so the violation
   is dropped from the result.
2. **The tier loop writes no decision record.** `engine.ts:74-88` never
   appends to any chain, in **either** mode. Only `t0/index.ts:51-75`
   appends. Measured over 5 runs per arm, the block path
   (`blockOnTierViolation: true`) leaves **0** chain entries carrying the
   violation.

**ADR-099 accepts both defects and declares them**, because this tree has no
T1–T4 constraint implementations, no production caller, and no gate that
would notice a change. The residual assumption is that the tier ramp is
**absent** — not that it is "absent or asserted blocking"; nothing here
asserts blocking.

### The residual assumption, verbatim

> **RESIDUAL ASSUMPTION (ADR-099):** The constraint tree under
> `backend/src/constraints/` is an **unwired, unshipped design prototype**. It
> is **not** AWARE's authorisation path and it is **not** on the ARIA
> verification path. AWARE's shipped authorisation path is
> `src/policies/engine.js` (`DEFAULT_DECISION = DENY`) with `src/acs/`
> (fail-closed by construction), and every decision there is written to the
> hash-chained decision log. The T1–T4 tier ramp in
> `backend/src/constraints/engine.ts` has no constraint implementations, no
> production caller, and no default that blocks; it is therefore assumed
> **absent**, not assumed blocking. The assumption is **executable**: a
> tripwire in the shipped test suite fails the build the day any of those
> facts stops being true.

The same block appears in the ARIA trusted base
(`~/projects/revenue-ops/grants/aria-safeguarded-ai-track1-skeleton.md`) and
in the AwareAuthorisationCore spec's README §4.

## 4. The assumption is executable — the tripwire

The tripwire lives in the **root** suite (`npm test`), not here, because the
backend's Jest suite is run by **no** gate. A check that nobody executes
protects nothing.

| # | Assertion | Fails when |
|---|---|---|
| T1 | No file under `src/` imports `backend/src/constraints` | the tree becomes wired — the day the defect turns live |
| T2 | `backend/` absent from `package.json` `files` | the tree becomes shipped |
| T3 | No `backend/src/constraints` path in any Dockerfile runtime stage | the tree becomes shipped |
| T4 | `blockOnTierViolation` has **no** `true` assignment | the ramp is silently enabled |
| T5 | A registered T1 constraint does **not** block by default | the default changes without a decision |

**T5 pins the defect on purpose.** ADR-099 accepts the defect, so a test
asserting it still exists is what stops it changing silently.

## 5. Re-introduction checklist — the day T1–T4 arrive

Any of these makes ADR-099's assumption false and **must** be done as a
decision, not as an implementation detail:

1. The first T1–T4 constraint implementation lands.
2. `registerConstraint()` gains a caller outside this tree.
3. Anything under `src/` imports this tree.
4. `backend/` enters the `files` whitelist or a Dockerfile runtime stage.

Then, in one change: flip the default to `true`; make the tier loop write a
decision record into the chain **and** carry the violation in the result;
amend ADR-099 (status, date, and the assumption wording above); update the
ARIA trusted base and the spec README in the same change.

**A weaker change is not enough.** Flipping the default alone leaves defect 2
untouched, and the chain still cannot distinguish a tier violation from a
clean pass.

## 6. Known dead API surface

Recorded here rather than removed, for the same reason ADR-088 tombstones
rather than deletes — this checkout is shared by ~20 agents, and deletion in
a shared checkout is a destructive act with no benefit.

- `EngineConfig.blockOnTierViolation` (`engine.ts:19`) — reads as a supported
  deployment configuration. It is the prototype's own switch; its only
  consumer is this tree's test.
- `EngineConfig.auditChainId` (`engine.ts:21`) — **declared and read
  nowhere**.
- `ConstraintEngine.getAuditLog()` (`engine.ts:100`) — returns an array that
  is **never appended to**, so it is always empty.
- `ConstraintEngineConfig` in `types.ts:81` — a second, differently-named
  config interface that nothing constructs.
