#!/usr/bin/env python3
"""Poll the live ball log for priced matches in play (one page read per match)."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


def main() -> int:
    from cricket_data.ball_live import poll, prune, target_rows
    from cricket_data.crex_browser import CREXBrowser

    prune(ROOT)
    rows = target_rows(ROOT / "data" / "fixtures" / "upcoming.csv", ROOT / "value_bets" / "archive")
    if not rows:
        print("balls-live: no priced live matches")
        return 0
    base = (os.environ.get("LIVE_SOURCE_BASE") or "").strip()
    if not base:
        print("balls-live: LIVE_SOURCE_BASE is not set", file=sys.stderr)
        return 2
    with CREXBrowser() as browser:
        out = poll(browser, ROOT, rows, base)
    print(f"balls-live: {out['matches']} match(es) read, {out['changed']} changed event(s), {len(out['errors'])} error(s)")
    for error in out["errors"]:
        print(f"::warning::balls-live: {error}")
    return 0  # a page failure is a warning; the cache still saves the successful matches


if __name__ == "__main__":
    raise SystemExit(main())
