// src/policies/tool-announcement.js
// Parse an ANNOUNCED tool call out of a coordinator request.
//
// THE SEAM
// --------
// The OpenClaw plugin (~/src/aware-plugin/src/hook.js) intercepts every
// tool call an agent makes and POSTs it to the coordinator's /coordinate
// endpoint. It sends the tool's identity in TWO places:
//
//   1. `context.intercepted_tool` — the structured field, the tool's name.
//   2. `problem` — the human-readable prefix `[intercepted <tool>] ...`.
//
// Measured against the live coordinator database (2026-12-04): 77,321
// intercepted tool calls, the last on 2026-08-07. `intercepted_tool`
// appears NOWHERE in AWARE's `src/` — the coordinator receives the tool's
// identity on the wire and DROPS it. That is the observation evidence AWARE
// never produced.
//
// WHAT THIS PARSER DOES
// ----------------------
// It reads the announced tool identity out of a request and turns it into
// the shape `ToolObservationProxy.observeToolCall` expects. It parses
// BOTH carriers, preferring the structured field, and falls back to the
// `problem` prefix when the structured field is absent.
//
// WHY PARSE THE PREFIX TOO
// ------------------------
// The structured field is the better carrier, but it is not guaranteed to
// be present: the plugin's own audit records show the field was added
// later than the prefix, and a host that only sends `problem` is still
// telling AWARE the tool's name. Supporting both is what makes the
// observation work for a host that sends either one.
//
// THE PARSER NEVER THROWS
// -----------------------
// A malformed announcement yields `null`. It never rejects and never
// throws, because it runs on the request path of a service that must
// serve its request regardless.

'use strict';

/**
 * The prefix the plugin writes into the problem text.
 * `[intercepted exec] {"command":"ls"}`
 */
const INTERCEPTED_PREFIX_RE = /^\[intercepted\s+([^\]]+)\]/i;

/**
 * Parse the announced tool identity out of a coordinator request body.
 *
 * @param {Object} body - The request body (or its `context`).
 * @returns {Object|null} `{ toolId, source }` where `source` is
 *          `'context'` or `'problem'`, or null when no announcement is
 *          present.
 */
function parseToolAnnouncement(body) {
  if (!body || typeof body !== 'object') return null;

  // 1. The structured carrier: context.intercepted_tool.
  const context = body.context && typeof body.context === 'object' ? body.context : null;
  const structured = context && context.intercepted_tool;
  if (typeof structured === 'string' && structured.trim().length > 0) {
    return { toolId: structured.trim(), source: 'context' };
  }

  // 2. The text carrier: the `[intercepted <tool>]` prefix on the problem.
  const problem = body.problem;
  if (typeof problem === 'string') {
    const m = INTERCEPTED_PREFIX_RE.exec(problem.trimStart());
    if (m && m[1] && m[1].trim().length > 0) {
      return { toolId: m[1].trim(), source: 'problem' };
    }
  }

  return null;
}

/**
 * Parse the announced tool identity AND the sanitised parameters the host
 * sent alongside it.
 *
 * The parameters come from `context.intercepted_params` — the plugin's
 * REDACTED copy of the tool's arguments (see the plugin's
 * `sanitizeForContext`). AWARE never sees the raw parameters: the plugin
 * strips well-known secret keys and scrubs inline token patterns before
 * the request leaves the host. That redaction is the host's, and it is
 * what makes it safe for AWARE to record the parameters at all.
 *
 * @param {Object} body - The request body.
 * @returns {Object|null} `{ toolId, source, parameters, agentContext }`, or
 *          null when no announcement is present.
 */
function parseToolAnnouncementDetail(body) {
  const announcement = parseToolAnnouncement(body);
  if (!announcement) return null;

  const context = body.context && typeof body.context === 'object' ? body.context : {};

  let parameters = null;
  const raw = context.intercepted_params;
  if (raw && typeof raw === 'object') {
    parameters = raw;
  } else if (typeof raw === 'string' && raw.length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') parameters = parsed;
    } catch (err) {
      // A malformed params blob is not worth failing the request over.
      // The tool identity is the evidence that matters; the parameters
      // are context.
      parameters = null;
    }
  }

  return {
    toolId: announcement.toolId,
    source: announcement.source,
    parameters: parameters || {},
    agentContext: {
      agentId: typeof body.agentId === 'string' ? body.agentId : null,
      sessionId: typeof body.sessionId === 'string' ? body.sessionId : null,
      role: null,
      callSource: `announced:${announcement.source}`,
    },
  };
}

module.exports = {
  INTERCEPTED_PREFIX_RE,
  parseToolAnnouncement,
  parseToolAnnouncementDetail,
};
