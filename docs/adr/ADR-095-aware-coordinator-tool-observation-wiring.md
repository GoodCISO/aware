# ADR-095 — The coordinator observes announced tool calls at startup, and the observation is advisory

**Status:** Proposed (2026-12-10)
**Author:** Forge (coder)
**Reviewers:** (pending)
**Task:** `t_d5ca01a0`
**Origin:** Critic's finding while reviewing PR #38 (the effect verification)
**Related:** ADR-040 (fail-open observer posture) · ADR-043 (AST10 annotation) · ADR-047 (ATLAS annotation) · ADR-080 §3.1 (the same defect class, measured for the MCP adapter) · ADR-084 (effect verification) · ADR-094 (the placement decision this implements)

---

## 1. The finding

`createToolObservationProxy` had **no runtime caller**. Every hit outside
`docs/` and `test/` was the definition itself or the re-export in
`src/policies/index.js`. The two deployed entry points — `src/gateway/server.js`
(`Dockerfile.gateway:107`) and `src/coordinator/http-server.js`
(`Dockerfile.coordinator:200`) — contained **zero** references to the proxy.

The code was structurally correct and unreachable. That made the AST10 and
ATLAS annotation hooks (ADR-043, ADR-047), the shadow-tool detection path,
the ADR-084 effect verification and the credential classifier (APTS-MR-019)
all implemented and never exercised.

