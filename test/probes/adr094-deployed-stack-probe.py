#!/usr/bin/env python3
"""Deployed-stack probe for ADR-094 (card t_fc1cd412).

Exercises the RUNNING stack (gateway 18080 -> coordinator) and asserts the
acceptance criteria. Exits non-zero on failure: the exit code IS the
verdict (a probe that always exits 0 cannot gate anything -- see the
sibling card on verify-adr094-claims.py).
"""
import json, os, subprocess, sys, urllib.request, urllib.error

GATEWAY = "http://127.0.0.1:18080"
COORD = "http://127.0.0.1:18081"
TOKEN = os.environ.get("AWARE_COORDINATOR_TOKEN", "")
BODY = {
    "intervention_point": "pre_tool_call",
    "tool_name": "exec:bash",
    "snapshot": {"tool_call": {"name": "exec:bash", "args": {"command": "echo hi"}}},
}
fails = []

def chk(label, got, want):
    if got == want:
        print("PASS  %s" % label)
    else:
        print("FAIL  %s (expected %r got %r)" % (label, want, got))
        fails.append(label)

def post(url, body=None, token=True, raw=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else b"")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    if token and TOKEN:
        req.add_header("Authorization", "Bearer " + TOKEN)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode("utf8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf8", "replace")
    except Exception as e:
        return 0, str(e)

def get(url, token=True):
    req = urllib.request.Request(url, method="GET")
    if token and TOKEN:
        req.add_header("Authorization", "Bearer " + TOKEN)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode("utf8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf8", "replace")
    except Exception as e:
        return 0, str(e)

def jget(url, token=True):
    st, t = get(url, token)
    try:
        return st, json.loads(t)
    except Exception:
        return st, {"_raw": t[:400]}

print("=== A. the route is served, through the GATEWAY, with the token ===")
st, txt = post(GATEWAY + "/api/acs/evaluate", BODY)
chk("A1 HTTP 200 through the gateway", st, 200)
try:
    d = json.loads(txt)
except Exception:
    d = {"_raw": txt[:400]}
chk("A2 observed is true", d.get("observed"), True)
chk("A3 a dispatch_decision_id is present", bool(d.get("dispatch_decision_id")), True)
chk("A4 the receipt names the intervention point that was asked for",
    (d.get("receipt") or {}).get("interception_point"), "pre_tool_call")
# The observation is ADVISORY: it never changes the ACS engine's verdict
# (ADR-040). The verdict here is the engine's own deny -- the kill-switch
# gate cannot be consulted without an agent identity. That is the ENGINE's
# decision, and the observation is recorded beside it, not over it.
chk("A5 the observation is advisory: the verdict is still the engine's",
    isinstance((d.get("verdict") or {}).get("decision"), str), True)
did = d.get("dispatch_decision_id")
print("      dispatch_decision_id = %s" % did)

print()
print("=== B. that id MATCHES a tool_dispatch record in the chain ===")
chain = ""
try:
    chain = subprocess.run(
        ["docker", "exec", "aware-2-coordinator", "cat", "/data/audit/decision-chain.jsonl"],
        capture_output=True, text=True, timeout=60).stdout
except Exception as e:
    chain = ""
found = None
for line in chain.splitlines():
    if did and did in line:
        found = line
        break
chk("B1 the dispatch id appears in the chain", found is not None, True)
if found:
    rec = json.loads(found)
    chk("B2 the matching record is a tool_dispatch", rec.get("action", {}).get("type"), "tool_dispatch")
    chk("B3 the record's decisionId is the returned id", rec.get("decisionId"), did)
else:
    fails.append("B2/B3 could not be evaluated without the record")

print()
print("=== the gate holds on BOTH hops (ADR-094 section 7 item 7) ===")
st_c, txt_c = post(COORD + "/api/acs/evaluate", BODY, token=False)
chk("C1 direct on the coordinator's published port is 401 without the token", st_c, 401)
try:
    dc = json.loads(txt_c)
except Exception:
    dc = {}
chk("C2 the coordinator's auth envelope", dc.get("kind"), "auth")
chk("C3 the coordinator's error envelope", dc.get("error"), "unauthorized")
st_g, txt_g = post(GATEWAY + "/api/acs/evaluate", BODY, token=False)
chk("C4 through the gateway is 401 without the token", st_g, 401)
st_ct, _ = post(COORD + "/api/acs/evaluate", BODY, token=True)
chk("C5 direct on the coordinator WITH the token is not 401", st_ct != 401, True)

print()
print("=== the gateway's contract is unchanged (ADR-094 section 7 item 3) ===")
st, b = jget(GATEWAY + "/budget/status")
chk("D1 GET /budget/status through the gateway", st, 200)
# The gateway's contract is unchanged: /budget/status is still the
# COORDINATOR's budget surface (its own shape), and is NOT an ACS surface.
chk("D2 /budget/status still answers in the coordinator's budget shape",
    (b.get("tier") is not None) and ("spendUsd" in b) and ("ok" in b), True)
chk("D2b /budget/status is not an ACS surface",
    ("observed" not in b) and ("verdict" not in b) and ("receipt" not in b), True)
st_gw, _ = get(GATEWAY + "/budget/status", token=False)
chk("D3 /budget/status still requires the token", st_gw, 401)
st_health, _ = get(GATEWAY + "/health", token=False)
chk("D4 GET /health is still public", st_health, 200)

print()
print("=== the gateway's audit mount is still READ-ONLY (section 7 item 4) ===")
try:
    mounts = json.loads(subprocess.run(
        ["docker", "inspect", "aware-2-gateway", "--format", "{{json .Mounts}}"],
        capture_output=True, text=True, timeout=60).stdout)
    audit = [m for m in mounts if m.get("Destination") == "/data/audit"]
    rw = [m for m in audit if m.get("RW")]
    chk("E1 the gateway mounts /data/audit read-only", (len(audit) == 1 and not rw), True)
    chk("E2 the gateway does NOT mount the tool-log volume",
        any(m.get("Destination") == "/data/tool-logs" for m in mounts), False)
except Exception as e:
    print("FAIL  E (inspect failed): %s" % e)
    fails.append("E")

print()
print("=== the delegated surface speaks the coordinator's contract ===")
st, txt = post(GATEWAY + "/api/acs/evaluate", raw=b"{not json")
chk("F1 a malformed body is 400, not 500", st, 400)
chk("F2 a malformed body is JSON, not HTML", txt.lstrip().startswith("{"), True)
chk("F3 no HTML leaks to the client", ("<!DOCTYPE html>" not in txt) and ("at Object." not in txt), True)
try:
    fd = json.loads(txt)
except Exception:
    fd = {}
chk("F4 the error envelope carries kind", fd.get("kind"), "request")
chk("F5 the error envelope carries a request_id", bool(fd.get("request_id")), True)
st, txt = post(GATEWAY + "/api/acs/nope", BODY)
chk("F6 an unknown ACS path is a JSON 404", st, 404)
chk("F7 the unknown-path 404 is JSON", txt.lstrip().startswith("{"), True)

print()
if fails:
    print("FAILED: %s" % fails)
    sys.exit(1)
print("ALL DEPLOYED-STACK ASSERTIONS PASSED")
sys.exit(0)
