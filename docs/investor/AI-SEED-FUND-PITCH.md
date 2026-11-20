# AWARE — Elevator Pitch

**For:** AI Seed Fund
**Date:** 2026-10-12
**Founder:** Alvin Chang (Good CISO) · CTO, AWARE

---

## The 30-second version

Every compliance framework on the market assumes a human is watching. Agents
don't have one. AWARE is the open-source infrastructure layer that makes
compliance automatic for autonomous AI agents — cryptographic identity, policy
enforcement before action, cascading revocation, self-building audit trails —
mapped to eight frameworks including the CSA AI Controls Matrix.

Apache 2.0. Shipping. 77 commits, 8 tagged releases, 88% test coverage.

---

## The problem

Companies are deploying agents faster than they can govern them. The
compliance stack — Vanta, Drata, ISO 27001 templates, SOC 2 audits — was built
for systems where a human can intervene. An agent that spawns children, holds
credentials, and calls tools across organisational boundaries doesn't fit any
of it.

Three consequences:

1. **Identity.** An agent has no identity that can't be forged. Revoking a
   human revokes their sessions. Revoking an agent doesn't cascade to the
   children it spawned.
2. **Audit.** Frameworks ask for evidence of control. Logs give a record of
   what happened, not evidence of what could happen. Without a threat model,
   the audit doesn't close.
3. **The dual-use trap.** The audit trail — our primary defensive artefact —
   is equally valuable to an attacker as a reconnaissance map. We found this
   ourselves, in our own system.

The market is roughly the compliance tooling spend plus the AI governance
spend, and the agent-governance slice of it is effectively unclaimed.

---

## The product

AWARE is infrastructure, not a dashboard. Five constraint tiers every agent is
bound to before it's allowed to act:

| Tier | Name | What it binds |
|---|---|---|
| T0 | Audit Trail | Every action logged. Always on. |
| T1 | Crypto Identity | Non-human identity that can't be faked. Always on. |
| T2 | Guardrailed | Operational policies constrain action |
| T3 | Policy-Driven | Full enforcement, rate limits, decision routing |
| T4 | Autonomous | Self-operation under declared constraints |

Agents self-enforce their tier. Revocation cascades through Raft consensus —
kill the parent, the children go. Coordination is bio-inspired: pheromone-based
routing and distributed consensus, which is a better fit for agent topology
than centralised control planes.

Eight frameworks mapped in code: CSA AI Controls Matrix (184 control IDs),
NIST AI RMF, ISO 27001, ISO 42001 (38 of 42 Annex A controls), DORA, OWASP
LLM Top 10:2025, OWASP Agentic Skills Top 10, OWASP MCP Top 10.

v2 closes a loop: preference-pair disagreements captured in production traffic
become DPO training data. The system improves from its own usage, with no
operator shipping model versions.

---

## Traction (verified 2026-10-12)

| Signal | Value |
|---|---|
| GitHub | 2 stars, 0 forks, 67 commits, 8 tags, 5 branches |
| npm `@goodciso/aware` | 30 downloads in the last 30 days |
| Test coverage | 88.42% lines (gate: 80%) |
| Frameworks mapped | 8 |
| ADRs | 18 |
| License | Apache-2.0 |
| Security audit | Bandit + npm audit + gitleaks + Trivy in CI |

**Read this honestly: this is a technical asset, not yet a business.** The
adoption numbers are early — 2 stars, 30 monthly downloads. What exists is
working infrastructure, a credible technical moat, and a founder who has
shipped enterprise security at BT, the FT, BlackRock and Morgan Stanley.

---

## Why now

Three things converged:

- **Regulators moved.** ISO 42001 landed. The EU AI Act is in force. The CSA
  AI Controls Matrix — which I co-author — is becoming the reference mapping
  layer. The compliance obligation now exists; the tooling doesn't.
- **Agents became load-bearing.** They're in production paths that can't be
  switched off. That's precisely the case existing governance doesn't cover.
- **Open source won the framework layer.** Nobody wants another proprietary
  agent-governance lock-in. Apache 2.0 is a distribution advantage.

---

## The ask

Seeking a seed round to convert a working open-source project into a
commercial product. Funds go to:

- Close the v2 evaluation harness and prove the self-improving loop with a
  benchmark delta against the base model
- Ship the enterprise control plane — the hosted, audited version with
  evidence export that Vanta/Drata buyers already pay for
- Convert the standards position into distribution: the AICM co-authorship is
  the wedge, not the business

---

## Founder

Alvin Chang — Founder & CEO, Good CISO; CTO, AWARE. Twenty years in
enterprise security architecture across Red Hat, the Financial Times,
BlackRock and Morgan Stanley. At BT: Director of Enterprise Security
Architecture and Senior Responsible Officer, where he secured multi-million-pound
funding for the first enterprise-wide CNAPP deployment and led a 15-engineer
DevSecOps transformation across UK Critical National Infrastructure, cutting
vulnerability MTTR 30% and halving incident response times. Board Member and
Director of Partnerships, CSA UK. Co-author, CSA AI Control Matrix. MSc EE,
BSc(Hons) CS, University of Cape Town. RHCE, CSM.

---

## Anticipated questions

**"Two stars. Why should we care?"**
Because the code is real and the founder has shipped at enterprise scale. Star
count measures marketing, not infrastructure maturity. The evaluation harness
and the enterprise control plane are what the round funds.

**"Why open source?"**
Distribution. Agent governance is a trust problem, and trust doesn't transfer
through a sales cycle. Apache 2.0 gets AWARE into the compliance review before
a commercial product could buy its way in. The standards co-authorship
compounds that.

**"Vanta and Drata will just add this."**
They automate checklists for human-supervised systems. Agents need identity,
pre-action enforcement and cascading revocation — none of which is a checklist
row. Different problem.

**"Who's the buyer?"**
CISO and AI governance lead in regulated industries — the same buyer Vanta
targets today, who now have an agent problem the incumbent tooling cannot
solve. Evidence export and the standards mapping are the wedge.