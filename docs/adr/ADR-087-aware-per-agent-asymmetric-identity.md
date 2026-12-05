# ADR-087 — Per-agent asymmetric identity: the T1 crypto identity must not rest on a system-wide shared secret

**Status:** Proposed (2026-12-04); **§4 amended 2026-12-05** (ADR-088 §13.2, card `t_9024512a`) — the operative trigger is now §4.1
**Author:** Forge (Coder)
**Reviewers:** required — Archimedes (architect), Critic (reviewer), Sentinel (auditor)
**Supersedes:** nothing
**Related:** ADR-081 (editions and extension contract — §5 already scopes HS256 in the core and Ed25519 in the hosted tier), ADR-065 (IETF decoupled agent authorization), ADR-082 (governance-quantity provenance), `src/agents/identity-provider-v2.js`, `src/agents/identity-provider.js`, `src/api/middleware/auth.js`
**Context:** kanban `t_37e0df01` (README claim correction, Phase 0), `README.md` T1 tier bullet

---

## 1. Context

AWARE's T1 constraint tier is marketed in the public README as *"Every agent gets a non-human identity it can't fake."* The shipped code does not support that claim.

Every identity token AWARE issues is a JWT signed with `HS256` over a **single system-wide shared secret**:

| Site | Action | File |
| --- | --- | --- |
| Sign | `jwt.sign(payload, this.secretKey, { algorithm: 'HS256', keyid: String(agent.id) })` | `src/agents/identity-provider-v2.js:179-181` |
| Verify | `jwt.verify(token, this.secretKey, { algorithms: ['HS256'] })` | `src/agents/identity-provider-v2.js:211` |
| Sign | `jwt.sign(payload, this.secretKey, { algorithm: 'HS256', keyid: agent.id })` | `src/agents/identity-provider.js:89-90` |
| Verify | `jwt.verify(token, this.secretKey, { algorithms: ['HS256'] })` | `src/agents/identity-provider.js:111` |
| Verify (API) | `jwt.verify(token, SECRET_KEY, cb)` | `src/api/middleware/auth.js:41` |

`HS256` is a **symmetric MAC**. The signing key and the verification key are the same value. Three consequences follow, and all three are properties of the algorithm rather than of a particular deployment:

1. **Every verifier can also mint.** Any component that can verify an agent token holds the key that produces one. There is no separation between "can check this identity" and "can assert this identity".
2. **A leaked `secretKey` impersonates every agent**, not one. The blast radius of the leak is the whole agent population.
3. **The `keyid` claim is a label, not a key.** It carries `String(agent.id)`, the agent's row id. It names which agent the token is *about*; it is not backed by per-agent key material, and it does not narrow the forging surface at all.

A search of `src/` (excluding the vendored `src/ui/node_modules` bundle) for `generateKeyPair`, `createPublicKey`, `createPrivateKey`, `publicKey` and `*.pem` returns **zero** hits. AWARE has no asymmetric key material and no code path that could hold any.

This ADR does **not** change any code. It proposes the Phase 1 design and writes down the trigger conditions now, while the constraint is still cheap to record. The Phase 0 README correction is tracked separately under `t_37e0df01`.

### 1.1 A prior per-agent asymmetric implementation exists, and is not wired

This must be stated plainly, because it changes what Phase 1 costs and it is easy to mistake for the shipped implementation.

`backend/src/constraints/t0/crypto-id.ts` implements exactly the design this ADR proposes: `CryptoIdConstraint` calls `generateKeyPairSync('rsa', { modulusLength: 2048 })` per agent, keeps an `agentId → keypair` map, signs action payloads with `createSign('RSA-SHA256')` against the agent's **private** key, and verifies against the agent's **public** key. A verifier holding only the public key cannot mint.

It is **not** part of the product, on three independent measures:

1. **Not wired.** Nothing in `src/` imports `backend/src/constraints`. The constraint engine that actually enforces the tiers is `src/policies/engine.js` (per-tool-call evaluation, `ALLOW`/`DENY`/`AUDIT`/`NO_POLICY`, `DEFAULT_DECISION = DENY`), wired into the running server at `/api/policies` and `/api/policies/hot`. `backend/src/constraints/engine.ts` has zero callers.
2. **Not shipped.** The `files` whitelist in `package.json` does not include `backend/`, so it is not in the npm tarball. The `Dockerfile` runtime stage copies only `/app/src` and `/app/scripts` — `backend/` is never in the image.
3. **Not the tier model.** `backend/` calls the cryptographic identity constraint **`T0-3`** and the file's own header says *"T0-3: Cryptographic identity"*, with `readonly tier: 'T0'`. The README's tier ladder places Crypto Identity at **T1**, and `backend/src/constraints/engine.ts` says *"T0 violations are hard blocks. T1-T4 are configurable"* — a different scheme from the one the README documents.

