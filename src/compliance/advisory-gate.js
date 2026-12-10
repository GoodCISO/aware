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
 * The REGULATORY-CLAIM layer — a SECOND, narrower pattern.
 *
 * MEASURED (t_b52e6306, 2026-12-07). The base pattern covers the
 * ADJECTIVE forms — `required`, `mandatory`, `must`, `shall`, `obligat*`,
 * `non-compliant`, `breach`. It does NOT cover:
 *
 *   - the NOUN `requirement` / `requirements`;
 *   - the VERB `require` / `requires` in the third person.
 *
 * The verb is deliberately NOT added wholesale: "consumers can require the
 * agent to explain itself" is legitimate good-practice prose and carries
 * no regulatory requirement on the firm. Adding `require\w*` would trade
 * a silent false-negative for a loud false-positive.
 *
 * This layer therefore requires the REQUIREMENT to be attributed to a
 * REGULATOR or to a REGULATORY/COMPLIANCE regime. "a regulatory
 * requirement", "a compliance obligation" and "the regulator requires"
 * have no benign reading in a control description: they are precisely
 * the false compliance claim this guard exists to catch.
 *
 * `duty` is DELIBERATELY NOT included: "duty of care" is a legal concept
 * that appears in benign governance prose.
 *
 * @type {RegExp}
 */
const REGULATORY_CLAIM_PATTERN =
  /\b(regulator(?:y|s)?\s+requires?|regulatory\s+(?:requirement|obligation)s?|compliance\s+(?:requirement|obligation)s?|statutory\s+requirement)\b/i;

/**
 * The `binding` values that put a framework in scope for this guard.
 *
 * The guard is in scope by DECLARATION, never by framework id: a
 * framework is Tier D when it declares `binding: 'advisory'`. That is
 * the same marker ADR-089 §D4 / R-D1.2 uses, so the next advisory
 * framework inherits this guard by setting one field — there is no
 * second place to forget to update. (t_b52e6306.)
 *
 * @type {ReadonlySet<string>}
 */
const ADVISORY_BINDING_VALUES = Object.freeze(new Set(['advisory', 'non-binding']));

/**
 * The per-control fields this guard scans.
 *
 * `name`, `description` and `paragraphTheme` are the fields a control
 * view renders on its own; `paragraphTheme` characterises what a
 * regulator paragraph says, so it is subject to the same drift.
 * `regulatoryContext` is a per-control string that reaches the operator
 * in a control view, and it was the field the re-review's critical
 * finding (C1) was about.
 *
 * The class-level guard (t_b52e6306) contributed `paragraphTheme` and
 * `regulatoryContext`; the FCA-specific guard contributed the
 * clause-level scan and the `relatedObligations` handling. The merged
 * field set is the UNION — the card's instruction was "do not weaken
 * any scan to make the merge easy", and a field set that is not the
 * union is exactly that.
 *
 * @type {ReadonlyArray<string>}
 */
