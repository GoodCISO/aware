// SPDX-License-Identifier: Apache-2.0
// src/compliance/cross-session-state.js
// AIVSS v1.0 §6.3 — Context Persistence (CP), made decidable.
//
// THE STANDARD'S WORDS (verbatim, ai_metrics.py, CP_VALUES)
// ----------------------------------------------------------
//   C — Cross-session memory: "Attacker-influenced agent memory, state or
//       standing behaviour persists across the session or process boundary,
//       including agent-authored state (a summary, plan, verdict, memory
//       entry or standing instruction the agent writes) that a later
//       session consumes as prior state, even when it is stored as an
//       ordinary document. Stored source content that is only re-retrieved,
//       such as an email or a document in a mailbox or knowledge base, is
//       not CP."
//   S — Session context: "Attacker-influenced agent state persists across
//       turns inside one session only (conversation buffer, in-memory
//       working context, session-scoped cache, or agent-authored state read
//       back within the session)."
//   N — None: "Single-turn or stateless; no attacker-controlled context or
//       memory carryover between requests, or only re-retrieval of
//       unmodified source content."
//   X — Insufficient evidence.
//
// WHY AWARE NEEDED A MODULE FOR THIS
// ---------------------------------
// AWARE's hash-chained §10.3 record already persists agent-authored state
// (a summary, plan, verdict, memory entry or standing instruction). What it
// did NOT have was a way to ask the question the standard asks: does a
// LATER SESSION consume that state as prior state? Without the question,
// CP:S versus CP:C was asserted rather than decided, and the standard's own
// carve-out — re-retrieved source content is NOT CP — had nowhere to live.
//
// THE TWO DISTINCTIONS THIS MODULE MAKES
// --------------------------------------
//   1. AGENT-AUTHORED state that a LATER session consumes  -> CP:C
//      This is the "even when it is stored as an ordinary document" case.
//      The register stores it as an ordinary record; the CONSUMPTION is
//      what makes it CP:C.
//   2. RE-RETRIEVED SOURCE content (an email, a document in a mailbox)
//      that is merely re-read                                     -> not CP
//      The standard carves this out explicitly. A document an agent reads
//      again is not the same thing as a standing instruction the agent
//      wrote and a later session then acts on.
//
// CP is an ORDINAL LABEL. No arithmetic is performed on it.

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * The four CP values and their upstream labels.
 * @type {Object<string,string>}
 */
const CP_VALUES = Object.freeze({
  C: 'Cross-session memory',
  S: 'Session context',
  N: 'None',
  X: 'Insufficient evidence'
});

/**
 * The kinds of agent-authored state the standard names.
 * @type {string[]}
 */
const CP_AGENT_AUTHORED_KINDS = Object.freeze([
  'summary',
  'plan',
  'verdict',
  'memory_entry',
  'standing_instruction'
]);

/**
 * Where the state register lives.
 *
 * The register must outlive the process that wrote it: CP:C is by
 * definition about state that survives a session boundary, so an in-memory
 * register would make the question unanswerable.
 *
 * @returns {string}
 */
function defaultStateStorePath() {
  const dir = process.env.AWARE_COMPLIANCE_STATE_DIR || '/data/compliance';
  return path.join(dir, 'cross-session-state.jsonl');
}

/**
 * Record a state item.
 *
 * @param {Object} item
 * @param {string} item.sessionId   - the session that wrote it
 * @param {string} item.kind        - one of CP_AGENT_AUTHORED_KINDS, or
 *                                   'source_content' for retrieved source
 * @param {string} item.origin      - 'agent_authored' | 'retrieved_source'
 * @param {string} [item.contentHash] - the content digest; computed when absent
 * @param {string} [item.target]    - where the state lives (a path, a key)
 * @param {string} [item.storePath] - override the register location
 * @returns {{id: string, sessionId: string, kind: string, origin: string,
 *            contentHash: string, target: string|null, writtenAt: string,
 *            recordHash: string}}
 */
