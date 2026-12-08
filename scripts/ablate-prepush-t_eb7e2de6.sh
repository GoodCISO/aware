#!/bin/bash
# scripts/ablate-prepush-t_eb7e2de6.sh
#
# ABLATION HARNESS for the pre-push regression tests (card t_eb7e2de6).
#
# WHAT THIS PROVES. A test that passes against both the FIXED hook and the
# DEFECTIVE hook pins nothing — it is a vacuous control. Each ablation
# below re-introduces ONE of PR #39's three defects into the hook (and the
# diagnostic regression), runs the suite, and asserts that the
# corresponding test FAILS.
#
# TWO FAILURE MODES THIS HARNESS IS BUILT AGAINST.
#
# 1. A MUTATION THAT BREAKS THE HOOK'S SYNTAX. The first version of
#    ablation 1 spliced a per-file loop in place of the whole-mirror scan
#    and left an extra `fi` behind. `bash -n` failed, the hook died before
#    it ran, the test failed — and the harness reported "OK: it is a real
#    control". That is a FALSE GREEN: the test failed because the hook was
#    BROKEN, not because the DEFECT was detected. Every mutation is
#    therefore checked with `bash -n` FIRST, and a mutation that does not
#    parse is a HARNESS BUG, not a passing ablation.
#
# 2. A MUTATION THAT FAILS FOR THE WRONG REASON. The test must fail on
#    its DEFECT-SPECIFIC assertion, not on some earlier assertion that
#    trips for an unrelated reason. Each ablation therefore declares the
#    assertion text its test is expected to fail on, and the harness checks
#    that the failure message actually contains it.
#
# THE ORDER OF ABLATIONS MATTERS. Each ablation MUTATES the hook in the
# working tree and then RESTORES it from git. If two ablations ran against
# one mutated tree, the second would be tested against a hook already
# broken in a different way. So: mutate, syntax-check, test, restore,
# verify clean.
#
# NOTE ON WHAT IS ABLATED: the hook is mutated, NOT the test. A test that
# fails because the test itself was broken proves nothing.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

TEST_FILE="test/unit/scripts/pre-push-filter.test.js"
HOOK="scripts/hooks/pre-push"

WORK="$(mktemp -d)"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

PASS=0
FAIL=0

note() { printf '%s\n' "$*"; }

# Restore the hook from HEAD and prove the tree is clean afterwards.
restore() {
  git checkout -- "$HOOK"
  if ! git diff --quiet -- "$HOOK"; then
    note "FATAL: the hook was not restored cleanly"
    exit 2
  fi
}

# Run the suite, filtered to one test by name.
# Prints the TAP summary. Returns 0 if the named test PASSED.
run_named() {
  local pattern="$1"
  local out="$WORK/out.txt"
  node --test --test-name-pattern "$pattern" "$TEST_FILE" >"$out" 2>&1
  local rc=$?
  # node --test exits non-zero if ANY test failed. With --test-name-pattern
  # the non-matching tests are SKIPPED, not failed, so a non-zero exit means
  # the NAMED test failed.
  if [[ $rc -ne 0 ]]; then
    note "    --- failing output:"
    grep -E 'AssertionError' "$out" | head -5 | sed 's/^/    /'
  fi
  return $rc
}

