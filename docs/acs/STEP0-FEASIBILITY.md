# Step 0 — Feasibility: can the TS SDK run the 0.8 CTK?

**Date:** 2026-12-12 · **Branch:** `feat/agent-hooks-0.8` (cut from `feat/acs-support`)
**Upstream cloned:** `github.com/responsibleai/agent-hooks` @ `b8f4440`
(`feat(rust): generate and validate ergonomic spec 0.8 contracts (#356)`)
**Spec:** Agent Hooks 0.8, released 2026-12-10 (`responsibleai.github.io/agent-hooks/spec/`)

## Verdict

**The TS SDK (0.1.0-beta.4) cannot run the `conformance/0.8` vectors as a
conformance claim today.**

The 0.8 vectors exist (117 files, AH-CTK-001…189 with gaps, all
`introduced_in: 0.8`) and the draft runner machinery exists. What does not
exist is any **released** SDK path that will run them and name
`agent-hooks/0.8` in a report:

- `sdk/typescript/package.json`: version `0.1.0-beta.4` (npm publishes
  `0.1.0-beta.3`). `src/index.ts` exports `SPEC_VERSION_0_1 = "agent-hooks/0.1"`;
  `src/declaration.ts` registers only `"agent-hooks/0.1"`.
- `conformance/HARNESS.md`: *"SDK CTK runs currently use `conformance/0.1/`
  and report against the released `agent-hooks/0.1` contract."*
- `conformance/CLAIMS.md`: *"The numbered `conformance/0.8/` suite is
  published with the specification and does not change the SDK test
  target."* and *"Every SDK runner refuses a report that names
  `agent-hooks/draft`."*
- `conformance/RUNNER.md`: *"The default SDK self-test runs only the 0.1
  suite; draft-only checks are selected separately."*

So the 0.8 suite is published **ahead of** its SDK runners. That is a
reasonable posture — spec 0.8 shipped 2026-12-10, two days ago — but it
means a claim cannot be minted by the official runner yet.

## What we do instead

Run the 0.8 vectors through the **draft path locally** (the brief's own
instruction): `conformance/draft/` (also 117 vectors) via the TS SDK's
`test:draft` script and its `./ctk` export, plus our own harness around
`AcsHostSession`. Report the results honestly:

- **No §13.3 claim is made.** A §13.3 claim names a *released* specification
  version through a runner that accepts it. Our local draft run is evidence,
  not a claim.
- `docs/acs/CONFORMANCE.md` will carry the §13.3 tuple with the required
  wording only as a **target statement**, explicitly marked as not yet
  claimable, until a released SDK runner accepts `agent-hooks/0.8`.

## What actually exists to use

| Asset | State |
|---|---|
| Spec 0.8 text | released 2026-12-10; `spec/0.8/AGENT-HOOKS-0.8.md` in the clone |
| Generated 0.8 JSON Schemas | **already vendored** in `docs/acs/schemas/agent-hooks-0.8/` (25 files, `$id` = `…/schema/v0.8/…`); reason enum has exactly the 13 `host_error:*` values |
| `conformance/0.8/vectors/` | 117 vectors (AH-CTK-001…189, non-contiguous) |
| TS SDK `./ctk` | assertion engine + `runVectors` + `ReferenceHarness`; 0.1-bound |
| Golden identity fixtures | vendored, but declare `spec: agent-hooks/0.1` — see below |

## Two defects found in the prior (uncommitted) attempt

These were in the working tree of `/private/tmp/aw-ah08` before this session.
They are kept and fixed, not discarded.

1. **L2/L3 stripping missing (G-05).** `contextIdentity()` hashes the whole
   context. §10.1 requires optional fields (trace, budgets, agent.name,
   session.started_at/turn, extensions) to be stripped before hashing, so
   G-05 and G-05b must produce the **same** identity. 16 of 18 golden
   fixtures pass today; G-05 fails on exactly this.
2. **RFC 8785 numbers (G-15).** `9.999999999999997e+22` canonicalizes to
   `9.999999999999996e+22` in the fixture — a shortest-round-trip
   discrepancy that must be understood against ECMA-262 `Number::toString`
   rather than papered over.

The fixture's `spec: agent-hooks/0.1` is itself a finding: golden vectors
generated for 0.1 may not encode 0.8's stripping rules. They are used as
evidence, with the 0.8 spec text as the authority where they conflict.

## Declared surface (per the brief)

`model_calls`, `tool_calls`; `int64_json: false`; `buffered_output: true`;
`sequential` / `first_deny`; `jcs-sha256`; `tool_seam_host_error: continue`;
`on_error: deny`.

Applicable vectors: those requiring only `model_calls`/`tool_calls`
(49 / 78 of 117). Vectors requiring `host_declaration` (43) also apply,
since a declaration document is part of the deliverable. Vectors requiring
`int64_json` (2), `bigint_json` (1) and `incremental_output` (4) are out of
surface and are **skipped with reason**, per §13.1.
