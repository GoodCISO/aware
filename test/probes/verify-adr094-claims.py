import os, sys, json, subprocess, tempfile, shutil, urllib.request, urllib.error

# The repo root is derived from this file's own location, so the probe
# carries no host-specific path (the pre-commit gitleaks rule
# `aware-host-path-disclosure` flags an absolute home path in a public file).
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
fails = []

def chk(label, got, want):
    if str(got) == str(want):
        print(f"PASS  {label}")
    else:
        print(f"FAIL  {label} (expected {want!r} got {got!r})")
        fails.append(label)

def sh(cmd):
    r = subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=REPO)
    return r.stdout.strip()

# C3: no docs/ in any deployed image
for c in ["aware-2-gateway", "aware-2-coordinator"]:
    chk(f"C3 {c} has no /app/docs",
        sh(f"docker exec {c} sh -c 'ls /app/docs 2>/dev/null | wc -l'"), "0")
chk("C3d default Dockerfile copies no docs",
    sh("grep -c 'COPY --from=build /app/docs' Dockerfile"), "0")

# C4: schema dir resolves under docs/
chk("C4 schema dir under docs/",
    sh("grep -c \"path.join(__dirname, '..', '..', 'docs', 'acs', 'schemas')\" src/acs/schemas.js"), "1")

# C5: gateway forwards req.headers wholesale
chk("C5 gateway forwards req.headers",
    sh("grep -c 'const fwdHeaders = { ...req.headers };' src/gateway/server.js"), "1")

# C6: no tool EXECUTOR — only occurrence of executeTool is a comment
occ = sh("grep -rn 'executeTool' src/ | grep -v node_modules")
chk("C6 executeTool appears only in a comment",
    "yes" if "host-adapter.js" in occ and ":19://" in occ else "no", "yes")

# C7: ADR-094 was FREE before the commit that introduced it.
#
# The original claim ("no ADR-094 doc on any ref", asserted with
# `git log --all --diff-filter=A -- '*ADR-094*' | wc -l == 0`) is FALSE on
# any tree that carries ADR-094, because the commit that ADDS the probe is
# the commit that ADDS the document.  The claim is re-scoped to the tree it
# was actually for: the ADR-094 namespace was unused BEFORE the introducing
# commit.  Measured on the introducing commit 61b69b3b: its parent tree has
# 0 ADR-094 paths, and exactly one commit across every ref adds one.
ADR094_GLOB = "*ADR-094*"
_introducers = sh("git log --all --oneline --diff-filter=A -- '%s'" % ADR094_GLOB)
_introducer_list = [l for l in _introducers.splitlines() if l.strip()]
chk("C7 exactly one commit across every ref introduces an ADR-094 doc",
    len(_introducer_list), 1)
_introducer_sha = _introducer_list[0].split()[0] if len(_introducer_list) == 1 else ""
# NOTE: `git ls-tree -- '*ADR-094*'` does NOT match a nested path
# (docs/adr/ADR-094-....md) — the glob is matched against the full path.
# Count with grep over the flat path list instead.
chk("C7 ADR-094 namespace was free before the introducing commit",
    sh("git ls-tree -r --name-only %s^ | grep -c 'ADR-094' || true" % _introducer_sha),
    "0")
chk("C7 the tree carrying ADR-094 has exactly one ADR-094 doc",
    sh("git ls-tree -r --name-only HEAD | grep -c 'ADR-094' || true"),
    "1")
# Scope: C7b asks whether any LIVE DOCUMENT cites ADR-094 with another
# meaning. The probe directory is excluded wholesale, because a probe
# necessarily NAMES the ADR it verifies: a scratch copy of this file
# (e.g. a negative control) would otherwise make C7b fail on its own
# presence — a failure that says nothing about the tree.
chk("C7b no live doc cites ADR-094 with another meaning",
    sh("grep -rn 'ADR-094' docs/ src/ test/ 2>/dev/null | grep -v '^test/probes/' | grep -v 'ADR-094-aware-tool-observation' | grep -v 'ADR-084-aware-effect-verification.md' | wc -l"), "0")

