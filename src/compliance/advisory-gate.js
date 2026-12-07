// SPDX-License-Identifier: Apache-2.0
// src/compliance/advisory-gate.js
//
// ADR-089 §D1 (Tier D), §D4 (binding flag), §D6 (failure modes).
//
// THE GUARD for the FCA_AI_AGENTS integration. ADR-089 calls the
// "renderer renders an FCA item as REQUIRED" failure mode "the worst
// failure mode in the integration, because it is a regulatory
// misstatement in an operator-facing document, and it is silent", and
// says the mitigation "is structural, not documentary".
//
// This module is that structure. It holds three things:
//
//   1. The Tier D vocabulary (R-D1.1) — the only terms an advisory
//      framework may be rendered with.
//   2. The binding-language scanner (R-D1.1 AMENDED) — a pattern that
//      finds "required / must / mandatory / shall / obligat* /
//      non-compliant / breach" in AWARE's own prose.
//   3. The two render paths — a Tier D path that is vocabulary-bound,
//      and a Tier A/B path that REFUSES an advisory framework.
//
// Two design rules the code holds to:
//
//   - A framework is advisory because its `binding` field says so. The
//     gate reads the flag; it never hard-codes a framework id. That is
//     what makes the gate a CLASS-level control rather than an
//     FCA-specific assertion that the next advisory framework will
//     forget.
//   - Fail closed. A breach throws rather than degrading to a warning,
//     because a warning is exactly the silent failure ADR-089 names.
//
// This module is intentionally free of any dependency on the FCA
// catalogue: the catalogue is a separate deliverable (a separate card)
// and the guard must be landable BEFORE the catalogue exists.

'use strict';

/**
 * The Tier D vocabulary — R-D1.1.
 *
 * An advisory regulatory framework may be rendered with these terms and
 * no others. "advisory expectation" is the umbrella term for a row;
 * "good practice" and "area for improvement" are the FCA's own two
 * categories of theme.
 *
 * @type {ReadonlyArray<string>}
 */
const ADVISORY_VOCABULARY = Object.freeze([
  'advisory expectation',
  'good practice',
  'area for improvement'
]);

/**
 * The standing caveat — R-D1.4. Every compliance report that cites an
 * advisory framework carries this verbatim.
 *
 * @type {string}
 */
const ADVISORY_CAVEAT =
  'advisory good practice, not a regulatory requirement; ' +
  'AWARE coverage is not a compliance assertion.';

/**
 * The ID provenance marker — R-D1.3. Every emitted AWARE-minted
 * framework control ID carries this so it can never read as an
 * identifier minted by the regulator.
 *
 * @type {string}
 */
const AWARE_MINTED_PROVENANCE = 'AWARE-minted';

/**
 * Binding-requirement language in AWARE's own prose — R-D1.1 AMENDED.
 *
 * This is the card's pattern, verbatim. It binds the CATALOGUE, not
 * only the renderer: the catalogue's `description` is AWARE's own
 * paraphrase of an FCA theme, and AWARE's own prose describing an FCA
 * theme is exactly where "the firm must ensure..." drifts in.
 *
 * MEASURED (t_4989fe9d, 2026-12-06 — reviewer minor finding). The
 * card's pattern did NOT catch `binding` or `require`, and ADR-089
 * R-D1.1 names `binding` as a forbidden term in its own words:
 *
 *   "No FCA item may be rendered as REQUIRED, MANDATORY, binding, must,
 *    or any equivalent."
 *
 * `binding` is added: it is the ADR's own named term and has no
 * plausible benign use in this domain — a catalogue that calls a theme
 * "binding" is asserting exactly what Tier D forbids.
 *
 * `require\w*` is DELIBERATELY NOT added. The scan runs over
 * consumer-facing theme descriptions, where "consumers can require the
 * agent to explain itself" is a legitimate description of good practice
 * and carries no regulatory requirement on the firm. Adding it would
 * trade a silent false-negative for a loud false-positive on the
 * catalogue card's own prose. `required` — the form that does assert a
 * requirement — is already covered.
 *
 * @type {RegExp}
 */
const BINDING_LANGUAGE_PATTERN =
  /\b(required|must|mandatory|shall|obligat\w*|non-?compliant|breach(?:es)?|binding)\b/i;

