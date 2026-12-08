# ADR-085 — Adopt `jose` as the post-quantum-capable JOSE layer, and make the capability a measured fact

**Status:** Proposed (2026-12-05)
**Author:** Cipher (political profile), on the operator's explicit decision ("2. Yes" — adopt `jose` now)
**Reviewers:** required — Sentinel (auditor) for the capability claims; Forge (Coder) for implementation fit
**Supersedes:** nothing
**Related:** ADR-087 (per-agent asymmetric identity), ADR-088 (Phase 1: algorithm, migration shape, key custody), `src/agents/agent-token-verifier.js`, `src/agents/pqc-capability.js`
**Context:** kanban `t_19f532ac` (the `jose` evaluation card)

---

## 1. Why this ADR exists

AWARE's identity layer reaches JWT signing and verification through
`jsonwebtoken@9.0.3`, whose `algorithms` option is a **closed enum**: it exposes
`HS256`, `RS256`, `ES256`, `PS256` and `none`, and nothing else. There is no
`EdDSA` and no ML-DSA.

That constraint is the reason ADR-088 chose `PS256`, and ADR-088 records the
consequence honestly: *"It is **not** post-quantum."* ADR-088 §2.2 lists ML-DSA
as **"Out of scope"** because *"the library cannot reach them"*, and ADR-088
§13.2 records that the PQC path would require *"a fork or hand-rolled JWS
layer"*.

**That premise is no longer true, and it was already corrected inside ADR-087
§2.2 — but the adoption was never made, so the premise remained load-bearing in
practice.** This ADR adopts the dependency that makes it false, and makes the
resulting capability a **measured, testable fact** rather than a claim.

## 2. The decision

**Adopt `jose` (MIT, zero runtime dependencies) as a dependency of this
repository, and add `src/agents/pqc-capability.js` as the single place where the
platform's post-quantum capability is measured and declared.**

`jose` does **not** replace `jsonwebtoken` today. The agent path still signs and
verifies with `jsonwebtoken` and HS256; the human path is untouched. What
changes is that the ML-DSA path becomes **reachable and testable now** rather
than at some unknown future point.

## 3. Why, measured

