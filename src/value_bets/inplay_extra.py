"""In-play lines from the books that list a match once it has started, in the shape the in-play snapshot keeps.

Read once a minute by `scripts/inplay_extra.py`; nothing here is filed in the pre-match book or the archive. Each match is `{home, away, league, kickoff, lines}`, and each line carries `book`, the
name that book is published under (from the environment, never code):
  {"kind": "team_runs", "team", "inn", "line", "over", "under"}   a side's innings total
  {"kind": "player_runs", "player", "line", "over", "under", "inn"?}  a batter's runs (``inn`` 1/2 when the label names it)
  {"kind": "ou", "market", "line", "over", "under", "inn"?}         other O/U — player fours/sixes/wickets/points as ``"{player} · Fours"`` etc., plus sessions
  {"kind": "pick", "market", "outcomes": [{"label", "price"}]}      everything else with prices (next batter out, odd / even, method of dismissal ...)
When trimming to ``MAX_LINES``, player props and side totals are kept before other ou and picks. Match winner style markets are left out. A price is decimal, back only. A source that fails costs only itself.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import os
import re
import sys
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

from cricket_site import sides

from . import config
from .adapters import feede, feedf, feedg, feedi, feedk, feedl
from .adapters.base import Pace
from .util import http_json, iso, now_utc, parse_ts

MAX_EVENTS = 14     # started matches read per book, the ones live on our fixture list first
MAX_LINES = 120     # lines kept per match
BUDGET_SECS = 40.0  # one source's read stops after this long so the minute's run still ends in time
SKIP_MARKET = re.compile(r"^(match odds|match winner|draw no bet|double chance|team to lead|2-way match|to win the match|match betting)", re.I)
OVER_UNDER = re.compile(r"^(?P<side>over|under)\s*(?P<line>\d+(?:\.\d+)?)?$", re.I)
K_SIDE = re.compile(r"\b(Home|Away) Team\b")
K_RUNS = re.compile(r"^Total Runs - (?P<team>[^,]+?)(?:, Innings (?P<inn>\d))?(?:,? (?P<what>Over \d+(?:, Delivery \d+)?|Overs 1-\d+|at Fall of Wicket \d+))?$")
E_TEAM_TOTAL = re.compile(r"^(?P<team>.+?) Over/Under (?P<line>\d+(?:\.\d+)?) Runs(?: (?P<inn>1st|2nd|3rd|4th) innings)?$")
E_PLAYER = re.compile(r"^(?P<p>.+?) - Over/Under (?P<line>\d+(?:\.\d+)?) Runs(?: (?P<inn>1st|2nd) innings)?$")
E_LINE = re.compile(r"\s*\bOver/Under (?P<line>\d+(?:\.\d+)?)\b")
INNINGS = {"1st": 1, "2nd": 2, "3rd": 3, "4th": 4}


LEVEL = re.compile(r"\s+(?:u-?\d{2}|a|xi|ii|women|w)$", re.I)


def _core(name: str) -> str:
    """A side's name for comparing: lower case, letters and digits only, a level the books leave off ("U19", "A", "XI", "Women") dropped."""
    return re.sub(r"[^a-z0-9]+", "", LEVEL.sub("", (name or "").strip()).lower())


def live_schedule(path: str) -> list[dict]:
    try:
        with open(path, newline="", encoding="utf-8") as f:
            return [r for r in csv.DictReader(f) if
                    (r.get("status") or "").strip().lower() in ("live", "started", "innings break", "stumps")
                    and r.get("team_a") and r.get("team_b")]
    except OSError:
        return []


def live_fixtures(path: str, now: dt.datetime | None = None) -> list[tuple[str, str]]:
    """Prioritize an event already listed on the site's live schedule."""
    return [(r["team_a"], r["team_b"]) for r in live_schedule(path)]


