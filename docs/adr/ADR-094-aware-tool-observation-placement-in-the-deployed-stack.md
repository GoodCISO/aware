# ADR-094 — Where the tool observation lands in the deployed stack

**Status:** Accepted (2026-12-08)
**Author:** Archimedes (architect)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor); Forge (coder) implements
**Supersedes:** nothing
**Related:** ADR-084 (§4.2.1 recorded this as an open decision), ADR-040 (fail-open observer posture), ADR-080 (`decisionChainDepth` read-time metric), ADR-048 (annotation rollout toggles), ADR-083 (compose credential single source of truth)
**Note on numbering:** ADR-094 is free in the working tree AND across every live ref (census: `git log --all --diff-filter=A -- 'docs/adr/ADR-094-*'` → empty; `docs/adr/ADR-NUMBER-RESERVATIONS.md` → "no active reservations"; no open kanban card names it). ADR-084 through ADR-093 are all claimed by branch-only documents, so 084 was not available.

---

## 1. Context

Card `t_22e8b438` asks the one question ADR-084 §4.2.1 left open: the tool-observation proxy is wired into a runtime path, but the **deployed** stack does not serve the route that carries the observation. Where does the observation land in production?

ADR-084 §4.2.1 measured the deployed stack and named two candidate closings:

1. **Option 1** — the gateway mounts the ACS router and forwards `/api/acs/*` to it.
2. **Option 2** — the coordinator gains a tool-dispatch surface and observes it.

This ADR decides. It is a **decision about placement and contract**, not an implementation: the implementation is dispatched on a follow-up card, with the acceptance criteria written out here.

The measurements below were taken on 2026-12-08 against the running stack (`aware-2-gateway`, `aware-2-coordinator`) and against simulated image file-trees built from the `Dockerfile.gateway` / `Dockerfile.coordinator` COPY lists. Each claim is reproducible by the probe named beside it.

---

## 2. The measurements that decide it

### 2.1 The gateway CANNOT write the chain record — it is mounted read-only

`docker inspect aware-2-gateway` → `aware-2-audit-data /data/audit false` (read-only). `aware-2-coordinator` → the same volume, `true` (read-write). The read-only mount is **deliberate**: C-step finding #16 records that a compromised gateway must not be able to rewrite the audit trail.

Consequence, measured directly in both containers with the same probe (`logDecision` against `/data/audit`):

| container | mount | result |
|---|---|---|
| `aware-2-gateway` | `:ro` | `LOGDECISION_FAIL: EROFS` |
| `aware-2-coordinator` | `:rw` | `LOGDECISION_OK hash=3e05abd7…`, and the record is present in `/data/audit/decision-chain.jsonl` |

### 2.2 Option 1 as written produces a FALSE RECEIPT — the worst of the three outcomes

The observation is fail-open (ADR-040): a failed chain write is swallowed, and `dispatchDecisionId` is returned from the record object regardless of whether the write landed (`src/policies/tool-observation-proxy.js:987-996` — the write is wrapped in try/catch, and the return value at `:1025` is `dispatchRecord ? dispatchRecord.decisionId : null`, set from the in-memory record, not from the write).

Measured under a read-only audit directory (`chmod 555`, write confirmed blocked):

```
RO observed= true
RO dispatchId= tdisp-efd35595-c3ce-433f-88d9-3617e53661e7
RO chainBytes= 0 -> 0
RO FALSE_RECEIPT= YES
```

**A caller would receive `observed: true` and a `dispatch_decision_id` for a record that does not exist.** The control (writable directory, same probe) wrote 736 bytes and reported `FALSE_RECEIPT= no`.

That is strictly worse than today's honest 401/404. Today the deployed stack says "I do not serve this route"; Option 1 would say "I observed this and here is the record id", and the record id would resolve to nothing. A capability register that claims the deployed stack exercises the observation would then be true only of the receipt and false of the evidence.

