#!/usr/bin/env bash
# NEGATIVE CONTROL for ADR-089 §D9.5's P11 (cards `t_5bb37679`, `t_1fc71c6e`).
#
# P11 checks that every rule-bearing control carries a `reachability` receipt
# and that a zero count is explained. An instrument that has never been shown
# to go RED has not been shown to work.
#
# Each NC breaks ONE thing, runs the checker, and asserts that P11 — and
# P11 ALONE — goes red. Then it restores and asserts green again.
#
# THIS SCRIPT IS A GATE. It exits non-zero if any assertion fails. A script
# that prints "3 passed, 3 failed" and exits 0 is a LOG, not a gate (that
# was the defect on card `t_1fc71c6e`).
#
# Usage: bash scripts/negative-control-p11.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECKER="$ROOT/scripts/check-adr-089-d9-completeness.js"
CAT="$ROOT/src/compliance/fca-ai-agents-catalog.js"
MAPPER="$ROOT/src/compliance/fca-ai-agents-mapper.js"
BAK=$(mktemp -t p11cat).js
BAK_MAPPER=$(mktemp -t p11map).js
cp "$CAT" "$BAK"
cp "$MAPPER" "$BAK_MAPPER"

fail=0
pass=0

restore() { cp "$BAK" "$CAT"; cp "$BAK_MAPPER" "$MAPPER"; }
trap 'restore; rm -f "$BAK" "$BAK_MAPPER"' EXIT

# Run the checker, print the FAILing property ids (P8 is the KNOWN, ACCEPTED
# pre-existing failure and is excluded from every comparison).
failing_props() {
  node "$CHECKER" 2>/dev/null | grep '^FAIL  ' | awk '{print $2}' | grep -v '^P8$' | tr '\n' ' '
}

expect() {
  # expect <label> <expected-failing-set>
  local label="$1" want="$2" got
  got=$(failing_props)
  if [ "$got" == "$want" ]; then
    echo "  OK   $label — failing set: '${got:-none}'"
    pass=$((pass+1))
  else
    echo "  FAIL $label — expected failing set '${want:-none}', got '${got:-none}'"
    fail=$((fail+1))
  fi
}