const GUARDED_CONTROL_FIELDS = Object.freeze([
  'name',
  'description',
  'paragraphTheme',
  'regulatoryContext'
]);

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
function scanBindingLanguage(text, options = {}) {
  const findings = [];
  if (typeof text !== 'string' || text.length === 0) return findings;

  // The REGULATORY-CLAIM layer is opt-out for DISCLAIMER fields.
  //
  // MEASURED (t_46868563, 2026-12-09): the layer's noun form
  // (`regulatory obligations`) matches the FCA-D2 §1 status sentence,
  // which NAMES obligations precisely in order to DENY them ("...replace
  // firms' responsibility to meet their legal and regulatory
  // obligations"). The clause-level scan exempts the clause the
  // disclaimer shape covers, but the D2 §1 sentence spans THREE
  // sentences and the noun sits in the third, so the negation scope does
  // not reach it and the sentence scans as a finding.
  //
  // The class-level guard never hit this because it never ran the
  // regulatory-claim layer against a disclaimer field — it used the
  // layer on CONTROL fields and matched the scope note by SHAPE.
  //
  // So the layer is switched off for the framework's disclaimer field,
  // where it is a false positive by construction, and stays ON
  // everywhere else — including every control field, where it was
  // measured to catch real false-compliance claims.
  const includeRegulatoryClaim = options.includeRegulatoryClaim !== false;

  // A non-global regex with explicit index tracking: `matchAll` needs the
  // /g flag, and a shared global regex carries lastIndex between calls.
  const re = new RegExp(BINDING_LANGUAGE_PATTERN.source, 'gi');
  let m;
  while ((m = re.exec(text)) !== null) {
    findings.push({ term: m[0], index: m.index });
    if (m.index === re.lastIndex) re.lastIndex += 1; // zero-width safety
  }

  // The REGULATORY-CLAIM layer (t_b52e6306). Its terms (`regulatory
  // requirement`, `compliance obligation`, `the regulator requires`) are
  // not in the base pattern's vocabulary, so the two passes cannot
  // double-count.
  if (includeRegulatoryClaim) {
    const reg = new RegExp(REGULATORY_CLAIM_PATTERN.source, 'gi');
    while ((m = reg.exec(text)) !== null) {
      findings.push({ term: m[0], index: m.index });
      if (m.index === reg.lastIndex) reg.lastIndex += 1; // zero-width safety
    }
  }

  findings.sort((a, b) => a.index - b.index);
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
 * Scans every control's `name`, `description`, `regulatoryContext` and
 * `relatedObligations`. `relatedObligations` are labels for OTHER
 * regimes (Consumer Duty, SM&CR, PRIN/COND/SYSC ...) which genuinely
 * ARE binding on the firm — but the label names the regime, it does
 * not make the FCA item binding, so the scan applies to the label text
 * too and a catalogue author must phrase them as regime references
 * rather than obligations on the FCA theme.
 *
 * MEASURED DEFECT (reviewer critical finding C1, t_045878ac,
 * 2026-12-07): `regulatoryContext` was scanned by NO function in the
 * guard. The catalogue carries a `regulatoryContext` string on every
 * control, and it is AWARE's own paraphrase — so it carries the same
 * risk as `description` and is now scanned. (ADR-089 §D5 treats it as
 * a paraphrase surface.)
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

    // The scanned field set is the UNION of both branches' field sets
    // (t_46868563): `name`, `description`, `regulatoryContext` from the
    // FCA-specific guard, plus `paragraphTheme` from the class-level
    // guard (t_b52e6306). A field set that is not the union is a
    // weakened scan.
    for (const field of GUARDED_CONTROL_FIELDS) {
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
 * The fields of an advisory framework entry that may be emitted to an
 * operator.
 *
 * MEASURED DEFECT (reviewer critical finding C1, t_045878ac,
 * 2026-12-07). The route returned the RAW framework block, and
 * `framework.controls` is the raw catalogue map — so the catalogue's
 * own prose reached the operator beside the SCANNED `advisoryReport.
 * controls`, at HTTP 200, with no error and no caveat attached to that
 * string. `regulatoryContext` was scanned by NO function in the guard,
 * so a `regulatoryContext` reading "REQUIRED regulatory compliance
 * obligation." reached the operator unscanned.
 *
 * The raw block is the load-bearing half of that defect: it defeats any
 * per-field scan added later, because the scan and the leak are on
 * different fields of the SAME object. So the fix is BOTH:
 *
 *   1. the route emits a SANITISED advisory entry — a whitelist of the
 *      framework's own metadata, with NO catalogue prose on it; and
 *   2. `regulatoryContext` joins the scanned field set in the catalogue
 *      scan and in the control renderer, so the field is guarded
 *      wherever it is rendered from.
 *
 * @type {ReadonlyArray<string>}
 */
const ADVISORY_FRAMEWORK_EMITTED_FIELDS = Object.freeze([
  'id',
  'name',
  'version',
  'source',
  'catalogRef',
  'binding',
  'scopeNote',
  'controlIdScheme',
  'controlIdProvenance',
  'awarenessBreakdown',
  'sourceCaveat',
  'attribution',
  'pinDate',
  'sourceVerified'
]);

/**
 * Build the sanitised framework entry for an advisory (Tier D) framework.
 *
 * The result carries the framework's own METADATA — its name, its
 * version, its provenance, its scope note, its ID scheme — and nothing
 * that came from the catalogue. The catalogue's prose reaches the
 * operator through the SCANNED control list, never through this entry.
 *
 * The scope note is asserted to be a disclaimer HERE, at the point it is
 * prepared for emission, so an edited scope note fails loudly rather
 * than being published as a documentary claim (reviewer major finding
 * M3).
 *
 * @param {Object} framework
 * @returns {Object} the sanitised framework entry
 * @throws {AdvisoryGateError}
 */
function sanitiseAdvisoryFrameworkEntry(framework) {
  if (!isAdvisoryFramework(framework)) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.TIER_AB_REFUSED,
      'sanitiseAdvisoryFrameworkEntry requires a framework with binding: "advisory"',
      { subject: String((framework && framework.id) || 'unknown') }
    );
  }

  // R-D1.2: the framework's disclaimer is load-bearing, and "the entry
  // carries the regulator's own disclaimer" must be a STRUCTURAL fact,
  // not a documentary one. (reviewer major finding M3:
  // `assertScopeNoteIsDisclaimer` was exported and never called.)
  //
  // The disclaimer lives on `sourceCaveat` (t_46868563 field-name
  // decision; ADR-089 §D5). The check is RE-POINTED, not loosened: the
  // same clause-level scan decides.
  assertFrameworkDisclaimer(framework, framework.id);

  // The scope note is a COVERAGE statement, not a disclaimer. It is
  // still scanned, because an advisory framework must not make a
  // regulatory claim from any of its own fields — but it is judged by
  // the coverage rule, not the disclaimer rule.
  assertAdvisoryScopeNoteIsCoverage(framework, framework.id);

  const sanitised = {};
  for (const field of ADVISORY_FRAMEWORK_EMITTED_FIELDS) {
    if (framework[field] === undefined) continue;
    sanitised[field] = framework[field];
  }

  // The catalogue's control COUNT is a coverage fact, not prose: it is
  // safe to emit and it is useful. The control OBJECTS are not.
  //
  // The count is taken from the control OBJECTS when the id list is
  // absent or empty — the catalogue card's module may not have landed
  // (the guard must be landable before the catalogue), and a stub
  // catalogue injected by a test replaces `controls` but not
  // `controlIds`. Falling back to the objects keeps the count TRUE
  // rather than reporting a clean zero.
  //
  // The count must describe the catalogue that is ACTUALLY on the
  // framework, not a stale id list. The guard branch took the id list
  // first, with the control objects only as a fallback; that ordering
  // is wrong once a framework carries BOTH (the FCA entry does: 31 ids
  // and 31 controls), because a test that swaps in a stub catalogue
  // replaces `controls` and leaves `controlIds` pointing at the real
  // catalogue — so the count reported 31 for a one-control catalogue.
  //
  // The control OBJECTS are the catalogue. The id list is a convenience
  // projection of them. So the objects are counted first, and the id
  // list is the fallback for a framework whose objects are absent.
  const objectCount = Object.keys(framework.controls || {}).length;
  const controlIds = framework.controlIds;
  const idCount = Array.isArray(controlIds) ? controlIds.length : 0;
  sanitised.controlCount = objectCount > 0 ? objectCount : idCount;

  // Structural, not documentary: the sanitised entry must itself carry
  // no binding language.
  assertAdvisoryRenderingSafe(sanitised, `${framework.id} framework entry`);

  return sanitised;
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

  // FAIL CLOSED on a missing description (MEASURED DEFECT, reviewer
  // minor finding m2, t_045878ac). The same reasoning as the name: the
  // scan skips a non-string, so a control with no `description` was
  // scanned clean on that field and rendered as `description:
  // undefined`. "A missing field is not a clean field" applies to the
  // description exactly as it applied to the name, and the fix is the
  // same: fail closed rather than render a hole.
  if (typeof control.description !== 'string' || control.description.trim().length === 0) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
      `advisory control "${control.id}" has no description; a rendered ` +
        'advisory control must carry its theme description',
      { subject: String(control.id) }
    );
  }
  assertNoBindingLanguage(control.description, `${control.id}.description`);

  // `regulatoryContext` is AWARE's own paraphrase of the regulatory
  // context of the theme (ADR-089 §D5). It is operator-facing and it
  // carries the same risk as the description.
  //
  // MEASURED DEFECT (reviewer critical finding C1, t_045878ac): the
  // field was scanned by NO function in the guard, and it reached the
  // operator unscanned on the route's raw framework block.
  //
  // Unlike `name` and `description`, `regulatoryContext` is LEGITIMATELY
  // OPTIONAL: a theme need not have a regulatory context sentence, and
  // the catalogue's own shape does not require one. So a MISSING
  // `regulatoryContext` is skipped (an absent optional field is not a
  // hole in the operator's view) — but a PRESENT one is scanned. That
  // asymmetry is deliberate and is the answer the reviewer asked for.
  if (typeof control.regulatoryContext === 'string' && control.regulatoryContext.length > 0) {
    assertNoBindingLanguage(
      control.regulatoryContext,
      `${control.id}.regulatoryContext`
    );
  }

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

  // The regulatory context is AWARE's own paraphrase and it is emitted
  // ONLY after the scan above has cleared it (see the C1 note on
  // `regulatoryContext`). It is optional: a theme without one simply
  // does not carry the key.
  if (typeof control.regulatoryContext === 'string' && control.regulatoryContext.length > 0) {
    rendered.regulatoryContext = control.regulatoryContext;
  }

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
 * MEASURED DEFECT (reviewer major finding M2, t_045878ac,
 * 2026-12-07). The comment here used to claim the backstop was
 * "structural — at every point that stamps a Tier A/B status", and
 * that claim was FALSE as written: two of the five stamp sites were
 * BRANCHES with nothing behind them —
 *
 *   - src/compliance/posture-calculator.js — the advisory branch of
 *     `calculateFrameworkPosture`. Ablating ONLY that `if` block gave
 *     the advisory framework `{"score":1,"percentage":100,"status":
 *     "EXCELLENT"}` and inserted it into
 *     `calculateOverallPosture().frameworks` as a SCORING framework.
 *   - src/compliance/framework-mapper.js — the advisory branch of
 *     `generateComplianceMatrix`, which stamped `status:
 *     'IMPLEMENTED'` with no refusal behind it.
 *
 * Both now call `assertTierABAllowed` at the stamp site, so the claim
 * above is true as written. The claim is only true while every stamp
 * site keeps its call: a NEW stamp site must call it too, and the
 * ablation harness is what proves it.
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
 * Sentence boundaries.
 *
 * A sentence is the unit over which a DISCLAIMER's negation may reach.
 * The D2 §1 status sentence is one sentence; a requirement assertion in
 * a LATER sentence is never covered by an earlier sentence's disclaimer.
 *
 * `;` is a sentence boundary because AWARE's own prose joins clauses
 * with semicolons, and a semicolon ends the sentence's negation scope.
 *
 * @type {RegExp}
 */
