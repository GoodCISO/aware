// src/compliance/auto-detector.js
// Fully auto-detected compliance assessment.
//
// Every catalogue control gets a detector: control category, keywords
// and mapped AWARE components select evidence domains, and each domain
// is scored from live runtime/repository signals (agent registry,
// policy store, hash-chained audit log, alerts, sr2am observations,
// diary/history aggregates, auth/kill-switch config, monitoring,
// compliance catalogues, docs, tests, capability modules). No control
// is left NOT_ASSESSED merely because a human has not recorded an
// assessment: absence of evidence auto-detects as NON_COMPLIANT, weak
// evidence as PARTIAL, strong evidence as COMPLIANT.
//
// Honesty limits, enforced in code:
//   * A manual admin assessment always overrides the auto result.
//   * Organisation/process/physical controls (governance, human
//     oversight, training, third parties, data-centre/physical) are
//     capped at PARTIAL on software evidence alone — AWARE can evidence
//     its own surface, not an organisation's behaviour.
//   * Advisory (Tier D) frameworks get a coverage class
//     (mapped/partial/gap), never a compliance status or score.
//   * Every result carries its evidence and its gaps, so a reader can
//     see exactly which signals produced the status.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..', '..');
const CACHE_MS = 30_000;
let signalCache = { at: 0, signals: null };

function dataDir() {
  return process.env.AWARE_DATA_DIR
    || path.join(os.homedir(), '.aware', 'data');
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function countJsonl(file) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    let count = 0; let last = null;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      count += 1;
      try { last = JSON.parse(line); } catch { /* count anyway */ }
    }
    return { count, last };
  } catch { return { count: 0, last: null }; }
}

function exists(rel) {
  try { return fs.existsSync(path.join(REPO_ROOT, rel)); } catch { return false; }
}

function countFiles(rel, suffix) {
  try {
    let n = 0;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
        else if (!suffix || entry.name.endsWith(suffix)) n += 1;
      }
    };
    walk(path.join(REPO_ROOT, rel));
    return n;
  } catch { return 0; }
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * Live signals. Each: { strength 0..1, evidence } — strength is how
 * strongly the signal evidences a working control surface, not a
 * claim that any particular control is satisfied.
 */
