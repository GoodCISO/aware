# ADR-107 — ACP recovery label, reachable authority, and earned autonomy

**Status:** Proposed
**Author:** architect
**Reviewers:** coder, reviewer, tester
**Date:** 2026-12-20
**Source implemented:** Cloud Security Alliance, *Securing the Agentic Control Plane: Definition, Goals, Capabilities, and Vision*, CSAI Foundation, released 12/07/2026 — <https://cloudsecurityalliance.org/artifacts/securing-the-agentic-control-plane>
**Note on numbering:** the ADR census (`node scripts/adr-number-census.js --json`, measured 2026-12-20 over all live refs) reports a maximum of **ADR-106**, and `docs/adr/ADR-NUMBER-RESERVATIONS.md` carries **no active reservations**. ADR-107 is therefore the next free number.

---

## Context

The CSA Agentic Control Plane (ACP) definition names six strategic objectives and eight core
functions for the governance plane that secures autonomous agents, and it states two design
principles that govern all of them:

- **Principle 1 — recoverability conditions approval, not permission.** Every operation carries a
  recovery record at policy time, labelled one of `read-only` / `reversible` / `externally
  reversible` / `irreversible`. The label cannot be reassigned by the agent. The runtime verifies
  recovery prerequisites and **narrows, never widens**, when they fail. Permission is established
  independently of approval: prohibition or unknown permission blocks execution, and human
  approval cures neither. For a delegation chain, the ACP computes the chain's **reachable
  authority** — the union of the operations its known participants are authorised to execute,
  never asserted by an agent — and detects dangerous combinations.
- **Principle 2 — AI never has final authority for consequential action.** Deterministic gates and
  human escalation outside the model path make decisions. "Silence is never consent": every approval
  records who approved what, under which policy version, for how long, and what happens on timeout.

AWARE already implements five of the eight ACP functions in substance. The coverage matrix
(`docs/compliance/acp-coverage-matrix.md`) records where each objective and function stands. This
ADR covers the three concepts the matrix proves absent: the recovery label, reachable-authority
computation, and the earned autonomy lifecycle.

### The adjacent finding that outranks this work

AWARE's AICM catalogue was to be checked against AICM v1.1 (247 control objectives). The measured
result is different from the premise, and it is recorded in full in
`docs/compliance/acp-coverage-matrix.md` §4: AWARE carries **184** control ids (not 169), the
universe is **243** for AICM v1 (OSA mirror of CSA AICM v1.0.3) and **247** for AICM v1.1, and the
**59** ids AWARE does not carry are absent **by construction**, not by oversight. No catalogue change
is required. The card's premise of 169 is not reproducible from any revision of
`src/compliance/aicm-v1-catalog.js` in this repository's history; the file has carried 184 ids
since it was introduced.

## Decision

Three modules, each owning one Principle-1 concept, each fail-closed.

### D1 — Recovery label (`src/policies/recovery-label.js`)

A recovery record is a four-valued, policy-time artefact:

| Label | Meaning |
|---|---|
| `read_only` | The operation cannot mutate state. |
| `reversible` | The operation mutates state and AWARE holds an in-band reversal. |
| `externally_reversible` | The operation mutates state and the reversal is held by a party outside the agent's control. |
| `irreversible` | The operation mutates state and cannot be reversed. |

**Rules, each with the failure mode it forecloses:**

1. **The label is assigned at policy time, from the policy and the tool catalogue — never from the
   request.** A request-supplied label is ignored, and the attempt is recorded. *Failure mode
   foreclosed:* an agent that can name its own recovery class can declare a mutation `read_only` and
   pass the gate.
2. **The label cannot be reassigned by the agent.** A request that carries a `recoveryLabel` field
   does not change the label. The reassignment attempt is recorded on the decision at
   `decision.evidence.recovery.reassignmentAttempted`. *Failure mode foreclosed:* the same as (1),
   via a differently-shaped channel.
3. **A missing label narrows; it never widens.** An operation whose recovery class cannot be
   determined is treated as `irreversible` — the most restrictive class — not as "no constraint".
   *Failure mode foreclosed:* defaulting an unknown operation to unconstrained, which is the
   fail-open direction.
