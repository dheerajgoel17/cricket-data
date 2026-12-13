#!/usr/bin/env python3
"""Fail a job at its end when a step that was allowed to carry on had failed.

``continue-on-error`` lets the later steps run and also turns the run green. A job that uses it ends with::

    - name: Fail the run if a step failed
      if: always()
      env:
        STEPS: ${{ toJSON(steps) }}
      run: python3 scripts/report_failed_steps.py

so every such step needs an ``id``. ``--optional a,b`` only warns about those ids; ``--warn-only`` warns about all.
"""
from __future__ import annotations

import argparse
import json
import os
import sys


def failed(steps: dict) -> list[str]:
    return sorted(name for name, step in steps.items() if step.get("outcome") == "failure")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--optional", default="", help="comma-separated step ids whose failure is only a warning")
    ap.add_argument("--warn-only", action="store_true")
    args = ap.parse_args(argv)
    try:
        steps = json.loads(os.environ["STEPS"])
    except (KeyError, ValueError):
        print("::error::STEPS is not set to the steps context; failed steps cannot be checked", file=sys.stderr)
        return 2
    optional = set(filter(None, args.optional.split(",")))
    hard = 0
    for name in failed(steps):
        soft = args.warn_only or name in optional
        hard += not soft
        print(f"::{'warning' if soft else 'error'}::step '{name}' failed (see its log above)")
    return 1 if hard else 0


if __name__ == "__main__":
    raise SystemExit(main())
