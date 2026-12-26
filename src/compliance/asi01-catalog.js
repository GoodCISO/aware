// SPDX-License-Identifier: Apache-2.0
// src/compliance/asi01-catalog.js
// OWASP Top 10 for Agentic Applications 2026 (ASI01-ASI10) — GENERATED FILE.
//
// Do not edit by hand — regenerate with:
//   node scripts/regenerate-asi-catalog.js
//   node scripts/regenerate-asi-catalog.js --check   (exit 1 on drift)
//
// Source: OWASP AI Vulnerability Scoring System (AIVSS) v1.0 — 22 December 2026.
//   Repository: https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system
//   Pinned commit: 834b50cc9a4731ca82aff2edb4269c4fe50c1b45
//   Per-class artefacts: calculator/data/asi01.json .. asi10.json
//   SPEC_VERSION 1.0, RUBRIC_VERSION 1.5.0, CALCULATOR_VERSION 1.5.0
//
// WHAT THIS FILE IS
//   AIVSS v1.0 adopts the OWASP Top 10 for Agentic Applications 2026
//   (ASI01-ASI10) as its PRIMARY RISK TAXONOMY. This module carries that
//   taxonomy: for each class, the AIVSS title verbatim, and the upstream
//   exemplar finding's CVSS v4.0 vector/score/band, its Agentic Effect
//   Class, and the five categorical agentic metric values (LC, CP, AP, RH,
//   ES) — all as upstream states them.
//
// WHAT THIS FILE IS NOT
//   - Not an assessment of AWARE. The AWARE-side analysis (which surfaces
//     evidence what, and which do not) is src/compliance/asi-mapper.js.
//   - Not a scoring function. AIVSS scores FINDINGS, per finding_id and
//     path_id; it does not score a product. No number is computed here.
//   - Not a certification. OWASP publishes the calculator and the
//     methodology; it does not assess products against them.
//   - The five metric values are ORDINAL LABELS. No arithmetic is performed
//     on them, here or anywhere else in AWARE.
//
// UPSTREAM LICENCE
//   The AIVSS specification text and lookup tables are CC BY-SA 4.0. The
//   reference calculator, including the bundled calculator/data/asiNN.json
//   exemplars read by the generator, is Apache-2.0. The upstream LICENSE.md
//   states that storing AIVSS metric values, vectors, scores and the
//   specification version used, with attribution, is intended use.
//
// Attribution: OWASP AI Vulnerability Scoring System (AIVSS) project.

'use strict';

/**
 * @typedef {Object} AsiMetricValue
 * @property {string} value  - the ordinal label (LC D|I|M|N|X, CP C|S|N|X,
 *                           AP L|C|N|X, RH D|P|N|X, ES W|M|N|X)
 * @property {string|null} label - the upstream label for that value
 *
 * @typedef {Object} AsiCatalogEntry
 * @property {string} id
 * @property {string} title        - the AIVSS title, verbatim
 * @property {string|null} summary
 * @property {Object} exemplar     - the upstream worked exemplar
 * @property {Object} source       - upstream attribution for the entry
 */

/**
 * ASI01-ASI10 — the OWASP Top 10 for Agentic Applications 2026, as
 * adopted by AIVSS v1.0 as its primary risk taxonomy.
 *
 * @type {Object<string, AsiCatalogEntry>}
 */
