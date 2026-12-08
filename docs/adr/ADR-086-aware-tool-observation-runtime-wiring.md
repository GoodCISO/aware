# ADR-086 — The tool observation proxy is constructed at startup by the coordinator, and observes announced tool calls

**Status:** Proposed (2026-12-08)
**Author:** Forge (coder)
**Reviewers:** (pending)
**Task:** `t_d5ca01a0`
**Origin:** Critic's finding while reviewing PR #38 (the effect verification)
**Related:** ADR-040 (fail-open observer posture) · ADR-043 (AST10 annotation) · ADR-047 (ATLAS annotation) · ADR-051 (MCP adapter: a parser with no transport) · ADR-080 §3.1 (the same defect class, measured for the MCP adapter) · ADR-084 (effect verification) · `src/policies/tool-observation-proxy.js` · `src/policies/runtime-tool-observer.js` · `src/policies/tool-announcement.js` · `src/policies/tool-identity.js` · `config/capability-reachability.json`

---

## 1. Context

`createToolObservationProxy` (`src/policies/tool-observation-proxy.js`) was written, exported, documented and unit-tested, and **nothing in a deployed runtime path ever constructed one**.

The measurement (exhaustive, over the whole tree):

- every hit outside `docs/` and `test/` was the definition itself, or the re-export in `src/policies/index.js`;
- the two deployed entry points the images ran — `src/gateway/server.js` and `src/coordinator/http-server.js` — contained no reference to it;
- the same shape had already been recorded for the AST10/ATLAS annotation path by ADR-080 §3.2: *"No proxy instance is constructed at runtime, so the annotation branch is unreachable regardless of the flag."*

The consequence was that the code was **structurally correct and unreachable**. Everything behind the proxy — the AST10 and ATLAS annotation hooks, the shadow-tool detection path, the ADR-084 effect verification — was unreachable for the same reason.

The defect was not "the proxy is wrong". It was **"the proxy is never built"**.

ADR-084 §4.1 had already separated two questions that are easy to conflate, and this record keeps that separation:

| Question | Answer before this ADR |
|---|---|
| **REACHED** — is the module loaded by a deployed entry point? | The default image (`npm start` → `src/api/index.js`) reached it. The gateway and coordinator images did not. |
| **INSTANTIATED** — does anything construct it? | **No.** The only construction sites were the factory (no caller in `src/`) and `new ToolObservationProxy(...)` in `test/`. |

This ADR closes the **INSTANTIATED** half. The **REACHED** half is closed as a side effect: the coordinator now reaches it and, more importantly, calls it.

---

## 2. The decision

**The coordinator constructs the tool observation proxy at startup and routes every ANNOUNCED tool call through it.**

Three parts, and the reasoning for each.

### 2.1 Where the announcement comes from

AWARE already receives the tool's identity on the wire and **drops it**.

The OpenClaw plugin (`~/src/aware-plugin/src/hook.js:170-181`) intercepts every tool call an agent makes and POSTs it to the coordinator's `/coordinate` endpoint. It sends the tool's identity in **two** places:

1. `context.intercepted_tool` — the structured field, the tool's name;
2. `problem` — the human-readable prefix `[intercepted <tool>] ...`.

Measured against the live coordinator database (2026-12-04): **77,321 intercepted tool calls**, the last on 2026-08-07. `intercepted_tool` appeared **nowhere** in AWARE's `src/` — the coordinator received the tool's identity and discarded it. That is the observation evidence AWARE never produced.

Both carriers are parsed (`src/policies/tool-announcement.js`). The structured field is preferred; the `problem` prefix is the fallback, because the plugin added the structured field later than the prefix and a host that sends only `problem` is still telling AWARE the tool's name.

The parameters come from `context.intercepted_params` — the plugin's **redacted** copy of the tool's arguments (`sanitizeForContext`). AWARE never sees raw parameters: the host strips well-known secret keys and scrubs inline token patterns before the request leaves the host. That redaction is the host's, and it is what makes it safe for AWARE to record the parameters at all. The audit logger sanitises again on write (`sanitizeParameters`).

### 2.2 Where the proxy is constructed, and why it is ONE instance

`src/policies/runtime-tool-observer.js` holds a **process-wide singleton**, constructed once and reused.

