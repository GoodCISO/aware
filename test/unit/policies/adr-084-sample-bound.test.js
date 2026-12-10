/**
 * ADR-084's SAMPLE bound, as a falsifiable control.
 *
 * ADR-084 §2.2.3 states the DELTA's guarantee: the delta's type
 * difference is the difference of the two states' type sets. That
 * statement was unqualified, and the qualifier is load-bearing.
 *
 * The type set is collected over the first `MAX_ITEMS` (512) items
 * only, so the "full type set" is the full type set OF THE SAMPLE. A
 * reader who takes "the difference of the two states' full type sets"
 * literally will believe the delta can see a type change anywhere in
 * the state. It cannot: a change beyond item 512 is invisible to the
 * delta, not merely to the digest.
 *
 * That is why this file exists. The prose defect (an unqualified
 * "full") is not detectable by running the module - the module was
 * always right, and the DOCUMENT was wrong. A defect that only a
 * document can exhibit needs a control that reads the document.
 *
 * Two halves, and both are needed:
 *
 *  1. BEHAVIOURAL - the delta is blind beyond the sample. Measured,
 *     not asserted from the source. If this ever goes red, the module
 *     changed and the ADR's §2.2.3 has to be re-stated.
 *
 *  2. DOCUMENTARY - no sentence in ADR-084 or in the verifier's module
 *     may say "full ... type set" without saying "sample" in the same
 *     sentence. This is the class-level guard: it catches the NEXT
 *     §-row, not just the one this card was filed against. The
 *     sibling card `t_9d40c8f5` fixed the same class in §2.2 and
 *     §7.1 and left §2.2.3 untouched, precisely because its body was
 *     scoped to two rows.
 *
 * AND THE NEGATIVE CONTROL: the documentary guard must not be
 * satisfiable by a wording that re-breaks the distinction the section
 * exists to make. §2.2.3 must say BOTH that the difference is over the
 * full set (not over a 64-name projection) AND that the full set is the
 * sample's. A wording that dropped the projection clause would satisfy
 * a naive "does it mention sample" check while destroying the
 * projection-vs-full-set distinction, so the test asserts the
 * projection clause is present too.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const verifier = require('../../../src/policies/effect-verifier');

const { verifyEffect, VerificationOutcome, MAX_ITEMS } = verifier;

const REPO_ROOT = path.resolve(__dirname, '../../..');
const ADR_PATH = path.join(REPO_ROOT, 'docs/adr/ADR-084-aware-effect-verification.md');
const MODULE_PATH = path.join(REPO_ROOT, 'src/policies/effect-verifier.js');

const SAMPLE = 512;

// ---------------------------------------------------------------------------
// Half 1 - BEHAVIOURAL: the delta is blind beyond the sample
// ---------------------------------------------------------------------------

test('the delta sees a type change INSIDE the sample, and misses one BEYOND it', (t) => {
  // `t_ddae3fc0` (fingerprint v2) DELETES the cap. This test describes
  // the CURRENT module; when the cap is gone, the sampled claim the ADR
  // makes no longer describes the module, so the test skips and the ADR
  // is the thing that has to change.
  if (MAX_ITEMS === undefined) {
    t.skip('the sample cap has been removed (fingerprint v2) - the ADR must be re-stated');
    return;
  }

  assert.strictEqual(MAX_ITEMS, SAMPLE,
    'the sample window the ADR states as 512 must not move without the ADR being re-stated');

  // 600 items. The first 512 share one type; the last 88 each have
  // their own. The state holds 89 distinct types, but the SAMPLE holds
  // one.
  const base = [];
  for (let i = 0; i < SAMPLE; i += 1) base.push({ kind: 'common' });
  for (let i = 0; i < 88; i += 1) base.push({ kind: `late${i}` });

  // A change BEYOND the sample window: the last item's type changes.
  const changedBeyond = base.slice();
  changedBeyond[changedBeyond.length - 1] = { kind: 'late0-CHANGED' };

  const beyond = verifyEffect({ before: base, after: changedBeyond });

  assert.strictEqual(beyond.outcome, VerificationOutcome.UNCHANGED,
    'a type change beyond the sample window is invisible to the delta');
  assert.strictEqual(beyond.delta.types_added_count, 0,
    'so the delta reports no type added');
  assert.strictEqual(beyond.delta.types_removed_count, 0,
    'so the delta reports no type removed');

  // A change INSIDE the sample window: the FIRST item's type changes.
  const changedInside = base.slice();
  changedInside[0] = { kind: 'common-CHANGED' };

  const inside = verifyEffect({ before: base, after: changedInside });

  assert.notStrictEqual(inside.outcome, VerificationOutcome.UNCHANGED,
    'a type change inside the sample window IS visible - otherwise the ' +
    'sample bound would not be the only thing limiting the delta');
  assert.strictEqual(inside.delta.types_added_count, 1,
    'and it is reported as exactly one type added');
  // 'common' is still present in the other 511 sampled items, so the
  // type was NOT removed - only added. Asserting the removal count too
  // would pin the fingerprint's de-duplication, which is not what this
  // test is about.
  assert.strictEqual(inside.delta.types_removed_count, 0,
    'and no type was removed, because the old type is still in the sample');
});

// ---------------------------------------------------------------------------
// Half 2 - DOCUMENTARY: the prose must carry the qualifier
// ---------------------------------------------------------------------------

/**
 * Split a document into sentence-ish units.
 *
 * A BLOCK is a paragraph (markdown) or a comment block (source), and a
 * unit is a SENTENCE inside a block. The qualifier has to live in the
 * SAME unit as the claim it qualifies - a qualifier in a neighbouring
 * sentence does not qualify a claim, and that is precisely the shape
 * the original defect had.
 *
 * Wrapping matters: the source wraps its comments at ~70 columns, so a
 * claim and its qualifier are frequently on DIFFERENT physical lines.
 * Splitting on newlines first would therefore flag every wrapped
 * sentence as unqualified - a false green in the other direction (the
 * guard would fire on correct prose). So the text is collapsed to one
 * line per block FIRST, and only then split into sentences.
 *
 * Markdown table rows are their own blocks: a table is one paragraph
 * with no blank lines between its rows, and each row is its own claim.
 */
