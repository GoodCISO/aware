#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# scripts/verify-advisory-gate-ablations.sh
#
# t_4989fe9d — the ABLATION harness for the Tier D advisory gate.
#
# WHY THIS FILE EXISTS. The guard as first landed was GREEN and shipped
# five measurable defects. Each defect was reachable with one extra
# clause, and each is now closed. A fix that is not ablated is a fix
# nobody has proved works: the suite may be green for a reason that has
# nothing to do with the fix.
#
# This harness ablates EACH fix in turn — mutating the CONTROL FLOW, not
# the data (P178) — and asserts the suite goes RED. A fix whose
# ablation leaves the suite green is a VACUOUS fix and this harness
# fails.
#
# METHOD. Every ablation is a mutation of the shipped source, applied to
# a COPY of the repo, so the working tree is never mutated. The suite is
# run with the repo's own node against the mutated copy.
#
# Exit 0 = every ablation turned the suite red. Exit 1 = at least one
# ablation left it green, i.e. that fix pins nothing.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_FILE="test/unit/compliance/advisory-gate.test.js"

PASSED=0
FAILED=0
RESULTS=""

# run_suite <dir> -> prints "GREEN" or "RED"
run_suite() {
  local dir="$1"
  if (cd "$dir" && node --test "$TEST_FILE" > /tmp/abl-suite.log 2>&1); then
    echo GREEN
  else
    echo RED
  fi
}

# ablation <name> <file> <python-mutation-expr-file>
# The mutation is applied with node, to a fresh copy of the repo.
ablation() {
  local name="$1"; shift
  local file="$1"; shift
  local script="$1"; shift

  local work
  work="$(mktemp -d)"

  # Copy the repo, excluding the heavy and irrelevant directories.
  rsync -a --quiet \
    --exclude 'node_modules' \
    --exclude '.git' \
    --exclude 'coverage' \
    "$REPO_ROOT/" "$work/"

  # The suite needs node_modules; symlink the original's.
  ln -s "$REPO_ROOT/node_modules" "$work/node_modules"

  # Apply the mutation. The script receives the file path as argv[2].
  if ! (cd "$work" && node "$script" "$work/$file"); then
    echo "[abl] FAIL: $name — the mutation could not be applied (test broken?)"
    rm -rf "$work"
    FAILED=$((FAILED + 1))
    RESULTS="${RESULTS}FAIL  $name (mutation failed to apply)\n"
    return
  fi

  # The mutation must actually have changed the file — a mutation that
  # changes no bytes leaves the suite correctly green and proves
  # nothing (P177).
  if diff -q "$REPO_ROOT/$file" "$work/$file" > /dev/null 2>&1; then
    echo "[abl] FAIL: $name — the mutation changed NOTHING. A no-op mutation proves nothing."
    rm -rf "$work"
    FAILED=$((FAILED + 1))
    RESULTS="${RESULTS}FAIL  $name (mutation was a no-op)\n"
    return
  fi

  local verdict
  verdict="$(run_suite "$work")"

  if [ "$verdict" = "RED" ]; then
    echo "[abl] ok: $name — the suite went RED when the fix was ablated"
    PASSED=$((PASSED + 1))
    RESULTS="${RESULTS}ok    $name\n"
  else
    echo "[abl] FAIL: $name — the suite stayed GREEN with the fix removed."
    echo "[abl]       The control passes both ways and pins NOTHING."
    FAILED=$((FAILED + 1))
    RESULTS="${RESULTS}FAIL  $name (suite stayed green)\n"
  fi

  rm -rf "$work"
}

mkdir -p /tmp/abl-mutations

