# ADR-096 — The capability-reachability census is one liveness model, and it is calibrated before it is trusted

**Status:** Proposed (2026-12-11)
**Author:** Archimedes (architect)
**Reviewers:** (pending)
**Task:** `t_1f58ecad`
**Origin:** While landing the tool-observation wiring (t_d5ca01a0), the census that was supposed to police it proved defective: on the tree where the coordinator constructs the proxy at startup it reported `tool-observation-proxy` as `unwired-silent`.
**Related:** ADR-080 §3.1/§3.2 (the same defect class, measured for the MCP adapter and the decision-chain metric) · ADR-084 (effect verification) · ADR-094 (proxy placement) · ADR-095 (the coordinator wiring this instrument measures)

---

## 1. The finding

The census had three defects in its liveness model, each of which makes
genuinely wired code report as `unwired-silent` — a false NEGATIVE in the
instrument whose whole job is to catch "written, exported, tested, and
never reached".

1. **A default-parameter object literal was taken for the body.**
   `addFunction` found the body with `masked.indexOf('{', headerStart)`.
   For `function getToolObservationRuntime(config = {}) {` the first `{`
   is the default value's. `matchBrace` balanced to the default's `}`,
   the function was recorded with an EMPTY body (`bodyStart === bodyEnd`,
   both 18462 on the measured tree), and every call inside it was
   attributed to the top-level region. **Fix:** walk the parameter list
   to its matching `)` and take the next `{`.

2. **`new Foo()` did not make Foo's constructor live.** `callsIn` records
   `new Foo(` as a call to `Foo`, but `Foo` is a class, not a function
   name in the definer map, so the edge was dropped. On the wiring tree
   the proxy is built in `ToolObservationRuntime`'s constructor, reached
   only by construction. **Fix:** a class is recorded as a body named by
   the class name whose span is the constructor method's body (or the
   class body's own calls when there is no explicit constructor), and a
   construction is a liveness edge to it — to the constructor, not to
   every method.

3. **Two liveness models disagreed.** `computeLiveModules` propagated
   liveness across module boundaries, but `runCensus` then scored each
   symbol with `runtimeCalls(analysis)`, a weaker per-module
   recomputation. Measured: `computeLiveModules` marked
   `src/policies/tool-observation-runtime.js` live while `liveFunctions`
   on that module returned only `['getToolLogger','getChainLogger']`, so
   `createToolObservationProxy` never appeared in the module's runtime
   calls. **Fix:** one worklist over (module, body-name) pairs is the
   only liveness model; `runCensus` scores against the live sets it
   returns.

On the t_d5ca01a0 tree (coordinator constructs the runtime at startup
and observes every announced tool call), the verdicts are:

| engine | `tool-observation-proxy` (this tree) | attribution |
|---|---|---|
| all three defects present | `unwired-silent` | — |
| bug 3 reverted only | `unwired-silent` | verdict flips |
| bug 2 scoring reverted only | `reachable` on this tree (1 call site) | flips on a constructor-only fixture |
| bug 1 reverted only | `reachable` | calls leak to top level |

The asymmetry matters, and it is why each fix carries its own test
rather than one verdict test. **Bug 1's harm is attribution, not
verdict**: with the defect present the factory's body is recorded empty
and its calls fall into the top-level region, where the scorer credits
them anyway — which is how the effect-verification capability was
reported reachable on the PR #60 tree while the function containing
that call was itself never called. The verdict looked right; the
evidence was wrong. Bugs 2 and 3 are verdict defects: each, reverted
alone, turns a genuinely wired capability `unwired-silent` on a fixture
where it is the only path.

The superseded PR #60 lineage (whose tree the census was written
against) reported `reachable` before and `reachable` after — **right for
the wrong reason**, per the table above. After the repair both trees
agree: `reachable`, with evidence in the file that holds the call.

## 2. The decision

1. **One liveness model.** The cross-module worklist is the authority
   for which bodies are live; the census scores against its sets.
   `runtimeCalls(analysis, liveNames)` takes the walk's live set; the
   no-argument form (seeded from the module's own top-level calls) is
   retained for the single-module unit tests only.
2. **Constructors are bodies.** `new Foo()` is an edge to Foo's
   constructor. Classes are recorded by `analyzeModule` as `classes`
   (name → constructor body) alongside `functions`; the definer map
   consults both.
3. **Parameter lists are walked, not string-matched.** A body brace is
   found by paren-matching the parameter list. The same discipline
   applies to method shorthand and arrow functions, whose defaults may
   contain parens.
4. **The instrument is calibrated before it is trusted.** A
   non-vacuity control feeds the census one known-wired capability
   (entry top-level → memoising factory → `new Runtime()` → builds the
   capability) and one known-unwired capability (called only from a
   function nothing calls). They MUST report `reachable` and
   `unwired-silent` respectively. The MCP adapter — genuinely unwired
   by design (ADR-051) — is the tree's standing specimen of the same
   control and must keep reporting `unwired-documented`.
5. **The census ships with its tests.** `test/unit/scripts/capability-reachability.test.js`
   carries the calibration pair, one regression test per bug, and the
   fail-closed manifest tests. A change to the engine that cannot turn
   a test red is not a change that was tested.

## 3. What the census now says about its own tree

- `tool-observation-proxy` — **reachable** (evidence in
  `announced-tool-observation.js` and `tool-observation-runtime.js`).
- `effect-verification` — **unwired-documented**. The verifier is
  invoked from `ToolObservationProxy._verifyEffect`; nothing live
  calls `_verifyEffect` (its callers, `observeAndForward` and
  `observeToolCompletion` on the proxy, are the unsupplied host seam).
  The manifest's earlier wording claimed the code path WAS live; the
  fixed census disagrees, and the warrant has been corrected to say so.
- `mcp-adapter-observe` — **unwired-documented**, unchanged.
- `sandbox-decision-emitter` — **unwired-documented**, unchanged.

## 4. Consequences and known limits

- The census is **static** and name-based. A capability reached only
  through a computed/dynamic dispatch (a table of functions invoked by
  computed name, `eval`, prototype mutation) will report unwired. That
  is the conservative direction the checker already documents: it never
  reports reachable purely because a file is loaded.
- The census does not boot the services. A capability constructed
  lazily inside a request path that no request reaches still reports
  reachable if the path is statically live. That limitation is stated
  in the checker's header and is unchanged by this change.
- Two wiring lineages exist for the tool-observation proxy: the merged
  ACS surface (ADR-084 §4.2) and the coordinator announcement surface
  (ADR-095). The census reads whichever tree it runs against; it does
  not merge them.

## 5. Rollout

This change lands as its own PR, separate from the wiring it measures:
an instrument and the thing it measures must not change in one commit,
or a green-but-blind census gets mistaken for a passing check. The
branch is based on the coordinator-wiring tip (PR #76), so the
manifest's claim about `tool-observation-proxy` is true of the tree it
ships with; it lands after that wiring lands.

## 6. Failure modes

- **What breaks first:** a new function shape the four detection
  passes do not recognise (an anonymous default export, a computed
  member call). Their calls then leak to top level and can produce a
  false reachable. Mitigation: the non-vacuity pair includes the
  shapes this repo actually uses; a shape outside them is a new
  detection-pass test, not a silent gap.
- **How we detect it:** the calibration pair. If the wired specimen
  ever reports unwired, the engine has regressed.
- **How we recover:** revert the detection change; the manifest and
  every other gate are untouched by the engine.