It is built with the **real** components — the tool catalogue, the shadow detector, and a **composed** audit sink — not the placeholder defaults `createToolObservationProxy` falls back to. The placeholders (`getTool: async () => null`, `recordUnregisteredCall: async () => ({})`) would make every observation a silent no-op: the proxy would be constructed and the evidence would still never be produced, which is the same defect in a new costume. The composed sink is explained in §10.2.

One instance, not one per request, because the proxy holds **state**:

- the shadow detector holds per-agent call history, and the anomaly window is computed from it. A per-request proxy would lose that history between calls, so the window could never be exceeded and the shadow path could never fire;
- the audit logger holds a write buffer and a flush timer. A per-request proxy would open a flush timer per call, leaking a timer per call.

The construction happens at **startup** — `src/coordinator/http-server.js` calls `getRuntimeToolObserver()` at module scope — not lazily on the first announcement. A lazy construction would leave the capability "reachable but never constructed" on any coordinator that never sees an announcement, which is precisely the defect this record exists to close.

### 2.3 The host-tool-name mapping

The catalogue (`src/policies/tool-catalog.js`) names tools `category:verb`: `exec:run`, `file:read`, `web_search`, `database:query`. Hosts name them differently: the plugin reports `exec`, `read`, `write`, `edit`, `web_fetch`.

Without a mapping, every announced call lands on the "tool is not in the registry" branch and **every call looks like a shadow candidate**. That is not a shadow detector; it is a spelling mismatch wearing one.

`src/policies/tool-identity.js` maps host names onto catalogue names. It is a **mapping, not an allowlist**: an unmapped name resolves to itself, which the catalogue lookup then misses — correctly reporting an unknown tool as unknown. The mapping only ever moves a name *closer* to a catalogue entry; it never invents one.

---

## 3. The contract

### 3.1 This is NOT a gate

The observation is **observational** (ADR-040):

- `observeToolCall` returns `allowed: true` **unconditionally**. It never denies.
- The coordinator's wiring block **does not read a verdict at all**. The result of the observation is not consulted.
- The host that announced the call remains the **enforcement authority**.
- A `SHADOW_TOOL_PATTERN` or `TOOL_NOT_IN_REGISTRY` reason is **evidence for the operator**, not a decision AWARE applies to the call.

Turning the observation into a gate would be a design change and would need its own ADR. It is explicitly rejected here — the same rejection ADR-084 §5.1 records for the effect verification.

### 3.2 It is fail-open

`observeAnnouncedToolCall` never throws and never rejects. An observation failure returns `{ observed: false, allowed: true, error }` and the caller carries on. Every internal hook (audit write, registry lookup, shadow record, anomaly check, AST10/ATLAS annotation, effect verification) is individually wrapped.

A service that cannot observe must still serve its request.

### 3.3 It is never a gate on the RESPONSE either

The observation is awaited before the coordinate call so the evidence is produced. It is not consulted, and it never alters the response.

---

## 4. Why the coordinator and not the gateway

The card required a recorded reason for the entry point that cannot take the proxy.

The gateway is a thin BFF. Its `/coordinate` handling is a **transparent byte-for-byte passthrough** to the coordinator (`src/gateway/server.js`, the `app.all(/^\/(coordinate|coordinate\/.*|.*)$/)` catch-all, forwarding a raw Buffer). More decisively, the gateway mounts the shared audit volume **read-only**:

```
aware-2-gateway     -> aware-2-audit-data -> /data/audit rw=false
aware-2-coordinator -> aware-2-audit-data -> /data/audit rw=true
```

The read-only gateway mount is a deliberate containment control, not an oversight. A gateway observer could not write the observation evidence: it would be a second observer writing to a volume it cannot write.

The coordinator mounts the volume **read-write**, is the service the host actually talks to, and sees exactly the same announcements the gateway would forward. Observing at the coordinator observes the same set.

### 4.1 The audit directory had to move too

`ToolAuditLogger`'s default `logDir` was a hard-coded `/aware/logs/audit`. That path does not exist in the deployed coordinator container, whose only writable trees are `/data`, `/tmp` and `/home/aware` — and the container runs as the unprivileged `aware` user (uid 100), so `mkdir -p /aware/logs/audit` cannot create `/aware`. The write failed and the evidence went nowhere.

The directory is now derived from the same `AUDIT_DIR` the decision logger uses (the shared audit volume), and can be overridden with `AWARE_TOOL_AUDIT_DIR`.

The logger's flush timer is also `unref()`ed: a `setInterval` keeps the event loop alive, so a process that merely *constructed* the logger — a test, a CLI, a script — would never exit.

---