function collectSignals(overrides = null) {
  if (!overrides && signalCache.signals
      && Date.now() - signalCache.at < CACHE_MS) {
    return signalCache.signals;
  }
  const dir = dataDir();
  const signals = {};
  const set = (id, strength, evidence) => {
    signals[id] = { strength: clamp01(strength), evidence };
  };

  // Agent registry (framework-agnostic: any source/framework).
  const registry = readJson(path.join(REPO_ROOT, 'src/data/agents.json'))
    || readJson(path.join(dir, 'agents.json')) || { agents: [] };
  const agents = Array.isArray(registry) ? registry : (registry.agents || []);
  const active = agents.filter((a) => (a.state || a.status) === 'active').length;
  const sources = [...new Set(agents.map((a) => a.metadata?.source).filter(Boolean))];
  set('registry', agents.length ? 1 : 0,
    `${agents.length} registered agents (${active} active)${sources.length ? `, sources: ${sources.join(', ')}` : ''}`);
  const withCaps = agents.filter((a) => (a.capabilities || []).length).length;
  set('capabilities', agents.length ? withCaps / agents.length : 0,
    `${withCaps}/${agents.length} agents declare capabilities`);

  // Users / auth.
  const users = readJson(path.join(REPO_ROOT, 'src/data/users.json'));
  const userList = Array.isArray(users) ? users : (users?.users || []);
  set('users', userList.length ? 1 : 0, `${userList.length} local user account(s)`);
  let authRequired = null; let killSwitch = null;
  try {
    const config = require('../config/index.cjs');
    const gw = (config.snapshot ? config.snapshot() : {}).gateway || {};
    authRequired = gw.authRequired !== false;
    killSwitch = gw.killSwitch === true;
  } catch { /* config unreadable: signals stay weak */ }
  set('auth', authRequired === true ? 1 : authRequired === false ? 0.2 : 0.4,
    authRequired === null ? 'auth config unreadable'
      : `gateway authRequired=${authRequired}`);
  set('killSwitch', killSwitch ? 1 : exists('src/kill-switch/index.js') ? 0.6 : 0,
    killSwitch ? 'kill switch armed in config'
      : 'kill-switch module present, not armed in gateway config');

  // Policies / constraints.
  let policyTotal = 0; let policyEnabled = 0;
  try {
    const { getPolicyStore } = require('../policies/store');
    const stats = getPolicyStore().getStats();
    policyTotal = stats.total ?? stats.count ?? 0;
    policyEnabled = stats.enabledPolicies ?? 0;
  } catch { /* store unavailable */ }
  set('policies', policyEnabled > 0 ? 1 : policyTotal > 0 ? 0.6
    : exists('src/policies/engine.js') ? 0.35 : 0,
  `${policyEnabled}/${policyTotal} policies enabled (engine ${exists('src/policies/engine.js') ? 'present' : 'absent'})`);
  set('shadowDetection', exists('src/policies/shadow-detector.js') ? 0.8 : 0,
    'shadow-detector module present');
  set('credentialClassifier', exists('src/policies/credential-classifier.js') ? 0.8 : 0,
    'credential-classifier module present');

  // Audit chain + producer freshness.
  const audit = countJsonl(path.join(dir, 'audit', 'decision-chain.jsonl'));
  set('auditChain', audit.count > 0 ? 1 : 0.3,
    `${audit.count} hash-chained audit entries`);
  let producerFresh = 0; let producerLabel = 'producer state absent';
  try {
    const { producerFreshness } = require('../api/services/producer-state');
    const fresh = producerFreshness();
    producerLabel = fresh.label;
    if (fresh.lastRunAt) {
      const ageMs = Date.now() - Date.parse(fresh.lastRunAt);
      producerFresh = ageMs < 15 * 60_000 ? 1 : ageMs < 24 * 3600_000 ? 0.6 : 0.3;
    }
  } catch { /* freshness unavailable */ }
  set('producer', producerFresh, producerLabel);

  // Alerts.
  const alerts = countJsonl(path.join(dir, 'alerts.jsonl'));
  set('alerts', producerFresh > 0 ? 0.9 : alerts.count ? 0.6 : 0.3,
    `${alerts.count} recorded alerts, producer-fed`);

  // Observations / trust / diary / history (framework-agnostic).
  const obs = readJson(path.join(dir, 'observations-summary.json'));
  const obsRows = obs?.agents || [];
  const frameworks = [...new Set(obsRows.map((r) => r.framework).filter(Boolean))];
  const resolved = obsRows.reduce((a, r) => a + (r.success || 0) + (r.failure || 0), 0);
  set('observations', resolved > 0 ? 1 : 0,
    `${resolved.toLocaleString()} resolved observations across ${frameworks.length} framework(s): ${frameworks.join(', ') || 'none'}`);
  const diary = countJsonl(path.join(dir, 'diary.jsonl'));
  set('diary', diary.count > 0 ? 0.9 : 0.2, `${diary.count} diary/operator entries`);
  const history = readJson(path.join(dir, 'history-summary.json'));
  set('history', history ? 0.9 : 0.2,
    history ? 'history aggregates generated' : 'history summary absent');

  // Monitoring.
  let monitoringStrength = exists('src/monitoring/index.js') ? 0.6 : 0;
  let monitoringEvidence = 'monitoring modules present';
  try {
    const monitoring = require('../monitoring');
    const stats = typeof monitoring.getStats === 'function' ? monitoring.getStats() : null;
    if (stats) {
      monitoringStrength = clamp01(0.4
        + (stats.baselineEstablished ? 0.2 : 0)
        + (stats.anomalyDetectionEnabled ? 0.2 : 0)
        + (stats.metricsCollectionActive ? 0.2 : 0));
      monitoringEvidence = `monitoring stats: baseline=${Boolean(stats.baselineEstablished)}, anomaly=${Boolean(stats.anomalyDetectionEnabled)}, metrics=${Boolean(stats.metricsCollectionActive)}`;
    }
  } catch { /* monitoring unavailable */ }
  set('monitoring', monitoringStrength, monitoringEvidence);

  // Compliance surface itself.
  const catalogues = countFiles('src/compliance', '-catalog.js');
  set('complianceCatalogues', catalogues >= 5 ? 1 : catalogues / 5,
    `${catalogues} compliance catalogues in repo`);
  set('evidenceCollectors', exists('src/compliance/evidence-collector.js') ? 0.9 : 0,
    'evidence collector with scheduled collection present');

  // Docs / governance artefacts.
  const docs = ['SECURITY.md', 'CONTRIBUTING.md', 'LICENSE', 'NOTICE.md',
    'CHANGELOG.md', 'README.md'].filter(exists);
  set('docs', docs.length / 6, `governance docs present: ${docs.join(', ')}`);
  const adrs = countFiles('docs/adr', '.md');
  set('adrs', adrs >= 10 ? 1 : adrs / 10, `${adrs} architecture decision records`);

  // Tests / assurance.
  const tests = countFiles('test/unit', '.test.js');
  set('tests', tests >= 50 ? 1 : tests / 50, `${tests} unit test files`);
  set('secretScanning', exists('.gitleaks.toml') && exists('scripts/hooks/pre-push') ? 1 : 0.3,
    'gitleaks config + pre-push hook present');

  // Capability modules.
  const modules = {
    identityModule: 'src/api/models/Agent.js',
    gatewayModule: 'src/gateway',
    coordinatorModule: 'src/coordinator',
    budgetModule: 'src/budget',
    disclosureModule: 'src/disclosure',
    emergencyModule: 'src/emergency',
    governanceModule: 'src/governance',
    routingModule: 'src/routing',
    trainingModule: 'src/training',
    acsModule: 'src/acs',
    skillScanner: 'src/compliance/skill-scanner.js',
    mcpClassifier: 'src/compliance/mcp-top10-classifier.js',
    sandbox: 'src/policies/sandbox-decision-emitter.js',
    parameterValidator: 'src/policies/parameter-validator.js',
    toolIdentity: 'src/policies/tool-identity.js',
    engineSecret: 'src/engine-secret.js',
  };
  for (const [id, rel] of Object.entries(modules)) {
    set(id, exists(rel) ? 0.85 : 0, `${rel} ${exists(rel) ? 'present' : 'absent'}`);
  }

  // Deployment / resilience artefacts.
  const deploy = ['docker-compose.yml', 'Dockerfile', 'k8s-deployment.yaml']
    .filter(exists);
  set('deployment', deploy.length / 3, `deployment artefacts: ${deploy.join(', ') || 'none'}`);
  set('backup', exists('scripts/backup-aware-watch.sh')
    || countFiles('scripts', 'backup') > 0 ? 0.7 : 0.3,
  'backup tooling checked in scripts/');

  const result = { generatedAt: new Date().toISOString(), signals };
  if (overrides) {
    for (const [id, strength] of Object.entries(overrides)) {
      result.signals[id] = { strength: clamp01(strength), evidence: `override ${id}=${strength}` };
    }
    return result;
  }
  signalCache = { at: Date.now(), signals: result };
  return result;
}

