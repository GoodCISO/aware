// src/policies/tool-observation-runtime.js
// The process-wide runtime owner of the ToolObservationProxy.
//
// WHY THIS FILE EXISTS
// --------------------
// `src/policies/tool-observation-proxy.js` was structurally correct and
// unreachable: nothing in `src/` ever constructed it, so the AST10 / ATLAS
// annotation hooks, the shadow-tool detection path, the credential
// classifier and the effect verification were all implemented and never
// exercised. ADR-080 §3.1 and ADR-084 §4.1 both record that finding.
//
// This module is the missing half: it constructs the proxy ONCE (it holds
// shadow-detection state and an audit logger, so a per-request construction
// would lose the state and the sink), and it exposes the ADVISORY half of
// the observation surface — the half a host can use when AWARE does not
// execute the tool itself.
//
// ADVISORY, NOT A GATE (ADR-040)
// -----------------------------
// The proxy's own `observeAndForward` returns `allowed: false` for an
// unregistered tool and for anomalous usage. That is the gateway's
// enforcement posture. Wiring THAT into a surface where another component
// already owns the decision would make the observation a second gate, and
// ADR-040 says the observer fails OPEN. So the runtime exposes
// `observeToolCall` / `observeToolCompletion`, which RECORD and ANNOTATE
// and return findings — they never deny. The caller keeps its own
// enforcement path, exactly as ADR-040 requires.
//
// WHAT THE RUNTIME WIRES UP
// -------------------------
//   1. One `ToolObservationProxy`, constructed once per process.
//   2. A COMPOSED audit logger. The proxy calls three different methods on
//      one object: `logToolObservation` / `logToolExecution` (the tool log)
//      and `logDecision` (the hash-chained evidence). The proxy's own
//      default logger implements only the first two, so a proxy built from
//      the factory defaults can NEVER write a chain record. The runtime
//      composes the real tool audit logger with the real decision logger.
//   3. The REAL tool catalogue. The proxy's default registry answers
//      `null` for every tool, which would make every call a shadow
//      candidate.
//   4. Fail-open wrappers around every sink call.
//
// The runtime never throws into its caller. A broken observer, a broken
// catalogue or an unwritable audit volume degrades to "no evidence", never
// to a failed call.

'use strict';

const { ToolObservationProxy, createToolObservationProxy } = require('./tool-observation-proxy');
const { getToolCatalog } = require('./tool-catalog');
const { getShadowDetector } = require('./shadow-detector');
const { getToolAuditLogger } = require('./tool-audit-logger');

/**
 * Read a comma-separated environment variable into a list.
 *
 * Returns null (not an empty list) when the variable is unset or empty,
 * because the mappers distinguish "no allowlist configured" from "an
 * allowlist that allows nothing" — `hostAllowlist: null` means the rule
 * never fires, and `hostAllowlist: []` means every host is untrusted.
 *
 * @param {string} name - The environment variable name.
 * @returns {string[]|null} The parsed list, or null.
 */