## 5. What is still NOT wired, and why

Three things remain unwired. They are recorded in `config/capability-reachability.json` with a reason, an owner and a reference — not silently omitted.

### 5.1 `observeAndForward` / `wrapExecutor` — the host-integration choke point

These take an **executor**: the host hands AWARE a function, AWARE observes and forwards, and the executor's return value *is* the call's result.

**AWARE has no host.** No deployed path executes a tool: the gateway is a thin BFF that proxies HTTP, the coordinator routes model calls, and `/api/tools/evaluate` returns a permission decision without executing anything.

Wiring `observeAndForward` into a service that executes nothing would **fabricate calls that never happened**. That is worse than the defect it fixes.

Whether AWARE integrates with an external host (via `src/acs/host-adapter.js`) or grows its own executor is a **design decision**, tracked on `t_10b88799` — not decided here.

### 5.2 The effect verification produces a finding only with a state observer

The verifier is reached through the proxy, which the coordinator now constructs at startup, so the code path **is** live. But the verification produces a finding only when the caller supplies an `observeState` function; without a state observer there is nothing to compare and the verifier correctly reports `NOT_APPLICABLE` rather than guessing.

The coordinator's announcement path supplies **no state** — the host executed the tool, not AWARE — so the coordinator produces the observation evidence but **not** an effect-verification finding.

A finding requires a host that supplies before/after state, which is the same host-seam decision (`t_10b88799`).

**This is the honest state of ADR-084's capability.** The register's sentence — "implemented and NOT YET EXERCISED IN PRODUCTION" — is now **half** wrong: the proxy *is* exercised in production now. It must be updated to say what is true: the observation evidence is produced; the effect-verification *finding* still requires a host. That sentence is in ADR-084 §4, and this record supersedes only that paragraph.

### 5.3 The credential classifier (APTS-MR-019)

The classifier runs on tool **OUTPUT**. AWARE never received the output of an announced call — the host executed it — so there is nothing to classify. Its runtime path stays unreachable, and that is recorded rather than papered over.

### 5.4 The MCP adapter and the sandbox-decision emitter

Both were already unwired before this change and remain so. They are in the reachability manifest with reasons.

---

## 6. The reachability census

`scripts/check-capability-reachability.mjs` walks the **module graph from the deployed entry points** (derived from the Dockerfile CMD lines, the compose `command:` lines and `package.json scripts.start` — not hard-coded) and reports whether each capability's call symbol is actually **invoked**.

Its rules are deliberately conservative:

- a symbol mentioned only in a **comment** or a **string** is not a call;
- a **re-export** is not a call;
- a module being **loaded** is not a module's code being **run** — a capability is reachable only if the symbol is called from a module the deployment loads;
- where the target of a call is ambiguous, the candidate module is credited, which can only make a capability look **more** reachable, never less.

A capability that is neither reachable nor documented **fails the check** (exit 2). A capability that is reachable but still carries an `unwired_reason` is reported as `reachable-stale-waiver` and **also fails** — the waiver is the thing that goes stale.

The manifest is `config/capability-reachability.json`. Adding a shipped capability to it in the same change that ships the capability is what keeps the census honest.

Measured after this change:

```
deployed entry points: 4
  src/coordinator/http-server.js  (Dockerfile.coordinator CMD)
  src/gateway/server.js           (Dockerfile.gateway CMD)
  src/trainer/index.js            (docker-compose.coordinator.yml command)
  src/api/index.js                (package.json scripts.start)
reachable modules:      112

  ✓ tool-observation-proxy — reachable
      1 live call site(s)
  · effect-verification — unwired-documented
  · mcp-adapter-observe — unwired-documented
  · sandbox-decision-emitter — unwired-documented
```

The census is a **guard**, and a guard that cannot fail is worse than no guard. Its tests use synthetic fixtures to prove that each rule fires where it must and does not fire where it must not, and it carries a **non-vacuity control**: the MCP adapter is a capability that is *still* genuinely unwired, and the census must keep reporting it as unwired. A census that reported everything reachable would fail that control.

---

## 7. Verification

**`test/unit/coordinator/tool-observation-wiring.test.js`** — 10 tests, against the **real** deployed entry point (the coordinator is started on a random port and hit with real `fetch` calls; the evidence under test is the record the production code actually wrote, captured by wrapping the real `ToolAuditLogger`'s `logToolObservation` — not a mock's echo of it):