The `docker-compose.yml` service named `aware-backend` is misleadingly named: it runs `npm start` from the repo root `Dockerfile`, i.e. `src/api/index.js`, not `backend/`. The `aware-backend` container referenced in `src/ui/nginx.conf` and `src/compliance/mcp-top10-classifier.js` comments is that same root service — the comments call it "the v1 mock backend" and record that it *could not start*.

**Consequence for Phase 1:** the design is not starting from zero, but it is starting from zero *in the product*. `backend/src/constraints/t0/crypto-id.ts` is a reference for the shape (per-agent keypair, private key held by the agent, public key published) and a possible source for the key-management code — but it must be **reconciled with the shipped tier model and moved into `src/`**, not merely switched on. Its RSA-2048/`RSA-SHA256` choice also has to be revisited against the library constraint in §2.1 (it is fine — `jsonwebtoken` can verify `RS256` — but it is 2048-bit classical RSA, and `PS256` is available and preferable for a new signature scheme).

### 1.2 What this is NOT

Two adjacent facts were checked and are **not** the defect. Recording them here so a future reader does not "fix" them by mistake:

- The attestation cache key is a **SHA-256 content hash** (`src/agents/attestation-service.js:196`) — unkeyed, used for lookup, not a signature.
- The 23 SHA-256 call sites across `src/` are **content addressing and cache keys**. They are not signatures. Replacing them with SHA-3/SHAKE would break every stored digest and every pinned hash and would buy nothing. **Do not restate them as a weakness.**

## 2. The decision this ADR proposes

**Per-agent asymmetric keys.** Each agent is issued its own keypair. The private key never leaves the agent's custody boundary; the public key is published and is what verifiers check.

The properties this buys, and the reason they are worth the cost:

- **A verifier cannot mint.** It holds a public key, which cannot sign.
- **A leaked private key compromises one agent**, not all of them. The blast radius is per-agent by construction.
- **`keyid` becomes load-bearing.** It resolves to a published public key, so the claim stops being a label.

### 2.1 Algorithm choice — and the constraint that actually binds

The library, not the threat model, is the binding constraint. `jsonwebtoken@9.0.3` validates the algorithm against a **closed enum**:

```
node_modules/jsonwebtoken/sign.js:14
const SUPPORTED_ALGS = ['RS256','RS384','RS512','ES256','ES384','ES512','HS256','HS384','HS512','none'];
```

and `verify.js:10-19` maintains a parallel, equally closed set (`PUB_KEY_ALGS`, `EC_KEY_ALGS`, `RSA_KEY_ALGS`, `HS_ALGS`, plus `PS256/384/512` spliced in when `lib/psSupported` is true — which it is on this host). Consequences:

- **`EdDSA` is not in the enum.** `jsonwebtoken` cannot sign or verify Ed25519 at all. A signing call with `algorithm: 'EdDSA'` fails with `"algorithm" must be a valid string enum value` — **measured on this host**, not inferred. The underlying `jwa` copy under `node_modules/jws/node_modules/jwa` also does not implement `EdDSA`. ADR-081 §5 assumes Ed25519 is available to the hosted tier; **it is not available through this library**, and ADR-081 §5 needs a separate correction or a different implementation (raw `node:crypto` signing with a custom JWS layer, or a different JWT library).
- **`PS256` is available** and is RSA-PSS — still classical, and it is a signature over a hash, not a hash itself. It does not make anything post-quantum.
- **There is no ML-DSA path in `jsonwebtoken`.** No algorithm name for a Dilithium-family signature exists in the enum, so it cannot be selected.

### 2.2 The Node primitive status — corrected

An earlier draft of this ADR recorded that Node 26.13.0 has no ML-DSA and no ML-KEM, treating that as a second blocker on top of the library enum. **That was wrong, and it is corrected here.** Measured on this host (`node -v` → `v26.13.0`, `process.versions.openssl` → `4.1.0`):

