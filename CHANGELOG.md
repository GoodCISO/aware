# Changelog

All notable changes to AWARE Evolution are documented here.

## [2.12.6] — 2026-12-13

**ACS host migrated to Agent Hooks 0.8** (`feat/agent-hooks-0.8`, six commits,
merged onto `main`). The 0.8 wire contract (§4–§5), the 13 `host_error:*`
reason codes plus `host_warning:control_failed` (§11), whole-member transforms
with validate-before-commit (§5.1.2.4), jcs-sha256 identity and §10.3 records
into the hash chain (§10), and the declared composition surface — sequential,
first_deny, on_approval `stop`, `int64_json: false`, `buffered_output: true`,
5000 ms timeout, on_error deny (§6) — are implemented under
`src/acs/host-hooks/` and exported from `src/acs/index.js`.

Conformance evidence: the new CTK harness (`harness/acs-harness.mjs`, run by
`npm run verify:hooks`) passes **52 of 52 applicable Agent Hooks 0.8 vectors**
through the SDK's shipped draft runner, with the 65 inapplicable vectors
skipped for named reasons (43 declaration vectors refused by upstream loader
version skew — measured failing identically under upstream's own reference
harness; 21 outside the declared surface; AH-CTK-099's draft identity
recomputation, which cannot match a conformant 0.8 host). **No §13.3 claim is
made**: the shipped SDK has no released 0.8 runner. `docs/acs/CONFORMANCE.md`
carries the claim tuple as a target statement; `docs/acs/CTK-REPORT-0.8.md`
records the full per-part evidence and the spec ambiguities found.

Also: the conformance gate's issue-#83 source scan is now recursive — it
previously did not cover `src/acs/host-hooks/` at all — and the gate gained a
CTK check (7) that runs when an Agent Hooks SDK build is present.

## [2.12.5] — 2026-12-10

**The first release published by trusted publishing.** v2.12.4 was cut as a
GitHub Release and never reached the npm registry, because the long-lived
npm token had been revoked and the replacement was still pending. This
release is published by GitHub Actions OIDC, so there is no token to store,
rotate or leak. (See `.github/workflows/publish.yml`.)

Everything between `v2.12.4` and here, in the order it landed:

### Added

- **Effect verification** (`src/policies/effect-verifier.js`, ADR-084) — the
  diagnostic that compares the state a tool call was *intended* to change
  with the state it actually produced, and reports the **difference**, not
  merely a verdict. A successful tool call is not treated as proof that its
  intended effect occurred. The pre-call snapshot is captured *before*
  execution, and the delta + direction are written into the chain record.
  The verifier is versioned (`VERIFIER_VERSION`, currently 1.3.0) and the
  version reaches the record, because the meaning of a fingerprint changed
  three times in this release and old records must remain interpretable.