ADR-084 §4.2 closed a **different** half of this gap on 2026-12-08 (card
`t_b1914e16`, merged as PR #59): it gave the proxy a runtime caller in the
**ACS intervention surface** (`src/api/routes/acs.js`). That surface is the
right one for a host that integrates over ACS. It is **not** a surface the
deployed coordinator stack serves.

This ADR closes the other half: the surface the **existing OpenClaw plugin
already POSTs to today**.

## 2. The measurement that decided the placement

AWARE already received the tool's identity on the wire and **dropped it**.

The OpenClaw plugin (`~/src/aware-plugin/src/hook.js:170-181`) intercepts
every tool call an agent makes and POSTs it to the coordinator's `/coordinate`
endpoint. It sends the tool's name in two places:

- `context.intercepted_tool` — the structured field;
- `problem` — the prefix `[intercepted <tool>] ...`.

`intercepted_tool` appeared **nowhere** in AWARE's `src/`. The coordinator
received the tool's identity and discarded it.

So the fix was not to wire a proxy into nothing. AWARE has **no tool
executor**: the `ToolCatalog` describes tools and the policy engine evaluates
calls to them, but nothing in `src/` performs one — no `executeTool`, no tool
registry dispatch, no route that takes a tool call and performs it. The
coordinator's `/coordinate` is a **reasoning** surface, not a tool-execution
surface. What it *is* is the surface that receives the host's tool
announcement, and where the announcement was being thrown away.

## 3. The decision

**The coordinator observes announced tool calls.** The proxy is constructed
**once, at startup**, in `src/coordinator/http-server.js`, and every
announced tool call on `/coordinate` is routed through it.

### 3.1 Construction happens at startup, not lazily

The card is explicit: *"Construct the proxy ONCE, at startup, not per request.
It holds shadow-detection state and an audit logger."*

A lazy construction — on the first announced tool call — would leave the
capability **"reachable but never constructed"** on any coordinator that
never sees an announcement, which is precisely the defect this ADR exists to
close. The construction is fail-open: if a component cannot be built the
coordinator still boots, because an observation path that cannot be
constructed must not take the service down with it. The failure is logged
loudly, because a silently-absent observer is the same defect wearing a
different hat.

### 3.2 The observation is ADVISORY, not a gate

ADR-040 requires the observer to fail OPEN. Three properties hold, and each
is pinned by a test:

- `observeToolCall` returns `allowed: true` **unconditionally**;
- the coordinator **does not read a verdict at all** — the observation's
  result is discarded;
- every failure inside the observation is swallowed, and the coordinate
  response is unaffected.

The host that announced the call remains the enforcement authority. Turning
this into a gate would be a design change and would need its own ADR.

### 3.3 The gateway cannot take it — and why

The gateway is a thin BFF whose `/coordinate` handling is a byte-for-byte
passthrough, and it mounts the shared audit volume **read-only**:

```
aware-2-gateway     -> aware-2-audit-data -> /data/audit rw=false
aware-2-coordinator -> aware-2-audit-data -> /data/audit rw=true
```

The read-only gateway mount is a deliberate containment control, not an
oversight. A gateway observer could not write the observation evidence: it
would be a second observer writing to a volume it cannot write. The
coordinator mounts the volume read-write, is the service the host actually
talks to, and sees exactly the same announcements the gateway would forward.
Observing at the coordinator observes the same set.

This matches ADR-094, which places the ACS intervention surface in the
coordinator for the same reason.

### 3.4 Two carriers, and a name mapping

The announcement arrives in two shapes. The structured field
(`context.intercepted_tool`) is preferred; the `[intercepted <tool>]` prefix
on `problem` is the fallback, because a host that sends only the prefix is
still telling AWARE the tool's name.

The host's tool name is then mapped onto AWARE's catalogue names
(`exec` → `exec:run`, `read` → `file:read`, …). Without that mapping every
announced call lands on the *"tool is not in the registry"* branch and every
call looks like a shadow candidate. That is not a shadow detector; it is a
spelling mismatch wearing one. The mapping is a **mapping, not an
allowlist**: an unmapped name resolves to itself, which the catalogue lookup
then misses — correctly reporting an unknown tool as unknown.

## 4. Two more defects of the same class, fixed class-level

Wiring the proxy surfaced two more instances of the defect class this card
exists to close: code that is structurally correct and produces nothing, each
hidden by a guard that fails **quietly**.

### 4.1 The factory dropped the annotation toggles

`createToolObservationProxy` destructured a hand-picked list of options and
passed only those to the constructor, dropping `enableAST10Annotation`,
`enableATLASAnnotation`, `enableAST06Annotation` and `enableAST08Annotation`.

**Measured:** the factory returned a proxy with the toggles `false` when the
caller asked for `true`. The annotation branch was unreachable
**regardless of the flag** — the exact shape ADR-080 §3.2 records for this
path. The flag was not ignored; it was **never delivered**.

Fixed by forwarding the whole config. A hand-picked list is a place where a
new option silently dies: `enableCredentialClassification` had already been
added to that list, for the same reason, one defect at a time.

### 4.2 The shadow detector raised an alert on every call

`ShadowDetector.recordUnregisteredCall` created a **new** alert object on
**every** call once the threshold was reached. The path was unreachable, so
the map never grew and the defect was invisible.

The moment the proxy is wired into a runtime path, an agent that calls an
unregistered tool 10,000 times creates 10,000 alert objects in an in-memory
`Map` that is only ever pruned by an explicit `DELETE` — an unbounded,
operator-invisible leak on a hot path.

One alert per agent, raised on the **transition** into the confirmed state,
is the same evidence with a bounded footprint. The alert id also stops
embedding `Date.now()`, so the same transition can never produce two alerts
under two ids.

### 4.3 The announcement parser was a ReDoS (found by CodeQL on this PR)

`parseToolAnnouncement` matched the `[intercepted <tool>]` prefix with
`/^\[intercepted\s+([^\]]+)\]/i`. CodeQL flagged it as a **polynomial
regular expression** (`js/redos`): `\s+` and `[^\]]+` both match whitespace,
so a problem that starts `[intercepted ` and then carries a long run of
spaces is matched ambiguously and backtracks quadratically.

**Measured, on the shape the alert names** — the prefix, a long run of
spaces, and **no closing bracket**:

| whitespace | old regex | hand-written scan |
|---|---|---|
| 1,000 | 2.06 ms | 0.18 ms |
| 5,000 | 43.13 ms | 0.27 ms |
| 20,000 | 1,062.63 ms | 0.18 ms |
| 50,000 | 5,902.41 ms | 0.19 ms |

The problem text is **uncontrolled** — it arrives on the wire from a host —
and this parser sits on the request path of a service that must stay up.
Before this wiring, the parser did not exist; wiring it put a quadratic
parse in front of uncontrolled input.

The prefix is now parsed by a single forward scan with no backtracking and
no regex at all. The parser's behaviour is unchanged: it was checked
against the old regex over a 300,000-case randomised corpus
(prefix-biased, plus random strings over the bracket/whitespace/letter
alphabet) — **0 mismatches** — and the corpus's expectations are pinned in
the test file as a hand-written table, because reproducing the old regex
in the test would re-introduce the very pattern CodeQL flagged.

The control for this one is non-vacuous: restoring the regex-based parser
makes the timing test fail (measured: 5,229 ms against a 1,000 ms bound).

## 5. Non-vacuity
Every control below was measured by **mutating the source and re-running
the suite**, not asserted. A control that passes under the mutation it is
meant to catch is not a control.

| mutation | failures |
|---|---|
| the announcement call removed | 3 |
| the startup construction removed | 1 |
| the factory's toggles dropped | 1 |
| the per-call alert restored | 3 |
| the coordinator reads the verdict | 1 |
| the regex-based prefix parser restored (§4.3) | 1 |

**One control was caught being vacuous and was rewritten.** The
shadow-detector test originally asserted `detector.alerts.size === 1` after
50 calls. Under the "alert on every call" mutation it **still passed** —
because the pre-fix alert id embedded `Date.now()`, so 50 calls inside one
millisecond produced one map entry. The map size was a function of
wall-clock timing, not of the defect. The control now asserts the number of
`shadowAlert` **events emitted** (50 under the defect, 1 under the fix) and
adds a case with **distinct timestamps** per call, which is the case where
the map would grow.

## 6. What is NOT wired, and why

- **`observeAndForward` / `wrapExecutor`** — AWARE has no host: no deployed
  path executes a tool. Wiring these into a service that executes nothing
  would fabricate calls that never happened.
- **The effect-verification _finding_** — that needs a host supplying
  before/after state (`observeState`). The observation **evidence** is now
  produced; the finding still awaits that host.
- **The credential classifier** — it runs on tool **output**, which AWARE
  never received. The plugin sends the announcement, not the result.

## 7. Alternatives considered

### 7.1 Mount the ACS route in the gateway

Rejected — it is ADR-094's question and ADR-094 answered it: the gateway is
a byte-for-byte passthrough with a read-only audit mount, so making it
policy-aware changes what the gateway *is*, not just how it is packaged.

### 7.2 Build a tool-executor surface

Rejected as scope-creep, and it would change AWARE's role. The coordinator's
job is to advise on a call the host is about to make; giving it an executor
is a design change with its own ADR.

### 7.3 Keep only the plugin-side announcement

Rejected — it moves the observation out of the system that owns the audit
chain, so the evidence would not land in AWARE's hash-chained record.

## 8. Failure modes

| failure | behaviour |
|---|---|
| the runtime cannot be constructed | logged loudly; the coordinator still boots; the observation is absent |
| the announcement is malformed | parsed to `null`; no proxy, no chain write, no I/O |
| the observation throws | swallowed; the coordinate response is unaffected (fail-open, ADR-040) |
| the audit volume is unwritable | the sink call is swallowed; the observation is degraded, not fatal |
| the host sends a tool AWARE does not know | it is reported as unknown — a mapping is not an allowlist |

## 9. Note on numbering

ADR-095 was taken after surveying every ref in the repository for a
document claiming ADR-088 through ADR-094 (`ADR-094` lives on
`feat/acs-observation-lands-in-coordinator-t_22e8b438`, not on `main`). No
document claimed ADR-095.
