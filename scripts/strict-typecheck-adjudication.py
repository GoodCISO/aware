#!/usr/bin/env python3
"""
MEASUREMENT — STRICT adjudication + the shape-defect census.

Two questions, two measurements.

Q1. Would a static type checker have caught the defects that were actually
    found in this repo?
    The loose subject join (14/18) is inflated by GENERIC tokens that
    appear in almost any diagnostic ("value", "reason", "path"). This
    script re-runs the join with only DISTINCTIVE identifiers — a token
    that could only appear in a diagnostic about THAT defect.

Q2. Is the type-safety driver real in this repo's history at all?
    If shape-mismatch defects were common, there would be commits whose
    subject and body describe a missing/unknown/mis-typed member. This
    script greps the FULL commit history for that class, and reports the
    count over a stated denominator.

Usage: python3 scripts/strict-typecheck-adjudication.py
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

# (commit, defect, file, subject, DISTINCTIVE identifiers only)
DEFECTS = [
    ("72c6243c", "CRITICAL-1", "src/acs/host-adapter.js", "DENY+transform became a PERMIT",
     ["transformInvalid", "policy_output_invalid", "transformVerdict"]),
    ("72c6243c", "CRITICAL-2", "src/acs/host-adapter.js", "kill-switch gated on agentId truthiness",
     ["killSwitch", "isRevoked", "revocation", "KillSwitch"]),
    ("72c6243c", "HIGH-1", "src/acs/host-adapter.js", "malformed transform body dropped",
     ["transformBody", "malformed"]),
    ("72c6243c", "HIGH-2", "src/acs/host-adapter.js", "un-enforced intervention point allows first",
     ["interventionPoint", "unenforced", "enforced"]),
    ("72c6243c", "HIGH-3", "src/acs/normalize.js", "unknown policy-output member discarded",
     ["additionalProperties", "unknownMember", "policy_output"]),
    ("72c6243c", "HIGH-4", "src/acs/normalize.js", "reserved runtime_error: prefix accepted",
     ["reservedReason", "reservedPrefix", "evidence_truncated"]),
    ("72c6243c", "MEDIUM-1", "src/acs/validator.js", "declared-but-unimplemented schema keyword",
     ["unevaluatedProperties", "unevaluatedItems"]),
    ("72c6243c", "MEDIUM-2", "src/acs/validator.js", "array compared equal to plain object",
     ["deepEqual"]),
    ("72c6243c", "MEDIUM-3", "src/acs/approval.js", "approval resolvable more than once",
     ["alreadyResolved", "approvalRequestId"]),
    ("72c6243c", "MEDIUM-4", "src/acs/approval.js", "contextIdentity type unchecked",
     ["contextIdentity"]),
    ("72c6243c", "MEDIUM-5", "src/acs/host-adapter.js", "evaluate_only still applies transform",
     ["evaluate_only", "mayExecute"]),
    ("72c6243c", "LOW-1", "src/acs/host-adapter.js", "hard-coded reserved reason",
     ["policy_input_invalid", "hardcoded"]),
    ("009b2bda", "YAML-1", "src/acs/yaml.js", "trailing comment read as value",
     ["yamlComment", "trailingComment"]),
    ("009b2bda", "PATH-1", "src/acs/policy-bridge.js", "$ alias rejects bracket segment",
     ["pathAlias", "aliasForm"]),
    ("009b2bda", "PATH-2", "src/acs/policy-bridge.js", "closing bracket before closing quote",
     ["closingBracket", "bracketed"]),
    ("57f6986c", "CRITICAL", "src/policies/effect-verifier.js", "chain record carries no difference",
     ["deltaMissing", "expectedChange"]),
    ("57f6986c", "MAJOR 2", "src/policies/tool-observation-proxy.js", "outcome.success false statement",
     ["outcomeSuccess", "executorResult"]),
    ("57f6986c", "MAJOR 3", "src/policies/tool-observation-proxy.js", "order-dependent fingerprint",
     ["fingerprintOrder", "maxTypes"]),
]

WORKTREES = {
    "72c6243c": "/tmp/aware-pre-72c6243c",
    "009b2bda": "/tmp/aware-pre-009b2bda",
    "57f6986c": "/tmp/aware-pre-57f6986c",
}

# The defect CLASSES, which determine catchability independent of any tool.
CLASS = {
    "CRITICAL-1": ("FLOW", "the wrong branch took precedence"),
    "CRITICAL-2": ("FLOW", "a gate was skipped because a value was falsy"),
    "HIGH-1": ("VALUE", "a malformed value was silently dropped"),
    "HIGH-2": ("FLOW", "branch ordering put an allow before a deny"),
    "HIGH-3": ("SHAPE", "an unknown member was discarded instead of rejected"),
    "HIGH-4": ("VALUE", "a reserved string was accepted"),
    "MEDIUM-1": ("SEMANTIC", "a declared capability was not implemented"),
    "MEDIUM-2": ("SEMANTIC", "the comparison was too weak"),
    "MEDIUM-3": ("FLOW", "a one-shot operation was repeatable"),
    "MEDIUM-4": ("SHAPE", "a value's type was not checked"),
    "MEDIUM-5": ("FLOW", "the mode was not honoured"),
    "LOW-1": ("VALUE", "a string was hard-coded instead of derived"),
    "YAML-1": ("SEMANTIC", "a parser rule was wrong"),
    "PATH-1": ("SEMANTIC", "a grammar rule was wrong"),
    "PATH-2": ("SEMANTIC", "a grammar rule was wrong"),
    "CRITICAL": ("VALUE", "derived data was discarded"),
    "MAJOR 2": ("VALUE", "a field held a wrong value"),
    "MAJOR 3": ("VALUE", "the result depended on iteration order"),
}
CATCHABLE_BY_CLASS = {"SHAPE"}


def main():
    diags_by_commit = {c: dtc.diagnostics(wt) for c, wt in WORKTREES.items()}

    print("=== Q1a. STRICT subject join (distinctive identifiers only) ===")
    strict_hits = []
    for commit, name, file, subject, ids in DEFECTS:
        hits = []
        for path, dlist in diags_by_commit[commit].items():
            for d in dlist:
                msg = d["msg"].lower()
                for ident in ids:
                    if ident.lower() in msg:
                        hits.append((path, d, ident))
                        break
        if hits:
            strict_hits.append((name, file, hits))
    print(f"defects examined                 : {len(DEFECTS)}")
    print(f"strict subject hits              : {len(strict_hits)}")
    for n, f, h in strict_hits:
        print(f"   HIT {n} {f}")
        for p, d, ident in h[:2]:
            print(f"        {d['code']} @ {d['line']}: {d['msg'][:70]}")

    print()
    print("=== Q1b. EXACT-SITE join (a diagnostic on a changed pre-fix line) ===")
    regions_by_commit = {c: dtc.changed_regions(REPO, c) for c in WORKTREES}
    total_regions = 0
    exact_regions = 0
    for commit, regions in regions_by_commit.items():
        diags = diags_by_commit[commit]
        for path, regs in regions.items():
            for (s, e) in regs:
                total_regions += 1
                for d in diags.get(path, []):
                    if s <= d["line"] <= e:
                        exact_regions += 1
                        print(f"   EXACT {commit[:8]} {path}:{d['line']} {d['code']} {d['msg'][:60]}")
    print(f"changed regions                 : {total_regions}")
    print(f"regions with a diagnostic ON a changed line : {exact_regions}")

    print()
    print("=== Q1c. Catchability by defect CLASS ===")
    byclass = {}
    for _, name, _, subject, _ in DEFECTS:
        c = CLASS[name][0]
        byclass.setdefault(c, []).append(name)
    for c, names in sorted(byclass.items()):
        tag = "TYPE-CATCHABLE in principle" if c in CATCHABLE_BY_CLASS else "NOT type-catchable"
        print(f"  {c:10} n={len(names):2d}  {tag}")
        print(f"              {', '.join(names)}")
    shape_n = len(byclass.get("SHAPE", []))
    print()
    print(f"  defects of a TYPE-CATCHABLE class (SHAPE) : {shape_n} of {len(DEFECTS)}")
    print(f"  defects of a class no type system catches  : {len(DEFECTS) - shape_n} of {len(DEFECTS)}")

    print()
    print("=== Q2. The shape-defect census over FULL history ===")
    log = subprocess.run(
        ["git", "log", "--format=%H%x00%s%x00%b%x01"],
        cwd=REPO, capture_output=True, text=True
    ).stdout
    commits = [c for c in log.split("\x01") if c.strip()]
    print(f"commits in the population        : {len(commits)}")
    SHAPE_PATTERNS = [
        r"unknown (member|propert|field|key)",
        r"missing (member|propert|field|key)",
        r"additionalPropert",
        r"unevaluatedPropert",
        r"shape mismatch",
        r"wrong type",
        r"undefined (is not|was not) (an|a) ",
        r"not an object",
        r"expected (an? )?(string|number|boolean|object|array)",
    ]
    shape_commits = []
    for c in commits:
        parts = c.split("\x00")
        if len(parts) < 3:
            continue
        sha, subject, body = parts[0], parts[1], parts[2]
        text = subject + "\n" + body
        for p in SHAPE_PATTERNS:
            if re.search(p, text, re.I):
                shape_commits.append((sha[:8], subject.strip()[:78], p))
                break
    print(f"commits whose text names a SHAPE-class defect : {len(shape_commits)}")
    for s in shape_commits:
        print(f"   {s[0]}  {s[1]}")
    print()
    print(f"  share of the commit population: {len(shape_commits)}/{len(commits)}"
          f" = {100.0*len(shape_commits)/max(1,len(commits)):.1f}%")


if __name__ == "__main__":
    main()