def schedule_row(schedule: list[dict], now: dt.datetime, home: str, away: str, kickoff: dt.datetime) -> dict | None:
    """The one fresh, explicitly live fixture of our schedule that a book's started ``home`` v ``away`` at ``kickoff`` is, or None (none, or more than one). Sides are compared by the
    key of ``cricket_site.sides`` (aliases, the women's marker); an age or A-team tag must be on both, and the gender must agree."""
    pair = frozenset((sides.side_key(home), sides.side_key(away)))
    if len(pair) != 2 or kickoff > now:
        return None
    gender = sides.match_gender(home, away)
    hits = []
    for fixture in schedule:
        if fixture["status"].strip().lower() not in ("live", "innings break", "stumps"):
            continue
        theirs = frozenset((sides.side_key(fixture["team_a"]), sides.side_key(fixture["team_b"])))
        hint = (fixture.get("gender") or "").strip().lower()
        if pair != theirs or sides.match_gender(fixture["team_a"], fixture["team_b"], fixture.get("series"), hint) != gender:
            continue
        start = parse_ts(fixture.get("start_utc"))
        multi = fixture.get("format") in ("FC", "Test")
        window = dt.timedelta(days=6 if multi else 1)
        if not start or not dt.timedelta(0) <= now - start <= window:
            continue
        apart = kickoff - start
        if multi and apart > dt.timedelta(0):  # a book lists a first-class match afresh each day, at that day's start: compare the time of day
            apart -= dt.timedelta(days=round(apart / dt.timedelta(days=1)))
        if abs(apart) <= dt.timedelta(minutes=90):
            hits.append(fixture)
    return hits[0] if len(hits) == 1 else None


def fixture_kickoff(fixture: dict | None, listed: str) -> str:
    """The start a live match's lines are filed under: our fixture's own when it is a multi-day match (the book's is only today's), else the book's."""
    if fixture and fixture.get("format") in ("FC", "Test") and (start := parse_ts(fixture.get("start_utc"))):
        return iso(start)
    return listed


def verified_live(schedule: list[dict], now: dt.datetime, home: str, away: str, kickoff: dt.datetime) -> bool:
    """Match a book without an in-play flag to one fresh, explicitly live score fixture."""
    return schedule_row(schedule, now, home, away, kickoff) is not None


def report(key: str, listed: int, live: int, matches: int, stopped: str | None = None) -> None:
    """One stderr line for a reader: cricket events its listing held, how many it took as started, how many gave lines, and why it ended early. Without it a refused, an empty and an
    unmatched listing all count 0. No host or address: `stopped` is a status code or an error's type name."""
    print(f"inplay {key} listed={listed} live={live} matches={matches}" + (f" stopped={stopped}" if stopped else ""), file=sys.stderr)


def wanted_first(items: list, wanted: list[tuple[str, str]], sides) -> list:
    """`items` with the ones whose two sides (from `sides(item)`) are a wanted pair first; the order inside each group is kept."""
    keys = {frozenset((_core(a), _core(b))) for a, b in wanted}
    return sorted(items, key=lambda it: 0 if frozenset(_core(x) for x in sides(it)) in keys else 1)


def _round(x: float | None) -> float | None:
    return None if x is None else round(x, 3)


def _ou(kind: str, line: float, sides: dict[str, float], book: str, **extra) -> dict:
    return {"kind": kind, **extra, "line": line, "over": _round(sides.get("over")), "under": _round(sides.get("under")), "book": book}


def _pick(market: str, outcomes: list[tuple[str, float]], book: str) -> dict | None:
    outs = [{"label": lab, "price": _round(p)} for lab, p in outcomes[:12] if lab and p]
    return {"kind": "pick", "market": market, "outcomes": outs, "book": book} if outs else None


def _line_priority(line: dict) -> int:
    """Keep player props and side totals when trimming to MAX_LINES; ladders and picks fill the rest."""
    k = line.get("kind")
    if k == "player_runs":
        return 0
    if k == "ou" and " · " in (line.get("market") or ""):
        return 1
    if k == "team_runs":
        return 2
    if k == "ou":
        return 3
    return 4


# ----------------------------------------------------------------------------------------------------------------------------------- Feed K
def _k_session(m: re.Match) -> str:
    """A session in the words the engine and the grader read: one over, one ball, the first N overs or the runs at a wicket."""
    what, inn = m["what"], f" {'1st' if m['inn'] == '1' else '2nd'} Innings" if m["inn"] else ""
    nums = re.findall(r"\d+", what)
    if what.startswith("Overs"):
        name = f"First {nums[1]} Overs Runs"
    elif what.startswith("at Fall"):
        name = f"Runs at Fall of Wicket {nums[0]}"
    else:
        name = f"Over {nums[0]} Delivery {nums[1]} Runs" if len(nums) == 2 else f"Runs in Over {nums[0]}"
    return f"{m['team']} {name}{inn}"


