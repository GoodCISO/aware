#!/usr/bin/env bash
# scripts/aware-mirror-divergence-cron.sh
# The HOST-SIDE mirror-divergence check.
#
# WHY THIS EXISTS
# ---------------
# AWARE publishes to two remotes:
#
#   origin  ssh://git@gitea-localhost:4022/alvin/aware.git   (internal dev mirror)
#   github  https://github.com/GoodCISO/aware.git             (SHIPPING remote)
#
# `github` is the shipping remote; `origin` is a dev mirror. A commit on
# `origin/main` is NOT published until it is also an ancestor of
# `github/main`. On 2026-12-06 the wildcard-CORS fix sat on the mirror
# while the shipping remote kept `app.use(cors())` in front of
# authenticated endpoints, and nobody noticed for a day.
#
# `.github/workflows/mirror-divergence.yml` carries the same check, but it
# needs a SELF-HOSTED runner that can reach the mirror, and the repo has
# none (measured 2026-12-07: `repos/GoodCISO/aware/actions/runners` ->
# `{"total_count":0}`). So that workflow queues forever and never runs.
#
# THIS script is the check that actually runs. It calls the SAME guard
# (`scripts/ci/check-mirror-divergence.sh`), so the scheduled check and
# the check a human runs by hand are the same code -- one behaviour, two
# entry points.
#
# WHY IT IS IN THE REPO AND NOT ONLY ON THE HOST
# ---------------------------------------------
# The workflow header names this file as the operative scheduled check.
# It was named but never committed, so the header pointed at a script
# that did not exist and the scheduled check did not run. Shipping the
# script means the header's claim is true of the repo, and a host that
# wants the cron can register THIS file rather than a private copy that
# can drift from the guard.
#
# EXIT CODES
# ----------
#   0  no un-exempt divergence (or the divergence is exempt)
#   1  DIVERGENCE: a mirror commit is not published on the shipping remote
#   2  UNVERIFIED: the check could not run (mirror unreachable, ref missing)
#
# Exit 2 is deliberately NOT 0. A check that could not measure must not
# report success -- that is the P133 class: a green verdict from an
# instrument that measured nothing.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
GUARD="$REPO_ROOT/scripts/ci/check-mirror-divergence.sh"

MIRROR_REF="${AWARE_MIRROR_REF:-origin/main}"
PUBLISH_REF="${AWARE_PUBLISH_REF:-github/main}"
ALLOW_DIVERGENCE="${AWARE_ALLOW_DIVERGENCE:-}"

cd "$REPO_ROOT" || exit 2

if [[ ! -x "$GUARD" ]]; then
  echo "aware-mirror-divergence: guard not found or not executable: $GUARD" >&2
  exit 2
fi

# Refresh both refs so the check compares CURRENT state, not a stale
# local ref. `git fetch` on an unreachable remote is a failure of the
# MEASUREMENT, not a pass -- the guard would then compare two stale refs
# and report "no divergence" about history that has since moved.
#
# The remote and the ref are separate settings: a ref is a fully
# qualified remote-tracking name ("origin/main"), and the remote is the
# part before the first "/". Splitting them independently (rather than
# pairing them positionally) is what lets a caller point either side at
# a different remote -- e.g. to compare github/main against github/main
# as a control.
fetch_side() {
  local ref="$1" label="$2" remote branch
  remote="${ref%%/*}"
  branch="${ref#*/}"
  # `git fetch <remote> <remote-tracking-name>` is NOT a valid refspec --
  # git looks for a branch literally called "github/main". The branch is
  # the part after the remote name, and the refspec must be explicit so
  # the fetched commit lands in the remote-tracking ref the guard reads.
  if ! git fetch --quiet "$remote" "+refs/heads/${branch}:refs/remotes/${remote}/${branch}"; then
    echo "aware-mirror-divergence: could not fetch $label ($ref) -- UNVERIFIED" >&2
    return 2
  fi
  return 0
}

fetch_side "$MIRROR_REF" "the mirror" || exit 2
fetch_side "$PUBLISH_REF" "the publishing remote" || exit 2

args=(--mirror-ref "$MIRROR_REF" --publish-ref "$PUBLISH_REF")
if [[ -n "$ALLOW_DIVERGENCE" ]]; then
  args+=(--allow-divergence "$ALLOW_DIVERGENCE")
fi

"$GUARD" "${args[@]}"
rc=$?

case $rc in
  0) echo "aware-mirror-divergence: OK (no un-exempt divergence)" ;;
  1) echo "aware-mirror-divergence: DIVERGENCE -- a mirror commit is not published" >&2 ;;
  2) echo "aware-mirror-divergence: UNVERIFIED -- the guard could not evaluate" >&2 ;;
  *) echo "aware-mirror-divergence: guard returned an unexpected code $rc" >&2 ;;
esac

exit $rc
