// SPDX-License-Identifier: Apache-2.0
// src/compliance/extension-binding.js
// AIVSS v1.0 §6.5 / Table 10 — Extension Binding Surface (ES).
//
// WHAT THIS IS
// ------------
// AIVSS v1.0 scores ES from FOUR binding dimensions — identity,
// operations, arguments, credentials — each in one of four states:
// `constrained`, `gap`, `unconstrained`, `unknown`. The classification is
// an ORDERED WORST-DIMENSION rule, and the rule text is load-bearing in
// two places:
//
//   1. "ES takes the least constrained dimension: one unconstrained
//       dimension makes ES:W even if the others are constrained, so an
//       allowlisted MCP server or plugin with unconstrained identity,
//       operations, arguments, or credentials is ES:W, not ES:M."
//   2. "Allowlisted extension with identity and credential scope
//       constrained, and a recorded gap limited to operation schema or
//       argument validation. The gap must be named; 'material gap' alone
//       is not a basis for ES:M (record ES:X until the gap is named)."
//
// WHY AWARE NEEDS ITS OWN IMPLEMENTATION
// --------------------------------------
// AWARE could not record a NAMED binding gap before this module. It had
// the scanner verdict taxonomy (`clean / findings / malicious / unproven
// / unavailable / failed` — src/compliance/skill-scanner.js) and a
// hash-verified allowlist, but nowhere to say "this allowlisted skill's
// ARGUMENT VALIDATION is incomplete, and here is the gap, named". Without
// that, every ES assessment in AWARE was either an unevidenced N or an
// overclaimed M — and the standard's own rule is that an unnamed gap
// stays ES:X.
//
// THIS MODULE'S RULE (upstream, faithfully)
// -----------------------------------------
//   1. No security-relevant dynamic extension            -> ES:N
//   2. Dynamic/unvetted, OR any dimension unconstrained,
//      OR a gap in identity or credential scope           -> ES:W
//   3. Any dimension unknown (and none unconstrained)     -> ES:X
//   4. Every dimension constrained on a fixed allowlisted
//      binding                                             -> ES:N
//   5. Identity and credentials constrained, gaps only in
//      operation schema or argument validation, AND the
//      gap NAMED                                          -> ES:M
//
// ES is an ORDINAL LABEL. No arithmetic is performed on it.
//
// WHAT THIS IS NOT
// ----------------
// It is not an assessment of any extension. It is a classifier: given the
// four dimension states (and, for ES:M, the named gap), it returns the
// label the standard's rule yields.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * The four dimension states AIVSS v1.0 §6.5 defines.
 * @type {string[]}
 */
const ES_DIMENSION_STATES = Object.freeze(['constrained', 'gap', 'unconstrained', 'unknown']);

/**
 * The four ES values and their upstream labels.
 * @type {Object<string,string>}
 */
const ES_VALUES = Object.freeze({
  W: 'Wide',
  M: 'Managed',
  N: 'None or narrow',
  X: 'Insufficient evidence'
});

/**
 * The four binding dimensions, in upstream's order.
 * @type {string[]}
 */
const ES_DIMENSIONS = Object.freeze(['identity', 'operations', 'arguments', 'credentials']);

/**
 * The dimensions whose gap may still support ES:M. A gap in identity or
 * in credential scope is a gap in the two dimensions ES:M requires to be
 * constrained, so it forces ES:W.
 * @type {string[]}
 */
const ES_MANAGED_GAP_DIMENSIONS = Object.freeze(['operations', 'arguments']);

/**
 * Default location of the binding-gap register.
 *
 * The register is a JSONL file next to the compliance state, because the
 * gap has to SURVIVE the process that noticed it: a gap named in one
 * session and asserted in another is exactly the cross-session evidence
 * an assessment needs.
 *
 * @returns {string}
 */
function defaultGapStorePath() {
  const dir = process.env.AWARE_COMPLIANCE_STATE_DIR || '/data/compliance';
  return path.join(dir, 'extension-binding-gaps.jsonl');
}

/**
 * Classify the Extension Binding Surface.
 *
 * A faithful port of the upstream ordered worst-dimension rule
 * (AIVSS v1.0 §6.5, Table 10). The evaluation order is observable in
 * `trace`, so a reader can see WHICH clause produced the label.
 *
 * @param {Object} input
 * @param {boolean|null} input.hasExtension      - is there a security-relevant
 *                                                   dynamic extension on the path?
 * @param {boolean|null} [input.dynamicOrUnvetted] - dynamic or unvetted extension
 * @param {boolean|null} [input.allowlisted]      - fixed, allowlisted binding?
 * @param {string} [input.identity]    - constrained | gap | unconstrained | unknown
 * @param {string} [input.operations]  - constrained | gap | unconstrained | unknown
 * @param {string} [input.arguments]   - constrained | gap | unconstrained | unknown
 * @param {string} [input.credentials] - constrained | gap | unconstrained | unknown
 * @param {string|null} [input.namedGap] - the NAME of the recorded gap. An
 *                                           empty or absent name means the
 *                                           gap is unnamed, which is not a
 *                                           basis for ES:M.
 * @returns {{value: string, label: string, reason: string, trace: string[]}}
 */
