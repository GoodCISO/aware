// src/policies/runtime-tool-observer.js
// The runtime wiring for the ToolObservationProxy — ONE process-wide
// instance, constructed AT STARTUP, fed by the deployed entry points.
//
// WHY THIS MODULE EXISTS
// ----------------------
// `createToolObservationProxy` (src/policies/tool-observation-proxy.js) was
// written, exported, documented and unit-tested, and NOTHING in a deployed
// runtime path ever constructed one. ADR-080 §3.2 measured the same shape
// for the decisionChainDepth metric. The code was structurally correct and
// unreachable.
//
// The defect was not "the proxy is wrong". It was "the proxy is never
// built". This module is the fix for THAT: it constructs the proxy once,
// with the REAL components (the tool catalogue, the shadow detector, the
// tool audit logger), and exposes one function the deployed entry points
// call.
//
// ONE INSTANCE, CONSTRUCTED ONCE
// ------------------------------
// The proxy holds shadow-detection state (per-agent call history, alert
// maps) and an audit logger with a write buffer and a flush timer. Building
// one per request would:
//   - lose the shadow state between calls, so the anomaly window could
//     never be exceeded and the shadow path could never fire;
//   - open a flush timer per request, leaking a timer per call.
//
// So this module holds a single lazily-constructed singleton. The first
// caller triggers the construction; every later caller gets the same
// instance. `resetRuntimeToolObserverForTests()` exists for tests only.
//
// FAIL-OPEN (ADR-040)
// ------------------
// The proxy is OBSERVATIONAL. This module never lets an observation
// failure reach the caller: `observeAnnouncedToolCall` catches everything
// and resolves with `{ observed: false }`. A service that cannot observe
// must still serve its request.
//
// THIS IS NOT A GATE
// ------------------
// `observeAnnouncedToolCall` NEVER denies and NEVER blocks. The host that
// announced the call remains the enforcement authority. Turning the
// observation into a gate would be a design change and would need its own
// ADR (per ADR-040).

'use strict';

const {
  createToolObservationProxy,
} = require('./tool-observation-proxy');
const { getToolCatalog } = require('./tool-catalog');
const { getShadowDetector } = require('./shadow-detector');
const { getToolAuditLogger } = require('./tool-audit-logger');

// The decision logger is required LAZILY, exactly the way the coordinator
// does it, because it opens a file on load and the coordinator must still
// boot in unit tests without /data/audit present.
let _decisionLogger = null;
function getDecisionLogger() {
  if (_decisionLogger) return _decisionLogger;
  try {
    // eslint-disable-next-line global-require
    _decisionLogger = require('../audit/decision-logger.js');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`[runtime-tool-observer] decision logger unavailable: ${err.message}`);
    _decisionLogger = false;
  }
  return _decisionLogger || null;
}

/**
 * Read a boolean environment variable.
 *
 * Only the literal string 'true' enables a feature. Every other value —
 * including '1' and 'TRUE' — leaves it off. The annotation toggles ship
 * behind a staged rollout (ADR-048 §7.2/§7.3), and a rollout flag that
 * turns itself on when the operator was not looking is not a rollout flag.
 *
 * @param {string} name - The environment variable name.
 * @returns {boolean} True only when the value is exactly 'true'.
 */
function envFlag(name) {
  return process.env[name] === 'true';
}

/**
 * Compose the audit sink the proxy expects.
 *
 * WHY A COMPOSED SINK, NOT THE TOOL LOGGER ALONE
 * ---------------------------------------------
 * The proxy calls THREE different methods on ONE audit-logger object:
 *
 *   - `logToolObservation` / `logToolExecution` — the tool log
 *   - `logDecision`                            — the hash-chained evidence
 *
 * `ToolAuditLogger` implements only the FIRST TWO. It has no
 * `logDecision`. So a proxy built with the tool logger as its sink can
 * NEVER write a chain record: the effect verification's evidence, and the
 * AST10 / ATLAS annotations, are silently dropped — the proxy believes it
 * wrote them because the call site is guarded by a `typeof
 * auditLogger.logDecision === 'function'` check, and that check is FALSE,
 * so the branch never runs.
 *
 * That is the same defect class as the one this card exists to close: the
 * code is structurally correct and the evidence goes nowhere. It is
 * invisible because the guard is a "does the method exist" check, which
 * fails QUIETLY and looks like working code.
 *
 * So the runtime composes the two loggers: the tool logger for the tool
 * log, the decision logger for the chain.
 */
function createAuditSink(deps = {}) {
  let toolLogger = deps.toolAuditLogger || null;
  let chainLogger = deps.decisionLogger || null;

  const getToolLogger = () => {
    if (toolLogger) return toolLogger;
    try {
      toolLogger = getToolAuditLogger();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[runtime-tool-observer] tool audit logger unavailable: ${err.message}`);
    }
    return toolLogger;
  };

  const getChainLogger = () => {
    if (chainLogger) return chainLogger;
    chainLogger = getDecisionLogger();
    return chainLogger;
  };

  // Every sink call is fail-open: an unwritable audit volume degrades to
  // "no evidence", never to a failed call.
  const swallow = (what, fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[runtime-tool-observer] ${what} failed: ${err.message}`);
      return null;
    }
  };

  return {
    logToolObservation: swallow('tool observation write', async (observation) => {
      const logger = getToolLogger();
      if (!logger || typeof logger.logToolObservation !== 'function') return null;
      return logger.logToolObservation(observation);
    }),
    logToolExecution: swallow('tool execution write', async (execution) => {
      const logger = getToolLogger();
      if (!logger || typeof logger.logToolExecution !== 'function') return null;
      return logger.logToolExecution(execution);
    }),
    logDecision: swallow('chain write', async (decision) => {
      const logger = getChainLogger();
      if (!logger || typeof logger.logDecision !== 'function') return null;
      return logger.logDecision(decision);
    }),
  };
}

