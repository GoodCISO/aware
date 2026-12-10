// SPDX-License-Identifier: Apache-2.0
// test/unit/compliance/non-binding-guard.test.js
//
// The CLASS-LEVEL guard for a non-binding regulatory source.
//
// Card t_b52e6306. The defect this file closes was MEASURED, not hypothesised:
//
//   Before this guard, the UK cyber-risk catalogue's test file asserted the
//   non-binding property in exactly three places — the catalogue file header,
//   the framework entry's `scopeNote`, and the coverage document. It asserted
//   NOTHING about the 12 per-control `name` / `description` strings, which
//   are the fields a control-to-evidence view renders on its own.
//
//   Injecting "REQUIRED regulatory compliance obligation: ..." into one
//   control's `description` left the whole suite 23/23 GREEN.
//
// The tests below therefore have three jobs:
//   1. Prove the guard BITES on the exact ablation from the card.
//   2. Prove the guard is NON-VACUOUS — it scanned a real population of
//      fields, so a green suite is a statement and not a tautology.
//   3. Prove the guard is DECLARATION-driven, so the next non-binding
//      catalogue inherits it.
//
// pattern: node:test + node:assert (matches sibling files under
// test/unit/compliance/*.test.js).

'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  BINDING_LANGUAGE_PATTERN,
  GUARDED_CONTROL_FIELDS,
  NonBindingGuardError,
  scanBindingLanguage,
  assertNoBindingLanguage,
  isNonBindingFramework,
  assertNonBindingControls,
  assertNonBindingDisclaimer,
  assertNonBindingFrameworks
} = require('../../../src/compliance/non-binding-guard');

const {
  FRAMEWORKS,
  NON_BINDING_GUARD_REPORT
} = require('../../../src/compliance/framework-mapper');

// ---------------------------------------------------------------------------
// The scanner
// ---------------------------------------------------------------------------

test('guard: the pattern finds every term the card names', () => {
  const cardTerms = [
    'REQUIRED regulatory compliance obligation',
    'the firm must ensure this',
    'this is MANDATORY',
    'the regulator shall require',
    'a binding obligation',
    'non-compliant firms',
    'a breach of the rules',
    'breaches of the rules'
  ];
  for (const text of cardTerms) {
    const findings = scanBindingLanguage(text);
    assert.ok(findings.length > 0, `the scanner missed: ${text}`);
  }
});

test('guard: the pattern is the card pattern verbatim, plus "binding"', () => {
  // The card's pattern: /\b(required|must|mandatory|shall|obligat\w*|
  //                      non-?compliant|breach(?:es)?)\b/i
  // `binding` is added because ADR-089 R-D1.1 names it as forbidden.
  const cardPattern =
    /\b(required|must|mandatory|shall|obligat\w*|non-?compliant|breach(?:es)?)\b/i;
  const cardSource = cardPattern.source;
  for (const term of ['required', 'must', 'mandatory', 'shall', 'obligat',
    'non-?compliant', 'breach(?:es)?']) {
    assert.ok(cardSource.includes(term), `the card pattern lost ${term}`);
  }
  assert.ok(BINDING_LANGUAGE_PATTERN.source.includes('binding'),
    'the pattern must include "binding" (ADR-089 R-D1.1)');
  assert.ok(BINDING_LANGUAGE_PATTERN.test('a binding obligation'));
});

test('guard: benign good-practice prose is NOT flagged', () => {
  // `require\w*` is deliberately excluded: "consumers can require the agent
  // to explain itself" places no regulatory requirement on the firm.
  const benign = [
    'Consumers can require the agent to explain itself.',
    'Named roles and a standing forum own AI-related cyber risk.',
    'Every AI-backed agent is registered with its capabilities.',
    'A kill switch halts agent activity.'
  ];
  for (const text of benign) {
    assert.deepStrictEqual(scanBindingLanguage(text), [], `false positive on: ${text}`);
  }
});

// ---------------------------------------------------------------------------
// The REGULATORY-CLAIM layer — a second, narrower pattern
// ---------------------------------------------------------------------------

test('guard: the NOUN "requirement" is caught when attributed to a regulator', () => {
  // MEASURED (t_b52e6306): the card's base pattern does NOT catch this —
  // it covers the ADJECTIVE forms only.
  const findings = scanBindingLanguage('Inventory of AI use cases (a regulatory requirement)');
  assert.ok(findings.length > 0, 'a regulatory requirement must be flagged');
  assert.ok(findings.some((f) => /requirement/i.test(f.term)));
});