def k_lines(ev: dict, offers: list[dict], book: str) -> list[dict]:
    """The in-play lines of one started Feed K event from its bet offers.

    Player Total Runs / Fours / Sixes / Wickets / Performance become structured props (with ``inn`` when the label
    names 1st/2nd innings). Side totals and sessions keep their earlier shapes. Props and team totals are kept first
    when the match has more than ``MAX_LINES`` offers.
    """
    home, away = ev.get("homeName") or "", ev.get("awayName") or ""
    out: list[dict] = []
    for offer in offers:
        label = feedk._label(offer)
        if not label or SKIP_MARKET.match(label):
            continue
        outs = [(o, feedk._price(o)) for o in offer.get("outcomes") or []]
        outs = [(o, p) for o, p in outs if p is not None]
        if not outs:
            continue
        sides: dict[str, float] = {}
        line = None
        for o, p in outs:
            m = OVER_UNDER.match((o.get("englishLabel") or o.get("label") or "").strip())
            if not m:
                sides = {}
                break
            ln = float(m["line"]) if m["line"] else (float(o["line"]) / 1000.0 if o.get("line") not in (None, "") else None)
            if ln is None or (line is not None and ln != line):
                sides = {}
                break
            line = ln
            sides[m["side"].lower()] = p
        if sides and line is not None:
            # a label names the side as "Home Team" / "Away Team" or by its own name
            renamed = K_SIDE.sub(lambda m: home if m.group(1) == "Home" else away, label)
            runs = K_RUNS.match(renamed)
            player = feedk.flip_name(next((o.get("participant") for o, _ in outs if o.get("participant")), None))
            got = feedk.live_player_stat(label)
            if got and (player or got[1]):
                stat, from_label, inn = got
                who = player or from_label
                # team "Total Runs - Home Team…" has no participant and is not a player prop
                if who and not (runs and not player and runs["team"] in (home, away)):
                    extra = {"inn": inn} if inn in (1, 2) else {}
                    if stat == "runs":
                        out.append(_ou("player_runs", line, sides, book, player=who, **extra))
                    else:
                        out.append(_ou("ou", line, sides, book, market=f"{who} · {feedk.STAT_LABEL[stat]}", **extra))
                    continue
            if runs and not player and runs["team"] in (home, away):
                if runs["what"]:
                    out.append(_ou("ou", line, sides, book, market=_k_session(runs)))
                else:  # no innings named: a limited-overs side total (a Test's carries ", Innings N")
                    out.append(_ou("team_runs", line, sides, book, team=runs["team"], inn=int(runs["inn"] or 1)))
            else:
                out.append(_ou("ou", line, sides, book, market=f"{renamed} - {player}" if player else renamed))
            continue
        name = K_SIDE.sub(lambda m: home if m.group(1) == "Home" else away, label)
        pick = _pick(name, [((o.get("participant") or o.get("englishLabel") or o.get("label") or "").strip(), p) for o, p in outs], book)
        if pick:
            out.append(pick)
    out.sort(key=_line_priority)
    return out[:MAX_LINES]


