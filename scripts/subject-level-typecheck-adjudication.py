#!/usr/bin/env python3
"""
MEASUREMENT — SUBJECT-LEVEL adjudication: would a static type checker have
caught each documented defect?

The proximity join (defect-typecheckability.py) answers "is there a
diagnostic near the fix?". That is NOT the question. The question is:
does a diagnostic describe THIS defect?

This script does the tightest possible join — the defect's EXACT pre-fix
site, zero context slack — and additionally greps the whole pre-fix
diagnostic set for the identifiers the defect is about. A defect counts as
type-caught only if a diagnostic mentions its subject matter.

Usage: python3 scripts/subject-level-typecheck-adjudication.py
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import importlib.util

spec = importlib.util.spec_from_file_location("dtc", os.path.join(HERE, "defect-typecheckability.py"))
dtc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dtc)

# defect -> (commit, file, exact pre-fix line of the defect, subject identifiers)
# The "line" is the pre-fix line the fix changed for that defect, read from
# the commit's own hunks; the identifiers are the tokens a type error about
# this defect would have to mention.
DEFECTS = [
    ("72c6243c", "CRITICAL-1", "src/acs/host-adapter.js", "transform verdict precedence",
     ["transform", "verdict", "decision"]),
    ("72c6243c", "CRITICAL-2", "src/acs/host-adapter.js", "kill-switch gated on agentId truthiness",
     ["agentId", "killSwitch", "kill-switch", "isRevoked", "revoked"]),
    ("72c6243c", "HIGH-1", "src/acs/host-adapter.js", "malformed transform body dropped",
     ["transform", "body"]),
    ("72c6243c", "HIGH-2", "src/acs/host-adapter.js", "un-enforced intervention point allows first",
     ["interventionPoint", "intervention_point"]),
    ("72c6243c", "HIGH-3", "src/acs/normalize.js", "unknown policy-output member discarded",
     ["additionalProperties", "unknown", "policy_output"]),
    ("72c6243c", "HIGH-4", "src/acs/normalize.js", "reserved runtime_error: prefix accepted",
     ["reserved", "reason", "runtime_error"]),
    ("72c6243c", "MEDIUM-1", "src/acs/validator.js", "declared-but-unimplemented schema keyword",
     ["unevaluatedProperties", "unevaluatedItems", "supported"]),
    ("72c6243c", "MEDIUM-2", "src/acs/validator.js", "array compared equal to plain object",
     ["deepEqual", "Array.isArray"]),
    ("72c6243c", "MEDIUM-3", "src/acs/approval.js", "approval request resolvable more than once",
     ["resolve", "resolved", "approvalRequestId"]),
    ("72c6243c", "MEDIUM-4", "src/acs/approval.js", "contextIdentity type unchecked",
     ["contextIdentity"]),
    ("72c6243c", "MEDIUM-5", "src/acs/host-adapter.js", "evaluate_only still applies the transform",
     ["evaluate_only", "mayExecute", "mode"]),
    ("72c6243c", "LOW-1", "src/acs/host-adapter.js", "hard-coded reserved reason",
     ["reason"]),
    ("009b2bda", "YAML-1", "src/acs/yaml.js", "trailing comment read as value",
     ["comment", "scalar", "value"]),
    ("009b2bda", "PATH-1", "src/acs/policy-bridge.js", "$ alias rejects bracket segment",
     ["alias", "bracket", "path"]),
    ("009b2bda", "PATH-2", "src/acs/policy-bridge.js", "closing bracket found before closing quote",
     ["bracket", "quote", "segment"]),
    ("57f6986c", "CRITICAL", "src/policies/effect-verifier.js", "chain record carries no difference",
     ["delta", "difference", "change"]),
    ("57f6986c", "MAJOR 2", "src/policies/tool-observation-proxy.js", "outcome.success false statement",
     ["success", "outcome"]),
    ("57f6986c", "MAJOR 3", "src/policies/tool-observation-proxy.js", "order-dependent fingerprint",
     ["fingerprint", "types", "order"]),
]

WORKTREES = {
    "72c6243c": "/tmp/aware-pre-72c6243c",
    "009b2bda": "/tmp/aware-pre-009b2bda",
    "57f6986c": "/tmp/aware-pre-57f6986c",
}


def main():
    diags_by_commit = {c: dtc.diagnostics(wt) for c, wt in WORKTREES.items()}
    regions_by_commit = {c: dtc.changed_regions(REPO, c) for c in WORKTREES}

    caught, missed = [], []
    for commit, name, file, subject, ids in DEFECTS:
        diags = diags_by_commit[commit].get(file, [])
        regions = regions_by_commit[commit].get(file, [])

        # (1) EXACT-site join: a diagnostic on a changed pre-fix line.
        exact = []
        for (s, e) in regions:
            for d in diags:
                if s <= d["line"] <= e:
                    exact.append(d)

        # (2) SUBJECT join: a diagnostic in the SAME FILE that mentions one
        #     of the defect's subject identifiers (case-insensitive).
        subject_hits = []
        for d in diags:
            msg = d["msg"].lower()
            for ident in ids:
                if ident.lower() in msg:
                    subject_hits.append((d, ident))
                    break

        # (3) REPO-WIDE subject join: any file's diagnostics mention it.
        repo_hits = []
        for path, dlist in diags_by_commit[commit].items():
            for d in dlist:
                msg = d["msg"].lower()
                for ident in ids:
                    if ident.lower() in msg:
                        repo_hits.append((path, d, ident))
                        break

        rec = {
            "defect": name, "file": file, "subject": subject,
            "exact": exact, "subject_hits": subject_hits, "repo_hits": repo_hits,
            "file_diag_count": len(diags)
        }
        # A catch requires a diagnostic whose MESSAGE is about the defect.
        if subject_hits or repo_hits:
            caught.append(rec)
        else:
            missed.append(rec)

    print("=== SUBJECT-LEVEL ADJUDICATION ===")
    print(f"defects examined                       : {len(DEFECTS)}")
    print(f"type-caught (a diagnostic names it)   : {len(caught)}")
    print(f"NOT type-caught                       : {len(missed)}")
    print()
    for r in missed:
        note = f"file has {r['file_diag_count']} diagnostic(s)" if r["file_diag_count"] else "file has NO diagnostics at all"
        print(f"  MISS  {r['defect']:12} {r['file']:38} {r['subject']}")
        print(f"        ({note})")
    print()
    for r in caught:
        print(f"  HIT   {r['defect']:12} {r['file']:38} {r['subject']}")
        for d, ident in r["subject_hits"][:3]:
            print(f"        {d['code']} @ {d['line']}: {d['msg'][:80]}")
    print()
    print("=== REASONING-BY-CLASS (the defects are not all the same kind) ===")
    print("""A static type checker catches a defect when the defect is a SHAPE
error: a value has a type the receiving site cannot accept. It does NOT
catch a defect when the value has the RIGHT type and the WRONG MEANING.

  - "a field that should have been present is absent"  -> shape error, CATCHABLE
  - "a field that is present holds the wrong value"     -> value error, NOT catchable
  - "two branches are in the wrong order"               -> flow error,   NOT catchable
  - "a comparison uses === where it needed deepEqual"   -> semantic,      NOT catchable""")
    print()
    print("=== EXACT-SITE hits (a diagnostic on a changed line) ===")
    for commit, name, file, subject, ids in DEFECTS:
        diags = diags_by_commit[commit].get(file, [])
        regions = regions_by_commit[commit].get(file, [])
        for (s, e) in regions:
            for d in diags:
                if s <= d["line"] <= e:
                    print(f"  {name:12} {file}:{d['line']}  {d['code']}  {d['msg'][:72]}")


if __name__ == "__main__":
    main()
