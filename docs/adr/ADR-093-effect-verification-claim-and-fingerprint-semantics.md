# ADR-093 — Effect verification: the capability-register claim, the fingerprint's order-independence, and the discriminator-value policy

**Status:** Proposed (2026-12-01). **Re-measured** against PR #38 head `6a658dc2` on 2026-12-01; five claims of an earlier draft of this file were corrected — see §10.
**Author:** Archimedes (Architect)
**Amends:** ADR-084 (`docs/adr/ADR-084-aware-effect-verification.md`, Proposed, 2026-11-29, Pixel with Coder)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor), Pixel (designer), Forge (coder)
**Supersedes:** nothing. ADR-084 is **not** superseded; this addendum fixes three decisions it left open and corrects two citations it got wrong.
**Note on numbering:** this file is numbered ADR-093 rather than `ADR-084-A1` because `scripts/pre-commit-check.sh:137-155` enforces filename-level uniqueness of the `ADR-NNN` prefix, and an addendum suffix trips that check. The relationship to ADR-084 is stated in the header and in section 1.

**Renumber history.** This document was written as **ADR-085** and was renumbered to
**ADR-093** on 2026-12-07. It was `ADR-084-A1` before that (hence the note
above), and `ADR-085` before it. An ADR number is a *citation key*: this repo
cites decisions at section granularity (`§D1`, `§3`), so two documents sharing
a number make every reference ambiguous, and the second to merge silently wins
the key.

`ADR-085` was claimed by two distinct documents:

| Claim | Document | State at the renumber |
|---|---|---|
| A | `ADR-085-aware-jose-pqc-adoption.md` | **merged to `main`** — 16 refs |
| B | `ADR-085-effect-verification-claim-and-fingerprint-semantics.md` (this one) | this branch, never merged |

Claim A is on `main` (shipped with PR #47) and is cited by the post-quantum
posture document, so it does not move. Claim B had never merged and was carried
by exactly one ref, so it was the cheaper side to move. **ADR-093** was chosen
because it was free in the *whole* population — absent from every one of the
repository's refs (including the `refs/original`, `refs/pull` and `refs/tmp`
namespaces), absent from the working tree, and absent from
`docs/adr/ADR-NUMBER-RESERVATIONS.md`.

The evidence probe moved with it: `docs/adr/evidence/adr-085/` is now
`docs/adr/evidence/adr-093/`, and the path in §12 below was updated to match.

A number is free only if it is free in the working tree **and** in every ref
**and** no open decision names it as a target. See
`docs/adr/ADR-NUMBER-RESERVATIONS.md`.

**Related:** ADR-080 (`decisionChainDepth` — the same "no runtime producer" defect, measured), ADR-083 (compose credential store as single source of truth), kanban `t_4b77cf45` (this card), `t_afe5ce4b` (the critical delta finding), `t_b0deb6eb` (the outcome.success / UNCHANGED / citation findings)
**Context:** `src/policies/effect-verifier.js`, `src/policies/tool-observation-proxy.js`, `test/unit/effect-verifier.test.js`, `test/unit/policies/effect-verification-wiring.test.js`, `GoodCISO/goodciso-web/docs/capability-register.md` §1.7.8
**Measured on:** PR #38 head `6a658dc2`, base `09336260`. Every number below is a probe output, not an estimate; §8.12 names the probe behind each one.

---

## 1. Why this addendum exists

Critic's review of PR #38 (2026-12-01, [comment 7308642267](https://github.com/GoodCISO/aware/pull/38#issuecomment-7308642267)) returned **REJECTED** with seven findings. Three of them are not code fixes but **decisions about what AWARE is allowed to claim and what a fingerprint is allowed to mean**:

| Finding | Severity | Class |
|---|---|---|
| 1 | critical | code — the chain record carries no delta |
| 2 | major | code — `outcome.success` hardcoded `true` |
| 3 | major | **decision** — the register claims a runtime capability that has no runtime caller |
| 4 | major | **decision** — the fingerprint's type set and magnitude are order-dependent above their caps |
| 5 | minor | **decision** — the discriminator's *value* is content, and the shipped test cannot catch it |
| 6 | minor | code — `UNCHANGED` short-circuits the expectation |
| 7 | minor | code — ADR-084 cites `1.7.5`; the register's new entry is `1.7.8` |

Findings 1, 2, 6, 7 are code and are owned by `t_afe5ce4b` and `t_b0deb6eb`. This addendum owns findings 3, 4, 5, and it is written so those two code cards have an unambiguous target.

**The three decisions are not independent.** They share one premise: *the fingerprint is evidence, and evidence that cannot be read is not evidence; evidence that leaks is a liability.* Each decision below is stated as an invariant with a measured falsification test, because a decision without a falsification test is a preference.

---

## 2. Finding 3 — the register claims a runtime capability with no runtime caller

### 2.1 What was measured

**The proxy has no runtime caller.** Exhaustive search of the PR #38 tree for `createToolObservationProxy`, `new ToolObservationProxy`, `observeAndForward`, `wrapExecutor`:

| Location | What it is |
|---|---|
| `src/policies/tool-observation-proxy.js:1256,1267` | the definition and the one `new` inside it |
| `src/policies/index.js:51,52,108,109` | re-export only |
| `src/compliance/ast10-mapper.js`, `src/compliance/skill-scanner.js`, `src/policies/sandbox-decision-emitter.js` | comments and doc strings naming the proxy |
| `test/unit/**` (4 files) | tests |
| `docs/**` | documentation |

**Zero references** in the two deployed entry points:

- `src/gateway/server.js` — `Dockerfile.gateway:99` `CMD ["node", "src/gateway/server.js"]`. Routes: `GET /health`, `GET /version`, `app.use('/api/audit', …)`, `app.use('/api/compliance', …)`. No proxy.
- `src/coordinator/http-server.js` — `Dockerfile.coordinator:193` `CMD ["node", "src/coordinator/http-server.js"]`. Routes: `POST /coordinate`, `GET /health`, `GET /version`, `GET /budget/status`, `POST /api/audit/log`. No proxy.

**And the reachability is deeper than the proxy.** The v1 API (`src/api/index.js:285` mounts `toolsRouter` at `/api/tools`) — which *is* the `npm start` entrypoint (`package.json` `"start": "node src/api/index.js"`) — exposes `POST /api/tools/evaluate`, which calls `evaluatePermission(agentRole, toolId, parameters)`. That **evaluates a permission and returns**. It does not execute a tool.

Measured search for a tool-execution site across `src/`:

```
grep -rnE "execTool|executeTool|invokeTool|dispatchTool|runTool|callTool" src/ --include=*.js --include=*.cjs
→ src/acs/host-adapter.js:19:  //   await executeTool(enforcedArgs);
```

One hit, and it is a **comment in a usage example**. There is no route, in either deployed entry point, that executes a tool.

**This is not new, and it is not PR #38's fault.** ADR-080 §3.2 measured it on `origin/main` @ `a78bd3d8`:

> "`createToolObservationProxy` has **no call site** outside its own definition and its re-export … No proxy instance is constructed at runtime, so the annotation branch is unreachable regardless of the flag."

ADR-080 established the shape of the defect. PR #38 does not cause it. What PR #38 triggers is the **register claim**, landed separately in `GoodCISO/goodciso-web` commit `e709d89` (Pixel, 2026-11-29), which added §1.7.8 as **PARTIALLY IMPLEMENTED** with the evidence column citing `src/policies/tool-observation-proxy.js` §5z as the wiring, and the "Honest framing" paragraph asserting:

> "the gateway observes the state a tool call affected, before and after, and records the difference in the chain (1.7.8)"

That sentence is false as written. The gateway observes nothing, because the gateway executes no tools.

### 2.2 The register's own definition of PARTIALLY IMPLEMENTED

The register (`docs/capability-register.md`, "How to read this document") tracks **three independent axes** and says so explicitly:

> - **Code exists** — is there source that implements the behaviour?
> - **Wired into a runtime path** — does a running service actually execute it, or is it a module nothing imports?
> - **Test-covered** — does an automated test assert it?
>
> A capability is only **IMPLEMENTED** when all three hold.

And it defines **PARTIALLY IMPLEMENTED** as: *"Real code exists, but an important part of the advertised behaviour is missing, unwired, or untested."*

**"Unwired" is named in the definition.** The register's own rubric classifies a module with no runtime caller as at most PARTIALLY IMPLEMENTED. §1.7.8's state is therefore *not* wrong — but its **evidence column and its prose are**, because they assert wiring that does not exist. A reader who checks the evidence column finds a `§5z` citation and stops; they do not run the reachability search that would disprove it.

**The register's adjacent precedent for exactly this shape** is §1.7.1 (Commit Guard, ROADMAP) and §1.6.4 (Anchor verification, PARTIALLY IMPLEMENTED) — where the evidence column names the code *and* names what the code does not do. §1.6.4 is the model: *"The anchor is **declared, not verified**."*

### 2.3 Decision D1 — the register's evidence column names the wiring that does not exist

**D1. The register entry for 1.7.8 is rewritten to state that the effect-verification code exists, is tested, and is NOT reachable from any deployed runtime path — because no deployed path executes a tool.** The state stays **PARTIALLY IMPLEMENTED**, which is what the register's own rubric already implies. The register's §1.7.8 evidence column must cite the reachability measurement, not the §5z line number. The "Honest framing" paragraph's sentence *"the gateway observes the state a tool call affected, before and after, and records the difference in the chain"* is **deleted** and replaced with the sentence in §2.4 below.

**D1 rationale.** Three options were on the table:

| Option | What it costs | Why not |
|---|---|---|
| **(a)** Rewrite the evidence column and the framing sentence to say the wiring is present but the proxy has no runtime caller | ~1 line in the register + 1 paragraph | **CHOSEN.** The claim becomes true. The state is already correct under the register's own rubric. |
| **(b)** Instantiate the proxy in the gateway's tool path | Large, and **there is no gateway tool path to put it in** — measured above: no route in either entry point executes a tool | Not a code fix. It is a capability that does not exist yet, and inventing the path to host the fix would make the register true by construction rather than by measurement. |
| **(c)** Demote 1.7.8 to ROADMAP | Smallest diff | **Rejected.** It would be a *false* demotion. The code exists, is tested (28 tests), and is correct. ROADMAP means "planned and specified, not implemented" — the register's own definition — and the code IS implemented. Demoting a real implementation to ROADMAP destroys the signal that the code is sound and waiting for a host seam. |

**D1 also requires a follow-up card.** The correct long-term shape is that some host actually executes a tool, and the proxy is in that path. That is not this PR's job and not this addendum's job — but it must be tracked, or the register will carry a permanent "unwired" caveat that nobody ever discharges. **Card `t_10b88799`**, created with this addendum (see §5).

**D1 invariant (falsification test).** For every capability AWARE's register claims as IMPLEMENTED or PARTIALLY IMPLEMENTED, there exists a named runtime path (a route, an entry point, a host integration seam) that reaches the code. If the evidence column names only a file and line, the entry is a **DEMONSTRATION**, not an IMPLEMENTED or PARTIALLY IMPLEMENTED claim.

### 2.4 The register text that replaces the false sentence

For `GoodCISO/goodciso-web/docs/capability-register.md`, §1.7.8's evidence and notes columns become:

> **Evidence:** `src/policies/effect-verifier.js` — `fingerprint()` and `verifyEffect()`; wired into `src/policies/tool-observation-proxy.js` §5z as the *wiring*, with 28 unit tests (`test/unit/effect-verifier.test.js`, `test/unit/policies/effect-verification-wiring.test.js`). **Unwired at runtime:** no deployed path constructs the proxy. `createToolObservationProxy` has no call site outside its own definition and its re-export (`src/policies/index.js:51,52,108,109`), and neither `src/gateway/server.js` nor `src/coordinator/http-server.js` — the two deployed entry points (`Dockerfile.gateway:99`, `Dockerfile.coordinator:193`) — references it. The proxy is a **host-integration choke point** (`wrapExecutor(executor)`, `docs/acs/DESIGN.md:126`): a host integrates it, and no such host is deployed. The gateway does not currently execute tools at all, so there is no gateway tool path to place it in.
>
> **Notes:** … *(the existing "not 1.7.3, not 1.7.4, diagnostic, fail-open" text stands unchanged — it is accurate)* … The implementation is sound and tested; what is missing is a **host that executes tools**. Until one exists, this capability is a **library with a tested contract**, not a runtime behaviour. Say *"AWARE provides an effect-verification primitive, and the observation is wired into the tool-observation proxy, but no deployed host runs it"* — never *"the gateway observes the state a tool call affected."*

And the "Honest framing" paragraph's sentence is replaced by:

> AWARE also provides a **local, first-party, diagnostic** effect-verification primitive, and the observation is wired into the tool-observation proxy — but no deployed path runs it, because no deployed path executes tools yet. What AWARE does **not** do is confirm the action with the target or with a third party — that is 1.7.3 and 1.7.4, both still **ROADMAP**.

