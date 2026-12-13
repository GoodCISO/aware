/**
 * engine.ts — Constraint evaluation engine
 *
 * Main entry point for evaluating actions against all registered constraints.
 * T0 violations are hard blocks. T1-T4 are configurable.
 *
 * ============================================================================
 * STATUS: UNWIRED, UNSHIPPED DESIGN PROTOTYPE — SEE ADR-099
 * ============================================================================
 *
 * This file is NOT AWARE's authorisation path. Measured 2026-12-08 at
 * dfe6c6d4 (ADR-099 §2):
 *
 *   - NOT WIRED:   0 of 202 files under src/ import backend/src/constraints.
 *                  The only ConstraintEngine instantiations are in this
 *                  tree's own test file.
 *   - NOT SHIPPED: backend/ is absent from package.json's `files` whitelist;
 *                  no Dockerfile runtime stage copies it. This tree's
 *                  package `main` (dist/index.js) does not even exist.
 *   - NOT GATED:   no CI workflow; the root `npm test` does not run this
 *                  tree's suite.
 *
 * AWARE's SHIPPED authorisation path is `src/policies/engine.js`
 * (DEFAULT_DECISION = DENY, src/policies/engine.js:22) with `src/acs/`
 * (fail-closed by construction), and every decision there is written to the
 * hash-chained decision log.
 *
 * ---------------------------------------------------------------------------
 * TWO DEFECTS, DECLARED NOT FIXED (ADR-099 §3)
 * ---------------------------------------------------------------------------
 *
 * 1. THE DEFAULT IS PERMISSIVE. `blockOnTierViolation` defaults to false
 *    (below). On a T1-T4 violation the engine warns and returns
 *    `{ allowed: true }` with NO `violated` field, so the violation is
 *    dropped from the result entirely.
 *
 * 2. THE TIER LOOP WRITES NO DECISION RECORD. The T1-T4 loop below appends
 *    to NO chain, in EITHER mode — not on the warn path and not on the
 *    block path. Only t0/index.ts appends. Measured over 5 runs per arm:
 *    zero chain entries carry the tier violation, with the flag true or
 *    false.
 *
 * These are INDEPENDENT. Flipping the default does NOT fix defect 2: the
 * chain still cannot distinguish a tier violation from a clean pass.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS IS ACCEPTED HERE
 * ---------------------------------------------------------------------------
 *
 * Because the ramp is UNREACHABLE: there are no T1-T4 constraint
 * implementations anywhere in the tree, no production caller of
 * registerConstraint(), and no gate that would notice a change. The
 * assumption "the tier ramp is absent" is EXECUTABLE, not a comment: a
 * tripwire in the SHIPPED root test suite fails the build the day any of
 * the facts above stops being true. See backend/src/constraints/README.md
 * §4 for the assertions and §5 for the re-introduction checklist.
 *
 * `blockOnTierViolation` is therefore kept as this prototype's own switch.
 * It is NOT a supported deployment configuration, and ADR-099's tripwire
 * T4 fails if anything ever assigns it `true`.
 *
 * DEAD API SURFACE, also recorded by ADR-099 (tombstoned, not removed — see
 * backend/src/constraints/README.md §6): `EngineConfig.auditChainId` below
 * is DECLARED AND READ NOWHERE; and `getAuditLog()` returns an array that is
 * NEVER APPENDED TO, so it is always empty.
 */

import type {
  AgentAction,
  AuditEntry,
  Constraint,
  ConstraintResult,
  Tier,
} from './types.js';
import { T0ConstraintRegistry } from './t0/index.js';

export interface EngineConfig {
  // If true, T1-T3 violations block instead of just alerting.
  //
  // ADR-099: this is the PROTOTYPE's own switch, NOT a supported deployment
  // configuration. The default below is false and no `true` assignment exists
  // anywhere in the tree; the shipped root suite's tripwire T4 fails the build
  // if one ever appears. Do not enable it without amending ADR-099.
  blockOnTierViolation?: boolean;
  // Chain ID for the audit log.
  //
  // ADR-099: DEAD — DECLARED AND READ NOWHERE. The engine's tier loop writes
  // to no chain at all, and t0/audit.ts builds its own chain id internally.
  // Tombstoned rather than removed (see backend/src/constraints/README.md §6).
  auditChainId?: string;
}

