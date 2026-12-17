#!/usr/bin/env python3
"""Re-read named `unparseable` tips with the current reader and open them for settlement.

Only rows that are still `unparseable` are touched.  `RECOVER_IDS` is a comma/space
separated list of tip ids.  The old row (including its text) is kept; the pick fields
and `status=open` are written so the normal settler grades it afterwards.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.parse
import urllib.request

from value_bets import tips_poll, tips_read


def _sb() -> tuple[str, str]:
    return ((os.environ.get("SUPABASE_URL") or "").rstrip("/"), (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip())


def _get(base: str, key: str, tip_id: str) -> dict | None:
    q = urllib.parse.urlencode({"select": "*", "id": f"eq.{tip_id}", "limit": "1"})
    req = urllib.request.Request(f"{base}/rest/v1/tips?{q}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=60) as r:
        rows = json.load(r)
    return rows[0] if rows else None


def _patch(base: str, key: str, tip_id: str, fields: dict) -> None:
    q = urllib.parse.urlencode({"id": f"eq.{tip_id}"})
    req = urllib.request.Request(f"{base}/rest/v1/tips?{q}", data=json.dumps(fields).encode(), method="PATCH",
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
                                          "Prefer": "return=representation"})
    with urllib.request.urlopen(req, timeout=60) as r:
        out = json.load(r)
    if not out:
        raise SystemExit(f"patch {tip_id} matched no row")


def main() -> int:
    ids = [s for s in (os.environ.get("RECOVER_IDS") or "").replace(",", " ").split() if s]
    if not ids:
        raise SystemExit("RECOVER_IDS is empty")
    base, key = _sb()
    if not base or not key:
        raise SystemExit("SUPABASE_URL / SUPABASE_SERVICE_KEY missing")
    tipsters = {t["tipster_key"]: t for t in json.load(open("config/tipsters.json"))["tipsters"]}
    tips_read._STATE.update(history={}, entries={}, held=[], unverified=0, calls=0, errors=0)
    for tip_id in ids:
        row = _get(base, key, tip_id)
        if row is None:
            print("RECOVER missing", tip_id)
            continue
        if row.get("status") != "unparseable":
            print("RECOVER skipped", tip_id, "status", row.get("status"))
            continue
        tipster = tipsters.get(row.get("tipster_key") or "")
        if not tipster:
            print("RECOVER unknown tipster", tip_id)
            continue
        out = tips_poll._announced_rows(
            tipster, source=row["source"], ext_id=tip_id, text=row.get("text") or "",
            posted_at=row.get("posted_at") or "", url=row.get("url") or "",
            avatar=row.get("avatar") or row.get("tipster_avatar") or "",
            parent_id=row.get("parent_id") or "", thread="",
        )
        rows = [r for r in out if (r.get("pick") or {}).get("kind") in ("prop", "fancy")
                and (r.get("pick") or {}).get("line") is not None and (r.get("pick") or {}).get("side")]
        if not rows:
            print("RECOVER no structured pick", tip_id, "rows", len(out), "held", len(tips_read._STATE.get("held") or []))
            continue
        for i, out_row in enumerate(rows):
            pick = out_row["pick"]
            fields = {"kind": pick["kind"], "side": pick["side"], "line": float(pick["line"]), "market": pick.get("market") or "",
                      "team": pick.get("team") or "", "player_name": pick.get("player_name") or "",
                      "stat": pick.get("stat") or "", "inn": int(pick.get("inn") or 0), "odds": pick.get("odds"),
                      "action": out_row.get("action") or pick.get("action") or "back",
                      "units": out_row.get("units") if out_row.get("units") is not None else 1,
                      "status": "open", "result_value": None, "pnl_u": None, "settled_at": None}
            ma, mb = pick.get("match_a") or "", pick.get("match_b") or ""
            if ma and mb:
                fields.update(match_a=ma, match_b=mb, match_key=f"{ma} vs {mb}")
            _patch(base, key, tip_id, fields)
            print("RECOVER opened", tip_id, pick["kind"], pick.get("market") or pick.get("stat"), pick.get("team") or pick.get("player_name"),
                  pick["side"], pick["line"], "odds", pick.get("odds"), "units", fields["units"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
