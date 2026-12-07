// SPDX-License-Identifier: Apache-2.0
// src/compliance/non-binding-guard.js
//
// The CLASS-LEVEL guard for a non-binding regulatory source.
//
// WHY THIS EXISTS
// ---------------
// A framework whose upstream source is supervisory GUIDANCE (a PRA / FCA /
// Bank of England "effective practices" paper; the FCA's "good practice and
// areas for improvement" examples) may never be rendered, catalogued or
// described as if it were a REQUIREMENT on the firm.
//
// The gap this module closes was measured on the UK cyber-risk catalogue
// (card t_b52e6306): the catalogue's own test file asserted the non-binding
// property in exactly three places — the catalogue file header, the
// framework entry's `scopeNote`, and the coverage document. It asserted
// NOTHING about the 12 per-control `name` / `description` strings, which are
// the fields a control-to-evidence view renders on its own. Injecting
// "REQUIRED regulatory compliance obligation: ..." into one control's
// `description` left the whole suite 23/23 GREEN.
//
// The `scopeNote` is one string on one object. A consumer that renders a
// SINGLE control may never surface it. So the non-binding property has to
// hold on the control's OWN fields, where the reader actually sees it.
//
// WHY A MODULE AND NOT A TEST-ONLY REGEX
// -------------------------------------
// The pattern lives in ONE place so that (a) every framework inherits it,
// (b) the FCA AI-agents guard (src/compliance/advisory-gate.js, card
// t_4989fe9d) and this guard cannot drift apart, and (c) a future
// non-binding catalogue is guarded by DECLARATION rather than by remembering
// to add a test.
//
// HOW A FRAMEWORK IS IN SCOPE
// ---------------------------
// By DECLARATION, never by framework id. A framework is in scope when its
// `binding` field is 'advisory'. That is the same marker ADR-089 §D4 /
// R-D1.2 uses for the FCA AI-agents framework, so a catalogue that lands
// later inherits this guard by setting one field — there is no second place
// to forget to update.
//
// FAIL CLOSED
// -----------
// A breach throws. It is not a warning: a warning is exactly the silent
// failure mode a false compliance claim represents.

'use strict';

/**
 * Binding-requirement language.
 *
 * The pattern is the card's (t_b52e6306), verbatim:
 *
 *   /\b(required|must|mandatory|shall|obligat\w*|non-?compliant|breach(?:es)?)\b/i
 *
 * plus `binding`, which ADR-089 R-D1.1 names as a forbidden term in its own
 * words ("No FCA item may be rendered as REQUIRED, MANDATORY, binding,
 * must, or any equivalent"). `binding` has no plausible benign use in a
 * control description: a catalogue that calls a theme "binding" is
 * asserting precisely what a non-binding source forbids.
 *
 * `require\w*` is DELIBERATELY NOT included. It would false-positive on
 * legitimate good-practice prose such as "consumers can require the agent to
 * explain itself", which places no regulatory requirement on the firm.
 * `required` — the form that does assert a requirement — is covered.
 *
 * @type {RegExp}
 */
const BINDING_LANGUAGE_PATTERN =
  /\b(required|must|mandatory|shall|obligat\w*|non-?compliant|breach(?:es)?|binding|violat\w*|prohibit\w*|forbidden|compulsory)\b/i;

/**
 * The `binding` values that put a framework in scope for this guard.
 *
 * @type {ReadonlySet<string>}
 */
const NON_BINDING_VALUES = Object.freeze(new Set(['advisory', 'non-binding']));

