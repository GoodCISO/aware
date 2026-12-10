# ADR-080 — `decisionChainDepth` is a read-time derived metric over the audit chain, not an emitted `MetricType`

**Status:** Accepted (design) · **Date:** 2026-11-12
**Author:** Archimedes (architect)
**Reviewers:** reviewer (sign-off card `t_8ca293fd` — Critic review of ADR-080 + the renumber sweep)
**Task:** `t_49fe6a7e` (design card; filed by scribe from the RLT spike verdict `t_47925aa7`)
**Sibling card:** `t_7101e614` (RLT defer-watch registration) — a watchlist, independent of this record
**Addendum:** §10 (option (d) specification) — card `t_9f3e7881`, 2026-12-10
**Renumbered from:** ADR-079 — the original number was taken by `ADR-079-aware-disclosure-record-generator.md` (Forge, coder, 2026-11-11), which exists only on the **local `main` lineage** (introduced in `a85b0c0b`); `origin/main` carries no ADR-079 at all. Number never reused; the record keeps its content and gains the next free number. On the reconciled lineage both records are present, and the pair is legal: `ADR-079` and `ADR-080` are each unique, so the filename-uniqueness rule in `scripts/pre-commit-check.sh` passes (verified: the gate exits 0 on the reconciled tree, and exits 1 when a second file claims `079`). On `origin/main` the number 079 was in fact free, so the gate's filename-uniqueness rule would not itself have refused the original filename there — the collision exists on the local-main lineage, and reconciling the two lineages brings it into existence.
**Related:** `src/audit/decision-logger.js` (chain reader/writer) · `src/monitoring/metrics-collector.js` (metric-type enum) · `src/monitoring/baseline-service.js` (baseline gate) · `src/monitoring/anomaly-detector.js` (consumer) · `src/compliance/atlas-mapper.js`, `src/compliance/ast10-mapper.js`, `src/compliance/llm09-mapper.js`, `src/compliance/mcp-top10-classifier.js` (the four compliance mappers — the only non-null-parent producers that are *instantiated* in a deployed image) plus `src/coordinator/adapters/mcp.js:410` (producer-capable, not instantiated — see §3.1) · `src/policies/tool-observation-proxy.js` (the annotation gate)
**Predecessor:** none — this is the first decision on audit-chain depth as an analytics quantity
**Verified against:** AWARE `origin/main` @ `a78bd3d8` (measurement base). Re-verified on the reconciled lineage — see §9.1. §10 re-verifies against the deployed stack as of 2026-12-10.

---

## 1. Context

The card asks for one new metric:

> **`decisionChainDepth`** — the number of ancestor hops from a decision record to its chain root, measured along `parentDecisionId`.

The card's own premise (§2, reason 2) claimed *there is no chain to measure depth along*, citing `src/coordinator/http-server.js:945`. That premise was corrected on 2026-11-12 (09:11 card comment): the citation is real, the inference was not — the chain exists in the audit log, `src/audit/decision-logger.js:496` walks it root-first, and several producers set a non-null `parentDecisionId`.

**This record corrects that correction.** The correction established that a *producer exists in source*. It did not establish that the *population exists in production*. Measured live on 2026-11-12, the population does not exist.

## 2. Measurement — the population is EMPTY, not bimodal

Measured inside the running coordinator container (`aware-2-coordinator`), against the live chain file:

| Quantity | Value |
|---|---|
| Chain file | `/data/audit/decision-chain.jsonl` (volume `aware-2-audit-data`) |
| Size / records | 184,918,147 B · **321,587** parseable records |
| File mtime | 2026-11-12T08:30Z |
| Measured at | 2026-11-12T08:30Z — the file is **live and growing**, so the record count identifies one snapshot, not a standing fact; re-measure before quoting it |
| Records with `parentDecisionId != null` | **0** |
| Records with a dangling parent | 0 (vacuous — no record has a parent) |
| Depth histogram | `{0: 321,587}` — every record is a root |
| `action.type` distribution | `coordinate` 321,586 · `probe` 1 |

The 09:11 comment predicted a **bimodal** population (0 for coordinator-sourced decisions, >0 for atlas/mcp-sourced ones). The measurement shows a **degenerate** population: the >0 arm does not exist at all. 0.00 % of 321,587 live records are chained.

**RE-MEASURED 2026-12-10 (§10.0).** The chain is still live and still degenerate. See §10.0 for the current numbers and the two population changes that happened since the 2026-11-12 measurement.

## 3. Why the population is empty — three deployment facts, each measured

**3.1 The chained producers are deployed on a read-only audit mount — and the one producer-capable site inside the coordinator is unreachable.**

The sites that set a non-null `parentDecisionId` are the four compliance mappers (`atlas-mapper.js:728`, `ast10-mapper.js:651`, `llm09-mapper.js:130/163/266/326/379`, `mcp-top10-classifier.js:558`) plus one site in the coordinator itself (`src/coordinator/adapters/mcp.js:410`, see below). The compliance modules exist only in the **gateway** image (`aware-2-gateway`), which mounts the audit volume **`rw=false`**:

```
aware-2-gateway     -> aware-2-audit-data -> /data/audit rw=false
aware-2-coordinator -> aware-2-audit-data -> /data/audit rw=true
```

The **coordinator** — the only service with a writable audit mount, and the writer of all 321,587 records — has **no compliance or monitoring modules at all**: `/app/src` contains `audit, budget, config, coordinator, db, policies, trainer`. So the service that *can* write the chain cannot produce a chained record, and the service that *can* produce a chained record cannot write the chain. The read-only gateway mount is a deliberate containment control (`docker-compose.coordinator.yml:156-160`: *"a compromised gateway can't tamper with the chain"*), not an oversight.

**The one exception, and why it does not chain.** `src/coordinator/adapters/mcp.js:410` sets `parentDecisionId: this.parentDecisionId` and its record is written by the coordinator itself (the adapter resolves `../../audit/decision-logger` at `mcp.js:303`), so this site is inside the writable image. It produces no chained record for two independent reasons, both verified on `origin/main` @ `a78bd3d8`:

1. **No parent is ever supplied.** The adapter's constructor defaults the field to `null` (`mcp.js:285`, `opts.parentDecisionId || null`). The only construction site in `src/` is `src/coordinator/index.js:372`, `new mod.MCPAdapter()`, which passes no options; `getMCPAdapter()` (`index.js:390`) returns the **class**, not an instance, so it cannot carry a parent either.
2. **The emit path has no production caller.** `emitMessage` is reached only through `observeMcpMessage` (`index.js:369`), which is defined and exported but has **no caller in `src/`** — only `test/unit/coordinator/adapters/mcp.test.js` calls it.

So the MCP adapter is a producer-capable site that never produces a chained record. It is recorded here rather than in §9 because it is the counterexample to the "only the gateway can chain" shape above, and because it changes the cost model in §5: a coordinator-native chain for MCP traffic needs **no image change and no mount change** — but it needs two things, not one: a production caller for `observeMcpMessage`, and a parent id supplied at the construction site that caller reaches.

> **SUPERSEDED IN PART 2026-12-10 (§10).** The second sub-fact — "the coordinator has no compliance or monitoring modules at all" — is **no longer true of the deployed coordinator**. ADR-094 (branch `feat/acs-intervention-surface-t_fc1cd412`) adds `src/acs`, `src/api`, `src/compliance`, `src/election`, `src/kill-switch` and `src/monitoring` to `Dockerfile.coordinator`, and the running coordinator image (built 2026-12-08T11:49Z) carries all of them. Measured: `/app/src` contains `acs, api, audit, budget, compliance, config, coordinator, db, election, kill-switch, policies, trainer`. The MCP sub-fact — no production caller for `observeMcpMessage`, no parent ever supplied — **still holds and is re-verified in §10.2**. The rest of §3.1's shape survives unchanged, because the reason the chain is empty moved rather than vanished: it is now the *parent id*, not the *module set*, that is missing. See §10.1.

**3.2 The annotation path is gated off and un-instantiated.**

`tool-observation-proxy.js` reads `this.enableATLASAnnotation = config.enableATLASAnnotation === true` — **default OFF**.