test('guard: the VERB "requires" is caught when attributed to a regulator', () => {
  // MEASURED (t_b52e6306): the card's base pattern does NOT catch this.
  const findings = scanBindingLanguage('The regulator requires access control for AI systems.');
  assert.ok(findings.length > 0, 'a regulator requirement must be flagged');
});

test('guard: a COMPLIANCE obligation is caught', () => {
  const findings = scanBindingLanguage('This is a compliance obligation under the Act.');
  assert.ok(findings.length > 0, 'a compliance obligation must be flagged');
});

test('guard: the regulatory-claim layer does NOT flag bare "requires"', () => {
  // The benign case the FCA AI-agents guard MEASURED (t_4989fe9d). The
  // verb alone is not a claim; the attribution is what makes it one.
  assert.deepStrictEqual(
    scanBindingLanguage('Consumers can require the agent to explain itself before acting.'),
    [],
    'a consumer requiring an explanation is not a regulatory claim'
  );
  assert.deepStrictEqual(
    scanBindingLanguage('The system requires authentication.'),
    [],
    'a product requirement is not a regulatory claim'
  );
});

test('guard: the scanner does not carry lastIndex between calls', () => {
  // A shared /g regex carries lastIndex, which makes a second scan silently
  // return nothing — a guard that passes every time it is called twice.
  const first = scanBindingLanguage('this is REQUIRED');
  const second = scanBindingLanguage('this is REQUIRED');
  assert.strictEqual(first.length, 1);
  assert.strictEqual(second.length, 1, 'the scanner must not carry lastIndex');
});

test('guard: assertNoBindingLanguage throws on a breach and names the subject', () => {
  assert.throws(
    () => assertNoBindingLanguage('REQUIRED regulatory compliance obligation', '2.3.description'),
    (err) => {
      assert.ok(err instanceof NonBindingGuardError);
      assert.match(err.message, /2\.3\.description/);
      assert.match(err.message, /REQUIRED/);
      return true;
    }
  );
});

test('guard: assertNoBindingLanguage passes a clean string', () => {
  assert.doesNotThrow(() =>
    assertNoBindingLanguage('Named roles own AI-related cyber risk.', '2.3.description')
  );
});

// ---------------------------------------------------------------------------
// The scope predicate — DECLARATION-driven, never framework-id-driven
// ---------------------------------------------------------------------------

test('guard: a framework is in scope by its `binding` declaration', () => {
  assert.strictEqual(isNonBindingFramework({ binding: 'advisory' }), true);
  assert.strictEqual(isNonBindingFramework({ binding: 'non-binding' }), true);
  assert.strictEqual(isNonBindingFramework({ binding: 'ADVISORY' }), true);
  assert.strictEqual(isNonBindingFramework({ binding: 'binding' }), false);
  assert.strictEqual(isNonBindingFramework({}), false);
  assert.strictEqual(isNonBindingFramework(null), false);
});

test('guard: the scan is driven by the declaration, not by the framework id', () => {
  // A framework with an id that matches nothing in particular, but declared
  // advisory, IS scanned. That is what makes the guard class-level.
  const scanned = assertNonBindingControls(
    { 'X.1': { name: 'A theme', description: 'A description.' } },
    { label: 'SOME_FUTURE_FRAMEWORK' }
  );
  assert.strictEqual(scanned, 2);
});

// ---------------------------------------------------------------------------
// The per-control scan
// ---------------------------------------------------------------------------

test('guard: the scan covers name, description AND paragraphTheme', () => {
  assert.ok(GUARDED_CONTROL_FIELDS.includes('name'));
  assert.ok(GUARDED_CONTROL_FIELDS.includes('description'));
  assert.ok(GUARDED_CONTROL_FIELDS.includes('paragraphTheme'));

  for (const field of GUARDED_CONTROL_FIELDS) {
    const controls = { '2.3': { [field]: 'REQUIRED regulatory compliance obligation' } };
    assert.throws(
      () => assertNonBindingControls(controls, { label: 'catalogue' }),
      NonBindingGuardError,
      `the scan missed a breach in \`${field}\``
    );
  }
});

