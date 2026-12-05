# ADR-088 — Per-agent asymmetric identity, Phase 1: the algorithm, the migration shape, and the key-custody boundary

**Status:** Proposed (2026-12-04); **amended 2026-12-05** (Amendment 1 — see §13)
**Author:** Archimedes (Architect)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor); Forge (Coder) for implementation feasibility
**Supersedes:** nothing
**Related:** ADR-087 (per-agent asymmetric identity — the design this implements), ADR-081 (editions and extension contract — §5 is corrected by §7 below), ADR-065 (IETF decoupled agent authorization), `src/agents/identity-provider.js`, `src/agents/identity-provider-v2.js`, `src/api/middleware/auth.js`, `src/agents/attestation-service.js`, `backend/src/constraints/t0/crypto-id.ts`
**Context:** kanban `t_3562f233` (Phase 1 implementation card), parent `t_37e0df01` (Phase 0 README correction), amendment card `t_9024512a` (Sentinel's review)

---

## 1. Why this ADR exists

ADR-087 proposed per-agent asymmetric identity and left two decisions to the architect:

1. **Which algorithm**, given `jsonwebtoken@9.0.3`'s closed algorithm enum and the absence of `EdDSA`.
2. **Whether the shared secret continues to be accepted at all** (ADR-087 §3.3). If a verifier must accept an old `HS256` token alongside a new asymmetric one, that verifier can still mint, and "a verifier cannot mint" is not achieved.

This ADR decides both, corrects ADR-081 §5, specifies the module boundary and the migration shape, and defines the acceptance test that makes the README wording safe to restore. It does not itself change code.

Every measurement below was taken on this host: `node -v` → `v26.13.0`, `process.versions.openssl` → `4.1.0`, `jsonwebtoken` → `9.0.3` (the repo's own `node_modules/jsonwebtoken`).

## 2. Decision A — the algorithm is `PS256`

### 2.1 The decision

Each agent is issued an **RSA-2048 keypair**. Agent identity tokens are signed with **`PS256`** (RSASSA-PSS, SHA-256, MGF1-SHA-256, salt length 32). Verifiers resolve `kid` to the agent's **published public key** and accept `alg` `PS256` only.

### 2.2 Why, measured

| Candidate | Measurement | Verdict |
|---|---|---|
| `EdDSA` | `jwt.sign(payload, ed25519Key, {algorithm:'EdDSA'})` → throws `"algorithm" must be a valid string enum value`. `SUPPORTED_ALGS` (`node_modules/jsonwebtoken/sign.js:14`) has no `EdDSA`; `verify.js:10-19` maintains a parallel closed set. | **Unavailable.** ADR-081 §5's Ed25519 assumption is wrong for this library — corrected in §7. |
| `ES256` | Round-trip signs and verifies. But the library accepts **non-canonical high-S ECDSA signatures**: a signature with `s → n − s` (`n` = P-256 group order) verified as `true` on this host, for a token whose bytes differ from the original. | **Rejected.** Signature malleability means two distinct byte strings both authenticate as the same token — a bad property to buy for an identity scheme, and `PS256` has no equivalent (PSS is randomised, so it is already non-deterministic). |
| `RS256` | Available. | **Rejected in favour of `PS256`.** Same key type, same verification cost, PSS is the modern padding; `RS256` (PKCS#1 v1.5) retains the known padding-oracle failure modes that PSS does not. No reason to start a new scheme on the older padding. |
| `PS256` | `jwt.sign` + `jwt.verify` both succeed; `validateAsymmetricKey.js` permits `PS256` for `rsa` keys; `lib/psSupported.js` is satisfied on Node ≥ 8. | **Chosen.** |
| ML-DSA (post-quantum) | Node 26.13.0 / OpenSSL 4.1.0 **does** provide `crypto.generateKeyPairSync('ml-dsa-65')` and `crypto.sign(null, buf, key)` (measured: 3309-byte signature, verify true, tampered message rejected). But `jsonwebtoken` exposes no ML `alg`. | **Out of scope.** The primitives exist; the library cannot reach them. ADR-087 §4 records the trigger and the three options (fork, replace, hand-rolled JWS). `PS256` is still **classical RSA** and does not satisfy a post-quantum requirement. **(Amended 2026-12-05 — see §13.2: the *tooling* premise of that trigger is now satisfied. `jose@6.2.19` exposes ML-DSA-44/65/87 as JWS algorithms and works end-to-end (measured), so the PQC path is a **dependency swap**, not a fork. This does not change the decision here: `PS256` remains the Phase 1 algorithm, and the trigger is rewritten to be about the threat or the requirement, not about library availability.)** |

### 2.3 Key size and cost

RSA-2048 with `PS256` is the minimum that `jsonwebtoken` accepts cleanly (PSS with a 32-byte salt needs a modulus of at least 2·32 + 2 bytes of headroom). Key generation measured **~40 ms** on this host, so issuing a key at agent-registration time is not a request-path cost. RSA-3072 is a one-line change to the modulus and stays within the same `PS256` code path; it is deliberately **not** taken now (roughly an order of magnitude more generation cost for a threat model that does not require it) and is recorded as a revisitable parameter, not a future abstraction.

### 2.4 What `PS256` does *not* buy

- It is **not** post-quantum. See §2.2.
- It is **not** a hardware-bound key. The private key is protected by custody (§5), not by a HSM.
- It does **not** fix the separate human-identity path. See §4.3.

## 3. Decision B — the shared secret is NOT accepted for agent identity tokens (hard cutover, with drain)

### 3.1 The decision

**Agent identity tokens are `PS256`-only. There is no `HS256` fallback in the agent-token path.** A verifier configured for agent tokens accepts exactly one algorithm, resolves the signing key through the published public-key set, and holds no shared secret that could produce a token.

Legacy `HS256` agent tokens are **rejected with a distinguishable error** (`LEGACY_ALG_REJECTED`), not silently accepted and not silently treated as a generic signature failure. The reason is operator legibility: during the drain window the operator must be able to see that a client is still presenting an old token.

### 3.2 Why not an additive migration

ADR-087 §3.3 named the trap: a verifier that accepts both an old `HS256` token and a new asymmetric token holds the symmetric key and can therefore still mint. "A verifier cannot mint" would then be false, and the README wording could not be restored. The two admissible shapes were a per-agent registry with the fallback **disabled by default**, or a hard cutover.

This ADR takes the **hard cutover**, with the drain handled by token *expiry*, not by key acceptance:

- Agent tokens are short-lived by construction: `identity-provider-v2.js` sessions are 15 minutes in production (30 in staging); `identity-provider.js` tokens are 1 hour. A hard cutover therefore drains in **at most one hour** with no in-flight token ever needing to be accepted by a symmetric path.
- Because the symmetric path is **never** enabled, the property "a verifier cannot mint" holds from the first deployment of the new code, not after the drain completes.

### 3.3 The one thing that is *not* cut over

`src/api/middleware/auth.js` signs and verifies **human** user tokens (`User` model; claims `username`, `role`) with `HS256` over the system `SECRET_KEY`. That path is **unchanged** by this ADR and keeps its symmetric secret. Rationale, stated so a future reader does not read it as an oversight:

- A human user token and an agent identity token are **different subjects**. The agent path resolves `kid` → public key and accepts `alg: PS256` only; a human path token has no `kid`, no `agentId`, and cannot be verified by the agent path.
- The human path's secret-holder is the **operator**, which is the correct model for a self-hosted deployment (ADR-081 §5: "the holder of the secret is the attestor"). Removing that would change the human login model, which is not in scope for Phase 1.
- The separation is enforced, not merely intended: the agent verification path's algorithm allowlist contains no `HS*` entry, and the human path's allowlist contains no `RS*`/`PS*`/`ES*` entry (see §4.3).

### 3.4 Revocation is now a key operation

Under `HS256`, revoking an agent meant flipping agent state and clearing a credential. Under asymmetric signing, **removing the `kid` from the resolvable public-key set is the revocation**: the verifier can no longer resolve the key, so the signature cannot be checked. Revocation is therefore implemented as a key-registry status change (§5), with agent-state checks retained as a second, independent gate.

## 4. Scope — what changes, what does not

### 4.1 In scope

1. A new per-agent key registry module in `src/`.
2. Both identity providers sign with the agent's **private** key and verify against the agent's **public** key.
3. `keyid` becomes load-bearing: `kid` → published public key, via an explicit resolution step.
4. Key lifecycle: issuance, storage, rotation, revocation, publication, resolution.
5. The acceptance test (§6).
6. README + dashboard T1 wording restored **after** the code lands, and `CHANGELOG.md` under **Unreleased**.
7. **(amendment)** The attestation service's verification path (`src/agents/attestation-service.js`) — it must verify signatures, and it must route through the identity provider's verifier so that it follows the algorithm change automatically rather than carrying a second, algorithm-specific verification call. Implementation: card `t_db96777e`. See §4.2.1.

### 4.2 Explicitly out of scope

- The human user path (`src/api/middleware/auth.js` `generateToken`, `/login`, `/register`). Unchanged apart from the algorithm-allowlist hardening in §4.3.
- The 23 SHA-256 call sites in `src/`. They are content addressing and cache keys, not signatures (ADR-087 §1.2). **Do not restate them as a weakness.**
- The attestation **cache key** (`src/agents/attestation-service.js:196`). Unkeyed, used for lookup, not a signature.
- A hosted-tier / KMS custody story (ADR-081 §5's commercial tier). This ADR defines a **self-hosted** custody model that works today; the hosted model remains ADR-081's subject and must be reconciled with ADR-088 §7.

### 4.2.1 IN SCOPE (amendment) — the attestation service's VERIFICATION path

**Amendment 1 corrects §4.2.** The earlier draft listed `src/agents/attestation-service.js` under "explicitly out of scope" on the strength of one line — `:196`, the cache key — and the change list in §9 never mentioned the module at all. That was an over-broad exclusion: the module contains two distinct things, and only one of them is out of scope.

Measured on this host, on this branch:

- `src/agents/attestation-service.js:146-158` — `_decodeToken(token)` is a **bare base64url decode of the payload segment**, with the source comment "Simple base64 decode without verification". It never checks the signature.
- The module **does not import `jsonwebtoken`** (`grep -n "require(" src/agents/attestation-service.js` → only `crypto` and `../api/models/Agent`). There is no signature check anywhere in it.
- `_verify()` (`:65-141`) checks temporal validity, trust-domain match, agent existence, agent state, revocation, and optional session binding — and then returns `{ verified: true, ... }`.

**Consequence: the attestation path accepts a token with an arbitrary signature.** A token whose signature segment is a literal bogus string is accepted with `verified: true` and with every attacker-controlled claim (`agentType`, `clearance`, `declaredTrustScore`, `capabilities`) taken verbatim from the forged payload. Sentinel reproduced this end-to-end against the live gateway (`POST /api/identity-v2/verify` → HTTP 200 `{"verified":true,...}`) with a `role: 'user'` bearer token, and the route does not check `role`.

**This is not fixed by ADR-088.** ADR-088 changes the algorithm the *issuer* signs with. This path never calls the verifier, so no change to the issuer's algorithm, key format, or `kid` scheme reaches it. Left unaddressed, Phase 1 would land with a path that still accepts unsigned tokens — and, worse, it would then *look* as though the §6 acceptance test had established the T1 property.

**Therefore the attestation verification path is IN scope for Phase 1**, and §9 gains a change item for it (§9.4a). The implementation card is `t_db96777e` ("attestation service never verifies the JWT signature"), which is the implementation of this change and must land with it. The *fix itself* is independent of the signing algorithm and does not wait for Phase 1 — it is a live, reachable signature-verification bypass today, and it is tracked as its own card precisely so it is not sequenced behind the migration.

**Also in scope, on the same path** (Sentinel, same file): `src/api/routes/identity-v2.js:296` passes `attestations` as an array of **strings** to `verifyBatch`, while `attestation-service.js:264` expects an array of **objects** (`att.token`). A string array yields `att.token === undefined`, `_hashToken(undefined)` throws `ERR_INVALID_ARG_TYPE`, and the route returns HTTP 500 — so `/verify-batch` is broken for its documented input shape and never actually batch-verifies. The fix card owns both.

### 4.3 One hardening that belongs with this change

`src/api/middleware/auth.js:41` calls `jwt.verify(token, SECRET_KEY, cb)` **without an `algorithms` allowlist**. `jsonwebtoken` defaults to the HMAC family when the key is a string, so today it is not exploitable — but the allowlist is what makes the human path and the agent path mutually exclusive by construction rather than by default. This ADR requires `algorithms: ['HS256']` on the human verification path and `algorithms: ['PS256']` on the agent verification path. It is a one-line change and it removes a class of algorithm-confusion failure from the path that the whole design depends on being narrow.

## 5. Key custody — the operator decision, recorded

### 5.1 Custody model

The **issuer** holds each agent's private key; **verifiers** hold only public keys. In the shipped single-process deployment the issuer and the verifier are the same process, so the property is enforced by the **registry API surface**, not by process separation:

- `KeyRegistry.publicView()` — resolves `kid` → public key. Exposes **no** private key material. This is the object every verification path is given.
- `KeyRegistry.issuerView()` — mints and signs. Requires the master key.

A verifier constructed with `publicView()` cannot mint, because the object it holds contains no private key and a public key cannot sign (`jwt.sign` with a public key throws `secretOrPrivateKey must be an asymmetric key when using PS256` — measured).

### 5.2 At rest

- **Private keys**: encrypted with **AES-256-GCM** under a key derived from the environment variable `AWARE_AGENT_KEY_MASTER_KEY` (≥ 32 characters, required in production; in development only, it may be derived from `SECRET_KEY` — see §5.2.1 for the hard production-mode rule). Stored as `{iv, tag, ciphertext, kekVersion}` — the persisted file contains **no PEM header**, so no credential-class string is written to disk or into the repository.
- **Public keys**: stored in plaintext. They are public by construction, and the whole point is that they are published for verification.
- **Storage**: `src/data/agent-keys.json` (git-ignored, alongside the existing `src/data/agents.json` convention), with a `src/data/agent-keys.json.template` for the seeded shape, and an explicit `.gitignore` entry.
- **Never** in the npm tarball: `package.json`'s `files` whitelist does not include `src/data/*.json` beyond the two explicit templates, and the new file is not a template.

#### 5.2.1 The development fallback is ABSENT in production mode (amendment)

The earlier draft of this section permitted deriving the agent-key master from `SECRET_KEY` in development "with a startup warning", and §9.1's fail-closed rule read "no `AWARE_AGENT_KEY_MASTER_KEY` **and no development fallback**". That wording leaves the production posture ambiguous: a warning is not a control, and a fallback that is merely *not-warned-about* in production is still present.

**Decision: the `SECRET_KEY` derivation exists ONLY when the process is explicitly in development mode.** In production mode the derivation is **not merely unwarned but absent**: the code path that derives from `SECRET_KEY` does not run, and a missing `AWARE_AGENT_KEY_MASTER_KEY` is a hard startup failure.

The production-mode signal is the one the codebase already uses: `process.env.NODE_ENV === 'production'` (measured — `src/api/index.js:57,347`, `src/api/models/User.js:28,33,42`, and `src/api/routes/identity-v2.js:55` reads `config.environment || process.env.NODE_ENV || 'production'`). Note that last default: an unset `NODE_ENV` resolves to **production** on the identity-v2 path, so an unset environment must not be treated as development. The registry should follow the same resolution, i.e. treat the mode as production unless it is affirmatively one of the development values.

The reason is specific, not stylistic. The same `SECRET_KEY` currently signs **human admin tokens** as well as agent tokens:

| Path | Secret | Site |
|---|---|---|
| Agent identity (v2) sign/verify | `SECRET_KEY` via `resolveSecretKey` | `src/api/routes/identity-v2.js:47-52` → `src/agents/identity-provider-v2.js:179,211` |
| Agent identity (v1) sign/verify | `SECRET_KEY` | `src/agents/identity-provider.js:89,111` |
| **Human user** sign/verify | `SECRET_KEY` | `src/api/index.js:137-146,192-201`; `src/api/middleware/auth.js:6,41,86` |

Deriving the agent-key master from it would re-merge the two blast radii that ADR-088 exists to separate: a leak of `SECRET_KEY` would again yield every agent's private key as well as every human admin token. The separation is the whole point of the change, and it must not have a soft edge.

**Implementation requirement:** the fallback must be *structurally* unreachable in production, not gated by a warning. A single boolean read from the environment mode at module load, with the derivation branch returning early, is sufficient. A test asserts that constructing the registry in production mode without `AWARE_AGENT_KEY_MASTER_KEY` **throws**, and that in development mode it does not.

#### 5.2.2 The key-encryption key is versioned (amendment)

The master key encrypts every agent's private key. To rotate it without re-keying every agent, each stored record carries the **KEK version** that encrypted it.

- The stored record becomes `{iv, tag, ciphertext, kekVersion}` (the `kekVersion` field is additional to the shape in §5.2; the persisted file format changes, so `src/data/agent-keys.json.template` and any migration of an existing file are part of the implementation).
- The registry holds a **set** of key-encryption keys, addressed by version: `masterKey_v1`, `masterKey_v2`, … Each is a distinct secret; the registry knows the **current** version and retains previous versions for as long as records encrypted under them exist.
- The environment supplies the current version's material; previous versions are supplied alongside it. The exact shape (one env var per version, or one JSON blob) is an implementation detail, but it must be sufficient to re-wrap without a second deployment of the old key's material being lost.

**Re-wrap (in place, no re-keying):** re-encrypting a record under the new version does **not** change the agent's keypair and does **not** change its `kid`. The record's ciphertext is decrypted under its recorded `kekVersion` and re-encrypted under the current version; the plaintext private key, the public key, and the `kid` are untouched. Consequences, all of which are properties the design wants:

- **Tokens already in flight keep verifying.** Verification uses the public key; the public key does not change. There is no re-issue and no revocation.
- **No re-keying of any agent.** The blast radius of a master-key rotation is a rewrite of the key store, not a re-issue of every agent identity.
- **Old versions are retained until no record references them.** Deleting a KEK version whose records still exist makes those private keys undecryptable — i.e. it *is* the key-loss event of §10. The registry must refuse to drop a version that live records reference.

**The alternative — "master-key rotation requires re-keying every agent" — is explicitly rejected.** It is defensible for a one-off emergency, but it is not a rotation procedure: it converts a custody rotation into a fleet-wide re-issue, with a re-issue window, a `kid` change per agent, and a revocation per agent. The re-wrap path is a small amount of extra machinery (a version tag on the record, a set of KEKs, a re-encrypt pass) and it removes that failure mode entirely. Sentinel's review raised the choice; this ADR takes the re-wrap side.

### 5.3 The `kid` format

`kid` must be a string (`jsonwebtoken` requires `keyid` to be a string). Format: `ak_<16 hex of sha256(publicKey DER)>` + `_` + `<8 hex of a random suffix>`. The hash of the public key binds the `kid` to the key it names — a `kid` cannot be swapped onto another agent's key without changing the resolved key — and the random suffix keeps two issuances for the same agent distinct. The previous value, `String(agent.id)`, is retired: it was a label with no key behind it.

### 5.4 Rotation and revocation semantics

| Operation | Effect | In-flight tokens |
|---|---|---|
| **Issue** | New keypair for an agent; `kid` becomes resolvable; status `active`. | — |
| **Rotate** | New keypair; new `kid`; previous key marked `retired` with `retiredAt = now + tokenTtl`. | Tokens signed by the retired key keep verifying until `retiredAt`, then stop resolving. |
| **Revoke** | Key marked `revoked`; `kid` stops resolving **immediately**. | Tokens signed by it fail verification at once. |
| **Re-wrap the master key** (amendment, §5.2.2) | Each stored private-key record is re-encrypted under the current KEK version. **No keypair changes; no `kid` changes; no agent is re-keyed.** Old KEK versions are retained while live records reference them. | **Unaffected.** Verification uses the public key, which does not change. Tokens keep verifying across the rotation. |

Rotation is therefore *not* a flag-day cutover for the holder's own tokens — it is bounded by token TTL (≤ 1 hour, §3.2) — while revocation is immediate, which is the property an incident needs.

**Master-key rotation is a different operation from agent-key rotation, and the two are not interchangeable.** Rotating an *agent* key changes that agent's `kid` and eventually invalidates that agent's tokens. Rotating the *master* key changes only the wrapping of the private key at rest. The table now carries both so the distinction cannot be lost. The master-key path is specified in §5.2.2; its failure modes are in §10.

## 6. The acceptance test — a verifier-only holder cannot mint

The whole change stands or falls on one test, and the test must be **non-vacuous** (it must fail against the pre-change code).

**Test file:** `test/unit/agents/per-agent-asymmetric-identity.test.js` (new). Runner: the repo's `node --test` (`npm test` covers `test/unit/**/*.test.js`).

Required assertions:

1. **A verifier holding only the published public key cannot mint a token that verifies.**
   - Build the registry, issue a key for a test agent.
   - Take a `publicView()`-resolved public key and attempt `jwt.sign(payload, publicKey, {algorithm:'PS256'})` → **must throw**.
   - Attempt the same with the *registry's* verification object → **must throw**.
   - **Negative control (proves non-vacuity):** with the same public key, attempt `jwt.sign(payload, privateKey, {algorithm:'PS256'})` → **must succeed**, and the resulting token **must verify**. If this control fails, the test is broken, not the code.
2. **A token signed by another agent's key does not verify.** Forge a token with agent B's private key and agent A's `kid` → must fail.
3. **A token whose `kid` is unknown does not verify.** Must fail with the resolution error, not a generic failure.
4. **A token signed with `HS256` over the system `SECRET_KEY` does not verify** at the agent path, and the error is `LEGACY_ALG_REJECTED`.
5. **Rotation and revocation behave as specified in §5.4**, including the in-flight window.
6. **(amendment) A token with a bogus signature is REJECTED at the attestation path.** `POST /api/identity-v2/verify` (and `AttestationService.verifyAttestation`) must return `verified: false` for a token whose signature segment is not a valid signature over its payload — including a token whose payload asserts `agentType: 'admin'` and `clearance: 'admin'`. **Negative control (proves non-vacuity):** the same request with a genuinely signed token returns `verified: true`. Without this control, a `verifyAttestation` that returns `verified: false` for *everything* — a broken service — would pass the assertion, and the whole point of the test is to show the path distinguishes.
   - This assertion is the one that makes §6's other assertions meaningful on this path: without it, "the attestation path accepts an unsigned token" and "the attestation path verifies signatures" are indistinguishable from the outside, and a Phase 1 landing that only changed the issuer's algorithm would look like a pass.
   - It is also the assertion that would have caught the defect Sentinel reproduced. It must be implemented by card `t_db96777e` **and** kept by the Phase 1 test, so the property cannot regress silently when the signing algorithm changes.
7. **(amendment) The attestation path's verification goes through the identity provider's verifier**, not a second, algorithm-specific `jwt.verify` call in the attestation module. The §6 test must assert this **behaviourally**: change the registered algorithm and the attestation path follows. A duplicate verification call is a defect even when it is currently correct, because it is a second place to forget the algorithm when it changes.
8. **(amendment) The development fallback is absent in production mode** (§5.2.1): constructing the registry with no `AWARE_AGENT_KEY_MASTER_KEY` in production mode **throws**; in development mode it does not.
9. **(amendment) Master-key re-wrap does not change any `kid`** (§5.2.2): after a re-wrap, every agent's `kid` is unchanged, every public key is unchanged, a token signed before the re-wrap still verifies, and no agent is re-keyed. The negative control is that an *agent*-key rotation **does** change the `kid` — without that control, a re-wrap that silently re-keys every agent would pass this assertion.

**Why this test is non-vacuous against the pre-change code:** before this change, the agent path verified with `jwt.verify(token, this.secretKey, {algorithms:['HS256']})` — the verification key *was* the signing key. Assertion 1's first two checks (cannot mint from what the verifier holds) cannot pass under that code, because what the verifier holds signs. The pre-change code therefore fails the test; the test is not a description of behaviour that already held.

## 7. Correction to ADR-081 §5

ADR-081 §5 states: *"The hosted tier uses **Ed25519** with the private key in a KMS/HSM."* **This is not implementable with the shipped JWT library.** `jsonwebtoken@9.0.3` has no `EdDSA` in its closed algorithm enum (measured: `jwt.sign(..., {algorithm:'EdDSA'})` throws `"algorithm" must be a valid string enum value`), and the vendored `jwa` does not implement it either.

ADR-088 adds this correction, to be applied to ADR-081 §5 as an appended correction note (the ADR's own history is not rewritten):

> **Correction (2026-12-04, ADR-088).** The hosted tier's signature algorithm is **`PS256`** (RSA-PSS, SHA-256) — not Ed25519. `jsonwebtoken@9.0.3` cannot sign or verify `EdDSA`; its `SUPPORTED_ALGS` enum is closed. If Ed25519 is a hard requirement for the hosted tier, the decision is to fork or replace `jsonwebtoken`, or to hand-roll a JWS layer over `node:crypto` — and that decision changes the token format, the `alg` registry, the key storage format, and the verifier's key-resolution interface. That decision is not taken by this ADR; ADR-087 §4 records the trigger conditions for it.
>
> **Amendment (2026-12-05, ADR-088 §13.2).** The option list above is now **narrower, and the narrowing matters**: `jose@6.2.19` supports `PS256`, `EdDSA` **and** ML-DSA-44/65/87 as JWS algorithms, works end-to-end on Node 26.13.0, and is `require`-able from CommonJS (measured — §13.2). So the honest option list is **"stay on `jsonwebtoken` + `PS256` until the trigger fires, then swap the token layer to `jose` + ML-DSA-65"** — a dependency swap, not a fork and not a hand-rolled JWS layer. This is *not* a decision to migrate now; `PS256` remains correct for Phase 1, and `jose` is not yet a dependency of this repo (verified: `npm ls jose` → empty).
>
> **One caveat carries forward:** `jose` also **accepts** a high-S (malleable) `ES256` signature — reproduced independently for this amendment, and the same flip is accepted by `jsonwebtoken` (§13.2). Switching libraries does not change ADR-088's rejection of `ES256`.

## 8. Reconciliation of `backend/src/constraints/t0/crypto-id.ts`

ADR-087 §1.1 established that this file implements a per-agent asymmetric shape but is **not wired** (nothing in `src/` imports `backend/src/constraints`), **not shipped** (absent from `package.json`'s `files` whitelist and from the `Dockerfile` runtime stage), and **not the shipped tier model** (it calls the constraint `T0-3` at tier `T0`, while the README places Crypto Identity at `T1`).

**Decision: retire it explicitly, and tombstone it in place.**

- It is **not** reconciled into `src/`, because its shape is the wrong one to reconcile: it signs raw action payloads with `createSign('RSA-SHA256')` and keeps keypairs in an in-process `Map`, which is not a JWT, has no `kid` resolution, no persistence, no rotation, no revocation, and no key custody. Porting it would import a second, parallel identity mechanism into the product — exactly the "unwired asymmetric implementation next to a shared-secret one" failure ADR-087 §1.1 warns about, in its mirror image.
- It is **not** deleted, because deleting a file in a checkout shared by ~20 agents is a destructive act with no benefit, and a tombstone is more legible than an absence.
- The tombstone is a header on the file stating: retired by ADR-088; superseded by `src/agents/key-registry.js`; not wired, not shipped, and **not** the implementation of the T1 crypto identity; do not read it as one.

The `docker-compose.yml` service named `aware-backend` continues to be misleadingly named (it runs the repo-root `npm start` → `src/api/index.js`). That naming is out of scope here and is recorded as a separate readability defect.

## 9. Implementation plan — the concrete change list

Repository: the AWARE repo (this document's repo). Base branch: `feat/adr-088-per-agent-asymmetric-identity` (carries ADR-087 + the Phase 0 README correction). Work in a **separate git worktree**; the checkout is shared by ~20 agents — do not reset, clean, stash, or checkout anything a peer owns.

### 9.1 New: `src/agents/key-registry.js`

Public surface (names are normative; the implementation may add internals):

| Member | Contract |
|---|---|
| `issueKey(agentId, opts)` | Generates an RSA-2048 keypair, encrypts the private key at rest (§5.2), publishes the public key, returns `{keyId, alg:'PS256', publicKeyPem, createdAt}`. Idempotent per `agentId` unless `opts.force`. |
| `rotateKey(agentId, opts)` | Issues a new key; marks the previous `retired` with `retiredAt = now + ttl` (§5.4). |
| `revokeKey(agentId, keyId)` | Marks `revoked`; the `kid` stops resolving immediately. |
| `resolvePublicKey(keyId)` | Returns the public key for an `active` (or not-yet-expired `retired`) key; `null` otherwise. The **only** resolution path a verifier may use. |
| `publicView()` | A verifier-facing facade exposing `resolvePublicKey` and **no** private-key accessor. |
| `issuerView()` | An issuer-facing facade exposing `sign(agentId, payload, jwtOptions)` and the lifecycle operations. |
| `listKeys(agentId)` | Metadata only (no key material) — for the operator-facing API. |
| `rotateMasterKey(opts)` **(amendment, §5.2.2)** | Re-wraps every stored private-key record under the current KEK version, in place. Changes no keypair and no `kid`. Refuses to drop a KEK version that live records still reference. |
| `currentKekVersion()` **(amendment, §5.2.2)** | The KEK version new records are encrypted under. |

The module must fail closed: no `AWARE_AGENT_KEY_MASTER_KEY` and no development fallback → refuse to start rather than issue keys under a default.

**(Amendment, §5.2.1.)** "No development fallback" means **absent in production mode**, not merely unwarned: the `SECRET_KEY` derivation branch must be unreachable when the process is in production mode (§5.2.1 for the signal). A registry constructed in production mode without `AWARE_AGENT_KEY_MASTER_KEY` **throws**; in development mode it may derive.

**(Amendment, §5.2.2.)** The persisted record carries `kekVersion`; the registry holds a *set* of KEKs indexed by version, with the current version known. The record shape, the key-store template, and the re-wrap pass are part of this change item.

### 9.2 `src/agents/identity-provider-v2.js`

- `constructor`: accept `{keyRegistry}` (or construct one from config) instead of `config.secretKey`. **`config.secretKey` is no longer used for signing** — the constructor must not retain it as a signing material, or the property is void.
- `_issueToken`: sign with `PS256` via `issuerView()`, `keyid` = the agent's `kid`.
- `verifySession`: verify with `algorithms: ['PS256']` against `publicView().resolvePublicKey(kid)`. An `HS256` token → `LEGACY_ALG_REJECTED`. An unknown `kid` → a distinct `KEY_NOT_FOUND` (not a generic `INVALID_TOKEN`).
- Keep the existing session/expiry, trust-domain, agent-state, and `declaredTrustScore` back-compat behaviour exactly as it is. The claims set does not change.

### 9.3 `src/agents/identity-provider.js` (v1)

Same three changes. **Both** providers are ported; neither is retired. Rationale: `identity-provider.js` has no runtime caller inside `src/` (its only in-repo consumer is `test/unit/governance/provenance-fixes.test.js`, which reads its **source text**), so retiring it would be a breaking change to a class exported from the published package (`package.json`'s `files` whitelist includes `src/agents/`) for no gain, while leaving it on `HS256` would keep a shared-secret signing path alive in the codebase — which would contradict the claim this whole change exists to make true.

### 9.4 `src/api/middleware/auth.js`

- Add `algorithms: ['HS256']` to the human verification call (§4.3). Human path otherwise unchanged.
- `generateToken` unchanged.

### 9.4a `src/agents/attestation-service.js` **(amendment — new item)**

This item was **absent** from the earlier change list, and its absence is what let a live signature-verification bypass survive into an otherwise thorough Phase 1 plan (§4.2.1). The module's verification path must:

1. **Verify the signature.** `_verify` must not derive its claims from `_decodeToken`'s bare payload decode. It must call the identity provider's verifier (the same call the agent path uses), so the algorithm allowlist, the `kid` resolution, and the `LEGACY_ALG_REJECTED` / `KEY_NOT_FOUND` error taxonomy are **shared** rather than re-implemented.
2. **Route through the provider, not through a second `jwt.verify`.** A second, algorithm-specific verification call inside the attestation module is a defect even while it is correct: it is a second place to forget the algorithm when it changes, and the §6 assertion 7 exists to catch exactly that.
3. **Preserve the claim checks it already performs** — temporal validity, trust-domain match, agent existence, agent state, revocation, optional session binding. The fix is to add signature verification, not to replace the existing gates with it.
4. **Reject a token whose `kid` does not resolve** (`KEY_NOT_FOUND`), rather than falling back to reading claims from the payload. This is the specific way the current defect is prevented from returning in a partial fix: the current code has no `kid` resolution at all, so a fix that verifies the signature but still resolves claims from the decoded payload would remain forgeable for any `kid` it cannot resolve.
5. **Not break the cache.** The attestation cache key is `sha256(token)` (§4.2) and stays out of scope as a *keying* question; but a cached `verified: true` result for a token that would now be rejected must not survive the change. The cache is populated only after a successful verification, so verifying first is sufficient; the implementation must not reorder to consult the cache before verification.
6. **Fix the `/verify-batch` input shape** (`src/api/routes/identity-v2.js:296` passes strings; `attestation-service.js:264` expects `{token}` objects). Currently HTTP 500 on the documented input shape, and it never batch-verifies anything.

**Implementation card: `t_db96777e`** (assignee: coder). This card is the implementation of this change and is linked from this ADR. It is independent of the signing algorithm and **does not wait for Phase 1** — it is a live bypass today, which is why it is a separate card rather than a line in §9.

### 9.5 `backend/src/constraints/t0/crypto-id.ts`

- Add the retirement tombstone header (§8). No behavioural change; the file is not in the shipped tier.

### 9.6 Tests

- New: `test/unit/agents/per-agent-asymmetric-identity.test.js` — the §6 acceptance test, in full, including the negative control and the four amendment assertions (6–9).
- New (amendment): the attestation-path assertions of §6.6–6.7 — the bogus-signature rejection and the provider-routing check — must be **kept** by this test even though `t_db96777e` implements them. The property belongs to the design, not to the card that first fixed it; if the card's test is later deleted, the property must not go with it.
- Update: `test/unit/governance/provenance-fixes.test.js` — the R7 rotation-guard assertions currently read `src/agents/identity-provider.js` **as text** and assert on the *shape* of the rotation check (`decoded.rotatedFrom && agent.credentials.current !== decoded.rotatedFrom`). Porting the provider must not silently drop that guard. The rewritten test must keep asserting the rotation guard is **reachable**, and must itself be shown to fail if the guard is removed.
- `test/identity-v2.test.js` is a **Jest** file (`jest.mock`, `describe`/`it`) and is not covered by `npm test` (`node --test 'test/unit/**/*.test.js'`). Confirm what the CI gate actually runs before assuming it covers the v2 provider, and place new v2 coverage where the runner picks it up.

### 9.7 Documentation, **only after** the code lands and the acceptance test passes

- `README.md` — restore the strong T1 wording ("an identity it can't fake") **only** once §6 passes.
- `src/ui/src/components/ConstraintEnforcementView.js` — the T1 description must match the shipped behaviour.
- `CHANGELOG.md` — entry under **Unreleased**.
- `docs/adr/ADR-081-aware-editions-and-extension-contract.md` — append the §7 correction note to §5.

**(Amendment — the restored wording must not overstate.)** The property §6 establishes is **"a verifier-only holder cannot mint"**. It is **not** "the platform cannot mint". §5.1 says plainly that in the shipped single-process deployment the issuer and the verifier are the same process, so a compromised AWARE process can still mint for every agent; the separation is enforced by the `publicView()`/`issuerView()` **API surface**, not by process isolation. The restored README wording must carry that distinction explicitly.

This is not a stylistic caveat. It is the same class of overstatement that Phase 0's README correction (`t_37e0df01`, commit `550bfb87`) just removed — a claim the code does not support. Restoring the strong wording without the caveat would reintroduce the defect Phase 0 fixed, in a place where a reader is likelier to believe it, because by then the algorithm is genuinely better.

Concretely, the restored wording may say that an agent's identity is **not forgeable from the verifier's key material** (and that a leaked agent key compromises one agent rather than the population). It may **not** say that the platform cannot mint agent identities, nor that a compromise of the AWARE process is contained.

### 9.8 Gates

- `npm test` (node --test) passes.
- `npm run lint` passes for the changed files.
- `scripts/pre-commit-check.sh` passes (ADR numbering, privacy filter, stale-reference rule).
- No credential-class finding from the gitleaks scan in `scripts/hooks/pre-push`.

## 10. Failure modes

| What breaks first | How it is detected | How it is recovered |
|---|---|---|
| **A stale client keeps presenting an `HS256` agent token** after the cutover (≤ 1 hour of exposure). | The agent path returns `LEGACY_ALG_REJECTED` — a distinct, greppable error, not a generic signature failure. | Client re-issues against the new endpoint. No server-side fallback is provided *by design* (§3.2): a fallback would restore the mint capability. |
| **The master key is wrong or absent at startup.** | The registry fails closed at construction: no key material is issued, and the identity provider refuses to sign. The agent path returns `KEY_NOT_FOUND`/`SIGNING_KEY_UNAVAILABLE`, not a token signed under a default. | Operator sets `AWARE_AGENT_KEY_MASTER_KEY` (or restores the correct one) and restarts. **Mechanism of loss, precisely:** losing the master key does not make tokens unverifiable — verification uses the **public** key, and the master key never verified anything. What happens is that the **private key cannot be decrypted**, so the agent cannot be re-signed and its old `kid` must be revoked; existing tokens then fail because their `kid` no longer resolves, not because verification broke. The recovery is re-issue (rotation) of the affected agents' keys. (Amended — the earlier draft said "every issued token is unverifiable" and gave the impression of a verification-side failure, which would send an operator looking in the wrong place.) |
| **A leaked agent private key** (one agent's key compromised). | Not detectable by the verifier alone; detected by the operator's custody monitoring, or by a token minted outside the issuer's flow. | Revoke that `kid` (§5.4) — immediate, per-agent. Blast radius is **one agent**, by construction. This is the property the change buys. |
| **A leaked `SECRET_KEY`** (human path). | Same as today: it lets a holder mint **human** tokens. It does **not** let them mint agent tokens (the agent path has no `HS*` entry in its allowlist and holds no agent private key). **After the amendment, it also does not decrypt any agent private key**, because the development fallback that derived the agent-key master from it is absent in production mode (§5.2.1). | Rotate `SECRET_KEY`; existing human tokens expire within `TOKEN_EXPIRY`. |
| **A leaked MASTER key** (the key-encryption key — every agent's private key). **(amendment — new row)** | **No signal in the design detects this.** Unlike a signing-key leak — which produces tokens that fail verification under a different key — a master-key leak produces **perfectly valid tokens for every agent**. It is indistinguishable from normal operation by the verifier, by the attestation path, and by the acceptance test. Detection is **entirely out-of-band**: operator custody monitoring of the KEK material (access logs, HSM/KMS audit trail at the hosted tier per ADR-081 §5). | Blast radius is **every agent**, unbounded, until the master key is rotated. Recovery: rotate the master key and **re-wrap** (§5.2.2) — the keypairs and `kid`s do not change, so this is a key-store rewrite, not a fleet re-issue. Note the limitation: re-wrapping restores *custody*, but does not undo tokens already minted under the compromised key; any token minted while the key was exposed must be treated as attacker-minted, and the operator's decision on that (accept, or revoke and re-issue) is outside this ADR's scope but must be made explicitly. |
| **A KEK version is dropped while live records still reference it.** **(amendment)** | The registry refuses to drop a version that live records reference — a load-time check, so the condition is a startup failure, not a data-loss event. | Re-supply the missing version's material and restart. This is the same class of event as master-key loss (§above) and has the same mechanism: the affected private keys cannot be decrypted and their agents must be re-keyed. |
| **The attestation path accepts a token with an invalid signature.** **(amendment — new row)** | The §6 assertion 6 test fails: a bogus-signature token returns `verified: false`. Before that assertion exists, the only signal is a forged token being accepted with `verified: true` — which is why the assertion carries a negative control (§6.6). | The fix is card `t_db96777e` (§9.4a). Until it lands, the path is live: **any authenticated principal** can mint an attestation for any active agent with arbitrary type, clearance, trust score and capabilities, because the route does not check `role`. |
| **Rotation invalidates in-flight tokens early** (if `retiredAt` is miscomputed). | The §6 test asserts the in-flight window explicitly. | Set `retiredAt` from the token TTL, not from wall-clock guesses; re-issue the token. |
| **The key store file is corrupted or truncated.** | The registry validates each record on load (AES-256-GCM `tag` verification) and rejects a record that fails it, rather than issuing a token under a broken key. | Restore from backup, or rotate: a corrupted store costs verification, not signing — unless it holds the only copy of a private key, in which case the agent must be re-keyed. |
| **A `kid` resolves to another agent's public key** (registry mix-up). | The `kid` embeds a hash of the public key it names; a mismatch between the resolved key and the `kid`'s hash is a hard failure. | Re-issue keys. |
| **The algorithm allowlist is widened by a later change** (e.g. someone adds `HS256` "for compatibility"). | The §6 assertion that an `HS256` agent token is rejected **and** reports `LEGACY_ALG_REJECTED` fails. | Revert the allowlist change; the test is the tripwire. |

## 11. Constraints (the ones that bind)

1. The signing algorithm is `PS256`, RSA-2048, and `PS256` only, in the agent-token path.
2. The agent verification path holds **no** shared secret and accepts **no** `HS*` algorithm.
3. The human path keeps `HS256` and accepts **no** asymmetric algorithm.
4. `keyid` resolves to a published public key through an explicit resolution step. It is never a row id again.
5. Private keys are encrypted at rest under `AWARE_AGENT_KEY_MASTER_KEY` and never leave the issuer. Public keys are published in plaintext.
6. No `HS256` acceptance is added to the agent path for compatibility, at any time.
7. `backend/src/constraints/t0/crypto-id.ts` is retired by tombstone and is not the implementation of the T1 crypto identity.
8. The README's strong T1 wording is restored only after the §6 test passes, and the dashboard T1 description matches it.
9. **(amendment)** The attestation path **verifies** the signature and **rejects** a token whose `kid` does not resolve. No path in `src/` may return `verified: true` for a token whose signature has not been checked.
10. **(amendment)** The attestation path performs its verification **through the identity provider's verifier**. A second algorithm-specific verification call is not permitted.
11. **(amendment)** The `SECRET_KEY` derivation of the agent-key master is **absent in production mode**. A warning is not a control.
12. **(amendment)** Every stored private-key record carries its `kekVersion`; the master key can be rotated by **re-wrap** without changing any keypair or `kid`; a KEK version referenced by a live record is never dropped.

## 12. Open items for the reviewers

- **Critic:** §6's assertion set — is it sufficient to make the "a verifier cannot mint" claim, and is the negative control adequate to prove non-vacuity?
- **Sentinel:** §5's custody model — is encrypting private keys at rest with a single operator-held master key an acceptable custody boundary for the self-hosted tier, and is the key-loss blast radius (§10) stated accurately? **(Answered 2026-12-05 — see §13. Sentinel's answer: acceptable for the self-hosted tier, with the master-key fallback hard-disabled in production, plus master-key rotation and compromise specified. The two additions and the mechanism correction are now in §5.2.1, §5.2.2 and §10.)**
- **Forge:** §9's change list — is the `key-registry.js` API sufficient for both providers, or does the v1 provider's registry-based issuance need a different shape?

## 13. Amendment 1 (2026-12-05) — record

**Source:** Sentinel's review of ADR-088 as the reviewer named in §12 (`SENTINEL-PQC-ASSESSMENT.md`, in the `t_pqc_aware_identity_audit` workspace; assessment card `t_pqc_aware_identity_audit`, carried on card `t_9024512a`). Amendment card: **`t_9024512a`**.

**Sentinel's verdict on ADR-088's core decisions: confirmed correct.** The `ES256` high-S malleability measurement was independently reproduced; the `PS256` choice, the hard cutover, the `publicView()`/`issuerView()` split, and the non-vacuous acceptance test are sound. **This amendment does not overturn any decision in §2 or §3.** It closes four gaps and corrects one premise.

### 13.1 What changed

| # | Gap | Where it lands |
|---|---|---|
| A1 | The attestation service's **verification** path was omitted from scope — the module decodes a JWT without verifying it, so a forged token returns `verified: true`. | §4.1 item 7, new §4.2.1, new §9.4a, §6 assertions 6–7, §10 row, §11 constraints 9–10 |
| A2 | **Master-key rotation** was unspecified — no KEK versioning, no re-wrap procedure, no statement of whether rotation forces re-keying every agent. | New §5.2.2, §5.4 table row, §9.1 (`rotateMasterKey`), §6 assertion 9, §10 row, §11 constraint 12 |
| A3 | **Master-key compromise** was total and silent, and §10 did not say so; the key-loss row's *mechanism* was misleading ("unverifiable"). | §10 (new master-key-compromise row, restated key-loss mechanism, new KEK-version-dropped row), §5.2.1 |
| A4 | ADR-087 §4's **Phase 3 trigger premise** is already satisfied — a trigger written as "when a maintained ML-DSA binding is available" would fire immediately and meanlessly. | ADR-087 §4 (rewritten); ADR-088 §2.2 and §7 updated to match; ADR-088 §13.2 below |

**Also folded in (both from the same review):** the development fallback's `SECRET_KEY` derivation is **absent in production mode**, not merely warned about (§5.2.1, §5.2's draft text corrected, §6 assertion 8, §9.1); and §9.7's README restoration may not overstate the property — the design buys *"a verifier-only holder cannot mint"*, not *"the platform cannot mint"* (§9.7).

**The pre-change blast radius, stated explicitly** (from §3.3's context): today the same `SECRET_KEY` signs **every agent identity and every human user token, including `admin`** — `src/api/routes/identity-v2.js:47-52`, `src/agents/identity-provider-v2.js:179,211`, `src/agents/identity-provider.js:89,111`, `src/api/index.js:137-146,192-201`, `src/api/middleware/auth.js:6,41,86`, all via `resolveSecretKey` (`src/engine-secret.js:26-45`). ADR-088's §3.3 separation is what breaks that. It is the strongest argument for the cutover, and the earlier draft understated it.

### 13.2 The Phase 3 trigger (A4) — the premise, and what it changes

ADR-087 §4's trigger was written when the PQC path appeared blocked on tooling. **That premise no longer holds, and it was already corrected inside ADR-087 §2.2** — but the trigger text itself was not. A trigger conditioned on library availability would now fire on the day it is written, meaninglessly.

**Measured on this host, for this amendment (Node v26.13.0, OpenSSL 4.1.0, `jose@6.2.19`):**

| Claim | Measurement |
|---|---|
| `node:crypto` provides ML-DSA | `generateKeyPairSync('ml-dsa-65')` → OK; `crypto.sign(null, msg, priv)` → **3309-byte** signature; `crypto.verify` → `true` |
| `jose` exposes ML-DSA as a JWS algorithm | `generateKeyPair('ML-DSA-65')` → OK; `SignJWT` with `alg: 'ML-DSA-65'` → verified by `jwtVerify`; wrong public key → `ERR_JWS_SIGNATURE_VERIFICATION_FAILED`; tampered payload → rejected |
| `jose` is usable from CommonJS | `require('jose')` → works on Node 26.13.0 |
| `jose` covers the classical algorithms too | `PS256` and `EdDSA` both verified |
| `jose` does **not** fix the ES256 malleability | **Reproduced independently:** `s → n − s` on a P-256 signature produces a byte-different token that `jose` **accepts** — `jose ES256: flipped(highS) -> ACCEPTED`. The same flip is accepted by `jsonwebtoken@9.0.3`. ADR-088's `ES256` rejection stands, and switching libraries does not change it. |

So the PQC path is a **dependency swap**, not a fork and not a hand-rolled JWS layer, and the trigger must be about the **threat or the requirement**, not the tooling.

**ADR-087 §4 is rewritten accordingly** (see that file). The substance: the trigger fires on a requirement that agent identity tokens be non-forgeable against a quantum adversary, **or** on a demonstrated cryptographically relevant quantum adversary against RSA-2048 or ECDSA P-256; the migration target is **ML-DSA-65 (FIPS 204, final)**; the transition is **hybrid** (both signatures present and valid; a verifier that cannot verify both rejects the token) per the NIST-recommended transition posture.

**The precondition ADR-087 §4 already states is load-bearing, and it constrains this ADR's own design:** the token format, the `alg` registry, the key storage format and the verifier's key-resolution interface must not be frozen in a way that forecloses the migration. Concretely — `kid` must resolve through an explicit **algorithm-agnostic** resolution step, and the custody model must be algorithm-agnostic (an ML-DSA private key has a different encoding and ciphertext size, but the same custody requirement). ADR-088's design satisfies this: the `kid` is a hash of the public key (§5.3), the registry stores encrypted private key material under an algorithm-independent KEK (§5.2), and the algorithm appears in exactly one place per path (the allowlist). The amendment does not weaken that.

### 13.3 What this amendment does NOT do

- **No code changes.** This card is ADR-domain only; the implementation is `t_db96777e` (A1) and the Phase 1 card.
- **No change to §2 or §3.** The algorithm, the hard cutover, and the human/agent separation are confirmed.
- **No change to the §6 acceptance test's core.** Assertions 1–5 stand as written; 6–9 are added.

### 13.4 Verification of this amendment

Every factual claim above was re-measured on this host against this branch before being written down — the attestation module's decode-without-verify path (`attestation-service.js:146-158`, no `jsonwebtoken` import), the `SECRET_KEY` sharing sites, the `NODE_ENV` production signal, the `ml-dsa-65` signature size, the `jose` end-to-end ML-DSA round trip, and the `jose`/`jsonwebtoken` ES256 malleability. Sentinel's report is a **source**, not a substitute for measurement: its central claim — that `jose` accepts a high-S `ES256` signature — was reproduced independently here, and it reproduced.