> **RESOLVED 2026-12-08 (card t_b1914e16).** The paragraph below recorded the state as of this ADR's writing. The proxy now HAS a runtime caller: `src/policies/tool-observation-runtime.js` constructs it once per process, and the ACS tool-call intervention points (`POST /api/acs/evaluate` with `pre_tool_call` / `post_tool_call`) route through it. The runtime writes a `tool_dispatch` chain record — the event shape both mappers key their rules on — so the annotation branch is reachable at runtime. The toggles themselves remain OFF by default (ADR-048 §7.2/§7.3), and are enabled per-deployment with `AWARE_AST10_ANNOTATION_ENABLED=true` / `AWARE_ATLAS_ANNOTATION_ENABLED=true`. See ADR-084 §4.2 for the full resolution, including which deployed entry points take the proxy and why the others cannot.

As of this ADR's writing: `createToolObservationProxy` had **no call site** outside its own definition and its re-export (`src/policies/tool-observation-proxy.js:1165` defines it; `:1176` is the `new ToolObservationProxy` inside it; `src/policies/index.js:52,109` only re-export it). No proxy instance was constructed at runtime, so the annotation branch was unreachable regardless of the flag.

> **RE-MEASURED 2026-12-10 (§10.3).** The toggles are still OFF in the deployed coordinator — measured: `env` carries no `AWARE_AST10_ANNOTATION_ENABLED` / `AWARE_ATLAS_ANNOTATION_ENABLED`, and no `enableAST10Annotation` / `enableATLASAnnotation` string appears anywhere in the deployed `/app/src`. The *annotation* arm is therefore still empty, for a **third** reason that is neither the flag nor the instantiation: the deployed coordinator's live `tool_dispatch` traffic is **all** `runtime_error:policy_invocation_failed` (172 of 175), i.e. calls that failed closed and never reached the dispatch body. See §10.3.

**3.3 The metric pipeline has no producer either.**

`MetricType` (`metrics-collector.js:10-17`) declares five types. `recordLatency`, `recordTokenCount`, `recordToolCall`, `recordError` have **no call sites outside `src/monitoring/`** in the source tree, and `POST /api/metrics/emit` is defined but never called internally. The metrics store is a JSON file under the container filesystem (`src/monitoring/store.js:9-13` → `src/data/monitoring/`), not a shared volume — so metrics are per-container and ephemeral across restarts.

## 4. Decision

### D1 — `decisionChainDepth` is a **read-time derived metric**, not an emitted `MetricType`

Do **not** add it to `MetricType`, and do not route it through `metrics-collector → store → baseline-service → anomaly-detector`. Reasons, all measured:

1. The pipeline requires a producer. There is none (§3.3).
2. The baseline gate requires **≥ 10 points per agent per 7-day window** (`baseline-service.js:15`, `MIN_DATA_POINTS = 10`) before a baseline exists; `anomaly-detector.js:55` returns `null` without one. A metric whose non-zero arm has no producer has no baseline, and a metric with no baseline has no anomaly detector.
3. Chain depth is **structural**, not per-agent behavioural. The baseline machinery is keyed on `agentId` (`baseline-service.js:26`, `computeBaseline(agentId)`); depth belongs to the chain, not to an agent. Putting it in the agent-scoped store would create a baseline whose population is the wrong one — the same defect class as a trend gate that counts a population it was not derived from.

### D2 — Definition

For a decision record `d` in the chain:

```
depth(d) = |ancestors(d)|  along parentDecisionId,  0 for a root
depth(d) = undefined      if any ancestor id is absent from the chain
```

Computed by **one forward pass** over the JSONL, maintaining `id → depth`:

- `parent` precedes `child` in append order (an annotation's parent is the source event, logged earlier), so a single pass suffices and no recursion is needed.
- If `parent(d)` is not in the map when `d` is reached → `depth(d) = undefined` and the record is counted as **dangling**. A dangling record must **not** be treated as a root: that would understate the chained share and hide a chain gap.

### D3 — Reporting shape — three numbers, never one

| Field | Definition |
|---|---|
| `chainedShare` | share of records with `depth > 0` |
| `depthP95`, `depthMax` | percentiles over the resolved (`depth != undefined`) set |
| `danglingCount` | records whose parent id is absent |

A bare mean is prohibited in the first cut. With today's population the mean is `0.0` — a number that reads like a measurement and is really an artefact of an empty arm. The share, the tail, and the dangling count are each interpretable when the arm is empty; the mean is not.

### D4 — First cut is a script, not a service

`scripts/chain-depth-census.js` in the AWARE repo: read-only over the chain file, emits a JSON report to stdout. **No** new endpoint, **no** new service, **no** new volume, **no** schema change, **no** baseline. The script is the consumer named on the card; nothing else is required for the metric to exist.

## 5. Enabling the population (the actual blocker — separate work)

The metric's value is bounded by the population, and the population is empty because of §3.1. Options, costed:

| Option | Change | Cost | Verdict |
|---|---|---|---|
| (a) Make the gateway's audit mount `rw=true` | one compose line | trivial | **Rejected** — deletes a deliberate containment control (a compromised gateway could rewrite the audit trail). Violates the ADR-047/ADR-050 threat model. |
| (b) Move the compliance mappers into the coordinator image | coordinator image gains `compliance/` | build + image change | Viable; keeps a single writer, but the coordinator then gains a large surface it currently does not carry. |
| (c) Route annotation writes to the coordinator's existing audit-log endpoint over HTTP | mappers POST instead of writing the file | mapper-level change + auth on the internal path | **Preferred** for the full annotation population — the coordinator is already the chain's sole writer; `POST /api/audit/log` already exists (`src/api/routes/audit.js:21`, `src/coordinator/http-server.js:714` `handleAuditLog`). The gateway keeps its read-only mount; the annotation becomes an authenticated write request to the writer. |
| (d) Chain MCP traffic natively in the coordinator | **(d1)** give `observeMcpMessage` a production caller, and **(d2)** supply a parent id to the adapter it constructs | **two** changes, **no** mount change, **no** image change | **Cheapest first step** — per §3.1 the adapter already sits inside the writable coordinator image and already writes through the coordinator's own decision-logger. But the adapter is not constructed in production today: the sole `src/` construction site (`src/coordinator/index.js:372`) sits inside `observeMcpMessage`, which itself has no caller in `src/` (§3.1). A parent id plumbed to that site would therefore reach code that never executes. (d) needs both halves or neither: (d1) an MCP path that actually calls the shell, and (d2) a parent id reaching the constructed adapter. Narrower than (c) (it does not populate the ATLAS/AST10 annotation arm), but it is the only option that needs **no** change to the audit write boundary, so it needs no security review — see §10.5, which revisits this verdict. |

The metric cannot be specified into existence; it must be *populated* first. That is why D1–D4 are a read-time metric and not a producer. If the population must be non-empty, **(d) then (c)** is the recommended order: (d) is two changes — an MCP path that actually calls `observeMcpMessage`, plus a parent id reaching the adapter it constructs — and touches no control; (c) is the durable fix for the annotation arm but changes the audit write boundary and therefore carries the security review.

> **VERDICT REVISED 2026-12-10 (§10.5).** The order stands, but (d)'s *scope* does not: the cheapest way to a non-empty chain is **not** to wire the MCP adapter (§10.2) but to thread a parent id through the **ACS tool-observation path that is already live and already writing `tool_dispatch` records** (§10.3). The (d) shape — "two changes, no mount change, no image change" — is right; the *subject* of (d) was wrong. See §10.5.

## 6. Failure modes

1. **Chain growth.** 184,918,147 B / 321,587 records at the 2026-11-12T08:30Z measurement (§2); `AWARE_AUDIT_RETENTION_DAYS=2555` (≈7 years). A full-file census is O(n) per run. At the current size that is seconds; at retention scale it is multi-GB per run. Mitigation: the census persists `id → depth` so subsequent runs are incremental, or it runs over a bounded trailing window. *Detection:* census wall-clock and records-read counters reported in the JSON output.
2. **Torn writes.** The chain file contains **5 malformed lines** (`malformedLines: 5` in the census, stable across repeated runs). The gateway's decision-logger reports `skipped 5 malformed line(s)` **once per read** of the file — measured on `aware-2-gateway`: **89 warning events over the container's 43.3 h log span** (2026-11-10T18:26Z → 2026-11-12T13:42Z), of which **66 fall in the trailing 24 h window**; every warning carries the same count of 5, because it is the same 5 torn lines being re-read. *A ratio of warning events to log lines is not a damage measure* — it moves with log verbosity, not with corruption; an earlier draft of this record carried such a ratio ("57 of 104 log lines in 24 h") and it is withdrawn. The durable facts are the **5 malformed lines** and the fact that the damage does **not** grow: every one of the 89 warnings — across all 6 gateway boots in that span — carries the same count of 5, so no new torn writes occurred in 43.3 h. A census that silently skips u... (truncated at source; the live 2026-12-10 census still reports `malformedLines: 5`, i.e. the damage has not grown in 28 days — see §10.0).
3. **Dangling parents.** Retention pruning, gaps, or a torn write can orphan children. A dangling child counted as a root turns a chain gap into a depth of 0. Mitigation: D2's `undefined` + `danglingCount`. *Detection:* `danglingCount > 0` is a chain-health signal in its own right and is reported separately from depth statistics.
4. **The census mutates its own inputs.** A census that writes into the audit volume (or into the metrics store it is measuring) is a probe that changes what it observes. Mitigation: read-only opens; the report is written to stdout only. *Detection:* the census asserts it never opens the chain file for writing.

## 7. Reversibility

Delete `scripts/chain-depth-census.js` **and** `test/unit/scripts/chain-depth-census.test.js` (321 lines), and remove the census's `COPY` line(s) from `Dockerfile.coordinator` — one line at this commit (`COPY scripts/chain-depth-census.js ./scripts/chain-depth-census.js`, build stage), two once `0c4eed67` (branch `fix/adr-080-census-in-runtime-image-t_28717dec`) lands, which adds the runtime-stage `COPY --from=build ... /build/scripts/chain-depth-census.js`. Leaving the test file behind does not fail cleanly: ablation at `c09bbddd` (script deleted, test kept) gives `ℹ tests 10 / ℹ pass 0 / ℹ fail 10`.

Nothing else in AWARE changes: no schema, no config, no volume, no endpoint. The census is a pure function of the chain file, so it can be re-derived at any time from a chain file that still exists.

**This PR does change the coordinator image.** The `COPY` bakes the census into the coordinator image, so removing it requires rebuilding that image — the same deploy-shaped action that needed operator sign-off on card `t_28717dec`. The honest reversibility statement is therefore: **no image rebuild is needed to *add* the census to the running system** (the census reads a volume path and needs no image at all), **but one IS needed to remove it**.

> **RE-MEASURED 2026-12-10 (§10.6).** The census is **not in the deployed coordinator image**: `docker exec aware-2-coordinator test -f /app/scripts/chain-depth-census.js` → ABSENT, and `/app/scripts` does not exist. The deployed image was built from a tree whose `Dockerfile.coordinator` carries the census `COPY` only in the **build** stage (line 97) and whose **runtime** stage copies `/build/src`, `/build/node_modules`, `/build/rl-pipeline` and `/build/db` — never `/build/scripts`. The ACS branch (`feat/acs-intervention-surface-t_fc1cd412`) does **not** contain `0c4eed67` (the runtime-stage COPY fix). So the operational consequence is the inverse of what §7 assumes: **the census is today a HOST-SIDE tool only**, and the way this addendum measured it was `docker cp` into the container. That is a *real* gap for the acceptance measurement in §10.4 — the acceptance run must be reproducible from the deployed image, and today it is not. Filed as a follow-on, not silently absorbed.

## 8. Sequencing

1. Land `scripts/chain-depth-census.js` (coder) — emits the §4 D3 report; publishes `records`, `chainedShare`, `depthP95`, `depthMax`, `danglingCount`, `malformedLines`.
2. Run it against the live volume; publish today's numbers as the population baseline: `chainedShare = 0.0` over 321,587 records, `danglingCount = 0`, `malformedLines = 5` — measured 2026-11-12T08:30Z against a 184,918,147 B chain file. The chain file grows continuously, so a baseline is only meaningful **with its measurement timestamp and file size attached**; the record count alone does not identify which snapshot it denotes.
3. Decide and implement the writer-side enabling — option (d) first, then option (c) — as separate work. Option (d) is two changes, not one: a production caller for `observeMcpMessage` and a parent id supplied to the adapter it constructs (§5). Option (c) carries the security review it deserves, because it changes the audit write boundary; option (d) does not.
4. Re-run the census after the first chained records exist; the share moves off 0.00 % only then.

The census's own numbers are **a population baseline, not a proof of emptiness**. `chainedShare = 0.0` over 321,587 records says the *arm does not exist yet*; it is the expected reading of a system where §3.1's conditions hold, and it is falsified the moment the first chained record lands. A later cycle that reads `chainedShare = 0.0` must re-check §3.1 before concluding the metric is broken — the more likely explanation is that the enabling work has not landed yet.

## 9. Open items / not verified here

- **Not verified:** that the gateway can reach the coordinator's `POST /api/audit/log` in the deployed compose network, and what auth that internal path carries. Option (c)'s cost in §5 assumes a reachable, authenticated path; that must be checked before (c) is committed to.
- **Not verified:** that the `ATLAS`/`AST10` catalogues would produce annotations on the live traffic mix. Enabling the path may still yield a very small chained population, and the census will say so — that is a finding, not a defect of the metric.
- **Not verified:** that the MCP adapter's *emit path* has a production caller. `src/coordinator/adapters/mcp.js:410` sets `parentDecisionId: this.parentDecisionId`, but no parent is ever supplied (`mcp.js:285` defaults it to `null`; the only `src/` construction site `src/coordinator/index.js:372` passes no options) and `observeMcpMessage` (`index.js:369`) has no caller outside `test/`. The full reasoning is in §3.1. This is the cheapest known route to a non-empty population — it needs two changes (a production caller for `observeMcpMessage`, and a parent id supplied to the adapter it constructs), not a mount or image change.
- **Out of scope here:** the RLT framing this metric was derived from. This record deliberately carries no RLT claim.

> **RESOLVED 2026-12-10 (§10.2).** The third item — "the MCP adapter's emit path has no production caller" — is **re-verified as still true**, and it is now a *finding about the ADR's own recommendation*, not an open question: there is no MCP traffic in the deployed stack at all (no `/mcp` endpoint, no MCP client, the `nanobot` adapter is not on any live branch). See §10.2 and §10.5.

## 9.1 Re-verification on the reconciled lineage

**Measured 2026-11-12.** The local `main` lineage and `origin/main` were reconciled (the local `main` 10-commit merge). This section records what the reconciliation changed in this record and what it did not.

**The citation audit.** This record cites 23 source locations. The reconciliation shifts 2 of them, because the local `main` lineage adds 20 lines to `src/coordinator/http-server.js`:

| Citation | Before | After | Cited content |
|---|---|---|---|
| `src/coordinator/http-server.js` | line 694 | line 714 | `async function handleAuditLog(req, res, requestId) {` |
| `src/coordinator/http-server.js` | line 925 | line 945 | `parentDecisionId: null,  // root of a chain per request; ...` |

The other 21 citations resolve to identical content after the reconciliation. Each cited line was compared by content, not by line number, and the 2 shifted citations were re-pointed to the lines that now hold the cited content. The table above names the two sites by file and line WITHOUT the `file:line` form, so that the only `file:line` tokens in this record are the live citations.

**§3.1 still holds.** The reconciliation adds `src/disclosure` to the repository, and it adds `src/config/rlm.cjs`. The coordinator image copies `src/coordinator`, `src/config`, `src/db`, `src/budget`, `src/trainer`, `src/audit` and `src/policies` only. The coordinator image therefore still carries no `compliance` module and no `monitoring` module, and the directory set that §3.1 names is unchanged.

**The measurement is unchanged.** The census reads the volume path `/data/audit/decision-chain.jsonl`, not repository-relative source. The reconciliation changes no file that the census reads, so the §2 measurement stands.

**The ADR number pair is legal on the reconciled lineage.** The reconciliation brings `ADR-079-aware-disclosure-record-generator.md` (the disclosure record generator) and this record (`ADR-080`) onto the same branch. The two numbers are distinct. The `scripts/pre-commit-check.sh` filename-uniqueness rule requires each `ADR-NNN` prefix to be unique; `079` and `080` are each unique. The gate exits 0 on the reconciled tree, and it still fails when a second file claims `079`, so the pass is a live pass and not a disabled check.

**What the reconciliation does change.** The reconciled `Dockerfile.coordinator` copies `config/rlm.yaml`, `config/rlm.schema.json` and `src/config/rlm.cjs` into the coordinator image. The running coordinator image does not carry these files today. A rebuild is therefore required for the reconciled lineage, and the rebuild must happen before the RLM configuration takes effect.

---

# §10 — Addendum: specifying option (d) (card `t_9f3e7881`, 2026-12-10)

**This section is the deliverable of card `t_9f3e7881`.** The card asked for four things: the exact production call path; where the parent id comes from and how it is threaded; the acceptance measurement; and whether (d) alone justifies keeping the metric or (c) is still required.

**Measurement base.** All numbers below are measured **live** on 2026-12-10 against the running `aware-2-coordinator` / `aware-2-gateway` pair and the AWARE repo at `github/main` @ `1da8a4d5` plus branch `feat/acs-intervention-surface-t_fc1cd412` @ `12eaa685`. Where a claim is about a *file*, the file was read in the deployed container and byte-compared against the branch blob; where a claim is about a *runtime*, a probe was run against the running service. Claims that are neither are marked **not verified**.

**A note on where these citations resolve.** This addendum is landed on `github/main` @ `95b20292`, but the deployed coordinator is built from the **ACS branch** (`feat/acs-intervention-surface-t_fc1cd412`), and the two trees differ in the files §10.3 cites. Specifically: `github/main`'s `src/coordinator/http-server.js` contains **no ACS mounting at all** (`grep -in acs` → no hits), because ADR-094's coordinator-hosted ACS surface has not merged; the ACS branch's `http-server.js:130/167/599-602-603` is where the bridge lives. Where the two trees disagree on a line number, this addendum cites **the ACS branch** (the deployed tree) and says so. The two that differ: `src/policies/tool-observation-proxy.js` `parentDecisionId: agentContext.parentDecisionId || null` is at **:1098** on the ACS branch and **:1111** on `github/main`; `_buildDispatchRecord` is at **:1085** on the ACS branch and **:1098** on `github/main`. Everything else cited (`src/acs/*`, `src/audit/decision-logger.js`, `scripts/chain-depth-census.js`, `src/policies/tool-observation-runtime.js`) is **line-identical on both trees** — verified by reading each cited line on `github/main` @ `95b20292`.

**This has a consequence for the implementation card.** (d2) must land on a tree where **the coordinator actually serves the ACS surface** — otherwise the receipt is written but nothing observes a dispatch to parent it to. On `github/main` today the ACS route is reachable only through the v1 API image (`src/api/index.js:335` mounts `/api/acs`), not through the coordinator's raw handler, so a (d2) landed on `github/main` alone would populate the chain's `acs_receipt` arm without populating the chained `tool_dispatch` arm. **Either (d2) lands on the ACS branch (or after ADR-094 merges), or it lands on `github/main` and the acceptance measurement waits for ADR-094 to merge.** The addendum does not pick between those — that is a sequencing decision for the orchestrator — but it must not be discovered at acceptance time.

**One structural note that colours everything below.** The deployed coordinator image was built on 2026-12-08T11:49Z from a tree that is **not** `github/main` and **not** on any single branch: it carries ADR-094's coordinator-hosted ACS surface (`src/coordinator/acs-bridge.js`, `src/api`, `src/compliance`) *and* ADR-080's census `COPY` *and* the tool-observation runtime, none of which are on `github/main`. The deployed `src/acs/receipt.js`, `src/acs/decision-engine.js`, `src/acs/index.js`, `src/coordinator/http-server.js`, `src/audit/decision-logger.js`, `src/coordinator/adapters/mcp.js` and `src/policies/tool-observation-proxy.js` were each byte-compared against `feat/acs-intervention-surface-t_fc1cd412` and are **identical**. The deployed `src/coordinator/index.js` is byte-identical to `github/main`. So the deployed coordinator is, for the files this addendum cites, the ACS branch. Citations below name that branch.

## 10.0 Re-measurement of the population (the §2 numbers are stale)

Measured 2026-12-10T05:41Z, census run inside the container against `/data/audit/decision-chain.jsonl`:

```json
{
  "records": 322829,
  "malformedLines": 5,
  "danglingCount": 1,
  "chainedShare": 0,
  "depthP95": 0,
  "depthMax": 0,
  "depthHistogram": { "0": 322828 },
  "actionTypes": { "coordinate": 322653, "probe": 1, "tool_dispatch": 175 },
  "recordsRead": 322829,
  "unresolvedCount": 1,
  "durationMs": 1853
}
```

Chain file at measurement time: **185,856,649 B**, mtime 2026-12-10T05:32:48Z.

**What changed since the 2026-11-12 measurement, and what did not.**

| Quantity | 2026-11-12T08:30Z | 2026-12-10T05:41Z | Verdict |
|---|---|---|---|
| records | 321,587 | 322,829 | +1,242 (the chain grows; §2's warning about snapshot-vs-fact holds) |
| file size | 184,918,147 B | 185,856,649 B | +938,502 B |
| `chainedShare` | 0 | 0 | **unchanged — the arm still does not exist** |
| `depthHistogram` | `{0: 321587}` | `{0: 322828}` | unchanged in shape |
| `danglingCount` | 0 | **1** | **CHANGED** — and the one dangler is not a bug, it is the fingerprint of a manual probe (§10.1) |
| `malformedLines` | 5 | 5 | unchanged — the torn-write damage has **not** grown in 28 days, confirming §6.2's durable claim |
| `action.type` distribution | `coordinate` 321,586 · `probe` 1 | `coordinate` 322,653 · `probe` 1 · **`tool_dispatch` 175** | **CHANGED** — a third action type now exists |

**The `tool_dispatch` arm is new.** 175 records with `action.type === 'tool_dispatch'`. Broken down by `context.callSource`:

| `callSource` | count |
|---|---|
| `acs:pre_tool_call` | 173 |
| `probe:t_f1769f76` | 1 |
| *(absent)* | 1 |

And by `action.reason`:

| `action.reason` | count |
|---|---|
| `runtime_error:policy_invocation_failed` | 172 |
| `runtime_error:policy_output_invalid` | 1 |
| `tool-observation-runtime` | 1 |

**All 175 have `parentDecisionId: null`.** That is the whole finding: a *new* population of chain records appeared in the last 28 days, on a live runtime path, writing into the writable coordinator's chain — and **every one of them is a root**, exactly like the `coordinate` records they sit beside. The `tool_dispatch` arm changed the chain's *shape* without changing the metric's *population*.

**The one dangling record is a probe, not a defect.** It is:

```json
{"decisionId":"probe-1796708860377","parentDecisionId":"probe-parent","timestamp":"2026-12-08T05:47:40.377Z",
 "actor":{"type":"agent","id":"probe"},"action":{"type":"tool_dispatch","toolId":"exec:bash"},
 "context":{},"outcome":{"success":true}, ...}
```

`parentDecisionId: "probe-parent"` names an id that does not exist; the `actor` shape (`{type, id}`) does not match any AWARE producer's (`{agentId, trustScore}`); and `context` is empty. No repository code writes this shape. It is a **manual operator probe** written directly into the chain (card `t_f1769f76` is the only other non-AWARE-shaped `tool_dispatch` in the file, and it carries the same hand-built shape). It is the single most useful artefact in the measurement: it proves that **`parentDecisionId` can be set, the chain accepts it, and the census classifies an absent parent as `dangling` rather than as a root** — i.e. D2's dangling rule works on the live chain, exercised by a record that was not written by the code under design.

**What this does to the ADR's own framing.** ADR-080 §2 said the population was "degenerate: the >0 arm does not exist at all". That still holds, but the *reason* has moved: the coordinator now writes a second kind of record on a live path, and the arm is still empty because **nothing supplies a parent id to it**. The blocker is no longer "the chained producers are on a read-only mount" (§3.1's original cause) and no longer "the annotation path is gated off" (§3.2). It is now, precisely: **the live producers have no parent to point at.** That is the gap §10.3 closes.

## 10.1 The two deployment facts that changed, and what they mean

**Fact 1 — the deployed coordinator now carries the compliance mappers.** Measured: `/app/src` in `aware-2-coordinator` contains `acs, api, audit, budget, compliance, config, coordinator, db, election, kill-switch, policies, trainer`. `src/compliance/atlas-mapper.js` and `src/compliance/mcp-top10-classifier.js` are present, and the deployed `atlas-mapper.js` is byte-identical to the ACS branch blob.

ADR-080 §3.1's central claim — *"the coordinator has no compliance or monitoring modules at all; the service that can write the chain cannot produce a chained record, and the service that can produce a chained record cannot write the chain"* — is therefore **no longer true of the deployed coordinator**, and §3.1 carries a SUPERSEDED-IN-PART banner saying so. The mechanism that made it true was ADR-094: `Dockerfile.coordinator` on the ACS branch adds `COPY src/acs`, `COPY src/api`, `COPY src/compliance`, `COPY src/election`, `COPY src/kill-switch`, `COPY src/monitoring` (lines 137–142).

**This does not open option (a) and it does not make option (c) unnecessary.** The gateway's audit mount is still `rw=false` (measured: `docker inspect aware-2-gateway` → `/data/audit rw=false`), so the containment control §5 (a) rejects is intact. And option (c) is about the *gateway's* mappers writing through HTTP; that is still needed for the gateway's annotation traffic. What changed is that the coordinator can now, on its own, produce chained records without any of that — which is precisely why §10.3's route is cheap.

**Fact 2 — the deployed coordinator has a live, authenticated, ACS tool-call surface that writes `tool_dispatch` records.** Measured:

- The coordinator's raw handler gates `/api/acs/*` **inside** the bearer-checked branch (`src/coordinator/http-server.js:599-603` on the ACS branch): `if (req.url.startsWith('/api/acs')) { req.headers['x-request-id'] = requestId; return await handleAcsRequest(req, res); }`. ADR-094 §3 item 1 requires exactly this placement — "the delegation must occur **inside** the gated branch of the raw handler ... never before it, and never on a separate listener" — and the deployed coordinator satisfies it.
- `getAcsBridgeApp()` (`http-server.js:130`) builds a delegated express app that mounts the real router `src/api/routes/acs.js` — *required, not forked*, so there is one implementation.
- The route's `POST /api/acs/evaluate` handler calls `engine.evaluate(...)` (`acs.js:206`) and then `observeToolCallInterception(policyInput, body, result)` (`acs.js:225`), which calls `runtime.observeToolCall({...})` (`acs.js:157`) with `callSource: 'acs:' + point` (`acs.js:164`).
- **Live proof the route is serving:** `POST http://127.0.0.1:8080/api/acs/evaluate` from inside the container, with a valid body, answers **401 Unauthorized** without a bearer token — the coordinator's own auth envelope, not an HTML error. That is the correct posture (ADR-094 §3 item 1: the delegation must occur inside the gated branch) *and* it proves the route is mounted and reachable.
- **Live proof the route writes the chain:** an unauthenticated probe does not write, but the chain's own `tool_dispatch` records carry `context.callSource === "acs:pre_tool_call"` and `context.policyId === "tool-observation-runtime"` — the exact values only the ACS route can produce. 173 of them.
- **Live proof the write is fresh:** during this addendum, `tail -1 /data/audit/decision-chain.jsonl` showed a `tool_dispatch` record with `decisionId: "tdisp-9e703b85-0148-4a26-a959-4046ccde77c4"` and `timestamp: "2026-12-10T05:32:48.135Z"` — written during this session, by a call this session made.

**The `tool_dispatch` record already accepts a parent id.** `_buildDispatchRecord` (`src/policies/tool-observation-proxy.js:1098`) sets `parentDecisionId: agentContext.parentDecisionId || null`, and the runtime passes `parentDecisionId: safe.parentDecisionId || null` through (`src/policies/tool-observation-runtime.js:297`). The plumbing for (d2) **already exists end-to-end on the ACS path** — it is simply never given a value, because the ACS route never supplies one (`acs.js:157-168` passes `toolId`, `parameters`, `agentId`, `sessionId`, `role`, `callId`, `callSource`, `verdict` — and no `parentDecisionId`).

**This is the whole finding.** The infrastructure for (d2) is built, deployed and exercised; only the *value* is missing.

## 10.2 (d1) — the exact production call path for `observeMcpMessage`, and why there isn't one

The card asks for "the exact production call path that will call `observeMcpMessage`, with the source citations". The honest answer has two parts, and the first is the more important one.

**Part A — the MCP path does not exist, and cannot be made to exist by wiring.** Measured across the deployed stack:

| Probe | Result |
|---|---|
| `grep observeMcpMessage` in deployed `/app/src` | 3 hits, **all inside `src/coordinator/index.js`** (the definition at `:412` and two comment lines at `:388`, `:420`) — **zero callers** |
| `grep observeMcpMessage` in deployed `/app/src` on the gateway | **zero hits** |
| any endpoint receiving JSON-RPC (`/mcp`) in the deployed stack | **none** — the only `mcp` strings in the coordinator are comments and the compliance classifier's own source |
| `src/coordinator/adapters/` contents (deployed) | `mcp.js`, `vaara.js` — **no `nanobot.js`** |
| the `nanobot` adapter (the one branch that documents calling `observeMcpMessage`) | exists only on `feat/nanobot-adapter-t_556d51f1`, a branch that is **not** on `github/main`, **not** on the ACS branch, and **not** in the deployed image |
| `src/coordinator/index.js` deployed vs `github/main` | **byte-identical** |

So the "production caller" for `observeMcpMessage` does not exist and there is no MCP traffic for it to observe. The MCP adapter is an **observer with nothing to observe**.

**Part B — and it is not the cheapest route, because the MCP path has no parent either.** To make (d1)+(d2) work as originally framed, one would have to: build or adopt an MCP client, wire it into a live request path, and give it a parent id. The MCP adapter's parent would have to be some *other* decision's id. That parent would have to be a record that (i) exists in the chain, and (ii) is written **before** the MCP envelope is observed. There is no such relationship in the deployed system today, because there are no MCP envelopes and no MCP client.

**Conclusion for (d1):** as originally framed — "give `observeMcpMessage` a production caller" — (d1) is **not implementable as a scoped coder card** on this codebase, because it requires *building an MCP client* (the `nanobot` adapter, which is a separate, unmerged, 306-line adapter) rather than *wiring* an existing one. Its cost is not "two changes"; it is "one adapter + one integration + one parent source". That is a materially different proposition from the one ADR-080 §5 costed, and the cost model in §5 is **wrong on this point**.

**The MCP path is therefore NOT the recommended implementation.** §10.5 records the replacement.

## 10.3 (d2) — where the parent id comes from, on the path that already exists

This is the recommended (d). It keeps (d)'s shape — *two changes, no mount change, no image change, no security review* — and moves (d)'s subject from the MCP adapter to the **ACS tool-observation path**, which is live, deployed, authenticated, and already writing `tool_dispatch` records.

**The call path, with citations** (all verified present in the deployed coordinator and byte-identical to `feat/acs-intervention-surface-t_fc1cd412`):

```
1. client  ──POST /api/acs/evaluate──▶  coordinator raw handler
   src/coordinator/http-server.js:599   if (req.url.startsWith('/api/acs'))
   src/coordinator/http-server.js:602   req.headers['x-request-id'] = requestId
   src/coordinator/http-server.js:603   return await handleAcsRequest(req, res)
      └─ the bearer gate (http-server.js:583, `isAuthorizedCoordinatorRequest`) has ALREADY run (ADR-094 §3 item 1)

2. src/coordinator/http-server.js:130  getAcsBridgeApp()  → delegated express app
   src/coordinator/http-server.js:167  app.use('/api/acs', acsRouter)   ← the REAL router

3. src/api/routes/acs.js:206   const result = await engine.evaluate({...})
   src/api/routes/acs.js:225   const observation = await observeToolCallInterception(policyInput, body, result)
   src/api/routes/acs.js:157   const result = await runtime.observeToolCall({ toolId, parameters, agentId,
                                     sessionId, role, callId, callSource, verdict })   ← NO parentDecisionId

4. src/policies/tool-observation-runtime.js:292  await this.proxy.observeToolCall(toolId, parameters, {
   src/policies/tool-observation-runtime.js:297      parentDecisionId: safe.parentDecisionId || null,   ← PLUMBING EXISTS

5. src/policies/tool-observation-proxy.js:980   const dispatchRecord = this._buildDispatchRecord({...})
   src/policies/tool-observation-proxy.js:992   await this.auditLogger.logDecision(dispatchRecord)      ← the chain write
   src/policies/tool-observation-proxy.js:1098  parentDecisionId: agentContext.parentDecisionId || null ← THE VALUE IS ALWAYS NULL
```

**Change (d2-a) — supply the parent id at the one place that knows it.**

The parent must be a decision id that **already exists in the chain** and was **written before** the dispatch record. The coordinator already mints such an id on every request: `requestId`, which is either the client's `x-request-id` (accepted only if it parses as UUID v4, `http-server.js:378-380`) or a fresh `randomUUID()`. It is set on the response as the `x-request-id` header (`http-server.js:575`) and it is the `decisionId` of every `coordinate` record the coordinator writes (`http-server.js:1106, 1123, 1150, 1172, 1196` — `decisionId: requestId`).

**But the ACS route's own dispatch record is written on a request whose `coordinate` record does not exist** — an ACS `pre_tool_call` evaluation is not a `/coordinate` call, so there is no `coordinate` record with that `requestId` in the chain. Pointing the dispatch at `requestId` would produce a **dangling** parent on every record (the census would report `danglingCount` climbing by 1 per dispatch, and `chainedShare` staying at 0) — precisely the failure mode D2 and §6.3 exist to catch, and precisely what the §10.0 probe record demonstrates.

So the parent id must come from a record that is **actually written**. Three candidate sources, in descending order of preference:

| Candidate | What it is | Verdict |
|---|---|---|
| **P1 — the ACS receipt.** `src/acs/receipt.js:241` builds an `acs_receipt` chain record with a real `parentDecisionId` slot; `src/acs/index.js:66-77` (`wireEvidenceTrail().onReceipt`) is the sink that writes it and **returns the decision id it wrote**. | A receipt is a *decision* — it carries a verdict, a mode, an intervention point, a session id and a sequence. It is the natural parent of a tool dispatch observed at that intervention point. | **Recommended.** |
| **P2 — the session's previous dispatch.** `tool-observation-runtime.js` keys calls by `callKey` (session + tool id, or the host's `callId`). The previous dispatch's `decisionId` is a real chain id. | Chains *sibling* dispatches into a sequence rather than a hierarchy. Depth would be linear-in-time, not a tree. | Acceptable fallback; weaker semantics. |
| **P3 — the `coordinate` decision id.** `requestId` when the ACS call is nested inside a `/coordinate`. | Only exists when the host nests ACS evaluation inside a coordinate request — not the deployed shape. | Rejected: dangling in the common case. |