4. **The recovery record and the permitted operation set are TWO values, not one.** The
   record is the four-valued label and is **immutable** for the life of the operation: no runtime
   check changes what the operation IS. The permitted operation set is a separate, three-valued
   scope (`none` / `read_only` / `full`) that is **monotone under narrowing**. Conflating them
   is the defect this separation forecloses — a failed prerequisite does not turn a mutation into
   a read-only operation, it withdraws the runtime's standing for that mutation.
5. **Recovery prerequisites narrow the permitted scope, never widen it.** When a prerequisite
   fails, the scope moves **down** (`full` → `none`) and never up. A satisfied prerequisite never
   raises a scope. An `irreversible` operation has no recovery guarantee to lose, so it can never
   be narrowed *into* a permitted scope. *Failure mode foreclosed:* a failed prerequisite that
   clears the gate.
6. **An absent prerequisite list declares no prerequisite; a malformed one fails closed.** A
   policy that never declared a prerequisite has nothing to verify, so its scope stands. A
   prerequisite specification that is present but not an array is an error, not an absence, and
   narrows to `none`.
7. **Approval does not cure prohibition or unknown permission.** A denial carries
   `curedByApproval: false`, and no approval path may convert it to an allow. *Failure mode
   foreclosed:* the "human approved it, so it is allowed" path, which is the exact inversion of
   Principle 1.
8. **Unknown permission blocks execution.** A tool with no policy and no catalogue entry is denied.
   *Failure mode foreclosed:* default-allow for unrecognised tools.

**Where the record rides.** The recovery record travels in the decision's `evidence` member, not
as a new member at the decision root. ACS SPEC section 13 requires the normaliser to **reject**
unknown members at the policy-output root, so a new root member breaks the contract for every
ACS caller — and the ACS adapter (`src/acs/`) is explicitly out of scope for this work. `evidence`
is a member the spec already declares, so the record rides inside it.

**Where the record rides TODAY — and where it does NOT reach.** The record rides on the **AWARE
policy decision**, produced on every evaluation as `decision.evidence.recovery`
(`src/policies/engine.js:withRecovery`). That is where the recovery record's own semantics live:
every rule in §D1 is a rule about the decision.

**The record reaches no durable artefact.** Measured end-to-end through the real
`AcsDecisionEngine` → `buildReceipt` → the one live chain writer:

```
raw PolicyEngine decision: {decision, reason, policyId, riskLevel, requiresApproval,
                             evidence: {recovery: {label, source, effectiveScope, narrowed, ...}}}
   ↓ AcsDecisionEngine.evaluate()
ACS verdict keys: [decision, reason, approval, message]
evidence_present: false     recovery_in_verdict: false
   ↓ buildReceipt()
receipt.verdict keys: [decision, reason, message, approval]
recovery_in_receipt: false
   ↓ the tool_dispatch chain record
carries "recovery"? false    carries a recovery-label value? false
```

Three separate hops drop it, and each must be fixed for it to survive:

1. **`src/acs/normalize.js:normalizeVerdict`** lists `'evidence'` in `POLICY_OUTPUT_MEMBERS` (so it
   is a *permitted* member) but the switch never assigns `verdict.evidence`. There is no
   `verdict.evidence = …` anywhere in the file.
2. **`src/acs/receipt.js:projectVerdict`** copies `verdict.evidence` verbatim — but by then it is
   already `undefined`.
3. **`src/acs/host-hooks/record.js:projectVerdict103`** keeps only the `artefact` and
   `verification_pointers` members of `evidence`, so `evidence.recovery` would be dropped there
   even if the normaliser carried it.

**And even if all three were fixed, the record would still not reach a trail, because there is no
durable writer on the path.** `wireEvidenceTrail` (`src/acs/index.js`) has zero non-test callers;
`onReceipt` is never configured anywhere in the non-test tree; and the only production
`AcsDecisionEngine` (`src/api/routes/acs.js`) is constructed with no `onReceipt` and no
`decisionLogger`, so its receipt never reaches the hash chain at runtime. The one live chain writer
on the ACS path is `src/policies/tool-observation-proxy.js:_buildDispatchRecord`, and it writes only
the caller's `{decision, reason}`.