# C8/C9: false receipt — id present, no record written, under a read-only AUDIT_DIR
ro = tempfile.mkdtemp()
probe_js = """
const fs=require('fs');
const {getToolObservationRuntime}=require('%s/src/policies/tool-observation-runtime');
const rt=getToolObservationRuntime();
(async()=>{const F=process.env.AUDIT_DIR+'/decision-chain.jsonl';
const r=await rt.observeToolCall({toolId:'exec:bash',parameters:{command:'x'},sessionId:'s',agentId:'a',verdict:{decision:'allow'},interventionPoint:'pre_tool_call'});
console.log(JSON.stringify({id:r.dispatchDecisionId||null,bytes:fs.existsSync(F)?fs.statSync(F).size:0}));})();
""" % REPO
pf = "/tmp/vc8-probe.js"
open(pf, "w").write(probe_js)
os.chmod(pf, 0o644)
os.chmod(ro, 0o555)  # make the audit dir read-only AFTER the probe file is written
env = dict(os.environ, AUDIT_DIR=ro)
out = subprocess.run(["node", pf], capture_output=True, text=True, env=env, cwd=REPO).stdout.strip().splitlines()
res = {}
for line in reversed(out):
    try:
        res = json.loads(line)
        break
    except Exception:
        continue
chk("C8 read-only mount still yields a dispatch id", bool(res.get("id")), True)
chk("C9 no record written under read-only mount", res.get("bytes"), 0)

# C10/C11: route with docs/ vs without
def build_tree(with_docs):
    d = tempfile.mkdtemp()
    shutil.copytree(os.path.join(REPO, "src"), os.path.join(d, "src"))
    if with_docs:
        shutil.copytree(os.path.join(REPO, "docs"), os.path.join(d, "docs"))
    os.symlink(os.path.join(REPO, "node_modules"), os.path.join(d, "node_modules"))
    return d

runner = """
const express=require('%s/node_modules/express');
const router=require('%s/src/api/routes/acs');
const app=express();app.use(express.json());app.use('/api/acs',router);
const s=app.listen(%d,async()=>{
 const r=await fetch('http://127.0.0.1:%d/api/acs/evaluate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({intervention_point:'pre_tool_call',tool_name:'exec:bash',snapshot:{tool_call:{name:'exec:bash',args:{command:'echo hi'}}}})});
 const t=await r.text();
 console.log(JSON.stringify({status:r.status,observed:/"observed":true/.test(t)}));
 s.close();});
"""

def run_route(tree, port, audit=None):
    js = os.path.join(tree, "run.js")
    open(js, "w").write(runner % (REPO, tree, port, port))
    env = dict(os.environ)
    if audit:
        env["AUDIT_DIR"] = audit
    r = subprocess.run(["node", js], capture_output=True, text=True, env=env, cwd=tree)
    lines = [l for l in r.stdout.strip().splitlines() if l.startswith("{")]
    return json.loads(lines[-1]) if lines else {"status": 0, "observed": False}

full = build_tree(True)
audit = tempfile.mkdtemp()
res = run_route(full, 19980, audit)
chk("C10 route observes with docs/ present", res, {"status": 200, "observed": True})
chain = os.path.join(audit, "decision-chain.jsonl")
n = 0
if os.path.exists(chain):
    n = sum(1 for l in open(chain) if '"tool_dispatch"' in l)
chk("C10b exactly one tool_dispatch record written", n, 1)

nodocs = build_tree(False)
res = run_route(nodocs, 19981)
chk("C11 negative control: no docs -> fail closed", res, {"status": 500, "observed": False})

# C12: express delegates from a raw node:http server
js = """
const express=require('%s/node_modules/express');const http=require('http');
const app=express();app.use(express.json());app.post('/x',(q,s)=>s.json({ok:true}));
const srv=http.createServer((q,s)=>app(q,s));srv.listen(19979,async()=>{const r=await fetch('http://127.0.0.1:19979/x',{method:'POST',body:'{}'});console.log(r.status);srv.close();});
""" % REPO
open("/tmp/vc12.js", "w").write(js)
def last_line(out):
    lines = [l for l in out.strip().splitlines() if l.strip()]
    return lines[-1] if lines else "<no output>"

chk("C12 express delegates from raw node:http",
    last_line(subprocess.run(["node", "/tmp/vc12.js"], capture_output=True, text=True).stdout), "200")

# C13: ESM -> CJS router bridge
js = """
import { createRequire } from 'node:module';
const require = createRequire(process.cwd()+'/x.js');
try { require('%s/src/api/routes/acs'); console.log('OK'); } catch(e){ console.log('FAIL '+e.code); }
""" % REPO
open("/tmp/vc13.mjs", "w").write(js)
chk("C13 ESM reaches the CJS router via createRequire",
    last_line(subprocess.run(["node", "/tmp/vc13.mjs"], capture_output=True, text=True).stdout), "OK")

print()
if fails:
    print(f"FAILED: {fails}")
    sys.exit(1)
print("ALL CLAIMS VERIFIED")
sys.exit(0)
