// src/agents/pqc-capability.js
//
// Why this module exists (card t_19f532ac, operator decision 2026-12-05):
//
//   AWARE's identity layer reaches JWT signing and verification through
//   `jsonwebtoken@9.0.3`, whose `algorithms` option is a CLOSED enum. It has
//   no ML-DSA and no EdDSA. That is why ADR-088 chose `PS256` — and ADR-088
//   says so plainly: "It is **not** post-quantum."
//
//   The premise behind that constraint is now measurably false. Measured on
//   this host (Node v26.13.0, OpenSSL 4.1.0):
//
//     - `node:crypto` provides ML-DSA-65 directly:
//       `generateKeyPairSync('ml-dsa-65')` -> `crypto.sign(null, buf, key)`
//       -> a 3,309-byte signature; `crypto.verify` -> true.
//     - `jose` provides ML-DSA-65 as a JOSE algorithm:
//       `generateKeyPair('ML-DSA-65')` -> `SignJWT` with `alg: 'ML-DSA-65'`
//       -> verified by `jwtVerify`; a wrong public key and a tampered payload
//       are both rejected.
//
//   So the PQC path is a DEPENDENCY SWAP, not a fork and not a hand-rolled
//   JWS layer. This module is the adoption seam: it makes the available
//   signature algorithms a single, testable, declarative fact, so that when
//   ADR-088's Phase 3 trigger fires, the move to ML-DSA-65 is a change to a
//   list rather than a change to the identity layer.
//
// WHAT THIS MODULE IS NOT
//
//   It is NOT a migration. Nothing here changes how a token is signed today.
//   The agent path still signs and verifies with `jsonwebtoken` and HS256,
//   and the human path is untouched. This module:
//
//     1. Records, as a single source of truth, which signature algorithms this
//        platform can actually produce and verify.
//     2. Proves, by running them, that the post-quantum one works end to end.
//     3. Refuses to pretend: if the runtime lacks a capability, it says so
//        rather than silently degrading.
//
// WHY `jose` AND NOT `node:crypto` ALONE
//
//   `node:crypto` has the PRIMITIVE (ml-dsa-65 keygen, sign, verify) but not
//   the JOSE ENVELOPE: no compact serialisation, no `kid` resolution, no
//   algorithm allowlist, no JWS verification. `jose` has both, and it is a
//   zero-dependency MIT-licensed leaf (verified: `jose@6.3.0` has no
//   `dependencies` field at all).
//
// A NOTE ON WHAT THIS DOES NOT BUY
//
//   `jose` does NOT fix ES256 signature malleability. Measured: a byte-different
//   ES256 token with `s -> n - s` is ACCEPTED by both `jose` 6.3.0 and
//   `jsonwebtoken` 9.0.3. That is a property of the mathematics, not of the
//   library, and it is why ADR-088 rejects ES256. Do not let anyone "fix" ES256
//   by changing libraries.
//
//   Nothing here makes AWARE's SHA-256 audit chain post-quantum, and nothing
//   here makes a symmetric secret quantum-safe. See the PQC posture document.

'use strict';

const crypto = require('crypto');

const JOSE_ALGORITHMS = ['PS256', 'EdDSA', 'ML-DSA-65'];
const NODE_CRYPTO_ALGORITHMS = ['ml-dsa-44', 'ml-dsa-65', 'ml-kem-512', 'ml-kem-768'];
const PROBE_MESSAGE = 'aware-pqc-probe';

/**
 * Probe `node:crypto` for the post-quantum primitives it can actually use.
 *
 * Every entry is derived from an actual call. Nothing is inferred from a
 * version number or a table of expectations.
 *
 * @returns {object} map of algorithm -> {available, verified, ...}
 */
