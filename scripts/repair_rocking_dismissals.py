#!/usr/bin/env python3
"""One-off: restore tg:Rockingbets0105:2832 after an earlier reread misread the text as a player prop.

The row's original fields are preserved in the earlier API snapshot: fancy Team Dismissals, Adelaide Strikers,
over 5.5 @1.58, 1u. Put them back and reopen it now that team_dismissals settles from the side's wickets lost.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request

BASE = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
KEY = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
TIP_ID = "tg:Rockingbets0105:2832"
FIELDS = {
    "kind": "fancy", "market": "team_dismissals", "team": "Adelaide Strikers", "player_id": None,
    "player_name": "", "stat": "", "side": "over", "line": 5.5, "odds": 1.58, "units": 1, "inn": 0,
    "action": "back", "status": "open", "result_value": None, "pnl_u": None, "settled_at": None,
}


def main() -> int:
    if not BASE or not KEY:
        raise SystemExit("SUPABASE_URL / SUPABASE_SERVICE_KEY missing")
    q = urllib.parse.urlencode({"select": "id,status,kind,market,team,line", "id": f"eq.{TIP_ID}", "limit": "1"})
    req = urllib.request.Request(f"{BASE}/rest/v1/tips?{q}", headers={"apikey": KEY, "Authorization": f"Bearer {KEY}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        row = (json.load(r) or [None])[0]
    if not row or row.get("status") != "void" or row.get("kind") != "prop":
        print("ROCK repair skip", TIP_ID, row)
        return 0
    q = urllib.parse.urlencode({"id": f"eq.{TIP_ID}"})
    req = urllib.request.Request(f"{BASE}/rest/v1/tips?{q}", data=json.dumps(FIELDS).encode(), method="PATCH",
                                 headers={"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json",
                                          "Prefer": "return=representation"})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    print("ROCK repaired", TIP_ID, len(out), out[0].get("status") if out else None)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