/**
 * The status-shaped term an advisory control may carry.
 *
 * ADR-089 §D4: no status in an advisory framework may be rendered as a
 * regulatory outcome. The only status-shaped term the Tier D vocabulary
 * permits for a row is "advisory expectation".
 *
 * @type {string}
 */
const ADVISORY_STATUS_TERM = 'advisory expectation';

/**
 * Codes carried on thrown errors so callers can branch without
 * string-matching a message.
 */
const ADVISORY_ERROR_CODES = Object.freeze({
  /** A catalogue or rendering contains binding-requirement language. */
  VOCABULATION_BREACH: 'FCA_AI_AGENTS_ADVISORY_VOCABULATION_BREACH',
  /** An advisory framework was handed to the Tier A/B render path. */
  TIER_AB_REFUSED: 'FCA_AI_AGENTS_ADVISORY_TIER_AB_REFUSED',
  /** A renderer produced a term outside the Tier D vocabulary. */
  VOCABULARY_OUT_OF_SET: 'FCA_AI_AGENTS_ADVISORY_VOCABULARY_OUT_OF_SET',
  /** A report cites an advisory framework without the standing caveat. */
  CAVEAT_MISSING: 'FCA_AI_AGENTS_ADVISORY_CAVEAT_MISSING',
  /** An emitted AWARE-minted ID carries no provenance marker. */
  PROVENANCE_MISSING: 'FCA_AI_AGENTS_PROVENANCE_MISSING'
});

/**
 * Error raised by every guard failure. Carries `code` and `findings`.
 */
class AdvisoryGateError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {Object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'AdvisoryGateError';
    this.code = code;
    this.findings = details.findings || [];
    this.subject = details.subject || null;
  }
}

/**
 * Is this framework advisory (Tier D)?
 *
 * The flag is `binding: 'advisory'` per ADR-089 §D4 / R-D1.2. Any
 * framework carrying it is Tier D, whatever its id.
 *
 * @param {Object|null|undefined} framework
 * @returns {boolean}
 */
function isAdvisoryFramework(framework) {
  return Boolean(framework) && framework.binding === 'advisory';
}

/**
 * Find binding-requirement language in a string.
 *
 * @param {string} text
 * @returns {Array<{term: string, index: number}>}
 */
function scanBindingLanguage(text) {
  const findings = [];
  if (typeof text !== 'string' || text.length === 0) return findings;

  // A non-global regex with explicit index tracking: `matchAll` needs the
  // /g flag, and a shared global regex carries lastIndex between calls.
  const re = new RegExp(BINDING_LANGUAGE_PATTERN.source, 'gi');
  let m;
  while ((m = re.exec(text)) !== null) {
    findings.push({ term: m[0], index: m.index });
    if (m.index === re.lastIndex) re.lastIndex += 1; // zero-width safety
  }
  return findings;
}

/**
 * Assert a single string carries no binding-requirement language.
 *
 * @param {string} text
 * @param {string} subject - human label used in the error
 * @throws {AdvisoryGateError}
 */
function assertNoBindingLanguage(text, subject) {
  const findings = scanBindingLanguage(text);
  if (findings.length === 0) return;
  const terms = findings.map((f) => `"${f.term}"`).join(', ');
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
    `${subject} contains binding-requirement language (${terms}). ` +
      'Advisory regulatory guidance may not be rendered as a requirement.',
    { subject, findings }
  );
}

/**
 * Assert a whole catalogue is vocabulary-clean.
 *
 * Scans every control's `name`, `description` and `relatedObligations`.
 * `relatedObligations` are labels for OTHER regimes (Consumer Duty,
 * SM&CR, PRIN/COND/SYSC ...) which genuinely ARE binding on the firm —
 * but the label names the regime, it does not make the FCA item
 * binding, so the scan applies to the label text too and a catalogue
 * author must phrase them as regime references rather than obligations
 * on the FCA theme.
 *
 * @param {Object} controls - map of controlId -> control
 * @param {Object} [options]
 * @param {RegExp} [options.idPattern] - which IDs are in scope
 * @param {string} [options.label] - label used in errors
 * @throws {AdvisoryGateError}
 */
