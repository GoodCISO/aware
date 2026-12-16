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

`src/policies/tool-observation-proxy.js` observes every tool call that passes through it. It captures the call's parameters and the agent's identity before the call, and it post-processes the result afterwards (the APTS-MR-019 credential classifier redacts secrets in the tool output before it can reach the model).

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
| `types` | the sorted, de-duplicated set of type names, **bounded to 64** — the projection |
| `types_total` | how many distinct type names the **sampled** state holds — unbounded by `MAX_TYPES` (64), but bounded by the `MAX_ITEMS` (512) sample, so it counts the types seen in the first 512 items, not every type in the state |
| `types_truncated` | whether `types` is a projection — that is, whether `types_total > 64`. It reports the **projection's** bound only: it does not report the `MAX_ITEMS` sample bound, so `types_truncated: false` does not mean the state's whole type set was captured |
| `digest` | SHA-256 over `count`, `magnitude`, the **full sampled** type set (the types of the first 512 items) and `types_total` |

Three constraints follow, and each is a test:

- **Bounded.** At most 512 items are sampled and at most 64 type names are held in the RECORD. A fingerprint over an unbounded document is a denial of service waiting to happen.
- **Structural.** It summarises shape and magnitude, not content. **A fingerprint goes into an audit record, and audit records are written to disk and exported** — if the fingerprint carried the content, the audit trail would become a copy of the data the policy engine was protecting.
- **Comparable.** Two fingerprints of the same state must be equal, so the summary cannot depend on iteration order, wall-clock time, or float representation. Magnitudes are rounded to 1e-6 for exactly this reason.

### 2.2.1 The RECORD is bounded; the DIGEST is not

`types` is bounded to 64 names because it is what the RECORD carries. The digest is computed over the **full sampled** type set, not the projection.

This distinction is load-bearing, and getting it wrong is a defect that reports a real change as no change. If the digest were computed over the projection, then two states with the same 64-name projection but different type sets would hash identically — and the bounded projection would be deciding what "unchanged" means. A reader would be told "nothing changed" about a state whose type set measurably changed, and the flags that exist to expose exactly that (`types_total`, `types_truncated`) would be in neither the digest nor the record, so they would expose nothing.

The bound that matters lives in the **record**, not in the detection. The digest stays a fixed-size hash, so the full sampled type set never reaches the chain — only its digest does. This is ADR-085 D2's own rule ("the digest is computed over the full set, not the projection"), adopted here rather than waited for, and in this ADR "the full set" means the full SAMPLED set — the same scope §2.2.3 gives the delta's difference — so the v1 record must be honest until v2 lands.

The digest's pre-image also carries `types_total`. It is **redundant** with the full sampled set — the count of distinct types is determined by the set — and it is kept for two reasons that are about the record rather than about collision-resistance: it is the field a reader can check by eye, and it puts the count in the same pre-image as the set it describes, so anyone recomputing a digest by hand does not have to count the set themselves. The load-bearing field is the full sampled set: a pre-image carrying `types_total` alone would still collide, because the count does not identify the set.

Redundancy is not the same as harmlessness, and the distinction matters to anyone reading this table. Removing `types_total` from the pre-image does **not** weaken the digest's ability to tell two states apart — two states with different **sampled** type sets still cannot collide — so no collision-covering test fails. It **does** change every digest value, so a digest written under one pre-image is not reproducible under the other. That makes `types_total` part of the **version boundary** recorded in §7.1, and it is why it cannot be dropped from an already-published version.