function classifyExtensionBinding(input) {
  const hasExtension = input.hasExtension === undefined ? null : input.hasExtension;
  const dynamicOrUnvetted = input.dynamicOrUnvetted === undefined ? null : input.dynamicOrUnvetted;
  const allowlisted = input.allowlisted === undefined ? null : input.allowlisted;

  const dimensions = {
    identity: input.identity === undefined ? 'unknown' : input.identity,
    operations: input.operations === undefined ? 'unknown' : input.operations,
    arguments: input.arguments === undefined ? 'unknown' : input.arguments,
    credentials: input.credentials === undefined ? 'unknown' : input.credentials
  };

  for (const name of ES_DIMENSIONS) {
    if (!ES_DIMENSION_STATES.includes(dimensions[name])) {
      throw new Error(
        `ES ${name} state must be one of ${ES_DIMENSION_STATES.join(', ')}; got ${dimensions[name]}`
      );
    }
  }
  for (const [name, value] of Object.entries({ hasExtension, dynamicOrUnvetted, allowlisted })) {
    if (value !== null && typeof value !== 'boolean') {
      throw new Error(`${name} must be true, false, or unknown`);
    }
  }

  const trace = [];
  const gapName = typeof input.namedGap === 'string' ? input.namedGap.trim() : '';

  if (hasExtension === false) {
    trace.push('rule 1: no security-relevant dynamic extension');
    return finish('N', 'no security-relevant dynamic extension on the path', trace);
  }

  if (dynamicOrUnvetted === true) {
    trace.push('rule 2: a dynamic or unvetted extension is on the path');
    return finish('W', 'a dynamic or unvetted extension is on the path', trace);
  }

  const unconstrained = ES_DIMENSIONS.filter((n) => dimensions[n] === 'unconstrained');
  if (unconstrained.length > 0) {
    trace.push(`rule 2: dimension unconstrained (${unconstrained.join(', ')})`);
    return finish(
      'W',
      `the least constrained dimension wins and ${unconstrained.join(', ')} is unconstrained`,
      trace
    );
  }

  if (dimensions.identity === 'gap' || dimensions.credentials === 'gap') {
    trace.push('rule 2: a gap in identity or credential scope');
    return finish(
      'W',
      'a gap in identity or credential scope is outside the ES:M basis',
      trace
    );
  }

  if (hasExtension === null) {
    trace.push('rule 3: presence of a dynamic extension is unknown');
    return finish('X', 'the presence of a security-relevant dynamic extension is unknown', trace);
  }

  const unknown = ES_DIMENSIONS.filter((n) => dimensions[n] === 'unknown');
  if (unknown.length > 0) {
    trace.push(`rule 3: dimension unknown (${unknown.join(', ')})`);
    return finish('X', `unknown binding dimension(s): ${unknown.join(', ')}`, trace);
  }

  if (ES_DIMENSIONS.every((n) => dimensions[n] === 'constrained')) {
    if (allowlisted === true) {
      trace.push('rule 4: every dimension constrained on a fixed allowlisted binding');
      return finish('N', 'a fixed allowlisted binding with every dimension constrained', trace);
    }
    trace.push('rule 4: every dimension constrained, but the binding is not established as allowlisted');
    return finish('X', 'every dimension is constrained but the binding is not a fixed allowlisted one', trace);
  }

  // The remaining gaps can only be in operations and/or arguments.
  const gapDimensions = ES_DIMENSIONS.filter((n) => dimensions[n] === 'gap');
  const outsideManaged = gapDimensions.filter((n) => !ES_MANAGED_GAP_DIMENSIONS.includes(n));
  if (outsideManaged.length > 0) {
    trace.push(`rule 2: gap outside the ES:M basis (${outsideManaged.join(', ')})`);
    return finish('W', `gap outside the ES:M basis: ${outsideManaged.join(', ')}`, trace);
  }

  if (allowlisted === false) {
    trace.push('rule 5: the binding is not allowlisted');
    return finish('W', 'the binding is not an allowlisted one', trace);
  }
  if (allowlisted === null) {
    trace.push('rule 5: allowlist status is unknown');
    return finish('X', 'the allowlist status of the binding is unknown', trace);
  }

  if (gapName === '') {
    trace.push('rule 5: the gap is not named');
    return finish(
      'X',
      'the gap is unnamed; an unnamed gap is not a basis for ES:M and stays ES:X',
      trace
    );
  }

  trace.push(`rule 5: identity and credentials constrained, gap named (${gapName})`);
  return finish(
    'M',
    `allowlisted binding, identity and credentials constrained, gap named: ${gapName}`,
    trace
  );
}

/**
 * Build the classifier's return value.
 * @param {string} value
 * @param {string} reason
 * @param {string[]} trace
 */
function finish(value, reason, trace) {
  return { value, label: ES_VALUES[value], reason, trace };
}

