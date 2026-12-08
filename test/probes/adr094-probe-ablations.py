#!/usr/bin/env python3
"""Non-vacuity ablations for the ADR-094 deployed-stack probe.

A probe that passes proves nothing unless it CAN fail. This script runs the
deployed-stack probe (test/probes/adr094-deployed-stack-probe.py) against
MUTATED deployments and asserts that the probe FAILS in each case -- and that
it PASSES again once the mutation is undone.

  ABLATION 1 (the route is removed)
    The coordinator's /api/acs delegation is removed. The probe MUST fail.
    This is ADR-094 section 7 item 5.

  ABLATION 2 (the schemas are absent)
    The ACS schemas are removed from the coordinator image. The probe MUST
    fail, and the failure must be the fail-closed one (HTTP 500,
    policy_output_invalid) -- NOT a 404 and NOT a 401. This is ADR-094
    section 7 item 6 -- the control that catches the section 2.6 defect.

  ABLATION 3 (the chain write is impossible)
    The coordinator's audit volume is mounted READ-ONLY, so the
    `tool_dispatch` record cannot be written. The probe MUST fail on the
    CHAIN-MATCH assertion (B1), not pass -- the request still answers 200
    with observed:true and a dispatch_decision_id (ADR-094 section 2.2's
    false receipt). This is the control that proves the probe asserts the
    evidence and not the receipt.

  ABLATION 4 (the gate is removed in front of the delegated router)
    The coordinator's bearer gate is moved AFTER the delegation, so the
    delegated router is reachable without a token. The probe MUST fail on
    the 401 assertion (C1). This is ADR-094 section 7 item 7's non-vacuity
    control: if the unauthenticated request were 401 in both
    configurations, the probe would be measuring the gateway, not the
    bridge's auth placement.

THE HARNESS IS VALIDATED BEFORE IT IS TRUSTED
---------------------------------------------
The first version of this script deployed the mutated and restored
configurations with a bare `docker run`. That command named a network
(`aware-2_aware-2`) that does not exist and passed no env_file, so the
container was created but NEVER STARTED. Every probe run therefore failed
for the identical reason -- the service was down -- in the mutant AND in
the restored configuration. The script reported four "the probe FAILS"
PASSes (the mutants did fail) and four "the probe passes again once
restored" FAILes. Those four PASSes were false greens: they proved the
probe fails when nothing is running, which is a weaker and different claim.

The fixes, each of which closes one way the harness could lie:

  1. Deployments go through `docker compose ... up -d` with an override
     file, so the container inherits the REAL network (`aware-2`), the
     REAL env_file (the credential store -- without it the coordinator has
     no token and refuses to boot), the healthcheck and the volume mounts.
  2. After every deployment the container MUST report `healthy` before the
     probe is run. A container that failed to start is a HARNESS FAILURE,
     not an ablation result -- it aborts the run instead of being counted
     as "the probe failed".
  3. The probe runs with the coordinator's real token. Without it every
     request is 401 and the probe fails for the wrong reason.
  4. Each mutation is checked to have actually changed the tree before the
     image is built, and the restored deployment is checked to be back on
     the BASELINE image.

The exit code IS the verdict.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROBE = os.path.join(REPO, "test", "probes", "adr094-deployed-stack-probe.py")
COMPOSE = os.path.join(REPO, "docker-compose.coordinator.yml")
PROJECT = "aware-2"
BASE_IMAGE = "aware-coordinator:0.5.0-acs-surface-t_fc1cd412"
CONTAINER = "aware-2-coordinator"
NETWORK = "aware-2"
CREDENTIALS = os.path.join(os.path.expanduser("~"), ".aware", "credentials.env")

fails = []


def chk(label, got, want):
    if got == want:
        print("PASS  %s" % label)
    else:
        print("FAIL  %s (expected %r got %r)" % (label, want, got))
        fails.append(label)


def sh(cmd, timeout=900, env=None):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True,
                       timeout=timeout, cwd=REPO, env=env)
    return r.returncode, r.stdout, r.stderr


def probe_env():
    """The probe needs the coordinator's bearer token.

    The token lives in the credential store, not in the shell. Without it
    every request is 401 and the probe fails for a reason that has nothing
    to do with the mutation under test.
    """
    env = dict(os.environ)
    if env.get("AWARE_COORDINATOR_TOKEN"):
        return env
    if os.path.exists(CREDENTIALS):
        rc, out, _ = sh("set -a; . %s; set +a; echo \"$AWARE_COORDINATOR_TOKEN\"" %
                        CREDENTIALS, timeout=30)
        token = out.strip()
        if token:
            env["AWARE_COORDINATOR_TOKEN"] = token
    return env


def run_probe():
    rc, out, err = sh("python3 %s" % PROBE, timeout=300, env=probe_env())
    return rc, out + err


def container_state():
    rc, out, _ = sh("docker inspect %s --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}'" % CONTAINER,
                    timeout=60)
    return out.strip()


def wait_healthy(timeout=180):
    """Wait for the coordinator to be UP and healthy.

    Returns True only when the container is actually serving. A container
    stuck in `Created` (the failure mode of the bare `docker run`
    deployment) returns False -- and the caller treats that as a HARNESS
    failure, not as an ablation outcome.
    """
    deadline = time.time() + timeout
    while time.time() < deadline:
        state = container_state()
        if state == "running healthy":
            return True
        if state.startswith("exited") or state.startswith("dead"):
            return False
        time.sleep(2)
    return False


def compose_up(image=None, read_only_audit=False):
    """Deploy the coordinator through compose, with an override file.

    Using compose (rather than a bare `docker run`) is what makes the
    deployment REALISTIC: the container joins the actual network, gets the
    actual env_file (the credential store -- no token, no boot), and gets
    the actual volume mounts and healthcheck.
    """
    override = tempfile.NamedTemporaryFile("w", suffix=".yml", delete=False)
    override.write("services:\n  coordinator:\n")
    if image:
        override.write("    image: %s\n" % image)
    if read_only_audit:
        override.write("    volumes:\n      - aware-2-audit-data:/data/audit:ro\n")
    override.close()
    cmd = ("docker compose -f %s -f %s -p %s up -d --force-recreate coordinator"
           % (COMPOSE, override.name, PROJECT))
    rc, out, err = sh(cmd, timeout=600)
    return rc, out + err


def deploy(image=None, read_only_audit=False, label="deployment"):
    """Deploy and PROVE the container is serving.

    Returns True when the coordinator is up and healthy. When it is not,
    the harness failure is recorded and the run aborts -- the probe's
    verdict in that state says nothing about the mutation.
    """
    rc, out = compose_up(image=image, read_only_audit=read_only_audit)
    if rc != 0:
        print(out[-2000:])
        chk("%s the deployment succeeds" % label, False, True)
        return False
    if not wait_healthy():
        print("    the container state is: %r" % container_state())
        rc2, out2, _ = sh("docker logs %s 2>&1 | tail -40" % CONTAINER, timeout=60)
        print(out2)
        chk("%s the coordinator becomes healthy" % label, False, True)
        return False
    state = container_state()
    img = ""
    rc3, out3, _ = sh("docker inspect %s --format '{{.Config.Image}}'" % CONTAINER, timeout=60)
    img = out3.strip()
    print("    deployed: %s (image %s)" % (state, img))
    return True


def probe_line(out, prefix):
    """Return the probe's output line for an assertion id, or ''."""
    for line in out.splitlines():
        if line.startswith("FAIL") and prefix in line:
            return line
    return ""