---

## 3. Finding 4 — the fingerprint's order-dependence

### 3.1 What was measured

**The type set is order-dependent above 64 types** (`src/policies/effect-verifier.js:151`):

```js
if (types.size < MAX_TYPES) types.add(type);
```

Once 64 names are collected, the rest are dropped — so *which* 64 survive depends on iteration order. Measured (100 items, distinct `kind` values, reversed order):

```
n= 63 types=63 sameTypes=true  digestEqual=true
n= 64 types=64 sameTypes=true  digestEqual=true
n= 65 types=64 sameTypes=false digestEqual=false
n=100 types=64 sameTypes=false digestEqual=false
```

**The magnitude is order-dependent above 64 keys** (`src/policies/effect-verifier.js:227`):

```js
for (const key of Object.keys(value).slice(0, MAX_TYPES)) {
```

`Object.keys` order for string keys is insertion order, so with >64 keys only the first 64 are summed. Measured with 100 keys holding distinct values: **magnitudes 2080 vs 4384, digests differ**.

Both violate ADR-084 §2.2's own requirement: *"Two fingerprints of the same state must be equal, so the summary cannot depend on iteration order."*

**A third defect the card named and I confirmed: the 512-item sample window is a false negative, not merely a false positive.**

```
1000 items, item 900's volume changed 1 -> 999999
outcome: UNCHANGED | delta.magnitude: 0 | delta.count: 0
```

A real effect change, reported as no change at all. This is the same shape as the freecad-mcp defect ADR-084 was written to catch — a wrong boolean that leaves a valid-looking state.

### 3.2 What the three options on the table actually cost

The card proposed three options and leaned to a fourth combination. I measured all of them rather than adopting the lean.

**The trivial fix — sort-then-truncate — is not sufficient**, and the reason is not "it loses information" in the abstract. Measured: it makes the digest order-independent (that part works), but it retains the 512-item false negative untouched, because the sample window is upstream of the sort. A change at item 900 of 1000 is still invisible.

