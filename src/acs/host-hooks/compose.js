// src/acs/host-hooks/compose.js
// Composition and failure posture (AGENT-HOOKS-0.8 §7, §6.3).
//
// §7.1 — composition is HOST CONFIGURATION. The brief fixes our profile:
// two interceptors (the AWARE engine, then the ACS manifest) under
// `sequential/first_deny`, `on_approval: "stop"`.
//
// §7.3 — severity aggregation, total order fixed by the spec:
//     deny > deny+approval > transform > allow
//   The combined verdict takes the winner's decision/reason/message;
//   warnings are the union over every returned verdict; result_labels are
//   the first-seen union over permit verdicts (dropped when the emission
//   does not proceed, §5.4). decided_by is null when every verdict allows.
//
// §7.4 — sequential fold-through: a transform in enforce mode is APPLIED
//   before the next interceptor runs, so each observes the transformed
//   context. first_deny short-circuits on the first deny; with
//   on_approval: stop the fold stops at a liftable deny too, and the
//   approval seam (§7.6) is consulted there.
//
// §6.3 — an interceptor that raises / times out / returns an invalid
//   verdict is substituted in ITS SLOT by the corresponding host_error
//   deny (on_error: deny, the default). on_error: continue substitutes an
//   allow with host_warning:control_failed instead (§6.3.1) — our declared
//   posture is `deny`, so that path exists only for a binding that declares
//   it.
//
// ⇒⇒⇒ TIMEOUT. The brief fixes 5000 ms. A bounded timeout is mandatory:
// a numeric timeout that the runtime cannot bound is refused at load
// (§7.7.6 step 8). We can bound execution (Promise.race), so a numeric
// timeout is accepted; `null` (unbounded) is accepted too but then
// continue-on-timeout is moot (§6.3.1).

'use strict';

const { hostDeny, hostWarnAllow, translateEngineReason, mayInterceptorEmit } = require('./reasons');
const { validateResponse } = require('./wire');

/** §7.1 — our declared composition. */
const COMPOSITION = Object.freeze({
  profile: 'sequential/first_deny',
  on_approval: 'stop',
});

/** Default per-binding timeout (brief). */
const DEFAULT_TIMEOUT_MS = 5000;

/** Severity ranks (§7.3): deny > deny+approval > transform > allow. */
function severityOf(verdict) {
  if (!verdict || typeof verdict !== 'object') return -1;
  if (verdict.decision === 'deny') return verdict.approval ? 3 : 4;
  if (verdict.decision === 'transform') return 2;
  if (verdict.decision === 'allow') return 1;
  return -1;
}

function isPermit(decision) {
  return decision === 'allow' || decision === 'transform';
}

/**
 * Run ONE interceptor with the §6.3 failure mapping.
 *
 * @param {Object} binding - {name, on_error?, timeout_ms?, invoke(request)->response|Promise}
 * @param {Object} request - the (possibly folded) HooksRequest
 * @param {string} point
 * @returns {Promise<{verdict:Object, substitutedFor:(string|null), failed:boolean}>}
 */
async function runOne(binding, request, point) {
  const onError = binding.on_error === 'continue' ? 'continue' : 'deny';
  const timeoutMs = binding.timeout_ms === undefined ? DEFAULT_TIMEOUT_MS : binding.timeout_ms;

  const substitute = (hostReason) => {
    if (onError === 'continue') {
      return {
        verdict: hostWarnAllow(binding.name || `interceptor-${binding.index}`, hostReason),
        substitutedFor: hostReason,
        failed: true,
      };
    }
    return {
      verdict: hostDeny(hostReason, `interceptor "${binding.name || binding.index}" failed: ${hostReason}`),
      substitutedFor: null,
      failed: true,
    };
  };

  let raw;
  try {
    const invokeP = Promise.resolve().then(() => binding.invoke(request));
    if (timeoutMs === null || timeoutMs === undefined) {
      raw = await invokeP;
    } else {
      raw = await Promise.race([
        invokeP,
        new Promise((_, reject) => {
          const t = setTimeout(() => reject(new Error('interceptor_timeout')), timeoutMs);
          if (typeof t.unref === 'function') t.unref();
        }),
      ]);
    }
  } catch (err) {
    if (err && err.message === 'interceptor_timeout') {
      return substitute('host_error:interceptor_timeout');
    }
    return substitute('host_error:interceptor_failed');
  }

  const checked = validateResponse(point, raw);
  if (!checked.ok) {
    return substitute('host_error:verdict_invalid');
  }
  return { verdict: checked.verdict, substitutedFor: null, failed: false };
}