**Change (d2-b) — make the receipt exist and be captured.**

Today the receipt is **never written to the chain**: measured, `grep -c "acs_receipt" /data/audit/decision-chain.jsonl` → **0**. The mechanism exists but is not wired: `wireEvidenceTrail` (`src/acs/index.js:54`) is exported (`src/acs/index.js:111`) and **never constructed** — measured, `grep -rn "wireEvidenceTrail" /app/src` returns exactly two hits, the definition and the export. The decision engine's `onReceipt` hook is wired to nothing: `src/api/routes/acs.js:65` constructs `new AcsDecisionEngine({ approvalSeam })` with **no `onReceipt`**, and the engine's own `this.onReceipt` defaults to `null` (`src/acs/decision-engine.js:119`), so the two `await this.onReceipt(receipt)` calls (`decision-engine.js:567`, `:602`) are no-ops.

**And the engine discards the receipt's id.** `onReceipt(receipt)` is called with the receipt and **nothing else** (`decision-engine.js:567`, `:602`), so even if the sink were wired, the id it wrote would not reach the caller. `wireEvidenceTrail`'s `onReceipt` returns the written `decisionId` (`src/acs/index.js:77`), but the engine discards the return value. To make the receipt the parent of the dispatch, the id must survive the hop.

**Change (d2-c) — thread the id from the receipt to the dispatch.**