1. The deployed coordinator constructs the proxy **at startup** (not lazily on first use).
2. The proxy is built with the **real** components, not the placeholders.
3. An announced tool call produces **exactly one** observation, carrying the catalogue name (`exec` → `exec:run`), the agent id, and a `callSource` of `announced:<carrier>`.
4. The `[intercepted <tool>]` problem prefix is also recognised.
5. A request with **no** announcement produces **no** observation — the observation is driven by the announcement, not by traffic.
6. An **unknown** (shadow) tool is observed but the coordinate response is still **200** — the host remains the gate.
7. An observation that **throws** still returns **200**.
8. The census reports the proxy as reachable.
9. The census is **not vacuous** — it still reports the MCP adapter as unwired.
10. The coordinator **ignores a deny verdict** — the observation is never a gate (see the false-green note below).

**`test/unit/policies/tool-observation-reachability-defects.test.js`** — 13 tests, pinning the two defects in §10. Each was verified to FAIL against the pre-fix code by reverting the fix in the working tree and re-running:

- the factory forwards `enableAST10Annotation` / `enableATLASAnnotation` / `enableAST06Annotation` / `enableAST08Annotation` to the constructor, and still leaves them OFF when they are not asked for;
- the factory forwards an **unknown** option without breaking the proxy — the class-level fix must not trade one silent failure for a crash;
- the composed sink implements `logDecision`, writes the chain record through the decision logger, swallows a failing chain write, and degrades to "no evidence" when the decision logger is absent;
- the MEASUREMENT that justifies the composition: `ToolAuditLogger` has **no** `logDecision`. If a future change gives it one, this test fails and the composition can be simplified — the correct outcome, not a regression;
- the runtime observer gives the proxy a sink that can write a chain record;
- `envFlag` enables only on the literal string `true`.

**`test/unit/coordinator/tool-observation-wiring.test.js`** — 10 tests. The tenth is a control that the earlier nine did not provide, and its absence was itself a false green:

> The test "an unknown (shadow) tool is OBSERVED but still ALLOWED" passes for the **wrong reason** if the proxy's verdict is unconditionally `true`: a coordinator that consulted that verdict would still answer 200. Measured — with the coordinator reading `outcome.allowed` and returning 403, that test still passed. The tenth test forces the verdict to be `false` and asserts the coordinator still answers 200, so a coordinator that enforces the observation goes red.

**`test/unit/policies/runtime-tool-observer.test.js`** — 20 tests: the proxy records an observation for a known tool and allows it; it **never executes** the tool; an unknown tool is allowed and reported as a shadow candidate; an anomalous tool is allowed and the anomaly recorded; a throwing audit logger and a throwing shadow detector do not break it; a missing `toolId` is rejected as a caller error; a `toolObservation` event is emitted; the runtime observer constructs **one** proxy and reuses it; it builds the proxy with the real catalogue; `observeAnnouncedToolCall` never throws even when the proxy cannot be built; the name mapping maps host names onto catalogue names, leaves a catalogue name alone, and **does not invent** a name for an unknown tool; the announcement parser prefers the structured field, falls back to the problem prefix, returns null for a plain prompt, carries the sanitised parameters, and survives a malformed params blob.

**`test/unit/policies/shadow-detector-alert-bounding.test.js`** — 5 tests: the shadow alert is raised on the TRANSITION, not on every call; the count still increments on every call; a second agent gets its own alert, so one noisy agent cannot silence another; the alert is not re-raised after the state is explicitly cleared; and clearing one alert does not re-raise it, so the alert map stays bounded. The bound matters because the shadow path was unreachable until this change, so the map never grew — the moment it is wired, an agent calling an unregistered tool 10,000 times would otherwise create 10,000 alert objects in a Map that is only ever pruned by an explicit DELETE.

**`test/unit/scripts/capability-reachability.test.js`** — 18 tests: the proxy is reachable with real evidence; the MCP adapter is **still** unwired with **zero** evidence (the non-vacuity control); every capability is reachable or documented; a silently unwired capability **fails**; the same capability, once documented, **passes**; a capability called from a deployed entry point is reachable; a capability called only from a function nothing calls is not; a symbol in a comment, in a string, or a re-export is not a call; a real call and a `new Foo()` are detected; the module graph follows requires and imports but not a specifier inside a comment; the entry points are derived from the deployment; a missing, malformed or symbol-less manifest **exits 2**.

The census script itself exits **0** on the current tree, and exits **2** when a capability is silently unwired.

