// SPDX-License-Identifier: Apache-2.0
// src/compliance/fca-rule-shapes.js
//
// DERIVE each FCA-AG rule's record shape from the mapper source.
//
// "Which records can this rule ever fire on?" is a property of the
// predicate, not a hand-kept list. A hand-kept list is a claim: it rots the
// moment a predicate changes, and a checker that compares against it
// measures the claim instead of the tree.
//
// This module derives the answer by reading the mapper's SOURCE: for each
// rule it finds the `if (...)` guard that precedes its `emitRule(...)` call
// and collects the `action.type` values that guard tests — resolving helper
// predicates (`acsVerdict(event)`, `isSandboxDeny(event)`, ...) one level
// deep, and resolving local variables assigned from a helper call.
//
// WHAT THIS IS NOT: a parser for JavaScript. It understands the narrow
// shape this mapper's predicates are written in. That is enough to keep the
// derivation HONEST (it follows the code), and it is verifiable: the
// derived set is cross-checked against the rule's own comment in
// RULE_TABLE, which names the same `action.type` in prose.
//
// Consumers:
//   - scripts/check-adr-089-d9-completeness.js — P11 (the absent shape a
//     zero count must name).
//   - scripts/measure-fca-reachability.js — the candidate population a
//     fire count is measured over.

'use strict';

const fs = require('fs');
const path = require('path');

const MAPPER_PATH = path.join(__dirname, 'fca-ai-agents-mapper.js');

/**
 * @typedef {Object} RuleShapes
 * @property {Map<string, string[]>} byRule       rule name -> candidate action types
 * @property {Map<string, string>}     byControl    control id -> candidate action types
 * @property {Object}                  disagreements rule -> {derived, documented}
 * @property {Object}                  unresolved   rules with no derivable shape
 */

/**
 * Derive the rule -> action-type map from the mapper source.
 *
 * @param {Object} [opts]
 * @param {string} [opts.mapperPath] - path to the mapper module
 * @param {Object} [opts.ruleTable]  - the mapper's RULE_TABLE
 * @returns {RuleShapes}
 */
function deriveRuleShapes(opts = {}) {
  const mapperPath = opts.mapperPath || MAPPER_PATH;
  const ruleTable = opts.ruleTable || require(mapperPath).RULE_TABLE;
  const src = fs.readFileSync(mapperPath, 'utf8');

  // --- helper function bodies, indexed by name -------------------------
  const helperBodies = new Map();
  const fnRe = /function ([A-Za-z0-9_]+)\s*\([^)]*\)\s*\{/g;
  let fm;
  while ((fm = fnRe.exec(src)) !== null) {
    const bodyStart = fm.index + fm[0].length;
    let depth = 1;
    let i = bodyStart;
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
    }
    helperBodies.set(fm[1], src.slice(bodyStart, i - 1));
  }

  // --- `const x = helperFn(...)` inside classify() ----------------------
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

  // --- the guard of each rule -------------------------------------------
  // The `if (...)` immediately preceding its `emitRule(...)` call.
  const emitRe = /if\s*\(([\s\S]{0,600}?)\)\s*\{\s*emitRule\(matched,\s*mapper,\s*event,\s*'([a-z0-9-]+)'/g;
  const byRule = new Map();
  const paramPatternsByRule = new Map();
  let em;
  while ((em = emitRe.exec(classifyBody)) !== null) {
    const guard = em[1];
    const rule = em[2];
    const types = typesIn(guard);
    // Helpers reachable from the guard — their bodies contribute both the
    // action-type test and the PARAMETER-KEY patterns the predicate reads.
    const reachable = new Set();
    for (const [hname, hbody] of helperBodies) {
      if (!new RegExp(`\\b${hname}\\s*\\(`).test(guard)) continue;
      reachable.add(hname);
      for (const t of typesIn(hbody)) types.add(t);
    }
    for (const [v, h] of varToHelper) {
      if (!new RegExp(`\\b${v}\\b`).test(guard)) continue;
      reachable.add(h);
      for (const t of typesIn(helperBodies.get(h))) types.add(t);
    }
    byRule.set(rule, [...types].sort());

    // The parameter-key discriminators the predicate reads, derived from the
    // reachable helpers' own regexes (e.g. /amount|value|sum|total/i).
    const pats = new Set();
    for (const hname of reachable) {
      const body = helperBodies.get(hname) || '';
      let pr;
      const pre = /\/([a-z_|]+)\/i/g;
      while ((pr = pre.exec(body)) !== null) pats.add(pr[1]);
    }
    paramPatternsByRule.set(rule, [...pats].sort());
  }

  // --- cross-check against RULE_TABLE's own comments --------------------
  // Each rule's comment names the action type it reads, in prose. A
  // derivation that disagrees with the prose means the source changed and
  // the prose did not — a finding, not a silent override.
  const disagreements = {};
  for (const [rule, cs] of Object.entries(ruleTable)) {
    const idx = src.indexOf(`'${rule}': [`);
    if (idx < 0) continue;
    const commentStart = src.lastIndexOf('//', idx);
    const comment = src.slice(commentStart, idx);
    const documented = [...comment.matchAll(/action\.type === '([a-z_]+)'/g)].map(m => m[1]).sort();
    if (documented.length === 0) continue;
    const derived = byRule.get(rule) || [];
    if (JSON.stringify(derived) !== JSON.stringify(documented)) {
      disagreements[rule] = { derived, documented };
    }
  }

  // --- control -> candidate types ---------------------------------------
  const byControl = new Map();
  for (const [rule, cs] of Object.entries(ruleTable)) {
    const types = byRule.get(rule) || [];
    for (const c of cs) {
      const set = new Set(byControl.get(c.id) || []);
      for (const t of types) set.add(t);
      byControl.set(c.id, [...set].sort());
    }
  }

  // --- rules with NO derivable shape ------------------------------------
  // A rule whose shape cannot be derived is a hole in the derivation, and a
  // checker that treats a hole as "no candidates" would pass vacuously.
  const unresolved = {};
  for (const rule of Object.keys(ruleTable)) {
    if (!byRule.has(rule) || (byRule.get(rule) || []).length === 0) {
      unresolved[rule] = 'no action-type test found in the rule\'s guard';
    }
  }

  return { byRule, byControl, disagreements, unresolved, paramPatternsByRule };
}

module.exports = { deriveRuleShapes, MAPPER_PATH };
