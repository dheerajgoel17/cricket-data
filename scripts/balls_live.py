#!/usr/bin/env python3
"""Poll the live ball log for priced matches in play (one page read per match)."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))


def main() -> int:
    from cricket_data.ball_live import poll, seal_meta, target_rows, unsealed_metas
    from cricket_data.crex_browser import CREXBrowser
    from cricket_data.store import Store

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
    active = {str(r.get("match_id") or "") for r in rows}
    store = Store(ROOT / "data")
    for meta in unsealed_metas(ROOT):
        if str(meta.get("match_id") or "") in active:
            continue
        result = seal_meta(browser, store, ROOT, meta)
        if result.get("sealed"):
            print(f"balls-live: sealed {meta['match_id']} ({result['balls']} deliveries)")
        else:
            print(f"::warning::balls-live: seal skipped for {meta.get('match_id')}: {result.get('reason')}")
    return 0  # a page failure is a warning; the cache still saves the successful matches


if __name__ == "__main__":
    raise SystemExit(main())
