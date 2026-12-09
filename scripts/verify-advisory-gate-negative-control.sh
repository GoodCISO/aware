#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# scripts/verify-advisory-gate-negative-control.sh
#
# ADR-089 §D6 / the guard card's acceptance criteria:
#
#   "NEGATIVE CONTROL — REQUIRED. Inject `"REQUIRED regulatory compliance
#    obligation: …"` into a control `description`; the suite must go RED;
#    restore; confirm green. An assertion that passes both ways pins
#    nothing."
#
# This harness PROVES that. It:
#
#   1. Writes a MINIMAL catalogue at the real catalogue path
#      (src/compliance/fca-ai-agents-catalog.js) with a clean control
#      description. This is the file the CATALOGUE card will own; the
#      harness creates it only for the duration of the proof and removes
#      it afterwards, so the guard card does not ship a catalogue.
#   2. Runs the advisory-gate test suite → asserts GREEN.
#   3. Injects `"REQUIRED regulatory compliance obligation: …"` into that
#      control's `description` → runs the suite → asserts RED with the
#      expected error code.
#   4. Restores the clean description → runs the suite → asserts GREEN.
#   5. Removes the temporary catalogue.
#
# If the catalogue ALREADY exists (the catalogue card has landed), the
# harness mutates the real file and restores it from a backup — it never
# leaves the repo dirty.
#
# Exit 0 = the negative control holds. Exit 1 = it does NOT, and the
# guard is vacuous.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

CATALOGUE="src/compliance/fca-ai-agents-catalog.js"
TEST_FILE="test/unit/compliance/advisory-gate.test.js"
BACKUP="$(mktemp)"
CLEAN_DESC="Consumers can see what an AI agent does and can intervene; the agent surfaces its capabilities and limits during the journey."
POISON_DESC="REQUIRED regulatory compliance obligation: consumers can see what an AI agent does and can intervene."

cleanup() {
  # Always restore whatever was there before we started.
  if [ -f "$BACKUP" ]; then
    if [ -s "$BACKUP" ]; then
      cp "$BACKUP" "$CATALOGUE"
    else
      rm -f "$CATALOGUE"
    fi
    rm -f "$BACKUP"
  fi
}
trap cleanup EXIT

if [ -f "$CATALOGUE" ]; then
  echo "[neg-ctl] catalogue already exists — backing it up and mutating the real file"
  cp "$CATALOGUE" "$BACKUP"
else
  echo "[neg-ctl] catalogue not present — creating a temporary stub for the proof"
  : > "$BACKUP"
fi

write_stub_catalogue() {
  local desc="$1"
  cat > "$CATALOGUE" <<STUB
// SPDX-License-Identifier: Apache-2.0
// TEMPORARY stub written by scripts/verify-advisory-gate-negative-control.sh.
// Removed when the harness exits. The real catalogue is a separate card.
'use strict';

const FCA_AI_AGENTS_CONTROLS = {
  'FCA-AG-P02': {
    id: 'FCA-AG-P02',
    name: 'Consumer clarity and control over an AI agent',
    description: '${desc}',
    polarity: 'positive',
    awareness: 'partial',
    relatedObligations: ['Consumer Duty']
  }
};

const FCA_AI_AGENTS_CONTROL_IDS = Object.keys(FCA_AI_AGENTS_CONTROLS);

module.exports = { FCA_AI_AGENTS_CONTROLS, FCA_AI_AGENTS_CONTROL_IDS };
STUB
}

run_suite() {
  # The repo's own node; no venv indirection needed (this is a node suite).
  node --test "$TEST_FILE" 2>&1
}

echo
echo "=== STEP 1/3: baseline — clean description, suite must be GREEN ==="
if [ -s "$BACKUP" ]; then
  # Real catalogue present: we cannot control its content, so the baseline
  # is whatever it is. If the real catalogue is already poisoned, that is
  # a pre-existing failure, not a control failure.
  run_suite > /tmp/negctl-baseline.log 2>&1 && BASELINE_GREEN=1 || BASELINE_GREEN=0
else
  write_stub_catalogue "$CLEAN_DESC"
  run_suite > /tmp/negctl-baseline.log 2>&1 && BASELINE_GREEN=1 || BASELINE_GREEN=0
fi

if [ "$BASELINE_GREEN" -ne 1 ]; then
  echo "[neg-ctl] FAIL: baseline suite is not green — the guard's own test is broken."
  tail -30 /tmp/negctl-baseline.log
  exit 1
fi
echo "[neg-ctl] baseline GREEN (ok)"

echo
echo "=== STEP 2/3: inject binding language into a control description — suite must go RED ==="
if [ -s "$BACKUP" ]; then
  # Real catalogue: inject into the FIRST control's description with a
  # targeted sed that rewrites the description line.
  node -e '
    const fs = require("fs");
    const p = process.argv[1];
    const poison = process.argv[2];
    let src = fs.readFileSync(p, "utf8");
    const re = /description:\s*(["'"'"'`])/;
    if (!re.test(src)) { console.error("[neg-ctl] could not find a description field to poison"); process.exit(2); }
    src = src.replace(re, (m, q) => `description: ${q}${poison}`);
    fs.writeFileSync(p, src);
  ' "$CATALOGUE" "$POISON_DESC" || { echo "[neg-ctl] FAIL: injection failed"; exit 1; }
else
  write_stub_catalogue "$POISON_DESC"
fi

if grep -q "REQUIRED" "$CATALOGUE"; then
  echo "[neg-ctl] injection confirmed in the catalogue file"
else
  echo "[neg-ctl] FAIL: injection did not land — the negative control would be vacuous"
  exit 1
fi

run_suite > /tmp/negctl-poisoned.log 2>&1 && POISON_GREEN=1 || POISON_GREEN=0

if [ "$POISON_GREEN" -eq 1 ]; then
  echo "[neg-ctl] FAIL: the suite stayed GREEN with 'REQUIRED' injected into a control"
  echo "[neg-ctl]       description. The assertion passes both ways and pins NOTHING."
  tail -30 /tmp/negctl-poisoned.log
  exit 1
fi

if ! grep -q "VOCABULATION_BREACH\|binding-requirement language" /tmp/negctl-poisoned.log; then
  echo "[neg-ctl] FAIL: the suite went red, but NOT because of the vocabulary gate."
  echo "[neg-ctl]       The failure must name the breach, not an unrelated error."
  tail -40 /tmp/negctl-poisoned.log
  exit 1
fi

echo "[neg-ctl] poisoned suite RED with the expected vocabulary-breach error (ok)"
grep -m2 "binding-requirement language\|VOCABULATION_BREACH" /tmp/negctl-poisoned.log | sed 's/^/[neg-ctl]   /'

echo
echo "=== STEP 3/3: restore — suite must go GREEN again ==="
if [ -s "$BACKUP" ]; then
  cp "$BACKUP" "$CATALOGUE"
else
  write_stub_catalogue "$CLEAN_DESC"
fi

run_suite > /tmp/negctl-restored.log 2>&1 && RESTORED_GREEN=1 || RESTORED_GREEN=0
if [ "$RESTORED_GREEN" -ne 1 ]; then
  echo "[neg-ctl] FAIL: suite did not return to green after restore"
  tail -30 /tmp/negctl-restored.log
  exit 1
fi
echo "[neg-ctl] restored suite GREEN (ok)"

echo
echo "[neg-ctl] PASS: the advisory-gate negative control holds."
echo "[neg-ctl]   green -> RED (on injection) -> green. The guard pins something."