```
crypto.generateKeyPairSync('ml-dsa-44')  → OK, asymmetricKeyType 'ml-dsa-44'
crypto.generateKeyPairSync('ml-dsa-65')  → OK
crypto.generateKeyPairSync('ml-kem-512')  → OK
crypto.generateKeyPairSync('ml-kem-768')  → OK
crypto.sign(null, Buffer.from('msg'), privateKey)  → 2420-byte signature
crypto.verify(null, Buffer.from('msg'), publicKey, sig)   → true
crypto.verify(null, Buffer.from('msg2'), publicKey, sig)  → false
```

So **Node 26.13.0 on OpenSSL 4.1.0 does have working ML-DSA key generation, signing and verification.** SHA-3/SHAKE are also present, as previously recorded. Two caveats hold and both are narrower than "absent":

- The ML-DSA signature API takes **`null` as the digest argument** (a pure signature scheme has no separate hash step), so it does not fit the `alg`-names-a-digest JWS model that `jsonwebtoken` implements.
- `crypto.getCurves()` returns **no** ML/Dilithium/Kyber curve names — ML-DSA/ML-KEM are not curve-based, so this is expected rather than a gap.

**The corrected statement of the constraint:** the post-quantum path is blocked in **`jsonwebtoken`**, not in Node. Node has the primitives. The library does not expose them, and adding a Dilithium-family `alg` to a closed enum requires either a fork or a different JWT implementation.

## 3. Consequences

### 3.1 Accepted costs

- **Key distribution and lifecycle become a first-class concern.** Per-agent keys need issuance, storage, rotation, revocation and re-issue. The shared secret needed none of these. This is the real cost of the change, and it is larger than the signing change itself.
- **Private-key custody becomes an operator decision.** Where does an agent's private key live? `src/api/middleware/auth.js` and both identity providers currently read one `SECRET_KEY`/`config.secretKey` from the environment. That pattern does not survive per-agent keys.
- **Token format changes.** An asymmetric-signed JWT is still a JWT, but the `alg` header changes and `keyid` must resolve to a public key through a real lookup rather than a row id.
- **Two implementations exist today** (`identity-provider.js` and `identity-provider-v2.js`) and both sign. A change must land in both, or one must be retired first. That is a scope question for the Phase 1 card, not for this ADR.

### 3.2 Accepted benefits

- The T1 claim becomes true, and can be stated in the README without a caveat.
- A leaked key compromises one agent instead of the population.
- The hosted tier's key-custody story (ADR-081) stops being the only place where the property exists.

### 3.3 Migration posture

The transition must be additive, not a flag day: a verifier that must accept both an old `HS256` token and a new asymmetric token is a verifier that can still be used to mint. The Phase 1 design must therefore decide, explicitly, **whether the shared secret continues to be accepted at all** — and if it is, the "a verifier cannot mint" property is not achieved and the README must not claim it. A per-agent key registry with a shared-secret fallback that is disabled by default, or a hard cutover with a token-expiry drain window, are the two shapes that avoid this trap.

## 4. Trigger conditions for the post-quantum path

Recorded now, while cheap, because the trigger is a **design decision**, not a code change.

> **Amendment (2026-12-05, ADR-088 §13.2; card `t_9024512a`).** The trigger below is **rewritten**, because its *premise* — that the PQC path is blocked on tooling — is no longer true, and a trigger conditioned on tooling availability would now fire immediately and meanlessly. The original text is kept below for the record; the amendment note that follows it is operative. See ADR-088 §13.2 for the measurements.

**The trigger:** a requirement, contract, or regulation states that agent identity tokens must be non-forgeable against a quantum adversary — i.e. a "harvest now, decrypt/mforge later" adversary is in scope, and the adversary's capability is assumed.

**Why it is a design decision:** the decision to move to a post-quantum signature is a decision to fork or replace `jsonwebtoken`, or to hand-roll a JWS layer over `node:crypto`. That choice determines the token format, the `alg` registry, the key storage format and the verifier's key-resolution interface. Making it at the moment the requirement lands means doing it under time pressure, with a token format already frozen and published.

**What is available when the trigger fires:**

- `node:crypto` on Node 26.13.0 / OpenSSL 4.1.0 provides ML-DSA key generation, signing and verification. **Measured — see §2.2.** The primitives are not the blocker.
- `jsonwebtoken@9.0.3` provides no ML-DSA path, and its `SUPPORTED_ALGS` enum is closed. **Measured — see §2.1.**

**Therefore, at trigger time the decision is:** fork `jsonwebtoken`, replace it, or bypass it with a JWS layer over `node:crypto` primitives. That decision is cheap to make now and expensive to make later.