/**
 * The process-wide proxy instance. Null until the first construction.
 * @type {import('./tool-observation-proxy').ToolObservationProxy|null}
 */
let _proxy = null;

/**
 * The audit logger instance the proxy was built with. Kept so a test can
 * assert the logger the proxy uses is the real one.
 * @type {Object|null}
 */
let _auditLogger = null;

/**
 * The shadow detector instance the proxy was built with.
 * @type {Object|null}
 */
let _shadowDetector = null;

/**
 * Construct the process-wide proxy, or return the existing one.
 *
 * The proxy is built with the REAL runtime components, not the placeholder
 * defaults `createToolObservationProxy` falls back to. The placeholders
 * (`getTool: async () => null`, `recordUnregisteredCall: async () => ({})`)
 * would make every observation a silent no-op — the proxy would be
 * constructed and the evidence would still never be produced, which is the
 * same defect in a new costume.
 *
 * @param {Object} [options]
 * @param {Object} [options.proxyConfig] - Extra config merged into the
 *        proxy's constructor (test seam; production passes nothing).
 * @returns {Object} The process-wide ToolObservationProxy.
 */
function getRuntimeToolObserver(options = {}) {
  if (_proxy) return _proxy;

  // The real catalogue. `getTool` is what the proxy calls to decide
  // whether a tool is registered; the placeholder always returns null,
  // which would mark EVERY announced call as a shadow candidate.
  const toolRegistry = getToolCatalog();

  // The real shadow detector. It holds the per-agent call history that the
  // anomaly window is computed from — state that only means anything if it
  // survives across calls, which is why there is exactly one instance.
  _shadowDetector = getShadowDetector();

  // The COMPOSED audit sink: the tool logger for the tool log, the
  // decision logger for the hash-chained evidence. The tool logger alone
  // has no `logDecision`, so passing it raw would silently drop every
  // chain record — see `createAuditSink`.
  _auditLogger = createAuditSink({
    toolAuditLogger: (options.proxyConfig && options.proxyConfig.auditLogger) || null,
    decisionLogger: (options.proxyConfig && options.proxyConfig.decisionLogger) || null,
  });

  _proxy = createToolObservationProxy({
    toolRegistry,
    shadowDetector: _shadowDetector,
    auditLogger: _auditLogger,

    // The ANNOTATION TOGGLES (ADR-043 AST10, ADR-047 ATLAS).
    //
    // They default OFF, because ADR-048 §7.2/§7.3 stage the annotation
    // rollout behind an operator toggle. But they are now READABLE: only
    // the literal string 'true' turns one on, so a toggle that turns
    // itself on when the operator was not looking is not a toggle.
    //
    // Before this change the toggles could not have been turned on at
    // all through the factory: `createToolObservationProxy` dropped every
    // option it did not name, so `enableAST10Annotation` never reached the
    // constructor and the annotation branch was unreachable REGARDLESS of
    // the flag — the exact shape ADR-080 §3.2 records for this path. The
    // factory now forwards the whole config, so an operator's toggle
    // reaches the proxy.
    enableAST10Annotation: options.proxyConfig
      ? options.proxyConfig.enableAST10Annotation
      : envFlag('AWARE_AST10_ANNOTATION_ENABLED'),
    enableATLASAnnotation: options.proxyConfig
      ? options.proxyConfig.enableATLASAnnotation
      : envFlag('AWARE_ATLAS_ANNOTATION_ENABLED'),

    ...(options.proxyConfig || {}),
  });

  return _proxy;
}

/**
 * Observe an announced tool call through the process-wide proxy.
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
    const proxy = getRuntimeToolObserver();
    const outcome = await proxy.observeToolCall(call);
    return { observed: true, ...outcome };
  } catch (err) {
    // Fail-open: the observation path must never break the caller.
    // eslint-disable-next-line no-console
    console.warn(`[runtime-tool-observer] observation failed: ${err.message}`);
    return { observed: false, allowed: true, error: err.message };
  }
}

/**
 * Is the runtime observer wired?
 *
 * A cheap, side-effect-free probe for the health surface: it answers
 * "would an announcement be observed?" WITHOUT constructing the proxy.
 * The construction is lazy, so this is the only way to distinguish
 * "wired" from "not wired yet" without changing state.
 *
 * @returns {boolean} True when the process-wide instance already exists.
 */
function isRuntimeToolObserverConstructed() {
  return _proxy !== null;
}

/**
 * The audit logger the proxy writes through, or null if not yet built.
 * @returns {Object|null}
 */
function getRuntimeAuditLogger() {
  return _auditLogger;
}

/**
 * The shadow detector the proxy writes through, or null if not yet built.
 * @returns {Object|null}
 */
function getRuntimeShadowDetector() {
  return _shadowDetector;
}

/**
 * TEST ONLY. Drop the process-wide instance so the next call rebuilds it.
 *
 * Production code must not call this.
 *
 * @returns {void}
 */
function resetRuntimeToolObserverForTests() {
  _proxy = null;
  _auditLogger = null;
  _shadowDetector = null;
}

module.exports = {
  createAuditSink,
  envFlag,
  getRuntimeToolObserver,
  observeAnnouncedToolCall,
  isRuntimeToolObserverConstructed,
  getRuntimeAuditLogger,
  getRuntimeShadowDetector,
  resetRuntimeToolObserverForTests,
};
