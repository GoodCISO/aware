#!/usr/bin/env bash
# test/probes/acs-bridge-envelope-negative-control.sh
#
# The DEPLOYED negative control for the coordinator's ACS bridge
# (ADR-094 §3 item 1 / §5 row 4). Kanban card t_c8f18906.
#
# WHAT IT PROVES
# --------------
# That the deployed-stack probe (test/probes/acs-bridge-envelope-probe.js)
# is measuring the BRIDGE and not something that was already true.
#
# It runs the SAME probe against a coordinator whose
# src/coordinator/http-server.js is the tree WITHOUT the bridge, and
# asserts that the probe FAILS there (exit != 0), and that it PASSES
# against a coordinator WITH the bridge.
#
# WHY TWO CONTAINERS FROM ONE IMAGE
# ---------------------------------
# The two runs must differ in EXACTLY ONE THING -- the coordinator's
# http-server.js -- or the comparison proves nothing. So both containers
# come from the SAME image and differ only by a bind mount:
#
#   POS container: the image's own http-server.js (which has the bridge)
#   NEG container: origin/main's http-server.js bind-mounted over it
#
# Both are run from the same image on the same host at the same time, so
# a concurrent redeploy of the DEPLOYED stack cannot change the outcome
# of the comparison. (An earlier draft compared against the live gateway
# and was invalidated: a peer worker swapped the deployed image mid-run,
# and the "positive" leg measured a different coordinator entirely.)
#
# WHY A BIND MOUNT AND NOT A REBUILD
# ----------------------------------
# The negative control swaps ONE file. A bind mount does that without
# rebuilding the image, without touching the deployed stack, and without
# a git mutation -- so a peer's concurrent work on the same images cannot
# collide with it.
#
# The tree WITHOUT the bridge is `origin/main`'s
# src/coordinator/http-server.js, resolved at RUN time (not a checked-in
# copy that could drift from main).
#
# THE HARNESS IS VALIDATED BEFORE IT IS TRUSTED
# ----------------------------------------------
# A negative control that measures the wrong thing is a false green. So
# this script asserts, before it trusts any verdict:
#
#   1. the negative-control tree really carries no /api/acs bridge;
#   2. BOTH containers reach `healthy`;
#   3. the probe PASSES against the bridge-bearing container;
#   4. the probe FAILS against the negative-control container, and names
#      the bridge-bearing assertions that failed;
#   5. the probe passes AGAIN against the bridge-bearing container.
#
# EXIT CODES
#   0  the control held (the probe fails without the bridge, passes with it)
#   1  the control did NOT hold (the probe is vacuous)
#   2  the control could not run

set -uo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PROBE="${REPO}/test/probes/acs-bridge-envelope-probe.js"
BRIDGE_IMAGE="${BRIDGE_IMAGE:-aware-coordinator:0.5.0-acs-surface-t_fc1cd412}"
NEG_NAME="aware-acs-negctl-$$"
POS_NAME="aware-acs-posctl-$$"
# The work directory lives under $HOME on purpose: this Docker daemon
# refuses to bind-mount a source under /tmp (it reports "not a directory:
# Are you trying to mount a directory onto a file"), which would make the
# negative-control container fail to start for a reason that has nothing
# to do with the bridge.
WORK="$(mktemp -d "${HOME}/.acs-negctl-XXXXXX")"
POS_PORT="${POS_PORT:-}"
NEG_PORT="${NEG_PORT:-}"

fails=0
passes=0

say() { printf '%s\n' "$*"; }

# Pick a free host port. A hard-coded port would make this script fail
# for a reason that has nothing to do with the bridge whenever another
# container (a peer's, or a previous run's) already holds it.
pick_port() {
  python3 - <<'PY'
import socket
s = socket.socket()
s.bind(('127.0.0.1', 0))
print(s.getsockname()[1])
s.close()
PY
}
if [ -z "${POS_PORT}" ]; then POS_PORT="$(pick_port)"; fi
if [ -z "${NEG_PORT}" ]; then NEG_PORT="$(pick_port)"; fi

chk() {
  local label="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then
    passes=$((passes + 1)); say "PASS  ${label}"
  else
    fails=$((fails + 1)); say "FAIL  ${label} (expected '${want}' got '${got}')"
  fi
}

cleanup() {
  docker rm -f "${NEG_NAME}" "${POS_NAME}" >/dev/null 2>&1 || true
  rm -rf "${WORK}"
}
trap cleanup EXIT

# ── 0. the bridge-free tree ──────────────────────────────────────────────

say "=== 0. the tree WITHOUT the bridge is main's http-server.js ==="
cd "${REPO}" || exit 2
git show origin/main:src/coordinator/http-server.js > "${WORK}/http-server.js" || {
  say "PROBE=ERROR cannot resolve origin/main:src/coordinator/http-server.js"
  exit 2
}
if grep -q "api/acs" "${WORK}/http-server.js"; then
  say "PROBE=ERROR origin/main's http-server.js DOES reference /api/acs -- it is not a"
  say "  bridge-free tree, so it is not a valid negative control."
  exit 2
fi
say "PASS  the negative-control tree carries no /api/acs bridge"
passes=$((passes + 1))