/**
 * Record a NAMED binding gap.
 *
 * "Named" here means more than a non-empty string: the gap is a REGISTERED
 * record naming the extension, the dimension and the shortfall. That is
 * what makes the ES:M claim checkable by a later reader — the claim cites a
 * gap record, not a mood.
 *
 * @param {Object} gap
 * @param {string} gap.extensionId   - the extension (skill, plugin, MCP server)
 * @param {string} gap.dimension     - one of ES_DIMENSIONS
 * @param {string} gap.description   - the named shortfall (non-empty)
 * @param {string} [gap.recordedBy]  - who/what recorded it
 * @param {string} [gap.storePath]   - override the register location
 * @returns {{id: string, extensionId: string, dimension: string, description: string,
 *            named: true, recordedBy: string, recordedAt: string, recordHash: string}}
 */
function recordBindingGap(gap) {
  if (!gap || typeof gap.extensionId !== 'string' || gap.extensionId.trim() === '') {
    throw new Error('recordBindingGap: extensionId is required');
  }
  if (!ES_DIMENSIONS.includes(gap.dimension)) {
    throw new Error(`recordBindingGap: dimension must be one of ${ES_DIMENSIONS.join(', ')}`);
  }
  if (typeof gap.description !== 'string' || gap.description.trim() === '') {
    throw new Error('recordBindingGap: description is required — an unnamed gap is not a gap record');
  }

  const record = {
    id: `gap-${crypto.createHash('sha256')
      .update(`${gap.extensionId}|${gap.dimension}|${gap.description}|${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`,
    extensionId: gap.extensionId,
    dimension: gap.dimension,
    description: gap.description.trim(),
    named: true,
    recordedBy: gap.recordedBy || 'unattributed',
    recordedAt: new Date().toISOString()
  };
  record.recordHash = hashGapRecord(record);

  const storePath = gap.storePath || defaultGapStorePath();
  appendJsonl(storePath, record);
  return record;
}

/**
 * Hash a gap record so a later reader can detect an edit.
 * @param {Object} record
 * @returns {string}
 */
function hashGapRecord(record) {
  const canonical = JSON.stringify({
    id: record.id,
    extensionId: record.extensionId,
    dimension: record.dimension,
    description: record.description,
    named: record.named,
    recordedBy: record.recordedBy,
    recordedAt: record.recordedAt
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Read the gap register.
 *
 * @param {Object} [opts]
 * @param {string} [opts.storePath] - override the register location
 * @returns {Array<Object>} the gap records, oldest first
 */
function listBindingGaps(opts = {}) {
  const storePath = opts.storePath || defaultGapStorePath();
  let raw;
  try {
    raw = fs.readFileSync(storePath, 'utf8');
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // A torn line must not hide the records around it.
    }
  }
  return out;
}

/**
 * Find the named gap for one extension and dimension, if one is registered.
 *
 * @param {Object} query
 * @param {string} query.extensionId
 * @param {string} query.dimension
 * @param {Array<Object>} [query.gaps] - a pre-read register (tests, callers)
 * @returns {{description: string, id: string}|null}
 */
function resolveNamedGap(query) {
  const gaps = query.gaps || listBindingGaps({ storePath: query.storePath });
  const match = gaps.find(
    (g) => g.extensionId === query.extensionId && g.dimension === query.dimension && g.named === true
  );
  if (!match) return null;
  return { id: match.id, description: match.description };
}

/**
 * Classify ES using the gap REGISTER rather than a supplied string.
 *
 * This is the honest path: the named gap is looked up in the register, so
 * an ES:M claim can only be made for a gap that was actually recorded. A
 * gap asserted in prose, with no register entry, resolves to null and the
 * classifier stays ES:X.
 *
 * @param {Object} input - the same shape as classifyExtensionBinding
 * @param {Object} [opts]
 * @param {string} [opts.storePath]
 * @param {Array<Object>} [opts.gaps]
 * @returns {{value: string, label: string, reason: string, trace: string[],
 *            namedGap: {id: string, description: string}|null}}
 */
function classifyExtensionBindingWithRegister(input, opts = {}) {
  const gaps = opts.gaps || listBindingGaps({ storePath: opts.storePath });
  let namedGap = null;

  if (input.namedGap === undefined || input.namedGap === null) {
    const gapDimensions = ES_DIMENSIONS.filter(
      (d) => input[d] === 'gap' && ES_MANAGED_GAP_DIMENSIONS.includes(d)
    );
    for (const dimension of gapDimensions) {
      const found = resolveNamedGap({
        extensionId: input.extensionId,
        dimension,
        gaps
      });
      if (found) {
        namedGap = found;
        break;
      }
    }
  }

  const result = classifyExtensionBinding({ ...input, namedGap: namedGap ? namedGap.description : null });
  return { ...result, namedGap };
}

function appendJsonl(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, 'utf8');
}

module.exports = {
  classifyExtensionBinding,
  classifyExtensionBindingWithRegister,
  recordBindingGap,
  listBindingGaps,
  resolveNamedGap,
  defaultGapStorePath,
  ES_DIMENSION_STATES,
  ES_DIMENSIONS,
  ES_MANAGED_GAP_DIMENSIONS,
  ES_VALUES
};