function assertCatalogueAdvisoryVocabulary(controls, options = {}) {
  const idPattern = options.idPattern || /^FCA-AG-/;
  const label = options.label || 'catalogue';
  const findings = [];

  if (!controls || typeof controls !== 'object') {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
      `${label}: no controls to scan`,
      { subject: label, findings }
    );
  }

  for (const [controlId, control] of Object.entries(controls)) {
    if (!idPattern.test(controlId)) continue;

    const fields = ['name', 'description'];
    for (const field of fields) {
      const value = control ? control[field] : undefined;
      if (typeof value !== 'string' || value.length === 0) continue;
      for (const f of scanBindingLanguage(value)) {
        findings.push({ controlId, field, term: f.term, index: f.index, text: value });
      }
    }

    const obligations = control ? control.relatedObligations : undefined;
    if (Array.isArray(obligations)) {
      obligations.forEach((value, i) => {
        if (typeof value !== 'string' || value.length === 0) return;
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

  if (findings.length === 0) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
    `${label}: binding-requirement language in advisory catalogue (` +
      findings.map((f) => `${f.controlId}.${f.field} -> "${f.term}"`).join('; ') +
      ').',
    { subject: label, findings }
  );
}

/**
 * The advisory term for a control, derived from its polarity.
 *
 * ADR-089 §D2: `polarity: 'positive' | 'antipattern'`. A positive
 * theme is a "good practice"; an anti-pattern is an "area for
 * improvement". Both are FCA vocabulary; neither is a requirement.
 *
 * @param {Object} control
 * @returns {string}
 */
function advisoryTermForControl(control) {
  const polarity = control && control.polarity;
  if (polarity === 'antipattern') return 'area for improvement';
  if (polarity === 'positive') return 'good practice';
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULARY_OUT_OF_SET,
    `advisory control "${(control && control.id) || 'unknown'}" has no ` +
      `polarity; expected 'positive' or 'antipattern'`,
    { subject: String((control && control.id) || 'unknown') }
  );
}

/**
 * Render one advisory control.
 *
 * The rendered shape is deliberately flat and vocabulary-bound:
 *
 *   - `advisoryTerm` is one of the three Tier D terms.
 *   - `status` is 'advisory expectation' — the only status-shaped term
 *     an advisory framework may carry. ADR-089 §D4: no status in this
 *     framework may be rendered as a regulatory outcome.
 *   - `coverage` is the AWARE-internal awareness class (mapped |
 *     partial | gap), the same three-class taxonomy ISO_42001 uses.
 *     It describes AWARE's surface, not the firm's regulatory posture.
 *   - `provenance` is 'AWARE-minted' (R-D1.3).
 *   - `caveat` is the standing R-D1.4 caveat.
 *
 * @param {Object} framework
 * @param {Object} control
 * @param {Object} [options]
 * @param {Object} [options.assessment] - the recorded assessment, if any
 * @returns {Object}
 * @throws {AdvisoryGateError}
 */
function renderAdvisoryControl(framework, control, options = {}) {
  if (!isAdvisoryFramework(framework)) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.TIER_AB_REFUSED,
      'renderAdvisoryControl requires a framework with binding: "advisory"',
      { subject: String((framework && framework.id) || 'unknown') }
    );
  }

  const advisoryTerm = advisoryTermForControl(control);

  // The control's own prose is AWARE's. It must be vocabulary-clean
  // before it is put in front of an operator.
  //
  // FAIL CLOSED on a missing name (MEASURED DEFECT, t_4989fe9d): the
  // scan below skips a non-string, so a control with no `name` was
  // scanned clean on that field — the R-D1.1 AMENDED catalogue scan
  // names `name` as one of the three fields that must be free of
  // binding language, and a missing field is not a clean field. The
  // theme name is what the operator reads; it may not be absent.
  if (typeof control.name !== 'string' || control.name.trim().length === 0) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
      `advisory control "${control.id}" has no name; a rendered advisory ` +
        'control must carry its theme name',
      { subject: String(control.id) }
    );
  }
  assertNoBindingLanguage(control.name, `${control.id}.name`);
  assertNoBindingLanguage(control.description, `${control.id}.description`);

  // R-D1.1 AMENDED: the restriction binds the CATALOGUE, so the
  // `relatedObligations` labels are scanned too — they are AWARE's own
  // prose describing another regime, and "the firm must comply with
  // SM&CR" is a requirement statement however it is labelled.
  const obligations = Array.isArray(control.relatedObligations)
    ? control.relatedObligations
    : [];
  obligations.forEach((value, i) => {
    if (typeof value !== 'string' || value.length === 0) return;
    assertNoBindingLanguage(value, `${control.id}.relatedObligations[${i}]`);
  });

  // MEASURED DEFECT (t_4989fe9d, 2026-12-06): the assessment EVIDENCE
  // was rendered into the control VERBATIM with no scan. Evidence is
  // free-form text written by an assessor, and it is operator-facing —
  // it appears on the control row. A single control rendered through
  // `renderAdvisoryControl` (the path the posture and the single-
  // control view use) carried it unchecked; only the framework-level
  // `assertAdvisoryRenderingSafe` would have caught it, and that runs
  // one level up. Scanned here, at the same place as the name, the
  // description and the obligation labels.
  const evidence = options.assessment && Array.isArray(options.assessment.evidence)
    ? options.assessment.evidence
    : [];
  evidence.forEach((value, i) => {
    if (typeof value !== 'string' || value.length === 0) return;
    assertNoBindingLanguage(value, `${control.id}.evidence[${i}]`);
  });

  const rendered = {
    id: control.id,
    name: control.name,
    description: control.description,
    advisoryTerm,
    status: ADVISORY_STATUS_TERM,
    coverage: control.awareness || null,
    polarity: control.polarity,
    provenance: AWARE_MINTED_PROVENANCE,
    controlIdScheme: framework.controlIdScheme || null,
    caveat: ADVISORY_CAVEAT
  };

  if (Array.isArray(control.relatedObligations) && control.relatedObligations.length > 0) {
    rendered.relatedObligations = control.relatedObligations.slice();
  }

  if (options.assessment && Array.isArray(options.assessment.evidence)) {
    rendered.evidence = options.assessment.evidence.slice();
  }

  return rendered;
}

