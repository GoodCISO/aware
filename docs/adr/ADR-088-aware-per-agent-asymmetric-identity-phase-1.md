# ADR-088 — Per-agent asymmetric identity, Phase 1: the algorithm, the migration shape, and the key-custody boundary

**Status:** Proposed (2026-12-04)
**Author:** Archimedes (Architect)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor); Forge (Coder) for implementation feasibility
**Supersedes:** nothing
**Related:** ADR-087 (per-agent asymmetric identity — the design this implements), ADR-081 (editions and extension contract — §5 is corrected by §7 below), ADR-065 (IETF decoupled agent authorization), `src/agents/identity-provider.js`, `src/agents/identity-provider-v2.js`, `src/api/middleware/auth.js`, `backend/src/constraints/t0/crypto-id.ts`
**Context:** kanban `t_3562f233` (Phase 1 implementation card), parent `t_37e0df01` (Phase 0 README correction)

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
| ML-DSA (post-quantum) | Node 26.13.0 / OpenSSL 4.1.0 **does** provide `crypto.generateKeyPairSync('ml-dsa-65')` and `crypto.sign(null, buf, key)` (measured: 3309-byte signature, verify true, tampered message rejected). But `jsonwebtoken` exposes no ML `alg`. | **Out of scope.** The primitives exist; the library cannot reach them. ADR-087 §4 records the trigger and the three options (fork, replace, hand-rolled JWS). `PS256` is still **classical RSA** and does not satisfy a post-quantum requirement. |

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

### 4.2 Explicitly out of scope

