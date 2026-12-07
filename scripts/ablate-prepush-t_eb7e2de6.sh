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
# THE ORDER OF ABLATIONS MATTERS. Each ablation MUTATES the hook in the
# working tree and then RESTORES it from git. If two ablations were run
# against one mutated tree, the second would be tested against a hook that
# was already broken in a different way — which is how a control ends up
# passing for the wrong reason. So: mutate, test, restore, verify clean.
#
# NOTE ON WHAT IS ABLATED: the hook is mutated, NOT the test. A test that
# fails because the test itself was broken proves nothing.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

TEST_FILE="test/unit/scripts/pre-push-filter.test.js"
HOOK="scripts/hooks/pre-push"
HOOK_GIT="$HOOK"

WORK="$(mktemp -d)"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

PASS=0
FAIL=0

note() { printf '%s\n' "$*"; }

# Restore the hook from HEAD and prove the tree is clean afterwards.
restore() {
  git checkout -- "$HOOK_GIT"
  if ! git diff --quiet -- "$HOOK_GIT"; then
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
    grep -E '^(not ok|  AssertionError|  expected|  actual|  \* )' "$out" | head -20 | sed 's/^/    /'
  fi
  return $rc
}

# ablation <name> <test-name-pattern> <mutation-commands...>
#
# The mutation commands receive the hook file as $1 and edit it in place.
ablation() {
  local name="$1"; shift
  local pattern="$1"; shift
  note ""
  note "── ABLATION: $name"
  note "   test: $pattern"

  # Apply the mutation.
  # `bash -c SCRIPT NAME ARG1` → $0=NAME, $1=ARG1. The mutation scripts
  # read the hook path from $1, so NAME must be a placeholder.
  bash -c "$*" _ "$HOOK"

  if git diff --quiet -- "$HOOK_GIT"; then
    note "   FAIL: the mutation changed nothing — the ablation is a no-op"
    FAIL=$((FAIL + 1))
    restore
    return
  fi

  if run_named "$pattern"; then
    note "   FAIL: the test still PASSED with the defect re-introduced — it is VACUOUS"
    FAIL=$((FAIL + 1))
  else
    note "   OK: the test FAILED with the defect re-introduced — it is a real control"
    PASS=$((PASS + 1))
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
# The mutation is applied to the CURRENT hook's single-scan block: replace
# the whole-mirror scan with the per-file loop.
ablation "per-file gitleaks loop (PR #39 fix 1)" \
  "ONE gitleaks scan" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys, re
p = sys.argv[1]
s = open(p).read()
start = s.index("        GITLEAKS_REPORT=")
end = s.index("    fi\n", s.index("FAILED=1", start)) + len("    fi\n")
loop = """        PER_FILE_FAILED=0
        while IFS= read -r f; do
            [[ -z "$f" ]] && continue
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
        done <<< "$CHANGED_FILES"
        if [[ $PER_FILE_FAILED -eq 1 ]]; then
            FAILED=1
        fi
    fi
"""
s = s[:start] + loop + s[end:]
open(p, "w").write(s)
PYEOF
'

# ── ABLATION 2: the deleted-file guard ────────────────────────────────
# PR #39's second fix. Remove the `[[ -f "$TMP_DIR/$f" ]]` guard so the
# public-boundary checker is handed the deleted path again.
ablation "deleted-file guard removed (PR #39 fix 2)" \
  "DELETED scripts/ file" \
  '
f="$1"
python3 - "$f" <<"PYEOF"
import sys
p = sys.argv[1]
s = open(p).read()
old = """                [[ -f "$TMP_DIR/$f" ]] && SCRIPT_BLOBS_IN_REF+=("$TMP_DIR/$f")"""
new = """                SCRIPT_BLOBS_IN_REF+=("$TMP_DIR/$f")"""
assert old in s, "guard not found"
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

note ""
note "=========================================================="
note " ABLATION SUMMARY: $PASS passed, $FAIL failed"
note "=========================================================="

[[ $FAIL -eq 0 ]] || exit 1
exit 0
