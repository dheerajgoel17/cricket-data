"""Read-only: why a reader that lists started matches gives no in-play lines. Prints counts, flag values and market names for a few started events of Feed F, G and L.
Never a host, an address or an error message (those can carry one): errors are a type name and, for an HTTP refusal, its status."""
import sys
import time
from collections import Counter

from value_bets import config, inplay_extra
from value_bets.adapters import feedf, feedg, feedl
from value_bets.adapters.base import Pace
from value_bets.util import http_json, iso, now_utc, parse_ts

EVENTS, NAMES = 4, 30


def names(label, found):
    print(f"  {label} ({len(found)}): " + " | ".join(found[:NAMES]))


def probe_l(now, schedule):
    s = feedl.settings()
    with feedl.Swarm(s["WS"], s["SITE"], s["SOURCE"]) as swarm:
        games = feedl._walk_games(swarm.call("get", {"source": "betting", "what": {
            "sport": ["id", "name"], "region": ["id", "name"], "competition": ["id", "name"],
            "game": ["id", "team1_name", "team2_name", "start_ts", "markets_count", "is_live", "type"]}, "where": {"sport": {"id": feedl.CRICKET}}}))
        started = [g for g in games if g.get("start_ts") and float(g["start_ts"]) <= now.timestamp()]
        print(f"games={len(games)} started={len(started)}")
        print("  is_live/type of started:", dict(Counter(f"{g.get('is_live')!r}/{g.get('type')!r}" for g in started)))
        print("  is_live of all:", dict(Counter(repr(g.get("is_live")) for g in games)))
        for g in sorted([g for g in started if g.get("markets_count")], key=lambda g: -float(g["start_ts"]))[:EVENTS]:
            time.sleep(1)
            markets = feedl._walk_markets(swarm.call("get", {"source": "betting", "what": {
                "market": ["id", "name", "type", "market_type", "base", "display_key"], "event": ["id", "price", "name", "base", "type_1"]}, "where": {"game": {"id": g["id"]}}}))
            print(f" {g.get('team1_name')} v {g.get('team2_name')} is_live={g.get('is_live')!r} age_h={(now.timestamp() - float(g['start_ts'])) / 3600:.1f} "
                  f"markets={len(markets)} lines={len(feedl.live_lines(markets, 'x'))}")
            names("markets", [str(m.get("name")) for m in markets])


def probe_g(now, schedule):
    s = feedg.settings()
    pace = Pace(config.get("FEEDG_SPACING_SECS"), lambda a: feedg.request(*a))
    events = (pace.get((f"{s['API']}/api/guest/event_list", None)).get("data") or {}).get("events") or []
    cricket = [e for e in events if e.get("event_type_id") == feedg.CRICKET]
    print(f"cricket={len(cricket)} in_play={dict(Counter(repr(e.get('in_play')) for e in cricket))} fancy_active={dict(Counter(repr(e.get('fancy_active')) for e in cricket))}")
    live = [e for e in cricket if str(e.get("in_play")).lower() in ("1", "true") and e.get("fancy_active") and (st := feedg.start_of(e.get("open_date"))) and parse_ts(st) <= now]
    print(f"started with the flag: {len(live)}")
    for e in inplay_extra.wanted_first(live, [(r["team_a"], r["team_b"]) for r in schedule], lambda x: feedg.split_event(x.get("name")) or ("", ""))[:EVENTS]:
        ev = feedg._ev(e, iso(now))
        if not ev:
            print(f" unreadable event {e.get('name')!r} open_date={e.get('open_date')!r}")
            continue
        cat = pace.get((f"{s['API']}/api/guest/event/{ev['id']}", b""))["data"]
        markets = (cat.get("event") or {}).get("fancy") or []
        hub, keys = cat.get("odds_hub"), cat.get("fancy_odds_keys") or {}
        print(f" {ev['home']} v {ev['away']} fancy={len(markets)} hub={bool(hub)} keys={sorted(keys)} types={dict(Counter(m.get('fancy_type') for m in markets))} cat={sorted(cat)}")
        run = [m for m in markets if m.get("fancy_type") == "RUN"]
        names("run markets", [m["name"] for m in run])
        if not (run and hub and keys):
            continue
        odds = {}
        for i in range(0, len(run), feedg.HUB_CHUNK):
            body = "&".join("market_ids[]=" + feedg.urllib.parse.quote(m["market_id"]) for m in run[i:i + feedg.HUB_CHUNK])
            raw = pace.get((f"https://{hub}/ws/getMarketDataNew", body.encode()))
            odds.update(feedg.decode(raw, keys))
        flags = Counter(tuple(o.get(k) for k in ("status", "suspended", "ball_running", "active_rate")) for o in odds.values())
        print(f"  odds={len(odds)} status/suspended/ball/active={dict(flags)}")
        sides = (ev["home"], ev["away"])
        opened = [m for m in run if any(feedg.open_session(odds.get(m["market_id"])))]
        print(f"  open={len(opened)} lines={len(feedg.live_lines(markets, odds, sides, 'x'))}")
        names("open but unread", [m["name"] for m in opened if not feedg.live_session(m["name"], sides, "x", *feedg.open_session(odds.get(m["market_id"])))])


