#!/usr/bin/env node
/**
 * Reachability measurement for ADR-089 §D9.5's P11 (cards `t_5bb37679`,
 * `t_1fc71c6e`).
 *
 * READS the live decision chain (JSONL on stdin or --file) and runs EVERY
 * record through the mapper's OWN `classify()` — the same pure function the
 * production path uses. For every rule it reports:
 *
 *   - the rule's CANDIDATE POPULATION — the records whose `action.type` the
 *     rule's predicate reads (derived from the mapper SOURCE, not hand-kept),
 *   - how many of those candidates actually FIRE the rule,
 *   - the record shapes that do NOT fire (the absent shape / the traffic
 *     fact), so a zero can be EXPLAINED rather than asserted.
 *
 * The output is a MEASUREMENT. The catalogue's `reachability` receipt is a
 * claim about this tree at this instant; this script is the instrument that
 * makes the claim checkable.
 *
 * Usage:
 *   docker exec aware-2-coordinator cat /data/audit/decision-chain.jsonl \
 *     | node scripts/measure-fca-reachability.js
 *   node scripts/measure-fca-reachability.js --file /path/to/chain.jsonl
 *
 * This script READS. It never writes.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');
const MAPPER_PATH = path.join(ROOT, 'src/compliance/fca-ai-agents-mapper.js');
const mapper = require(MAPPER_PATH);
const cat = require(path.join(ROOT, 'src/compliance/fca-ai-agents-catalog.js'));

const RULE_TABLE = mapper.RULE_TABLE;
const CONTROLS = cat.FCA_AI_AGENTS_CONTROLS;

// ---------------------------------------------------------------------------
// DERIVE each rule's candidate population from the mapper SOURCE.
//
// A rule's predicate reads `action.type === '<X>'` (directly, or via a helper
// that itself keys on the action type). The candidate population is therefore
// the records whose `action.type` is that X. Parsing the source keeps the
// population DERIVED: if the predicate changes, the measurement follows.
// ---------------------------------------------------------------------------
function deriveCandidateTypes() {
  const src = fs.readFileSync(MAPPER_PATH, 'utf8');

  // Helper function bodies, indexed by name.
  const helperBodies = new Map();
  const fnRe = /function ([A-Za-z0-9_]+)\s*\([^)]*\)\s*\{/g;
  let fm;
  while ((fm = fnRe.exec(src)) !== null) {
    const name = fm[1];
    const bodyStart = fm.index + fm[0].length;
    let depth = 1;
    let i = bodyStart;
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
    }
    helperBodies.set(name, src.slice(bodyStart, i - 1));
  }

  // `const x = helperFn(...)` assignments inside classify() — the dataflow
  // that lets a guard on `acs` resolve to `acsVerdict(event)`.
  const classifyStart = src.indexOf('function classify(');
  const classifyEnd = src.indexOf('\nfunction ', classifyStart + 10);
  const classifyBody = src.slice(classifyStart, classifyEnd);
  const varToHelper = new Map();
  const assignRe = /(?:const|let)\s+([A-Za-z0-9_]+)\s*=\s*([A-Za-z0-9_]+)\s*\(/g;
  let am;
  while ((am = assignRe.exec(classifyBody)) !== null) {
    if (helperBodies.has(am[2])) varToHelper.set(am[1], am[2]);
  }

  function typesIn(text) {
    const types = new Set();
    let t;
    const tre = /(?:actionType|action\.type|event\.action\.type)\s*[!=]==?\s*'([a-z_]+)'/g;
    while ((t = tre.exec(text)) !== null) types.add(t[1]);
    return types;
  }

  // The GUARD of each rule: the `if (...)` immediately preceding its
  // emitRule call. The guard is what reads the record shape.
  const emitRe = /if\s*\(([\s\S]{0,600}?)\)\s*\{\s*emitRule\(matched,\s*mapper,\s*event,\s*'([a-z0-9-]+)'/g;
  const out = new Map();
  let em;
  while ((em = emitRe.exec(classifyBody)) !== null) {
    const guard = em[1];
    const rule = em[2];
    const types = typesIn(guard);
    // Helpers called in the guard.
    for (const [hname, hbody] of helperBodies) {
      if (!new RegExp(`\\b${hname}\\s*\\(`).test(guard)) continue;
      for (const t of typesIn(hbody)) types.add(t);
    }
    // Vars in the guard that were assigned from a helper call.
    for (const [v, h] of varToHelper) {
      if (!new RegExp(`\\b${v}\\b`).test(guard)) continue;
      for (const t of typesIn(helperBodies.get(h))) types.add(t);
    }
    out.set(rule, [...types]);
  }
  return out;
}

const CANDIDATE_TYPES = deriveCandidateTypes();

async function main() {
  const argv = process.argv.slice(2);
  const fileIdx = argv.indexOf('--file');
  const input = fileIdx >= 0 ? fs.createReadStream(argv[fileIdx + 1], 'utf8') : process.stdin;

  const m = mapper.createFCAIAgentsMapper({ enableWrites: false });

  let total = 0;
  let unparsed = 0;
  const typeCounts = new Map();
  const ruleFires = new Map();          // rule -> count
  const ruleCandidates = new Map();     // rule -> count of candidate-typed records
  const ruleNonFireSamples = new Map(); // rule -> up to 3 non-firing candidate records (trimmed)
  const classifyErrors = new Map();
  // Per-action-type FACTS, so a receipt's note can state what was measured
  // rather than what was assumed.
  const typeFacts = new Map();

  for (const rule of Object.keys(RULE_TABLE)) {
    ruleFires.set(rule, 0);
    ruleCandidates.set(rule, 0);
    ruleNonFireSamples.set(rule, []);
  }

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    const t = line.trim();
    if (!t) continue;
    let event;
    try {
      event = JSON.parse(t);
    } catch (err) {
      unparsed++;
      continue;
    }
    total++;
    const action = event.action || {};
    const aType = action.type || '(none)';
    typeCounts.set(aType, (typeCounts.get(aType) || 0) + 1);

    let anns = [];
    try {
      anns = mapper.classify(m, event) || [];
    } catch (err) {
      const key = (err && err.message) || String(err);
      classifyErrors.set(key, (classifyErrors.get(key) || 0) + 1);
      anns = [];
    }
    const firedRules = new Set(
      anns.map(a => a && a.classification && a.classification.rule).filter(Boolean)
    );

    // Per-type facts, collected as the chain streams past.
    let facts = typeFacts.get(aType);
    if (!facts) {
      facts = {
        count: 0,
        withAgentId: 0,
        withSessionId: 0,
        withContextAgentId: 0,
        withEmptyParameters: 0,
        withAmountCurrencyPair: 0,
        distinctToolIds: new Set()
      };
      typeFacts.set(aType, facts);
    }
    {
      const parameters = (action.parameters && typeof action.parameters === 'object') ? action.parameters : {};
      const keys = Object.keys(parameters);
      if ((event.actor || {}).agentId) facts.withAgentId++;
      if ((event.context || {}).sessionId) facts.withSessionId++;
      if ((event.context || {}).agentId) facts.withContextAgentId++;
      if (keys.length === 0) facts.withEmptyParameters++;
      const hasAmount = keys.some(k => /amount|value|sum|total/i.test(k));
      const hasCurrency = keys.some(k => /currency|ccy/i.test(k));
      if (hasAmount && hasCurrency) facts.withAmountCurrencyPair++;
      if (action.toolId) facts.distinctToolIds.add(action.toolId);
      facts.count++;
    }

    for (const [rule, types] of CANDIDATE_TYPES) {
      if (!types.includes(aType)) continue;
      ruleCandidates.set(rule, ruleCandidates.get(rule) + 1);
      if (firedRules.has(rule)) {
        ruleFires.set(rule, ruleFires.get(rule) + 1);
      } else {
        const samples = ruleNonFireSamples.get(rule);
        if (samples.length < 3) {
          const parameters = (action.parameters && typeof action.parameters === 'object') ? action.parameters : {};
          samples.push({
            timestamp: event.timestamp,
            decisionId: event.decisionId,
            actionType: aType,
            toolId: action.toolId || null,
            parameterKeys: Object.keys(parameters),
            actorAgentId: (event.actor || {}).agentId || null,
            contextAgentId: (event.context || {}).agentId || null,
            reason: action.reason || null,
            outcomeSuccess: (event.outcome || {}).success
          });
        }
      }
    }
  }

  const out = {
    measuredAt: new Date().toISOString().slice(0, 10),
    liveChainRecords: total,
    unparsedLines: unparsed,
    classifyErrors: Object.fromEntries(classifyErrors),
    actionTypeCounts: Object.fromEntries([...typeCounts.entries()].sort((a, b) => b[1] - a[1])),
    actionTypeFacts: Object.fromEntries([...typeFacts.entries()].map(([t, f]) => [t, {
      count: f.count,
      withAgentId: f.withAgentId,
      withContextAgentId: f.withContextAgentId,
      withSessionId: f.withSessionId,
      withEmptyParameters: f.withEmptyParameters,
      withAmountCurrencyPair: f.withAmountCurrencyPair,
      distinctToolIds: [...f.distinctToolIds].sort()
    }])),
    rules: {},
    controls: {}
  };

  // Per-rule and per-control measurement.
  for (const [rule, cs] of Object.entries(RULE_TABLE)) {
    const types = CANDIDATE_TYPES.get(rule) || [];
    out.rules[rule] = {
      candidateActionTypes: types,
      candidatePopulation: ruleCandidates.get(rule) || 0,
      fires: ruleFires.get(rule) || 0,
      doesNotFireSamples: ruleNonFireSamples.get(rule) || []
    };
  }

  // A control's candidate population is the number of records whose
  // `action.type` is in the UNION of its rules' candidate types — the
  // population the control's rule(s) could have fired on.
  for (const [rule, cs] of Object.entries(RULE_TABLE)) {
    for (const c of cs) {
      const id = c.id;
      const entry = out.controls[id] = out.controls[id] || { rules: [] };
      const types = CANDIDATE_TYPES.get(rule) || [];
      entry.rules.push({
        rule,
        fires: ruleFires.get(rule) || 0,
        candidatePopulation: ruleCandidates.get(rule) || 0,
        candidateActionTypes: types
      });
    }
  }
  for (const [id, entry] of Object.entries(out.controls)) {
    const unionTypes = new Set();
    for (const r of entry.rules) for (const t of r.candidateActionTypes) unionTypes.add(t);
    entry.candidateActionTypes = [...unionTypes].sort();
    entry.candidatePopulation = [...unionTypes].reduce(
      (sum, t) => sum + (typeCounts.get(t) || 0), 0);
    entry.firesOnLiveRecords = entry.rules.reduce((sum, r) => sum + r.fires, 0);
    entry.catalogueReceipt = CONTROLS[id] && CONTROLS[id].reachability
      ? {
        rules: CONTROLS[id].reachability.rules,
        measuredAt: CONTROLS[id].reachability.measuredAt,
        liveChainRecords: CONTROLS[id].reachability.liveChainRecords,
        firesOnLiveRecords: CONTROLS[id].reachability.firesOnLiveRecords,
        note: CONTROLS[id].reachability.note
      }
      : null;
    // Does the catalogue receipt agree with what was MEASURED now?
    if (entry.catalogueReceipt) {
      entry.receiptAgreesWithMeasurement =
        entry.catalogueReceipt.firesOnLiveRecords === entry.firesOnLiveRecords
        && entry.catalogueReceipt.liveChainRecords === total;
    } else {
      entry.receiptAgreesWithMeasurement = null;
    }
  }

  console.log(JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
