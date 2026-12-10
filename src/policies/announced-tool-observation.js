// src/policies/announced-tool-observation.js
// The coordinator's tool-observation seam.
//
// WHY THIS FILE EXISTS
// --------------------
// The OpenClaw plugin (~/src/aware-plugin/src/hook.js) intercepts every
// tool call an agent makes and POSTs it to the coordinator's `/coordinate`
// endpoint. It sends the tool's identity in TWO places:
//
//   1. `context.intercepted_tool` — the structured field, the tool's name;
//   2. `problem` — the human-readable prefix `[intercepted <tool>] ...`.
//
// Measured against the live coordinator database (2026-12-04): 77,321
// intercepted tool calls, the last on 2026-08-07. `intercepted_tool`
// appeared NOWHERE in AWARE's `src/` — the coordinator received the
// tool's identity on the wire and DROPPED it.
//
// The tool-observation proxy was therefore structurally correct and
// unreachable: the AST10 / ATLAS annotation hooks, the shadow-tool
// detection path, the ADR-084 effect verification and the credential
// classifier were all implemented and never exercised. ADR-080 §3.1 and
// ADR-084 §4.1 both record the finding.
//
// ADR-094 (the architect's placement decision) puts the observation in
// the COORDINATOR: the gateway mounts the shared audit volume READ-ONLY,
// so a gateway observer could not write the observation evidence — it
// would be a second observer writing to a volume it cannot write. The
// coordinator mounts the same volume read-write and sees exactly the
// same announcements.
//
// WHAT THIS MODULE DOES
// ---------------------
// Two things, and nothing else:
//
//   1. `constructToolObserverAtStartup()` — constructs the process-wide
//      observation runtime AT STARTUP, not lazily on the first request.
//      A lazy construction leaves the capability "reachable but never
//      constructed" on any coordinator that never sees an announcement,
//      which is precisely the defect this closes.
//
//   2. `observeAnnouncedToolCall(call)` — routes one announced call
//      through the observation runtime. It NEVER throws and NEVER
//      rejects: an observation failure must not break the service that
//      announced the call (ADR-040).
//
// THE CONTRACT (ADR-040, fail-open and observational)
// ---------------------------------------------------
//   - It NEVER denies. The observation's `allowed` is unconditionally
//     true and the coordinator does not read it.
//   - It NEVER executes. AWARE did not run the tool; the host did.
//   - It NEVER blocks the caller. Every failure is swallowed and
//     reported in the return value, not thrown.
//   - The host remains the enforcement authority.
//
// THE PROXY IS NOT CONSTRUCTED HERE
// ---------------------------------
// The process-wide proxy is owned by `tool-observation-runtime.js`
// (`getToolObservationRuntime()`), which already exists and already
// composes the real tool catalogue, the real shadow detector and the
// COMPOSED audit sink (the tool logger for `logToolObservation` /
// `logToolExecution`, the decision logger for `logDecision`). A second
// proxy owner would be a second shadow-detection state and a second
// sink — and the chain record would be written to a different logger
// than the one the chain is read from.

'use strict';

const {
  getToolObservationRuntime,
  isToolObservationRuntimeConstructed
} = require('./tool-observation-runtime');
const { parseToolAnnouncementDetail } = require('./tool-announcement');
const { resolveCatalogueToolName } = require('./tool-identity');

/**
 * Construct the process-wide tool-observation runtime.
 *
 * Called ONCE, from the coordinator's entry point, at startup.
 *
 * The construction is fail-open: a component that cannot be built must
 * not take the service down. But the failure is logged LOUDLY, because
 * a silently-absent observer is the same defect wearing a different hat
 * — that is exactly what this card exists to close.
 *
 * @returns {Object|null} The runtime, or null when it could not be built.
 */
function constructToolObserverAtStartup() {
  try {
    const runtime = getToolObservationRuntime();
    return runtime;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[aware-coordinator] tool-observation runtime unavailable:', err.message);
    return null;
  }
}

/**
 * Is the tool-observation runtime constructed?
 *
 * A cheap, side-effect-free probe for the health surface: it answers
 * "is the observer wired?" WITHOUT constructing it. The construction is
 * lazy inside the runtime, so this is the only way to distinguish
 * "wired" from "not wired yet" without changing state.
 *
 * @returns {boolean} True when the process-wide runtime already exists.
 */
function isToolObserverConstructed() {
  try {
    return isToolObservationRuntimeConstructed() === true;
  } catch (err) {
    return false;
  }
}

/**
 * Observe an announced tool call through the process-wide runtime.
 *
 * THE FAIL-OPEN CONTRACT (ADR-040)
 * --------------------------------
 * This function NEVER throws and NEVER rejects. An observation failure
 * must not break the service that announced the call. The caller gets
 * `{ observed: false, error }` and carries on.
 *
 * @param {Object} call - The announced call. See
 *        `ToolObservationProxy.observeToolCall`.
 * @returns {Promise<Object>} `{ observed: boolean, ... }`. Never rejects.
 */
async function observeAnnouncedToolCall(call) {
  try {
    const runtime = getToolObservationRuntime();
    const result = await runtime.observeToolCall({
      toolId: call.toolId,
      parameters: call.parameters || {},
      agentId: call.agentContext && call.agentContext.agentId ? call.agentContext.agentId : null,
      sessionId: call.agentContext && call.agentContext.sessionId ? call.agentContext.sessionId : null,
      role: call.agentContext && call.agentContext.role ? call.agentContext.role : null,
      callId: call.agentContext && call.agentContext.callId ? call.agentContext.callId : null,
      callSource: (call.agentContext && call.agentContext.callSource) || 'announced'
    });
    return { observed: true, ...result };
  } catch (err) {
    // Fail-open: the observation path must never break the caller.
    // eslint-disable-next-line no-console
    console.warn('[announced-tool-observation] observation failed:', err.message);
    return { observed: false, allowed: true, error: err.message };
  }
}

/**
 * Parse an announced tool call out of a `/coordinate` request body and
 * observe it.
 *
 * The two carriers are parsed (see `tool-announcement.js`), and the
 * host's tool name is mapped onto AWARE's catalogue names (see
 * `tool-identity.js`) — without the mapping every announced call lands
 * on the "tool is not in the registry" branch and every call looks like
 * a shadow candidate. That is not a shadow detector; it is a spelling
 * mismatch wearing one.
 *
 * @param {Object} body - The `/coordinate` request body.
 * @returns {Promise<Object|null>} The observation result, or null when
 *          the request carried no announcement.
 */
async function observeAnnouncedRequest(body) {
  const announcement = parseToolAnnouncementDetail(body);
  if (!announcement) return null;

  return observeAnnouncedToolCall({
    toolId: resolveCatalogueToolName(announcement.toolId),
    parameters: announcement.parameters,
    agentContext: announcement.agentContext
  });
}

module.exports = {
  constructToolObserverAtStartup,
  isToolObserverConstructed,
  observeAnnouncedToolCall,
  observeAnnouncedRequest
};
