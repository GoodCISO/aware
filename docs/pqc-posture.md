# AWARE — Post-Quantum Cryptographic Posture

**Status:** Public posture statement. Dated.
**Date:** 2026-12-16 (content re-verified against the tree named below; originally
published 2026-12-06).
**Baseline:** the published branch (`main`) as of 2026-12-16, carrying the three
changes this document describes: `5ecd35e9` (post-quantum capability adoption and
ADR-085), `e870dfd7` (attestation signature verification) and the
vulnerability-disclosure scope change, which is in `SECURITY.md` under
*Cryptographic Vulnerabilities (in scope)*. The baseline is named by content
rather than by a branch SHA on purpose: a SHA of `main` is stale the moment
anything else lands on it, and this document is re-verified against the tree it
describes — not against a commit that has since moved.
ADR-087 and ADR-088 are cited here but are **not yet on the default branch** — see §8.
**Measured on:** Node **v26.13.0**, npm **11.20.0**, OpenSSL **4.1.0**

---

## 1. Summary

AWARE is **not** post-quantum today. This document says what it uses, what is exposed, what is
being done, and by when — so that a reader can check each claim rather than take it on trust.

Two things changed recently and are the reason this document exists:

- **EO 14412** (signed 22 June 2026; 91 FR 38483; §4(b)(iii) requires PQC for digital signatures by **31 December 2031**) and **OMB Memorandum M-26-15**
  ("Execution of the Migration to Post-Quantum Cryptography", 24 June 2026) set the US federal
  government's post-quantum migration schedule. M-26-15 §4 makes it a question for **vendors**:
  agencies "should ensure that any requirements for products used by the agency in those categories
  include PQC integration".
- The UK **NCSC** has published timelines for migration to post-quantum cryptography (published
  20 March 2025): **2028** plan complete, **2031** early highest-priority migration, **2035**
  complete.

AWARE's position: **the primitives are in place, the migration path is decided and recorded, and
the capability is measurable on demand** — see §5.

## 2. Current cryptographic inventory

Every primitive below was read from the code at the commit named above.

