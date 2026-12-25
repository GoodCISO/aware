#!/usr/bin/env node
// scripts/build-five-eyes-mapping.js
//
// Builds docs/compliance/five-eyes-agentic-mapping.md — the 25-row coverage
// matrix over the Five Eyes joint guidance "Careful adoption of agentic AI
// services" (co-authored by ASD's ACSC, CISA, NSA, the Canadian Cyber
// Centre, NCSC-NZ and NCSC-UK; revised 11 December 2026 per CISA, published
// 14 December 2026 per NCSC-NZ).
//
// WHY A GENERATOR
// ---------------
// The matrix is a MEASURING INSTRUMENT. Two properties make it one:
//
//   1. THE SCORE IS COUNTED FROM THE ROWS. The §3 score table is not
//      hand-written; `regenerate-five-eyes-mapping-score.js` counts the 25
//      rows and rewrites §3, and a test asserts the committed §3 equals the
//      counted value. This is the same discipline the CSA ACP matrix uses.
//
//   2. EVERY EVIDENCE POINTER IS `file:symbol` AND RESOLVES. The generator
//      REFUSES to emit a row whose pointer names a file AWARE does not
//      have, or a symbol that file does not contain. A matrix whose
//      pointers lie is worse than no matrix.
//
// WHAT THE GENERATOR DOES NOT DO
// ------------------------------
// It does not consult the PDF. The guidance's structure — 25 sections, 141
// best-practice bullets, and the bullet count per section — is MEASURED from
// the source PDF and recorded in `docs/adr/RESEARCH-five-eyes-agentic-ai-
// guidance-2026-12-20.md`. The counts below are transcribed from that
// measurement, and the section order is the PDF's own order.
//
// It does not make a conformance judgement. Every status is one of
// `evidenced` / `partial` / `absent`, and every status is a statement about
// AWARE's OWN surfaces.
//
// USAGE
//   node scripts/build-five-eyes-mapping.js           # write the file
//   node scripts/build-five-eyes-mapping.js --check   # exit 1 on drift
//
// EXIT CODES
//   0  file written (or already up to date)
//   1  --check found drift, or a pointer did not resolve
//   2  the row table could not be loaded

'use strict';

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_PATH = path.join(REPO_ROOT, 'docs', 'compliance', 'five-eyes-agentic-mapping.md');
const LEDGER_PATH = path.join(
  REPO_ROOT, 'docs', 'compliance', 'five-eyes-guidance-ledger.json'
);
const CHECK_ONLY = process.argv.includes('--check');

/**
 * The score builder.
 *
 * The builder renders §3 from the SAME function the score regenerator
 * counts with, so `build-five-eyes-mapping.js` and
 * `regenerate-five-eyes-mapping-score.js` agree byte for byte and neither
 * can leave the other with a stale file.
 */
const { buildScoreTable } = require('./regenerate-five-eyes-mapping-score');

/**
 * The per-bullet coverage ledger.
 *
 * The ledger is the SOURCE OF TRUTH for the guidance's structure and for
 * AWARE's per-bullet classification. The matrix's row STATUS is DERIVED
 * from it, never hand-written: a hand-written status is a claim, and a
 * claim can disagree with the 141 bullets it summarises.
 *
 * The ledger's provenance block records where the bullet text came from —
 * the 35-page PDF as fetched from ncsc.govt.nz — so a reader can check the
 * transcription against the source.
 */
const LEDGER = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));

/**
 * The per-bullet class, as a status word.
 *
 *   e -> 'evidenced'
 *   p -> 'partial'
 *   u -> 'unmapped'   (no AWARE surface; the bullet is named, not claimed)
 *
 * NOTE the vocabulary difference: the PER-BULLET class `unmapped` and the
 * SECTION status `absent` are not the same claim. A bullet is unmapped when
 * AWARE has no surface for it; a section is absent only when NO bullet in
 * it has an AWARE surface.
 */
const CLASS_TO_STATUS = Object.freeze({
  e: 'evidenced',
  p: 'partial',
  u: 'unmapped'
});

/**
 * Derive a section's status from its bullets.
 *
 * THE RULE. A section's status is the WEAKEST status among its bullets:
 *
 *   - `absent`   — NO bullet has an AWARE surface. The section is named,
 *                   and nothing in AWARE answers it.
 *   - `partial`  — at least one bullet is mapped, but at least one bullet is
 *                   only partly mapped OR has no AWARE surface at all.
 *   - `evidenced` — EVERY bullet is mapped and every one of them is
 *                   evidenced.
 *
 * So a section can never claim `evidenced` while one of its bullets is
 * only partly mapped, or while one of its bullets has no AWARE surface at
 * all. That is exactly the defect this derivation exists to prevent: a
 * hand-written row status is a claim about the whole bullet set, and a
 * claim can disagree with the bullets it summarises.
 *
 * @param {Object[]} bullets - The section's ledger entries.
 * @returns {string} The derived status.
 */
function deriveStatus(bullets) {
  if (!Array.isArray(bullets) || bullets.length === 0) {
    return 'absent';
  }

  const mapped = bullets.filter((b) => b.class !== 'u');

  if (mapped.length === 0) {
    return 'absent';
  }

  if (mapped.length < bullets.length) {
    // At least one bullet has no AWARE surface, so the section cannot be
    // 'evidenced' across its whole bullet set.
    return 'partial';
  }

  if (mapped.some((b) => b.class === 'p')) {
    return 'partial';
  }

  return 'evidenced';
}

/**
 * The bullet counts for a section, for the row's reason column.
 *
 * @param {Object[]} bullets - The section's ledger entries.
 * @returns {Object} `{ evidenced, partial, unmapped, total }`.
 */
function bulletCounts(bullets) {
  const counts = { evidenced: 0, partial: 0, unmapped: 0, total: 0 };

  for (const entry of bullets || []) {
    counts.total += 1;

    if (entry.class === 'e') {
      counts.evidenced += 1;
    } else if (entry.class === 'p') {
      counts.partial += 1;
    } else {
      counts.unmapped += 1;
    }
  }

  return counts;
}

/**
 * The 25 guidance sections, in the PDF's own order, with the bullet count
 * measured from the source (35-page PDF, fetched from ncsc.govt.nz on
 * 2026-12-20; re-verified 2026-12-24 from the same URL).
 *
 * The 25th section's title is the PDF's own heading, which wraps across two
 * lines: "Leverage system-theoretic approaches to analyse security".
 */
const SECTION_STRUCTURE = LEDGER.sections.map((section) => ({
  name: section.name,
  bullets: section.bullets.length,
  status: deriveStatus(section.bullets),
  entries: section.bullets
}));

/**
 * The 25 rows.
 *
 * Each row carries:
 *   - `bulletsThatBear`  — the guidance's bullets that bear on AWARE, quoted
 *                          VERBATIM (with the PDF's own ellipsis where the
 *                          bullet was truncated in the source).
 *   - `surface`          — AWARE's surface, in prose.
 *   - `evidence`         — `file:symbol` pointers. Every one must resolve.
 *   - `status`           — 'evidenced' | 'partial' | 'absent'.
 *   - `reason`           — the MEASURED reason, not an impression.
 *   - `check`            — for an 'evidenced' row, the check that proves it.
 */