/**
 * The REGULATORY-CLAIM layer — a SECOND, narrower pattern.
 *
 * MEASURED (t_b52e6306, 2026-12-07). The card's pattern is the base, but
 * two ways of asserting a binding obligation ESCAPE it. Both were found by
 * running the guard's own scanner against candidate false-compliance
 * strings, not by inspection:
 *
 *   'Inventory of AI use cases (a regulatory requirement)'  -> []
 *   'The regulator requires access control for AI systems.'   -> []
 *
 * The base pattern covers the ADJECTIVE forms — `required`, `mandatory`,
 * `must`, `shall`, `obligat*`, `non-compliant`, `breach`. It does not
 * cover:
 *
 *   - the NOUN `requirement` / `requirements`;
 *   - the VERB `require` / `requires` / `required` in the third person.
 *
 * The verb is deliberately NOT added wholesale. The FCA AI-agents guard
 * (card t_4989fe9d) already MEASURED why: "consumers can require the
 * agent to explain itself" is a legitimate description of good practice
 * and carries no regulatory requirement on the firm. Adding `require\w*`
 * would trade a silent false-negative for a loud false-positive.
 *
 * This layer therefore requires the REQUIREMENT to be attributed to a
 * REGULATOR or to a REGULATORY/COMPLIANCE regime. "a regulatory
 * requirement", "a compliance obligation" and "the regulator requires"
 * have no benign reading in a control description: they are precisely the
 * false compliance claim this guard exists to catch.
 *
 * `duty` is DELIBERATELY NOT included: "duty of care" is a legal concept
 * that appears in benign governance prose.
 *
 * The terms `violat*`, `prohibit*`, `forbidden` and `compulsory` were added
 * from a PEER implementation of this same card (an uncommitted worktree at
 * .worktrees/aware-t_b52e6306, branch fix/binding-language-guard-t_b52e6306).
 * They are all unambiguous obligation language with no benign reading in a
 * control description, and the peer MEASURED zero hits across both live
 * non-binding catalogues (BOE 12 controls x 4 fields, FCA 31 controls).
 * `regulatoryContext` was added to the scanned fields from the same source:
 * it is a per-control string that reaches the operator in a control view.
 *
 * @type {RegExp}
 */
const REGULATORY_CLAIM_PATTERN =
  /\b(regulator(?:y|s)?\s+requires?|regulatory\s+(?:requirement|obligation)s?|compliance\s+(?:requirement|obligation)s?|statutory\s+requirement)\b/i;

/**
 * The disclaimer shapes a non-binding framework's scope note may use.
 *
 * A scope note on an advisory framework necessarily NAMES requirements and
 * obligations in order to DENY them, so a plain "contains no binding
 * language" check would reject the very disclaimer it is looking for.
 * Instead the note must match at least one of these DENIAL shapes.
 *
 * The `does not create new requirements` shape is the FCA AI-agents scope
 * note's wording (ADR-089 §D2 §1, card t_4989fe9d) and is carried here so
 * the two guards agree on what a disclaimer looks like.
 *
 * @type {ReadonlyArray<RegExp>}
 */
const DISCLAIMER_SHAPES = Object.freeze([
  /non-?binding/i,
  /does\s+not\s+assert\s+regulatory\s+compliance/i,
  // "do not create new requirements" / "does not create any new
  // requirements" — both forms occur, and the FCA note uses the plural
  // subject ("they do not create new requirements").
  /\b(?:do|does)\s+not\s+create\s+(?:any\s+)?new\s+requirements/i,
  /not\s+a\s+regulatory\s+requirement/i,
  /creat(?:e|es)\s+no\s+requirements/i
]);

/**
 * The per-control fields this guard scans.
 *
 * `name` and `description` are the fields a control view renders on its own.
 * `paragraphTheme` is also human-facing: it characterises what a regulator
 * paragraph says, so it is subject to the same drift.
 *
 * @type {ReadonlyArray<string>}
 */
const GUARDED_CONTROL_FIELDS = Object.freeze(['name', 'description', 'paragraphTheme', 'regulatoryContext']);

/**
 * Error raised by every guard failure.
 */
