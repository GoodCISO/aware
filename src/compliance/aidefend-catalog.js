// SPDX-License-Identifier: Apache-2.0
// src/compliance/aidefend-catalog.js
// AIDEFEND AI Defense Framework — vendored control catalogue.
//
// GENERATED FILE — do not hand-edit. Regenerate with:
//   node scripts/snapshot-aidefend-catalog.js
//
// Per ADR-052 §D2 (source pinning):
//   upstream   https://github.com/edward-playground/aidefense-framework
//   tag        v1.20261201
//   artefact   data/data.json
//   dataVer    2026.12.01
//   sha256     665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc
//
// LICENCE (load-bearing — do not delete this block):
//   AIDEFEND framework content and data are licensed under CC BY 4.0
//   (https://aidefend.net/). The upstream repository's own software
//   code is Apache-2.0. This file redistributes upstream DATA — control
//   identifiers, names, tactic assignment, and the `defendsAgainst`
//   crosswalk — under CC BY 4.0. Attribution: AIDEFEND™ AI Security
//   Defense Framework, Edward Lee / Edward Lee (aidefend.net).
//
// SCOPE: only the four frameworks upstream publishes as redistributable
// identifier lists are vendored. MAESTRO, NIST Adversarial ML, Cisco
// AI Security & Safety, Google SAIF 2.0 Risks and Databricks DASF 3.0
// are DEFERRED upstream (their redistribution licence notice is not yet
// recorded upstream), so this file omits their identifier lists.
//
// Field provenance:
//   id / name / tactic / kind / parentId  → upstream data.json
//   defendsAgainst[].ids                   → upstream item_locator
//                                            external_id (leading token),
//                                            deduped, 'N/A' dropped

'use strict';

/**
 * @typedef {Object} AIDEFENDCatalogEntry
 * @property {string} id              - e.g. 'AID-H-019', 'AID-H-019.001'
 * @property {string} name            - upstream control name
 * @property {string} tactic          - upstream tactic id (model/harden/
 *                                        detect/isolate/deceive/evict/
 *                                        restore)
 * @property {string} kind            - 'family' | 'sub-technique'
 * @property {string|null} parentId   - owning family id for sub-techniques
 * @property {Object[]} defendsAgainst [{ framework, ids }] — verbatim
 *                                        upstream crosswalk, normalised to
 *                                        external ids
 */

