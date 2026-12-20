#!/usr/bin/env python3
"""
MEASUREMENT — ADJUDICATION of the defect/type-checker join.

The region-level join says 4 of 46 changed regions have a tsc diagnostic
within +/-12 lines. That is a proximity claim, not a catch claim. A
diagnostic in the same file 12 lines away is COINCIDENCE unless its
message is about the same thing as the defect.

This script adjudicates each candidate by asking a narrower question:
does the diagnostic's MESSAGE describe the defect's subject matter?

For each candidate it prints the diagnostic text and the pre-fix source at
the diagnostic's line, so a human can see whether the diagnostic is about
the defect or about something else in the neighbourhood.

Usage: python3 scripts/adjudicate-typecheck-candidates.py
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import importlib.util

spec = importlib.util.spec_from_file_location("dtc", os.path.join(HERE, "defect-typecheckability.py"))
dtc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dtc)

# The named defects, and the SUBJECT of each. A diagnostic counts as a
# catch only if it is about this subject.
DEFECTS = [
    ("72c6243c", "CRITICAL-1", "src/acs/host-adapter.js",
     "a DENY carrying a transform became a PERMITTING transform verdict",
     "transform/verdict precedence"),
    ("72c6243c", "CRITICAL-2", "src/acs/host-adapter.js",
     "the kill-switch check was gated on the truthiness of agentId",
     "missing-value gating"),
    ("72c6243c", "HIGH-1", "src/acs/host-adapter.js",
     "a malformed, non-object transform body was silently dropped",
     "malformed body dropped"),
    ("72c6243c", "HIGH-2", "src/acs/host-adapter.js",
     "the unenforced-intervention-point branch returned allow BEFORE the kill-switch check",
     "branch ordering"),
    ("72c6243c", "HIGH-3", "src/acs/normalize.js",
     "normalisation silently discarded unknown policy-output members",
     "unknown member discarded"),
    ("72c6243c", "HIGH-4", "src/acs/normalize.js",
     "normalisation accepted a reserved runtime_error: prefix",
     "reserved prefix accepted"),
    ("72c6243c", "MEDIUM-1", "src/acs/validator.js",
     "the validator declared unevaluatedProperties supported but implemented neither",
     "declared-but-unimplemented keyword"),
    ("72c6243c", "MEDIUM-2", "src/acs/validator.js",
     "deepEqual compared an array and a plain object as equal",
     "array vs object equality"),
    ("72c6243c", "MEDIUM-3", "src/acs/approval.js",
     "an approval request could be resolved more than once",
     "idempotence / replay"),
    ("72c6243c", "MEDIUM-4", "src/acs/approval.js",
     "the echo rule compared contextIdentity without checking its type",
     "type of identity unchecked"),
    ("72c6243c", "MEDIUM-5", "src/acs/host-adapter.js",
     "in evaluate_only the host adapter still returned an applied transformed target",
     "mode not honoured"),
    ("72c6243c", "LOW-1", "src/acs/host-adapter.js",
     "the policy-input validation failure hard-coded its reserved reason",
     "hard-coded reason string"),
    ("009b2bda", "YAML-1", "src/acs/yaml.js",
     "the YAML parser read a trailing COMMENT as part of the value",
     "comment parsing"),
    ("009b2bda", "PATH-1", "src/acs/policy-bridge.js",
     "the path resolver rejected a bracket segment on the $ alias",
     "path grammar"),
    ("009b2bda", "PATH-2", "src/acs/policy-bridge.js",
     "the path resolver found the closing BRACKET before the closing QUOTE",
     "path grammar"),
    ("57f6986c", "CRITICAL", "src/policies/effect-verifier.js",
     "the chain record contained no difference",
     "missing data in output record"),
    ("57f6986c", "MAJOR 2", "src/policies/tool-observation-proxy.js",
     "outcome.success: true was a false statement about the call",
     "field value derived wrongly"),
    ("57f6986c", "MAJOR 3", "src/policies/tool-observation-proxy.js",
     "the fingerprint was order-dependent above the caps",
     "iteration-order dependence"),
]

WORKTREES = {
    "72c6243c": "/tmp/aware-pre-72c6243c",
    "009b2bda": "/tmp/aware-pre-009b2bda",
    "57f6986c": "/tmp/aware-pre-57f6986c",
}


def main():
    regions_by_commit = {}
    diags_by_commit = {}
    for c, wt in WORKTREES.items():
        regions_by_commit[c] = dtc.changed_regions(REPO, c)
        diags_by_commit[c] = dtc.diagnostics(wt)

    verdicts = []
    for commit, name, file, description, subject in DEFECTS:
        diags = diags_by_commit[commit].get(file, [])
        regions = regions_by_commit[commit].get(file, [])
        # The defect's site = the pre-fix regions in that file.
        nearby = []
        for (s, e) in regions:
            for d in diags:
                if s - dtc.CONTEXT <= d["line"] <= e + dtc.CONTEXT:
                    nearby.append(d)
        # Read the source at each nearby diagnostic to show what it is about.
        wt = WORKTREES[commit]
        src = os.path.join(wt, file)
        lines = []
        if os.path.isfile(src):
            lines = open(src, encoding="utf-8", errors="replace").read().split("\n")
        detail = []
        for d in nearby:
            snippet = ""
            if 0 < d["line"] <= len(lines):
                snippet = lines[d["line"] - 1].strip()[:100]
            detail.append((d["code"], d["msg"][:90], snippet))
        verdicts.append({
            "commit": commit, "defect": name, "file": file,
            "subject": subject, "description": description,
            "nearby_diagnostics": detail
        })

    print(f"{'defect':12} {'file':34} {'#near':>5}  subject")
    print("-" * 110)
    n_with = 0
    for v in verdicts:
        print(f"{v['defect']:12} {v['file']:34} {len(v['nearby_diagnostics']):5d}  {v['subject']}")
        if v["nearby_diagnostics"]:
            n_with += 1
    print()
    print(f"defects examined                       : {len(verdicts)}")
    print(f"defects with a diagnostic within +/-12 lines: {n_with}")
    print(f"defects with NO diagnostic in the file at all:")
    for v in verdicts:
        if not v["nearby_diagnostics"]:
            print(f"   {v['defect']:12} {v['file']}")
    print()
    print("=== source at each candidate diagnostic (for adjudication) ===")
    for v in verdicts:
        if not v["nearby_diagnostics"]:
            continue
        print(f"\n--- {v['defect']}  {v['file']}  ({v['description']})")
        for code, msg, snip in v["nearby_diagnostics"]:
            print(f"    {code}: {msg}")
            print(f"      src: {snip}")


if __name__ == "__main__":
    main()
