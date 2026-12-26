"""Which of Feed G's hops can read the book, and how large its replies are (``.github/workflows/feedg.yml``).

The log is public: statuses, byte counts and a colo code only, never an address, a host or a reply body.
"""
from __future__ import annotations

import gzip
import json
import os
import urllib.error
import urllib.parse
import urllib.request

from value_bets.adapters import feedg

EVENTS = 3  # events read per hop: enough to compare sizes, small enough to cost the hop little


def why(raw: bytes) -> str:
    low = raw[:400].lower()
    if b"host not allowed" in low:
        return "host not allowed"
    if b"<!doctype html" in low or b"just a moment" in low:
        return "challenge page"
    return "other"


def call(hop: tuple[str, str] | None, url: str, body: bytes | None = None):
    """(status, bytes on the wire, plain body, content encoding) through ``hop``, or straight to the book when it is None."""
    head = {**feedg._relay_headers(url, body, hop[1] if hop else ""), "Accept": "application/json", "Accept-Encoding": "gzip"}
    target = f"{hop[0]}?u={urllib.parse.quote(url, safe='')}" if hop else url
    if not hop:
        head = {"User-Agent": head["x-relay-ua"], "Origin": head["x-relay-origin"], "Referer": head["x-relay-referer"],
                "Accept": "application/json", "Accept-Encoding": "gzip", "Content-Type": head.get("Content-Type", "application/json")}
    req = urllib.request.Request(target, data=body, headers=head, method="GET" if body is None else "POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            wire, status, enc = r.read(), r.status, (r.headers.get("Content-Encoding") or "").lower()
    except urllib.error.HTTPError as e:
        wire, status, enc = e.read(), e.code, (e.headers.get("Content-Encoding") or "").lower()
    return status, len(wire), gzip.decompress(wire) if enc == "gzip" else wire, enc or "none"


def read(label: str, what: str, hop, url: str, body: bytes | None = None):
    """One measured call; the parsed reply, or None (and a line saying why)."""
    try:
        status, wire, plain, enc = call(hop, url, body)
        if status != 200:
            print(f"{label} {what}: HTTP {status} ({why(plain)})")
            return None
        print(f"{label} {what}: HTTP 200 wire={wire} plain={len(plain)} gzipped={len(gzip.compress(plain))} encoding={enc}")
        return json.loads(plain)
    except Exception as e:  # noqa: BLE001  (a message can carry the address)
        print(f"{label} {what}: {type(e).__name__}")
        return None


def colo(hop: tuple[str, str]) -> str:
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{hop[0]}?health=1", headers={"x-relay-key": hop[1]}), timeout=20) as r:
            return f"worker colo={json.loads(r.read()).get('colo')}"
    except Exception:  # noqa: BLE001
        return "no health route"


def hop_from(url_var: str, key_var: str) -> tuple[str, str] | None:
    addr = os.environ.get(url_var, "").strip().rstrip("/")
    key = os.environ.get(key_var, "").strip() or os.environ.get("FEEDG_RELAY_KEY", "").strip()
    return (addr, key) if addr.startswith("https://") and key else None


def main() -> None:
    api = os.environ["FEEDG_API"].strip().rstrip("/")
    hops = {"first": hop_from("FEEDG_RELAY", "FEEDG_RELAY_KEY"), "second": hop_from("FEEDG_RELAY_ALT", "FEEDG_RELAY_ALT_KEY"),
            "third": hop_from("FEEDH_RELAY", "FEEDH_RELAY_KEY"), "direct": None}
    for label, hop in hops.items():
        if label != "direct" and not hop:
            print(f"{label}: not set")
            continue
        if hop:
            print(f"{label}: {colo(hop)}")
        listing = read(label, "event_list", hop, f"{api}/api/guest/event_list")
        events = [e for e in (((listing or {}).get("data") or {}).get("events") or []) if e.get("event_type_id") == feedg.CRICKET and e.get("fancy_active")]
        if listing:
            cricket = [e for e in (listing.get("data") or {}).get("events") or [] if e.get("event_type_id") == feedg.CRICKET]
            print(f"{label} list: events={len((listing.get('data') or {}).get('events') or [])} cricket={len(cricket)} "
                  f"cricket_only_gzipped={len(gzip.compress(json.dumps({'data': {'events': cricket}}).encode()))} top_keys={sorted(listing.get('data') or {})}")
        if label == "first":  # does the book take a sport filter of its own?
            read(label, "event_list?event_type_id", hop, f"{api}/api/guest/event_list?event_type_id={feedg.CRICKET}")
        events.sort(key=lambda e: str(e.get("in_play")).lower() not in ("1", "true"))
        for n, stub in enumerate(events[:EVENTS], 1):
            cat = (read(label, f"event {n}", hop, f"{api}/api/guest/event/{stub['event_id']}", b"") or {}).get("data") or {}
            ids = [m["market_id"] for m in (cat.get("event") or {}).get("fancy") or [] if m.get("fancy_type") == "RUN"]
            if ids and cat.get("odds_hub"):
                body = "&".join("market_ids[]=" + urllib.parse.quote(x) for x in ids[:feedg.HUB_CHUNK])
                read(label, f"odds {n}", hop, f"https://{cat['odds_hub']}/ws/getMarketDataNew", body.encode())


if __name__ == "__main__":
    main()