# ---------------------------------------------------------------------------
# ABLATION 1 — the per-segment disclaimer exemption.
#
# Revert `isDisclaimerScopeNote` and `scanRenderedBindingLanguage` to the
# whole-STRING exemption: a string containing ANY disclaimer shape is
# skipped entirely.
#
# MEASURED (t_045878ac): the original abl1 mutated
# `splitDisclaimerSegments`, which no longer exists — the exemption is
# now applied PER CLAUSE, not per segment. The mutation is rewritten
# against the CURRENT shape: the clause split and the whole-string
# exemption are both removed.
#
# Expected: DEFECT 1's tests and M1's bypass tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl1.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// Revert isDisclaimerScopeNote to whole-string.
s = s.replace(
  /function isDisclaimerScopeNote\(scopeNote\) \{[\s\S]*?\n\}/,
  `function isDisclaimerScopeNote(scopeNote) {
  if (typeof scopeNote !== 'string' || scopeNote.length === 0) return false;
  return DISCLAIMER_SHAPES.some((re) => re.test(scopeNote));
}`);

// Revert the render scan to whole-string exemption.
s = s.replace(
  /    findings\.push\(\.\.\.scanTextBindings\(node, path\)\);/,
  `    if (isDisclaimerScopeNote(node)) return findings;
    for (const f of scanBindingLanguage(node)) {
      findings.push({ path, term: f.term, text: node });
    }`);

