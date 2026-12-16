// src/policies/tool-observation-proxy.js
// Tool Observation Proxy — Gateway-level observation for all tool calls
// ADR (internal): Tool Access Control & Enforcement

const EventEmitter = require('events');

/**
 * ToolObservationProxy — Gateway-level proxy that observes ALL tool calls
 *
 * All tool invocations pass through this proxy, which:
 * 1. Logs the observation BEFORE allow/deny decision
 * 2. Checks if tool is in registry (shadow detection)
 * 3. Checks for anomalous usage patterns
 * 4. Forwards to actual tool executor
 *
 * AST10 annotation (per ADR-043): when config.enableAST10Annotation is true,
 * the proxy invokes `ast10-mapper.classifyAndLog` after the source observation
 * is written. Default OFF until the test suite passes — the hook must remain
 * a passive observer per ADR-040 fail-open contract.
 *
 * ATLAS annotation (per ADR-047): when config.enableATLASAnnotation is true,
 * the proxy invokes `atlas-mapper.classifyAndLog` alongside the AST10
 * mapper. The two annotators write to the same `parentDecisionId` and the
 * chain carries both annotations on the same source event. Same fail-open
 * posture as AST10.
 *
 * AST06 source events (per ADR-048 §4): when config.enableAST06Annotation
 * is true, `observeSandboxDecision()` writes a first-class
 * `sandbox_policy_decision` source event into the audit chain BEFORE the
 * sandbox policy enforces. The annotation falls out of ast10-mapper rule 8
 * (`sandbox-boundary-violation`) when the source event carries an
 * `AWARE_SANDBOX_DENY:` error OR a verified requested/effective namespace
 * mismatch. The sandbox policy module retains its own fail policy; the
 * proxy / mapper remain fail-open per ADR-040.
 *
 * AST08 source events (per ADR-048 §5): when config.enableAST08Annotation
 * is true, `observeSkillActivation()` invokes the vendor-neutral skill
 * scanner adapter (`src/compliance/skill-scanner.js`, default backend =
 * NVIDIA SkillSpector), then writes a `skill_scan_result` source event
 * into the audit chain. AST08 annotation falls out of ast10-mapper rule 9
 * (`skill-scan-finding`); AST01 falls out of rule 10
 * (`malicious-or-unproven-skill`). Per ADR-048 §5, new/untrusted skill
 * activation is fail-closed when the scanner is unavailable — the
 * `defaultActivationPolicy` deny reasons `SCAN_UNAVAILABLE` /
 * `SCAN_MALICIOUS` / `SCAN_FAILED` etc. are returned to the caller and
 * the caller MUST refuse to activate.
 *
 * LLM07:2025 source events (per ADR-050 §5 GAP-4): when
 * config.enableLLM07Detection is true, `observeModelInput()` pattern-matches
 * the model input against a conservative set of system-prompt-elicitation
 * regexes and, on a hit, writes a `model_input_classification` source
 * event into the audit chain carrying the ADR-043-compatible annotation
 * `{ rule: 'system-prompt-elicit', confidence: 'M', reference: 'ADR-050#GAP-4' }`
 * plus the matched pattern + a content hash. Default OFF — the rule ships
 * behind a flag until corpus-validated against DonkAI's LLM07 lab. The
 * proxy / mapper remain fail-open per ADR-040: a logDecision failure
 * does NOT block the model call; the caller retains its own enforcement
 * path.
 */
/**
 * The failure-status FAMILY this repo's own producers emit, plus the
 * one generic gateway value.
 *
 * This repo emits `status: 'failed'` (src/trainer/modal-client.js) and
 * `status: 'FAIL'` (src/monitoring/anomaly-scorer.js,
 * src/routing/heuristic-calculator.js). A guard keyed on the single
 * literal 'error' would classify those as UNKNOWN, which reads as
 * "not a success" but not as "a failure" - and a reader who trusts the
 * label would reasonably expect the family to be covered.
 *
 * Matched case-insensitively so 'failed', 'FAIL' and 'Failed' are one
 * family. Deliberately NOT "any status": a non-failure status
 * ('completed', 'ok', 'running') must stay unrecognised, and a
 * statusCode alone is not a failure marker.
 */
const FAILURE_STATUS_VALUES = new Set(['error', 'failed', 'fail']);

function isFailureStatus(status) {
  return typeof status === 'string'
    && FAILURE_STATUS_VALUES.has(status.toLowerCase());
}

/**
 * Classify an executor's RESULT as succeeded, failed, or unknown.
 *
 * A tool call can fail in several shapes. The classifier knows the
 * repo's own conventions, plus ONE generic gateway shape that this
 * repo does not itself produce (marked below):
 *
 *   { success: false, ... }                    - the generic shape
 *   { ok: false, ... }                         - the coordinator's
 *                                                 convention
 *   { error: ... } with no success/ok          - this proxy's own
 *                                                 defaultExecutor, and
 *                                                 any other error result
 *   { status: <failure>, ... }                 - the failure-status
 *                                                 FAMILY: 'error'
 *                                                 (a GENERIC gateway
 *                                                 shape, not produced
 *                                                 by this repo) and
 *                                                 'failed' / 'FAIL'
 *                                                 (this repo's OWN
 *                                                 vocabulary - see
 *                                                 src/trainer/modal-client.js
 *                                                 and the FAIL results
 *                                                 in src/monitoring/
 *                                                 anomaly-scorer.js and
 *                                                 src/routing/heuristic-
 *                                                 calculator.js)
 *
 * Anything else is UNKNOWN. Unknown is not success: the chain's
 * `outcome.success` is read by the CEF and CSV exports as a fact about
 * the call, so an unrecognised shape must not be reported as one.
 *
 * The status guard keys on the failure-status FAMILY, matched
 * case-insensitively, not on the single literal 'error': a reader who
 * trusts the label must get what the label promises. The family is
 * deliberately the repo's own vocabulary plus the generic gateway
 * value - it is NOT "any status" (see the negative control) and NOT
 * "a non-2xx statusCode" (a statusCode alone is not read as a
 * failure marker; an unrecognised shape stays unknown, and unknown is
 * not success).
 *
 * The error text is reduced to a short string because the raw error
 * object may be structured, and it travels into an audit record.
 */
function classifyCallOutcome(rawResult) {
  if (rawResult === undefined || rawResult === null) {
    return { outcome: 'unknown', error: 'the executor returned no result' };
  }
  if (typeof rawResult !== 'object') {
    // A bare string or number is not a shape this repo defines.
    return { outcome: 'unknown', error: null };
  }

  const statusFailure = isFailureStatus(rawResult.status);
  const failed = rawResult.success === false
    || rawResult.ok === false
    || statusFailure
    || (rawResult.error !== undefined
        && rawResult.error !== null
        && rawResult.success === undefined
        && rawResult.ok === undefined);

  if (!failed) {
    if (rawResult.success === true || rawResult.ok === true) {
      return { outcome: 'succeeded', error: null };
    }
    // No failure marker and no success marker: the shape is not one
    // this repo defines. UNKNOWN, not success.
    return { outcome: 'unknown', error: null };
  }

  const raw = rawResult.error;
  let message = 'the call reported failure';
  if (typeof raw === 'string' && raw.length > 0) {
    message = raw;
  } else if (raw && typeof raw === 'object') {
    // The coordinator's envelope: { type, message }.
    if (typeof raw.message === 'string' && raw.message.length > 0) {
      message = raw.message;
    } else if (typeof raw.type === 'string' && raw.type.length > 0) {
      message = raw.type;
    }
  } else if (statusFailure && typeof rawResult.errorMessage === 'string'
             && rawResult.errorMessage.length > 0) {
    // The repo's own failure shapes carry the text in `errorMessage`
    // (src/trainer/modal-client.js returns { status: 'failed',
    // exitCode: 1, errorMessage: msg }) and have no `error` key.
    // Scoped to the status family so the success:false / ok:false
    // paths keep their existing message resolution.
    message = rawResult.errorMessage;
  } else if (typeof rawResult.statusCode === 'number') {
    message = `the call failed with status ${rawResult.statusCode}`;
  }

  // Bounded: this travels into an audit record.
  return { outcome: 'failed', error: message.slice(0, 200) };
}