const AIDEFEND_CATALOG = Object.freeze([
  {
    id: "AID-M-001",
    name: "AI Asset Inventory & Mapping",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0000","AML.T0000.003","AML.T0006","AML.T0006.000","AML.T0006.002","AML.T0010","AML.T0010.001","AML.T0010.004","AML.T0010.005","AML.T0011","AML.T0011.001","AML.T0018.003","AML.T0040","AML.T0132"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-001.001",
    name: "AI Component & Infrastructure Inventory",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: []
  },
  {
    id: "AID-M-001.002",
    name: "AI System Dependency Mapping",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0010.001","AML.T0010.004","AML.T0011.001","AML.T0018.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-001.003",
    name: "Agentic Skill & Instruction Asset Inventory",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.005"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-001.004",
    name: "AI Service & Embedded SaaS AI Discovery",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: []
  },
  {
    id: "AID-M-001.005",
    name: "Public AI Endpoint & Agent-Service Exposure Discovery",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0006","AML.T0040","AML.T0000","AML.T0000.003","AML.T0006.000","AML.T0006.002","AML.T0132"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-M-001.006",
    name: "Internal AI Endpoint & Agent-Service Discovery",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-001",
    defendsAgainst: [
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-M-002",
    name: "Data, Artifact & Knowledge Provenance, Integrity & Risk Characterization",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0018","AML.T0018.000","AML.T0020","AML.T0059","AML.T0074","AML.T0076","AML.T0080.000","AML.T0112.001","AML.T0115","AML.T0115.000","AML.T0147","AML.T0147.000","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-M-002.001",
    name: "Data & Artifact Versioning",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-002",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] }
    ]
  },
  {
    id: "AID-M-002.002",
    name: "Cryptographic Integrity Verification",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0074","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0059","AML.T0076","AML.T0112.001","AML.T0018","AML.T0018.000","AML.T0147","AML.T0147.000","AML.T0148","AML.T0020"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-002.003",
    name: "External Dataset Content-Risk Characterization",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0115","AML.T0010.002","AML.T0115.000","AML.T0020","AML.T0059","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-002.004",
    name: "Trust-Tiered Memory/KB Provenance & Write Eligibility Contract",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-M-002.005",
    name: "Hybrid Classical + Post-Quantum Integrity & Provenance for Long-Lived AI Assets",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0059","AML.T0076","AML.T0112.001","AML.T0148","AML.T0020"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-M-003",
    name: "Model Behavior Baseline & Documentation",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081","AML.T0137","AML.T0137.003"] }
    ]
  },
  {
    id: "AID-M-003.001",
    name: "Model Card & Datasheet Generation",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: []
  },
  {
    id: "AID-M-003.002",
    name: "General Predictive Performance & Operational Baselining",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: []
  },
  {
    id: "AID-M-003.003",
    name: "Explainability (XAI) Output Baselining",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: []
  },
  {
    id: "AID-M-003.004",
    name: "Agent Goal & Mission Baseline Integrity",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081"] }
    ]
  },
  {
    id: "AID-M-003.005",
    name: "Reconstruction-Error Baseline for Image/Media Anomaly Detection",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: []
  },
  {
    id: "AID-M-003.006",
    name: "Graph-Structured Model Behavioral Baselining",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: []
  },
  {
    id: "AID-M-003.007",
    name: "LLM Behavior & Prompt-Suite Baselining",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0137.003","AML.T0137"] }
    ]
  },
  {
    id: "AID-M-004",
    name: "AI Threat Modeling & Risk Assessment",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: []
  },
  {
    id: "AID-M-005",
    name: "AI Secure Configuration Baselines & Release Gates",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0055","AML.T0081","AML.T0083","AML.T0132"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-M-005.001",
    name: "Secure Configuration Template Development",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-005",
    defendsAgainst: []
  },
  {
    id: "AID-M-005.002",
    name: "Policy-as-Code Configuration Baselines & Posture Release Gates",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0132","AML.T0055","AML.T0081","AML.T0083"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-M-006",
    name: "Human-in-the-Loop Control Design & Readiness",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0138"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI08:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-M-006.001",
    name: "HITL Checkpoint Design & Documentation",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-006",
    defendsAgainst: []
  },
  {
    id: "AID-M-006.002",
    name: "HITL Operator Qualification & End-to-End Readiness Testing",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-006",
    defendsAgainst: [
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI09:2026"] }
    ]
  },
  {
    id: "AID-M-006.003",
    name: "HITL Escalation Topology & Audit Event Contract",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-006",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0138"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-M-007",
    name: "AI Use Case & Safety Boundary Modeling",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-M-007.001",
    name: "Safety Boundary Specification & Policy Contract",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-007",
    defendsAgainst: []
  },
  {
    id: "AID-M-007.002",
    name: "Release Conformance Gate for Safety Boundaries",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-M-007.003",
    name: "Fairness & Disparity Release Evaluation",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-007",
    defendsAgainst: []
  },
  {
    id: "AID-M-008",
    name: "Automated Agentic Security Benchmarking",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0054","AML.T0051","AML.T0053","AML.T0051.001","AML.T0080","AML.T0080.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-M-009",
    name: "Agent Autonomy & Authority Governance",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0081"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-M-009.001",
    name: "Operating Scope & Functional Autonomy Profiles",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: []
  },
  {
    id: "AID-M-009.002",
    name: "Authority Envelope & Action Risk Classification",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: []
  },
  {
    id: "AID-M-009.003",
    name: "Agent Identity, Delegation Lineage & Authorization Context",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-M-009.004",
    name: "Runtime Trust-State Demotion & Autonomy Narrowing",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: [
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026"] }
    ]
  },
  {
    id: "AID-M-009.005",
    name: "Goal Manifest Change Governance, Provenance & Rollback",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-M-009.006",
    name: "Capability-Tier Control-Profile Binding & Assurance Gate",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-009",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-M-010",
    name: "AI Asset Retirement, Transfer & End-of-Life Governance",
    tactic: "model",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0035","AML.T0036","AML.T0048.004"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023"] }
    ]
  },
  {
    id: "AID-M-010.001",
    name: "Cryptographic Erasure & Media Sanitization",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-010",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0035"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-M-010.002",
    name: "Secure Asset Transfer & Ownership Change",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-010",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0048.004"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023"] }
    ]
  },
  {
    id: "AID-M-010.003",
    name: "Logical Retirement, De-publication & Reference Revocation",
    tactic: "model",
    kind: "sub-technique",
    parentId: "AID-M-010",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0036"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-001",
    name: "Adversarial Robustness Training",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043","AML.T0043.000","AML.T0043.001","AML.T0043.002","AML.T0043.003"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-002",
    name: "AI-Contextualized Data Sanitization & Input Validation",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.002","AML.T0015","AML.T0020","AML.T0025","AML.T0037","AML.T0043","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0052.001","AML.T0054","AML.T0059","AML.T0068","AML.T0093","AML.T0099","AML.T0110","AML.T0110.002","AML.T0112","AML.T0112.001","AML.T0119","AML.T0123","AML.T0129","AML.T0130","AML.T0131","AML.T0134","AML.T0137","AML.T0137.003","AML.T0143","AML.T0145","AML.T0147","AML.T0147.000","AML.T0147.001","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM04:2026","LLM05:2026","LLM06:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023","ML02:2023","ML04:2023","ML06:2023","ML08:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-002.001",
    name: "Training, Fine-Tuning & Evaluation Data Sanitization",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0137.003","AML.T0145","AML.T0137","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML04:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-002.002",
    name: "Inference-Time Prompt & Input Validation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0110","AML.T0110.002","AML.T0051","AML.T0054","AML.T0068","AML.T0093","AML.T0043","AML.T0099","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0123","AML.T0131","AML.T0130","AML.T0134","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-002.003",
    name: "Multimodal Input Sanitization",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0043","AML.T0015","AML.T0119","AML.T0123","AML.T0129","AML.T0068","AML.T0051","AML.T0051.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-002.004",
    name: "Feature Pipeline Integrity & Transformation Audit",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML08:2023"] }
    ]
  },
  {
    id: "AID-H-002.005",
    name: "Label Provenance, Integrity & Tamper Detection",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML08:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-002.006",
    name: "Dataset Split Integrity, Partition Governance & Leakage Prevention",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0059","AML.T0147","AML.T0147.001"] }
    ]
  },
  {
    id: "AID-H-002.007",
    name: "External Media & Document Provenance Verification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0052.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM07:2026"] }
    ]
  },
  {
    id: "AID-H-002.008",
    name: "Realtime Multimodal Input Stream Security",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0043","AML.T0015","AML.T0052.001","AML.T0129"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-002.009",
    name: "Untrusted ML Dataset Artifact Parser Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.002","AML.T0025","AML.T0037","AML.T0112","AML.T0112.001","AML.T0119","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-003",
    name: "Secure ML Supply Chain Management",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.000","AML.T0010.001","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0011","AML.T0011.000","AML.T0011.001","AML.T0018","AML.T0018.000","AML.T0018.003","AML.T0020","AML.T0025","AML.T0044","AML.T0049","AML.T0055","AML.T0060","AML.T0074","AML.T0076","AML.T0109","AML.T0112.001","AML.T0115","AML.T0115.001","AML.T0119","AML.T0122","AML.T0132","AML.T0147","AML.T0147.000","AML.T0147.001","AML.T0148","AML.T0151"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023","ML07:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-003.001",
    name: "Software Dependency & Package Security",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0010.001","AML.T0010.004","AML.T0011.001","AML.T0074","AML.T0060","AML.T0109","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-003.002",
    name: "CI/CD Release Gating, Model Artifact Signing & Secure Distribution",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0115","AML.T0018.003","AML.T0010.003","AML.T0010.004","AML.T0115.001","AML.T0076","AML.T0074","AML.T0018","AML.T0011.000","AML.T0109","AML.T0112.001","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-003.003",
    name: "External Dataset Supply-Chain Provenance Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0074","AML.T0010","AML.T0010.002","AML.T0147","AML.T0147.000","AML.T0020"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-003.004",
    name: "Hardware/Firmware Attestation & Cluster Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.000","AML.T0151"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] }
    ]
  },
  {
    id: "AID-H-003.005",
    name: "Infrastructure as Code (IaC) Security Scanning for AI Systems",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0132","AML.T0055"] }
    ]
  },
  {
    id: "AID-H-003.006",
    name: "Model SBOM & Provenance Attestation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0011.000","AML.T0018.003","AML.T0010","AML.T0010.003","AML.T0018","AML.T0018.000","AML.T0115.001","AML.T0074","AML.T0109","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-003.007",
    name: "Adapter / PEFT (Parameter-Efficient Fine-Tuning) Supply Chain Integrity & Provenance Verification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0074","AML.T0010","AML.T0010.003","AML.T0011.000","AML.T0115.001","AML.T0109","AML.T0018","AML.T0018.000","AML.T0147","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023","ML07:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-003.008",
    name: "Crypto-Agile Artifact Signing & Distribution (PQC-Ready)",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0115","AML.T0010","AML.T0010.003","AML.T0010.004","AML.T0115.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-003.009",
    name: "Model Artifact Static Malware & Unsafe-Serialization Scanning",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0010","AML.T0010.003","AML.T0011.000","AML.T0112.001","AML.T0119","AML.T0148","AML.T0076"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-003.010",
    name: "Deployed AI Software Vulnerability Remediation Lifecycle",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0049","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-003.011",
    name: "Attested Edge Model Entitlement & Key Release",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0044"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023"] }
    ]
  },
  {
    id: "AID-H-004",
    name: "Identity, Access & Trusted Communication for AI Systems",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0006","AML.T0006.000","AML.T0006.003","AML.T0012","AML.T0036","AML.T0037","AML.T0040","AML.T0044","AML.T0055","AML.T0073","AML.T0074","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0085","AML.T0085.002","AML.T0091","AML.T0091.000","AML.T0101","AML.T0118","AML.T0118.001","AML.T0122","AML.T0132","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI04:2026","ASI07:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-004.001",
    name: "User & Privileged Access Management",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0036","AML.T0037","AML.T0055","AML.T0044","AML.T0139"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-004.002",
    name: "Service & API Authentication",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0040","AML.T0122","AML.T0132"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-004.003",
    name: "Secure Agent-to-Agent Communication",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0080","AML.T0080.001","AML.T0118","AML.T0118.001"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI07:2026"] }
    ]
  },
  {
    id: "AID-H-004.004",
    name: "Verified Agent Discovery, Agent Cards & Registry Provenance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0074"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-004.005",
    name: "End-to-End Message Integrity, Freshness & Replay Protection",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI07:2026"] }
    ]
  },
  {
    id: "AID-H-004.006",
    name: "Hosted Agent Publication & Exposure Controls",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0132","AML.T0006","AML.T0006.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-004.007",
    name: "External Event-to-Agent Admission & Authority Binding",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0006","AML.T0006.003","AML.T0132"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-004.008",
    name: "AI Workload Identity Permission Scoping at Downstream Services",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0091","AML.T0091.000","AML.T0085","AML.T0085.002","AML.T0080","AML.T0080.000","AML.T0101"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-005",
    name: "AI Privacy & Privacy-Preserving ML (PPML) Controls",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0085","AML.T0085.000","AML.T0137","AML.T0137.000","AML.T0137.002","AML.T0137.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM09:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023","ML04:2023"] }
    ]
  },
  {
    id: "AID-H-005.001",
    name: "Differential Privacy for AI",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0137.000","AML.T0137.002","AML.T0137.003","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023","ML04:2023"] }
    ]
  },
  {
    id: "AID-H-005.002",
    name: "Homomorphic Encryption for AI",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-005.003",
    name: "Training-Time Privacy Regularization",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0137.000","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML04:2023"] }
    ]
  },
  {
    id: "AID-H-005.004",
    name: "LLM Training Data Deduplication",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0137.003","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-005.005",
    name: "Embedding & Vector Store Confidentiality",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0085.000","AML.T0085"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM09:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023","ML04:2023"] }
    ]
  },
  {
    id: "AID-H-006",
    name: "AI Output Hardening & Sanitization",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0005","AML.T0005.001","AML.T0024","AML.T0042","AML.T0050","AML.T0063","AML.T0067","AML.T0067.001","AML.T0067.003","AML.T0077","AML.T0082","AML.T0085","AML.T0085.002","AML.T0113","AML.T0123","AML.T0135","AML.T0136","AML.T0137","AML.T0137.000","AML.T0137.002","AML.T0137.003","AML.T0143","AML.T0144","AML.T0150"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023","ML04:2023","ML05:2023","ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-006.001",
    name: "Structured Output Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-006",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] }
    ]
  },
  {
    id: "AID-H-006.002",
    name: "Text, Markup & Structured Output Sanitization and Release Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-006",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0077","AML.T0082","AML.T0113","AML.T0085.002","AML.T0137.003","AML.T0136","AML.T0137","AML.T0085","AML.T0143","AML.T0067","AML.T0067.001","AML.T0067.003","AML.T0150"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-006.003",
    name: "Prediction Response Minimization & Extraction-Resistance Validation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-006",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0024","AML.T0042","AML.T0063","AML.T0137.000","AML.T0137.002","AML.T0005.001","AML.T0135","AML.T0144","AML.T0137","AML.T0005"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML03:2023","ML04:2023"] }
    ]
  },
  {
    id: "AID-H-006.004",
    name: "Generated Media & Binary Artifact Output Safety Release Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-006",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0123"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-007",
    name: "Secure Training & Evaluation Pipeline Integrity",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0010.002","AML.T0010.003","AML.T0011","AML.T0011.000","AML.T0018","AML.T0018.003","AML.T0020","AML.T0025","AML.T0054","AML.T0059","AML.T0138","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML05:2023","ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-007.001",
    name: "Secure Training Environment Provisioning",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-007.002",
    name: "Runtime Training Job Monitoring & Auditing",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-H-007.003",
    name: "Training Process Reproducibility",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] }
    ]
  },
  {
    id: "AID-H-007.004",
    name: "Evaluation Data Integrity, Sufficiency Assurance & Promotion Governance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.002","AML.T0059"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] }
    ]
  },
  {
    id: "AID-H-007.005",
    name: "Fine-Tuning Safety Alignment Preservation & Erosion Detection",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0054","AML.T0147"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML10:2023","ML02:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-007.006",
    name: "Post-Training Optimization & Format-Conversion Safety Regression",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0011.000","AML.T0018.003","AML.T0010.003","AML.T0018"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-007.007",
    name: "Evaluator, Judge & Test-Harness Integrity",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0138"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-008",
    name: "Federated Learning Participant & Aggregation Security",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0073","AML.T0147","AML.T0147.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML03:2023","ML04:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-H-008.001",
    name: "Secure Aggregation Protocols for Federated Learning",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023","ML04:2023"] }
    ]
  },
  {
    id: "AID-H-008.002",
    name: "Byzantine-Robust Aggregation Rules",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0147","AML.T0147.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-H-008.003",
    name: "Federated Participant Enrollment, Attestation & Round Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0147","AML.T0147.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] }
    ]
  },
  {
    id: "AID-H-009",
    name: "AI Accelerator & Hardware Integrity",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.000","AML.T0025","AML.T0037","AML.T0044","AML.T0149","AML.T0150","AML.T0151","AML.T0153"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-009.001",
    name: "Hardware Root of Trust & Secure Boot",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] }
    ]
  },
  {
    id: "AID-H-009.002",
    name: "Accelerator Firmware & Driver Patch Management",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0153"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] }
    ]
  },
  {
    id: "AID-H-009.003",
    name: "Hardware Receipt Authenticity & Tamper-Evident Custody Verification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] }
    ]
  },
  {
    id: "AID-H-009.004",
    name: "Accelerator Isolation & VRAM/KV-Cache Hygiene",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0037","AML.T0150","AML.T0153","AML.T0151"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-009.005",
    name: "Confidential Inference & Remote Attestation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0037","AML.T0044","AML.T0025","AML.T0149","AML.T0153"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-010",
    name: "Classifier-Free Guidance Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034.001"] }
    ]
  },
  {
    id: "AID-H-011",
    name: "Graph Neural Network (GNN) Poisoning Defense",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0020","AML.T0031","AML.T0043","AML.T0059","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023","ML02:2023"] }
    ]
  },
  {
    id: "AID-H-011.001",
    name: "Graph Data Sanitization & Provenance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] }
    ]
  },
  {
    id: "AID-H-011.002",
    name: "Robust GNN Training & Architecture",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0015","AML.T0031","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML01:2023"] }
    ]
  },
  {
    id: "AID-H-011.003",
    name: "Bounded GNN Structural Robustness Certification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-012",
    name: "Reinforcement Learning (RL) Reward Hacking Prevention",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0145","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023"] }
    ]
  },
  {
    id: "AID-H-012.001",
    name: "Robust Reward Function Engineering",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-012",
    defendsAgainst: []
  },
  {
    id: "AID-H-012.002",
    name: "Learned Reward-Signal Integrity & Calibration",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0059","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023"] }
    ]
  },
  {
    id: "AID-H-012.003",
    name: "RL Behavioral Promotion Validation in Isolated Environments",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0145"] }
    ]
  },
  {
    id: "AID-H-012.004",
    name: "Secure Reward Signal Integrity & Transport",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0147","AML.T0145","AML.T0147.000","AML.T0020"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023"] }
    ]
  },
  {
    id: "AID-H-012.005",
    name: "RLHF/RLVR Reward-Model & Verifier Gaming Controls",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0145"] }
    ]
  },
  {
    id: "AID-H-013",
    name: "Proactive Content & Model Watermarking & Fingerprinting",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0005","AML.T0005.001","AML.T0005.002","AML.T0048.004"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML09:2023"] }
    ]
  },
  {
    id: "AID-H-013.001",
    name: "Digital Content Watermarking & Signed Provenance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-013",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] }
    ]
  },
  {
    id: "AID-H-013.002",
    name: "White-Box Artifact & Tensor-State Ownership Verification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-013",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048.004"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-013.003",
    name: "Black-Box Behavioral Ownership Fingerprinting",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-013",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048.004","AML.T0005.001","AML.T0005","AML.T0005.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-014",
    name: "Ensemble Methods for Robustness",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043","AML.T0043.000","AML.T0043.001","AML.T0043.002","AML.T0043.003"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-015",
    name: "Certified Defenses",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043","AML.T0043.000","AML.T0043.001","AML.T0043.002","AML.T0043.003"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-016",
    name: "Instruction Hierarchy & Prompt Injection Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0054","AML.T0068","AML.T0110","AML.T0110.002","AML.T0130","AML.T0131"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-016.001",
    name: "System Prompt Structure & Instruction/Data Separation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-016",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0110","AML.T0110.002","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0054","AML.T0068","AML.T0051.002","AML.T0131","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-016.002",
    name: "Model-Level Prompt Injection Alignment Training",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-016",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0054"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-017",
    name: "Secure Agent Architecture",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0008","AML.T0011","AML.T0011.002","AML.T0029","AML.T0034.002","AML.T0050","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0053","AML.T0054","AML.T0072","AML.T0075","AML.T0079","AML.T0080","AML.T0080.000","AML.T0081","AML.T0086","AML.T0089","AML.T0091.000","AML.T0092","AML.T0098","AML.T0099","AML.T0100","AML.T0101","AML.T0108","AML.T0110","AML.T0110.002","AML.T0117","AML.T0118","AML.T0118.000","AML.T0118.001","AML.T0121","AML.T0124","AML.T0127","AML.T0130","AML.T0133"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026","LLM06:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI06:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-017.001",
    name: "Interruptible Agent Control Loops & Structured State Auditability",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0053","AML.T0117"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-017.002",
    name: "Least-Privilege Tool Architecture",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0053","AML.T0098","AML.T0086","AML.T0101","AML.T0108","AML.T0072","AML.T0089","AML.T0075","AML.T0133"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM08:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-017.003",
    name: "Decoupled Plan-Then-Execute Architecture",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0053","AML.T0054","AML.T0100","AML.T0051.002","AML.T0117"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-017.004",
    name: "Transient & Isolated State Management",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0092","AML.T0118","AML.T0118.000","AML.T0121","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-017.005",
    name: "Agent Behavior Contract Definition & Signing",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081"] }
    ]
  },
  {
    id: "AID-H-017.006",
    name: "Agent Delegation-Graph Bounds & Capability Attenuation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0029","AML.T0034.002","AML.T0117","AML.T0118","AML.T0118.001","AML.T0124"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-017.007",
    name: "Dual-LLM Isolation Pattern",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0110.002","AML.T0011.002","AML.T0051","AML.T0051.001","AML.T0051.002","AML.T0053","AML.T0099"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-017.008",
    name: "Agent-Run External Resource Lifecycle Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-017",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0008","AML.T0079","AML.T0118.000","AML.T0121","AML.T0127","AML.T0072","AML.T0091.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-018",
    name: "Tool Authorization & Capability Scoping",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.002","AML.T0034.002","AML.T0037","AML.T0050","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0052.001","AML.T0053","AML.T0067","AML.T0067.003","AML.T0072","AML.T0075","AML.T0081","AML.T0084","AML.T0085","AML.T0085.001","AML.T0086","AML.T0089","AML.T0098","AML.T0101","AML.T0108","AML.T0110","AML.T0110.001","AML.T0110.002","AML.T0117","AML.T0126","AML.T0127","AML.T0131","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM06:2026","LLM07:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI08:2026","ASI09:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-018.001",
    name: "Tool Parameter Constraint & Schema Validation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-H-018.002",
    name: "Policy-Based Access Control",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM08:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-018.003",
    name: "High-Impact Independent Validation & Approval Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0051","AML.T0052.001","AML.T0067","AML.T0067.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM07:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI01:2026","ASI03:2026","ASI05:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-H-018.004",
    name: "Intent-Based Dynamic Capability Scoping",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0053","AML.T0098","AML.T0085","AML.T0085.001","AML.T0108","AML.T0034.002","AML.T0117","AML.T0131"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-018.005",
    name: "Value-Level Capability Metadata & Data Flow Sink Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0110","AML.T0110.002","AML.T0051","AML.T0051.001","AML.T0086","AML.T0053","AML.T0085","AML.T0085.001","AML.T0127","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-018.006",
    name: "Continuous Authorization Verification (Anti-TOCTOU)",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-H-018.007",
    name: "Skill-Level Permission Manifest Validation & Runtime Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0110.001","AML.T0011.002","AML.T0053","AML.T0086","AML.T0081","AML.T0084","AML.T0098","AML.T0108","AML.T0072"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI05:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-018.008",
    name: "Tool Side-Effect Idempotency & Transaction Safety",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-018.009",
    name: "Model-Callable Filesystem Path Confinement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-018",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0037","AML.T0050","AML.T0053","AML.T0098","AML.T0101","AML.T0089","AML.T0075","AML.T0126","AML.T0127"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-019",
    name: "Safe Fetch & Web Content Admission for Agents",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011.003","AML.T0051","AML.T0051.001","AML.T0072","AML.T0078","AML.T0086","AML.T0100","AML.T0113","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI05:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-019.001",
    name: "URL Normalization & Allowlist Filtering",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-019",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011.003","AML.T0086","AML.T0072","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-H-019.002",
    name: "Secure HTML Rendering & Content Demotion",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-019",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0100","AML.T0078"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-019.003",
    name: "Browser Runtime Admission & Sanitized Observation Export Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-019",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051.001","AML.T0078","AML.T0113","AML.T0011.003","AML.T0100"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI05:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-020",
    name: "RAG Index Integrity & Retrieval Security",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051.001","AML.T0059","AML.T0066","AML.T0070","AML.T0071","AML.T0085","AML.T0085.000","AML.T0099","AML.T0126","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM05:2026","LLM07:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-020.001",
    name: "Chunk-Level Integrity Signing",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-020",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0059","AML.T0071","AML.T0099"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-020.002",
    name: "Source Reputation Weighting",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-020",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0066","AML.T0071","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM07:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-020.003",
    name: "Document/Chunk-Level Permission-Aware Retrieval",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-020",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0085","AML.T0126","AML.T0085.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-H-020.004",
    name: "Retrieval-Time Context Policy & Freshness Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-020",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0071","AML.T0066","AML.T0051.001","AML.T0099"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026","LLM07:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-021",
    name: "AI Agent Configuration Integrity & Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.005","AML.T0011","AML.T0011.002","AML.T0059","AML.T0070","AML.T0071","AML.T0081","AML.T0083","AML.T0084","AML.T0089","AML.T0099","AML.T0121","AML.T0138","AML.T0142"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI04:2026","ASI05:2026","ASI06:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-021.001",
    name: "Client-Side Configuration Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-021",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] }
    ]
  },
  {
    id: "AID-H-021.002",
    name: "Runtime Integrity Enforcement (Signed Configurations)",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-021",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.002","AML.T0081","AML.T0010","AML.T0121"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-021.003",
    name: "Agent Context Source & Configuration Governance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-021",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0071","AML.T0059","AML.T0081","AML.T0099"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-021.004",
    name: "Control-Plane & Oversight-Surface Isolation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-021",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0081","AML.T0083","AML.T0084","AML.T0089","AML.T0138"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-021.005",
    name: "AI Coding-Agent Workspace Activation Trust Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-021",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010.005","AML.T0011","AML.T0011.002","AML.T0081","AML.T0142"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-022",
    name: "Dependency Change Vetting & Sandboxed Installation",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0010.005","AML.T0011","AML.T0011.001","AML.T0025","AML.T0060","AML.T0072","AML.T0074","AML.T0109","AML.T0111","AML.T0115","AML.T0115.002","AML.T0119"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-022.001",
    name: "Sandboxed Dependency Installation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-022",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.001","AML.T0072","AML.T0119","AML.T0025","AML.T0010","AML.T0010.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-022.002",
    name: "Pre-Merge Dependency Change Risk Review",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-022",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0010.005","AML.T0010","AML.T0011.001","AML.T0074","AML.T0060","AML.T0115.002","AML.T0109","AML.T0111"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-023",
    name: "Publisher Integrity & Workflow Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0115","AML.T0010.005","AML.T0010","AML.T0010.001","AML.T0012","AML.T0074","AML.T0115.001","AML.T0115.002","AML.T0055","AML.T0010.002","AML.T0010.003","AML.T0115.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-024",
    name: "Tool & MCP Resolution Integrity",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.005","AML.T0011","AML.T0011.002","AML.T0060","AML.T0074","AML.T0109","AML.T0110","AML.T0110.000","AML.T0115","AML.T0115.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-024.001",
    name: "Fully Qualified Tool ID & Version Pinning",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-024",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0115","AML.T0074","AML.T0115.002","AML.T0011.002","AML.T0060","AML.T0010.005","AML.T0109"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-024.002",
    name: "MCP Tool Descriptor Hash Binding & Drift Detection",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-024",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0110.000","AML.T0010","AML.T0011.002","AML.T0074","AML.T0010.005","AML.T0109"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-024.003",
    name: "Fail-Closed Ambiguous Resolution with Typosquat Detection",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-024",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0010.005","AML.T0074","AML.T0011.002","AML.T0060"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-024.004",
    name: "Approved Tool Contract Semantics & Change Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-024",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0115","AML.T0110.000","AML.T0074","AML.T0115.002","AML.T0011.002","AML.T0110","AML.T0010.005","AML.T0109"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-025",
    name: "Unsafe Code Execution Prevention",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0072","AML.T0102","AML.T0105","AML.T0110","AML.T0110.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-025.001",
    name: "Pre-Execution Static Analysis & Dangerous Construct Blocking",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-025",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0110","AML.T0110.001","AML.T0050","AML.T0072","AML.T0102","AML.T0105"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-025.002",
    name: "Safe Interpreter Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-025",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0072","AML.T0105"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-H-026",
    name: "Continuous Closed-Loop Hardening of Retrainable Prompt Injection Detectors",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0051","AML.T0054","AML.T0068","AML.T0123","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-026.001",
    name: "Hard-Sample Mining & Controlled Detector Retraining",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-026",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0054","AML.T0068","AML.T0015","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-026.002",
    name: "Adversarial Prompt Fuzzing for Detector Corpus Expansion",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-026",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-026.003",
    name: "Taxonomy-Stratified Coverage Gap Analysis",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-026",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0054","AML.T0068","AML.T0015","AML.T0123"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-H-027",
    name: "Inference Cache Integrity, Partitioning & Safe Reuse",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0085.002","AML.T0085","AML.T0150"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-028",
    name: "MCP & Tool Client Security Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0010.005","AML.T0011","AML.T0011.002","AML.T0012","AML.T0051","AML.T0053","AML.T0054","AML.T0067","AML.T0067.001","AML.T0067.003","AML.T0073","AML.T0074","AML.T0077","AML.T0078","AML.T0083","AML.T0085","AML.T0085.002","AML.T0098","AML.T0102","AML.T0105","AML.T0109","AML.T0113","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM04:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI04:2026","ASI05:2026","ASI06:2026","ASI07:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-H-028.001",
    name: "MCP Server Authenticity Validation & Connection Pinning",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0073","AML.T0010.005"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI07:2026"] }
    ]
  },
  {
    id: "AID-H-028.002",
    name: "Client Credential Secure Storage & Lifecycle Management",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0098","AML.T0083","AML.T0139"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-028.003",
    name: "Client-Side Data Hygiene & Leakage Prevention",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0085","AML.T0085.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-028.004",
    name: "Client Response Parsing, Rendering & Execution Surface Hardening",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0053","AML.T0011.002","AML.T0078","AML.T0102","AML.T0105","AML.T0077","AML.T0113","AML.T0067","AML.T0067.001","AML.T0067.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI05:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-H-028.005",
    name: "Client Request, Cache & Application-State Lifecycle Security",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0073"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-028.006",
    name: "Client Distribution, Plugin & Update Integrity Verification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0074","AML.T0109"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-028.007",
    name: "MCP input_required Multi-Round-Trip Request Integrity",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0073"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-028.008",
    name: "Server-Requested Sampling Compatibility Isolation (Deprecated MCP Capability)",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-028",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0053","AML.T0054"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-029",
    name: "AI Data-Use Authorization & Lifecycle-Stage Boundary Enforcement",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0085","AML.T0085.000","AML.T0085.002","AML.T0130","AML.T0131","AML.T0145","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-029.001",
    name: "Data-Use Policy Schema, Tagging & Classification",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-029",
    defendsAgainst: []
  },
  {
    id: "AID-H-029.002",
    name: "Lifecycle-Stage Authorization Gate",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-029",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0131","AML.T0130","AML.T0145","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-029.003",
    name: "Consent Scope Tracking, Expiry Enforcement & Withdrawal Response",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-029",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0085.000","AML.T0085.002","AML.T0085"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-030",
    name: "Agentic Skill Admission Security Analysis & Control Pipeline",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.005","AML.T0011","AML.T0011.001","AML.T0011.002","AML.T0050","AML.T0060","AML.T0072","AML.T0074","AML.T0109","AML.T0110","AML.T0110.000","AML.T0110.001","AML.T0111","AML.T0115","AML.T0115.002","AML.T0119","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-030.001",
    name: "Skill Metadata & Manifest Honesty Validation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-030",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0110","AML.T0115","AML.T0110.000","AML.T0010.005","AML.T0011.002","AML.T0074","AML.T0060","AML.T0115.002","AML.T0111"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-030.002",
    name: "Instruction-Layer Semantic Security Analysis",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-030",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0115","AML.T0110.000","AML.T0010.005","AML.T0115.002","AML.T0011.002","AML.T0110"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-030.003",
    name: "Manifest-vs-Observed Behavioral Consistency Testing",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-030",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0115","AML.T0115.002","AML.T0110.001","AML.T0010.005","AML.T0011.001","AML.T0011.002","AML.T0110","AML.T0072","AML.T0050"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-030.004",
    name: "Safe Skill Parsing & Loader Hardening",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-030",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0010.005","AML.T0011.001","AML.T0119","AML.T0148"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-030.005",
    name: "Admission Decision Orchestration & Triggered Revalidation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-030",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0115","AML.T0110.001","AML.T0110.000","AML.T0010.005","AML.T0074","AML.T0011.002","AML.T0010","AML.T0115.002","AML.T0109"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-031",
    name: "AI-Generated Code Admission Control & Safe Promotion",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0011","AML.T0011.000","AML.T0011.001","AML.T0060","AML.T0083","AML.T0095.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-031.001",
    name: "AI-Generated Change Provenance & Risk Labeling",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-031",
    defendsAgainst: []
  },
  {
    id: "AID-H-031.002",
    name: "Static Admission Gates for AI-Generated Artifacts",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-031",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0010.001","AML.T0011.001","AML.T0011.000","AML.T0060","AML.T0095.000","AML.T0083"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-031.003",
    name: "Dynamic Promotion Validation with Ephemeral Sandboxes",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-031",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0011.000","AML.T0011.001","AML.T0010.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026","ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-031.004",
    name: "Evidence-Bound Promotion & High-Risk Human Approval",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-031",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0010","AML.T0011.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-032",
    name: "Multi-Tenant Inference Isolation & Leakage Prevention",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0047","AML.T0150","AML.T0151","AML.T0153"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-032.001",
    name: "Dedicated Capacity for High-Sensitivity Inference",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-032",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0150","AML.T0151","AML.T0153"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-032.002",
    name: "Cross-Tenant Serving-State Isolation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-032",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0150"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-H-032.003",
    name: "Inference Telemetry & Debug Surface Restriction",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-032",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0150","AML.T0047"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-032.004",
    name: "External Inference Isolation Evidence & Placement Admission",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-032",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0150"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-033",
    name: "AI Gateway Routing Integrity & Policy-Preserving Failover",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0025","AML.T0029","AML.T0034","AML.T0063","AML.T0137","AML.T0137.000","AML.T0144"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026","LLM04:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-033.001",
    name: "Requested-vs-Effective Model Binding Records",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: []
  },
  {
    id: "AID-H-033.002",
    name: "Policy-Preserving Failover & No Silent Safety Downgrade",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-033.003",
    name: "Region / Data-Zone / Residency / Retention-Constrained Routing",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-H-033.004",
    name: "Route Policy Bundle Versioning, Approval, Canary & Rollback",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-033.005",
    name: "Effective Route Resolution & Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-033.006",
    name: "Effective Invocation Configuration Resolution & Enforcement",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-033",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0144","AML.T0063","AML.T0137.000","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] }
    ]
  },
  {
    id: "AID-H-034",
    name: "MCP Server Runtime Boundary & Tool Exposure Governance",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.005","AML.T0011","AML.T0011.002","AML.T0012","AML.T0029","AML.T0034.002","AML.T0049","AML.T0051","AML.T0053","AML.T0072","AML.T0074","AML.T0086","AML.T0098","AML.T0101","AML.T0105","AML.T0110","AML.T0110.000","AML.T0110.002","AML.T0115","AML.T0115.002","AML.T0122","AML.T0132"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM06:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI04:2026","ASI05:2026","ASI07:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-034.001",
    name: "MCP Server Deployment Profile, Transport & Exposure Baseline",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0049","AML.T0105","AML.T0034.002","AML.T0072","AML.T0122","AML.T0132"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI07:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-034.002",
    name: "MCP Server OAuth Resource Boundary & Delegation Safety",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0053","AML.T0086","AML.T0098"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-034.003",
    name: "Server-Side Tool Invocation Validation & Object-Level Authorization",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0086","AML.T0101","AML.T0105","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-H-034.004",
    name: "MCP Tool, Resource & Prompt Publication Governance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0110.000","AML.T0074","AML.T0011.002","AML.T0115.002","AML.T0110","AML.T0010","AML.T0010.005"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-H-034.005",
    name: "MCP Server Output, Resource URI & Elicitation Boundary Controls",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0110.002","AML.T0011.002","AML.T0051","AML.T0086","AML.T0098"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-034.006",
    name: "MCP Server Explicit Application-Handle Isolation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0086","AML.T0012"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-H-034.007",
    name: "MCP Task & Subscription Lifecycle Isolation",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0086","AML.T0012"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-034.008",
    name: "MCP Operation Budget Enforcement Integration",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-034.009",
    name: "MCP Server Authoritative Disable-State & Commit-Fence Integration",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-034",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0086","AML.T0101"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-H-035",
    name: "Defensive-Agent & Response-Automation Hardening",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0101","AML.T0081","AML.T0099","AML.T0108"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026","ASI10:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-H-036",
    name: "Multilingual & Locale-Stratified Prompt Safety Classifier Evaluation",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0054","AML.T0068","AML.T0015","AML.T0043","AML.T0123"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-037",
    name: "Reasoning-State Security & Compute Controls",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0034.001","AML.T0085","AML.T0085.002","AML.T0085.003","AML.T0136"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM06:2026","LLM08:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-037.001",
    name: "Reasoning-Trace Confidentiality & Storage Controls",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-037",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0085.002","AML.T0085.003","AML.T0136","AML.T0085"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM08:2026"] }
    ]
  },
  {
    id: "AID-H-037.002",
    name: "Thinking-Budget & Reasoning Compute Bounding",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-037",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0034","AML.T0034.001","AML.T0029"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] }
    ]
  },
  {
    id: "AID-H-037.003",
    name: "Provider Reasoning-Block Round-Trip Integrity",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-037",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-H-038",
    name: "Inference Serving Runtime Surface & Privileged Capability Governance",
    tactic: "harden",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0006","AML.T0006.002","AML.T0029","AML.T0040","AML.T0049","AML.T0112.001","AML.T0122","AML.T0132","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-H-038.001",
    name: "Inference Runtime Listener & Protocol Conformance",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-038",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0040","AML.T0049","AML.T0122","AML.T0132","AML.T0006","AML.T0006.002"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-H-038.002",
    name: "Inference Runtime Privileged Operation Authorization",
    tactic: "harden",
    kind: "sub-technique",
    parentId: "AID-H-038",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0122","AML.T0132","AML.T0149","AML.T0112.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML10:2023"] }
    ]
  },
  {
    id: "AID-D-001",
    name: "Adversarial Input, Prompt Injection & Signal-Authenticity Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043","AML.T0043.003","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0052.001","AML.T0054","AML.T0068","AML.T0073","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0085","AML.T0085.003","AML.T0088","AML.T0094","AML.T0123","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026","LLM07:2026","LLM08:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI03:2026","ASI06:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-D-001.001",
    name: "Per-Prompt Content, Intent & Obfuscation Analysis",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0054","AML.T0068","AML.T0015","AML.T0123"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-001.002",
    name: "Synthetic Media & Deepfake Forensics",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0043","AML.T0043.003","AML.T0052.001","AML.T0073","AML.T0088"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI09:2026"] }
    ]
  },
  {
    id: "AID-D-001.003",
    name: "Vector-Space Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] }
    ]
  },
  {
    id: "AID-D-001.004",
    name: "Active Prompt Integrity Check (Canary Tokens)",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0054","AML.T0085.003","AML.T0085"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM08:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-D-001.005",
    name: "Recalled Memory Pre-Rehydration Scanning",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051.001","AML.T0051.002","AML.T0068","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0094","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-001.006",
    name: "Prompt Gate Decision Telemetry Correlation",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0054","AML.T0068","AML.T0015"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-002",
    name: "AI Model Anomaly & Performance Drift Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0020","AML.T0031","AML.T0034","AML.T0034.001","AML.T0043","AML.T0043.004","AML.T0051","AML.T0054"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM05:2026","LLM06:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023","ML02:2023","ML08:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-002.001",
    name: "Input / Output Distribution Drift Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0031","AML.T0015","AML.T0020","AML.T0043"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023","ML02:2023","ML01:2023"] }
    ]
  },
  {
    id: "AID-D-002.002",
    name: "Labeled Performance Tracking with Ground Truth Feedback Loop",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0031","AML.T0015","AML.T0020"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023","ML02:2023","ML10:2023","ML01:2023"] }
    ]
  },
  {
    id: "AID-D-002.003",
    name: "White-Box Transformer Internal-Signal Anomaly Telemetry",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043.004","AML.T0031"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML10:2023","ML01:2023","ML08:2023"] }
    ]
  },
  {
    id: "AID-D-002.004",
    name: "Reasoning Trace & Thinking-Token Anomaly Telemetry",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0034","AML.T0034.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] }
    ]
  },
  {
    id: "AID-D-002.005",
    name: "Emitted Reasoning-Trace Semantic Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0054"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-003",
    name: "AI Output Monitoring & Policy-Violation Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0024","AML.T0048","AML.T0048.003","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0052","AML.T0052.000","AML.T0053","AML.T0054","AML.T0061","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0082","AML.T0084","AML.T0084.001","AML.T0084.002","AML.T0085","AML.T0085.000","AML.T0085.001","AML.T0085.002","AML.T0085.003","AML.T0086","AML.T0092","AML.T0094","AML.T0098","AML.T0102","AML.T0108","AML.T0117","AML.T0118","AML.T0118.000","AML.T0123","AML.T0126","AML.T0136","AML.T0137","AML.T0137.003","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM05:2026","LLM06:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI06:2026","ASI08:2026","ASI09:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-003.001",
    name: "Harmful Text & Token Output Policy-Violation Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048","AML.T0048.003","AML.T0054","AML.T0052","AML.T0052.000"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI09:2026"] }
    ]
  },
  {
    id: "AID-D-003.002",
    name: "Sensitive Information & Data Leakage Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0024","AML.T0048.003","AML.T0085","AML.T0085.000","AML.T0085.001","AML.T0086","AML.T0082","AML.T0098","AML.T0085.002","AML.T0137.003","AML.T0085.003","AML.T0136","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-003.003",
    name: "Agentic Tool Use & Action Policy Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0086","AML.T0051","AML.T0051.001","AML.T0051.002","AML.T0084","AML.T0084.001","AML.T0098","AML.T0102","AML.T0085","AML.T0085.001","AML.T0084.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI10:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-D-003.004",
    name: "Tool-Call Sequence Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0051","AML.T0051.001","AML.T0051.002","AML.T0086","AML.T0051.000","AML.T0108","AML.T0117","AML.T0126"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI08:2026","ASI10:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-003.005",
    name: "Stateful Session Monitoring: Intent Drift + Invariant-Breach Signals",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0051.002","AML.T0054","AML.T0053","AML.T0080","AML.T0080.001","AML.T0086","AML.T0094"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026","ASI02:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-003.006",
    name: "Memory Write-Abuse & Drift Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0051","AML.T0051.001","AML.T0061","AML.T0092","AML.T0118","AML.T0118.000","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-003.007",
    name: "Sensitive Attribute Inference Detection & Escalation",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0024","AML.T0048.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML03:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-D-003.008",
    name: "Generated Media & Binary Output Policy-Violation Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048","AML.T0123"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-D-003.009",
    name: "Outbound Instruction Payload & Prompt-Propagation Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0143","AML.T0061"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-004",
    name: "AI Artifact, Runtime Configuration, Route & Lifecycle Integrity Monitoring",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0011","AML.T0011.000","AML.T0011.002","AML.T0018","AML.T0018.000","AML.T0018.001","AML.T0018.003","AML.T0020","AML.T0073","AML.T0074","AML.T0076","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0081","AML.T0092","AML.T0107","AML.T0110","AML.T0110.001","AML.T0112.001","AML.T0115","AML.T0115.001","AML.T0120","AML.T0142","AML.T0147.000","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023","ML02:2023","ML06:2023","ML07:2023","ML09:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI04:2026","ASI05:2026","ASI06:2026","ASI07:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-004.001",
    name: "Static Artifact Integrity Re-verification & Drift Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.000","AML.T0018.003","AML.T0018","AML.T0018.000","AML.T0018.001","AML.T0076","AML.T0010","AML.T0010.001","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0074","AML.T0112.001","AML.T0142","AML.T0148","AML.T0020","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML07:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-D-004.002",
    name: "Confidential Runtime Remote-Attestation Verification",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-D-004.003",
    name: "Runtime Configuration & Policy Drift Detection and Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0081","AML.T0010.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI10:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-004.004",
    name: "Model Source & Namespace Drift Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0115","AML.T0010","AML.T0010.003","AML.T0074","AML.T0115.001","AML.T0120"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML07:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-D-004.005",
    name: "Runtime Turn-Chain Integrity Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0074","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0092"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023","ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI07:2026"] }
    ]
  },
  {
    id: "AID-D-004.006",
    name: "Effective Route & Failover Drift Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-D-004.007",
    name: "AI Lifecycle-Path Drift Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0080"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-004.008",
    name: "AI Runtime Code and Module Loading Integrity Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0011","AML.T0110","AML.T0110.001","AML.T0011.002","AML.T0011.000","AML.T0010.001","AML.T0107","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-D-005",
    name: "AI Activity Logging, Monitoring & Threat Hunting",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0005","AML.T0005.001","AML.T0011","AML.T0011.002","AML.T0025","AML.T0029","AML.T0034","AML.T0034.000","AML.T0034.001","AML.T0034.002","AML.T0040","AML.T0050","AML.T0053","AML.T0072","AML.T0073","AML.T0085","AML.T0085.000","AML.T0085.001","AML.T0086","AML.T0096","AML.T0110","AML.T0110.001","AML.T0112","AML.T0112.000","AML.T0114","AML.T0126","AML.T0130","AML.T0131","AML.T0135","AML.T0138","AML.T0140","AML.T0141","AML.T0142","AML.T0148","AML.T0151"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM05:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI04:2026","ASI06:2026","ASI07:2026","ASI08:2026","ASI10:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-D-005.001",
    name: "AI System Log Generation & Collection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0138"] }
    ]
  },
  {
    id: "AID-D-005.002",
    name: "AI Detection Rule Lifecycle, Delivery & Health",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: []
  },
  {
    id: "AID-D-005.003",
    name: "Proactive AI Threat Hunting",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0040","AML.T0131","AML.T0130","AML.T0005.001","AML.T0085.000","AML.T0135","AML.T0140","AML.T0141","AML.T0005","AML.T0085"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM05:2026","LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-005.004",
    name: "Specialized Agent & Session Logging",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI06:2026","ASI10:2026","ASI01:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-005.005",
    name: "Accelerator Telemetry Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0151"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-D-005.006",
    name: "Agent Registry & Resolution Telemetry Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0073"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI04:2026","ASI07:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-005.007",
    name: "Token, Tool-Use, Request-Parameter & Cost Spike Detection & Alerting",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0034","AML.T0034.000","AML.T0034.001","AML.T0034.002","AML.T0029","AML.T0053","AML.T0040","AML.T0126"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-005.008",
    name: "Read-only Agentic Alert Triage",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: []
  },
  {
    id: "AID-D-005.009",
    name: "AI-Service C2 & Abuse-Channel Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0096","AML.T0085","AML.T0085.001","AML.T0086","AML.T0025","AML.T0114","AML.T0072"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-005.010",
    name: "Telemetry Pipeline Health & Sensor-Loss Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0138"] }
    ]
  },
  {
    id: "AID-D-005.011",
    name: "Incident-Time AI Volatile-State Capture & Evidence Preservation",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: []
  },
  {
    id: "AID-D-005.012",
    name: "AI Host Process Lineage & Persistence-Write Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-005",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0050","AML.T0112","AML.T0112.000","AML.T0142","AML.T0011","AML.T0011.002","AML.T0110","AML.T0110.001","AML.T0148"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-D-006",
    name: "Explainability (XAI) Manipulation Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0031","AML.T0043"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023","ML10:2023","ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI09:2026"] }
    ]
  },
  {
    id: "AID-D-007",
    name: "Multimodal Inconsistency Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0043","AML.T0043.003","AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0052.001","AML.T0068","AML.T0123","AML.T0129"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-007.001",
    name: "Batch Cross-Modal Consistency & Artifact Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0015","AML.T0043","AML.T0043.003","AML.T0052.001","AML.T0123","AML.T0129","AML.T0068"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-007.002",
    name: "Realtime Multimodal Stream & Session Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-007",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0052.001","AML.T0043","AML.T0015","AML.T0129"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-008",
    name: "Secondary AI Defender Fusion & Assurance",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015","AML.T0051","AML.T0054"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-D-009",
    name: "Fact Assurance & Multi-Agent Hallucination Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0066","AML.T0067","AML.T0067.000","AML.T0067.002","AML.T0070","AML.T0071","AML.T0080","AML.T0080.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-D-009.001",
    name: "Source-Grounded Claim Verification & Confidence State",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0066","AML.T0067","AML.T0067.000","AML.T0071","AML.T0080","AML.T0080.000","AML.T0067.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-009.002",
    name: "Cross-Agent Hallucination Cascade Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-009",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML09:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-D-010",
    name: "AI Goal Integrity Monitoring & Deviation Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.000","AML.T0051.001","AML.T0054","AML.T0080","AML.T0108","AML.T0117"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-011",
    name: "Registered Agent Behavior, Interaction & Identity-Abuse Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0073","AML.T0074","AML.T0086","AML.T0091","AML.T0091.000","AML.T0118","AML.T0118.001","AML.T0124","AML.T0126","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026","LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI04:2026","ASI07:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-011.001",
    name: "Agent Behavioral Analytics & Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-011",
    defendsAgainst: [
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-011.002",
    name: "Authenticated Inter-Agent Security Event Contract Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0074","AML.T0118","AML.T0118.001","AML.T0124"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI07:2026","ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-011.003",
    name: "Registered Agent Population Drift",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0073","AML.T0074"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-011.004",
    name: "Non-Human Identity & Delegated Token Abuse Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-011",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0086","AML.T0126","AML.T0139","AML.T0091","AML.T0091.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-D-012",
    name: "GNN Trigger-Response & Graph Anomaly Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0043.004","AML.T0147"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-D-012.001",
    name: "Controlled GNN Backdoor Trigger-Response Testing",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0043.004","AML.T0147"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-D-012.002",
    name: "Calibrated Structure-Feature Relationship Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0043.004"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] }
    ]
  },
  {
    id: "AID-D-012.003",
    name: "Topology-Only Degree & Centrality Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-012",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0043.004"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] }
    ]
  },
  {
    id: "AID-D-013",
    name: "RL Reward & Policy Manipulation Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0020","AML.T0145","AML.T0147","AML.T0147.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML08:2023","ML02:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-014",
    name: "RAG Content, Relevance & Retrieval-Provenance Monitoring",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0066","AML.T0070","AML.T0071","AML.T0099","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-014.001",
    name: "Post-Retrieval Malicious Content Scanning",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-014",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0051","AML.T0066","AML.T0051.001","AML.T0130","AML.T0099"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-014.002",
    name: "Query-Document Semantic Relevance Anomaly Detection",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-014",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0071","AML.T0066"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-014.003",
    name: "Retrieval Source Provenance, Diversity & Coverage Monitoring",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-014",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0071","AML.T0066"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-D-015",
    name: "High-Risk Approval Bypass & HITL Activity Detection",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0086"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI09:2026","ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-016",
    name: "Rogue Agent Discovery & Reputation Escalation",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0103","AML.T0108","AML.T0118","AML.T0118.001","AML.T0124"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI07:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-D-016.001",
    name: "Agent Graph Baseline & New-Agent Discovery",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-016",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0103","AML.T0118","AML.T0118.001","AML.T0124"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026","ASI07:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-D-016.002",
    name: "Reputation Scoring & Containment Escalation Signals",
    tactic: "detect",
    kind: "sub-technique",
    parentId: "AID-D-016",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0108"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026","ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-D-017",
    name: "AI Detection SLO & Alert-Coverage Measurement",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: []
  },
  {
    id: "AID-D-018",
    name: "Production AI-Security Detection Efficacy & Scenario-Coverage Validation",
    tactic: "detect",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0015"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML01:2023"] }
    ]
  },
  {
    id: "AID-I-001",
    name: "AI Execution Sandboxing & Runtime Isolation",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.000","AML.T0011.002","AML.T0025","AML.T0029","AML.T0034","AML.T0050","AML.T0053","AML.T0072","AML.T0089","AML.T0097","AML.T0105","AML.T0106","AML.T0108","AML.T0110","AML.T0110.001","AML.T0114","AML.T0115","AML.T0115.002","AML.T0119","AML.T0120","AML.T0122","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM04:2026","LLM05:2026","LLM06:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023","ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI04:2026","ASI05:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-I-001.001",
    name: "Container-Based Isolation",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0072","AML.T0029","AML.T0034","AML.T0105","AML.T0089"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI05:2026","ASI04:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-I-001.002",
    name: "MicroVM & Low-Level Sandboxing",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.000","AML.T0053","AML.T0072","AML.T0089","AML.T0050","AML.T0105","AML.T0106","AML.T0011.002","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM04:2026","LLM05:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026","ASI02:2026","ASI04:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-I-001.003",
    name: "Ephemeral Single-Use Sandboxes for Tools",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.002","AML.T0050","AML.T0072","AML.T0053"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-I-001.004",
    name: "Sandbox Network Egress Restrictions",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0072","AML.T0025","AML.T0108","AML.T0114","AML.T0120","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-I-001.005",
    name: "Safe Ephemeral Detonation & Attested Raw Observation Reporting",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0110","AML.T0115","AML.T0115.002","AML.T0110.001","AML.T0011.002","AML.T0011.000","AML.T0050","AML.T0072","AML.T0025","AML.T0097","AML.T0119","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026"] }
    ]
  },
  {
    id: "AID-I-002",
    name: "Network Segmentation & Isolation for AI Systems",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0036","AML.T0044","AML.T0049","AML.T0072","AML.T0075","AML.T0096","AML.T0108","AML.T0114","AML.T0120","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI07:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-I-002.001",
    name: "Internal AI Network Segmentation",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0044","AML.T0036","AML.T0075","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI10:2026","ASI07:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-I-002.002",
    name: "Secure External AI Service Connectivity",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-002",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0049","AML.T0072","AML.T0096","AML.T0108","AML.T0114","AML.T0120","AML.T0122"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI07:2026"] }
    ]
  },
  {
    id: "AID-I-003",
    name: "Quarantine & Throttling of AI Interactions",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0005","AML.T0005.001","AML.T0029","AML.T0034","AML.T0034.000","AML.T0034.001","AML.T0034.002","AML.T0040","AML.T0046","AML.T0053","AML.T0086","AML.T0096","AML.T0101","AML.T0126","AML.T0135","AML.T0140"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026","LLM06:2026","LLM07:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI08:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-I-003.001",
    name: "Detection-Driven Quarantine & Safe-Mode Downgrade",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034.002","AML.T0046","AML.T0096"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026","LLM07:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026","ASI08:2026","ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-003.002",
    name: "Identity, Session & API Rate-Limit Throttling",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0034.000","AML.T0040","AML.T0096","AML.T0126","AML.T0005.001","AML.T0135","AML.T0140","AML.T0005"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-I-003.003",
    name: "Resource, Token & Spend Budget Throttling",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0029","AML.T0034","AML.T0034.001","AML.T0034.002","AML.T0046","AML.T0126"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI08:2026"] }
    ]
  },
  {
    id: "AID-I-003.004",
    name: "High-Risk Agent Action Containment",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053","AML.T0086","AML.T0101"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM07:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-004",
    name: "Agent Memory & State Isolation",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.002","AML.T0051","AML.T0051.001","AML.T0061","AML.T0070","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0081","AML.T0090","AML.T0092","AML.T0099","AML.T0118","AML.T0118.000","AML.T0118.001","AML.T0121","AML.T0124","AML.T0130","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM05:2026","LLM06:2026","LLM07:2026","LLM08:2026","LLM09:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI03:2026","ASI06:2026","ASI07:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-I-004.001",
    name: "Runtime Context Isolation & Hygiene",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0061","AML.T0080.000","AML.T0080.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI08:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-004.002",
    name: "Persistent Memory Partitioning (Trust & Tenant Isolation)",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0080.000","AML.T0118","AML.T0118.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM05:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-004.003",
    name: "Cryptographic Memory Integrity (Signed Write/Verify Read)",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080.000","AML.T0070","AML.T0118","AML.T0118.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-I-004.004",
    name: "Transactional Promotion Gates (Quarantine -> Trusted)",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0070","AML.T0080.000","AML.T0099","AML.T0118","AML.T0118.000","AML.T0130","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-I-004.005",
    name: "Memory TTL, Staleness Decay & Forced Forgetting",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0051","AML.T0061"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM07:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-I-004.006",
    name: "Agent Identity & Persistent State File Write Protection",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0081","AML.T0011.002","AML.T0080","AML.T0080.000","AML.T0121"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-I-004.007",
    name: "Task-Bounded Context Segmentation & Secret Demotion",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0090"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM08:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI03:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-I-004.008",
    name: "Context Summary & Compaction Integrity",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0080","AML.T0080.000","AML.T0092"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM07:2026","LLM08:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-I-004.009",
    name: "Peer-Agent Message Context Quarantine & Promotion",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-004",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0080","AML.T0080.001","AML.T0118","AML.T0118.001","AML.T0124","AML.T0143"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026","ASI07:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-I-005",
    name: "Emergency \"Kill-Switch\" / AI System Halt",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048","AML.T0034","AML.T0034.002","AML.T0108","AML.T0053","AML.T0117"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026","ASI08:2026","ASI01:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-I-006",
    name: "Federated Client Quarantine & Exclusion",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0147","AML.T0147.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023"] }
    ]
  },
  {
    id: "AID-I-007",
    name: "Client-Side AI Execution Isolation",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0025","AML.T0037","AML.T0053","AML.T0077","AML.T0112.000","AML.T0112","AML.T0113","AML.T0114","AML.T0089","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM04:2026","LLM10:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI05:2026","ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-008",
    name: "Task-Scoped Browser & Computer-Use Workspace Isolation for Agents",
    tactic: "isolate",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011.003","AML.T0051.001","AML.T0053","AML.T0067","AML.T0067.001","AML.T0067.003","AML.T0086","AML.T0089","AML.T0091.001","AML.T0100","AML.T0101","AML.T0112","AML.T0112.000","AML.T0113"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM07:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-I-008.001",
    name: "Ephemeral Browser Context Lifecycle & Storage Partitioning",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0113","AML.T0091.001","AML.T0089"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-I-008.002",
    name: "Cross-Origin Read/Write Segmentation with Step-Up Confirmation",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051.001","AML.T0086","AML.T0101","AML.T0067","AML.T0067.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM07:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-I-008.003",
    name: "Download & Clipboard Transfer Quarantine",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0086","AML.T0100"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-I-008.004",
    name: "Desktop Computer-Use Workspace Isolation & Action Confirmation",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051.001","AML.T0053","AML.T0086","AML.T0089","AML.T0100","AML.T0101","AML.T0112","AML.T0112.000","AML.T0113","AML.T0091.001","AML.T0067","AML.T0067.003"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI03:2026","ASI05:2026","ASI09:2026"] }
    ]
  },
  {
    id: "AID-I-008.005",
    name: "Magic-Link & Authentication-Bearing Navigation Isolation",
    tactic: "isolate",
    kind: "sub-technique",
    parentId: "AID-I-008",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011.003","AML.T0100","AML.T0113","AML.T0091.001","AML.T0067","AML.T0067.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026","LLM10:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-DV-001",
    name: "Honeypot AI Services & Decoy Models/APIs",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0006","AML.T0040","AML.T0048.004","AML.T0051","AML.T0051.000","AML.T0054","AML.T0005","AML.T0005.001","AML.T0116","AML.T0006.002","AML.T0137.002","AML.T0135","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-DV-002",
    name: "Honey Data, Decoy Artifacts & Canary Tokens for AI",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0002.002","AML.T0025","AML.T0035","AML.T0005","AML.T0005.000","AML.T0064","AML.T0095.000","AML.T0055","AML.T0083","AML.T0098","AML.T0075","AML.T0126","AML.T0085.000","AML.T0085.001","AML.T0085","AML.T0002","AML.T0002.001"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-DV-003",
    name: "Dynamic Response Manipulation for AI Interactions",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0005","AML.T0005.001","AML.T0053","AML.T0135"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026"] }
    ]
  },
  {
    id: "AID-DV-004",
    name: "AI Output Telemetry Traps & Leak Beacons",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0048.004","AML.T0005","AML.T0005.001","AML.T0135"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM06:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] }
    ]
  },
  {
    id: "AID-DV-005",
    name: "Decoy Agent Behaviors & Canary Tasks",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0051.001","AML.T0054","AML.T0080","AML.T0080.000","AML.T0053","AML.T0133"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI02:2026","ASI10:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-DV-006",
    name: "Synthetic System-Information Decoy Routes",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0007","AML.T0069","AML.T0013","AML.T0014","AML.T0006","AML.T0069.001","AML.T0069.002","AML.T0084","AML.T0084.000","AML.T0084.001","AML.T0089","AML.T0075","AML.T0116","AML.T0006.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-DV-007",
    name: "Training-Data Provenance & Behavioral Canaries",
    tactic: "deceive",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0137.003","AML.T0137"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] }
    ]
  },
  {
    id: "AID-E-001",
    name: "Compromised Credential, Session, Principal & Grant Eviction",
    tactic: "evict",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0055","AML.T0091","AML.T0091.000","AML.T0091.001","AML.T0121","AML.T0125","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-E-001.001",
    name: "Root & Long-Lived Credential Object Eviction",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0121","AML.T0055","AML.T0091","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-E-001.002",
    name: "Issued Token, Authentication Session & Lease Revocation",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0091","AML.T0091.000","AML.T0091.001","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM02:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML05:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-E-001.003",
    name: "AI Agent & Workload Principal and Issuance Disablement",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0121","AML.T0125","AML.T0139"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-E-001.004",
    name: "Delegated Grant & Connected-App Authorization Revocation",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0121"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-E-002",
    name: "AI Runtime Process, Lease & Pod Eviction",
    tactic: "evict",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0051","AML.T0072","AML.T0108","AML.T0114","AML.T0034","AML.T0103","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM06:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI10:2026","ASI05:2026","ASI02:2026","ASI08:2026","ASI01:2026"] }
    ]
  },
  {
    id: "AID-E-003",
    name: "Malicious AI Artifact Quarantine, Eviction & Recovery Routing",
    tactic: "evict",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0010.001","AML.T0010.002","AML.T0010.003","AML.T0010.004","AML.T0010.005","AML.T0011","AML.T0011.000","AML.T0011.001","AML.T0011.002","AML.T0018","AML.T0018.000","AML.T0018.003","AML.T0020","AML.T0043.004","AML.T0059","AML.T0070","AML.T0071","AML.T0076","AML.T0081","AML.T0110","AML.T0110.000","AML.T0110.001","AML.T0115","AML.T0115.001","AML.T0115.002","AML.T0121","AML.T0142","AML.T0147","AML.T0147.000","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-E-003.001",
    name: "Compromised Model Quarantine & Recovery Routing",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.000","AML.T0018.003","AML.T0010","AML.T0010.003","AML.T0018","AML.T0018.000","AML.T0076","AML.T0043.004","AML.T0147","AML.T0148"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML10:2023","ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-E-003.002",
    name: "Manifest-Bound Poisoned Dataset & Graph Eviction",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0020","AML.T0059","AML.T0070","AML.T0071","AML.T0010.002","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI04:2026"] }
    ]
  },
  {
    id: "AID-E-003.003",
    name: "Confirmed Malicious Code & Persistence Eviction",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0110.001","AML.T0110.000","AML.T0010.005","AML.T0011.002","AML.T0010","AML.T0010.001","AML.T0010.004","AML.T0011.001","AML.T0115.002","AML.T0081","AML.T0110","AML.T0121","AML.T0142","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026"] }
    ]
  },
  {
    id: "AID-E-003.005",
    name: "LLM Adapter & Derivative Artifact Removal",
    tactic: "evict",
    kind: "sub-technique",
    parentId: "AID-E-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0011.000","AML.T0018.003","AML.T0018","AML.T0115.001","AML.T0010","AML.T0010.003","AML.T0147","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-E-004",
    name: "Incident Exploit-Path Closure Verification",
    tactic: "evict",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0010","AML.T0010.001","AML.T0011.001","AML.T0072","AML.T0031","AML.T0105","AML.T0106","AML.T0107","AML.T0010.004","AML.T0081"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM03:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI05:2026","ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-E-005",
    name: "Compromised Durable Application Session & Agent State Teardown",
    tactic: "evict",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0091.001","AML.T0108","AML.T0092","AML.T0121","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM02:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026","ASI10:2026","ASI08:2026","ASI01:2026","ASI02:2026"] }
    ]
  },
  {
    id: "AID-R-001",
    name: "Secure AI Model Restoration & Retraining",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0011.000","AML.T0018","AML.T0018.000","AML.T0018.001","AML.T0018.003","AML.T0020","AML.T0031","AML.T0043.004","AML.T0059","AML.T0076","AML.T0115","AML.T0115.000","AML.T0115.001","AML.T0147","AML.T0147.000","AML.T0147.002","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML06:2023","ML07:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-R-001.001",
    name: "Versioned Model Rollback & Restoration",
    tactic: "restore",
    kind: "sub-technique",
    parentId: "AID-R-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0011","AML.T0115","AML.T0011.000","AML.T0018.003","AML.T0018","AML.T0115.001","AML.T0076","AML.T0031","AML.T0018.000","AML.T0018.001","AML.T0147","AML.T0148","AML.T0149"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026","LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML07:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-R-001.002",
    name: "Model Retraining for Remediation",
    tactic: "restore",
    kind: "sub-technique",
    parentId: "AID-R-001",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0115","AML.T0018","AML.T0115.000","AML.T0020","AML.T0059","AML.T0031","AML.T0043.004","AML.T0147","AML.T0147.000","AML.T0147.002"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023","ML10:2023","ML07:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026"] }
    ]
  },
  {
    id: "AID-R-002",
    name: "Data Integrity Recovery for AI Systems",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0115","AML.T0115.000","AML.T0020","AML.T0059","AML.T0070","AML.T0071","AML.T0066","AML.T0099","AML.T0101","AML.T0147","AML.T0147.000"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM05:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML02:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-R-003",
    name: "Trusted Identity, Context & Capability Re-establishment",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0053","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0091","AML.T0091.000","AML.T0091.001","AML.T0092","AML.T0121","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM03:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026","ASI06:2026"] }
    ]
  },
  {
    id: "AID-R-003.001",
    name: "Post-Incident Identity & Session Re-establishment",
    tactic: "restore",
    kind: "sub-technique",
    parentId: "AID-R-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0012","AML.T0091","AML.T0091.000","AML.T0091.001"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI03:2026"] }
    ]
  },
  {
    id: "AID-R-003.002",
    name: "Trusted Conversational & Agent-State Re-establishment",
    tactic: "restore",
    kind: "sub-technique",
    parentId: "AID-R-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0092","AML.T0080","AML.T0080.000","AML.T0080.001","AML.T0121","AML.T0130"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI06:2026"] }
    ]
  },
  {
    id: "AID-R-003.003",
    name: "Progressive Capability & Privilege Re-enablement",
    tactic: "restore",
    kind: "sub-technique",
    parentId: "AID-R-003",
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0053"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI03:2026"] }
    ]
  },
  {
    id: "AID-R-004",
    name: "Fleet Remediation Propagation & Technical Recurrence Prevention",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: []
  },
  {
    id: "AID-R-005",
    name: "Rapid Vector Index Rollback & Quarantine",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0099","AML.T0059","AML.T0070","AML.T0071","AML.T0051","AML.T0080.000","AML.T0066"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM01:2026","LLM05:2026","LLM09:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI01:2026","ASI06:2026","ASI08:2026"] }
    ]
  },
  {
    id: "AID-R-006",
    name: "Clean-Room AI System Redeployment Orchestration",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0010","AML.T0101"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM04:2026"] },
      { framework: "OWASP ML Top 10 2023", ids: ["ML06:2023","ML10:2023"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI04:2026","ASI06:2026","ASI10:2026"] }
    ]
  },
  {
    id: "AID-R-007",
    name: "External Side-Effect Reconciliation & Compensation",
    tactic: "restore",
    kind: "family",
    parentId: null,
    defendsAgainst: [
      { framework: "MITRE ATLAS", ids: ["AML.T0101"] },
      { framework: "OWASP LLM Top 10 2026", ids: ["LLM03:2026"] },
      { framework: "OWASP Top 10 for Agentic Applications 2026", ids: ["ASI02:2026","ASI08:2026"] }
    ]
  },
]);