class NonBindingGuardError extends Error {
  /**
   * @param {string} message
   * @param {Object} [details]
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'NonBindingGuardError';
    this.code = 'AWARE_NON_BINDING_GUARD_BREACH';
    this.findings = details.findings || [];
    this.subject = details.subject || null;
  }
}

/**
 * Find binding-requirement language in a string.
 *
 * Scans with BOTH patterns: the card's base pattern (the ADJECTIVE forms)
 * and the REGULATORY_CLAIM layer (the NOUN and the attributed VERB).
 *
 * @param {string} text
 * @returns {Array<{term: string, index: number}>}
 */
function scanBindingLanguage(text) {
  const findings = [];
  if (typeof text !== 'string' || text.length === 0) return findings;

  // A fresh non-global regex with explicit index tracking: `matchAll` needs
  // the /g flag, and a shared global regex carries lastIndex between calls.
  const re = new RegExp(BINDING_LANGUAGE_PATTERN.source, 'gi');
  let match;
  while ((match = re.exec(text)) !== null) {
    findings.push({ term: match[0], index: match.index });
    if (match.index === re.lastIndex) re.lastIndex += 1;
  }

  const reg = new RegExp(REGULATORY_CLAIM_PATTERN.source, 'gi');
  while ((match = reg.exec(text)) !== null) {
    findings.push({ term: match[0], index: match.index });
    if (match.index === reg.lastIndex) reg.lastIndex += 1;
  }

  findings.sort((a, b) => a.index - b.index);
  return findings;
}

/**
 * Assert that a single string carries no binding-requirement language.
 *
 * @param {string} text
 * @param {string} subject - human-readable subject for the error message
 * @throws {NonBindingGuardError}
 */
function assertNoBindingLanguage(text, subject) {
  const findings = scanBindingLanguage(text);
  if (findings.length === 0) return;
  const terms = findings.map((f) => `"${f.term}"`).join(', ');
  throw new NonBindingGuardError(
    `${subject} contains binding-requirement language (${terms}). ` +
      'A non-binding supervisory source may not be described as a requirement.',
    { subject, findings }
  );
}

/**
 * Is this framework a non-binding (advisory) source?
 *
 * @param {Object|null|undefined} framework
 * @returns {boolean}
 */
function isNonBindingFramework(framework) {
  if (!framework || typeof framework !== 'object') return false;
  const binding = framework.binding;
  return typeof binding === 'string' && NON_BINDING_VALUES.has(binding.toLowerCase());
}

/**
 * Assert a whole control map is free of binding-requirement language.
 *
 * @param {Object} controls - map of controlId -> control
 * @param {Object} [options]
 * @param {string} [options.label] - label used in the error message
 * @param {ReadonlyArray<string>} [options.fields] - fields to scan
 * @returns {number} - how many control fields were scanned (0 = nothing was
 *   checked, which is the vacuous case the caller must be able to detect)
 * @throws {NonBindingGuardError}
 */
function assertNonBindingControls(controls, options = {}) {
  const label = options.label || 'catalogue';
  const fields = options.fields || GUARDED_CONTROL_FIELDS;
  const findings = [];
  let scanned = 0;

  // MEASURED (t_b52e6306): a framework declared non-binding whose CATALOGUE
  // HAS NOT LANDED YET has no controls to scan. That must NOT throw: the
  // guard runs at require() time, so throwing here would break the load of
  // every module that imports the framework mapper. The FCA AI-agents
  // framework is exactly this shape (card t_4989fe9d lands the guard
  // BEFORE the catalogue). An empty catalogue scans 0 fields and the
  // non-vacuity assertion on the framework that DOES have a catalogue
  // catches a guard that stopped scanning.
  if (!controls || typeof controls !== 'object') {
    return 0;
  }

  for (const [controlId, control] of Object.entries(controls)) {
    if (!control || typeof control !== 'object') continue;

    for (const field of fields) {
      const value = control[field];
      if (typeof value !== 'string' || value.length === 0) continue;
      scanned += 1;
      for (const f of scanBindingLanguage(value)) {
        findings.push({ controlId, field, term: f.term, index: f.index, text: value });
      }
    }

    // `relatedObligations` labels name OTHER regimes (Consumer Duty,
    // SM&CR, PRIN/COND/SYSC ...) which genuinely ARE binding on the firm.
    // The label names the regime; it does not make the non-binding item
    // binding. The label text is still scanned so an author phrases it as a
    // regime reference rather than as an obligation on this item.
    const obligations = control.relatedObligations;
    if (Array.isArray(obligations)) {
      obligations.forEach((value, i) => {
        if (typeof value !== 'string' || value.length === 0) return;
        scanned += 1;
        for (const f of scanBindingLanguage(value)) {
          findings.push({
            controlId,
            field: `relatedObligations[${i}]`,
            term: f.term,
            index: f.index,
            text: value
          });
        }
      });
    }
  }

  if (findings.length === 0) return scanned;

  throw new NonBindingGuardError(
    `${label}: binding-requirement language in a non-binding catalogue (` +
      findings.map((f) => `${f.controlId}.${f.field} -> "${f.term}"`).join('; ') +
      ').',
    { subject: label, findings }
  );
}

/**
 * Assert that a framework carries the caveat that contradicts its own
 * per-control strings.
 *
 * This is the POSITIVE half of the guard: the per-control scan says "no
 * control claims a requirement"; this says "the disclaimer is actually
 * there". Without it, a future refactor could drop `scopeNote` (or
 * `sourceCaveat`) and leave the per-control scan as the only guard — at
 * which point a consumer rendering a single control has nothing to surface.
 *
 * @param {Object} framework
 * @param {Object} [options]
 * @param {string} [options.label]
 * @throws {NonBindingGuardError}
 */
function assertNonBindingDisclaimer(framework, options = {}) {
  const label = options.label ||
    (framework && framework.id) || 'framework';

  if (!isNonBindingFramework(framework)) {
    throw new NonBindingGuardError(
      `${label}: is not declared non-binding (binding: ${JSON.stringify(
        framework && framework.binding
      )}); the disclaimer cannot be asserted`,
      { subject: label }
    );
  }

  const scopeNote = framework.scopeNote;
  if (typeof scopeNote !== 'string' || scopeNote.length === 0) {
    throw new NonBindingGuardError(
      `${label}: a non-binding framework must carry a scopeNote`,
      { subject: `${label}.scopeNote` }
    );
  }
  if (!DISCLAIMER_SHAPES.some((re) => re.test(scopeNote))) {
    throw new NonBindingGuardError(
      `${label}.scopeNote: must read as a disclaimer — it must state that the ` +
        'source is non-binding and deny that it creates requirements',
      { subject: `${label}.scopeNote` }
    );
  }

  return true;
}

/**
 * Assert every framework in `frameworks` that is declared non-binding is
 * clean, and that it carries its disclaimer.
 *
 * This is the shared entry point: it is DECLARATION-driven, so a catalogue
 * that lands later inherits the guard without editing this module.
 *
 * @param {Object} frameworks - map of frameworkId -> framework
 * @returns {Array<{frameworkId: string, scanned: number}>}
 * @throws {NonBindingGuardError}
 */
function assertNonBindingFrameworks(frameworks) {
  const report = [];
  if (!frameworks || typeof frameworks !== 'object') {
    throw new NonBindingGuardError('no frameworks to scan', { subject: 'frameworks' });
  }

  for (const [frameworkId, framework] of Object.entries(frameworks)) {
    if (!isNonBindingFramework(framework)) continue;

    assertNonBindingDisclaimer(framework, { label: frameworkId });

    const scanned = assertNonBindingControls(framework.controls, {
      label: frameworkId
    });
    report.push({ frameworkId, scanned });
  }

  return report;
}

module.exports = {
  BINDING_LANGUAGE_PATTERN,
  REGULATORY_CLAIM_PATTERN,
  NON_BINDING_VALUES,
  GUARDED_CONTROL_FIELDS,
  DISCLAIMER_SHAPES,
  NonBindingGuardError,
  scanBindingLanguage,
  assertNoBindingLanguage,
  isNonBindingFramework,
  assertNonBindingControls,
  assertNonBindingDisclaimer,
  assertNonBindingFrameworks
};