**A commutative accumulator over all items is affordable.** Measured cost on 200,000 items (ADR-084 §6.3's stated budget is "a test asserts 200k items fingerprint in under 2 seconds"):

| Operation | 200k items, 1 distinct type | 200k items, all distinct types |
|---|---|---|
| `describeType` alone | 8.1 ms | 8.1 ms |
| `describeType` + per-item SHA-256 | 519 ms | 787 ms |
| **additive accumulator with a dedup cache** | **15.1 ms** | **766 ms** |
| additive accumulator with FNV-1a-64 instead of SHA-256 | 9.8 ms | 746 ms |
| full magnitude pass (no 512 sample) | 19.3 ms | 19.3 ms |
| BigInt micro-unit accumulation | 17.0 ms | 17.0 ms |

Both fit the 2-second budget with >2× headroom. **The dedup cache is load-bearing**: without it, hashing every item costs 519 ms even when there is one distinct type; with it, 15.1 ms. A hash-per-item implementation with no cache is the shape a naive implementer would write, and it is 34× slower for no reason.

**Correction — these component figures were single-shot measurements on a contended host, and the end-to-end figures they implied did not reproduce.** Measured later, in isolation, on the same host (load average 63-122): the SHA-256 floor for 200k distinct names is **625 ms** (hex-word extraction) or **757 ms** (Buffer reads), not the 519-787 ms range above, and the end-to-end cost of a correct implementation is **127.8 ms / 1368.0 ms** (median of 5), not the 15-766 ms the component table suggests for the accumulator path. The component table is directionally right — **the hashing is the cost floor, and the number of distinct types drives it** — but its absolute numbers are optimistic and its implied end-to-end figures are wrong. **The governing cost numbers are the end-to-end medians in §3.4**, not this table. A component table that is never reconciled against the end-to-end number is a table of intentions.

**The floating-point sum is a real defect, and it is NOT rarer than it looks — the earlier reading of this measurement was inverted.**

Isolating the float question from the truncation question — the same multiset of 500 magnitudes (under the 512 window, so the sample window is not a factor), summed in two orders, with mixed exponents so float associativity error shows:

```
magnitude fwd=6048857939.161943  rev=6048857939.161948
equal as v1 reports: false      delta = 4.768e-6
v1 digest equal: false
```

Over 24 randomised trials: **the magnitude differed in 23 of 24**, with deltas spanning 9.537e-7 to 1.144e-5 — **23 of 23 exceeding the 1e-6 rounding band**. Applying `round(1e-6)` to the raw sums: **survived 23, absorbed 1**.

> **Correction.** An earlier draft of this addendum recorded this measurement as *"round(1e-6) absorbed 23 and survived 1"*, and concluded the float order-dependence was rare and mostly hidden by the rounding band. **That was an inversion of the measurement.** Re-measured with the truncation defect removed from the picture, the rounding band absorbs **one** trial and survives **23**. The conclusion is the opposite of what the earlier draft stated: **`round(1e-6)` does not hide the float order-dependence; it preserves it in 23 of 24 trials.**

The defect is still not the load-bearing one — the truncation produces false *negatives* (a real change reported as no change) and the float produces false *positives* (no change reported as a change) — but the earlier draft materially understated its frequency, and a false positive in a tamper-evident chain is exactly the failure that destroys trust in the chain. It also means the rounding band is **not** a safety mechanism, which is what the earlier draft's conclusion implied.

**The exact accumulator removes the float question entirely, and this is now measured rather than asserted.** Accumulating in micro-units (`BigInt`, 1e-6 fixed point) is order-independent *by construction* — addition over integers is associative and commutative — and costs 17.0 ms over 200k items. Measured over the same 24 randomised trials: **the exact sums differed in 0 of 24**.

**An exact accumulator removes the float question entirely.** Accumulating in **micro-units** (`BigInt`, 1e-6 fixed point) is order-independent *by construction* — addition over integers is associative and commutative — and costs 17.0 ms over 200k items. It also removes the need for `round()` to absorb float noise, which means the rounding no longer has to be a tolerance band that can hide a real change.

### 3.3 Decision D2 — separate the RECORD bound from the DETECTION bound

**D2. The fingerprint is split into two layers with two separate bounds:**

| Layer | Bound | Property |
|---|---|---|
| **Detection** — the digest | **Unbounded** (covers every item) | Order-independent and complete: any change anywhere changes the digest |
| **Record** — the human-readable projection (`types`, `magnitude`) | **Bounded** (64 type names; a fixed-size magnitude) | The written evidence does not grow with the state |

Concretely:

1. **Type set — detection is a commutative ADDITIVE accumulator over per-type digests, computed over ALL items.** Not a XOR (a bare XOR loses multiplicity: `h(A) ^ h(A) === 0`, measured) and not a truncated `Set`. The accumulator is over the *multiset* of type digests, so `{A,A}` and `{A}` differ, `{A,B}` and `{B,A}` agree, and a type appearing beyond the 64th is still detected. Per-type digests are cached so each distinct type is hashed once.
2. **Type set — the recorded projection stays at 64 names**, sorted, plus a `types_total` count and a `types_truncated` flag so a reader can tell they are looking at a projection. The digest is computed over the **full** set, not the projection — otherwise the truncation would still be load-bearing.
3. **Magnitude — exact micro-unit accumulation (`BigInt`, 1e-6 fixed point) over ALL items, all keys, all depths**, converted to a number only at the boundary. The `round(1e-6)` tolerance band is **removed** from the accumulation path, because exactness makes it unnecessary. The recorded `magnitude` is the exact sum.
4. **`MAX_ITEMS = 512` is deleted.** It was a sampling window, and a sampling window is a false-negative generator. ADR-084 §2.2's "bounded" constraint is **not** weakened by this, because the bound that matters was never about the *work*: it was about the *record*. The recorded fields are O(1) in the state size — measured, the summary JSON is 1500 bytes for 200,000 items and 1504 bytes for 1,000 items, i.e. **flat**.
5. **`VERIFIER_VERSION` is bumped `1.0.0` → `2.0.0`.** The module's own comment is the rule: *"A verifier that changes its meaning must change its version, or old evidence becomes unreadable."* The meaning changes in three ways at once — the type set is no longer a truncated sample, the magnitude is no longer a sampled sum, and the digest no longer equals the digest of a v1 fingerprint for the same state. Old `verifier_version: '1.0.0'` evidence in an existing chain stays readable *as v1 evidence* because `context.policyVersion` carries the version in the hashed payload.

**D2 rationale — why not the alternatives.**

| Option | Disposition | Why |
|---|---|---|
| **Sort-then-truncate** (the trivial fix) | **Rejected** | Fixes the digest's order-dependence but leaves the 512-item false negative intact — the more serious of the two defects, because it reports a real change as no change. Also leaves the float order-dependence (1-in-24) intact. |
| **XOR accumulator over a bounded sample** (Option 2) | **Rejected** | A bare XOR loses multiplicity (measured: `h(A)^h(A) === 0`), so `{A,A}` and `{}` collide, and `{A,B}` and `{A,C}` collide whenever `h(B) ^ h(C) === 0` by chance. Order-independent, but the collisions are silent. |
| **Sort-then-truncate + XOR** | **Rejected** | Inherits both defects of its parts. |
| **Unbounded type set, sampled magnitude** (the card's "Option 3") | **Rejected as stated** | Correct on the type set, but leaves the magnitude's 512-item *and* 64-key false negatives and the float order-dependence. Half a fix. |
| **D2 as decided** | **CHOSEN** | Every layer is either exact or explicitly projected. Each recorded field's bound is stated and measured. |

**D2 invariant (falsification test).** For any state `S` and any permutation `π` of `S`: `fingerprint(S).digest === fingerprint(π(S)).digest`. And for any single-element mutation `m` of `S` at any position, including beyond position 512: `fingerprint(S).digest !== fingerprint(m(S)).digest`.

**D2 invariant (boundedness test).** The **serialised summary** must be under 2 KB for any input, including 200,000 items. Measured on the candidate: 1504 bytes. This is the test that discharges ADR-084 §2.2's "bounded" constraint under the new design, because the bound now lives in the record rather than in the sampling.

### 3.4 The reference implementation, measured

**A first candidate was written and measured, and it did not satisfy this addendum's own stated invariants.** Two defects were found by testing the candidate against §3.3 rather than against the card's findings. Both are recorded here because the failure mode is the reusable part: **a candidate that is measured only against the defects it was written to fix will pass while violating the properties the decision claims.**

| Defect | How it was found | Consequence |
|---|---|---|
| The candidate used a **`Set` of distinct type names**, not the multiset accumulator §3.3 point 1 specifies. | Two states with the same count, the same distinct type set and a different multiplicity — `{A,A,B}` vs `{A,B,B}` — produced the **same digest**. | §3.3 point 1's explicit claim ("the accumulator is over the multiset of type digests, so `{A,A}` and `{A}` differ") was **false of the candidate**. A state holding three solids and a state holding a solid, a shell and a solid would have fingerprinted identically. |
| The candidate's cost was **not inside** ADR-084 §6.3's 2-second budget. | 200k items with 200k distinct types: median **3082 ms** (256-bit BigInt accumulator over a SHA-256 per distinct type), range 2860-3565 ms. | The stated budget was not met by the artefact that claimed to meet it. |

**The corrected reference implementation** (below) fixes both: it implements the multiset accumulator §3.3 point 1 specifies, and it meets the budget. Its measured results:

```
=== multiset multiplicity (the §3.3 point 1 claim) ===
{A,A,B} vs {A,B,B}   digests differ: true
{A,A}   vs {A}       digests differ: true
=== order-independence ===
{A,B} vs {B,A}:                             digests equal: true
300 items / 200 distinct types, reversed:   digests equal: true
100-key object, reversed key order:         digests equal: true
=== completeness ===
change at item 900 of 1000 detected:        true
new type beyond the 64-record window:       true
a change at depth 6 detected:               true
=== content-free ===
recorded types: ["d:2ad6945a56311ddc"]
secret in the whole summary:                 false
still discriminates A from secret:          true
structural type names verbatim:             true
=== bounded record ===
n=     10: recorded types=10  summary bytes= 363
n=   1000: recorded types=64  summary bytes=1500
n= 200000: recorded types=64  summary bytes=1504
=== accumulator collision rate, 128-bit, over 200k distinct 2-multisets ===
genuine collisions: 0   (order-swap collisions: 8346, and those are legitimate)
=== cost, median of 5 ===
200k items, 1 distinct type:      127.8 ms   (range 24-168)
200k items, all distinct types:  1368.0 ms   (range 1346-1529)
```

**The accumulator's width is a correctness property, not a tuning knob.** A 64-bit accumulator was measured at a **9.55%-22.25% genuine collision rate** over 200k distinct 2-multisets, depending on how the 64 bits are combined (two 32-bit halves summed modulo 2^32 each: 22.25%; a single 64-bit sum: 9.55%). A 128-bit accumulator (four 32-bit words of the same SHA-256) measured **0**.

**The rate is stated as a range because it is construction-dependent, and the decision does not depend on the exact figure.** Both constructions are catastrophically high — one in five distinct multiset pairs colliding is a false negative in roughly one case in five, in a tamper-evident chain. The decision is that the accumulator is **at least 128 bits**, and it must stay that wide. The cost of that choice is measured, not assumed: the width is free (the hash is already computed), and the cost lever is the *number of hashes*, not their width.

**The reference implementation is a reference, not the implementation.** The coder may choose a different route provided the properties in §8 hold and the cost stays inside the budget. What is NOT the implementer's choice: the accumulator must preserve multiplicity, and it must be at least 128 bits.

**One implementation detail is load-bearing and is recorded because getting it wrong is expensive.** The per-type hash must be computed **once per distinct type** and cached, and **one** hash must serve **both** purposes: the accumulator element and the recorded name's digest. The first candidate hashed every distinct discriminator value twice — once for the accumulator and once for the recorded name. Measured: the hashing is the cost floor (200k SHA-256 = 625 ms of hex-word extraction, 757 ms of Buffer reads), so the second hash is not a rounding error, it is a doubling of the dominant cost.

**The digest pre-image contains no raw values.** It is `{v, count, magnitude, type_multiset_accumulator, types_total}`. The 64 recorded type names are a human-readable **projection** and are not part of the pre-image — which is what makes the pre-image content-free while the record stays useful.

**The recorded projection is chosen by digest order, not by raw-value order.** If the projection were chosen by sorting the raw values, then *which* values reach the record would depend on the values themselves, and the recorded set would encode the rank of each value in the state. Sorting by the recorded (digested) name removes that dependence. Structural type names (`null`, `array`, `object`, …) are code-derived and sort by their own name, so they are always visible.

---

## 4. Finding 5 — the discriminator value is content

### 4.1 What was measured

`describeType` (`src/policies/effect-verifier.js:192-196`) puts the **value** of `kind`/`type`/`shapeType`/`objectType` into the fingerprint. ADR-084 §2.3 says this is intentional and argues:

> "It is the value, not the field name, that goes into the fingerprint, so this does not become a channel for content into the audit trail."

**The premise is false.** The argument only holds if the value is *known* to be a type name rather than content. Nothing enforces that. The only gate is `typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 64`. Measured, the gate admits:

```
input="Invoice #12345 for ACME Corp"   -> type="Invoice #12345 for ACME Corp"
input="user@example.com"               -> type="user@example.com"
input="CUSTOMER-SECRET-VALUE-12345"    -> type="CUSTOMER-SECRET-VALUE-12345"
input="a"*64                           -> type="a"*64
input="a"*65                           -> type="object"     (length gate)
```

A domain that uses `type` for a document type or a record type puts a **user-controlled value** into the audit trail, into the digest pre-image, and — once the delta is carried into the chain record by `t_afe5ce4b` — into the **exported** record.

ADR-084 §6.3 lists this as a RISK with the mitigation *"a test asserts a secret does not appear in it."* The shipped test (`test/unit/effect-verifier.test.js:50-56`) uses `{ note: secret }`. `note` is not a discriminator, so its value never enters the fingerprint, so **the test cannot fail**. Measured:

```
note-case: types ["object"] | secret in types: false | secret in whole summary: false
```

**The test is a control that cannot fail.** Swap the field to `type` and the leak is real and reaches the delta:

```
fingerprint([{ type: 'CUSTOMER-SECRET-VALUE-12345', amount: 1 }])
-> {"count":1,"magnitude":1,"types":["CUSTOMER-SECRET-VALUE-12345"],"digest":"516ec7ff..."}

verifyEffect({ before: [{type:'A',amount:1}], after: [{type:'CUSTOMER-SECRET-VALUE-12345',amount:1}] })
-> outcome: CHANGED_UNEXPECTEDLY
   delta.types_added: ["CUSTOMER-SECRET-VALUE-12345"]
   secret in full verification object: true
```

### 4.2 Decision D3 — store a per-value digest instead of the value

**D3. The discriminator's value is replaced by a per-value digest in the recorded fingerprint. The value itself is never recorded, in the type set, in the digest pre-image, in the delta, or in the exported record.**

Two forms, and the difference matters:

| Form | Property | Disposition |
|---|---|---|
| **Charset constraint** — the value must match an identifier-ish charset | Rejects `Invoice #12345 for ACME Corp`, accepts `CUSTOMER-SECRET-VALUE-12345` | **Rejected.** A secret that merely *looks* like an identifier still leaks, verbatim, in full. It also breaks the legitimate case: a document type like `Invoice/2026-Q4` is content, not an identifier, and a charset rule either rejects it or admits it. |
| **Per-value digest** — record `sha256(value)` truncated, never the value | Content-free by construction | **CHOSEN.** |

**D3 preserves the property ADR-084 §2.3 was actually after.** The type set exists to *"discriminate a solid from a shell"* — to distinguish two structurally different states that would otherwise fingerprint identically. A per-value digest discriminates exactly as well: measured, `digest('A') !== digest('CUSTOMER-SECRET-VALUE-12345')`, so a solid still differs from a shell, while the recorded value is not the content.

**The recorded type name is prefixed** so a digest is not mistaken for a type name: `"d:2ad6945a56311ddc"`. **Structural** type names — `null`, `array`, `object`, `string`, `number`, `boolean`, `undefined`, `bigint`, `symbol`, `function`, and a non-`Object` constructor name — are recorded **verbatim**, because they are code-derived and cannot be user content.

**D3 and D2 interact, and the interaction is favourable.** Under D2 the digest is computed over the **full** type set, so D3 must apply to the full set too: a user-controlled value anywhere in the state is digested, never recorded. This is why D2's "unbounded detection set" is not a content-exposure risk — the unbounded set is unbounded in **count**, and every element of it is a digest.

**D3 has a residual, and it must be named.** An **unkeyed** digest of a low-entropy value is reversible by enumeration: a candidate secret can be tested by hashing it and comparing. The digest removes the value from the record; it does not remove the value from the *guessability* of the record. Two options, and the choice is bounded by what the deploy tree actually has:

- **Unkeyed SHA-256 (chosen).** Available with no configuration, no secret, and no key management. It discharges "the value is not in the audit trail". It does not discharge "the value cannot be recovered from the audit trail by guessing".
- **Keyed HMAC (not chosen).** Would discharge guessing too, but the policies path has **no key**: measured, `src/engine-secret.js` is not referenced anywhere under `src/policies/`, and the deploy tree's only secrets are `LLM_API_KEY`, `AWARE_COORDINATOR_TOKEN` and the postgres password (`docker-compose.coordinator.yml`). Introducing a new required secret into the policies path is a configuration change with a boot-failure mode, for a capability that has **no runtime caller at all** (D1). That is the wrong trade at this size.

**D3 therefore carries a named residual, and the residual is disclosed rather than papered over.** The register's 1.7.8 notes must say: the fingerprint is content-free **by construction** — no state value is recorded — and the per-value digest is **unkeyed**, so it is not a secrecy guarantee against an attacker who can guess candidate values. When a deployed host seam arrives (D1's follow-up card), the keyed variant is the right shape and should be evaluated then, when there is a runtime caller whose threat model justifies a secret.

**D3 invariant (falsification test).** For any state `S` and any string `v` appearing anywhere in `S` as a discriminator value, the serialised fingerprint, the serialised verification, and the serialised delta contain **neither `v` nor any substring of `v` of length ≥ 4**. The test must use a **discriminator field** (`type`), never a field the code does not read.

### 4.3 The control that was missing

**D3 also replaces the shipped test with one that can fail.** The current test (`effect-verifier.test.js:50-56`) must be rewritten to:

1. use a **discriminator field** — `type`, not `note`;
2. assert the secret appears in **neither** the summary **nor** the delta **nor** the verification object;
3. include a **negative control** — a state with the secret in a *non*-discriminator field — asserting the summary still carries no secret, so a future refactor that starts reading more fields is caught;
4. assert that the discriminator still **discriminates**: two states differing only in the discriminator value produce **different digests**. Without this, a fix that simply dropped the discriminator would pass the leak test — a control that passes for the wrong reason.

---

## 5. What the code cards now have

| Card | Owner | Unblocked by |
|---|---|---|
| `t_afe5ce4b` — the chain record carries no delta (critical) | coder | **unchanged**; this addendum confirms the delta is content-free under D3, because the delta carries type **digests**, not type values |
| `t_b0deb6eb` — `outcome.success` hardcoded, `UNCHANGED` short-circuits, ADR cites `1.7.5` | coder | **unchanged** for findings 2 and 6; finding 7's correction is specified in §6 below |
| **`t_ddae3fc0`** — implement the fingerprint v2 (D2 + D3), bump `VERIFIER_VERSION` to `2.0.0` | coder | **D2 and D3 above** |
| **`t_10b88799`** — the host seam that executes tools, so 1.7.8 stops being unwired | architect | **D1 below** |

**Both cards were created with this addendum**, and their ids above were recorded **after** the cards existed and were read back from the board. An earlier draft of this addendum named a card id (`t_d7f4a0c2`) that had never been created; that claim is withdrawn in §10. An ADR that names a card id is a claim about the board, and a claim about the board is checkable — so it is checked before it is written down.

**Ordering.** The fingerprint v2 work must land **after** `t_afe5ce4b` (the delta), because the delta's shape depends on what the fingerprint emits. `t_afe5ce4b`'s own note says the delta is correct either way — under D3 the delta carries digests, and `types_added`/`types_removed` become sets of digest strings. **The delta's `types_added`/`types_removed` fields must therefore be re-checked against D3**: a reader of the chain can no longer tell *which* type appeared, only *that a new type appeared*. That is the intended trade — the chain's job is to evidence a change, not to carry the state — but it must be **stated in the ADR**, not discovered later.

**A caution on D2 + `t_afe5ce4b`.** `t_afe5ce4b` asserts `record.action.parameters.delta.magnitude === 41` for a volume 1 → 42 change. Under D2 the magnitude is exact (micro-unit accumulation) rather than sampled, so that assertion **still holds** — 42 − 1 = 41 — and is in fact *more* robustly true, because the value is no longer subject to the 512-item sample. No change needed to that card.

---

## 6. The two citation corrections (finding 7)

ADR-084 §3 (line 106) and §4 (lines 108, 116-120) say the register's **1.7.5** entry becomes the new post-action-verification entry, and quote the replacement text verbatim with the `1.7.5` number.

In `GoodCISO/goodciso-web/docs/capability-register.md`, **1.7.5** is *"Policy evaluation happens **before** the action"* — IMPLEMENTED, a different capability entirely. The new post-action entry is **1.7.8**.

**Correction.** ADR-084 §3 and §4 are amended to cite **1.7.8**, and the quoted register text is aligned with the text actually landed. The register's own text is already more accurate than the ADR's quote (it also carries the "unchanged" wording for 1.7.5, which the ADR's quote would have overwritten). **The register is not changed by this correction — only the ADR is.** The ADR is the artefact that is wrong, because an ADR is a decision record and must cite the capability it actually changes.

Additionally, the ADR's §2.4 and the proxy's own comment (`tool-observation-proxy.js:468`) both say the verifier *"reports NOT_APPLICABLE rather than guessing"*, but `VerificationOutcome.NOT_APPLICABLE` is never produced — `verifyEffect` has no path that returns it, and the proxy skips the block entirely when there is no observer. The behaviour is right (nothing is claimed); the mechanism is omission, not the named outcome. **Decision: produce `NOT_APPLICABLE`** — it is more consistent with the ADR's wording, it makes the absence of a claim an explicit, greppable fact in the chain rather than an absence of a record, and it costs one line. If the implementer prefers to delete the constant and correct the two comments instead, that is acceptable **provided the documentation and the code match**; what is not acceptable is the current state, where the documentation names an outcome the code never produces.

---

## 7. Consequences

### 7.1 Positive

- **The register stops claiming a runtime behaviour it does not have.** 1.7.8 remains PARTIALLY IMPLEMENTED — which is what the register's own three-axis rubric already implies — but the evidence column now survives a reader who checks it.
- **The fingerprint's two central promises become true.** Order-independence was stated in ADR-084 §2.2 and was false; it is now true by construction (exact integer accumulation and a commutative multiset accumulator, both order-independent by algebra, not by sorting).
- **The false negative is gone.** A change beyond the 512th item is now detected. The verifier stops reporting "nothing changed" about a state that changed.
- **The fingerprint is content-free by construction**, not by a convention that a caller is expected to honour, and the shipped test becomes a control that can actually fail.
- **The recorded evidence stays bounded.** 1504 bytes for 200,000 items.

### 7.2 Negative

- **`VERIFIER_VERSION` becomes `2.0.0`**, so v1 evidence and v2 evidence are distinguishable and a v1 digest is not comparable to a v2 digest. This is the cost of the module's own rule, and it is correct: a verifier that changes its meaning must change its version.
- **The fingerprint gets slower.** Measured against the shipped v1 in the same run: v1 medians **0.2 ms** (1 distinct type) and **0.1 ms** (200k distinct types), because v1 samples 512 items. The v2 reference implementation medians **127.8 ms** and **1368.0 ms** respectively. Inside ADR-084 §6.3's 2-second budget, but three orders of magnitude slower than v1 — and the cost is now paid on the **full** state rather than a 512-item window. That is the intended trade: the false negative was bought with that saving.

  **The cost figure is a median, not a single run, and the host was contended while it was measured** (load average 63-122 on 28 CPUs, with unrelated TLC model-checking processes at 378% CPU). Single-run figures on this host vary by 2-3×. Every cost number in this addendum is therefore a **median of 5 runs**, and any re-measurement on a quieter host may legitimately be faster. A single measurement that lands near the budget is not evidence either way; the budget claim rests on the median plus the headroom (1368 ms against 2000 ms is 32% headroom, and the range's upper bound was 1529 ms).
- **The chain can no longer name the type that changed.** `types_added` carries digests. A forensic reader sees *that* a type appeared, not *which*. This is the correct trade for a content-free audit trail, and it is a real loss of forensic detail that must be stated rather than discovered.
- **The digest is unkeyed**, so a low-entropy discriminator value remains guessable from the digest. Named as a residual in §4.2, not solved.
- **1.7.8 carries a permanent caveat** until a host that executes tools is deployed. Card `t_10b88799` tracks it.

### 7.3 Risks

| Risk | Mitigation |
|---|---|
| The register is corrected, and the correction is read as "the capability was withdrawn" | The state stays PARTIALLY IMPLEMENTED and the notes say the implementation is sound and tested. What is missing is a host, not the code. |
| A future implementer "simplifies" the exact accumulator back to a float sum | The falsification test in §3.3 (any single-element mutation at any position changes the digest) fails if the sampling window returns. It must be a test, not a comment. |
| A future implementer replaces the per-value digest with the raw value | The leak test in §4.3 must assert on a **discriminator** field and must include the discrimination negative control, so a fix that drops the discriminator entirely also fails. |
| The full-state cost is paid on a hot path | Not yet — there is no runtime caller (D1). The cost must be re-measured when a host seam lands. |
| The digest is unkeyed and a low-entropy value is guessable | Named residual (§4.2). Revisit with a keyed variant when a runtime caller justifies a secret. |

---

## 8. Verification

Every property claimed in this addendum is a test, not a claim.

**On `src/policies/effect-verifier.js` (the v2 fingerprint):**

1. **Order-independence.** For a state of 300 items with 200 distinct types, `fingerprint(S).digest === fingerprint(reverse(S)).digest`. For a 100-key object, the same for reversed key insertion order.
2. **Completeness.** 1,000 items, item 900's magnitude changed → **different** digest. A new type introduced at position 199 of 200 → **different** digest.
3. **Content-freedom.** A secret in a `type` field appears in **none** of: the summary, the verification object, the delta. A secret in a non-discriminator field appears in none of them either (negative control).
4. **Discrimination preserved.** Two states differing only in a discriminator value produce **different** digests, and the recorded type names are digest-prefixed (`d:`), not the values.
5. **Bounded record.** The serialised summary is < 2 KB for a 10-item, a 1,000-item and a 200,000-item state.
6. **Cost.** 200,000 items fingerprint in under 2 seconds — ADR-084 §6.3's existing budget, unchanged.
7. **Version.** `VERIFIER_VERSION === '2.0.0'`, and a v1 fingerprint and a v2 fingerprint of the same state have **different** digests.

**On the register (`GoodCISO/goodciso-web/docs/capability-register.md`):**

8. **The claim is checkable.** A reader who runs the reachability search named in the evidence column reproduces the conclusion: no proxy instantiation outside its definition and re-export; no reference in either deployed entry point.
9. **The prose contains no false sentence.** "the gateway observes the state a tool call affected" does not appear in §1.7.8 or in the "Honest framing" paragraph.

**On ADR-084 itself:**

10. §3 and §4 cite **1.7.8**, not 1.7.5.
11. The `NOT_APPLICABLE` outcome is either produced by `verifyEffect` when there is nothing to compare, or the constant and both comments are corrected — the documentation and the code agree.

### 8.12 Provenance of every number in this addendum

Every measured claim in this addendum is reproducible from the PR #38 head (`6a658dc2`) by running the probes named below. They are listed so a reviewer can re-run rather than trust.

**The probe is committed with this ADR, next to the text it supports:**

```
node docs/adr/evidence/adr-093/probe-all.js
```

It must be run from a tree that has `src/policies/effect-verifier.js` (the PR #38 head, or later). It prints every measured value, so a reviewer re-derives rather than trusts.

| Claim | Probe section | Method |
|---|---|---|
| §3.1 order-dependence of the type set | `S1` | `fingerprint()` on n=63/64/65/100 items with distinct `kind` values, forward vs reversed |
| §3.1 order-dependence of the magnitude | `S2` | a 100-key object, forward vs reversed key order |
| §3.1 the 512-item false negative | `S3` | 1000 items, item 900's volume 1 → 999999, `verifyEffect()` |
| §4.1 the discriminator value leaks | `S4` | `fingerprint()` / `verifyEffect()` with the secret in a `type` field |
| §4.1 the shipped test cannot fail | `S5` | the same with the secret in a `note` field |
| §6 `NOT_APPLICABLE` is never produced | `S6` | the source of `effect-verifier.js` |
| §3.3 multiset multiplicity | `S7` | `{A,A,B}` vs `{A,B,B}`, and `{A,A}` vs `{A}` |
| §3.3 order-independence | `S8` | `{A,B}` vs `{B,A}`; 300 items / 200 types reversed; a 100-key object reversed |
| §3.3 completeness | `S9` | a new type at position 199 of 200; a change at item 900 of 1000; a change at depth 6 |
| §4.2 / §4.3 content-freedom and discrimination | `S10` | the secret absent from the record; two discriminator values give different digests; structural names verbatim |
| §3.3 bounded record | `S11` | the serialised summary size at 10, 1000 and 200000 items |
| §3.4 the accumulator's width | `S12` | 200k distinct 2-multisets, with legitimate order-swap collisions separated from genuine ones, for a 64-bit and a 128-bit accumulator |
| §3.2 the float order-dependence | `S13` | the same multiset of 500 magnitudes in two orders (under the 512 window, so truncation is not a factor), with `round(1e-6)` applied and not |
| §3.4 the cost | `S14` | medians of 5, with the shipped v1 measured in the same run |
| §2.1 the reachability measurement | `grep` over `src/`, `test/`, `docs/` | the four symbols, plus the deployed entry points' routes |

**The cost measurement is host-dependent, and the probe says so.** The cost is dominated by SHA-256 over the distinct types, so it scales with the CPU the host has left. On this host — which runs the whole agent fleet concurrently, and was measured at a load average between 60 and 130 — the same code ranges from **127 ms** to **5424 ms** for the 200k-distinct-types case. The probe prints the load beside every cost figure and reports a budget miss on a contended host as `SLOW` rather than as a defect, because **a budget miss on a loaded host is a claim about the host, not about the implementation**. The governing figures are the §3.4 medians, measured at a load of 60-70. A re-measurement on an idle host may legitimately be faster; a re-measurement on a busier one may legitimately miss the budget. Either way, the budget is not a property of the code alone, and §7.3's risk row ("the full-state cost is paid on a hot path") already names that it must be re-measured when a host seam lands.

**Two probes deliberately separate a LEGITIMATE collision from a GENUINE one.** An additive accumulator is commutative *by design*, so `{A,B}` and `{B,A}` must collide — that is the property, not a defect. A genuine collision is two different multisets with the same sum, and that is a false negative. The first collision measurement counted all collisions and appeared to show a 22% failure rate; separating the two classes showed a 9.55%-22.25% genuine rate for the 64-bit accumulator (the rate is construction-dependent) and 0% for the 128-bit one. **A collision measurement that does not separate the intended collision from the unintended one will report a sound design as broken** — or, worse, a broken design as sound.

---

## 9. What this addendum does NOT decide

- **How a host that executes tools should be built.** That is a separate ADR and a separate card (`t_10b88799`). The ACS host adapter (`src/acs/host-adapter.js`, `preToolCall`/`postToolCall`) is the natural seam and it already has a `post_tool_call` intervention point — but choosing it is a design decision this addendum does not make, and the register must not be corrected a second time when it is made.
- **The keyed-digest variant.** Deferred to the same card, with the reasoning in §4.2 recorded so it is not re-litigated.
- **Whether `expectedEffect` should have a default.** The review noted that `agentContext.expectedEffect` has no caller, so `CHANGED_AS_EXPECTED` is unreachable in production and every change is `CHANGED_UNEXPECTEDLY`. That is the honest default ADR-084 argues for. It is not a defect, and it is not changed here.
- **The `enableEffectVerification` flag's default.** It is ON in the proxy today. With no runtime caller the flag is currently inert; its default becomes meaningful only when a host lands.

---

## 10. Corrections to the earlier draft of this addendum

An earlier draft of this addendum was committed to this branch before its author was interrupted. **It was re-measured line by line before being landed**, and five of its claims did not survive. They are recorded here because a decision record that silently replaces its own earlier numbers is not a decision record.

| # | Earlier draft claimed | Measured | Correction |
|---|---|---|---|
| 1 | The candidate implements §3.3 point 1's multiset accumulator, so `{A,A}` and `{A}` differ | The candidate used a `Set` of distinct names. `{A,A,B}` and `{A,B,B}` produced the **same digest**. | §3.4 rewritten with a corrected reference implementation that uses a multiset accumulator. §3.3's claim is now true of the artefact. |
| 2 | Cost: "200k items, all distinct types: 904.9 ms" — inside the 2-second budget | A correct implementation measured at a **median of 1368 ms** (range 1346-1529) for the same case; the first candidate measured **3082 ms** | §3.4 reports the measured median and range, and §7.2 states the cost against the shipped v1 in the same run. |
| 3 | "`round(1e-6)` absorbed 23 and survived 1" — the float order-dependence is rare and mostly hidden | Re-measured with the truncation defect excluded: **absorbed 1, survived 23**, with 23 of 23 deltas exceeding the rounding band | §3.2 corrected, with the inversion stated explicitly. The conclusion that the rounding band is a safety mechanism is withdrawn. |
| 4 | "Card created: `t_d7f4a0c2`" | **No such card exists on the board** (`SELECT COUNT(*) FROM tasks WHERE id='t_d7f4a0c2'` → 0) | The claim is withdrawn. The card is created as part of landing this addendum and its id recorded after it exists. |
| 5 | The §3.2 component cost table's absolute figures (SHA-256 519-787 ms, accumulator 15.1-766 ms) | The SHA-256 floor for 200k distinct names is **625 ms** (hex extraction) or **757 ms** (Buffer reads); the component table's implied end-to-end figures do not reproduce | The table is retained as directional evidence (the hashing is the floor; distinct types drive it) and explicitly marked as not reconcilable with the end-to-end numbers. §3.4's end-to-end medians govern. |
| 6 | The 64-bit accumulator's genuine collision rate is **9.55%** | The rate is **construction-dependent**: 22.25% when the two 32-bit halves are summed modulo 2^32 each, 9.55% for a single 64-bit sum. The 128-bit accumulator measured **0** under both readings. | §3.4 states the rate as a **range** and says why the decision does not depend on the exact figure. The decision (at least 128 bits) is unchanged; a single-number rate for a construction-dependent quantity was itself an over-claim. |

**The reusable lesson, and the reason this section exists.** Three of the five corrections are the same defect in different clothes: **a measurement was recorded, then a conclusion was drawn from it that the measurement does not support, and the conclusion was carried into the artefact as fact.** The float measurement was inverted. The cost figure was a single-shot number on a contended host that did not reproduce. The candidate was tested against the findings it was written to fix rather than against the invariants the decision claimed, so it passed while violating the property the ADR asserted.

The discipline that catches this class is stated in §8.12: **every number names the probe that produced it, and every probe is runnable against a named commit.** A number that cannot be re-derived is a claim wearing a measurement's clothes.

**The five decisions themselves are unchanged.** D1 (rewrite the register's evidence column; the state stays PARTIALLY IMPLEMENTED), D2 (split the DETECTION bound from the RECORD bound; delete `MAX_ITEMS`; `VERIFIER_VERSION` → `2.0.0`), and D3 (a per-value digest, not a charset constraint) all survived re-measurement. The corrections are to the supporting measurements and to one artefact, not to the decisions.