Every claim below was measured on this host: **Node v26.13.0, npm 11.20.0,
OpenSSL 4.1.0**, `jsonwebtoken` 9.0.3 (the repository's own), `jose` 6.3.0.

| Question | Measurement |
|---|---|
| Does `node:crypto` provide ML-DSA? | **Yes.** `generateKeyPairSync('ml-dsa-65')` → `crypto.sign(null, buf, key)` → **3,309-byte** signature; `crypto.verify` → `true`. `ml-dsa-44`, `ml-kem-512`, `ml-kem-768` also generate and round-trip. |
| Does `jose` carry ML-DSA as a JOSE algorithm? | **Yes.** `generateKeyPair('ML-DSA-65')` → `SignJWT` with `alg: 'ML-DSA-65'` → verified by `jwtVerify`. A **wrong public key** → `ERR_JWS_SIGNATURE_VERIFICATION_FAILED`. A **tampered payload** → rejected. A **mutated signature** → rejected. Compact JWS length **4,487 bytes**. |
| Is `jose` usable from CommonJS? | **Yes.** `require('jose')` works on Node 26.13.0. |
| Does `jose` cover the classical algorithms? | **Yes.** `PS256`, `EdDSA`, `RS256`, `HS256` all sign and verify. |
| What does `jose` cost? | **416 KB**, **MIT**, and it is a **leaf** — `jose@6.3.0` has no `dependencies` field at all, so it adds **no transitive dependency**. |
| Does `jose` fix ES256 signature malleability? | **No — and neither does `jsonwebtoken`.** See §4. |

## 4. What this does NOT buy — stated so nobody has to rediscover it

**`jose` does not fix ES256 malleability.** Reproduced independently: take a valid
ES256 token, replace `s` with `n − s` (P-256 group order `n =
0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551`). The token
bytes differ; **both** libraries accept it:

| Library | Result |
|---|---|
| `jose` 6.3.0 | **ACCEPTED** — payload `{x:1}` verified |
| `jsonwebtoken` 9.0.3 | **ACCEPTED** — payload `{x:1, iat:…}` verified |
| control (untampered) | verified on both |

This is a property of the mathematics, not of the library. **ADR-088's rejection
of ES256 stands, and no library swap "fixes" it.** That is why
`src/agents/pqc-capability.js` lists neither `ES256` nor `RS256`.

**This ADR does not make AWARE's SHA-256 audit chain post-quantum.** The chain's
digest is SHA-256 and the disclosure record publishes `recompute-sha256-chain` as
its verification method. Whether the chain should become digest-agile is a
separate question, owned by the PQC posture document, not by this ADR.

**This ADR does not make a symmetric secret quantum-safe.** HS256 remains what
the agent path uses today, and a 128-bit symmetric digest is not meaningfully
weakened by Grover. The thing that is exposed is **RSA-2048 and ECDSA P-256**,
which is why the Phase 3 target is ML-DSA-65.

## 5. The shape of the change

`src/agents/pqc-capability.js` exposes:

- `probeNodeCrypto()` — synchronous. For each of `ml-dsa-44`, `ml-dsa-65`,
  `ml-kem-512`, `ml-kem-768`: generate, then **round-trip**, then report
  `{available, verified, signatureBytes}`. A capability that generates but does
  not round-trip is reported as **not** verified.
- `probeJose()` — asynchronous. For each of `PS256`, `EdDSA`, `ML-DSA-65`:
  generate a keypair, sign a JWS, verify it, and report
  `{available, verified, jwsBytes}`.
- `probePqcCapabilities()` — the combined report, including `postQuantumReady`,
  which is **derived** from the probe rather than asserted.
- `declaredCapabilities()` — the synchronous *declaration*: the algorithm lists
  and the migration path (`HS256` today → `PS256` under ADR-088 → `ML-DSA-65`
  under the Phase 3 trigger).

The module's header states in terms what it is not: **"It is NOT a migration."**

## 6. Why the capability is a module and not a paragraph

The White House joint statement of 2 December 2026 (ONCD/NSA/CISA) and EO 14412
(91 FR 38483) make the post-quantum question a procurement question, and OMB
Memorandum M-26-15 §4 makes it a *vendor* question: agencies should reference
CISA's "Product Categories for Technologies That Use Post-Quantum Cryptography
Standards" and ensure that requirements for products in those categories include
PQC integration.

That means a customer will ask *"what is your post-quantum position?"* The honest
answer must be checkable, not a paragraph. A probe that **runs the algorithms and
reports what it measured** is checkable; a claim in a document is not. This
module is the difference between AWARE asserting a capability and AWARE
**demonstrating** one.

## 7. Verification performed

| Check | Method | Result |
|---|---|---|
| The capability probe is real, not a constant | Removed `jose` from `node_modules` and re-ran the test | **3 of 8 tests fail**; the `jose` assertions fail, the `node:crypto` ones still pass |
| The probe discriminates | Removed `ml-dsa-65` from the algorithm list and re-ran | **1 test fails** — the non-vacuity control |
| The ML-DSA claim is end-to-end | Measured: sign → verify → wrong key → tampered payload → mutated signature | Wrong key, tampered payload and mutated signature **all rejected** |
| The size assertion is meaningful | ML-DSA JWS (4,487 B) vs PS256 JWS | ML-DSA is larger; the test asserts it, so a probe reporting identical sizes for both would fail |
| Nothing regressed | Full suite on this branch vs `origin/main`, same environment | See §8 |
| The dependency is a leaf | `jose@6.3.0` `dependencies` field | **absent** — no transitive dependency |

**The standard applied is the one ADR-088's review set: a test that cannot fail
is not a receipt.** Every probe assertion is paired with a control that breaks if
the probe is neutered.

## 8. What is deliberately NOT in this ADR

- **No algorithm change.** The agent path still signs with HS256. ADR-088's
  `PS256` migration is `t_8e3ee8a5` and has not started.
- **No change to ADR-087 or ADR-088.** Both live on other branches and ADR-088's
  amendment card (`t_9024512a`) is **blocked** awaiting a reviewer. This ADR
  does not touch them; it records the dependency decision they were waiting on.
- **No claim that AWARE is post-quantum.** It is not. It *can be*, more cheaply
  than ADR-088 assumed.
- **No change to the audit chain's digest.** Separate question, separate owner.
- **No removal of `jsonwebtoken`.** It remains the signing library today.

## 9. Residual risk

| Risk | Assessment |
|---|---|
| `jose` adds a dependency | **416 KB, MIT, zero transitive dependencies.** Low. |
| `jose` is ESM-first | **Measured:** `require('jose')` works from CommonJS on Node 26.13.0. |
| The probe gives false assurance on a host whose OpenSSL lacks ML-DSA | **Mitigated:** the probe *runs* the algorithm. On a host without it, `postQuantumReady` is `false` and the capability entry says `available: false` with the error. It cannot report a capability the host does not have. |
| A future `jose` major changes the API | **Low.** The surface used is three calls (`generateKeyPair`, `SignJWT`, `jwtVerify`). |
| The capability drifts from the migration path | **Guarded by a test:** `declaredCapabilities()` asserts the agent path is `HS256` today and that `ML-DSA-65` is **not** in today's list, so the declaration cannot quietly overstate the migration. |

## 10. The decision, restated

**Adopt `jose` now.** The argument for deferring was that the dependency buys
nothing until the Phase 3 trigger fires — but that was true only of the
*migration*, not of the *capability*. Adopting now means the Phase 3 move is a
change to an algorithm list rather than a change to the identity layer, and it
means the capability is demonstrable **before** a customer asks, rather than
after a FAR rule requires it.