function units(text) {
  const blocks = text.split(/\n\s*\n/);

  const units = [];
  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length === 0) continue;

    // A table block: each row is its own unit.
    if (lines.every(l => l.startsWith('|'))) {
      units.push(...lines);
      continue;
    }

    // Otherwise: collapse the block to one line, then split into
    // sentences. The block's comment markers stay attached to the
    // first sentence, which does not affect the match.
    const collapsed = lines.join(' ').replace(/\s+/g, ' ').trim();
    units.push(...collapsed.split(/(?<=[.!?:])\s+/).map(u => u.trim()).filter(Boolean));
  }
  return units;
}

/**
 * A unit makes a "full type set" claim if it says "full" or "complete"
 * and it is talking about a type set.
 *
 * The word family is deliberately broader than "full". The original
 * defect said "full", but the module's own docstring makes the SAME
 * claim with a different word - "`a` and `b` are the COMPLETE sorted
 * type sets of the two states" - and a guard that only knew the word
 * "full" would have passed that sentence. A guard that only knows one
 * word is a guard against one typo, not against the claim.
 */
function claimsFullTypeSet(unit) {
  if (!/\b(full|complete)\b/i.test(unit)) return false;
  if (!/type set|full set|the set\b/i.test(unit)) return false;
  return true;
}

function unqualifiedFullTypeSetClaims(text) {
  return units(text).filter(unit =>
    claimsFullTypeSet(unit) && !/sampl/i.test(unit));
}

test('ADR-084 never says "full type set" without saying SAMPLE in the same sentence', () => {
  const adr = fs.readFileSync(ADR_PATH, 'utf8');
  const offenders = unqualifiedFullTypeSetClaims(adr);

  assert.deepStrictEqual(offenders, [],
    'these ADR-084 sentences call a type set "full" without saying it is the ' +
    'SAMPLE\'s set. "Full" is true of the projection (the set is not the ' +
    '64-name projection) and FALSE of the state (the set is collected over ' +
    'the first 512 items only), so an unqualified "full" overstates what the ' +
    'delta can see:\n' + offenders.map(o => '  - ' + o).join('\n'));
});