---

## 8. Consequences

### 8.1 Positive

- The observation evidence is **actually produced**. The AST10/ATLAS annotation hooks, the shadow-tool detection path and the tool-observation audit log all have a live path for the first time.
- The capability register's "the proxy has no runtime caller" is no longer true, and the census **proves** it rather than asserting it.
- The reachability census and its manifest make the **same defect class** visible for every shipped capability — not just this one. Three other capabilities are now explicitly recorded as deliberately unwired, with owners and references.

### 8.2 Negative

- The coordinator now writes a `TOOL_OBSERVATION` record per announced tool call. That is the point, but it is new write volume on the coordinator's audit mount.
- The shadow detector's alert map would grow without bound if an agent called an unregistered tool repeatedly: the path was unreachable, so the map never grew, and the moment it is wired an agent calling an unregistered tool 10,000 times would create 10,000 alert objects in a Map that is only ever pruned by an explicit DELETE. The alert is now raised **on the transition** (once per agent, not once per call), which is the same evidence with a bounded footprint.
- The host→catalogue name mapping is a **maintenance surface**: a new host tool name that is not mapped shows up as a shadow candidate. That is the correct, visible failure — but it will look like a shadow detector false positive until the mapping is extended.

### 8.3 Risks

| Risk | Mitigation |
|---|---|
| The observation is read as a gate | `observeToolCall` returns `allowed: true` unconditionally and the wiring does not read the verdict; the contract is stated in ADR-040's terms and asserted by test 6 above |
| The audit write fails in the container | The default log dir now derives from `AUDIT_DIR` (the writable shared volume), and the old hard-coded `/aware/logs/audit` is gone |
| A constructed-but-unused proxy | Test 3 asserts **exactly one observation per announcement**, so a proxy that is constructed but not called fails the suite. **The census does NOT catch this** — see §12 |
| The census itself is vacuous | Synthetic fixtures per rule, plus the MCP-adapter non-vacuity control |
| The name mapping hides an unknown tool | The mapping resolves an unmapped name to **itself**; it never invents a catalogue entry |

---

## 9. What this record does NOT do

- It does not make AWARE a **gate** on any tool call.
- It does not wire `observeAndForward` / `wrapExecutor`, and it does not create an executor.
- It does not produce an effect-verification **finding** — that needs a host that supplies before/after state (`t_10b88799`).
- It does not wire the credential classifier, which needs tool output.
- It does not change the ADR-051 MCP adapter's status, and it does not change the sandbox-decision emitter's status.

---

## 10. TWO MORE DEFECTS FOUND WHILE WIRING IT

Wiring the proxy surfaced two further instances of the same defect class —
code that is structurally correct and produces nothing — each hidden by a
guard that fails **quietly**. Both were found by reading the code the
wiring actually reaches, not by reading a document about it.

### 10.1 The factory dropped the annotation toggles

`createToolObservationProxy` destructured a hand-picked list of options and
passed only those to the constructor:

```js
const { toolRegistry, shadowDetector, auditLogger, toolExecutor,
        enableCredentialClassification } = config;
```

Every option it did not name was **dropped** — including
`enableAST10Annotation`, `enableATLASAnnotation`, `enableAST06Annotation`
and `enableAST08Annotation`.

So even with the proxy now constructed at startup, the AST10 and ATLAS
annotation hooks were **unreachable regardless of the flag**. That is the
exact shape ADR-080 §3.2 records for this path, one level deeper: the
flag was not ignored, it was never delivered.

**The fix is class-level, not local.** The factory now spreads the whole
config through and substitutes the placeholder defaults only for the three
components the proxy cannot run without. Any option the constructor
understands reaches it; any option it does not understand is ignored by the
constructor rather than swallowed at the factory. A hand-picked list is a
place where a new option silently dies.

**The toggles are now readable by an operator.** `AWARE_AST10_ANNOTATION_ENABLED`
and `AWARE_ATLAS_ANNOTATION_ENABLED`, both defaulting OFF, and only the
literal string `true` enables one — the staged-rollout posture ADR-048
§7.2/§7.3 requires.

### 10.2 The audit sink could not write a chain record

The proxy calls **three** methods on one audit-logger object:
`logToolObservation` and `logToolExecution` (the tool log), and
`logDecision` (the hash-chained evidence).

`ToolAuditLogger` implements only the **first two**. It has no
`logDecision`. So a proxy built with the tool logger as its sink could
never write a chain record — and the call sites are guarded by