### 2.3 The gateway's documented contract is a byte-for-byte passthrough

`src/gateway/server.js` mounts exactly two local routers (`/api/audit`, `/api/compliance`) and proxies everything else. Its own comment states the contract: "The proxy is generic: any path that isn't handled above gets forwarded." The Dockerfile comment calls it "a thin HTTP proxy in front of the coordinator".

Mounting a **policy-aware** ACS router in the gateway changes that contract: the gateway would begin to make decisions about tool calls, which is the gateway's *enforcement* posture, not its proxy posture — and ADR-040 says the observer fails open, so a second gate that fails open is a gate nobody can reason about (ADR-084 §4.2, item 2). Option 1 as written is therefore not only a packaging change; it is a change to what the gateway *is*.

### 2.4 The gateway ALREADY forwards the client's Authorization header — so the coordinator needs no new gateway contract

`src/gateway/server.js:449` — `const fwdHeaders = { ...req.headers };` — the inbound headers are copied wholesale upstream. Measured through the running gateway with the coordinator's bearer token present: `POST /api/acs/evaluate` → **404** with the **coordinator's** error envelope (`{"error":"not found","kind":"request","request_id":…}`), not the gateway's (`{"error":"not found","request_id":…}` — no `kind`). The 404 is the coordinator's, which proves the request was forwarded, authenticated and answered upstream.

And `GET /budget/status` through the gateway **with** the token → 200; **without** it → 401. So the coordinator's bearer gate is inherited through the gateway unchanged.

**Therefore the coordinator already receives, authenticates, and answers `/api/acs/*` requests forwarded by the gateway. What it lacks is the route.**

### 2.5 The coordinator CAN host the route

The coordinator is raw `node:http` (ESM), not express — `src/coordinator/http-server.js:371`. Two measurements remove that as a blocker:

- **An express app can be delegated to from a raw `node:http` server**: `http.createServer((req,res) => app(req,res))` → `HTTP 200 {"ok":true,"body":{"a":1}}`.
- **The coordinator's ESM can require the CJS ACS router**: `createRequire(import.meta.url)` → `ESM_TO_CJS_ROUTER: OK`. The repo already uses this pattern (`src/coordinator/index.js` uses `createRequire` for the MCP adapter).

### 2.6 A PREREQUISITE NOBODY HAS STATED: the ACS route reads `docs/` at REQUEST time, and NO image ships `docs/`

`src/acs/schemas.js:18` — `const SCHEMA_DIR = path.join(__dirname, '..', '..', 'docs', 'acs', 'schemas');` and `readSchemaFile` throws if the file is unreadable (`src/acs/schemas.js:55-72`). The decision engine validates the policy input against that schema (`src/acs/decision-engine.js:153`), and `getReservedReasons()` reads `reserved-reasons.json` from the same directory.

Measured: `Dockerfile` runtime stage copies only `/app/src` and `/app/scripts` (`Dockerfile:50-51`). `Dockerfile.gateway` copies `src/api` but not `docs`. `Dockerfile.coordinator` copies neither `src/api` nor `docs`. **Neither deployed image has `docs/`.**

Probed end-to-end with the route's real body shape (`tool_name` + `snapshot.tool_call`), against a tree with `src/` but no `docs/`:

```
[acs] fail-closed (runtime_error:policy_output_invalid): ACS schema file is unreadable: policy-input.schema.json: ENOENT
NEG HTTP 500 observed= false
```

Against the same tree **with** `docs/`:

```
E2E HTTP 200
E2E observed= true
E2E dispatch_decision_id= tdisp-8fb4003b-3566-4acb-baa1-97ce5de26fc3
E2E verdict= deny
--- chain record written? --- 1
```

The route loads without `docs/` (schemas are read at request time, not load time) and then fails **closed** on every evaluation. The negative control is sharp: the same probe, the same code, `docs/` present versus absent, is the difference between `observed: true` with a chain record and `HTTP 500`.

