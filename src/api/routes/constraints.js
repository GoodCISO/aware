// src/api/routes/constraints.js
// Constraint tiers (T0-T4) with their real policy source.
//
// Before v2.13 there was no /api/constraints route: the UI returned an
// honest empty list and per-agent tiers came only from agent metadata
// (which nothing populated). This route derives each agent's tier from
// evidence, in order:
//   1. explicit metadata.constraintLevel (operator-declared), else
//   2. T2 when the policy store holds an enabled policy for the agent, else
//   3. T1 when the agent is registered (crypto identity issued), else
//   4. T0 (audit trail only).
// T3/T4 are never inferred: they require an explicit declaration, because
// claiming policy-driven/autonomous operation without evidence is exactly
// the kind of invented posture this dashboard removed.
'use strict';

const express = require('express');
const { Agent } = require('../models/Agent');

const router = express.Router();

const TIERS = [
  { id: 'T0', name: 'Audit Trail', desc: 'Every action is logged — foundational, always on' },
  { id: 'T1', name: 'Crypto Identity', desc: "Every agent gets a non-human identity it can't fake — foundational, always on" },
  { id: 'T2', name: 'Guardrailed', desc: 'Operational policies constrain what the agent can do' },
  { id: 'T3', name: 'Policy-Driven', desc: 'Advanced governance — rate limits, decision routing' },
  { id: 'T4', name: 'Autonomous', desc: 'Full self-operation under declared constraints' },
];
const TIER_IDS = new Set(TIERS.map((t) => t.id));

function policyIndex() {
  try {
    const { getPolicyStore } = require('../../policies');
    const store = getPolicyStore();
    const policies = store.listAll();
    const byAgent = new Map();
    for (const p of policies) {
      if (!byAgent.has(p.agentId)) byAgent.set(p.agentId, []);
      byAgent.get(p.agentId).push(p);
    }
    return { byAgent, total: policies.length, source: 'policy-store', available: true };
  } catch (err) {
    return { byAgent: new Map(), total: 0, source: 'policy-store', available: false, error: err.message };
  }
}

function deriveTier(agent, policies) {
  const declared = agent.metadata?.constraintLevel;
  if (TIER_IDS.has(declared)) return { level: declared, basis: 'declared-metadata' };
  const enabled = policies.filter((p) => p.enabled !== false);
  if (enabled.length > 0) return { level: 'T2', basis: 'enabled-policies' };
  if (agent.metadata?.registered === true || agent.credentials?.current) {
    return { level: 'T1', basis: 'registered-identity' };
  }
  return { level: 'T0', basis: 'audit-only' };
}

function buildConstraints(agents, index) {
  return agents.map((agent) => {
    const keys = [agent.id, agent.agentId, agent.metadata?.profile, agent.name, agent.type]
      .filter(Boolean);
    const policies = keys.flatMap((k) => index.byAgent.get(k) || []);
    const { level, basis } = deriveTier(agent, policies);
    return {
      agentId: agent.id,
      agentName: agent.name || agent.type || null,
      level,
      basis,
      // Foundational tiers are enforced by construction; T2+ only when a
      // real enabled policy backs it (or it was explicitly declared).
      status: (level === 'T0' || level === 'T1' || policies.some((p) => p.enabled !== false)
        || basis === 'declared-metadata') ? 'enforced' : 'declared-only',
      policyCount: policies.length,
      enabledPolicyCount: policies.filter((p) => p.enabled !== false).length,
    };
  });
}

router.get('/', (req, res) => {
  try {
    const index = policyIndex();
    const constraints = buildConstraints(Agent.findAll(), index);
    const tiers = TIERS.map((tier) => ({
      ...tier,
      agentCount: constraints.filter((c) => c.level === tier.id).length,
      enforcedCount: constraints.filter((c) => c.level === tier.id && c.status === 'enforced').length,
    }));
    res.json({
      constraints,
      tiers,
      policySource: {
        type: index.source,
        available: index.available,
        policyCount: index.total,
        ...(index.error ? { error: index.error } : {}),
      },
    });
  } catch (error) {
    console.error('Error listing constraints:', error);
    res.status(500).json({ error: 'Failed to list constraints' });
  }
});

router.get('/tiers', (req, res) => res.json({ tiers: TIERS }));

module.exports = router;
module.exports.TIERS = TIERS;
module.exports.deriveTier = deriveTier;
module.exports.buildConstraints = buildConstraints;