/**
 * Assert a framework may be rendered by the Tier A/B path.
 *
 * This is the STRUCTURAL refusal ADR-089 R-D1.2 asks for: "a framework
 * with `binding: 'advisory'` may not be rendered by the Tier A/B path".
 *
 * MEASURED DEFECT (t_4989fe9d, 2026-12-06). The refusal was previously
 * implemented ONLY as an `if (isAdvisoryFramework(framework)) { ...advisory
 * branch... }` in each render site. That is a BRANCH, not a refusal: the
 * Tier A/B path itself never called `renderTierABControl`, so removing
 * the branch silently rendered an advisory theme as a compliance row
 * with a `status` and a `score`. The code comment claimed "the refusal
 * is structural — renderTierABControl throws — so a future call site
 * that forgets this branch fails loudly instead of silently rendering
 * an advisory theme as a compliance row". That claim was FALSE: nothing
 * called it.
 *
 * `assertTierABAllowed` is called at every point that STAMPS a Tier A/B
 * status onto a control. The advisory branch is a fast path; this is the
 * backstop. If a future edit removes or forgets the branch, the stamp
 * throws instead of rendering a regulatory misstatement.
 *
 * @param {Object} framework
 * @param {string} [context] - where the stamp happened, for the message
 * @throws {AdvisoryGateError}
 */
function assertTierABAllowed(framework, context = 'Tier A/B render') {
  if (!isAdvisoryFramework(framework)) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.TIER_AB_REFUSED,
    `framework "${(framework && framework.id) || 'unknown'}" is advisory ` +
      `(binding: "advisory") and may not be rendered by the Tier A/B path ` +
      `(${context})`,
    { subject: String((framework && framework.id) || 'unknown') }
  );
}

/**
 * Render one control through the Tier A/B path.
 *
 * REFUSES an advisory framework outright. This is the second negative
 * control the ADR-089 guard card requires: an advisory framework must
 * be refused by this path, not silently rendered.
 *
 * @param {Object} framework
 * @param {Object} control
 * @param {Object} [options]
 * @returns {Object}
 * @throws {AdvisoryGateError}
 */
function renderTierABControl(framework, control, options = {}) {
  assertTierABAllowed(framework, 'renderTierABControl');

  const assessment = options.assessment || null;
  return {
    id: control.id,
    name: control.name,
    description: control.description,
    status: (assessment && assessment.status) || 'NOT_ASSESSED',
    evidence: (assessment && assessment.evidence) || [],
    category: control.category || null
  };
}