/**
 * Aggregate a set of returned verdicts (§7.3).
 *
 * @param {Array<{verdict:Object, index:number, name?:string, substitutedFor?:string}>} slots
 * @returns {{verdict:Object, decidedBy:(number|null)}}
 */
function aggregate(slots, approvalConsultedIndex) {
  let winner = null;
  let winnerSev = -1;
  let winnerIndex = null;
  const warnings = [];
  const seenWarnings = new Set();
  const labels = [];
  const seenLabels = new Set();

  for (const slot of slots) {
    const v = slot.verdict;
    const sev = severityOf(v);
    if (sev > winnerSev) {
      winnerSev = sev;
      winner = v;
      winnerIndex = slot.index;
    }
    if (Array.isArray(v.warnings)) {
      for (const w of v.warnings) {
        const key = `${w.reason || ''}\u0000${w.message || ''}`;
        if (!seenWarnings.has(key)) {
          seenWarnings.add(key);
          warnings.push({ ...(w.reason !== undefined ? { reason: w.reason } : {}),
                          ...(w.message !== undefined ? { message: w.message } : {}) });
        }
      }
    }
  }
  // result_labels: first-seen union over PERMIT verdicts; dropped entirely
  // when the emission does not proceed (§5.4). A substituted allow carries
  // none.
  for (const slot of slots) {
    const v = slot.verdict;
    if (!slot.substitutedFor && isPermit(v.decision) && Array.isArray(v.result_labels)) {
      for (const l of v.result_labels) {
        if (!seenLabels.has(l)) { seenLabels.add(l); labels.push(l); }
      }
    }
  }

  const everyAllow = slots.every((s) => s.verdict.decision === 'allow');
  let verdict;
  if (!winner) {
    verdict = hostDeny('host_error:no_interceptor', 'no interceptor returned a verdict');
  } else {
    verdict = { ...winner };
    if (warnings.length > 0) verdict.warnings = warnings;
    if (winner.decision !== 'deny' && labels.length > 0) verdict.result_labels = labels;
    else delete verdict.result_labels;
  }
  // §10.3 — decided_by: the winning interceptor's index. null is RESERVED
  // for pure-allow combinations, §5.1.2.4 transform-application failures,
  // and profile-synthesized verdicts. An approval resolution (§7.6) that
  // substitutes for a consulted liftable deny KEEPS that interceptor's
  // index even though the combined verdict is an allow — hence the
  // approvalConsulted input: when the seam was consulted, the consulted
  // slot decides, allow or not. A §6.3.1 substituted allow follows the
  // pure-allow rule (never the failing index).
  let decidedBy;
  if (approvalConsultedIndex !== undefined && approvalConsultedIndex !== null) {
    decidedBy = approvalConsultedIndex;
  } else {
    decidedBy = everyAllow ? null : winnerIndex;
  }
  return {
    verdict,
    decidedBy,
  };
}

/**
 * Compose the registered interceptors under `sequential/first_deny`.
 *
 * Applies each transform to the working request before the next interceptor
 * runs (enforce mode), short-circuits on the first deny, and with
 * on_approval: "stop" stops at a liftable deny so the approval seam can be
 * consulted (§7.6). In evaluate_only mode transforms are validated but NOT
 * applied, so later interceptors observe the untransformed context (§7.4).
 *
 * @param {Object} input
 * @param {Array} input.bindings - [{name, on_error?, timeout_ms?, invoke}]
 * @param {Object} input.request - the validated HooksRequest
 * @param {string} input.point
 * @param {string} input.mode - enforce | evaluate_only
 * @param {Function} input.applyTransform - (request, point, transform) -> {ok, request?, verdict?}
 * @param {Function} [input.approve] - approval seam (§7.6); returns a resolution verdict or null
 * @returns {Promise<Object>} the composition result
 */
