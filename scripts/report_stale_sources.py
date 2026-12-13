#!/usr/bin/env python3
"""Fail a job when an odds source has failed on every run for a whole day.

One bad read is normal and only shows in the pipeline's log. The pipeline records when a source's unbroken string of failures began
(``failing_since_utc`` in ``value_bets_latest.json``); once that is ``--hours`` old this exits 1, so the run turns red. The job runs it after
the outputs are committed. A source that is meant to be off has its variables removed: it is then skipped, not failing.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from pathlib import Path


def _time(text) -> dt.datetime | None:
    try:
        return dt.datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return None


def stale(latest: dict, hours: float) -> list[tuple[str, str, str]]:
    """(source, failing since, last reason) of each source that had been failing for ``hours`` when the file was written."""
    now, out = _time(latest.get("generated_at_utc")), []
    for name, st in sorted((latest.get("sources") or {}).items()):
        since = _time(st.get("failing_since_utc"))
        if now and since and now - since >= dt.timedelta(hours=hours):
            out.append((name, st["failing_since_utc"], str(st.get("reason") or f"stopped: {st.get('stopped')}")))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("latest", nargs="?", default="value_bets/out/value_bets_latest.json")
    ap.add_argument("--hours", type=float, default=24.0)
    args = ap.parse_args(argv)
    try:
        latest = json.loads(Path(args.latest).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:  # a crashed pipeline already fails the run on its own
        print(f"::warning::sources not checked: {type(e).__name__}")
        return 0
    found = stale(latest, args.hours)
    for name, since, reason in found:
        reason = " ".join(reason.split())
        print(f"::error title=Odds source down::{name} has failed since {since}: {reason} (docs/OPERATIONS.md, \"An odds source that keeps failing\")")
    return 1 if found else 0


if __name__ == "__main__":
    raise SystemExit(main())
