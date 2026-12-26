"""Full scorecard -> per-player rows in the same columns as the Base player table.

Source A renders ``<match>/match-scorecard`` on the server and embeds the scorecard as page data
(``getSC4``), so the whole card (both innings) is available without clicking through tabs.

Row layout, verified against Base records (stumpings, catches, run-outs):

* batting row  ``id.runs.balls.fours.sixes.fowScore.fowBalls.code.<bowler>.<fielder>`` (a batter who
  did not bat is just ``id``; a not-out batter stops after the sixes). Indices 5/6 are the innings
  score and legal balls when that batter fell — the live card already reads them (`cardBatter`);
  the source sometimes crosses the two (`fix_fall`, same rule as `live.js` `fixFall`). They are
  not mapped into Base ``bat.k``: Crex 4 is run out, KINDS 4 is lbw. Totals-only provisional keeps
  ``k=-1`` ("not recorded") and stores innings ``fow`` / ``fowb`` from these fields when present;
* bowling row  ``id.runs_conceded.balls_bowled.maidens.wickets``;
* dismissal ``code``: 1 bowled, 2 caught, 3 caught and bowled, 4 run out, 5 lbw, 8 stumped
  (other codes, e.g. retired or hit wicket, give nobody a fielding credit).

Source A's keys are retained separately; ``player_id`` is assigned by the registry.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from .hosts import state_at
from .models import PlayerPerf

SC4 = "/v3/getSC4"  # matched against the end of the state keys
_STATE = re.compile(r'<script id="[^"]*state[^"]*"[^>]*>(.*?)</script>', re.S)
_MM = re.compile(r"&q;mm&q;:&q;([A-Za-z0-9]+)\^")
_YEAR_TAIL = re.compile(r"\s*(?:19|20)\d{2}(?:[-/]\d{2,4})?\s*$")

BOWLED, CAUGHT, CAUGHT_BOWLED, RUN_OUT, LBW, STUMPED = 1, 2, 3, 4, 5, 8
KIND_OF_CODE = {BOWLED: "bowled", CAUGHT: "caught", CAUGHT_BOWLED: "caught and bowled", RUN_OUT: "run out", LBW: "lbw", STUMPED: "stumped"}


def dismissal_text(kind: str, bowler: str = "", fielders: tuple[str, ...] | list[str] = ()) -> str:
    """One dismissal in scorecard words, the same as the live card writes (``howOut`` in ``live.js``)."""
    f = "/".join(x for x in fielders if x)
    if kind == "run out":
        return f"run out ({f})" if f else kind
    if kind in ("caught", "stumped"):
        mark = "c" if kind == "caught" else "st"
        return " ".join(x for x in (mark, f, "b", bowler) if x) if bowler else kind
    lead = {"bowled": "b", "lbw": "lbw b", "caught and bowled": "c & b", "hit wicket": "hit wicket b"}.get(kind)
    return f"{lead} {bowler}" if lead and bowler else kind or "out"


def unescape_state(s: str) -> str:
    """Source A escapes its embedded JSON (``&q;`` for a quote, ...)."""
    return s.replace("&q;", '"').replace("&a;", "&").replace("&s;", "'").replace("&l;", "<").replace("&g;", ">")


@dataclass
class Batter:
    pid: str
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0
    fow_runs: int | None = None  # innings score at this batter's fall (Crex index 5); None if the row has no FOW
    fow_balls: int | None = None  # legal balls bowled at this fall (Crex index 6); may be crossed with fow_runs
    code: int = 0  # dismissal code, 0 = not out / did not bat
    bowler: str = ""
    fielders: list[str] = field(default_factory=list)
    batted: bool = False  # a row with figures; a bare id is a batter who did not bat


@dataclass
class Bowler:
    pid: str
    runs: int = 0
    balls: int = 0
    wickets: int = 0
    maidens: int = 0


@dataclass
class Innings:
    batting_team: str  # team id
    batters: list[Batter]
    bowlers: list[Bowler]
    # the innings' own summary ("171/10(115": runs / wickets / balls): extras, penalty runs and run-outs are in it, the player rows alone miss them
    runs: int | None = None
    wickets: int | None = None
    balls: int | None = None
    raw: dict = field(default_factory=dict)  # the page's own rows: b batting, a bowling, e extras, p partnerships


@dataclass
class Scorecard:
    teams: dict[str, str]  # team id -> name
    names: dict[str, str]  # player id -> name
    innings: list[Innings]
    series_name: str = ""


def _i(x: str) -> int:
    return int(x) if x.isdigit() else 0


def _batter(row: str) -> Batter:
    f = row.split("/")[0].split(".")
    b = Batter(pid=f[0])
    if len(f) >= 5:
        b.batted = True
        b.runs, b.balls, b.fours, b.sixes = _i(f[1]), _i(f[2]), _i(f[3]), _i(f[4])
    if len(f) >= 7:  # dismissed rows carry fowScore.fowBalls before the code; not-out rows stop after sixes
        b.fow_runs, b.fow_balls = _i(f[5]), _i(f[6])
    if len(f) >= 8:
        b.code = _i(f[7])
        rest = [x for x in f[8:] if x]
        if b.code == RUN_OUT:
            b.fielders = rest
        elif b.code in (CAUGHT, STUMPED):
            b.bowler = rest[0] if rest else ""
            b.fielders = rest[1:2]
        else:
            b.bowler = rest[0] if rest else ""
    return b


def card_rows(inn: Innings, names: dict[str, str]) -> dict:
    """The innings' scorecard rows as the page gave them, with the names its keys stand for: enough to draw the full card
    later (``cricket_site.sheet.from_rows``) without reading the page again. {} when the innings lists nobody."""
    raw = inn.raw
    if not raw.get("b"):
        return {}
    keys = {x for row in [*raw["b"], *raw.get("a", [])] for x in str(row).split("/")[0].split(".")}
    return {"bat": raw["b"], "bowl": raw.get("a", []), "extras": raw.get("e", ""), "partnerships": raw.get("p", []),
            "names": {k: names[k] for k in sorted(keys) if k in names}}


def fix_fall(w: dict, total_runs: int | None, total_balls: int | None) -> dict:
    """Put a crossed FOW (runs/balls swapped) back. Same rule as ``live.js`` ``fixFall``."""
    runs, balls = w.get("runs"), w.get("balls")
    if (runs is not None and balls is not None and total_runs is not None and total_balls is not None
            and (runs > total_runs or balls > total_balls) and balls <= total_runs and runs <= total_balls):
        w["runs"], w["balls"] = balls, runs
    return w


def innings_falls(inn: Innings) -> tuple[list[int], list[int]]:
    """Innings score and legal balls at each recorded wicket, sorted, after ``fix_fall``.

    ``fowb`` is emptied when any ball is missing or goes backwards (same as the live card dropping
    an out-of-order over): the lists stay parallel ints, never a null in the tape.
    """
    falls: list[dict] = []
    for b in inn.batters:
        if not b.code or b.fow_runs is None:
            continue
        w = {"runs": b.fow_runs, "balls": b.fow_balls}
        fix_fall(w, inn.runs, inn.balls)
        falls.append(w)
    falls.sort(key=lambda w: ((w["runs"] if w["runs"] is not None else 0), (w["balls"] if w["balls"] is not None else 0)))
    kept: list[int] = []
    for i, w in enumerate(falls):
        b = w.get("balls")
        if b is None:
            continue
        bad = False
        while kept and falls[kept[-1]].get("balls") is not None and falls[kept[-1]]["balls"] > b:
            falls[kept.pop()]["balls"] = None
            bad = True
        if bad:
            w["balls"] = None
        else:
            kept.append(i)
    fow = [w["runs"] for w in falls if w["runs"] is not None]
    fowb = [w["balls"] for w in falls]
    if any(b is None for b in fowb) or len(fowb) != len(fow):
        return fow, []
    return fow, fowb


def _bowler(row: str) -> Bowler:
    f = row.split("/")[0].split(".")
    return Bowler(pid=f[0], runs=_i(f[1]) if len(f) > 1 else 0, balls=_i(f[2]) if len(f) > 2 else 0,
                  wickets=_i(f[4]) if len(f) > 4 else 0, maidens=_i(f[3]) if len(f) > 3 else 0)


_SUMMARY = re.compile(r"^\s*(\d+)/(\d+)\((\d+)")


def _summary(text: str) -> tuple[int | None, int | None, int | None]:
    m = _SUMMARY.match(text or "")
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else (None, None, None)


def parse_state(html: str) -> dict | None:
    m = _STATE.search(html or "")
    if not m:
        return None
    try:
        return json.loads(unescape_state(m.group(1)))
    except ValueError:
        return None


def _maps(state: dict) -> tuple[dict[str, str], dict[str, str], str]:
    names: dict[str, str] = {}
    teams: dict[str, str] = {}
    series = ""
    for v in state.values():
        if not isinstance(v, dict):
            continue
        for p in v.get("p", []) if isinstance(v.get("p"), list) else []:
            if isinstance(p, dict) and "f_key" in p and "n" in p:
                names[p["f_key"]] = p["n"]
        for t in v.get("t", []) if isinstance(v.get("t"), list) else []:
            if isinstance(t, dict) and "f_key" in t and "n" in t:
                teams[t["f_key"]] = t["n"]
        for s in v.get("s", []) if isinstance(v.get("s"), list) else []:
            if isinstance(s, dict) and s.get("n") and not series:
                series = s["n"]
    return names, teams, series


def parse_scorecard(html: str) -> Scorecard | None:
    state = parse_state(html)
    rows = state_at(state, SC4)
    if not isinstance(rows, list) or not rows:
        return None
    names, teams, series = _maps(state)
    innings = []
    for i in rows:
        runs, wickets, balls = _summary(i.get("d", ""))
        innings.append(Innings(batting_team=i.get("c", ""), batters=[_batter(r) for r in i.get("b", [])],
                               bowlers=[_bowler(r) for r in i.get("a", [])], runs=runs, wickets=wickets, balls=balls,
                               raw={k: i[k] for k in ("b", "a", "e", "p") if i.get(k)}))
    return Scorecard(teams=teams, names=names, innings=innings, series_name=series)


def player_of_match(html: str, names: dict[str, str]) -> str:
    """Name of the player of the match from the summary page's embedded data ('' if absent)."""
    m = _MM.search(html or "")
    return names.get(m.group(1), "") if m else ""