function envList(name) {
  const raw = process.env[name];
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const items = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return items.length > 0 ? items : null;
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
 * @returns {boolean} Whether the feature is enabled.
 */
function envFlag(name) {
  return process.env[name] === 'true';
}

/**
 * Compose the audit logger the proxy expects.
 *
 * The proxy calls three methods on ONE object. The tool audit logger owns
 * the first two; the decision logger owns the third. The proxy's own
 * default logger implements only the first two, which is why a proxy built
 * from the factory defaults cannot write a chain record — the effect
 * verification's evidence would be silently dropped.
 *
 * Every method is wrapped: a sink that throws must not break the call it
 * was observing (ADR-040 fail-open).
 *
 * @param {Object} [deps] - Injectable dependencies (tests).
 * @returns {Object} The composed logger.
 */
function createAuditSink(deps = {}) {
  let toolLogger = deps.toolAuditLogger || null;
  let chainLogger = deps.decisionLogger || null;

  const getToolLogger = () => {
    if (toolLogger) return toolLogger;
    try {
      toolLogger = getToolAuditLogger();
      // The tool audit logger arms a flush interval in its constructor and
      // does not unref it, which would keep a short-lived process alive
      // after the observation work is done.
      if (toolLogger && toolLogger.flushTimer && typeof toolLogger.flushTimer.unref === 'function') {
        toolLogger.flushTimer.unref();
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[tool-observation-runtime] tool audit logger unavailable:', err.code || err.message);
      toolLogger = null;
    }
    return toolLogger;
  };

  const getChainLogger = () => {
    if (chainLogger) return chainLogger;
    try {
      // eslint-disable-next-line global-require
      chainLogger = require('../audit/decision-logger');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[tool-observation-runtime] decision logger unavailable:', err.code || err.message);
      chainLogger = null;
    }
    return chainLogger;
  };

  const swallow = (label, fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[tool-observation-runtime] ${label} failed: ${err.code || err.message}`);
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
    })
  };
}

/**
 * The tool-observation runtime.
 *
 * One instance per process. It owns the proxy, the audit sink and the
 * small amount of state the observation needs across a call (the BEFORE
 * state captured at the pre-call intervention point, so the completion can
 * compare against it).
 */
class ToolObservationRuntime {
  /**
   * @param {Object} [config] - The configuration.
   * @param {Object} [config.proxy] - An injected proxy (tests).
   * @param {Object} [config.auditLogger] - An injected audit sink (tests).
   * @param {Object} [config.toolRegistry] - An injected tool registry.
   * @param {Object} [config.shadowDetector] - An injected shadow detector.
   * @param {boolean} [config.enableAST10Annotation] - AST10 annotation toggle.
   * @param {boolean} [config.enableATLASAnnotation] - ATLAS annotation toggle.
   * @param {string[]|null} [config.ast10HostAllowlist] - AST10 host allowlist.
   * @param {string[]|null} [config.atlasHostAllowlist] - ATLAS host allowlist.
   * @param {number} [config.maxPendingStates] - Cap on held BEFORE states.
   */
  constructor(config = {}) {
    this.auditLogger = config.auditLogger || createAuditSink(config);

    // The annotation toggles are ENV-driven so an operator can turn them
    // on without a code change, and off again if the annotations are
    // noisy. They default OFF (ADR-048 §7.2/§7.3 — staged rollout).
    const ast10Enabled = config.enableAST10Annotation !== undefined
      ? config.enableAST10Annotation === true
      : envFlag('AWARE_AST10_ANNOTATION_ENABLED');
    const atlasEnabled = config.enableATLASAnnotation !== undefined
      ? config.enableATLASAnnotation === true
      : envFlag('AWARE_ATLAS_ANNOTATION_ENABLED');

    // The FACTORY builds the proxy, not `new ToolObservationProxy(...)`.
    //
    // `createToolObservationProxy` is the function the card names: "every
    // hit outside docs/ and test/ is the definition itself or the
    // re-export in src/policies/index.js" — it had NO caller. Building
    // the proxy here with the constructor left the factory dead, and a
    // dead factory is a factory whose bugs nobody can reach: the
    // hand-picked option list that dropped the annotation toggles was
    // still in it.
    //
    // The factory now forwards the WHOLE config, so every toggle the
    // caller sets reaches the constructor.
    this.proxy = config.proxy || createToolObservationProxy({
      // Every constructor option is forwarded by reference FIRST, so a
      // new toggle does not have to be added here to be reachable. A
      // toggle the runtime does not name is a toggle that cannot be
      // turned on — which is how `enableAST10Annotation` was dead in the
      // factory before this was fixed, and how the
      // credential-classification toggle died in
      // `createToolObservationProxy`.
      ...config,
      // The four values the runtime owns are then set explicitly, so
      // they win over anything `config` carried.
      toolRegistry: config.toolRegistry || getToolCatalog(),
      shadowDetector: config.shadowDetector || getShadowDetector(),
      auditLogger: this.auditLogger,
      enableAST10Annotation: ast10Enabled,
      enableATLASAnnotation: atlasEnabled,
      ast10HostAllowlist: config.ast10HostAllowlist !== undefined
        ? config.ast10HostAllowlist
        : envList('AWARE_AST10_HOST_ALLOWLIST'),
      atlasHostAllowlist: config.atlasHostAllowlist !== undefined
        ? config.atlasHostAllowlist
        : envList('AWARE_ATLAS_HOST_ALLOWLIST')
    });

    // The toggles are READABLE by an operator, so "the annotation branch
    // is unreachable" is a thing a reader can check rather than a thing
    // they have to infer from the source.
    this.enableAST10Annotation = ast10Enabled;
    this.enableATLASAnnotation = atlasEnabled;

  }

  /**
   * The key a call's BEFORE state is held under.
   *
   * The call id is the identity of one tool call. When the caller does
   * not supply one, the session and the tool name stand in — a host that
   * cannot distinguish two calls to the same tool in the same session is
   * already unable to correlate them, and the observation says so rather
   * than pretending.
   *
   * @param {Object} input - The observation input.
   * @returns {string} The key.
   */
  callKey(input) {
    const callId = input && (input.callId || input.call_id);
    if (typeof callId === 'string' && callId.length > 0) return 'call:' + callId;
    const sessionId = (input && (input.sessionId || input.session_id)) || 'no-session';
    const toolId = (input && input.toolId) || 'unknown';
    return 'session:' + sessionId + ':' + toolId;
  }

  /**
   * Observe a tool call at the PRE-call intervention point.
   *
   * This is the ADVISORY observation. It:
   *
   *   - records the observation in the tool log;
   *   - runs the shadow detector over the call;
   *   - writes a `tool_dispatch` chain record, which is the event shape the
   *     AST10 and ATLAS mappers key their rules on;
   *   - runs the AST10 / ATLAS mappers over that record when the
   *     corresponding rollout toggle is on;
   *   - captures the BEFORE state when the caller supplied one.
   *
   * It NEVER denies. A finding is reported in the return value and in the
   * chain; the caller's own decision is unaffected.
   *
   * @param {Object} input - The observation input.
   * @param {string} input.toolId - The tool being called.
   * @param {Object} [input.parameters] - The call parameters.
   * @param {string} [input.agentId] - The calling agent.
   * @param {string} [input.sessionId] - The session.
   * @param {string} [input.role] - The agent's role.
   * @param {string} [input.callId] - The host's call id.
   * @param {Object} [input.verdict] - The caller's own decision, e.g.
   *        `{ decision: 'deny', reason: '...' }`. A deny is surfaced to the
   *        AST10 `denied-before-dispatch` rule.
   * @param {*} [input.observeState] - The state to fingerprint BEFORE the
   *        call. Absent means nothing is claimed.
   * @param {*} [input.expectedEffect] - What the caller expected.
   * @param {string} [input.parentDecisionId] - The chain parent.
   * @returns {Promise<Object>} The observation result. Never throws.
   */
  async observeToolCall(input) {
    const safe = input && typeof input === 'object' ? input : {};
    const toolId = typeof safe.toolId === 'string' ? safe.toolId : 'unknown';
    const parameters = safe.parameters && typeof safe.parameters === 'object' ? safe.parameters : {};
    const agentContext = {
      agentId: safe.agentId || null,
      sessionId: safe.sessionId || null,
      role: safe.role || null,
      callSource: safe.callSource || 'host',
      callId: safe.callId || null
    };

    const findings = [];

    try {
      const verdict = safe.verdict && typeof safe.verdict === 'object' ? safe.verdict : null;
      const denied = verdict && String(verdict.decision || '').toLowerCase() === 'deny';

      const result = await this.proxy.observeToolCall(toolId, parameters, {
        ...agentContext,
        verdict,
        observeState: safe.observeState,
        expectedEffect: safe.expectedEffect,
        parentDecisionId: safe.parentDecisionId || null,
        callKey: this.callKey(safe)
      });

      for (const finding of (result && result.findings) || []) {
        findings.push(finding);
      }

      if (denied) {
        findings.push({
          type: 'denied_by_caller',
          toolId,
          reason: verdict.reason || null
        });
      }

      return {
        // ADVISORY. The observation never denies; the caller keeps its own
        // enforcement path (ADR-040).
        allowed: true,
        // The proxy's OWN advisory flag is PROPAGATED, not re-stated. If
        // the proxy ever stopped being advisory, this must say so — a
        // runtime that hardcoded `true` would mask the change and the
        // second-gate defect would be invisible.
        advisory: result ? result.advisory === true : true,
        observed: true,
        toolId,
        agentId: agentContext.agentId,
        findings,
        observation: result && result.observation ? result.observation : null,
        tool: result && result.tool ? result.tool : null,
        // The chain record's id. Propagated so a caller can correlate the
        // observation with the record it wrote — without it the caller
        // cannot tell whether a record was written at all, because the
        // write is fail-open.
        dispatchDecisionId: result && result.dispatchDecisionId ? result.dispatchDecisionId : null
      };
    } catch (err) {
      // Fail-open. A broken observation must not break the call.
      // eslint-disable-next-line no-console
      console.warn('[tool-observation-runtime] observeToolCall failed:', err.code || err.message);
      return {
        allowed: true,
        advisory: true,
        observed: false,
        toolId,
        findings,
        error: err.message
      };
    }
  }

  /**
   * Observe the COMPLETION of a tool call.
   *
   * When the pre-call observation captured a BEFORE state and the caller
   * supplies the AFTER state, the effect verifier runs and its evidence is
   * written to the chain as its own record (ADR-084). The verification is
   * diagnostic: it never changes the call's outcome.
   *
   * @param {Object} input - The observation input.
   * @returns {Promise<Object>} The completion result. Never throws.
   */
  async observeToolCompletion(input) {
    const safe = input && typeof input === 'object' ? input : {};
    const toolId = typeof safe.toolId === 'string' ? safe.toolId : 'unknown';

    try {
      const result = await this.proxy.observeToolCompletion(toolId, {
        agentId: safe.agentId || null,
        sessionId: safe.sessionId || null,
        role: safe.role || null,
        callId: safe.callId || null,
        observeState: safe.observeState,
        expectedEffect: safe.expectedEffect,
        parentDecisionId: safe.parentDecisionId || null
      }, {
        callKey: this.callKey(safe),
        callOutcome: safe.callOutcome
      });

      return {
        allowed: true,
        advisory: true,
        observed: true,
        toolId,
        verification: result ? result.verification : null
      };
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[tool-observation-runtime] observeToolCompletion failed:', err.code || err.message);
      return {
        allowed: true,
        advisory: true,
        observed: false,
        toolId,
        error: err.message
      };
    }
  }
}

// ---------------------------------------------------------------------------
// The process-wide instance.
// ---------------------------------------------------------------------------

let runtimeInstance = null;

/**
 * Construct a runtime (not the singleton).
 *
 * @param {Object} [config] - The configuration.
 * @returns {ToolObservationRuntime} The runtime.
 */
function createToolObservationRuntime(config = {}) {
  return new ToolObservationRuntime(config);
}

/**
 * Get the process-wide runtime, constructing it on first use.
 *
 * The proxy is constructed ONCE. It holds shadow-detection state and an
 * audit logger, so a per-request construction would lose the state and
 * would give the caller a different logger than the one the chain is
 * written to.
 *
 * @param {Object} [config] - The configuration for the first construction.
 * @returns {ToolObservationRuntime} The runtime.
 */
function getToolObservationRuntime(config = {}) {
  if (!runtimeInstance) {
    runtimeInstance = new ToolObservationRuntime(config);
  }
  return runtimeInstance;
}

/**
 * Is the process-wide runtime constructed YET?
 *
 * A cheap, side-effect-free probe for the health surface: it answers
 * "is the observer wired?" WITHOUT constructing it. `getToolObservationRuntime`
 * constructs on first use, so calling it to probe would change the state
 * being probed.
 *
 * @returns {boolean} True when the process-wide runtime already exists.
 */
function isToolObservationRuntimeConstructed() {
  return runtimeInstance !== null;
}

/**
 * Drop the process-wide runtime.
 *
 * Only for tests: a test that needs a fresh runtime (or a test that needs
 * to assert the singleton is NOT constructed yet) resets it here.
 */
function resetToolObservationRuntime() {
  runtimeInstance = null;
}

module.exports = {
  ToolObservationRuntime,
  createToolObservationRuntime,
  getToolObservationRuntime,
  isToolObservationRuntimeConstructed,
  resetToolObservationRuntime,
  createAuditSink,
  envList,
  envFlag
};
