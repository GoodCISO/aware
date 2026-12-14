// src/agents/agent-token-verifier.js
// The ONE place where an agent token's signature is decided.
//
// Why this module exists (card t_db96777e):
//
//   src/agents/attestation-service.js used to base64url-DECODE the JWT
//   payload and never check the signature at all. A token whose signature
//   segment was the literal string "TOTALLY-BOGUS-SIGNATURE-NOT-AN-HMAC"
//   was accepted with `verified: true` and every attacker-controlled claim
//   in the response (agentType, clearance, declaredTrustScore,
//   capabilities) came straight from the forgery.
//
// The fix could have been a one-line `jwt.verify` inside the attestation
// service — but then the algorithm allowlist would live in two modules,
// and ADR-088 (per-agent asymmetric identity) would have to change both.
// Instead the check lives here and BOTH the identity provider and the
// attestation service call it. When ADR-088 lands, this file changes once
// and every verification path follows.
//
// Expiry is deliberately NOT enforced here (`ignoreExpiration: true`).
// The attestation service runs its own temporal checks against the
// `expiresAt` / `notBefore` claims and must be able to distinguish
// "expired" from "forged" — jsonwebtoken's own `exp` check would collapse
// both into one error and hide the forgery.

'use strict';

const jwt = require('jsonwebtoken');

// The algorithm allowlist for the AGENT token path.
//
// Deliberately narrow: a symmetric secret must never be usable to mint a
// token that a verifier will accept under a different algorithm
// (algorithm confusion). ADR-088 §4.3 requires this path to accept
// `PS256` only once per-agent asymmetric signing lands; that change
// happens HERE.
//
// Note this is the AGENT path only. The human user path
// (src/api/middleware/auth.js) signs and verifies with the same system
// secret but a different subject and is out of ADR-088's scope.
const AGENT_TOKEN_ALGORITHMS = ['HS256'];

/**
 * Verify the signature of an agent token.
 *
 * @param {string} token - The JWT to verify
 * @param {string} secretKey - The signing key (HMAC secret, or a public key
 *   once ADR-088 lands)
 * @returns {object} { valid: true, payload } on success, otherwise
 *   { valid: false, error, message }
 */
function verifyAgentTokenSignature(token, secretKey) {
  if (typeof token !== 'string' || token.length === 0) {
    return {
      valid: false,
      error: 'INVALID_TOKEN_FORMAT',
      message: 'token must be a non-empty string',
    };
  }
  if (typeof secretKey !== 'string' || secretKey.length === 0) {
    // Fail closed: with no key we cannot decide anything, and "cannot
    // decide" must never mean "accept".
    return {
      valid: false,
      error: 'NO_SIGNING_KEY',
      message: 'no signing key is available to verify the token against',
    };
  }

  try {
    const payload = jwt.verify(token, secretKey, {
      algorithms: AGENT_TOKEN_ALGORITHMS,
      ignoreExpiration: true,
    });
    return { valid: true, payload };
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      // "invalid signature", "jwt malformed", "invalid algorithm",
      // "jwt signature is required" — all mean the token did not come
      // from this issuer.
      return {
        valid: false,
        error: 'INVALID_TOKEN_SIGNATURE',
        message: error.message,
      };
    }
    if (error.name === 'NotBeforeError') {
      return { valid: false, error: 'TOKEN_NOT_YET_VALID', message: error.message };
    }
    if (error.name === 'TokenExpiredError') {
      return { valid: false, error: 'TOKEN_EXPIRED', message: error.message };
    }
    return { valid: false, error: 'VERIFICATION_FAILED', message: error.message };
  }
}

module.exports = {
  AGENT_TOKEN_ALGORITHMS,
  verifyAgentTokenSignature,
};
