"""How large Feed G's replies are through its hop, and whether the hop trims the event list to cricket (``.github/workflows/feedg.yml``).

The log is public: statuses and byte counts only, never an address, a host or a reply body.
"""
from __future__ import annotations

import gzip
import json
import urllib.error
import urllib.parse
import urllib.request

from value_bets.adapters import feedg
from value_bets.util import unzipped

EVENTS = 3  # enough to compare sizes, small enough to spend little of the hop's allowance


def read(what: str, hop: tuple[str, str], url: str, body: bytes | None = None):
    """One measured call, sent as the adapter sends it; the parsed reply, or None and a line saying why."""
    try:
        head = {**feedg._relay_headers(url, body, hop[1]), "Accept": "application/json"}
        head["User-Agent"] = head["x-relay-ua"]
        req = urllib.request.Request(f"{hop[0]}?u={urllib.parse.quote(url, safe='')}", data=body, headers=head, method="GET" if body is None else "POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            wire = r.read()
            plain = unzipped(wire, r.headers)
        print(f"{what}: HTTP {r.status} wire={len(wire)} plain={len(plain)}")
        return json.loads(plain)
    except urllib.error.HTTPError as e:
        print(f"{what}: HTTP {e.code}")
    except Exception as e:  # noqa: BLE001  (a message can carry the address)
        print(f"{what}: {type(e).__name__}")
    return None


def unsafe_numbers(value) -> int:
    """Whole numbers too large for JavaScript to carry exactly: the hop re-writes the list it trims."""
    if isinstance(value, dict):
        return sum(unsafe_numbers(v) for v in value.values())
    if isinstance(value, list):
        return sum(unsafe_numbers(v) for v in value)
    return int(isinstance(value, int) and abs(value) > 2**53)


def main() -> None:
    hop, settings = feedg.relay(), feedg.settings()
    if not hop or not settings:
        raise SystemExit("FEEDG_* not set")
    api = settings["API"]
    listing = read("event_list", hop, f"{api}{feedg.EVENT_LIST}")
    if not listing:
        raise SystemExit(1)
    data = listing.get("data") or {}
    events = data.get("events") or []
    cricket = [e for e in events if e.get("event_type_id") == feedg.CRICKET]
    trimmed = json.dumps({**listing, "data": {**data, "events": cricket}}, separators=(",", ":")).encode()
    print(f"list: events={len(events)} cricket={len(cricket)} cricket_only_gzipped={len(gzip.compress(trimmed))} unsafe_numbers={unsafe_numbers(listing)}")
    open_events = sorted((e for e in cricket if e.get("fancy_active")), key=lambda e: str(e.get("in_play")).lower() not in ("1", "true"))
    for n, stub in enumerate(open_events[:EVENTS], 1):
        cat = (read(f"event {n}", hop, f"{api}/api/guest/event/{stub['event_id']}", b"") or {}).get("data") or {}
        ids = [m["market_id"] for m in (cat.get("event") or {}).get("fancy") or [] if m.get("fancy_type") == "RUN"]
        if ids and cat.get("odds_hub"):
            body = "&".join("market_ids[]=" + urllib.parse.quote(x) for x in ids[:feedg.HUB_CHUNK])
            read(f"odds {n}", hop, f"https://{cat['odds_hub']}/ws/getMarketDataNew", body.encode())


if __name__ == "__main__":
    main()