def k_matches(now: dt.datetime, wanted: list[tuple[str, str]] | None = None) -> list[dict]:
    from cricket_data.hosts import host

    base = host("FEEDK_URL")
    accounts = feedk.books()
    pace = Pace(config.get("FEEDK_SPACING_SECS"), lambda u: http_json(u, retries=0)[0])
    deadline = time.monotonic() + BUDGET_SECS
    out = []
    listed = live = 0
    for aid, name in accounts.items():
        try:
            listing = pace.get(f"{base}/{aid}/listView/cricket.json?{feedk.QS}&useCombined=true&ncid={int(time.time() * 1000)}")
        except Exception as e:  # one book failing never costs the others
            print(f"inplay K {type(e).__name__}", file=sys.stderr)
            continue
        started = [e["event"] for e in listing.get("events") or [] if (e.get("event") or {}).get("state") == "STARTED"]
        listed += len(listing.get("events") or [])
        live += len(started)
        started = wanted_first(started, wanted or [], lambda ev: (ev.get("homeName"), ev.get("awayName")))
        for ev in started[:MAX_EVENTS]:
            if time.monotonic() > deadline:
                break
            try:
                j = pace.get(f"{base}/{aid}/betoffer/event/{ev['id']}.json?{feedk.QS}&includeParticipants=true&ncid={int(time.time() * 1000)}")
            except Exception as e:
                print(f"inplay K {type(e).__name__}", file=sys.stderr)
                break
            full = j.get("events", [ev])[0] if j.get("events") else ev
            lines = k_lines(full, j.get("betOffers") or [], name)
            if lines and full.get("homeName") and full.get("awayName"):
                comp = " / ".join(p.get("englishName") or p.get("name") or "" for p in (full.get("path") or [])[1:])
                out.append({"home": full["homeName"], "away": full["awayName"], "league": comp, "kickoff": iso(parse_ts(full["start"])) if full.get("start") else None, "lines": lines})
    report("feedk", listed, live, len(out))
    return out


# ----------------------------------------------------------------------------------------------------------------------------------- Feed E
def e_lines(ev: dict, book: str) -> list[dict]:
    """The in-play lines of one started Feed E event with its markets."""
    out: list[dict] = []
    for m in (c["market"] for c in ev.get("children") or [] if "market" in c):
        name = (m.get("name") or "").strip()
        if m.get("marketStatusCode") != "A" or not name or SKIP_MARKET.match(name):
            continue
        outs = [(o, feede._price(o)) for o in feede._outcomes(m)]
        outs = [(o, p) for o, p in outs if p is not None]
        if not outs:
            continue
        px = {s: p for o, p in outs if (s := {"over": "over", "under": "under"}.get(re.split(r"[\s(-]+", (o.get("name") or "").strip().lower())[0]))}
        tpl = m.get("templateMarketName") or ""
        if px and E_LINE.search(name):
            pm, tm = E_PLAYER.match(name), E_TEAM_TOTAL.match(name)
            if pm and feede.is_batter(pm["p"], tpl, feede.split_name(ev.get("name") or "")):
                out.append(_ou("player_runs", float(pm["line"]), px, book, player=pm["p"]))
            elif tm and tpl.endswith("Team Innings Runs") and not feede.STRETCH.search(tm["team"]):
                out.append(_ou("team_runs", float(tm["line"]), px, book, team=tm["team"].removesuffix(" -"), inn=INNINGS.get(tm["inn"] or "", 1)))
            else:
                ln = float(E_LINE.search(name)["line"])
                out.append(_ou("ou", ln, px, book, market=E_LINE.sub("", name).strip()))
            continue
        pick = _pick(name, [((o.get("name") or "").strip(), p) for o, p in outs], book)
        if pick:
            out.append(pick)
    return out[:MAX_LINES]


def e_matches(now: dt.datetime, wanted: list[tuple[str, str]] | None = None) -> list[dict]:
    configured = feede.books()
    pace = Pace(config.get("FEEDE_SPACING_SECS"), lambda u: http_json(u, retries=0)[0])
    deadline = time.monotonic() + BUDGET_SECS
    out = []
    for bid, (name, root) in configured.items():
        flt = ["event.categoryCode:equals:CRICKET", "event.eventSortCode:equals:MTCH", "event.isStarted:isTrue", "event.siteChannels:contains:M"]
        try:
            listing = pace.get(f"{root}/Event?" + "&".join("simpleFilter=" + urllib.parse.quote(f, safe=":") for f in flt) + f"&{feede.QS}")
        except Exception as e:
            print(f"inplay E {type(e).__name__}", file=sys.stderr)
            continue
        evs = [c["event"] for c in (listing.get("SSResponse") or {}).get("children") or [] if "event" in c and c["event"].get("eventStatusCode") == "A" and " v " in (c["event"].get("name") or "")]
        evs = wanted_first(evs, wanted or [], lambda ev: feede.split_name(ev.get("name") or ""))
        for stub in evs[:MAX_EVENTS]:
            if time.monotonic() > deadline:
                break
            try:
                j = pace.get(f"{root}/EventToOutcomeForEvent/{stub['id']}?{feede.QS}")
            except Exception as e:
                print(f"inplay E {type(e).__name__}", file=sys.stderr)
                break
            full = next((c["event"] for c in (j.get("SSResponse") or {}).get("children") or [] if "event" in c), None)
            if not full:
                continue
            home, away = feede.split_name(full.get("name") or "")
            lines = e_lines(full, name)
            if home and away and lines:
                out.append({"home": home, "away": away, "league": full.get("typeName") or "", "kickoff": iso(parse_ts(full["startTime"])) if full.get("startTime") else None, "lines": lines})
    return out