# ablation <name> <test-name-pattern> <expected-assertion-fragment> <mutation>
#
# The mutation is a shell snippet; it receives the hook path as $1.
ablation() {
  local name="$1"; shift
  local pattern="$1"; shift
  local expect="$1"; shift
  note ""
  note "── ABLATION: $name"
  note "   test: $pattern"
  note "   must fail on: \"$expect\""

  # Apply the mutation.
  # `bash -c SCRIPT NAME ARG1` → $0=NAME, $1=ARG1. The mutation scripts
  # read the hook path from $1, so NAME must be a placeholder.
  bash -c "$*" _ "$HOOK"

  if git diff --quiet -- "$HOOK"; then
    note "   FAIL: the mutation changed nothing — the ablation is a no-op"
    FAIL=$((FAIL + 1))
    restore
    return
  fi

  # GUARD 1: the mutation must leave the hook PARSEABLE. A syntax error
  # kills the hook before it can exhibit the defect, so the test would fail
  # for a reason that has nothing to do with the defect.
  if ! bash -n "$HOOK" 2>"$WORK/syntax.txt"; then
    note "   FAIL: the mutation broke the hook's SYNTAX — the test would fail"
    note "         because the hook is broken, not because the defect was detected."
    note "         This is a HARNESS BUG, not a passing ablation."
    sed 's/^/         /' "$WORK/syntax.txt" | head -5
    FAIL=$((FAIL + 1))
    restore
    return
  fi

  local out="$WORK/out.txt"
  if run_named "$pattern"; then
    note "   FAIL: the test still PASSED with the defect re-introduced — it is VACUOUS"
    FAIL=$((FAIL + 1))
  else
    # GUARD 2: the failure must be on the DEFECT-SPECIFIC assertion.
    if grep -qF "$expect" "$out"; then
      note "   OK: the test FAILED on the defect-specific assertion — it is a real control"
      PASS=$((PASS + 1))
    else
      note "   FAIL: the test failed, but NOT on the expected assertion:"
      note "         expected a failure mentioning: $expect"
      note "         actual failures:"
      grep -E 'AssertionError' "$out" | head -5 | sed 's/^/         /'
      FAIL=$((FAIL + 1))
    fi
  fi

  restore
}

note "=========================================================="
note " ABLATION: pre-push regression tests (t_eb7e2de6)"
note "=========================================================="
note ""
note "repo: $REPO_ROOT"
note "git:  $(git rev-parse --short HEAD)"
note ""

# ── Baseline: the suite must be GREEN before anything is ablated ──────
note "── BASELINE: the suite must be green before any ablation"
if run_named "gitleaks|empty-tree|DELETED|ONE gitleaks"; then
  note "   OK: baseline green"
  PASS=$((PASS + 1))
else
  note "   FAIL: the suite is NOT green at baseline — every ablation below would be meaningless"
  restore
  exit 2
fi

# ── ABLATION 1: the per-file gitleaks loop ────────────────────────────
# PR #39's first fix. Re-introduce the loop that spawned one gitleaks
# process per changed file.
#
# The mutation replaces the whole-mirror scan AND the diagnostic block with
# the per-file loop, and closes the `if` it opens — so the hook still
# parses, and the ONLY behavioural difference is the per-file loop.
ablation "per-file gitleaks loop (PR #39 fix 1)" \
  "ONE gitleaks scan" \
  "the hook must run exactly ONE gitleaks scan over the mirror" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys
p = sys.argv[1]
s = open(p).read()
start = s.index("        GITLEAKS_REPORT=")
# The block to replace ends at the `fi` that closes the `if command -v gitleaks`
# — which is the `    fi` at the end of the gitleaks section.
tail_anchor = s.index("    # ── Content rules (mirrors the A1 CI lint jobs) ────────────────────", start)
loop = """        PER_FILE_FAILED=0
        while IFS= read -r -d '' f; do
            TMP_F="$TMP_DIR/$f"
            [[ -f "$TMP_F" ]] || continue
            if ! gitleaks detect --no-git \\
                    --source "$TMP_F" \\
                    --config "$REPO_ROOT/.gitleaks.toml" \\
                    --redact --no-banner --exit-code 1 >/dev/null 2>&1; then
                echo ""
                echo "X pre-push blocked: gitleaks found a pattern in $f (as committed in $LOCAL_REF)."
                echo "  See .gitleaks.toml for the rule that fired."
                PER_FILE_FAILED=1
            fi
        done <"$SCAN_FILE"
        if [[ $PER_FILE_FAILED -eq 1 ]]; then
            FAILED=1
        fi
    fi

"""
s = s[:start] + loop + s[tail_anchor:]
open(p, "w").write(s)
PYEOF
'

