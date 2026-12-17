"""Poll the ball log for live priced matches: one page read per target, changes keyed by feed event id."""
from __future__ import annotations

import csv
import json
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .ball_log import current_events, log_path, record_events


def meta_path(root: Path, match_id: str) -> Path:
    return Path(root) / "data" / "balls_live" / f"{match_id}.meta.json"


def fetch_latest_events(browser: Any, url: str, max_scrolls: int = 2) -> list[dict[str, Any]]:
    """Only the newest commentary page(s) — a live poll must not scroll a finished Test's whole feed."""
    from .crex_balls import FEED_PART, feed_events

    page, bodies = browser.capture(url, FEED_PART, max_scrolls=max_scrolls, idle_limit=1)
    return feed_events(page.html, bodies)


def priced_slugs(archive_root: Path) -> set[str]:
    """Source page slugs of archive files that were priced (their fixture carries the source URL)."""
    out: set[str] = set()
    root = Path(archive_root)
    if not root.is_dir():
        return out
    for f in root.glob("*/*.json"):
        try:
            fx = json.loads(f.read_text(encoding="utf-8")).get("fixture") or {}
        except (OSError, ValueError):
            continue
        url = str(fx.get("url") or "").strip()
        if url.startswith("/cricket-live-score/"):
            out.add(url.rstrip("/").split("/")[-1])
    return out


def target_rows(fixtures_path: Path, archive_root: Path) -> list[dict[str, str]]:
    """Rows in play whose Source A page slug is also a priced archive fixture."""
    if not Path(fixtures_path).is_file():
        return []
    priced = priced_slugs(archive_root)
    out: list[dict[str, str]] = []
    with Path(fixtures_path).open(encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            if (row.get("status") or "").strip().lower() not in ("live", "started"):
                continue
            slug = (row.get("url") or "").strip().rstrip("/").split("/")[-1] or (row.get("match_id") or "").strip()
            if slug in priced:
                out.append(row)
    return out


def poll(browser: Any, root: Path, rows: list[dict[str, str]], url_base: str,
         now: datetime | None = None,
         fetch_events_fn: Callable[[Any, str], list[dict[str, Any]]] | None = None) -> dict[str, Any]:
    """Read each target once and append its changed commentary events to the live log."""
    if fetch_events_fn is None:
        fetch_events_fn = fetch_latest_events
    at = now or datetime.now(timezone.utc)
    out: dict[str, Any] = {"matches": 0, "changed": 0, "errors": []}
    base = url_base.rstrip("/")
    for row in rows:
        url = (row.get("url") or "").strip()
        if not url:
            continue
        if not url.startswith("http"):
            url = base + "/" + url.lstrip("/")
        match_id = (row.get("match_id") or "").strip()
        if not match_id:
            continue
        try:
            events = fetch_events_fn(browser, url)
        except Exception as exc:  # one page failure must not stop the other live matches
            out["errors"].append(f"{match_id}: {type(exc).__name__}: {str(exc)[:120]}")
            continue
        path = meta_path(root, match_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({**row, "poll_url": url, "last_seen_at": at.isoformat()}, ensure_ascii=False),
                        encoding="utf-8")
        out["matches"] += 1
        out["changed"] += len(record_events(log_path(root, match_id), match_id, events, at))
    return out


def seal_meta(browser: Any, store: Any, root: Path, meta: dict[str, Any]) -> dict[str, Any]:
    """Reconcile a finished match's log with its scorecard and write the canonical data/balls rows."""
    from .crex_balls import heal, is_hard, match_key, parse_balls, reconcile, rows_for
    from .crex_scorecard import parse_scorecard
    from .days import day_rows, teams_of

    mid = str(meta.get("match_id") or "")
    date = str(meta.get("start_utc") or meta.get("date") or "")[:10]
    url = str(meta.get("poll_url") or "")
    if not (mid and date and url):
        return {"sealed": False, "reason": "missing id/date/url"}
    events = current_events(log_path(root, mid))
    if not events:
        return {"sealed": False, "reason": "empty log"}
    try:
        page = browser.render(url + "/match-scorecard", marker="getSC4")
        sc = parse_scorecard(page.html) if page.status < 400 else None
    except Exception as exc:
        return {"sealed": False, "reason": f"scorecard failed: {type(exc).__name__}"}
    if sc is None:
        return {"sealed": False, "reason": "scorecard unavailable"}
    balls = parse_balls(events, match_key(url), sc)
    issues = reconcile(balls, sc)
    if any(is_hard(i) for i in issues):
        moved = heal(balls, sc)
        if moved:
            issues = reconcile(balls, sc)
    hard = [i for i in issues if is_hard(i)]
    if hard:
        return {"sealed": False, "reason": f"{len(hard)} hard mismatch(es): {hard[0]}"[:200]}
    store.upsert_balls(mid, date, rows_for(mid, date, balls))
    days = day_rows(balls, mid, date, *teams_of(balls, (meta.get("team_a", ""), meta.get("team_b", ""))))
    if days and (len({r["day"] for r in days}) > 1 or str(meta.get("format") or "") in ("Test", "FC", "MDM")):
        store.upsert_days(mid, date, days)
    meta = {**meta, "sealed_at": datetime.now(timezone.utc).isoformat()}
    meta_path(root, mid).write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    return {"sealed": True, "balls": len(balls), "warnings": len(issues)}


def unsealed_metas(root: Path) -> list[dict[str, Any]]:
    """Live-poll metadata files that are not yet sealed; newest last-seen first."""
    out: list[dict[str, Any]] = []
    for f in (Path(root) / "data" / "balls_live").glob("*.meta.json"):
        try:
            meta = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not meta.get("sealed_at") and meta.get("match_id"):
            out.append(meta)
    return sorted(out, key=lambda m: str(m.get("last_seen_at") or ""), reverse=True)