// Evidence domains: weighted signals + optional ceiling for controls
// software evidence alone cannot fully satisfy.
const DOMAINS = {
  governance: { ceiling: 0.74, signals: { docs: 2, adrs: 1, complianceCatalogues: 1, governanceModule: 1, diary: 1 } },
  risk: { ceiling: 0.74, signals: { observations: 2, monitoring: 1, alerts: 1, complianceCatalogues: 1, diary: 1 } },
  identity: { signals: { registry: 2, users: 1, auth: 2, identityModule: 1, toolIdentity: 1 } },
  access: { signals: { auth: 2, policies: 2, users: 1, registry: 1 } },
  audit: { signals: { auditChain: 3, producer: 2, diary: 1, history: 1 } },
  monitoring: { signals: { monitoring: 2, alerts: 2, producer: 1, observations: 1 } },
  incident: { ceiling: 0.9, signals: { alerts: 2, killSwitch: 2, emergencyModule: 1, auditChain: 1 } },
  data: { signals: { disclosureModule: 1, credentialClassifier: 1, secretScanning: 1, auditChain: 1, policies: 1 } },
  encryption: { signals: { engineSecret: 1, credentialClassifier: 1, secretScanning: 1, auth: 1 } },
  model: { signals: { observations: 2, trainingModule: 1, monitoring: 1, registry: 1, diary: 1 } },
  supplyChain: { ceiling: 0.9, signals: { secretScanning: 1, docs: 1, tests: 1, skillScanner: 1, mcpClassifier: 1 } },
  vulnerability: { signals: { tests: 2, secretScanning: 1, shadowDetection: 1, monitoring: 1 } },
  resilience: { ceiling: 0.9, signals: { deployment: 1, backup: 1, coordinatorModule: 1, monitoring: 1, history: 1 } },
  humanOversight: { ceiling: 0.74, signals: { diary: 2, killSwitch: 1, alerts: 1, auditChain: 1 } },
  transparency: { signals: { docs: 1, auditChain: 1, disclosureModule: 1, diary: 1, history: 1 } },
  training: { ceiling: 0.74, signals: { docs: 1, diary: 1, adrs: 1 } },
  thirdParty: { ceiling: 0.74, signals: { docs: 1, complianceCatalogues: 1, secretScanning: 1 } },
  network: { signals: { gatewayModule: 2, auth: 1, routingModule: 1, monitoring: 1 } },
  change: { signals: { tests: 1, adrs: 1, secretScanning: 1, docs: 1 } },
  physical: { ceiling: 0.5, signals: { deployment: 1, docs: 1 } },
  compliance: { signals: { complianceCatalogues: 2, evidenceCollectors: 2, auditChain: 1, docs: 1 } },
  budget: { signals: { budgetModule: 2, observations: 1, monitoring: 1 } },
  interoperability: { signals: { acsModule: 2, gatewayModule: 1, mcpClassifier: 1, docs: 1 } },
  endpoint: { ceiling: 0.74, signals: { registry: 1, auth: 1, monitoring: 1, killSwitch: 1 } },
};