/**
 * Flat control-ID list (families + sub-techniques).
 *
 * @type {string[]}
 */
const AIDEFEND_CONTROL_IDS = Object.freeze(AIDEFEND_CATALOG.map((e) => e.id));

/**
 * Family (top-level control) IDs only.
 *
 * @type {string[]}
 */
const AIDEFEND_FAMILY_IDS = Object.freeze(
  AIDEFEND_CATALOG.filter((e) => e.kind === 'family').map((e) => e.id)
);

/**
 * Upstream catalogue version + provenance (surfaced in /health and in
 * the compliance report so an operator can see what was pinned).
 */
const AIDEFEND_CATALOG_VERSION = Object.freeze({
  source: 'https://github.com/edward-playground/aidefense-framework',
  tag: "v1.20261201",
  artefact: "data/data.json",
  dataVersion: "2026.12.01",
  sha256: "665fb4d7951275830822339c025468e0d1fc46aacb68a7243127692b2eb032bc",
  licence: 'CC BY 4.0 (data)',
  attribution: 'AIDEFEND AI Security Defense Framework (aidefend.net) — Edward Lee. Framework content and data licensed under CC BY 4.0.',
  publishedFrameworks: Object.freeze([
    "MITRE ATLAS",
    "OWASP LLM Top 10 2026",
    "OWASP ML Top 10 2023",
    "OWASP Top 10 for Agentic Applications 2026",
  ]),
  deferredFrameworks: Object.freeze([
    "MAESTRO",
    "NIST Adversarial Machine Learning 2025",
    "Cisco Integrated AI Security and Safety Framework",
    "Google Secure AI Framework 2.0 - Risks",
    "Databricks AI Security Framework 3.0",
  ])
});

module.exports = {
  AIDEFEND_CATALOG,
  AIDEFEND_CONTROL_IDS,
  AIDEFEND_FAMILY_IDS,
  AIDEFEND_CATALOG_VERSION
};
