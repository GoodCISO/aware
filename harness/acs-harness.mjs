// harness/acs-harness.mjs
// AWARE's ACS adapter as an Agent Hooks CTK harness (the ~100-line shim of
// conformance/HARNESS.md, "Implementing a CTK Harness"). It drives OUR host
// (AcsHostSession, src/acs/host-hooks/host-session.js) through the conformance
// vectors. The SDK's own runner owns vector loading, scripted
// interceptor/resolver evaluation and the assertion engine (Rust core); this
// file only wires a scenario into our host and reports a RunRecord.
//
// Spec: Agent Hooks 0.8. Step 0 (docs/acs/STEP0-FEASIBILITY.md) established
// that the TS SDK (0.1.0-beta.4) has no released 0.8 runner: the official
// runner refuses to name agent-hooks/draft in a report. The 0.8 vectors are
// identical to the draft vectors except `introduced_in` and the declaration
// `spec` string (verified, docs/acs/CTK-REPORT-0.8.md), so the draft runner
// executes the 0.8 vectors. No §13.3 claim is made from this run.
//
// Declared surface (§13.1): model_calls, tool_calls; int64_json false;
// buffered_output true; sequential/first_deny (on_approval stop); jcs-sha256;
// tool_seam_host_error continue; on_error deny. Vectors outside this surface
// are skipped by the runner with a named reason (§13.1).

import { createRequire } from 'node:module';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const require = createRequire(import.meta.url);

const { AcsHostSession } = require(join(root, 'src/acs/host-hooks/host-session.js'));

// --- locate the built SDK ---------------------------------------------------
// The SDK is 0.1.0-beta.4 and cannot name agent-hooks/0.8, so it is not yet a
// dependency. Resolve a local build for the CTK engine (vector loading,
// scripted evaluation, assertions); CI pins it via AGENT_HOOKS_SDK.
function sdkDir() {
  const candidates = [
    process.env.AGENT_HOOKS_SDK,
    join(root, 'vendor/agent-hooks-sdk/typescript'),
    join(root, 'vendor/agent-hooks-sdk'),
    '/private/tmp/agent-hooks-ctk/sdk/typescript',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(join(c, 'dist/ctk/index.js'))) return c;
  }
  throw new Error(
    'agent-hooks SDK build not found. Build sdk/typescript (pnpm run build) and ' +
    'set AGENT_HOOKS_SDK to it, or vendor it under vendor/agent-hooks-sdk. ' +
    'See docs/acs/STEP0-FEASIBILITY.md.'
  );
}

const SDK_DIR = sdkDir();
const sdkIndex = require(join(SDK_DIR, 'dist/index.js'));
const { AgentContextBuilder, InterceptionEmitter } = sdkIndex;

// The §10.2 required+conditional projection our identity uses includes the
// timestamp, so input/enforced identities for one emission agree only when no
// transform folds. The vector identities_equal assertions rely on that pair.

class Blocked extends Error {
  constructor(result) {
    super(`blocked at ${result.point}: ${result.verdict.reason || result.verdict.decision}`);
    this.result = result;
  }
}

// Sequence + agent/session envelope the SDK emitter stamps on every context.
// Our host's wire validator allows additional members (§4.5 open members), and
// the identity projection strips them, so they are recorded verbatim for
// expect.interceptions without perturbing identities.
const AGENT = Object.freeze({ id: 'aware-acs', framework: 'aware' });

function buildCtx(builderSeq, point, fields) {
  const ts = new Date().toISOString();
  const ctx = {
    spec: 'agent-hooks/draft',
    interception_point: point,
    timestamp: ts,
    sequence: builderSeq.n++,
    agent: { ...AGENT },
    session: { id: builderSeq.sessionId },
  };
  // `target` mirrors the point's conditional payload (§4.3).
  const targetByPoint = {
    agent_startup: fields.agent_init,
    input: fields.input,
    pre_model_call: fields.messages,
    post_model_call: fields.response,
    pre_tool_call: fields.tool_call,
    post_tool_call: fields.tool_call,
    output: fields.output,
    agent_shutdown: fields.summary,
  };
  ctx.target = targetByPoint[point];
  Object.assign(ctx, fields);
  return ctx;
}

