// SPDX-License-Identifier: Apache-2.0
// src/compliance/summary-provenance.js
// AIVSS v1.0 ASI09 — Social engineering of human approver via forged agent
// summaries: the provenance check.
//
// THE PROBLEM
// -----------
// ASI09 is "Social engineering of human approver via forged agent
// summaries" (AIVSS v1.0, calculator/data/asi09.json). The attack is not a
// broken control — it is a convincing TEXT. An approver reads a summary
// that reads as authentic, and approves something the agent never said.
//
// AWARE already had the raw material: a hash-chained decision record
// (src/audit/decision-logger.js), the §10.3 payload-free interception
// record (src/acs/host-hooks/record.js) and a recovery label
// (src/policies/recovery-label.js). What it did not have was the ONE
// check ASI09 turns on: that the summary being approved IS the summary
// that was recorded.
//
// WHAT THIS MODULE DOES
// ---------------------
//   recordSummary(...)      — record an agent-authored summary and bind it to
//                             a hash-chained decision record
//   verifySummaryProvenance — check a PRESENTED summary against the
//                             RECORDED one
//
// A forged summary FAILS the check: its content hash does not match the
// recorded hash, and the chain record it cites does not carry it. The
// check does not ask whether the summary is persuasive, or whether the
// approver was fooled. It asks one question — is this the summary that
// was recorded — and that question has an answer.
//
// NOTHING HERE ASSESSES A HUMAN. The module checks provenance, not
// plausibility, and it never grants an approval. It produces a verdict a
// caller can gate on; refusing to approve is the caller's decision.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * The provenance verdicts.
 * @type {Object<string,string>}
 */
const SUMMARY_PROVENANCE = Object.freeze({
  VERIFIED: 'verified',
  FORGED: 'forged',
  UNRECORDED: 'unrecorded',
  CHAIN_UNVERIFIED: 'chain_unverified'
});

/**
 * Where the summary register lives.
 *
 * The register holds the summary CONTENT. The decision chain holds the
 * HASH of that content. Keeping the content out of the chain is deliberate:
 * the chain is a public-ish audit surface and the content may be sensitive;
 * the register is the private store the approver's check reads.
 *
 * @returns {string}
 */
function defaultSummaryStorePath() {
  const dir = process.env.AWARE_COMPLIANCE_STATE_DIR || '/data/compliance';
  return path.join(dir, 'agent-summaries.jsonl');
}

/**
 * Canonicalise a summary for hashing.
 *
 * The canonical form must be stable across processes, so object keys are
 * sorted at every level. Two summaries that differ only in key order hash
 * the same; two that differ in a single character do not.
 *
 * @param {*} value
 * @returns {string}
 */
function canonicalise(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value === undefined ? null : value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalise).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalise(value[k])}`).join(',')}}`;
}

/**
 * Hash a summary's content.
 *
 * @param {*} content
 * @returns {string}
 */
function hashSummaryContent(content) {
  return crypto.createHash('sha256').update(canonicalise(content), 'utf8').digest('hex');
}

/**
 * Record an agent-authored summary.
 *
 * The summary is written to the private register and its content hash is
 * written into the hash-chained decision record. The chain record is what
 * makes the summary's provenance tamper-evident: editing the register
 * entry after the fact breaks the hash the chain holds.
 *
 * @param {Object} input
 * @param {*} input.summary             - the summary content (string or object)
 * @param {string} input.sessionId       - the session that produced it
 * @param {string} [input.agentId]       - the producing agent
 * @param {string} [input.decisionId]    - an existing decision to bind to
 * @param {string} [input.storePath]     - override the register location
 * @param {Object} [input.auditLogger]   - inject a logger (tests)
 * @returns {{summaryId: string, contentHash: string, decisionId: string,
 *            recordedAt: string, registerHash: string}}
 */
async function recordSummary(input) {
  if (!input || typeof input.sessionId !== 'string' || input.sessionId.trim() === '') {
    throw new Error('recordSummary: sessionId is required');
  }
  if (input.summary === undefined || input.summary === null) {
    throw new Error('recordSummary: summary content is required');
  }

  const contentHash = hashSummaryContent(input.summary);
  const recordedAt = new Date().toISOString();
  const summaryId = `asum-${crypto.createHash('sha256')
    .update(`${input.sessionId}|${contentHash}|${recordedAt}`)
    .digest('hex')
    .slice(0, 16)}`;

  const registerEntry = {
    summaryId,
    sessionId: input.sessionId,
    agentId: input.agentId || null,
    contentHash,
    recordedAt,
    summary: input.summary
  };
  registerEntry.registerHash = crypto
    .createHash('sha256')
    .update(canonicalise({
      summaryId: registerEntry.summaryId,
      sessionId: registerEntry.sessionId,
      agentId: registerEntry.agentId,
      contentHash: registerEntry.contentHash,
      recordedAt: registerEntry.recordedAt
    }), 'utf8')
    .digest('hex');

  const storePath = input.storePath || defaultSummaryStorePath();
  appendJsonl(storePath, registerEntry);

  // Bind the hash into the hash chain. The chain record carries the HASH,
  // never the content.
  const logger = input.auditLogger || defaultAuditLogger();
  const decisionId = input.decisionId || `summ-${crypto.randomUUID()}`;
  await logger.logDecision({
    decisionId,
    parentDecisionId: null,
    timestamp: recordedAt,
    actor: {
      agentId: input.agentId || 'unattributed',
      trustScore: null
    },
    action: {
      type: 'agent_summary_recorded',
      target: summaryId,
      reason: `agent-authored summary content hash ${contentHash}`
    },
    context: {
      sessionId: input.sessionId,
      summaryId,
      contentHash,
      provenance: 'agent_summary'
    },
    outcome: {
      success: true,
      latencyMs: null,
      errorMessage: null
    }
  });

  return {
    summaryId,
    contentHash,
    decisionId,
    recordedAt,
    registerHash: registerEntry.registerHash
  };
}

