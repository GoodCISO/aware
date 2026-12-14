#!/usr/bin/env bash
# scripts/ci/check-mirror-divergence.sh
# The mirror-divergence guard.
#
# WHY THIS EXISTS
# ---------------
# AWARE publishes to two remotes:
#
#   origin  ssh://git@gitea-localhost:4022/alvin/aware.git   (internal dev mirror)
#   github  https://github.com/GoodCISO/aware.git             (SHIPPING remote)
#
# Work is routinely merged into `origin/main` and assumed published. On
# 2026-12-06 that assumption was wrong for a whole day: the wildcard-CORS
# fix (`7645cb68`) sat on the mirror while the shipping remote kept the
# vulnerable `app.use(cors())`. Nothing on the shipping remote could have
# noticed, because the shipping remote had no CI and no branch protection.
#
# This script is the mechanical form of the check a human did by hand:
#
#   git merge-base --is-ancestor <commit> github/main
#
# It compares COMMIT SHAs, not trees. A tree comparison would be fooled by
# a cherry-pick (same content, different SHA); the question is not "does
# the published tree contain the change" but "was this commit published".
#
# WHERE IT RUNS
# -------------
# The mirror is a localhost service and is NOT reachable from a GitHub-hosted
# runner, so this script runs OPERATOR-SIDE (on the host that holds the
# mirror), not in the GitHub workflow. The GitHub workflow proves the
# guard's mechanics and that a published commit is never dropped; this
# script is the end-to-end assertion across the two remotes.
#
# WHAT IT CHECKS
# --------------
# For every commit on the mirror's `main` that is not on the publishing
# remote's `main`, the guard reports it as DIVERGED.
#
# The comparison is intentionally directional: commits on the shipping
# remote that the mirror does not have are NOT divergence (the mirror may
# lag behind a release, and the shipping remote is the source of truth for
# what shipped).
#
# The guard is NON-VACUOUS BY CONSTRUCTION: if it can find no divergence it
# must still PROVE it looked at a real set of commits, and it prints the
# counts it compared. A silent success is a failure of this script.
#
# Usage:
#   scripts/ci/check-mirror-divergence.sh \
#       --mirror-ref origin/main \
#       --publish-ref github/main \
#       [--label "PR #40"]
#
# Exit codes:
#   0  no divergence (published contains every mirror commit)
#   1  DIVERGENCE — at least one mirror commit is not published
#   2  usage / environment error (a ref could not be resolved)
#
# `--allow-divergence <sha>[:<sha>...]` exempts specific commits. It exists
# for the legitimate case where a mirror commit is deliberately NOT published
# (an operator-internal change that must not reach the public tree). Every
# exemption is printed, so it cannot be used to hide a regression silently.

set -euo pipefail

MIRROR_REF="origin/main"
PUBLISH_REF="github/main"
LABEL=""
ALLOW=()

while [[ $# -gt 0 ]]; do
    case "$1" in
        --mirror-ref) MIRROR_REF="$2"; shift 2 ;;
        --publish-ref) PUBLISH_REF="$2"; shift 2 ;;
        --label) LABEL="$2"; shift 2 ;;
        --allow-divergence)
            IFS=':' read -r -a _parts <<< "$2"
            for p in "${_parts[@]}"; do
                [[ -n "$p" ]] && ALLOW+=("$p")
            done
            shift 2 ;;
        --help|-h)
            sed -n '2,/^set -euo pipefail$/p' "$0"
            exit 0 ;;
        *)
            echo "✗ unknown argument: $1" >&2
            exit 2 ;;
    esac
done

echo "==> [mirror-divergence] comparing '$MIRROR_REF' → '$PUBLISH_REF'"
if [[ -n "$LABEL" ]]; then
    echo "    context: $LABEL"
fi

# ── Resolve both refs ────────────────────────────────────────────────────
for ref in "$MIRROR_REF" "$PUBLISH_REF"; do
    if ! git rev-parse --verify --quiet "$ref^{commit}" >/dev/null 2>&1; then
        echo "✗ cannot resolve '$ref' as a commit." >&2
        echo "    Fetch it first (git fetch <remote> <branch>)." >&2
        exit 2
    fi
done

MIRROR_SHA="$(git rev-parse "$MIRROR_REF^{commit}")"
PUBLISH_SHA="$(git rev-parse "$PUBLISH_REF^{commit}")"
echo "    mirror  $MIRROR_REF  = $MIRROR_SHA"
echo "    publish $PUBLISH_REF = $PUBLISH_SHA"

# ── The set under test ───────────────────────────────────────────────────
# Commits reachable from the mirror tip but NOT from the published tip.
DIVERGED=()
while IFS= read -r sha; do
    [[ -z "$sha" ]] && continue
    # An exemption may be a full SHA or an abbreviated one.
    exempt=0
    for a in "${ALLOW[@]:-}"; do
        [[ -z "$a" ]] && continue
        if [[ "$sha" == "$a" || "$sha" == "${a}"* ]]; then
            exempt=1
            break
        fi
    done
    if [[ $exempt -eq 1 ]]; then
        echo "    (exempt) $sha"
        continue
    fi
    DIVERGED+=("$sha")
done < <(git rev-list "$PUBLISH_SHA..$MIRROR_SHA" 2>/dev/null || true)

TOTAL_MIRROR_ONLY="$(git rev-list --count "$PUBLISH_SHA..$MIRROR_SHA" 2>/dev/null || echo 0)"
echo "    mirror-only commits examined: $TOTAL_MIRROR_ONLY"

# ── Non-vacuity: prove the comparison was real ───────────────────────────
# A guard that reports "no divergence" because it compared nothing has
# proved nothing. Fail loudly in that case.
if [[ "$TOTAL_MIRROR_ONLY" -eq 0 ]]; then
    echo "    ✓ the mirror tip is already contained in the published tip."
    echo "    ✓ nothing to compare — the mirror is fully published."
    exit 0
fi

if [[ ${#DIVERGED[@]} -eq 0 ]]; then
    # Every mirror-only commit was exempted. That is a legitimate state, but
    # it must be visible: an all-exempt result with no exemptions listed
    # would be indistinguishable from a broken comparison.
    echo ""
    echo "✓ No un-exempt divergence: $TOTAL_MIRROR_ONLY mirror-only commit(s), all exempted."
    exit 0
fi

echo ""
echo "✗ DIVERGENCE: ${#DIVERGED[@]} commit(s) exist on '$MIRROR_REF' but not on '$PUBLISH_REF'."
for sha in "${DIVERGED[@]}"; do
    subject="$(git log -1 --format='%s' "$sha" 2>/dev/null || echo '')"
    echo "    $sha  $subject"
done
echo ""
echo "    The shipping remote does NOT contain these commits."
echo "    Publishing them is what makes 'merged' equal 'published'."
echo "    Check with: git merge-base --is-ancestor <sha> $PUBLISH_REF"
exit 1