def i_matches(now: dt.datetime, wanted: list[tuple[str, str]] | None = None) -> list[dict]:
    """Started matches Feed I lists (direct curl_cffi; skipped when FEEDI_* unset)."""
    return feedi.live_matches(now, wanted)


def _readers(schedule) -> tuple:
    return (("feedk", k_matches), ("feede", e_matches), ("feedi", i_matches),
            ("feedf", lambda t, _wanted: feedf.live_matches(t, schedule or [])),
            ("feedg", feedg.live_matches),
            ("feedl", lambda t, wanted: feedl.live_matches(t, wanted, schedule or [])))


def _read_source(key, fn, now: dt.datetime, wanted) -> list[dict]:
    try:
        return fn(now, wanted)
    except Exception as e:  # not configured, or down: this source gives nothing, the others carry on
        code = getattr(e, "code", None)  # an HTTP refusal's status tells a block from a broken reader
        print(f"inplay {key} skipped: {type(e).__name__}" + (f" {code}" if isinstance(code, int) else ""), file=sys.stderr)
        return []


def all_matches(now: dt.datetime, wanted: list[tuple[str, str]] | None = None, *, schedule=None) -> tuple[list[dict], dict[str, int]]:
    """Every started match these books list, and how many each source gave (a source that is not configured or fails gives 0)."""
    readers = _readers(schedule)
    with ThreadPoolExecutor(max_workers=len(readers)) as pool:
        results = list(pool.map(lambda item: (item[0], _read_source(*item, now, wanted)), readers))
    return [match for _, got in results for match in got], {key: len(got) for key, got in results}


def write_matches(path: str, matches: list[dict]) -> None:
    """The snapshot file, replaced whole: its reader never sees half of one."""
    with open(f"{path}.tmp", "w", encoding="utf-8") as f:
        json.dump({"matches": matches}, f)
    os.replace(f"{path}.tmp", path)


def watch(out: str, seconds: float, wanted: list[tuple[str, str]] | None = None, *, schedule=None, every: float = 15.0, max_age: float = 90.0, readers=None, slow: dict | None = None) -> None:
    """Read every source again each ``every`` seconds, each on its own clock so a slow one never holds the others back, and keep ``out`` at the latest of each for ``seconds``.
    Nothing is written until every source has answered once (a missing one would look like its lines were taken down). A result older than ``max_age`` is left out: a stuck
    source's prices must not keep showing as offered. A source named in ``slow`` (by default Feed G) is read only that often, and its answer is kept that much longer."""
    readers = readers or _readers(schedule)
    slow = {"feedg": config.get("FEEDG_LIVE_SECS")} if slow is None else slow
    gaps = {key: max(every, slow.get(key, every)) for key, _ in readers}
    latest: dict[str, tuple[float, list[dict]]] = {}
    deadline = time.monotonic() + seconds

    def loop(key, fn):
        while True:
            began = time.monotonic()
            got = _read_source(key, fn, now_utc(), wanted)
            latest[key] = (time.monotonic(), got)
            wait = max(0.0, began + gaps[key] - time.monotonic())
            if time.monotonic() + wait >= deadline:
                return
            time.sleep(wait)

    for key, fn in readers:
        threading.Thread(target=loop, args=(key, fn), daemon=True).start()
    step = min(2.0, every / 3)
    while time.monotonic() < deadline:
        time.sleep(step)
        if len(latest) == len(readers):
            now = time.monotonic()
            write_matches(out, [m for key, _ in readers for at, got in [latest[key]] if now - at <= max_age + gaps[key] - every for m in got])