Concretely, the three changes below are the whole of (d2). They are one logical change ("the ACS receipt becomes the dispatch's parent") expressed at three layers, and they are the scoped coder card the parent card asked for:

1. **`src/acs/decision-engine.js`** — capture the id the receipt sink returns. `onReceipt` currently returns nothing useful to the engine; make `_successResult` / `_failResult` retain the written `decisionId` (e.g. `this._lastReceiptDecisionId = await this.onReceipt(receipt)`) and expose it on the result object (the result already carries `receipt`; adding `receipt_decision_id` is additive).
2. **`src/api/routes/acs.js:65`** — construct the engine with the receipt sink: `new AcsDecisionEngine({ approvalSeam, onReceipt: wireEvidenceTrail().onReceipt })`. That alone makes the receipt appear in the chain (the `acs_receipt` action type, currently absent from 322,829 live records).
3. **`src/api/routes/acs.js:157`** — pass the receipt's id as the dispatch's parent: add `parentDecisionId: result.receipt_decision_id || null` to the `runtime.observeToolCall({...})` call. The runtime and the proxy already carry the value (`tool-observation-runtime.js:297`, `tool-observation-proxy.js:1098`); no change is needed in either.

**Ordering, which the census's D2 rule makes load-bearing.** The receipt must be written **before** the dispatch. The route's order already does this: `engine.evaluate(...)` at `acs.js:206` (which builds and, after the change, writes the receipt) precedes `observeToolCallInterception(...)` at `acs.js:225`. The census resolves a parent only if the parent was seen earlier in the file (`chain-depth-census.js:222-239` — a parent not in `depthById` yields `undefined` and increments `danglingCount`). A receipt written after its dispatch would be a dangling child.