The "sampled" qualifier is load-bearing, not a caveat. The type set is collected over the first `MAX_ITEMS` (512) items only (§2.2's `types_total` row), so "the full type set" here means **the full type set of that sample**. Two states whose type sets differ *only beyond item 512* have the same sampled set, the same `types_total`, and therefore the same digest: the sample window, not the count, is what can make them collide. That blindness is pre-existing and is owned by `t_ddae3fc0` (fingerprint v2 deletes `MAX_ITEMS`); it is not introduced here, and it is not what `types_total` contributes to.

Note what the record does *not* rest on: the record carries `types_total` and `types_truncated` **directly**, per side (§2.2.2), so the count's and the flag's visibility to a reader never depended on the pre-image. The pre-image's copy of the count is a convenience for recomputation, and — because the field is a version boundary — it cannot simply be dropped.

### 2.2.2 The chain record carries the truncation flags

The fingerprint's `types_total` and `types_truncated` are not only on the in-memory fingerprint — they are in the **chain record**, under `action.parameters`, per side (`before` / `after`), alongside `delta` and `direction`.

A flag on an in-memory value that never reaches the record is a flag that no reader can see, and "a reader can tell 'the type set is bounded' from 'the type set changed'" is a claim about the RECORD, not about the module. Both sides are carried because the delta is a comparison: a bound on **one** side is enough to change what the delta can mean, and a reader cannot infer which side was truncated from a single flag.

### 2.2.3 The DELTA is computed over the full SAMPLED type sets, and its projection says so

The delta's type difference is the difference of the two states' **full sampled** type sets — that is, the complete distinct-type sets collected over the fingerprint's `MAX_ITEMS` (512) sample, and **not** their 64-name projections. The **names** it carries are projected — the 64 lexicographically smallest names of the true difference — and the projection travels with the delta's **true count** and a **truncation flag**:

| Field | Meaning |
|---|---|
| `types_added` | the 64 smallest names of the types present in the after state and not in the before state |
| `types_removed` | the 64 smallest names of the types present in the before state and not in the after state |
| `types_added_count` | how many types were **really** added — the count over the full sampled sets, not `types_added.length` |
| `types_removed_count` | how many types were **really** removed — the count over the full sampled sets |
| `types_added_truncated` | whether `types_added` is a projection of a larger difference |
| `types_removed_truncated` | whether `types_removed` is a projection of a larger difference |

This is the same rule the fingerprint's own projection follows (§2.2.1): **the bound that matters lives in the record, not in the detection**. The difference is computed over the truth and the truth is then projected for the record.

**Why a projection cannot be applied to the difference's inputs.** A projection can only ever hide a difference that falls outside it, so projecting the difference's *inputs* cannot preserve the difference. Two projections of the inputs were tried, and each hid a real difference:

- **Each side's own projection** (the pre-PR-#41 shape). Each side kept its own 64 smallest names, so the projections were not subsets of one another: a type still present in the after state could be dropped from the after projection and reported as **REMOVED** — a removal that did not happen.
- **The 64 smallest names of the UNION** (the PR #41 shape). This fixed the false removal, and introduced the mirror defect: a type whose name sorts beyond the union's 64 names is absent from the projection, so it could **never** appear in the difference. Measured at the `1.2.0` head: a real addition at digest rank 201 produced an **empty** `types_added`, and a real removal at the same rank produced an **empty** `types_removed`. The verdict was right; the *content* of the delta was wrong.

The second shape is the more dangerous of the two, because it fails **silently**: the delta said "a type changed" and named the wrong one, or named none at all. A chain that asserts a removal that did not happen, or that names the wrong type, is stronger evidence of a falsehood, not less — and the delta travels in the record.

**The projection must not be silent.** A bounded list of names with no count is a claim the reader cannot check: three names and no count is indistinguishable from "three types changed" and "the 64 smallest of 300 changed". So the count and the flag travel with the names, inside the delta, and therefore into `action.parameters.delta` with them.

### 2.3 The type set discriminates

The first implementation of `describeType` returned the constructor name. Every plain object is `Object`, so a state holding a solid and a shell fingerprinted identically to one holding two solids — and the difference between them is exactly what the type set exists to catch.

The fix reads the **value** of a discriminating field (`kind`, `type`, `shapeType`, `objectType`) when one is present, falling back to the constructor name. It is the value, not the field name, that goes into the fingerprint, so this does not become a channel for content into the audit trail.

### 2.4 The observer is supplied by the caller

Only the caller knows what state to observe. The proxy therefore takes an `observeState` function on the agent context and calls it before and after the executor. Without an observer there is nothing to compare, and **nothing is claimed** — the verification is simply absent. It is not reported as `UNCHANGED`, because "nothing to compare" and "nothing changed" are different facts.

### 2.5 An unexplained change is a finding

When the caller supplies no expectation, any change is reported as `CHANGED_UNEXPECTEDLY`. Reporting it as "unknown" would hide the finding, and a change that nobody expected is precisely the finding.

When the caller DOES supply an expectation and the state did not change, the outcome is `EXPECTED_CHANGE_DID_NOT_HAPPEN` — not `CHANGED_UNEXPECTEDLY`. Nothing changed, and the delta that travels in the same chain record says so; reporting "changed" would contradict it. This is the freecad-mcp "wrong boolean" shape: a tool that reported success and did not do the thing.

When the caller does supply an expectation and it **throws**, the change is reported as unexpected. A broken expectation must not be read as a satisfied one.

### 2.6 What counts as a finding, and how it is decided

`isFinding(verification)` is the predicate a caller uses to decide whether to raise an alert. It answers one question: *did this verification find something worth looking at?*

The classification is a **table** (`FINDING_OUTCOMES` in `src/policies/effect-verifier.js`) in which every outcome is listed explicitly:

| Outcome | Finding? | Why |
|---|---|---|
| `UNCHANGED` | no | Nothing changed and nothing was asked to. The operation behaved. |
| `CHANGED_AS_EXPECTED` | no | The state changed the way the caller wanted. The operation behaved. |
| `CHANGED_UNEXPECTEDLY` | **yes** | The state changed and nobody expected it to. |
| `EXPECTED_CHANGE_DID_NOT_HAPPEN` | **yes** | The caller expected a change, nothing changed, and the tool reported success. This is the "wrong boolean" shape. |
| `NOT_APPLICABLE` | no | Nothing was compared, so nothing was found. An absent observation is not an observation of a defect. |

Two properties of the table are deliberate:

- **A table, not a comparison against one outcome.** The comparison `outcome === CHANGED_UNEXPECTEDLY` is exactly what lost an alert: `EXPECTED_CHANGE_DID_NOT_HAPPEN` was added in §2.5 so the outcome would stop contradicting the delta travelling in the same record, and the predicate was left comparing against the old value — so the one case that most needed an alert produced **no finding at all**. A table makes the next outcome a conscious classification rather than a silent default.
- **An outcome the module does not know is a finding.** If a newer producer emits an outcome this version has never heard of, the alert still fires. A silently lost alert is worse than an eager one.

The negative half matters as much as the positive half: a predicate that answered "true" for every outcome would fire on correctly idempotent calls and on changes the caller asked for, and would be switched off. The tests assert both halves.

---

## 3. What this is NOT

This is the part that must not be ambiguous, because the capability register governs what AWARE may claim.

| Capability | Register state | Changed by this ADR? |
|---|---|---|
| 1.7.3 Target-side enforcement | **ROADMAP** | **No.** The verifier reads state the caller already has access to. It does not ask the target to attest, and there is no challenge or attestation exchange. |
| 1.7.4 Independent execution verification | **ROADMAP** | **No.** Nothing here confirms anything with a third party. The evidence is first-party and local. |
| 1.7.2 Atomic commit | **ROADMAP** | **No.** There is no prepare/commit protocol and no transaction. |
| 1.7.1 Commit Guard | **ROADMAP** | **No.** Nothing is guarded. |
| **1.7.8** Post-action verification (local, first-party, diagnostic) | **ROADMAP → PARTIALLY IMPLEMENTED** | **Yes** — see §4 |

**The register's `1.7.5` is a different capability** — "Policy evaluation happens *before* the action", which is IMPLEMENTED and unaffected. This ADR changes `1.7.8`.

The register's 1.7.8 entry is updated to describe exactly what now exists and exactly what it is not.

**This is the part of execution assurance that can be built honestly today**: a local, first-party, non-blocking comparison whose output is evidence in the chain. It is the *shape* that 1.7.3 and 1.7.4 will take when they are built, not a substitute for them.

---

## 4. The register entry

`docs/capability-register.md` §1.7.8 becomes:

> **1.7.8 Post-action verification (local, first-party, diagnostic)** — observes whether an authorised action had the effect it was expected to have
> **PARTIALLY IMPLEMENTED**
> `src/policies/effect-verifier.js` fingerprints the state a tool call affected, before and after, and reports the difference as evidence in the decision chain (`action.type = 'effect_verification'`, with the delta, the direction, and the per-side `types_total` / `types_truncated` in `action.parameters`). It is **diagnostic and fail-open**: it never blocks the call, and a broken observer produces no claim rather than a false one. The fingerprint is bounded and structural and carries **no content** — an audit record must not become a copy of the data the policy engine was protecting.
> **The wiring is present in `src/policies/tool-observation-proxy.js` §5z, and the proxy now HAS a runtime caller**: `src/policies/tool-observation-runtime.js` constructs it once per process and the ACS tool-call intervention points (`POST /api/acs/evaluate` with `pre_tool_call` / `post_tool_call`) route through it. The `tool_dispatch` chain record it writes is the event shape the AST10 and ATLAS mappers key their rules on, so the annotation branch is reachable at runtime for the first time.
>
> **The observation is ADVISORY.** It records and annotates; it never denies and never changes the ACS engine's verdict. The gateway's `observeAndForward` — which denies an unregistered tool — is a separate path and is not what the runtime uses. The reason is ADR-040: the observer fails OPEN, and a second hidden gate would be a design change that needs its own ADR.
>
> **The effect verification still needs a caller-supplied `observeState`.** Without an observer there is nothing to compare, and the verification reports `NOT_APPLICABLE` rather than guessing — so the capability is exercised for the DISPATCH path (the record, the shadow detection, the credential classification, the annotations) but the BEFORE/AFTER comparison itself only produces evidence for a host that supplies an observer. Measured 2026-12-08: no caller in `src/` supplies `observeState`, so on every path today the comparison itself produces no evidence. The default-image API gateway has no tool executor of its own, so it has nothing to observe: AWARE observes the call, not the target's state.
> **This is NOT target-side enforcement (1.7.3) and NOT independent execution verification (1.7.4).** Both remain ROADMAP. It reads state the caller already has access to; it does not ask the target to attest and does not confirm anything with a third party.

### 4.1 The proxy's runtime caller (RESOLVED 2026-12-08)

> **Status: RESOLVED for the tree AND, since ADR-095 (2026-12-10), exercised in the deployed coordinator stack on `/coordinate`.** The proxy now has a runtime caller. The text below is kept because it records HOW the gap was closed and WHY the gap existed — a reader who wants to know whether the capability is exercised must be able to check the wiring rather than take this ADR's word for it. **Read §4.2.1 before claiming the capability is "exercised in production": as of ADR-095 the deployed coordinator observes announced tool calls, but the ACS route is still not mounted, and the effect-verification _finding_ still needs a host-supplied `observeState`.**

The effect verification was implemented, tested and wired into the observation proxy — and the observation proxy was not instantiated anywhere in the deployed path. ADR-080 recorded the same for the annotation hooks.

"Deployed path" needs to be enumerated, because the repository builds more than one image and the entry points differ in what they reach. The images and their commands are:

| image | `CMD` | entry point | reaches `src/policies/tool-observation-proxy.js`? |
|---|---|---|---|
| `Dockerfile` (default) | `npm start` → `node src/api/index.js` | `src/api/index.js` | **yes — the module is loaded** |
| `Dockerfile.gateway` | `node src/gateway/server.js` | `src/gateway/server.js` | no path |
| `Dockerfile.coordinator` | `node src/coordinator/http-server.js` | `src/coordinator/http-server.js` | no path |
| `Dockerfile.ui`, `src/ui/Dockerfile.ui` | `nginx -g "daemon off;"` | — | no (serves static assets; runs no Node) |
| `Dockerfile.training` | `python3 -m modal._container_entrypoint` | — | no (copies no `src/`; runs no Node) |

`docker-compose.coordinator.yml` overrides the coordinator image's command with `node src/trainer/index.js` for the `trainer` service, which likewise has no path to the proxy.

The default image's entry point does reach the module: `src/api/index.js` requires `src/api/routes/policies.js`, which requires `src/policies/index.js`, which requires `src/policies/tool-observation-proxy.js` at module load (`src/policies/index.js:53`). The gateway and coordinator entry points do not reach it at all — neither contains a reference to `src/policies/`, and neither has a require path to it.

(The npm package's own `main`, `src/index.js`, also reaches the module — it requires `src/api/index.js` — but it is a library entry point, not an image command.)

**Loading the module is not instantiating it.** *(SUPERSEDED 2026-12-08 — see §4.2. The paragraph below records the state as of this ADR's writing; the proxy now HAS a runtime caller in the default image, and the capability is exercised there. It is NOT yet exercised by the DEPLOYED gateway + coordinator stack, which does not mount the ACS route — see §4.2.1. The reasoning is kept because it is what the gap was, and how it was found.)* The default image loads `tool-observation-proxy.js` into the module cache, but nothing in `src/` ever constructs the proxy: the only construction sites in the tree are the factory `createToolObservationProxy` (`src/policies/tool-observation-proxy.js:1401`), which has no caller in `src/`, and the `new ToolObservationProxy(...)` calls in `test/`. So the conclusion is unchanged — the capability is implemented and **NOT YET EXERCISED IN PRODUCTION** — but the reason is precisely "never instantiated", not "never reached".

This is pre-existing and it is **not** a reason to withdraw the capability: the code is correct, the tests exercise it directly, and the proxy is the designated observation point for exactly this kind of evidence. But it **is** a reason the register must not say the gateway is doing it. Hence the second paragraph above.

Wiring the proxy into a runtime path is a separate piece of work, and it is not this ADR's job. *(DONE — §4.2, card t_b1914e16, 2026-12-08.)*

### 4.2 How the gap was closed (2026-12-08, card t_b1914e16)

Three pieces, and the reasoning behind each:

**1. `src/policies/tool-observation-runtime.js` — the owner of the proxy.**
The runtime constructs ONE `ToolObservationProxy` per process. One, because the proxy holds shadow-detection state (the per-agent call history and the unregistered-call counters) and an audit logger; a per-request construction would lose the state and would write to a different sink than the one the chain is read from. It also supplies the three things the proxy's own factory defaults get wrong for a real deployment:

| Component | The proxy's default | What the runtime supplies | Why it matters |
|---|---|---|---|
| Tool registry | `getTool` → `null` for every tool | the real `getToolCatalog()` | the default makes EVERY call an unregistered tool — every call a shadow candidate |
| Shadow detector | a no-op stub | the real `getShadowDetector()` | the default records nothing, so the shadow path is unreachable |
| Audit logger | implements `logToolObservation` / `logToolExecution` only | a composed sink that ALSO implements `logDecision` | the default cannot write a chain record, so the effect verification's evidence would be silently dropped |

**2. The ADVISORY observation path (`observeToolCall` / `observeToolCompletion`).**
The proxy already had `observeAndForward`, which EXECUTES the tool and returns `allowed: false` for an unregistered tool or an anomalous pattern. That is the right posture for a component that owns the decision — but AWARE does not own the decision at an ACS intervention point: the ACS engine does, and it has already decided by the time the observation runs. Wiring `observeAndForward` in would have made the observation a SECOND gate, and a second gate that fails open is a gate nobody can reason about. ADR-040 says the observer fails OPEN.

So the advisory path is separate, and it:
- records the observation in the tool log BEFORE any decision;
- consults the catalogue and the shadow detector, and reports what it finds as a **finding** rather than a denial;
- writes a `tool_dispatch` chain record — the event shape the AST10 and ATLAS mappers key their rules on — carrying the caller's own verdict, so the AST10 `denied-before-dispatch` rule (AST09) can fire on a call the caller denied;
- runs the AST10 / ATLAS mappers over that record when their rollout toggles are on (`AWARE_AST10_ANNOTATION_ENABLED`, `AWARE_ATLAS_ANNOTATION_ENABLED`, both default OFF per ADR-048 §7.2/§7.3).

**3. The runtime path: the ACS tool-call intervention points.**
`POST /api/acs/evaluate` with `intervention_point` = `pre_tool_call` or `post_tool_call` IS a tool-call dispatch. The route now observes it. The observation is a side effect: the verdict the ACS engine produced is returned exactly as it was, and the observation's findings ride alongside it in the response.

**Which deployed entry point takes the proxy, and why the others cannot.**

| image | `CMD` | entry point | takes the proxy? |
|---|---|---|---|
| `Dockerfile` (default) | `npm start` → `node src/api/index.js` | `src/api/index.js` | **yes** — the ACS router is mounted at `/api/acs` (`src/api/index.js:335`), and the route requires the runtime directly |
| `Dockerfile.gateway` | `node src/gateway/server.js` | `src/gateway/server.js` | **no** — it is a byte-for-byte passthrough proxy to the coordinator and mounts no policy router |
| `Dockerfile.coordinator` | `node src/coordinator/http-server.js` | `src/coordinator/http-server.js` | **yes — since ADR-095 (2026-12-10, card `t_d5ca01a0`)** — the coordinator constructs the observation runtime at startup and observes every ANNOUNCED tool call on `/coordinate`. It still has no tool-EXECUTOR surface: it observes the host's announcement, it does not perform the call. It does already write `coordinate` records to the chain. |

### 4.2.1 The DEPLOYED stack does not mount the ACS route (measured 2026-12-08)

§4.1 says the proxy "has a runtime caller". That is true of the tree. It is **not yet true of the deployed stack**, and the difference matters because the capability register and the public site copy are both claims about what AWARE does in production.

Measured, not inferred:

- The operator bring-up (`scripts/aware-up`) runs `docker compose -f docker-compose.coordinator.yml -p aware-2 up -d`, which builds **`Dockerfile.gateway`** and **`Dockerfile.coordinator`**. The running containers agree: `aware-2-gateway` runs `node src/gateway/server.js`; `aware-2-coordinator` runs `node src/coordinator/http-server.js`.
- **The gateway does not mount the ACS router.** `Dockerfile.gateway` COPYs `src/api` into the image, but `src/gateway/server.js` never mounts it — it mounts only the audit and compliance routers and proxies everything else to the coordinator. On the live container, `src/api/routes/acs.js` is **absent** from the image.
- **The coordinator does not have `src/api` at all.** `Dockerfile.coordinator` does not COPY it; on the live container, `src/api` does not exist.
- Measured on the running stack: `POST http://127.0.0.1:18080/api/acs/evaluate` → **401** (the gateway proxies the unknown path to the coordinator, which rejects it) and `POST http://127.0.0.1:8080/api/acs/evaluate` → **404**.

So the ACS intervention point — the only surface that observes a tool call — is **not reachable in the deployed stack today**. The `Dockerfile` default image *does* mount it (`src/api/index.js:335`) and the route works there (verified end-to-end against a live express server on the real route: `observed: true`, and a `tool_dispatch` record written to the chain).

**The honest status is therefore: wired and exercised in the default image; the deployed gateway + coordinator stack does not serve the route yet.** The register and the site copy must say THAT, not "exercised in production" and not "no runtime caller" — both of those are now wrong in opposite directions.

**What closing this gap needs.** One of:

1. The gateway mounts the ACS router (`src/api/routes/acs.js`) and forwards `/api/acs/*` to it, so the deployed gateway observes the tool calls it proxies. This is the smallest change that makes the deployed stack exercise the capability, but it changes the gateway from a passthrough into a policy-aware surface — a design change that wants its own ADR.
2. The coordinator gains a tool-dispatch surface and observes it. Larger, and the coordinator has no tool-executor surface today.

Neither is in scope for the wiring card; both are follow-up work. Until one lands, the capability register must describe 1.7.8 as **wired but not yet served by the deployed stack**.

> **UPDATE 2026-12-10 (ADR-095, card `t_d5ca01a0`).** The second option above — *"the coordinator gains a tool-dispatch surface and observes it"* — has now landed, in a form the ACS-route framing did not anticipate.
>
> The coordinator does **not** gain a tool-EXECUTOR surface. It gains the observation of the tool calls the host **already announces** to it. Measured: the OpenClaw plugin (`~/src/aware-plugin/src/hook.js:170-181`) POSTs every intercepted tool call to `/coordinate` with the tool's name in `context.intercepted_tool` and in the `[intercepted <tool>]` prefix on `problem`, and `intercepted_tool` appeared **nowhere** in AWARE's `src/` — the coordinator received the tool's identity and dropped it.
>
> So the deployed coordinator stack **does** now produce the observation evidence, on a route it already serves, for the surface the existing plugin already uses. The honest status is therefore: **wired and exercised in the default image; and, since ADR-095, in the deployed coordinator stack on `/coordinate`.**
>
> Two things do **not** change, and the register must keep saying that they do not:
> - **The effect-verification _finding_ still needs a host-supplied `observeState`.** The observation evidence is produced; the before/after comparison is not, because no caller in `src/` supplies an observer. AWARE observes the CALL; it does not attest to the TARGET's state.
> - **The gateway still cannot observe.** It mounts the shared audit volume read-only (`aware-2-gateway -> aware-2-audit-data -> /data/audit rw=false`), so it could not write the observation evidence. The coordinator mounts the same volume read-write and sees the same announcements.
>
> The ACS route remains unmounted in the deployed stack, and ADR-095 does not change that. The two wirings are complementary: the ACS route is the surface a host would use if it integrated over ACS; `/coordinate` is the surface the existing plugin already POSTs to today.
>
> See `docs/adr/ADR-095-aware-coordinator-tool-observation-wiring.md`.

**The finding the card asked for.** The card says: *"If there is NO runtime tool-dispatch path at all, that is the finding — report it, because then the right fix is to BUILD the dispatch path, not to wire a proxy into nothing."* Measured: **AWARE has no tool EXECUTOR.** The `ToolCatalog` describes tools (`http_request:GET`, `file:read`, `exec:bash`, …) and the policy engine evaluates calls to them, but nothing in `src/` executes one — there is no `executeTool`, no tool registry dispatch, and no route that takes a tool call and performs it. The gateway is a passthrough proxy and the coordinator is a reasoning service.

So the honest scope of this change is: **AWARE now OBSERVES tool calls that arrive at its ACS intervention points; it does not execute them, and the executor lives in the host.** That is the shape the ACS adapter was built for (`src/acs/host-adapter.js` — "This module never executes a tool. It returns what the host must do."), so the observation lands on the surface that was designed for it.

**What this does NOT change.**
- The effect verification still needs a caller-supplied `observeState`. Without an observer there is nothing to compare and the verification reports `NOT_APPLICABLE`. AWARE observes the CALL; it does not attest to the TARGET's state.
- 1.7.3 (target-side enforcement) and 1.7.4 (independent execution verification) remain ROADMAP.
- The annotation toggles remain OFF by default. The dispatch record is written regardless — that is what makes the toggle a ROLLOUT switch rather than a WIRING switch.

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
| A caller reads `UNCHANGED` as "the effect was correct" | `UNCHANGED` means the state did not change, not that the change was right. The expectation is what distinguishes them, and its absence is reported as a finding |
| The fingerprint leaks data into the audit trail | The fingerprint carries no content — a test asserts a secret does not appear in it |
| The verifier becomes a performance problem | The fingerprint is bounded and sampled; a test asserts 200k items fingerprint in under 2 seconds |

---

## 7. Verification

**`test/unit/effect-verifier.test.js`**. The fingerprint's stability, its boundedness, and that it carries no content; the five outcomes; that an expectation which throws is not treated as satisfied; that the verification is `diagnostic_only`; that it never throws whatever it is given.

The `isFinding` predicate has its own section, because the predicate is what decides whether an alert is raised and it once failed silently. It is asserted in both directions — true for every finding outcome, false for every outcome that is not a finding — so the predicate cannot be "widened" to always-true either. Two further assertions carry the design:

- every outcome in the enum is **explicitly** classified in `FINDING_OUTCOMES` (a new outcome added to the enum without a classification fails the suite), and
- an outcome the module does not know is treated as a finding.

The covering test for the defect itself is the unmet-expectation case: an unmet expectation on an unchanged state yields `EXPECTED_CHANGE_DID_NOT_HAPPEN` **and** `isFinding(v) === true`.

**The truncation must not decide what "unchanged" means.** The fingerprint's type set is bounded to 64 names, and the digest is computed over the **full** set — the full set *of the sample* (§2.2's `types_total` row; the sample window is `t_ddae3fc0`'s to remove), so two states with the same 64-name projection but different sampled type sets cannot collide. The tests build their fixtures in **digest order**, not name order, because the type set holds digests of the discriminator values — a name that sorts late by name may sort early by digest, so a fixture that picks names by name order does not get the projection it thinks it gets. Two fixtures are used, and they answer different questions:

- one holds the type **count** constant and varies only the types **beyond** the projection (so only the full sampled set can tell the states apart), and
- one varies the type **count** (so `types_total` differs), which is the shape the defect was reported in.

Both negative halves are asserted too: the projection still discriminates (a type *inside* it changes the digest), and two states agreeing on the full sampled type set still hash identically (the fix did not make every pair collide).

**The delta must report WHICH type changed, not merely THAT one did.** The delta's type difference is computed over the full sampled type sets (§2.2.3), and the tests cover both halves of that claim plus the projection's honesty:

- a real **addition** whose name sorts beyond the 64-name projection **is** reported;
- a real **removal** whose name sorts beyond it **is** reported;
- the difference is computed over the full sampled sets — asserted by **sweeping** the added type across digest ranks 64 to 139, so the test does not pass by luck at one rank;
- the count is the **true** count of the difference, and the names are the 64 smallest of it;
- a difference that fits inside the bound is **not** flagged as truncated (a flag that is always `true` is as useless as no flag);
- the counts and flags are present even when nothing was compared, so the delta's shape does not depend on the case;
- the two pre-existing controls still hold — a type that is still present is never reported as removed, and a removal that really happened is reported.

The fixtures are built in **digest order**, and each asserts the projection-equality it depends on *inside* the test, so a fixture cannot silently stop exercising the defect. This discipline is not decorative: an earlier fixture on the sibling card was a false green for exactly this reason.

The fix was **mutation-tested**. Nine mutations were applied to the committed tree and every one had to make the suite go red: restoring the exact `1.2.0` union projection, restoring the pre-PR-#41 independent projections, reporting the projected length as the count, a truncation flag that never fires, a truncation flag that is always true, dropping the counts and flags, not truncating the difference at all, computing the digest over the projection instead of the full sampled set, and dropping the counts from the `NOT_APPLICABLE` delta. The harness itself was validated first — it verifies that each mutation changed the source bytes and aborts if it did not, because a harness that silently fails to apply its mutation reports "green" for every mutation and certifies nothing.

**`test/unit/policies/effect-verification-wiring.test.js`**, covering what is easy to get wrong:

1. **The before state is captured before the executor runs** — asserted by the ORDER of calls (`observe-1, executor, observe-2`). A verifier that compared two post-execution snapshots would report findings that are not real, which is worse than no verifier.
2. **An unexpected effect does not fail the call.**
3. **A failing call still fails**, and the verification does not change that.
4. **The evidence is written as its own decision record**, carrying the fields the hash chain hashes.
5. **An observer that throws does not break the call.**
6. **A failing `logDecision` does not break the call.**
7. **With no observer, nothing is claimed.**
8. **An unchanged state is reported as unchanged.**
9. **The verification can be turned off.**

The full unit suite was run before and after: **no new failures**. The 73 pre-existing failures are unchanged and unrelated (CORS allowlist, and others), and none of them is in the files this ADR touches.

**Two further claims are covered by tests of their own**, because both are prose a reader can act on and both are the kind that go stale silently:

- **The sample window.** `types_total` counts the types of the SAMPLE, not of the state (§2.2's row). The test `types_total counts the SAMPLED types, so it is bounded by the sample window` pins the window to the literal 512 — to the literal, not to the imported constant, so that moving the cap turns the suite RED rather than letting the ADR's row drift. When `t_ddae3fc0` removes the cap (fingerprint v2), the test SKIPS and the ADR's row is the thing that has to be re-stated.
- **The digest's VALUE depends on `types_total`.** The test `removing types_total from the pre-image changes the digest VALUE` reconstructs the pre-image and checks it against the module's OWN digest, so it goes RED if the pre-image stops carrying the count; its second half asks the module to fingerprint two states that only the full sampled type set can tell apart, so the "the count is redundant for discriminating" claim is checked against the module rather than against a second local reconstruction.

---

### 7.1 Digests are not comparable across a version boundary

`context.policyVersion` carries the verifier's version in the hashed payload of every chain record. That is the mechanism that makes old evidence readable — but it is a mechanism nobody reads unless the ADR says what the boundary MEANS.

Three boundaries exist in the v1 line. The `1.0.0` → `1.1.0` and the `1.1.0` → `1.2.0` boundaries are **digest** boundaries — a digest written on one side is not comparable with a digest written on the other. The `1.2.0` → `1.3.0` boundary is a **delta** boundary, and is described below. Which of the first two a `main` record actually sits on is stated after the table, because it is not the same thing as which side of the version history the commit is on:

| Version | Meaning of the digest | Boundary |
|---|---|---|
| `1.0.0` | over `count`, `magnitude`, and the type names (untruncated-at-collect semantics, first 64 encountered) | — |
| `1.1.0` | over `count`, `magnitude`, and the type names, where the names are **digests** of the discriminator values and the truncation is "the 64 lexicographically smallest" | `669434a9` (PR #38) |
| `1.2.0` | over `count`, `magnitude`, the **full sampled** type set, and `types_total` | PR #41 |
| `1.3.0` | **unchanged** from `1.2.0` — over `count`, `magnitude`, the **full sampled** type set, and `types_total` | this change |

The `1.0.0` → `1.1.0` boundary is the PR #38 one: the type set changed from names to digests of names, so the same state hashes differently on the two sides. The `1.1.0` → `1.2.0` boundary is PR #41: the digest's pre-image moved from the 64-name projection to the full sampled type set.

**The `1.0.0` row above describes a meaning that NEVER REACHED `main`, and a reader must know that before using the table.** The table lists versions; `main` records what shipped. Those two are not the same list, and the difference is the whole reason this section has to be read carefully.

The meaning change happened at `57f6986c` — the type set went from names to digests of names — and **the label was not moved with it**. The label moved three commits later, at `8151e09d`, which is inside PR #41. So `main` never carried a `1.0.0` record whose digest meant "over the type names":

| `main` commit | `VERIFIER_VERSION` | digest of `[{solid,10},{shell,5.75}]` |
|---|---|---|
| `57f6986c` (PR #38 branch) | `1.0.0` | `ff255cd8a3e98f59…` |
| **`669434a9` (PR #38 merge — the FIRST version of this module on `main`)** | **`1.0.0`** | **`ff255cd8a3e98f59…`** |
| `8151e09d` (PR #41) | `1.1.0` | `ff255cd8a3e98f59…` |
| `fdafa13f` / `94f0b6ef` (PR #41) | `1.2.0` | `b78cc26145f31723…` |
| `e219de34` (PR #41) | `1.3.0` | `b78cc26145f31723…` |

`git log --first-parent refs/remotes/github/main -- src/policies/effect-verifier.js` returns exactly two commits — the PR #38 merge `669434a9` and the PR #41 merge `fccf6c54` — because `main` went from **no `effect-verifier.js` at all** to the digests-of-names meaning in a single merge. The names-only meaning existed at `6a658dc2`, which is reachable in `main`'s history as an ancestor of the PR #38 head, but it was never the content of any commit on `main` — so no record `main` ever wrote can carry it.

Two consequences a reader of `main`'s records must carry:

1. **Every record `main` ever wrote under the label `1.0.0` carries the digests-of-names digest** — `ff255cd8a3e98f59…` for the fixture above — which is the meaning the table attributes to **`1.1.0`**, not to `1.0.0`. A `main`-written record labelled `1.0.0` therefore maps onto the `1.1.0` row of the meaning table, not onto the `1.0.0` row. The `1.0.0` row describes a meaning that is not observable in any `main` record.

2. **`1.1.0` is a LABEL boundary on `main`, not a DIGEST boundary.** The digest's meaning did not change between `669434a9` and `8151e09d` — both compute `ff255cd8a3e98f59…` for the same state. The `1.0.0` → `1.1.0` label change is therefore NOT a point where a `main` digest becomes incomparable with another `main` digest; the incomparability was created earlier, at `57f6986c`, and crossed into `main` by the merge `669434a9`.

So, stated as the rule a reader can actually apply: **on `main`, digests are comparable within `1.0.0` and within `1.1.0` (same meaning, `ff255cd8…`), and become incomparable at `1.2.0` (`b78cc261…`)**. The `1.0.0` → `1.1.0` boundary exists in the version history and in any branch built on PR #38, but it separates two *meanings*, and only one of them is present in `main`'s history.

This is the honest consequence of the label having moved three commits after the meaning did: the boundary was real, it shipped, and the record cannot say so. `1.0.0` is the one label that shipped under two different meanings, and it is forbidden from ever being reused — `test/unit/effect-verifier.test.js` asserts that, so a future meaning change cannot reintroduce the defect this card was filed for.

**The `1.2.0` → `1.3.0` boundary is a DELTA boundary, not a DIGEST boundary.** The digest's meaning did not change: it still hashes the full sampled type set and `types_total`, so **digests ARE comparable across it**, and a digest written under `1.2.0` and one written under `1.3.0` mean the same thing. What changed is the **delta**: under `1.2.0` the type difference was computed over the 64 smallest names of the *union* of the two type sets, and under `1.3.0` it is computed over the full sampled sets (§2.2.3).

This distinction matters, and it is the reason the version is stamped at all. A reader comparing two records' `context.policyVersion` sees the boundary; but what the boundary MEANS is not uniform across the fields of the record:

| Field | Comparable across `1.2.0` / `1.3.0`? |
|---|---|
| `digest` | **yes** — its meaning did not change |
| `delta.types_added` / `delta.types_removed` | **no** — a different difference |
| `delta.types_added_count` / `delta.types_removed_count` | **no** — the field did not exist under `1.2.0` |
| `delta.types_added_truncated` / `delta.types_removed_truncated` | **no** — the field did not exist under `1.2.0` |
| `delta.count` / `delta.magnitude` | **yes** — unchanged |
| `types_total` / `types_truncated` (per side) | **yes** — unchanged |

So the general rule still holds: **a verifier comparing a pre-boundary fingerprint with a post-boundary one reports a change where there is none**, and a reader comparing two records labelled with different `policyVersion` values must not treat their digests as comparable without checking which field they are comparing. The version travels in the record precisely so that this is detectable; it is not detectable by inspection of the digests.

`1.3.0` is the third meaning change, and it is deliberately **not** folded into `1.2.0`. The rule is that the version moves exactly once per meaning change, so a version that skips one is a version that no longer means anything.

**The delta's boundary is a genuine consequence of fixing a defect, and it is worth stating plainly**: a chain written under `1.2.0` may contain a delta that named the wrong type, or named none. Those records are not wrong about the *verdict* — the verdict was right — but they are wrong about the *content* of the difference, and they cannot be repaired after the fact. The fix makes the delta true from `1.3.0` onward; it does not rewrite history, and it must not pretend to.

## 8. Provenance of the pattern

The four-part pattern is adopted from `neka-nat/freecad-mcp` issue #142, which is MIT-licensed and was read, not summarised. The adaptation is that in AWARE the pattern produces **chain-recorded evidence** rather than a response field, and that the fingerprint is **structural and bounded** rather than domain-specific.

The issue's author is a third party and is not connected to AWARE. The pattern is adopted; the code is not. No relationship, endorsement or partnership is claimed or implied.