**This prerequisite binds Option 3 as well.** Shipping the default image would not fix it either — `Dockerfile` does not copy `docs/` either.

### 2.7 The tool log's sink is not writable in either deployed container

`src/policies/tool-audit-logger.js:27` — `this.logDir = config.logDir || '/aware/logs/audit';`. Measured: `/aware` does not exist and cannot be created in either container (`mkdir: can't create directory '/aware/': Permission denied`). `ensureLogDir` swallows the failure, so the tool-log writes fail silently. The **chain record** (the load-bearing evidence, and what the AST10/ATLAS mappers key on) is a different sink and is unaffected — but the tool log must be given a writable path in whichever container hosts the observation.

---

## 3. The decision

**The observation lands in the COORDINATOR, as the host of the ACS HTTP surface. The gateway's contract does not change.**

Concretely:

1. **`src/api/routes/acs.js` moves into the coordinator's serving surface**, mounted at `/api/acs` — the same module, required (not forked), so there is one implementation and one behaviour. The coordinator's `http-server.js` delegates `/api/acs/*` to it via `createRequire` + a minimal express app, in the same shape as the gateway's existing `mountAudit()` / `mountCompliance()` pattern.
2. **The gateway changes nothing.** Its catch-all already forwards `/api/acs/*` upstream, already forwards the client's `Authorization` header, and already inherits the coordinator's bearer gate. The deployed gateway therefore serves the route the moment the coordinator serves it — with **zero** change to the gateway's passthrough contract.
3. **The coordinator image must ship what the route needs**: `src/acs`, the ACS route, `src/compliance` (the AST10/ATLAS mappers), `src/election`, `src/kill-switch` (`RevocationService`, required by `src/acs/decision-engine.js:80`), `src/policies` (already shipped) and — the prerequisite — **`docs/acs/schemas/`**.
4. **`docs/acs/schemas/` is a runtime dependency of the ACS surface and must be treated as one.** It is currently vendored under `docs/`, which every image treats as non-runtime. The implementation must either COPY it explicitly into the coordinator image, or relocate it under `src/acs/schemas/` with `src/acs/schemas.js` repointed. **The second is preferred**: a schema the runtime validates against is code, and `docs/` is the wrong home for it. (This is a judgment call for the implementer; either satisfies the decision, but the second removes the class of defect.)
5. **The observation runs in the process that owns the chain.** The coordinator mounts the audit volume read-write, so the `tool_dispatch` record lands. The gateway's read-only mount is preserved — which is the point: the tamper-resistance property of C-step finding #16 survives untouched.
6. **The tool log gets a writable sink** in the coordinator (a path under a writable volume), so the tool-log sink stops failing silently.

### 3.1 Why Option 1 is rejected

1. **It produces a false receipt** (§2.2). Measured, not inferred. This alone disqualifies it: the whole point of the capability is that the receipt corresponds to evidence.
2. **It breaks the gateway's documented contract** (§2.3) and would require its own ADR to justify making the gateway policy-aware.
3. **It would require making the audit volume writable to the gateway**, undoing C-step finding #16 — a security-posture change (see §6.4).
4. It buys nothing the coordinator does not already give: the gateway's forwarding path already reaches the coordinator with the client's credentials.

### 3.2 Why Option 2 in the card's wording needs restating

The card described Option 2 as "the coordinator gains a tool-dispatch surface and observes it", with the objection that "the coordinator has no tool-executor surface today". That objection is **correct and is not a reason to reject the option** — it is the reason to state the option precisely.

ADR-084 §4.2.1's finding stands: **AWARE has no tool EXECUTOR.** The coordinator cannot observe calls it never receives, because it never receives them. What the coordinator *can* do — and what this ADR decides — is **host the intervention point where those calls are declared**. The observation lands on the surface designed for it (`src/acs/host-adapter.js`: "This module never executes a tool. It returns what the host must do."), and the host's executor stays in the host.

