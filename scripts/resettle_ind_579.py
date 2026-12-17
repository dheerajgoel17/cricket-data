#!/usr/bin/env python3
"""One-off: the tg tc_edge "IND 1st Inns Runs 579 Yes" row was matched to Indonesia vs China.

The pre-Nov-29 code read IND as Indonesia and graded it lost (114). The text is New Zealand v India
(#NZvIND) and the India first innings was 720. Re-open the row with the parser's own teams so the
settlement pass after this step re-grades it on the right Test.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

BASE = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
KEY = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
ID = "tg:-1004459104170:482"


def sb(method: str, path: str, body: dict | None = None) -> tuple[int, str]:
    req = urllib.request.Request(f"{BASE}/rest/v1/{path}", data=json.dumps(body).encode() if body is not None else None, method=method, headers={
        "apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Prefer": "return=representation"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]


def main() -> int:
    from value_bets.tips_parse import parse_tip_text

    if not BASE or not KEY:
        print("SUPABASE_URL / SUPABASE_SERVICE_KEY missing")
        return 1
    code, body = sb("GET", f"tips?select=*&id=eq.{urllib.parse.quote(ID, safe='')}")
    rows = json.loads(body) if code == 200 else []
    if len(rows) != 1:
        print("read failed", code, body[:200])
        return 1
    tip = rows[0]
    print("current", tip.get("status"), tip.get("team"), tip.get("match_key"), tip.get("result_value"))
    if tip.get("status") in ("won", "lost") and tip.get("team") == "IND" and tip.get("match_key") == "New Zealand vs India":
        print("already re-settled on the right Test")
        return 0
    pick = parse_tip_text(tip.get("text") or "") or {}
    if (tip.get("status") != "lost" or tip.get("team") != "Indonesia" or tip.get("match_key") != "Indonesia vs China"
            or "IND 1st Inns Runs" not in (tip.get("text") or "") or "579 Yes" not in (tip.get("text") or "")
            or (pick.get("team"), pick.get("market"), pick.get("inn"), pick.get("side"), pick.get("line"))
            != ("IND", "team_total_runs", 1, "over", 578.5)):
        print("guard failed", pick)
        return 1
    now = datetime.now(timezone.utc).isoformat()
    patch = {"team": "IND", "match_a": "NZ", "match_b": "IND", "match_key": "New Zealand vs India", "start_utc": None,
             "status": "open", "result_value": None, "pnl_u": None, "settled_at": None, "updated_at": now}
    print("patch", json.dumps(patch))
    code, body = sb("PATCH", f"tips?id=eq.{urllib.parse.quote(ID, safe='')}&status=eq.lost&team=eq.Indonesia", patch)
    print("patch result", code, body[:200])
    return 0 if code < 400 else 1


if __name__ == "__main__":
    raise SystemExit(main())