**One hazard this route introduces, and its mitigation.** The receipt is written by `wireEvidenceTrail`'s sink, which calls `decision-logger.logDecision` — and `logDecision` **requires** all seven of `decisionId, parentDecisionId, timestamp, actor, action, context, outcome` (`src/audit/decision-logger.js:403`), and **throws** if any is missing. `receipt.js`'s `buildDecisionRecord` supplies all seven (`receipt.js:270-271` plus the surrounding fields), so the shape is complete. But the engine's receipt-write path is **fail-open** (`decision-engine.js:567-575`: a throw inside `onReceipt` is caught and logged, and the verdict stands) — so a receipt-write failure will **not** break the evaluation, it will silently produce a dispatch with a null parent. That is the correct posture (ADR-040), but it means the parent linkage is **best-effort**, and the acceptance measurement must therefore assert on the *chain*, not on the route's response (§10.4).

**What (d2) does NOT change.** The audit write boundary is untouched: the coordinator already writes the chain (`/data/audit` `rw=true`, measured), and no new service, volume, endpoint, mount, or network path is introduced. No gateway change. No security review — this is the property that makes (d) the cheap option, and (d2) preserves it exactly.

**A second, larger hazard, stated because it is measurable.** All 172 live `runtime_error:policy_invocation_failed` dispatches are calls that **failed closed**. The receipt for such a call carries a deny verdict, and the dispatch record's `outcome.success` is `false`. So the chain (d2) creates would be a chain of *denied* tool calls. That is a legitimate and arguably valuable chain — the AST10 `denied-before-dispatch` rule keys on exactly that shape (`ast10-mapper.js:317`: `err.startsWith('AWARE_DENY:')`) — but it is a chain of denials, not a chain of permitted dispatches. A population that is 100 % `outcome.success: false` is a **legitimate** non-empty population for `decisionChainDepth` (depth is structural, not semantic — D1's reason 3) and the census will report it honestly. It should not be mistaken for "the tool-call pipeline works".

