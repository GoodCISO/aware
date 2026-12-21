// src/api/services/observations.js
// Measured trust from real sr2am observations, split by framework.
//
// Declared trust (Agent.declaredTrustScore) is what an agent claims.
// Measured trust is what the observation record shows: resolved tool-call
// outcomes aggregated by scripts/produce-diary.py into
// observations-summary.json from sr2am's learned_stats table.
//
// v2.13.1 provenance fix: aggregation matches by profile name across
// frameworks, so an all-era score for a Hermes-registered agent can rest
// mostly on OpenClaw-era evidence under the same name. Every agent now
// carries, beside the all-era score, a Hermes-only score and a
// per-framework breakdown with counts, so the basis of each number is
// visible. Rows sr2am could not attribute (unknown-agent and friends)
// are exposed as an explicit unattributed bucket, never assigned to a
// registered agent and never silently dropped from the totals.
//
// The score is the Wilson score interval lower bound (95%) of the success
// rate, not the raw rate: 1 success out of 1 must not read as perfect
// trust, and a large sample should approach the raw rate. An agent with
// no resolved observations in a framework gets a null score for that
// framework — absence of evidence is reported as absence, never a number.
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

const round4 = (v) => (v === null ? null : Math.round(v * 10000) / 10000);

/** sr2am identities that name no agent: unknown, unknown-agent, unknown-*. */
function isUnattributedId(agentId) {
  return typeof agentId === 'string' && /^unknown($|-)/.test(agentId);
}

/**
 * Score block for a set of summary rows. Counts are always present (zero
 * is a real count); the score is null when nothing resolved.
 */
function scoreBlock(rows, generatedAt = null) {
  const success = rows.reduce((a, r) => a + (r.success || 0), 0);
  const failure = rows.reduce((a, r) => a + (r.failure || 0), 0);
  const other = rows.reduce((a, r) => a + (r.other || 0), 0);
  const resolved = success + failure;
  return {
    measuredTrustScore: resolved ? round4(wilsonLowerBound(success, resolved)) : null,
    successRate: resolved ? round4(success / resolved) : null,
    basis: resolved ? 'sr2am-resolved-outcomes-wilson95' : 'no-resolved-observations',
    observations: {
      success,
      failure,
      other,
      resolved,
      frameworks: [...new Set(rows.map((r) => r.framework))].sort(),
      generatedAt,
    },
  };
}

function freshnessOf(summary) {
  return {
    generatedAt: summary?.generatedAt || null,
    source: summary?.source || 'sr2am learned_stats (resolved outcomes only)',
    cadence: 'hourly',
    label: summary?.generatedAt
      ? `sr2am hourly aggregate, generated ${summary.generatedAt}`
      : 'sr2am hourly aggregate not generated yet',
  };
}

/**
 * Measured trust for one agent identity: all-era (top level, the v2.13
 * shape), Hermes-only, and the per-framework split with counts.
 * sr2am records the profile name as agent_id (e.g. "coder"); AWARE agents
 * carry it as metadata.profile / name / type. Unattributed sr2am rows
 * match no registered agent and are never assigned.
 */
function measuredTrustFor(agent, summary = loadSummary()) {
  const keys = [agent?.metadata?.profile, agent?.name, agent?.type, agent?.agentId]
    .filter((v) => typeof v === 'string' && v.length > 0 && !isUnattributedId(v));
  const generatedAt = summary?.generatedAt || null;
  if (!summary || !Array.isArray(summary.agents) || keys.length === 0) {
    const empty = scoreBlock([], generatedAt);
    return {
      ...empty,
      basis: 'no-observations',
      hermesTrust: empty,
      byFramework: {},
      freshness: freshnessOf(summary),
    };
  }
  // Test-framework rows (test, hermes-test, openclaw-test) are visible
  // in the summary totals but never count as trust evidence.
  const rows = summary.agents.filter((r) => keys.includes(r.agentId)
    && !/(^|-)test$/.test(r.framework || ''));
  const byFramework = {};
  for (const framework of [...new Set(rows.map((r) => r.framework))].sort()) {
    byFramework[framework] = scoreBlock(
      rows.filter((r) => r.framework === framework), generatedAt);
  }
  return {
    ...scoreBlock(rows, generatedAt),
    hermesTrust: byFramework.hermes || scoreBlock([], generatedAt),
    byFramework,
    freshness: freshnessOf(summary),
  };
}

/**
 * The explicit unattributed bucket: every sr2am row whose identity names
 * no agent (unknown-agent is by far the largest). Counts by framework,
 * with the underlying rows, so the share of evidence that cannot be
 * assigned to anyone is part of the story the numbers tell.
 */
function unattributedBucket(summary = loadSummary()) {
  const generatedAt = summary?.generatedAt || null;
  const rows = (summary?.agents || []).filter((r) => isUnattributedId(r.agentId));
  const byFramework = {};
  for (const framework of [...new Set(rows.map((r) => r.framework))].sort()) {
    byFramework[framework] = scoreBlock(
      rows.filter((r) => r.framework === framework), generatedAt);
  }
  return {
    ...scoreBlock(rows, generatedAt),
    byFramework,
    rows: rows.map((r) => ({
      framework: r.framework,
      agentId: r.agentId,
      success: r.success || 0,
      failure: r.failure || 0,
      other: r.other || 0,
      resolved: (r.success || 0) + (r.failure || 0),
    })).sort((a, b) => b.resolved - a.resolved),
    note: 'sr2am rows with no agent identity (unknown-agent et al.). '
      + 'Excluded from every registered agent score; shown explicitly '
      + 'rather than omitted.',
  };
}

/** Whole-summary provenance: totals per framework + unattributed share. */
function trustSummary(summary = loadSummary()) {
  const rows = summary?.agents || [];
  const totalsByFramework = {};
  for (const r of rows) {
    const t = totalsByFramework[r.framework] || {
      success: 0, failure: 0, other: 0, resolved: 0, agentRows: 0,
    };
    t.success += r.success || 0;
    t.failure += r.failure || 0;
    t.other += r.other || 0;
    t.resolved += (r.success || 0) + (r.failure || 0);
    t.agentRows += 1;
    totalsByFramework[r.framework] = t;
  }
  const unattributed = unattributedBucket(summary);
  const totalResolved = Object.values(totalsByFramework)
    .reduce((a, t) => a + t.resolved, 0);
  return {
    available: Boolean(summary),
    freshness: freshnessOf(summary),
    totalsByFramework,
    totalResolved,
    unattributed,
    unattributedShare: totalResolved
      ? round4(unattributed.observations.resolved / totalResolved)
      : null,
  };
}

module.exports = {
  loadSummary,
  measuredTrustFor,
  summaryFile,
  wilsonLowerBound,
  isUnattributedId,
  scoreBlock,
  unattributedBucket,
  trustSummary,
  freshnessOf,
};