const ROWS = [
  {
    section: 'Controlled context',
    bulletsThatBear: [
      '"Structure prompt context using a clear instruction hierarchy to ensure agent behaviour aligns with intended priorities and constraints."',
      '"Preserve provenance metadata for retrieved content, tool outputs and memory."',
      '"Treat tool responses and agent persistent memory as untrusted unless validated."',
      '"Require approval or integrity checks before writing to memory, rules files or long-lived configuration."'
    ],
    surface:
      'The ACS host projects context and identity per emission; the wire ' +
      'validator rejects unknown members; transforms are whole-member ' +
      'replacements applied before the call is committed.',
    evidence: [
      'src/acs/host-hooks/host-session.js:projectContext',
      'src/acs/host-hooks/transform.js:applyWholeMemberTransform',
      'src/acs/host-hooks/wire.js:validateResponse'
    ],
    status: 'partial',
    reason:
      'The context projection, the instruction hierarchy as a schema ' +
      'contract and the whole-member transform are evidenced. Provenance ' +
      'metadata for retrieved content and memory, and treating persistent ' +
      'memory as untrusted unless validated, are NOT evidenced: no AWARE ' +
      'surface records where a memory write came from, and no surface ' +
      'validates memory content before it is used.'
  },
  {
    section: 'Oversight mechanisms',
    bulletsThatBear: [
      '"Implement human control points throughout the agent workflow, such as live monitoring and interruption during task execution, mandatory human approval for decision-making steps, auditing and reversibility following task execution to ensure security."',
      '"Define explicit control flows to bound autonomous planning and prevent agents from deviating beyond authorised objectives or actions."',
      '"Ensure approval boundaries are enforced by the harness or surrounding infrastructure, not by model judgement alone. Security-critical actions should be governed by deterministic, rules based controls whenever possible, limiting the scope of actions that a model may perform."'
    ],
    surface:
      'The approval seam is a harness control point: a deny that is ' +
      'liftable is consulted against a resolver, and the approval boundary ' +
      'is enforced by the host, not by the model.',
    evidence: [
      'src/acs/host-hooks/host-session.js:_consultApproval',
      'src/acs/host-hooks/compose.js:composeSequentialFirstDeny',
      'src/policies/engine.js:PolicyEngine'
    ],
    status: 'partial',
    reason:
      'The harness-enforced approval boundary is evidenced, and the ' +
      'sequential first-deny composition bounds what a decision can ' +
      'authorise. "Live monitoring" and "explicit control flows to bound ' +
      'autonomous planning" are NOT evidenced as harness constructs: ' +
      'AWARE observes tool calls, not a planning loop.'
  },
  {
    section: 'Identity management',
    bulletsThatBear: [
      '"Maintain a trusted registry and bind identities to authorised roles; periodically reconcile the registry against the live set of agents."',
      '"Deny access for any agent or cryptographic key that is not present in the trusted registry."',
      '"Apply role-based identity management and limit agent permissions to the minimum scope required for approved tasks."',
      '"Enforce identity-based boundaries to restrict agents to authorised actions only."'
    ],
    surface:
      'An agent registry with revocation, a per-agent identity provider ' +
      'issuing scoped tokens, an attestation service, and — new in this ' +
      'work — a trusted component registry binding each component to a ' +
      'separation-of-duties role.',
    evidence: [
      'src/agents/registry.js:register',
      'src/agents/identity-provider.js:issueToken',
      'src/compliance/trusted-component-registry.js:assertTrustedComponent'
    ],
    status: 'partial',
    reason:
      'The registry, the revocation check and the role binding are ' +
      'evidenced, and an unknown component is refused. "Authenticate all ' +
      'inter-agent and agent-to-service API calls using mutual TLS and ' +
      'cryptographically signed requests" and "short-lived, task-scoped ' +
      'credentials issued by the harness" are NOT evidenced as a default: ' +
      'the identity provider issues a bearer token, and mTLS is not ' +
      'enforced at the seam.'
  },
  {
    section: 'Defence in depth',
    bulletsThatBear: [
      '"Avoid reliance on a single security mechanism by implementing multiple, overlapping layers of security controls."',
      '"Apply security controls at all points where information enters or exits the system, including user inputs, tool calls, data pre-processing and model inference."',
      '"Separate agents for different functions and apply strict boundaries and operational controls to the handoffs from one agent to another."',
      '"Use sandboxing, restricted egress and credential brokering so compromise of the model does not automatically become system compromise."'
    ],
    surface:
      'The eight §3 interception points are the entry/exit controls; two ' +
      'independent interceptors compose under first-deny; the ' +
      'separation-of-duties role model separates components.',
    evidence: [
      'src/acs/host-hooks/host-session.js:POINTS',
      'src/acs/host-hooks/compose.js:aggregate',
      'src/compliance/trusted-component-registry.js:evaluateRoleAction'
    ],
    status: 'partial',
    reason:
      'Multiple overlapping layers at every interception point are ' +
      'evidenced. Sandboxing, restricted egress and credential brokering ' +
      'are NOT evidenced: AWARE decides at the seam, but the host ' +
      'sandbox and the network egress are the deploying organisation\'s ' +
      '(see the managed-service split, MSR-D-04 and MSR-D-07).'
  },
  {
    section: 'Comprehensive testing',
    bulletsThatBear: [
      '"Use reward modelling and adversarial testing to detect specification gaming, explicitly incorporating security constraints alongside performance goals."',
      '"Train LLM agents in simulated, controlled environments to learn the implications of actions without causing real security harm."',
      '"Leverage synthetic data generation to create adversarial training examples that reflect real-world operating scenarios."',
      '"Apply active learning to adversarial training scenarios to expose agents to high uncertainty inputs and more efficiently discover unexpected behaviours."'
    ],
    surface:
      'The ACS unit suite, the CTK conformance harness (117 upstream ' +
      'vectors), an ablation harness that turns the suite RED when a fix ' +
      'is removed, and — new in this work — an agent-specific evaluation ' +
      'dataset run by the eval harness.',
    evidence: [
      'file:test/unit/acs/host-hooks-host.test.js',
      'src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES',
      'src/training/agentic-eval-runner.js:runAgenticEval'
    ],
    status: 'partial',
    reason:
      'The control-plane behaviours are tested, ablated and now evaluated ' +
      'by an agent-specific dataset (16 cases, all passing). The ' +
      'guidance\'s TRAINING bullets — reward modelling, simulated ' +
      'environments, synthetic adversarial data, active learning — are NOT ' +
      'evidenced: AWARE\'s dataset evaluates the CONTROL PLANE, not a ' +
      'model\'s learned behaviour.'
  },
  {
    section: 'Appropriate evaluation',
    bulletsThatBear: [
      '"Use relevant threat models to define evaluation scenarios, including edge cases beyond typical training conditions."',
      '"Evaluate systems across different levels of autonomy to understand performance and risk under changing environmental conditions, including changes in tools, models and resource access, such as web search or code execution."',
      '"Conduct capability evaluations continuously across the agent development lifecycle."'
    ],
    surface:
      'The eval harness grades a fixture set against a generator; the ' +
      'agent-specific dataset is one such set; the threat model that ' +
      'defines its scenarios is the STPA-Sec hazard model.',
    evidence: [
      'src/training/eval-harness.js:runBenchmark',
      'src/training/agentic-eval-dataset.js:gradeAgenticCase',
      'src/compliance/stpa-hazard-model.js:HAZARDS'
    ],
    status: 'partial',
    reason:
      'The evaluation machinery, the agent-specific dataset and the ' +
      'threat-model-derived scenarios are evidenced. The ' +
      'autonomy-varying and lifecycle-continuous properties are NOT ' +
      'evidenced: the dataset is one fixed corpus, and the autonomy-level ' +
      'model (src/compliance/autonomy-levels.js) is specified and tested ' +
      'but not yet wired to the eval harness.'
  },
  {
    section: 'Input management',
    bulletsThatBear: [
      '"Implement robust input validation and sanitisation for all agent inputs."',
      '"Integrate prompt injection filters and semantic analysis to detect malicious instructions."',
      '"Validate context to ensure the system correctly interprets intent before execution."'
    ],
    surface:
      'The wire validator checks every inbound request against the ' +
      'vendored Agent Hooks 0.8 schemas; the coordinator carries a ' +
      'prompt-injection detector; the policy engine evaluates the request ' +
      'before it is dispatched.',
    evidence: [
      'src/acs/host-hooks/wire.js:buildRequest',
      'src/coordinator/index.js:detectPromptInjection',
      'src/policies/engine.js:PolicyEngine'
    ],
    status: 'partial',
    reason:
      'Schema-level validation of every input and of the tool-call request ' +
      'is evidenced, and a prompt-injection detector exists in the ' +
      'coordinator. "Semantic analysis to detect malicious instructions" is ' +
      'NOT evidenced as a harness control: the detector runs at the ' +
      'coordinator\'s prompt boundary, not at the tool seam, and the ' +
      'context-level intent check is not evidenced.'
  },
  {
    section: 'Red teaming',
    bulletsThatBear: [
      '"Deploy sandbox environments to test agent behaviour before production deployment."',
      '"Conduct red teaming exercises to identify potential loopholes and unintended behaviour."',
      '"Use capability elicitation techniques to probe for unexpected or emergent abilities, especially any that could create substantial resource or environment risks."',
      '"Implement agent simulation tests, such as multi-agent red teaming or chaos testing."'
    ],
    surface:
      'The ablation harness (scripts/verify-advisory-gate-ablations.sh) ' +
      'turns the suite RED when a fix is removed; the CTK vector corpus ' +
      'exercises the fail-closed and approval paths; the progressive ' +
      'deployment gate makes the evaluation continuous.',
    evidence: [
      'file:scripts/verify-advisory-gate-ablations.sh',
      'file:test/unit/acs/adversarial-review.test.js',
      'src/compliance/progressive-deployment.js:STAGE_GATES'
    ],
    status: 'partial',
    reason:
      'The ABLATION half of red teaming is evidenced: the suite is ' +
      'deliberately broken and observed to go red. "Capability ' +
      'elicitation" against a live model, "multi-agent red teaming" and ' +
      '"chaos testing" are NOT evidenced: AWARE tests its own control ' +
      'plane, not an agent\'s emergent abilities.'
  },
  {
    section: 'Resilience',
    bulletsThatBear: [
      '"Embed agentic AI systems with fail-safe defaults and containment mechanisms that limit the blast radius of unexpected behaviours."',
      '"Implement versioning and rollback mechanisms to safely revert a system to known-good agent behaviours when unpredictability is observed."',
      '"Integrate harness-level fallback systems such as credential revocation, connector disablement, tool shutdown and rollback to known-good policy configurations."'
    ],
    surface:
      'Fail-closed defaults on every interceptor path; credential ' +
      'revocation, connector disablement and tool shutdown through the ' +
      'kill-switch; the recovery-label ladder; and — new in this work — a ' +
      'named, gated rollback path for a guard change.',
    evidence: [
      'src/acs/host-hooks/reasons.js:hostDeny',
      'src/emergency/kill-switch-issuer.js:_checkAuthority',
      'src/compliance/progressive-deployment.js:evaluateRollback'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/acs/fail-closed.test.js && ' +
      'node --test test/unit/compliance/progressive-deployment.test.js',
    reason:
      'Each of the three bullets maps to an enforced surface with a ' +
      'runnable check: the fail-closed default (hostDeny + the fail-closed ' +
      'suite), the credential revocation and tool shutdown (the ' +
      'kill-switch issuer\'s authority check), and the rollback to a ' +
      'named known-good version (evaluateRollback, whose test refuses a ' +
      'rollback with no target, path, window or evidence record).'
  },
  {
    section: 'Accountability',
    bulletsThatBear: [
      '"Integrate comprehensive artefact logging mechanisms by default."',
      '"Integrate unified audit logs for all inter-agent interactions to maintain observability of all agent exchanges."',
      '"Use available transparency and observability capabilities to support investigation and review of agent decisions and actions."',
      '"Log harness policy decisions, connector versions and tool invocation history."',
      '"Ensure operators can reconstruct what the agent saw, attempted and was allowed to do."'
    ],
    surface:
      'A hash-chained decision log written on every emission; a tool ' +
      'audit logger; an evidence collector that reads the live ' +
      'subsystems.',
    evidence: [
      'src/audit/decision-logger.js:logDecision',
      'src/audit/decision-logger.js:verifyChain',
      'src/policies/tool-audit-logger.js:ToolAuditLogger'
    ],
    status: 'evidenced',
    check: 'node scripts/verify_chain.py && node --test test/unit/audit/review-required-event.test.js',
    reason:
      'The decision log is on by default, is hash-chained, and ' +
      'verifyChain() is a runnable check; the tool audit logger records ' +
      'the invocation history; and the ACS host writes one payload-free ' +
      '§10.3 record per emission, so what the agent saw, attempted and was ' +
      'allowed to do is reconstructable.'
  },
  {
    section: 'Manage third-party components',
    bulletsThatBear: [
      '"Maintain a trusted registry of third-party components."',
      '"Restrict tool use to an approved allow list of tools and versions that are regularly verified as secure."',
      '"Codify separation of duties by defining roles, such as \'Orchestrator\', \'Reader\' and \'Actuator\' with clear boundaries, consensus mechanisms and delegations expiry."',
      '"Prohibit agents from modifying their own privileges or initiating unapproved delegation without explicit expiry timers and recorded grant chains."',
      '"Standardise tool descriptions using a consistent format that avoids persuasive language."'
    ],
    surface:
      'The tool catalogue is the allow-list; the new trusted component ' +
      'registry carries identity, version, allow-list entries and a ' +
      'separation-of-duties role per component; role capability checks ' +
      'refuse an unapproved delegation; the tool catalogue is the ' +
      'standardised description format.',
    evidence: [
      'src/compliance/trusted-component-registry.js:createDefaultRegistry',
      'src/compliance/trusted-component-registry.js:evaluateRoleAction',
      'src/policies/tool-catalog.js:DEFAULT_TOOLS',
      'src/policies/tool-announcement.js:parseToolAnnouncement'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/compliance/trusted-component-registry.test.js',
    reason:
      'The registry ships four components, each with identity, version, ' +
      'allow-list entries and a role; an unknown component is REFUSED, ' +
      'not warned about; a Reader cannot actuate; a delegation without an ' +
      'approval decision is REFUSED by a thrown error; and the ' +
      'resolution test proves every allow-list entry resolves to a real ' +
      'tool or interception point. Two of the section\'s bullets are NOT ' +
      'mapped because AWARE has no surface for them: the CISA SBOM ' +
      'reference (the registry carries identity and version but emits no ' +
      'SBOM document) and "consensus controls ... multi agent approval" ' +
      '(AWARE has single-approver human approval, not multi-agent ' +
      'consensus). The separation-of-duties roles the bullet names — ' +
      'including the "delegations expiry" element — are partial: the ' +
      'registry gates a delegation on an approval DECISION, but carries ' +
      'no expiry timer on a grant.'
  },
  {
    section: 'Threat modelling',
    bulletsThatBear: [
      '"Perform realistic threat modelling using up-to-date risk taxonomies for agentic AI systems, such as OWASP GenAI Security Project and MITRE ATLAS™."',
      '"Design and implement security controls that address emerging and evolving agent capabilities."',
      '"Treat the harness itself as a security-critical component and include its permission engine, agent memory layer, connector set, network controls and approval workflows in threat models."'
    ],
    surface:
      'The AST10, ATLAS, AICM v1, LLM-09 and MCP-top-10 catalogues and ' +
      'their mappers; and — new in this work — a STPA-Sec hazard model of ' +
      'the ACS tool-call seam that names the harness as the analysed ' +
      'system and its permission engine, connector set and approval ' +
      'workflow as boundaries.',
    evidence: [
      'src/compliance/ast10-mapper.js:map',
      'src/compliance/atlas-mapper.js:map',
      'src/compliance/stpa-hazard-model.js:ANALYSED_PATH'
    ],
    status: 'evidenced',
    check: 'node --test test/unit/compliance/stpa-hazard-model.test.js',
    reason:
      'The taxonomies are vendored and mapped (AST10, ATLAS, AICM v1). ' +
      'The harness-as-security-critical-component bullet is now ' +
      'evidenced by a system-theoretic model whose analysed path IS the ' +
      'harness seam: 5 system-level losses, 6 system constraints, 8 ' +
      'hazards each naming an enforcing surface and a check, 4 ' +
      'adversarial approaches and the 5-step CAST procedure. The ' +
      'harness test asserts every control pointer resolves to a real ' +
      'file and symbol.'
  },
  {
    section: 'Governance',
    bulletsThatBear: [
      '"Implement and maintain governance policies to manage autonomous agents."',
      '"Define legal accountability and risk ownership for agentic AI systems in policies."',
      '"Establish governance arrangements with managed service providers covering auditability, security incident notification, transparency obligations and oversight of material changes affecting agentic AI systems."'
    ],
    surface:
      'A posture calculator, a gap tracker, a framework mapper, the ' +
      'quantity registry with provenance, and — new in this work — the ' +
      'managed-service responsibility split that names, for each control, ' +
      'whether AWARE enforces it or the deploying organisation retains it.',
    evidence: [
      'src/compliance/posture-calculator.js:calculateOverallPosture',
      'src/compliance/gap-tracker.js:GapTracker',
      'src/compliance/managed-service-responsibility-split.js:RESPONSIBILITY_SPLIT'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/compliance/managed-service-responsibility-split.test.js',
    reason:
      'Governance policies, a risk-ownership statement and the ' +
      'provider-arrangement question are each answered by a shipped ' +
      'artefact: the posture calculator and gap tracker for the policy ' +
      'state, and the responsibility split for "which security ' +
      'responsibilities are performed by the provider and which remain ' +
      'their own" — 8 AWARE-enforced controls (each naming the enforcing ' +
      'surface) and 8 deployer-retained controls (each naming what the ' +
      'organisation must do), validated by a check that refuses an ' +
      'unowned control or an AWARE claim pointing at a surface that does ' +
      'not exist.'
  },
  {
    section: 'Progressive deployment',
    bulletsThatBear: [
      '"Implement phased deployment with progressively increasing access and autonomy, limiting the action space where required, such as restricted APIs or sandboxing."',
      '"Use graduated autonomy to incrementally increase agent independence whilst maintaining human oversight and understanding."',
      '"Use continuous evaluation to determine when autonomy and access should be increased, maintained or reduced in response to performance, incidents, environmental changes or system updates."',
      '"Restrict harness autonomy modes, connector scope and egress permissions initially, and relax them only where operational evidence supports the change and associated risks remain acceptable."'
    ],
    surface:
      'New in this work: a four-stage rollout — shadow, evaluate_only, ' +
      'canary, enforce — where each stage advances only when its named ' +
      'gate checks all report a present PASS, a rollback path naming a ' +
      'target, a path, a window and an evidence record is required at ' +
      'EVERY stage, and the canary cohort must be a bounded subset.',
    evidence: [
      'src/compliance/progressive-deployment.js:evaluateRolloutStage',
      'src/compliance/progressive-deployment.js:evaluateGate',
      'src/compliance/progressive-deployment.js:evaluateRollback',
      'src/compliance/autonomy-levels.js:evaluateAutonomyLevel'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/compliance/progressive-deployment.test.js',
    reason:
      'The specification is shipped as an executable gate rather than ' +
      'prose: the stage table, the per-stage check list, the rollback ' +
      'requirements and the rollback decision. The graduation ' +
      '(shadow → evaluate_only → canary → enforce) IS the phased ' +
      'deployment, and the canary cohort check IS the "limit the action ' +
      'space" requirement. The autonomy-level model supplies the ' +
      '"graduated autonomy" dimension but is not yet wired into the ' +
      'rollout — that wiring is the named deferral, and the gate is ' +
      'implemented and tested regardless.'
  },
  {
    section: 'Secure by default',
    bulletsThatBear: [
      '"Set system configurations to fail-safe by default requiring agents to stop and escalate issues to human reviewers in uncertain scenarios."',
      '"Use error-handling and failover management to reduce the impact of system failures."'
    ],
    surface:
      'The default decision is DENY; an interceptor that raises, times ' +
      'out or returns a malformed verdict fails the emission closed; the ' +
      'host default on_error is deny; the source scan in the conformance ' +
      'gate asserts no adapter path catches an error and returns an allow.',
    evidence: [
      'src/policies/engine.js:DEFAULT_DECISION',
      'src/acs/host-hooks/reasons.js:hostDeny',
      'src/acs/host-hooks/compose.js:composeSequentialFirstDeny'
    ],
    status: 'evidenced',
    check: 'bash scripts/verify-acs-conformance.sh',
    reason:
      'The fail-safe default is the DEFAULT_DECISION (DENY), the ' +
      'fail-closed conversion is hostDeny, and the conformance gate\'s ' +
      'sixth check is a SOURCE SCAN that fails if any adapter path ' +
      'catches an error and returns an allow. The "graceful degradation" ' +
      'bullet is the one not evidenced as a default: AWARE degrades to ' +
      'DENY (stop and escalate), not to partial functionality.'
  },
  {
    section: 'Guardrails and constraints',
    bulletsThatBear: [
      '"Implement guardrails and hard constraints, such as deny lists and API-level safety policies."',
      '"Establish declarative safety contracts with constraints and guardrails that agents cannot override."',
      '"Apply a layered set of guardrail mechanisms, ranging from anomaly detection and rule-based filtering to specialised machine learning algorithms that detect and filter prohibited behaviour."',
      '"Prioritise review of high-risk incidents, including cases where guardrails are triggered or actions are denied by human reviewers."',
      '"Clarify that guardrails are strongest when enforced by the harness and infrastructure rather than prompts or model behaviour alone."'
    ],
    surface:
      'The policy engine and its deny-list; the parameter validator; the ' +
      'effect verifier; the recovery-label ladder that narrows rather ' +
      'than widens a label; the shadow detector and the AST10/ATLAS ' +
      'classifiers as the anomaly layer; and the tool catalogue\'s ' +
      'approval requirement for high-risk tools.',
    evidence: [
      'src/policies/engine.js:PolicyEngine',
      'src/policies/parameter-validator.js:validate',
      'src/policies/effect-verifier.js:verifyEffect',
      'src/policies/recovery-label.js:narrowRecoveryLabel'
    ],
    status: 'evidenced',
    check:
      "node --test 'test/unit/policies/*.test.js'",
    reason:
      'The deny list and the rule-based filtering are enforced by the ' +
      'engine; a safety contract an agent cannot override is the ' +
      'recovery-label narrowing (narrowRecoveryLabel can only narrow); the ' +
      'layered set is the engine + validator + verifier + classifiers; ' +
      'and the "strongest when enforced by the harness" clause is the ' +
      'whole premise of the ACS host, which decides at the seam rather ' +
      'than in the prompt.'
  },
  {
    section: 'Isolation',
    bulletsThatBear: [
      '"Implement isolation and segmentation to limit blast radius of agent failure scenarios."',
      '"Separate high-risk agents into distinct domains."',
      '"Isolate agents into enclaves with no write access to logs."',
      '"Test, monitor and reassess isolation and segmentation processes."'
    ],
    surface:
      'The election layer separates nodes and propagates revocation ' +
      'entries; the recovery label narrows an agent\'s scope; the ' +
      'delegation chain\'s reachable authority is bounded; the blast ' +
      'radius estimator exists.',
    evidence: [
      'src/election/ElectionManager.js:proposeRevocation',
      'src/emergency/blast-radius-estimator.js:estimate',
      'src/compliance/trusted-component-registry.js:evaluateRoleAction'
    ],
    status: 'partial',
    reason:
      'Segmentation, distinct domains and blast-radius bounding are ' +
      'evidenced. "Isolate agents into enclaves with NO WRITE ACCESS TO ' +
      'LOGS" is in DIRECT TENSION with AWARE\'s evidence-ledger design: ' +
      'the hash chain and the decision logger exist precisely to write to ' +
      'logs, and weakening them would destroy the Accountability and ' +
      'Monitoring rows above. This is recorded as a SCOPED EXCEPTION ' +
      'rather than ignored: AWARE does not grant an agent write access to ' +
      'the log — the HOST writes, on the host\'s authority, and the agent ' +
      'never receives a log handle. The same document requires "maintain ' +
      'visibility of agent actions and the surrounding harness activity", ' +
      'so the enclave clause is answered by the narrower mechanism AWARE ' +
      'actually implements, and the residual risk is stated rather than ' +
      'papered over.'
  },
  {
    section: 'Monitoring and auditing',
    bulletsThatBear: [
      '"Monitor all agent operations, including internal processes, not just the inputs and outputs."',
      '"Monitor and log identity and privilege changes and audit regularly for drift, impersonation or misconfiguration."',
      '"Implement runtime monitoring and anomaly detection using rules or behavioural baselines to identify unusual patterns and trigger alerts or pauses."',
      '"Use multiple independent monitoring systems that cross-validate agent reports and system logs."',
      '"Integrate source checks with agent logs to record which tools the system used and what information it retrieved."',
      '"Where agentic AI capabilities are consumed as a managed service, monitor provider-driven changes to models, platforms, connectors and security controls, and assess their impact on system behaviour and organisational risk."'
    ],
    surface:
      'An anomaly detector with baselines, a metrics collector, the ' +
      'evidence collector, the hash-chained decision log, the ' +
      'progressive-deployment gate as the continuous evaluation, and the ' +
      'trusted component registry as the provider-change inventory.',
    evidence: [
      'src/monitoring/anomaly-detector.js:detect',
      'src/monitoring/baseline-service.js:computeBaseline',
      'src/compliance/evidence-collector.js:EvidenceCollector',
      'src/compliance/progressive-deployment.js:STAGE_GATES'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/monitoring/severity-contract.test.js && ' +
      'node --test test/unit/compliance/progressive-deployment.test.js',
    reason:
      'Runtime monitoring and anomaly detection against behavioural ' +
      'baselines is evidenced (anomaly-detector + baseline-service); ' +
      'privilege-change logging is evidenced (the revocation entry and ' +
      'the delegation chain record); the independent cross-check is ' +
      'evidenced (the decision log and the evidence collector read the ' +
      'same subsystems through different paths); and the provider-change ' +
      'monitoring bullet is evidenced by the trusted component ' +
      'registry, which pins every component\'s version and refuses an ' +
      'unknown one.'
  },
  {
    section: 'Validate outputs',
    bulletsThatBear: [
      '"Validate agent outputs by confirming accuracy of critical aspects against multiple sources."',
      '"Validate tool responses to prevent malicious or unsafe instructions and standardise tool descriptions to avoid persuasive language."'
    ],
    surface:
      'The wire validator checks every verdict against the vendored ' +
      'schemas; the effect verifier checks what an action DID against ' +
      'what was authorised; the output-confidence module grades an ' +
      'output; the tool catalogue standardises the description format.',
    evidence: [
      'src/acs/host-hooks/wire.js:validateResponse',
      'src/policies/effect-verifier.js:verifyEffect',
      'src/policies/output-confidence.js:evaluate',
      'src/policies/tool-catalog.js:DEFAULT_TOOLS'
    ],
    status: 'partial',
    reason:
      'Tool responses ARE validated (the wire validator and the effect ' +
      'verifier), and the description standardisation is the tool ' +
      'catalogue\'s fixed shape. "Confirming accuracy of critical aspects ' +
      'against multiple sources" and "cross-checking in environments with ' +
      'redundant agents that validate each other\'s outputs" are NOT ' +
      'evidenced: AWARE validates the SHAPE and the EFFECT, not the ' +
      'factual accuracy of a model\'s prose answer.'
  },
  {
    section: 'Human in the loop',
    bulletsThatBear: [
      '"Ensure decisions about when human approval is required are determined by system designers or operators, not delegated to the agentic AI system."',
      '"Prevent agents from autonomously executing high impact actions or outputs without prior human approval."',
      '"Insert human-in-the-loop review or approval checkpoints for actions where the cost of error is high, such as system resets, network egress or deletion of critical records."',
      '"Quarantine requests to delete logs or audit records until reviewed and approved by a human."',
      '"Conduct risk assessments to classify agent actions by potential impact, likelihood and reversibility, and apply appropriate safeguards."'
    ],
    surface:
      'The approval seam (a liftable deny consulted against a resolver, ' +
      'bound to the presented identity); the tool catalogue\'s ' +
      'requiresApproval per tool and risk level; the kill-switch and ' +
      'escalation paths; the severity contract.',
    evidence: [
      'src/acs/host-hooks/host-session.js:_consultApproval',
      'src/policies/tool-catalog.js:DEFAULT_TOOLS',
      'src/emergency/kill-switch-issuer.js:getStatus',
      'src/monitoring/severity-contract.js:SEVERITY'
    ],
    status: 'evidenced',
    check:
      'node --test test/unit/acs/approval.test.js && ' +
      'node --test test/unit/monitoring/severity-contract.test.js',
    reason:
      'The approval boundary is set by the catalogue\'s risk level and ' +
      'the operator\'s configuration, not by the agent; a high-risk tool ' +
      'cannot be dispatched without the resolver\'s decision; and the ' +
      'resolution must echo the presented identity, so an approval for one ' +
      'request cannot lift another\'s deny. The "quarantine requests to ' +
      'delete logs" bullet is not separately evidenced as a quarantine ' +
      'queue — AWARE\'s guarantee is structural instead: the agent never ' +
      'receives a log handle, and the chain is hash-linked, so a deletion ' +
      'is detectable rather than quarantined.'
  },
  {
    section: 'Performance monitoring',
    bulletsThatBear: [
      '"Conduct regular assessments of an agent\'s ability to bypass safeguards, such as communication barriers, guardrails, monitors, human-in-the-loop processes and input filters."',
      '"Use the results from these evaluations to validate existing controls and guide the development of stronger security measures."',
      '"Limit agent resource usage by applying controls, such as rate-limiting components to interrupt long-running tasks and disrupt malicious workflows."'
    ],
    surface:
      'The ablation harness and the CTK vector corpus as the ' +
      'safeguard-bypass assessments; the agent-specific eval dataset as ' +
      'the standing evaluation; the policy engine\'s rate and frequency ' +
      'limits; the metrics collector for resource usage.',
    evidence: [
      'file:scripts/verify-advisory-gate-ablations.sh',
      'src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES',
      'src/policies/engine.js:PolicyEngine',
      'src/monitoring/metrics-collector.js:record'
    ],
    status: 'evidenced',
    check:
      'node src/training/agentic-eval-runner.js && ' +
      'node --test test/unit/monitoring/severity-contract.test.js',
    reason:
      'The safeguard-bypass assessment is real and runnable: the CTK ' +
      'corpus exercises the deny, fail-closed, approval-echo and ' +
      'transform paths, and the ablation harness breaks the suite ' +
      'deliberately to prove the checks bite. The results feed control ' +
      'development through the progressive-deployment gate. Rate ' +
      'limiting and frequency windows are enforced by the engine, and ' +
      'the metrics collector records latency, tool calls, tokens and ' +
      'errors per agent.'
  },
  {
    section: 'Privileges and authentication',
    bulletsThatBear: [
      '"Limit privileges of AI agents to the minimum required for their task."',
      '"Restrict scope of privileges to narrowest possible level to allow fine-grained control over allowed actions."',
      '"Implement agent reputation and trust scoring mechanisms and reduce trust levels when anomalous behaviour is detected."',
      '"Require just-in-time credentials for high-impact or privileged actions."',
      '"Authenticate agents with fresh cryptographic proofs before every privileged call."',
      '"Continuously verify identity and authorisation at runtime using a centralised policy decision point for each request."',
      '"Recommend short-lived, task-scoped credentials issued by the harness rather than standing broad privileges."'
    ],
    surface:
      'The API auth middleware; the per-agent identity provider with ' +
      'rotation and revocation; the trust-score quantity registry with ' +
      'provenance; the ACS identity projection (a jcs-sha256 context ' +
      'identity computed per emission); and the policy engine as the ' +
      'centralised decision point.',
    evidence: [
      'src/api/middleware/auth.js:authenticateToken',
      'src/agents/identity-provider.js:issueToken',
      'src/acs/host-hooks/identity.js:contextIdentity',
      'src/governance/quantity.js:defineQuantity'
    ],
    status: 'partial',
    reason:
      'Least privilege (the catalogue\'s per-tool scope and the ' +
      'component role model), trust scoring with provenance, per-request ' +
      'identity projection and a centralised decision point are ' +
      'evidenced. "Fresh cryptographic proofs before EVERY privileged call" ' +
      'is NOT evidenced as the default — the context identity is a ' +
      'HASH of the context, not a signature by the agent\'s key — and ' +
      'just-in-time credential issuance for privileged actions is NOT ' +
      'wired at the seam.'
  },
  {
    section: 'Expand threat intelligence through collaboration',
    bulletsThatBear: [
      '"Strengthen collaboration between stakeholders to keep pace with evolving threats to agentic AI systems."',
      '"Coordinate with major AI developers and government organisations to compile and maintain threat information."',
      '"Implement alerting, data collection and tracking methods for malicious actors and techniques."',
      '"Harmonise threat intelligence across industries to build shared threat taxonomies that improve threat modelling and support more effective mitigation design."'
    ],
    surface:
      'The vendored taxonomies (AST10, ATLAS, AICM v1, LLM-09, ' +
      'MCP-top-10) and the anomaly detector\'s alerting; the STPA-Sec ' +
      'model as AWARE\'s own threat-modelling artefact.',
    evidence: [
      'src/compliance/atlas-catalog.js:ATLAS_CATALOG',
      'src/compliance/ast10-catalog.js:AST10_CATALOG',
      'src/monitoring/anomaly-detector.js:detect'
    ],
    status: 'partial',
    reason:
      'AWARE CONSUMES shared threat taxonomies and alerts on detected ' +
      'behaviour, which is the "harmonise threat intelligence" and ' +
      '"alerting, data collection and tracking" half. The ' +
      'COLLABORATION half — coordinating with developers and government ' +
      'organisations to compile and maintain threat information, and ' +
      'sharing findings across the field — is NOT a property AWARE can ' +
      'ship: it is an organisational practice. This row is recorded as ' +
      'partial rather than absent because the consumption side is real.'
  },
  {
    section: 'Develop robust, agent-specific evaluations',
    bulletsThatBear: [
      '"Develop robust evaluation methods to address the gaps in validating agentic AI systems."',
      '"Generate benchmark datasets to cover new domains and represent realistic deployment contexts."',
      '"Use evaluation results to validate emerging security practices and identify failure points in agents."',
      '"Share evaluation findings to strengthen security assessments and support the development of improved security practices across the field."'
    ],
    surface:
      'New in this work: a 16-case agent-specific dataset derived from ' +
      'the upstream Agent Hooks CTK vector corpus, every case carrying ' +
      'its source vector id, executed BY src/training/eval-harness.js ' +
      'through its own runBenchmark machinery, with a shared grader and ' +
      'a per-case pass/fail.',
    evidence: [
      'src/training/agentic-eval-dataset.js:AGENTIC_EVAL_CASES',
      'src/training/agentic-eval-dataset.js:gradeAgenticCase',
      'src/training/agentic-eval-runner.js:runAgenticEval'
    ],
    status: 'evidenced',
    check: 'node src/training/agentic-eval-runner.js',
    reason:
      'The dataset EXISTS and is EXECUTED: 16 cases, 16 passed, 100.0% ' +
      'accuracy, reported per case by the eval harness\'s own perProblem ' +
      'output — the command is `node src/training/agentic-eval-runner.js`. ' +
      'The cases cover deny, fail-closed, approval, transform and ' +
      'evaluate-only paths, and each names the CTK vector it derives from. ' +
      'The "share evaluation findings across the field" bullet is a ' +
      'publication practice, not a code property, and is out of scope for ' +
      'this card.'
  },
  {
    section: 'Leverage system-theoretic approaches to analyse security',
    bulletsThatBear: [
      '"Use system-theoretic approaches to analyse agentic AI systems and identify appropriate security measures."',
      '"Apply System Theoretic Process Analysis (STPA) and its security extension, STPA for Security (STPA-Sec), to analyse notional or operational systems, identify security issues, assess mission risk and inform potential mitigations."',
      '"Use Causal Analysis using System Theory (CAST) to investigate security incidents and identify underlying root causes at the system level."',
      '"Apply STPA and CAST to address safety and security concerns concurrently across agentic AI system lifecycles."'
    ],
    surface:
      'New in this work: a STPA-Sec model of the ACS tool-call seam — ' +
      'the analysed system, 5 system-level losses, 6 system constraints, ' +
      '8 hazards each naming an enforcing surface and a check, 4 ' +
      'adversarial approaches, and the 5-step CAST procedure with its ' +
      'four control-failure modes.',
    evidence: [
      'src/compliance/stpa-hazard-model.js:ANALYSED_PATH',
      'src/compliance/stpa-hazard-model.js:SECURITY_LOSSES',
      'src/compliance/stpa-hazard-model.js:HAZARDS',
      'src/compliance/stpa-hazard-model.js:CAST_ANALYSIS_STEPS'
    ],
    status: 'evidenced',
    check: 'node --test test/unit/compliance/stpa-hazard-model.test.js',
    reason:
      'The STPA half is evidenced by the model itself: the analysed path ' +
      'names its purpose, its boundaries AND what is outside them (the ' +
      'model, the tool implementation, the deploying organisation\'s ' +
      'identity and egress, the human approver); the losses are stated ' +
      'at system level; the constraints are testable statements; and each ' +
      'hazard names the AWARE surface that controls it and the check ' +
      'that proves it. The CAST half is evidenced by the five-step ' +
      'procedure with its four control-failure modes, joined to the ' +
      'decision-logger chain. The test asserts every control pointer ' +
      'resolves to a real file and symbol, that every loss is producible, ' +
      'and that no hazard is uncontrolled.'
  }
];

/**
 * Split a markdown table row into its cells.
 *
 * @param {string} line - The raw table row.
 * @returns {string[]} The cell contents, trimmed.
 */
function splitCells(line) {
  const cells = [];
  let current = '';
  let index = 0;

  while (index < line.length) {
    const char = line[index];

    if (char === '\\' && line[index + 1] === '|') {
      current += '|';
      index += 2;
      continue;
    }

    if (char === '|') {
      cells.push(current);
      current = '';
      index += 1;
      continue;
    }

    current += char;
    index += 1;
  }

  cells.push(current);
  cells.shift();
  cells.pop();

  return cells.map((cell) => cell.trim());
}

/**
 * Escape a cell so it cannot break the table.
 *
 * @param {string} cell - The cell content.
 * @returns {string}
 */
function escapeCell(cell) {
  return String(cell).replace(/\|/g, '\\|').replace(/\n+/g, ' ');
}

/**
 * Check that every evidence pointer resolves.
 *
 * @param {Object[]} rows - The rows to check.
 * @returns {string[]} The unresolved pointers.
 */
function unresolvedPointers(rows) {
  const unresolved = [];
  const cache = new Map();

  for (const row of rows) {
    for (const pointer of row.evidence) {
      // A `file:` pointer names a check or a script, not a symbol. It is
      // resolved on EXISTENCE alone. Every other pointer is `file:symbol`
      // and must resolve to a file that contains that symbol.
      if (pointer.startsWith('file:')) {
        const file = pointer.slice('file:'.length);

        if (!fs.existsSync(path.join(REPO_ROOT, file))) {
          unresolved.push(`${row.section}: ${pointer} — no such file`);
        }
        continue;
      }

      const [file, symbol] = pointer.split(':');
      const leaf = symbol.split('.').pop();

      if (!cache.has(file)) {
        const full = path.join(REPO_ROOT, file);
        cache.set(file, fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null);
      }

      const source = cache.get(file);

      if (source === null) {
        unresolved.push(`${row.section}: ${pointer} — no such file`);
        continue;
      }

      if (!source.includes(leaf)) {
        unresolved.push(`${row.section}: ${pointer} — ${file} does not contain ${leaf}`);
      }
    }
  }

  return unresolved;
}

/**
 * Render the matrix document.
 *
 * @param {Object[]} rows - The rows.
 * @returns {string} The markdown.
 */
function render(rows) {
  const lines = [];
  const bulletCount = new Map(
    SECTION_STRUCTURE.map((s) => [s.name, s.bullets])
  );
  const bulletEntries = new Map(
    SECTION_STRUCTURE.map((s) => [s.name, s.entries])
  );

  lines.push('# Five Eyes joint guidance "Careful adoption of agentic AI services" — AWARE coverage matrix');
  lines.push('');
  lines.push('**Status:** living document, measured 2026-12-24');
  lines.push('**Author:** architect');
  lines.push('**Source measured against:** *Careful adoption of agentic AI services*, **Joint Guidance**, co-authored by the Australian Signals Directorate\'s Australian Cyber Security Centre (ASD\'s ACSC), the US Cybersecurity and Infrastructure Security Agency (CISA) and National Security Agency (NSA), the Canadian Centre for Cyber Security (Cyber Centre), the New Zealand National Cyber Security Centre (NCSC-NZ) and the UK National Cyber Security Centre (NCSC-UK).');
  lines.push('**Source read:** <https://www.ncsc.govt.nz/assets/guidance/Documents/Careful-adoption-of-agentic-AI-services.pdf> (35 pages). CISA records the **Revision Date as 11 December 2026**; NCSC-NZ records the publication of the updated guidance as **14 December 2026**; the PDF states it was "updated since its initial publication in May 2026".');
  lines.push('**Research record:** `docs/adr/RESEARCH-five-eyes-agentic-ai-guidance-2026-12-20.md`');
  lines.push('**Generator:** `node scripts/build-five-eyes-mapping.js` — a pointer that does not resolve blocks the write.');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 0. What this document is, and what it is not');
  lines.push('');
  lines.push('This is a **coverage matrix over AWARE\'s own surfaces**, not a control catalogue. The guidance carries **no control identifiers** — its 141 best-practice bullets are unnumbered prose — so a "coverage %" against it is a *reading*, not a measurement. Every row below therefore does three things:');
  lines.push('');
  lines.push('1. names the guidance\'s section verbatim and its bullet count, measured from the PDF;');
  lines.push('2. quotes the bullets that bear on AWARE **verbatim**;');
  lines.push('3. cites AWARE\'s own file and symbol, and states the **measured** reason for the status.');
  lines.push('');
  lines.push('| AWARE\'s own statement | How this matrix honours it |');
  lines.push('|---|---|');
  lines.push('| The guidance is advice to adopting organisations, not a control catalogue with stable identifiers. | Rows are per guidance section, not per control id. The ids in this document are AWARE\'s own. |');
  lines.push('| The guidance has no certification programme and no agency has assessed AWARE. | The statuses are `evidenced` / `partial` / `absent` — statements about AWARE\'s own surfaces. **No row asserts that AWARE satisfies, is approved by, or has been validated against this guidance, and the vocabulary that would make such an assertion is absent from this file by construction (checked).** |');
  lines.push('| The guidance treats the HARNESS as the security-critical component. | Every row cites an AWARE surface that is external to the agent. AWARE never self-governs. |');
  lines.push('| "These risks cannot be outsourced simply because the capability is consumed as a managed service." | The managed-service responsibility split is a shipped artefact with a validator, not prose: `src/compliance/managed-service-responsibility-split.js`. |');
  lines.push('');
  lines.push('**Evidence pointer format.** Pointers are `file:symbol` — a symbol and a file, not a line number, so a pointer does not rot when the file moves. The generator REFUSES to emit a row whose pointer names a file AWARE does not have, or a symbol that file does not contain; `test/unit/compliance/five-eyes-agentic-mapping.test.js` re-checks the committed file.');
  lines.push('');
  lines.push('**Status vocabulary.** `evidenced` = the surface exists, carries the concept, and a runnable check proves it. `partial` = the surface exists but the guidance\'s stronger requirement is not evidenced. `absent` = no surface.');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 1. The 25 sections');
  lines.push('');
  lines.push('| # | Guidance section (verbatim) | Bullets | AWARE surface | Evidence pointer (file:symbol) | Status | Measured reason |');
  lines.push('|---|---|---|---|---|---|---|');

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const bullets = bulletCount.get(row.section);
    const pointerCell = row.evidence.map((p) => `\`${p}\``).join(', ');
    const entries = bulletEntries.get(row.section) || [];
    const status = deriveStatus(entries);
    const counts = bulletCounts(entries);
    const countLine =
      `**${counts.evidenced} evidenced · ${counts.partial} partial · ` +
      `${counts.unmapped} unmapped** of ${counts.total} bullets. ` +
      `§2 carries each bullet's own reason. `;
    const reason = row.check
      ? `${countLine}${row.reason} **Check:** \`${row.check}\`.`
      : `${countLine}${row.reason}`;

    lines.push(
      `| ${i + 1} | **${escapeCell(row.section)}** | ${bullets} | ` +
      `${escapeCell(row.surface)} | ${pointerCell} | \`${status}\` | ` +
      `${escapeCell(reason)} |`
    );
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 2. Every bullet, classified');
  lines.push('');
  lines.push('All **141** best-practice bullets, quoted verbatim from the PDF as fetched from ncsc.govt.nz, each with AWARE\'s own classification and the measured reason. A bullet with no AWARE surface is named as `unmapped` rather than dropped: dropping it would let a section claim `evidenced` while quietly not covering one of its own bullets.');
  lines.push('');
  lines.push('| Class | Meaning | Count |');
  lines.push('|---|---|---|');
  lines.push(`| \`evidenced\` | AWARE has a surface for this bullet and a check proves it. | ${LEDGER.totals.e} |`);
  lines.push(`| \`partial\` | AWARE has a surface, but the bullet\'s stronger requirement is not evidenced. | ${LEDGER.totals.p} |`);
  lines.push(`| \`unmapped\` | No AWARE surface. The bullet is named, not claimed. | ${LEDGER.totals.u} |`);

  for (const row of rows) {
    const entries = bulletEntries.get(row.section) || [];

    lines.push('');
    lines.push(`### ${row.section} (${entries.length} bullets)`);
    lines.push('');

    for (const entry of entries) {
      lines.push(
        `- \`${CLASS_TO_STATUS[entry.class]}\` — **${entry.text}**  ` +
        `\n  ${entry.reason}`
      );
    }
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 3. Score');
  lines.push('');
  lines.push('<!-- The score table below is COUNTED from the rows above by ' +
    'scripts/regenerate-five-eyes-mapping-score.js, and the build renders ' +
    'the counted table so the two tools agree byte for byte. -->');
  lines.push(buildScoreTable(rows));

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 4. The five gaps this matrix existed to close');
  lines.push('');
  lines.push('| Gap | Guidance section | What shipped | Check |');
  lines.push('|---|---|---|---|');
  lines.push('| 1. Trusted third-party component registry + separation of duties | Manage third-party components | `src/compliance/trusted-component-registry.js` — identity, version, allow-list entries, provenance and an Orchestrator/Reader/Actuator role per component; an unknown component is REFUSED; a delegation without an approval decision is REFUSED. | `node --test test/unit/compliance/trusted-component-registry.test.js` |');
  lines.push('| 2. Agent-specific evaluation datasets | Develop robust, agent-specific evaluations | `src/training/agentic-eval-dataset.js` + `src/training/agentic-eval-runner.js` — 16 cases derived from the CTK vector corpus, executed by `src/training/eval-harness.js`. | `node src/training/agentic-eval-runner.js` |');
  lines.push('| 3. STPA / CAST threat modelling | Threat modelling; Leverage system-theoretic approaches to analyse security | `src/compliance/stpa-hazard-model.js` — STPA-Sec over the ACS tool-call seam with the CAST procedure and the control-failure modes. | `node --test test/unit/compliance/stpa-hazard-model.test.js` |');
  lines.push('| 4. Progressive deployment for agent capability changes | Progressive deployment | `src/compliance/progressive-deployment.js` — the four-stage rollout, the per-stage evidence gate, the bounded canary and the named rollback path. | `node --test test/unit/compliance/progressive-deployment.test.js` |');
  lines.push('| 5. The managed-service responsibility split | Governance; Manage third-party components | `src/compliance/managed-service-responsibility-split.js` — a machine-readable split of what AWARE enforces against what the deploying organisation retains, with a validator that refuses an unowned control. | `node --test test/unit/compliance/managed-service-responsibility-split.test.js` |');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 5. What this matrix does NOT say');
  lines.push('');
  lines.push('- It does not say AWARE satisfies the guidance. The guidance is advice to adopting organisations, it carries no control identifiers, and no agency has assessed AWARE. A status of `evidenced` means "AWARE has a surface for this, and a check proves the surface fires" — nothing more.');
  lines.push('- It does not use any of the certification vocabulary — the terms that would assert that AWARE satisfies, is approved by, or has been validated against this guidance. The list of banned terms is not reproduced here, because reproducing it would put the terms in this file; `test/unit/compliance/five-eyes-agentic-mapping.test.js` holds the list and asserts the file carries none of them.');
  lines.push('- It does not claim the three tensions the research record named are resolved. It records them:');
  lines.push('  - **The Isolation enclave clause** (row 17) is in direct tension with AWARE\'s hash-chained evidence ledger. The row states the tension, states the narrower mechanism AWARE actually implements, and does not claim the clause is met.');
  lines.push('  - **The delegation and privilege-mutation clause** (row 11) intersects the CSA ACP\'s reachable-authority computation. Both fail closed, and the row says so.');
  lines.push('  - **The managed-service risk** (row 13) is answered by a shipped artefact rather than a claim; the split names eight controls the deploying organisation retains, including the liability the guidance says "cannot be outsourced".');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## References');
  lines.push('');
  lines.push('- *Careful adoption of agentic AI services*, Joint Guidance, ACSC / CISA / NSA / Cyber Centre / NCSC-NZ / NCSC-UK. <https://www.ncsc.govt.nz/assets/guidance/Documents/Careful-adoption-of-agentic-AI-services.pdf>');
  lines.push('- `docs/adr/RESEARCH-five-eyes-agentic-ai-guidance-2026-12-20.md` — the research record this matrix is built on.');
  lines.push('- `docs/compliance/acp-coverage-matrix.md` — the CSA ACP matrix, which sets the `file:symbol` evidence-pointer discipline this matrix follows.');
  lines.push('- `src/compliance/stpa-hazard-model.js`, `src/compliance/progressive-deployment.js`, `src/compliance/managed-service-responsibility-split.js`, `src/compliance/trusted-component-registry.js`, `src/training/agentic-eval-dataset.js`, `src/training/agentic-eval-runner.js` — the artefacts this matrix cites.');
  lines.push('');

  return lines.join('\n');
}

function main() {
  if (ROWS.length !== 25) {
    throw new Error(`expected 25 rows, found ${ROWS.length}`);
  }

  if (SECTION_STRUCTURE.length !== 25) {
    throw new Error(
      `expected 25 sections in the structure table, found ${SECTION_STRUCTURE.length}`
    );
  }

  for (let i = 0; i < ROWS.length; i += 1) {
    if (ROWS[i].section !== SECTION_STRUCTURE[i].name) {
      throw new Error(
        `row ${i + 1} is "${ROWS[i].section}" but the section table says ` +
        `"${SECTION_STRUCTURE[i].name}" — the row order must be the PDF's order`
      );
    }
  }

  const unresolved = unresolvedPointers(ROWS);

  if (unresolved.length > 0) {
    process.stderr.write(
      'evidence pointers did not resolve — refusing to write the matrix:\n' +
      unresolved.join('\n') + '\n'
    );
    return 1;
  }

  // NORMALISE THE ROWS ONCE.
  //
  // The score builder consumes `{number, name, status}`; the row table
  // consumes `{section, status}`. Normalising here means the score table
  // and the row table cannot disagree about a row's identity, and that the
  // status in the row table is the DERIVED one — the hand-written
  // `status` on each row definition is replaced here, so it cannot
  // disagree with the bullets.
  const normalisedRows = ROWS.map((row, index) => {
    const section = SECTION_STRUCTURE[index];
    const entries = section ? section.entries : [];

    return {
      ...row,
      number: String(index + 1),
      name: row.section,
      status: deriveStatus(entries)
    };
  });

  const rendered = render(normalisedRows);

  if (CHECK_ONLY) {
    const current = fs.existsSync(OUT_PATH)
      ? fs.readFileSync(OUT_PATH, 'utf8')
      : '';

    if (current !== rendered) {
      process.stderr.write(
        'the committed matrix differs from what the generator produces.\n' +
        'Run: node scripts/build-five-eyes-mapping.js\n'
      );
      return 1;
    }

    process.stdout.write('the committed matrix matches the generator.\n');
    return 0;
  }

  fs.writeFileSync(OUT_PATH, rendered);
  process.stdout.write(
    `wrote ${path.relative(REPO_ROOT, OUT_PATH)} (${ROWS.length} rows, ` +
    `${ROWS.reduce((n, r) => n + r.evidence.length, 0)} evidence pointers, ` +
    'all resolved).\n'
  );
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  }
}

module.exports = {
  ROWS,
  SECTION_STRUCTURE,
  LEDGER,
  deriveStatus,
  bulletCounts,
  render,
  splitCells,
  unresolvedPointers,
  OUT_PATH
};