const SENTENCE_BOUNDARY_PATTERN = /(?<=[.!?])\s+|\n|;/;

/**
 * Clause boundaries — WITHIN a sentence.
 *
 * MEASURED DEFECT (reviewer major finding M1, t_045878ac,
 * 2026-12-07). The exemption used to be applied per SEGMENT, and a
 * segment was split only on `.`/`!`/`?`/`;`/newline. So any OTHER
 * clause-joining punctuation kept the disclaimer clause and the
 * requirement clause in ONE segment, the segment matched a disclaimer
 * shape, and the whole segment was exempt. Measured bypasses, all of
 * which scanned CLEAN:
 *
 *   'This does not create new requirements, and the firm must comply with SM&CR'
 *   'This does not create new requirements, but the firm must comply'
 *   'does not create new requirements - the firm must comply'
 *   'Does not create new requirements: the firm must comply with the rules'
 *   'Does not create new requirements (the firm must comply with SM&CR)'
 *
 * This is not hypothetical for AWARE's own text: the D2 §1 status
 * sentence is comma-joined, so the disclaimer form and the bypass form
 * are the same shape.
 *
 * The split therefore breaks on EVERY clause-joining punctuation AWARE's
 * prose uses: a comma, an em-dash, a spaced hyphen, a colon and an
 * open/close parenthesis, as well as the sentence boundaries.
 *
 * A hyphen WITHOUT surrounding spaces is NOT a boundary, because AWARE's
 * identifiers and prose use them (`FCA-AG-F04`, `non-exhaustive`,
 * `agentic-AI`). A colon is only a boundary when followed by a space,
 * so a URL is not split.
 *
 * The COORDINATING CONJUNCTIONS (`and`, `but`, `or`) are boundaries
 * too, and they are space-delimited so they cannot break a word. They
 * close the last clause-joining shape: "does not create new
 * requirements but the firm must comply" is one clause without them,
 * and the whole-clause coverage rule in `isDisclaimerClause` is the
 * only thing standing between that and a bypass.
 *
 * @type {RegExp}
 */
