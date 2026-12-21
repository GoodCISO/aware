#!/usr/bin/env python3
"""Hermes -> AWARE audit/alert producer (v2.13.1 truthful telemetry).

Polls the sr2am cortex store read-only for NEW Hermes observations
(id > watermark) and turns resolved bad outcomes -- failure, blocked,
denied, error, timeout -- into:

  * hash-chained audit entries appended to decision-chain.jsonl, using
    the exact canonical serialisation of src/audit/decision-logger.js
    (the backend re-reads the chain head from disk before appending, so
    producer and backend cannot fork the chain), and
  * alerts appended to alerts.jsonl (the file-backed store behind
    GET /api/alerts).

Honesty rules:
  * First run initialises the watermark at the current sr2am max id and
    records one producer-started audit entry. History is NOT backfilled
    as if it were new.
  * Decision/alert ids are deterministic per observation, and existing
    ids are checked before appending, so re-runs and a lost state file
    cannot duplicate entries.
  * params_summary / error_message are never selected: raw params and
    error text can carry secrets and do not belong in an audit trail.
  * sr2am is advisory (tools execute anyway), so advisory risk flags are
    not reported as "blocked". Only resolved outcomes count. Pending
    observations are ignored until they resolve.
  * Unattributed observations (unknown-agent) are labelled as such, not
    assigned to a registered agent.

Cost: one primary-key range scan of at most --limit rows plus a stat of
Hermes profile state.db files. No model is loaded and no inference or
smoke test is run. Safe to run every few minutes from launchd.
"""
import argparse
import fcntl
import hashlib
import json
import os
import sqlite3
import sys
import uuid
from datetime import datetime, timezone

BAD_OUTCOMES = {"failure", "blocked", "denied", "error", "timeout"}
# Canonical field order of decision-logger.js canonicalSerialize().
FIELD_ORDER = ["action", "actor", "context", "decisionId", "outcome",
               "parentDecisionId", "prevHash", "timestamp"]
GENESIS_HASH = "0" * 64
NAMESPACE = uuid.UUID("6f9619ff-8b86-d011-b42d-00c04fc964ff")


def atomic_write(path, text):
    tmp = "{}.tmp-{}".format(path, os.getpid())
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
    os.replace(tmp, path)


def is_unattributed(agent_id):
    return agent_id == "unknown" or str(agent_id).startswith("unknown-")