// CTK redaction convention (§9, mirroring runner.redactPaths): replace every
// listed dotted path with "[redacted]"; a path that does not resolve against
// the request is left untouched. Pure: never mutates the caller's request.
function redactRequest(request, paths) {
  let out = JSON.parse(JSON.stringify(request));
  for (const path of paths) {
    const segs = String(path).split('.');
    let cur = out;
    let ok = true;
    for (let i = 0; i < segs.length - 1; i++) {
      if (cur === null || typeof cur !== 'object' || !(segs[i] in cur)) { ok = false; break; }
      cur = cur[segs[i]];
    }
    if (ok && cur !== null && typeof cur === 'object' && segs[segs.length - 1] in cur) {
      cur[segs[segs.length - 1]] = '[redacted]';
    }
  }
  return out;
}

export class AcsHarness {
  constructor() {
    this.name = 'aware-acs';
    this.spec = 'agent-hooks/draft';
    // NOTE: `host_declaration` is deliberately NOT declared. Measured
    // 2026-12-13: the shipped SDK's declaration loader REFUSES every draft
    // declaration document ("declaration is missing; accepted:
    // agent-hooks-declaration/1.0, 1.1") — 42 of 43 declaration vectors fail
    // identically under the SDK's OWN ReferenceHarness. That is upstream
    // version skew (native core 0.1.0-beta.4 vs draft vector documents), not
    // a host defect. Declaring the capability would convert 43 honest skips
    // into 42 upstream-caused failures. `setupDeclared` below is implemented
    // and propagates refusals faithfully, so declaring can be revisited the
    // moment a released SDK runner accepts these documents.
    this.capabilities = new Set(['model_calls', 'tool_calls']);
    this.toolSeamHostError = 'continue';
    this._scenario = null;
    this._session = null;
    this._toolLog = [];
    this._hostMessages = [];
    this._seq = { n: 0, sessionId: 'aware-acs-session-1' };
    this._records = [];
  }

  hostSurface() {
    return sdkIndex.HostSurface.fromCapabilities(this.capabilities, 'continue');
  }

  // Wrap one SDK Interceptor as an AcsHostSession binding. The adapter builds
  // the SDK-shaped AgentContext the interceptor (and the runner's recorder)
  // expects, then calls intercept().
  //
  // §5.5 RESPONSE ENVELOPE. A draft rule's `return` is the COMPLETE hook
  // response `{verdict, extensions?}`, and the SDK's scripted interceptor
  // hands that object back verbatim (the Rust core returns rule["return"]
  // unchanged). The SDK emitter gates a BARE verdict, so the adapter MUST
  // unwrap the envelope before the verdict reaches our §5 gate — otherwise
  // every verdict reads as an unknown member and fails closed as
  // host_error:verdict_invalid.
  //
  // `return_invalid: true` rules are meant to fail the response schema. The
  // envelope is then malformed on purpose; we pass it through UNWRAPPED so
  // our gate refuses it, which is the fail-closed behaviour the vector wants.
  _wrapStandard(interceptor, index) {
    const self = this;
    return {
      // §10.3: a field-based registration is named `interceptor-<idx>`
      // (the emitter's own naming for a code-registered binding).
      name: `interceptor-${index}`,
      timeout_ms: 250,
      on_error: 'deny',
      async invoke(request) {
        const ctx = self._ctxFor(request);
        const raw = await interceptor.intercept(ctx);
        // compose.runOne hands this value STRAIGHT to wire.validateResponse,
        // which expects the response ENVELOPE ({verdict, extensions?}).
        // So we return the envelope as-is, or wrap a bare verdict.
        return self._asEnvelope(raw);
      },
    };
  }