- **The proxy is wired into a runtime path** (`feat(policies)` #59) — the
  tool-observation proxy now sits on a real code path, so the observation
  evidence it produces is actually emitted. This is what makes the
  capability register's claim true rather than merely honest.
- **The post-quantum capability is measured, not asserted**
  (`src/agents/pqc-capability.js`, ADR-085) — a probe generates and
  round-trips ML-DSA-44/65 and ML-KEM-512/768, and signs and verifies under
  PS256, EdDSA and ML-DSA-65 through `jose`. `postQuantumReady` is derived
  from the probe, never hardcoded. AWARE is **not** post-quantum today; the
  posture document states that plainly, with the audit chain's SHA-256
  digest called out as not yet digest-agile.

### Fixed

- **Wildcard CORS on `src/server.js`** — `app.use(cors())`, which reflected
  any origin in front of authenticated endpoints, is now an explicit
  allowlist. This sat on the local Gitea mirror for two days while
  `github/main` still ran the wildcard, and no automated check noticed;
  the repository now has its own CI.
- **The attestation service now verifies the token signature** (#44).
- **The version reaches the chain record** (#45) — a record's verifier
  version is what makes an old digest interpretable, and `1.0.0` must
  never be reused.
- **Three defects in the pre-push hook** (#39, #49): it scanned nothing
  and reported PASS when the diff base was the local SHA; it scanned the
  pushed tree once per file instead of once; and it blocked pushes on
  files the push DELETED, which is how the hook was training everyone to
  bypass it.
- **Private documents kept out of the public repo and the package** — the
  guard that exists because 2.12.0 published 27 uncommitted files to npm
  from a working tree, including investor materials.

### CI

- **`ci.yml`** — this repository now has its own CI, gated on a regression
  against a measured baseline. Until now the only automated check on the
  shipping remote was GitHub's default CodeQL.
- **`publish.yml`** — publishing by OIDC trusted publishing, gated on the
  publish guard and on the same regression gate as CI.

## [Unreleased] — Post-quantum cryptographic posture

**Kanban:** t_74f5b5d8
**Document:** `docs/pqc-posture.md`

### Added

- **`docs/pqc-posture.md`** — a public, dated statement of AWARE's post-quantum
  cryptographic position: the primitives actually in use (with `file:line`
  citations), the quantum-threat assessment, the migration path and its
  calendar against EO 14412 / OMB M-26-15 / the NCSC timelines, and — in a
  section of its own — **what AWARE does not do and does not claim**.

  Every primitive, path, line number and measurement in it was read from, or
  run against, the code at the commits named in the document's header. All
  nine cited paths and every `file:line` citation were verified against
  `main` before this was proposed.

  The document states plainly that **AWARE is not post-quantum today**, and
  that the audit chain's SHA-256 digest is **not yet digest-agile**. A
  posture document that only lists strengths is not useful.

### Also

- **`package.json`** — adds `jose` (`^6.3.0`) as a dependency, alongside
  `jsonwebtoken` (which remains the signing library). MIT, 416 KB, and a leaf
  with zero transitive dependencies. This makes the ML-DSA path reachable
  rather than blocked: `jsonwebtoken@9.0.3` has a closed algorithm enum with
  no ML-DSA and no EdDSA, which is why ADR-088 chose `PS256` and recorded
  that it "is **not** post-quantum".
- **`src/agents/pqc-capability.js`** — the single place where the platform's
  post-quantum capability is **measured** rather than asserted. `postQuantumReady`
  is derived from the probe, never hardcoded.
- **`docs/adr/ADR-085-aware-jose-pqc-adoption.md`** — the decision, the
  measurements, and what the decision does not buy.

## [Unreleased] — Post-quantum capability probe and the `jose` adoption

**Kanban:** t_19f532ac
**ADR:** `docs/adr/ADR-085-aware-jose-pqc-adoption.md`

### Added

- **`src/agents/pqc-capability.js`** — the single place where the platform's
  post-quantum capability is **measured** rather than claimed.
  - `probeNodeCrypto()` — generates and round-trips `ml-dsa-44`, `ml-dsa-65`,
    `ml-kem-512`, `ml-kem-768`. A capability that generates but does not
    round-trip is reported as not verified.
  - `probeJose()` — signs and verifies a JWS under `PS256`, `EdDSA` and
    `ML-DSA-65`.
  - `probePqcCapabilities()` — the combined report; `postQuantumReady` is
    **derived** from the probe, never asserted.
  - `declaredCapabilities()` — the synchronous declaration of the migration
    path: `HS256` today → `PS256` under ADR-088 → `ML-DSA-65` under the Phase 3
    trigger.

  **This is not a migration.** Nothing about how a token is signed changes. The
  agent path still signs and verifies with `jsonwebtoken` and HS256; the human
  path is untouched.

### Changed

- **`package.json`** — adds `jose` (`^6.3.0`) as a dependency. MIT-licensed,
  **416 KB**, and a **leaf** — it has no transitive dependencies of its own.
  `jsonwebtoken` is retained and remains the signing library today.

### Why

`jsonwebtoken@9.0.3` has a closed algorithm enum with no ML-DSA and no EdDSA,
which is why ADR-088 chose `PS256` and recorded plainly that it "is **not**
post-quantum". That premise is no longer true: `jose` carries ML-DSA-65 as a
JOSE algorithm, and `node:crypto` provides the primitive directly. The PQC path
is therefore a **dependency swap**, not a fork.

Adopting now makes the Phase 3 move a change to an algorithm list rather than a
change to the identity layer — and makes the capability demonstrable before a
customer asks, rather than after a procurement rule requires it.

### What it does not buy

`jose` does **not** fix ES256 signature malleability: a byte-different ES256
token with `s → n − s` is accepted by **both** `jose` 6.3.0 and
`jsonwebtoken` 9.0.3. That is a property of the mathematics, not of the
library. ADR-088's rejection of ES256 stands.

This change does not make the SHA-256 audit chain post-quantum, and does not
make a symmetric secret quantum-safe.
## [Unreleased] — private documents moved out of the repository and the package

**Kanban:** t_8793b6ef
**ADR:** ADR-086

### Security

- **The AWARE investor material now lives in a separate private repository, outside this tree.** `docs/investor/` (the seed-fund pitch markdown, the pitch deck in HTML, PDF and PPTX form, the deck builder, and the CSA AGM speaker submission) has moved to `~/src/aware-investor-private/`, whose remote is `alvin/aware-investor-private` on the local Gitea, created with `private: true` and verified by reading the flag back. This fixes both publication channels **by construction** rather than by exclusion list: no AWARE script, CI job or publish step can reach those files by relative path, because `npm pack` reads the working tree and the git tree no longer contains them.
- **`.gitignore` now excludes `docs/investor/`, `docs/design/` and `docs/private/`.** Before this change `docs/investor/` was merely *untracked* — nobody had run `git add` on it. Untracked is not excluded: one `git add docs/investor/` from any of the ~20 agents sharing this checkout, on any branch, would have published the pitch deck and the founder's employment history to this public Apache-2.0 repository, permanently, in git history. The exposure was one command away.
- **`docs/research/` is deliberately NOT ignored.** Two files under it are tracked in git on `origin/main` and are excluded from the npm tarball by `.npmignore` instead. That is the intended split — public in git, not shipped in the package.
- **`.npmignore` keeps `docs/investor/` as a backstop**, annotated to say so. If the material is ever copied back into the tree, npm must still refuse to ship it.
- **`scripts/publish-guard.mjs` records the resolution** in its header and keeps the historical file list, because that list is the worked example of why the guard exists and is what its own test asserts against.

### Fixed

- **The git channel had already failed, and is being repaired separately.** The planning document for this change asserted that git was "not currently leaking anything". Two independent Sentinel reviews measured otherwise, and re-measuring on 2026-12-03 from outside the repository confirmed it: the six files were committed on 2026-11-20 (`9196faa9`) and the branch `feat/effect-verification` reached the **public** GitHub remote. Re-measured on 2026-12-10, that branch has since been **deleted** and its branch-name URL returns `404`; the material is still served unauthenticated **by commit SHA** (`1dce5655`, `9196faa9`, both `200`) and **through PR #37** (closed, not merged). The same files are still served by the public Gitea repo `alvin/aware` on branch `feat/effect-verification-t_pixel` (`200`), and Gitea PR #28 is open and mergeable. The `.gitignore` rule above prevents recurrence; it cannot retract what is already published. Branch and PR remediation is recorded as open item 1 in ADR-086 and requires an operator decision because it is a destructive operation on a public remote.

### Known and accepted

- **`@goodciso/aware@2.12.0` is permanently public.** npm tarballs are immutable, `npm unpublish` only works within 72 hours and is refused for versions with dependents, and unpublishing would break the tag-to-tarball correspondence that `publish-guard` exists to guarantee. The tarball contains no credential — the secret scan found zero matches for private keys, bearer tokens, AWS access keys or Slack tokens — but it does disclose the founder's professional history, the commercial ask, the use of funds, and a conference submission. The same scan reported 142 `aware-host-path-disclosure` findings — host paths under the operator's home directory, and the absolute path of the operator's home folder — across 14 files, concentrated in ADR-062 and ADR-063. No credential rule fired, and no match pointed at a credential directory, but the tarball did disclose the author's home-directory layout and username. The paths themselves are not reproduced here, because writing them into this file would trip the same rule.
- **The accurate disclosure position**, if an investor or advisor asks: *"it was published by mistake in one historical release; the fix shipped in 2.12.1; the source of truth is now a private repository."* A claim of "never public" would be contradicted by the registry and by the public git branches.
- **The deck builder moved with the artefacts.** `build-pitch-deck-pptx.py` resolves its paths relative to its own directory by design, so it works unchanged from the private repository, but any future contributor must run it from there — not from `~/src/AWARE`.

## [Unreleased] — POST /v2/mandates (RiskMandate acceptance)

**Kanban:** t_ae57240e

### Added

- **`src/v2/mandates_handler.js`** — server-side handler for
  `POST /v2/mandates`, the contract in
  `docs/openapi.yaml#/paths/~1v2~1mandates`. Validates the
  `MandateCreate` schema hand-rolled against openapi.yaml (8 required
  fields, 3 enums, RFC3339 `expiry`, `underwriters.minItems: 1`,
  `additionalProperties: false` at root — a client that supplies a
  server-set field such as `grant_id` or `agent_constraint_tier` is
  rejected). Mounted under `/v2` in `src/api/index.js` after the
  bearer-auth gate, exactly like the sibling `POST /v2/tier-promotions`,
  so a request without a token gets 401 before it reaches the handler.
  Status paths: **201** (MandateResponse), **400** (malformed payload,
  `Error` shape with `error` + `details`), **409** (idempotency hit on
  `triggering_event_id` — the EXISTING grant is returned in the body so
  the client can reconcile), **503** (persistence unavailable — 201
  would be a lie without storage), **500** (write failed).
- **`src/db/mandates.js`** — `recordMandate(conn, mandate)` writer.
  Never throws: it returns a structured
  `{recorded, reason?, mandate?}` result so the request path stays
  intact. `triggering_event_id` is the idempotency boundary — the
  insert uses `ON CONFLICT (triggering_event_id) DO NOTHING` and a
  `23505` unique violation is the same reconciliation hit, so both
  paths return `{recorded: false, reason: 'duplicate', mandate}` and
  the handler answers 409 with the existing grant.
  `resolveAgentConstraintTier()` reads the tier off the triggering
  `aware_tier_promotions` row (a `tier_promotion` trigger) and falls
  back to **T0** when no tier can be evidenced — a Mandate response
  never asserts more autonomy than the evidence supports.
- **`db/migrations/007_mandates_audit_table.sql`** — forward
  migration for the `aware_mandates` table: `grant_id` (UUID, UNIQUE),
  `triggering_event_id` (TEXT, UNIQUE — the 409 guard), the wire-level
  Mandate fields, a tri-state `lethal_trifecta_flag` (NULL = not
  computed), and `agent_constraint_tier` (server-set, defaults to T0).
  Indexes for the three operator queries: lookup by triggering event,
  a principal's mandate history newest-first, and live expiry windows.
- **`src/db/index.js`** — re-exports the mandate writer and helpers
  from the db barrel.
- **Test suites** — `test/unit/api/mandates-handler.test.js` (59
  cases: every validation branch and every HTTP status path),
  `test/unit/api/mandates-mount.test.js` (7 cases: the route really
  is mounted in the real gateway behind the real bearer-auth gate,
  and the sibling `/v2/tier-promotions` endpoint is unaffected), and
  `test/unit/db/mandates.test.js` (32 cases: pure helpers, the writer's
  happy path, both duplicate paths, and every validation failure).

### Schema-rigor notes

- `openapi.yaml` v1.1.0 replaced `MandateResponse.ramm_level` (an
  integer 1–5 RM maturity level) with `agent_constraint_tier` (an
  AWARE T0–T4 constraint tier). The implementation follows the
  current spec: the response carries `agent_constraint_tier`.
  `ramm_level` is not emitted, and the CHANGELOG entry that still
  describes it is superseded by this one.
- `MandateCreate` requires 8 fields in the current spec;
  `control_ids` and `lethal_trifecta_flag` are OPTIONAL properties
  (they were listed as required in an earlier revision of the card
  body). The spec wins — a payload that omits them is valid.
- `MandateResponse` is `additionalProperties: false`, so the surrogate
  `id` column is not on the wire, and `lethal_trifecta_flag` is omitted
  when the stored value is NULL (the server does not assert a trifecta
  verdict it has not computed).
- Unlike `/v2/tier-promotions` (202, best-effort — "the server has
  recorded the event"), this endpoint's 201 means "durably recorded",
  so a DB outage is reported as 503 rather than a best-effort accept.

### Out of scope (follow-up cards)

- The RiskMandate API CLIENT — AWARE records acceptances; it does not
  call `riskmandate.ai`. (The RiskMandate tree was cancelled on
  2026-11-14, card `t_6ae9a5e7`.)
- The RM-side hook, the coordinator trigger logic, and UI
  mandate-history views.

## [Unreleased] — disclosure record generator (C1)

**This does not close the incident-disclosure gap.** It mechanises it at class granularity only.
The Nadella coverage audit's "❌ ABSENT" marking on incident disclosure stays in every external
description until specific-granularity (P-2) disclosure is reachable — which requires the C2
runtime-behaviour snapshots (`S-POLICY` / `S-TOOLS` / `S-KILL`) to be recording. See ADR-079 §4.

### Added

- **`src/disclosure/disclosure-record.js` — the disclosure record generator (C1).** Binds a
  `gap-tracker.js` gap and its `framework-mapper.js` control IDs to an `exportChain(fromId, toId)`
  window. The record carries the window verbatim — each record's `prevHash` and `hash` — so a
  recipient can **recompute** the hashes rather than trust AWARE's assertion. This is what makes it
  disclosure rather than a press release.
  - `verifyChainWindow(record)` recomputes every hash from the carried records and distinguishes
    **hash mismatch** (a record was altered) from **chain break** (a record was removed or
    reordered — a per-record hash check alone would not catch it).
  - The window's anchor is **declared, not verified**: the first record's `prevHash` points outside
    the window and is verifiable only when it is the genesis hash. `verifyFullChain()` is
    re-exported for the recipient who has the log file.
  - Canonicalisation is delegated to the shipped `canonicalSerialize()` rather than re-implemented,
    because that function serialises a fixed field order and drops keys outside it; a generic
    "sort the keys" re-implementation would disagree with the stored hash and fail on valid
    records.
- **`src/disclosure/index.js`** — the module's public API.
- **`test/unit/disclosure/disclosure-record.test.js`** — 14 tests: the export→verify round trip
  on a live chain, tamper detection, chain-break detection, control-class resolution by inversion
  over the real framework mapper, and the granularity constraint.
- **ADR-079 — AWARE Disclosure Record Generator (C1).**

### The publication-granularity constraint

The generator renders **P-0 (existence) and P-1 (class) only**. **P-2 (specific) is refused with
an error, not downgraded** — a silent downgrade would let a caller believe it holds a specific
diff while holding a class-level one. Every record carries `publication.statement` asserting
non-closure on its face, so a record forwarded without its surrounding context still says what it
is.

Note on vocabulary: the publication-granularity ladder is `P-0/P-1/P-2` and the state-layer axis is
`L-A/L-B/L-C` — two distinct axes that must not be conflated. Records also carry
`publication.granularityLegacy` mapping `P-0→L-0`, `P-1→L-1`, matching the names the
implementation cards use.

## [2.12.4] — 2026-11-23 — ACS (Agent Control Specification) support

**Release type:** minor. Adds a new capability — AWARE can act as a conformant Agent Control Specification policy decision engine, and can emit ACS receipts into its own evidence trail. No existing AWARE behaviour changes: the tool-limit, kill-switch and approval paths are untouched, and the adapter is additive.

### Added

- **ACS decision engine** (`src/acs/`), pinned to Agent Control Specification `v0.4.0-beta.2` (commit `b11ae38b1bd53d299789c1724f4f94f80a0c6540`). The adapter accepts the canonical five-member ACS policy input and validates it against the specification's own pinned JSON Schema. `pre_tool_call`, `post_tool_call` and `output` are enforced; the other five intervention points return a well-formed verdict and are recorded. Both `enforce` and `evaluate_only` modes are supported. The verdicts returned are the specification's normalised set — `allow`, `deny`, `transform` — with the `warn` and `escalate` intents normalised to an allow carrying a warning and a deny carrying an approval block, as the specification requires.
- **ACS receipts in AWARE's evidence trail.** Every evaluation produces a payload-free ACS receipt, written into the existing hash-chained decision log (`src/audit/decision-logger.js`) and linked to the execution outcome through `parentDecisionId`. The trail runs policy → decision → action → result, and it is tamper-evident with AWARE's existing integrity mechanism — no new primitive was introduced.
- **Human-approval seam** (`src/acs/approval.js`). AWARE previously represented approval as a boolean flag. The adapter adds a request/resolution seam with the Agent Hooks echo rule: a resolution whose `context_identity` does not match the request byte for byte is rejected, and the deny stands.
- **Policy interoperability** (`src/acs/manifest.js`, `src/acs/policy-bridge.js`). AWARE imports ACS manifests including `extends` chains, and exports its policy binding as an ACS manifest through the specification's `custom` policy branch. The round trip AWARE → manifest → AWARE produces identical verdicts across a six-case corpus.
- **Transform support** (`src/acs/transform.js`). A `transform` verdict carries a `$target`-rooted replacement, and the host applies it. The runtime returns the body unapplied, as the specification requires.
- **Transports.** A library surface (`@goodciso/aware/src/acs`), an HTTP surface mounted at `/api/acs` behind the existing authentication, and a host adapter mirroring the Agent Governance Toolkit's `AgentControl`/`HostSession` pattern.
- **A conformance gate** (`scripts/verify-acs-conformance.sh`, `npm run verify:acs`). The repository has no test-running CI on the public tree — its CI surface is the four-layer privacy filter — so the gate is the single command that proves the ACS conformance claims. It checks the vendored schemas against their pinned hashes, the artefact validations, the licence notice, the ACS suites, and that no adapter path catches an error and returns an `allow`.

### Security

- **Every ACS error path fails closed.** Any engine error, timeout, schema failure or unresolved approval produces a `deny` carrying a registered `runtime_error:*` reason. There is one constructor for that, `src/acs/fail-closed.js`, and it refuses a reason that is not registered. The fail-closed suite drives fault injections across every error path and asserts each one denies, and a source scan fails if any adapter module catches an error and returns an `allow`.

  This is the guard for the class of defect reported as agent-control-spec issue #83, where a bundled dispatcher evaluated with an empty context and every context-gated `forbid` in the shipped policy library silently never fired — a policy that should have denied returned `allow`, with no error and no warning.

- **The vendored specification schemas are pinned and drift-tested.** Every vendored schema's SHA-256 is recorded in `docs/acs/VENDORED.md` and asserted by `test/unit/acs/schema-drift.test.js`, so a specification change is a deliberate, reviewable act. The adapter is isolated behind `src/acs/`, so a version bump touches the pin, the vendored schemas and the drift-test hash table, and nothing else.

### Notes

- **The specification is a draft.** ACS `v0.4.0-beta.2` is a prerelease, and the release tag does not match the manifest version strings the pinned manifest schema accepts. The pin, the accepted manifest versions and the reasoning are recorded in `docs/acs/VERSION` and `docs/acs/DESIGN.md`.
- **Rego and Cedar are not evaluated.** A manifest may declare a rego or cedar policy, and the adapter **refuses** such a manifest rather than pretending to evaluate it. AWARE binds through the `custom` policy branch. OPA remains an optional dependency: a user who does not use Rego does not need OPA.
- **The conformance evidence is against the pinned specification schemas and the upstream reference example.** It is not evidence of interoperation with a live Microsoft Foundry or Agent Governance Toolkit deployment. `docs/acs/CONFORMANCE.md` section 11 lists what is explicitly not claimed.
- **The upstream reference example is non-conformant in one respect.** The Agent Governance Toolkit's shipped `acs-email-tool` example returns the transform path `$policy_target.body`, a root the specification retired; a conformant runtime must fail that closed with `runtime_error:transform_invalid`. AWARE uses `$target.body`. The finding and the specification citation are in `docs/acs/DESIGN.md`.
- **Licensing.** The vendored specification schemas are MIT-licensed and compatible with AWARE's Apache-2.0 licence. The upstream notices are in `docs/acs/LICENSE.acs`, the provenance of every vendored file is in `docs/acs/VENDORED.md`, and `NOTICE.md` records the notices. No Agent Governance Toolkit source code is included; it was consulted as a reference implementation only.

## [2.12.4] — 2026-11-21 — Governance-quantity provenance: the declared/implemented gap is now checkable

> Second half of the 2.12.4 release. The release above is the ACS capability; this
> section is the governance-quantity provenance remediation, which was already
> present in the tagged tree and is documented here.

**Release type:** patch. A source audit of the governance controls asked, for each declared
quantity, whether code computes it. The audit found a sharper problem than "not computed", and
this release makes the distinction visible in the type system rather than in a document.

The finding: a producer exists, is implemented, and is tested — but is **not connected** to the
quantity that ships. `computeTrustScore()` (`src/monitoring/anomaly-scorer.js:132`) is a real
behavioural producer, yet `src/monitoring/anomaly-scorer.js` is imported nowhere. Its consumer,
`src/routing/heuristic-calculator.js`, is orphaned in turn: its only importer is
`src/routing/pheromone-router.js`, which the README already records as "built but not yet wired
into a runtime path". The trust score that travels in the agent credential is therefore not that
score; it is an operator-set field, and it is read by nobody for a decision.

A two-valued vocabulary (`derived` / `declared`) cannot express this state — an auditor checking
for a producer would find one and record the quantity as computed. Hence a third origin.

### Added

- **`src/governance/quantity.js`** — the provenance primitive. Three origins: `derived` (computed
  from independent evidence by a named producer), `declared` (operator-supplied, no producer),
  and `orphaned` (a producer exists and is implemented, but is not connected to the quantity that
  ships). Also the canonical trust-score unit helpers (`normaliseTrustScore`,
  `formatTrustScore`, `bandTrustScore`) and the four distinct blast-radius kinds, each with one
  unit.
- **`src/governance/registry.js`** — the provenance of every governance quantity AWARE ships
  (10 entries), each with its origin, unit, producer where there is one, and a note explaining
  the finding. `listNonDerivedQuantities()` returns the quantities that are not measurements.
- **`test/unit/governance/quantity.test.js`** (24 tests), **`registry.test.js`** (18) and
  **`provenance-fixes.test.js`** (12) — 52 new tests. `registry.test.js` asserts the registry's
  claims **against the source**: that `computeTrustScore` exists *and* that `anomaly-scorer` is
  imported nowhere; that `pheromone-router` is imported nowhere; that nothing writes
  `agent.metadata.blastRadius`. If someone wires the orphaned producer in, the suite fails and the
  registry must be corrected. A provenance claim nothing checks is worth nothing.
- **`test/unit/governance/trust-score-parity.test.js`** — a behavioural guard on the two copies of
  the trust-score unit contract. `src/ui/src/constants/trust-score.js` and
  `src/governance/quantity.js` each implement the three helpers; the duplication is forced by the
  webpack build boundary (`react-scripts`' `ModuleScopePlugin` rejects any import resolving outside
  `src/ui/src`). This test calls both implementations and compares what they return across a dense
  input matrix, and pins the thresholds at 0.50/0.51 and 0.80/0.81 so neither copy can drift
  silently.
- **ADR-082 — AWARE Governance Quantity Provenance.**

### Changed

- **`trustScore` → `declaredTrustScore`** for the quantity that ships. It is operator-set, and the
  name now says so at every consumption site: `src/api/models/Agent.js`, `src/api/routes/agents.js`,
  `src/agents/registry.js`, both identity providers, and the attestation result. The JWT claim
  rename is wire-visible; **both identity providers read the new claim and fall back to the legacy
  `trustScore`**, so tokens issued before the change keep verifying across a rolling restart
  (v1 token lifetime 1 h, v2 session 15 min). `src/api/routes/identity-v2.js` now emits
  `declaredTrustScore` and `declaredBlastRadiusEstimate`.
- **Four blast-radius mechanisms now have four names.** `blastRadius` (JWT claim) →
  `declaredBlastRadiusEstimate`; `blastRadius` (kill-signal payload) → `emergencyImpactEstimate`;
  `blastRadius` (protocol payload) → `protocolBlastRadiusSeverity`. `blastRadiusPenalty` is
  unchanged — it was already correctly named. The four previously shared one name with four
  incompatible representations (a `[0,1]` default of `0.1`; the literal `'low'`; a `[0,0.5]`
  severity penalty; an impact object), across statically disconnected paths, so no type checker
  could catch the collision. Distinct names make the distinction checkable.
- **`preview()` now delegates to `evaluate()`.** `evaluate()` has no side effects — it reads the
  policy store and the tool catalogue and returns a decision — so the preview can call it and
  derive `wouldBeAllowed` from the returned decision. The preview additionally returns the
  `decision` it delegated to.

### Fixed

- **The UI banded a `[0,1]` value against `0..100` thresholds.** The stored trust score is a
  fraction — that is the unit in `src/api/models/Agent.js:88` and `:135`, in the JWT claim, in
  `src/data/agents.json` (0.5, 0.85, 0.7), and in the routing consumer. The UI treated it as
  `0..100`: `src/ui/src/constants/operators.js` banded at `> 80` / `> 50`, and two components
  rendered `{agent.trustScore}/100`. **A stored 0.85 therefore displayed as "0.85/100" and banded
  as "low"** — a fully trusted agent looked untrusted. The display thresholds are unchanged; they
  are now applied to the percent scale, which is what they always meant.
- **`preview()` was strictly more permissive than the `evaluate()` it previewed.** It computed its
  own answer from the risk level alone (`riskLevel !== 'HIGH' && riskLevel !== 'CRITICAL'`), so in
  a default-deny system a reader who took the preview for the decision would believe low-risk
  tools were allowed when `evaluate()` denies them.
- **The audit chain reported `valid: true` for a log with destroyed records.** `valid` is true
  whenever the chain over the *parseable* records verifies, which is also true after a torn write
  destroyed records — a caller checking only `valid` reported a damaged log as intact.
  `verifyChain()` now returns an `integrity` value: `unbroken` (every record verified, none
  lost), `gapped` (the chain verified over what remains, but records were lost), or `broken` (hash
  mismatch or linkage break). `valid` is retained for compatibility; `integrity` is the field to
  read.
- **The credential-rotation guard was unreachable.** `src/agents/identity-provider.js` tested
  `decoded.rotatedFrom && agent.credentials.current !== decoded.rotatedFrom && !decoded.rotatedFrom`
  — the third conjunct is false whenever the second can be true, so the conjunction was never
  satisfiable and the rotation-rejection branch was dead. **A token minted before a credential
  rotation kept verifying indefinitely.** The check is now the reachable equivalent.

### Packaging

- **`src/governance/` added to the npm `files` whitelist.** The whitelist is an explicit directory
  list, and `src/governance/` was absent from it — so a release would have shipped ADR-082 in
  `docs/adr/` while the module it describes was missing from the tarball. Verified with
  `npm pack --dry-run --json`: before, `src/governance/ in tarball: []`; after,
  `[quantity.js, registry.js]`.

### Notes

- **Test evidence.** The full unit suite cannot complete on this repository's `main`: four files
  (`test/unit/gateway/server.test.js`, `test/unit/gateway/audit-routes.test.js`,
  `test/unit/gateway/cors-allowlist.test.js`, `test/unit/scripts/pre-push-filter.test.js`) hang
  indefinitely. **This is pre-existing and reproduces on `main` with none of this release's
  changes applied** — each was verified to hang on a clean worktree at `a78bd3d8`. With those four
  excluded, the A/B is: `main` 849 tests / 807 pass / 42 fail; this release 913 tests / 870 pass /
  43 fail — 65 new tests, all passing. The one extra failure in one run was
  `test/unit/coordinator/http-server.test.js`, which passes 46/46 in isolation and appeared as a
  *baseline-only* failure in a second run; it binds a real random port and is order-sensitive under
  parallel load. A second candidate run produced a different single extra failure
  (`trainer: submit failure`), likewise 19/19 in isolation. **Zero stable regressions.**
- Two further slow files are worth knowing about when running the suite by hand:
  `test/unit/scripts/audit-retention-cleanup.test.js` takes ~31 s, and
  `test/unit/config/rlm.test.js` spawns `python3` once per test (34 subprocesses) and needs
  ~200 s. Both pass; a short timeout makes them look like failures.
- `src/governance/` is not yet imported by any runtime path — it is the documentation of record
  for the provenance of each quantity, and the registry tests are what keep it honest. Wiring the
  orphaned anomaly scorer to the shipped trust score is a behavioural change to the identity path
  and is deliberately **not** part of this release.
- The `security_sensitive_diff` outcome-filter rule and its test remain unpublished
  in-progress work and are not part of this release.


## [2.12.3] — 2026-11-12 — A revoked agent can be reinstated; `registry.verify()` compares correctly

**Release type:** patch. Two runtime defects in agent lifecycle and credential verification are fixed. Both were found by a source audit of the decision-chain, identity and revocation controls, cross-checked against the deployed stack on 2026-11-12. One is live-reachable today; one is latent.

### Fixed

- **A revoked agent could never be reinstated.** `Agent.transitionTo()` (`src/api/models/Agent.js:140-160`) defined `REVOKED` as admitting only `DECOMMISSIONED`, with no path back to `ACTIVE`. Both reinstate paths call `transitionTo(AgentState.ACTIVE)`: `src/agents/registry.js:186` and `src/agents/revocation-cache.js:161`. The revocation-cache path is the live one, reached by `POST /api/identity-v2/:agentId/reinstate` (`src/api/routes/identity-v2.js:379`); the thrown `Invalid state transition from revoked to active` escapes to the route's catch-all and returns HTTP 500. The registry path wraps the call in `try/catch` and degrades to `{ success: false, error }` — a silent failure. Revocation was therefore a one-way door: a revoked agent — including one revoked by a false positive — could never return to service. `REVOKED` now admits `ACTIVE` as well, matching the `SUSPENDED` row, which already permitted `-> ACTIVE`. `DECOMMISSIONED` remains terminal. Reinstatement remains an audited event (`AGENT_REINSTATED`), and the revocation-cache entry and blast-radius penalty are cleared as before (`src/agents/revocation-cache.js:168,171`).
- **`registry.verify()` compared a PBKDF2 hash against a raw credential, so it could never succeed.** `src/agents/registry.js:257` used `agent.credentials.current === credential`, but `credentials.current` holds the *hash*, not the plaintext — `Agent.generateCredential()` stores `hashCredential(rawCredential)` and returns the raw value only for initial provisioning (`src/api/models/Agent.js:103-116`). The comparison therefore evaluated a `salt:hash` string against a raw hex credential and was always false. The correct comparison already existed on the model as `Agent.checkCredential()` (`src/api/models/Agent.js:129-131`), and `src/api/routes/agents.js:454` already used it. The registry now uses the same verifier. **This defect was latent:** the only caller is `src/agents/identity-provider.js:62`, and the v1 identity provider is not instantiated anywhere at runtime — the deployed stack uses `identity-provider-v2.js`, which verifies JWTs and never calls `registry.verify()`. No live request was affected. The defect was that the registry exported a credential-verification function that could not succeed, and that wiring v1 back up would reject every valid credential with `Invalid agent credentials` — indistinguishable from an invalid one.

### Added

- `test/unit/agent-lifecycle.test.js` — 10 regression tests covering the transition table (`REVOKED -> ACTIVE`, `REVOKED -> DECOMMISSIONED`, `DECOMMISSIONED` terminal, `SUSPENDED -> ACTIVE`), `registry.verify()` against correct/incorrect/non-`ACTIVE`/unknown agents, the hash-not-plaintext storage invariant, and a guard that the suite does not leak test agents into the repository's runtime data file. The tests were verified to **fail** against the unfixed code (2 failures) and pass against the fixed code. `test/` is not in the npm `files` whitelist, so the file does not ship in the tarball.

### Notes

- The defect audit that produced these fixes also **confirmed** that the claims corrected in `2.12.2` are correct as published: the README tier ladder, the `src/policies/engine.js` enforcement path, the pheromone-trail wording, and the "cascade is specified, not implemented" statement all match the source. No README change is required in this release.
- `credentials.previous` is still stored on rotation (`src/api/models/Agent.js:110`) and still never consulted. Credential rotation is a cutover, not an overlap: the previous value stops verifying immediately. A bounded overlap window during rotation remains unbuilt and is not claimed here.
- The `npm test` baseline is unchanged by this release. The pre-existing `test/unit/` failures and the hang tracked in Gitea issue #2 are present before and after; see the test evidence below.

### Test evidence

- **New suite:** `test/unit/agent-lifecycle.test.js` — 10 tests, 10 pass, 0 fail. Against the unfixed source the same file reports 8 pass / 2 fail, with the two failures being exactly `REVOKED -> ACTIVE is an allowed transition` and `registry.verify accepts the correct raw credential`. The other 8 pass in both runs, which confirms they are not tautological.
- **Regression baseline.** The `test/unit/` suite was measured twice on an **identical file set and an identical environment**: the same commit (`c5998434`) was checked out twice, and the only difference between the two runs was that the two fixes above were reverted in one of them. The file set is the 56 test files present in the working tree, so the comparison is not skewed by untracked or pre-existing test files.

  | | pass | fail | hanging files |
  |---|---|---|---|
  | fixes reverted (baseline) | 751 | 56 | 5 |
  | fixes applied | 815 | 54 | 5 |
  | **delta** | **+64** | **−2** | **0** |

  **Zero new failures.** The two failures that disappear are the two new regression tests failing against the reverted code — that is the fix being detected, not a pre-existing defect being masked. The 5 hanging files are identical in both runs: `test/unit/gateway/audit-routes.test.js`, `test/unit/gateway/cors-allowlist.test.js`, `test/unit/gateway/server.test.js` and two others. The 54 remaining failures are pre-existing and unrelated to this change — they sit in the RL pipeline, BLOCK-13 schema guards and coordinator-routing suites, and are already tracked in Gitea issue #2.

  A first comparison against a pristine worktree of `origin/main` was discarded: that worktree had a different file set and a different module-resolution environment, and reported differences that were artefacts of the comparison rather than of this change. The figures above come from the controlled A/B run.

## [2.12.2] — 2026-11-11 — README capability claims corrected to match the source

**Release type:** patch. Documentation only. No runtime behaviour change for a correctly deployed stack, and no figure or coverage number changed. This release corrects claims that the published `README.md` — which ships in the npm tarball and is served from the public GitHub README — asserted but the source does not support.

### Fixed

- **"Revocation cascades automatically … kill the parent, the children go too" was false.** `src/kill-switch/revocation-service.js:168` applies a revocation to exactly one agent (`registry.revoke(entry.agentId, ...)`). The blast-radius logic in `src/agents/revocation-cache.js` (`_applyBlastRadius()`) applies a penalty factor to that same agent rather than traversing to children, and a search of the whole `src/` tree for "cascade" returns one unrelated comment in `src/policies/tool-observation-proxy.js`. `RevocationService` is constructed in `src/api/index.js:48` ("pending Raft setup"), not in the running gateway. Cascade to derived agents is **specified, not implemented**; the README now says so.
- **"The tiers are defined in `src/server.js`" pointed readers at a demo fixture.** `src/server.js` injects `mockAgents` ("Add mock agents to make the demo richer") and hardcodes the tier table with `enforced: true` literals. It is not the `npm start` entrypoint (`node src/api/index.js`) and nothing requires it. Enforcement is implemented in `src/policies/engine.js` (per-tool-call evaluation, `ALLOW`/`DENY`/`AUDIT`/`NO_POLICY`, `DEFAULT_DECISION = DENY`), wired into the running server at `/api/policies` and `/api/policies/hot`. The README now names the correct file and marks `src/server.js` as a fixture.
- **"Pheromone-based routing" overstated the shipped implementation.** The pheromone trail in the shipped code is the blast-radius penalty applied when an agent is revoked; the router that would steer work by trail strength (`src/routing/pheromone-router.js`) is built but is not wired into a runtime path. The README now says "pheromone-trail scoring" and states the gap.
- **A feature list belonging to another paper was presented as AWARE's own differentiation.** The bullets under the AMRO-S section (arXiv:2603.12933) describe AMRO-S, not AWARE. The README now carries an explicit note to that effect.

### Changed

- `scripts/collect-runtime-evidence.sh` — the default `AWARE_COORDINATOR_URL` was `http://127.0.0.1:38181`, but `docker-compose.coordinator.yml` maps `18081:8080`. The default is now `http://127.0.0.1:18081`. This script is **not** in the npm `files` whitelist and does not ship in the tarball; the change is for operator deployments running the script from the repository.

### Notes

- Published as `@goodciso/aware@2.12.2` through `scripts/publish-guard.mjs`, which packs from a clean detached worktree at the release tag and refuses to publish a tarball that differs from it. The 18 untagged files present in the working tree (in-progress ADRs, `src/compliance/mcp-governance-catalog.js`, `src/trainer/security-sensitive-diff.js`, `src/coordinator/http-server.js.bak` and others) remain unpublished, as intended.
- The GitHub release for `v2.12.1` was never cut and its tag was never pushed to a remote, so the GitHub and npm channels disagreed about which version was "latest". `v2.12.2` is cut on both channels, and the corrected README is pushed to the public branch.

## [2.12.1] — 2026-11-10 — npm public-boundary leak closed; MCP Top 10 coverage completed to 10/10

**Release type:** patch. No runtime behaviour change for a correctly deployed stack. This release repairs the **npm publication channel**, which shipped 27 files that no release had reviewed, and corrects an overstated coverage claim.

### Fixed

- **The npm tarball shipped 27 files that were never committed or tagged.** `npm publish` had been run from the repository working tree rather than from a clean checkout of the release tag. npm packs the working tree, so untracked and unstaged files were published to the public registry alongside the release. The published `@goodciso/aware@2.12.0` tarball contained 212 files; the `v2.12.0` tag contains 185 publishable files. The 27 extra files included `docs/investor/AI-SEED-FUND-PITCH.md`, `docs/investor/AWARE-Pitch-Deck.pptx`, `docs/investor/aware-pitch-deck.pdf`, `docs/investor/aware-pitch-deck.html`, `docs/investor/CSA-AGM-2026-SPEAKER-SUBMISSION.md`, `src/coordinator/http-server.js.bak`, `src/compliance/mcp-governance-catalog.js`, `src/trainer/security-sensitive-diff.js`, and 19 more. **No credential was in any of them** — a secret scan against the published tarball returned zero matches for API keys, bearer tokens, private keys, cloud keys, or connection strings. The defect is not a secret leak; it is that npm published a tree that no release had ever reviewed, which breaks the tag-as-source-of-truth guarantee. The GitHub release tarball for the same tag was clean (425 files, tag-based) — only the npm channel was affected.
- **`package.json` shipped every `docs/` subdirectory.** The `files` whitelist contained `"docs/"`, which expands to any subdirectory present in the working tree at pack time — including `docs/investor/`, `docs/research/` and `docs/design/`. The whitelist is now an explicit enumeration of the publishable document tree (`docs/adr/`, `docs/compliance/`, `docs/security/`, `docs/config.md`, `docs/openapi.yaml`, `docs/rlm.md`), so a future document directory cannot be published by accident.
- **The MCP Top 10 coverage claim was overstated.** The v2.12.0 release notes said "8 rules covering 8 of the 10 OWASP MCP Top 10 classes" and named MCP06 and MCP07 as uncovered — but MCP08 was uncovered too, and was not mentioned. Three classes in the catalogue (`MCP06` Context Window & Memory Poisoning, `MCP07` Supply Chain, `MCP08` Authentication & Identity) had no rule, so no annotation for them could ever be produced.

### Added

- **`scripts/publish-guard.mjs`** — the durable control that prevents recurrence. It builds a clean detached worktree at the release tag, packs from *there*, and refuses to publish if any packed file is absent from the tag or differs from it byte-for-byte. The `--audit-worktree` mode reproduces the original mistake as a dry run and reports exactly which untagged files a working-tree publish would ship. Verified against `v2.12.0`: it lists the offending files and exits 1.
- **Three MCP Top 10 classifier rules** closing the coverage gap — `unprovenanced-context-write` (MCP06: a write into working memory with no provenance field), `unpinned-plugin-install` (MCP07: an MCP server or plugin installed with no content-hash, digest or publisher-key pin), and `unbound-audience-credential` (MCP08: a credential presented without an audience binding, so it is replayable across servers). Each rule fires only on the failure shape and stays silent when the corresponding control is working.
- **A coverage test that pins the gap closed.** `every catalogue class is reachable from at least one rule` fails if any of the ten OWASP MCP Top 10 classes ever becomes unreachable from the rule table again.

### Changed

- `.npmignore` gained the second lock on the same door: `docs/investor/`, `docs/research/`, `docs/design/`, `docs/private/`, and the `*.bak` / `*.orig` / `*.swp` family. The `files` whitelist remains the primary control; `.npmignore` is defence in depth.

### Notes

- **Version 2.12.0 on npm is withdrawn.** The leaked 2.12.0 was published at 2026-11-10T18:39:01Z and is being unpublished in favour of 2.12.1, whose tarball matches the tag exactly. Anyone who installed `@goodciso/aware@2.12.0` should move to 2.12.1; the runtime code in the two releases is identical apart from the publish guard and the three classifier rules.
- The MCP classifier suite is now **26 tests, all passing** (up from 14).
- No runtime or API change. A correctly deployed stack behaves identically on 2.12.0 and 2.12.1.
- Not included in this release, and not published: `src/compliance/mcp-governance-catalog.js`, `src/trainer/security-sensitive-diff.js`, `docs/investor/`, `docs/research/`, `docs/design/` and their tests — untracked work that is deliberately excluded from every release.

## [2.12.0] — 2026-11-10 — Compliance engine becomes persistent and auditable; MCP Top 10 classifier shipped; provider model made configurable

**Release type:** minor. New capability (MCP Top 10 classification, durable compliance state, failure-path auditing) plus four defect fixes that each disabled a documented control.

### Added

- **OWASP MCP Top 10 classifier** (`src/compliance/mcp-top10-classifier.js`) — 8 rules covering 8 of the 10 OWASP MCP Top 10 classes, with confidence ratings and evidence capture. The module was **referenced by the gateway but had never been written**; the require was made tolerant so its absence would not crash the compliance router, which is what actually prevented the v1 backend from starting. MCP06 and MCP07 have no deterministic, event-only test and are not yet covered.
- **Durable compliance state** (`src/compliance/persistence.js`) — assessments and collected evidence now persist to `/data/compliance/compliance-state.json` and survive a restart. Previously both lived only in memory, so the compliance dashboard read 0/0 after every deployment regardless of what had been collected.
- **Provider model as an operator setting** (`AWARE_PROVIDER_MODEL`, default `MiniMax-M3.1-Flash`) — the model name was previously hard-coded inside the pinned rl-pipeline dependency and could not be changed without republishing that library.
- **Failure outcomes on the decision chain** — timeout, backend error, internal error, cost-cap, and `ok:false` responses are now written to the hash-chained audit trail. Previously only successful decisions were recorded, so the chain could evidence *what succeeded* but not *completeness*.
- **PRM cache model backfill** (`db/backfill-prm-model-20261110.sql`) — 515,327 rows in `aware_prm_cache` were labelled `primary-model` because the coordinator never passed a model name and rl-pipeline's cache key read a router property that was never set.
- **Compliance UI service** (`aware-2-ui`) — the React compliance dashboard, served by nginx, proxying `/api` to the v2 gateway.

### Fixed

- **The cost cap was not enforced.** The check read `result.cost_usd`, but the coordinate envelope carries `cost: {attempts_usd, refinement_usd, judge_usd}`. The field was always `undefined`, the comparison was always false, and the 402 branch was unreachable — a request with `cost_cap_usd=0.000001` succeeded and spent ~$0.003. Now resolved by `resolveResultCostUsd()`, which prefers the envelope's own accounting and does not double-count the per-attempt costs.
- **The audit export failed for recent records.** `getChainBetween()` resolved from the in-memory index, which flushes on a 5-second debounce, so exporting the newest record returned `Decision <id> not found in index` even though the record was on disk and verified. It now falls back to reading the JSONL log.
- **The gateway could not write compliance state.** It mounts the audit volume read-only — deliberately, so a compromised gateway cannot rewrite the audit trail — so state written there failed with `EROFS`. Compliance state now has its own `aware-2-compliance-data` volume, mounted read-write to both the gateway and the coordinator.
- **The compliance dashboard rendered fabricated figures.** `API_BASE` pointed at `localhost:8080`, held by an unrelated process, and the fetch failure path substituted mock numbers (ISO 27001 89, SOC 2 72, GDPR 65, overall 65) as if they were live readings. The mock fallback is deleted: failures now render an error. Framework lists and counts are driven by the API.

### Changed

- **The compliance posture is now measured, not asserted.** Posture reads from persisted state: CSA_AI_CM 5/184 controls assessed. The remaining seven frameworks report 0 assessed, which is the honest state — the engine works, the assessments have never been recorded.
- **The provider model is exposed on the router** (`src/coordinator/model-router.js`), which also removes the `prm_model` label drift described above.

### Notes

- New unit tests: `test/unit/compliance/mcp-top10-classifier.test.js` (14 tests, all passing).
- The full unit suite runs **961 tests: 838 pass, 123 fail**. The 123 failures are **pre-existing and unrelated** — verified by running the suite against a pristine worktree of `main` (661 tests, 537 pass, 124 fail) and against `main` with only these changes applied (675 tests, 551 pass, 124 fail). The failing test *names* are identical before and after: **zero regressions**. The failures are in RLM schema validation, CORS allowlist, and the aidefend mapper — all from untracked work dated 2026-09-25 that is not part of this release.
- The credential rule inspects only **top-level** `action.parameters` keys; a credential nested in `parameters.headers` is not detected. This is a known coverage gap, pinned by a test so it stays visible.
- Not released in this version: `src/compliance/mcp-governance-catalog.js`, `src/trainer/security-sensitive-diff.js`, and their tests are untracked work dated 2026-09-25 that predates this release and is excluded from it.

## [2.11.1] — 2026-08-02 — Docs patch: README compliance frameworks table updated for v2.11.0 catalogs

**Release type:** patch. README.md only — no code/runtime changes from v2.11.0. Closes the post-release README gap surfaced in the Herald website audit cycle.

### Documentation
- **README compliance frameworks table** — bumped count from 5 to 8 frameworks to reflect v2.11.0's catalog additions.
- **ISO/IEC 42001** (AI Management System, v1.0-2026-07-28) added per ADR-055.
- **OWASP Top 10 for LLM Applications** updated from v1.1 → **2025** per ADR-050 GAP-1 (deprecated v1.1 IDs preserved at `OWASP_LLM_TOP_10_v1_1` for traceability).
- **OWASP Agentic Skills Top 10 (AST10)** added (v1.0-2026) per ADR-048.
- **OWASP MCP Top 10** added (2025) per ADR-051.
- New **"What's new in v2.11.0"** subsection covering the rebrand (`aware` → `@goodciso/aware`; `alvinchang/aware` → `GoodCISO/aware`), the three new framework catalogs, AST10 gap closure, Vaara shadow audit adapter, and OSS hygiene (license cleanup, tarball 88.3 MB → 452 kB).

### Notes
- npm tarball regenerated to include the updated README. Code, tests, and runtime behaviour unchanged from v2.11.0.
- v2.11.0 tag remains immutable; v2.11.1 is the canonical docs-patch follow-up.
- Herald msg 8439 ("Ship v2.11.1") authorised this release.

— Alvin Chang, 2026-08-02

## [2.11.0] — 2026-07-31 — Package rebrand to @goodciso/aware + OWASP LLM Top 10:2025 + AST10 + MCP + Vaara + ISO 42001

**Release type:** minor. Major rebrand (aware → @goodciso/aware), closes 4 OWASP framework gaps (LLM07, LLM09, LLM10, AST10), ships MCP adapter, ATLAS mapper, VaaraAuditBackend, ISO/IEC 42001 catalog, plus 30+ feature/fix commits.

**Rebrand:** `aware` → `@goodciso/aware`. The npm package now lives under the `@goodciso` scope; the GitHub repo moves from `alvinchang/aware` to `GoodCISO/aware`. Source files are unchanged.

### Added (high-level)
- **OWASP LLM Top 10:2025** (ADR-050) — rebind from v1.1 to 2025; LLM07 system-prompt-elicit rule; LLM09 review-loop event; LLM10 projection tightened to gate on outcome.success=false; DonkAI replay harness; SARIF surface-routing plumbing for LLM07/LLM09/LLM10.
- **OWASP AST10** (ADR-048) — close remaining 3 AST10 gaps (AST01, AST06, AST08) with Rules 8/9/10 in `src/compliance/ast10-mapper.js`; new `src/compliance/ast10-catalog.js` + `src/compliance/skill-scanner.js` (vendor-neutral, NVIDIA SkillSpector default, Cisco compatible); `src/policies/sandbox-decision-emitter.js`.
- **MCP adapter** (ADR-051) — coordinator JSON-RPC adapter + `mcp_message` emitter.
- framework-mapper.js: register OWASP_MCP_TOP_10 framework block + per-component mappings per ADR-051 §2.2.
- **VaaraAuditBackend** — opt-in shadow-mode audit backend for the AWARE decision chain; `src/coordinator/adapters/vaara.js` + 1k-fixture integration tests.
- **Independent stdlib chain verifier** — decoupled verifier with 1k fixture.
- **ATLAS mapper** — wire ATLAS v2026.06 catalogue + mapper into the consumer tree; 22-case test suite for `atlas-mapper` (all 7 rules).
- **ISO/IEC 42001:2023 catalog** (ADR-055) — `src/compliance/iso42001-catalog.js` + framework-mapper entry; A.2.4/A.7.4/A.9.3 reconciled to partial per PR #9 review.
- **Tier promotions** — `feat(db)` audit table + store, `feat(api+gateway)` tier-promotion handler + audit manifest, `feat(v2)` initial v2 namespace scaffolding, `feat(scripts)` build-and-export-coordinator, `chore(docker)` tier-promotion image updates, `docs` tier promotions changelog + OpenAPI sync.
- **AICM v1 support** (re-shipped) — real CSA AICM v1 control IDs (184 verified across 18 domains) replace placeholder IDs.
- **Coordinator resilience** — upstream-aware 429 backoff/retry; debounced async index flush for decision-logger; OLLAMA_URL re-enabled via `host.docker.internal`; ESM credential-stub export; MCP adapter + `src/policies` copy to Dockerfile.

### Changed
- **package.json name** `aware` → `@goodciso/aware`; **version** 2.10.0 → 2.11.0; new `repository`, `homepage`, `bugs`, `files` fields.
- **Privacy** — strip stale `@license GPL-3.0` headers from S3-origin audit files (Phase 4 §7 follow-up).
- **Scripts** — `scripts/collect-runtime-evidence.sh` output redirected to `../runtime/evidence/` (operator-internal path).

### Documentation
- ADR-051 (MCP JSON-RPC adapter), ADR-055 (ISO/IEC 42001 catalog).
- `docs/contributing.md` — new "Creating a new ADR" section.
- ADR numbering pre-commit gate + 2026-07-13 incident record.
- Retired-numbers list parameterised.
- Branch-discipline doc rewritten (security §), public-boundary checker re-shipped.

### Testing
- DonkAI replay harness covers LLM Top 10:2025 end-to-end.
- `atlas-mapper` test suite: 22/22.
- Vaara integration tests pass.
- 1k-fixture chain-verifier.

### Privacy / security
- Public-boundary checker (cherry-pick `08a6523`) ensures no operator-internal literals (literal ports, Modal workspace names) leak to GitHub.
- Branch-discipline doc clarifies dual-remote discipline (gitea operator-internal vs github public).
- `08a6523` cherry-pick sanitises `scripts/aware-up` to use generic topology references.

### Source commits (35 feature commits, oldest-first)
```
08a6523 chore(security): add public-boundary checker
d1e170a docs(security): branch-discipline — gitea vs github remotes
db92ff1 docs(security): rewrite branch-discipline on public branch
910bedf feat(compliance): AICM v1 support
18603fc feat(db): tier promotions audit table + store
a67218c feat(api+gateway): tier promotion handler + audit package manifest
5669acd feat(v2): initial v2 namespace scaffolding
643f9b4 chore(docker): tier promotion image updates
b14be10 docs: tier promotions changelog + openapi sync
1e4ef71 feat(scripts): build-and-export-coordinator
ebc2b0d chore(license): strip stale @license GPL-3.0 headers
bb596a6 fix(scripts): redirect collect-runtime-evidence.sh output
6b5d7bb feat(coordinator): upstream-aware 429 backoff/retry
f69e483 fix(adr): pre-commit gate for ADR numbering + 2026-07-13 incident record
e726a5b docs(contributing): add Creating a new ADR section
f7d8941 refactor(adr): parameterize the retired-numbers list
e925a6b feat(compliance): wire ATLAS v2026.06 catalogue + mapper
b20e15e test(compliance): add atlas-mapper test suite
b8caaa0 feat(audit): VaaraAuditBackend — opt-in shadow-mode adapter
e6c2b95 feat(compliance): rebind OWASP_LLM_TOP_10 framework v1.1 → 2025
3d299d6 feat(policies): LLM07:2025 system-prompt-elicit rule
ef4730e feat(coordinator): MCP JSON-RPC adapter + mcp_message emitter
4abdc20 feat(compliance): LLM09:2025 review-loop event + route
5e4bbf7 test(compliance): DonkAI replay harness
1673259 test(compliance): GAP-1+4+6 plumbing — surface LLM07 + LLM09 events
0d07551 test(compliance): GAP-7 projection — surface LLM10 events
f8af100 test(compliance): tighten LLM10 projection
0505b33 feat(aware): close AST10 gap
32081af feat(audit): independent stdlib chain verifier + 1k fixture
83d40f4 fix(aware): ship MCP adapter + src/policies copy to Dockerfile
e4c5c92 fix(aware): export credential stub as ESM
c31cf23 fix(aware): re-enable OLLAMA_URL via host.docker.internal
07c1053 fix(aware): debounced async index flush for decision-logger
b5e1e2b feat(compliance): ISO/IEC 42001:2023 catalog + framework-mapper entry
d8c470a docs(adr)+catalog: add ADR-055 + reconcile A.2.4/A.7.4/A.9.3
```

(Excludes: `65171a4` v2.8.0 release metadata; `156d58d` v2.9.0 release metadata; `77701f1` / `e89b16e` / `d69ac27` merge commits — content carried by the non-merge commits above.)

### Naming history

Prior marketing materials used "Adaptive Workflow Agent with Recursive Evolution" — a real acronym from earlier iterations of the product. Canonical expansion since v2.8.0 is "Autonomous Compliance Infrastructure for AI Agents". Full historical context: see `NAMING.md` (S354, commit `a5c7bfd`).


## [2.10.0] — 2026-07-21 — OWASP AST10 support (ADR-048)

**Release type:** minor. Closes the remaining 3 AST10 gaps (AST01, AST06, AST08) per ADR-048.

**Coverage:** 10/10 OWASP AST10 risk classes have dedicated rules in `src/compliance/ast10-mapper.js`.
- **H-confidence (3):** AST01 (malicious skills), AST03 (over-privilege write), AST06 (weak isolation)
- **M-confidence (7):** AST02, AST04, AST05, AST07, AST08, AST09, AST10

### Added
- New `src/compliance/ast10-catalog.js` — canonical OWASP AST10 risk catalogue (10 risk classes)
- New `src/compliance/skill-scanner.js` — vendor-neutral skill scanner adapter (NVIDIA SkillSpector default, Cisco compatible)
- New `src/policies/sandbox-decision-emitter.js` — AST06 source-event producer
- `src/compliance/ast10-mapper.js` extended with 3 new rules (Rule 8, 9, 10) closing the remaining AST10 gaps
- `src/policies/tool-observation-proxy.js` extended with AST06 + AST08 source-event producers
- `docs/adr/ADR-048-aware-ast10-coverage.md` — canonical follow-up ADR

### Rules shipped (10/10 AST10 risks)
- **Rule 1** `scannerRequired` → AST01 (H)
- **Rule 2** `publisherProvenance` → AST02 (M)
- **Rule 3** `overPrivilegeWrite` → AST03 (H)
- **Rule 4** `networkManifestIntegrity` → AST04 (M)
- **Rule 5** `untrustedInstructionOrigin` → AST05 (M)
- **Rule 6** `sandboxBoundaryEnforcement` → AST06 (H)
- **Rule 7** `updateWithoutPin` → AST07 (M)
- **Rule 8** `sandbox-boundary-violation` → AST06 (H, closes AST06 gap)
- **Rule 9** `skill-scan-finding` → AST08 (M, closes AST08 gap)
- **Rule 10** `malicious-or-unproven-skill` → AST01 (H, closes AST01 gap)

### Testing
- 25/25 standards tests pass (`test/standards/owasp-ast10/ast01.test.js` … `ast10.test.js` + 2 fanout tests + helpers)
- 44/44 unit tests pass (`test/unit/compliance/skill-scanner.test.js` + `test/unit/policies/tool-observation-proxy-ast06-ast08.test.js`)

### Privacy fix
- Sanitized stale host-path comment in `ast10-mapper.js:526` to clear gitleaks (an operator-specific home path was replaced with a generic `<profile-dir>` placeholder)

### Pre-commit + pre-push hooks
- Layer 1 (pre-commit): ✅ passed (privacy filter + gitleaks clean)
- Layer 2 (pre-push): ✅ passed (public-boundary check on 20 changed scripts, all clean)

## [2.8.0] — 2026-06-30 — Public release

## [2.9.0] — 2026-06-30 — CSA AICM v1 support

**Release type:** minor. Promotes the AICM v1 work from a feature addition to a release milestone.

**Version-bump policy reversal:** An earlier in-session note in this CHANGELOG (under the now-removed "[Unreleased] — AICM v1 support" entry) said there would be no `package.json` version bump because AICM coverage was "a feature addition, not a release milestone." That note was wrong — 184 real AICM v1 control IDs across all 18 domains is a release milestone. Policy reversed; `package.json` is bumped to `2.9.0` and the work is tagged `v2.9.0` (post-v2.8.0; consistent with the github tag pattern).

**Note on github tag pattern:** AWARE's github-side tag pattern is `v2.X.x` (see `v2.7.0`, `v2.7.3`, `v2.8.0` in `git tag --list`). `package.json` was at `1.0.0-phase4-complete` before this release, so there is a one-time inconsistency: `package.json` says `2.9.0` but the codebase line of releases is `v2.7.0 → v2.7.3 → v2.8.0 → v2.9.0`. Future releases should keep `package.json` and github tags aligned on the `2.x` line.

### 2026-06-30 — CSA AICM v1 support (real control IDs)

### Added

- **`scripts/check-public-boundary.mjs`** — companion to the existing
  4-layer privacy filter. Detects operator-internal script binding
  (host paths, operator env dirs, LAN IPs, non-default localhost
  ports, operator org literals, bearer tokens, common secret prefixes,
  connection strings with credentials). Enforces a per-file
  `# public-boundary:` marker convention (`ok`, `operator-internal`,
  `test-fixture`). Pure-analysis scripts are exempt by default. Wire
  it in via `scripts/hooks/pre-push` for Layer 2 coverage on every
  push; the marker grammar and decision logic live in the file-header
  comment.

- **`docs/security/branch-discipline.md`** — documents the dual-remote
  workflow (gitea vs github), the public-boundary rule, and the
  cherry-pick procedure for cutting public releases. Covers the four
  conditions a commit must satisfy to be public-safe and the
  operator-internal marker convention.

- **`.gitleaks.toml` allowlist** — added `scripts/check-public-
  boundary.mjs` to the rule-definition allowlist (its regex literals
  match its own patterns; same self-defining-file pattern as the
  existing hook scripts).

### Changed

- **`scripts/run-phase4-d5.sh`** — `MODAL_PROFILE` default changed
  from the operator's workspace name to `default`. The script is now
  operator-org-agnostic: deploys to whatever Modal workspace is
  named in `$MODAL_PROFILE`. Marked `# public-boundary: ok`.

- **`scripts/aware-up`** — added `# public-boundary: operator-internal`
  marker. The script binds to the operator's local stack topology and
  is not public-safe in this form. See the marker comment for the
  generic placeholder language; the operator-specific values live
  only on the internal `main` branch.

### Fixed

- **`CHANGELOG.md`** — sanitised the v2.7-era historical port-mapping
  reference (line 227 in the prior version) to remove the literal
  coordinator publish port. The internal `main` branch retains the
  historical record; this public copy documents the change
  generically.

### Notes

- This is the first release cut under the new dual-remote discipline.
  The internal gitea repository (`origin`) tracks `main` on every
  push; the public github repository tracks `public/v2.8.x` only at
  release checkpoints. See `docs/security/branch-discipline.md` for
  the procedure future releases follow.

- The public-boundary checker, the 4-layer privacy filter, and the
  pre-push hook on `public/v2.8.x` together enforce that no
  operator-literal value reaches the github tree at any commit.

### AICM v1 support (cherry-picked from main, 2026-06-30)

Real CSA AICM v1 control IDs replace the previous placeholders. 184 verified control IDs across all 18 AICM v1 domains (76% of CSA's published 243-control universe).

- `src/compliance/aicm-v1-catalog.js` — generated AICM v1 control catalog (184 controls × 18 domains)
- `scripts/regenerate-aicm-catalog.js` — regeneration script that pulls from the OpenCRE TRACT public CSV mirror
- `docs/compliance/aicm-v1.md` — coverage documentation, sources, gap analysis
- `src/compliance/framework-mapper.js` — `CSA_AI_CM` framework now backed by the real AICM v1 catalog; all 10 AWARE component mappings updated to use real control IDs
- `src/compliance/evidence-collector.js` — 5 default collectors re-keyed from placeholder IDs to real AICM v1 IDs

**Privacy fix (95f1c25):** `scripts/regenerate-aicm-catalog.js` no longer hardcodes `/tmp/aicm-fetch/` (an operator-machine directory name); uses `os.tmpdir()` for OS-portable temp paths. Caught during the post-commit privacy audit.

**Testing:** 34/34 compliance-mapping tests pass; 18/18 tool-access-control tests pass.

**Sources:** AICM v1 spec at https://cloudsecurityalliance.org/artifacts/ai-controls-matrix ; control IDs verified against the OpenCRE TRACT public CSV mirror (https://github.com/rocklambros/TRACT).

**Open items:**
- Close the 76% → 100% coverage gap (184 → 243 controls) when CSA publishes a non-gated full mirror or OpenCRE updates their TRACT export. See `docs/compliance/aicm-v1.md` § "Closing the coverage gap".

## [Unreleased] — v2 OpenAPI: /tier-promotions + Mandate schemas (2026-07-06)

**Kanban:** t_58ba2031, t_e4aaab5d

### Added

- **`docs/openapi.yaml` v2 surface** — adds the contract RiskMandate.ai
  needs to consume AWARE tier-promotion events. Schemas: `TierPromotion`
  (AWARE event payload), `Mandate` (RM acceptance), `MandateCreate`
  (RM request), `MandateResponse` (RM response). Paths:
  `POST /v2/tier-promotions` (202 Accepted — event ingest) and
  `POST /v2/mandates` (201 Created, 409 on idempotency hit). All new
  paths are protected by `bearerAuth` (JWT) like the rest of the v2 API.

- **`src/v2/tier_promotions_handler.js`** — server-side handler for
  `POST /v2/tier-promotions` (the contract surface above). Validates
  the `TierPromotion` schema hand-rolled against openapi.yaml (required
  fields, UUID format, RFC3339 `promoted_at`, tier enum,
  `additionalProperties: false` at root). Mounted under `/v2` in
  `src/api/index.js` after the bearer-auth gate so 401 falls through
  cleanly. Persistence delegated to the DB-backed writer at
  `src/db/tier-promotions.js` (sibling card `t_5955682e`) via a
  dynamic-import bridge from this CJS handler; if the pool is
  unavailable the handler still returns 202 per the openapi spec
  ("the server has recorded the event; downstream Mandate creation is
  the coordinator's responsibility"). New unit suite:
  `test/unit/api/tier-promotions-handler.test.js` (39 cases — every
  validation branch + every HTTP status path).

### Fixed

- **`src/api/index.js`** — mount the v2 handler at the root path `/v2`
  (per openapi.yaml) rather than under `/api/v2`. The handler is
  lazy-required so a missing SECRET_KEY doesn't take the whole gateway
  down at boot (mirrors the existing identity-v2 mounting pattern).

### Schema-rigor notes

- `additionalProperties: false` on every new object schema (BLOCK-13
  precedent: closed root objects force clients to declare extensions
  explicitly).
- `Mandate.underwriters.minItems: 1` (RM "no executive accepts alone"
  — the deeper "min 2 / no one-person acceptance" rule is enforced by
  the RM policy engine, not the schema).
- `Mandate.expiry` is required on `Mandate` and `MandateCreate`
  (RM "no standing mandates" — grants that should persist must be
  renewed).
- `Mandate.direction` enum deliberately omits `deny` (RM's contract is
  to bound the agent's envelope, not to refuse it).
- `MandateResponse.ramm_level` (integer 1–5) surfaces the RiskMandate
  Maturity Model level alongside the grant, so the AWARE coordinator
  can record how mature the accepting organisation is.

### Out of scope (follow-up cards)

- `src/server.js` route handlers for `/v2/tier-promotions` and
  `/v2/mandates`.
- `src/coordinator/` tier-promotion trigger logic.
- `src/ui/` mandate-history views.
- RiskMandate API client.
- Docker compose changes.

## [Unreleased] — Tier-promotion audit log writer (2026-07-06)

**Kanban:** t_5955682e

### Added

- **`db/migrations/006_tier_promotions_audit_table.sql`** — forward migration
  for the `aware_tier_promotions` audit table. Two UNIQUE columns: `event_id`
  (wire-level UUID, mirrors openapi.yaml `TierPromotion.id`) and
  `idempotency_key` (sha256 of `(agent_id, from_tier, promoted_at, promoted_by)`)
  so coordinator retries can't double-write. Indexes on
  `(agent_id, promoted_at DESC)` and `(promoted_by, promoted_at DESC)` for the
  RM "show me this agent's history" and operator "what did this principal
  promote?" queries respectively.
- **`src/db/tier-promotions.js`** — `recordTierPromotion(conn, promotion)`
  writer. Validates the PBOM capability grammar (`<verb>:<resource>:<scope?>`)
  pre-DB so malformed entries fail loudly in the coordinator log instead of
  landing as garbage that RM can't query. Persists the wire-level TierPromotion
  shape plus the audit-only `policies_evaluated` (array of
  `{policy_id, parameters}` — RM reconstructs the approval rationale from
  this) and `idempotency_key`. ON CONFLICT (idempotency_key) DO NOTHING
  makes retries idempotent; the function also treats `event_id` UNIQUE
  collisions as `reason: 'duplicate'` (covers the case where a retry computes
  the same idempotency key from a re-derived timestamp). Never throws — the
  coordinator's request path is more important than the audit write.
- **`src/db/index.js`** — re-exports `recordTierPromotion`,
  `buildIdempotencyKey`, and `isValidCapability` from the db barrel.
- **`test/unit/db/tier-promotions.test.js`** — 28 new tests covering: pure
  helpers (`buildIdempotencyKey` determinism + field sensitivity,
  `isValidCapability` grammar), validation (every missing-required-field
  branch, invalid tiers, malformed capabilities, malformed
  `policies_evaluated`), connection handling (null conn, conn-without-query),
  happy path (SQL shape + param count + JSONB serialisation), idempotency
  (two identical writes produce exactly one row), distinct promoted_at
  produces a fresh row, `23505` unique-violation treated as duplicate,
  generic insert failure surfaces as `insert-failed` with the error message.

### Coverage

- `tier-promotions.js`: 100% statements / 100% lines / 91.54% branch /
  100% functions.
- Suite-wide: 90.09% statements / 90.09% lines (ADR threshold ≥ 88% ✓).

### Schema-rigor notes

- `policies_evaluated` is a JSONB array of `{policy_id, parameters}` objects
  (not a flat list of IDs) — RM queries need the parameters to reconstruct
  the "why this was approved" rationale.
- `capabilities_added` is validated against the PBOM grammar
  `<verb>:<resource>:<scope?>` pre-DB. Pre-validation means a malformed entry
  surfaces as `{recorded: false, reason: 'invalid-capability'}` instead of
  being persisted and silently ignored by downstream consumers.
- The migration is forward-only (no reversible) per the card body; the
  project convention has been forward-only migrations since 002.

### Out of scope (sibling cards)

- `src/server.js` route handlers for `/v2/tier-promotions` (separate card).
- Automatic emission from `src/coordinator/` tier-promotion logic (separate card).
- RM-side hook + RiskMandate API client (separate card).
- Retroactive backfill from existing tier events (separate card).
- UI surfaces (separate card).

## [Unreleased] — AWARE Evolution COMPLETE ✅ (2026-04-02)

**All 4 phases complete:**
- Phase 1: ✅ Complete (1.1–1.4 all delivered)
- Phase 2: ✅ Complete (ADR (internal), ADR (internal), ADR (internal), ADR (internal) — all APPROVED + IMPLEMENTED)
- Phase 3: ✅ Complete (ADR (internal)–019 all APPROVED/IMPLEMENTED)
- Phase 4: ✅ Complete (compliance-matrix.md documented)

### 2026-04-02 — All ADRs Approved ✅

**ADR Status Updates:**
- ADR (internal) (Phase 2.1 Pheromone Specialists): ✅ APPROVED + IMPLEMENTED
- ADR (internal) (Phase 2.2 Security-Weighted Heuristic): ✅ APPROVED + IMPLEMENTED
- ADR (internal) (Phase 2.3 Quality-Gated Reinforcement): ✅ APPROVED + IMPLEMENTED
- ADR (internal) (Phase 2.4 Hot-Reload Policy): ✅ APPROVED + IMPLEMENTED
- ADR (internal) (Phase 3.3 Decision-Chain Traceability): ✅ APPROVED + IMPLEMENTED
- ADR (internal) (Phase 3.4 GitOps Agent-as-Code): ✅ APPROVED (F-3 resolved, alert-only)

**New ADRs Created:**
- ADR (internal) (Phase 3.3 Decision-Chain Traceability): Hash-chained audit logging for tamper-evident decision trails
- ADR (internal) (Phase 3.4 GitOps Agent-as-Code): Git-based agent definitions with PR workflow and drift detection

**Documentation:**
- All ADRs now have clear approval status
- Phase 3.3/3.4 gaps closed with new ADRs
- EVOLUTION-BRIEF.md fully implemented

## [1.2.1] — 2026-04-01 — Phase 3.1 Implementation

### ADR (internal)/016: Phase 3.1C/3.2 — APPROVED + IMPLEMENTED + TESTED ✅

**Status:** APPROVED (Reviewer, 2026-04-01 22:05 BST, commit b0f7104) | IMPLEMENTED (Coder, 2026-04-01 22:35 BST, commit 5a67661) | TESTED (Tester, 2026-04-01 22:36 BST, commit f20c262)

**Testing:** 40/40 PASS ✅

**Implementation fixes (5a67661):**
- shadow-detector.js: Add confirmedShadow flag for shadow state detection
- tool-audit-logger.js: Fix apiKey redaction (added lowercase 'apikey' to sensitiveKeys)
- evidence-collector.js: Fix custom collector data structure (spread result directly)
- posture-calculator.js: Add priority field to recordGap with severityToPriority mapping

**ADR (internal): Tool Access Control & Enforcement**
- RBAC with 5 roles (admin, coder, researcher, tester, scribe)
- Gateway-level shadow tool detection with confirmedShadow flag
- Parameter schema validation (type/enum/range)
- Audit logging with sensitive data redaction

**ADR (internal): Compliance Mapping & Reporting**
- CSA AI CM, NIST AI RMF, ISO 27001, DORA mapping
- Automatic evidence collection with custom collector support
- Gap tracking with severity-based priority
- Compliance posture calculation and report generation

---

### ADR (internal): Phase 3.2 — Kill Switch Propagation & Emergency Shutdown ✅ APPROVED

**Status:** APPROVED (Reviewer, 2026-04-01 22:38 BST, commit 192db34) | IMPLEMENTED (Architect, commit be5b430)

**Findings fixed:**
- F-1 [MEDIUM]: Acknowledgment etcd write verification with retry
- F-2 [MEDIUM]: Override/Cancel Authority Matrix defined for all severity levels

**Key features:**
- Kill Switch Trigger Types (LOCAL/DOMAIN/GLOBAL severity levels)
- Raft-based broadcast propagation mechanism
- GRACEFUL and FORCED shutdown procedures
- Acknowledgment protocol with etcd write verification
- Post-emergency recovery and re-onboarding
- Override/Cancel Authority Matrix (GLOBAL kills require 3 C-level approvers)
- API endpoints for kill switch management
- Compliance mapping (CSA AI CM, NIST AI RMF, ISO 27001, DORA)

---

### ADR (internal): Phase 3.1B — Behavioural Anomaly Detection ✅ IMPLEMENTED

**Status:** APPROVED (Reviewer, 2026-04-01 21:10 BST) | IMPLEMENTED (Coder, 2026-04-01 21:24 BST)
**Commit:** `06c983e` (approved) | `85b04a1` (implemented)
**Testing:** 14/14 tests PASS

**Implementation:**
- computeZScore(): stddev=0 guard (F-2 fix)
- computeAnomalyScore(): corrected penalty formula (F-1 fix)
- classifySeverity(): uses BOTH anomaly AND trust score (F-3 fix)

### ADR (internal): Phase 3.1B — Behavioural Anomaly Detection ✅

**Status:** APPROVED (Reviewer, 2026-04-01 21:10 BST)
**Commit:** `06c983e`

**Findings resolved:**
- F-1: Penalty formula now INCREASES with anomaly (was decreasing/inverted)
- F-2: stddev=0 guard prevents NaN in computeZScore()
- F-3: classifySeverity() uses BOTH anomaly AND trust score

### ADR (internal): Phase 3.1A — Agent Identity & Authentication Framework ✅

**Status:** APPROVED (Reviewer, 2026-04-01 14:00 BST)
**Commit:** `b61fda3`
**Testing:** 27/27 tests passing (identity-v2.test.js)

**Content:**
- NHI lifecycle state machine (PENDING→APPROVED→ACTIVE→INACTIVE/REVOKED)
- Extended JWT claims: trustDomain, sessionId, executionContext, trustScore
- Zero-downtime credential rotation
- Session binding to execution context
- Identity attestation for cross-agent communication
- Distributed revocation cache with blast radius
- Fixes C-01 (hardcoded secret), C-02 (heartbeat auth), C-03 (fail-closed)

---

### ADR (internal): Phase 2.2 — Security-Weighted Heuristic Function ✅

**Status:** APPROVED (Reviewer, 2026-04-01 20:39 BST)
**Commit:** `39bc2be`

**Findings resolved:**
- F-2: validateWeights() function added to prevent NaN/Infinity
- F-5: ALPHA/BETA explicitly defined (1.0 default)
- F-6: heuristicSum=0 guard prevents division by zero

---

## [1.1.4] — 2026-04-01 — Phase 1.4 Complete

### Phase 1.4 — Kill Switch with Raft Consensus ✅

**Status:** Complete (2026-04-01)

**Components:**
- **RevocationEntry** (C-01): Proper revocation type for emergency shutdown
- **Raft Consensus** (C-02): Majority quorum for kill-switch decisions
- **Vote Granting** (C-03): Proper Raft vote granting via node registry
- **Kill Switch Routes** (C-04): Emergency shutdown endpoints mounted in src/api/index.js

**Testing:** 10/10 kill-switch tests passing (Tester verified)
**Commits:** `d4f44d7`, `aa278ab`, `f711c3d`, `2846e2e`

---

## [1.1.3] — 2026-04-01 — Phase 1.3 Complete

### Phase 1.3 — Behavioural Baseline & Anomaly Detection

**Added:**
- **Metrics Collector** — `src/monitoring/metrics-collector.js` — Singleton service aggregating agent metrics
- **Baseline Service** — `src/monitoring/baseline-service.js` — Rolling 7-day window, z-score computation, statistics (mean, stddev, p50-p99)
- **Anomaly Detector** — `src/monitoring/anomaly-detector.js` — Z-score thresholds (CRITICAL >4σ, HIGH >3σ, MEDIUM >2.5σ, LOW >2σ)
- **Fingerprint Service** — `src/monitoring/fingerprint-service.js` — Prompt injection detection (beyond Phase 1.3 spec)
- **Metrics Store** — `src/monitoring/store.js` — JSON persistence with atomic writes, 30-day retention
- **Metrics Router** — `src/api/routes/metrics.js` — 11 REST API endpoints

**Metric Types:**
- `TOOL_CALL_FREQUENCY` — Tool usage tracking per agent
- `RESPONSE_LATENCY` — Response time distribution
- `ERROR_RATE` — Error frequency per agent
- `DECISION_FINGERPRINT` — Prompt injection detection (beyond spec)

**Review:** ✅ Reviewer APPROVED (2026-04-01)
**Testing:** 47/52 passing | 6 pre-existing auth failures (api.test.js)
**Commits:** `d679ec6`, `e0c0fd2`, `a3ceaec`, `f7e7427`, `653ba7a`, `8159cf7`, `1bc02ce`

---

### Phase 1.2 — Per-Agent Sandbox Policies ✅

**Status:** Complete (2026-03-31)

**Added:**
- **Policy Engine core** — Model, Tool Catalog, Policy Store, Policy Engine, Policy Routes
- **Per-Agent Sandboxes** — sandbox policy schema (tools, network, trust level)
- **Tool Contract Registry**
- **Runtime policy reload without restart**

**Security Fixes (Phase 1.2):**
- Heartbeat spoofing prevention — Policy Engine verifies caller owns slot before heartbeat accepted

**Commits:** `92a9443`

---

## [1.1.1] — 2026-03-29 — Phase 1.1 Complete

### Added
- **Agent Registry** — NHI (Non-Human Identity) lifecycle management
  - `POST /registry/agent` — Register new agent with identity
  - `GET /registry/agent/:agentId` — Retrieve agent details
  - `PUT /registry/agent/:agentId/heartbeat` — Heartbeat with ownership verification
  - `DELETE /registry/agent/:agentId` — Deregister agent
  - `GET /registry/agents` — List all registered agents
  - `GET /registry/agent/:agentId/telemetry` — Decision event telemetry
- **Decision Event Telemetry** — Observable routing decision trails
- **SQLite storage backend** — `src/store/etc7-store.ts` interface
- **etcd storage backend** — `src/store/etcd-store.ts` (production)

### Security Fixes (Phase 1.1)
- `trustDomain` — Server-assigned, not client-supplied (commit 44974f6)
- `webhookUrl` — SSRF protection via blocklist validation (commit 44974f6)

### Testing
- 17/17 unit tests pass
- Integration tests require etcd on port 18900

### Dependencies
- etcd (port 18900) for integration tests

---

## [v2.7.3] — 2026-06-27 — coordinator LLM reachability + probe auth

### Fixes
- **`docker-compose.coordinator.yml`** — the coordinator container now receives the
  LLM provider API key in addition to the existing `LLM_API_KEY`. The internal
  rl-pipeline client reads its credential directly from the environment with no
  fallback to `LLM_API_KEY`, so without this pass-through the provider client
  constructor threw at request time and `/coordinate` returned a backend-failure
  error. Verified live: the `/coordinate` round-trip now returns real LLM
  responses.

- **`docker-compose.coordinator.yml`** — revert the coordinator publish
  port mapping to the schema's documented value. Originally introduced
  as part of an earlier runtime-evidence update but never propagated
  to the schema, README, smoke tests, and probe script that all
  hardcode the same value. The `0.0.0.0` binding rationale is
  preserved; only the port mapping changes.

### Probe
The daily AWARE plugin loadability probe was failing 4/6 because `/coordinate`
requires an authorization credential (added in the Phase 1 security release) but
the probe was sending none. The probe now reads the credential from the
operator's `.env` and includes it on the request, with a no-auth fallback for
dev mode. **The probe now passes 6/6.**

### Operator actions required after upgrading to v2.7.3
- Set the LLM provider API key in the operator's compose `.env` to match the
  canonical credential stored in the OpenClaw gateway configuration. The prior
  value was truncated / wrong tier and was rejected by the provider with a
  401 authentication error.
- Apply the matching probe script change in the operator's probe location. See
  the v2.7.3 commit body for the full diff description.

### Deferred to v2.8.x
- **Adapter-layer bridge in `src/coordinator/index.js`** so a single credential
  name is canonical end-to-end. Today the AWARE code reads `LLM_API_KEY` and
  the rl-pipeline source reads a different name; the compose file passes both,
  but the right long-term answer is one name.
- **Move the loadability probe into `scripts/`** so it ships with every clone
  and operators get updates automatically.
- **Single source of truth for the LLM credential** — compose should read from
  the OpenClaw gateway configuration directly so there is one credential
  location, not two. The current copy-paste is fragile: if the key rotates,
  both files must update.
- **rl-pipeline distribution model.** The public `GoodCISO/aware` clone cannot
  fetch the rl-pipeline source (the URL is intentionally not vendored into the
  image; see the SEC-007/008 design notes in `Dockerfile.coordinator`). Either
  vendor the rl-pipeline source into the public repo, or stop shipping
  `docker-compose.coordinator.yml` to external consumers and document
  "operator-only builds."
- **LaunchAgent supervisor** for the `aware-2-coordinator` container. When it
  exits, nothing restarts it.

### Verification
```
=== aware-plugin loadability probe (2026-06-27) ===
  ok  live install dir exists
  ok  worktree install dir exists
  ok  smoke-test.js passes 26/26
  ok  AWARE coordinator /health responds
  ok  AWARE /coordinate round-trip returns ok:true
  ok  gateway log shows 'aware' plugin registered

=== Summary: 6/6 checks passed ===
PROBE PASSED — aware plugin loadable + AWARE coordinator live.
```

---

## [Prior] — Original AWARE (Distributed Systems Platform)

Original AWARE was a distributed systems platform using ant colony-inspired algorithms for cluster coordination and resource optimization. This is now archived at `docs/legacy/README-v1.md`.

---

## Phase Status

| Phase | Name | Status |
|-------|------|--------|
| 1.1 | Agent Identity Layer | ✅ Complete |
| 1.2 | Per-Agent Sandbox Policies | ✅ Complete |
| 1.3 | Behavioural Baseline | ✅ Complete |
| 1.4 | Kill Switch | ✅ Complete |
| 2.1 | Pheromone Specialists | 🔄 In Progress |
| 2.2 | Security-Weighted Heuristic | ✅ APPROVED (ADR (internal)) |
| 3.1 | Agent Identity & Authentication | ✅ APPROVED (ADR (internal)) |
| 3.1B | Behavioural Anomaly Detection | ✅ IMPLEMENTED (ADR (internal)) |
| 3.1C | Tool Access Control | ✅ APPROVED + IMPLEMENTED + TESTED (ADR (internal), 40/40 PASS) |
| 3.2 | Compliance Mapping | ✅ APPROVED + IMPLEMENTED + TESTED (ADR (internal), 40/40 PASS) |
| 3.2 | Kill Switch Propagation | ✅ APPROVED (ADR (internal)) |

---

*Generated by Chronicler (Scribe) — 2026-04-01*