test('the verifier module never says "full type set" without saying SAMPLE in the same sentence', () => {
  const source = fs.readFileSync(MODULE_PATH, 'utf8');
  const offenders = unqualifiedFullTypeSetClaims(source);

  assert.deepStrictEqual(offenders, [],
    'these module comments call a type set "full" without saying it is the ' +
    'SAMPLE\'s set:\n' + offenders.map(o => '  - ' + o).join('\n'));
});

test('the guard above would CATCH an unqualified claim (the guard is not vacuous)', () => {
  // A guard that cannot fail certifies nothing. This feeds the guard's
  // own detector a sentence of the shape the original defect took and
  // asserts the detector rejects it.
  const claim = "The delta's type difference is the difference of the two states' **full** type sets.";
  assert.ok(claimsFullTypeSet(claim),
    'the detector must recognise the shape of the claim');
  assert.deepStrictEqual(
    unqualifiedFullTypeSetClaims(claim),
    [claim],
    'the detector must reject an unqualified claim');

  // And the qualifier, in the same sentence, must satisfy it.
  const qualified = "The delta's type difference is the difference of the two states' **full sampled** type sets.";
  assert.deepStrictEqual(unqualifiedFullTypeSetClaims(qualified), [],
    'the qualifier must satisfy the detector');
});

// ---------------------------------------------------------------------------
// Half 3 - NEGATIVE CONTROL: the projection distinction must stay sharp
// ---------------------------------------------------------------------------

test('ADR-084 §2.2.3 says BOTH that the difference is over the full set AND that the set is the sample\'s', () => {
  const adr = fs.readFileSync(ADR_PATH, 'utf8');

  // The section, by heading.
  const heading = adr.match(/^### 2\.2\.3 .*$/m);
  assert.ok(heading, 'ADR-084 must still have a §2.2.3');

  const start = adr.indexOf('### 2.2.3');
  const end = adr.indexOf('\n### ', start + 1);
  const section = adr.slice(start, end === -1 ? undefined : end);

  // (a) The SAMPLE qualifier is present. This is the fix.
  assert.ok(/sampl/i.test(section),
    '§2.2.3 must qualify the type set as the SAMPLE\'s');

  // (b) The PROJECTION distinction is still asserted. This is the
  // negative control: a wording that only said "sampled" and dropped
  // "not their 64-name projections" would satisfy (a) while destroying
  // the distinction the section exists to make.
  assert.ok(/not[^.]*64-name projection/i.test(section) ||
            /64-name projection/i.test(section),
    '§2.2.3 must still say the difference is over the full set and NOT over ' +
    'the 64-name projection');

  // (c) Both, in the same sentence - not one in the heading and the
  // other in the body.
  const both = section.split(/(?<=[.!?:])\s+/).find(u =>
    /sampl/i.test(u) && /projection/i.test(u));
  assert.ok(both,
    '§2.2.3 must carry the SAMPLE qualifier and the projection distinction ' +
    'in the SAME sentence, so neither can be read without the other');
});

test('the verifier\'s diffTypeSets docstring carries the SAMPLE qualifier', () => {
  const source = fs.readFileSync(MODULE_PATH, 'utf8');

  const start = source.indexOf('function diffTypeSets');
  assert.ok(start !== -1, 'diffTypeSets must exist');

  // The docstring is the comment block immediately above the function.
  const before = source.slice(0, start);
  const docStart = before.lastIndexOf('/**');
  const docstring = source.slice(docStart, start);

  assert.ok(/sampl/i.test(docstring),
    'the diffTypeSets docstring must say the sets it differences are the ' +
    'SAMPLE\'s - it is the sentence a reader takes as the delta\'s guarantee');

  // The scope must be STATED, not merely implied: the docstring has to
  // name the sample window it is scoped to. A docstring that says
  // "the sample's type sets" without saying WHICH sample leaves the
  // reader to look it up, and the ADR's §2.2.3 states the literal 512.
  assert.ok(/MAX_ITEMS|512/.test(docstring),
    'the diffTypeSets docstring must name the sample window it is scoped ' +
    'to (MAX_ITEMS / 512), so the scope is stated rather than implied');

  // And the projection distinction survives there too.
  assert.ok(/projection/i.test(docstring),
    'the diffTypeSets docstring must still say the sets are not the ' +
    '64-name projections');
});
