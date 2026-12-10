// src/agents/attestation-service.js
// Attestation Service — Agent Identity & Authentication Framework
// Phase 3.1: Cross-agent identity verification
// Verifies JWT tokens and establishes trust between agents

const crypto = require('crypto');
const { Agent, AgentState } = require('../api/models/Agent');
const { verifyAgentTokenSignature } = require('./agent-token-verifier');

// Attestation cache TTL: 15 minutes per ADR (internal)
const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;

/**
 * Attestation Service
 * Provides cross-agent identity verification:
 * - JWT signature verification
 * - Temporal validity checking (notBefore, expiresAt)
 * - Trust domain matching
 * - Revocation status checking
 * - Cached verification results for performance
 */
class AttestationService {
  constructor(config = {}) {
    this.config = {
      trustDomain: config.trustDomain || 'aware-prod',
      cacheTtlMs: config.cacheTtlMs || DEFAULT_CACHE_TTL_MS,
      requireTrustDomainMatch: config.requireTrustDomainMatch !== false,
      ...config
    };

    // The key the agent tokens are signed with.
    //
    // This is REQUIRED, and it is required to be a real key: without it we
    // cannot check a signature, and "cannot check" must never resolve to
    // "accept". The route (src/api/routes/identity-v2.js) passes the same
    // resolved secret the identity provider signs with, so the issuer and
    // this verifier always agree.
    this.secretKey = config.secretKey;

    // Optional verifier override. When supplied it is used INSTEAD of the
    // built-in signature check — this is the seam that lets the identity
    // provider's own verifier (and, after ADR-088, the per-agent public
    // key resolver) own the cryptographic decision. The override must
    // return { valid: true, payload } or { valid: false, error, message }.
    this.verifier = config.verifier || null;

    // Attestation cache: tokenHash -> { result, expiresAt }
    this.attestationCache = new Map();

    // Cleanup interval
    this.cleanupInterval = setInterval(() => this._cleanupExpiredCache(), 60 * 1000);
  }

  /**
   * Verify attestation for a presenting agent
   * @param {string} token - The presenting agent's JWT
   * @param {object} options - Verification options
   * @returns {object} Attestation result
   */
  async verifyAttestation(token, options = {}) {
    const targetTrustDomain = options.targetTrustDomain || this.config.trustDomain;
    
    // Check cache first
    const cached = this._getCachedResult(token);
    if (cached) {
      return cached;
    }
    
    // Perform verification
    const result = await this._verify(token, targetTrustDomain, options);
    
    // Cache the result
    await this._cacheResult(token, result);
    
    return result;
  }

  /**
   * Core verification logic
   * @private
   */
  async _verify(token, targetTrustDomain, options) {
    try {
      // 0. Verify the SIGNATURE. This must come FIRST and it must be a
      //    real cryptographic check.
      //
      //    Before this fix the service base64url-DECODED the payload and
      //    never checked the signature at all, so a token whose signature
      //    segment was the literal string
      //    "TOTALLY-BOGUS-SIGNATURE-NOT-AN-HMAC" was accepted with
      //    `verified: true`, and every attacker-controlled claim in the
      //    response came straight from the forgery.
      //
      //    The check is delegated to the shared verifier module so that the
      //    algorithm allowlist lives in exactly ONE place. When ADR-088
      //    changes the signing algorithm, this path follows automatically
      //    instead of needing a second change (card t_db96777e).
      const signature = this._verifySignature(token);
      if (!signature.valid) {
        return {
          verified: false,
          error: signature.error || 'INVALID_TOKEN_SIGNATURE',
          message: signature.message
        };
      }
      const claims = signature.payload;

      // 1. Verify temporal validity
      const now = new Date();
      if (claims.notBefore && now < new Date(claims.notBefore)) {
        return { verified: false, error: 'TOKEN_NOT_YET_VALID', notBefore: claims.notBefore };
      }
      if (claims.expiresAt && now > new Date(claims.expiresAt)) {
        return { verified: false, error: 'TOKEN_EXPIRED', expiresAt: claims.expiresAt };
      }
      
      // 2. Verify trustDomain match
      if (this.config.requireTrustDomainMatch && claims.trustDomain !== targetTrustDomain) {
        return {
          verified: false,
          error: 'TRUST_DOMAIN_MISMATCH',
          expected: targetTrustDomain,
          actual: claims.trustDomain
        };
      }
      
      // 3. Verify agent exists and is active
      const agent = Agent.findByAgentId(claims.agentId);
      if (!agent) {
        return { verified: false, error: 'AGENT_NOT_FOUND', agentId: claims.agentId };
      }
      if (agent.state !== AgentState.ACTIVE) {
        return { verified: false, error: 'AGENT_NOT_ACTIVE', state: agent.state };
      }
      
      // 4. Check revocation status
      if (agent.state === AgentState.REVOKED) {
        return { verified: false, error: 'AGENT_REVOKED', agentId: claims.agentId };
      }
      
      // 5. Verify session binding if provided
      if (options.requireSession && claims.sessionId) {
        // Session verification could be delegated to SessionManager
        if (options.sessionManager) {
          const session = options.sessionManager.getSession(claims.sessionId);
          if (!session) {
            return { verified: false, error: 'SESSION_NOT_FOUND', sessionId: claims.sessionId };
          }
          if (session.status !== 'active') {
            return { verified: false, error: 'SESSION_NOT_ACTIVE', sessionId: claims.sessionId };
          }
        }
      }
      
      // All checks passed
      return {
        verified: true,
        agentId: claims.agentId,
        agentType: claims.agentType,
        declaredTrustScore: claims.declaredTrustScore,
        clearance: claims.clearance,
        trustDomain: claims.trustDomain,
        capabilities: claims.capabilities,
        declaredBlastRadiusEstimate:
          claims.declaredBlastRadiusEstimate !== undefined
            ? claims.declaredBlastRadiusEstimate
            : claims.blastRadius,
        sessionId: claims.sessionId,
        executionContext: claims.executionContext
      };
      
    } catch (error) {
      return { verified: false, error: 'VERIFICATION_FAILED', message: error.message };
    }
  }