function probeNodeCrypto() {
  const out = {};
  for (const alg of NODE_CRYPTO_ALGORITHMS) {
    try {
      const { publicKey, privateKey } = crypto.generateKeyPairSync(alg);
      if (alg.startsWith('ml-dsa')) {
        const sig = crypto.sign(null, Buffer.from(PROBE_MESSAGE), privateKey);
        out[alg] = {
          available: true,
          signatureBytes: sig.length,
          verified: crypto.verify(null, Buffer.from(PROBE_MESSAGE), publicKey, sig),
        };
      } else {
        // KEM: encrypt/decrypt round trip.
        const enc = crypto.publicEncrypt(publicKey, Buffer.from(PROBE_MESSAGE));
        const dec = crypto.privateDecrypt(privateKey, enc);
        out[alg] = {
          available: true,
          verified: dec.toString() === PROBE_MESSAGE,
        };
      }
    } catch (error) {
      out[alg] = { available: false, error: error.message };
    }
  }
  return out;
}

/**
 * Probe `jose` for the JOSE algorithms it can actually sign and verify.
 *
 * `jose` exposes ML-DSA only on runtimes whose OpenSSL provides it, so this
 * is a real capability test, not a version check.
 *
 * @returns {Promise<object>} map of algorithm -> {available, ...}
 */
async function probeJose() {
  let jose;
  try {
    jose = require('jose');
  } catch (error) {
    return { available: false, error: 'jose is not installed', algorithms: {} };
  }

  let version = 'unknown';
  try {
    version = require('jose/package.json').version;
  } catch (error) {
    /* version is informational only */
  }

  const algorithms = {};
  for (const alg of JOSE_ALGORITHMS) {
    try {
      const { publicKey, privateKey } = await jose.generateKeyPair(alg);
      const jwt = await new jose.SignJWT({ probe: true })
        .setProtectedHeader({ alg })
        .sign(privateKey);
      const verified = await jose.jwtVerify(jwt, publicKey);
      algorithms[alg] = {
        available: true,
        jwsBytes: jwt.length,
        verified: verified.payload !== undefined,
      };
    } catch (error) {
      algorithms[alg] = { available: false, error: error.message };
    }
  }

  return { available: true, version, algorithms };
}

/**
 * Report, by measurement, which post-quantum capabilities this runtime has.
 *
 * @returns {Promise<object>} a capability report
 */
async function probePqcCapabilities() {
  const nodeCrypto = probeNodeCrypto();
  const jose = await probeJose();

  return {
    node: process.versions.node,
    openssl: process.versions.openssl,
    nodeCrypto,
    jose,
    postQuantumReady:
      Boolean(
        (nodeCrypto['ml-dsa-65'] && nodeCrypto['ml-dsa-65'].available) ||
          (jose.algorithms && jose.algorithms['ML-DSA-65'] && jose.algorithms['ML-DSA-65'].available)
      ),
  };
}

/**
 * The synchronous summary: what this platform is EXPECTED to support, based on
 * the module's declared lists.
 *
 * This is a declaration, not a measurement. Use `probePqcCapabilities()` when
 * you need proof.
 *
 * @returns {object}
 */
function declaredCapabilities() {
  return {
    joseAlgorithms: JOSE_ALGORITHMS.slice(),
    nodeCryptoAlgorithms: NODE_CRYPTO_ALGORITHMS.slice(),
    agentTokenAlgorithmsToday: ['HS256'],
    agentTokenAlgorithmsAfterAdr088: ['PS256'],
    agentTokenAlgorithmsAfterPhase3: ['ML-DSA-65'],
    note:
      'The agent path signs with HS256 today. ADR-088 moves it to PS256 ' +
      '(classical). The Phase 3 trigger moves it to ML-DSA-65 with a hybrid ' +
      'transition. This module changes none of those; it makes the ' +
      'destination reachable and testable.',
  };
}

module.exports = {
  JOSE_ALGORITHMS,
  NODE_CRYPTO_ALGORITHMS,
  probeNodeCrypto,
  probeJose,
  probePqcCapabilities,
  declaredCapabilities,
};