| Component | Primitive | Location | Purpose |
|---|---|---|---|
| Audit and disclosure hash chain | **SHA-256** | `src/audit/decision-logger.js:111`; verification method published as `recompute-sha256-chain` at `src/disclosure/disclosure-record.js:417` | Tamper-evidence: each record's hash covers its canonical form plus the previous hash |
| Agent credential storage | **PBKDF2-SHA512**, 100,000 iterations, 32-byte random salt, pepper, constant-time compare | `src/api/models/Agent.js:12` (salt length), `:26` (salt generated), `:27,45` (the two PBKDF2 calls), `:52` (constant-time compare) | Store a verifier, not the secret |
| Human password storage | **PBKDF2-SHA512**, 100,000 iterations | `src/api/models/User.js:69` | As above |
| Agent identity token | **HS256** over a shared secret, `algorithms: ['HS256']` allowlist | `src/agents/agent-token-verifier.js:41,72` | Agent identity and attestation |
| Human session token | **HS256** | `src/api/middleware/auth.js:95` | Human sessions (a different subject; out of the agent migration's scope) |

**The pepper is `AWARE_CREDENTIAL_PEPPER`, with a derivation fallback from `SECRET_KEY`.** This is
the one key-management item that needs attention, and §4 explains why.

## 3. Quantum-threat assessment

| Property | Exposure | Reasoning |
|---|---|---|
| SHA-256 collision resistance | **The property to watch** | Grover weakens a 128-bit *preimage* bound, which is not the guarantee the chain relies on. The chain's guarantee is collision resistance (a distinct input must not share a digest). It is not broken today. It **would** be the first thing to re-derive if a quantum adversary appeared. |
| PBKDF2-HMAC-SHA512 | **Not meaningfully weakened** | The work factor is symmetric-key brute force. Grover lowers the effective security of a 256-bit key to ~128 bits, which is far above what the iteration count already requires an attacker to defeat. |
| HS256 agent tokens | **Not meaningfully weakened** | As above. Note the *classical* properties are what matter here today — and ADR-088 §3.3 exists precisely because a shared secret cannot give per-agent key separation. |
| **RSA-2048 / PS256** (the ADR-088 target) | **Exposed** | Shor's algorithm breaks RSA and ECDSA. This is the actual quantum risk in the identity layer, and it is why the migration target is **ML-DSA-65**, not PS256. |
| **ECDSA P-256 / ES256** | **Exposed** | As above — which is why ADR-088 rejects ES256, on the separate and independently measured ground that it accepts non-canonical high-S signatures. |

**Summary:** the parts of AWARE that are exposed to a cryptographically relevant quantum adversary
are the **asymmetric signature algorithms**, once ADR-088 lands them on RSA. The hashing and the
symmetric primitives are not the exposure. This is the opposite of the usual intuition, and it is
why the work is on the identity layer rather than on the audit chain.

## 4. What is being done, and by when

### The migration path (already decided — ADR-087 §4 and ADR-088; **neither is yet on the default branch**)

| Stage | Algorithm | Quantum-safe | Status |
|---|---|---|---|
| Today | **HS256** | No | Shipped |
| ADR-088 Phase 1 (`t_8e3ee8a5`) | **PS256** (RSA-2048, RSASSA-PSS) | **No** — deliberately the intermediate step, because the signing library could not reach better | **Not started** |
| ADR-087 Phase 3 trigger | **ML-DSA-65** (FIPS 204, final), **hybrid** transition | **Yes** | Trigger defined, not fired |

**The Phase 3 trigger fires on a requirement or a demonstrated threat, not on tooling** — because
the tooling condition has already been met (see §5), so a tooling trigger would fire immediately
and meanlessly. This wording was adopted in ADR-087 Amendment 1.

### The calendar AWARE is aligning to

| Date | Obligation | Source |
|---|---|---|
| **2028** | Define migration goals; build an initial plan | NCSC, *Timelines for migration to post-quantum cryptography* |
| **2030** | PQC for **key establishment** across high-value and high-impact systems | OMB M-26-15, Action One and Phase 3 |
| **2030** | Prioritised migration complete | NCSC / OMB M-26-15 Phase 3 |
| **2031** | PQC for **digital signatures** | EO 14412 §4(b)(iii) |
| **2031** | Early, highest-priority migration activities; a full roadmap | NCSC |
| **2035** | Complete migration of all systems, services and products | NCSC; OMB M-26-15 Phase 5 |

**AWARE's own plan is to be complete before 2031 for identity**, because the identity layer is a
single, well-understood module rather than a fleet of legacy systems.

### The hybrid transition

Per NIST's recommended transition posture, the Phase 3 move is **hybrid**: both the classical and
the post-quantum signature are present and valid, and a verifier that cannot verify both rejects
the token. This is what makes the change safe to roll out ahead of the classical break.

## 5. The capability is measurable, not asserted

`src/agents/pqc-capability.js` (added in `5ecd35e9`) makes the platform's post-quantum capability a
**measured fact**:

- `probeNodeCrypto()` — generates and **round-trips** ML-DSA-44, ML-DSA-65, ML-KEM-512 and
  ML-KEM-768. A capability that generates but does not round-trip is reported as **not** verified.
- `probeJose()` — signs and verifies a JWS under `PS256`, `EdDSA` and `ML-DSA-65`.
- `probePqcCapabilities()` — the combined report. `postQuantumReady` is **derived** from the probe,
  never asserted.

Measured on this host:

| Check | Result |
|---|---|
| `node:crypto` ML-DSA-65 | `generateKeyPairSync('ml-dsa-65')` → `crypto.sign(null, buf, key)` → **3,309-byte** signature; `crypto.verify` → `true` |
| `jose` ML-DSA-65 as a JOSE algorithm | `generateKeyPair('ML-DSA-65')` → `SignJWT` `alg: 'ML-DSA-65'` → verified by `jwtVerify`; compact JWS **4,487 bytes** |
| Wrong public key / tampered payload / mutated signature | **all rejected** |
| `jose` footprint | MIT, **221 KB unpacked** (226,024 bytes, 80 files; **416 KB on disk**), **zero transitive dependencies** (`jose@6.3.0` has no `dependencies` field) |

**`jsonwebtoken@9.0.3` has a closed algorithm enum with no ML-DSA and no EdDSA.** That was the
constraint that made ADR-088 choose `PS256`, and it is why AWARE now depends on `jose` alongside
it. `jsonwebtoken` remains the signing library for the current, classical algorithms.

### A correction worth stating plainly

`jose` does **not** fix ES256 signature malleability. A byte-different ES256 token with `s → n − s`
is **accepted** by both `jose` 6.3.0 and `jsonwebtoken` 9.0.3. That is a property of the
mathematics, not of the library. ADR-088's rejection of ES256 stands, and no dependency change
"fixes" it.

## 6. What AWARE does not do, and does not claim

Stated plainly, because a posture document that only lists strengths is not useful:

- **No HSM, no non-exportable keys, no hardware-bound keys.** The private-key custody model is
  software, encrypted at rest under a key-encryption key.
- **The identity design buys "a verifier-only holder cannot mint", not "the platform cannot
  mint".** Issuer and verifier share an address space; a compromised process can still sign.
  ADR-088 §2.4 and §9.7 record this, and the README wording may not overstate it.
- **The audit chain is SHA-256 and is not digest-agile today.** The disclosure record publishes
  `recompute-sha256-chain` as its verification method, so a recipient recomputes with SHA-256.
  Making the chain digest-agile is **open work** and is not claimed as done.
- **The pepper fallback derives from `SECRET_KEY`, which is also the signing secret** for human and
  agent identity tokens. That is a **key-separation** issue, not a hashing issue. ADR-088's custody
  boundary addresses it; AWARE does not claim it is resolved today.
- **AWARE is not post-quantum today, and this document does not say it is.**
- A **framework mapping is not a certification.** AWARE publishes mappings; the product site says so.

## 7. Reporting a cryptographic weakness

AWARE's security policy (`SECURITY.md`) now names cryptographic vulnerabilities as **in scope** for
reporting, specifically because a post-quantum migration is most likely to expose this class:

1. Weak or non-approved primitives.
2. Absence of encryption where confidentiality is claimed.
3. Hash collisions — in the audit chain, the disclosure chain, credential hashing, or any
   content-addressed structure.
4. Signature forgery or verification bypass — including any path that accepts a token **without
   verifying it**.
5. Non-canonical or malleable signature acceptance.
6. Key separation failures.
7. Verification that trusts an assertion rather than recomputing it.
8. Downgrade paths.

Reports in this class are welcome even where they are not yet exploitable. See `SECURITY.md` for
the reporting route and the SLA.

## 8. What a reader should check

This document is checkable. The claims and where to check them:

| Claim | Where |
|---|---|
| The primitives in use | `src/audit/decision-logger.js`, `src/disclosure/disclosure-record.js`, `src/api/models/Agent.js`, `src/api/models/User.js`, `src/agents/agent-token-verifier.js`, `src/api/middleware/auth.js` |
| The migration path | `docs/adr/ADR-085` (the `jose` adoption and this capability), and ADR-087 / ADR-088 with their amendments — **note: ADR-087 and ADR-088 are not yet on the default branch**; they live on `feat/adr-088-per-agent-asymmetric-identity` and the two amendment branches (`feat/adr-088-amendments-t_9024512a`, `feat/adr-088-amendments-t_25d47f12`). ADR-088's amendment card is **blocked** awaiting a reviewer. |
| That the capability is real | `src/agents/pqc-capability.js` and its test — run the probe |
| That the attestation path verifies signatures | `src/agents/attestation-service.js`, `src/agents/agent-token-verifier.js` |
| The deadlines | EO 14412 (91 FR 38483); OMB M-26-15; NCSC's PQC migration timelines |

---

*Prepared by Cipher (political profile) for Good CISO. Every primitive, path, line number and
measurement above was read from, or run against, the code at the commits named in the header.*