def record_hash(record, prev_hash):
    ordered = {k: record[k] for k in FIELD_ORDER if k in record}
    canonical = json.dumps(ordered, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256((canonical + prev_hash).encode("utf-8")).hexdigest()


def read_jsonl_ids(path, key):
    ids = set()
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    row = json.loads(line)
                except ValueError:
                    continue
                if row.get(key) is not None:
                    ids.add(str(row[key]))
    except OSError:
        pass
    return ids


def chain_head(audit_file):
    """Hash of the last parseable audit record, or the genesis hash."""
    try:
        with open(audit_file, "rb") as fh:
            fh.seek(0, os.SEEK_END)
            size = fh.tell()
            fh.seek(max(0, size - 262144))
            tail = fh.read().decode("utf-8", "replace")
    except OSError:
        return GENESIS_HASH
    for line in reversed(tail.split("\n")):
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if row.get("hash"):
            return row["hash"]
    return GENESIS_HASH


def append_audit(audit_file, record):
    record = dict(record)
    record["prevHash"] = chain_head(audit_file)
    record["hash"] = record_hash(record, record["prevHash"])
    os.makedirs(os.path.dirname(audit_file), exist_ok=True)
    with open(audit_file, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record["hash"]


def hermes_profile_state(profiles_dir):
    """Light Hermes state: profile count + newest state.db mtime (stat only)."""
    seen = 0
    latest = None
    try:
        names = os.listdir(profiles_dir)
    except OSError:
        return {"profilesSeen": 0, "latestProfileStateAt": None}
    for name in names:
        db = os.path.join(profiles_dir, name, "state.db")
        try:
            mtime = os.stat(db).st_mtime
        except OSError:
            continue
        seen += 1
        if latest is None or mtime > latest:
            latest = mtime
    return {
        "profilesSeen": seen,
        "latestProfileStateAt": (
            datetime.fromtimestamp(latest, timezone.utc).isoformat()
            if latest else None),
    }


def main():
    home = os.path.expanduser("~")
    data_dir_default = os.environ.get(
        "AWARE_DATA_DIR", os.path.join(home, ".aware", "data"))
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--db", default=os.path.join(
        home, ".sr2am", "cortex", "observations.db"))
    ap.add_argument("--data-dir", default=data_dir_default)
    ap.add_argument("--audit-dir", default=os.environ.get(
        "AUDIT_DIR", os.path.join(data_dir_default, "audit")))
    ap.add_argument("--state-file", default=None)
    ap.add_argument("--alerts-file", default=None)
    ap.add_argument("--hermes-profiles-dir", default=os.path.join(
        home, ".hermes", "profiles"))
    ap.add_argument("--limit", type=int, default=500,
                    help="max observations scanned per poll")
    ap.add_argument("--max-events", type=int, default=100,
                    help="max audit/alert events emitted per poll")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--backfill", type=int, default=0,
                    help="append latest N historical bad outcomes as labelled backfill (audit only, no alerts)")
    args = ap.parse_args()

    state_file = args.state_file or os.path.join(
        args.data_dir, "hermes-audit-producer-state.json")
    alerts_file = args.alerts_file or os.path.join(args.data_dir, "alerts.jsonl")
    audit_file = os.path.join(args.audit_dir, "decision-chain.jsonl")
    os.makedirs(args.data_dir, exist_ok=True)
    os.makedirs(args.audit_dir, exist_ok=True)

    # Single-instance lock: overlapping launchd polls must not race the
    # watermark or the audit chain.
    lock_fh = open(state_file + ".lock", "w")
    try:
        fcntl.flock(lock_fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print(json.dumps({"skipped": "another producer run holds the lock"}))
        return 0

    if not os.path.exists(args.db):
        print("produce-hermes-audit-alerts: sr2am db not found: {}".format(args.db),
              file=sys.stderr)
        return 1

    state = None
    try:
        with open(state_file, encoding="utf-8") as fh:
            state = json.load(fh)
    except (OSError, ValueError):
        state = None

    con = sqlite3.connect("file:{}?mode=ro".format(args.db), uri=True, timeout=10)
    try:
        seq_row = con.execute(
            "SELECT seq FROM sqlite_sequence WHERE name='observations'").fetchone()
        max_id = int(seq_row[0]) if seq_row else 0
        first_run = state is None or state.get("lastObservationId") is None
        watermark = max_id if first_run else int(state["lastObservationId"])
        rows = []
        if not first_run and max_id > watermark:
            rows = con.execute(
                """
                SELECT id, agent_id, tool_name, risk_class, outcome,
                       predicted, confidence, timestamp, exit_code
                FROM observations
                WHERE id > ? AND framework = 'hermes'
                ORDER BY id ASC LIMIT ?
                """,
                (watermark, max(1, args.limit)),
            ).fetchall()
        backfill_rows = []
        if args.backfill > 0:
            backfill_rows = con.execute(
                """
                SELECT id, agent_id, tool_name, risk_class, outcome,
                       predicted, confidence, timestamp, exit_code
                FROM observations
                WHERE id <= ? AND framework = 'hermes'
                  AND outcome IN ('failure','blocked','denied','error','timeout')
                ORDER BY id DESC LIMIT ?
                """, (watermark, args.backfill)).fetchall()[::-1]
    finally:
        con.close()

    now = datetime.now(timezone.utc).isoformat()
    audit_ids = read_jsonl_ids(audit_file, "decisionId")
    alert_ids = read_jsonl_ids(alerts_file, "id")
    emitted_audit = 0
    emitted_alerts = 0
    deduplicated = 0
    last_event_at = (state or {}).get("lastEventAt")
    new_watermark = watermark

    def emit_audit(record):
        nonlocal emitted_audit, deduplicated
        if record["decisionId"] in audit_ids:
            deduplicated += 1
            return
        if not args.dry_run:
            append_audit(audit_file, record)
        audit_ids.add(record["decisionId"])
        emitted_audit += 1

    if first_run:
        emit_audit({
            "decisionId": str(uuid.uuid5(
                NAMESPACE, "aware-hermes-producer-started-{}".format(watermark))),
            "parentDecisionId": None,
            "timestamp": now,
            "actor": {"agentId": "aware-hermes-producer", "framework": "hermes",
                      "source": "sr2am"},
            "action": {"type": "producer-started", "target": "hermes-sr2am",
                       "reason": "Hermes audit/alert producer started; watermark "
                                 "initialised at sr2am observation {}, history "
                                 "not backfilled".format(watermark)},
            "context": {"source": "hermes-sr2am-producer",
                        "observationId": watermark, "framework": "hermes"},
            "outcome": {"success": True, "latencyMs": None, "errorMessage": None,
                        "outcome": "producer-started"},
        })

    backfilled = 0
    for obs_id, agent_id, tool, risk, outcome, predicted, conf, ts, exit_code in backfill_rows:
        unattributed = is_unattributed(agent_id)
        before = emitted_audit
        emit_audit({
            "decisionId": str(uuid.uuid5(NAMESPACE, "aware-hermes-sr2am-{}-{}".format(obs_id, outcome))),
            "parentDecisionId": None, "timestamp": ts or now,
            "actor": {"agentId": agent_id, "framework": "hermes", "source": "sr2am", "unattributed": unattributed},
            "action": {"type": "hermes-tool-outcome", "target": tool,
                       "reason": "Historical backfill: sr2am observation {} outcome={} risk={}{}".format(obs_id, outcome, risk, " (unattributed identity)" if unattributed else "")},
            "context": {"source": "hermes-sr2am-producer", "observationId": obs_id, "framework": "hermes", "riskClass": risk, "predicted": predicted, "confidence": ("{:.4f}".format(conf) if isinstance(conf,(int,float)) else None), "exitCode": exit_code, "unattributed": unattributed, "backfill": True},
            "outcome": {"success": False, "latencyMs": None, "errorMessage": None, "outcome": outcome},
        })
        backfilled += emitted_audit - before
    events = 0
    for obs_id, agent_id, tool, risk, outcome, predicted, conf, ts, exit_code in rows:
        if outcome in BAD_OUTCOMES and events >= max(1, args.max_events):
            break  # leave watermark before this row; next poll continues
        new_watermark = obs_id
        if outcome not in BAD_OUTCOMES:
            continue
        events += 1
        unattributed = is_unattributed(agent_id)
        decision_id = str(uuid.uuid5(
            NAMESPACE, "aware-hermes-sr2am-{}-{}".format(obs_id, outcome)))
        emit_audit({
            "decisionId": decision_id,
            "parentDecisionId": None,
            "timestamp": ts or now,
            "actor": {"agentId": agent_id, "framework": "hermes",
                      "source": "sr2am", "unattributed": unattributed},
            "action": {"type": "hermes-tool-outcome", "target": tool,
                       "reason": "sr2am observation {} outcome={} risk={}{}".format(
                           obs_id, outcome, risk,
                           " (unattributed identity)" if unattributed else "")},
            "context": {"source": "hermes-sr2am-producer",
                        "observationId": obs_id, "framework": "hermes",
                        "riskClass": risk, "predicted": predicted,
                        "confidence": ("{:.4f}".format(conf)
                                       if isinstance(conf, (int, float)) else None),
                        "exitCode": exit_code, "unattributed": unattributed},
            "outcome": {"success": False, "latencyMs": None,
                        "errorMessage": None, "outcome": outcome},
        })
        alert_id = "hermes-sr2am-{}-{}".format(obs_id, outcome)
        if alert_id in alert_ids:
            deduplicated += 1
        else:
            level = "ERROR" if outcome in ("blocked", "denied") or risk == "mutating" \
                else "WARNING"
            alert = {
                "id": alert_id,
                "timestamp": ts or now,
                "level": level,
                "source": agent_id,
                "message": "Hermes tool {} {} (sr2am observation {}, risk {}){}".format(
                    tool, outcome, obs_id, risk,
                    " — unattributed identity" if unattributed else ""),
                "resolved": False,
                "producer": "hermes-sr2am",
                "observationId": obs_id,
                "unattributed": unattributed,
            }
            if not args.dry_run:
                with open(alerts_file, "a", encoding="utf-8") as fh:
                    fh.write(json.dumps(alert, ensure_ascii=False) + "\n")
            alert_ids.add(alert_id)
            emitted_alerts += 1
        last_event_at = ts or now

    # If the scan was truncated by --limit, the watermark only advances
    # over rows actually seen; unseen rows are picked up next poll. If
    # every row was seen, advance to max_id so non-Hermes rows do not
    # get rescanned forever.
    if not first_run and len(rows) < max(1, args.limit) and events < max(1, args.max_events):
        new_watermark = max(new_watermark, max_id)

    profile_state = hermes_profile_state(args.hermes_profiles_dir)
    new_state = {
        "producer": "hermes-sr2am",
        "lastRunAt": now,
        "lastObservationId": new_watermark,
        "lastEventAt": last_event_at,
        "emittedAuditTotal": int((state or {}).get("emittedAuditTotal", 0)) + emitted_audit,
        "emittedAlertsTotal": int((state or {}).get("emittedAlertsTotal", 0)) + emitted_alerts,
        "profilesSeen": profile_state["profilesSeen"],
        "latestProfileStateAt": profile_state["latestProfileStateAt"],
    }
    if not args.dry_run:
        atomic_write(state_file, json.dumps(new_state, indent=2) + "\n")

    print(json.dumps({
        "firstRun": first_run,
        "scanned": len(rows),
        "events": events,
        "emittedAudit": emitted_audit,
        "emittedAlerts": emitted_alerts,
        "deduplicated": deduplicated,
        "watermark": new_watermark,
        "maxObservationId": max_id,
        "profilesSeen": profile_state["profilesSeen"],
        "backfilled": backfilled,
        "dryRun": args.dry_run,
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
