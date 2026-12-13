"""One bad record is set aside and reported; it never stops the good ones.

A reader that meets a record it cannot use calls :func:`add` and carries on. The record is left exactly where
it is (nothing is deleted or rewritten) and shows up as a GitHub Actions warning and a line in the run summary.
Many bad records at once is not bad data but a broken writer: :func:`check` then fails the run, so a schema
change cannot quietly empty a dataset.
"""
from __future__ import annotations

import os
import re

MAX_BAD = 5  # bad records a stage may always set aside
MAX_SHARE = 0.02  # past MAX_BAD, the share of a stage's records that may be bad before it is a fault


class SystemicFault(RuntimeError):
    """Too much of one stage's input is unusable to carry on."""


_seen: dict[tuple[str, str], str] = {}


def _clean(reason: object) -> str:
    """One short line with no URL in it: reasons are printed in public run logs."""
    text = f"{type(reason).__name__}: {reason}" if isinstance(reason, BaseException) else str(reason)
    text = re.sub(r"(?i)\b(?:https?|wss?)://\S+", "<url>", text)
    return " ".join(text.split())[:200]


def add(stage: str, item: str, reason: object) -> None:
    """Record one unusable record once per process."""
    key, text = (stage, str(item)), _clean(reason)
    if key in _seen:
        return
    _seen[key] = text
    print(f"::warning title=Quarantined record ({stage})::{key[1]}: {text}", flush=True)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(f"- quarantined ({stage}) `{key[1]}`: {text}\n")


def items(stage: str | None = None) -> dict[tuple[str, str], str]:
    return {k: v for k, v in _seen.items() if stage is None or k[0] == stage}


def check(stage: str, bad: int, total: int) -> None:
    """Fail when ``bad`` of ``total`` records is more than isolated bad data."""
    if bad > max(MAX_BAD, total * MAX_SHARE):
        first = "; ".join(f"{k[1]}: {v}" for k, v in list(items(stage).items())[:3])
        raise SystemicFault(f"{stage}: {bad} of {total} records unusable ({first})")


def reset() -> None:
    _seen.clear()