if (s === before) { console.error('abl1: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 2 — the structural Tier A/B refusal.
#
# Remove the `assertTierABAllowed` call from the report generator and
# the API route, and neuter the function itself. This is the ORIGINAL
# shape: a branch, with nothing behind it.
#
# Expected: DEFECT 2's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl2.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// Neuter assertTierABAllowed itself.
s = s.replace(
  /function assertTierABAllowed\(framework, context = 'Tier A\/B render'\) \{[\s\S]*?\n\}/,
  `function assertTierABAllowed(framework, context = 'Tier A/B render') {
  return;
}`);

if (s === before) { console.error('abl2: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 3 — the `name` on an advisory control.
#
# Remove `name: ctrl.name` from the mapper's FCA_AI_AGENTS branch, and
# remove the fail-closed name check from the renderer.
#
# Expected: DEFECT 3's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl3.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// Drop `name: ctrl.name` from the FCA_AI_AGENTS mapper branch.
// Drop the `name: ctrl.name` line from the FCA_AI_AGENTS mapper branch.
// The comment block between `category: ctrlId,` and `name: ctrl.name,`
// is matched loosely so the mutation does not depend on the comment's
// wording (P177: a mutation that fails to apply is a false green).
s = s.replace(
  /(\n\s+category: ctrlId,\n(?:\s*\/\/[\s\S]*?\n)?\s+)name: ctrl\.name,\n(\s+categoryName: ctrl\.name,)/,
  '$1$2');

if (s === before) { console.error('abl3: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 4 — the advisory branch of the compliance matrix.
#
# Remove the advisory branch, so every framework gets
# `status: 'IMPLEMENTED'` as before.
#
# Expected: DEFECT 4's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl4.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// MEASURED (t_4989fe9d): this regex was written against a shape the
// source never had — it expected `});` where the source ends the
// assignment with `};`. It therefore matched NOTHING, and the harness's
// own "the mutation could not be applied" check caught it. A harness
// that silently no-ops would have reported a false green.
s = s.replace(
  /        if \(isAdvisoryFramework\(framework\)\) \{\n          matrix\[componentId\]\[frameworkId\] = \{[\s\S]*?\n          \};\n          continue;\n        \}\n\n/,
  '');

if (s === before) { console.error('abl4: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 5 — the posture's delegation to renderAdvisoryControl.
#
# Restore the hand-built posture theme object, which copies
# `control.description` across with no scan.
#
# Expected: DEFECT 5's tests go red (and the D6 posture test with it).
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl5.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /      const rendered = renderAdvisoryControl\(framework, control, \{\n        assessment: assessment \|\| null\n      \}\);\n\n      return \{\n        \.\.\.rendered,\n        coverage: awareness\n      \};/,
  `      return {
        id: control.id,
        name: control.name,
        description: control.description,
        advisoryTerm: advisoryTermForControl(control),
        status: ADVISORY_STATUS_TERM,
        coverage: awareness,
        polarity: control.polarity || null,
        provenance: AWARE_MINTED_PROVENANCE,
        evidence: assessment && Array.isArray(assessment.evidence) ? assessment.evidence : []
      };`);

if (s === before) { console.error('abl5: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 6 — the bare-phrase disclaimer bypass.
#
# Re-add `/advisory\s+good\s+practice/i` to DISCLAIMER_SHAPES. This is
# the reviewer's MUST-FIX 2: a PHRASE match that exempts any string
# containing it from the scan entirely.
#
# Expected: DEFECT 6's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl6.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// MEASURED (t_045878ac): the ORIGINAL abl6 only re-added the bare
// phrase, and that mutation became a NO-OP once the clause granularity
// landed — the phrase alone no longer exempts anything, so the suite
// stayed GREEN. A vacuous ablation is not a green fix.
//
// The bare-phrase bypass needs BOTH mechanisms to be exploitable:
//   (a) the WHOLE-STRING exemption — a disclaimer shape ANYWHERE in
//       the string exempts the whole string; and
//   (b) the bare phrase itself — a shape that merely NAMES the
//       framework's register rather than denying a requirement.
//
// With the clause-level granularity in place, (a) alone no longer
// exempts a different clause, so the mutation restores (a) as well.
//
// MEASURED: with both restored, 'REQUIRED regulatory compliance
// obligation (advisory good practice)' scans CLEAN again — the exact
// bypass the reviewer's MUST-FIX 2 closed.
//
// The mutation is done by INDEX, not by regex: the shape of the source
// changes with every refactor, and an ablation that silently fails to
// apply is a false green (P177).
//
// 1. Re-add the bare phrase to DISCLAIMER_SHAPES.
const SHAPES_TAIL = '  /not' + String.fromCharCode(92) + 's+a' + String.fromCharCode(92) +
  's+regulatory' + String.fromCharCode(92) + 's+requirement/i' + String.fromCharCode(10) + ']);';
const shapesAt = s.indexOf(SHAPES_TAIL);
if (shapesAt === -1) {
  console.error('abl6: the DISCLAIMER_SHAPES tail was not found');
  process.exit(2);
}
const BARE = '  /advisory' + String.fromCharCode(92) + 's+good' + String.fromCharCode(92) +
  's+practice/i';
s = s.slice(0, shapesAt) +
  '  /not' + String.fromCharCode(92) + 's+a' + String.fromCharCode(92) +
  's+regulatory' + String.fromCharCode(92) + 's+requirement/i,' + String.fromCharCode(10) +
  BARE + String.fromCharCode(10) + ']);' +
  s.slice(shapesAt + SHAPES_TAIL.length);

// 2. Restore the WHOLE-STRING exemption in the render scan.
const SCAN = '    findings.push(...scanTextBindings(node, path));';
const scanAt = s.indexOf(SCAN);
if (scanAt === -1) {
  console.error('abl6: the render-scan call was not found');
  process.exit(2);
}
s = s.slice(0, scanAt) +
  '    if (DISCLAIMER_SHAPES.some((re) => re.test(node))) return findings;' +
  String.fromCharCode(10) +
  '    for (const f of scanBindingLanguage(node)) {' +
  String.fromCharCode(10) +
  '      findings.push({ path, term: f.term, text: node });' +
  String.fromCharCode(10) +
  '    }' +
  s.slice(scanAt + SCAN.length);

if (s === before) { console.error('abl6: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 7 — the assessment EVIDENCE scan.
#
# Remove the evidence scan from renderAdvisoryControl. Evidence is
# free-form assessor text and is operator-facing on the control row.
#
# Expected: DEFECT 6's evidence test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl7.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /  const evidence = options\.assessment && Array\.isArray\(options\.assessment\.evidence\)\n    \? options\.assessment\.evidence\n    : \[\];\n  evidence\.forEach\(\(value, i\) => \{\n    if \(typeof value !== 'string' \|\| value\.length === 0\) return;\n    assertNoBindingLanguage\(value, `\$\{control\.id\}\.evidence\[\$\{i\}\]`\);\n  \}\);/,
  '  // ablated: the evidence scan is removed');

if (s === before) { console.error('abl7: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 8 — the catalogue LOAD status surface.
#
# Remove `catalogueStatus` from the advisory report. A catalogue that
# failed to load then renders as a clean zero.
#
# Expected: DEFECT 7's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl8.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /      catalogueStatus: this\.frameworkMapper\.getAdvisoryCatalogueStatus\(\),\n/,
  '');

if (s === before) { console.error('abl8: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 9 — the `binding` term in the pattern.
#
# Remove `binding` from BINDING_LANGUAGE_PATTERN. ADR-089 R-D1.1 names
# it as a forbidden term; the card's original pattern omitted it.
#
# Expected: the "binding is caught" test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl9.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /\|breach\(\?:es\)\?\|binding\)/,
  '|breach(?:es)?)');

if (s === before) { console.error('abl9: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 10 — the FAIL-CLOSED name check.
#
# Remove the "a control with no name is refused" check. With `name`
# absent, the name scan was vacuous on the surface the operator reads.
#
# Expected: DEFECT 3's tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl10.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /  if \(typeof control\.name !== 'string' \|\| control\.name\.trim\(\)\.length === 0\) \{[\s\S]*?\n  \}\n/,
  '');

if (s === before) { console.error('abl10: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 11 — the CLAUSE split (reviewer major finding M1).
#
# Revert the clause boundary pattern so that NO clause-joining
# punctuation breaks a sentence: a comma, an em-dash, a spaced hyphen,
# a colon and an open-paren then keep the disclaimer clause and the
# requirement clause in ONE segment, and the segment matches a
# disclaimer shape, so the whole segment is exempt.
#
# Expected: M1's five measured bypasses go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl11.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// MEASURED (t_045878ac): the ORIGINAL abl11's regex no longer matched
// after the pattern was reformatted onto two lines, so the mutation
// FAILED TO APPLY — and the harness reported that as a FAIL, correctly.
//
// The mutation is now done by INDEX, not by regex: the shape of the
// source changes with every refactor, and an ablation that silently
// fails to apply is a false green (P177).
//
// The clause boundary pattern is what makes a comma / em-dash / colon
// / open-paren / coordinating conjunction separate the disclaimer
// clause from the requirement clause. Replacing it with a pattern that
// matches nothing restores the coarse split.
const ANCHOR = 'const CLAUSE_BOUNDARY_PATTERN =';
const start = s.indexOf(ANCHOR);
if (start === -1) {
  console.error('abl11: anchor not found');
  process.exit(2);
}
const declEnd = s.indexOf(';', start);
if (declEnd === -1) {
  console.error('abl11: could not delimit the declaration');
  process.exit(2);
}
s = s.slice(0, start) +
  'const CLAUSE_BOUNDARY_PATTERN =\n  /NEVER_MATCHES_A_CLAUSE_BOUNDARY/;' +
  s.slice(declEnd + 1);

if (s === before) { console.error('abl11: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 12 — the `regulatoryContext` scan in the RENDERER.
#
# Remove the regulatoryContext scan from renderAdvisoryControl. The
# field is AWARE's own paraphrase and it is operator-facing.
#
# Expected: C1's renderer test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl12.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /  if \(typeof control\.regulatoryContext === 'string' && control\.regulatoryContext\.length > 0\) \{\n    assertNoBindingLanguage\(\n      control\.regulatoryContext,\n      `\$\{control\.id\}\.regulatoryContext`\n    \);\n  \}\n/,
  '  // ablated: the regulatoryContext scan is removed\n');

if (s === before) { console.error('abl12: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 13 — the `regulatoryContext` scan in the CATALOGUE scan.
#
# Remove `regulatoryContext` from the scanned field set in
# assertCatalogueAdvisoryVocabulary.
#
# Expected: C1's catalogue-scan test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl13.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// The scanned field set is now the shared GUARDED_CONTROL_FIELDS constant
// (the union of both branches' field sets, t_46868563). Remove
// 'regulatoryContext' from it, so the catalogue scan stops covering the
// field the re-review's critical finding (C1) was about.
s = s.replace(
  /const GUARDED_CONTROL_FIELDS = Object\.freeze\(\[\n  'name',\n  'description',\n  'paragraphTheme',\n  'regulatoryContext'\n\]\);/,
  `const GUARDED_CONTROL_FIELDS = Object.freeze([\n  'name',\n  'description',\n  'paragraphTheme'\n]);`);

if (s === before) { console.error('abl13: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 14 — the SANITISED framework entry on the route.
#
# Make the route emit the RAW framework block again. This is the
# load-bearing half of C1: the raw block defeats any per-field scan,
# because the scan and the leak sit on different fields of the SAME
# object.
#
# Expected: C1's served-response tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl14.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /        framework: advisoryFramework,/,
  `        framework,`);

if (s === before) { console.error('abl14: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 15 — the POSTURE stamp backstop (reviewer major finding M2).
#
# Remove the `assertTierABAllowed` call from calculateFrameworkPosture.
# The advisory branch stays, so the branch still works — but nothing
# stands behind it, which is exactly the shape the reviewer measured.
#
# Expected: M2's posture test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl15.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /    assertTierABAllowed\(framework, 'calculateTierABPosture'\);\n/,
  '');

if (s === before) { console.error('abl15: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 16 — the MATRIX stamp backstop (reviewer major finding M2).
#
# Remove the `assertTierABAllowed` call from generateComplianceMatrix.
#
# Expected: M2's matrix test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl16.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /    assertTierABAllowed\(framework, 'stampTierABMatrixRow'\);\n/,
  '');

if (s === before) { console.error('abl16: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 17 — the SCOPE-NOTE assertion (reviewer major finding M3).
#
# Remove the `assertScopeNoteIsDisclaimer` call from
# sanitiseAdvisoryFrameworkEntry. "The scope note is a disclaimer" then
# becomes a documentary claim again — the assertion exists and is never
# invoked, which is the exact state the reviewer measured.
#
# Expected: M3's scope-note test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl17.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// MEASURED (t_045878ac): the ORIGINAL abl17 removed the scope-note
// assertion from the SANITISER and the suite stayed GREEN — the generic
// render scan caught the same string and threw the same error CODE, so
// the assertion pinned nothing.
//
// The assertion that is now load-bearing is the one in the MAPPER's
// LOAD-TIME check (src/compliance/framework-mapper.js), and the test
// pins the error SUBJECT. So this mutation targets the MAPPER.
//
// The mutation is done by INDEX, not by regex (P177: a mutation that
// fails to apply is a false green).
// The disclaimer assertion at LOAD now lives in
// `assertFrameworkDisclaimer` (t_46868563: the regulator's disclaimer
// moved to `sourceCaveat`). Remove the CALL, so the assertion exists
// and is never invoked — the exact state the reviewer measured.
const ANCHOR = '      assertFrameworkDisclaimer(framework, framework.id);';
const start = s.indexOf(ANCHOR);
if (start === -1) {
  console.error('abl17: anchor not found');
  process.exit(2);
}
s = s.slice(0, start) +
  '      // ablated: the load-time disclaimer assertion is removed' +
  s.slice(start + ANCHOR.length);

if (s === before) { console.error('abl17: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 18 — the GAP-REPORT caveat (reviewer minor finding m1).
#
# Remove the advisory caveat from generateGapStatusReport. A gap report
# citing FCA_AI_AGENTS then renders a CRITICAL-severity row for an FCA
# theme with nothing saying the framework is advisory.
#
# Expected: m1's gap-report test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl18.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /    if \(advisoryCited\.length > 0\) \{\n      report\.advisoryFrameworks = advisoryCited;\n      report\.caveat = ADVISORY_CAVEAT;\n/,
  `    if (advisoryCited.length > 0) {
      report.advisoryFrameworks = advisoryCited;
`);

if (s === before) { console.error('abl18: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 19 — the FAIL-CLOSED description check (reviewer minor
# finding m2).
#
# Remove the "a control with no description is refused" check. The
# description scan then skips a missing field and the control renders
# with `description: undefined` — the same hole the name check closed.
#
# Expected: m2's description tests go red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl19.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

s = s.replace(
  /  if \(typeof control\.description !== 'string' \|\| control\.description\.trim\(\)\.length === 0\) \{[\s\S]*?\n  \}\n/,
  '');

if (s === before) { console.error('abl19: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

# ---------------------------------------------------------------------------
# ABLATION 20 — the SANITISER's scope-note assertion (M3, second half).
#
# Remove the scope-note disclaimer assertion from
# `sanitiseAdvisoryFrameworkEntry`. The generic render scan still
# catches a scope note that ASSERTS a requirement, so this control is
# only distinguishable by the error SUBJECT — which is what the test
# now asserts.
#
# Expected: M3's emission test goes red.
# ---------------------------------------------------------------------------
cat > /tmp/abl-mutations/abl20.js <<'MUT'
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
const before = s;

// The sanitiser's disclaimer assertion is now `assertFrameworkDisclaimer`
// (the disclaimer moved to `sourceCaveat`, t_46868563). Remove the CALL:
// the assertion exists and is never invoked at the point of emission.
s = s.replace(
  /  assertFrameworkDisclaimer\(framework, framework\.id\);/,
  '  // ablated: the sanitiser disclaimer assertion is removed');

if (s === before) { console.error('abl20: no replacement made'); process.exit(2); }
fs.writeFileSync(p, s);
MUT

echo
echo "=== ABLATION HARNESS: every fix must turn the suite RED when removed ==="
echo

ablation "ABLATION 1: per-segment disclaimer exemption" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl1.js

ablation "ABLATION 2: structural Tier A/B refusal (assertTierABAllowed)" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl2.js

ablation "ABLATION 3: the theme name on an advisory control" \
  "src/compliance/framework-mapper.js" /tmp/abl-mutations/abl3.js

ablation "ABLATION 4: the advisory compliance-matrix branch" \
  "src/compliance/framework-mapper.js" /tmp/abl-mutations/abl4.js

ablation "ABLATION 5: the posture's delegation to renderAdvisoryControl" \
  "src/compliance/posture-calculator.js" /tmp/abl-mutations/abl5.js

ablation "ABLATION 6: the bare-phrase disclaimer bypass" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl6.js

ablation "ABLATION 7: the assessment EVIDENCE scan" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl7.js

ablation "ABLATION 8: the catalogue LOAD status surface" \
  "src/compliance/report-generator.js" /tmp/abl-mutations/abl8.js

ablation "ABLATION 9: the 'binding' term in the pattern" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl9.js

ablation "ABLATION 10: the fail-closed NAME check" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl10.js

ablation "ABLATION 11: the CLAUSE split (M1 bypasses)" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl11.js

ablation "ABLATION 12: the regulatoryContext scan in the RENDERER" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl12.js

ablation "ABLATION 13: the regulatoryContext scan in the CATALOGUE scan" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl13.js

ablation "ABLATION 14: the SANITISED framework entry on the ROUTE" \
  "src/api/routes/compliance.js" /tmp/abl-mutations/abl14.js

ablation "ABLATION 15: the POSTURE stamp backstop (M2)" \
  "src/compliance/posture-calculator.js" /tmp/abl-mutations/abl15.js

ablation "ABLATION 16: the MATRIX stamp backstop (M2)" \
  "src/compliance/framework-mapper.js" /tmp/abl-mutations/abl16.js

ablation "ABLATION 17: the LOAD-TIME scope-note assertion (M3)" \
  "src/compliance/framework-mapper.js" /tmp/abl-mutations/abl17.js

ablation "ABLATION 18: the GAP-REPORT caveat (m1)" \
  "src/compliance/report-generator.js" /tmp/abl-mutations/abl18.js

ablation "ABLATION 19: the fail-closed DESCRIPTION check (m2)" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl19.js

ablation "ABLATION 20: the SANITISER scope-note assertion (M3)" \
  "src/compliance/advisory-gate.js" /tmp/abl-mutations/abl20.js

echo
echo "=== ABLATION SUMMARY ==="
printf "%b" "$RESULTS"
echo "passed: $PASSED   failed: $FAILED"

if [ "$FAILED" -ne 0 ]; then
  echo
  echo "[abl] FAIL: at least one ablation left the suite green. That fix pins nothing."
  exit 1
fi

echo
echo "[abl] PASS: every fix turns the suite red when removed. Each one pins something."
