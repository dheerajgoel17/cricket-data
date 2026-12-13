"""Classify a scraper run without mistaking stale reports or partial-source warnings for success."""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path


def current_report(path: Path, field: str, started: int, now: float) -> dict | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        stamp = datetime.fromisoformat(value[field])
        if stamp.tzinfo is None:  # CLI reports use the runner's UTC clock.
            stamp = stamp.replace(tzinfo=timezone.utc)
        if started <= stamp.timestamp() <= now:
            return value
    except (OSError, ValueError, TypeError, KeyError, OverflowError):
        pass
    return None


def classify(data: Path, started: int, now: float, cli_exit: int, tee_exit: int, requested: bool, health_failed: bool) -> dict:
    report = current_report(data / "scraper_run_report.json", "completed_at", started, now)
    failures = report.get("sources_failed") if report else None
    if not isinstance(failures, list) or not all(isinstance(s, str) for s in failures):
        report, failures = None, []
    batch = current_report(data / "state" / "last_backfill.json", "ran_at", started, now) if requested else None
    counts = ("succeeded", "failed", "not_found", "already_in_cricsheet")
    stats = batch.get("batch") if batch else None
    if not isinstance(stats, dict) or any(type(stats.get(k)) is not int or stats[k] < 0 for k in counts):
        batch = None
    reasons = []
    if tee_exit != 0:
        reasons.append("Scraper output log capture failed")
    if cli_exit != 0 and (cli_exit != 1 or not report or not failures):
        reasons.append(f"Scraper CLI failed (exit {cli_exit}) without a matching failure report")
    if requested and not batch:
        reasons.append("Requested history backfill did not produce a fresh batch report")
    if requested and "crex-backfill" in failures:
        reasons.append("History backfill raised an error")
    summary = []
    if requested and batch:
        summary.append("History backfill: " + ", ".join(f"{k.replace('_', ' ')} {stats[k]}" for k in counts) + ".")
    if failures and not reasons:
        summary.append(f"Optional source failures: {len(failures)}. See the scraper report.")
    if health_failed:
        summary.append("Scheduled source health check reported a failure. See diagnostics.")
    return {"report_current": bool(report), "has_failures": bool(reasons or failures or health_failed),
            "hard_failure": bool(reasons), "failure_reason": "; ".join(reasons), "summary": summary}


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, default=Path("data"))
    p.add_argument("--started", type=int, required=True)
    p.add_argument("--cli-exit", type=int, default=125)
    p.add_argument("--tee-exit", type=int, default=125)
    p.add_argument("--batch-size", type=int, default=0)
    p.add_argument("--health", default="")
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--summary", type=Path, required=True)
    a = p.parse_args()
    out = classify(a.data, a.started, datetime.now(timezone.utc).timestamp(), a.cli_exit, a.tee_exit,
                   a.batch_size > 0, a.health == "failure")
    with a.output.open("a", encoding="utf-8") as f:
        for key in ("report_current", "has_failures", "hard_failure", "failure_reason"):
            value = out[key]
            f.write(f"{key}={str(value).lower() if isinstance(value, bool) else value}\n")
    summary = out["summary"] + ([out["failure_reason"] + "."] if out["hard_failure"] else [])
    if summary:
        with a.summary.open("a", encoding="utf-8") as f:
            f.write("### Scraper run status\n\n" + "\n".join(f"- {line}" for line in summary) + "\n")


if __name__ == "__main__":
    main()