  /**
   * Verify a token's signature and return its claims.
   *
   * Two sources of truth are supported:
   *   1. an injected `verifier` (the identity provider's own verifier, or
   *      — after ADR-088 — the per-agent public-key resolver), and
   *   2. the shared `verifyAgentTokenSignature` helper, which owns the
   *      algorithm allowlist.
   *
   * Either way the answer is a real cryptographic decision. There is no
   * longer any path that DECODES a token and trusts the result.
   *
   * @private
   */
  _verifySignature(token) {
    if (this.verifier) {
      try {
        const result = this.verifier(token);
        if (!result || typeof result !== 'object') {
          return {
            valid: false,
            error: 'VERIFICATION_FAILED',
            message: 'the injected verifier returned no result'
          };
        }
        return result;
      } catch (error) {
        // A throwing verifier is a FAILED verification, never a pass.
        return {
          valid: false,
          error: 'VERIFICATION_FAILED',
          message: error.message
        };
      }
    }

    return verifyAgentTokenSignature(token, this.secretKey);
  }

  /**
   * Get cached attestation result
   * @private
   */
  _getCachedResult(token) {
    const hash = this._hashToken(token);
    const cached = this.attestationCache.get(hash);
    
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
    
    if (cached) {
      this.attestationCache.delete(hash);
    }
    
    return null;
  }

  /**
   * Cache attestation result
   * @private
   */
  async _cacheResult(token, result) {
    const hash = this._hashToken(token);
    this.attestationCache.set(hash, {
      result,
      expiresAt: Date.now() + this.config.cacheTtlMs
    });
  }

  /**
   * Hash token for cache key
   * @private
   */
  _hashToken(token) {
    // `crypto.update(undefined)` throws ERR_INVALID_ARG_TYPE, which used to
    // escape as an HTTP 500 on the batch route. A token that is not a
    // string is not verifiable, so it gets a stable cache key that simply
    // never matches a verified entry.
    const material = typeof token === 'string' ? token : String(token);
    return crypto.createHash('sha256').update(material).digest('hex');
  }

  /**
   * Cleanup expired cache entries
   * @private
   */
  _cleanupExpiredCache() {
    const now = Date.now();
    for (const [hash, cached] of this.attestationCache.entries()) {
      if (cached.expiresAt < now) {
        this.attestationCache.delete(hash);
      }
    }
  }

  /**
   * Invalidate cached attestation for a token
   * @param {string} token - The token to invalidate
   */
  invalidateCache(token) {
    const hash = this._hashToken(token);
    this.attestationCache.delete(hash);
  }

  /**
   * Invalidate all cached attestations for an agent
   * @param {string} agentId - The agent ID
   */
  invalidateAgent(agentId) {
    // In production, we'd want to track which tokens belong to which agent
    // For now, clear all (conservative approach)
    this.attestationCache.clear();
  }

  /**
   * Get attestation statistics
   * @returns {object} Cache statistics
   */
  getStats() {
    let valid = 0;
    let expired = 0;
    const now = Date.now();
    
    for (const cached of this.attestationCache.values()) {
      if (cached.expiresAt > now) {
        valid++;
      } else {
        expired++;
      }
    }
    
    return {
      totalCached: this.attestationCache.size,
      validCacheEntries: valid,
      expiredCacheEntries: expired,
      cacheTtlMs: this.config.cacheTtlMs
    };
  }

  /**
   * Verify multiple agents simultaneously.
   *
   * INPUT SHAPE. The route (src/api/routes/identity-v2.js) documents
   * `attestations` as an array of token STRINGS, and that is the shape
   * this accepts. Before this fix the service read `att.token` — so a
   * string array produced `att.token === undefined`, `_hashToken(undefined)`
   * threw `ERR_INVALID_ARG_TYPE`, and the route answered HTTP 500 for
   * every request that used its own documented input.
   *
   * The object form `{ token, targetTrustDomain }` is ALSO accepted, so a
   * caller that needs a per-token target trust domain can still use it.
   * Either way the per-token result is returned in the same order as the
   * input.
   *
   * @param {array} attestations - Array of token strings, or of
   *   { token, targetTrustDomain } objects
   * @returns {array} Array of attestation results, one per input
   */
  async verifyBatch(attestations) {
    const results = [];
    if (!Array.isArray(attestations)) {
      throw new TypeError('verifyBatch expects an array of attestations');
    }
    for (const att of attestations) {
      const token = typeof att === 'string' ? att : (att && att.token);
      const targetTrustDomain =
        (att && typeof att === 'object' && att.targetTrustDomain) || undefined;
      results.push(
        await this.verifyAttestation(token, { targetTrustDomain })
      );
    }
    return results;
  }

  /**
   * Destroy the attestation service
   */
  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
    this.attestationCache.clear();
  }
}

module.exports = AttestationService;
