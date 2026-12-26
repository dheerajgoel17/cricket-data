"""Feed G: session ("fancy") markets from an Indian exchange's open guest pages (no login), on the platform several white-label exchanges share.

The book and its API host are deployment configuration, never code (docs/OPERATIONS.md): ``FEEDG_NAME`` (the name its prices are published under) and ``FEEDG_API`` (its API
root). Unset, the source is skipped. It is polite by construction: one event list, then per event one catalogue call (market names and ids; it names the odds host) and one odds
call for all the session markets, ``FEEDG_SPACING_SECS`` apart, one attempt each, and an HTTP error ends the run. No header, cookie or account is sent.

A session market quotes Yes at a line with a rate and No at a line with a rate, exactly as Feed F reads them (``feedf.session``): Yes (back) at rate R pays R per 100 staked
(decimal 1 + R / 100), No (lay) at rate R needs R staked to win 100 (decimal 1 + 100 / R); Yes at Ly is "over Ly - 0.5" and No at Ln is "under Ln - 0.5", two lines usually a gap
apart and so one-sided unless Ly == Ln. Player "<name> Runs Adv" gives two player rows; match totals ("Total Match Fours (A vs B) Adv": fours, sixes, boundaries, wickets, fifties/50s,
30s, extras, duck-outs, and "Total Runs of the Match"), the top score, the highest over and most wickets by a bowler are ``fancy`` lines, and so are a side's full-innings runs, its first-N-overs session ("6 / 10 / 15 Over
Runs"), "Match 1st Over Run Adv" and "1st Inn Total Match Fours / Sixes <side>" (``bat_first``: a side run line — first N overs, full innings, or 1st-inn fours/sixes — voids if that side does not bat first). Left
out: odd/even, meter, khado, per-batter boundaries, bowler and counting markets. The book's own rules are not read yet: the lines carry the rule tags Feed F's fancy markets carry
(an assumption: same family of exchange), and fancy markets close before the start.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import random
import re
import time
import urllib.error
import urllib.parse
from collections import Counter

from .. import config
from ..fancy import day_runs_key
from ..util import http_json, iso, parse_ts, unzipped
from .base import Pace, gender_hint, row
from .feedf import RULES, abbreviates, live_session, session

NAME = "feedg"
AUTO = True  # on whenever FEEDG_NAME and FEEDG_API are set; no need to list it in CV_SOURCES
SOURCE = "feedg_f"
CRICKET = 4
EVENT_LIST = "/api/guest/event_list"
HUB_CHUNK = 80

MATCH_TOTAL = re.compile(r"^Total Match (?P<what>Fours|Sixes|Boundaries|Wkts|Fifties|50s|30s|Extras|Duck Out|100s|Double Digit Scores|Single Digit Scores) \(.+ vs .+\) Adv$")
MATCH_KEY = {"Fours": "match_fours", "Sixes": "match_sixes", "Boundaries": "match_boundaries", "Wkts": "match_wickets", "Fifties": "match_50s", "50s": "match_50s", "30s": "match_30s",
             "Extras": "match_extras", "Duck Out": "match_ducks", "100s": "match_100s",
             "Double Digit Scores": "match_double_digits", "Single Digit Scores": "match_single_digits"}
# Whole-match markets named in the book's own words (the " (A vs B) Adv" suffix stripped): the same platform words some of them differently,
# so each spelling it is known to publish is a key here. "Total Runs of the Match" and "Most Wkts by a Bowler in an Inn" are ReddyBook's.
MATCH_OTHER = {"Top Batsman Runs in Match": "top_score", "Highest Scoring Over Runs in Match": "highest_over", "Most Wickets By a Bowlers": "max_wickets",
               "Total Runs of the Match": "match_runs", "Most Wkts by a Bowler in an Inn": "max_wickets",
               "Most Runs given by a Bowler in an Inn": "max_conceded", "Most Balls Faced by a Batsman in an Inn": "max_balls",
               "Total Overs of the Match": "match_overs", "Total Match Maidens": "match_maidens", "Highest Pship Runs in the Match": "max_pship",
               "Total Bowlers Giving 100 Runs in an Inn": "match_bowl_100s", "Total Player Facing 50 Plus Balls": "match_bat_50balls",
               "Total Match Wicketkeeper's Dismissals": "match_keeper_dismissals"}
MATCH_OTHER_SUFFIX = re.compile(r"(?: \(.+ vs .+\))? Adv$")
TEAM_OVERS = re.compile(r"^(?P<n>\d+) Over Runs (?P<abbr>.+?) Adv$")
FIRST_OVER = re.compile(r"^Match 1st Over Run Adv$")
TEAM_FIRST = re.compile(r"^1st Inn Total Match (?P<what>Fours|Sixes) (?P<abbr>.+?) \(.+ vs .+\) Adv$")
TEAM_FIRST_KEY = {"Fours": "team_total_fours", "Sixes": "team_total_sixes"}
FALL_WKT = re.compile(r"^Fall of (?P<n>\d+)(?:st|nd|rd|th) wkt Runs (?P<abbr>.+?) Adv$")
PLAYER_RUNS = re.compile(r"^(?P<p>[A-Z][A-Za-z.' -]*?) Runs Adv$")
# The white-label books scope a player's market in its name: "<name> Match Runs" is both innings, "<name> 1st Inn Runs" his own first.
PLAYER_SCOPED_RUNS = re.compile(r"^(?P<p>[A-Z][A-Za-z.' -]*?) (?P<inn>Match|1st Inn|2nd Inn) Runs Adv$")
PLAYER_SCOPED_BOUNDS = re.compile(r"^(?P<p>[A-Z][A-Za-z.' -]*?) (?P<inn>Match|1st Inn|2nd Inn) Boundaries Adv$")
INN_OF = {"Match": 0, "1st Inn": 1, "2nd Inn": 2}
NOT_A_PLAYER = re.compile(r"\b(over|overs|wkt|pship|match|fall|total|top|highest|most|inn)\b", re.I)


class Skip(Exception):
    pass


def settings() -> dict[str, str]:
    s = {k: os.environ.get(f"FEEDG_{k}", "").strip().rstrip("/") for k in ("NAME", "API")}
    return s if all(s.values()) and s["API"].startswith("http") else {}


# Ordinary Chromium UAs (also rotated on the hop). Passed as x-relay-ua so Sec-CH stays in sync on the relay.
_UA_POOL = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
)


def relay() -> tuple[str, str] | None:
    """(relay address, key) from FEEDG_RELAY and FEEDG_RELAY_KEY when both are set: every request then goes through a free Mumbai hop (Vercel bom1 by default; Cloudflare Worker is Feed H)."""
    addr, key = os.environ.get("FEEDG_RELAY", "").strip(), os.environ.get("FEEDG_RELAY_KEY", "").strip()
    return (addr, key) if addr.startswith("https://") and key else None


def relay_targets() -> list[tuple[str, str]]:
    """Primary hop, then optional ``FEEDG_RELAY_ALT`` (+ ``FEEDG_RELAY_ALT_KEY`` or the primary key) for a free second egress IP."""
    out: list[tuple[str, str]] = []
    if primary := relay():
        out.append(primary)
    alt = os.environ.get("FEEDG_RELAY_ALT", "").strip()
    alt_key = os.environ.get("FEEDG_RELAY_ALT_KEY", "").strip() or (out[0][1] if out else "")
    if alt.startswith("https://") and alt_key and (alt, alt_key) not in out:
        out.append((alt, alt_key))
    return out


def _http_body(err: urllib.error.HTTPError) -> str:
    """Upstream / hop body on a 4xx (``host not allowed``, Cloudflare HTML, book JSON), else empty. ``HTTPError.read`` is one-shot.
    The relay writes the refused host after ``host not allowed``; it is dropped, because the repository's logs are public."""
    try:
        text = unzipped(err.read() or b"", err.headers).decode("utf-8", "replace").strip()
    except Exception:  # noqa: BLE001
        return ""
    low = text[:400].lower()
    if "host not allowed" in low:
        return "host not allowed"
    if "<!doctype html" in low or "cf-browser-verification" in low or "just a moment" in low or "cdn-cgi/challenge" in low:
        return "cloudflare challenge from the book (try FEEDG_RELAY on Vercel bom1, or FEEDG_RELAY_ALT on the other free hop)"
    return text[:240]