# ── ABLATION 2: the deleted-file guard ────────────────────────────────
# PR #39's second fix. Re-introduce the defect: a file the push DELETES
# must never be handed to the public-boundary checker, because the checker
# is then given a path that does not exist and fails with ENOENT — which
# REFUSED the push.
#
# WHERE THE DEFECT NOW LIVES. The original guard was
# `[[ -f "$TMP_DIR/$f" ]]` on the checker's input array. The -z rewrite
# (card t_4840c105) moved the exclusion UPSTREAM: a file DELETED in this
# diff is now recognised from the diff's own status field ("D") and is
# never materialised into the mirror at all, so it never reaches the
# checker.
#
# The mutation therefore targets the LIVE mechanism — the status-field
# exclusion — and NOT the now-dead `[[ -f ]]` guard. Mutating a dead guard
# is a NO-OP: the test would still pass, and the harness would correctly
# report the ablation as VACUOUS. That is exactly what happened when this
# ablation was first written against the rewritten hook.
#
# The observable is the SAME either way: with the exclusion removed, the
# deleted path is materialised (it has no blob), the read fails, and the
# hook blocks the push — the pre-PR#39 symptom.
ablation "deleted-file exclusion removed (PR #39 fix 2)" \
  "DELETED scripts/ file" \
  "a push that DELETES a scripts/ file must be accepted" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys
p = sys.argv[1]
s = open(p).read()
old = """        if [[ "$_status" == D* ]]; then"""
new = """        if false; then"""
assert old in s, "deletion exclusion not found"
s = s.replace(old, new)
open(p, "w").write(s)
PYEOF
'

# ── ABLATION 3: the empty-tree range ──────────────────────────────────
# PR #39's third fix. Replace the empty-tree range with a range that
# covers only the LAST commit ("HEAD..SHA"), i.e. the pre-PR#39 shape that
# scanned a subset of the tracked files of the pushed tree.
#
# NOTE: the range label is left intact, so the test's label assertion
# cannot be what makes it fail — the SCOPE assertion must.
ablation "empty-tree range narrowed to HEAD..SHA (PR #39 fix 3)" \
  "empty-tree range.s SCOPE" \
  "the hook must scan the pushed tree, not conclude that there is nothing to scan" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys
p = sys.argv[1]
s = open(p).read()
old = """            RANGE_OR_TREE="$EMPTY_TREE_SHA..$LOCAL_SHA\""""
new = """            RANGE_OR_TREE="HEAD..$LOCAL_SHA\""""
assert old in s, "empty-tree range not found"
s = s.replace(old, new)
open(p, "w").write(s)
PYEOF
'

# ── ABLATION 4: the diagnostic regression ─────────────────────────────
# The card item 4. Remove the report-emitting block so the message goes
# back to naming only the ref.
ablation "offending-file diagnostic removed (card item 4)" \
  "gitleaks block message NAMES" \
  "the block message must name the offending file leak_one.js" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys
p = sys.argv[1]
s = open(p).read()
start = s.index("            if [[ -s \"$GITLEAKS_REPORT\" ]]; then")
end = s.index("            fi\n", s.index("done < <(node -e", start)) + len("            fi\n")
s = s[:start] + s[end:]
open(p, "w").write(s)
PYEOF
'

# ── ABLATION 5: the quoted-pathname skip ───────────────────────────────
# Card t_4840c105's defect. The hook used to read the changed-file list
# from `git diff --name-only`, which QUOTES any path containing a
# non-ASCII byte or a control character. The quoted form is not a path
# git can resolve, so `git cat-file -e` failed and the file was silently
# skipped — its blob was never materialised and never scanned. A leak in
# a newline-named file PASSED the filter that exists to block it.
#
# THE MUTATION RESTORES THE WHOLE PRE-FIX HOOK, verbatim, from a PINNED
# commit. Restoring the file wholesale is deliberate: the defect is not
# one line but a SHAPE — the quoted diff read, the line-oriented list, and
# the silent `continue` on an unresolvable path — and a partial mutation
# of one of the three would leave the other two in place, so the control
# would not fail.
#
# The SHA is PINNED, not `HEAD~1`: this harness file is itself committed
# after the fix, so `HEAD~1` would name the fix's own commit and the
# mutation would restore the FIXED hook — a silent no-op that the harness
# would report as a vacuous ablation.
#
# The control must FAIL on the leak assertion — the defect exits 0, so a
# test that checked only the exit code would have passed against it.
ablation "quoted pathname skipped (t_4840c105)" \
  "NAME git QUOTES is scanned" \
  "pre-push must block a leak in a file whose NAME git quotes" \
  '
f="$1"
git show 3a4957b2:scripts/hooks/pre-push > "$f"
'

note ""
note "=========================================================="
note " ABLATION SUMMARY: $PASS passed, $FAIL failed"
note "=========================================================="

[[ $FAIL -eq 0 ]] || exit 1
exit 0