# Mutate one field of a control's `reachability` block.
#
# The block is located by BRACE MATCHING from the control's key, so a change
# in the catalogue's layout cannot silently turn a mutation into a no-op.
# (Card `t_1fc71c6e`: the previous NC2 located the note by searching for
# `    },` after `note:`; when the receipt's shape changed, that search
# found nothing and the mutation wrote a CORRUPTED file rather than a
# blanked note — the assertion then "passed" for the wrong reason.)
#
#   mutate_reachability <CONTROL_ID> <field> <replacement-js-expression>
#
#   field `note`     -> replaced whole, between `note:` and the block's close
#   field `rules`    -> the array literal after `rules:`
#   field `delete`   -> the whole `reachability: { ... }` block is removed
#
# The rewritten file is checked for parseability BEFORE the checker runs: a
# mutation that produces a file Node cannot parse is a broken mutation, not
# a red property, and must FAIL loudly rather than masquerade as one.
mutate_reachability() {
  node -e '
const fs = require("fs");
const [file, cid, field, replacement] = process.argv.slice(1);
let s = fs.readFileSync(file, "utf8");

const ci = s.indexOf("\x27" + cid + "\x27: {");
if (ci < 0) { console.error("control not found: " + cid); process.exit(2); }
const bi = s.indexOf("reachability: {", ci);
if (bi < 0) { console.error("no reachability block for " + cid); process.exit(2); }

// brace-match to the end of the reachability object
const open = s.indexOf("{", bi);
let depth = 0, end = -1;
for (let i = open; i < s.length; i++) {
  if (s[i] === "{") depth++;
  else if (s[i] === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
}
if (end < 0) { console.error("unbalanced reachability block"); process.exit(2); }
const block = s.slice(bi, end);

if (field === "delete") {
  // also swallow the trailing comma and the comment lines above the block
  let start = bi;
  while (true) {
    const before = s.slice(0, start);
    const m = before.match(/\n(\s*\/\/[^\n]*)+$/);
    if (m) { start = before.length - m[0].length + 1; continue; }
    break;
  }
  let e = end;
  if (s[e] === ",") e++;
  if (s[e] === "\n") e++;
  s = s.slice(0, start) + s.slice(e);
} else if (field === "note") {
  const ni = block.indexOf("note:");
  if (ni < 0) { console.error("no note field"); process.exit(2); }
  const nStart = bi + ni;
  // `end` is one PAST the closing brace of the block; keep that brace so
  // the mutated catalogue still parses (a mutation that breaks the file
  // is a broken mutation, not a red property).
  const nEnd = end - 1;
  s = s.slice(0, nStart) + "note: " + replacement + "\n    " + s.slice(nEnd);
} else if (field === "rules") {
  const ri = block.indexOf("rules:");
  if (ri < 0) { console.error("no rules field"); process.exit(2); }
  const arrStart = block.indexOf("[", ri);
  const arrEnd = block.indexOf("]", arrStart);
  s = s.slice(0, bi + arrStart) + replacement + s.slice(bi + arrEnd + 1);
} else if (field === "shape") {
  const ri = block.indexOf("candidateActionTypes:");
  if (ri < 0) { console.error("no candidateActionTypes field"); process.exit(2); }
  const arrStart = block.indexOf("[", ri);
  const arrEnd = block.indexOf("]", arrStart);
  s = s.slice(0, bi + arrStart) + replacement + s.slice(bi + arrEnd + 1);
} else {
  console.error("unknown field: " + field);
  process.exit(2);
}

fs.writeFileSync(file, s);
' "$CAT" "$1" "$2" "$3" || return 2

  # The mutation must leave a PARSEABLE file. A mutation that produces
  # unparseable source is a broken mutation, not a red property.
  if ! node -c "$CAT" >/dev/null 2>&1; then
    echo "  FAIL mutation produced an unparseable catalogue — the mutation is broken, not the property"
    restore
    return 2
  fi
  return 0
}

echo "P11 NEGATIVE CONTROLS"
echo ""

# --- NC1: remove a reachability receipt entirely --------------------------
echo "NC1 — delete FCA-AG-P08's reachability block"
if mutate_reachability FCA-AG-P08 delete ""; then
  expect "NC1 P11 alone goes red" "P11 "
  restore
  expect "NC1 restored — green" ""
else
  echo "  FAIL NC1 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC2: a zero count with no reason -------------------------------------
echo "NC2 — blank FCA-AG-F02's reachability note (zero count, no reason)"
if mutate_reachability FCA-AG-F02 note "'no reason given'"; then
  expect "NC2 P11 alone goes red" "P11 "
  restore
  expect "NC2 restored — green" ""
else
  echo "  FAIL NC2 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC3: a receipt that claims the wrong rule -----------------------------
echo "NC3 — FCA-AG-P08's reachability claims a rule it does not have"
if mutate_reachability FCA-AG-P08 rules '["mcp-message-parsed"]'; then
  expect "NC3 P11 alone goes red" "P11 "
  restore
  expect "NC3 restored — green" ""
else
  echo "  FAIL NC3 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC4: a receipt whose shape does not match the mapper's predicate ------
# The receipt claims the rule reads `coordinate`; the mapper's predicate
# reads `tool_dispatch`. This is the check that keeps the receipt's shape
# fields DERIVED rather than hand-kept.
echo "NC4 — FCA-AG-P08's reachability claims a record shape the mapper does not read"
if mutate_reachability FCA-AG-P08 shape "['coordinate']"; then
  expect "NC4 P11 alone goes red" "P11 "
  restore
  expect "NC4 restored — green" ""
else
  echo "  FAIL NC4 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC5: a receipt whose note names no shape -----------------------------
# The note is well-formed prose that does not name the record type the
# rule reads. A zero count with a note that does not name the absent shape
# is still a shrug.
echo "NC5 — FCA-AG-F02's reachability note omits the absent record shape"
if mutate_reachability FCA-AG-F02 note "'The rule does not fire for reasons that are not recorded here.'"; then
  expect "NC5 P11 alone goes red" "P11 "
  restore
  expect "NC5 restored — green" ""
else
  echo "  FAIL NC5 — the mutation itself failed"
  fail=$((fail+1))
fi

# ----------------------------------------------------------------------------
# MAPPER-LEVEL NEGATIVE CONTROLS (card `t_f52b4b0a`)
#
# NC1-NC5 mutate the CATALOGUE. They prove the receipt fields are checked.
# They do NOT touch the MAPPER — and the mapper is the thing the receipt
# is ABOUT. The receipt says "this rule fired on N live records"; the
# instrument that would catch a rule quietly becoming un-firable is the
# MAPPER'S OWN PREDICATE.
#
# MEASURED GAP (card `t_f52b4b0a`, 2026-12-11): commit 2b4d2425 relaxed
# RULE 5's predicate by dropping the `agentId` gate — the change that made
# P08's `firesOnLiveRecords` go from 0 to 175 — and shipped it with NO test
# asserting the relaxed behaviour. The branch's only RULE 5 fixture carried
# `actor: { agentId: 'agent-1' }`, which satisfies BOTH the old and the new
# predicate. RE-ADDING the `agentId` gate left the branch's 66-test suite
# GREEN ("66 pass, 0 fail"). The receipt could have been 175 on a rule that
# fires on nothing, and every catalogue-side instrument would still say
# "P11 PASS".
#
# The NCs below close that hole: each mutates the mapper's RULE 5 predicate
# and asserts the UNIT SUITE goes red. They run the mapper's own test file,
# not the checker, because the checker reads the catalogue's CONSTANTS — it
# cannot see a predicate that has changed.
# ----------------------------------------------------------------------------

# mutate_mapper <old-literal> <new-literal>
#
# The literal must be the EXACT predicate text. A mutation that does not
# apply is a BROKEN mutation, not a red property, and must FAIL loudly
# rather than pass for the wrong reason.
mutate_mapper() {
  node -e '
const fs = require("fs");
const [file, oldLit, newLit] = process.argv.slice(1);
let s = fs.readFileSync(file, "utf8");
if (!s.includes(oldLit)) {
  console.error("mutation anchor not found in mapper: " + oldLit);
  process.exit(2);
}
fs.writeFileSync(file, s.replace(oldLit, newLit));
' "$MAPPER" "$1" "$2" || return 2

  if ! node -c "$MAPPER" >/dev/null 2>&1; then
    echo "  FAIL mutation produced an unparseable mapper — the mutation is broken, not the property"
    restore
    return 2
  fi
  return 0
}

# Run the mapper's test file and report whether it is RED.
# `env -u NODE_TEST_CONTEXT` is REQUIRED, not cosmetic. Node sets
# NODE_TEST_CONTEXT in a test file's own children; when this script is
# itself run FROM a test file (the ADR-089 completeness test does exactly
# that, to prove the script is a gate), `node --test` inherits the variable
# and refuses to run any file:
#
#   Warning: node:test run() is being called recursively within a test
#   file. skipping running files.
#
# It then reports NOTHING — which the caller reads as "the suite is green".
# A guard that silently skips the suite it is guarding is worse than no
# guard: it turns a caught mutation into a false PASS. MEASURED on
# 2026-12-11: with the variable inherited, NC6/NC7/NC8 reported "the
# mapper suite stayed green" while the mutation WAS live; clearing it makes
# the nested run a real run.
mapper_suite_red() {
  env -u NODE_TEST_CONTEXT node --test "$ROOT/test/unit/compliance/fca-ai-agents-mapper.test.js" 2>/dev/null | grep -E '^. fail ' | grep -oE '[0-9]+' | head -1
}

expect_mapper_red() {
  # expect_mapper_red <label>
  local label="$1" fails
  fails=$(mapper_suite_red)
  if [ -n "$fails" ] && [ "$fails" -gt 0 ]; then
    echo "  OK   $label — the mapper suite is red ($fails failing)"
    pass=$((pass+1))
  else
    echo "  FAIL $label — the mapper suite stayed green; the rule's predicate is unguarded"
    fail=$((fail+1))
  fi
}

expect_mapper_green() {
  # expect_mapper_green <label>
  local label="$1" fails
  fails=$(mapper_suite_red)
  if [ -z "$fails" ] || [ "$fails" -eq 0 ]; then
    echo "  OK   $label — the mapper suite is green"
    pass=$((pass+1))
  else
    echo "  FAIL $label — the mapper suite stayed red ($fails failing) after restore"
    fail=$((fail+1))
  fi
}

RULE5_PREDICATE="if (actionType === 'tool_dispatch' && parameterKeys.length > 0 && toolId) {"

# --- NC6: the amendment that made P08's receipt non-zero is reverted -------
echo "NC6 — re-add the agentId gate to RULE 5 (the amendment that made P08 fire)"
if mutate_mapper "$RULE5_PREDICATE" \
     "if (actionType === 'tool_dispatch' && agentId && parameterKeys.length > 0 && toolId) {"; then
  expect_mapper_red "NC6 the mapper suite goes red"
  restore
  expect_mapper_green "NC6 restored — green"
else
  echo "  FAIL NC6 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC7: the tool-identity gate is dropped --------------------------------
echo "NC7 — drop the toolId gate from RULE 5"
if mutate_mapper "$RULE5_PREDICATE" \
     "if (actionType === 'tool_dispatch' && parameterKeys.length > 0) {"; then
  expect_mapper_red "NC7 the mapper suite goes red"
  restore
  expect_mapper_green "NC7 restored — green"
else
  echo "  FAIL NC7 — the mutation itself failed"
  fail=$((fail+1))
fi

# --- NC8: the parameter gate is dropped ------------------------------------
echo "NC8 — drop the parameter gate from RULE 5"
if mutate_mapper "$RULE5_PREDICATE" \
     "if (actionType === 'tool_dispatch' && toolId) {"; then
  expect_mapper_red "NC8 the mapper suite goes red"
  restore
  expect_mapper_green "NC8 restored — green"
else
  echo "  FAIL NC8 — the mutation itself failed"
  fail=$((fail+1))
fi

restore
echo ""
echo "negative controls: $pass passed, $fail failed"
[ "$fail" -eq 0 ] || exit 1
exit 0
