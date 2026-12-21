#!/usr/bin/env python3
"""Produce AWARE diary / history / observation-summary files from sr2am.

Reads the real sr2am cortex store read-only and writes aggregates only:
raw params, prompts and error messages are never selected or emitted.

Outputs (in --out-dir, default: the AWARE data directory):
  diary.jsonl               v0 diary rows: one aggregate row per
                            (framework, agent) plus the most recent
                            individual observations. `content` is a JSON
                            string, matching the shape the Operators UI
                            parser expects (src/ui/src/constants/operators.js).
  observations-summary.json per-agent resolved-outcome counts; the input
                            to measured trust (src/api/services/observations.js).
  history-summary.json      sr2am aggregate merged over any existing
                            non-sr2am sources already in the file.

Cost: one GROUP BY over learned_stats (small) and one primary-key-desc
scan of --recent rows. The 1M+ row observations table is never scanned.
"""
import argparse
import hashlib
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone


def atomic_write(path, text):
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def epoch_seconds(value):
    """sr2am timestamps are ISO-8601 text; diary created_at is epoch seconds."""
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        # learned_stats.last_updated is epoch milliseconds.
        return int(value / 1000) if value > 10_000_000_000 else int(value)
    try:
        return int(datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


def diary_row(row_id, created_at, payload):
    return {
        "id": row_id,
        "created_at": created_at,
        "source": "sr2am",
        "content": json.dumps(payload, sort_keys=True),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--db", default=os.path.join(os.path.expanduser("~"), ".sr2am", "cortex", "observations.db"))
    ap.add_argument("--out-dir", default=os.environ.get(
        "AWARE_DATA_DIR", os.path.join(os.path.expanduser("~"), ".aware", "data")))
    ap.add_argument("--recent", type=int, default=200,
                    help="individual recent observations to include (0-1000)")
    args = ap.parse_args()
    recent = max(0, min(1000, args.recent))

    if not os.path.exists(args.db):
        print(f"produce-diary: sr2am db not found: {args.db}", file=sys.stderr)
        return 1
    os.makedirs(args.out_dir, exist_ok=True)

    con = sqlite3.connect(f"file:{args.db}?mode=ro", uri=True, timeout=10)
    try:
        agents = con.execute(
            """
            SELECT framework, agent_id,
                   SUM(success_count), SUM(failure_count),
                   SUM(other_count), SUM(total_count), MAX(last_updated)
            FROM learned_stats
            GROUP BY framework, agent_id
            ORDER BY SUM(total_count) DESC
            """
        ).fetchall()
        recent_rows = con.execute(
            """
            SELECT id, framework, agent_id, tool_name, risk_class,
                   outcome, predicted, confidence, timestamp
            FROM observations ORDER BY id DESC LIMIT ?
            """,
            (recent,),
        ).fetchall() if recent else []
        seq = con.execute(
            "SELECT seq FROM sqlite_sequence WHERE name='observations'"
        ).fetchone()
        sessions = con.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
    finally:
        con.close()

    generated_at = datetime.now(timezone.utc).isoformat()
    summary_agents = []
    diary = []
    totals = {"success": 0, "failure": 0, "other": 0, "total": 0}
    for framework, agent_id, success, failure, other, total, last_updated in agents:
        success, failure, other, total = (int(success or 0), int(failure or 0),
                                          int(other or 0), int(total or 0))
        totals["success"] += success
        totals["failure"] += failure
        totals["other"] += other
        totals["total"] += total
        resolved = success + failure
        summary_agents.append({
            "framework": framework,
            "agentId": agent_id,
            "success": success,
            "failure": failure,
            "other": other,
            "total": total,
            "lastUpdatedAt": epoch_seconds(last_updated) or None,
        })
        # Diary score is an anomaly/failure rate in [0,1] (higher = worse),
        # matching the recorded-score semantics the UI documents. With no
        # resolved outcomes there is no score, not a fabricated zero.
        payload = {
            "entity_kind": "agent",
            "agent_id": agent_id,
            "framework": framework,
            "score": round(failure / resolved, 6) if resolved else None,
            "success": success,
            "failure": failure,
            "other": other,
            "total": total,
            "action": "aggregate",
            "source": "sr2am-learned-stats",
        }
        digest = hashlib.sha256(f"{framework}:{agent_id}".encode()).hexdigest()[:16]
        diary.append(diary_row(f"sr2am-agg-{digest}",
                               epoch_seconds(last_updated), payload))

    for obs_id, framework, agent_id, tool, risk, outcome, predicted, conf, ts in recent_rows:
        payload = {
            "entity_kind": "agent",
            "agent_id": agent_id,
            "framework": framework,
            "tool": tool,
            "risk_class": risk,
            "outcome": outcome,
            "predicted": predicted,
            "confidence": conf,
            "action": outcome,
            "source": "sr2am-observation",
        }
        diary.append(diary_row(f"sr2am-obs-{obs_id}", epoch_seconds(ts), payload))

    diary.sort(key=lambda r: (r["created_at"], r["id"]))
    atomic_write(os.path.join(args.out_dir, "diary.jsonl"),
                 "".join(json.dumps(r, sort_keys=True) + "\n" for r in diary))
    atomic_write(os.path.join(args.out_dir, "observations-summary.json"),
                 json.dumps({
                     "generatedAt": generated_at,
                     "source": "sr2am learned_stats (resolved outcomes only)",
                     "agents": summary_agents,
                     "totals": totals,
                 }, indent=2) + "\n")

    history_path = os.path.join(args.out_dir, "history-summary.json")
    history = {}
    try:
        with open(history_path, encoding="utf-8") as fh:
            history = json.load(fh)
    except (OSError, ValueError):
        history = {}
    sources = history.get("sources") if isinstance(history.get("sources"), dict) else {}
    sources["sr2am"] = {
        "observationsMaxId": int(seq[0]) if seq else None,
        "resolvedOutcomes": totals,
        "agents": len(summary_agents),
        "sessions": int(sessions),
        "generatedAt": generated_at,
    }
    history.update({
        "available": True,
        "generated": generated_at,
        "sources": sources,
        "note": "Aggregates only; raw params/prompts not imported.",
    })
    atomic_write(history_path, json.dumps(history, indent=2) + "\n")

    print(json.dumps({
        "diaryEntries": len(diary),
        "agents": len(summary_agents),
        "resolvedOutcomes": totals,
        "observationsMaxId": int(seq[0]) if seq else None,
        "outDir": args.out_dir,
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
