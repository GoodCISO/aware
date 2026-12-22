# Agent Hooks 0.8 CTK report — AWARE ACS host (draft path)

**Date:** 2026-12-13 · **Branch:** `feat/agent-hooks-0.8`
**Harness:** `harness/acs-harness.mjs` around `AcsHostSession`
(`src/acs/host-hooks/host-session.js`)
**Runner:** `@responsibleai/agent-hooks` TS SDK `0.1.0-beta.4`
(`sdk/typescript`, `dist/ctk`), vectors from `conformance/draft/vectors`
**Machine-readable results:** `docs/acs/ctk-report-0.8.json`
(`npm run verify:hooks --json`)

## No claim is made

The SDK has **no released 0.8 runner**: `conformance/HARNESS.md` states SDK
CTK runs use `conformance/0.1/` and report against `agent-hooks/0.1`, and
`conformance/CLAIMS.md` states every SDK runner refuses a report naming
`agent-hooks/draft`. The 0.8 vectors were therefore executed through the
**draft path locally**, per STEP0-FEASIBILITY.md. This report is **evidence,
not a §13.3 claim**. `docs/acs/CONFORMANCE.md` records the §13.3 tuple as a
target statement only.

The 0.8 and draft vector sets are identical except `introduced_in` and the
declaration `spec` string (verified by diffing all 117 pairs; the 41 deltas
are declaration documents naming `agent-hooks/0.8` vs `agent-hooks/draft`).
So this run executed the 0.8 vectors.

## Result: 52 passed, 0 failed, 65 skipped (117 total)

| Part | Pass | Fail | Skip |
|---|---|---|---|
| (none) | 14 | 0 | 0 |
| approval_seam | 8 | 0 | 0 (+1 named exclusion, below) |
| composition/parallel_strictest | 0 | 0 | 4 |
| composition/parallel_unanimous | 0 | 0 | 2 |
| composition/sequential_first_deny | 0 | 0 | 2 |
| composition/sequential_run_all | 0 | 0 | 5 |
| declaration/bindings | 0 | 0 | 3 |
| declaration/load | 0 | 0 | 14 |
| declaration/refusal | 0 | 0 | 12 |
| enforcement/deny | 1 | 0 | 0 |
| enforcement/evaluate_only | 1 | 0 | 0 |
| enforcement/isolation | 0 | 0 | 1 |
| enforcement/post_action_deny | 2 | 0 | 0 |
| fail_closed/verdict_gate | 1 | 0 | 0 |
| failure_posture/continue | 0 | 0 | 9 |
| failure_posture/deny | 0 | 0 | 5 |
| identity_provider | 2 | 0 | 3 |
| record/decided_by | 1 | 0 | 0 |
| record/projection | 1 | 0 | 0 |
| streaming/incremental | 0 | 0 | 4 |
| typed_contract/allow | 1 | 0 | 0 |
| typed_contract/deny | 3 | 0 | 0 |
| typed_contract/extensions | 1 | 0 | 0 |
| typed_contract/invalid_response | 2 | 0 | 0 |
| typed_contract/transform | 6 | 0 | 0 |
| typed_contract/unknown_decision | 1 | 0 | 0 |
| typed_contract/unknown_member | 1 | 0 | 0 |
| typed_contract/verdict_invalid | 5 | 0 | 0 |
| verdict/warnings | 1 | 0 | 0 |

## Declared surface (§13.1)

`model_calls`, `tool_calls`; `int64_json: false`; `buffered_output: true`;
`sequential/first_deny` with `on_approval: stop`; `jcs-sha256`;
`tool_seam_host_error: continue`; `on_error: deny` (document default; no
binding declares `continue` in the field-based run).

## Skipped vectors, by reason (65)

| Count | Reason |
|---|---|
| 43 | `host_declaration` capability not declared — see below |
| 6 | composition `sequential/run_all` outside declared surface |
| 4 | composition `parallel/strictest` outside declared surface |
| 4 | `incremental_output` not declared (surface is buffered) |
| 2 | composition `parallel/unanimous` outside declared surface |
| 2 | composition `sequential/first_deny` with `on_approval: resume` outside declared surface (`stop` declared) |
| 2 | `int64_json` not declared |
| 1 | `bigint_json` not declared |
| 1 | AH-CTK-099 named exclusion — see below |

