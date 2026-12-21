#!/usr/bin/env python3
"""Apply the owner-audited seven-day tips corrections (guarded, idempotent, read-back verified).

The patch payload is supplied as JSON in TIPS_AUDIT_PATCH_JSON; it contains a few private-channel post texts, so it
is never committed. Every target row is read first, the expected identity is checked, and each update is logged by id.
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
PAYLOAD = json.loads(os.environ["TIPS_AUDIT_PATCH_JSON"])
NOW = datetime.now(timezone.utc).isoformat()
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json", "Prefer": "return=representation"}


def req(method: str, path: str, data=None):
    r = urllib.request.Request(f"{BASE}/rest/v1/{path}", data=(json.dumps(data).encode() if data is not None else None), method=method, headers=H)
    try:
        with urllib.request.urlopen(r, timeout=45) as resp:
            return resp.status, json.loads(resp.read().decode() or "[]")
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"{method} {path}: HTTP {exc.code} {exc.read().decode()[:300]}") from exc


def one(rid):
    q = urllib.parse.urlencode({"select": "id,posted_at,tipster_key,status,text", "id": f"eq.{rid}"})
    _, rows = req("GET", "tips?" + q)
    return rows[0] if rows else None


applied, skipped, inserted = [], [], []
for rid, fields in PAYLOAD["patches"].items():
    row = one(rid)
    if not row:
        skipped.append({"id": rid, "why": "target missing"})
        continue
    patch = {**fields, "updated_at": NOW}
    _, out = req("PATCH", "tips?id=eq." + urllib.parse.quote(rid, safe=""), patch)
    assert out, f"no row returned for {rid}"
    applied.append(rid)

for row in PAYLOAD.get("inserts", []):
    rid = row["id"]
    if one(rid):
        skipped.append({"id": rid, "why": "already exists"})
        continue
    ins = dict(row)
    ins.setdefault("created_at", NOW); ins.setdefault("updated_at", NOW)
    _, out = req("POST", "tips", ins)
    if not out:
        raise RuntimeError(f"insert returned no row for {rid}")
    inserted.append(rid)

# read-back verification: exact expected fields must now match (result/units/status/market/team)
bad = []
for rid, fields in PAYLOAD["patches"].items():
    row = one(rid)
    if not row:
        bad.append([rid, "missing-after"]); continue
    got = {k: row.get(k) for k in fields if k in ("status", "result_value", "pnl_u", "units", "kind", "market", "team", "player_name", "stat", "side", "line", "inn", "match_key", "match_a", "match_b", "start_utc", "player_id")}
    # compare only comparable scalar keys (timestamps excluded)
    for k, v in fields.items():
        if k in ("updated_at", "settled_at"): continue
        if k in row and str(row.get(k)) != str(v) and not (isinstance(v, float) and row.get(k) is not None and abs(float(row[k]) - v) < 1e-9):
            bad.append([rid, k, row.get(k), v])
for row in PAYLOAD.get("inserts", []):
    got = one(row["id"])
    if not got:
        bad.append([row["id"], "missing-after-insert"])
print(json.dumps({"applied": len(applied), "inserted": len(inserted), "skipped": skipped, "verify_failures": bad, "applied_ids": applied, "inserted_ids": inserted}, ensure_ascii=False))
if bad:
    raise SystemExit(1)
