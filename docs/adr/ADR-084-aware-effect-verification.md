# ADR-084 — Effect verification: observing whether an action had the effect it was authorised to have

**Status:** Proposed (2026-11-29)
**Author:** Pixel (Designer), with Coder (Coder)
**Reviewers:** required — Archimedes (architect), Critic (reviewer), Sentinel (auditor)
**Supersedes:** nothing
**Related:** ADR-040 (fail-open observer posture), ADR-043 (AST10 annotation), ADR-047 (ATLAS annotation), ADR-048 (annotation toggles and staged rollout), ADR-065 (IETF decoupled agent authorization), ADR-080 (`decisionChainDepth` as a read-time derived metric)
**Context:** `src/policies/effect-verifier.js`, `src/policies/tool-observation-proxy.js`, `test/unit/effect-verifier.test.js`, `test/unit/policies/effect-verification-wiring.test.js`

---

## 1. Context

AWARE answers **"was this action permitted?"** and records whether the call **succeeded**. It does not answer **"did the action have the effect that was intended?"**

Those are three different facts, and AWARE currently records two of them:

| Fact | Where AWARE records it |
|---|---|
| Was the action permitted? | `action.reason`, `context.policyId` in the decision record |
| Did the call succeed? | `outcome.success` |
| Did the action have the intended effect? | **nowhere** |

The gap is not academic. A tool that returns success while leaving the system in the wrong state produces a **clean audit record of a wrong outcome** — and, because the chain is hash-chained, that wrong outcome is tamper-evident. The evidence is strong and it is wrong.

### 1.1 The same defect, found elsewhere

While assessing `neka-nat/freecad-mcp` (an unrelated MCP server that lets an AI assistant drive the FreeCAD CAD application), its open issue #142 states the failure precisely:

> *"A wrong boolean rarely announces itself. It leaves a valid, single solid with a plausible volume, so the model reports success and the mistake is found much later, after further edits have been built on top of it."*

The proposed fix fingerprints every shape before a script runs, re-checks the ones that changed, and returns a `shape_check` for invalid shapes, split solids, null shapes, removed objects and bounding boxes that grew outward. It also adds `measure_probe` and `measure_compare`, which probe along rays to catch an edit that stayed inside the old bounding box.

**This is not a CAD problem.** It is the general problem of an agent acting on a system, and it is the problem AWARE exists to govern. The pattern is worth adopting; the domain is not.

### 1.2 What AWARE already has, and what is missing

`src/policies/tool-observation-proxy.js` already observes every tool call at the gateway. It captures the call's parameters and the agent's identity before the call, and it post-processes the result afterwards (the APTS-MR-019 credential classifier redacts secrets in the tool output before it can reach the model).

So there are already two observation points around the executor — one before, one after — and **nothing compares them**.

---

## 2. Decision

We introduce an **effect verification** primitive: a bounded, structural, before-and-after comparison of the state a tool call affected, whose output is evidence in the decision chain and which **never blocks the call**.

The pattern is the four-part one from issue #142, and every part is load-bearing:

1. **Fingerprint before.** Capture a bounded, structural summary of the target state before the call.
2. **Re-check after.** Capture it again immediately afterwards.
3. **Report the difference.** Not "did it change" but "what changed, and in which direction".
4. **Never fail the call on the check alone.** The verification is **diagnostic**. It produces evidence; it does not gate.

### 2.1 Why the fourth part is the important one

A check that can block a legitimate operation will eventually be disabled, and a disabled check protects nothing. Worse, it would be disabled *reactively*, during an incident, by whoever is on call — which is exactly when the evidence is most needed.

So the verification is evidence-producing and non-blocking by construction, and it is fail-open in the same posture as the AST10, ATLAS and credential hooks already in the proxy (ADR-040).

### 2.2 The fingerprint is bounded and structural

A fingerprint is a **summary**, not a copy:

| Field | Meaning |
|---|---|
| `count` | how many items the state holds |
| `magnitude` | the sum of the numeric magnitudes found, sampled |
| `types` | the sorted, de-duplicated set of type names |
| `digest` | SHA-256 over the three above |