# ── 1. both containers, one image, one differing file ─────────────────────

say ""
say "=== 1. both containers come up, from ONE image, differing in one file ==="
docker rm -f "${NEG_NAME}" "${POS_NAME}" >/dev/null 2>&1 || true

# POS: the image's own http-server.js (the bridge-bearing one).
docker run -d --rm --name "${POS_NAME}" \
  -p "${POS_PORT}:8080" -e COORDINATOR_HOST=0.0.0.0 \
  --env-file "${HOME}/.aware/credentials.env" \
  "${BRIDGE_IMAGE}" >/dev/null 2>&1 || {
  say "PROBE=ERROR cannot start the positive-control container"
  exit 2
}

# NEG: the SAME image, with main's bridge-free http-server.js over it.
docker run -d --rm --name "${NEG_NAME}" \
  -p "${NEG_PORT}:8080" -e COORDINATOR_HOST=0.0.0.0 \
  --env-file "${HOME}/.aware/credentials.env" \
  -v "${WORK}/http-server.js:/app/src/coordinator/http-server.js:ro" \
  "${BRIDGE_IMAGE}" >/dev/null 2>&1 || {
  say "PROBE=ERROR cannot start the negative-control container"
  exit 2
}

wait_healthy() {
  local name="$1"
  for _ in $(seq 1 45); do
    local status
    status="$(docker inspect -f '{{.State.Health.Status}}' "${name}" 2>/dev/null || echo none)"
    if [ "${status}" = "healthy" ]; then return 0; fi
    if [ "${status}" = "unhealthy" ] || [ "${status}" = "exited" ]; then return 1; fi
    sleep 2
  done
  return 1
}

for pair in "${POS_NAME}:positive-control" "${NEG_NAME}:negative-control"; do
  name="${pair%%:*}"; label="${pair##*:}"
  if wait_healthy "${name}"; then
    say "PASS  the ${label} container is healthy"
    passes=$((passes + 1))
  else
    say "FAIL  the ${label} container never became healthy"
    docker logs "${name}" 2>&1 | tail -20
    fails=$((fails + 1))
    say "PROBE=ERROR the ${label} container is not usable"
    exit 2
  fi
done

# ── 2. the probe PASSES against the bridge-bearing container ──────────────

say ""
say "=== 2. the probe PASSES against the bridge-bearing coordinator ==="
node "${PROBE}" --base "http://127.0.0.1:${POS_PORT}" > "${WORK}/pos.out" 2>&1
pos_rc=$?
if [ "${pos_rc}" -eq 0 ]; then
  say "PASS  the deployed probe passes against the bridge-bearing coordinator (rc=0)"
  passes=$((passes + 1))
else
  say "FAIL  the probe does NOT pass against the bridge-bearing coordinator (rc=${pos_rc})"
  sed -n '1,80p' "${WORK}/pos.out"
  fails=$((fails + 1))
  say "PROBE=ERROR without a working positive leg the negative leg proves nothing"
  exit 2
fi

# ── 3. the SAME probe FAILS against the tree WITHOUT the bridge ──────────

say ""
say "=== 3. the SAME probe FAILS against the tree WITHOUT the bridge ==="
node "${PROBE}" --base "http://127.0.0.1:${NEG_PORT}" > "${WORK}/neg.out" 2>&1
neg_rc=$?
if [ "${neg_rc}" -ne 0 ]; then
  say "PASS  the probe FAILS without the bridge (rc=${neg_rc})"
  passes=$((passes + 1))
else
  say "FAIL  the probe PASSES without the bridge (rc=0) -- it is VACUOUS"
  fails=$((fails + 1))
fi

# The failure must be the BRIDGE's assertions, not an unrelated one (a
# connection error, say). The positive control is the discriminator: with
# the surface genuinely absent, P1 (a well-formed request is 200) fails,
# and so do the malformed/missing-body status assertions.
for expect in "P1 a well-formed request is 200" "M1 a malformed body is 400" "N1 a missing body is 400"; do
  if grep -q "FAIL  ${expect}" "${WORK}/neg.out"; then
    say "PASS  the negative-control run failed on '${expect}'"
    passes=$((passes + 1))
  else
    say "FAIL  the negative-control run did NOT fail on '${expect}'"
    fails=$((fails + 1))
  fi
done

# ── 4. the probe passes AGAIN ────────────────────────────────────────────

say ""
say "=== 4. the probe passes AGAIN against the bridge-bearing coordinator ==="
node "${PROBE}" --base "http://127.0.0.1:${POS_PORT}" > "${WORK}/pos2.out" 2>&1
pos2_rc=$?
chk "the deployed probe still passes (rc)" "${pos2_rc}" "0"
if [ "${pos2_rc}" -ne 0 ]; then sed -n '1,80p' "${WORK}/pos2.out"; fi

say ""
if [ "${fails}" -ne 0 ]; then
  say "PROBE=FAIL fails=${fails} passes=${passes}"
  exit 1
fi
say "PROBE=OK passes=${passes}"
say "The deployed probe measures the BRIDGE: it fails without it and passes with it."
exit 0