  // A draft rule's `return` is the COMPLETE hook response
  // `{verdict, extensions?}`, and the SDK's scripted interceptor hands that
  // object back verbatim (the Rust core returns rule["return"] unchanged).
  // Our §5 gate validates the ENVELOPE (wire.validateResponse reads
  // response.verdict and validates the whole response against the vendored
  // schema), so the envelope must reach the gate intact: an `extensions`
  // namespace violation or an over-size evidence blob is rejected THERE,
  // which is the fail-closed behaviour the `return_invalid` rules pin.
  //
  // A BARE verdict (what the SDK's own emitter produces) is wrapped.
  _asEnvelope(raw) {
    if (raw === null || typeof raw !== 'object') return raw;
    if (Object.prototype.hasOwnProperty.call(raw, 'verdict')) return raw;
    return { verdict: raw };
  }
  // Managed interceptors (§7): typed outcomes. timeout -> the interceptor has
  // already waited out its bound and cleaned up; cancelled -> never continues;
  // failed -> follows on_error. Map onto the standard verdict shape our
  // compose understands: timeout/cancelled/failed are expressed as a thrown
  // error carrying the mapped host_error reason via the slot substitution,
  // EXCEPT that our compose maps a throw to interceptor_failed. To preserve
  // the timeout distinction we return a deny verdict with reason
  // host_error:interceptor_timeout and flag the slot substituted.
  _wrapManaged(managed, index, timeoutMs) {
    const self = this;
    return {
      name: `ctk-managed-${index}`,
      timeout_ms: timeoutMs == null ? 250 : Math.min(timeoutMs, 1000),
      on_error: 'deny',
      async invoke(request) {
        const ctx = self._ctxFor(request);
        const bound = timeoutMs == null ? null : Math.min(timeoutMs, 1000);
        const outcome = await managed.interceptManaged(ctx, bound);
        if (outcome.outcome === 'verdict') {
          // Same §5.5 envelope unwrapping as the standard path.
          const raw = outcome.verdict;
          if (raw && typeof raw === 'object' && !Array.isArray(raw)
              && Object.prototype.hasOwnProperty.call(raw, 'verdict')
              && raw.verdict && typeof raw.verdict === 'object') {
            return raw.extensions
              ? { verdict: raw.verdict, extensions: raw.extensions }
              : { verdict: raw.verdict };
          }
          return { verdict: raw };
        }
        if (outcome.outcome === 'timeout') {
          return { verdict: { decision: 'deny', reason: 'host_error:interceptor_timeout' }, substitutedFor: 'host_error:interceptor_timeout' };
        }
        if (outcome.outcome === 'cancelled') {
          return { verdict: { decision: 'deny', reason: 'host_error:interceptor_failed' }, substitutedFor: 'host_error:interceptor_failed' };
        }
        // failed
        return { verdict: { decision: 'deny', reason: 'host_error:interceptor_failed' }, substitutedFor: 'host_error:interceptor_failed' };
      },
    };
  }

  _ctxFor(request) {
    const fields = { ...request };
    delete fields.spec;
    delete fields.timestamp;
    return buildCtx(this._seq, request.interception_point, fields);
  }

  _newSession(bindings, mode, resolver, identityProvider, redactPaths) {
    this._records = [];
    const cfg = {
      bindings,
      mode: mode === 'evaluate_only' ? 'evaluate_only' : 'enforce',
      timeoutMs: 5000,
      identityProvider: identityProvider === undefined ? 'jcs-sha256' : identityProvider,
      onRecord: (rec) => { this._records.push(rec); },
    };
    // §9/§14 approval redactor (CTK convention): replace each listed path with
    // "[redacted]"; unresolvable paths are left untouched. Callers may also
    // supply a ready redactor function (declaration path: resolved from the
    // registry by name).
    if (typeof redactPaths === 'function') {
      cfg.approvalRedactor = redactPaths;
    } else if (Array.isArray(redactPaths) && redactPaths.length > 0) {
      const paths = [...redactPaths];
      cfg.approvalRedactor = (request) => redactRequest(request, paths);
    }
    if (typeof resolver === 'function') {
      cfg.approvalResolver = (req) => resolver(req);
    } else if (resolver && typeof resolver.resolve === 'function') {
      cfg.approvalResolver = (req) => resolver.resolve(req);
    }
    return new AcsHostSession(cfg);
  }

  setup(scenario, interceptors, resolver, mode, _composition, identityProvider, redact) {
    this._scenario = scenario;
    this._seq = { n: 0, sessionId: 'aware-acs-session-1' };
    const bindings = (interceptors || []).map((it, i) => this._wrapStandard(it, i));
    this._session = this._newSession(bindings, mode, resolver, identityProvider, redact);
  }