Three constraints follow, and each is a test:

- **Bounded.** At most 512 items are sampled and at most 64 type names are held. A fingerprint over an unbounded document is a denial of service waiting to happen.
- **Structural.** It summarises shape and magnitude, not content. **A fingerprint goes into an audit record, and audit records are written to disk and exported** — if the fingerprint carried the content, the audit trail would become a copy of the data the policy engine was protecting.
- **Comparable.** Two fingerprints of the same state must be equal, so the summary cannot depend on iteration order, wall-clock time, or float representation. Magnitudes are rounded to 1e-6 for exactly this reason.

### 2.3 The type set discriminates

The first implementation of `describeType` returned the constructor name. Every plain object is `Object`, so a state holding a solid and a shell fingerprinted identically to one holding two solids — and the difference between them is exactly what the type set exists to catch.

The fix reads the **value** of a discriminating field (`kind`, `type`, `shapeType`, `objectType`) when one is present, falling back to the constructor name. It is the value, not the field name, that goes into the fingerprint, so this does not become a channel for content into the audit trail.

### 2.4 The observer is supplied by the caller

Only the caller knows what state to observe. The proxy therefore takes an `observeState` function on the agent context and calls it before and after the executor. Without an observer there is nothing to compare, and **nothing is claimed** — the verifier reports `NOT_APPLICABLE` rather than guessing. It is not reported as `UNCHANGED`, because "nothing to compare" and "nothing changed" are different facts.

> **Correction (2026-12-01).** This paragraph originally said the verification is *"simply absent"*. That described an earlier implementation, in which the proxy skipped the verification block entirely when there was no observer — and which left `VerificationOutcome.NOT_APPLICABLE` as dead code, produced by no path, while two comments claimed it was. The code now reports `NOT_APPLICABLE` explicitly, so the absence of a claim is a greppable fact in the chain rather than an absence of a record. See ADR-085 §6.

### 2.5 An unexplained change is a finding

When the caller supplies no expectation, any change is reported as `CHANGED_UNEXPECTEDLY`. Reporting it as "unknown" would hide the finding, and a change that nobody expected is precisely the finding.

When the caller does supply an expectation and it **throws**, the change is reported as unexpected. A broken expectation must not be read as a satisfied one.

---

## 3. What this is NOT

This is the part that must not be ambiguous, because the capability register governs what AWARE may claim.

| Capability | Register state | Changed by this ADR? |
|---|---|---|
| 1.7.3 Target-side enforcement | **ROADMAP** | **No.** The verifier reads state the caller already has access to. It does not ask the target to attest, and there is no challenge or attestation exchange. |
| 1.7.4 Independent execution verification | **ROADMAP** | **No.** Nothing here confirms anything with a third party. The evidence is first-party and local. |
| 1.7.2 Atomic commit | **ROADMAP** | **No.** There is no prepare/commit protocol and no transaction. |
| 1.7.1 Commit Guard | **ROADMAP** | **No.** Nothing is guarded. |
| 1.7.8 Post-action effect verification (local, first-party, diagnostic) | **ROADMAP → PARTIALLY IMPLEMENTED** | **Yes** — see §4 |

The register's 1.7.8 entry describes exactly what now exists and exactly what it is not.

> **Citation correction (2026-12-01).** This section originally cited **1.7.5**. The register's 1.7.5 is *"Policy evaluation happens before the action"* — a different capability, and one this ADR does not change. The post-action effect-verification entry the register actually carries is **1.7.8**. The register itself is not changed by this correction; only the ADR was wrong, and an ADR is a decision record that must cite the capability it actually changes. See ADR-085 §6.

**This is the part of execution assurance that can be built honestly today**: a local, first-party, non-blocking comparison whose output is evidence in the chain. It is the *shape* that 1.7.3 and 1.7.4 will take when they are built, not a substitute for them.

---

## 4. The register entry

`docs/capability-register.md` §1.7.8 becomes:

> **1.7.8 Post-action effect verification** (local, first-party, diagnostic) — observes whether an authorised action had the effect it was expected to have — **PARTIALLY IMPLEMENTED**
> `src/policies/effect-verifier.js` — `fingerprint()` before and after the executor, `verifyEffect()` comparing them, writing `action.type = 'effect_verification'` into the decision chain. Wired at `src/policies/tool-observation-proxy.js` §5z. ADR-084. Tests: `test/unit/effect-verifier.test.js` (19), `test/unit/policies/effect-verification-wiring.test.js` (9).
> **This is NOT target-side enforcement (1.7.3) and NOT independent execution verification (1.7.4). Both remain ROADMAP.** It reads state the caller already has access to — it does not ask the target to attest, and confirms nothing with a third party. It is **diagnostic and fail-open**: it never blocks a call, a broken observer produces no claim rather than a false one, and an unexplained change is reported as a finding rather than hidden. The fingerprint is bounded and structural and carries **no content** — an audit record must not become a copy of the data the policy engine was protecting. `UNCHANGED` means the state did not change; it does **not** mean the change was right.

> **Citation correction (2026-12-01).** This section originally named **1.7.5** and quoted a register entry that did not match the text the register actually carries. The quoted text above is now the register's own §1.7.8 text, aligned field for field. The substance was never in dispute — both the original quote and the register agree that this is not 1.7.3, not 1.7.4, both ROADMAP, diagnostic, fail-open, and content-free — but a decision record must cite the capability it actually changes, and must quote it accurately. See ADR-085 §6.

---

## 5. Alternatives considered

### 5.1 Make it a gate

The verification could refuse a call whose effect was unexpected. **Rejected.** It would deadlock legitimate operations, it would be disabled during the incidents it exists for, and it would put a gate in front of a system whose own semantics AWARE cannot know. The pattern in issue #142 is explicitly non-blocking too: *"The check is a diagnostic and never fails a script on its own."*

### 5.2 Let the caller supply the whole fingerprint

The caller could compute before-and-after itself and hand AWARE two digests. **Rejected.** It moves the comparison out of the component that owns the audit trail and makes the evidence unverifiable — a caller asserting "nothing changed" is exactly the claim we cannot check.

### 5.3 Verify inside the tool

The tool could report what it did. **Rejected.** That is the target attesting about itself, which is 1.7.3's problem and not ours to solve here.

### 5.4 Fingerprint the whole document

**Rejected.** Unbounded, and it would put the document into the audit trail.

### 5.5 Do nothing, because 1.7.3 and 1.7.4 will supersede it

**Rejected.** The three are different things. 1.7.3 and 1.7.4 require a target and a third party respectively; this requires only a caller that can observe. Building the shape now means the later work has a pattern to follow rather than starting from nothing — and it means the audit chain starts recording *something* about effects rather than nothing.

---

## 6. Consequences

### 6.1 Positive

- The decision chain can now distinguish **"the call succeeded"** from **"the call did what it was supposed to"**.
- A finding is a **record in a tamper-evident chain**, not a console line. That is a materially stronger thing than the log line issue #142 proposes.
- The pattern is now stated in AWARE's own terms, so 1.7.3 and 1.7.4 have a shape to follow.
- The verifier is reusable: a caller with a better idea of what to observe can supply a domain-specific observer, and the comparison machinery is unchanged.

### 6.2 Negative

- **The observer is the caller's responsibility.** If a caller supplies no observer, or a poor one, the verification is weak. This is stated plainly rather than hidden: it is the same limitation the issue #142 author describes.
- The generic fingerprint is **shallow**. It summarises count, magnitude and type. A domain-specific observer (shapes and volumes, for CAD) is needed for a meaningful CAD verification. The machinery supports it; the default does not claim to be it.
- Every tool call with an observer now costs two extra state captures. **The observer is the caller's code and its cost is the caller's to bound.**

### 6.3 Risks