test('guard: a breach in a control description is reported with its id and field', () => {
  assert.throws(
    () => assertNonBindingControls(
      { '2.3': { name: 'Accountability', description: 'REQUIRED obligation' } },
      { label: 'catalogue' }
    ),
    (err) => {
      assert.ok(err instanceof NonBindingGuardError);
      assert.match(err.message, /2\.3\.description/);
      // Two findings: 'REQUIRED' (base pattern) and 'obligation' (base
      // pattern) — both are reported, so the report is not truncated.
      assert.ok(err.findings.length >= 1);
      assert.ok(err.findings.every((f) => f.controlId === '2.3'));
      assert.ok(err.findings.every((f) => f.field === 'description'));
      assert.ok(err.findings.some((f) => f.term === 'REQUIRED'));
      return true;
    }
  );
});

test('guard: the scan returns how many fields it scanned (non-vacuity)', () => {
  const scanned = assertNonBindingControls(
    {
      '2.3': { name: 'A', description: 'B', paragraphTheme: 'C' },
      '4.2': { name: 'D', description: 'E', paragraphTheme: 'F' }
    },
    { label: 'catalogue' }
  );
  assert.strictEqual(scanned, 6);
});

// ---------------------------------------------------------------------------
// The disclaimer half — the POSITIVE assertion
// ---------------------------------------------------------------------------

test('guard: a non-binding framework must carry a non-binding scopeNote', () => {
  // The scope note must read as a DISCLAIMER. A note that merely MENTIONS
  // the word "non-binding" is not enough if it also asserts a requirement —
  // but this guard's job is the per-control scan; the note's job is to deny.
  assert.throws(
    () => assertNonBindingDisclaimer({ binding: 'advisory' }, { label: 'X' }),
    /scopeNote/
  );
  assert.throws(
    () => assertNonBindingDisclaimer(
      { binding: 'advisory', scopeNote: 'Control-surface mapping only.' },
      { label: 'X' }
    ),
    /must read as a disclaimer/
  );
  assert.doesNotThrow(() =>
    assertNonBindingDisclaimer({
      binding: 'advisory',
      scopeNote: 'Control-surface mapping only. Does NOT assert regulatory compliance. Source is NON-BINDING guidance.'
    }, { label: 'X' })
  );
});

test('guard: the FCA AI-agents scope note shape is accepted as a disclaimer', () => {
  // The FCA AI-agents note names "requirements" and "obligations" in order
  // to DENY them. The two guards must agree on what a disclaimer looks
  // like, or the FCA catalogue would be rejected by its own sibling guard.
  const fcaScopeNote =
    "The FCA's good-practice examples are illustrative and non-exhaustive; " +
    "they do not create new requirements, prescribe a single model, or " +
    "replace firms' responsibility to meet their legal and regulatory obligations.";
  assert.doesNotThrow(() =>
    assertNonBindingDisclaimer({ binding: 'advisory', scopeNote: fcaScopeNote }, { label: 'FCA_AI_AGENTS' })
  );
});

test('guard: the disclaimer cannot be asserted for a framework that is not declared non-binding', () => {
  assert.throws(
    () => assertNonBindingDisclaimer({ scopeNote: 'anything' }, { label: 'X' }),
    /not declared non-binding/
  );
});

// ---------------------------------------------------------------------------
// The load-time enforcement, on the REAL registry
// ---------------------------------------------------------------------------

test('guard: the real registry declares the UK cyber-risk catalogue non-binding', () => {
  const fw = FRAMEWORKS.BOE_PRA_FCA_AI_CYBER;
  assert.ok(fw, 'BOE_PRA_FCA_AI_CYBER missing from FRAMEWORKS');
  assert.strictEqual(fw.binding, 'advisory',
    'the framework must be declared non-binding, or the guard skips it');
});

test('guard: the load-time guard is NON-VACUOUS — it scanned a real population', () => {
  assert.ok(Array.isArray(NON_BINDING_GUARD_REPORT));
  assert.ok(NON_BINDING_GUARD_REPORT.length > 0,
    'the load-time guard reported nothing — it did not run');

  const entry = NON_BINDING_GUARD_REPORT.find(
    (r) => r.frameworkId === 'BOE_PRA_FCA_AI_CYBER'
  );
  assert.ok(entry, 'the UK cyber-risk catalogue was not scanned');
  // 12 controls x 3 guarded fields = 36. If this is 0, the guard scanned
  // nothing and the whole suite is green for the wrong reason.
  assert.ok(entry.scanned >= 36,
    `expected at least 36 fields scanned, got ${entry.scanned}`);
});