/**
 * Shapes that identify a scope note as a DISCLAIMER rather than a
 * requirement statement.
 *
 * ADR-089 §D5 permits exactly one verbatim FCA quotation in the
 * catalogue/framework surface: the D2 §1 status sentence, which says
 * the guidance "do[es] not create new requirements" and does not
 * "replace firms' responsibility to meet their legal and regulatory
 * obligations". That sentence necessarily contains the words
 * "requirements" and "obligations" — they are the things it denies.
 *
 * So the scope note is not exempt by field name. It is exempt only if
 * it is verifiably a negation. A scope note that asserts a requirement
 * does not match any of these shapes and IS caught.
 *
 * MEASURED DEFECT (t_4989fe9d, 2026-12-06 — reviewer MUST-FIX 2).
 * This list used to contain `/advisory\s+good\s+practice/i` — a BARE
 * PHRASE match, not a negating construction. Any string that merely
 * CONTAINED the phrase was exempt from the scan entirely, wherever it
 * appeared:
 *
 *   'REQUIRED regulatory compliance obligation (advisory good practice)'
 *
 * scanned clean. That is a phrase that flips the guard from ON to OFF,
 * and it reached `relatedObligations` (where ADR D2/D3 put the binding
 * regimes) and free-form assessment `evidence`. The bare phrase is
 * also REDUNDANT: the standing caveat already matches
 * `/not\s+a\s+regulatory\s+requirement/i`, which is what the real D2 §1
 * sentence matches.
 *
 * Every shape here is now a NEGATION — a construction that denies a
 * requirement, never a phrase that merely names the framework's
 * register.
 */
const DISCLAIMER_SHAPES = Object.freeze([
  /do(?:es)?\s+not\s+create\s+(?:any\s+)?new\s+requirements/i,
  /creat(?:e|es)\s+no\s+requirements/i,
  /not\s+a\s+regulatory\s+requirement/i
]);

/**
 * Split a string into the segments the disclaimer exemption applies to.
 *
 * MEASURED DEFECT (t_4989fe9d, 2026-12-06). The exemption used to be
 * whole-STRING: `isDisclaimerScopeNote(text)` returned true if ANY
 * disclaimer shape appeared ANYWHERE in the text, and the whole string
 * was then skipped by the scanner. So a string that asserted a
 * requirement AND happened to contain a disclaimer phrase was exempt
 * ENTIRELY:
 *
 *   'The firm must comply with this theme. This is advisory good practice.'
 *
 * scanned clean. That is the exact failure the guard exists to catch,
 * reachable through one extra clause — and it is the P177 "false green"
 * shape: an assertion that passes both ways pins nothing.
 *
 * The fix is to apply the exemption PER SEGMENT, not per string. A
 * disclaimer sentence stays exempt (it names "requirements" in order to
 * deny them); an adjacent requirement sentence is still caught.
 *
 * Segments are split on sentence boundaries. The split is deliberately
 * conservative: it also splits on `;` and on a newline, because AWARE's
 * own prose puts clauses next to each other with semicolons.
 *
 * @param {string} text
 * @returns {Array<string>} non-empty segments
 */