**Therefore the record's durable home must be a path with a live caller**, not the ACS verdict.
Carrying `evidence.recovery` on the verdict would also require a schema decision: the pinned ACS
receipt schema (`docs/acs/schemas/interception-record.schema.json`,
`$defs.Evidence.additionalProperties: false`) **rejects** it — measured,
`{"path":"$.verdict.evidence.recovery","message":"is not an allowed property"}` — and that schema
is a byte-identical vendored copy of upstream MIT material (`docs/acs/VENDORED.md` §"Modified
files: None"), so changing it is a licence-notice-level change, not a local edit.

**The consequence, stated plainly:** the decision and its recoverability are **not** reconstructable
together from any durable artefact today. The recovery label is computed, attached to the decision,
and enforced by the gate — but an auditor reading a durable artefact cannot see it. The matrix row
for this (function 5) is therefore `partial`, not `evidenced`.

**Making it durable is follow-up work**, and it is a different shape of change from carrying the
member on the verdict: it must wire a writer that has a live caller, and it must decide what the
durable artefact's schema permits.

The module is a **pure function library** with no I/O, per `CONTRIBUTING.md §"Pure functions where possible" (lines 140-142)`. The policy
engine calls it; it never calls the engine.

### D2 — Reachable authority (`src/election/reachable-authority.js`)

The reachable authority of a delegation chain is the union of the operations its **known
participants** are authorised to execute.

1. **The union is computed from the participants' own authorisation records**, supplied by the
   caller as a resolver function. An agent-supplied `reachableAuthority` assertion is **ignored
   entirely** — it is not merged, not preferred, not compared. The computed union is the answer.
   *Failure mode foreclosed:* an agent asserts the authority it would like to have.
2. **A participant with no authorisation record contributes nothing** and is reported in
   `unknownParticipants`. An unknown participant is not treated as "holds everything" (widening) nor
   as "holds nothing" (silent narrowing of the chain's own risk surface) — it is reported so the
   chain's authority is visibly incomplete.
3. **Delegation cannot exceed the delegator.** A chain participant's authority is bounded by the
   delegator's authority: `effective = participant ∩ delegator`. A participant authorised for
   `write:*` under a delegator authorised only for `read:*` yields `read:*`. *Failure mode
   foreclosed:* rights that are not held being passed down.
   The bound is applied to a **fixpoint**, not once per edge: a chain's authority must not depend
   on the order the caller happens to list its delegation edges in. A single pass lets the edge
   `b → c` apply b's *raw* authority before the edge `a → b` has bounded b, so a right the root
   delegator never granted survives a hop. See F9.
4. **Dangerous combinations are detected and blocked.** A combination is dangerous when the union
   contains both a read-class and a mutation-class capability across different trust domains, or
   when it contains a credential-class capability together with any network-egress capability. The
   detection returns the offending pairs, so the block reason names them.
5. **The result is a decision, not a summary.** `computeReachableAuthority()` returns
   `{ authority, dangerousCombinations, allowed }`. The consumer blocks when `allowed` is false.

### D3 — Earned autonomy lifecycle (`src/compliance/autonomy-levels.js`)

The ACP Part 6 model binds an agent's granted autonomy to an **earned** level over `L0`–`L5`, with
promotion and demotion.

| Level | Name | Earned when |
|---|---|---|
| `L0` | Observe | Registered, but no verified behaviour history. |
| `L1` | Advise | ≥1 successful audited operation and no open denials. |
| `L2` | Act (bounded) | ≥3 successful audited operations, no open denials, and a passing recovery-prerequisite check. |
| `L3` | Act (wide) | ≥10 successful audited operations across ≥2 domains, no open denials, no unresolved escalation, and a passing recovery-prerequisite check. |
| `L4` | Act (cross-domain) | `L3` held for a sustained window, ≥2 independent audit-chain verifications, and an explicit owner grant. |
| `L5` | Act (unsupervised) | `L4` held for a sustained window plus a recorded owner attestation for the specific authority. |

**Promotion** requires every listed condition simultaneously — a level is a conjunction, never a
score. **Demotion** is immediate and non-graceful: any open denial, any failed audit-chain
verification, any revoked identity, or any failed recovery-prerequisite check demotes the agent to
`L0`. Demotion to `L0` is deliberate: an agent that has just failed a control must not keep a
level earned from before that failure.

Every input signal names its source module in the returned object, so an auditor can trace each
level decision to the artefact that produced it.

## Constraints

| # | Constraint | Enforced by |
|---|---|---|
| C1 | A request can never set or change the recovery label. | `recovery-label.js` `resolveRecoveryLabel()` |
| C2 | An unknown recovery class resolves to `irreversible`. | `recovery-label.js` |
| C3 | A failed prerequisite narrows the permitted scope only downward. | `recovery-label.js` `narrowRecoveryLabel()` |
| C3a | The recovery record is immutable; only the scope narrows. | `recovery-label.js` `narrowRecoveryLabel()` |
| C4 | No denial is converted to an allow by an approval. | `recovery-label.js` `applyApproval()` |
| C5 | An agent-asserted reachable authority is never read. | `reachable-authority.js` `computeReachableAuthority()` |
| C6 | A participant's authority is bounded by its delegator's. | `reachable-authority.js` |
| C7 | A dangerous combination blocks the chain. | `reachable-authority.js` |
| C8 | An autonomy level is a conjunction of conditions, never a threshold score. | `autonomy-levels.js` `evaluateAutonomyLevel()`; `evaluatePromotion()` |
| C9 | A failure demotes to `L0`. | `autonomy-levels.js` `evaluateDemotion()` |

## Failure modes

| # | Failure | Detection | Recovery |
|---|---|---|---|
| F1 | An agent asserts a recovery label on its request. | `evidence.recovery.reassignmentAttempted` is `true` on the **policy decision** (`decision.evidence.recovery.reassignmentAttempted`). **Not durable today:** the decision member is not carried into the ACS verdict or any chain record — see §D1. | The assertion is ignored; the policy-time label stands. |
| F2 | An agent asserts its reachable authority. | The assertion is not read at all; the computed union is returned. | None needed — the input is inert. |
| F3 | A recovery prerequisite fails at runtime. | `evidence.recovery.narrowed: true` on the **policy decision** (`decision.evidence.recovery.narrowed`). **Not durable today:** as with F1, the member is not carried into the ACS verdict or any chain record — see §D1. | The permitted scope moves down the ladder; `permitsExecution()` denies the mutation. |
| F4 | A tool has no policy and no catalogue entry. | Decision is `DENY`, with the reason naming the tool and the default-deny risk level (`No policy found for <tool> (default deny for <risk> risk)`). | The operator writes a policy; nothing auto-allows. |
| F5 | An approval arrives for a prohibited operation. | Decision carries `curedByApproval: false` and remains `DENY`. | The operator changes the policy, not the decision. |
| F6 | A delegation chain contains an unknown participant. | `unknownParticipants` is non-empty. | The chain is treated as incomplete; the caller decides whether that blocks. |
| F7 | An agent's behaviour regresses. | Demotion conditions in `autonomy-levels.js` evaluate false. | The agent is demoted to `L0` immediately. |
| F8 | The policy engine throws while resolving a recovery label. | — | The engine returns `DENY` with `reason: 'recovery_resolution_failed'`. It never returns `ALLOW` from a catch block. |
| F9 | A multi-hop delegation chain lists its edges out of order. | The chain's authority differs between two orderings of the same chain. | The bound is applied to a fixpoint, so every ordering yields the same authority. Caught by the review of `t_213edd5b` and fixed in this branch; `test/unit/election/reachable-authority.test.js` carries the regression test and it fails against the pre-fix code. |

## Consequences

- **Positive.** Three CSA Principle-1 concepts become testable in AWARE's own evidence model, and
  the ACP coverage matrix can move three rows from `absent` to `partial` on the strength of a named
  test rather than a narrative. None of the three moves to `evidenced`: each is implemented and
  each is unwired (§D1, §D2, §D3), and the matrix says so.
- **Negative.** The recovery label adds a dimension to the policy decision. Existing callers of
  `PolicyEngine.evaluate()` are unaffected: the label is an **additional** field on the decision
  object, and no existing field changes shape or meaning.
- **Neutral.** The autonomy lifecycle is specified and mapped, with its implementation deferred
  behind its own card (§"Deferred work"). It ships as a pure function library with no wiring into
  the enforcement path.
- **Constrained.** The decision's root member set is unchanged. The recovery record rides in
  `evidence`, because ACS SPEC section 13 requires the normaliser to reject unknown root members
  and `src/acs/` is out of scope. `test/unit/policies/engine-recovery-label.test.js` carries a
  test that asserts the decision root carries no member the normaliser would reject.
- **Constrained (new, from the C2 review).** The recovery record rides on the **decision** and
  reaches **no durable artefact** (§D1). It is computed, attached and enforced, but an auditor
  reading a durable artefact cannot see it. The matrix's function-5 row is `partial` for that
  reason, and §"Deferred work" carries the wiring that would change it.

## Deferred work

**All three Principle-1 concepts in this ADR ship as specified, tested, pure-function modules with
no runtime caller that consults them.** Each has its own deferral reason, and each is follow-up
work rather than a defect in what exists.

1. **The recovery record does not reach a durable artefact** (§D1). The record is computed and
   attached to the decision on every evaluation, but it is carried into neither the ACS verdict nor
   any chain record, and the ACS path has no durable writer wired at all. The deferral reason: the
   fix is not a member addition — it is a **wiring** decision plus a **schema** decision (the pinned
   ACS receipt schema rejects `evidence.recovery`, and it is a byte-identical vendored upstream
   copy). Wiring a durable writer that has a live caller is filed as a follow-up card.

2. **The reachable-authority computation has no runtime caller** (§D2). `computeReachableAuthority`
   is constructed nowhere outside its unit test, so the delegation-chain property the ACP names is
   computed and never consulted at a delegation point. The deferral reason: the consumer is the
   coordinator's delegation path, and consulting a computed authority there changes what a
   delegation is allowed to do. Wiring is filed as a follow-up card.

3. **The earned autonomy lifecycle ships with no enforcement wiring** (§D3). The deferral reason:
   binding a demotion to the live enforcement path changes the blast radius of every agent's
   decisions, and the ACP Part 6 document — which defines the earn/promote/demote rules in full — is
   not publicly readable without a login. The mapping in D3 is therefore stated against signals
   AWARE already emits, and it is explicitly a proposal pending Part 6. Enforcement wiring is filed
   as a follow-up card by the same mechanism that files it.

## Out of scope

- No claim that AWARE conforms to, covers, or is audited against the ACP, or against any CSA
  programme.
  The ACP is a definition, not a certification scheme.
- No change to the ACS adapter (`src/acs/`), the Agent Hooks 0.8 CTK, or the FCA advisory guard.
- No new AICM control ids: the AICM gap-check found none missing (§Context).
- No ADR renumbering.
- **No modification of a vendored ACS/Agent Hooks schema.** The pinned receipt schema rejects
  `evidence.recovery` (§D1); changing a byte-identical vendored upstream copy is a
  licence-notice-level change and belongs to the follow-up wiring card, not to this one.

## References

- CSA, *Securing the Agentic Control Plane*, released 12/07/2026 —
  <https://cloudsecurityalliance.org/artifacts/securing-the-agentic-control-plane>
- Research record: `docs/research/csa-agentic-control-plane-2026-12-20.md`
- Coverage matrix: `docs/compliance/acp-coverage-matrix.md`
- CSA AI Controls Matrix v1.1, released 06/22/2026 (247 control objectives, 18 domains) —
  <https://cloudsecurityalliance.org/artifacts/ai-controls-matrix-v1-1>