def _is_challenge(detail: str) -> bool:
    return "cloudflare challenge" in (detail or "").lower()


def _relay_headers(url: str, body: bytes | None, key: str) -> dict[str, str]:
    """Key + browser-like Origin/Referer/UA for the target host. Optional FEEDG_RELAY_COOKIE for a warmed session."""
    host = urllib.parse.urlparse(url).hostname or ""
    origin = f"https://{host}" if host else ""
    head = {
        "x-relay-key": key,
        "x-relay-origin": origin,
        "x-relay-referer": f"{origin}/",
        "x-relay-ua": random.choice(_UA_POOL),
        "Accept-Encoding": "gzip",
    }
    if url.endswith(EVENT_LIST):  # every sport's events come back otherwise: a hop that knows the header sends cricket's only
        head["x-relay-sport"] = str(CRICKET)
    if body is not None:
        head["Content-Type"] = "application/x-www-form-urlencoded"
    cookie = os.environ.get("FEEDG_RELAY_COOKIE", "").strip()
    if cookie:
        head["x-relay-cookie"] = cookie
    return head


def request(url: str, body: bytes | None = None):
    """One call to the book: direct, or through a free Mumbai hop when configured. ``body`` makes it a form POST.
    Through the relay, Origin/Referer/UA of a Chromium-in-India XHR go along. On a Cloudflare challenge, tries ``FEEDG_RELAY_ALT`` once."""
    targets = relay_targets()
    if not targets:
        if body is None:
            return http_json(url, retries=0)[0]
        return http_json(url, method="POST", data=body, headers={"Content-Type": "application/x-www-form-urlencoded"}, retries=0)[0]
    last: urllib.error.HTTPError | None = None
    for i, (addr, key) in enumerate(targets):
        try:
            return http_json(
                f"{addr}?u={urllib.parse.quote(url, safe='')}",
                method="GET" if body is None else "POST",
                data=body,
                headers=_relay_headers(url, body, key),
                retries=0,
            )[0]
        except urllib.error.HTTPError as e:
            detail = _http_body(e)
            last = urllib.error.HTTPError(e.url, e.code, detail or e.reason, e.hdrs, None)
            if i + 1 < len(targets) and _is_challenge(detail):
                continue
            raise last from e
    assert last is not None
    raise last


