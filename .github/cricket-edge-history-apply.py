"""Apply the five reviewed December TC Edge records with the existing Tips service role."""
import json
import os
import sys
from datetime import datetime, timezone
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

KEY = "tc_edge"
PROFILE = "https://x.com/TheCricEdge0"
AVATAR = "https://pbs.twimg.com/profile_images/2111781996196446208/kLspLsOe_400x400.jpg"
base = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
token = os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
if not base.startswith("https://") or not token:
    sys.exit("Tips database credentials are unavailable")
headers = {"apikey": token, "Authorization": "Bearer " + token, "Content-Type": "application/json"}

def request(table, query, *, rows=None, prefer=None):
    req = Request(base + "/rest/v1/" + table + "?" + urlencode(query),
                  data=json.dumps(rows).encode() if rows is not None else None,
                  headers={**headers, **({"Prefer": prefer} if prefer else {})},
                  method="GET" if rows is None else "POST")
    try:
        with urlopen(req, timeout=20) as resp:
            data = resp.read()
    except HTTPError as error:
        sys.exit(f"Tips database {req.method} {table} returned HTTP {error.code}")
    return json.loads(data) if data else []

data = json.loads(Path(".github/cricket-edge-history-rows.json").read_text())
ids = {row["id"] for row in data}
if (len(data) != 5 or len(ids) != 5 or Counter(row["status"] for row in data) != {"won": 2, "lost": 1, "void": 2}
        or round(sum(row["pnl_u"] for row in data), 4) != 0.70
        or not all(row["url"] == PROFILE or row["url"].startswith(PROFILE + "/status/") for row in data)):
    sys.exit("History does not match the reviewed TC Edge batch")

filters = {"id": "in.(" + ",".join(sorted(ids)) + ")", "select": "id,tipster_key,status,pnl_u"}
before = {row["id"]: row for row in request("tips", filters)}
wanted = {row["id"]: row for row in data}
if any(row["tipster_key"] != KEY or row["status"] != wanted[row["id"]]["status"] or row["pnl_u"] != wanted[row["id"]]["pnl_u"] for row in before.values()):
    sys.exit("An existing tip conflicts with this reviewed batch")
meta = request("tipsters", {"tipster_key": "eq." + KEY, "select": "sources"})
sources = list(dict.fromkeys([*(meta[0]["sources"] if meta else []), "twitter"]))
print(f"TC Edge scope verified: {len(before)} present, {5 - len(before)} missing")
if os.environ.get("DRY_RUN") == "true":
    sys.exit(0)

request("tipsters", {"on_conflict": "tipster_key"},
        rows=[{"tipster_key": KEY, "name": "TC Edge", "sources": sources, "avatar": AVATAR, "url": PROFILE}],
        prefer="resolution=merge-duplicates,return=minimal")
rows = [
    {**row, "source": "twitter", "tipster_key": KEY, "tipster_name": "TC Edge",
     "match_key": row["match_a"] + " vs " + row["match_b"] if row["match_a"] and row["match_b"] else "",
     "settled_at": datetime.now(timezone.utc).isoformat()}
    for row in data
]
request("tips", {"on_conflict": "id"}, rows=rows, prefer="resolution=ignore-duplicates,return=minimal")
after = request("tips", filters)
if len(after) != 5 or any(row["tipster_key"] != KEY or row["status"] != wanted[row["id"]]["status"] or
                           row["pnl_u"] != wanted[row["id"]]["pnl_u"] for row in after):
    sys.exit("Published history does not match the reviewed batch")
print(f"Verified {len(after)} published tips, net {sum(row['pnl_u'] for row in after):.4f}u")
