#!/usr/bin/env python3
"""
MEASUREMENT — would a static type checker have caught the defects that were
ACTUALLY found in this repo?

Method (defect-to-diagnostic join):
  1. For each defect-fixing commit, take the PRE-FIX commit.
  2. The lines the fix touched are the defect's candidate sites. The fix
     diff gives the pre-fix line numbers of the changed regions.
  3. Run tsc --checkJs on the pre-fix tree and collect the diagnostics.
  4. Join: a defect is TYPE-CATCHABLE if a diagnostic exists in the same
     FILE within +/-CONTEXT lines of a changed region.
  5. Report the join rate per defect, per severity, and in aggregate.

This is deliberately conservative: it credits a type checker only for a
diagnostic NEAR the fix site. A defect in the same file 400 lines away is
not a catch.

Usage: python3 scripts/defect-typecheckability.py
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
# The TypeScript compiler is resolved from PATH or from a TSC env var, so
# this script carries no host-specific path.
TSC = os.environ.get("TSC_BIN", "tsc")
CONTEXT = 12  # lines of slack around a changed region

# The defect-fixing commits under study, with their severity rubric.
COMMITS = {
    "72c6243c": {
        "label": "ACS adversarial review (13 fail-open defects)",
        "parent": "ed6c5da8",
        "worktree": "/tmp/aware-pre-72c6243c",
        "severity": {"CRITICAL-1": "critical", "CRITICAL-2": "critical",
                     "HIGH-1": "high", "HIGH-2": "high", "HIGH-3": "high",
                     "HIGH-4": "high", "MEDIUM-1": "medium", "MEDIUM-2": "medium",
                     "MEDIUM-3": "medium", "MEDIUM-4": "medium", "MEDIUM-5": "medium",
                     "LOW-1": "low"}
    },
    "009b2bda": {
        "label": "ACS Phase 3 review (3 parser/resolver defects)",
        "parent": "443db3a8",
        "worktree": "/tmp/aware-pre-009b2bda",
        "severity": {"YAML-1": "high", "PATH-1": "medium", "PATH-2": "medium"}
    },
    "57f6986c": {
        "label": "PR #38 Critic review (policies effect-verification)",
        "parent": "6a658dc2",
        "worktree": "/tmp/aware-pre-57f6986c",
        "severity": {"CRITICAL": "critical", "MAJOR 1": "major", "MAJOR 2": "major",
                     "MAJOR 3": "major"}
    },
}

# tsc prints paths relative to the tsconfig's location, so the same file can
# appear as "src/acs/x.js" or "../../../tmp/<wt>/src/acs/x.js" depending on
# where the config lives. Anchor on the "src/" segment anywhere in the path
# and keep the remainder, so both forms normalise to the same key.
DIAG_RE = re.compile(r"^(?:\S*/)?(src/[^(]+)\((\d+),(\d+)\): error (TS\d+): (.*)$")


def changed_regions(repo, commit):
    """Pre-fix line regions the fix touched, per file."""
    out = subprocess.run(
        ["git", "diff", "-U0", f"{commit}^", commit, "--", "src/"],
        cwd=repo, capture_output=True, text=True
    ).stdout
    regions = {}
    cur = None
    for ln in out.split("\n"):
        if ln.startswith("+++ b/"):
            cur = ln[6:]
        # The '-' side is the PRE-FIX line numbering, which is the numbering
        # the pre-fix tsc run reports. Joining on the '+' side would compare
        # post-fix coordinates against pre-fix diagnostics.
        m = re.match(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@", ln)
        if m and cur:
            start = int(m.group(1))
            count = int(m.group(2) or 1)
            regions.setdefault(cur, []).append((start, start + max(count - 1, 0)))
    return regions


def diagnostics(worktree):
    p = os.path.join(worktree, "tsconfig.probe.json")
    r = subprocess.run([TSC, "-p", p], cwd=worktree, capture_output=True, text=True)
    diags = {}
    for ln in (r.stdout + r.stderr).split("\n"):
        m = DIAG_RE.match(ln)
        if m:
            diags.setdefault(m.group(1), []).append({
                "line": int(m.group(2)), "code": m.group(4), "msg": m.group(5)
            })
    return diags


def main():
    results = []
    for commit, meta in COMMITS.items():
        wt = meta["worktree"]
        if not os.path.isdir(wt):
            print(f"SKIP {commit}: worktree {wt} missing", file=sys.stderr)
            continue
        regions = changed_regions(REPO, commit)
        diags = diagnostics(wt)
        for path, regs in regions.items():
            # Only count regions in files that still exist at the pre-fix commit
            if not os.path.isfile(os.path.join(wt, path)):
                continue
            for (s, e) in regs:
                near = []
                for d in diags.get(path, []):
                    if s - CONTEXT <= d["line"] <= e + CONTEXT:
                        near.append(d)
                results.append({
                    "commit": commit,
                    "label": meta["label"],
                    "file": path,
                    "pre_fix_range": [s, e],
                    "type_catchable": len(near) > 0,
                    "diagnostics": near[:4]
                })
    json.dump(results, open("/tmp/tscheck/defect-join.json", "w"), indent=1)

    print(f"changed regions examined : {len(results)}")
    catch = [r for r in results if r["type_catchable"]]
    print(f"type-catchable           : {len(catch)}")
    print(f"NOT type-catchable       : {len(results) - len(catch)}")
    print()
    print("=== catchable ===")
    for r in catch:
        d = r["diagnostics"][0]
        print(f"  {r['commit'][:8]} {r['file']}:{r['pre_fix_range'][0]}-{r['pre_fix_range'][1]}"
              f"  <- {d['code']} {d['msg'][:70]}")
    print()
    print("=== NOT catchable ===")
    for r in results:
        if not r["type_catchable"]:
            print(f"  {r['commit'][:8]} {r['file']}:{r['pre_fix_range'][0]}-{r['pre_fix_range'][1]}")


if __name__ == "__main__":
    main()