export class ConstraintEngine {
  private readonly t0: T0ConstraintRegistry;
  private readonly constraintsByTier = new Map<Tier, Constraint[]>();
  private readonly auditLog: AuditEntry[] = [];
  private readonly blockOnTierViolation: boolean;

  constructor(config?: EngineConfig) {
    this.blockOnTierViolation = config?.blockOnTierViolation ?? false;
    this.t0 = new T0ConstraintRegistry({
      approvedChannels: [],
    });

    this.constraintsByTier.set('T0', this.t0.getConstraints());
    // T1-T4 registered via registerConstraint()
  }

  // ── T0 access ────────────────────────────────────────────────────────────────

  get t0Registry(): T0ConstraintRegistry {
    return this.t0;
  }

  // ── Constraint registration ─────────────────────────────────────────────────

  registerConstraint(tier: Tier, constraint: Constraint): void {
    const existing = this.constraintsByTier.get(tier) ?? [];
    existing.push(constraint);
    this.constraintsByTier.set(tier, existing);
  }

  getConstraintsForTier(tier: Tier): Constraint[] {
    return [...(this.constraintsByTier.get(tier) ?? [])];
  }

  // ── Core evaluation ─────────────────────────────────────────────────────────

  /**
   * Evaluate an action against all registered constraints.
   * T0 violations are always hard blocks.
   * T1-T4 violations depend on blockOnTierViolation config.
   *
   * ADR-099: THE T1-T4 LOOP BELOW IS A DEFECT, DECLARED NOT FIXED. Read this
   * before changing anything in it.
   *
   *   1. The warn path returns `{ allowed: true }` with NO `violated` field,
   *      so a tier violation is dropped from the result entirely.
   *   2. NEITHER PATH WRITES A DECISION RECORD. This loop appends to no
   *      chain — not on the warn path, not on the block path. Only
   *      t0/index.ts appends. Measured over 5 runs per arm: zero chain
   *      entries carry the tier violation, flag true or false.
   *
   * The two are INDEPENDENT: flipping the default does not fix (2), and
   * adding a chain write does not fix (1). Both are needed to make a tier
   * violation visible in a chain.
   *
   * They are accepted here only because the loop is UNREACHABLE: no T1-T4
   * constraint implementations exist, no production caller of
   * registerConstraint() exists, and the shipped root suite's tripwire fails
   * the build the moment any of that stops being true. See
   * backend/src/constraints/README.md §4 and §5.
   */
  async evaluate(action: AgentAction): Promise<ConstraintResult> {
    // Always evaluate T0 first (hard blocks)
    const t0Result = await this.t0.evaluate(action);
    if (!t0Result.allowed) {
      return t0Result;
    }

    // Evaluate T1-T4 in order
    // ADR-099: this loop writes NO decision record — see the method header.
    const tiers: Tier[] = ['T1', 'T2', 'T3', 'T4'];
    for (const tier of tiers) {
      const constraints = this.constraintsByTier.get(tier) ?? [];
      for (const constraint of constraints) {
        const result = await constraint.evaluate(action);
        if (!result.allowed) {
          if (this.blockOnTierViolation) {
            return result;
          }
          // Just alert/log — don't block
          // ADR-099: and the violation is LOST — it reaches neither the
          // returned result nor any audit chain.
          console.warn(`[aware] ${tier} violation: ${constraint.name} — ${result.violated?.message}`);
        }
      }
    }

    return { allowed: true };
  }

  /**
   * Evaluate only T0 (for pre-flight checks without running all tiers).
   */
  async evaluateT0(action: AgentAction): Promise<ConstraintResult> {
    return this.t0.evaluate(action);
  }

  // ── Audit log ───────────────────────────────────────────────────────────────

  /**
   * ADR-099: DEAD ACCESSOR — the returned array is NEVER APPENDED TO, so this
   * is always empty. The T0 chain lives in `t0.audit`; read it with
   * `getAuditTailHash()` / `verifyAuditChain()` below. Tombstoned rather than
   * removed (see backend/src/constraints/README.md §6).
   */
  getAuditLog(): AuditEntry[] {
    return [...this.auditLog];
  }

  getAuditTailHash(): string {
    return this.t0.audit.getTailHash();
  }

  verifyAuditChain(): { valid: boolean; brokenEntries: string[] } {
    return this.t0.audit.verifyChain();
  }
}