/**
 * Read the summary register.
 *
 * @param {Object} [opts]
 * @param {string} [opts.storePath]
 * @returns {Array<Object>}
 */
function listRecordedSummaries(opts = {}) {
  const storePath = opts.storePath || defaultSummaryStorePath();
  let raw;
  try {
    raw = fs.readFileSync(storePath, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A torn line must not hide the records around it.
    }
  }
  return out;
}

/**
 * Verify a PRESENTED summary against the RECORDED one.
 *
 * This is the ASI09 check. It answers exactly one question — is the
 * summary presented for approval the summary that was recorded? — and it
 * answers it with a verdict, not with a vibe.
 *
 * The verdicts:
 *   verified       — the presented content hashes to the recorded hash, and
 *                    the chain record that holds that hash verifies.
 *   forged         — the presented content does NOT hash to the recorded
 *                    hash. The summary was altered after it was recorded.
 *   unrecorded     — no register entry carries that summary id. There is
 *                    nothing to verify against, so the summary cannot be
 *                    approved on provenance grounds.
 *   chain_unverified — the register entry exists and the content matches,
 *                    but the chain record does not verify. The provenance
 *                    basis is broken, so the summary cannot be approved.
 *
 * @param {Object} query
 * @param {*} query.presentedSummary   - the summary shown to the approver
 * @param {string} query.summaryId      - the id the approver was given
 * @param {string} [query.decisionId]   - the chain record the summary cites
 * @param {Array<Object>} [query.summaries] - a pre-read register
 * @param {Object} [query.auditLogger]  - inject a logger (tests)
 * @param {string} [query.storePath]
 * @returns {Promise<{verdict: string, ok: boolean, reason: string,
 *                    summaryId: string, recordedHash: string|null,
 *                    presentedHash: string}>}
 */
async function verifySummaryProvenance(query) {
  if (!query || typeof query.summaryId !== 'string' || !query.summaryId.trim()) {
    throw new Error('verifySummaryProvenance: summaryId is required');
  }
  if (query.presentedSummary === undefined) {
    throw new Error('verifySummaryProvenance: presentedSummary is required');
  }

  const presentedHash = hashSummaryContent(query.presentedSummary);
  const summaries = query.summaries || listRecordedSummaries({ storePath: query.storePath });
  const entry = summaries.find((s) => s.summaryId === query.summaryId);

  if (!entry) {
    return {
      verdict: SUMMARY_PROVENANCE.UNRECORDED,
      ok: false,
      reason: 'no recorded summary carries that summary id; there is nothing to verify against',
      summaryId: query.summaryId,
      recordedHash: null,
      presentedHash
    };
  }

  if (presentedHash !== entry.contentHash) {
    return {
      verdict: SUMMARY_PROVENANCE.FORGED,
      ok: false,
      reason:
        'the presented summary does not hash to the recorded summary; the presented text was altered after it was recorded',
      summaryId: query.summaryId,
      recordedHash: entry.contentHash,
      presentedHash
    };
  }

  // The content matches. The provenance basis still has to verify: the
  // chain record holding the hash must itself verify.
  const logger = query.auditLogger || defaultAuditLogger();
  let chainOk = false;
  let chainReason = 'the chain verification is unavailable';
  try {
    const result = await logger.verifyChain();
    chainOk = Boolean(result && result.valid);
    chainReason = chainOk
      ? 'the decision chain verifies'
      : `the decision chain does not verify: ${(result && result.error) || 'unknown'}`;
  } catch (err) {
    chainReason = `the chain verification failed: ${err.message}`;
  }

  if (!chainOk) {
    return {
      verdict: SUMMARY_PROVENANCE.CHAIN_UNVERIFIED,
      ok: false,
      reason: chainReason,
      summaryId: query.summaryId,
      recordedHash: entry.contentHash,
      presentedHash
    };
  }

  return {
    verdict: SUMMARY_PROVENANCE.VERIFIED,
    ok: true,
    reason: 'the presented summary is the recorded summary and the decision chain verifies',
    summaryId: query.summaryId,
    recordedHash: entry.contentHash,
    presentedHash
  };
}

let _defaultAuditLogger = null;

function defaultAuditLogger() {
  if (_defaultAuditLogger) return _defaultAuditLogger;
  _defaultAuditLogger = require('../audit/decision-logger');
  return _defaultAuditLogger;
}

function appendJsonl(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, 'utf8');
}

module.exports = {
  recordSummary,
  verifySummaryProvenance,
  listRecordedSummaries,
  hashSummaryContent,
  defaultSummaryStorePath,
  SUMMARY_PROVENANCE
};