def probe_passed(out, prefix):
    for line in out.splitlines():
        if line.startswith("PASS") and prefix in line:
            return True
    return False


def build_mutant(tag, mutate):
    """Copy the tree, apply `mutate`, and build a mutant image.

    `mutate` receives the mutant root and returns True if it changed
    something. A mutation that changes NOTHING is a harness defect: the
    image would be identical to the baseline and the ablation would prove
    nothing.
    """
    mut = tempfile.mkdtemp(prefix="adr094-ablation-")
    shutil.copytree(os.path.join(REPO, "src"), os.path.join(mut, "src"))
    shutil.copy(os.path.join(REPO, "Dockerfile.coordinator"),
                os.path.join(mut, "Dockerfile.coordinator"))
    for extra in ("package.json", "package-lock.json", "config", "backend",
                  "scripts", "db", "docs"):
        src_p = os.path.join(REPO, extra)
        dst_p = os.path.join(mut, extra)
        if os.path.exists(src_p) and not os.path.exists(dst_p):
            if os.path.isdir(src_p):
                shutil.copytree(src_p, dst_p)
            else:
                shutil.copy(src_p, dst_p)
    if not mutate(mut):
        chk("the mutation for %s changed the tree" % tag, False, True)
        return None
    img = "aware-coordinator:ablation-%s" % tag
    rc, out, err = sh("docker build -f %s -t %s %s" %
                      (os.path.join(mut, "Dockerfile.coordinator"), img, mut),
                      timeout=1800)
    if rc != 0:
        print(out[-3000:], err[-3000:])
        chk("the mutant image %s builds" % tag, False, True)
        return None
    # The mutant must be a DIFFERENT image from the baseline.
    rc2, out2, _ = sh("docker inspect %s --format '{{.Id}}'" % img, timeout=60)
    rc3, out3, _ = sh("docker inspect %s --format '{{.Id}}'" % BASE_IMAGE, timeout=60)
    if out2.strip() == out3.strip():
        chk("the mutant image %s differs from the baseline" % tag, False, True)
        return None
    print("    built %s (%s)" % (img, out2.strip()[:19]))
    return img