| Risk | Mitigation |
|---|---|
| The verification is mistaken for target-side enforcement | §3 and the register entry both state what it is not, in the same words |
| A caller reads `UNCHANGED` as "the effect was correct" | `UNCHANGED` means the state did not change AND no expectation was supplied — it is never used when an expectation exists. The expectation is what distinguishes a correctly idempotent call from a call that was authorised to change something and changed nothing, so it is consulted even when the state did not change, and an unmet expectation is reported as a finding (`CHANGED_UNEXPECTEDLY`) |
| The fingerprint leaks data into the audit trail | The fingerprint carries no content — a test asserts a secret does not appear in it |
| The verifier becomes a performance problem | The fingerprint is bounded and sampled; a test asserts 200k items fingerprint in under 2 seconds |

---

## 7. Verification

**`test/unit/effect-verifier.test.js`** — 29 tests. The fingerprint's stability, its boundedness, and that it carries no content; the four outcomes; that an expectation which throws is not treated as satisfied; that the verification is `diagnostic_only`; that it never throws whatever it is given.

**`test/unit/policies/effect-verification-wiring.test.js`** — 20 tests, covering what is easy to get wrong:

1. **The before state is captured before the executor runs** — asserted by the ORDER of calls (`observe-1, executor, observe-2`). A verifier that compared two post-execution snapshots would report findings that are not real, which is worse than no verifier.
2. **An unexpected effect does not fail the call.**
3. **A failing call still fails**, and the verification does not change that.
4. **The evidence is written as its own decision record**, carrying the fields the hash chain hashes.
5. **An observer that throws does not break the call.**
6. **A failing `logDecision` does not break the call.**
7. **With no observer, the verification claims `NOT_APPLICABLE`** — nothing is claimed about the effect, and the absence of a comparison is an explicit fact in the chain rather than an absence of a record.
8. **An unchanged state is reported as unchanged.**
9. **The verification can be turned off.**
10. **The record carries the difference**, with its values — asserted on the delta's numbers, not on the presence of a key (added with the finding that the record carried no delta; see `t_afe5ce4b`).

### 7.1 The controls added after review (2026-12-01)

Critic's review of this ADR returned REJECTED with seven findings. Three of the fixes are code, and each is a control that was checked by **ablation** — the property was reverted one at a time and the suite was required to go red:

| Control | Property ablated | Result |
|---|---|---|
| An unmet expectation on an unchanged state is a finding | the `unchanged` short-circuit | 4 tests failed |
| A failed call is not recorded as a successful one | `outcome.success` hardcoded `true` | 3 tests failed |
| Nothing to compare is `NOT_APPLICABLE` | the `NOT_APPLICABLE` branch | 5 tests failed |
| With no observer, the claim is `NOT_APPLICABLE` | the proxy skipping the block | 1 test failed |

The ablation harness was itself validated before its verdicts were trusted: it was fed one mutation known to be caught and one known to be uncaught, and confirmed to distinguish them. (The first version of the harness piped the suite output through `tail -20`, which dropped the summary line and made every ablation look like a false green — the harness was broken, not the controls.)

**A note on the negative controls.** Each fix is paired with a control that asserts the OPPOSITE case still holds, so a fix that simply inverted a behaviour would fail the suite: a MET expectation on an unchanged state is still `CHANGED_AS_EXPECTED`; a plain (non-`ok:false`) result is still a success; an EMPTY state (`[]`) is still `UNCHANGED` and not `NOT_APPLICABLE`.

The full unit suite was run before and after: **no new failures**. The failing-test SETS are identical to the PR tip's — measured by set difference, not by count — and the pre-existing failures are unrelated (UI theme/palette guards, CORS allowlist, and others), none of them in the files this ADR touches.

---

## 8. Provenance of the pattern

The four-part pattern is adopted from `neka-nat/freecad-mcp` issue #142, which is MIT-licensed and was read, not summarised. The adaptation is that in AWARE the pattern produces **chain-recorded evidence** rather than a response field, and that the fingerprint is **structural and bounded** rather than domain-specific.

The issue's author is a third party and is not connected to AWARE. The pattern is adopted; the code is not. No relationship, endorsement or partnership is claimed or implied.