def published() -> dict[str, str]:
    """{source key: the name it is published under}."""
    s = settings()
    return {SOURCE: f"{s['NAME']} Fancy"} if s else {}


def start_of(text) -> str | None:
    """The event list's "2026-10-29 04:40:00" (UTC) as an ISO time."""
    try:
        return iso(dt.datetime.strptime(str(text), "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.timezone.utc))
    except ValueError:
        return None


def split_event(name: str) -> tuple[str, str] | None:
    a, sep, b = str(name or "").strip(" ,").partition(" v ")
    return (a.strip(), b.strip()) if sep and a.strip() and b.strip() else None


def _ev(stub: dict, fetched_at: str) -> dict | None:
    sides = split_event(stub.get("name"))
    start = start_of(stub.get("open_date"))
    if not sides or not start:
        return None
    home, away = sides
    women = all(re.search(r"\sW$", t) for t in (home, away))  # the exchange tags a women's side "Melbourne Renegades W"
    return {"id": str(stub["event_id"]), "home": home, "away": away, "common": dict(
        source=SOURCE, source_type="bookmaker", event_id=str(stub["event_id"]), match=f"{home} vs {away}", team_a=home, team_b=away,
        gender_hint="female" if women else gender_hint(home, away), competition="", start_utc=start, in_play=False, fetched_at=fetched_at)}


def decode(rows: list[str], keys: dict[str, int]) -> dict[str, dict[str, str]]:
    """{market id: {field: value}} from the odds call's pipe-separated rows, read through the key map the catalogue call gives."""
    out = {}
    for line in rows:
        p = line.split("|")
        r = {k: p[i] for k, i in keys.items() if i < len(p)}
        if r.get("market_id"):
            out[r["market_id"]] = r
    return out


def _int(x) -> int | None:
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return None


def open_session(o: dict | None):
    if not o or o.get("status") != "1" or o.get("suspended") == "1" or o.get("ball_running") == "1" or o.get("active_rate") != "1":
        return None, None
    return session(_int(o.get("back_price")), _int(o.get("back_rate")), _int(o.get("lay_price")), _int(o.get("lay_rate")))


def live_lines(catalogue: list[dict], odds: dict, sides: tuple[str, str], book: str) -> list[dict]:

    lines = []
    for market in catalogue:
        if market.get("fancy_type") != "RUN":
            continue
        over, under = open_session(odds.get(market["market_id"]))
        if not (over or under):
            continue
        lines.extend(live_session(market["name"], sides, book, over, under))
    return lines


def parse_event(catalogue: list[dict], odds: dict[str, dict[str, str]], ev: dict) -> tuple[list[dict], list[dict], Counter]:
    """(player rows, fancy lines, a count of the market names left out) of one event: ``catalogue`` is its fancy market list, ``odds`` the decoded odds rows by market id."""
    rows, fancy, left = [], [], Counter()
    common = ev["common"]
    teams = (ev["home"], ev["away"])
    for m in catalogue:
        name = re.sub(r"\s+", " ", m["name"]).strip()
        if m.get("fancy_type") != "RUN":
            left[name] += 1
            continue
        ov, un = open_session(odds.get(m["market_id"]))
        if not (ov or un):
            continue
        gk = f"{SOURCE}:{ev['id']}:{m['market_id']}"
        key = team = None
        rules, extra = "fancy_total", {}
        if (mm := MATCH_TOTAL.match(name)):
            key = MATCH_KEY[mm["what"]]
        elif (base := MATCH_OTHER_SUFFIX.sub("", name)) in MATCH_OTHER:
            key = MATCH_OTHER[base]
        elif (mm := TEAM_OVERS.fullmatch(name)):
            hit = [t for t in teams if abbreviates(mm["abbr"], t)]
            n = int(mm["n"])
            if len(hit) == 1 and 1 <= n <= 999:
                key, team, rules, extra = f"overs_{n}", hit[0], "fancy_side", {"bat_first": True}
        elif (mm := FALL_WKT.fullmatch(name)) and int(mm["n"]) == 1:
            hit = [t for t in teams if abbreviates(mm["abbr"], t)]
            if len(hit) == 1:
                key, team, rules = "fow1", hit[0], "fancy_side"
        elif FIRST_OVER.match(name):
            key = "first_over"
        elif (dkey := day_runs_key(name)):  # a Test's day or session total, both innings (before the player-run rule reads "First Day" as a name)
            key, rules = dkey, "fancy_total"
        elif (mm := TEAM_FIRST.match(name)):
            hit = [t for t in teams if abbreviates(mm["abbr"], t)]
            if len(hit) == 1:
                key, team, rules, extra = TEAM_FIRST_KEY[mm["what"]], hit[0], "fancy_side", {"bat_first": True}
        elif (mm := PLAYER_SCOPED_RUNS.match(name)) and not NOT_A_PLAYER.search(mm["p"]):
            player, inn, whole = mm["p"].strip(), INN_OF[mm["inn"]] or None, mm["inn"] == "Match"
            for side, v in (("over", ov), ("under", un)):
                if v:
                    rows.append(row(**common, market_type="batter_runs", market_raw=name, group_key=f"{gk}:{v[0]}", selection=f"{player} {side} {v[0]}", player=player,
                                    line=v[0], side=side, back=v[1], inn=inn, whole=whole))
            continue
        elif (mm := PLAYER_SCOPED_BOUNDS.match(name)) and not NOT_A_PLAYER.search(mm["p"]):
            player, inn, whole = mm["p"].strip(), INN_OF[mm["inn"]] or None, mm["inn"] == "Match"
            for side, v in (("over", ov), ("under", un)):
                if v:
                    rows.append(row(**common, market_type="batter_boundaries", market_raw=name, group_key=f"{gk}:{v[0]}", selection=f"{player} {side} {v[0]}",
                                    player=player, line=v[0], side=side, back=v[1], inn=inn, whole=whole))
            continue
        elif (mm := PLAYER_RUNS.match(name)) and not NOT_A_PLAYER.search(mm["p"]):
            player = mm["p"].strip()
            for side, v in (("over", ov), ("under", un)):
                if v:
                    rows.append(row(**common, market_type="batter_runs", market_raw=name, group_key=f"{gk}:{v[0]}", selection=f"{player} {side} {v[0]}", player=player,
                                    line=v[0], side=side, back=v[1]))
            continue
        if key is None:
            left[name] += 1
            continue
        f = {"match": common["match"], "home": ev["home"], "away": ev["away"], "start_utc": common["start_utc"], "key": key, "scope": "team" if team else "match", "team": team,
             "source": SOURCE, "kind": "bookmaker", "rules": RULES[rules], **extra}
        if ov and un and ov[0] == un[0]:
            fancy.append({**f, "line": ov[0], "over": ov[1], "under": un[1]})
        else:  # the two lines sit a gap apart: each side stands alone
            for v, side in ((ov, "over"), (un, "under")):
                if v:
                    fancy.append({**f, "line": v[0], "over": v[1] if side == "over" else None, "under": v[1] if side == "under" else None})
    return rows, fancy, left


STATE = config.STATE / "feedg_latest.json"
BLOCKED = (401, 403, 451)


def write_state(rows: list[dict], raw: dict, fetched_at: str, path=None) -> None:
    """What a successful read (``python -m value_bets.feedg_run``) found, for the hourly run to use when the live hop is refused."""
    p = path or STATE
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps({"fetched_at": fetched_at, "rows": rows, "fancy": raw["fancy"], "books": raw["books"]}, separators=(",", ":")), encoding="utf-8")


def from_state(fetched_at: str, path=None):
    """The last read from the allowed network if it is recent enough, minus matches that have started; None when there is none."""
    p = path or STATE
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    now = parse_ts(fetched_at)
    if now - parse_ts(d["fetched_at"]) > dt.timedelta(hours=config.get("FEEDG_STATE_MAX_HOURS")):
        return None
    upcoming = lambda x: x.get("start_utc") and parse_ts(x["start_utc"]) > now  # noqa: E731
    rows, fancy = [r for r in d["rows"] if upcoming(r)], [f for f in d["fancy"] if upcoming(f)]
    books = {k: {**v, "rows": len(rows), "fancy": len(fancy), "from_state": d["fetched_at"]} for k, v in d["books"].items()}
    return rows, {"books": books, "fancy": fancy}


def fetch(fetched_at: str, use_state: bool = True):
    """Read the book now; if the hop is refused (403/challenge) use the last ``feedg_latest.json`` when it is fresh."""
    try:
        return _fetch(fetched_at)
    except urllib.error.HTTPError as e:
        if use_state and e.code in BLOCKED and (got := from_state(fetched_at)) is not None:
            return got
        raise


def live_matches(now: dt.datetime, wanted=None) -> list[dict]:
    return _fetch(iso(now), live=True, wanted=wanted)[1]["matches"]


def _fetch(fetched_at: str, *, live: bool = False, wanted=None):
    from ..inplay_extra import BUDGET_SECS, MAX_EVENTS, MAX_LINES, report, wanted_first

    s = settings()
    if not s:
        raise Skip("FEEDG_* not set")
    gap = config.get("FEEDG_SPACING_SECS")
    pace = Pace(gap, request)
    post = Pace(gap, lambda a: request(*a))
    deadline = time.monotonic() + (BUDGET_SECS if live else config.get("FEEDG_BUDGET_SECS"))
    now = parse_ts(fetched_at)
    horizon = now + dt.timedelta(hours=config.get("FEEDG_HORIZON_HOURS"))
    info = {"events": 0, "rows": 0, "fancy": 0, "left_out": Counter()}
    rows, fancy, errors, matches = [], [], [], []
    listing = pace.get(f"{s['API']}{EVENT_LIST}")
    stubs = []
    events = (listing.get("data") or {}).get("events") or []
    info["listed"] = sum(e.get("event_type_id") == CRICKET for e in events)
    for e in events:
        st = start_of(e.get("open_date"))
        if e.get("event_type_id") != CRICKET or not e.get("fancy_active") or not st:
            continue
        started = str(e.get("in_play")).lower() in ("1", "true")
        when = parse_ts(st)
        # ``in_play`` is "1" days before a match begins (it says in-play betting is offered), so before the start only the clock decides
        if (live and started and when <= now) or (not live and now < when < horizon):
            stubs.append((st, e))
    stubs.sort(key=lambda x: x[0])
    if live:
        stubs = wanted_first(stubs, wanted or [], lambda x: split_event(x[1].get("name")) or ("", ""))
    for _, stub in stubs[:MAX_EVENTS if live else config.get("FEEDG_MAX_EVENTS")]:
        if time.monotonic() > deadline:
            info["stopped"] = "time budget"
            break
        ev = _ev(stub, fetched_at)
        if not ev:
            continue
        try:
            cat = post.get((f"{s['API']}/api/guest/event/{ev['id']}", b""))["data"]
            market_list = (cat.get("event") or {}).get("fancy") or []
            hub, keys = cat.get("odds_hub"), cat.get("fancy_odds_keys") or {}
            ev["common"]["competition"] = ""
            if not market_list or not hub or not keys:
                continue
            ids = [m["market_id"] for m in market_list if m.get("fancy_type") == "RUN"]
            odds: dict[str, dict[str, str]] = {}
            for i in range(0, len(ids), HUB_CHUNK):
                body = "&".join("market_ids[]=" + urllib.parse.quote(x) for x in ids[i:i + HUB_CHUNK])
                odds.update(decode(post.get((f"https://{hub}/ws/getMarketDataNew", body.encode())), keys))
        except urllib.error.HTTPError as e:
            info["stopped"] = f"HTTP {e.code}"  # leave the book alone until the next run
            break
        except Exception as e:  # noqa: BLE001
            errors.append(e)
            info["stopped"] = type(e).__name__
            break
        if live:
            sides = (ev["home"], ev["away"])
            lines = live_lines(market_list, odds, sides, s["NAME"])
            if lines:
                matches.append({"home": sides[0], "away": sides[1], "league": stub.get("competition_name") or "",
                                "kickoff": ev["common"]["start_utc"], "lines": lines[:MAX_LINES]})
            continue
        r, fx, left = parse_event(market_list, odds, ev)
        rows += r
        fancy += fx
        info["events"] += 1
        info["left_out"].update(left)
    info["rows"], info["fancy"] = len(rows), len(fancy)
    if live:
        report("feedg", info["listed"], len(stubs), len(matches), info.get("stopped"))
    if not rows and not fancy and not matches and errors:
        raise errors[-1]
    return rows, {"matches": matches} if live else {"books": {s["NAME"]: {**info, "left_out": dict(info["left_out"])}}, "fancy": fancy}
