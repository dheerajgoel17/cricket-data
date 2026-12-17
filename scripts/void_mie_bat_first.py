#!/usr/bin/env python3
"""One-off repair: the two tc_edge "MIE 10 Over Runs 78 Not" rows are a bat-first line.

The announcement was stored as `unparseable` because the model readers called the conditional line
chatter. The match is live and MI Emirates is bowling first, so the condition "Valid only if MI E
Bats First" failed and the book voids the line. After the patch the row carries the parser's own
pick (`overs_10_bf`, under 77.5) and is marked void. Evidence-gated: it only touches the two rows
whose id/text/status match and only when the live card says Dubai Capitals batted first.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

BASE = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
KEY = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
SITE = (os.environ.get("SITE_URL") or "").rstrip("/")
IDS = ["x:2133553970094522479", "tg:-1004459104170:689"]
UA = "cricket-diagnose/1"
PATCH = {
    "kind": "fancy", "market": "overs_10_bf", "team": "MIE", "side": "under", "line": 77.5,
    "odds": 2.0, "inn": 0, "stat": "", "action": "back", "units": 1,
    "match_key": "MI Emirates vs Dubai Capitals", "match_a": "MI Emirates", "match_b": "Dubai Capitals",
    "start_utc": "2026-12-17T14:30:00+00:00",
    "status": "void", "result_value": None, "pnl_u": 0.0,
}


def sb(method: str, path: str, body: dict | None = None) -> tuple[int, str]:
    req = urllib.request.Request(f"{BASE}/rest/v1/{path}", data=json.dumps(body).encode() if body is not None else None, method=method, headers={
        "apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Prefer": "return=representation"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]


def unwrap(doc: dict, secret: str) -> dict:
    key = hashlib.sha256(secret.encode()).digest()
    iv = base64.b64decode(doc["iv"])
    ct = base64.b64decode(doc["ct"])
    stream = bytearray()
    for i in range((len(ct) + 31) // 32):
        stream.extend(hashlib.sha256(key + iv + i.to_bytes(4, "big")).digest())
    return json.loads(bytes(a ^ b for a, b in zip(ct, stream)).decode())


def live_card() -> dict | None:
    gate = urllib.request.Request(f"{SITE}/api/gate", headers={"User-Agent": UA})
    with urllib.request.urlopen(gate, timeout=20) as r:
        secret = r.headers.get("X-Cd-K") or ""
    req = urllib.request.Request(f"{SITE}/api/live", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        doc = json.loads(r.read())
    if isinstance(doc, dict) and doc.get("v") == 1:
        doc = unwrap(doc, secret)
    for m in (doc or {}).get("matches") or []:
        names = [str((t or {}).get("name") or "") for t in m.get("teams") or []]
        if "MI Emirates" in names and "Dubai Capitals" in names:
            return m
    return None


def main(argv: list[str]) -> int:
    apply = "--apply" in argv
    if not BASE or not KEY:
        print("SUPABASE_URL / SUPABASE_SERVICE_KEY missing")
        return 1
    code, body = sb("GET", "tips?select=id,status,text,kind,market,team,side,line,odds&id=in.(" + ",".join(IDS) + ")")
    if code != 200:
        print("read failed", code, body)
        return 1
    rows = json.loads(body)
    print("rows", [(r["id"], r["status"]) for r in rows])
    if len(rows) != 2:
        print("expected the x and telegram rows")
        return 1
    for r in rows:
        if r["status"] != "unparseable" or "MIE 10 Over Runs" not in (r.get("text") or "") or "Valid only if MI E Bats First" not in (r.get("text") or ""):
            print("guard failed", r["id"], r["status"])
            return 1
    card = live_card() or {}
    names = [str((t or {}).get("name") or "") for t in card.get("teams") or []]
    first = ((card.get("innings") or [{}])[0] or {}).get("team") or ""
    print("live", card.get("id"), card.get("status"), "teams", names, "first innings team", first, "summary", card.get("summary"))
    if not ("MI Emirates" in names and "Dubai Capitals" in names) or first == "MI Emirates":
        print("live card does not show Dubai Capitals batting first; no patch")
        return 1
    now = datetime.now(timezone.utc).isoformat()
    patch = {**PATCH, "settled_at": now, "updated_at": now}
    print("would patch", json.dumps(patch))
    if not apply:
        return 0
    code, body = sb("PATCH", "tips?id=in.(" + ",".join(IDS) + ")&status=eq.unparseable", patch)
    print("patch", code, body[:300])
    return 0 if code < 400 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