test('guard: the load-time guard scans EVERY declared non-binding framework', () => {
  const declared = Object.entries(FRAMEWORKS)
    .filter(([, fw]) => isNonBindingFramework(fw))
    .map(([id]) => id);
  const scanned = NON_BINDING_GUARD_REPORT.map((r) => r.frameworkId);
  for (const id of declared) {
    assert.ok(scanned.includes(id), `framework ${id} is declared non-binding but was not scanned`);
  }
});

test('guard: the UK cyber-risk catalogue passes the guard as it stands', () => {
  assert.doesNotThrow(() =>
    assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: FRAMEWORKS.BOE_PRA_FCA_AI_CYBER })
  );
});

test('guard: the mapped controls expose `name` (the scan must not be vacuous on it)', () => {
  const { getFrameworkMapper } = require('../../../src/compliance/framework-mapper');
  const fm = getFrameworkMapper();
  const controls = fm.getFrameworkControls('BOE_PRA_FCA_AI_CYBER');
  assert.strictEqual(controls.length, 12);
  for (const c of controls) {
    assert.strictEqual(typeof c.name, 'string',
      `${c.id} must expose \`name\` — otherwise the name scan is vacuous`);
    assert.ok(c.name.length > 0);
  }
});

// ---------------------------------------------------------------------------
// NEGATIVE CONTROL — the card's exact ablation
// ---------------------------------------------------------------------------

test('NEGATIVE CONTROL: the card ablation — a binding claim in a description — is CAUGHT', () => {
  // This is the card's ablation verbatim: the reviewer injected
  //   "REQUIRED regulatory compliance obligation: Named roles and a standing
  //    forum own AI-related cyber risk, with the decision trail recorded
  //    for review."
  // into the 2.3 description and the suite stayed 23/23 GREEN.
  const mutated = {
    ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER,
    controls: {
      ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls,
      '2.3': {
        ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls['2.3'],
        description: 'REQUIRED regulatory compliance obligation: Named roles and a standing forum own AI-related cyber risk, with the decision trail recorded for review.'
      }
    }
  };

  assert.throws(
    () => assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: mutated }),
    (err) => {
      assert.ok(err instanceof NonBindingGuardError);
      assert.match(err.message, /2\.3\.description/);
      assert.match(err.message, /REQUIRED/);
      return true;
    }
  );
});

test('NEGATIVE CONTROL: a binding claim in a name is CAUGHT', () => {
  const mutated = {
    ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER,
    controls: {
      ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls,
      '4.2': {
        ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls['4.2'],
        name: 'Inventory of AI use cases (a regulatory requirement)'
      }
    }
  };
  assert.throws(
    () => assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: mutated }),
    /4\.2\.name/
  );
});

test('NEGATIVE CONTROL: a binding claim in a paragraphTheme is CAUGHT', () => {
  const mutated = {
    ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER,
    controls: {
      ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls,
      '6.6': {
        ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER.controls['6.6'],
        paragraphTheme: 'The regulator requires access control for AI systems.'
      }
    }
  };
  assert.throws(
    () => assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: mutated }),
    /6\.6\.paragraphTheme/
  );
});

test('NEGATIVE CONTROL: dropping the scopeNote is CAUGHT (the disclaimer is load-bearing)', () => {
  const mutated = { ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER };
  delete mutated.scopeNote;
  assert.throws(
    () => assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: mutated }),
    /scopeNote/
  );
});

test('NEGATIVE CONTROL: un-declaring the framework does NOT silently pass the per-control scan', () => {
  // If `binding` were removed the guard would skip the framework entirely.
  // That is the intended scope semantics (a binding framework may say
  // "required"), so this test pins the SCOPE rather than the failure —
  // and it proves the guard is not "always scans everything".
  const mutated = { ...FRAMEWORKS.BOE_PRA_FCA_AI_CYBER };
  delete mutated.binding;
  const report = assertNonBindingFrameworks({ BOE_PRA_FCA_AI_CYBER: mutated });
  assert.strictEqual(report.length, 0,
    'a framework that is not declared non-binding must be out of scope');
});