### Why `host_declaration` vectors are skipped (43)

The shipped SDK's declaration loader **refuses every draft declaration
document**: `declaration_error:version_unsupported: /declaration: declaration
is missing; accepted: agent-hooks-declaration/1.0, agent-hooks-declaration/1.1`.
Measured: **42 of 43 declaration vectors fail identically under the SDK's
own ReferenceHarness.** That is upstream version skew (native core
`0.1.0-beta.4` vs the draft vector documents, which carry no `declaration`
version member), not a host defect. To make this concrete rather than
asserted:

```
$ (cd sdk/typescript && node -e '…runVector(ReferenceHarness(draft), AH-CTK-120)…')
AH-CTK-120 ref: fail [ 'load.outcome == "refused", want "accepted"
  (declaration_error:version_unsupported: /declaration: declaration is missing; …)' ]
```

Our harness implements `setupDeclared` (the loader runs, refusals propagate
as `DeclarationError`, bindings resolved through the registry kinds), so it
behaves identically to the reference harness on these vectors. Declaring the
capability would convert 43 honest skips into 42 upstream-caused failures.
**Action for upstream:** either the draft vector documents gain a
`declaration` member, or the loader accepts their absence.

### Why AH-CTK-099 is excluded (1)

AH-CTK-099 (`§9` redaction seam) uses the draft runner's `echo_recomputed`
mechanism: the scripted resolver **recomputes** the context identity with the
draft (0.1-shaped AgentContext) projection — including `sequence`, `agent`,
`session`, `target` — and echoes it. A conformant 0.8 host computes §10.2
identity over the Request projection (`spec`, `timestamp`,
`interception_point`, conditional fields; §4.1 has no
sequence/agent/session/target in 0.8). The two identities differ by
construction (verified over an identical draft ctx: ours `6fe5…` vs native
`5856…`). No presentation choice lets a correct 0.8 host pass this vector
through the draft runner. Our redaction semantics are nonetheless correct
per §9 (identity over the redacted context; record identities unaffected)
and covered by `host-hooks-host.test.js`.

## Spec ambiguities found

1. **§10.2 projection scope (identity).** §10.2 defines `ctx_rc` as "exactly
   the fields marked required in the per-point `*Request.json` schemas".
   In 0.8 those are `spec/timestamp/interception_point/<conditional>`. But
   the *golden identity vectors* and the shipped native `contextIdentity`
   include `sequence`, `agent{id,framework}`, `session{id}`, `target` —
   the 0.1 required core. §4.1 of 0.8 ("Context metadata carries no
   identity", required core of three fields) supports our reading; the
   golden fixtures (generated for 0.1) support the other. We follow the
   0.8 text. **Consequence:** a 0.8 host's identities are not comparable to
   0.1 golden vectors, and `echo_recomputed` (§9 tests) cannot match across
   the version boundary. Upstream should state explicitly whether the
   projection is over Request-required fields or AgentContext-required
   fields, since §10.2's wording ("fields marked required in the
   *Request.json schemas") and the golden vectors disagree.

2. **Declaration version member.** Draft declaration vectors omit the
   `declaration` contract-version member that the shipped loader requires.
   Either the vectors or the loader is wrong; STEP0 records the measured
   disagreement.

3. **`spec` string in identities.** Because `spec` is in the §10.2
   projection, an identical context named `agent-hooks/draft` and
   `agent-hooks/0.8` has two identities. This is correct per §10.2 but
   means draft-path evidence can never be re-labelled as 0.8 evidence by
   string substitution alone — one more reason no claim is made here.

## How to re-run

```sh
# requires a built SDK (one-time):
#   (cd <agent-hooks>/sdk/typescript && pnpm install && pnpm build)
AGENT_HOOKS_SDK=<path-to-sdk/typescript> npm run verify:hooks --json
```

`scripts/verify-acs-conformance.sh` check 7 runs the same when an SDK build
is resolvable, and reports otherwise that the CTK was not run.