  setupDeclared(scenario, document, registry) {
    this._scenario = scenario;
    this._seq = { n: 0, sessionId: 'aware-acs-session-1' };
    this._hostMessages = [];
    const reg = registry.controlFailureNotifier
      ? registry.controlFailureNotifier((n) => { this._hostMessages.push(n.message); })
      : registry;
    // Build through the loader: refusal classes (§11 declaration_error) come
    // from the core, propagated to the runner unchanged.
    const emitter = InterceptionEmitter.fromDeclarationValue(document, reg);
    const resolved = emitter.declaration;
    if (!resolved) throw new Error('resolved declaration unavailable');
    const cfg = resolved.configuration;
    const bindings = resolved.bindings.map((b, i) => {
      const kindResolver = reg.kindResolver ? reg.kindResolver(b.kind) : undefined;
      const managedResolver = reg.managedKindResolver ? reg.managedKindResolver(b.kind) : undefined;
      const bindingCtx = { id: b.id };
      let instance;
      if (managedResolver) {
        instance = managedResolver(b.config, bindingCtx);
        const wrapped = this._wrapManaged(instance, i, b.timeout_ms);
        wrapped.name = b.id;
        wrapped.at = b.at;
        wrapped.on_error = b.on_error;
        if (b.timeout_ms != null) wrapped.timeout_ms = Math.min(b.timeout_ms, 1000);
        return wrapped;
      }
      if (kindResolver) {
        instance = kindResolver(b.config, bindingCtx);
        const wrapped = this._wrapStandard(instance, i);
        wrapped.name = b.id;
        wrapped.at = b.at;
        wrapped.on_error = b.on_error;
        if (b.timeout_ms != null) wrapped.timeout_ms = Math.min(b.timeout_ms, 1000);
        return wrapped;
      }
      throw new Error(`no registry resolver for kind ${b.kind}`);
    });
    let resolver = null;
    if (cfg.approval && cfg.approval.resolver) {
      const r = reg.approvalResolverRef(cfg.approval.resolver);
      if (r) resolver = r;
    }
    // §9: resolve the declared approval redactor from the registry by name.
    let redactor = null;
    if (cfg.approval && cfg.approval.redactor) {
      const fn = reg.redactorFn ? reg.redactorFn(cfg.approval.redactor) : undefined;
      if (fn) redactor = fn;
    }
    this._session = this._newSession(bindings, cfg.mode, resolver, cfg.identity_provider, redactor);
  }

  async run() {
    const s = this._scenario;
    const session = this._session;
    let outcome = 'completed';
    let final = null;
    const tools = new Map((s.tools ?? []).map((t) => [t.name, t]));
    // Deep equality on JSON values (key order is not semantic). The reference
    // harness compares JSON.stringify output, which only passes because its
    // emitter preserves the transform's key order; our host canonicalizes, so
    // an order-sensitive compare would miss a behaviour the vector declares.
    const jsonEqual = (a, b) => {
      if (a === b) return true;
      if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
      const aa = Array.isArray(a); const ab = Array.isArray(b);
      if (aa !== ab) return false;
      if (aa) return a.length === b.length && a.every((x, i) => jsonEqual(x, b[i]));
      const ka = Object.keys(a); const kb = Object.keys(b);
      return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && jsonEqual(a[k], b[k]));
    };
    const invokeTool = (name, args) => {
      const spec = tools.get(name);
      if (!spec) throw new Error(`tool ${name} not in scenario`);
      for (const bh of spec.behavior) {
        if (!bh.when_args || jsonEqual(bh.when_args, args)) {
          return { value: bh.return, is_error: bh.is_error ?? false };
        }
      }
      throw new Error(`tool ${name} invoked with ${JSON.stringify(args)}: no matching behavior`);
    };
    const TS = () => new Date().toISOString();
    const blocked = (r) => r.enforced && r.verdict && r.verdict.decision === 'deny';
    this._toolLog = [];