function splitDisclaimerSegments(text) {
  if (typeof text !== 'string' || text.length === 0) return [];
  return text
    .split(/(?<=[.!?;])\s+|\n|;/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Assert a framework scope note reads as a disclaimer, not a requirement.
 *
 * TRUE only when every segment that CARRIES binding language is itself a
 * disclaimer. Two things are deliberately allowed:
 *
 *   - a segment with no binding language at all (the real scope note
 *     opens "The FCA's good-practice examples are illustrative and
 *     non-exhaustive" — benign prose, neither a disclaimer nor a
 *     requirement); it can never be a finding, so it cannot make the
 *     note a requirement statement;
 *   - a segment that IS a disclaimer (it names "requirements" and
 *     "obligations" precisely in order to deny them).
 *
 * A segment that ASSERTS a requirement matches neither, so the note is
 * not a disclaimer and is caught.
 *
 * MEASURED DEFECT (t_4989fe9d): this used to be whole-STRING — a note
 * that asserted a requirement AND contained a disclaimer phrase was
 * exempt ENTIRELY.
 *
 * @param {string} scopeNote
 * @param {string} [subject]
 * @returns {boolean} true when the note is a disclaimer
 */
function isDisclaimerScopeNote(scopeNote) {
  if (typeof scopeNote !== 'string' || scopeNote.length === 0) return false;
  const segments = splitDisclaimerSegments(scopeNote);
  if (segments.length === 0) return false;
  return segments.every((segment) => {
    // No binding language at all -> benign, not a requirement assertion.
    if (scanBindingLanguage(segment).length === 0) return true;
    // Binding language present -> it must be a disclaimer that denies it.
    return DISCLAIMER_SHAPES.some((re) => re.test(segment));
  });
}

/**
 * Assert a scope note is a disclaimer.
 *
 * @param {string} scopeNote
 * @param {string} [subject]
 * @throws {AdvisoryGateError}
 */
function assertScopeNoteIsDisclaimer(scopeNote, subject = 'scopeNote') {
  if (isDisclaimerScopeNote(scopeNote)) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
    `${subject} does not read as a disclaimer; an advisory framework's ` +
      'scope note must deny that the guidance creates requirements',
    { subject }
  );
}

/**
 * Walk a rendered structure and report any string carrying binding
 * language.
 *
 * A string that is verifiably a DISCLAIMER (see DISCLAIMER_SHAPES) is
 * not a finding: the D2 §1 status sentence names "requirements" and
 * "obligations" precisely in order to deny them. A scope note that
 * ASSERTS a requirement does not match a disclaimer shape and IS
 * caught.
 *
 * @param {*} node
 * @param {string} [path]
 * @returns {Array<{path: string, term: string, text: string}>}
 */
function scanRenderedBindingLanguage(node, path = '$') {
  const findings = [];

  if (typeof node === 'string') {
    // MEASURED DEFECT (t_4989fe9d): the exemption used to be applied to
    // the WHOLE string — a string containing a disclaimer shape was
    // skipped entirely, so 'The firm must comply. This is advisory good
    // practice.' scanned clean. The exemption is now applied PER
    // SEGMENT: a disclaimer segment is exempt, an adjacent requirement
    // segment is still a finding.
    const segments = splitDisclaimerSegments(node);
    if (segments.length > 0) {
      segments.forEach((segment, i) => {
        // A segment that is verifiably a DISCLAIMER is exempt: the D2 §1
        // status sentence names "requirements" and "obligations"
        // precisely in order to deny them. A segment that ASSERTS a
        // requirement does not match a disclaimer shape and IS caught.
        if (DISCLAIMER_SHAPES.some((re) => re.test(segment))) return;
        for (const f of scanBindingLanguage(segment)) {
          findings.push({
            path: segments.length > 1 ? `${path}#${i}` : path,
            term: f.term,
            text: segment
          });
        }
      });
      return findings;
    }
    for (const f of scanBindingLanguage(node)) {
      findings.push({ path, term: f.term, text: node });
    }
    return findings;
  }

  if (Array.isArray(node)) {
    node.forEach((item, i) => {
      findings.push(...scanRenderedBindingLanguage(item, `${path}[${i}]`));
    });
    return findings;
  }

  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      findings.push(...scanRenderedBindingLanguage(value, `${path}.${key}`));
    }
    return findings;
  }

  return findings;
}

/**
 * Assert a rendered structure carries no binding-requirement language.
 *
 * @param {*} rendered
 * @param {string} [label]
 * @throws {AdvisoryGateError}
 */
function assertAdvisoryRenderingSafe(rendered, label = 'rendering') {
  const findings = scanRenderedBindingLanguage(rendered);
  if (findings.length === 0) return;
  const detail = findings.map((f) => `${f.path} -> "${f.term}"`).join('; ');
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
    `${label} contains binding-requirement language (${detail}).`,
    { subject: label, findings }
  );
}

/**
 * Assert a rendered term is inside the Tier D vocabulary.
 *
 * @param {string} term
 * @param {string} [subject]
 * @throws {AdvisoryGateError}
 */
function assertAdvisoryVocabularyTerm(term, subject = 'term') {
  if (ADVISORY_VOCABULARY.includes(term)) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULARY_OUT_OF_SET,
    `${subject} "${term}" is outside the Tier D vocabulary ` +
      `(${ADVISORY_VOCABULARY.join(' | ')})`,
    { subject }
  );
}

/**
 * Render a whole advisory framework for an operator-facing surface.
 *
 * This is the Tier D render path. It emits NO numeric compliance score
 * and NO regulatory status — ADR-089 §D4: no status in an advisory
 * framework may be rendered as a regulatory outcome. What it emits is
 * the AWARE-internal coverage class per theme, the AWARE-minted
 * provenance, and the standing caveat.
 *
 * @param {Object} framework
 * @param {Array<Object>} controls
 * @param {Object} [options]
 * @param {Object} [options.assessments] - map of controlId -> assessment
 * @returns {Object}
 * @throws {AdvisoryGateError}
 */
