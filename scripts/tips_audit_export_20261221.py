#!/usr/bin/env python3
"""Read-only Nov 1–Dec 21 source-post export for the owner-requested tipster audit. (branch run)

Reads every source through the same collectors the poller uses, but never writes tips, states or cursors.
The wrapper around tips_poll._announced_rows captures the raw text that each source supplied (before parsing).
Also exports the source-post edit/delete history from the private tip_posts table.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
import time
from pathlib import Path

from value_bets import tips_poll, tips_x


def _db_rows():
    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    if not base or not key:
        return []
    q = urllib.parse.urlencode({
        "select": "id,source,tipster_key,channel,message_id,posted_at,last_seen_at,edited_at,text,edited_text,deleted_seen_at,rule",
        "posted_at": "gte.2026-11-01T00:00:00Z", "order": "posted_at.asc", "limit": "5000",
    })
    req = urllib.request.Request(f"{base}/rest/v1/tip_posts?{q}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except Exception as exc:  # noqa: BLE001
        print("tip_posts read failed:", type(exc).__name__)
        return []


def main() -> int:
    os.environ["TIPS_AI_READ"] = ""
    os.environ["TIPS_AI_RECOVER"] = ""
    since = datetime(2026, 11, 1, tzinfo=timezone.utc)
    until = datetime.now(timezone.utc)
    tipsters = tips_poll.load_tipsters(Path("config/tipsters.json"))
    state = tips_poll.load_state(Path("value_bets/out/tips_poll_state.json"))

    seen: list[dict] = []
    original = tips_poll._announced_rows

    def capture(tipster, **kw):
        row = {"tipster_key": tipster.get("tipster_key") or tipster.get("key"), "ext_id": kw.get("ext_id"),
               "source": kw.get("source"), "posted_at": kw.get("posted_at"), "text": kw.get("text") or "",
               "url": kw.get("url") or ""}
        seen.append(row)
        return original(tipster, **kw)

    tips_poll._announced_rows = capture
    diagnostics: dict = {}
    tips, new_state = tips_poll.collect(tipsters, state, since=since, until=until, diagnostics=diagnostics, avatars=False)

    # Forward-bound Match Adda is deliberately read only through the protected peer (not via --since):
    # a second no-since pass with an empty state reads from the binding floor through the current message.
    m = [t for t in tipsters if t.get("tipster_key") == "match_adda_plays"]
    if m:
        # No audit/evidence flags and no since: forward-bound Match Adda reads normally on this pass.
        tips2, _ = tips_poll.collect(m, {"tg": {}}, diagnostics=diagnostics, avatars=False)
        tips += tips2

    # X posts are not part of audit_posts; read the public feed directly too so every X source has its originals.
    xposts = []
    for t in tipsters:
        handle = str(t.get("x_handle") or "").lstrip("@")
        if not handle:
            continue
        diag = {}
        feed = tips_x.fetch_handle_timeline(handle, since=since, diagnostics=diag)
        if not feed:
            time.sleep(3)
            retry = {}
            feed = tips_x.fetch_handle_timeline(handle, since=since, diagnostics=retry)
            diag.update({f"retry_{k}": v for k, v in retry.items()})
        for p in feed:
            xposts.append({"tipster_key": t["tipster_key"], "handle": handle, "id": str(p.get("id")),
                           "posted_at": p.get("posted_at"), "text": p.get("text") or "",
                           "url": p.get("url") or "", "reply_to": p.get("reply_to"), "quoted_text": p.get("quoted_text") or ""})

    out = {"window": {"since": since.isoformat(), "until": until.isoformat()},
           "captured": seen, "x_posts": xposts, "tip_posts": _db_rows(), "diagnostics": diagnostics,
           "sheet_tips": [r for r in tips if r.get("source") == "sheet"]}
    Path("/tmp/tips_audit_evidence_nov_20261221.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"captured": len(seen), "x_posts": len(xposts), "tip_posts": len(out["tip_posts"])}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