def event_name(series_name: str) -> str:
    """'West Indies tour of India 2026' -> 'West Indies tour of India' (Base omits the year)."""
    return _YEAR_TAIL.sub("", series_name or "").strip()


def player_rows(sc: Scorecard, match_id: str, date: str) -> list[PlayerPerf]:
    """One row per player of the match (everyone who batted, did not bat, or bowled)."""
    team_ids = list(dict.fromkeys(i.batting_team for i in sc.innings if i.batting_team))
    other = {t: next((o for o in team_ids if o != t), "") for t in team_ids}
    rows: dict[str, PlayerPerf] = {}
    team_of: dict[str, str] = {}

    def row(pid: str, team_id: str) -> PlayerPerf:
        if pid not in rows:
            t = sc.teams.get(team_id, "")
            opp = sc.teams.get(other.get(team_id, ""), "")
            rows[pid] = PlayerPerf(match_id=match_id, date=date, player=sc.names.get(pid, pid), team=t, opponent=opp,
                                   source_player_id=pid)
            team_of[pid] = team_id
        return rows[pid]

    for inn in sc.innings:
        bat_team, bowl_team = inn.batting_team, other.get(inn.batting_team, "")
        for b in inn.batters:
            r = row(b.pid, bat_team)  # a player bats in two innings of a multi-day match: add them up
            r.runs += b.runs
            r.balls += b.balls
            r.fours += b.fours
            r.sixes += b.sixes
        for bw in inn.bowlers:
            r = row(bw.pid, bowl_team)
            r.balls_bowled += bw.balls
            r.runs_conceded += bw.runs
            r.wickets += bw.wickets
    for inn in sc.innings:  # fielding credits (a substitute fielder gets a row of their own)
        bowl_team = other.get(inn.batting_team, "")

        def fielder(pid: str) -> PlayerPerf | None:
            if pid in rows:
                return rows[pid]
            if pid not in sc.names:
                return None  # unknown substitute: no name to record
            rows[pid] = PlayerPerf(match_id=match_id, date=date, player=sc.names[pid],
                                   source_player_id=pid)  # substitute: no team, as in Base
            return rows[pid]

        for b in inn.batters:
            if b.code == CAUGHT and b.fielders and (f := fielder(b.fielders[0])):
                f.catches += 1
            elif b.code == CAUGHT_BOWLED and (f := fielder(b.bowler)):
                f.catches += 1
            elif b.code == STUMPED and b.fielders and (f := fielder(b.fielders[0])):
                f.stumpings += 1
            elif b.code == RUN_OUT:
                for pid in b.fielders:
                    if f := fielder(pid):
                        f.run_outs += 1
    return list(rows.values())