## 10.4 The acceptance measurement

**The measurement.** Re-run `scripts/chain-depth-census.js` against the live chain and require:

| Field | Required | Note |
|---|---|---|
| `chainedShare` | **> 0** | the primary acceptance gate |
| `depthMax` | **≥ 1** | the deepest chain — this is the field that actually proves the arm is populated |
| `depthP95` | **see the threshold below** | `depthP95` is over the **resolved** set, which includes roots — so it does **not** go to 1 as soon as one record chains (§10.4.1) |
| `danglingCount` | **no increase** over the pre-change baseline of 1 | see the caveat below — the baseline is **already 1** |
| `records`, `chainFile` | attached to the report | per §8 step 2, a record count alone does not identify a snapshot |
| file size + mtime | attached | same reason |

### 10.4.1 `depthP95` is NOT a chained-arm statistic — a measured threshold, and a correction to §4 D3's wording

This is a **defect in the metric's reporting shape**, found while writing this addendum's acceptance criterion. It is recorded here because the card asks for the acceptance measurement, and a criterion written without this fact would be unsatisfiable in practice.

**The mechanism.** `chain-depth-census.js` builds `sortedDepths` from `depthCounts`, and `depthCounts` accumulates **every resolved record's depth — roots included** (`chain-depth-census.js:243-247`, `:258-262`). `depthP95` is then `nearestRankPercentile(sortedDepths, 0.95)` over that array (`:285`). So `depthP95` is the 95th percentile of depth over **all records, chained and unchained** — a population that is 99.99 % roots today and will remain overwhelmingly roots for years.

**Measured.** Against a synthetic chain of 10,000 roots + N records chained at depth 1, the census reports:

| N (chained) | `chainedShare` | `depthP95` | `depthMax` |
|---|---|---|---|
| 1 | 0.00009999 | **0** | 1 |
| 100 | 0.0099 | **0** | 1 |
| 400 | 0.0385 | **0** | 1 |
| 500 | 0.0476 | **0** | 1 |
| 520 | 0.0494 | **0** | 1 |
| 526 | 0.0500 | **0** | 1 |
| **527** | 0.0503 | **1** | 1 |
| 600 | 0.0566 | **1** | 1 |
| 1000 | 0.0909 | **1** | 1 |

The threshold is exactly where the arithmetic puts it: `depthP95` flips from 0 to 1 when the chained count exceeds `R × (1/0.95 − 1)`, i.e. when **`chainedShare > 0.052632`** (5.26 %). The census's own test suite never exercises this boundary — its fixtures have a 4-record and a 6-record population, where *every* record is chained and `depthP95` is 2 (`test/unit/scripts/chain-depth-census.test.js:112-113`, `:164`) — so the behaviour is untested at any realistic root-to-chained ratio.

**Scaled to the live population.** With 322,828 roots at the §10.0 measurement, `depthP95 > 0` requires **16,991** chained records. The chain currently holds **175** `tool_dispatch` records, all unchained. Under (d2) the chain would gain one `acs_receipt` + one chained `tool_dispatch` per ACS tool-call evaluation, and the live dispatch population is 173 — two orders of magnitude short of the threshold.

**Consequences, stated plainly:**

1. **The card's proposed criterion "`depthP95 > 0`" is unsatisfiable** by (d2) and would remain unsatisfiable by (c) at current traffic volumes. A criterion that cannot be met is not a criterion; it is a wish. It is **replaced** above by `depthMax ≥ 1` as the primary population gate, with `chainedShare > 0` as the secondary gate.
2. **§4 D3's definition is imprecise** and should be read as: `depthP95`/`depthMax` are over the **resolved** set, where *resolved* means "depth is defined" — **not** "depth > 0". Roots are resolved records with depth 0 and they are in the percentile. D3's table does say "resolved (`depth != undefined`)", so the wording is technically correct; what is missing is the *consequence*, which is what this subsection states.
3. **The metric's own reporting shape is arguably wrong**, and this is the more important finding: a p95 over a population that is 99.99 % zeros is a statistic about the root population, not about chain depth. A p95 over the **chained subset** (`depth > 0`) would be the quantity a reader expects. The census's `depthHistogram` already carries that information — a reviewer can compute the chained p95 from it — so the fix is cheap, but **changing the census's report shape is a change to a published metric definition and is therefore out of scope for this addendum.** It is filed as a follow-on card: *"`chain-depth-census.js` should also report a p95 over the chained subset, and `depthP95`'s current meaning should be renamed to make the population explicit."* Until that lands, the honest reading of `depthP95` is "the 95th percentile of depth over all resolved records" and the honest reading of `depthMax` is "the deepest chain in the file" — and **`depthMax` is the field that actually demonstrates the arm exists.**

**This is the same defect class the ADR already names.** §D3 forbids a bare mean precisely because "the mean is `0.0` — a number that reads like a measurement and is really an artefact of an empty arm". `depthP95` over an all-roots population is the same artefact wearing a percentile's clothes: with an empty chained arm it reads `0`, which reads like a measurement of a shallow chain and is really a measurement of a mostly-empty one. The prohibition was correct; it was applied to the mean and not to the p95.

**The `danglingCount` caveat, stated precisely.** The card says "danglingCount == 0 (or a stated reason why not)". The honest answer: **the baseline is already 1** (§10.0), because of the manual `probe-1796708860377` record. The acceptance criterion is therefore **delta-based, not absolute**: `danglingCount` must **not increase** beyond the pre-change baseline of 1. An absolute `== 0` would fail on a pre-existing, non-regression artefact that this change is not responsible for and should not be asked to fix. The census reports the absolute number, so the pre-change baseline must be captured **before** the change and quoted alongside the post-change run.

**The full-report requirement.** Because `depthP95` cannot distinguish "one chained record" from "a hundred thousand" (§10.4.1), the acceptance run must report the **full JSON report**, not just the headline fields, and the reviewer must read `depthHistogram` — a histogram of `{0: 322828, 1: 175}` is a passing measurement of the letter of the criterion and a failing measurement of its intent.

**The negative control — required, and it is the same control the census already has.** The census's own test suite carries it: `test/unit/scripts/chain-depth-census.test.js:127` — *"a dangling parent is reported as dangling, not as a root"* — plus `:152` *"chainedShare counts only records with depth > 0"*, `:216` *"the report contains no bare mean field"*, `:239` *"the census does not modify the chain file"*, and `:262` *"the census source contains no write-mode file operation"*. A control that cannot fire proves nothing (§ the 2026-12-10 lesson about negative controls), so the acceptance card must run these ten tests **after** the change and record their pass count — not merely assert that the census "looks right". The census blob is unchanged by this addendum (`678b3fcf1215c7a12f18de6d44c7f7c773000297` on both `github/main` and the ACS branch), so the suite is the same one the ADR already relies on.

**The reproducibility caveat — a real gap, filed rather than absorbed.** §10.6 measured that the census is **not** in the deployed coordinator image: `docker exec aware-2-coordinator test -f /app/scripts/chain-depth-census.js` → ABSENT; `/app/scripts` does not exist. The ACS branch's `Dockerfile.coordinator` carries the census `COPY` only in the **build** stage (line 97) and the **runtime** stage copies only `/build/src`, `/build/node_modules`, `/build/rl-pipeline`, `/build/db`. The runtime-stage fix (`0c4eed67`, branch `fix/adr-080-census-in-runtime-image-t_28717dec`) is **not** on the ACS branch (`git merge-base --is-ancestor 0c4eed67 feat/acs-intervention-surface-t_fc1cd412` → NO). **Consequence:** the acceptance measurement above was run by `docker cp`-ing the script into the running container — a procedure a reviewer cannot reproduce from the image alone, and one that means "the census ships in the coordinator image" is currently **false** on the deployed stack. Two ways to close it, both cheap: (i) land `0c4eed67` (or its content) on the ACS branch, giving the runtime stage the census; or (ii) run the census from a host-side checkout against the container's volume path. **Recommendation: (i)** — one `COPY --from=build` line — because §7's reversibility story already assumes the census is in the image, and §7's reversal cost ("one image rebuild to remove it") only makes sense if the census is in fact there. This is filed as a separate follow-on card; it is **not** part of (d2), and (d2)'s acceptance measurement can be run host-side in the meantime.