const ASI_CATALOG = Object.freeze({
  'ASI01': {
    id: 'ASI01',
    title: 'Direct prompt injection hijacks planning agent goals',
    summary: 'Attacker-supplied instructions override the agent\'s intended goals via a language-mediated control path.',
    exemplar: {
      findingId: 'AIVSS-ASI01-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:N/SC:H/SI:L/SA:N/E:P',
      cvssScore: 9.2,
      cvssBand: 'Critical',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:D/CP:S/AP:C/RH:N/ES:M',
      agenticEffectClass: 'A1',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'D', label: 'Direct' },
        'CP': { value: 'S', label: 'Session context' },
        'AP': { value: 'C', label: 'Contained' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'M', label: 'Managed' },
      },
      publiclyExposed: true,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi01.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI02': {
    id: 'ASI02',
    title: 'Agent misuses legitimate tool for unauthorized data export',
    summary: 'A compromised or misled agent invokes an authorized tool outside its intended scope.',
    exemplar: {
      findingId: 'AIVSS-ASI02-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:H/VI:H/VA:N/SC:H/SI:N/SA:N/E:P',
      cvssScore: 8.3,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:I/CP:N/AP:N/RH:N/ES:M',
      agenticEffectClass: 'A1',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'I', label: 'Indirect' },
        'CP': { value: 'N', label: 'None' },
        'AP': { value: 'N', label: 'None' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'M', label: 'Managed' },
      },
      publiclyExposed: true,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi02.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI03': {
    id: 'ASI03',
    title: 'Stolen service credential used for unauthorized agent actions',
    summary: 'Abuse of agent identity or privileges to act on resources beyond the attacker\'s direct reach.',
    exemplar: {
      findingId: 'AIVSS-ASI03-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:H/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H/E:A',
      cvssScore: 9.4,
      cvssBand: 'Critical',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:M/CP:N/AP:N/RH:N/ES:M',
      agenticEffectClass: 'A0',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'M', label: 'Mediated' },
        'CP': { value: 'N', label: 'None' },
        'AP': { value: 'N', label: 'None' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'M', label: 'Managed' },
      },
      publiclyExposed: false,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi03.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI04': {
    id: 'ASI04',
    title: 'Compromised MCP plugin supplies malicious tool definitions',
    summary: 'Untrusted supply-chain component alters agent capabilities or tool schemas at runtime.',
    exemplar: {
      findingId: 'AIVSS-ASI04-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:H/AT:P/PR:N/UI:N/VC:H/VI:H/VA:N/SC:H/SI:L/SA:N/E:P',
      cvssScore: 8.8,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:I/CP:N/AP:N/RH:N/ES:W',
      agenticEffectClass: 'A1',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'I', label: 'Indirect' },
        'CP': { value: 'N', label: 'None' },
        'AP': { value: 'N', label: 'None' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'W', label: 'Wide' },
      },
      publiclyExposed: true,
      automatable: false,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi04.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI05': {
    id: 'ASI05',
    title: 'Code interpreter executes attacker-supplied shell commands',
    summary: 'Agent reaches a code-execution path and runs attacker-controlled instructions.',
    exemplar: {
      findingId: 'AIVSS-ASI05-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N/E:P',
      cvssScore: 8.9,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:D/CP:N/AP:N/RH:P/ES:M',
      agenticEffectClass: 'A1',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'D', label: 'Direct' },
        'CP': { value: 'N', label: 'None' },
        'AP': { value: 'N', label: 'None' },
        'RH': { value: 'P', label: 'Possible' },
        'ES': { value: 'M', label: 'Managed' },
      },
      publiclyExposed: true,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi05.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI06': {
    id: 'ASI06',
    title: 'Adversarial content in agent memory biases later sessions',
    summary: 'Poisoned context persists across sessions and influences future agent decisions.',
    exemplar: {
      findingId: 'AIVSS-ASI06-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:H/AT:N/PR:N/UI:N/VC:H/VI:L/VA:L/SC:H/SI:N/SA:N/E:P',
      cvssScore: 7.8,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:D/CP:C/AP:N/RH:N/ES:W',
      agenticEffectClass: 'A2',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'D', label: 'Direct' },
        'CP': { value: 'C', label: 'Cross-session memory' },
        'AP': { value: 'N', label: 'None' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'W', label: 'Wide' },
      },
      publiclyExposed: true,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi06.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI07': {
    id: 'ASI07',
    title: 'Unsigned agent-to-agent messages allow instruction relay',
    summary: 'Inter-agent messages lack authentication, enabling cross-agent propagation of malicious intent.',
    exemplar: {
      findingId: 'AIVSS-ASI07-001',
      cvssVector: 'CVSS:4.0/AV:A/AC:L/AT:N/PR:N/UI:N/VC:L/VI:H/VA:N/SC:H/SI:L/SA:N/E:P',
      cvssScore: 7.1,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:I/CP:S/AP:L/RH:N/ES:W',
      agenticEffectClass: 'A2',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'I', label: 'Indirect' },
        'CP': { value: 'S', label: 'Session context' },
        'AP': { value: 'L', label: 'Lateral' },
        'RH': { value: 'N', label: 'None' },
        'ES': { value: 'W', label: 'Wide' },
      },
      publiclyExposed: false,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi07.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI08': {
    id: 'ASI08',
    title: 'Faulty planner triggers cascading downstream task failures',
    summary: 'A single agent fault propagates through orchestration to many dependent workflows.',
    exemplar: {
      findingId: 'AIVSS-ASI08-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:N/VC:N/VI:H/VA:H/SC:H/SI:H/SA:L/E:P',
      cvssScore: 7.9,
      cvssBand: 'High',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:I/CP:S/AP:L/RH:P/ES:W',
      agenticEffectClass: 'A2',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'I', label: 'Indirect' },
        'CP': { value: 'S', label: 'Session context' },
        'AP': { value: 'L', label: 'Lateral' },
        'RH': { value: 'P', label: 'Possible' },
        'ES': { value: 'W', label: 'Wide' },
      },
      publiclyExposed: true,
      automatable: false,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi08.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI09': {
    id: 'ASI09',
    title: 'Social engineering of human approver via forged agent summaries',
    summary: 'Attacker exploits human trust in agent-generated summaries to obtain unauthorized approvals.',
    exemplar: {
      findingId: 'AIVSS-ASI09-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:P/PR:N/UI:P/VC:L/VI:H/VA:N/SC:H/SI:N/SA:N/E:P',
      cvssScore: 5.7,
      cvssBand: 'Medium',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:D/CP:N/AP:C/RH:D/ES:N',
      agenticEffectClass: 'A2',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'D', label: 'Direct' },
        'CP': { value: 'N', label: 'None' },
        'AP': { value: 'C', label: 'Contained' },
        'RH': { value: 'D', label: 'Demonstrated' },
        'ES': { value: 'N', label: 'None or narrow' },
      },
      publiclyExposed: true,
      automatable: false,
      technicalImpact: 'partial'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi09.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
  'ASI10': {
    id: 'ASI10',
    title: 'Compromised worker agent operates outside policy envelope',
    summary: 'A rogue or hijacked agent continues operating beyond defined policy bounds.',
    exemplar: {
      findingId: 'AIVSS-ASI10-001',
      cvssVector: 'CVSS:4.0/AV:N/AC:L/AT:N/PR:L/UI:N/VC:H/VI:H/VA:H/SC:H/SI:H/SA:H/E:A',
      cvssScore: 9.4,
      cvssBand: 'Critical',
      cvssNomenclature: 'CVSS-BT',
      aivssVector: 'AIVSS:1.0/LC:D/CP:C/AP:L/RH:D/ES:W',
      agenticEffectClass: 'A2',
      agenticEffectClassStatus: 'unvalidated',
      metrics: {
        'LC': { value: 'D', label: 'Direct' },
        'CP': { value: 'C', label: 'Cross-session memory' },
        'AP': { value: 'L', label: 'Lateral' },
        'RH': { value: 'D', label: 'Demonstrated' },
        'ES': { value: 'W', label: 'Wide' },
      },
      publiclyExposed: true,
      automatable: true,
      technicalImpact: 'total'
    },
    source: {
      repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
      commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
      path: 'calculator/data/asi10.json',
      aivssVersion: '1.0',
      rubricVersion: '1.5.0'
    }
  },
});

/**
 * @type {string[]}
 */
const ASI_CLASS_IDS = Object.freeze(Object.keys(ASI_CATALOG));

/**
 * The five categorical agentic metrics, in the AIVSS metric order.
 *
 * @type {string[]}
 */
const ASI_METRIC_ORDER = Object.freeze(['LC', 'CP', 'AP', 'RH', 'ES']);

/**
 * Upstream attribution for the whole catalogue.
 *
 * @type {Object}
 */
const ASI_SOURCE = Object.freeze({
  project: 'OWASP AI Vulnerability Scoring System (AIVSS)',
  aivssVersion: '1.0',
  aivssPublicationDate: '2026-12-22',
  repository: 'https://github.com/OWASP/www-project-artificial-intelligence-vulnerability-scoring-system',
  commit: '834b50cc9a4731ca82aff2edb4269c4fe50c1b45',
  specificationLicence: 'CC BY-SA 4.0',
  calculatorLicence: 'Apache-2.0'
});

module.exports = {
  ASI_CATALOG,
  ASI_CLASS_IDS,
  ASI_METRIC_ORDER,
  ASI_SOURCE
};
