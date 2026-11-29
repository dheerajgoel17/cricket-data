"""Best-effort free X timeline via public syndication/embed (base URL from env). No paid API."""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any

UA = "Mozilla/5.0 (compatible; cricket-props-hub-tips-poll/0.1)"


def syndication_base() -> str:
    return (os.environ.get("TIPS_X_SYNDICATION_BASE") or "").rstrip("/")


def fetch_handle_timeline(handle: str, *, after_id: int = 0, pause: float = 1.5) -> list[dict[str, Any]]:
    """Return recent posts newer than ``after_id``. Empty when env unset or the surface throttles."""
    base = syndication_base()
    if not base:
        return []
    user = handle.lstrip("@")
    # Path shape is env-defined; default suffix is the common embed timeline profile path.
    path = os.environ.get("TIPS_X_SYNDICATION_PATH") or "/srv/timeline-profile/screen-name/{handle}"
    url = base + path.format(handle=user)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
            body = r.read().decode("utf-8", "replace")
    except (urllib.error.HTTPError, urllib.error.URLError):
        return []
    time.sleep(max(0.0, pause))
    return parse_syndication_body(body, after_id=after_id)


def parse_syndication_body(body: str, *, after_id: int = 0) -> list[dict[str, Any]]:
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
                    posts.append({"id": str(tid), "text": str(text), "posted_at": created or "", "url": ""})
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
