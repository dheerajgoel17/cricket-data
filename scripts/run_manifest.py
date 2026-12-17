#!/usr/bin/env python3
"""Record one workflow run's manifest on the status page (status/worker.js, POST /manifest).

The named production workflows end with::

    - name: Run manifest
      if: always() && github.event_name != 'pull_request'
      env:
        STATUS_URL: ${{ secrets.STATUS_URL }}
        STATUS_BEAT_TOKEN: ${{ secrets.STATUS_BEAT_TOKEN }}
        STEPS: ${{ toJSON(steps) }}
      run: python3 scripts/run_manifest.py --job site --status "${{ job.status }}" --output site/public/data/meta.json

It sends the outcome, the failed step (the failure class) and hashes of the listed inputs/outputs; the status Worker adds the
expected slot and keeps the last successful time. Off when STATUS_URL or STATUS_BEAT_TOKEN is unset, and never fails the job.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

UA = "cricket-data-run-manifest/1"


def digest(paths: list[str] | None) -> str | None:
    """One sha256 over the listed files/directories (path, then bytes); None when none of them exist."""
    if not paths:
        return None
    h, found = hashlib.sha256(), False
    for name in paths:
        p = Path(name)
        if not p.exists():
            continue
        found = True
        entries = [p] if p.is_file() else sorted(f for f in p.rglob("*") if f.is_file())
        for f in entries:
            h.update(str(f).replace(os.sep, "/").encode())
            h.update(b"\0")
            with f.open("rb") as fh:
                while chunk := fh.read(1024 * 1024):
                    h.update(chunk)
    return h.hexdigest() if found else None


def input_digest(paths: list[str] | None) -> str | None:
    """The declared inputs' digest, else the starting commit (the replay handle every run has)."""
    h = digest(paths)
    if h:
        return h
    sha = (os.environ.get("GITHUB_SHA") or "").strip()
    return hashlib.sha256(("commit:" + sha).encode()).hexdigest() if sha else None


def failure_class(status: str, steps: dict | None) -> str | None:
    """A short class: the first failed step id when known, else cancelled or job-failed."""
    if status == "success":
        return None
    if status == "cancelled":
        return "cancelled"
    failed = sorted(k for k, v in (steps or {}).items() if isinstance(v, dict) and v.get("outcome") == "failure")
    if failed:
        return ("step:" + "+".join(failed[:3])).replace(" ", "-")[:80]
    return "job-failed"


def build(*, job: str, status: str, at: str | None = None, inputs: list[str] | None = None,
          outputs: list[str] | None = None, steps: dict | None = None, env: dict | None = None) -> dict:
    env = os.environ if env is None else env
    when = at or datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    attempt = env.get("GITHUB_RUN_ATTEMPT", "")
    return {
        "job": job,
        "status": status,
        "failure_class": failure_class(status, steps),
        "at": when,
        "run_id": (env.get("GITHUB_RUN_ID") or "").strip() or None,
        "attempt": int(attempt) if attempt.isdigit() else None,
        "input_hash": input_digest(inputs),
        "output_hash": digest(outputs),
    }


def send(payload: dict, base: str, token: str) -> int:
    req = urllib.request.Request(f"{base.rstrip('/')}/manifest", data=json.dumps(payload).encode(), method="POST",
                                 headers={"User-Agent": UA, "Content-Type": "application/json", "Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=15) as r:  # noqa: S310 — the status page's own URL from env
        return r.status


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--job", required=True, help="the workflow's manifest id (as in status/checks.js MANIFEST_JOBS)")
    ap.add_argument("--status", default="", help="the job status expression, e.g. ${{ job.status }}")
    ap.add_argument("--input", action="append", default=[], help="an input file/directory to hash (repeatable)")
    ap.add_argument("--output", action="append", default=[], help="an output file/directory to hash (repeatable)")
    ap.add_argument("--at", default="", help="override the timestamp (UTC ISO)")
    ap.add_argument("--dry-run", action="store_true", help="print the payload instead of sending it")
    args = ap.parse_args(argv)
    status = (args.status or "").strip().lower()
    if status == "skipped":
        return 0
    if status not in ("success", "failure", "cancelled"):
        print(f"::warning::run manifest: unknown job status {status!r}; not sent", file=sys.stderr)
        return 0
    try:
        steps = json.loads(os.environ.get("STEPS") or "{}")
    except ValueError:
        steps = {}
    payload = build(job=args.job, status=status, at=args.at or None, inputs=args.input or None, outputs=args.output or None, steps=steps)
    if args.dry_run:
        print(json.dumps(payload, sort_keys=True))
        return 0
    base, token = (os.environ.get("STATUS_URL") or "").strip(), (os.environ.get("STATUS_BEAT_TOKEN") or "").strip()
    if not base or not token:
        if base or token:
            print("::warning::run manifest: set both STATUS_URL and STATUS_BEAT_TOKEN; not sent", file=sys.stderr)
        return 0
    try:
        send(payload, base, token)
    except Exception as e:  # noqa: BLE001 — a status page hiccup must never fail the production run
        code = getattr(e, "code", None)
        print(f"::warning::the status page was not told about this run ({type(e).__name__}{f' {code}' if code else ''})", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