const CLAUSE_BOUNDARY_PATTERN =
  /,\s+|\s+—\s+|\s+-\s+|:\s+|\(|\)|\s+and\s+|\s+but\s+|\s+or\s+/;

/**
 * The binding terms that are NOUNS naming a regime's obligations rather
 * than asserting an obligation on the firm.
 *
 * `obligat\w*` matches `obligation`, `obligations` (a noun naming what
 * a regime requires) as well as `obligate`/`obligates` (a verb
 * asserting one). Only the noun form is tolerated inside a
 * disclaimer's negation scope; a verb form is a requirement assertion
 * and is always a finding.
 *
 * @type {RegExp}
 */
const OBLIGATION_NOUN_PATTERN = /^(?:[a-z]+\s+)?obligat(ion|ions)?$/i;

/**
 * Split a text into sentences.
 *
 * @param {string} text
 * @returns {Array<string>} non-empty sentences
 */
function splitSentences(text) {
  if (typeof text !== 'string' || text.length === 0) return [];
  return text
    .split(SENTENCE_BOUNDARY_PATTERN)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Split a sentence into the clauses the disclaimer exemption applies to.
 *
 * @param {string} sentence
 * @returns {Array<string>} non-empty clauses
 */
function splitClauses(sentence) {
  if (typeof sentence !== 'string' || sentence.length === 0) return [];
  return sentence
    .split(CLAUSE_BOUNDARY_PATTERN)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Is this clause a DISCLAIMER — a construction that DENIES a requirement?
 *
 * A clause is a disclaimer only when the disclaimer shape covers the
 * WHOLE clause, i.e. nothing outside the matched shape carries binding
 * language. The remainder is checked because a clause can carry a
 * disclaimer shape AND a requirement assertion in the same breath:
 *
 *   'This does not create new requirements and the firm must comply'
 *
 * The shape matches, but the remainder (' and the firm must comply')
 * carries a requirement, so the clause is NOT a disclaimer and the
 * requirement is a finding.
 *
 * @param {string} clause
 * @returns {boolean}
 */
function isDisclaimerClause(clause) {
  if (typeof clause !== 'string' || clause.length === 0) return false;
  for (const re of DISCLAIMER_SHAPES) {
    const m = re.exec(clause);
    if (!m) continue;
    const before = clause.slice(0, m.index);
    const after = clause.slice(m.index + m[0].length);
    if (
      scanBindingLanguage(before).length === 0 &&
      scanBindingLanguage(after).length === 0
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Does this clause ASSERT a requirement?
 *
 * A clause that carries binding language asserts a requirement unless
 * every one of its binding hits is a NOUN naming another regime's
 * obligations (`obligations`). Those appear legitimately inside a
 * disclaimer's negation scope — the D2 §1 sentence says the guidance
 * does not "replace firms' responsibility to meet their legal and
 * regulatory obligations" — while a modal (`must`, `shall`,
 * `mandatory`, `required`) or a verb form (`obligate`, `breach`,
 * `non-compliant`, `binding`) always asserts one.
 *
 * @param {string} clause
 * @returns {boolean}
 */
function clauseAssertsRequirement(clause, options = {}) {
  const hits = scanBindingLanguage(clause, options);
  if (hits.length === 0) return false;
  return hits.some((h) => !OBLIGATION_NOUN_PATTERN.test(h.term));
}

/**
 * Find binding-requirement language in a prose string, CLAUSE by CLAUSE.
 *
 * The exemption is applied PER CLAUSE, and a clause is exempt only when
 * it is verifiably a disclaimer:
 *
 *   1. a clause with no binding language is benign;
 *   2. a clause whose disclaimer shape covers the whole clause is
 *      exempt, and it OPENS a negation scope that covers the clauses it
 *      coordinates in the SAME sentence (the D2 §1 sentence denies
 *      three things in a list, and the list's later members are the
 *      denial, not a new assertion);
 *   3. a clause inside a negation scope whose only binding hits are
 *      obligation NOUNS is exempt;
 *   4. everything else is a finding.
 *
 * The negation scope does NOT cross a sentence boundary: a disclaimer in
 * one sentence never excuses a requirement in the next.
 *
 * MEASURED DEFECT (reviewer major finding M1, t_045878ac): the split
 * used to break only on `.`/`!`/`?`/`;`/newline, so a comma, an
 * em-dash, a colon or an open-paren kept the disclaimer clause and the
 * requirement clause in one segment and exempted both. Five such
 * bypasses scanned CLEAN.
 *
 * @param {string} text
 * @param {string} [path]
 * @returns {Array<{path: string, term: string, text: string}>}
 */
function scanTextBindings(text, path = '$', options = {}) {
  const findings = [];
  if (typeof text !== 'string' || text.length === 0) return findings;

  const sentences = splitSentences(text);
  let clauseIndex = 0;

  for (const sentence of sentences) {
    const clauses = splitClauses(sentence);
    let negationOpen = false;

    for (const clause of clauses) {
      const index = clauseIndex++;
      const hits = scanBindingLanguage(clause, options);

      // A disclaimer clause is exempt, and it opens the negation scope
      // for the clauses it coordinates in this sentence.
      if (isDisclaimerClause(clause)) {
        negationOpen = true;
        continue;
      }

      // Benign prose: no binding language at all.
      if (hits.length === 0) continue;

      // Inside a denial, an obligation NOUN is part of the denial.
      if (negationOpen && !clauseAssertsRequirement(clause, options)) continue;

      // The denial does not reach this clause.
      negationOpen = false;

      for (const h of hits) {
        findings.push({
          path: `${path}#${index}`,
          term: h.term,
          text: clause
        });
      }
    }
  }

  return findings;
}

/**
 * Assert a framework scope note reads as a disclaimer, not a requirement.
 *
 * TRUE only when no clause of the note ASSERTS a requirement. Two things
 * are deliberately allowed:
 *
 *   - a clause with no binding language at all (the real scope note
 *     opens "The FCA's good-practice examples are illustrative and
 *     non-exhaustive" — benign prose, neither a disclaimer nor a
 *     requirement); it can never be a finding, so it cannot make the
 *     note a requirement statement;
 *   - a clause that IS a disclaimer (it names "requirements" and
 *     "obligations" precisely in order to deny them), and the clauses
 *     its denial coordinates inside the same sentence.
 *
 * A clause that ASSERTS a requirement is a finding, so the note is not a
 * disclaimer and is caught.
 *
 * MEASURED DEFECT (t_4989fe9d): this used to be whole-STRING — a note
 * that asserted a requirement AND contained a disclaimer phrase was
 * exempt ENTIRELY.
 *
 * MEASURED DEFECT (reviewer major finding M1, t_045878ac): the segment
 * split broke only on `.`/`!`/`?`/`;`/newline, so a comma, an em-dash,
 * a colon or an open-paren kept the disclaimer clause and the
 * requirement clause in one segment and exempted both. Five measured
 * bypasses scanned CLEAN.
 *
 * @param {string} scopeNote
 * @param {string} [subject]
 * @returns {boolean} true when the note is a disclaimer
 */
function isDisclaimerScopeNote(scopeNote) {
  if (typeof scopeNote !== 'string' || scopeNote.length === 0) return false;
  // The regulatory-claim layer is off here: a disclaimer NAMES
  // obligations and requirements in order to DENY them, and the noun
  // forms of both are in that layer. See `scanBindingLanguage`'s
  // options note (t_46868563).
  return scanTextBindings(scopeNote, '$', { includeRegulatoryClaim: false }).length === 0;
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
      'disclaimer must deny that the guidance creates requirements',
    { subject }
  );
}

/**
 * The framework field that carries the REGULATOR'S OWN DISCLAIMER.
 *
 * FIELD-NAME DECISION (t_46868563, 2026-12-09). The two sides of the FCA
 * merge each put a DIFFERENT string on `scopeNote`:
 *
 *   - the GUARD branch put the regulator's D2 §1 status sentence there;
 *   - the CATALOGUE put a COVERAGE-SCOPE statement there.
 *
 * They do different jobs, so they need two different names. ADR-089 §D5
 * settles it: its field table names `sourceCaveat` as "the FCA-D2 §1
 * status sentence, verbatim", and the coverage doc
 * (docs/compliance/fca-ai-agents.md) already carries it there.
 *
 * So the DISCLAIMER contract moves to `sourceCaveat`, and `scopeNote`
 * keeps the coverage-scope statement.
 *
 * The contract is RE-POINTED, not loosened: the same clause-level scan
 * (`scanTextBindings`) decides, on the same shape, exactly as it did for
 * `scopeNote`. Nothing was made more permissive. What changed is WHICH
 * field the regulator's disclaimer must live on.
 *
 * `scopeNote` is NOT dropped from the guard: it is still scanned, because
 * a coverage-scope statement on an advisory framework must not itself
 * assert a requirement. That check is `assertAdvisoryScopeNoteIsCoverage`,
 * below — it is a DIFFERENT assertion, because a coverage statement is
 * not a disclaimer and judging it as one would be the very mistake this
 * decision fixes.
 */
const ADVISORY_DISCLAIMER_FIELD = 'sourceCaveat';

/**
 * Is this framework's DISCLAIMER field (the regulator's own words) a
 * disclaimer?
 *
 * @param {Object} framework
 * @returns {boolean}
 */
function hasDisclaimerField(framework) {
  if (!framework || typeof framework !== 'object') return false;
  const value = framework[ADVISORY_DISCLAIMER_FIELD];
  return typeof value === 'string' && value.length > 0;
}

/**
 * Assert the framework carries the regulator's disclaimer, and that it
 * reads as one.
 *
 * @param {Object} framework
 * @param {string} [subject]
 * @throws {AdvisoryGateError}
 */
function assertFrameworkDisclaimer(framework, subject = 'framework') {
  const id = (framework && framework.id) || subject;
  if (!hasDisclaimerField(framework)) {
    throw new AdvisoryGateError(
      ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
      `${id} carries no ${ADVISORY_DISCLAIMER_FIELD}; an advisory framework ` +
        'must carry the regulator\'s own disclaimer',
      { subject: `${id}.${ADVISORY_DISCLAIMER_FIELD}` }
    );
  }
  assertScopeNoteIsDisclaimer(
    framework[ADVISORY_DISCLAIMER_FIELD],
    `${id}.${ADVISORY_DISCLAIMER_FIELD}`
  );
}

/**
 * Assert the framework's SCOPE statement does not assert a requirement.
 *
 * This is NOT the disclaimer check. A coverage-scope statement describes
 * what AWARE does and does not cover; the only reason it is scanned at
 * all is that an advisory framework must not make a regulatory claim from
 * any of its own fields. A scope statement that said "the firm must
 * implement every theme" would be a false compliance claim exactly like
 * a binding-language control description.
 *
 * So the scope statement is scanned with the SAME binding-language scan
 * and the SAME disclaimer exemption — but it is NOT required to be a
 * disclaimer, because a coverage statement legitimately has no denial
 * clause to offer.
 *
 * @param {Object} framework
 * @param {string} [subject]
 * @throws {AdvisoryGateError}
 */
function assertAdvisoryScopeNoteIsCoverage(framework, subject = 'framework') {
  const id = (framework && framework.id) || subject;
  const note = framework && framework.scopeNote;
  if (typeof note !== 'string' || note.length === 0) return;

  // `scanTextBindings` applies the disclaimer exemption PER CLAUSE and
  // returns only the clauses that ASSERT a requirement. So a scope
  // statement carrying the standing advisory caveat ("Advisory good
  // practice, not a regulatory requirement") produces NO finding — the
  // caveat denies a requirement and is exempt — while a scope statement
  // that said "the firm must implement every theme" produces one.
  //
  // The exemption is NOT widened here: it is the same per-clause
  // exemption the disclaimer check uses, and a caveat sitting NEXT TO a
  // requirement assertion still does not cover the assertion.
  const findings = scanTextBindings(note);
  if (findings.length === 0) return;
  const offending = findings;

  throw new AdvisoryGateError(
    ADVISORY_ERROR_CODES.VOCABULATION_BREACH,
    `${id}.scopeNote asserts a requirement (${offending
      .map((f) => `"${f.term}"`)
      .join(', ')}); an advisory framework's scope statement must not ` +
      'present a coverage boundary as a regulatory obligation',
    { subject: `${id}.scopeNote`, findings: offending }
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
    // CLAUSE: a disclaimer clause is exempt, an adjacent requirement
    // clause is still a finding.
    //
    // MEASURED DEFECT (reviewer major finding M1, t_045878ac): the
    // clause split broke only on `.`/`!`/`?`/`;`/newline, so a comma, an
    // em-dash, a colon or an open-paren kept the disclaimer clause and
    // the requirement clause in one segment and exempted both. Five
    // measured bypasses scanned CLEAN.
    findings.push(...scanTextBindings(node, path));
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
  REGULATORY_CLAIM_PATTERN,
  ADVISORY_BINDING_VALUES,
  GUARDED_CONTROL_FIELDS,
  ADVISORY_ERROR_CODES,
  ADVISORY_FRAMEWORK_EMITTED_FIELDS,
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
  isDisclaimerClause,
  splitSentences,
  splitClauses,
  scanTextBindings,
  assertScopeNoteIsDisclaimer,
  ADVISORY_DISCLAIMER_FIELD,
  hasDisclaimerField,
  assertFrameworkDisclaimer,
  assertAdvisoryScopeNoteIsCoverage,
  assertProvenanceOnEmittedIds,
  assertReportCarriesCaveat,
  sanitiseAdvisoryFrameworkEntry
};