def probe_f(now, schedule):
    s = feedf.settings()
    hdr = {"x-timeZone": feedf.TZ_HEADER, "Tenant-ID": s["TENANT"]}
    pace = Pace(config.get("FEEDF_SPACING_SECS"), lambda u: http_json(u, headers=hdr, retries=0)[0])
    listing = pace.get(f"{s['API']}/exchange/v2/dashboard/getEventNames")
    menu = feedf.menu_index(pace.get(f"{s['API']}/exchange/v2/dashboard/loadPlayerMenu"))
    live, unmatched = [], []
    for c in ((listing.get("data") or {}).get("children") or []):
        st = feedf.event_start(c.get("eventDateTime"))
        if c.get("eventTypeId") != feedf.CRICKET or not st or c.get("eventId") not in menu or parse_ts(st) > now:
            continue
        ev = feedf._event(c, menu[c["eventId"]], iso(now))
        if ev:
            ok = c.get("endResult") is not True and inplay_extra.verified_live(schedule, now, ev["home"], ev["away"], parse_ts(st))
            (live if ok else unmatched).append((ev, st, c.get("endResult")))
    print(f"started verified={len(live)} unverified={len(unmatched)} schedule_live={len(schedule)}")
    for ev, st, end in unmatched[:20]:
        print(f"  unverified: {ev['home']} v {ev['away']} start={st} end={end!r}")
    for r in schedule:
        print(f"  schedule: {r['team_a']} v {r['team_b']} start={r.get('start_utc')} {r.get('format')} {r.get('status')}")
    for ev, st, _ in live[:EVENTS]:
        data = pace.get(f"{s['API']}/exchange/v1/dashboard/getFancyEventDetails?eventId={ev['id']}").get("data") or []
        print(f" {ev['home']} v {ev['away']} start={st}")
        for cat in data:
            markets = cat.get("markets") or []
            flags = Counter((m.get("status"), bool(m.get("ballRunning"))) for m in markets)
            print(f"  category {(cat.get('categoryDetails') or {}).get('catName')!r} markets={len(markets)} status/ball={dict(flags)}")
            names("names", [str(m.get("marketType")) for m in markets])
            if (cat.get("categoryDetails") or {}).get("catName") != "Fancy Market":
                continue
            for m in markets:
                r = (m.get("runners") or [{}])[0]
                over, under = feedf.session(r.get("backRuns"), r.get("backOdds"), r.get("layRuns"), r.get("layOdds"))
                got = feedf.live_session(m.get("marketType") or "", (ev["home"], ev["away"]), "x", over, under)
                print(f"    {m.get('marketType')!r} suspended={r.get('rnrSuspended')!r}/{r.get('backRnrSuspended')!r}/{r.get('layRnrSuspended')!r} "
                      f"back={r.get('backRuns')!r}@{r.get('backOdds')!r} lay={r.get('layRuns')!r}@{r.get('layOdds')!r} lines={len(got)}")


def main():
    now = now_utc()
    schedule = inplay_extra.live_schedule(sys.argv[1])
    for key, fn in (("feedl", probe_l), ("feedg", probe_g), ("feedf", probe_f)):
        print(f"== {key}", flush=True)
        try:
            fn(now, schedule)
        except Exception as e:  # noqa: BLE001
            code = getattr(e, "code", None)
            print(f" stopped: {type(e).__name__}" + (f" {code}" if isinstance(code, int) else ""))


if __name__ == "__main__":
    main()