**The measurement is cheap enough to be a gate, not a report.** The census took 1,853 ms over 322,829 records / 185,856,649 B. At the current rate that is well inside a deploy gate; at retention scale (§6.1, 2555 days) it is not, which is why §6.1's bounded-window mitigation exists.

## 10.5 Is (d) sufficient, or is (c) still required?

**Both, and they are not the same work.** The measured facts, in order:

1. **The coordinator can now chain without any mount change.** ADR-094 put `src/compliance` and `src/api` in the coordinator image, and the coordinator already holds the writable audit mount. So the *capability* (d) was chosen for is now resident in the right place — (d2) alone can populate the metric. **Option (c) is NOT required to make the metric non-empty.**
2. **But (c) is still required for the *annotation* population, and only (c) populates it.** The annotation arm is AST10/ATLAS/MCP-Top-10 records whose parent is the source event (`atlas-mapper.js:728`: `parentDecisionId: ann.sourceDecisionId`). Those mappers run on the **gateway** image (`aware-2-gateway` carries `src/compliance`, measured), whose audit mount is `rw=false` (measured). The coordinator's copy of the mappers cannot see the gateway's traffic. So (c) — routing annotation writes to the coordinator's `POST /api/audit/log` over HTTP — remains the only route to the **annotation** arm, and it remains the change that carries the security review.
3. **A second, independent reason (c) is still needed: the toggles are OFF.** Measured on the deployed coordinator: no `AWARE_AST10_ANNOTATION_ENABLED`, no `AWARE_ATLAS_ANNOTATION_ENABLED` in `env`; no `enableAST10Annotation` / `enableATLASAnnotation` string anywhere in the deployed `/app/src`. Even with a writable mount and a live mapper, the annotation branch does not fire until an operator flips the toggle. **A toggle flip is not (c)**, and it is a strictly cheaper first step than (c) — but it only makes sense once (c) exists, because on the gateway the mapper's write fails with `EROFS` regardless of the toggle.
4. **A third reason, and the strongest: (d2) alone chains only the coordinator's own dispatches.** The gateway's dispatch traffic — the majority of the tool-call surface — is invisible to (d2). A chain whose every link is a coordinator-side `tool_dispatch` does not represent the system; it represents one branch of it. (c) is what makes the chain cover the gateway's traffic too.

**Recommendation, in the ADR's own order.** **(d2) → (c), unchanged, with (d2)'s subject corrected.** (d2) is the cheapest non-empty population: no mount change, no image change, no new service, no security review, three edits across two files. (c) is the durable population, and it carries the security review it deserves. The *ordering* is what §5 got right; the *scope of (d)* is what it got wrong.

**On the MCP adapter specifically.** §10.2 concludes it should be **deferred, not wired**. Reasons, in order of weight: (i) there is no MCP traffic in the deployed stack to observe — the adapter would have nothing to observe, and the metric would stay empty even with a perfect parent id; (ii) making it real requires adopting or building an MCP client (the `nanobot` adapter is unmerged), which is a *build*, not a *wiring* — a different cost class from the one §5 costed; (iii) the MCP adapter's `parentDecisionId` has no natural parent either — a JSON-RPC envelope's natural parent is the tool-call decision that caused it, which is the same `tool_dispatch` record (d2) creates. **Once (d2) lands, the MCP adapter's parent problem is solved by construction** — the MCP observation would hang off the dispatch that triggered it. That is the argument for deferring (d): (d2) makes the MCP path a *smaller* change later, not a larger one.

**Is (d2) enough to justify keeping the metric?** Yes, with a stated limit. (d2) gives the metric a real, structurally meaningful population: dispatch records chained under the receipt that authorised them, with depth 1, and — as (c) lands — annotation records chained under their source dispatch, with depth 2. `depthMax` becomes interpretable (it moves off 0), `chainedShare` becomes non-zero, and `danglingCount` becomes a live chain-health signal rather than a vacuous 0. The limit, stated plainly: **a depth-1 chain under a receipt is a shallow hierarchy, not a deep one.** The metric measures lineage, and lineage is what the system actually has. A metric whose population is real but shallow is still a metric worth keeping; a metric whose population is empty is a number that only reads like a measurement. (d2) is what makes the difference. (And per §10.4.1, `depthP95` will stay at 0 for a long while — the population is real, but the metric's own tail statistic does not yet describe it.)

## 10.6 Re-measurement of §7 (the census is not in the deployed image)

Recorded here because §7 is the reversibility section and it now carries a false statement about the deployed stack.

§7 says the census is copied into the coordinator image and that removing it needs a rebuild. Measured 2026-12-10:

| Probe | Result |
|---|---|
| `docker exec aware-2-coordinator test -f /app/scripts/chain-depth-census.js` | **ABSENT** |
| `ls /app/scripts` in the deployed coordinator | **no such directory** |
| deployed `/app` top level | `config, db, node_modules, package.json, rl-pipeline, src` — no `scripts`, no `docs` |
| ACS branch `Dockerfile.coordinator` build stage | `COPY scripts/chain-depth-census.js ./scripts/chain-depth-census.js` (line 97) ✓ |
| ACS branch `Dockerfile.coordinator` runtime stage | `COPY --from=build … /build/{node_modules,src,rl-pipeline,db}` only — **no `/build/scripts`** ✗ |
| is `0c4eed67` (the runtime-stage COPY fix) on the ACS branch? | **NO** |
| is `0c4eed67` on `github/main`? | **NO** (`git ls-tree github/main scripts/` shows the census present in the *tree*, but the runtime-stage COPY is not in `github/main`'s Dockerfile either) |

**Honest statement:** the census is a **host-side tool** in the deployed topology. §7's "one image rebuild to remove it" is therefore a claim about a state the deployed stack is not in. §10.4 records the reproducibility consequence and the recommendation (land the runtime-stage COPY). This is filed as a separate follow-on card and is **not** part of (d2).

## 10.7 What this addendum does not establish

- **Not verified:** that the ACS `pre_tool_call` surface carries *meaningful* traffic in production. Measured: 173 live `tool_dispatch` records, of which 172 are `runtime_error:policy_invocation_failed`. The chain (d2) would create would be a chain of **denied** calls. That is legitimate evidence (§10.3) but it is not evidence that the tool-call pipeline works.
- **Not verified:** that the receipt record would validate against `src/acs/schemas/interception-record.schema.json` when written through `wireEvidenceTrail` in the deployed image. The schemas ARE in the deployed image (`/app/src/acs/schemas/` — 9 schema files, measured), and ADR-094 §5 lists "schemas not in the coordinator image" as failure mode 1, and §3 item 4's preferred remedy (relocate under `src/acs/schemas/`) is what was actually done, so this risk is closed for the *deployed* tree — but the receipt *write* path itself has never executed in production (0 `acs_receipt` records in 322,829). The first execution is the first test.
- **Not verified:** the behaviour of the census under the chain growth implied by (d2). (d2) adds one `acs_receipt` + one `tool_dispatch` per ACS tool-call evaluation. At 173 live dispatches over the measured window that is a small increment; at production dispatch volume it is a proportional one. §6.1's O(n)-per-run cost is unchanged in shape and grows in magnitude.
- **Not verified:** whether `POST /api/audit/log` (`src/coordinator/http-server.js`, the option-(c) endpoint) is reachable from the gateway in the deployed compose network, and what auth it carries. This is unchanged from §9's first open item. It gates (c), not (d2).
- **Out of scope:** the RLT framing this metric was derived from. This record deliberately carries no RLT claim.

## 10.8 Note on numbering

This addendum is a **section of ADR-080**, not a new ADR, so it takes no number. The number census (`node scripts/adr-number-census.js --json`) shows **no `ADR-096`** in any live ref and `docs/adr/ADR-NUMBER-RESERVATIONS.md` carries **no active reservations**, so `ADR-096` was free had a new record been needed — but a new record would have been the wrong shape: this is a specification of an option **already recommended** by §5, and §5's recommendation is now corrected in place (§10.5) rather than superseded by a sibling document. Correcting the recommendation where it is made is the only way a reader of §5 alone is not misled.
