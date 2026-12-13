# ACS conformance statement — Agent Hooks 0.8

**Status: TARGET STATEMENT — no §13.3 claim is made yet.** See §13.3
disposition below. This document records the claim tuple AWARE will cite
once a released SDK runner accepts `agent-hooks/0.8`, and the evidence
gathered toward it through the draft path.

**Subject:** the ACS adapter in `src/acs/`, as a host under Agent Hooks,
on branch `feat/agent-hooks-0.8` (cut from `feat/acs-support`).

**Pinned upstream:** Agent Hooks **0.8** (released 2026-12-10),
`github.com/responsibleai/agent-hooks` @ `b8f4440`; generated 0.8 schemas
vendored under `docs/acs/schemas/agent-hooks-0.8/` (drift-pinned, see
`test/unit/acs/schema-drift.test.js`).

## The claim tuple (§13.3) — target, not yet claimable

```
(framework, adapter-version, spec-version, capabilities, profiles,
 identity-provider, sdk-lang@sdk-version)
=
(aware-acs, 2.12.4+agent-hooks-0.8 (unreleased branch),
 agent-hooks/0.8,
 [model_calls, tool_calls],
 [sequential/first_deny],
 jcs-sha256,
 typescript@0.1.0-beta.4 (draft runner only))
```

Posture declarations (§13.1, §13.3): `tool_seam_host_error: continue`;
`on_error: deny` (document default; no binding declares `continue`);
`buffered_output: true`; `int64_json: false`.

**Wording that MAY be used when a claim becomes claimable** (and only
then, with the CTK report attached):

> AWARE's ACS adapter **passes the Agent Hooks 0.8 CTK for the declared
> surface** (`model_calls`, `tool_calls`; sequential/first_deny;
> jcs-sha256; tool_seam_host_error continue; on_error deny).

It must **not** say "compliant" or "certified" — §1.4: conformance is
not a security certification, and a pass attests only that the adapter
honours verdicts through the points it wires.

## Why no claim is made today (§13.3 disposition)

A §13.3 claim names a **released** specification version through a runner
that accepts it. The only SDK runner that executes the 0.8 vectors today
is the **draft** runner (`conformance/draft/`), and every SDK runner
refuses a report naming `agent-hooks/draft` (`conformance/CLAIMS.md`,
RUNNER.md). Running the vectors through the draft path locally is
therefore **evidence, not a claim**. Full analysis:
`docs/acs/STEP0-FEASIBILITY.md`.

The draft-path run (`docs/acs/CTK-REPORT-0.8.md`,
`docs/acs/ctk-report-0.8.json`, reproduced by `npm run verify:hooks --json`):

- **52 passed, 0 failed, 65 skipped** of 117 0.8 vectors.
- Skips are declared-surface exclusions (compositions other than
  sequential/first_deny+stop, `int64_json`/`bigint_json`,
  `incremental_output`), the 43 `host_declaration` vectors (the shipped
  SDK loader refuses every draft declaration document — 42/43 fail
  identically under upstream's own ReferenceHarness; upstream version
  skew, recorded in the CTK report), and one named exclusion
  (AH-CTK-099, where the draft runner's `echo_recomputed` uses 0.1
  identity semantics that cannot match a conformant 0.8 host).

This tuple becomes claimable when a released SDK runner accepts
`agent-hooks/0.8`. At that point: re-run, attach the report, and replace
this section's status line. Nothing else in the tuple changes.

## What the adapter does (the host, §6–§8)

`AcsHostSession` (`src/acs/host-hooks/host-session.js`) is the 0.8 host:
it wires all eight §3 points, composes the AWARE engine and the ACS
manifest as two interceptors under `sequential/first_deny` with
`on_approval: stop` (§7.4, §7.6), applies transforms by whole-member
replacement with validate-before-commit (§5.1.2.4), consults the approval
seam under the §9 echo rule (identity over the redacted context when a
redactor is registered), bounds every binding at 5000 ms (§6.3), and
writes one payload-free §10.3 record per emission into AWARE's existing
hash chain (`verifyChain()` passes; the Ed25519 agent identity is kept
separate from the §10.1 context identity).

Fail-closed discipline, unchanged and now spec-backed: tests first for
every fail-closed path; no catch block returns `allow` (enforced by the
recursive source scan in `scripts/verify-acs-conformance.sh`, check 6);
`on_error: continue` is not declared.

## Evidence

| Claim element | Proven by |
|---|---|
| Wire contract, §4.5 fail-safe table | `test/unit/acs/host-hooks-wire.test.js` |
| Reasons, host/interceptor boundary (§11) | `test/unit/acs/host-hooks-reasons.test.js` |
| Transforms, whole-member (§5.1.2.4) | `test/unit/acs/host-hooks-transform.test.js` |
| Composition, host obligations (§6–§9) | `test/unit/acs/host-hooks-host.test.js` |
| jcs-sha256 identity, §10.2 projection, int64 domain | `test/unit/acs/host-hooks-identity.test.js` |
| §5.3 evidence cap; §10.3 record projection | `test/unit/acs/host-hooks-evidence.test.js`, `host-hooks-evidence-bound.test.js` |
| Vendored 0.8 schemas match pinned hashes | `test/unit/acs/schema-drift.test.js` |
| CTK (draft path): 52 pass / 0 fail | `docs/acs/CTK-REPORT-0.8.md`, `npm run verify:hooks --json` |
| Full gate incl. no-catch-returns-allow scan | `scripts/verify-acs-conformance.sh` (7 checks) |
