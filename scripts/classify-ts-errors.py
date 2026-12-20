#!/usr/bin/env python3
"""
MEASUREMENT — classify the TypeScript checkJs error population.

The raw `tsc --checkJs` error count is NOT the migration cost, because it
mixes three different populations:

  (A) GENUINE type errors   — a real shape mismatch in the codebase.
  (B) ENVIRONMENT errors    — missing @types/node, the separate React app
                              under src/ui, jest globals in __tests__.
  (C) TOOLING artifacts     — e.g. TS1127 "Invalid character" on a non-ASCII
                              em-dash inside a JSDoc comment (tsc's JSDoc
                              scanner mis-decodes UTF-8), TS8032 on
                              JSDoc @param qualified names.

This script splits (A) from (B)+(C) so the ADR quotes a defensible number.

Usage: python3 scripts/classify-ts-errors.py <tsc-output-file>
"""
import re
import sys
import collections

path = sys.argv[1]
lines = open(path, encoding="utf-8", errors="replace").read().split("\n")

# Environment-only error codes: the code is fine; the probe lacked types.
ENV_CODES = {
    "TS2304",  # Cannot find name 'expect' / 'afterEach' — jest globals
    "TS2591",  # Cannot find name 'crypto'/'fs' — missing @types/node
    "TS2307",  # Cannot find module 'react' — separate src/ui package
    "TS2593",  # Cannot find name 'describe' — jest globals
}
# Tooling artifacts: tsc mis-decodes, or the JSDoc dialect differs.
ARTIFACT_CODES = {
    "TS1127",  # Invalid character — non-ASCII in a JSDoc comment
    "TS8032",  # Qualified name 'req.body' — JSDoc dialect, not a type error
    "TS1064",  # async return type must be global Promise<T> — JSDoc dialect
    "TS8024",  # JSDoc @type on a non-existent symbol
}

rows = []
for ln in lines:
    m = re.match(r"^(src/[^(]+)\((\d+),(\d+)\): error (TS\d+): (.*)$", ln)
    if m:
        rows.append({
            "file": m.group(1), "line": int(m.group(2)), "col": int(m.group(3)),
            "code": m.group(4), "msg": m.group(5)
        })

buckets = collections.defaultdict(list)
for r in rows:
    if r["code"] in ENV_CODES:
        buckets["B_environment"].append(r)
    elif r["code"] in ARTIFACT_CODES:
        buckets["C_tooling"].append(r)
    else:
        buckets["A_genuine"].append(r)

print(f"total parsed errors : {len(rows)}")
for k in sorted(buckets):
    print(f"  {k:16s} {len(buckets[k]):5d}")

genuine = buckets["A_genuine"]
print()
print("GENUINE type errors by code:")
for code, n in collections.Counter(r["code"] for r in genuine).most_common():
    sample = next(r for r in genuine if r["code"] == code)
    print(f"  {code}  n={n:4d}   e.g. {sample['file']}:{sample['line']}  {sample['msg'][:88]}")

print()
print("GENUINE type errors by file (top 20):")
byfile = collections.Counter(r["file"] for r in genuine)
for f, n in byfile.most_common(20):
    print(f"  {n:4d}  {f}")
print()
print(f"files with >=1 genuine error: {len(byfile)}")
print(f"total genuine error sites  : {len(genuine)}")
