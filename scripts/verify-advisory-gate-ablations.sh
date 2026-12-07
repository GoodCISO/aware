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
# Expected: DEFECT 1's tests go red.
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
  /    const segments = splitDisclaimerSegments\(node\);[\s\S]*?\n      \}\);\n      return findings;/,
  `    if (isDisclaimerScopeNote(node)) return findings;
    for (const f of scanBindingLanguage(node)) {
      findings.push({ path, term: f.term, text: node });
    }
    return findings;`);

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
s = s.replace(
  /(\n\s+category: ctrlId,\n)(\s+)name: ctrl\.name,\n(\s+categoryName: ctrl\.name,)/,
  '$1$3');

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

s = s.replace(
  /  \/not\\s\+a\\s\+regulatory\\s\+requirement\/i\n\]/,
  `  /not\\s+a\\s+regulatory\\s+requirement/i,
  /advisory\\s+good\\s+practice/i
]`);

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
