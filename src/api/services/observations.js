// src/api/services/observations.js
// Measured trust from real sr2am observations.
//
// Declared trust (Agent.declaredTrustScore) is what an agent claims.
// Measured trust is what the observation record shows: resolved tool-call
// outcomes aggregated by scripts/produce-diary.py into
// observations-summary.json from sr2am's learned_stats table.
//
// The score is the Wilson score interval lower bound (95%) of the success
// rate, not the raw rate: 1 success out of 1 must not read as perfect
// trust, and a large sample should approach the raw rate. An agent with
// no resolved observations gets measuredTrust: null — absence of evidence
// is reported as absence, never as a number.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function summaryFile() {
  return process.env.AWARE_OBSERVATIONS_SUMMARY_FILE
    || path.join(os.homedir(), '.aware', 'data', 'observations-summary.json');
}

let cache = { mtimeMs: -1, data: null };

function loadSummary(file = summaryFile()) {
  try {
    const stat = fs.statSync(file);
    if (cache.data && cache.mtimeMs === stat.mtimeMs && cache.file === file) {
      return cache.data;
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    cache = { mtimeMs: stat.mtimeMs, file, data };
    return data;
  } catch {
    return null;
  }
}

/** Wilson lower bound for `success` of `n` trials at z=1.96 (95%). */
function wilsonLowerBound(success, n, z = 1.96) {
  if (!Number.isFinite(success) || !Number.isFinite(n) || n <= 0) return null;
  const p = success / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
  return Math.max(0, Math.min(1, (centre - margin) / denom));
}

/**
 * Aggregate summary rows for one agent identity across frameworks.
 * sr2am records the profile name as agent_id (e.g. "coder"); AWARE agents
 * carry it as metadata.profile / name / type. Unattributed sr2am rows
 * ("unknown-agent") match no registered agent and are never assigned.
 */
function measuredTrustFor(agent, summary = loadSummary()) {
  const keys = [agent?.metadata?.profile, agent?.name, agent?.type, agent?.agentId]
    .filter((v) => typeof v === 'string' && v.length > 0);
  if (!summary || !Array.isArray(summary.agents) || keys.length === 0) {
    return { measuredTrustScore: null, basis: 'no-observations', observations: null };
  }
  const rows = summary.agents.filter((r) => keys.includes(r.agentId));
  const success = rows.reduce((a, r) => a + (r.success || 0), 0);
  const failure = rows.reduce((a, r) => a + (r.failure || 0), 0);
  const other = rows.reduce((a, r) => a + (r.other || 0), 0);
  const resolved = success + failure;
  if (resolved === 0) {
    return { measuredTrustScore: null, basis: 'no-resolved-observations', observations: null };
  }
  return {
    measuredTrustScore: Math.round(wilsonLowerBound(success, resolved) * 10000) / 10000,
    successRate: Math.round((success / resolved) * 10000) / 10000,
    basis: 'sr2am-resolved-outcomes-wilson95',
    observations: {
      success,
      failure,
      other,
      resolved,
      frameworks: [...new Set(rows.map((r) => r.framework))],
      generatedAt: summary.generatedAt || null,
    },
  };
}

module.exports = { loadSummary, measuredTrustFor, summaryFile, wilsonLowerBound };