async function composeSequentialFirstDeny(input) {
  const { bindings, point, mode, applyTransform } = input;
  const approve = input.approve || null;
  let working = input.request;
  const slots = [];
  let foldTruncated = false;
  let resolvedBy; // 'approval' | 'rejection' | undefined
  let approvalConsultedIndex; // index of the liftable deny the seam was consulted for (§10.3)

  const nameOf = (b, i) => b.name || `interceptor-${i}`;

  if (!bindings || bindings.length === 0) {
    const v = hostDeny('host_error:no_interceptor', 'no interceptors are registered for this emission (§7)');
    return {
      verdict: v, decidedBy: null, slots: [], working, foldTruncated: false,
      resolvedBy: undefined, approvalConsulted: false,
    };
  }

  for (let i = 0; i < bindings.length; i += 1) {
    const binding = { ...bindings[i], index: i };
    const ran = await runOne(binding, working, point);
    // §6.3: a substituted slot already carries a host_error:* reason and is
    // host-synthesized; an interceptor's own verdict is translated at the
    // §11 boundary. The slot records which case it is.
    const hostSynthesized = Boolean(ran.substitutedFor) || ran.failed === true;
    const verdict = translateVerdictReason(ran.verdict, hostSynthesized);
    slots.push({
      verdict, index: i, name: nameOf(bindings[i], i), substitutedFor: ran.substitutedFor,
    });

    // Transform handling (§7.4): apply before the next interceptor runs.
    if (verdict.decision === 'transform' && verdict.transform) {
      if (mode === 'enforce') {
        const applied = applyTransform(working, point, verdict.transform);
        if (!applied.ok) {
          // A transform that cannot be applied becomes a deny in this slot
          // (§7.4) — and transform_invalid is NEVER substitutable (§6.3.1).
          slots[slots.length - 1] = {
            verdict: applied.verdict, index: i, name: nameOf(bindings[i], i), substitutedFor: null,
          };
          foldTruncated = i < bindings.length - 1;
          break;
        }
        working = applied.request;
      }
      // evaluate_only: validated (by validateResponse) but NOT applied.
    }

    if (verdict.decision === 'deny') {
      const liftable = Boolean(verdict.approval);
      if (liftable && approve && mode === 'enforce') {
        // on_approval: stop — consult the seam here (§7.6).
        approvalConsultedIndex = i;
        const resolution = await approve(working, verdict, i);
        if (resolution && resolution.permits) {
          resolvedBy = 'approval';
          // The permit resolution substitutes for the deny: it becomes the
          // combined verdict and proceeds with the folded context (§7.6).
          slots[slots.length - 1] = {
            verdict: resolution.verdict, index: i, name: nameOf(bindings[i], i),
            substitutedFor: null,
          };
          foldTruncated = i < bindings.length - 1;
          break;
        }
        resolvedBy = 'rejection';
        // §7.6: a rejected/unresolved/failed consultation leaves a deny
        // standing — and the RESOLUTION's deny is that deny. When the seam
        // produced a host deny (echo mismatch, unresolved, resolver failure,
        // invalid verdict) it stands; when the resolver rejected with its
        // OWN deny (e.g. reason `ctk:rejected`), that deny stands too and
        // replaces the liftable deny in the slot. Restricting substitution
        // to host_error:* reasons kept the liftable deny's reason, which
        // misreports WHICH deny decided (AH-CTK-031: recorded
        // `ctk:requires_approval`, want `ctk:rejected`).
        if (resolution && resolution.verdict
            && typeof resolution.verdict === 'object') {
          slots[slots.length - 1] = {
            verdict: resolution.verdict, index: i, name: nameOf(bindings[i], i),
            substitutedFor: null,
          };
        }
      }
      // Plain deny (or an unlifted liftable deny): stands, fold stops.
      foldTruncated = i < bindings.length - 1;
      break;
    }
  }

  const agg = aggregate(slots, approvalConsultedIndex);
  return {
    verdict: agg.verdict,
    decidedBy: agg.decidedBy,
    slots,
    working,
    foldTruncated,
    resolvedBy,
    approvalConsulted: resolvedBy !== undefined,
  };
}

/**
 * §6.3 substituted-slot marker.
 *
 * A verdict already in a slot is either (a) an interceptor's own verdict,
 * whose reason is in the interceptor's vocabulary and must be translated,
 * or (b) a HOST-SYNTHESIZED substitution (§6.3 / §9), whose host_error:*
 * reason must be preserved verbatim. The boundary is tracked by the slot,
 * never inferred from the reason string — inferring it would rewrite a
 * correct `host_error:interceptor_failed` into `host_error:verdict_invalid`.
 *
 * @param {Object} verdict
 * @param {boolean} hostSynthesized
 * @returns {Object}
 */
function translateVerdictReason(verdict, hostSynthesized) {
  if (!verdict || typeof verdict !== 'object') return verdict;
  if (hostSynthesized) return verdict;
  if (typeof verdict.reason !== 'string') return verdict;
  const translated = translateEngineReason(verdict.reason);
  if (translated === verdict.reason) return verdict;
  return { ...verdict, reason: translated };
}

module.exports = {
  COMPOSITION,
  DEFAULT_TIMEOUT_MS,
  severityOf,
  isPermit,
  runOne,
  aggregate,
  composeSequentialFirstDeny,
  translateVerdictReason,
  mayInterceptorEmit,
};