function renderAdvisoryFramework(framework, controls, options = {}) {
  if (!isAdvisoryFramework(framework)) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.TIER_AB_REFUSED,
      'renderAdvisoryFramework requires a framework with binding: "advisory"',
      { subject: String((framework && framework.id) || 'unknown') }
    );
  }

  const assessments = options.assessments || {};
  const renderedControls = (controls || []).map((control) =>
    renderAdvisoryControl(framework, control, { assessment: assessments[control.id] })
  );

  const breakdown = { mapped: 0, partial: 0, gap: 0, total: renderedControls.length };
  for (const c of renderedControls) {
    if (c.coverage === 'mapped') breakdown.mapped += 1;
    else if (c.coverage === 'partial') breakdown.partial += 1;
    else if (c.coverage === 'gap') breakdown.gap += 1;
  }

  const rendered = {
    frameworkId: framework.id,
    frameworkName: framework.name,
    advisoryTerm: ADVISORY_STATUS_TERM,
    binding: 'advisory',
    coverageBreakdown: breakdown,
    controls: renderedControls,
    provenance: AWARE_MINTED_PROVENANCE,
    controlIdScheme: framework.controlIdScheme || null,
    caveat: ADVISORY_CAVEAT
  };

  // Structural, not documentary: the rendering is checked, not trusted.
  assertAdvisoryRenderingSafe(rendered, `${framework.id} rendering`);
  assertAdvisoryVocabularyTerm(rendered.advisoryTerm, `${framework.id}.advisoryTerm`);

  return rendered;
}

/**
 * Assert every emitted AWARE-minted control ID carries its provenance.
 *
 * R-D1.3: an AWARE-minted ID can never read as a regulator's
 * identifier, so the provenance marker travels with every emission.
 *
 * @param {Array<Object>} renderedControls
 * @param {string} [frameworkId]
 * @throws {AdvisoryGateError}
 */
function assertProvenanceOnEmittedIds(renderedControls, frameworkId = 'framework') {
  const missing = (renderedControls || []).filter(
    (c) => !c || c.provenance !== AWARE_MINTED_PROVENANCE
  );
  if (missing.length === 0) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.PROVENANCE_MISSING,
    `${frameworkId}: ${missing.length} emitted control ID(s) carry no ` +
      `provenance marker ("${AWARE_MINTED_PROVENANCE}")`,
    {
      subject: frameworkId,
      findings: missing.map((c) => ({ path: c && c.id, term: 'provenance' }))
    }
  );
}

/**
 * Assert a report that cites an advisory framework carries the caveat.
 *
 * R-D1.4 is a standing caveat on EVERY compliance report that cites
 * the framework — not on the framework's own page only.
 *
 * @param {Object} report
 * @param {string} frameworkId
 * @throws {AdvisoryGateError}
 */
function assertReportCarriesCaveat(report, frameworkId) {
  const text = JSON.stringify(report === undefined ? null : report);
  if (typeof text === 'string' && text.includes(ADVISORY_CAVEAT)) return;
  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.CAVEAT_MISSING,
    `report citing "${frameworkId}" does not carry the standing caveat ` +
      `("${ADVISORY_CAVEAT}")`,
    { subject: frameworkId }
  );
}

module.exports = {
  ADVISORY_VOCABULARY,
  ADVISORY_CAVEAT,
  ADVISORY_STATUS_TERM,
  AWARE_MINTED_PROVENANCE,
  BINDING_LANGUAGE_PATTERN,
  ADVISORY_ERROR_CODES,
  AdvisoryGateError,
  isAdvisoryFramework,
  scanBindingLanguage,
  assertNoBindingLanguage,
  assertCatalogueAdvisoryVocabulary,
  advisoryTermForControl,
  assertTierABAllowed,
  renderAdvisoryControl,
  renderAdvisoryFramework,
  renderTierABControl,
  scanRenderedBindingLanguage,
  assertAdvisoryRenderingSafe,
  assertAdvisoryVocabularyTerm,
  isDisclaimerScopeNote,
  splitDisclaimerSegments,
  assertScopeNoteIsDisclaimer,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat
};
