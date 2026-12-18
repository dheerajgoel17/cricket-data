#!/usr/bin/env python3
"""One-off: tg:Rockingbets0105:2832 was stored unsettled before team_dismissals could settle.
Reopen only that verified row so the normal settler can grade it against the 16 Dec match."""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request

BASE = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
KEY = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
TIP_ID = "tg:Rockingbets0105:2832"


def main() -> int:
    if not BASE or not KEY:
        raise SystemExit("SUPABASE_URL / SUPABASE_SERVICE_KEY missing")
    q = urllib.parse.urlencode({"select": "id,status,market,team,line", "id": f"eq.{TIP_ID}", "limit": "1"})
    req = urllib.request.Request(f"{BASE}/rest/v1/tips?{q}", headers={"apikey": KEY, "Authorization": f"Bearer {KEY}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        row = (json.load(r) or [None])[0]
    if not row or row.get("status") != "unsettled" or row.get("market") != "team_dismissals":
        print("ROCK skip", TIP_ID, row and row.get("status"))
        return 0
    q = urllib.parse.urlencode({"id": f"eq.{TIP_ID}", "status": "eq.unsettled"})
    req = urllib.request.Request(f"{BASE}/rest/v1/tips?{q}", data=json.dumps({"status": "open", "result_value": None, "pnl_u": None, "settled_at": None}).encode(),
                                 method="PATCH", headers={"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json",
                                                          "Prefer": "return=representation"})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    print("ROCK reopened", TIP_ID, len(out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