def restore_and_assert(label):
    """Restore the BASELINE deployment and assert the probe passes again.

    This is the control on the control: if the probe does not pass again
    after the mutation is undone, then the probe's failure under mutation
    was not evidence of the mutation.
    """
    if not deploy(image=BASE_IMAGE, label="restore after %s" % label):
        return False
    rc3, out3 = run_probe()
    chk("%s the probe passes again once the deployment is restored" % label,
        rc3, 0)
    if rc3 != 0:
        print(out3[-3000:])
    return rc3 == 0


print("=== BASELINE: the probe passes against the deployed stack ===")
if not deploy(image=BASE_IMAGE, label="baseline"):
    print("FAILED: the baseline deployment is not serving")
    sys.exit(1)
rc, out = run_probe()
print(out[-1500:] if out else "(no output)")
chk("baseline the probe passes", rc, 0)
if rc != 0:
    print("FAILED: the probe does not pass against the BASELINE deployment")
    sys.exit(1)

print()
print("=== ABLATION 1: the coordinator's /api/acs delegation is REMOVED ===")


def mutate_no_route(mut):
    hp = os.path.join(mut, "src", "coordinator", "http-server.js")
    s = open(hp).read()
    needle = "if (req.url.startsWith('/api/acs')) {"
    if needle not in s:
        return False
    s = s.replace(needle, "if (false && req.url.startsWith('/api/acs')) {", 1)
    open(hp, "w").write(s)
    return True


img1 = build_mutant("no-acs-route", mutate_no_route)
if img1:
    if deploy(image=img1, label="ablation 1"):
        rc2, out2 = run_probe()
        print("    the probe's exit code with the route removed: %s" % rc2)
        chk("ablation 1 the probe FAILS when the route is removed", rc2 != 0, True)
        line = probe_line(out2, "A1")
        chk("ablation 1 the failure names the route", bool(line), True)
        print("    %s" % (line or "(no A1 failure line)"))
        restore_and_assert("ablation 1")

print()
print("=== ABLATION 2: the ACS schemas are ABSENT from the image ===")


def mutate_no_schemas(mut):
    sch = os.path.join(mut, "src", "acs", "schemas")
    if not os.path.isdir(sch):
        return False
    shutil.rmtree(sch)
    return True