So: the coordinator gains the ACS **intervention surface**, not a tool executor. The card's phrasing would have implied the latter.

### 3.3 Why Option 3 is rejected

Shipping the default image as the deployed topology is a deployment-model change, not a coding decision, and it would **not** have fixed the defect: the default `Dockerfile` runtime stage copies `src` and `scripts` but not `docs/`, so the ACS route would fail closed there exactly as it does in the simulated tree (§2.6). It also replaces the gateway+coordinator topology that `scripts/aware-up` runs, and that topology carries the audit-volume split this decision depends on.

---

## 4. What this does NOT change

- **The observation remains ADVISORY.** It records and annotates; it never denies and never changes the ACS engine's verdict (ADR-040). The gateway's `observeAndForward` — which denies an unregistered tool — remains a separate path and remains unused by the runtime.
- **The effect verification still needs a caller-supplied `observeState`.** No caller in `src/` supplies one, so the BEFORE/AFTER comparison reports `NOT_APPLICABLE` on every path. **1.7.3 and 1.7.4 remain ROADMAP and must not be advertised.**
- **The annotation toggles remain OFF by default** (`AWARE_AST10_ANNOTATION_ENABLED`, `AWARE_ATLAS_ANNOTATION_ENABLED`). The dispatch record is written regardless — that is what makes the toggle a ROLLOUT switch rather than a WIRING switch.
- **AWARE still does not execute tools.** This decision moves where the observation happens; it does not create an executor.
- **The gateway's contract is unchanged.** It remains a byte-for-byte passthrough for everything except the two routers it already mounts locally.

---

## 5. Failure modes

| # | What breaks first | How it is detected | How it is recovered |
|---|---|---|---|
| 1 | `docs/acs/schemas/` is not in the coordinator image → **every ACS evaluation fails closed** with `runtime_error:policy_output_invalid` and HTTP 500. The route exists and looks wired; nothing is observed. | The route returns HTTP 500 with `policy_output_invalid`; the deployed-stack probe asserts `observed: true`, not merely HTTP 200. | Add the COPY (or relocate the schemas under `src/acs/`). This is the defect the negative control in §2.6 was built to catch. |
| 2 | The coordinator's audit volume is not writable, or `AUDIT_DIR` is wrong → the chain write fails and the observation returns an id for a record that does not exist (§2.2's failure mode, in its new home). | The deployed-stack probe asserts the returned `dispatch_decision_id` **matches a `tool_dispatch` record in the chain** — the card's own acceptance criterion. Asserting only `observed: true` reproduces the false receipt. | Fix the mount or `AUDIT_DIR`. Until then the capability is NOT exercised in production and the register must say so. |
| 3 | The coordinator's bearer token is not presented to the gateway → the request 401s before it reaches the route. | The probe asserts a 200 with the token and asserts a 401 without it (the negative control). | Supply the token. Note that the gateway forwards the client's header, so the client must present it. |
| 4 | The ESM/CJS bridge breaks — `createRequire` fails to resolve the CJS router from the ESM coordinator, or the express delegation does not dispatch. | The deployed-stack probe exercises the real route over real HTTP, not a unit-level require. | Keep the bridge to one line (`createRequire` + `app(req,res)`), and fall back to mounting the route's handlers directly if the delegation proves brittle. |
| 5 | The approval seam's state is process-local (`src/acs/approval.js:113` — `this.requests = new Map()`), so an approval raised through the coordinator is only resolvable by the coordinator. | Acceptable by construction: the coordinator is one process. It becomes a defect only if the route is later scaled to multiple replicas. | Document the single-replica constraint on the route. Do not add a store until there is a second replica. |
| 6 | The gateway's catch-all forwards `/api/acs/*` upstream but the coordinator's 404 envelope is indistinguishable from the gateway's. | Both envelopes are recorded in §2.4; the `kind` field distinguishes them. | No action — recorded so a future reader does not mistake the coordinator's 404 for the gateway's. |

