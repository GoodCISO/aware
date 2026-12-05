# ADR-088 — Per-agent asymmetric identity, Phase 1: the algorithm, the migration shape, and the key-custody boundary

**Status:** Proposed (2026-12-04); **amended 2026-12-05** (Amendment 1 — see §13; **Amendment 2 — see §14**, which applies Critic's review `t_27fbf071` and Sentinel's audit `t_627f0a9a`)
**Author:** Archimedes (Architect)
**Reviewers:** required — Critic (reviewer), Sentinel (auditor); Forge (Coder) for implementation feasibility. **Both reviews received 2026-12-05** — see §14.1 for the disposition of every finding.
**Supersedes:** nothing
**Related:** ADR-087 (per-agent asymmetric identity — the design this implements), ADR-081 (editions and extension contract — §5 is corrected by §7 below), ADR-065 (IETF decoupled agent authorization), `src/agents/identity-provider.js`, `src/agents/identity-provider-v2.js`, `src/api/middleware/auth.js`, `src/api/routes/identity-v2.js`, `src/agents/revocation-cache.js`, `src/agents/attestation-service.js`, `backend/src/constraints/t0/crypto-id.ts`
**Context:** kanban `t_3562f233` (Phase 1 implementation card), parent `t_37e0df01` (Phase 0 README correction), amendment card `t_9024512a` (Sentinel's review), amendment card `t_25d47f12` (Critic's review + Sentinel's audit), implementation card `t_8e3ee8a5` (coder), attestation-fix card `t_db96777e` (coder)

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

**(Amendment 2.)** The salt length is **not a caller-supplied parameter**. `jsonwebtoken` delegates to `jwa`, and `jwa` sets `saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST` — i.e. the salt length is the digest length (32 bytes for SHA-256), not a choice this implementation makes (measured: `node_modules/jws/node_modules/jwa/index.js:190,206`; observed signature length **256 bytes** for a 2048-bit key). There is no `saltLength` option to pass. The parameters above are therefore a **consequence of the library's configuration**, and an implementer must not look for a knob that does not exist.

### 2.2 Why, measured

| Candidate | Measurement | Verdict |
|---|---|---|
| `EdDSA` | `jwt.sign(payload, ed25519Key, {algorithm:'EdDSA'})` → throws `"algorithm" must be a valid string enum value`. `SUPPORTED_ALGS` (`node_modules/jsonwebtoken/sign.js:14`) has no `EdDSA`; `verify.js:10-19` maintains a parallel closed set. | **Unavailable.** ADR-081 §5's Ed25519 assumption is wrong for this library — corrected in §7. |
| `ES256` | Round-trip signs and verifies. But the library accepts **non-canonical high-S ECDSA signatures**: a signature with `s → n − s` (`n` = P-256 group order) verified as `true` on this host, for a token whose bytes differ from the original. | **Rejected.** Signature malleability means two distinct byte strings both authenticate as the same token — a bad property to buy for an identity scheme, and `PS256` has no equivalent (PSS is randomised, so it is already non-deterministic). |
| `RS256` | Available. | **Rejected in favour of `PS256`.** Same key type, same verification cost, PSS is the modern padding; `RS256` (PKCS#1 v1.5) retains the known padding-oracle failure modes that PSS does not. No reason to start a new scheme on the older padding. |
| `PS256` | `jwt.sign` + `jwt.verify` both succeed; `validateAsymmetricKey.js` permits `PS256` for `rsa` keys; `lib/psSupported.js` is satisfied on Node ≥ 8. | **Chosen.** |
| ML-DSA (post-quantum) | Node 26.13.0 / OpenSSL 4.1.0 **does** provide `crypto.generateKeyPairSync('ml-dsa-65')` and `crypto.sign(null, buf, key)` (measured: 3309-byte signature, verify true, tampered message rejected). But `jsonwebtoken` exposes no ML `alg`. | **Out of scope.** The primitives exist; the library cannot reach them. ADR-087 §4 records the trigger and the three options (fork, replace, hand-rolled JWS). `PS256` is still **classical RSA** and does not satisfy a post-quantum requirement. **(Amended 2026-12-05 — see §13.2: the *tooling* premise of that trigger is now satisfied. `jose@6.2.19` exposes ML-DSA-44/65/87 as JWS algorithms and works end-to-end (measured), so the PQC path is a **dependency swap**, not a fork. This does not change the decision here: `PS256` remains the Phase 1 algorithm, and the trigger is rewritten to be about the threat or the requirement, not about library availability.)** |

### 2.3 Key size and cost

**(Amendment 2 — this paragraph replaces the earlier one in full. Its three measurements were wrong; the decision it supports is not.)**

**Why RSA-2048 is the floor.** The floor is a **`jsonwebtoken` policy, not a PSS arithmetic requirement.** `sign.js:132-136` rejects `modulusLength < 2048` with *"secretOrPrivateKey has a minimum key size of 2048 bits for PS256"*. The earlier draft justified the floor by PSS salt arithmetic ("a 32-byte salt needs 2·32 + 2 bytes of headroom"); that arithmetic describes PSS's *encoding* requirement, which `jwa` satisfies, and is **not** what sets the floor. A 1024-bit modulus is arithmetically ample for PSS-with-32-byte-salt; the library forbids it. The decision (hold at 2048) is unaffected.

**What key generation actually costs.** The earlier draft said "measured **~40 ms** on this host, so issuing a key at agent-registration time is not a request-path cost". That figure reproduces only for the **async** `generateKeyPair` *handle-return* time (0 ms) or for a PEM export — **not** for key generation. Re-measured on this host (`generateKeyPairSync('rsa', {modulusLength: N})`):

| Modulus | Runs | min | median | max |
|---|---|---|---|---|
| 2048 | 10 | 330 ms | **1427 ms** | 3236 ms |
| 3072 | 5 | 874 ms | **4897 ms** | 13361 ms |

So key generation is **~1.4 s median** for RSA-2048, not 40 ms — **~36× the stated figure**. RSA-3072 is **~3.4×** the 2048 median (4897 / 1427), not "roughly an order of magnitude".

**The conclusion changes shape, and the change matters.** The old paragraph concluded "issuance is not a request-path cost" from a 40 ms figure. The true figure is ~1.4 s, which is *also* off the request path — but only because it **must** be kept off it, not because it is negligible. A synchronous `generateKeyPairSync` inside an Express handler blocks the event loop for ~1.4 s per registration. §9 therefore gains a normative requirement: **key issuance must not happen synchronously inside `POST /api/agents`** (see §9.6a). The decision to hold at 2048 stands — the cost argument for 3072 is ~3.4×, not ~10×, and a threat model that does not require 3072 does not justify it — but the number justifying it is corrected, and the revisit trigger is recorded explicitly rather than left implicit.

**(Amendment 2.)** RSA-3072 remains a one-line change to the modulus inside the same `PS256` code path, and remains **deliberately not taken now**. It is recorded as a **revisitable parameter**: revisit when the threat model requires more than RSA-2048's ~112-bit security margin against factoring.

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

**(Amendment 2 — the claim is narrowed where it is unqualified.)** This section's *"A verifier cannot mint"* is a shorthand for the **object-capability** property §5.1 now states precisely: *a verifier cannot mint **from the key material it holds**.* It is **not** a claim that the process cannot mint — in the shipped single-process deployment the issuer and the verifier share a process (§5.1). The argument below is unchanged; the scope of the conclusion is now explicit.

This ADR takes the **hard cutover**, with the drain handled by token *expiry*, not by key acceptance:

- Agent tokens are short-lived by construction: `identity-provider-v2.js` sessions are 15 minutes in production (30 in staging); `identity-provider.js` tokens are 1 hour. A hard cutover therefore drains in **at most one hour** with no in-flight token ever needing to be accepted by a symmetric path.
- Because the symmetric path is **never** enabled, the property "a verifier cannot mint" holds from the first deployment of the new code, not after the drain completes.

### 3.3 The one thing that is *not* cut over

`src/api/middleware/auth.js` signs and verifies **human** user tokens (`User` model; claims `username`, `role`) with `HS256` over the system `SECRET_KEY`. That path is **unchanged** by this ADR and keeps its symmetric secret. Rationale, stated so a future reader does not read it as an oversight:

- A human user token and an agent identity token are **different subjects**. The agent path resolves `kid` → public key and accepts `alg: PS256` only; a human path token has no `kid`, no `agentId`, and cannot be verified by the agent path.
- The human path's secret-holder is the **operator**, which is the correct model for a self-hosted deployment (ADR-081 §5: "the holder of the secret is the attestor"). Removing that would change the human login model, which is not in scope for Phase 1.
- **(Amendment 2 — corrected.)** The separation is **not yet enforced in the current tree**, and the operative mechanism is not the one the earlier draft named. The earlier draft said: *"The separation is enforced, not merely intended: the agent verification path's algorithm allowlist contains no `HS*` entry, and the human path's allowlist contains no `RS*`/`PS*`/`ES*` entry."* Both clauses were wrong as written:
  - The agent path's allowlist **is** `['HS256']` today (`identity-provider.js:111`, `identity-provider-v2.js:211`). It contains `HS*` and will keep doing so until §9.2 ports it. The separation takes effect **when §9 lands — it does not hold in the current tree.**
  - The human path's `auth.js:41` passes **no allowlist at all**. `verify.js:132-140` defaults to the HMAC family when the key is a string. The human path's exclusivity is therefore true **by library default**, not by an allowlist; §4.3 makes it explicit.
  - The `kid`/`agentId` argument is a **defence in depth, not the operative mechanism**. Measured: a human token presented at the agent path is rejected with `LEGACY_ALG_REJECTED` — by the **algorithm check**, before `kid` or `agentId` is ever examined. The second line of defence is never reached.

  **What enforces the separation is the algorithm allowlists**, and the allowlist check runs **before** any claim inspection. §9 therefore requires the agent path's allowlist to be `['PS256']` **and** requires a `kid`/`agentId`/subject-type check to be performed **after** verification (§9.2) — because a `PS256` token carrying a valid agent key but a non-agent subject would otherwise verify.

### 3.4 Revocation is now a key operation

Under `HS256`, revoking an agent meant flipping agent state and clearing a credential. Under asymmetric signing, **removing the `kid` from the resolvable public-key set is the revocation**: the verifier can no longer resolve the key, so the signature cannot be checked. Revocation is therefore implemented as a key-registry status change (§5), with agent-state checks retained as a second, independent gate.

**(Amendment 2 — the two gates are composed here, not left "independent".)** The earlier draft called the agent-state check "a second, **independent** gate". "Independent" is the defect: two independent gates are only as strong as the **weaker** one at the moment of the incident, and the gate the ADR calls "immediate" is not the gate the operator's reflex touches.

The composition, normatively:

1. **The key-registry status change is the authoritative and immediate gate.** It is consulted **first**, during `kid` resolution, before any claim is inspected. A key that does not resolve cannot verify.
2. **The agent-state check is defence in depth, consulted second**, after the signature verifies. It can **fail closed** (reject a token) but it can **never un-revoke** a key-registry revocation: a `revoked` `kid` stays unresolvable regardless of the agent's state.
3. **The agent-state gate must not be able to fail *open*.** A `failed` agent-state write (§10's partial-failure row) leaves the key-registry gate in force — the failure mode is *over-rejection*, never under-rejection.
4. **The operator's existing revoke route must reach the key registry.** `POST /api/agents/:agentId/revoke` (`src/api/routes/identity-v2.js:343`) currently calls `revocationCache.revoke()` and flips agent state — it **never touches a key registry**, because none exists. Under the new model that route would leave the compromised agent's `kid` **resolving**, so the operator's incident reflex would produce *no effect on token verification*. §9 therefore adds `src/api/routes/identity-v2.js` and `src/agents/revocation-cache.js` to the change list (§9.4b), and the route must revoke the agent's **keys**, not only flip its state.

**(Amendment 2 — the revocation window is bounded by the attestation cache, and "immediate" needs qualifying.)** §5.4 and §10 claim revocation is *immediate*. That claim is **true at key resolution** and **false at `verifyAttestation`**, because the attestation cache is consulted **before** key resolution:

```
src/agents/identity-provider-v2.js:359  const cached = this._getCachedAttestation(token);
                                      if (cached) return cached;      // ← returns before key resolution
                                      :365 const verification = this.verifySession(token);  // ← resolution happens HERE
```

`ATTESTATION_CACHE_TTL_MS = 15 * 60 * 1000` (`identity-provider-v2.js:15`). Measured consequence: a token attested successfully before revocation continues to return `{verified:true}` for **up to 15 minutes** after its key is revoked. This is a **pre-existing shape** — the cache exists today and the same staleness applied to the `HS256` secret — but the ADR asserted an immediacy property the code does not have, and §6 was specified not to catch it.

**Decision: fix it.** The alternative (weakening the claim and pinning a 15-minute window in a test) is smaller but it discards the "immediate, per-agent" property that §10 presents as the operational payoff of the whole design. §9 therefore requires `verifyAttestation` to **resolve and validate the key before the cache lookup**, or to make the cache entry carry the resolved `kid` and the key's status so that a revocation invalidates it (§9.2). The §6 acceptance test asserts revocation takes effect at the attestation path (§6, assertion 12).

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

**(Amendment 2 — the claim is narrowed to what is true, and the narrowing is load-bearing.)** The sentence above is a **capability property of the object graph**, not a **containment property of the process**, and the difference matters because ADR-087 §2's headline and §3.2's phrasing state the unqualified form. Three facts force the narrowing, all measured on this host:

1. **In the shipped single-process deployment, `issuerView()` is reachable from the same process.** The `KeyRegistry` object holds the private keys (it must, to encrypt and decrypt them) and `issuerView()` is a method on it. A verifier in that process is not *prevented* from calling `issuerView()` — it is merely *not passed* a reference to it by convention. §6 therefore proves *"a verifier cannot mint **from what it holds**"*, **not** *"a verifier cannot mint"*. A compromised AWARE process can still mint for every agent.
2. **The operator surface that controls key lifecycle is authenticated by a symmetric human token.** The human path (`HS256` over `SECRET_KEY`) is mounted at `src/api/index.js:222` **before** the agent routes, and `auth.js:41-56` constrains only `user.username` — the `role` claim is not constrained by the verifier. So the party authorised to revoke an agent, and (post-§9.4b) to rotate keys, is authenticated by a **symmetric** secret held by the same process that holds every agent's private key. **This is a residual risk and is stated as one**, not designed away: it is the very model ADR-087 §1 was written to displace, sitting one layer above it. Phase 1 accepts it explicitly; removing it means giving key-lifecycle operations their own authorisation (a distinct scope/claim on the human token, or a separate operator credential) and that is **out of scope for Phase 1** — but it must not be left implicit, because §9.7 restores a strong README wording that a reader will apply to the key-lifecycle surface too.
3. **Two notions of "production" exist in the same process.** `src/api/routes/identity-v2.js:55` resolves `environment: config.environment || process.env.NODE_ENV || 'production'` — so an unset `NODE_ENV` yields **`production`** on that path, while a registry reading `process.env.NODE_ENV` directly would see `undefined`. §5.2.3 therefore requires the registry to use the **same resolution** as the route, and requires the two to agree.

**What §5.1 is entitled to claim:** *a verifier handed `publicView()` cannot mint from the key material it holds; the issuer/verifier split is enforced by the registry's API surface, not by process separation; and in the shipped single-process deployment the private keys are present in the issuer's memory, so no process-level containment is claimed.* §9.7's restored wording must carry this distinction (§9.7).

### 5.2 At rest

**(Amendment 2 — this section is rewritten in full. The earlier draft specified a cipher and a secret but no derivation, no associated data, and a development fallback that re-merges the two trust domains the ADR exists to separate.)**

#### 5.2.0 The key derivation and the record binding (Amendment 2 — normative)

The earlier draft said only: *"encrypted with AES-256-GCM under a key derived from the environment variable `AWARE_AGENT_KEY_MASTER_KEY` (≥ 32 characters)"*. It did not say **how** it is derived, and §9.1 did not require the implementation to derive it. An implementer reading that would most plausibly write:

```js
crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.AWARE_AGENT_KEY_MASTER_KEY, 'utf8'), iv)
```

which **throws** for any master key that is not exactly 32 bytes (while the ADR's own rule says "≥ 32 characters", so a 40-character key is legal and breaks it), and which uses the operator's env string **directly as the AES key** — no salt, no stretching, no domain separation. Three separate defects sat in that one sentence. The normative surface is now:

1. **The derivation function and its parameters.** **HKDF-SHA256** over the master key material, with:
   - a **per-deployment salt** (stored alongside the key store — not in it, and not derived from it), and
   - a **per-record `info` string** that binds the derived key to the record's identity.

   *Why HKDF and not scrypt/Argon2id:* the master key is already a **high-entropy operator secret**, not a user password. What is needed here is **domain separation**, not brute-force resistance; an intentionally-slow KDF buys little against an attacker who already holds the master key material, and costs startup latency on every deployment. This is a deliberate choice, recorded so a future reader does not "harden" it into a password KDF without a stated threat model.

2. **The AES key is exactly 32 bytes**, and the ADR's "≥ 32 characters" is an **input constraint on the master key material, not the AES key length**. The derivation maps arbitrary-length input to exactly 32 bytes. (This is also what makes the "≥ 32 characters" rule meaningful: it is a floor on entropy-bearing input, enforced fail-closed, not a length the caller must match.)

3. **AAD (associated authenticated data) binding each record to its identity.** At minimum **`agentId|kid`**. AES-GCM's authenticated-encryption property is only meaningful **with** associated data: without AAD, the GCM tag authenticates the *ciphertext* but binds **nothing** about which record it belongs to.

   **Measured, and this is the reason AAD is normative:** relocating agent B's entire `{iv, tag, ciphertext}` record into agent A's slot decrypts **cleanly** under the same master key. The registry cannot detect that agent A now holds agent B's private key. The GCM tag detects **bit rot**, not **misfiling** — and misfiling is exactly the misbinding class §10 claims to detect and §5.2 previously left unguarded.

   **The AAD is the thing that actually binds a record to an agent** — not the `kid` hash (§5.3). With AAD, a relocated record fails to decrypt (tag mismatch) and the registry rejects it.

**Encrypted container format instead — explicitly rejected.** Storing the private key in an encrypted PKCS#8 container (or a `pkcs11`/keychain path) would standardise the record shape and remove the ADR's need to hand-specify `{iv, tag, ciphertext}`. It would **not** remove the KDF requirement (the container still needs a passphrase-derived key), and it would **not** by itself improve the AAD/record-binding property (a PKCS#8 container has no natural place to bind the record to an `agentId`; an outer envelope would be needed anyway). It buys **standardisation, not security**, and it would add a dependency to a repo whose `src/` currently uses only `node:crypto` and `jsonwebtoken` for this surface. **Decision: keep the hand-rolled `{iv, tag, ciphertext, kekVersion}` record, and specify the KDF and the AAD.**

#### 5.2.1 At rest — the record and the storage path

- **Private keys**: encrypted with **AES-256-GCM** under a key derived from `AWARE_AGENT_KEY_MASTER_KEY` by the derivation in §5.2.0 (HKDF-SHA256, per-deployment salt, per-record `info`, **AAD = `agentId|kid`**). Stored as `{iv, tag, ciphertext, kekVersion}`.
- **Public keys**: stored in plaintext. They are public by construction, and the whole point is that they are published for verification.
- **Storage**: `src/data/agent-keys.json` (git-ignored, alongside the existing `src/data/agents.json` convention), with a `src/data/agent-keys.json.template` for the seeded shape, and an explicit `.gitignore` entry. **The `.gitignore` entry does not exist yet** — `.gitignore:79-80` lists only `src/data/users.json` and `src/data/agents.json` — so adding it is part of §9.1, not a description of the world.
- **The load-bearing property is "ciphertext only", not "no PEM header".** The earlier draft's reasoning — *"the persisted file contains no PEM header, so no credential-class string is written to disk"* — is correct but invites the wrong conclusion. `.gitleaks.toml`'s four custom rules (`:143,:150,:158,:165`) match an agent-credential hash, a user-password hash, a LAN IP and a host path; **none of them match PEM**. The default gitleaks ruleset **does** match a PEM-armoured private key — which is why the belt has force. But the guarantee being bought is **not** "no credential-class string reaches disk" — it is **"the file contains only AES-256-GCM ciphertext and never plaintext key material"**, so it is not credential-class content for the scanner *even if it were scanned*. "Encrypted at rest" is the **suspension**; "no PEM header" is the **belt**. The absence of a PEM header is a *consequence* of the encryption, not the reason for it.
- **Never in the npm tarball**: `package.json`'s `files` whitelist does not include `src/data/*.json` beyond the two explicit templates, and the new file is not a template (verified: the whitelist enumerates `src/data/users.json.template` and `src/data/agents.json.template` explicitly and contains no `src/data/*.json` glob).

#### 5.2.2 The deployed path, the volume, and the Docker channel (Amendment 2 — new)

Three storage facts the earlier draft did not address, all measured:

1. **The Docker image is a separate channel from npm, and it is not covered.** The repo has **no `.dockerignore`** (verified absent) and `Dockerfile:28` is `COPY . .` — so the build context includes **git-ignored** files. `src/data/agents.json` and `src/data/users.json` (both present in the working tree, with real seeded hashes) are copied into the image today. A new `src/data/agent-keys.json` would be copied too, unless the file is git-ignored **and** a `.dockerignore` is added. **§9.1 therefore requires a `.dockerignore`** (or an explicit exclusion) as part of the key-store change. The npm whitelist does not govern the image.

2. **The named path is not the deployed path.** `docker-compose.yml:22` mounts `./data:/app/data` — the **repo-root** `data/` directory — while the key store's stated path `src/data/agent-keys.json` is `/app/src/data/agent-keys.json` inside the container, i.e. **inside the image layer, not the volume**. The named volume `aware_data` (`docker-compose.yml:47`) is declared but **not referenced by any service**. Meanwhile `src/data/agents.json` lives at `/app/src/data/agents.json` — also inside the image layer — so **today agent state is not persistent across container replacement at all**.

   **Consequence:** putting the key store in the same place as `agents.json` means **the key store dies with the container while the master key survives** (the master key lives in the host's `.env`), so a replacement container starts with **a master key but no keys** — the split-brain state of §10's master-key-loss row.

   **Requirement (§9.1):** §5.2 must state the key store's path **as it will be deployed**, and the store and the agent registry must be on the **same durable volume**. Concretely: the key store must live under the mounted `/app/data` volume (i.e. repo-root `data/agent-keys.json`), **not** under `src/data/`, so it survives container replacement alongside `agents.json`.

3. **A missing store and an empty store are different states.** A missing store at startup is an **incident** (the keys are gone); an empty store is **first run**. The registry must distinguish them and must not silently treat a missing store as "no agents have keys yet" and re-issue keys under fresh `kid`s while old `kid`s are still in flight — that would produce exactly the split-brain the row above describes.

#### 5.2.3 The development fallback is ABSENT in production mode (amendment)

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

**(Amendment 2 — the fallback is removed entirely, not merely disabled in production.)** The rule above says the `SECRET_KEY` derivation is absent in production but *present* in development. That is still a coupling, and the coupling is worse than the ADR assumed. Three facts, all measured:

1. **`NODE_ENV` is unset in the default self-hosted deployment.** `package.json:63` is `"start": "node src/api/index.js"` — **no `NODE_ENV` is set by the start script**. `NODE_ENV=production` exists only in `Dockerfile:55` (the runtime stage), and `docker-compose.yml`'s `environment:` block does **not** list it, so it is an implicit inheritance, not an explicit deployment assertion. `docker-compose.coordinator.yml` does not set it at all (`scripts/check-prod.sh:55` greps for it and merely *warns* when absent). **"NODE_ENV unset" is the default of `npm start`**, which `README.md:29` calls the entrypoint — not an edge case.

2. **The discriminator the ADR would rely on does not exist for `SECRET_KEY`.** The repo already has the right pattern, and it is *fail-closed on presence and length*, with `NODE_ENV` used only as an **additional** discriminator for things like the dev seed script — `src/engine-secret.js`: `if (!supplied || typeof supplied !== 'string') throw new Error('... SECRET_KEY is required ... no default value allowed.')`, `if (supplied.length < minLength) throw new Error(...)`. The ADR's dev-mode rule would have been the **first place in the codebase where `NODE_ENV` alone decides whether key material is derived from a weaker source.**

3. **The consequence is a cross-path key-sharing failure, not just a weak-key failure.** If the master key is derived from `SECRET_KEY` in dev mode, then the operator's human-path JWT secret and the key protecting **every** agent private key are the same value or one is trivially derived from the other. A leak of `SECRET_KEY` then compromises **both** the human path **and** every agent private key at rest — and §10's `SECRET_KEY`-leak row explicitly asserts the opposite ("It does **not** let them mint agent tokens"). Rotating `SECRET_KEY` in a dev deployment without re-keying every agent would break every agent key.

**Decision (Amendment 2): the master key is NEVER derived from `SECRET_KEY`, in any mode.** The master key and the human-path secret are two different trust domains — the ADR says so itself in §3.3 — and deriving one from the other collapses the separation the whole change depends on.

- **Production:** `AWARE_AGENT_KEY_MASTER_KEY` is **required**, and the check is **fail-closed on presence and length**, matching `src/engine-secret.js`'s shape (min 32 characters). `NODE_ENV` is an **additional** discriminator, never the sole one.
- **Development:** a **separate, explicitly-labelled dev master key** — `AWARE_AGENT_KEY_MASTER_KEY_DEV` — with a fixed, loudly-named default, following the repo's existing "clearly-marked dev default" idiom. It is **structurally unreachable** when the process is in production mode. It is a **different secret** from `SECRET_KEY`, not a derivation of it.
- **The "production" signal must be the one the route uses.** `src/api/routes/identity-v2.js:55` resolves `config.environment || process.env.NODE_ENV || 'production'`. The registry must read the **same** resolution, and the two must agree — otherwise the route believes it is in production while the registry believes it is in development (or the reverse). An unset `NODE_ENV` is **production**, never development.

#### 5.2.4 The key-encryption key is versioned (amendment)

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

`kid` must be a string (`jsonwebtoken` requires `keyid` to be a string). Format: `ak_<16 hex of sha256(publicKey DER)>` + `_` + `<8 hex of a random suffix>`. The previous value, `String(agent.id)`, is retired: it was a label with no key behind it.

**(Amendment 2 — two corrections: the DER encoding is named, and the hash's role is stated accurately.)**

**Which DER.** The hash is over the **SPKI DER** — the bytes `publicKey.export({type:'spki', format:'der'})` produces (measured: **294 bytes** for an RSA-2048 public key). The alternative, `type:'pkcs1'` DER, is a **different byte string** (**270 bytes** for the same key) and yields a different `kid`. The earlier draft said only "publicKey DER", which is ambiguous; two implementers would hash different bytes and produce incompatible `kid`s. **Normative: SPKI DER.** The public key's PEM form (§5.2.1) is the *storage* form; the `kid` hash is computed over the SPKI DER of the same key, and the implementation must convert once and use one form.

**What the hash actually does — it is tamper-evidence, not a binding.** The earlier draft said: *"The hash of the public key binds the `kid` to the key it names — a `kid` cannot be swapped onto another agent's key without changing the resolved key."* That sentence overstates the property, and the mechanism it names is not the one that provides the protection. Three facts:

1. **The hash verifies a key against itself, not against an agent.** If the registry's *record* is misfiled — agent A's slot holding agent B's `{iv, tag, ciphertext}` — the `kid` hash still matches, because the hash is of the **public** key, and the public key travels with the record. The hash **cannot** detect a record-level misbinding. What actually binds a record to an agent is the **AAD** (§5.2.0). The hash detects only *"the public key was swapped for a different public key while the `kid` stayed the same"* — a narrower property than §10's row claims.
2. **The lookup makes hash collisions irrelevant; the hash makes them irrelevant twice.** The registry resolves `kid` by **lookup**, not by matching hashes, so a 64-bit truncation collision would not cause a wrong key to be returned. The 16-hex truncation is adequate for a **tamper-evidence check on a file that is itself protected by the master key**. It is recorded here as a **deliberate, revisitable parameter** — as §2.3 does for RSA-3072 — so a future reader does not "fix" it upward believing it was an oversight.
3. **The random 8-hex suffix is the load-bearing half of the uniqueness property.** Two issuances for the same agent with the *same* public key are distinct **only** because of the suffix. The earlier draft attributed the binding to the hash prefix and then gave the suffix the correct reason; the split is now explicit.

**What §5.3 is entitled to claim:** the `kid` is a **tamper-evident identifier** — its hash prefix detects key-store tampering, and its random suffix makes each issuance distinct. It is **not** the binding between a key and an agent; §5.2.0's AAD is.

### 5.4 Rotation and revocation semantics

| Operation | Effect | In-flight tokens |
|---|---|---|
| **Issue** | New keypair for an agent; `kid` becomes resolvable; status `active`. | — |
| **Rotate** | New keypair; new `kid`; previous key marked `retired` with `retiredAt = now + tokenTtl`. | Tokens signed by the retired key keep verifying until `retiredAt`, then stop resolving. |
| **Revoke** | **All** of the agent's resolvable `kid`s are marked `revoked` — both `active` **and** not-yet-expired `retired`. The `kid` stops resolving **immediately**. | Tokens signed by any of them fail verification at once. |
| **Re-wrap the master key** (amendment, §5.2.4) | Each stored private-key record is re-encrypted under the current KEK version. **No keypair changes; no `kid` changes; no agent is re-keyed.** Old KEK versions are retained while live records reference them. | **Unaffected.** Verification uses the public key, which does not change. Tokens keep verifying across the rotation. |

**(Amendment 2 — the Revoke row previously named a single `kid`, which was a real gap.)** Revoking one `kid` while leaving the agent's `retired` key inside its `retiredAt` window means the compromised agent **keeps verifying**. The Revoke operation therefore covers **every resolvable `kid` the agent holds**, and `revokeKey(agentId, keyId)` (§9.1) must have an agent-scoped form that revokes all of them. The operator-facing route (§9.4b) uses the agent-scoped form.

**(Amendment 2 — the immediacy is bounded by the attestation cache until §9.2 lands.)** The Revoke row's "immediately" is true **at key resolution** and, today, **not** at `verifyAttestation` — the attestation cache is consulted before key resolution, so a cached `{verified:true}` survives revocation for up to `ATTESTATION_CACHE_TTL_MS` (15 minutes). §3.4 specifies the fix and §9.2 requires it; §6 assertion 12 asserts it. Until that lands, the honest statement is "immediate at key resolution; up to 15 minutes at the attestation path".

Rotation is therefore *not* a flag-day cutover for the holder's own tokens — it is bounded by token TTL (≤ 1 hour, §3.2) — while revocation is immediate, which is the property an incident needs.

**Master-key rotation is a different operation from agent-key rotation, and the two are not interchangeable.** Rotating an *agent* key changes that agent's `kid` and eventually invalidates that agent's tokens. Rotating the *master* key changes only the wrapping of the private key at rest. The table now carries both so the distinction cannot be lost. The master-key path is specified in §5.2.4; its failure modes are in §10.

## 6. The acceptance test — a verifier-only holder cannot mint

The whole change stands or falls on one test, and the test must be **non-vacuous** (it must fail against the pre-change code).

**Test file:** `test/unit/agents/per-agent-asymmetric-identity.test.js` (new). Runner: the repo's `node --test` (`npm test` covers `test/unit/**/*.test.js`).

Required assertions:

1. **No token signed using material reachable from the verifier's key-resolution object verifies at the agent path.** *(Amendment 2 — this assertion is restated; the earlier wording was vacuous. See the "non-vacuity" note below.)*
   - Build the registry, issue a key for a test agent, and obtain the agent verification path's key-resolution object (`publicView()`).
   - **(a) Symmetric material.** Sign a token with the held **public key's PEM string** as an `HS256` secret (`jwt.sign(payload, publicPem, {algorithm:'HS256'})` — this **succeeds**: a PEM string is a legal HMAC secret). Present it at the agent path → the agent path must **reject** it, with the error `LEGACY_ALG_REJECTED`.
     - *Implementation note (measured):* `jwt.verify` checks the **algorithm allowlist before the key-type check** (`verify.js:144` precedes `:148`), so an `HS256` token presented with a public key is rejected as `invalid algorithm` at the library layer, and the agent path maps that to `LEGACY_ALG_REJECTED` (§9.2). The library's own key-type error (`secretOrPublicKey must be a symmetric key when using HS256`) is **not** the one that fires, because the allowlist check comes first.
   - **(b) Asymmetric material — hand-crafted, not `jwt.sign`.** `jwt.sign(payload, publicPem, {algorithm:'PS256'})` **throws** (`secretOrPrivateKey must be an asymmetric key when using PS256`), so a token with a `PS256`/`RS256` header and a **public** key cannot be produced by the library. It must be **hand-crafted**: build the JWS by hand as `base64url(header).base64url(payload).base64url(bogus-signature-bytes)` with `header = {alg:'PS256'}` (and again with `alg:'RS256'`). Present each at the agent path → the agent path must **reject** it with `invalid signature` (or the equivalent), **never a success**. Measured: hand-crafted `PS256` and `RS256` tokens with a bogus signature are rejected with `invalid signature` against the matching public key.
   - **(c) The only material that yields a verifying token is the agent's private key**, reached **exclusively** through `issuerView()`. A token signed by that private key under that agent's `kid` must verify.
   - **Negative control (proves non-vacuity):** the same private key must produce a token that **does** verify, and the same public key must fail to sign at all (`jwt.sign` with a public key throws `secretOrPrivateKey must be an asymmetric key when using PS256` — measured).
2. **A token signed by another agent's key does not verify.** Forge a token with agent B's private key and agent A's `kid` → must fail.
3. **A token whose `kid` is unknown does not verify.** Must fail with the resolution error, not a generic failure.
4. **A token signed with `HS256` over the system `SECRET_KEY` does not verify** at the agent path, and the error is `LEGACY_ALG_REJECTED`.
5. **Rotation and revocation behave as specified in §5.4**, including the in-flight window.
6. **(amendment) A token with a bogus signature is REJECTED at the attestation path.** `POST /api/identity-v2/verify` (and `AttestationService.verifyAttestation`) must return `verified: false` for a token whose signature segment is not a valid signature over its payload — including a token whose payload asserts `agentType: 'admin'` and `clearance: 'admin'`. **Negative control (proves non-vacuity):** the same request with a genuinely signed token returns `verified: true`. Without this control, a `verifyAttestation` that returns `verified: false` for *everything* — a broken service — would pass the assertion, and the whole point of the test is to show the path distinguishes.
   - This assertion is the one that makes §6's other assertions meaningful on this path: without it, "the attestation path accepts an unsigned token" and "the attestation path verifies signatures" are indistinguishable from the outside, and a Phase 1 landing that only changed the issuer's algorithm would look like a pass.
   - It is also the assertion that would have caught the defect Sentinel reproduced. It must be implemented by card `t_db96777e` **and** kept by the Phase 1 test, so the property cannot regress silently when the signing algorithm changes.
7. **(amendment) The attestation path's verification goes through the identity provider's verifier**, not a second, algorithm-specific `jwt.verify` call in the attestation module. The §6 test must assert this **behaviourally**: change the registered algorithm and the attestation path follows. A duplicate verification call is a defect even when it is currently correct, because it is a second place to forget the algorithm when it changes.
8. **(amendment) The development fallback is absent in production mode** (§5.2.3): constructing the registry with no `AWARE_AGENT_KEY_MASTER_KEY` in production mode **throws**; in development mode it does not.
9. **(amendment) Master-key re-wrap does not change any `kid`** (§5.2.4): after a re-wrap, every agent's `kid` is unchanged, every public key is unchanged, a token signed before the re-wrap still verifies, and no agent is re-keyed. The negative control is that an *agent*-key rotation **does** change the `kid` — without that control, a re-wrap that silently re-keys every agent would pass this assertion.
10. **(Amendment 2 — new) The verifier holds no secret.** The object returned by `publicView()` must expose **no** property whose value is a symmetric secret: a recursive scan of the object's **own enumerable** properties must find no string or Buffer that `jwt.sign` will accept as an `HS*` key, and `publicView()` must expose no member that returns key material. **Negative control:** the same scan over `issuerView()` **does** find the private key — without it, a `publicView()` that exposes nothing at all (a broken facade) would pass.
11. **(Amendment 2 — new) The `kid` resolves to a published key, and is not a row id.**
    - `resolvePublicKey(kid)` returns the public key **that was published at issuance**.
    - The resolved key's **SPKI DER** hashes to the `kid`'s hash component (§5.3) — the implementation must convert the PEM back to SPKI DER to check this, and the check must be performed by the registry itself (§9.1), not only by the test.
    - The retired `String(agent.id)` value **does not resolve** (§11 constraint 4).
12. **(Amendment 2 — new) `kid` → key binding is enforced by the registry.** Issue a key for agent A, then mutate the registry so `kid(A)` resolves to agent B's public key. Resolution must **fail loudly** — a mismatch between the resolved key's SPKI DER and the `kid`'s hash component is a **hard failure**, not a `null` and not a silent return of B's key — and a token signed by B under `kid(A)` must not verify.
    - **This is not the same as assertion 2.** Assertion 2 proves a wrong-key *signature* fails. Assertion 12 proves the registry **refuses to hand out** a key that does not match its `kid` — which is what catches the registry mix-up named in §10.
13. **(Amendment 2 — new) Revocation takes effect at the attestation path.** Revoke an agent's key (all of its resolvable `kid`s, §5.4), then present a token that was attested **before** the revocation to `verifyAttestation` → it must **not** return `{verified:true}`. This is the assertion that catches the 15-minute attestation-cache staleness (§3.4). **Negative control:** the same token presented **before** the revocation **does** return `{verified:true}` — without it, a `verifyAttestation` that rejects everything would pass.
14. **(Amendment 2 — new) A record cannot be relocated between agents.** Take agent B's stored `{iv, tag, ciphertext}` record, place it in agent A's slot, and attempt to decrypt it under A's identity → it must **fail** (AAD mismatch, §5.2.0), and the registry must not sign with it. **Negative control:** the unmodified record decrypts and signs correctly — without it, a registry whose decryption always fails would pass this assertion.
15. **(Amendment 2 — new) The master key is never derived from `SECRET_KEY`.** Constructing the registry in development mode must **not** produce a master key that equals, or is trivially derivable from, the configured `SECRET_KEY`; and the dev master key must be a **separate** secret (`AWARE_AGENT_KEY_MASTER_KEY_DEV`, §5.2.3). This is the assertion that keeps the two trust domains from re-merging.
16. **(Amendment 2 — new) The operator's revoke route revokes the agent's keys.** `POST /api/agents/:agentId/revoke` must cause the agent's `kid` to **stop resolving** (§9.4b) — not merely flip the agent's state. **Negative control:** the same route for an unrelated agent must not affect this agent's `kid`.

**Why this test is non-vacuous against the pre-change code:** before this change, the agent path verified with `jwt.verify(token, this.secretKey, {algorithms:['HS256']})` — the verification key *was* the signing key.

**(Amendment 2 — the earlier non-vacuity argument was wrong, and is replaced.)** The earlier draft argued: *"Assertion 1's first two checks (cannot mint from what the verifier holds) cannot pass under that code, because what the verifier holds signs. The pre-change code therefore fails the test."* That argument does not hold. Measured on the pre-change code shape (`secretKey` is a **string**):

```
PRE-CHANGE   jwt.sign(payload, SECRET,  {algorithm:'PS256'}) → THROWS "secretOrPrivateKey must be an asymmetric key when using PS256"
POST-CHANGE  jwt.sign(payload, publicPem,{algorithm:'PS256'}) → THROWS "secretOrPrivateKey must be an asymmetric key when using PS256"
```

**Both throw.** The check is a property of `jsonwebtoken` (`sign.js:126-131`: `/^(?:RS|PS|ES)/` requires `secretOrPrivateKey.type === 'private'`), **not** of the AWARE implementation. Assertion 1 as previously written passes **identically** before and after the change, and its negative control was a control on the **library**, not on the change — it would have passed pre-change too, and therefore proved nothing.

**What actually distinguishes pre-change from post-change** is the property assertion 1 now states:

```
PRE-CHANGE : HS256 token signed with the verifier-held SECRET  → verifies at the agent path (TRUE)
POST-CHANGE: HS256 token signed with the verifier-held public key → agent path returns LEGACY_ALG_REJECTED (FALSE)
```

**Non-vacuity of the restated assertion 1.** Pre-change, the agent path held the shared secret and accepted `HS256`, so case **(a)** verifies and the assertion is **red**. Post-change it is green. The test is therefore a description of behaviour that did **not** previously hold. This is the ADR's own claim ("a verifier cannot mint from what it holds") made falsifiable. Under the previous wording, a reviewer who ran the test against the pre-change tree would see it pass — which is precisely the failure mode the review was written to catch.

**The restated assertion 1 is a property-level assertion, not a library assertion.** Its subject is *"material reachable from the verifier's key-resolution object"*, which is a property of the **implementation's object graph**, and the pre-change tree fails it. That is what makes it a test of the change rather than of `jsonwebtoken`.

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
| `issueKey(agentId, opts)` | Generates an RSA-2048 keypair, encrypts the private key at rest (§5.2.0, §5.2.1), publishes the public key, returns `{keyId, alg:'PS256', publicKeyPem, createdAt}`. Idempotent per `agentId` unless `opts.force`. |
| `rotateKey(agentId, opts)` | Issues a new key; marks the previous `retired` with `retiredAt = now + ttl` (§5.4). **(Amendment 2.)** Callable for an agent whose current key is `active` **or** `retired`-but-unexpired — the v1 provider's `refreshToken`/`rotateCredentials` flows re-issue a token for an **already-issued** token's agent, so a `sign()` restricted to `active`-only keys would not cover them. |
| `revokeKey(agentId, keyId)` | Marks `revoked`; the `kid` stops resolving immediately. **(Amendment 2.)** An **agent-scoped** form must also exist (e.g. `revokeAllKeys(agentId)`) that revokes **every** resolvable `kid` the agent holds — `active` **and** not-yet-expired `retired` (§5.4). Revoking only the active `kid` leaves the agent verifying on its retired key. |
| `resolvePublicKey(keyId)` | Returns the public key for an `active` (or not-yet-expired `retired`) key; `null` otherwise. The **only** resolution path a verifier may use. **(Amendment 2.)** The resolved key's **SPKI DER** must hash to the `kid`'s hash component (§5.3); a mismatch is a **hard failure**, not a `null` and not a silent return of a mismatched key. This check is the registry's, not the test's — `jwt.verify` knows nothing about `kid` hashes. |
| `publicView()` | A verifier-facing facade exposing `resolvePublicKey` and **no** private-key accessor. **(Amendment 2.)** It must also expose **no** symmetric secret — §6 assertion 10 scans it for one. |
| `issuerView()` | An issuer-facing facade exposing `sign(agentId, payload, jwtOptions)` and the lifecycle operations. |
| `listKeys(agentId)` | Metadata only (no key material) — for the operator-facing API. |
| `rotateMasterKey(opts)` **(amendment, §5.2.4)** | Re-wraps every stored private-key record under the current KEK version, in place. Changes no keypair and no `kid`. Refuses to drop a KEK version that live records still reference. |
| `currentKekVersion()` **(amendment, §5.2.4)** | The KEK version new records are encrypted under. |

The module must fail closed: no `AWARE_AGENT_KEY_MASTER_KEY` and no development fallback → refuse to start rather than issue keys under a default.

**(Amendment, §5.2.3.)** "No development fallback" means **absent in production mode**, not merely unwarned: the `SECRET_KEY` derivation branch must be unreachable when the process is in production mode (§5.2.3 for the signal). A registry constructed in production mode without `AWARE_AGENT_KEY_MASTER_KEY` **throws**; in development mode it may derive.

**(Amendment 2 — the `SECRET_KEY` derivation is removed entirely.)** §5.2.3 changed the rule from "the derivation is absent in production" to "the derivation does not exist in any mode". The dev path uses a **separate** `AWARE_AGENT_KEY_MASTER_KEY_DEV`, never `SECRET_KEY`. The `SECRET_KEY`-derived branch must be **deleted**, not gated — a branch that exists and is merely unreachable in production is the thing §5.2.3 warns about, one level down.

**(Amendment, §5.2.4.)** The persisted record carries `kekVersion`; the registry holds a *set* of KEKs indexed by version, with the current version known. The record shape, the key-store template, and the re-wrap pass are part of this change item.

**(Amendment 2 — the derivation and the record binding are part of this change item, not implementation details.)** §9.1 must require, normatively: the master key is **never used directly as the AES key**; the AES key is derived by **HKDF-SHA256** with a **per-deployment salt** and a **per-record `info`** (§5.2.0); and every record is encrypted with **AAD = `agentId|kid`**. A KDF that lives only in the implementation is a KDF that will be copied wrong.

**(Amendment 2 — storage, also part of this change item.)** §9.1 must require:
- the **`.gitignore` entry** for the key store (it does not exist today — `.gitignore:79-80` lists only `users.json` and `agents.json`);
- a **`.dockerignore`** (or an explicit exclusion), because the repo has none and `Dockerfile:28` is `COPY . .` — the npm `files` whitelist does not govern the image, and a git-ignored key store would otherwise be copied into the image (§5.2.2);
- the key store's **deployed path** to be under the mounted `/app/data` volume (repo-root `data/`), on the **same durable volume as the agent registry**, so the store survives container replacement (§5.2.2);
- the registry to **distinguish a missing store from an empty store** — missing is an incident, empty is first run (§5.2.2).

### 9.2 `src/agents/identity-provider-v2.js`

- `constructor`: accept `{keyRegistry}` (or construct one from config) instead of `config.secretKey`. **`config.secretKey` is no longer used for signing** — the constructor must not retain it as a signing material, or the property is void.
- `_issueToken`: sign with `PS256` via `issuerView()`, `keyid` = the agent's `kid`.
- `verifySession`: verify with `algorithms: ['PS256']` against `publicView().resolvePublicKey(kid)`. An `HS256` token → `LEGACY_ALG_REJECTED`. An unknown `kid` → a distinct `KEY_NOT_FOUND` (not a generic `INVALID_TOKEN`).
- **(Amendment 2 — the allowlist must be exactly `['PS256']`, and a subject check must follow verification.)** §3.3 established that the operative separation mechanism is the **algorithm allowlist**, and that the `kid`/`agentId` argument is a **second** line of defence that the allowlist currently pre-empts. The second line must therefore actually exist: after a successful `PS256` verification, the path must check that the token carries a resolvable `kid`, an `agentId`, and an agent-shaped subject — and reject a `PS256` token whose subject is **not** an agent (e.g. `sub: 'alice'`, no `agentId`). Without this, a `PS256` token carrying a valid agent key but a non-agent subject would verify.
- **(Amendment 2 — the attestation cache must not precede key resolution.)** `verifyAttestation` currently consults `_getCachedAttestation(token)` **before** `verifySession(token)`, so a cached `{verified:true}` survives a revocation for up to `ATTESTATION_CACHE_TTL_MS` (15 minutes). The fix is one of: **resolve and validate the key before the cache lookup**, or **make the cache entry carry the resolved `kid` and the key's status** so a revocation invalidates it. Either way the §6 assertion 13 property holds: revocation takes effect at the attestation path. **This is a change of behaviour, not a refactor** — it removes a stale-accept window and must be called out in the CHANGELOG (§9.7).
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

### 9.4b `src/api/routes/identity-v2.js` and `src/agents/revocation-cache.js` **(Amendment 2 — new items; blocking)**

**This file was absent from the change list entirely, and its absence is the single most consequential gap in §9.** `src/api/routes/identity-v2.js` is the **only** runtime construction site of the v2 provider — `identity-v2.js:51`: `identityProvider = new IdentityProviderV2({ secretKey, issuer, trustDomain, environment, sessionTtlMs, attestationCacheTtlMs })`, with `resolveIdentityV2SecretKey(config.secretKey, process.env.SECRET_KEY)` feeding it at `:47`. (The only other `new IdentityProviderV2(...)` in the repo is `test/identity-v2.test.js:20`.) If the implementation follows §9 literally, then:

- the v2 provider **still receives `config.secretKey`**, so §11 constraint 2 ("the agent verification path holds no shared secret") is **false in the shipped product** while §6's unit test — which constructs the registry directly — is **green**;
- **the key registry is never constructed in production at all**;
- and the `resolveSecretKey` chain remains the agent path's key source.

That is the "the wiring is in place but the module is never constructed at runtime" failure class, and it is exactly the failure mode a unit-test-only acceptance test cannot catch.

**Required changes to `src/api/routes/identity-v2.js`:**

1. `initializeServices()` must **construct the `KeyRegistry`** (or receive one) and pass `{keyRegistry}` to `IdentityProviderV2`. It must **not** pass `secretKey`.
2. The `resolveIdentityV2SecretKey` chain must be **removed from this path** — or explicitly retained **only** for the human `authenticateToken` middleware that `identity-v2.js:12` imports for `/revoke` and `/reinstate`.
3. The master key must be resolved from `AWARE_AGENT_KEY_MASTER_KEY` with the **same fail-closed discipline as `resolveSecretKey`** (presence + length, §5.2.3) — and **this resolution must live here**, not only inside `key-registry.js`, because **this is the only place the registry is constructed at runtime**.
4. **`POST /api/agents/:agentId/revoke` must revoke the agent's keys**, not only flip its state. The route currently calls `revocationCache.revoke()` (`identity-v2.js:354`) and flips agent state via `revocation-cache.js:100` (`agent.transitionTo(AgentState.REVOKED)`) — it **never touches a key registry**. Under the new model, a compromised agent's `kid` would **keep resolving**, so the operator's incident reflex would produce **no effect on token verification**. The route must call the **agent-scoped** key revocation (§9.1, §5.4) covering **all** of the agent's resolvable `kid`s.
5. `POST /api/agents/:agentId/reinstate` must **reinstate the agent's keys** correspondingly — otherwise reinstatement is asymmetric with revocation, and a reinstated agent would still fail verification.
6. The `environment` value (`identity-v2.js:55`: `config.environment || process.env.NODE_ENV || 'production'`) must be the **same signal** the registry uses to decide production vs development (§5.2.3). The two must not disagree.

**Required changes to `src/agents/revocation-cache.js`:** the revocation path must reach the key registry, and the composition order of §3.4 must be respected — the **key-registry status change is authoritative and immediate**, the agent-state check is defence in depth and can fail closed but never un-revoke. A failure of the agent-state write must leave the key-registry gate in force (over-rejection, never under-rejection).

**§10 gains a partial-failure row** for the case where the key revocation succeeds and the agent-state write fails, and the reverse.

### 9.5 `backend/src/constraints/t0/crypto-id.ts`

- Add the retirement tombstone header (§8). No behavioural change; the file is not in the shipped tier.

### 9.6 Tests

- New: `test/unit/agents/per-agent-asymmetric-identity.test.js` — the §6 acceptance test, in full, including the negative controls and the amendment assertions (6–16).
- New (amendment): the attestation-path assertions of §6.6–6.7 — the bogus-signature rejection and the provider-routing check — must be **kept** by this test even though `t_db96777e` implements them. The property belongs to the design, not to the card that first fixed it; if the card's test is later deleted, the property must not go with it.
- Update: `test/unit/governance/provenance-fixes.test.js` — the R7 rotation-guard assertions currently read `src/agents/identity-provider.js` **as text** and assert on the *shape* of the rotation check (`decoded.rotatedFrom && agent.credentials.current !== decoded.rotatedFrom`). Porting the provider must not silently drop that guard. The rewritten test must keep asserting the rotation guard is **reachable**, and must itself be shown to fail if the guard is removed.
- `test/identity-v2.test.js` is a **Jest** file (`jest.mock`, `describe`/`it`) and is not covered by `npm test` (`node --test 'test/unit/**/*.test.js'`). **(Amendment 2 — the earlier text said "confirm what the CI gate actually runs". There is no CI gate: the repo has **no `.github/`, no `.gitea/`, no `.gitlab-ci.yml`, no `Makefile`, and no `jest.config.*`** — verified. The gates that exist are `npm test` (`node --test 'test/unit/**/*.test.js'`), `npm run lint` (`eslint src/`), `npm run test:jest` (`jest`, **not** wired into `npm test`), and `scripts/pre-commit-check.sh` (a local git hook, not a CI gate — its own header reads *"Install: ln -s ../../scripts/pre-commit-check.sh .git/hooks/pre-commit"*). So the file runs **only** under `npm run test:jest`, which §9.8's gate list did **not** include. Fix: either add `npm run test:jest` to §9.8's gates, or move the v2 coverage into `test/unit/` as §9.6 already proposes. **The coverage must be in a runner the gate list actually runs.**)

### 9.6a Key issuance must not block the event loop (Amendment 2 — new)

§2.3 re-measured RSA-2048 key generation at **~1.4 s median** (max 3.2 s). `src/api/routes/agents.js:134` `POST /` is a **synchronous Express handler**. A synchronous `generateKeyPairSync` inside it blocks the Node event loop for ~1.4 s per registration — for every concurrent request on that process, not just the registering one.

**Requirement:** key issuance must not happen synchronously inside `POST /api/agents`. It must be either **asynchronous** (`crypto.generateKeyPair` with a callback/promise — the async form's *handle-return* time is ~0 ms, which is where the ADR's original "~40 ms" figure came from) or moved to an **off-request-path pool / background job**. The `POST` handler must not block on key generation.

This is a **normative consequence** of the corrected measurement, and it would not have been visible under the original 40 ms figure.

### 9.7 Documentation, **only after** the code lands and the acceptance test passes

- `README.md` — restore the strong T1 wording ("an identity it can't fake") **only** once §6 passes.
- `src/ui/src/components/ConstraintEnforcementView.js` — the T1 description must match the shipped behaviour.
- `CHANGELOG.md` — entry under **Unreleased**.
- `docs/adr/ADR-081-aware-editions-and-extension-contract.md` — append the §7 correction note to §5.

**(Amendment — the restored wording must not overstate.)** The property §6 establishes is **"a verifier-only holder cannot mint"**. It is **not** "the platform cannot mint". §5.1 says plainly that in the shipped single-process deployment the issuer and the verifier are the same process, so a compromised AWARE process can still mint for every agent; the separation is enforced by the `publicView()`/`issuerView()` **API surface**, not by process isolation. The restored README wording must carry that distinction explicitly.

This is not a stylistic caveat. It is the same class of overstatement that Phase 0's README correction (`t_37e0df01`, commit `550bfb87`) just removed — a claim the code does not support. Restoring the strong wording without the caveat would reintroduce the defect Phase 0 fixed, in a place where a reader is likelier to believe it, because by then the algorithm is genuinely better.

Concretely, the restored wording may say that an agent's identity is **not forgeable from the verifier's key material** (and that a leaked agent key compromises one agent rather than the population). It may **not** say that the platform cannot mint agent identities, nor that a compromise of the AWARE process is contained.

**(Amendment 2 — the restoration gate is tightened to the custody properties.)** §6's test proves the **object-level** property (a `publicView()` holder cannot mint from what it holds). It does **not** prove the **custody** properties the restored wording will imply. So the README/dashboard restoration now requires the §6 acceptance test **plus** three custody assertions, which are cheap and are already specified:

1. **§6 assertion 15** — the master key is **not** derived from `SECRET_KEY`, and the registry **fails closed** when it is absent;
2. **§6 assertion 14** — a record's ciphertext **cannot be relocated between agents** (the AAD binding, §5.2.0);
3. **§6 assertion 16** — the operator's `POST /api/agents/:agentId/revoke` route causes the agent's `kid` to **stop resolving** (§9.4b).

**All three must pass before the strong T1 wording is restored.** Without them, the restored wording would claim a custody boundary that no test holds the code to — the same class of overstatement Phase 0 removed.

### 9.8 Gates

- `npm test` (node --test) passes.
- `npm run test:jest` passes **(Amendment 2 — added: `test/identity-v2.test.js` runs only under this script, and §9.6 requires its coverage to be in a runner the gate list actually runs. Either this gate runs, or the v2 coverage moves into `test/unit/`.)**
- `npm run lint` passes for the changed files.
- `scripts/pre-commit-check.sh` passes (ADR numbering, privacy filter, stale-reference rule).
- No credential-class finding from the gitleaks scan in `scripts/hooks/pre-push`.
- **(Amendment 2 — added) The §6 acceptance test must be shown to be non-vacuous against the pre-change tree.** The §6 note names the specific pre-change failure (assertion 1 case (a): an `HS256` token signed with the verifier-held secret verifies at the agent path). A reviewer must be able to reproduce that red state, or the test's claim to be non-vacuous is itself unbacked. This is the check that the earlier, vacuous wording would have failed.

## 10. Failure modes

| What breaks first | How it is detected | How it is recovered |
|---|---|---|
| **A stale client keeps presenting an `HS256` agent token** after the cutover (≤ 1 hour of exposure). | The agent path returns `LEGACY_ALG_REJECTED` — a distinct, greppable error, not a generic signature failure. | Client re-issues against the new endpoint. No server-side fallback is provided *by design* (§3.2): a fallback would restore the mint capability. |
| **The master key is wrong or absent at startup.** | The registry fails closed at construction: no key material is issued, and the identity provider refuses to sign. The agent path returns `KEY_NOT_FOUND`/`SIGNING_KEY_UNAVAILABLE`, not a token signed under a default. | Operator sets `AWARE_AGENT_KEY_MASTER_KEY` (or restores the correct one) and restarts. **Mechanism of loss, precisely:** losing the master key does not make tokens unverifiable — verification uses the **public** key, and the master key never verified anything. What happens is that the **private key cannot be decrypted**, so the agent cannot be re-signed and its old `kid` must be revoked; existing tokens then fail because their `kid` no longer resolves, not because verification broke. **(Amendment 2 — this row's recovery is superseded by the dedicated "master key is LOST" row below, which states the correct recovery. `rotateKey` is NOT the recovery from a lost master key; see that row.)** |
| **A leaked agent private key** (one agent's key compromised). | Not detectable by the verifier alone; detected by the operator's custody monitoring, or by a token minted outside the issuer's flow. | Revoke that agent's `kid`s (§5.4) — immediate, per-agent. Blast radius is **one agent**, by construction. **This is the property the change buys — and it holds per *agent private key*, NOT for the master key.** See the master-key row below. |
| **The agent-key MASTER key is COMPROMISED** (as distinct from absent or wrong). **(Amendment 2 — new row; this is the confidentiality failure that §10 previously had no row for.)** | **Not detectable by the verifier.** Not by the attestation path. Not by the acceptance test. A master-key leak produces **perfectly valid tokens for every agent** — it is indistinguishable from normal operation by every signal in the design. Detection is **entirely out-of-band**: operator custody monitoring of the KEK material (access logs, HSM/KMS audit trail at the hosted tier per ADR-081 §5). | Blast radius is **the entire agent population** — because §5.2 makes one master key the decryption key for every private key. Recovery: rotate the master key and **re-wrap** (§5.2.4) to restore custody, then **revoke every `kid` and re-issue every agent's key** — because re-wrapping restores *custody* but does not undo tokens already minted under the compromised key. **This is the cost of the single-operator custody model**, and it is the reason a hosted tier needs a per-tenant KMS (ADR-081 §5), not a shared master key. |
| **A leaked `SECRET_KEY`** (human path). | Same as today: it lets a holder mint **human** tokens. It does **not** let them mint agent tokens (the agent path has no `HS*` entry in its allowlist and holds no agent private key). **After Amendment 1, it also does not decrypt any agent private key**, because the `SECRET_KEY` derivation of the agent-key master is **absent in production mode** (§5.2.3) — and, **after Amendment 2, absent in every mode**: the master key is never derived from `SECRET_KEY` at all, and the dev master key is a separate secret. | Rotate `SECRET_KEY`; existing human tokens expire within `TOKEN_EXPIRY`. **No agent key is affected** — the two secrets are unrelated in every mode, so this is a human-path-only rotation. |
| **The master key is LOST** (not compromised). **(Amendment 2 — this row was materially incomplete and is rewritten.)** | **Not detectable by the verifier, and the signature is a third state** — distinct from both "wrong" and "absent". A **wrong** master key produces GCM tag failures on decrypt (the corrupt-store path). An **absent** master key prevents startup entirely (fail-closed, §9.1). A **lost** master key produces neither: **the server starts, existing tokens still verify, and new issuance fails.** | **The loss is destructive and unrecoverable for every agent private key.** The `{iv, tag, ciphertext}` records are unrecoverable — there is no second copy, and no backup location is specified. **Recovery is re-keying every agent from scratch** — a new RSA-2048 keypair per agent, re-registered with the registry. **This is NOT `rotateKey` and is not a rotation:** a rotation requires decrypting the old private key and marks the previous key `retired`, not destroyed; after master-key loss the previous record cannot be read at all and must be **destroyed**, so `rotateKey` cannot be used for recovery. The **split-brain signature** — *verification succeeds, issuance fails* — is named here because it is exactly what an operator will observe, and it matches neither of the other two rows. Every old `kid` must be revoked and re-issued; the affected agents cannot be re-signed until then. §9.1's `rotateKey` contract states explicitly that it **cannot** be used for master-key recovery. |
| **A KEK version is dropped while live records still reference it.** **(amendment)** | The registry refuses to drop a version that live records reference — a load-time check, so the condition is a startup failure, not a data-loss event. | Re-supply the missing version's material and restart. This is the same class of event as master-key loss (§above) and has the same mechanism: the affected private keys cannot be decrypted and their agents must be re-keyed. |
| **A key is revoked but the agent-state write fails** (or the reverse). **(Amendment 2 — new row; the partial-failure case.)** | The two gates are composed, not independent (§3.4): the **key-registry status change is authoritative and consulted first**, and the agent-state check is defence in depth, consulted second. A failed agent-state write leaves the key-registry gate in force — the failure mode is **over-rejection**, never under-rejection. | Re-run the revoke. Because the key-registry gate is the authoritative one, the operator's reflex (revoke) is safe even if the agent-state write failed: the `kid` is already unresolvable. If the **key-registry** write failed and the agent-state write succeeded, the token is still rejected by the agent-state gate, but the `kid` would resolve again after the agent is reactivated — so the key-registry write must be **retried**, and the revoke route must report a failure if it could not complete it. |
| **The attestation path accepts a token with an invalid signature.** **(amendment — new row)** | The §6 assertion 6 test fails: a bogus-signature token returns `verified: false`. Before that assertion exists, the only signal is a forged token being accepted with `verified: true` — which is why the assertion carries a negative control (§6.6). | The fix is card `t_db96777e` (§9.4a). Until it lands, the path is live: **any authenticated principal** can mint an attestation for any active agent with arbitrary type, clearance, trust score and capabilities, because the route does not check `role`. |
| **Rotation invalidates in-flight tokens early** (if `retiredAt` is miscomputed). | The §6 test asserts the in-flight window explicitly. | Set `retiredAt` from the token TTL, not from wall-clock guesses; re-issue the token. |
| **The key store file is corrupted or truncated.** | The registry validates each record on load (AES-256-GCM `tag` verification) and rejects a record that fails it, rather than issuing a token under a broken key. | Restore from backup, or rotate: a corrupted store costs verification, not signing — unless it holds the only copy of a private key, in which case the agent must be re-keyed. |
| **A `kid` resolves to another agent's public key** (registry mix-up). **(Amendment 2 — the row's mechanism and its recovery are both restated.)** | The `kid` embeds a hash of the public key it names; a mismatch between the resolved key's **SPKI DER** and the `kid`'s hash component is a **hard failure** (§9.1), not a silent resolution. **Note what this check does and does not detect:** it is **tamper-evidence on the key store**, not a binding of key to agent — the hash verifies a key against itself, and the public key travels with the record. **The thing that actually binds a record to an agent is the AAD** (§5.2.0): a record relocated between agents fails to decrypt. | **A detected mismatch is an incident requiring investigation, not a self-healing condition.** The earlier draft's recovery — "Re-issue keys" — is wrong twice over: re-issuing is a **write** operation that an attacker with store access can also perform, and it **destroys the evidence**. Correct recovery: preserve the store, capture it, determine the scope of the tampering, and only then re-issue. |
| **The algorithm allowlist is widened by a later change** (e.g. someone adds `HS256` "for compatibility"). | The §6 assertion that an `HS256` agent token is rejected **and** reports `LEGACY_ALG_REJECTED` fails. | Revert the allowlist change; the test is the tripwire. |
| **A record is relocated between agents** (key-store tampering). **(Amendment 2 — new row; enabled by the AAD requirement.)** | The record fails to decrypt under the wrong identity — AES-GCM tag mismatch under the AAD `agentId` \| `kid` (§5.2.0). The registry rejects it rather than signing with it. | Treat as a key-store compromise: the store is writable by someone who should not write to it. Preserve the store, investigate, re-issue the affected agent's keys. |

## 11. Constraints (the ones that bind)

1. The signing algorithm is `PS256`, RSA-2048, and `PS256` only, in the agent-token path.
2. The agent verification path holds **no** shared secret and accepts **no** `HS*` algorithm. **(Amendment 2)** This is a property of the **agent verification path's object graph**, and it is enforced at the **runtime construction site** (§9.4b) — a registry constructed in a test but never constructed in production does not satisfy it.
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
13. **(Amendment 2)** The master key is **never derived from `SECRET_KEY`, in any mode.** The two are separate secrets in every mode; the dev master key is a separately-named secret. The `SECRET_KEY`-derived branch does not exist in the code — it is not gated, it is absent.
14. **(Amendment 2)** The AES key is derived by **HKDF-SHA256** (per-deployment salt, per-record `info`) from the master key material. The master key is **never** used directly as the AES key. The derived key is exactly 32 bytes.
15. **(Amendment 2)** Every private-key record is encrypted with **AAD = `agentId|kid`**. A record relocated between agents must fail to decrypt.
16. **(Amendment 2)** The key-registry status change is the **authoritative, immediate** revocation gate and is consulted **first**; the agent-state check is defence in depth, consulted second, and can never un-revoke a key.
17. **(Amendment 2)** The operator-facing `POST /api/agents/:agentId/revoke` route **revokes the agent's keys** (all of its resolvable `kid`s), not only its state. `/reinstate` restores them correspondingly.
18. **(Amendment 2)** `resolvePublicKey` performs the **SPKI DER hash check** against the `kid`'s hash component and treats a mismatch as a **hard failure**, not a `null`.
19. **(Amendment 2)** The `kid` hash is over the **SPKI DER**. The 16-hex truncation is a **deliberate, revisitable** parameter, recorded so a future reader does not "fix" it upward believing it was an oversight.
20. **(Amendment 2)** Key issuance must **not** run synchronously inside `POST /api/agents` (§9.6a).
21. **(Amendment 2)** The key store is **git-ignored** *and* **`.dockerignore`d**, and lives on the **same durable volume** as the agent registry (§5.2.2). A missing store and an empty store are distinguished at startup.
22. **(Amendment 2)** No path may return `verified: true` from a **cached** attestation whose key has since been revoked: the attestation cache must not be consulted before key resolution, or must be invalidated by a revocation (§9.2).

## 12. Open items for the reviewers

- **Critic:** §6's assertion set — is it sufficient to make the "a verifier cannot mint" claim, and is the negative control adequate to prove non-vacuity? **(Answered 2026-12-05 — see §14. Critic's verdict: **REJECT as written**. Assertion 1 was **vacuous** (C1) — it passed identically pre- and post-change because it tested a `jsonwebtoken` property rather than an implementation property; the two properties the ADR actually sells were unasserted (C2); and the one regression most likely to occur was unasserted (M5). Assertions 1 and 10–16 are now specified precisely enough to implement literally, each new assertion carrying a negative control. The §6 non-vacuity note now rests on a **measured** pre/post contrast rather than on an argument about what the verifier holds.)**
- **Sentinel:** §5's custody model — is encrypting private keys at rest with a single operator-held master key an acceptable custody boundary for the self-hosted tier, and is the key-loss blast radius (§10) stated accurately? **(Answered 2026-12-05 — see §13. Sentinel's answer: acceptable for the self-hosted tier, with the master-key fallback hard-disabled in production, plus master-key rotation and compromise specified. The two additions and the mechanism correction are now in §5.2.1, §5.2.2 and §10.)**
- **Forge:** §9's change list — is the `key-registry.js` API sufficient for both providers, or does the v1 provider's registry-based issuance need a different shape? **(Answered 2026-12-05 — see §14. Critic's review found the public surface **sufficient for both providers** — `issueKey`/`rotateKey`/`revokeKey`/`resolvePublicKey`/`publicView`/`issuerView`/`listKeys` covers both — with one exception now closed in §9.1: `issuerView().sign(agentId, payload, jwtOptions)` must also be callable for an agent whose key is `active` **or** `retired`-but-unexpired, because the v1 provider's `refreshToken`/`rotateCredentials` flows re-issue a token for an already-issued token's agent.)**

## 13. Amendment 1 (2026-12-05) — record

> **Renumbering note (added by Amendment 2).** Amendment 2 inserted three new subsections under §5.2 and renumbered them. The references inside **this section (§13) are historical** — they name the numbering as it stood when Amendment 1 was written — and are left unrewritten so that Amendment 1's record remains a faithful record. The current numbering is: **§5.2.0** (key derivation + AAD), **§5.2.1** (the record and the storage path), **§5.2.2** (deployed path, volume, Docker channel), **§5.2.3** (the development fallback), **§5.2.4** (KEK versioning). So §13's "§5.2.1" → **§5.2.3**, and §13's "§5.2.2" → **§5.2.4**.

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

Every factual claim above was re-measured on this host against this branch before being written down — the attestation module's decode-without-verify path (`attestation-service.js:146-158`, no `jsonwebtoken` import), the `SECRET_KEY` sharing sites, the `NODE_ENV` production signal, the `ml-dsa-65` signature size, the `jose` end-to-end ML-DSA round trip, and the `jose`/`jsonwebtoken` ES256 malleability. Sentinel's report was a **source**, not a substitute for measurement: its central claim — that `jose` accepts a high-S `ES256` signature — was reproduced independently here, and it reproduced.

---

## 14. Amendment 2 (2026-12-05) — Review outcome, and the findings applied

**Sources:** two independent reviews of ADR-088 at commit `fa337083`, carried on cards **`t_27fbf071`** (Critic / reviewer — *"the PS256 choice, the hard-cutover migration shape, the custody model, and the non-vacuous acceptance test"*) and **`t_627f0a9a`** (Sentinel / auditor — *"per-agent key custody at rest, the `kid` binding, and the rotation/revocation blast radius"*). Amendment card: **`t_25d47f12`**.

**Both reviews' verdicts on the decisions themselves: ACCEPT.** Critic: *"the algorithm decision and the migration shape are sound"*; *"ACCEPT the decision; the drain argument is sound"*; *"ACCEPT the model for the self-hosted tier"*; *"ACCEPT"* the `crypto-id.ts` retirement. Sentinel: *"The §3 hard-cutover decision, the `PS256` choice, and the §6 acceptance-test design (including the negative control) are all ACCEPT"*; *"**No blocking defect was found in the algorithm choice, the hard-cutover migration shape, or the §6 acceptance-test design**"*.

**Amendment 2 overturns no decision in §2 or §3.** It corrects three **measurements** that were wrong, narrows two **claims** that were stated too broadly, and closes four **specification gaps** — the last of which is blocking for the implementation.

### 14.1 Disposition of every finding

**Critic — card `t_27fbf071`** (verdict: **REJECTED**, 3 critical / 5 major / 4 minor):

| # | Finding | Judgement | Disposition | Where |
|---|---|---|---|---|
| C1 | §6 assertion 1 is **vacuous** — it tests a `jsonwebtoken` property, not an implementation property; it passes identically pre- and post-change, and its negative control is a control on the library | **BLOCKING** | **Applied.** Assertion 1 restated as a **property-level** assertion over "material reachable from the verifier's key-resolution object"; the non-vacuity argument replaced with the measured pre/post contrast (`HS256`-signed-with-verifier-secret verifies pre-change, rejected post-change). The old argument is quoted and shown to fail. | §6 assertion 1, §6 non-vacuity note |
| C2 | §6 has **no assertion** that the verifier holds no private key and no shared secret, and none that the resolved key is the agent's key | **BLOCKING** | **Applied.** Assertion 10 (no secret at the verifier, with a negative control over `issuerView()`) and assertion 11 (`kid` resolves to a published key; the retired `String(agent.id)` does not resolve). | §6 assertions 10–11 |
| C3 | §6 assertion 5's revocation claim is **contradicted by the live code** — the attestation cache is consulted before key resolution, so revocation is defeated for up to 15 minutes | **BLOCKING** | **Applied with a decision, not a weakening.** Critic offered two resolutions; the ADR takes **"fix it"** (option a) — the allowlist/§10 property is the operational payoff and is not traded away. §3.4 states the defect with the code, §9.2 requires the fix, assertion 13 asserts it, and a §10 row covers it. The alternative (weaken the claim, pin a 15-minute window) is stated and rejected, with the reason. | §3.4, §5.4, §6 assertion 13, §9.2, §10, §11 constraint 22 |
| M1 | §9's change list **omits `src/api/routes/identity-v2.js`** — the only runtime construction site of the v2 provider. Following §9 literally leaves the provider holding `config.secretKey` and never constructs the registry, while §6's unit test is green | **BLOCKING** | **Applied.** New §9.4b with six normative changes to `src/api/routes/identity-v2.js` (construct and inject the registry; remove the `resolveIdentityV2SecretKey` chain from this path; resolve the master key here with `resolveSecretKey`'s fail-closed discipline; revoke the agent's **keys**; reinstate them; share the `environment` signal) and the required changes to `src/agents/revocation-cache.js`. | §9.4b, §11 constraint 17 |
| M2 | §3.3's "the separation is **enforced**, not merely intended" is **half-true today**; the human path has no allowlist at all; the `kid`/`agentId` argument is defence in depth, not the operative mechanism | major | **Applied.** §3.3 rewritten: the separation takes effect **when §9 lands**, the operative mechanism is the **algorithm allowlist**, and the allowlist check runs **before** any claim inspection. A subject-type check after verification is now required (§9.2), because without it a `PS256` token with a non-agent subject would verify. | §3.3, §9.2 |
| M3 | §2.3's key-generation cost is **wrong by ~36×** (not 40 ms), the stated **reason** for the 2048 floor is wrong (library policy, not PSS arithmetic), and the 3072 multiplier is ~3.4×, not ~10× | major | **Applied.** All three measurements replaced with figures re-measured on this host (§2.3's table). The 2048 floor's reason corrected to the `jsonwebtoken` policy. **A new normative consequence is added** that the corrected number creates: key issuance must not block the event loop (§9.6a). The decision (hold at 2048) is unaffected and is stated as such. | §2.1, §2.3, §9.6a, §11 constraint 20 |
| M4 | §5.2/§10 have **no row for the master key being compromised** — the confidentiality failure — and the "blast radius is one agent" property does not survive the custody design | major | **Applied.** New §10 row (master key **compromised**, distinct from absent/wrong), with blast radius = **the entire agent population**, detection = **out-of-band only**, and the recovery stated as re-wrap **plus** revoke-and-re-issue. The leaked-agent-key row now says explicitly that the "one agent" scope holds **per agent private key, not for the master key**. | §10 (two rows) |
| M5 | §6 is **missing an assertion** that would catch a `kid` resolving to the wrong agent's key — and §9.1's `resolvePublicKey` contract does not mention the hash check at all | major (blocking on the §9.1 contract) | **Applied.** §9.1's `resolvePublicKey` contract now requires the **SPKI DER** hash check as a **hard failure**, not a `null`; §6 assertion 12 asserts the registry **refuses to hand out** a mismatched key, and the ADR distinguishes it from assertion 2. | §9.1, §6 assertion 12, §11 constraint 18 |
| m1 | §9.6 says "confirm what the **CI gate** actually runs" — **there is no CI gate** in the repo, and `test/identity-v2.test.js` runs only under `npm run test:jest`, which §9.8 does not include | minor | **Applied.** The enumeration is given (no `.github/`, `.gitea`, `.gitlab-ci.yml`, `Makefile`, `jest.config.*`; the gates are `npm test`, `npm run lint`, `npm run test:jest`, `scripts/pre-commit-check.sh`), and `npm run test:jest` is **added to §9.8's gate list** so the coverage is in a runner that actually runs. | §9.6, §9.8 |
| m2 | §2.1 states the PSS salt length as a parameter, but `jsonwebtoken` picks it (`jwa` → `RSA_PSS_SALTLEN_DIGEST`) — an implementer will look for a `saltLength` option that does not exist | minor | **Applied.** §2.1 now says the salt length is a **consequence of the library's configuration**, cites `jwa/index.js:190,206` and the measured 256-byte signature, and states there is no such option. | §2.1 |
| m3 | §5.3's `kid` format does not say **which DER** — SPKI or PKCS#1. They differ (294 vs 270 bytes), so two implementers produce incompatible `kid`s | minor | **Applied.** **SPKI DER** is named normatively, with the measured byte lengths for both encodings. | §5.3, §11 constraint 19 |
| m4 | §9.7 lists `CHANGELOG.md` under "Unreleased" — verify the heading exists | minor | **Applied.** Verified: `CHANGELOG.md:5` is `## [Unreleased] — POST /v2/mandates (RiskMandate acceptance)`. The heading exists. | §9.7 (verified, unchanged) |

**Sentinel — card `t_627f0a9a`** (verdict: sound architecture; **4 BLOCKING** defects, all specification rather than design):

| # | Finding | Judgement | Disposition | Where |
|---|---|---|---|---|
| 1 | §5.2 specifies **no KDF**; "≥32 characters" is incompatible with AES-256's 32-byte key; **no AAD**, so a record can be **relocated between agents** (measured: it decrypts cleanly) | **BLOCKING** | **Applied.** New normative §5.2.0: **HKDF-SHA256** with a per-deployment salt and a per-record `info`; the AES key is **exactly 32 bytes** and "≥ 32 characters" is restated as an *input* constraint; **AAD = `agentId` \| `kid`**. The naive `createCipheriv(Buffer.from(env))` implementation is quoted and shown to throw. The **encrypted-container alternative is explicitly rejected**, with the reason (standardisation, not security; it would not remove the KDF need; it adds a dependency). §9.1 carries the derivation and AAD as normative, and §6 assertion 14 asserts the relocation is caught. | §5.2.0, §9.1, §6 assertion 14, §10 (relocation row), §11 constraints 14–15 |
| 2 | §5.2's **dev-mode derivation from `SECRET_KEY`** is a real risk — `NODE_ENV` is **unset in the default `npm start`** — and it couples the master key to the human-path secret, falsifying §10's `SECRET_KEY` row | **BLOCKING** | **Applied, and stronger than asked.** Sentinel offered "dev gets its own labelled default". The ADR goes further: the master key is **never derived from `SECRET_KEY` in any mode** — the branch is **deleted, not gated** — because a branch that exists and is merely unreachable in production is the defect one level down. The dev key is a separate `AWARE_AGENT_KEY_MASTER_KEY_DEV`. Production is **fail-closed on presence and length** (`resolveSecretKey`'s shape), with `NODE_ENV` as an *additional* discriminator. §10's `SECRET_KEY` row updated accordingly. | §5.2.3, §9.1, §10, §11 constraint 13 |
| 3 | §5.3's `kid` hash is **decoration, not a binding**; the ADR's sentence overstates it; §10's row overstates it | non-blocking | **Applied.** §5.3 now states the hash's real role — **tamper-evidence on the key store**, plus a per-issuance random suffix — and states plainly that the **AAD** is what binds a record to an agent. The 64-bit truncation is recorded as a **deliberate, revisitable** parameter. §10's row is re-worded, and its recovery changed: a detected mismatch is an **incident requiring investigation**, not a self-healing "re-issue keys" (which would destroy the evidence). | §5.3, §10, §11 constraint 19 |
| 4 | §5.4's "revocation is **immediate**" is **false as implemented**, and §9 omits the operator's revoke route — `POST /api/agents/:agentId/revoke` never touches a key registry, so the ADR changes what "revoke an agent" means | **BLOCKING** | **Applied.** §3.4 states the **composition order and atomicity** of the two gates (key-registry first and authoritative; agent-state second, defence in depth, can never un-revoke). The Revoke row now covers **all** of the agent's resolvable `kid`s (`active` **and** unexpired `retired`) — Sentinel's "a real gap in the current text". §9.4b requires the operator route to revoke **keys**, and `/reinstate` to restore them. A **partial-failure row** is added to §10. | §3.4, §5.4, §9.1, §9.4b, §10 (partial-failure row), §11 constraints 16–17 |
| 5 | §10's "master key lost ⇒ every issued token is unverifiable" is **incomplete** — the loss **destroys** the private keys, recovery is **re-keying, not rotation**, and the **split-brain** signature (verify works / issuance fails) is unmodelled | **BLOCKING** | **Applied.** §10's master-key row is rewritten around the **three distinct states** (wrong → tag failures; absent → startup failure; **lost** → server starts, existing tokens verify, issuance fails), names the split-brain signature, states that recovery is **re-keying every agent from scratch**, and states that `rotateKey` **cannot** be used for master-key recovery. §9.1's `rotateKey` contract says so. | §10, §9.1 |
| 6 | §5.1's "enforced by API surface" supports only the **object-capability** claim, not "a verifier cannot mint"; the human-path `HS256` secret guards the key-lifecycle surface | non-blocking (load-bearing) | **Applied.** §5.1 narrowed to the **object-capability** property, with the three facts that force the narrowing — `issuerView()` reachable in the same process; the operator surface authenticated by a symmetric human token (stated as an **accepted residual risk**, out of scope for Phase 1 but not left implicit); and the **two notions of "production"** in one process, now required to agree. §9.7's restored wording is bound to the narrowing. | §5.1, §5.2.3, §9.4b, §9.7 |
| 7 | §5.2's storage claims need corrections — **no `.gitignore` entry yet**, **no `.dockerignore`** (repo has none; `COPY . .`), and the key store would sit **outside** the compose volume | non-blocking | **Applied.** New §5.2.2 with the three measured facts (no `.dockerignore`; `docker-compose.yml:22` mounts repo-root `data/` while `src/data/` is inside the image layer, and `aware_data` is declared but unreferenced; agent state is not persistent across container replacement today) and the requirements: `.gitignore` entry, `.dockerignore`, the store on the **same durable volume** as the agent registry, and **missing ≠ empty** at startup. | §5.2.2, §9.1, §11 constraint 21 |
| 8 | §5.2's "no PEM header" is the right **belt** but the wrong **suspension** — the load-bearing property is "ciphertext only" | non-blocking | **Applied.** §5.2.1 now leads with *"the file contains only AES-256-GCM ciphertext and never plaintext key material"*, names the four `.gitleaks.toml` custom rules and that **none of them match PEM**, and states the belt/suspension relation explicitly. | §5.2.1 |
| 9 | **APTS tier implication** — none (no APTS suite on this branch; `test:apts-standards` resolves to 0 tests); **T1 implication favourable, gated** on §9.7 requiring three custody assertions | flagged | **Applied.** §9.7's gate is tightened: the README/dashboard restoration now requires the §6 acceptance test **plus** the custody assertions (the master key is not derived from `SECRET_KEY` and the registry fails closed when absent; a record's ciphertext cannot be relocated between agents; the operator's revoke route causes the `kid` to stop resolving). These are §6 assertions 15, 14 and 16. | §9.7, §6 assertions 14–16 |
| 10 | `src/compliance/framework-mapper.js:359-382`'s identity-provider mapping prose may need a refresh post-change | non-blocking, follow-up | **Recorded as a follow-up item, not applied here.** It is a documentation-consistency item in a file that does not change until the code lands, and §9 is the change list — amending the mapper's prose before the code exists would be a claim about code that is not written. Named here so it is not lost. | §14.2 below |

### 14.2 What this amendment does NOT do

- **No code changes.** ADR-domain only. The implementation is `t_8e3ee8a5` (coder) plus `t_db96777e` (the attestation-verification fix, which does not wait for Phase 1).
- **No decision in §2 or §3 is overturned.** `PS256`, the hard cutover, the human/agent separation of subject, and the `publicView()`/`issuerView()` split all stand. §2's *measurements* are corrected; §2's *decisions* are not.
- **No new ADR number.** ADR-088 is amended in place; its history is appended (§13, §14), not rewritten.
- **No change to ADR-087.** Amendment 1 rewrote ADR-087 §4's Phase 3 trigger; Amendment 2 does not touch ADR-087.
- **No change to §4.2.1 or §9.4a.** Amendment 1's attestation-scope work stands; Amendment 2 adds the *cache-ordering* requirement to §9.2, which is a different defect in a different file.

### 14.3 The one open follow-up

`src/compliance/framework-mapper.js:359-382` maps `identity-provider` to `CSA_AI_CM: [IAM-04, IAM-09, CEK-21]`, `NIST_AI_RMF: [PR.AC, PR.AA]`, `ISO_27001: [A.9.2, A.9.4]`, `OWASP_AST10: [AST01, AST02]`, `OWASP_MCP_TOP_10: [MCP01, MCP04, MCP07]`, `ISO_42001: [A.3.2, A.10.3]`, and the comments describe the shape of the identity-provider's signing-key machinery as covering those controls. ADR-088 changes that machinery's shape materially (asymmetric per-agent keys, an explicit registry, a KDF, a custody boundary), so the prose — which says "signing-key machinery", accurate for a single shared secret — becomes thinner than the new model. **This is a documentation-consistency item, not a security defect**, and it is not in §9's change list. It should be reviewed **after** the code lands, when the mapper's text can be checked against the shipped shape.

### 14.4 Verification of this amendment

Every measurement in Amendment 2 was **re-measured on this host** against this branch before being written down. Both reviews were treated as **sources, not as substitutes for measurement**.

| Claim in this amendment | Re-measured here | Result |
|---|---|---|
| §2.3 key generation is ~1.4 s median for RSA-2048 (not 40 ms) | `generateKeyPairSync('rsa',{modulusLength:2048})` × 10 | min 330 ms, **median 1427 ms**, max 3236 ms — **~36×** the ADR's stated figure |
| §2.3 RSA-3072 is ~3.4× the 2048 median (not ~10×) | `generateKeyPairSync('rsa',{modulusLength:3072})` × 5 | min 874 ms, **median 4897 ms**, max 13361 ms → **3.4×** |
| §2.3 the 2048 floor is a `jsonwebtoken` policy, not PSS arithmetic | `node_modules/jsonwebtoken/sign.js:132-136` | *"secretOrPrivateKey has a minimum key size of 2048 bits for {alg}"* — confirmed; the salt arithmetic describes PSS's encoding, which `jwa` satisfies |
| §2.1 the PSS salt length is `RSA_PSS_SALTLEN_DIGEST`, not caller-set | `node_modules/jws/node_modules/jwa/index.js:190,206` | `saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST` — confirmed; observed signature **256 bytes** for a 2048-bit key |
| §5.3 the `kid` hash is over SPKI DER, and SPKI ≠ PKCS#1 | `publicKey.export({type:'spki',format:'der'})` vs `{type:'pkcs1',format:'der'}` | **294 bytes** vs **270 bytes** — different byte strings, different `kid`s |
| §3.4 the attestation cache precedes key resolution, with a 15-minute TTL | `identity-provider-v2.js:15,357-365` | `ATTESTATION_CACHE_TTL_MS = 15*60*1000`; `_getCachedAttestation(token)` at `:359` returns **before** `verifySession(token)` at `:365` — confirmed |
| §3.3 the agent path's allowlist is `['HS256']` today; the human path has **no** allowlist | `identity-provider.js:112`, `identity-provider-v2.js:212`, `auth.js:41` | `algorithms: ['HS256']` in both providers; `auth.js` passes none; `verify.js:132-140` defaults to `HS_ALGS` for a string key — confirmed |
| §9.4b `src/api/routes/identity-v2.js` is the only runtime construction site of the v2 provider | `identity-v2.js:47-51`; `grep 'new IdentityProviderV2' src/` | one runtime site (`identity-v2.js:51`), one test site — confirmed |
| §5.2.3 `NODE_ENV` is unset in the default `npm start` | `package.json:63` | `"start": "node src/api/index.js"` — no `NODE_ENV`; `NODE_ENV=production` appears only at `Dockerfile:55` |
| §5.2.2 the repo has no `.dockerignore`; `Dockerfile:28` is `COPY . .`; compose mounts repo-root `data/` | `.dockerignore` absent; `Dockerfile:28`; `docker-compose.yml:22,47` | confirmed; `aware_data` is declared at `:47` and referenced by no service |
| §5.2.1 the `.gitignore` has no key-store entry | `.gitignore:79-80` | only `src/data/users.json` and `src/data/agents.json` — confirmed |
| §9.6 there is no CI gate | `.github/`, `.gitea/`, `.gitlab-ci.yml`, `Makefile`, `jest.config.*` | all absent — confirmed |
| §9.7 the `CHANGELOG.md` "Unreleased" heading exists | `CHANGELOG.md:5` | `## [Unreleased] — POST /v2/mandates (RiskMandate acceptance)` — confirmed |
| §5.2.1 the `kid` "binds" the key to the agent | §5.3 reasoning | **disagrees with the ADR's earlier claim** — the hash verifies a key against itself; the AAD is the binding. Corrected, not applied as written |
| §6 assertion 1(a) — an `HS256` token signed with the held **public key's PEM string** | `jwt.sign(payload, publicPem, {algorithm:'HS256'})` | **succeeds** — a PEM string is a legal HMAC secret. The case is therefore constructible as written |
| §6 assertion 1(a) — which error fires | `verify.js:144` vs `:148` | the **allowlist check precedes the key-type check**, so the rejection is `invalid algorithm` (mapped to `LEGACY_ALG_REJECTED` by the agent path), **not** `secretOrPublicKey must be a symmetric key when using HS256` |
| §6 assertion 1(b) — a `PS256`/`RS256` token made with the held **public key** | `jwt.sign(payload, publicPem, {algorithm:'PS256'})` / `{algorithm:'RS256'}` | **both throw** — a token with an asymmetric header and a public key cannot be produced by the library. It must be **hand-crafted**. Measured: hand-crafted `PS256` and `RS256` tokens with a bogus signature are rejected with `invalid signature` |

**(Amendment 2 — one of Critic's proposed assertion wordings was itself unimplementable, and is corrected here.)** Critic's restated assertion 1(b) reads: *"sign with the held public key as `PS256` and as `RS256`; assert each is rejected by the agent path."* As a **specification** that is correct, but as a **recipe** it cannot be implemented: `jwt.sign` **throws** for both algorithms when handed a public key, so there is no such token to present. The assertion is therefore specified as a **hand-crafted** JWS (explicit `base64url(header).base64url(payload).base64url(bogus-signature-bytes)`), which is the constructible form of the same property — and which is verified to be rejected with `invalid signature`. A coder following Critic's wording literally would have found the test unimplementable and either dropped the case or written a test that asserted the `throw` rather than the rejection.

**One finding was applied differently than its reviewer framed it, and one was not applied at all** — both are recorded above rather than buried: C3 takes the "fix it" branch rather than the "weaken the claim" branch, with the reason stated; and Sentinel's finding 10 (the compliance mapper's prose) is deferred to a post-implementation follow-up, because amending prose about a mechanism that does not yet exist would be a claim about unwritten code.

**Critic's note for the implementation card `t_8e3ee8a5`, carried forward verbatim in substance:** three of the findings change what the implementation must build, not just how the ADR reads — **C1** (the §6 test as written would pass against the pre-change code; implement the **restated** assertion 1, not the literal one), **M1** (`src/api/routes/identity-v2.js` must be in the change, or the registry is never constructed in production and the "verifier holds no shared secret" property is false in the shipped product while the unit test is green), and **C3** (if the implementation does not touch the attestation cache, §5.4/§10's "immediate" revocation is false for the `verifyAttestation` path).