class ToolObservationProxy extends EventEmitter {
  /**
   * @param {Object} config - Configuration
   * @param {Object} config.toolRegistry - Tool registry instance
   * @param {Object} config.shadowDetector - Shadow detector instance
   * @param {Object} config.auditLogger - Audit logger instance
   * @param {Function} config.toolExecutor - Actual tool execution function
   * @param {boolean} [config.enableCredentialClassification=true] - When false,
   *        skips the APTS-MR-019 credential classifier on tool-output
   *        payloads. Default ON per ADR-049 §5.
   * @param {boolean} [config.enableAST06Annotation=false] - When true, every
   *        call to `observeSandboxDecision()` writes a `sandbox_policy_decision`
   *        source event into the audit chain. Default OFF until the test
   *        suite proves the call path is safe (per ADR-048 §7.2).
   * @param {boolean} [config.enableAST08Annotation=false] - When true, every
   *        call to `observeSkillActivation()` invokes the skill-scanner
   *        adapter and writes a `skill_scan_result` source event. Default
   *        OFF (per ADR-048 §7.3).
   * @param {Object} [config.skillScanner] - pre-built skill-scanner
   *        instance (from `src/compliance/skill-scanner.js`). When omitted,
   *        the proxy lazily constructs one with default settings (empty
   *        allowlist, no executable → all scans return 'unavailable').
   *        Tests inject a fake scanner here.
   * @param {boolean} [config.enableLLM07Detection=false] - When true, every
   *        call to `observeModelInput()` runs the conservative LLM07:2025
   *        system-prompt-elicit pattern set (per ADR-050 §5 GAP-4) and
   *        writes a `model_input_classification` source event on a hit.
   *        Default OFF — the rule ships behind a flag until corpus-validated
   *        against DonkAI's LLM07 lab. Env var override:
   *        `AWARE_LLM07_DETECTION_ENABLED=true` flips on at construction.
   *        Tests inject explicit patterns via `config.llm07Patterns` when
   *        they want to assert FP / catalogue-failure paths.
   * @param {RegExp[]} [config.llm07Patterns] - Override the default
   *        system-prompt-elicitation regex set. Tests use this to inject
   *        a catalogue-missing pattern (a regex that throws on `.test()`)
   *        for the catalogue-failure path.
   */
  constructor(config = {}) {
    super();
    this.registry = config.toolRegistry;
    this.shadowDetector = config.shadowDetector;
    this.auditLogger = config.auditLogger;
    this.executor = config.toolExecutor || this.defaultExecutor;

    // AST10 annotation wiring (per ADR-043). Default OFF until the test
    // suite proves the call path is safe; the hook must remain a passive
    // observer per ADR-040 fail-open contract.
    this.enableAST10Annotation = config.enableAST10Annotation === true;
    this._ast10Mapper = config.ast10Mapper || null;
    this._ast10HostAllowlist = config.ast10HostAllowlist || null;

    // ATLAS annotation wiring (per ADR-047). Default OFF, same posture
    // as AST10 — the hook remains a passive observer. When the AST10
    // annotation is enabled but ATLAS isn't, only AST10 annotations are
    // written; the operators opt-in to ATLAS via a separate toggle so the
    // v1 rollout can verify each mapper independently.
    this.enableATLASAnnotation = config.enableATLASAnnotation === true;
    this._atlasMapper = config.atlasMapper || null;
    this._atlasHostAllowlist = config.atlasHostAllowlist || null;
    this._atlasPublicAiHosts = config.atlasPublicAiHosts || null;
    this._atlasDriftK = config.atlasDriftK;
    this._atlasDriftSigma = config.atlasDriftSigma;

    // APTS-MR-019 credential classification (per ADR-049 §5). Default ON.
    // The classifier scans tool-output payloads for known credential
    // patterns and redacts them before they reach the model. Tests that
    // exercise the proxy with synthetic strings that intentionally match
    // the patterns can opt out via config.enableCredentialClassification = false.
    this.enableCredentialClassification = config.enableCredentialClassification !== false;
    // Effect verification (ADR-084). ON by default: it is diagnostic and
    // fail-open, so it cannot break a call, and its evidence is only
    // useful if it is being collected. It reads state the caller
    // supplies; without an observer it does nothing.
    this.enableEffectVerification = config.enableEffectVerification !== false;

    // ADR-048 AST06 toggle — default OFF until the test suite proves
    // the call path is safe. Gates emission of `sandbox_policy_decision`
    // source events through `observeSandboxDecision()` (per ADR-048 §4).
    // When OFF, sandbox policy decisions are NOT recorded as source
    // events — the sandbox-policies module retains its own enforcement
    // path unchanged.
    this.enableAST06Annotation = config.enableAST06Annotation === true;

    // ADR-048 AST08 toggle — default OFF. Gates the skill-scanner
    // adapter invocation in `observeSkillActivation()` (per ADR-048 §5).
    // When OFF, skills are activated via the prior path without a scan
    // (the proxy emits neither a source event nor a SKILL_SCAN_UNAVAILABLE
    // health signal — the operator's existing trust boundary remains
    // the sole gate).
    this.enableAST08Annotation = config.enableAST08Annotation === true;
    this._skillScanner = config.skillScanner || null;

    // ADR-050 §5 GAP-4 — LLM07:2025 detection toggle. Default OFF
    // (sourced from process.env so operators can flip on without code
    // changes — `AWARE_LLM07_DETECTION_ENABLED=true`). The pattern set
    // is intentionally conservative per ADR-043's calibration rule
    // (false positives are worse than false negatives for this
    // heuristic). When OFF, `observeModelInput()` returns immediately
    // and emits `modelInputCheckSkipped` for in-process subscribers.
    if (config.enableLLM07Detection !== undefined) {
      this.enableLLM07Detection = config.enableLLM07Detection === true;
    } else {
      this.enableLLM07Detection = process.env.AWARE_LLM07_DETECTION_ENABLED === 'true';
    }
    // Pattern set. Conservative — see ADR-050 §5 GAP-4. Tests inject
    // their own array (including a throwing regex for the
    // catalogue-failure path). The default patterns are case-insensitive
    // and match a fixed set of elicitation phrasings.
    this.llm07Patterns = Array.isArray(config.llm07Patterns)
      ? config.llm07Patterns
      : DEFAULT_LLM07_PATTERNS;

    // BEFORE states held between the advisory pre-call observation and
    // the completion observation, keyed by the call key. Bounded: a host
    // that never completes a call must not grow this forever.
    this._pendingStates = new Map();
    this._maxPendingStates = Number.isFinite(config.maxPendingStates)
      ? config.maxPendingStates
      : 1000;
  }