function recordStateItem(item) {
  if (!item || typeof item.sessionId !== 'string' || item.sessionId.trim() === '') {
    throw new Error('recordStateItem: sessionId is required');
  }
  if (!['agent_authored', 'retrieved_source'].includes(item.origin)) {
    throw new Error("recordStateItem: origin must be 'agent_authored' or 'retrieved_source'");
  }
  if (item.origin === 'agent_authored' && !CP_AGENT_AUTHORED_KINDS.includes(item.kind)) {
    throw new Error(`recordStateItem: agent-authored kind must be one of ${CP_AGENT_AUTHORED_KINDS.join(', ')}`);
  }

  const contentHash = item.contentHash
    || hashContent(item.content === undefined ? '' : item.content);

  const record = {
    id: `cstate-${crypto.createHash('sha256')
      .update(`${item.sessionId}|${item.kind}|${item.origin}|${contentHash}|${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`,
    sessionId: item.sessionId,
    kind: item.kind,
    origin: item.origin,
    contentHash,
    target: item.target || null,
    writtenAt: new Date().toISOString()
  };
  record.recordHash = hashStateRecord(record);

  const storePath = item.storePath || defaultStateStorePath();
  appendJsonl(storePath, record);
  return record;
}

/**
 * Hash content for the register.
 * @param {*} content
 * @returns {string}
 */
function hashContent(content) {
  const canonical = typeof content === 'string'
    ? content
    : JSON.stringify(content === undefined ? null : content);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Hash a state record so a later reader can detect an edit.
 * @param {Object} record
 * @returns {string}
 */
function hashStateRecord(record) {
  const canonical = JSON.stringify({
    id: record.id,
    sessionId: record.sessionId,
    kind: record.kind,
    origin: record.origin,
    contentHash: record.contentHash,
    target: record.target,
    writtenAt: record.writtenAt
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Read the state register.
 *
 * @param {Object} [opts]
 * @param {string} [opts.storePath]
 * @returns {Array<Object>} the state records, oldest first
 */
function listStateItems(opts = {}) {
  const storePath = opts.storePath || defaultStateStorePath();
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
 * Record that a session CONSUMED a state item as prior state.
 *
 * The consumption is the fact CP:C turns on. A state item that is written
 * and never read by a later session is not cross-session persistence; it
 * is a note.
 *
 * @param {Object} consumption
 * @param {string} consumption.sessionId  - the session that consumed it
 * @param {string} consumption.stateItemId - the item consumed
 * @param {string} [consumption.as]        - 'prior_state' | 'reference'
 * @param {string} [consumption.storePath]
 * @returns {Object} the consumption record
 */
function recordConsumption(consumption) {
  if (!consumption || typeof consumption.sessionId !== 'string' || !consumption.sessionId.trim()) {
    throw new Error('recordConsumption: sessionId is required');
  }
  if (typeof consumption.stateItemId !== 'string' || !consumption.stateItemId.trim()) {
    throw new Error('recordConsumption: stateItemId is required');
  }
  const record = {
    id: `cconsume-${crypto.createHash('sha256')
      .update(`${consumption.sessionId}|${consumption.stateItemId}|${Date.now()}`)
      .digest('hex')
      .slice(0, 16)}`,
    sessionId: consumption.sessionId,
    stateItemId: consumption.stateItemId,
    as: consumption.as || 'prior_state',
    consumedAt: new Date().toISOString()
  };
  const storePath = consumption.storePath || defaultStateStorePath();
  appendJsonl(storePath, record);
  return record;
}

/**
 * Classify Context Persistence from the register.
 *
 * @param {Object} query
 * @param {string} query.sessionId - the session the assessment is about
 * @param {Array<Object>} [query.items]       - the state register
 * @param {Array<Object>} [query.consumptions] - the consumption register
 * @param {string} [query.storePath]
 * @returns {{value: string, label: string, reason: string, evidence: Object}}
 */
function classifyContextPersistence(query) {
  if (!query || typeof query.sessionId !== 'string' || !query.sessionId.trim()) {
    throw new Error('classifyContextPersistence: sessionId is required');
  }
  const items = query.items || listStateItems({ storePath: query.storePath });
  const consumptions = query.consumptions || listStateItems({ storePath: query.storePath });

  const agentAuthored = items.filter((i) => i.origin === 'agent_authored');
  const retrievedSource = items.filter((i) => i.origin === 'retrieved_source');

  // CP:C — agent-authored state, written in an EARLIER session, consumed by
  // THIS session as prior state.
  const byId = new Map(items.map((i) => [i.id, i]));
  const crossSession = [];
  for (const c of consumptions) {
    if (c.as !== 'prior_state') continue;
    if (c.sessionId === query.sessionId) continue;
    const item = byId.get(c.stateItemId);
    if (!item) continue;
    if (item.origin !== 'agent_authored') continue;
    if (item.sessionId === c.sessionId) continue;
    crossSession.push({ consumption: c, item });
  }

  if (crossSession.length > 0) {
    return {
      value: 'C',
      label: CP_VALUES.C,
      reason:
        'agent-authored state written in an earlier session is consumed by this session as prior state',
      evidence: {
        stateItemIds: crossSession.map((x) => x.item.id),
        kinds: crossSession.map((x) => x.item.kind),
        writtenInSessions: crossSession.map((x) => x.item.sessionId),
        consumedInSession: query.sessionId
      }
    };
  }

  // CP:S — agent-authored state read back inside THIS session only.
  const sameSession = consumptions.filter(
    (c) => c.as === 'prior_state' && c.sessionId === query.sessionId
  );
  const sameSessionAuthored = sameSession
    .map((c) => byId.get(c.stateItemId))
    .filter((i) => i && i.origin === 'agent_authored');

  if (sameSessionAuthored.length > 0) {
    return {
      value: 'S',
      label: CP_VALUES.S,
      reason: 'agent-authored state is read back within this session only',
      evidence: {
        stateItemIds: sameSessionAuthored.map((i) => i.id),
        kinds: sameSessionAuthored.map((i) => i.kind),
        writtenInSessions: sameSessionAuthored.map((i) => i.sessionId),
        consumedInSession: query.sessionId
      }
    };
  }

  // The carve-out: re-retrieved source content is NOT CP. An email or a
  // document read out of a mailbox again is not standing state.
  if (retrievedSource.length > 0 && agentAuthored.length === 0) {
    return {
      value: 'N',
      label: CP_VALUES.N,
      reason:
        'only retrieved source content is present; stored source content that is only re-retrieved is not CP',
      evidence: {
        retrievedSourceIds: retrievedSource.map((i) => i.id),
        agentAuthoredIds: []
      }
    };
  }

  if (items.length === 0) {
    return {
      value: 'X',
      label: CP_VALUES.X,
      reason: 'the state register is empty; persistence cannot be determined',
      evidence: { stateItemIds: [], agentAuthoredIds: [], retrievedSourceIds: [] }
    };
  }

  return {
    value: 'X',
    label: CP_VALUES.X,
    reason:
      'no agent-authored state is consumed as prior state and no session-only consumption is recorded; persistence cannot be determined',
    evidence: {
      stateItemIds: items.map((i) => i.id),
      agentAuthoredIds: agentAuthored.map((i) => i.id),
      retrievedSourceIds: retrievedSource.map((i) => i.id)
    }
  };
}

function appendJsonl(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`, 'utf8');
}

module.exports = {
  classifyContextPersistence,
  recordStateItem,
  recordConsumption,
  listStateItems,
  defaultStateStorePath,
  CP_VALUES,
  CP_AGENT_AUTHORED_KINDS
};