- The human user path (`src/api/middleware/auth.js` `generateToken`, `/login`, `/register`). Unchanged apart from the algorithm-allowlist hardening in §4.3.
- The 23 SHA-256 call sites in `src/`. They are content addressing and cache keys, not signatures (ADR-087 §1.2). **Do not restate them as a weakness.**
- The attestation cache key (`src/agents/attestation-service.js:196`). Unkeyed, used for lookup, not a signature.
- A hosted-tier / KMS custody story (ADR-081 §5's commercial tier). This ADR defines a **self-hosted** custody model that works today; the hosted model remains ADR-081's subject and must be reconciled with ADR-088 §7.

### 4.3 One hardening that belongs with this change

`src/api/middleware/auth.js:41` calls `jwt.verify(token, SECRET_KEY, cb)` **without an `algorithms` allowlist**. `jsonwebtoken` defaults to the HMAC family when the key is a string, so today it is not exploitable — but the allowlist is what makes the human path and the agent path mutually exclusive by construction rather than by default. This ADR requires `algorithms: ['HS256']` on the human verification path and `algorithms: ['PS256']` on the agent verification path. It is a one-line change and it removes a class of algorithm-confusion failure from the path that the whole design depends on being narrow.

## 5. Key custody — the operator decision, recorded

### 5.1 Custody model

The **issuer** holds each agent's private key; **verifiers** hold only public keys. In the shipped single-process deployment the issuer and the verifier are the same process, so the property is enforced by the **registry API surface**, not by process separation:

- `KeyRegistry.publicView()` — resolves `kid` → public key. Exposes **no** private key material. This is the object every verification path is given.
- `KeyRegistry.issuerView()` — mints and signs. Requires the master key.

A verifier constructed with `publicView()` cannot mint, because the object it holds contains no private key and a public key cannot sign (`jwt.sign` with a public key throws `secretOrPrivateKey must be an asymmetric key when using PS256` — measured).

### 5.2 At rest

- **Private keys**: encrypted with **AES-256-GCM** under a key derived from the environment variable `AWARE_AGENT_KEY_MASTER_KEY` (≥ 32 characters, required in production; in development only, it may be derived from `SECRET_KEY` with a startup warning). Stored as `{iv, tag, ciphertext}` — the persisted file contains **no PEM header**, so no credential-class string is written to disk or into the repository.
- **Public keys**: stored in plaintext. They are public by construction, and the whole point is that they are published for verification.
- **Storage**: `src/data/agent-keys.json` (git-ignored, alongside the existing `src/data/agents.json` convention), with a `src/data/agent-keys.json.template` for the seeded shape, and an explicit `.gitignore` entry.
- **Never** in the npm tarball: `package.json`'s `files` whitelist does not include `src/data/*.json` beyond the two explicit templates, and the new file is not a template.

### 5.3 The `kid` format

`kid` must be a string (`jsonwebtoken` requires `keyid` to be a string). Format: `ak_<16 hex of sha256(publicKey DER)>` + `_` + `<8 hex of a random suffix>`. The hash of the public key binds the `kid` to the key it names — a `kid` cannot be swapped onto another agent's key without changing the resolved key — and the random suffix keeps two issuances for the same agent distinct. The previous value, `String(agent.id)`, is retired: it was a label with no key behind it.

### 5.4 Rotation and revocation semantics

| Operation | Effect | In-flight tokens |
|---|---|---|
| **Issue** | New keypair for an agent; `kid` becomes resolvable; status `active`. | — |
| **Rotate** | New keypair; new `kid`; previous key marked `retired` with `retiredAt = now + tokenTtl`. | Tokens signed by the retired key keep verifying until `retiredAt`, then stop resolving. |
| **Revoke** | Key marked `revoked`; `kid` stops resolving **immediately**. | Tokens signed by it fail verification at once. |

Rotation is therefore *not* a flag-day cutover for the holder's own tokens — it is bounded by token TTL (≤ 1 hour, §3.2) — while revocation is immediate, which is the property an incident needs.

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

**Why this test is non-vacuous against the pre-change code:** before this change, the agent path verified with `jwt.verify(token, this.secretKey, {algorithms:['HS256']})` — the verification key *was* the signing key. Assertion 1's first two checks (cannot mint from what the verifier holds) cannot pass under that code, because what the verifier holds signs. The pre-change code therefore fails the test; the test is not a description of behaviour that already held.

## 7. Correction to ADR-081 §5

ADR-081 §5 states: *"The hosted tier uses **Ed25519** with the private key in a KMS/HSM."* **This is not implementable with the shipped JWT library.** `jsonwebtoken@9.0.3` has no `EdDSA` in its closed algorithm enum (measured: `jwt.sign(..., {algorithm:'EdDSA'})` throws `"algorithm" must be a valid string enum value`), and the vendored `jwa` does not implement it either.

ADR-088 adds this correction, to be applied to ADR-081 §5 as an appended correction note (the ADR's own history is not rewritten):

> **Correction (2026-12-04, ADR-088).** The hosted tier's signature algorithm is **`PS256`** (RSA-PSS, SHA-256) — not Ed25519. `jsonwebtoken@9.0.3` cannot sign or verify `EdDSA`; its `SUPPORTED_ALGS` enum is closed. If Ed25519 is a hard requirement for the hosted tier, the decision is to fork or replace `jsonwebtoken`, or to hand-roll a JWS layer over `node:crypto` — and that decision changes the token format, the `alg` registry, the key storage format, and the verifier's key-resolution interface. That decision is not taken by this ADR; ADR-087 §4 records the trigger conditions for it.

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

The module must fail closed: no `AWARE_AGENT_KEY_MASTER_KEY` and no development fallback → refuse to start rather than issue keys under a default.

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

### 9.5 `backend/src/constraints/t0/crypto-id.ts`

- Add the retirement tombstone header (§8). No behavioural change; the file is not in the shipped tier.

### 9.6 Tests

- New: `test/unit/agents/per-agent-asymmetric-identity.test.js` — the §6 acceptance test, in full, including the negative control.
- Update: `test/unit/governance/provenance-fixes.test.js` — the R7 rotation-guard assertions currently read `src/agents/identity-provider.js` **as text** and assert on the *shape* of the rotation check (`decoded.rotatedFrom && agent.credentials.current !== decoded.rotatedFrom`). Porting the provider must not silently drop that guard. The rewritten test must keep asserting the rotation guard is **reachable**, and must itself be shown to fail if the guard is removed.
- `test/identity-v2.test.js` is a **Jest** file (`jest.mock`, `describe`/`it`) and is not covered by `npm test` (`node --test 'test/unit/**/*.test.js'`). Confirm what the CI gate actually runs before assuming it covers the v2 provider, and place new v2 coverage where the runner picks it up.

### 9.7 Documentation, **only after** the code lands and the acceptance test passes

- `README.md` — restore the strong T1 wording ("an identity it can't fake") **only** once §6 passes.
- `src/ui/src/components/ConstraintEnforcementView.js` — the T1 description must match the shipped behaviour.
- `CHANGELOG.md` — entry under **Unreleased**.
- `docs/adr/ADR-081-aware-editions-and-extension-contract.md` — append the §7 correction note to §5.

### 9.8 Gates

- `npm test` (node --test) passes.
- `npm run lint` passes for the changed files.
- `scripts/pre-commit-check.sh` passes (ADR numbering, privacy filter, stale-reference rule).
- No credential-class finding from the gitleaks scan in `scripts/hooks/pre-push`.

## 10. Failure modes

| What breaks first | How it is detected | How it is recovered |
|---|---|---|
| **A stale client keeps presenting an `HS256` agent token** after the cutover (≤ 1 hour of exposure). | The agent path returns `LEGACY_ALG_REJECTED` — a distinct, greppable error, not a generic signature failure. | Client re-issues against the new endpoint. No server-side fallback is provided *by design* (§3.2): a fallback would restore the mint capability. |
| **The master key is wrong or absent at startup.** | The registry fails closed at construction: no key material is issued, and the identity provider refuses to sign. The agent path returns `KEY_NOT_FOUND`/`SIGNING_KEY_UNAVAILABLE`, not a token signed under a default. | Operator sets `AWARE_AGENT_KEY_MASTER_KEY` (or restores the correct one) and restarts. If it is lost, every issued token is unverifiable — re-issue keys (rotation), which is the intended blast radius for a **custody** loss rather than a **signing** loss. |
| **A leaked agent private key** (one agent's key compromised). | Not detectable by the verifier alone; detected by the operator's custody monitoring, or by a token minted outside the issuer's flow. | Revoke that `kid` (§5.4) — immediate, per-agent. Blast radius is **one agent**, by construction. This is the property the change buys. |
| **A leaked `SECRET_KEY`** (human path). | Same as today: it lets a holder mint **human** tokens. It does **not** let them mint agent tokens (the agent path has no `HS*` entry in its allowlist and holds no agent private key). | Rotate `SECRET_KEY`; existing human tokens expire within `TOKEN_EXPIRY`. |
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

## 12. Open items for the reviewers

- **Critic:** §6's assertion set — is it sufficient to make the "a verifier cannot mint" claim, and is the negative control adequate to prove non-vacuity?
- **Sentinel:** §5's custody model — is encrypting private keys at rest with a single operator-held master key an acceptable custody boundary for the self-hosted tier, and is the key-loss blast radius (§10) stated accurately?
- **Forge:** §9's change list — is the `key-registry.js` API sufficient for both providers, or does the v1 provider's registry-based issuance need a different shape?