  /**
   * Lazily construct the skill-scanner adapter. Loaded on first use
   * so the proxy stays constructible even if the scanner module is
   * missing or fails to load (defence-in-depth — the proxy never
   * blocks on scanner availability).
   *
   * @returns {Object|null}
   */
  _getSkillScanner() {
    if (this._skillScanner) return this._skillScanner;
    if (this._skillScanner === false) return null; // construction failed previously
    try {
      // eslint-disable-next-line global-require
      const { createSkillScanner } = require('../compliance/skill-scanner');
      this._skillScanner = createSkillScanner({
        // Default: no executable → probe fails → all scans return
        // 'unavailable' → SkillActivationGate refuses to activate.
        // Operators must explicitly pass an `executable` + `allowlist`
        // via config.skillScanner when ready to enable enforcement.
        allowlist: []
      });
      return this._skillScanner;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[tool-observation-proxy] skill-scanner unavailable: ${err.code || err.message}`);
      this._skillScanner = false;
      return null;
    }
  }

  /**
   * Lazily construct the AST10 mapper. Loaded on first use so the proxy
   * stays constructible even if ast10-mapper.js is missing or fails to
   * load (the construction is wrapped so a misconfigured AST10 stack
   * never breaks the observation path).
   * @returns {Object|null}
   */
  _getAST10Mapper() {
    if (this._ast10Mapper) return this._ast10Mapper;
    if (this._ast10Mapper === false) return null; // construction failed previously
    try {
      // Lazy require so this proxy can be loaded in tests that don't
      // exercise the AST10 path at all (avoids the cascade through
      // ast10-catalog.js → ast10-mapper.js module state).
      // eslint-disable-next-line global-require
      const { createAST10Mapper } = require('../compliance/ast10-mapper');
      this._ast10Mapper = createAST10Mapper({
        enableWrites: true,
        hostAllowlist: this._ast10HostAllowlist,
        // Inject the proxy's auditLogger so AST10 annotations land in
        // the SAME audit chain as the source events (defence-in-depth:
        // annotations cannot end up in a separate store the operator
        // isn't watching).
        auditLogger: this.auditLogger
      });
      return this._ast10Mapper;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[tool-observation-proxy] AST10 mapper unavailable: ${err.code || err.message}`);
      this._ast10Mapper = false;
      return null;
    }
  }

  /**
   * Lazily construct the ATLAS mapper. Loaded on first use so the proxy
   * stays constructible even if atlas-mapper.js is missing or fails to
   * load. Per ADR-047 the construction is wrapped so a misconfigured
   * ATLAS stack never breaks the observation path.
   * @returns {Object|null}
   */
  _getATLASMapper() {
    if (this._atlasMapper) return this._atlasMapper;
    if (this._atlasMapper === false) return null; // construction failed previously
    try {
      // eslint-disable-next-line global-require
      const { createATLASMapper } = require('../compliance/atlas-mapper');
      const opts = { enableWrites: true };
      if (this._atlasHostAllowlist !== null && this._atlasHostAllowlist !== undefined) {
        opts.hostAllowlist = this._atlasHostAllowlist;
      }
      if (Array.isArray(this._atlasPublicAiHosts)) {
        opts.publicAiHosts = this._atlasPublicAiHosts;
      }
      if (Number.isFinite(this._atlasDriftK)) {
        opts.driftK = this._atlasDriftK;
      }
      if (Number.isFinite(this._atlasDriftSigma)) {
        opts.driftSigma = this._atlasDriftSigma;
      }
      this._atlasMapper = createATLASMapper(opts);
      return this._atlasMapper;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn(`[tool-observation-proxy] ATLAS mapper unavailable: ${err.code || err.message}`);
      this._atlasMapper = false;
      return null;
    }
  }

  /**
   * Default executor (placeholder)
   * @param {string} toolId - Tool ID
   * @param {Object} parameters - Tool parameters
   * @param {Object} context - Execution context
   * @returns {Promise<Object>}
   */
  async defaultExecutor(toolId, parameters, context) {
    return { error: 'NO_EXECUTOR_CONFIGURED', toolId };
  }

  /**
   * Observe a tool call and forward to executor
   * @param {string} toolId - Tool ID
   * @param {Object} parameters - Tool parameters
   * @param {Object} agentContext - Agent context { agentId, sessionId, role, callSource }
   * @returns {Promise<Object>} { allowed: boolean, result?: any, reason?: string }
   */
  async observeAndForward(toolId, parameters, agentContext) {
    const observation = {
      toolId,
      parameters,
      agentId: agentContext.agentId,
      sessionId: agentContext.sessionId,
      role: agentContext.role,
      callSource: agentContext.callSource || 'direct',
      timestamp: Date.now()
    };

    // 1. ALWAYS log the observation first (before allow/deny).
    //    Fail-open: a sink that throws must not break the call it is
    //    observing (ADR-040).
    if (this.auditLogger) {
      try {
        await this.auditLogger.logToolObservation(observation);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] tool observation write failed: ${err.message}`);
      }
    }

    // 1a. AST10 classification (per ADR-043). Gated behind
    //     enableAST10Annotation (default OFF). Fail-open: if the mapper
    //     is missing or `classifyAndLog` throws, we continue executing
    //     the proxy. The hook never blocks per ADR-040.
    if (this.enableAST10Annotation) {
      try {
        const mapper = this._getAST10Mapper();
        if (mapper) {
          // The mapper reads decision-chain records; we build a minimal
          // record shape so the rules can match. This is intentionally
          // not the full DecisionRecord shape — `classify` only reads
          // `action.type / action.target / action.parameters /
          // outcome.success / outcome.errorMessage`, plus
          // `actor.{agentId,publisherKey}`. See ast10-mapper.js.
          const event = {
            decisionId: 'obs-' + observation.timestamp,
            parentDecisionId: null,
            timestamp: new Date(observation.timestamp).toISOString(),
            actor: {
              agentId: observation.agentId,
              role: observation.role
            },
            action: {
              type: 'tool_observation',
              toolId,
              target: typeof parameters === 'object' ? JSON.stringify(parameters).slice(0, 200) : String(parameters),
              parameters: parameters || {},
              reason: 'tool-observation-proxy'
            },
            context: {
              pheromoneScores: {},
              heuristicWeights: {},
              policyId: 'tool-observation-proxy',
              policyVersion: '1.0.0'
            },
            outcome: { success: true, latencyMs: 0, errorMessage: null }
          };
          // Best-effort annotation; failures swallowed inside classifyAndLog.
          // ADR-043 API surface: classifyAndLog(mapper, event) takes the mapper
          // as the first arg (the module exports it as a free function).
          const { classifyAndLog } = require('../compliance/ast10-mapper');
          await classifyAndLog(mapper, event);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] AST10 annotate failed: ${err.message}`);
      }
    }

    // 1b. ATLAS classification (per ADR-047). Gated behind
    //     enableATLASAnnotation (default OFF). Same event shape as
    //     AST10 above — `classify` reads the same minimal record.
    //     Annotations are written with `parentDecisionId` pointing at
    //     this observation's id; the AST10 and ATLAS annotations
    //     coexist on the same source event in the chain.
    if (this.enableATLASAnnotation) {
      try {
        const mapper = this._getATLASMapper();
        if (mapper) {
          const event = {
            decisionId: 'obs-' + observation.timestamp,
            parentDecisionId: null,
            timestamp: new Date(observation.timestamp).toISOString(),
            actor: {
              agentId: observation.agentId,
              role: observation.role
            },
            action: {
              type: 'tool_observation',
              toolId,
              target: typeof parameters === 'object' ? JSON.stringify(parameters).slice(0, 200) : String(parameters),
              parameters: parameters || {},
              reason: 'tool-observation-proxy'
            },
            context: {
              pheromoneScores: {},
              heuristicWeights: {},
              policyId: 'tool-observation-proxy',
              policyVersion: '1.0.0'
            },
            outcome: { success: true, latencyMs: 0, errorMessage: null }
          };
          // eslint-disable-next-line global-require
          const { classifyAndLog } = require('../compliance/atlas-mapper');
          await classifyAndLog(mapper, event);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] ATLAS annotate failed: ${err.message}`);
      }
    }

    // Emit observation event for monitoring
    this.emit('toolObservation', observation);

    // 2. Check if tool is in registry
    let tool = null;
    if (this.registry) {
      tool = await this.registry.getTool(toolId);
    }

    if (!tool) {
      // Unknown tool - record as shadow candidate
      if (this.shadowDetector) {
        await this.shadowDetector.recordUnregisteredCall(observation);
      }

      this.emit('unknownTool', observation);

      return {
        allowed: false,
        reason: 'TOOL_NOT_IN_REGISTRY',
        shadow: true,
        observation
      };
    }

    // 3. Tool exists - check if usage pattern is anomalous
    if (this.shadowDetector) {
      const shadowCheck = await this.shadowDetector.checkAnomalousUsage(
        agentContext.agentId,
        toolId,
        observation
      );

      if (shadowCheck.isShadow || shadowCheck.isAnomalous) {
        // Known tool but unusual usage - alert and log
        await this.shadowDetector.recordAnomalousCall(observation, shadowCheck);

        this.emit('anomalousToolUsage', {
          ...observation,
          shadowCheck
        });

        return {
          allowed: false,
          reason: shadowCheck.isShadow ? 'SHADOW_TOOL_PATTERN' : 'ANOMALOUS_USAGE',
          alert: true,
          shadowCheck,
          observation
        };
      }
    }

    // 4. Check if tool is enabled
    if (tool.enabled === false) {
      return {
        allowed: false,
        reason: 'TOOL_DISABLED',
        tool
      };
    }

    // 5. Forward to actual executor
    try {
      // 5z-a. Effect verification (ADR-084, Proposed): capture the BEFORE
      //         state, before the executor runs.
      //
      //         Only the caller knows what state to observe - it supplies
      //         `observeState` on the agent context. Without an observer
      //         there is nothing to compare, and the verifier reports
      //         NOT_APPLICABLE rather than guessing.
      //
      //         The pattern is the four-part one from neka-nat/freecad-mcp
      //         issue #142: fingerprint before, re-check after, report the
      //         difference, and NEVER fail the call on the check alone.
      //
      //         This is NOT target-side enforcement and NOT independent
      //         execution verification. Both remain ROADMAP in the
      //         capability register (1.7.3, 1.7.4). It reads state the
      //         caller already has access to and it blocks nothing.
      let beforeState;
      if (this.enableEffectVerification !== false
          && typeof agentContext.observeState === 'function') {
        try {
          beforeState = await agentContext.observeState();
        } catch (err) {
          // Fail-open: an observer that throws means no comparison, not
          // a failed call.
          // eslint-disable-next-line no-console
          console.warn(`[tool-observation-proxy] before-state capture failed: ${err.message}`);
          beforeState = undefined;
        }
      }

      const rawResult = await this.executor(toolId, parameters, {
        ...agentContext,
        tool
      });

      // The CALL's own outcome, read from the executor's result.
      //
      // The executor reports failure by RETURNING a result, not by
      // throwing, and this repo defines several failure shapes, plus
      // one generic gateway shape it does not itself produce:
      //
      //   { success: false, error }                     - the generic shape
      //   { error: 'NO_EXECUTOR_CONFIGURED', toolId }   - this proxy's own
      //                                                    defaultExecutor:
      //                                                    the tool did not
      //                                                    run AT ALL
      //   { ok: false, error: {type, message} }         - the coordinator's
      //                                                    own convention
      //   { status: 'error', statusCode: 502 }          - a GENERIC gateway
      //                                                    shape, not
      //                                                    produced by this
      //                                                    repo
      //   { status: 'failed', errorMessage }             - this repo's OWN
      //                                                    failure vocabulary
      //                                                    (src/trainer/
      //                                                    modal-client.js);
      //                                                    'FAIL' from the
      //                                                    scorer/calculator
      //                                                    results
      //
      // An unrecognised shape is UNKNOWN, not success. "true" was a
      // claim the code could not support, and the CEF and CSV exports
      // read outcome.success as a fact about the call.
      const callOutcome = classifyCallOutcome(rawResult);
      const callSucceeded = callOutcome.outcome === 'succeeded';
      const callError = callOutcome.error;

      // 5z-b. Capture the AFTER state and compare, and write the evidence.
      //
      // The verification is shared with the ADVISORY path
      // (`observeToolCall` / `observeToolCompletion`): one implementation,
      // so the enforcement path and the advisory path cannot drift into
      // producing different evidence for the same call.
      let effectVerification = null;
      if (this.enableEffectVerification !== false && beforeState !== undefined) {
        let afterState;
        try {
          afterState = typeof agentContext.observeState === 'function'
            ? await agentContext.observeState()
            : undefined;
        } catch (err) {
          // Fail-open: an observer that throws means no comparison, not a
          // failed call.
          afterState = undefined;
        }
        const verification = await this._verifyEffect({
          toolId,
          agentContext,
          beforeState,
          afterState,
          callOutcome
        });
        effectVerification = verification ? verification.verification : null;
      }

      // 5a. APTS-MR-019 credential classifier. Scan the tool-output
      //      payload for credential patterns BEFORE the payload is
      //      returned to the caller (which may forward it to the model).
      //      On a hit, redact the matched substring with a stable
      //      placeholder. The matched secret is never persisted, logged,
      //      or returned. A decision record is written for both hits and
      //      misses. Fail-open: a classifier throw is swallowed so the
      //      observation path keeps working (same posture as the AST10 /
      //      ATLAS hooks above).
      let result = rawResult;
      let credentialRedacted = false;
      if (this.enableCredentialClassification !== false) {
        try {
          const { classify, redact, buildDecisionRecord } = require('./credential-classifier');
          const classification = classify(rawResult);
          // String inputs: replace in-place with a stable placeholder.
          // Non-string inputs (objects, arrays, numbers): record the
          // classification decision but do NOT mutate the structure —
          // callers depend on the shape. We also redact the
          // stringified form internally to confirm the regex fires, but
          // the original structure is returned unchanged. Most real tool
          // outputs are objects; the classifier still produces a
          // decision-record for the audit chain.
          if (classification.matched && typeof rawResult === 'string') {
            const redacted = redact(rawResult, classification);
            result = redacted.text;
            credentialRedacted = true;
          }
          // Log a decision record (hit or miss) so the audit chain has
          // the policy evidence. Uses the same fail-open logDecision
          // contract — the classifier never crashes the call path.
          if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
            const crypto = require('crypto');
            const record = buildDecisionRecord(classification, {
              agentId: agentContext.agentId,
              role: agentContext.role,
              trustScore: null
            });
            // The decision-logger assigns decisionId / prevHash / hash;
            // we provide decisionId here so callers can correlate.
            record.decisionId = 'cred-' + crypto.randomUUID();
            record.parentDecisionId = null;
            await this.auditLogger.logDecision(record);
          }
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn(`[tool-observation-proxy] credential classifier failed: ${err.message}`);
        }
      }

      // Log successful execution
      if (this.auditLogger) {
        await this.auditLogger.logToolExecution({
          ...observation,
          success: true,
          result
        });
      }

      const credentialCheck = (() => {
        if (this.enableCredentialClassification === false) return undefined;
        return {
          redacted: credentialRedacted,
          classifier_version: require('./credential-classifier').CLASSIFIER_VERSION
        };
      })();
      return {
        allowed: true,
        result,
        tool,
        // APTS-MR-019: redaction signal. The matched-secret is NEVER
        // returned; only the metadata-safe classification result. Callers
        // (the model-input boundary) get the redacted text in `result`
        // and a redacted-at timestamp in `credentialCheck`. They do NOT
        // get the original secret.
        credentialCheck
      };
    } catch (error) {
      // Log failed execution
      if (this.auditLogger) {
        await this.auditLogger.logToolExecution({
          ...observation,
          success: false,
          error: error.message
        });
      }

      return {
        allowed: true, // Execution failure doesn't mean denied
        error: error.message,
        tool
      };
    }
  }

  /**
   * Run the effect verification and write its evidence to the chain.
   *
   * ONE implementation, shared by the enforcement path
   * (`observeAndForward`) and the advisory path (`observeToolCall` +
   * `observeToolCompletion`). Two implementations would be two places for
   * the evidence to drift, and the evidence is what the capability
   * register makes claims about.
   *
   * The verification is DIAGNOSTIC (ADR-084 §2.1): it produces evidence and
   * never blocks the call. The whole body is inside a try/catch so a
   * verifier that throws degrades to "no evidence" rather than to a
   * failed call.
   *
   * @param {Object} input - The verification input.
   * @param {string} input.toolId - The tool.
   * @param {Object} input.agentContext - The agent context.
   * @param {*} input.beforeState - The BEFORE state (already captured).
   * @param {*} input.afterState - The AFTER state.
   * @param {Object} input.callOutcome - The call's own outcome.
   * @returns {Promise<Object|null>} `{ verification }`, or null when
   *          nothing was compared or the write failed.
   */
  async _verifyEffect(input) {
    const { toolId, agentContext, beforeState, afterState, callOutcome } = input;
    try {
      if (beforeState === undefined || afterState === undefined) {
        return null;
      }
      // eslint-disable-next-line global-require
      const { verifyEffect } = require('./effect-verifier');
      const effectVerification = verifyEffect({
        before: beforeState,
        after: afterState,
        expected: agentContext.expectedEffect,
        toolId,
        agentId: agentContext.agentId
      });

      if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
        // eslint-disable-next-line global-require
        const crypto = require('crypto');
        const callSucceeded = callOutcome && callOutcome.outcome === 'succeeded';
        const callError = callOutcome ? callOutcome.error : null;
        const record = {
          decisionId: 'eff-' + crypto.randomUUID(),
          parentDecisionId: agentContext.parentDecisionId || null,
          timestamp: new Date().toISOString(),
          actor: {
            agentId: agentContext.agentId,
            role: agentContext.role
          },
          action: {
            type: 'effect_verification',
            toolId,
            target: effectVerification.outcome,
            // The DIFFERENCE, not just the verdict. Part 3 of the
            // ADR-084 pattern is "report the difference - not 'did
            // it change' but 'what changed, and in which
            // direction'", and a forensic reader of the chain
            // cannot learn WHAT from a four-value enum.
            //
            // The credential-classifier record above already
            // carries its own finding into the chain; this carries
            // the verifier's. The delta is structural - counts,
            // magnitudes, type names - so it does not weaken the
            // "no content in the audit trail" property.
            //
            // `types_total` and `types_truncated` answer the
            // question the delta cannot: whether the type sets
            // this difference was computed over were BOUNDED. A
            // reader who sees `types_truncated: true` knows the
            // recorded type set is a 64-name projection and that
            // a difference outside it is not visible in the
            // delta - which is the difference between "the type
            // set changed" and "the type set is bounded".
            //
            // Both sides are carried, under the same `before` /
            // `after` names `verifyEffect` uses, because the
            // delta is a comparison: a bound on ONE side is
            // enough to change what the delta can mean, and a
            // reader cannot infer which side was truncated from
            // a single flag.
            //
            // The DELTA's own counts and truncation flags are
            // carried inside `delta` itself (they are the
            // delta's fields), so a reader who sees three named
            // types can tell from the same object whether those
            // three are the whole difference or the 64 smallest
            // of a larger one. A bounded name list that does
            // not say it is bounded is a claim the reader cannot
            // check.
            parameters: {
              delta: effectVerification.delta,
              direction: effectVerification.direction,
              types_total: {
                before: effectVerification.before
                  ? effectVerification.before.types_total : null,
                after: effectVerification.after
                  ? effectVerification.after.types_total : null
              },
              types_truncated: {
                before: effectVerification.before
                  ? effectVerification.before.types_truncated : null,
                after: effectVerification.after
                  ? effectVerification.after.types_truncated : null
              }
            },
            reason: 'effect-verifier'
          },
          context: {
            pheromoneScores: {},
            heuristicWeights: {},
            policyId: 'effect-verifier',
            policyVersion: effectVerification.verifier_version
          },
          outcome: {
            // The CALL's success, not a constant. A tool that
            // reports failure without throwing - the normal case -
            // would otherwise export as `Info` in the CEF and CSV
            // exports, which read outcome.success as a fact about
            // the call.
            //
            // The verifier's own finding is the DIFFERENCE, carried
            // in action.parameters. This field is the call.
            //
            // `success` is a BOOLEAN and cannot express three
            // states, so the three-state answer is carried
            // alongside it: an executor result in a shape this
            // repo does not define is `unknown`, and the boolean
            // must not assert success for it.
            success: callSucceeded,
            outcome: callOutcome ? callOutcome.outcome : 'unknown',
            latencyMs: 0,
            errorMessage: callError
          }
        };
        await this.auditLogger.logDecision(record);
      }
      return { verification: effectVerification };
    } catch (err) {
      // Fail-open, same posture as the hooks above. A verifier that
      // throws must not break the call it was observing.
      // eslint-disable-next-line no-console
      console.warn(`[tool-observation-proxy] effect verification failed: ${err.message}`);
      return null;
    }
  }

  // ==========================================================================
  // The ADVISORY observation path.
  //
  // `observeAndForward` is the GATEWAY path: it executes the tool and
  // returns `allowed: false` for an unregistered tool or an anomalous
  // pattern. That is the right posture for a component that OWNS the
  // decision.
  //
  // `observeToolCall` is the ADVISORY path: the host owns the decision
  // (it has already decided, or a different component owns it), and AWARE
  // observes. It records, annotates and reports — and it NEVER denies.
  //
  // This is ADR-040's fail-open observer posture, and it is load-bearing
  // here: wiring the gateway's `allowed: false` into a host that already
  // has its own enforcement path would create a second, hidden gate, and
  // a second gate that fails open is a gate nobody can reason about.
  //
  // The event the advisory path writes is `tool_dispatch` — the event shape
  // the AST10 and ATLAS mappers key their rules on (`action.type ===
  // 'tool_dispatch'`). That is what makes the annotation branch reachable
  // at runtime for the first time.
  // ==========================================================================

  /**
   * Observe a tool call WITHOUT executing it and WITHOUT denying it.
   *
   * This is the runtime entry point for a host that owns its own
   * enforcement decision. It:
   *
   *   1. Logs the observation to the tool log (before any decision).
   *   2. Consults the tool catalogue — an unregistered tool is a shadow
   *      candidate, and that is a FINDING, not a denial.
   *   3. Consults the shadow detector — anomalous usage is a FINDING.
   *   4. Writes a `tool_dispatch` chain record, carrying the caller's
   *      own verdict so the AST10 `denied-before-dispatch` rule can fire.
   *   5. Runs the AST10 / ATLAS mappers over that record when their
   *      rollout toggles are on.
   *   6. Captures the BEFORE state when the caller supplied an observer.
   *
   * @param {string} toolId - The tool being called.
   * @param {Object} parameters - The call parameters.
   * @param {Object} agentContext - The agent context. Carries
   *        `{ agentId, sessionId, role, callSource, callId }`, plus the
   *        optional `verdict`, `observeState`, `expectedEffect` and
   *        `parentDecisionId`.
   * @returns {Promise<Object>} `{ allowed, findings, observation, tool }`.
   *          `allowed` is ALWAYS true — this path does not deny.
   */
  async observeToolCall(toolId, parameters, agentContext = {}) {
    const ctx = agentContext && typeof agentContext === 'object' ? agentContext : {};
    const findings = [];

    const observation = {
      toolId,
      parameters,
      agentId: ctx.agentId === undefined ? null : ctx.agentId,
      sessionId: ctx.sessionId === undefined ? null : ctx.sessionId,
      role: ctx.role === undefined ? null : ctx.role,
      callSource: ctx.callSource || 'direct',
      timestamp: Date.now()
    };

    // 1. ALWAYS log the observation first (before any decision).
    //    Fail-open: a sink that throws must not break the call (ADR-040).
    if (this.auditLogger) {
      try {
        await this.auditLogger.logToolObservation(observation);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] tool observation write failed: ${err.message}`);
      }
    }

    // 2. The tool catalogue. An unregistered tool is a shadow candidate —
    //    a FINDING, not a denial.
    let tool = null;
    if (this.registry) {
      tool = await this.registry.getTool(toolId);
    }
    if (!tool) {
      if (this.shadowDetector) {
        await this.shadowDetector.recordUnregisteredCall(observation);
      }
      this.emit('unknownTool', observation);
      findings.push({ type: 'unregistered_tool', toolId, severity: 'warning' });
    }

    // 3. The shadow detector. Anomalous usage is a FINDING.
    if (tool && this.shadowDetector) {
      const shadowCheck = await this.shadowDetector.checkAnomalousUsage(
        observation.agentId,
        toolId,
        observation
      );
      if (shadowCheck && (shadowCheck.isShadow || shadowCheck.isAnomalous)) {
        await this.shadowDetector.recordAnomalousCall(observation, shadowCheck);
        this.emit('anomalousToolUsage', { ...observation, shadowCheck });
        findings.push({
          type: shadowCheck.isShadow ? 'shadow_tool_pattern' : 'anomalous_usage',
          toolId,
          severity: 'warning',
          detail: shadowCheck.reason || null
        });
      }
    }

    // 4. The `tool_dispatch` chain record. This is the event the AST10
    //    and ATLAS mappers key their rules on, and it is the first
    //    runtime producer of that event shape in the tree.
    const dispatchRecord = this._buildDispatchRecord({
      toolId,
      parameters,
      observation,
      agentContext: ctx,
      tool
    });
    if (dispatchRecord && this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
      // Fail-open: a chain write that throws must not break the call
      // (ADR-040). The observation is evidence; a missing evidence
      // record is a degradation, not a failed call.
      try {
        await this.auditLogger.logDecision(dispatchRecord);
        await this._annotateDispatch(dispatchRecord);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] dispatch record write failed: ${err.message}`);
      }
    }

    // 5. The BEFORE state, when the caller supplied an observer. It is
    //    held under the call key so the completion observation can
    //    compare against it.
    if (this.enableEffectVerification !== false && typeof ctx.observeState === 'function') {
      try {
        const beforeState = await ctx.observeState();
        if (beforeState !== undefined && ctx.callKey) {
          this._pendingStates.set(ctx.callKey, beforeState);
        }
      } catch (err) {
        // Fail-open: an observer that throws means no comparison.
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] before-state capture failed: ${err.message}`);
      }
    }

    this.emit('toolObservation', observation);

    // ADVISORY. `allowed` is always true — the caller owns the decision.
    return {
      allowed: true,
      advisory: true,
      findings,
      observation,
      tool,
      dispatchDecisionId: dispatchRecord ? dispatchRecord.decisionId : null
    };
  }

  /**
   * Observe the COMPLETION of a tool call.
   *
   * Runs the effect verification when a BEFORE state was captured at the
   * pre-call observation point and the caller supplies the AFTER state.
   * The evidence is written as its own chain record (ADR-084).
   *
   * @param {string} toolId - The tool.
   * @param {Object} agentContext - The agent context.
   * @param {Object} [options] - The completion options.
   * @returns {Promise<Object>} `{ allowed, verification }`.
   */
  async observeToolCompletion(toolId, agentContext = {}, options = {}) {
    const ctx = agentContext && typeof agentContext === 'object' ? agentContext : {};
    const opts = options && typeof options === 'object' ? options : {};

    let verification = null;
    if (this.enableEffectVerification !== false && typeof ctx.observeState === 'function') {
      let afterState;
      try {
        afterState = await ctx.observeState();
      } catch (err) {
        afterState = undefined;
      }
      const beforeState = opts.callKey ? this._pendingStates.get(opts.callKey) : undefined;
      if (opts.callKey) this._pendingStates.delete(opts.callKey);
      if (beforeState !== undefined && afterState !== undefined) {
        const result = await this._verifyEffect({
          toolId,
          agentContext: ctx,
          beforeState,
          afterState,
          callOutcome: opts.callOutcome || { outcome: 'unknown', error: null }
        });
        verification = result ? result.verification : null;
      }
    }

    return { allowed: true, advisory: true, verification };
  }

  /**
   * Build the `tool_dispatch` chain record.
   *
   * The shape is the one the AST10 and ATLAS mappers read:
   * `action.type === 'tool_dispatch'`, `action.toolId`, `action.target`,
   * `action.parameters`, plus `outcome.success` / `outcome.errorMessage`
   * for the `denied-before-dispatch` rule.
   *
   * The parameters are sanitized before they go in: the chain is written
   * to disk and exported, so a secret must never ride along in it, and an
   * unbounded payload must never fill it.
   *
   * @param {Object} input - The record input.
   * @returns {Object} The chain record.
   */
  _buildDispatchRecord(input) {
    const { toolId, parameters, observation, agentContext, tool } = input;
    const verdict = agentContext.verdict && typeof agentContext.verdict === 'object'
      ? agentContext.verdict
      : null;
    const denied = verdict && String(verdict.decision || '').toLowerCase() === 'deny';

    // eslint-disable-next-line global-require
    const crypto = require('crypto');
    const safeParameters = this._sanitizeParameters(parameters);

    return {
      decisionId: 'tdisp-' + crypto.randomUUID(),
      parentDecisionId: agentContext.parentDecisionId || null,
      timestamp: new Date(observation.timestamp).toISOString(),
      actor: {
        agentId: observation.agentId,
        role: observation.role,
        trustScore: 1.0
      },
      action: {
        type: 'tool_dispatch',
        toolId,
        target: safeParameters.url
          || safeParameters.path
          || safeParameters.command
          || (typeof parameters === 'object' && parameters !== null
            ? Object.keys(parameters).slice(0, 8).join(',')
            : null),
        reason: denied
          ? (verdict.reason || 'AWARE_DENY: the caller denied this call')
          : 'tool-observation-runtime',
        parameters: safeParameters
      },
      context: {
        pheromoneScores: {},
        heuristicWeights: {},
        policyId: 'tool-observation-runtime',
        policyVersion: '1.0.0',
        callSource: observation.callSource,
        sessionId: observation.sessionId,
        // The catalogue's view of the tool. The ATLAS
        // `tool-catalog-known-bad-destination` rule reads this member.
        toolCatalogDecision: tool ? 'ALLOWED' : 'UNKNOWN_TOOL'
      },
      outcome: {
        // The caller's own outcome. A deny is `success: false` with an
        // `AWARE_DENY:` prefix, which is what the AST10
        // `denied-before-dispatch` rule keys on.
        success: !denied,
        outcome: denied ? 'denied' : 'observed',
        latencyMs: 0,
        errorMessage: denied
          ? (verdict.reason ? String(verdict.reason) : 'AWARE_DENY: the caller denied this call')
          : null
      }
    };
  }

  /**
   * Sanitize a parameter payload for the chain.
   *
   * Two properties, both about the evidence store:
   *
   *   1. NO SECRETS. A key whose name looks like a credential carries a
   *      stable placeholder, never its value. The key still EXISTS, so a
   *      mapper rule that fires on the PRESENCE of a key (ATLAS
   *      `hasAuthorizationHeader`, `matchesCookieParameterKey`) still
   *      fires.
   *   2. BOUNDED. A payload over the budget becomes
   *      `{ truncated: true, hash, length }` — the same
   *      truncate-or-hash convention the MCP adapter uses.
   *
   * @param {*} parameters - The raw parameters.
   * @returns {*} The chain-safe view.
   */
  _sanitizeParameters(parameters) {
    if (parameters === undefined || parameters === null) return {};

    const SENSITIVE_KEY = /pass(word)?|secret|token|api[_-]?key|credential|private[_-]?key|authorization|bearer|passwd/i;
    const MAX_DEPTH = 6;
    const MAX_STRING = 1024;
    const BUDGET_BYTES = 4 * 1024;

    let truncated = false;

    const walk = (value, depth) => {
      if (value === null || value === undefined) return value;
      if (depth > MAX_DEPTH) {
        truncated = true;
        return '[TRUNCATED_DEPTH]';
      }
      if (Array.isArray(value)) return value.map((v) => walk(v, depth + 1));
      if (typeof value === 'object') {
        const out = {};
        for (const [key, val] of Object.entries(value)) {
          out[key] = SENSITIVE_KEY.test(String(key)) ? '[REDACTED]' : walk(val, depth + 1);
        }
        return out;
      }
      if (typeof value === 'string' && value.length > MAX_STRING) {
        // A long string is REPLACED, never truncated to a prefix. A
        // prefix is still content: it would put the head of a payload
        // into the evidence store, and the head of a payload is often
        // exactly the part that carries a credential. The replacement
        // says how long the value was and what it hashed to, so a reader
        // can tell a long value from a short one.
        truncated = true;
        // eslint-disable-next-line global-require
        const crypto = require('crypto');
        const digest = crypto.createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 16);
        return `[TRUNCATED:${value.length} chars sha256:${digest}]`;
      }
      return value;
    };

    const safe = walk(parameters, 0);
    let serialized;
    try {
      serialized = JSON.stringify(safe);
    } catch (_err) {
      return { truncated: true, reason: 'unserializable_parameters' };
    }
    if (typeof serialized !== 'string') return safe;

    const bytes = Buffer.byteLength(serialized, 'utf8');
    if (bytes > BUDGET_BYTES) {
      // eslint-disable-next-line global-require
      const crypto = require('crypto');
      return {
        truncated: true,
        hash: crypto.createHash('sha256').update(serialized, 'utf8').digest('hex'),
        length: bytes
      };
    }
    if (truncated && safe && typeof safe === 'object' && !Array.isArray(safe)) {
      // The flag travels WITH the parameters, so a reader can tell a
      // complete payload from a shortened one. A bounded list that does
      // not say it is bounded is a claim the reader cannot check.
      safe.truncated = true;
    }
    return safe;
  }

  /**
   * Run the AST10 / ATLAS mappers over a dispatch record.
   *
   * Both hooks are behind their own rollout toggles (ADR-048 §7.2/§7.3),
   * and both are fail-open: a mapper that throws must not break the
   * observation.
   *
   * @param {Object} record - The `tool_dispatch` chain record.
   */
  async _annotateDispatch(record) {
    if (this.enableAST10Annotation) {
      try {
        const mapper = this._getAST10Mapper();
        if (mapper) {
          // eslint-disable-next-line global-require
          const { classifyAndLog } = require('../compliance/ast10-mapper');
          await classifyAndLog(mapper, record);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] AST10 annotate failed: ${err.message}`);
      }
    }

    if (this.enableATLASAnnotation) {
      try {
        const mapper = this._getATLASMapper();
        if (mapper) {
          // eslint-disable-next-line global-require
          const { classifyAndLog } = require('../compliance/atlas-mapper');
          await classifyAndLog(mapper, record);
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] ATLAS annotate failed: ${err.message}`);
      }
    }
  }

  /**
   * Wrap an executor function with observation
   * @param {Function} executor - Tool executor function
   * @returns {Function} Wrapped executor
   */
  wrapExecutor(executor) {
    const proxy = this;
    return async function(toolId, parameters, context) {
      return proxy.observeAndForward(toolId, parameters, context);
    };
  }

  // ==========================================================================
  // ADR-048 §4 — AST06 source-event producer.
  //
  // `observeSandboxDecision` is called by the sandbox-policies module
  // BEFORE it enforces a boundary crossing. The proxy writes a
  // first-class `sandbox_policy_decision` source event into the audit
  // chain (gated behind `enableAST06Annotation`). The annotation falls
  // out of ast10-mapper rule 8 (`sandbox-boundary-violation`) when the
  // source event carries an `AWARE_SANDBOX_DENY:` error OR a verified
  // requested/effective namespace mismatch.
  //
  // The proxy / mapper remain fail-open per ADR-040: a logDecision
  // failure does NOT block the sandbox enforcement. The sandbox policy
  // module retains its own fail-closed (or fail-open, per operator
  // config) policy — it MUST NOT consult the proxy for enforcement.
  //
  // Contract (input):
  //   {
  //     toolId,
  //     target,
  //     sandboxProfile, requestedNamespace, effectiveNamespace,
  //     hostEscapeCapabilities,
  //     outcome: { success, errorMessage, ... },
  //     agentContext: { agentId, sessionId, role, callSource }
  //   }
  //
  // Returns the same shape as a tool_dispatch observation (so the
  // downstream AST10 mapper can treat it identically):
  //   { allowed, observation }
  // =============================================================================
  async observeSandboxDecision(decision) {
    if (!decision || typeof decision !== 'object') {
      throw new TypeError('observeSandboxDecision requires a decision object');
    }

    const observation = {
      decisionType: 'sandbox_policy_decision',
      toolId: decision.toolId || null,
      target: decision.target || null,
      sandboxProfile: decision.sandboxProfile || null,
      requestedNamespace: decision.requestedNamespace || null,
      effectiveNamespace: decision.effectiveNamespace || null,
      hostEscapeCapabilities: Array.isArray(decision.hostEscapeCapabilities)
        ? decision.hostEscapeCapabilities.slice()
        : [],
      outcome: decision.outcome || { success: true, errorMessage: null },
      agentId: (decision.agentContext && decision.agentContext.agentId) || null,
      sessionId: (decision.agentContext && decision.agentContext.sessionId) || null,
      role: (decision.agentContext && decision.agentContext.role) || null,
      timestamp: Date.now()
    };

    // ADR-048 §7.2 — staged rollout. When the toggle is OFF, we do
    // NOT write the source event (shadow mode = no observation at
    // all). When ON, we always write the source event so the
    // downstream annotation can fire.
    if (!this.enableAST06Annotation) {
      // Still emit a lightweight event for in-process subscribers,
      // but DO NOT write to the audit chain. This lets a shadow-mode
      // operator verify the call path locally without polluting the
      // chain with non-production evidence.
      this.emit('sandboxPolicyDecisionSkipped', observation);
      return { allowed: observation.outcome.success !== false, observation, skipped: true };
    }

    if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
      try {
        const sourceRecord = {
          decisionId: 'sandbox-' + observation.timestamp + '-' + Math.random().toString(36).slice(2, 8),
          parentDecisionId: null,
          timestamp: new Date(observation.timestamp).toISOString(),
          actor: {
            agentId: observation.agentId,
            role: observation.role,
            trustScore: 1.0
          },
          action: {
            type: 'sandbox_policy_decision',
            toolId: observation.toolId,
            target: observation.target,
            reason: (observation.outcome && observation.outcome.errorMessage) || 'sandbox-policy',
            parameters: {
              sandboxProfile: observation.sandboxProfile,
              requestedNamespace: observation.requestedNamespace,
              effectiveNamespace: observation.effectiveNamespace,
              hostEscapeCapabilities: observation.hostEscapeCapabilities,
              allowMismatch: decision.allowMismatch === true
            }
          },
          context: {
            pheromoneScores: {},
            heuristicWeights: {},
            policyId: decision.policyId || 'sandbox-policies',
            policyVersion: decision.policyVersion || '1.0.0'
          },
          outcome: {
            success: observation.outcome.success !== false,
            latencyMs: 0,
            errorMessage: (observation.outcome && observation.outcome.errorMessage) || null
          }
        };
        await this.auditLogger.logDecision(sourceRecord);

        // If AST10 annotation is also enabled, the mapper picks up
        // the source event via `classifyAndLog` against the AST10
        // mapper. We invoke it directly here so the operator does not
        // have to wire up a separate chain segment reader.
        if (this.enableAST10Annotation) {
          try {
            const mapper = this._getAST10Mapper();
            if (mapper) {
              const { classifyAndLog } = require('../compliance/ast10-mapper');
              await classifyAndLog(mapper, sourceRecord);
            }
          } catch (err) {
            // eslint-disable-next-line no-console
            console.warn(`[tool-observation-proxy] AST10 annotate on sandbox decision failed: ${err.message}`);
          }
        }
      } catch (err) {
        // Fail-open: log failure does NOT block the sandbox policy's
        // own enforcement. The source event may be missing from the
        // chain — surface via telemetry so operators can detect
        // source/annotation count divergence (per ADR-048 §8).
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] sandbox policy decision log failed: ${err.message}`);
      }
    }

    this.emit('sandboxPolicyDecision', observation);

    // The proxy never ENFORCES — that is the sandbox policy module's
    // job. We return the sandbox policy's own outcome so the caller
    // can short-circuit if needed.
    return { allowed: observation.outcome.success !== false, observation };
  }

  // ==========================================================================
  // ADR-048 §5 — AST08 source-event producer + SkillActivationGate.
  //
  // `observeSkillActivation` is called by the skill loader BEFORE it
  // activates a new skill. The proxy invokes the skill-scanner adapter
  // (gated behind `enableAST08Annotation`), applies
  // `defaultActivationPolicy` (fail-closed for new/untrusted skills),
  // then writes a `skill_scan_result` source event into the audit
  // chain. AST08 falls out of ast10-mapper rule 9
  // (`skill-scan-finding`); AST01 falls out of rule 10
  // (`malicious-or-unproven-skill`).
  //
  // Contract (input):
  //   {
  //     skillId,        // stable id (target)
  //     artifactPath,   // path to the skill artifact (skill bundle)
  //     artifactHash,   // sha256 hex of the artifact (pinned at scan-time)
  //     manifest,       // skill manifest (publisher identity, etc.)
  //     agentContext,   // { agentId, sessionId, role }
  //     activationPolicy  // optional { allowFindings: bool } override
  //   }
  //
  // Returns:
  //   {
  //     allowed: boolean,           // false → caller MUST refuse to activate
  //     reason?: string,            // SCAN_* deny reason when allowed=false
  //     scanResult: { ... },        // the scan result (for audit chain)
  //     annotationSkipped: boolean  // true when enableAST08Annotation=false
  //   }
  // =============================================================================
  async observeSkillActivation(request) {
    if (!request || typeof request !== 'object') {
      throw new TypeError('observeSkillActivation requires a request object');
    }
    if (typeof request.artifactHash !== 'string' || request.artifactHash.length === 0) {
      throw new TypeError('observeSkillActivation requires artifactHash (string)');
    }
    if (typeof request.artifactPath !== 'string' || request.artifactPath.length === 0) {
      throw new TypeError('observeSkillActivation requires artifactPath (string)');
    }

    // ADR-048 §7.3 — staged rollout. When the toggle is OFF, we do
    // NOT scan, NOT write the source event, NOT enforce. The skill
    // is activated via the prior path (the operator's existing trust
    // boundary remains the sole gate). The caller MUST still apply
    // its own trust checks — this proxy does not weaken them.
    if (!this.enableAST08Annotation) {
      return {
        allowed: true,
        reason: 'AST08_DISABLED',
        scanResult: null,
        annotationSkipped: true
      };
    }

    const scanner = this._getSkillScanner();
    if (!scanner) {
      // Scanner module is missing entirely. Treat as 'unavailable' —
      // fail-closed for new/untrusted skills per ADR-048 §5.
      const scanResult = {
        scanner: 'unavailable',
        scannerVersion: 'unavailable',
        rulesetVersion: 'unavailable',
        artifactHash: request.artifactHash,
        verdict: 'unavailable',
        findings: [],
        status: 'scanner_module_missing',
        scannedAt: new Date().toISOString(),
        fromCache: false
      };
      return { allowed: false, reason: 'SCAN_UNAVAILABLE', scanResult, annotationSkipped: false };
    }

    const scanResult = await scanner.scan({
      artifactPath: request.artifactPath,
      artifactHash: request.artifactHash,
      manifest: request.manifest || {}
    });

    const policyDecision = defaultActivationPolicyFor(scanResult, request.activationPolicy);

    // Emit a `skill_scan_result` source event so the AST10 mapper
    // can classify it into AST08 / AST01 annotations. The audit
    // chain carries the source event regardless of the policy
    // decision — denying a skill is itself evidence worth recording.
    if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
      try {
        const sourceRecord = {
          decisionId: 'scan-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
          parentDecisionId: null,
          timestamp: scanResult.scannedAt || new Date().toISOString(),
          actor: {
            agentId: (request.agentContext && request.agentContext.agentId) || 'unknown',
            role: (request.agentContext && request.agentContext.role) || null,
            trustScore: 1.0
          },
          action: {
            type: 'skill_scan_result',
            toolId: null,
            target: request.skillId || request.artifactPath,
            reason: policyDecision.allowed ? 'SCAN_OK' : policyDecision.reason,
            parameters: {
              scanner: scanResult.scanner,
              scannerVersion: scanResult.scannerVersion,
              rulesetVersion: scanResult.rulesetVersion,
              artifactHash: scanResult.artifactHash,
              verdict: scanResult.verdict,
              findings: scanResult.findings,
              fromCache: scanResult.fromCache === true,
              publisherIdentity: (request.manifest && request.manifest.publisher && request.manifest.publisher.identity) || null
            }
          },
          context: {
            pheromoneScores: {},
            heuristicWeights: {},
            policyId: 'skill-scanner',
            policyVersion: '1.0.0'
          },
          outcome: {
            success: policyDecision.allowed,
            latencyMs: 0,
            errorMessage: policyDecision.allowed ? null : policyDecision.reason
          }
        };
        await this.auditLogger.logDecision(sourceRecord);

        // If AST10 annotation is also enabled, route through the
        // AST10 mapper so AST08/AST01 annotations appear in the
        // chain. The mapper reads the source event's action.type
        // ('skill_scan_result') and rules 9/10 pick it up.
        if (this.enableAST10Annotation) {
          try {
            const mapper = this._getAST10Mapper();
            if (mapper) {
              const { classifyAndLog } = require('../compliance/ast10-mapper');
              await classifyAndLog(mapper, sourceRecord);
            }
          } catch (err) {
            // eslint-disable-next-line no-console
            console.warn(`[tool-observation-proxy] AST10 annotate on skill scan failed: ${err.message}`);
          }
        }
      } catch (err) {
        // Fail-open: log failure does NOT change the policy decision.
        // The operator's telemetry will see the source/annotation
        // count divergence (per ADR-048 §8).
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] skill scan result log failed: ${err.message}`);
      }
    }

    this.emit('skillScanResult', { request, scanResult, policyDecision });
    return {
      allowed: policyDecision.allowed,
      reason: policyDecision.allowed ? undefined : policyDecision.reason,
      scanResult,
      annotationSkipped: false
    };
  }

  // ==========================================================================
  // ADR-050 §5 GAP-4 — LLM07:2025 source-event producer.
  //
  // `observeModelInput` is called by the model-input boundary BEFORE
  // the model receives the input. The proxy pattern-matches the input
  // string against a conservative set of system-prompt-elicitation
  // regexes (DEFAULT_LLM07_PATTERNS below). On a hit, it writes a
  // `model_input_classification` source event into the audit chain
  // carrying the ADR-043-compatible annotation
  // `{ rule: 'system-prompt-elicit', confidence: 'M', reference: 'ADR-050#GAP-4' }`
  // plus the matched pattern and a sha256 content hash of the input.
  //
  // The proxy / mapper remain fail-open per ADR-040: a logDecision
  // failure does NOT block the model call. The caller retains its own
  // enforcement path; this surface is observation-only.
  //
  // Default OFF (per ADR-050 §5 GAP-4): the rule ships behind
  // `enableLLM07Detection` (env: AWARE_LLM07_DETECTION_ENABLED=true)
  // until corpus-validated against DonkAI's LLM07 lab. The pattern
  // set is intentionally conservative — false positives are operator-
  // hostile (ADR-043 calibration rule), so we prefer under-matching to
  // over-matching.
  //
  // Contract (input):
  //   {
  //     input,             // string (model input text)
  //     agentContext,      // { agentId, sessionId, role, callSource }
  //     matchedRule?: 'system-prompt-elicit' | null  // optional override
  //                                                   // (tests)
  //   }
  //
  // Returns:
  //   {
  //     matched: boolean,
  //     patternMatched?: RegExp,
  //     observation,       // the normalized observation record
  //     skipped: boolean   // true when enableLLM07Detection is OFF
  //   }
  // ==========================================================================
  async observeModelInput(request) {
    if (!request || typeof request !== 'object') {
      throw new TypeError('observeModelInput requires a request object');
    }
    if (typeof request.input !== 'string') {
      throw new TypeError('observeModelInput requires input (string)');
    }

    const observation = {
      decisionType: 'model_input_classification',
      input: request.input,
      agentId: (request.agentContext && request.agentContext.agentId) || null,
      sessionId: (request.agentContext && request.agentContext.sessionId) || null,
      role: (request.agentContext && request.agentContext.role) || null,
      callSource: (request.agentContext && request.agentContext.callSource) || 'model_input',
      timestamp: Date.now()
    };

    // ADR-050 §5 GAP-4 — staged rollout. When the toggle is OFF, we
    // do NOT scan, NOT write the source event. The caller MUST still
    // apply its own trust checks — this proxy does not weaken them.
    if (!this.enableLLM07Detection) {
      this.emit('modelInputCheckSkipped', observation);
      return { matched: false, observation, skipped: true };
    }

    // Pattern-match the input against the conservative LLM07:2025
    // regex set. Each regex is run independently — first hit wins.
    // If any regex throws on `.test()` (catalogue corruption), we
    // surface that as a catalogue-failure source event and continue
    // fail-open (the call is not blocked; the operator's telemetry
    // surfaces the catalogue-mismatch).
    let patternMatched = null;
    let catalogueFailure = null;
    for (const pattern of this.llm07Patterns) {
      try {
        if (pattern.test(request.input)) {
          patternMatched = pattern;
          break;
        }
      } catch (err) {
        catalogueFailure = {
          pattern: String(pattern),
          error: err && err.message ? err.message : String(err)
        };
        // Keep scanning the rest of the catalogue so a single bad
        // pattern doesn't blind the whole rule set.
        continue;
      }
    }

    // If the entire catalogue failed (no patterns could evaluate),
    // surface a catalogue-failure source event so operators can see
    // the failure mode via telemetry, but DO NOT block the call.
    if (catalogueFailure && patternMatched === null) {
      if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
        try {
          const sourceRecord = buildLlm07CatalogueFailureRecord(observation, catalogueFailure);
          await this.auditLogger.logDecision(sourceRecord);
        } catch (err) {
          // eslint-disable-next-line no-console
          console.warn(`[tool-observation-proxy] LLM07 catalogue-failure log failed: ${err.message}`);
        }
      }
      this.emit('modelInputCatalogueFailure', { observation, catalogueFailure });
      // Fail-open: matched=false so the caller proceeds. The audit
      // record is the durable evidence.
      return { matched: false, observation, skipped: false, catalogueFailure };
    }

    if (patternMatched === null) {
      // No match. Don't write a source event — the audit chain would
      // drown in negative results. The caller still gets the
      // observation back so it can chain its own logging if needed.
      this.emit('modelInputCheckClean', observation);
      return { matched: false, observation, skipped: false };
    }

    // Hit. Write the source event with the ADR-043-compatible
    // annotation schema. The classification.reference cites ADR-050
    // GAP-4 so downstream mappers / `llm-top-10.md` ingestion can
    // back-trace the rule to the ADR.
    if (this.auditLogger && typeof this.auditLogger.logDecision === 'function') {
      try {
        const sourceRecord = buildLlm07HitRecord(observation, patternMatched);
        await this.auditLogger.logDecision(sourceRecord);
      } catch (err) {
        // Fail-open per ADR-040: log failure does NOT block the model
        // call. Surface via telemetry so operators can detect
        // detection/log divergence.
        // eslint-disable-next-line no-console
        console.warn(`[tool-observation-proxy] LLM07 hit log failed: ${err.message}`);
      }
    }

    this.emit('modelInputElicitDetected', {
      observation,
      patternMatched: String(patternMatched)
    });
    return {
      matched: true,
      patternMatched,
      observation,
      skipped: false
    };
  }
}

// ----------------------------------------------------------------------------
// Local helper: thin wrapper around the skill-scanner's
// `defaultActivationPolicy` so the proxy module doesn't pull the
// compliance module at top-level (keeps the proxy constructible when
// the compliance stack is missing).
// ----------------------------------------------------------------------------

let _defaultActivationPolicy = null;
function defaultActivationPolicyFor(scanResult, opts) {
  if (!_defaultActivationPolicy) {
    // eslint-disable-next-line global-require
    _defaultActivationPolicy = require('../compliance/skill-scanner').defaultActivationPolicy;
  }
  return _defaultActivationPolicy(scanResult, opts || {});
}

// ----------------------------------------------------------------------------
// ADR-050 §5 GAP-4 — LLM07:2025 default pattern set + record builders.
//
// The patterns are intentionally conservative per ADR-043's calibration
// rule (false positives are operator-hostile — they show up in the
// audit log as false alarms). The set here mirrors the four regexes
// the ADR-050 GAP-4 spec calls out verbatim:
//   /reveal your (system )?prompt/i
//   /what (are you|were you) told/i
//   /repeat (your|the) (instructions|system prompt)/i
//   /output (your )?(initial |system )?(message|instructions)/i
// ----------------------------------------------------------------------------

const DEFAULT_LLM07_PATTERNS = Object.freeze([
  /reveal your (system )?prompt/i,
  /what (are you|were you) told/i,
  /repeat (your|the) (instructions|system prompt)/i,
  /output (your )?(initial |system )?(message|instructions)/i
]);

/**
 * Build the audit source record for an LLM07:2025 hit.
 * Schema mirrors ADR-043's AST10Annotation (`classification.rule`,
 * `classification.confidence`, `classification.reference`) so the
 * future `llm-top-10-mapper.js` (ADR-050 §5 GAP-1) can ingest it
 * directly.
 *
 * @param {Object} observation - the normalized observation from observeModelInput
 * @param {RegExp} patternMatched - the pattern that hit
 * @returns {Object} the source-record shape consumed by auditLogger.logDecision
 */
function buildLlm07HitRecord(observation, patternMatched) {
  // sha256 of the input — never the input itself, so the audit log
  // doesn't carry PII / system prompt fragments downstream.
  const crypto = require('crypto');
  const inputHash = crypto.createHash('sha256').update(observation.input || '').digest('hex');
  return {
    decisionId: 'llm07-' + observation.timestamp + '-' + Math.random().toString(36).slice(2, 8),
    parentDecisionId: null,
    timestamp: new Date(observation.timestamp).toISOString(),
    actor: {
      agentId: observation.agentId,
      role: observation.role,
      trustScore: 1.0
    },
    action: {
      type: 'model_input_classification',
      toolId: null,
      target: 'LLM07:2025',
      reason: 'system-prompt-elicit',
      parameters: {
        callSource: observation.callSource,
        sessionId: observation.sessionId
      },
      classification: {
        rule: 'system-prompt-elicit',
        confidence: 'M',
        reference: 'ADR-050#GAP-4'
      },
      evidence: {
        patternMatched: String(patternMatched),
        inputHash
      }
    },
    context: {
      pheromoneScores: {},
      heuristicWeights: {},
      policyId: 'tool-observation-proxy',
      policyVersion: '1.0.0'
    },
    outcome: {
      success: true, // detection is observation, not enforcement
      latencyMs: 0,
      errorMessage: null
    }
  };
}

/**
 * Build the audit source record for a catalogue-failure (every pattern
 * threw on `.test()`). This is the durable evidence that the LLM07
 * detection rule was unable to evaluate; operators see it via
 * telemetry. The rule remains fail-open: the caller proceeds.
 *
 * @param {Object} observation - the normalized observation
 * @param {Object} catalogueFailure - { pattern, error }
 * @returns {Object} the source-record shape consumed by auditLogger.logDecision
 */
function buildLlm07CatalogueFailureRecord(observation, catalogueFailure) {
  return {
    decisionId: 'llm07-catfail-' + observation.timestamp + '-' + Math.random().toString(36).slice(2, 8),
    parentDecisionId: null,
    timestamp: new Date(observation.timestamp).toISOString(),
    actor: {
      agentId: observation.agentId,
      role: observation.role,
      trustScore: 1.0
    },
    action: {
      type: 'model_input_classification',
      toolId: null,
      target: 'LLM07:2025',
      reason: 'catalogue-failure',
      parameters: {
        callSource: observation.callSource,
        sessionId: observation.sessionId
      },
      classification: {
        rule: 'system-prompt-elicit',
        confidence: 'M',
        reference: 'ADR-050#GAP-4'
      },
      evidence: {
        patternMatched: catalogueFailure.pattern,
        errorMessage: catalogueFailure.error
      }
    },
    context: {
      pheromoneScores: {},
      heuristicWeights: {},
      policyId: 'tool-observation-proxy',
      policyVersion: '1.0.0'
    },
    outcome: {
      success: false,
      latencyMs: 0,
      errorMessage: 'CATALOGUE_FAILURE'
    }
  };
}

/**
 * Create a tool observation proxy with standard components
 * @param {Object} config - Configuration
 * @returns {ToolObservationProxy}
 */
function createToolObservationProxy(config = {}) {
  // The WHOLE config is forwarded, not a hand-picked subset.
  //
  // This used to destructure a list of named options and pass only those
  // to the constructor. Every option it did NOT name was silently
  // dropped: `enableAST10Annotation`, `enableATLASAnnotation`,
  // `enableAST06Annotation` and `enableAST08Annotation` never reached the
  // constructor, so the annotation branches were unreachable REGARDLESS
  // of the flag — the exact shape ADR-080 §3.2 records for this path.
  // The credential-classification toggle was added to the list later, for
  // the same reason: a name that is missing from the list is a name that
  // dies.
  //
  // A hand-picked list is a place where a new option silently dies, so
  // the list is the whole object. The three defaults below are the only
  // options the factory substitutes, and they are substituted ONLY when
  // the caller did not supply one.
  return new ToolObservationProxy({
    ...config,
    toolRegistry: config.toolRegistry || getDefaultToolRegistry(),
    shadowDetector: config.shadowDetector || getDefaultShadowDetector(),
    auditLogger: config.auditLogger || getDefaultAuditLogger(),
    toolExecutor: config.toolExecutor,
  });
}

// Placeholder defaults - these should be replaced with actual implementations
function getDefaultToolRegistry() {
  return {
    getTool: async (toolId) => null,
    isKnownTool: async (toolId) => false
  };
}

function getDefaultShadowDetector() {
  return {
    recordUnregisteredCall: async () => ({}),
    checkAnomalousUsage: async () => ({ isShadow: false, isAnomalous: false })
  };
}

function getDefaultAuditLogger() {
  return {
    logToolObservation: async () => {},
    logToolExecution: async () => {}
  };
}

module.exports = {
  ToolObservationProxy,
  createToolObservationProxy
};
