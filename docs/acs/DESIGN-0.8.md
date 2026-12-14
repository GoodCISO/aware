# Design: AWARE ACS adapter → Agent Hooks 0.8

**Branch:** `feat/agent-hooks-0.8` (cut from `feat/acs-support`, which is
`e70974c5` — the branch is 1 release commit ahead and shares the tree).
**Spec:** Agent Hooks 0.8, released 2026-12-10. It supersedes ACS
v0.3.1-beta §4, §13, §14, §17, §18. ACS becomes one interceptor under it.
**Feasibility:** see `STEP0-FEASIBILITY.md`. The TS SDK (0.1.0-beta.4) runs
the 0.1 suite only; the 0.8 vectors are executed through the draft path
locally. **No §13.3 claim is made from this work.**

## Architecture

The existing adapter is a **policy engine wrapped in an AGT-shaped host
session**. 0.8 requires a **host** that composes *two* interceptors — the
AWARE engine and the ACS manifest — under a composition profile. So the
migration adds a host layer above the existing engine rather than rewriting
the engine:

```
AcsHostSession (0.8 host)
  ├─ composition: sequential/first_deny, on_approval: stop
  ├─ interceptor[0]  AwareEngineInterceptor   (existing AcsDecisionEngine)
  ├─ interceptor[1]  AcsManifestInterceptor   (existing PolicyBridge)
  ├─ on_error: deny (default) · timeout 5000 ms · fail-safe table (§4.5)
  └─ record: §10.3 InterceptionRecord → existing hash chain (verifyChain)
```

Modules added under `src/acs/host-hooks/`; existing modules keep their
behaviour where the spec allows it and are migrated where it does not.

| Module | Responsibility | Spec |
|---|---|---|
| `reasons.js` *(exists, uncommitted)* | 13 `host_error:*` + `host_warning:control_failed`, prefix rules | §11, §11.1 |
| `identity.js` *(exists, uncommitted)* | jcs-sha256 (RFC 8785), §10.2 projection, L2/L3 stripping, int64 domain | §10.1, §10.2, §4.3 |
| `wire.js` *(new)* | §4 request construction, §5 response validation, §4.5 open members + fail-safe table | §4, §5, §4.5 |
| `transform.js` *(new, host-hooks)* | whole-member replacement, validate-candidate-before-commit | §5.1.2.4 |
| `compose.js` *(new)* | two-interceptor composition, severity aggregation, on_approval stop, on_error, timeout, no_interceptor | §7.2–§7.6, §6.3 |
| `host-session.js` *(new)* | `AcsHostSession` 0.8 surface: 8 points, block propagation, evaluate_only, startup/shutdown | §3, §6, §8 |
| `record.js` *(new)* | §10.3 projection → hash chain | §10.3 |

## What changes in existing modules

- **`fail-closed.js`** — today it only accepts `runtime_error:*` reasons from
  the pinned ACS `reserved-reasons.json`. Under 0.8 the *interceptor* must
  never emit `host_error:*`, and the *host* synthesizes only the 13 §11
  reasons. The module is split: the interceptor-side constructor keeps
  emitting interceptor reasons (never `host_error:`), and a new
  `hostDeny(reason)` in `host-hooks/` accepts only the §11 set. The
  `runtime_error:*` vocabulary is retired from the wire; the mapping to
  `host_error:*` is explicit per call site, not a prefix swap.
- **`transform.js`** — today it implements the ACS `{path, value}` grammar
  with `$target` roots. §5.1.2.4 **retires that grammar** ("No automatic
  path-to-whole-value conversion is defined"). The ACS manifest transform
  body is translated at the ACS interceptor boundary into a whole-member
  replacement, or rejected with `host_error:transform_invalid`.
- **`receipt.js`** — today: identity provider **null**, profile
  `sequential/run_all`. Under 0.8: provider `jcs-sha256`, profile
  `sequential/first_deny` with `on_approval: stop`. The record builder moves
  to `host-hooks/record.js`; `buildDecisionRecord` (hash-chain embedding)
  is retained unchanged so `verifyChain()` still passes.
- **`index.js`** — exports the new host surface; existing exports retained.

## Declared surface (§13.1)

`model_calls`, `tool_calls`; `int64_json: false`; `buffered_output: true`;
`sequential`/`first_deny`; `jcs-sha256`; `tool_seam_host_error: continue`;
`on_error: deny`.

Applicable vectors: those requiring only `model_calls`/`tool_calls`, plus
`host_declaration` vectors (a declaration document is a deliverable).
Skipped with reason: `int64_json` (2), `bigint_json` (1),
`incremental_output` (4).

## Fail-closed discipline (unchanged, now spec-backed)

- Tests first for every fail-closed path.
- A catch block never returns `allow`; the source scan in
  `scripts/verify-acs-conformance.sh` is kept and extended.
- `on_error: continue` is **not** enabled: a failed interceptor denies
  (§6.3), with no principal notice needed because nothing is substituted.

## Prior uncommitted work (kept, fixed)

`docs/acs/schemas/agent-hooks-0.8/` (25 vendored 0.8 schemas, genuinely 0.8
by `$id`), `src/acs/host-hooks/{reasons,identity}.js`,
`test/unit/acs/host-hooks-identity.test.js`. Two defects found and fixed in
this work: L2/L3 stripping (§10.2) and RFC 8785 number serialization.

## Commit discipline

Branch `feat/agent-hooks-0.8`; every commit message cites the spec section.
Stop before merge, tag, release, publish, and any public post.