```js
if (this.auditLogger && typeof this.auditLogger.logDecision === 'function')
```

which is **false**, so the branch never ran. The effect verification's
evidence and the AST10 / ATLAS annotations were silently dropped, and the
guard made the drop look like correct, defensive code.

**The fix** is a composed sink (`createAuditSink`): the tool logger for
the tool log, the decision logger for the chain. Every sink call is
individually fail-open, so an unwritable audit volume degrades to "no
evidence" and never to a failed call.

### 10.3 What this says about the census

The reachability census (§6) answers "is this capability's symbol CALLED
from a deployed entry point". It does not answer "does the call actually
DO anything", and it cannot: both defects above are inside a symbol the
census already reports as reachable. The census's evidence for
`tool-observation-proxy` was true and still the capability was inert.

A census that proves *reachability* must not be read as proof of
*effectiveness*. This record makes that distinction explicit so the next
reader does not over-read the census.

§11 records the sharp form of that limit: the census does not even
distinguish "constructed" from "called".

---

## 11. The census does NOT prove the proxy is CALLED — a measured limit

The §8.3 risk table originally claimed that a proxy "constructed but not
called" fails **both** the census and the observation test. The census half
of that claim is **false**, and it was false in this change's own tree.

**Measured.** The census's evidence loop uses OR-semantics over a
capability's `symbols`. `tool-observation-proxy` names two:
`createToolObservationProxy` (the CONSTRUCTION) and `observeToolCall` (the
CALL). OR means either one suffices, so with the coordinator's call to
`observeAnnouncedToolCall` replaced by a no-op — the proxy still
constructed, the announcement still parsed, the observation simply never
produced — the census **still reported the proxy as reachable**, with its
"1 live call site(s)" line unchanged.

**Why.** The census answers "is this symbol invoked from a module the
deployment loads", and the construction IS invoked from a live module. It
does not answer "is the capability's *producing* symbol invoked", and the
manifest gives it no way to ask that question: `symbols` is a flat list
with no notion of which entries are required.

**Why it was not fixed here.** Two attempts were made and both are out of
scope for this card:

1. Add a `required_symbols` field to the manifest and give the census
   AND-over-it semantics. Measured: with `required_symbols:
   ["observeToolCall"]`, the census correctly reported the proxy as
   unwired under the ablation — **but it also reported the proxy as
   unwired on the CLEAN tree**. The census's cross-module liveness does
   not reach `observeAnnouncedToolCall`: the module's live functions are
   `getDecisionLogger` and `getRuntimeToolObserver`, and the coordinator's
   call site is inside `handleCoordinate`, whose liveness the census does
   not establish. Making the census follow that call is a change to the
   census's own liveness model.

2. Union the cross-module live-function calls into the evidence loop.
   Measured: this did not change the outcome, because
   `observeAnnouncedToolCall` is not in the cross-module live set at all —
   the same liveness gap, one level up.

**What this means for a reader.** The census is a guard against
**"never constructed"**, which is the defect this card was filed for. It
is **not** a guard against **"constructed but never called"**. The guard
against the latter is the observation test — test 3, "an announced tool
call produces a tool observation", which asserts exactly one observation
per announcement and was measured to fail (3 failures) when the call was
removed.

The honest statement of the coverage is therefore:

| defect | caught by |
|---|---|
| the proxy is never constructed | the census (and the startup test) |
| the proxy is constructed but never CALLED | the observation test only — **not** the census |
| the proxy is called but the observation is dropped | the observation test |
| the factory drops the annotation toggles | `tool-observation-reachability-defects.test.js` |
| the sink cannot write a chain record | `tool-observation-reachability-defects.test.js` |

Closing the census's "constructed but never called" gap is a real follow-up
and it belongs to whoever owns the census (`config/capability-reachability.json`
names `architect` as the owner of every entry). It is **not** silently
folded into this change: a census that reports a capability as unreachable
when it is reachable is a false NEGATIVE, and shipping that as part of a
"wiring" change would trade one wrong report for another.

---

## 12. Provenance

The finding that started this was Critic's, reviewing PR #38. The measurement that the announcement reaches the coordinator and is dropped is in §2.1. The `intercepted_tool` field's absence from `src/` was verified across the whole tree, not sampled.

No part of the plugin's redaction is reimplemented here: the host's `sanitizeForContext` is what makes it safe for AWARE to record parameters, and the audit logger sanitises again on write.