---

## 6. Consequences

### 6.1 Positive

- The deployed stack serves the route with **zero change to the gateway**.
- The chain write lands in the process that owns the chain; the gateway's read-only audit mount and C-step finding #16 are preserved.
- The false-receipt failure mode (§2.2) is structurally impossible in the chosen host, because the host can write.
- One implementation: the same `src/api/routes/acs.js`, not a fork.

### 6.2 Negative

- The coordinator gains a policy surface it did not have, and with it the responsibility to keep the ACS schemas in the image. That is a new operational obligation on the coordinator image.
- The coordinator image grows: `src/acs` (188K) + `src/compliance` (356K) + `src/election` (52K) + `src/kill-switch` (24K) + `docs/acs` (172K), plus the express dependency it already has (`express` resolves in the coordinator container: `/app/node_modules/express/index.js`).
- Two ACS schemas are consumed as runtime data by the coordinator while living outside the runtime tree — until they are relocated.

### 6.3 What the register and the public copy may now say

Not "exercised in production" — not yet, until the implementation lands and the deployed-stack probe passes. The true statement becomes:

> implemented, tested and wired; the deployed stack will serve the route once the coordinator hosts it.

The current public copy ("implemented, tested and wired, but the deployed stack does not yet serve that route, so it is not exercised in production") stays accurate **until** the implementation ships. It becomes wrong only at the moment the coordinator starts serving the route, and at that moment it must be updated in the same change — not after.

### 6.4 APTS tier implications

**None, provided the gateway's audit mount stays read-only.** This decision deliberately keeps the gateway unable to write the chain. Were Option 1 pursued, the gateway would have to be given a writable audit mount — a security-posture change that would need its own APTS review. The chosen design avoids that review entirely.

---

## 7. Verification

The implementation is complete only when all of these hold, measured against the **running deployed stack** (`docker compose -f docker-compose.coordinator.yml -p aware-2 up -d`), not against a unit test or a simulated tree:

1. `POST http://127.0.0.1:18080/api/acs/evaluate` (through the **gateway**, with the coordinator's bearer token, with the route's real body shape) returns HTTP 200 with `observed: true` and a `dispatch_decision_id`.
2. That `dispatch_decision_id` **matches a `tool_dispatch` record in the chain** at `/data/audit/decision-chain.jsonl`. This is the assertion that defeats the false receipt; asserting `observed: true` alone does not.
3. The gateway's contract is unchanged: `GET /budget/status` and `POST /coordinate` through the gateway behave exactly as before; the gateway mounts no new router.
4. The gateway's audit mount is still read-only (`docker inspect aware-2-gateway` → `false`).
5. **A test that FAILS when the deployed gateway stops serving the route.** The non-vacuity discipline: the negative control must be exercised, and the harness must be shown to reach its end (a probe that throws before its first assertion has never run). Concretely — remove the coordinator's `/api/acs` route and the test must fail; restore it and the test must pass.
6. **The negative control for the schema prerequisite**: the same probe against a tree without `docs/acs/schemas/` must fail closed with `policy_output_invalid` — proving the test can see the §2.6 defect.

---

## 8. Follow-up work (dispatched, not performed here)

Per the architect's role, the implementation is dispatched as separate cards; this ADR is the decision they implement against.

- **coder** — host the ACS surface in the coordinator; ship `docs/acs/schemas/` (or relocate the schemas under `src/acs/`); give the tool log a writable sink; add the deployed-stack probe with the negative controls in §7.
- **scribe** (goodciso-web) — update `docs/capability-register.md` 1.7.8 and the public AWARE site copy **in the same change** as the implementation ships, not before.
- **reviewer** — review the implementation against §7, with the ablation discipline the card's VERIFY section demands.
