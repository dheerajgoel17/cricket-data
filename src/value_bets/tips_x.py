"""Best-effort free X timeline via public syndication/embed (base URL from env). No paid API."""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

UA = "Mozilla/5.0 (compatible; cricket-props-hub-tips-poll/0.1)"
# Snowflake epoch (ms) used when created_at is missing.
_SNOWFLAKE_EPOCH_MS = 1288834974657


def syndication_base() -> str:
    return (os.environ.get("TIPS_X_SYNDICATION_BASE") or "").rstrip("/")


def snowflake_time(tid: int | str) -> datetime | None:
    try:
        n = int(str(tid))
    except ValueError:
        return None
    if n <= 0:
        return None
    return datetime.fromtimestamp(((n >> 22) + _SNOWFLAKE_EPOCH_MS) / 1000.0, tz=timezone.utc)


def normalize_posted_at(raw: str, tid: str = "") -> str:
    if raw:
        try:
            return parsedate_to_datetime(raw).astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError, IndexError):
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.astimezone(timezone.utc).isoformat()
            except ValueError:
                pass
    sf = snowflake_time(tid)
    return sf.isoformat() if sf else raw


def fetch_handle_timeline(
    handle: str,
    *,
    after_id: int = 0,
    pause: float = 1.5,
    since: datetime | None = None,
    diagnostics: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Return recent posts newer than ``after_id``. Empty when env unset or the surface throttles.

    Free syndication only returns a short recent window — a Nov backfill is best-effort for X.
    """
    base = syndication_base()
    if not base:
        if diagnostics is not None:
            diagnostics["status"] = "missing_configuration"
        return []
    user = handle.lstrip("@")
    # Path shape is env-defined; default suffix is the common embed timeline profile path.
    path = os.environ.get("TIPS_X_SYNDICATION_PATH") or "/srv/timeline-profile/screen-name/{handle}"
    url = base + path.format(handle=user)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
            body = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError) as exc:
        if diagnostics is not None:
            diagnostics["status"] = f"http_{exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
        return []
    time.sleep(max(0.0, pause))
    posts = parse_syndication_body(body, since=since)
    new = [p for p in posts if int(p["id"]) > after_id]
    if diagnostics is not None:
        diagnostics["status"] = "ok" if new else "no_new_posts" if posts else "empty_timeline"
    return new


def parse_syndication_body(
    body: str,
    *,
    after_id: int = 0,
    since: datetime | None = None,
) -> list[dict[str, Any]]:
    """Extract posts from a syndication HTML/JSON body (fixture-friendly)."""
    data = None
    if body.lstrip().startswith("{"):
        try:
            data = json.loads(body)
        except ValueError:
            data = None
    if data is None:
        m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.+?)</script>', body, re.S)
        if m:
            try:
                data = json.loads(m.group(1))
            except ValueError:
                return []
        else:
            return []
    since_utc = None
    if since is not None:
        since_utc = since if since.tzinfo else since.replace(tzinfo=timezone.utc)
        since_utc = since_utc.astimezone(timezone.utc)
    posts: list[dict[str, Any]] = []
    # Walk a few known shapes without depending on a fixed host schema.
    stack = [data]
    while stack:
        cur = stack.pop()
        if isinstance(cur, dict):
            tid = cur.get("id_str") or cur.get("rest_id") or cur.get("id")
            text = cur.get("full_text") or cur.get("text") or cur.get("legacy", {}).get("full_text") if isinstance(cur.get("legacy"), dict) else cur.get("full_text") or cur.get("text")
            if isinstance(cur.get("legacy"), dict) and not text:
                text = cur["legacy"].get("full_text") or cur["legacy"].get("text")
            created = cur.get("created_at") or (cur.get("legacy") or {}).get("created_at") if isinstance(cur.get("legacy"), dict) else cur.get("created_at")
            if tid is not None and text:
                try:
                    n = int(str(tid))
                except ValueError:
                    n = 0
                if n > after_id:
                    posted = normalize_posted_at(str(created or ""), str(tid))
                    if since_utc and posted:
                        try:
                            dt = datetime.fromisoformat(posted.replace("Z", "+00:00"))
                            if dt.tzinfo is None:
                                dt = dt.replace(tzinfo=timezone.utc)
                            if dt.astimezone(timezone.utc) < since_utc:
                                continue
                        except ValueError:
                            pass
                    legacy = cur.get("legacy") if isinstance(cur.get("legacy"), dict) else {}
                    reply = cur.get("in_reply_to_status_id_str") or legacy.get("in_reply_to_status_id_str")
                    posts.append({"id": str(tid), "text": str(text), "posted_at": posted, "url": "",
                                  **({"reply_to": str(reply)} if reply else {})})
            stack.extend(cur.values())
        elif isinstance(cur, list):
            stack.extend(cur)
    # de-dupe by id, oldest first
    seen: set[str] = set()
    out = []
    for p in sorted(posts, key=lambda x: int(x["id"]) if str(x["id"]).isdigit() else 0):
        if p["id"] in seen:
            continue
        seen.add(p["id"])
        out.append(p)
    return out