const CATEGORY_DOMAINS = {
  'A&A': ['audit', 'governance'], AIS: ['model', 'vulnerability'],
  BCR: ['resilience'], CCC: ['change', 'supplyChain'],
  CEK: ['encryption'], DCS: ['physical', 'resilience'],
  DSP: ['data'], GRC: ['governance', 'risk', 'compliance'],
  HRS: ['training', 'humanOversight'], 'I&S': ['network', 'resilience'],
  IAM: ['identity', 'access'], IPY: ['interoperability'],
  LOG: ['audit', 'monitoring'], MDS: ['model'],
  SEF: ['incident'], STA: ['supplyChain', 'thirdParty'],
  TVM: ['vulnerability'], UEM: ['endpoint'],
};

const KEYWORD_DOMAINS = [
  [/audit|log|record|trace|accountab/i, 'audit'],
  [/identity|credential|authentication|authoris|authoriz|access control|least privilege|rbac/i, 'identity'],
  [/monitor|detect|anomal|alert|observab/i, 'monitoring'],
  [/incident|response|kill|shutdown|revok|emergency/i, 'incident'],
  [/encrypt|secret|token|key management|cryptograph/i, 'encryption'],
  [/privacy|personal data|data protection|disclosure|redact/i, 'data'],
  [/model|training data|drift|bias|fairness|evaluation/i, 'model'],
  [/supply chain|third.party|vendor|supplier|dependency/i, 'supplyChain'],
  [/vulnerab|penetration|threat|malicious|injection|exploit/i, 'vulnerability'],
  [/resilien|backup|recovery|continuity|availability/i, 'resilience'],
  [/human oversight|human.in.the.loop|operator|approval/i, 'humanOversight'],
  [/transparen|explainab|documentation|disclosure/i, 'transparency'],
  [/training|awareness|competenc/i, 'training'],
  [/governance|policy|policies|oversight|accountability/i, 'governance'],
  [/risk/i, 'risk'],
  [/network|gateway|perimeter/i, 'network'],
  [/change management|version|release/i, 'change'],
  [/physical|data centre|data center|facility/i, 'physical'],
  [/cost|budget|resource consumption|denial of service|unbounded/i, 'budget'],
  [/interoperab|protocol|mcp|tool/i, 'interoperability'],
  [/compliance|assurance|assessment/i, 'compliance'],
];

const COMPONENT_DOMAINS = {
  'compliance-mapping': 'compliance', 'audit-trail': 'audit',
  'agent-registry': 'identity', 'kill-switch': 'incident',
  monitoring: 'monitoring', 'policy-engine': 'access',
  'evidence-collector': 'compliance', diary: 'humanOversight',
  'trust-scoring': 'model', gateway: 'network',
};

function domainsForControl(control) {
  const domains = new Set(CATEGORY_DOMAINS[control.category] || []);
  const text = `${control.id} ${control.categoryName || ''} `
    + `${control.name || ''} ${control.description || ''}`;
  for (const [re, domain] of KEYWORD_DOMAINS) {
    if (re.test(text)) domains.add(domain);
  }
  for (const component of control.awareComponents || []) {
    if (COMPONENT_DOMAINS[component]) domains.add(COMPONENT_DOMAINS[component]);
  }
  if (domains.size === 0) { domains.add('governance'); domains.add('compliance'); }
  return [...domains];
}