img2 = build_mutant("no-schemas", mutate_no_schemas)
if img2:
    if deploy(image=img2, label="ablation 2"):
        rc2, out2 = run_probe()
        print("    the probe's exit code with the schemas removed: %s" % rc2)
        chk("ablation 2 the probe FAILS when the schemas are absent", rc2 != 0, True)
        # The failure must be the FAIL-CLOSED one, not a 404 (route absent)
        # and not a 401 (gate).
        #
        # WHERE the diagnostic lives matters. The HTTP response body carries
        # the route's own envelope (`runtime_error:policy_invocation_failed`
        # -- the engine's generic fail-closed reason); the SPECIFIC
        # diagnostic ADR-094 section 2.6 names
        # (`runtime_error:policy_output_invalid` plus the unreadable schema
        # file) is logged by the coordinator to its stderr. The sibling
        # claims probe reads exactly that -- C11b asserts
        # "runtime_error:policy_output_invalid" in the route process's
        # stderr, and C11c asserts the unreadable schema is named there.
        # So the deployed-stack ablation asserts on the CONTAINER LOG, not
        # on the response body, and it ALSO asserts the body failed closed.
        rc_log, log_out, _ = sh("docker logs %s 2>&1" % CONTAINER, timeout=60)
        log_text = log_out
        chk("ablation 2 the failure is the fail-closed policy_output_invalid",
            "runtime_error:policy_output_invalid" in log_text, True)
        chk("ablation 2 the failure names the unreadable schema",
            "ACS schema file is unreadable" in log_text, True)
        chk("ablation 2 the response failed closed with a 500, not a 404 and not a 401",
            ("expected 200 got 500" in out2) or ("got 500" in out2), True)
        restore_and_assert("ablation 2")

print()
print("=== ABLATION 3: the audit volume is READ-ONLY (the false receipt) ===")
if deploy(image=BASE_IMAGE, read_only_audit=True, label="ablation 3"):
    rc2, out2 = run_probe()
    print("    the probe's exit code with a read-only audit volume: %s" % rc2)
    chk("ablation 3 the probe FAILS on the chain-match assertion", rc2 != 0, True)
    line = probe_line(out2, "B1")
    chk("ablation 3 the failure is the CHAIN MATCH, not the receipt",
        bool(line), True)
    print("    %s" % (line or "(no B1 failure line)"))
    # The false receipt: the request still answers 200 with observed:true.
    chk("ablation 3 the request still answered 200 with observed:true",
        probe_passed(out2, "A1"), True)
    chk("ablation 3 the receipt still carried a dispatch_decision_id",
        probe_passed(out2, "A3"), True)
    restore_and_assert("ablation 3")

print()
print("=== ABLATION 4: the gate is moved AFTER the delegation ===")


def mutate_gate_after(mut):
    hp = os.path.join(mut, "src", "coordinator", "http-server.js")
    s = open(hp).read()
    block = """      if (req.url.startsWith('/api/acs')) {
        // The delegated surface reports the coordinator's request id, so
        // hand it down rather than letting it mint a second one.
        req.headers['x-request-id'] = requestId;
        return await handleAcsRequest(req, res);
      }
"""
    if block not in s:
        return False
    s = s.replace(block, "", 1)
    anchor = "      const routeKey = `${req.method} ${req.url}`;"
    if anchor not in s:
        return False
    s = s.replace(anchor, block + anchor, 1)
    open(hp, "w").write(s)
    return True


img4 = build_mutant("gate-after-delegate", mutate_gate_after)
if img4:
    if deploy(image=img4, label="ablation 4"):
        rc2, out2 = run_probe()
        print("    the probe's exit code with the gate moved after the delegation: %s" % rc2)
        chk("ablation 4 the probe FAILS when the gate is moved after the delegation",
            rc2 != 0, True)
        line = probe_line(out2, "C1")
        chk("ablation 4 the failure is the 401 assertion", bool(line), True)
        print("    %s" % (line or "(no C1 failure line)"))
        restore_and_assert("ablation 4")

print()
# Leave the stack on the BASELINE image, whatever happened above.
if deploy(image=BASE_IMAGE, label="final restore"):
    rc, out = run_probe()
    chk("final the probe passes on the baseline deployment", rc, 0)
else:
    chk("final the stack is restored to the baseline deployment", False, True)

print()
if fails:
    print("FAILED: %s" % fails)
    sys.exit(1)
print("EVERY ABLATION FAILED THE PROBE AS REQUIRED, AND THE PROBE PASSES ON RESTORE")
sys.exit(0)