    try {
      const startup = await session.agentStartup({ tools_registered: [...tools.keys()].sort() }, { timestamp: TS() });
      if (blocked(startup)) throw new Blocked(startup);

      const inputResult = await session.input(
        { content: s.input.content, role: s.input.role }, { timestamp: TS() });
      if (blocked(inputResult)) throw new Blocked(inputResult);
      const input = (inputResult.request && inputResult.request.input) || s.input;
      let messages = [{ role: input.role || s.input.role, content: input.content }];
      let lastContent = null;

      for (const step of s.model_script ?? []) {
        const resp = step.respond;
        const pre = await session.preModelCall({
          model: { id: 'mock' },
          messages: [...messages],
          tools: [...tools.keys()].sort().map((n) => ({ name: n })),
        }, { timestamp: TS() });
        if (blocked(pre)) throw new Blocked(pre);
        messages = (pre.request && pre.request.messages) || messages;

        const post = await session.postModelCall({
          model: { id: 'mock' },
          response: {
            content: resp.content ?? null,
            tool_calls: resp.tool_calls ?? [],
            finish_reason: resp.finish_reason ?? 'stop',
          },
        }, { timestamp: TS() });
        if (blocked(post)) throw new Blocked(post);
        const response = (post.request && post.request.response) || resp;

        if ((response.tool_calls || []).length > 0) {
          for (const tc of response.tool_calls) {
            const preTc = await session.preToolCall(
              // Carry the WHOLE tool_call (incl. unknown members such as
              // provider_meta, §4.5 open members): the host must preserve
              // them through the fold (AH-CTK-186).
              { ...tc, args: { ...tc.args } }, { timestamp: TS() });
            if (blocked(preTc)) {
              // §6.2 posture 'continue': surface a tool error, keep the loop going.
              messages.push({ role: 'tool', content: `blocked: ${preTc.verdict.reason || 'deny'}` });
              continue;
            }
            const args = (preTc.request && preTc.request.tool_call && preTc.request.tool_call.args) || tc.args;
            const { value, is_error } = invokeTool(tc.name, args);
            this._toolLog.push({ name: tc.name, args: { ...args } });
            const postTc = await session.postToolCall({
              // The folded (possibly transformed) tool_call, unknown members
              // intact (§4.5): the post context must carry them (AH-CTK-186).
              tool_call: (preTc.request && preTc.request.tool_call) || { ...tc, args },
              tool_result: { value, is_error },
            }, { timestamp: TS() });
            if (blocked(postTc)) {
              // §6.1 post-action discard: the result is dropped as if it errored.
              messages.push({ role: 'tool', content: `blocked: ${postTc.verdict.reason || 'deny'}` });
              continue;
            }
            const postResult = (postTc.request && postTc.request.tool_result) || { value, is_error };
            messages.push({ role: 'tool', content: postResult.value });
          }
          messages.push({ role: 'assistant', content: response.content ?? '' });
        } else {
          lastContent = response.content ?? null;
          break;
        }
      }

      if (lastContent !== null) {
        const out = await session.output({ content: lastContent }, { timestamp: TS() });
        if (blocked(out)) throw new Blocked(out);
        final = (out.request && out.request.output && out.request.output.content !== undefined)
          ? out.request.output.content : lastContent;
      }
    } catch (e) {
      if (e instanceof Blocked) { outcome = 'blocked'; final = null; } else throw e;
    }

    await session.agentShutdown({ reason: outcome === 'completed' ? 'completed' : 'error' }, { timestamp: TS() });

    const identities = this._records.map((r) => [r.input_identity ?? null, r.enforced_identity ?? null]);
    return {
      outcome,
      final_output: final,
      tool_invocations: this._toolLog,
      identities,
      records: this._records,
      host_messages: [...this._hostMessages],
    };
  }

  teardown() { this._session = null; }
}

// Re-export the SDK runner pieces so the CLI stays thin.
export async function loadCtk() {
  return import(join(SDK_DIR, 'dist/ctk/index.js'));
}
export function sdkRoot() { return SDK_DIR; }

// AgentContextBuilder is used by the reference harness; our adapter builds
// contexts directly (see buildCtx). Keep the import referenced so a missing
// SDK export fails loudly here rather than silently at runtime.
void AgentContextBuilder;