/** Score one control against signals. Pure: testable with overrides. */
function classifyControl(control, signalSet) {
  const signals = signalSet.signals || signalSet;
  const domains = domainsForControl(control);
  let weighted = 0; let totalWeight = 0; let ceiling = 1;
  const evidence = []; const gaps = [];
  const seen = new Set();
  for (const domain of domains) {
    const spec = DOMAINS[domain];
    if (!spec) continue;
    if (spec.ceiling) ceiling = Math.min(ceiling, spec.ceiling);
    for (const [signalId, weight] of Object.entries(spec.signals)) {
      if (seen.has(signalId)) continue;
      seen.add(signalId);
      const signal = signals[signalId] || { strength: 0, evidence: `${signalId} not observed` };
      weighted += weight * signal.strength;
      totalWeight += weight;
      if (signal.strength >= 0.5) evidence.push(signal.evidence);
      else gaps.push(signal.evidence);
    }
  }
  const raw = totalWeight ? weighted / totalWeight : 0;
  const score = Math.round(Math.min(raw, ceiling) * 10000) / 10000;
  const status = score >= 0.8 ? 'COMPLIANT'
    : score >= 0.45 ? 'PARTIAL' : 'NON_COMPLIANT';
  return {
    controlId: control.id,
    status,
    score,
    ceiling,
    source: 'auto-detected',
    domains,
    evidence: [...new Set(evidence)],
    gaps: [...new Set(gaps)],
    assessedAt: signalSet.generatedAt || new Date().toISOString(),
  };
}

// Single source of truth for advisory detection: the advisory gate.
const { isAdvisoryFramework: isAdvisory } = require('./advisory-gate');

/**
 * Auto-assess every control in a framework. Manual assessments (Map
 * keyed frameworkId:controlId) override. Advisory frameworks return
 * coverage classes, never compliance statuses.
 */
function autoAssessFramework(framework, controls, manual = new Map(),
  signalSet = collectSignals()) {
  const results = controls.map((control) => {
    const manualAssessment = manual.get(`${framework.id}:${control.id}`);
    if (manualAssessment && !isAdvisory(framework)) {
      return {
        controlId: control.id,
        status: manualAssessment.status,
        score: manualAssessment.status === 'COMPLIANT' ? 1
          : manualAssessment.status === 'PARTIAL' ? 0.5 : 0,
        source: 'manual',
        domains: domainsForControl(control),
        evidence: manualAssessment.evidence || [],
        gaps: [],
        assessedAt: manualAssessment.assessedAt || null,
      };
    }
    const auto = classifyControl(control, signalSet);
    if (isAdvisory(framework)) {
      return {
        ...auto,
        status: undefined,
        coverage: auto.score >= 0.8 ? 'mapped'
          : auto.score >= 0.45 ? 'partial' : 'gap',
      };
    }
    return auto;
  });
  const counts = { COMPLIANT: 0, PARTIAL: 0, NON_COMPLIANT: 0, manual: 0, autoDetected: 0 };
  for (const r of results) {
    if (r.status && counts[r.status] !== undefined) counts[r.status] += 1;
    if (r.source === 'manual') counts.manual += 1; else counts.autoDetected += 1;
  }
  return {
    frameworkId: framework.id,
    advisory: isAdvisory(framework),
    controlsTotal: controls.length,
    controlsAssessed: results.length,
    detectorCoverage: controls.length ? 1 : 0,
    counts,
    results,
    generatedAt: signalSet.generatedAt || new Date().toISOString(),
  };
}

function autoAssessAll(mapper, manual = new Map(), signalSet = collectSignals()) {
  const frameworks = Object.values(mapper.getFrameworks()).map((framework) =>
    autoAssessFramework(framework, mapper.getFrameworkControls(framework.id),
      manual, signalSet));
  const totals = frameworks.reduce((acc, f) => ({
    controls: acc.controls + f.controlsTotal,
    assessed: acc.assessed + f.controlsAssessed,
    autoDetected: acc.autoDetected + f.counts.autoDetected,
    manual: acc.manual + f.counts.manual,
  }), { controls: 0, assessed: 0, autoDetected: 0, manual: 0 });
  return {
    method: 'auto-detected from live runtime/repository signals; '
      + 'manual assessments override; advisory frameworks report coverage only',
    generatedAt: signalSet.generatedAt || new Date().toISOString(),
    detectorCoverage: totals.controls ? totals.assessed / totals.controls : 0,
    totals,
    signals: Object.entries(signalSet.signals || {}).map(([id, s]) => ({
      id, strength: s.strength, evidence: s.evidence,
    })),
    frameworks,
  };
}

module.exports = {
  collectSignals,
  classifyControl,
  domainsForControl,
  autoAssessFramework,
  autoAssessAll,
  DOMAINS,
};