### 4.1 The operative trigger (amended 2026-12-05)

**Trigger.** AWARE shall migrate agent identity signing to a post-quantum signature when **either**:

- **(a) a requirement, contract, or regulation** states that agent identity tokens must be non-forgeable against a quantum adversary (a "harvest now, forge later" adversary is in scope and its capability is assumed); **or**
- **(b) a cryptographically relevant quantum adversary is demonstrated** against RSA-2048 or ECDSA P-256 — i.e. an attacker with a cryptographically relevant quantum computer breaks RSA-2048 or ECDSA P-256 key recovery or signature forgery at a cost-feasible margin.

**On either trigger**, the migration is to **ML-DSA-65** (FIPS 204, final), delivered as a **hybrid** during the transition: both the classical signature and the ML-DSA signature must be present and valid, and a verifier that cannot verify both rejects the token. Hybrid is the NIST-recommended transition posture and degrades safely — a flaw in either scheme alone does not yield forgery.

**Availability note — the primitives are not the blocker, and neither is the library.** Measured on this host (Node v26.13.0 / OpenSSL 4.1.0, `jose@6.2.19`):

- `node:crypto` provides ML-DSA-44/65/87 and ML-KEM-512/768 (measured: `generateKeyPairSync('ml-dsa-65')` OK; `crypto.sign(null, msg, priv)` → 3309-byte signature; verify true; signature mutations rejected).
- `jose@6.2.19` exposes **ML-DSA-44/65/87 as JWS algorithms** and works end-to-end (measured: sign → verify → wrong-key rejected → tampered payload rejected). It also supports `PS256` and `EdDSA`, and `require('jose')` works from CommonJS on Node 26.13.0.

**The migration path is therefore a dependency swap, not a fork and not a hand-rolled JWS layer.** The earlier framing — "fork `jsonwebtoken` / replace it / hand-roll a JWS layer" — is no longer the honest option list. The honest list is: **stay on `jsonwebtoken` + `PS256` until the trigger fires, then swap the token layer to `jose` + ML-DSA-65** — with the migration shape (token format, `kid` resolution, key storage) already designed to be algorithm-agnostic, so the swap is not a rewrite. (`jose` is not yet a dependency of the AWARE repo; verified `npm ls jose` → empty. This ADR does not add it.)

**Caveat to carry into the migration:** `jose` also **accepts** a high-S (malleable) `ES256` signature — reproduced independently for this amendment, and the same flip is accepted by `jsonwebtoken`. Switching libraries does not change ADR-088's `ES256` rejection.

**Precondition (unchanged, and load-bearing).** The token format, the `alg` registry, the key storage format and the verifier's key-resolution interface must not be frozen in a way that forecloses the migration. Concretely: `keyid` must resolve through an explicit **algorithm-agnostic** resolution step, and the custody model must be algorithm-agnostic (an ML-DSA private key has a different encoding and ciphertext size, but the same custody requirement). ADR-088's Phase 1 design satisfies this, and the ADR-088 amendment of 2026-12-05 strengthens it rather than narrowing it (KEK-versioned key storage, §5.2.2).

## 5. Phase 1 (proposed, not implemented here)

The Phase 1 card should, at minimum:

1. Choose the signing algorithm **within `jsonwebtoken`'s supported set** (`RS256`/`PS256`/`ES256`), or explicitly accept a fork/library change if `EdDSA` is required.
2. Introduce a per-agent key registry: issuance, storage, rotation, revocation, public-key publication, and `keyid` → public key resolution.
3. Decide the migration shape (§3.3) — in particular whether the shared secret is still accepted.
4. Land the change in **both** identity providers, or retire one first.
5. Decide what happens to `backend/src/constraints/t0/crypto-id.ts` (§1.1): reconcile it into `src/` under the shipped T1 model, or retire it explicitly. Leaving an unwired asymmetric implementation next to a shared-secret one is how the next reader reaches the wrong conclusion.
6. Only then restore the strong README wording, and add a test that fails if a verifier-only holder of the key material can mint a token.

## 6. Status of the current README

The published README does **not** claim what the code does not support. Under `t_37e0df01` the T1 tier bullet and the headline bullet were corrected to state positively what the code does — an `HS256`-signed token over a per-agent payload, verified against the system signing key — together with a note that `HS256` is symmetric, that `keyid` is a label rather than a per-agent key, and that per-agent asymmetric keys are the intended design and are not yet implemented. This ADR is the design record for that intent.
