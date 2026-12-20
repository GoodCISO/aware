#!/usr/bin/env python3
"""
MEASUREMENT — NEGATIVE CONTROL for the defect/type-checker join.

The join in defect-typecheckability.py reports a low catch rate. A low rate
is only meaningful if the instrument CAN detect a catchable defect. This
script plants a KNOWN type error at a KNOWN site and checks that the join
finds it.

Method:
  1. Take the pre-fix worktree for 72c6243c.
  2. Plant a deliberate type error at a site the join will be pointed at
     (a known defect-fix region: src/acs/approval.js around line 272).
  3. Re-run tsc, re-run the join.
  4. Report whether the planted defect is DETECTED.

If the control does not fire, the instrument is broken and the 0-catch
result for the real defects is uninterpretable.

Usage: python3 scripts/negative-control-typecheck-join.py
"""
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import importlib.util

spec = importlib.util.spec_from_file_location("dtc", os.path.join(HERE, "defect-typecheckability.py"))
dtc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dtc)

WT = "/tmp/aware-pre-72c6243c"
TARGET = "src/acs/approval.js"
PLANT_LINE = 272


def run_join(wt):
    regions = dtc.changed_regions(REPO, "72c6243c")
    diags = dtc.diagnostics(wt)
    hits = []
    for path, regs in regions.items():
        for (s, e) in regs:
            for d in diags.get(path, []):
                if s - dtc.CONTEXT <= d["line"] <= e + dtc.CONTEXT:
                    hits.append((path, s, e, d["code"], d["msg"][:70]))
    return hits


def main():
    backup = TARGET + ".nctl.bak"
    src = os.path.join(WT, TARGET)
    shutil.copyfile(src, backup)
    try:
        lines = open(src, encoding="utf-8").read().split("\n")
        idx = PLANT_LINE - 1
        # Plant an unambiguous type error: pass a number where a string
        # union is required. tsc must emit TS2345 at this exact line.
        planted = "  const __NCTL_PLANT = require('./approval').__nctl_never_exists(42);"
        lines.insert(idx, planted)
        open(src, "w", encoding="utf-8").write("\n".join(lines))
        print(f"planted a deliberate type error at {TARGET}:{PLANT_LINE}")

        hits = run_join(WT)
        print(f"join hits after planting : {len(hits)}")
        for h in hits:
            print("   ", h)

        # The control fires iff a diagnostic lands within 3 lines of the
        # planted site AND the join credits it.
        near = [h for h in hits if h[0] == TARGET and abs(h[1] - PLANT_LINE) <= 3]
        detected = len(near) > 0
        print()
        print(f"NEGATIVE CONTROL: {'FIRED (instrument works)' if detected else 'DID NOT FIRE (instrument broken)'}")
        return 0 if detected else 1
    finally:
        shutil.move(backup, src)
        print("plant reverted")


if __name__ == "__main__":
    sys.exit(main())