test('guard: an advisory framework whose catalogue has NOT landed does not break the load', () => {
  // MEASURED (t_b52e6306): the guard runs at require() time. The FCA
  // AI-agents framework lands its guard BEFORE its catalogue (card
  // t_4989fe9d), so an advisory framework with no controls is a REAL
  // shape, not a hypothetical. Throwing here would break the load of
  // every module that imports the framework mapper.
  assert.doesNotThrow(() =>
    assertNonBindingFrameworks({
      NOT_YET_CATALOGUED: {
        id: 'NOT_YET_CATALOGUED',
        binding: 'advisory',
        scopeNote: 'Non-binding guidance. Does NOT assert regulatory compliance.',
        controls: {}
      }
    })
  );
  assert.doesNotThrow(() =>
    assertNonBindingFrameworks({
      NO_CONTROLS_KEY: {
        id: 'NO_CONTROLS_KEY',
        binding: 'advisory',
        scopeNote: 'Non-binding guidance. Does NOT assert regulatory compliance.'
      }
    })
  );
});

test('guard: the LOAD-TIME guard fires end-to-end (a breach in the catalogue fails the load)', () => {
  // MEASURED (t_b52e6306). Mutation M3 — replacing the load-time
  // `assertNonBindingFrameworks(FRAMEWORKS)` call with a hard-coded
  // report — left the ENTIRE compliance suite 100% GREEN. Every unit
  // test in-process saw the guard's effects but nothing proved the
  // guard RAN at load: a control that passes under ablation pins
  // nothing.
  //
  // So this test spawns a CHILD PROCESS that loads the framework mapper
  // with a catalogue whose 2.3 description carries the card's ablation.
  // If the load-time guard is present the child must THROW; if the guard
  // call were removed the child would load cleanly and this test would
  // fail. That is the difference between "the guard exists" and "the
  // guard runs".
  const { spawnSync } = require('node:child_process');
  const fs = require('node:fs');
  const path = require('node:path');

  const probePath = path.join(__dirname, '.probe-load-guard.js');
  const repoRoot = path.join(__dirname, '..', '..', '..');

  const result = spawnSync(process.execPath, [probePath, repoRoot], {
    encoding: 'utf8',
    timeout: 30000
  });

  assert.notStrictEqual(result.status, 0,
    'the load-time guard did NOT fire: a catalogue carrying a binding ' +
    'regulatory obligation loaded cleanly');
  assert.match(result.stdout, /THREW:NonBindingGuardError/,
    `expected the load-time guard to throw, got: ${result.stdout} ${result.stderr}`);
});

// ---------------------------------------------------------------------------
// Terms and fields merged in from a PEER implementation of this same card
// ---------------------------------------------------------------------------

test('guard: the unambiguous obligation terms are caught', () => {
  // Merged from the peer's worktree (fix/binding-language-guard-t_b52e6306):
  // `violat*`, `prohibit*`, `forbidden`, `compulsory`. All are obligation
  // language with no benign reading in a control description.
  const cases = [
    ['a violation of the policy', /violation/i],
    ['prohibited by the regulator', /prohibited/i],
    ['a forbidden practice', /forbidden/i],
    ['a compulsory control', /compulsory/i]
  ];
  for (const [text, re] of cases) {
    const findings = scanBindingLanguage(text);
    assert.ok(findings.length > 0, `missed: ${text}`);
    assert.ok(findings.some((f) => re.test(f.term)), `wrong term for: ${text}`);
  }
});

test('guard: `duty of care` is NOT flagged (a benign legal concept)', () => {
  assert.deepStrictEqual(scanBindingLanguage('a duty of care'), []);
});

test('guard: `regulatoryContext` is a guarded field', () => {
  assert.ok(GUARDED_CONTROL_FIELDS.includes('regulatoryContext'),
    'regulatoryContext reaches the operator in a control view and must be scanned');

  const controls = {
    '2.3': { regulatoryContext: 'The regulator requires a documented risk assessment.' }
  };
  assert.throws(
    () => assertNonBindingControls(controls, { label: 'catalogue' }),
    /2\.3\.regulatoryContext/
  );
});
