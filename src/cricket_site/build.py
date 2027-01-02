"""Build the static site data (site/public/data) from Base ball-by-ball + the repo's provisional matches.

    python -m cricket_site.build --zip all_json.zip --data data --out site/public/data

Everything here is stdlib-only. Output (all JSON, columnar, deterministic):
  meta.json      freshness, counts, rules
  index.json     players / teams / venues / events / umpires tables
  matches.json   one column per field, one entry per match (+ per-innings market aggregates); without the optional tapes below
  matches-ov.json / matches-fow.json / matches-fowb.json   the optional per-innings columns (`ov`, `fow`, `fowb`; -ov also `tgo`, the length of a cut chase), same columnar shape,
                 fetched by the views that draw them (`store.loadColumns`), never on the home first load
  matches-core.json / matches-inn.json   matches.json again in two parts for the site (``split_matches``): the player page reads only the first
  p/NN.json      player shards: batting rows, bowling spells, fielding and XI; the optional families sit in their own
                 p/NN-mw.json (batter vs pace/spin), p/NN-bw.json (bowler vs LHB/RHB), p/NN-ph.json (PP / middle / death) and
                 p/NN-pt.json (partnerships) files and are loaded with store.loadPlayerFamilies when a view reads them;
                 p/NN-vs.json / p/NN-vb.json hold career records against named bowlers / batters and p/NN-phs.json career
                 powerplay / middle / death records (both from official ball-by-ball only)
  sc/NNN.json    full scorecards ({match id: innings}, ``sheet.py``), 256 shards by id; read when a finished match's page is opened
  um/NN.json     umpire shards: on-field stands + DRS reviews (same NSHARD as players)
  ev/E.json      the batting, bowling and fielding rows of one named competition (E = its index in `index.events`), same columns as the player files; read only by the Leagues stats so a season needs one file, not every player file. `index.ev` lists the E that exist
  pp/NN.json     batting progression (runs after 10 / 20 / 30 / 50 / 75 / 100 / 150 balls faced), same shard number, read only by the live rows of the tables
  fixtures.json  upcoming fixtures
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import identity, profiles, registers, sheet, testend
from .crex_assets import display_name as ca_display_name
from .crex_assets import league_key
from .crex_doc import balls_doc, match_innings, tape_pairs, without_super_overs
from .parse import (
    FORMAT_NAMES,
    FORMATS,
    INN_LEN,
    INN_STATS,
    KINDS,
    MATCHUP_KEYS,
    NOT_A_WICKET,
    OFFICIAL_KEYS,
    REVIEW_DECISIONS,
    hand_bucket,
    one_event,
    pack_bw,
    pack_inn,
    pack_mw,
    parse_match,
    qualifies,
    squad_quality,
    style_bucket,
)
from .sides import (
    SAME_SIDE,
    base_sides,
    find_scheduled,
    match_gender,
    one_day,
    one_team,
    same_pair,
    series_fmt,
    youth_sides,
)

NSHARD = 64
SCHEMA = 1
PLAYER_FAMILIES = ("mw", "pt", "ph", "bw", "vs", "vb", "phs")
NEUTRAL_VENUE = re.compile(r"dubai|sharjah|abu dhabi|zayed|dhabi|al amerat|muscat|doha", re.I)


# ------------------------------------------------------------------ worker (picklable, compact output)
_ZIP: zipfile.ZipFile | None = None


def _compact(m: dict) -> dict:
    out = {k: m[k] for k in ("id", "date", "fmt", "gender", "intl", "event", "venue", "city", "teams", "winner",
                              "res", "overs", "bpo", "days", "dls", "first", "q", "mc", "ts", "ho", "mw", "toss_winner", "toss_decision")}
    out["pv"] = 0
    out["inn"] = [pack_inn(i) for i in m["innings"]]
    out["ov"] = [i.get("ov") or [] for i in m["innings"]]
    out["fow"] = [i.get("fow") or [] for i in m["innings"]]
    out["fowb"] = [i.get("fowb") or [] for i in m["innings"]]
    out["tg"] = [i.get("tg") for i in m["innings"]]  # chase target runs per innings (null when bat-first / unknown)
    out["tgo"] = [i.get("tgo") for i in m["innings"]]  # chase length in overs as the target set it (null when not stated)
    out["bat"] = [(p, i["no"], i["team"], i["opp"], v["o"], v["r"], v["b"], v["f"], v["s"], v["k"], v["tb"], v["mt"], v.get("pr"), v.get("ph"), v.get("mw"))
                  for i in m["innings"] for p, v in i["bat"].items()]
    out["bowl"] = [(p, i["no"], i["opp"], i["team"], v["w"], v["rc"], v["bb"], v.get("kd"), v.get("bw"))
                   for i in m["innings"] for p, v in i["bowl"].items()]
    # delivery-level batter–bowler triples for profile join (style/hand); dropped after apply_matchups
    out["xp"] = [(i["no"], bt, bw, cell["r"], cell["b"], cell["out"], cell["f"], cell["s"], cell["d"])
                 for i in m["innings"] for (bt, bw), cell in (i.get("xp") or {}).items()]
    out["phs"] = [(side, p, k, *fig) for i in m["innings"] for (side, p, k), fig in (i.get("phs") or {}).items()]  # read by phase_records
    out["fld"] = [(p, i["no"], i["opp"], i["team"], v["ct"], v["st"]) for i in m["innings"] for p, v in i["fld"].items()]
    out["xi"] = m.get("xi", [])
    out["xq"] = m.get("xq", 0)
    out["parts"] = [(t["a"], t["b"], i["no"], t["open"], t["w"], t["runs"], t["balls"], t["ra"], t["rb"], t["x"], t["kd"])
                    for i in m["innings"] for t in i["parts"]]
    for key in OFFICIAL_KEYS:
        out[key] = list(m.get(key) or [])
    # review: umpire id, decision code, umpires_call (1/0/-1 unknown), batter id ("" if unknown)
    out["reviews"] = [(r["umpire"], r["decision"],
                       -1 if r.get("umpires_call") is None else int(bool(r["umpires_call"])),
                       r.get("batter") or "") for r in (m.get("reviews") or [])]
    out["wides"] = int(m.get("wides") or 0)
    out["noballs"] = int(m.get("noballs") or 0)
    out["balls"] = int(m.get("balls") or 0)
    out["lbw"] = int(m.get("lbw") or 0)
    out["bwk"] = int(m.get("bwk") or 0)
    return out


def _work(args: tuple[str, str]) -> dict | None:
    global _ZIP
    zpath, name = args
    # reopen when the path changes (tests call build on more than one zip in one process)
    if _ZIP is None or getattr(_ZIP, "filename", None) != zpath:
        if _ZIP is not None:
            try:
                _ZIP.close()
            except Exception:
                pass
        _ZIP = zipfile.ZipFile(zpath)
    try:
        doc = json.loads(_ZIP.read(name))
        m = parse_match(name[:-5].rsplit("/", 1)[-1], doc)
    except Exception as exc:  # one bad file must not sink the build
        print(f"skip {name}: {exc}", file=sys.stderr)
        return None
    if not m:
        return None
    out = _compact(m)
    try:
        out["sheet"] = _packed(sheet.from_doc(doc))
    except Exception as exc:  # a match without a full card is still a match
        print(f"no scorecard for {name}: {exc!r}", file=sys.stderr)
    return out


def _packed(innings: list[dict]) -> str:
    """A match's sheet as JSON text: held that way for some 25,000 matches, it costs a fraction of the objects."""
    return json.dumps(innings, separators=(",", ":"), ensure_ascii=False)


def parse_zip(zpath: Path, workers: int = 4) -> list[dict]:
    with zipfile.ZipFile(zpath) as z:
        names = [n for n in z.namelist() if n.endswith(".json")]
    jobs = [(str(zpath), n) for n in names]
    if workers <= 1:
        res = [_work(j) for j in jobs]
    else:
        with ProcessPoolExecutor(workers) as ex:
            res = list(ex.map(_work, jobs, chunksize=200))
    return [r for r in res if r]




def _add_cell(dst: dict, key: str, vals: list[int]) -> None:
    cell = dst.setdefault(key, {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0})
    for i, k in enumerate(MATCHUP_KEYS):
        cell[k] += vals[i]


def apply_matchups(matches: list[dict], pdoc: dict) -> None:
    """Join delivery pairs (`xp`) to profile bowling style / batting hand; mutates bat/bowl rows.

    Style and hand come from the source player page (`profiles`), never ball-tracking. Unknown
    style/hand skips that ball for that split. Drops ``xp`` afterwards. Totals-only / provisional
    matches have no ``xp`` and are left unchanged.
    Bat compact rows are (…, pr, ph[, mw]); bowl rows are (…, kd[, bw]). Appends / replaces the
    trailing matchup slot so phase heat (`ph`) and dismissal kinds (`kd`) stay intact.
    """
    prof = pdoc.get("p") or {}
    for m in matches:
        xp = m.pop("xp", None) or []
        if not xp:
            continue
        bat_mw: dict[tuple[str, int], dict] = {}
        bowl_bw: dict[tuple[str, int], dict] = {}
        for row in xp:
            inn, bt, bw, r, b, out, f, s, d = row
            vals = [r, b, out, f, s, d]
            sk = style_bucket((prof.get(bw) or {}).get("w"))
            if sk:
                _add_cell(bat_mw.setdefault((bt, inn), {}), sk, vals)
            hk = hand_bucket((prof.get(bt) or {}).get("b"))
            if hk:
                _add_cell(bowl_bw.setdefault((bw, inn), {}), hk, vals)
        # keep pr (12) + ph (13); replace/append mw at 14
        m["bat"] = [tuple(r[:14]) + (pack_mw(bat_mw.get((r[0], r[1]))),) for r in m["bat"]]
        # keep kd (7); replace/append bw at 8
        m["bowl"] = [tuple(r[:8]) + (pack_bw(bowl_bw.get((r[0], r[1]))),) for r in m["bowl"]]

def head_to_head(matches: list[dict]) -> dict[tuple[int, str, str], list[int]]:
    """Career record of every batter against every bowler he has faced, per format, from the official ball-by-ball (``xp``; call before
    ``apply_matchups`` drops it). Scraped matches carry no pairs, so they add nothing. Figures are ``H2H_KEYS[3:]``: balls include
    no-balls and never wides, runs are off the bat, outs are only those credited to the bowler (a run out is not)."""
    pairs: dict[tuple[int, str, str], list[int]] = {}
    for m in matches:
        for _inn, bt, bw, r, b, out, f, s, d in m.get("xp") or []:
            if not (b or out):
                continue
            cell = pairs.setdefault((m["fmt"], bt, bw), [0] * len(H2H_KEYS[3:]))
            for i, v in enumerate((1, b, r, out, d, f, s)):
                cell[i] += v
    return pairs


def phase_records(matches: list[dict]) -> dict[tuple[int, str, int, int], list[int]]:
    """Every player's career record per format, side (0 batting, 1 bowling) and phase (0 powerplay, 1 middle, 2 death), from the official
    ball-by-ball (``phs``, popped here). Figures are ``PHS_KEYS[4:]``: innings in the phase, balls, runs, dots, fours, sixes, outs
    (every dismissal for a batter, the bowler's wickets for a bowler). Phases are the fixed over ranges, also in a shortened innings."""
    records: dict[tuple[int, str, int, int], list[int]] = {}
    for m in matches:
        for side, pid, k, *fig in m.pop("phs", None) or []:
            cell = records.setdefault((m["fmt"], pid, side, k), [0] * len(PHS_KEYS[4:]))
            for i, v in enumerate((1, *fig)):
                cell[i] += v
    return records


# ------------------------------------------------------------------ provisional
def _norm_team(s: str) -> str:
    s = (s or "").lower().replace("&", " and ")
    s = re.sub(r"\(.*?\)", "", s)
    s = re.sub(r"\s+(women|w)$", "", s.strip())
    return re.sub(r"[^a-z0-9]", "", s)


def _side(s: str) -> str:
    """``_norm_team`` with a side the books name differently from the schedule folded into one key (``SAME_SIDE``): for telling whether two rows are one match, never for finding a team."""
    k = _norm_team(s)
    return SAME_SIDE.get(k, k)


def _strip_women(s: str) -> str:
    return re.sub(r"\s+(women|\(w\)|w)$", "", (s or "").strip(), flags=re.I)


def _dls_margin(d: dict) -> bool:
    """True when a scraped result was decided by a weather adjustment (its margin text or ``method`` field names it)."""
    return bool(re.search(r"DLS|D/L|VJD|DUCKWORTH", f"{d.get('result_margin') or ''} {d.get('method') or ''}".upper()))


def fold_name(s: str) -> str:
    from .crex_assets import fold

    return fold(s)


def _int_getter(row: dict):
    return lambda k: int(row.get(k) or 0)


def load_provisional(data_dir: Path, canonical: list[dict], name_pid: dict[str, str] | None = None) -> tuple[list[dict], dict]:
    """Provisional (scraped) matches that Base has not published yet, as compact match dicts."""
    from cricket_data.registry import (  # local import: keeps the parser usable standalone
        another_meeting,
        meeting_mark,
        pending_provisional,
    )
    from cricket_data.store import Store

    store = Store(data_dir)
    gen = {"male": 0, "female": 1}
    seen: dict[tuple, list[int | None]] = {}  # (date, teams, gender) -> total batter runs of each canonical match that day
    for m in canonical:
        runs = sum(r[5] for r in m["bat"]) if m["bat"] else None
        for dd in (-1, 0, 1):
            d = (date.fromisoformat(m["date"]) + timedelta(days=dd)).isoformat()
            seen.setdefault((d, frozenset(_norm_team(one_team(t)) for t in m["teams"]), m["gender"]), []).append(runs if dd else -1)
    out, stat = [], {"files": 0, "matches": 0, "rows": 0, "rows_unlinked": 0, "unlinked_names": [], "with_deliveries": 0}
    deliveries: dict[str, list[dict]] = {}  # Source A ball-by-ball (data/balls), keyed by match id
    for month in store.months("balls"):
        for r in store.read("balls", month):
            deliveries.setdefault(r["match_id"], []).append(r)
    marks: dict[tuple, list] = {}  # the provisional matches kept so far, by the same key
    for d in pending_provisional(store):
        d = without_super_overs(d)  # a super over is no innings of the match: its figures leave the player rows too
        stat["files"] += 1
        g = gen.get(d.get("gender", ""), 0)
        key = (d.get("date", ""), frozenset((_norm_team(one_team(d["team_a"])), _norm_team(one_team(d["team_b"])))), g)
        if not d.get("date"):
            continue
        mark = meeting_mark(d)
        if key in marks and not another_meeting(mark, marks[key]):
            continue
        if key in seen:
            # same fixture +/-1 day, but consecutive-day games between the same two sides are real: an adjacent-date "duplicate" only
            # counts when the batter-run totals agree (Source A and Base can differ by a day across time zones)
            prov_runs = sum(int(p.get("runs") or 0) for p in d.get("players", []))
            if any(r == -1 or r is None or not prov_runs or r == prov_runs for r in seen[key]):
                continue
        fmt = FORMATS.get(d.get("match_type", ""))
        if fmt is None:
            continue
        event = (d.get("event") or "").lower()
        if re.search(r"super[- ]?90", f"{event} {d['match_id']}"):
            continue  # 90-ball cricket is no format the site has: left out rather than counted as T20
        if "hundred" in event:
            fmt = 3  # The Hundred is its own format: never feed it into T20
        elif "t10" in event or "-t10-" in d["match_id"]:
            fmt = 4
        elif "60 over" in event or "60-over" in event:
            fmt = 5
        mid = d["match_id"]
        m = {"id": mid, "date": d["date"], "fmt": fmt, "gender": g, "intl": 1 if d.get("team_type") == "international" else 0,
             "event": one_event(d.get("event", "")), "venue": d.get("venue", ""), "city": "",
             "teams": [d["team_a"], d["team_b"]], "winner": d.get("winner", ""),
             "res": 0 if d.get("winner") else 2, "overs": 0, "bpo": 6, "days": 1, "first": "", "q": -1,
             "toss_winner": (d.get("toss_winner") or "").strip(), "toss_decision": (d.get("toss_decision") or "").strip().lower(),
             "mc": 0, "ts": 0, "ho": 0, "mw": 0, "dls": int(_dls_margin(d)), "pv": 1, "inn": [], "ov": [], "bat": [], "bowl": [], "fld": [], "parts": [], "aliases": [], "xi": [], "xq": 0,
             "umpires": [], "tv_umpires": [], "reserve_umpires": [], "match_referees": [], "reviews": [],
             "wides": 0, "noballs": 0, "balls": 0, "lbw": 0, "bwk": 0}
        registry: dict[str, str] = {}
        by_source: dict[str, str] = {}  # the card rows name players by source id
        for p in d.get("players", []):
            stat["rows"] += 1
            pid = p.get("player_id", "")
            if not pid and name_pid:  # not linked by `link-players` (e.g. Afghanistan, withheld by Base): use Source A's full-name match
                pid = name_pid.get(fold_name(p.get("player", "")), "")
                stat["rows_linked_by_crex"] = stat.get("rows_linked_by_crex", 0) + bool(pid)
            if pid:
                registry[p.get("player", "")] = pid
                if sid := p.get("source_player_id"):
                    by_source[sid] = pid
                m["xi"].append(pid)  # scraped squads list everyone named for the match, batting or not
            if not pid:
                stat["rows_unlinked"] += 1
                if len(stat["unlinked_names"]) < 50:
                    stat["unlinked_names"].append(p.get("player", ""))
                continue
            m["aliases"].append((pid, p.get("player", "")))
            n = _int_getter(p)
            if (n("balls") or n("runs")) and p.get("team") and p.get("opponent"):  # a row with no side cannot be filed (assemble used to KeyError on "")
                m["bat"].append((pid, 0, p["team"], p["opponent"], 0, n("runs"), n("balls"), n("fours"), n("sixes"), -1, -1, -1))
            if n("balls_bowled") and p.get("team") and p.get("opponent"):
                m["bowl"].append((pid, 0, p["team"], p["opponent"], n("wickets"), n("runs_conceded"), n("balls_bowled")))
            if (n("catches") or n("stumpings")) and p.get("team") and p.get("opponent"):  # a row with no side cannot be filed
                m["fld"].append((pid, 0, p["team"], p["opponent"], n("catches"), n("stumpings")))
        sides: dict[str, int] = {}
        for p in d.get("players", []):
            sides[p.get("team", "")] = sides.get(p.get("team", ""), 0) + 1
        m["xq"] = squad_quality(list(sides.values()), lo=10)  # scraped squads: stricter, a side with 1-2 players is a failed scrape
        if mid in deliveries:
            _with_deliveries(m, d, fmt, deliveries[mid], registry, by_source, stat)
        elif m["bat"]:
            _inn_from_totals(m, d, fmt, stat, by_source, registry)
        if full := sheet.scraped_sheet(d, deliveries.get(mid), _side):
            m["sheet"] = _packed(full)
        out.append(m)
        stat["matches"] += 1
        marks.setdefault(key, []).append(mark)
    return out, stat


def _covers(got: list[tuple], card: list[tuple]) -> bool:
    """Is every catch and stumping of ``card`` also in ``got``? Rows are (player, innings, team, opponent, catches, stumpings).

    Stored deliveries name no fielder, so only a caught-and-bowled is credited from them: that must never replace the scorecard."""
    have: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for r in got:
        have[r[0]][0] += r[4]
        have[r[0]][1] += r[5]
    return all(have[r[0]][0] >= r[4] and have[r[0]][1] >= r[5] for r in card)


def _with_deliveries(m: dict, d: dict, fmt: int, rows: list[dict], registry: dict[str, str], by_source: dict[str, str], stat: dict) -> None:
    """Replace a provisional match's totals-only rows with the full parse of its Source A deliveries.

    Gives it innings, batting order, partnerships, extras-style aggregates and a valid ``q`` like a Base
    match. Deliveries that do not give the scorecard's runs, wickets and balls are not read at all: the match
    takes the scorecard's totals instead and is marked ``bx``. One whose deliveries match a scorecard is marked ``bb`` and gets its batter-bowler
    pairs for the pace / spin and left / right splits; named head-to-head and phase records stay official-only.
    """
    info = {"dates": [d["date"]], "match_type": {0: "T20", 1: "ODI", 2: "Test", 3: "T20", 4: "T10", 5: "ODI", 6: "MDM"}[fmt],
            "overs": {4: 10, 5: 60}.get(fmt, 0),
            "team_type": d.get("team_type", ""), "gender": d.get("gender", ""), "teams": [d["team_a"], d["team_b"]],
            "outcome": ({"winner": d["winner"], **({"method": "D/L"} if _dls_margin(d) else {})}) if d.get("winner") else {}, "registry": {"people": registry}}
    try:
        parsed = parse_match(m["id"], balls_doc(rows, info))
    except (KeyError, ValueError) as exc:  # malformed stored rows: keep the totals-only match, never sink the build
        print(f"skip deliveries of {m['id']}: {exc!r}", file=sys.stderr)
        return
    if not parsed or len(parsed["innings"]) < 1:
        return
    pairs = tape_pairs(d, parsed["innings"])
    if pairs is None:  # short or wrong: the scorecard is the record, and nothing is derived from these balls
        m["bx"] = 1
        stat["deliveries_short"] = stat.get("deliveries_short", 0) + 1
        if m["bat"]:
            _inn_from_totals(m, d, fmt, stat, by_source, registry)
        return
    for inn, card in pairs:
        if card.get("runs") is not None:
            inn["runs"] = card["runs"]  # the card's total, which has the penalty runs
    c = _compact(parsed)
    for k in ("first", "q", "mc", "ts", "ho", "mw", "inn", "ov", "fow", "fowb", "tg", "tgo", "bat", "bowl", "parts",
              "umpires", "tv_umpires", "reserve_umpires", "match_referees", "reviews",
              "wides", "noballs", "balls", "lbw", "bwk"):
        m[k] = c[k]
    if all(card for _, card in pairs):  # with no scorecard there is nothing to check the balls against, so no splits from them
        m["xp"], m["bb"] = c["xp"], 1
    if c["fld"] and _covers(c["fld"], m["fld"]):  # the deliveries' own fielding credits, unless they miss one the scorecard gives
        m["fld"] = c["fld"]
    stat["with_deliveries"] += 1


def _batting_first(d: dict) -> str:
    tw, dec = (d.get("toss_winner") or "").strip(), (d.get("toss_decision") or "").lower()
    a, b = d.get("team_a", ""), d.get("team_b", "")
    if not tw or not dec:
        return a
    if "bat" in dec:
        return tw
    return b if _norm_team(tw) == _norm_team(a) else a


def _toss(m: dict, ix: tuple) -> tuple[int, int]:
    """(`tw`, `td`) of a match: the team index that won the toss (one of the two sides, -1 when the toss is not recorded or names neither) and what it chose (1 bat, 0 field, -1 unknown)."""
    tw = _norm_team(m.get("toss_winner") or "")
    won = next((ix[k] for k, t in enumerate(m["teams"]) if tw and _norm_team(t) == tw), -1)
    dec = (m.get("toss_decision") or "").lower()
    return won, (1 if "bat" in dec else 0 if "field" in dec or "bowl" in dec else -1) if won >= 0 else -1


def _totals_inn(team: str, opp: str, runs: int, wkts: int | None, balls: int | None, ex: int | None, falls: tuple[list, list],
                bats: list[tuple], conceded: list[int]) -> dict:
    """One innings built from figures, no deliveries. ``bats``: (player id or "", runs, balls, fours, sixes) of
    everyone who faced or scored; ``conceded``: each bowler's runs."""
    fow, fowb = falls
    sc = [r for _, r, *_ in bats]
    ts = max(sc, default=0)
    mp = None
    if len(fow) == (wkts or 0) and all(x is not None and x <= runs for x in fow):
        prev, best = 0, 0
        for x in fow:
            best, prev = max(best, x - prev), x
        mp = max(best, runs - prev)
    return {
        "team": team, "opp": opp, "runs": runs, "wkts": wkts, "balls": balls,
        "f4": sum(b[3] for b in bats), "f6": sum(b[4] for b in bats),
        "n30": sum(30 <= x < 50 for x in sc), "n50": sum(50 <= x < 100 for x in sc),
        "n100": sum(x >= 100 for x in sc), "n10": sum(x >= 10 for x in sc),
        "nsd": sum(1 <= x <= 9 for x in sc), "nduck": None,  # dismissals (and so ducks) are not on a totals-only card
        "ho": None, "mc": None, "ts": ts, "ex": ex, "ro": None, "mw": None, "ov": [],
        "mb": max((b[2] for b in bats), default=0),
        "md": None, "b100": sum(1 for rc in conceded if rc >= 100), "b50": sum(1 for b in bats if b[2] >= 50),
        "mp": mp,
        "fow": fow, "fowb": fowb,
        "tops": [pid for pid, r, *_ in bats if pid and r == ts and ts > 0],
    }


def _inn_from_totals(m: dict, d: dict, fmt: int, stat: dict, by_source: dict[str, str] | None = None, by_name: dict[str, str] | None = None) -> None:
    """Innings aggregates from the scraped scorecard when ball-by-ball is missing or short.

    Match fours / sixes / runs and the 80% void rule can be read off player totals. Highest over,
    most conceded, extras, run-outs, most wickets and the over tape cannot: they stay empty and the
    engine must not treat those zeros as results. A multi-day match is read innings by innings from its
    card rows, since its player rows add a side's two innings together.
    """
    teams = [d.get("team_a", ""), d.get("team_b", "")]
    if not all(teams):
        return
    played = [x for x in match_innings(d) if x.get("runs") is not None]  # the source's own innings summary
    if len({_norm_team(x.get("team", "")) for x in played}) < len(played):
        inns = _inns_from_cards(m, teams, played, by_source or {}, by_name or {})
    else:
        inns = _inns_from_players(d, teams, {_norm_team(x.get("team", "")): x for x in played})
        first = _norm_team(played[0].get("team", "") if played else _batting_first(d))  # the card lists them as played
        inns.sort(key=lambda i: 0 if _norm_team(i["team"]) == first else 1)
    if len(inns) < 2 and not (len(inns) == 1 and re.search(r"\bno result\b|\babandon", d.get("result") or "", re.I)):
        return
    m["first"] = inns[0]["team"]
    m["ts"] = max(i["ts"] for i in inns)
    m["inn"] = [pack_inn(i) for i in inns]
    m["ov"] = [i.get("ov") or [] for i in inns]
    m["fow"] = [i.get("fow") or [] for i in inns]
    m["fowb"] = [i.get("fowb") or [] for i in inns]
    m["tg"] = [i.get("tg") for i in inns]
    winner = next((t for t in teams if d.get("winner") and _norm_team(t) == _norm_team(d["winner"])), "")  # in the innings' own spelling
    m["q"] = qualifies({"fmt": fmt, "overs": m["overs"], "bpo": m["bpo"], "innings": inns, "res": m["res"], "days": m["days"], "winner": winner, "dls": _dls_margin(d)})
    stat["with_totals_innings"] = stat.get("with_totals_innings", 0) + 1


def _inns_from_players(d: dict, teams: list[str], stated: dict[str, dict]) -> list[dict]:
    """A side's one innings from its player rows, with the stated runs, wickets and balls where the card has them."""
    from cricket_data.crex_scorecard import stated_falls  # local, as the other cricket_data imports

    n = _int_getter
    side = {t: {"runs": 0, "balls": 0, "bats": [], "bowl_wkts": 0, "run_outs": 0, "bowl_balls": 0, "bowl_rcs": []} for t in teams}
    for p in d.get("players", []):
        t = p.get("team", "")
        if t not in side:
            continue
        get = n(p)
        r, b = get("runs"), get("balls")
        if r or b:
            side[t]["runs"] += r
            side[t]["balls"] += b
            side[t]["bats"].append((p.get("player_id") or "", r, b, get("fours"), get("sixes")))
        if get("balls_bowled") > 0:
            side[t]["bowl_rcs"].append(get("runs_conceded"))
        side[t]["bowl_wkts"] += get("wickets")
        side[t]["run_outs"] += get("run_outs")  # a run-out is no bowler's wicket: without it an all-out innings reads 9 down
        side[t]["bowl_balls"] += get("balls_bowled")
    inns = []
    for t in teams:
        o = teams[1] if t == teams[0] else teams[0]
        if not side[t]["bats"]:
            continue
        balls = side[o]["bowl_balls"] or side[t]["balls"]
        runs, wkts = side[t]["runs"], min(10, side[o]["bowl_wkts"] + side[o]["run_outs"])
        ex = None
        falls: tuple[list, list] = ([], [])
        if (st := stated.get(_norm_team(t))) is not None:  # player rows alone miss extras and run-outs: the stated summary has them
            ex = max(0, st["runs"] - runs)
            runs, wkts, balls = st["runs"], st["wickets"], st["balls"]
            falls = stated_falls(st)  # from the card's own rows: the stored lists beside them are not trusted
        inns.append(_totals_inn(t, o, runs, wkts, balls, ex, falls, side[t]["bats"], side[t]["bowl_rcs"]))
    return inns


def _figures(rows: list[tuple], cols: tuple[int, ...]) -> dict:
    """Each player's figures added over ``rows``; a player with nothing but zeros is left out."""
    got: dict = {}
    for r in rows:
        got[r[0]] = [a + r[c] for a, c in zip(got.get(r[0], [0] * len(cols)), cols, strict=True)]
    return {k: v for k, v in got.items() if any(v)}


def _inns_from_cards(m: dict, teams: list[str], played: list[dict], by_source: dict[str, str], by_name: dict[str, str]) -> list[dict]:
    """One innings per scorecard innings, each from its own card rows, and the players' innings split the same way.
    Nothing unless every innings kept its rows: a split is never guessed, and two innings are never shown as one.
    A card row is a player by its source id, else by the name the card gives it. The player rows are split only when
    the split ones add up to exactly what they were; otherwise they stay a side's two innings added, so nobody's figures are lost."""
    from cricket_data.crex_scorecard import _batter, _bowler, stated_falls

    side = {_norm_team(t): t for t in teams}
    if not all((x.get("card") or {}).get("bat") and _norm_team(x.get("team", "")) in side for x in played):
        return []
    names = {key: name for x in played for key, name in (x["card"].get("names") or {}).items()}

    def who(key: str) -> str:
        return by_source.get(key) or by_name.get(names.get(key, ""), "")

    inns, bat, bowl = [], [], []
    for k, x in enumerate(played, 1):  # innings are numbered from 1, as the deliveries' parser does
        team = side[_norm_team(x["team"])]
        opp = teams[1] if team == teams[0] else teams[0]
        batted = [b for b in map(_batter, x["card"]["bat"]) if b.runs or b.balls]
        bowled = [w for w in map(_bowler, x["card"].get("bowl") or []) if w.balls]
        rows = [(who(b.pid), b.runs, b.balls, b.fours, b.sixes) for b in batted]
        inns.append(_totals_inn(team, opp, x["runs"], x.get("wickets"), x.get("balls"), max(0, x["runs"] - sum(b.runs for b in batted)),
                                stated_falls(x), rows, [w.runs for w in bowled]))
        bat += [(pid, k, team, opp, 0, r, b, f4, f6, -1, -1, -1) for pid, r, b, f4, f6 in rows if pid]
        bowl += [(pid, k, opp, team, w.wickets, w.runs, w.balls) for w in bowled if (pid := who(w.pid))]
    if _figures(bat, (5, 6)) == _figures(m["bat"], (5, 6)) and _figures(bowl, (4, 5, 6)) == _figures(m["bowl"], (4, 5, 6)):
        m["bat"], m["bowl"] = bat, bowl
    return inns


# ------------------------------------------------------------------ assembly
GEO_TEAM = {"IN": "India", "AU": "Australia", "NZ": "New Zealand", "ZA": "South Africa", "PK": "Pakistan", "LK": "Sri Lanka",
            "BD": "Bangladesh", "ZW": "Zimbabwe", "IE": "Ireland", "NL": "Netherlands", "NP": "Nepal", "KE": "Kenya",
            "NA": "Namibia", "UG": "Uganda", "AF": "Afghanistan", "SG": "Singapore", "MY": "Malaysia", "OM": None,
            "AE": None, "QA": None, "KW": None, "AG": "West Indies", "BB": "West Indies", "GY": "West Indies",
            "JM": "West Indies", "KN": "West Indies", "LC": "West Indies", "VC": "West Indies", "TT": "West Indies",
            "GD": "West Indies", "DM": "West Indies"}  # None = neutral ground
TOUR = re.compile(r"\btour of ([A-Za-z' ]+?)(?:,|\s+\d{4}|\s+\(|\s+-|$)", re.I)
IN_COUNTRY = re.compile(r"\(in ([A-Za-z ]+)\)", re.I)


def _norm_venue(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", s.lower())).strip()


def _load_geo(path: Path | None) -> dict[str, str | None]:
    out: dict[str, str | None] = {}
    if path and path.exists():
        with path.open(encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                c = (r.get("country") or "").strip()
                if c in GEO_TEAM:
                    out[r["venue_key"]] = GEO_TEAM[c] or "-"
    return out


def event_host(event: str, national: set[str]) -> str | None:
    """'India tour of England, 2021' / 'Women's T20 Quadrangular Series (in Namibia)' -> the host nation's team name."""
    for rx in (TOUR, IN_COUNTRY):
        m = rx.search(event or "")
        if m:
            y = m.group(1).strip()
            for n in national:
                if n.lower() == y.lower():
                    return n
    return None


def infer_hosts(matches: list[dict], geo: dict[str, str | None]) -> tuple[list[str], dict[tuple[str, int], str], dict[str, str]]:
    """Home-ground model. Returns (host names, venue->host name or '-' for neutral, per-match overrides by id).

    Order of evidence: the event's own host ("X tour of Y"), the venue's host as voted by its tour matches, the venue's
    country (value_bets/mappings/venue_geo.csv), then the team that plays >= half of the venue's internationals.
    Base has no home flag, so this is an inference and the UI says so.
    """
    national = {t for m in matches if m["intl"] for t in m["teams"]}
    votes: dict[str, Counter] = defaultdict(Counter)
    per_match: dict[str, str] = {}
    for m in matches:
        if not m["intl"]:
            continue
        h = event_host(m["event"], national)
        if h:
            per_match[m["id"]] = h
            votes[m["venue"]][h] += 1
    tot: dict[tuple[str, int], int] = Counter()
    cnt: dict[tuple[str, int], Counter] = defaultdict(Counter)
    for m in matches:
        k = (m["venue"] or "?", m["intl"])
        tot[k] += 1
        for t in m["teams"]:
            cnt[k][t] += 1
    venue_host: dict[tuple[str, int], str] = {}
    for (v, intl), n in tot.items():
        if NEUTRAL_VENUE.search(v):
            venue_host[(v, intl)] = "-"
            continue
        if intl and votes.get(v):
            venue_host[(v, intl)] = votes[v].most_common(1)[0][0]
            continue
        g = geo.get(_norm_venue(v))
        if intl and g:
            venue_host[(v, intl)] = g
            continue
        t, k = cnt[(v, intl)].most_common(1)[0]
        if (intl and n >= 4 and k / n >= 0.5) or (not intl and n >= 5 and k / n >= 0.35):
            venue_host[(v, intl)] = t
    hosts = sorted({h for h in venue_host.values() if h != "-"} | set(per_match.values()))
    return hosts, venue_host, per_match


MATCH_KEYS = ("id", "d", "f", "g", "i", "e", "v", "a", "b", "w", "r", "o", "dy", "h", "fi", "pv", "q", "ho", "mc", "ts", "mw", "xq", "dls", "tw", "td")
# optional match extras for umpire rates (wides / noballs / legal balls / LBW / bowler wickets) + on-field umpire indices
UMPIRE_MATCH_KEYS = ("wd", "nb", "bl", "lb", "bw", "um")
BAT_KEYS = ("p", "m", "i", "t", "q", "o", "r", "b", "f", "s", "k", "tb", "mt")
STAND_KEYS = ("u", "m", "role")  # umpire index, match index, role (0 on-field, 1 tv, 2 reserve, 3 referee)
REV_KEYS = ("u", "m", "d", "uc", "b")  # umpire, match, decision, umpires_call (-1 unknown), batter player index (-1 unknown)
# progression shard (`pp/NN.json`, read only by the live rows of the tables): one row per batting innings of 10+ balls, with the runs after 10 / 20 / 30 / 50 / 75 / 100 / 150 balls faced (null if he was out or not there yet)
PROG_KEYS = ("p", "m", "i", "b", "r", "x1", "x2", "x3", "x4", "x5", "x6", "x7")
# companion columns on p/NN.json (`ph`): one row per batting innings with deliveries, fixed 3 phases × runs/balls/4s/6s (PP / middle / death). 0 balls = he did not face in that phase. Test/FC and totals-only scrapes have none.
PH_KEYS = ("p", "m", "i", "r0", "b0", "f0", "s0", "r1", "b1", "f1", "s1", "r2", "b2", "f2", "s2")
# p/NN-vs.json (p the batter, o the bowler) and p/NN-vb.json (p the bowler, o the batter): career in format f; n innings they met, b balls, r runs off the bat, w outs, d dots
H2H_KEYS = ("p", "f", "o", "n", "b", "r", "w", "d", "x4", "x6")
# p/NN-phs.json: player p in format f, side s (0 batting, 1 bowling), phase k (0 PP, 1 middle, 2 death): n innings, b balls, r runs, d dots, w outs
PHS_KEYS = ("p", "f", "s", "k", "n", "b", "r", "d", "x4", "x6", "w")
# companion columns on p/NN.json (`mw` / `bw`): batter vs pace/spin and bowler vs LHB/RHB from profiles (style/hand), not ball-tracking. Each cell is r,b,out,f,s,d; 0 balls = no sample in that bucket.
MW_KEYS = ("p", "m", "i", "pr", "pb", "po", "pf", "ps", "pd", "sr", "sb", "so", "sf", "ss", "sd")
BW_KEYS = ("p", "m", "i", "lr", "lb", "lo", "lf", "ls", "ld", "rr", "rb", "ro", "rf", "rs", "rd")
BOWL_KEYS = ("p", "m", "i", "t", "q", "w", "c", "n", "kd")  # kd = bowler-credited kinds (KINDS 1–6), null on totals-only
FLD_KEYS = ("p", "m", "i", "t", "q", "ct", "st")
XI_KEYS = ("p", "m")
PART_KEYS = ("a", "b", "m", "i", "o", "w", "r", "n", "ra", "rb", "x", "kd")


def _push(store: dict, keys: tuple, vals: tuple) -> None:
    for k, v in zip(keys, vals, strict=True):
        store[k].append(v)


def _team_fixer(canon_name: dict, gender: int):
    return lambda t: canon_name.get((_norm_team(t), gender), _strip_women(t))


def _team_lookup(team_ix: dict, gender: int):
    return lambda t: team_ix[(t, gender)]


def canonical_events(canonical: list[dict]) -> dict[tuple[str, int], str | None]:
    """{(league key, gender): the Base event name} for every Base event; None where two Base names share one key (no guess)."""
    out: dict[tuple[str, int], str | None] = {}
    for m in canonical:
        if m["event"]:
            k = (league_key(m["event"]), m["gender"])
            out[k] = m["event"] if out.get(k, m["event"]) == m["event"] else None
    return out


def base_event(name: str, gender: int, table: dict[tuple[str, int], str | None]) -> str:
    """A scraped match's event under Base's name for the same league ("Womens Big Bash League 2026" is "Women's Big Bash League"), so a live season sits with its history; else as scraped."""
    return table.get((league_key(name), gender)) or name if name else name


def load_days(data_dir: Path) -> dict[str, list[dict]]:
    """``{match id: [day row, ...]}`` from ``data/days/`` (the per-day totals derived from deliveries)."""
    from cricket_data.store import Store

    return Store(data_dir).days_by_match()


def _days_index(days: dict[str, list[dict]]) -> tuple[dict[str, list[list[int]]], dict[tuple[str, frozenset[str]], list[list[int]]]]:
    """(by match id, by (date, sides)): a match Base later publishes has a new id, so its rows are also found by fixture."""
    by_id: dict[str, list[list[int]]] = {}
    by_pair: dict[tuple[str, frozenset[str]], list[list[int]]] = {}
    for mid, rows in days.items():
        vals = [[int(r["day"]), int(r["runs"]), int(r["wickets"]), int(r["balls"]), int(r.get("session") or 0)]
                for r in sorted(rows, key=lambda r: (int(r["day"]), int(r.get("session") or 0)))]
        by_id[mid] = vals
        a, b = (_norm_team(one_team(rows[0].get(k, ""))) for k in ("team_a", "team_b"))
        if a and b:
            by_pair[(rows[0].get("date", ""), frozenset((a, b)))] = vals
    return by_id, by_pair


def _match_days(m: dict, by_id: dict, by_pair: dict):
    """A match's ``[[day, runs, wickets, balls, session], ...]`` (session 0 is the whole day); a published match joins its rows by fixture (date ± one day)."""
    if v := by_id.get(m["id"]):
        return v
    key = frozenset(_norm_team(one_team(t)) for t in m.get("teams") or [])
    try:
        start = date.fromisoformat(m["date"])
    except (TypeError, ValueError):
        return []
    for delta in (0, -1, 1):
        if v := by_pair.get(((start + timedelta(days=delta)).isoformat(), key)):
            return v
    return []


def _one_team_names(m: dict) -> None:
    """File a match's sides under one name each (``one_team``), everywhere the record names a team."""
    m["teams"] = [one_team(t) for t in m["teams"]]
    for k in ("winner", "toss_winner", "first"):
        if m.get(k):
            m[k] = one_team(m[k])
    m["inn"] = [[one_team(i[0]), one_team(i[1]), *i[2:]] for i in m["inn"]]
    for k in ("bat", "bowl", "fld"):
        m[k] = [(r[0], r[1], one_team(r[2]), one_team(r[3]), *r[4:]) for r in m.get(k, [])]


def assemble(canonical: list[dict], provisional: list[dict], geo: dict | None = None, days: dict[str, list[dict]] | None = None,
             pairs: dict[tuple[int, str, str], list[int]] | None = None, phases: dict[tuple[int, str, int, int], list[int]] | None = None) -> dict:
    ms = sorted(canonical + provisional, key=lambda m: (m["date"], m["id"]))
    days_by_id, days_by_pair = _days_index(days or {})
    for m in ms:
        _one_team_names(m)
    # team / venue / event / player tables
    tkeys, vkeys, ekeys = set(), set(), set()
    canon_name = {(_norm_team(t), m["gender"]): t for m in canonical for t in m["teams"]}
    canon_event = canonical_events(canonical)
    for m in ms:
        if m["pv"]:
            m["event"] = base_event(m["event"], m["gender"], canon_event)
            m["teams"] = [canon_name.get((_norm_team(t), m["gender"]), _strip_women(t)) for t in m["teams"]]
            if m["winner"]:
                m["winner"] = canon_name.get((_norm_team(m["winner"]), m["gender"]), _strip_women(m["winner"]))
            fix = _team_fixer(canon_name, m["gender"])
            if m.get("toss_winner"):
                m["toss_winner"] = fix(m["toss_winner"])
            if m["first"]:  # deliveries carry Source A's spelling of the teams: use Base's, as for `teams` and `winner`
                m["first"] = fix(m["first"])
            m["inn"] = [[fix(i[0]), fix(i[1]), *i[2:]] for i in m["inn"]]
            m["bat"] = [(r[0], r[1], fix(r[2]), fix(r[3])) + r[4:] for r in m["bat"]]
            m["bowl"] = [(r[0], r[1], fix(r[2]), fix(r[3])) + r[4:] for r in m["bowl"]]
            m["fld"] = [(r[0], r[1], fix(r[2]), fix(r[3])) + r[4:] for r in m.get("fld", [])]
        for t in m["teams"]:
            tkeys.add((t, m["gender"]))
        vkeys.add(m["venue"] or "?")
        ekeys.add(m["event"] or "")
    teams = sorted(tkeys, key=lambda k: (k[1], k[0]))
    team_ix = {k: i for i, k in enumerate(teams)}
    venues = sorted(vkeys)
    venue_ix = {v: i for i, v in enumerate(venues)}
    events = sorted(ekeys)
    event_ix = {e: i for i, e in enumerate(events)}
    hosts, venue_host, host_of_match = infer_hosts(ms, geo or {})
    host_ix = {h: i for i, h in enumerate(hosts)}

    pstat: dict[str, dict] = {}
    aliases: dict[str, set] = defaultdict(set)

    def touch(pid, m, tix):
        s = pstat.get(pid)
        if s is None:
            s = pstat[pid] = {"g": m["gender"], "last": m["date"], "n": 0, "fm": 0, "tm": tix}
        s["n"] += 1
        s["fm"] |= 1 << m["fmt"]
        if m["date"] >= s["last"]:
            s["last"], s["tm"], s["g"] = m["date"], tix, m["gender"]

    cols = defaultdict(list)
    for mi, m in enumerate(ms):
        g = m["gender"]
        a, b = (team_ix[(t, g)] for t in m["teams"])
        v = venue_ix[m["venue"] or "?"]
        w = team_ix[(m["winner"], g)] if m["winner"] and (m["winner"], g) in team_ix else -1
        fi = team_ix[(m["first"], g)] if m["first"] else -1
        tw, td = _toss(m, (a, b))
        hn = host_of_match.get(m["id"]) or venue_host.get((m["venue"] or "?", m["intl"]))
        hs = -2 if hn is None else -1 if hn == "-" else host_ix[hn]  # -1 neutral ground, -2 host unknown
        _push(cols, MATCH_KEYS, (_public_id(m["id"]), m["date"], m["fmt"], g, m["intl"], event_ix[m["event"] or ""], v, a, b, w, m["res"],
                                 m["overs"], m["days"], hs, fi, m["pv"], m["q"], m["ho"], m["mc"], m["ts"], m.get("mw", 0), m["xq"], m.get("dls", 0), tw, td))
        m["_ix"] = mi
        m["_tix"] = (a, b)

    # player ids actually present
    pids = sorted({r[0] for m in ms for r in m["bat"]} | {r[0] for m in ms for r in m["bowl"]})
    pix = {p: i for i, p in enumerate(pids)}

    shards: dict[int, dict] = defaultdict(lambda: {"bat": defaultdict(list), "bowl": defaultdict(list), "fld": defaultdict(list), "pt": defaultdict(list), "xi": defaultdict(list), "pr": defaultdict(list), "ph": defaultdict(list), "mw": defaultdict(list), "bw": defaultdict(list), "vs": defaultdict(list), "vb": defaultdict(list), "phs": defaultdict(list)})
    # umpire / referee registry ids from Base officials + named DRS reviews (provisional matches carry empty lists)
    uids = sorted({uid for m in ms for key in OFFICIAL_KEYS for uid in (m.get(key) or [])}
                  | {r[0] for m in ms for r in (m.get("reviews") or []) if r and r[0]})
    uix = {u: i for i, u in enumerate(uids)}
    ustat: dict[str, dict] = {}

    def touch_ump(uid: str, m: dict) -> None:
        s = ustat.get(uid)
        if s is None:
            s = ustat[uid] = {"last": m["date"], "n": 0, "fm": 0}
        s["n"] += 1
        s["fm"] |= 1 << m["fmt"]
        if m["date"] >= s["last"]:
            s["last"] = m["date"]

    umshards: dict[int, dict] = defaultdict(lambda: {"stand": defaultdict(list), "rev": defaultdict(list)})
    def shard_of(pid: str) -> int:
        try:
            return int(pid, 16) % NSHARD
        except ValueError:
            return 0

    met = [(pix[bt], f, pix[bw], fig) for (f, bt, bw), fig in (pairs or {}).items() if bt in pix and bw in pix]
    for name, rows in (("vs", met), ("vb", [(bw, f, bt, fig) for bt, f, bw, fig in met])):
        for p, f, o, fig in sorted(rows, key=lambda r: (r[0], r[1], -r[3][1], r[2])):  # per player and format, most balls first
            _push(shards[shard_of(pids[p])][name], H2H_KEYS, (p, f, o, *fig))

    for p, f, side, k, fig in sorted((pix[pid], f, side, k, fig) for (f, pid, side, k), fig in (phases or {}).items() if pid in pix):
        _push(shards[shard_of(pids[p])]["phs"], PHS_KEYS, (p, f, side, k, *fig))

    inn_col, ov_col, fow_col, fowb_col, tg_col, dd_col = [], [], [], [], [], []
    short: list[int] = []  # matches whose stored ball-by-ball does not give the scorecard's totals
    checked: list[int] = []  # scraped matches whose stored ball-by-ball does, and is counted in the matchup splits
    tgo_col: dict[str, float] = {}  # sparse: only the chases whose length is not the format's own
    nstat = len(INN_STATS)
    unnamed = event_ix.get("")
    evshards: dict[int, dict] = defaultdict(lambda: {"bat": defaultdict(list), "bowl": defaultdict(list), "fld": defaultdict(list)})
    for m in ms:
        g = m["gender"]
        mi, (a, b) = m["_ix"], m["_tix"]
        eix = event_ix[m["event"] or ""]
        EV = None if eix == unnamed else evshards[eix]
        T = _team_lookup(team_ix, g)
        inn_col.append([[T(i[0]), *i[2:2 + nstat]] + [pix[p] for p in i[2 + nstat] if p in pix] for i in m["inn"]])
        ov = m.get("ov")
        ov_col.append(ov if ov is not None else [[] for _ in m["inn"]])
        fow_col.append(m.get("fow") or [])
        fowb_col.append(m.get("fowb") or [])
        tg = m.get("tg")
        tg_col.append(tg if tg is not None else [None for _ in m["inn"]])
        chase = (m.get("tgo") or [None, None])[1:2]
        if chase and chase[0] is not None and chase[0] != INN_LEN.get(m["fmt"]):
            tgo_col[str(mi)] = chase[0]
        dd_col.append(_match_days(m, days_by_id, days_by_pair))
        if m.get("bx"):
            short.append(len(inn_col) - 1)
        if m.get("bb") and m["pv"]:
            checked.append(len(inn_col) - 1)
        for r in m["bat"]:
            pid = r[0]
            try:
                team, opp = T(r[2]), T(r[3])
            except KeyError:  # empty or unknown side (scraped totals): skip the row, never sink the build
                continue
            touch(pid, m, team)
            S = shards[shard_of(pid)]["bat"]
            brow = (pix[pid], mi, r[1], team, opp, r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11])
            _push(S, BAT_KEYS, brow)
            if EV:
                _push(EV["bat"], BAT_KEYS, brow)
            pr = r[12] if len(r) > 12 else None
            if pr and pr[0] is not None:  # scraped totals carry no deliveries, so no progression
                _push(shards[shard_of(pid)]["pr"], PROG_KEYS, (pix[pid], mi, r[1], r[6], r[5], *pr))
            ph = r[13] if len(r) > 13 else None
            if ph and len(ph) == 3:  # ball-by-ball only; Test/FC and totals-only leave this off
                flat = tuple(x for cell in ph for x in cell)
                _push(shards[shard_of(pid)]["ph"], PH_KEYS, (pix[pid], mi, r[1], *flat))
            mw = r[14] if len(r) > 14 else None
            if mw and len(mw) == 2:  # ball-by-ball + profiles; provisional / unknown style leave this off
                flat = tuple(x for cell in mw for x in cell)
                _push(shards[shard_of(pid)]["mw"], MW_KEYS, (pix[pid], mi, r[1], *flat))
        for r in m["bowl"]:
            pid = r[0]
            try:
                team, opp = T(r[2]), T(r[3])
            except KeyError:  # empty or unknown side: skip the row, never sink the build
                continue
            touch(pid, m, team)
            S = shards[shard_of(pid)]["bowl"]
            wrow = (pix[pid], mi, r[1], team, opp, r[4], r[5], r[6], r[7] if len(r) > 7 else None)
            _push(S, BOWL_KEYS, wrow)
            if EV:
                _push(EV["bowl"], BOWL_KEYS, wrow)
            bw = r[8] if len(r) > 8 else None
            if bw and len(bw) == 2:
                flat = tuple(x for cell in bw for x in cell)
                _push(shards[shard_of(pid)]["bw"], BW_KEYS, (pix[pid], mi, r[1], *flat))
        for r in m.get("fld", []):
            if r[0] in pix and r[2] and r[3]:  # a fielder who neither batted nor bowled has no player entry (his credits are left out), and a row must name both sides
                try:
                    teams_ = (T(r[2]), T(r[3]))
                except KeyError:  # a side the match table does not hold: skip the row, never sink the build
                    continue
                frow = (pix[r[0]], mi, r[1], *teams_, r[4], r[5])
                _push(shards[shard_of(r[0])]["fld"], FLD_KEYS, frow)
                if EV:
                    _push(EV["fld"], FLD_KEYS, frow)
        for r in m["parts"]:
            a_, b_ = pix.get(r[0]), pix.get(r[1])
            if a_ is None or b_ is None:
                continue
            S = shards[shard_of(r[0])]["pt"]
            _push(S, PART_KEYS, (a_, b_, mi, r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10]))
        for pid in set(m.get("xi", [])):
            if pid in pix:
                _push(shards[shard_of(pid)]["xi"], XI_KEYS, (pix[pid], mi))
        for pid, nm in m.get("aliases", []):
            aliases[pid].add(nm)
        # officials: one stand row per role; on-field counts toward match activity in ustat
        on_field = [uid for uid in (m.get("umpires") or []) if uid in uix]
        for role, key in enumerate(OFFICIAL_KEYS):
            for uid in m.get(key) or []:
                if uid not in uix:
                    continue
                if role == 0:
                    touch_ump(uid, m)
                _push(umshards[shard_of(uid)]["stand"], STAND_KEYS, (uix[uid], mi, role))
        for r in m.get("reviews") or []:
            uid = r[0] if r else ""
            if uid not in uix:
                continue
            bat_ix = pix.get(r[3], -1) if len(r) > 3 and r[3] else -1
            _push(umshards[shard_of(uid)]["rev"], REV_KEYS, (uix[uid], mi, r[1], r[2] if len(r) > 2 else -1, bat_ix))
        _push(cols, UMPIRE_MATCH_KEYS, (int(m.get("wides") or 0), int(m.get("noballs") or 0), int(m.get("balls") or 0),
                                        int(m.get("lbw") or 0), int(m.get("bwk") or 0),
                                        [uix[u] for u in on_field]))
    return {"ms": ms, "cols": cols, "inn": inn_col, "ov": ov_col, "fow": fow_col, "fowb": fowb_col, "tg": tg_col, "tgo": tgo_col, "dd": dd_col, "bx": short, "bb": checked, "teams": teams, "venues": venues, "events": events, "hosts": hosts,
            "pids": pids, "pix": pix, "pstat": pstat, "shards": shards, "evshards": evshards, "aliases": aliases, "team_ix": team_ix,
            "uids": uids, "uix": uix, "ustat": ustat, "umshards": umshards}


def player_names(zpath: Path | None) -> dict[str, str]:
    """Latest Base name per id, from the registry blocks (cheap second pass over the zip)."""
    names: dict[str, tuple[str, str]] = {}
    if zpath is None:
        return {}
    with zipfile.ZipFile(zpath) as z:
        for n in z.namelist():
            if not n.endswith(".json"):
                continue
            d = json.loads(z.read(n))
            info = d["info"]
            dt = (info.get("dates") or [""])[0]
            for nm, pid in ((info.get("registry") or {}).get("people") or {}).items():
                if pid not in names or dt >= names[pid][0]:
                    names[pid] = (dt, nm)
    return {p: v[1] for p, v in names.items()}


def load_cricinfo(path: Path | None) -> dict[str, str]:
    """Base register people.csv -> {player id: Source B id}; the site maps it to Wikidata photos."""
    out: dict[str, str] = {}
    if path and path.exists():
        with path.open(encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                if r.get("key_cricinfo"):
                    out[r["identifier"]] = r["key_cricinfo"]
    return out


def provisional_people(data_dir: Path, names: dict[str, str]) -> dict[str, dict]:
    """{player id: {"name": the full name the scorecard prints, "n": rows, "last": newest date}} for the players only the scraped matches know (a minted id, or a Base id Base has not
    named yet). Base's names are initials plus surname and the people register has no row for them, so without this the photo matcher never sees them: 800+ players with a source
    page under their full name had a silhouette."""
    from cricket_data.registry import pending_provisional
    from cricket_data.store import Store

    out: dict[str, dict] = {}
    for d in pending_provisional(Store(data_dir)):
        for p in d.get("players", []):
            pid, nm = p.get("player_id") or "", (p.get("player") or "").strip()
            if not pid or not nm or pid in names:
                continue
            e = out.setdefault(pid, {"name": nm, "n": 0, "last": ""})
            e["n"] += 1
            e["last"] = max(e["last"], d.get("date", ""))
            if len(nm.split()) > len(e["name"].split()):  # the fullest spelling seen
                e["name"] = nm
    return out


def crex_match(canonical: list[dict], names: dict[str, str], cricinfo: dict[str, str], wikidata: bool = True, chunk: int = 400,
               extra: dict[str, dict] | None = None, remembered: list[tuple[str, str]] | None = None, placeholders: set[str] | None = None) -> dict:
    """Match Source A's players and teams to ours, keyed by Base player id (never by array index: indices shift between builds).

    {"p": {pid: "c:<Source A id>" | "w:<Commons file>"}, "t": {folded team name: Source A id}, "names": {folded Source A full name: pid},
     "index": {"players": [[crex id, name, pid|None]], "teams": [[crex id, name, folded]]}}.
    Source A first (public sitemaps), Wikidata (P2697 Source B id -> P18, free licences) as the photo fallback. Best effort: a network failure
    yields less, never an error. Teams are matched on the Base team names seen in `canonical`.
    `extra`: players only the scraped matches know (``provisional_people``), matched by the full name they carry. `remembered`: the sitemap entries earlier builds saw
    (``assets_sync.remembered_players``): the source's list drifts, and a player who drops off it must not lose a face we already hold.
    `placeholders`: source ids whose picture is the stock avatar; those players are also looked up on Wikidata, and the Commons photo goes in `w` (``faces`` applies it).
    """
    import urllib.parse
    import urllib.request

    from . import crex_assets as ca

    out: dict = {"p": {}, "t": {}, "l": {}, "w": {}, "names": {}, "index": {"players": [], "teams": []}}
    stat: dict[str, list] = {}
    teams = set()
    for m in canonical:
        for r in m["bat"] + m["bowl"]:
            s = stat.setdefault(r[0], [0, ""])
            s[0] += 1
            s[1] = max(s[1], m["date"])
        teams.update((t, m["gender"]) for t in m["teams"])
    for pid, e in (extra or {}).items():
        if pid not in stat:
            stat[pid] = [e["n"], e["last"]]
    pids = sorted(stat)
    try:
        players = [{"idx": i, "name": names.get(p) or (extra or {}).get(p, {}).get("name") or p, "n": stat[p][0], "last": stat[p][1]} for i, p in enumerate(pids)]
        current = ca.parse_sitemap(ca.fetch_sitemap("player"), "player")
        crex_players, kept = ca.merge_remembered(current, remembered or [])
        print(f"crex: {len(current)} players in the source's list, {kept} more remembered from earlier builds, {len(extra or {})} players only scraped matches know", file=sys.stderr)
        crex_teams = ca.parse_sitemap(ca.fetch_sitemap("team"), "team")
        named: dict[str, int] = {}
        # Pass 1 is what the build always did (Base players, today's list), so nothing remembered or scraped can change a link that works. The later passes only add.
        base = [p for p in players if pids[p["idx"]] not in (extra or {})]
        matched = ca.match_players(base, current, named)
        ghosts = {cid for _, cid in crex_players[len(current):]}
        if ghosts:  # a Base player the list no longer has (or never matched) keeps the face of a source player earlier builds saw; ambiguity is judged against everything
            late_named: dict[str, int] = {}
            late = ca.match_players([p for p in base if p["idx"] not in matched], crex_players, late_named)
            held = set(matched.values())
            matched.update({i: c for i, c in late.items() if c in ghosts and c not in held})
            named.update({nm: i for nm, i in late_named.items() if matched.get(i) in ghosts and nm not in named})
        if extra:  # players only scraped matches know, by the full name the scorecard prints, against the source players nobody has yet
            held = set(matched.values())
            free = [(nm, cid) for nm, cid in crex_players if cid not in held]
            minted_named: dict[str, int] = {}
            minted = ca.match_players([p for p in players if pids[p["idx"]] in extra], free, minted_named)
            matched.update(minted)
            named.update({nm: i for nm, i in minted_named.items() if i in minted and nm not in named})
        out["p"] = {pids[i]: "c:" + c for i, c in matched.items()}
        out["names"] = {nm: pids[i] for nm, i in named.items()}
        out["t"] = ca.match_teams([{"name": t, "g": g} for t, g in sorted(teams)], crex_teams)
        owner = {c.removeprefix("c:"): p for p, c in out["p"].items()}
        out["index"] = {"players": [[cid, nm, owner.get(cid)] for nm, cid in crex_players], "teams": [[cid, nm, ca.fold(nm)] for nm, cid in crex_teams]}
    except Exception as exc:  # noqa: BLE001
        print(f"crex: sitemaps failed: {exc}", file=sys.stderr)
        return out
    try:  # league logos: the newest season's series id for each Base event the source also lists
        out["l"] = ca.match_leagues(sorted({m["event"] for m in canonical if m.get("event")}), ca.parse_series(ca.fetch_sitemap("series")))
    except Exception as exc:  # noqa: BLE001 - logos are optional: the site falls back to initials
        print(f"crex: series sitemap failed: {exc}", file=sys.stderr)
    stock = placeholders or set()
    by_ci = {c: p for p, c in cricinfo.items() if p in stat and (p not in out["p"] or out["p"][p][2:] in stock)} if wikidata else {}
    ids = sorted(by_ci)
    for i in range(0, len(ids), chunk):
        values = " ".join(f'"{x}"' for x in ids[i:i + chunk])
        q = "SELECT ?id ?img WHERE { VALUES ?id { " + values + " } ?p wdt:P2697 ?id; wdt:P18 ?img }"
        req = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q, "format": "json"}).encode(),
                                     headers={"User-Agent": "cricket-props-hub/0.1 (https://github.com/dheerajgoel17/cricket-data)",
                                              "Accept": "application/sparql-results+json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                for b in json.load(r)["results"]["bindings"]:
                    pid, img = by_ci[b["id"]["value"]], "w:" + urllib.parse.unquote(b["img"]["value"].rsplit("/", 1)[-1])
                    if pid in out["p"]:
                        out["w"][pid] = img  # his source picture is the stock avatar: kept as a link, shown only if this is missing
                    else:
                        out["p"][pid] = img
        except Exception as exc:  # noqa: BLE001 - photos are optional
            print(f"crex: wikidata chunk {i} failed: {exc}", file=sys.stderr)
    return out


def fill_team_ids(cx: dict, teams) -> None:
    """Re-match every Base side (`teams`: [(name, g)]) against the source's team list kept in `cx["index"]` and add the ids the day's cached `t` lacks
    (a side that appeared later, and a women's side's own "<name> women" team). The index rows are [id, name, folded]; `match_teams` takes (name, id)."""
    from . import crex_assets as ca

    listed = [(nm, cid) for cid, nm, _f in (cx.get("index") or {}).get("teams", [])]
    if not listed:
        return
    for k, v in ca.match_teams([{"name": n, "g": g} for n, g in teams], listed).items():
        cx.setdefault("t", {}).setdefault(k, v)


def crex_cached(cache_dir: Path | None, canonical: list[dict], names: dict[str, str], cricinfo: dict[str, str],
                extra: dict[str, dict] | None = None, remembered: list[tuple[str, str]] | None = None, placeholders: set[str] | None = None) -> dict:
    """crex_match() cached for the day in cache_dir/crex_match.json (an empty result is never cached)."""
    f = cache_dir / "crex_match.json" if cache_dir else None
    if f and f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    res = crex_match(canonical, names, cricinfo, extra=extra, remembered=remembered, placeholders=placeholders)
    if f and res["p"]:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(res, separators=(",", ":")), encoding="utf-8")
    return res


def source_memory() -> tuple[list[tuple[str, str]], set[str]]:
    """What earlier builds stored in our Postgres copy (public read): the source's player list as they saw it, and the ids whose stored picture is the source's stock avatar.
    Empty without SUPABASE_URL / SUPABASE_ANON_KEY or when it cannot be read: the build then works from today's list and treats every picture as a face."""
    import os

    from .assets_sync import placeholder_ids, remembered_players

    base, key = os.environ.get("SUPABASE_URL", "").strip().rstrip("/"), os.environ.get("SUPABASE_ANON_KEY", "").strip()
    if not base or not key:
        return [], set()
    try:
        players, stock = remembered_players(base, key), placeholder_ids(base, key)
        print(f"crex: remembered {len(players)} source players, {len(stock)} ids whose picture is the stock avatar", file=sys.stderr)
        return players, stock
    except Exception as exc:  # noqa: BLE001 - best effort
        print(f"crex: remembered players unavailable ({type(exc).__name__})", file=sys.stderr)
        return [], set()


def faces(cx: dict, keep: set[str], placeholders: set[str]) -> dict[str, str]:
    """The photo map the site reads. A player whose source picture is the stock avatar has no photo there: he gets the Commons photo when Wikidata has one and
    otherwise none, so the site shows its own silhouette instead of passing the source's off as a face. The identity table keeps his source id either way."""
    out: dict[str, str] = {}
    for p, v in cx["p"].items():
        if p not in keep:
            continue
        if v.startswith("c:") and v[2:] in placeholders:
            v = cx.get("w", {}).get(p, "")
        if v:
            out[p] = v
    return out


def add_checked_source_profiles(cx: dict, data_dir: Path) -> None:
    """Keep hand-verified public profiles available when the source player sitemap omits them."""
    path = data_dir / "mappings" / "player_source_profiles.csv"
    if not path.exists():
        return
    players = cx["index"]["players"]
    known = {sid for sid, _, _ in players}
    with path.open(encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            sid = row["source_id"].strip()
            name = row["name"].strip()
            if sid and name and sid not in known:
                players.append([sid, name, None])
                known.add(sid)


def link_identity(cx: dict, names: dict[str, str], vb_dir: Path | None, data_dir: Path, stock: set[str] | None = None, sizes: dict[str, int] | None = None) -> tuple[dict, list[dict], dict]:
    """Build the player-identity table (``identity.py``) and hand its links to everything that matched players by name before:
    the photo map (a linked player gets his source photo), the source-id index (who holds which id) and the scraped-name linker."""
    sitemap = [(cid, nm) for cid, nm, _ in cx["index"]["players"]]
    books = identity.collect_books(vb_dir)
    table, review, added, also = identity.build(cx["p"], sitemap, names, books, identity.load_overrides(data_dir),
                                              identity.scorecard_ids(data_dir), sizes)
    owner = {sid: pid for pid, sid in table["s"].items()}
    # a second id of one person (a minted id beside the Base id) shares the face but never the identity link
    cx["p"] = {**{p: v for p, v in cx["p"].items() if v.startswith("w:")}, **{p: "c:" + s for p, s in table["s"].items()}, **{p: "c:" + s for p, s in also.items()}}
    cx["index"]["players"] = [[cid, nm, owner.get(cid)] for cid, nm, _ in cx["index"]["players"]]
    full = dict(sitemap)
    cx["names"].update({fold_name(full[s]): p for p, s in added.items() if s in full})
    return table, review, {"photo_shared": len(also), "priced_players": len(books), "priced_with_photo": len(faces(cx, set(books), stock or set()))}


def split_matches(cols: dict) -> tuple[dict, dict]:
    """``matches.json`` again in two parts, for the site. ``matches-core.json`` is the match columns with each innings cut to its batting side (``it``, per match:
    0 for side ``a``, 1 for side ``b``, else -1 - team). ``matches-inn.json`` is the other innings figures, one list per field of parse.INN_STATS over every
    innings in order (``cols``), and each innings' top scorers (``tops``). The player page reads only the first (engine/store.js ``slim``). Both carry one
    ``stamp``, so parts of two builds are never joined."""
    inn = cols["inn"]
    rows = [r for match in inn for r in match]
    width = 1 + len(INN_STATS)
    stamp = hashlib.sha1(json.dumps([cols["id"], inn], separators=(",", ":")).encode()).hexdigest()[:12]
    sides = [[0 if r[0] == a else 1 if r[0] == b else -1 - r[0] for r in match] for match, a, b in zip(inn, cols["a"], cols["b"], strict=True)]
    core = {k: v for k, v in cols.items() if k != "inn"}
    core.update(it=sides, stamp=stamp)
    return core, {"stamp": stamp, "cols": [[r[k] for r in rows] for k in range(1, width)], "tops": [r[width:] for r in rows]}


def write(out: Path, A: dict, names: dict[str, str], meta_extra: dict, cricinfo: dict[str, str] | None = None) -> dict:
    out.mkdir(parents=True, exist_ok=True)
    (out / "p").mkdir(exist_ok=True)
    for f in (out / "p").glob("*.json"):
        f.unlink()
    (out / "pp").mkdir(exist_ok=True)
    for f in (out / "pp").glob("*.json"):
        f.unlink()
    (out / "um").mkdir(exist_ok=True)
    for f in (out / "um").glob("*.json"):
        f.unlink()
    (out / "ev").mkdir(exist_ok=True)
    for f in (out / "ev").glob("*.json"):
        f.unlink()
    (out / "sc").mkdir(exist_ok=True)
    for f in (out / "sc").glob("*.json"):
        f.unlink()
    dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)  # noqa: E731
    cols = dict(A["cols"])
    cols["inn"] = A["inn"]
    cols["ov"] = A["ov"]
    cols["fow"] = A["fow"]
    cols["fowb"] = A.get("fowb") or [[] for _ in A["ms"]]
    cols["tg"] = A.get("tg") or [[None for _ in row] for row in A["inn"]]
    cols["dd"] = A.get("dd") or [[] for _ in A["ms"]]
    if A.get("bx"):  # indexes, not a column: ball data short of the scorecard, so nothing was read from it
        cols["bx"] = A["bx"]
    if A.get("bb"):  # indexes: scraped matches whose stored deliveries passed the scorecard check
        cols["bb"] = A["bb"]
    # The per-innings tapes are optional: views that draw them fetch their own file through store.loadColumns (engine/store.js),
    # so the home first load only gets the core rows. Same columnar JSON shape, one file per column.
    for name in ("ov", "fow", "fowb"):
        extra = {"tgo": A["tgo"]} if name == "ov" and A.get("tgo") else {}  # read by the chase chart only, so no other page pays for it
        (out / f"matches-{name}.json").write_text(dump({name: cols.pop(name), **extra}), encoding="utf-8")
    (out / "matches.json").write_text(dump(cols), encoding="utf-8")
    for name, doc in zip(("matches-core.json", "matches-inn.json"), split_matches(cols), strict=True):
        (out / name).write_text(dump(doc), encoding="utf-8")
    ps = A["pstat"]
    pcols = {"id": A["pids"], "nm": [names.get(p, p) for p in A["pids"]],
             "g": [ps[p]["g"] for p in A["pids"]], "last": [ps[p]["last"] for p in A["pids"]],
             "n": [ps[p]["n"] for p in A["pids"]], "tm": [ps[p]["tm"] for p in A["pids"]],
             "fm": [ps[p]["fm"] for p in A["pids"]]}
    us = A.get("ustat") or {}
    uids = A.get("uids") or []
    ucols = {"id": uids, "nm": [names.get(u, u) for u in uids],
             "last": [us.get(u, {}).get("last", "") for u in uids],
             "n": [us.get(u, {}).get("n", 0) for u in uids],
             "fm": [us.get(u, {}).get("fm", 0) for u in uids]}
    al = {A["pix"][p]: sorted(n for n in v if n and n != names.get(p)) for p, v in A["aliases"].items() if p in A["pix"]}
    index = {"players": pcols, "aliases": {k: v for k, v in al.items() if v},
             "teams": [{"n": t, "g": g} for t, g in A["teams"]], "venues": A["venues"], "events": A["events"],
             "hosts": A["hosts"], "umpires": ucols,
             "kinds": KINDS, "formats": FORMAT_NAMES, "reviews": list(REVIEW_DECISIONS),
             "nshard": NSHARD, "pp": 1, "tg": 1, "um": 1, "ph": 1, "mw": 1, "vs": 1, "phs": 1, "sc": sheet.SHARDS, "ev": sorted(A.get("evshards", {}))}
    if A.get("venueAliases"):
        index["venueAliases"] = A["venueAliases"]
    (out / "index.json").write_text(dump(index), encoding="utf-8")
    cards: list[list[str]] = [[] for _ in range(sheet.SHARDS)]
    for m in A["ms"]:
        if m.get("sheet"):
            mid = _public_id(m["id"])
            cards[sheet.bucket(mid)].append(f"{json.dumps(mid)}:{m['sheet']}")
    for n, rows in enumerate(cards):  # every shard is written, so asking for one is never a 404
        (out / "sc" / f"{n:03d}.json").write_text("{" + ",".join(rows) + "}", encoding="utf-8")
    for e, d in sorted(A.get("evshards", {}).items()):
        (out / "ev" / f"{e}.json").write_text(dump({k: dict(v) for k, v in d.items()}), encoding="utf-8")
    for s, d in sorted(A["shards"].items()):
        # The optional companion families (`mw` batter vs pace/spin, `pt` partnerships, `ph` phase runs, `bw` bowler vs hand)
        # are separate files beside the core shard; store.loadPlayerFamilies reads only the ones a view uses.
        (out / "p" / f"{s:02d}.json").write_text(dump({k: dict(v) for k, v in d.items() if k != "pr" and k not in PLAYER_FAMILIES}), encoding="utf-8")
        for name in PLAYER_FAMILIES:
            # Written for every shard (empty when it has no such rows) so a view asking for a family never gets a 404.
            (out / "p" / f"{s:02d}-{name}.json").write_text(dump({name: dict(d[name])}), encoding="utf-8")
        if d["pr"]:
            (out / "pp" / f"{s:02d}.json").write_text(dump(dict(d["pr"])), encoding="utf-8")
    for s, d in sorted((A.get("umshards") or {}).items()):
        (out / "um" / f"{s:02d}.json").write_text(dump({k: dict(v) for k, v in d.items()}), encoding="utf-8")
    meta = {"schema": SCHEMA, "built_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
            "matches": len(A["ms"]), "players": len(A["pids"]), "umpires": len(uids),
            "teams": len(A["teams"]), "venues": len(A["venues"]),
            **meta_extra}
    (out / "meta.json").write_text(dump(meta), encoding="utf-8")
    return meta


# ------------------------------------------------------------------ fixtures
def _minutes(iso: str) -> int:
    return int(datetime.strptime(iso[:16], "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc).timestamp() // 60)


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


# AI training crawlers and SEO scrapers asked to stay out (honest ones obey). Not here, so they follow the `*` rules (pages yes, /api/ and /data/ no): search engines,
# link-preview bots, and the AI assistants / AI search that fetch a page for a person's question (ChatGPT-User, OAI-SearchBot, Claude-User, Claude-SearchBot, PerplexityBot, Perplexity-User).
# Google's renderer is the exception: every page draws its numbers from /data/ after /api/gate, so with those blocked it sees only the load error (search and the AdSense review).
# Its group allows both and no other /api/ route; the data files are served noindex. A crawler that matches its own group ignores `*`.
AI_CRAWLERS = ("GPTBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "CCBot", "Google-Extended", "Bytespider", "Amazonbot", "Applebot-Extended", "Meta-ExternalAgent", "FacebookBot", "cohere-ai", "Diffbot", "ImagesiftBot", "omgili", "Timpibot",
               "SemrushBot", "AhrefsBot", "MJ12bot", "DotBot", "DataForSeoBot", "PetalBot")


def tipster_report_paths(now: datetime, first: str = "2026-11-02") -> list[str]:
    """One page per finished week (Monday, India time) and month of the tipster reports, from the first full week of data."""
    ist = now + timedelta(hours=5, minutes=30)
    day = datetime.strptime(first, "%Y-%m-%d")
    today = datetime(ist.year, ist.month, ist.day)
    out: list[str] = []
    while day + timedelta(days=7) <= today:
        out.append(f"/blog/tipster-report-week-{day:%Y-%m-%d}")
        day += timedelta(days=7)
    y, m = 2026, 11
    while (y, m) < (ist.year, ist.month):
        out.append(f"/blog/tipster-report-month-{y}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def journal_paths() -> list[str]:
    """The Fancy Journal index plus every Markdown story in site/content/blog (slug is the frontmatter value, else the filename)."""
    root = Path(__file__).resolve().parents[2] / "site" / "content" / "blog"
    paths = ["/blog", "/blog/tipster-report-week", "/blog/tipster-report-month"]  # the two reports that are always live (built in the browser from settled tips)
    paths += tipster_report_paths(datetime.now(timezone.utc))
    for file in sorted(root.glob("*.md")) if root.is_dir() else []:
        text = file.read_text(encoding="utf-8")
        found = re.search(r"^slug:\s*[\"']?([^\"'\n]+)", text, re.M)
        paths.append(f"/blog/{(found.group(1) if found else file.stem).strip()}")
    return paths


def journal_dates() -> dict[str, str]:
    """Each Markdown story's path and the day it last changed (`updated`, else `previewUpdated`, else `date`), for the sitemap."""
    root = Path(__file__).resolve().parents[2] / "site" / "content" / "blog"
    out: dict[str, str] = {}
    for file in sorted(root.glob("*.md")) if root.is_dir() else []:
        head = file.read_text(encoding="utf-8").split("\n---", 1)[0]
        slug = re.search(r"^slug:\s*[\"']?([^\"'\n]+)", head, re.M)
        for key in ("updated", "previewUpdated", "date"):
            found = re.search(rf"^{key}:\s*[\"']?(\d{{4}}-\d{{2}}-\d{{2}})", head, re.M)
            if found:
                out[f"/blog/{(slug.group(1) if slug else file.stem).strip()}"] = found.group(1)
                break
    return out


def build_sitemap(out: Path, A: dict, names: dict[str, str], site_url: str, fixtures: list[dict] | None = None) -> int:
    """sitemap.xml + robots.txt next to the site (real paths such as /player/<id>: the app uses path routes)."""
    if not site_url:
        return 0
    base = site_url.rstrip("/")
    urls = [f"{base}/{p}" for p in ("", "props", "fancy", "leagues", "players", "umpires", "teams", "competitions", "trends", "odds", "glossary", "about", "pair")]
    top = sorted(range(len(A["pids"])), key=lambda i: -A["pstat"][A["pids"][i]]["n"])[:3000]
    urls += [f"{base}/player/{A['pids'][i]}" for i in top]  # by permanent id: a position moves between builds
    uids = A.get("uids") or []
    ustat = A.get("ustat") or {}
    utop = sorted(range(len(uids)), key=lambda i: -ustat.get(uids[i], {}).get("n", 0))[:800]
    urls += [f"{base}/umpire/{i}" for i in utop]
    cnt = Counter(m["event"] for m in A["ms"] if m["event"])
    urls += [f"{base}/league/{A['events'].index(e)}" for e, c in cnt.most_common(400) if c >= 20]
    tcnt = Counter()
    for m in A["ms"]:
        for t in m["teams"]:
            tcnt[(t, m["gender"])] += 1
    urls += [f"{base}/team/{A['team_ix'][k]}" for k, c in tcnt.most_common(800) if c >= 10]
    vix = {v: i for i, v in enumerate(A.get("venues") or [])}
    vcnt = Counter(m.get("venue") or "?" for m in A.get("ms") or [])
    urls += [f"{base}/venue/{vix[v]}" for v, c in vcnt.most_common(400) if c >= 8 and v in vix]
    urls += [f"{base}/fixture/{f['id']}" for f in fixtures or []]
    urls += [f"{base}{p}" for p in journal_paths()]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    dated = {f"{base}{p}": d for p, d in journal_dates().items()}
    body = "".join(f"<url><loc>{u}</loc><lastmod>{dated.get(u, today)}</lastmod></url>" for u in urls)
    root = out.parent
    (root / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + body + "</urlset>", encoding="utf-8")
    (root / "robots.txt").write_text(
        "User-agent: Twitterbot\nAllow: /\n\n"
        "User-agent: facebookexternalhit\nAllow: /\n\n"
        "User-agent: Facebot\nAllow: /\n\n"
        "User-agent: WhatsApp\nAllow: /\n\n"
        + "".join(f"User-agent: {bot}\nDisallow: /\n\n" for bot in AI_CRAWLERS)
        + "User-agent: Googlebot\nUser-agent: Google-InspectionTool\nAllow: /\nAllow: /api/gate\nDisallow: /api/\n\n"
        + f"User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /data/\nSitemap: {base}/sitemap.xml\n",
        encoding="utf-8",
    )
    return len(urls)


def _unscheduled_priced(vb_dir: Path | None, rows: list[dict], now: datetime | None = None, *, coverage: tuple[int, int] | None = None) -> list[dict]:
    """Stop-gap fixture rows for archived matches the schedule has no row for: an upcoming game, or a priced Test still in the 6-day window.

    The schedule page drops a Test at stumps; the archive still has the fixture the books priced, so the rail can show it until the next scrape
    (or the keep window ends). Same two sides within 14 hours (6 days for a Test) is the same match. A Test with a result goes a day after it ended (``cricket_site.testend``),
    one at stumps with no result keeps its 6 days.

    The status says only what the archive knows. A match not started is ``Upcoming``; one with a result in its archived fixture is ``Completed``, a Test included; any other
    that has started is ``Started``, never ``Live``: the books say when a match begins, not whether play is on, and a match the schedule and the live feed do not
    list has no score to show. ``Live`` is the schedule's word (``source: "src"``) alone.
    """
    if not vb_dir:
        return []
    now = now or datetime.now(timezone.utc)
    now_min = now.timestamp() // 60
    held = [(frozenset((_side(r["a"]), _side(r["b"]))), _minutes(r["start"]), 6 * 24 * 60 if r["fmt"] in ("Test", "FC") else 14 * 60, r.get("gender") == "female") for r in rows]  # a Test is priced day by day: any day is the same match
    sched = [(r, r["a"], r["b"], _minutes(r["start"]) * 60, r.get("gender") == "female") for r in rows if r["fmt"] not in ("Test", "FC")]  # for a name no side key joins (``find_scheduled``)
    withdrawn = set(json.loads((UNTRACKED.parent / "withdrawn_fixtures.json").read_text(encoding="utf-8")))
    out = []
    archived_starts: list[tuple[frozenset[str], int, int, str, dict]] = []
    richness: dict[int, int] = {}  # id(row) -> lines held by the archive file its page opens
    first_file: dict[int, str] = {}  # id(row) -> the file the row was made from
    for f in sorted((vb_dir.parent / "archive").glob("*/*.json")):
        if f.stem in withdrawn:
            continue
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            a, b = re.split(r"\s+vs\s+", d["match"], maxsplit=1, flags=re.I)
            a, b = youth_sides(a, b, d.get("competition"))  # a file written before the tag was added to the grouping still pairs with its U19 schedule row
            start = d["start_utc"]
            mins = _minutes(start)
        except (ValueError, KeyError, TypeError, OSError):
            continue
        pair = frozenset((_side(a), _side(b)))
        fx = d.get("fixture") or {}
        women = fx.get("gender") == "female" if fx.get("gender") else match_gender(a, b, d.get("competition")) == "female"
        if any(same_pair(pair, k) and abs(mins - m) < w and (g or not women) for k, m, w, g in held):
            continue  # a match marked as the women's is never the men's row of the same two sides; an unmarked one may be either
        fmt = fx.get("fmt") or next((x["fmt"] for x in d.get("lines", []) if x.get("fmt")), "") or series_fmt(d.get("competition"))
        if fmt == "Test" and one_day(d.get("competition")):
            fmt = "ODI"  # saved before the reader knew this competition is one-day; saved files are never rewritten, so it is read right here
        if fmt not in ("Test", "FC") and find_scheduled(a, b, mins * 60, women, sched, d.get("competition")) is not None:
            continue  # the schedule lists this match under the names it uses (the book said "Bangla Tigers v Royal Champs" for United Tigers v Royal Desert Champions): one fixture, not two
        if coverage and coverage[0] <= mins <= coverage[1] and not (fx.get("result") or "").strip():
            if fmt not in ("Test", "FC") or not fx or mins > now_min:
                continue  # the checked schedule covers this start; preserve a previously linked multi-day match
        keep_min = 6 * 24 * 60 if fmt in ("Test", "FC") else 24 * 60
        if mins > now_min:
            if fx:
                continue  # already linked to a schedule row; the upcoming stop-gap is only for a match the page has not reached yet
        elif _minutes((fx.get("start") or start)[:16] + "Z") < now_min - keep_min:
            continue  # counted from the start the row publishes (the fixture's), the clock the data guard uses; the books' start can be hours later
        elif fmt in ("Test", "FC") and (end := testend.end_of(d)) and testend.gone(end, now):
            continue  # it has a result and ended more than a day ago; its fixture page opens from the archive
        if mins > now_min:
            status = "Upcoming"
        elif (fx.get("result") or "").strip():
            status = "Completed"
        else:
            status = "Started"  # the books priced it and its start has passed; nothing says it is in play (that is the schedule's or the live feed's word, and neither lists it)
        public_start = (fx.get("start") or start)[:16] + "Z"
        public_pair = frozenset((_side(fx.get("a") or a), _side(fx.get("b") or b)))
        gender = fx.get("gender") or ("female" if women else "male")
        public_min = _minutes(public_start)
        window = keep_min if fmt in ("Test", "FC") else 14 * 60
        # Old archive files can price the same unscheduled match on either side of UTC midnight.
        held_lines = len(d.get("lines") or []) + len(d.get("fancy") or [])
        kept = next((x for k, m, w, g, x in archived_starts if gender == g and same_pair(public_pair, k) and abs(public_min - m) < max(w, window)), None)
        if kept is not None:  # one match filed under two spellings: one row, with the format either file knows, opening the file with the most lines
            kept["fmt"] = kept["fmt"] or fmt
            if "archive_id" in kept and held_lines > richness[id(kept)]:
                kept["archive_id"], richness[id(kept)] = f.stem, held_lines
            continue
        row = {"start": public_start, "fmt": fmt, "gender": gender,
               "a": fx.get("a") or a.strip(), "b": fx.get("b") or b.strip(), "venue": fx.get("venue") or "",
               "series": fx.get("series") or "", "status": status, "result": fx.get("result") or "", "source": "books"}
        # Stamps from the archive file let the builder rebuild a scorecard after the schedule row ages off.
        if fx.get("match_id"):
            row["match_id"] = fx["match_id"]
        if fx.get("url"):
            row["url"] = fx["url"]
        if not fx:
            row["archive_id"], richness[id(row)] = f.stem, held_lines
            first_file[id(row)] = f.stem
        archived_starts.append((public_pair, public_min, window, gender, row))
        out.append(row)
    for row in out:
        # Base names for a book's nicknames, so the sides have a team and a logo. The page is then found by the archive file's id, which the new names need not spell.
        names = base_sides(row["a"], row["b"], row["fmt"])
        if names == (row["a"], row["b"]) and row.get("archive_id") == first_file.get(id(row)):
            row.pop("archive_id", None)
        else:
            row["a"], row["b"] = names
    return out


def _schedule_row_for_card(r: dict) -> dict:
    """Shape expected by ``_completed_fixture_card`` / ``_completed_base_card`` from a fixture or stop-gap row."""
    return {
        "start_utc": r.get("start") or r.get("start_utc") or "",
        "match_id": r.get("match_id") or "",
        "format": r.get("fmt") or r.get("format") or "",
        "gender": r.get("gender") or "",
        "team_a": r.get("a") or r.get("team_a") or "",
        "team_b": r.get("b") or r.get("team_b") or "",
        "venue": r.get("venue") or "",
        "status": r.get("status") or "",
        "result": r.get("result") or "",
        "url": r.get("url") or "",
    }


def _store_matches(data_dir: Path, month: str) -> list[dict]:
    """The store's matches for one month. Local import: the builder stays usable without the dataset package installed."""
    from cricket_data.store import Store

    return Store(data_dir).read("matches", month)


def _store_balls(data_dir: Path, month: str, cache: dict) -> dict[str, list[dict]]:
    """The stored ball-by-ball of one month, by match id (read once per build)."""
    from cricket_data.store import Store

    if ("balls", month) not in cache:
        by_match: dict[str, list[dict]] = {}
        for r in Store(data_dir).read("balls", month):
            by_match.setdefault(r["match_id"], []).append(r)
        cache["balls", month] = by_match
    return cache["balls", month]


def _how_out(how: str) -> dict:
    """A card row's dismissal fields; nothing when it is unknown, never a guessed "not out"."""
    return {"out": how != "not out" and how not in NOT_A_WICKET, "dismissal": how} if how else {}


def _base_final_by_identity(row: dict, data_dir: Path, zpath: Path | None, cache: dict) -> dict | None:
    """A Base card for a row the schedule never linked, found by exact identity and then validated like any other.

    Only a candidate id comes from the store (the same day, both sides, the same gender and format, exactly one match). The card
    is built by ``_completed_base_card``, which re-checks the date, the sides, the gender, the format, a complete pair of innings
    and a winner with a margin, so a wrong candidate cannot publish a card. A fixture the source never scraped still has a score
    authority when Base has it.
    """
    if zpath is None or not zpath.is_file():
        return None
    day = (row.get("start_utc") or "")[:10]
    pair = frozenset((_side(row.get("team_a") or ""), _side(row.get("team_b") or "")))
    if len(day) != 10 or len(pair) != 2:
        return None
    month = day[:7]
    if month not in cache:
        try:
            cache[month] = _store_matches(data_dir, month)
        except (OSError, ValueError, KeyError):
            cache[month] = []
    fmt = {"ODM": "ODI"}.get(row.get("format") or "", row.get("format") or "")
    hits = [m for m in cache[month]
            if m.get("date") == day and frozenset((_side(m.get("team_a") or ""), _side(m.get("team_b") or ""))) == pair
            and (m.get("gender") or "male") == (row.get("gender") or "male")
            and {"ODM": "ODI"}.get(m.get("match_type") or "", m.get("match_type") or "") == fmt]
    if len(hits) != 1:
        return None
    mid = str(hits[0].get("match_id") or "")
    if not re.fullmatch(r"\d+", mid):
        return None
    try:
        with zipfile.ZipFile(zpath) as z:
            doc = json.loads(z.read(mid + ".json"))
    except (KeyError, OSError, ValueError, zipfile.BadZipFile):
        return None
    parsed = parse_match(mid, doc)
    if not parsed:
        return None
    # The store hit is already unique by date, sides, gender and format. A venue spelling the two sources write differently
    # (The Gabba / Brisbane Cricket Ground) must not make this identity-only path reject a card the direct path would refuse.
    return _completed_base_card({**row, "status": "Completed", "venue": ""}, (parsed, doc.get("info", {}), sheet.from_doc(doc)))


def _attach_completed_cards(rows: list[dict], data_dir: Path, base_finals: dict, zpath: Path | None = None) -> None:
    """Fill ``archivedFinal`` on a finished row that still lacks one: by stamped ``match_id``, then by exact identity in Base.

    A row whose start has passed but whose archive file carries no result is ``Started``; a validated Base card proves the match
    finished, so the row becomes ``Completed`` with its card rather than showing a finished match as started with no score.
    """
    cache: dict = {}
    for r in rows:
        if r.get("archivedFinal") or r.get("status") not in ("Completed", "Started"):
            continue
        sched = _schedule_row_for_card(r)
        card = _completed_fixture_card(data_dir, sched, cache) if sched["match_id"] else None
        if not card and sched["match_id"] and (entry := base_finals.get(sched["match_id"])):
            card = _completed_base_card(sched, entry)
        if not card:
            card = _base_final_by_identity(sched, data_dir, zpath, cache)
        if card:
            r["archivedFinal"] = card
            r["status"] = "Completed"
            if card.get("summary"):
                r["result"] = card["summary"]


_SHORT_SERIES = re.compile(r"^[A-Za-z0-9]{2,5} vs [A-Za-z0-9]{2,5}$")


def _name_series(rows: list[dict]) -> None:
    """The schedule names a match's series by its two sides ("AFG vs ZIM") when the page it came from has no series title. Such a match belongs to the series its siblings (the same two
    sides, within 30 days) carry ("Afghanistan vs Zimbabwe in UAE 2026"), so it sits in the same chip, not a chip of its own."""
    named = [(frozenset((_norm_team(r["a"]), _norm_team(r["b"]))), _minutes(r["start"]), r["series"]) for r in rows if r.get("series") and not _SHORT_SERIES.match(r["series"])]
    for r in rows:
        if not _SHORT_SERIES.match(r.get("series") or ""):
            continue
        pair, mins = frozenset((_norm_team(r["a"]), _norm_team(r["b"]))), _minutes(r["start"])
        near = [(abs(m - mins), name) for k, m, name in named if k == pair and abs(m - mins) <= 30 * 24 * 60]
        if near:
            r["series"] = min(near)[1]


def _drop_ended_tests(rows: list[dict], vb_dir: Path | None, now: datetime) -> list[dict]:
    """A Test the archive says ended more than a day ago is no longer one of the fixtures the site lists (``cricket_site.testend``): the rail then agrees with the book file, which
    stops carrying its lines at the same time. Its fixture page still opens, from the archive; one with no result yet, or not in the archive, is not touched."""
    ends = testend.ended(vb_dir.parent / "archive", now) if vb_dir else []
    if not ends:
        return rows
    gone = [(frozenset(_side(x) for x in re.split(r"\s+vs\s+", m, maxsplit=1, flags=re.I)), start, end) for m, start, end in ends if testend.gone(end, now) and re.search(r"\s+vs\s+", m, re.I)]

    def over(r: dict) -> bool:
        st = testend.parse(r["start"])
        pair = frozenset((_side(r["a"]), _side(r["b"])))
        return r["fmt"] in ("Test", "FC") and bool(st) and any(k == pair and abs(start - st) < testend.TEST_WINDOW for k, start, _ in gone)

    return [r for r in rows if not over(r)]


UNTRACKED = Path(__file__).resolve().parents[2] / "config" / "untracked.json"


def _untracked(path: Path = UNTRACKED) -> tuple[set[str], list[str]]:
    """Formats and series (lower-case substrings) kept in the data and the archive but published as fixtures only while the schedule says they are ``Live``, until the books price enough markets for them (``config/untracked.json``)."""
    try:
        c = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return set(), []
    return set(c.get("formats") or []), [str(x).lower() for x in c.get("series") or []]


def _completed_fixture_card(data_dir: Path, row: dict, cache: dict | None = None) -> dict | None:
    """Restore a completed one-innings-per-side card by stable source ID, never by team/date proximity."""
    mid = row.get("match_id", "")
    if row.get("status") != "Completed" or row["format"] not in ("T20", "ODI", "T10"):
        return None
    if not re.fullmatch(r"[A-Za-z0-9_-]+", mid):
        return None
    rid = "crex-" + mid
    directory = data_dir / "provisional"
    path = directory / (rid + ".json")
    if not path.is_file():
        code = mid.rsplit("-", 1)[-1]
        if not re.fullmatch(r"[A-Z0-9]{2,8}", code):
            return None
        candidates = list(directory.glob("crex-*-" + code + ".json"))
        if len(candidates) != 1:
            return None  # no guess if the source code has competing archive entries
        path = candidates[0]
        rid = path.stem
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(d, dict):
        return None
    a, b = row["team_a"], row["team_b"]
    sides = {_side(a): a, _side(b): b}
    raw = d.get("innings") or []
    archived_format = {"ODM": "ODI"}.get(d.get("match_type"), d.get("match_type"))  # presentation only
    try:
        same_day = abs((date.fromisoformat(d.get("date", "")) - date.fromisoformat(row["start_utc"][:10])).days) <= 1
    except (TypeError, ValueError):
        return None
    if (not same_day or d.get("match_id") != rid or d.get("gender") != row["gender"] or archived_format != row["format"]
            or len(sides) != 2 or {_side(d.get(k, "")) for k in ("team_a", "team_b")} != set(sides)):
        return None
    summary = row.get("result") or ""
    if not _innings_of(raw, sides, _washed_out(summary)):
        return None
    if not summary:
        winner, margin = sides.get(_side(d.get("winner", ""))), d.get("result_margin") or ""
        if d.get("result") != "win" or not winner or not re.fullmatch(r"[1-9]\d* (?:runs?|wickets?)", margin):
            return None
        summary = f"{winner} won by {margin}"
    players = {k: [] for k in sides}
    for p in d.get("players", []):
        k = _side(p.get("team", ""))
        if k in sides and p.get("player"):
            players[k].append(p)
    deliveries = [] if all(i.get("card") for i in raw) else _store_balls(data_dir, d["date"][:7], {} if cache is None else cache).get(rid, [])
    full = sheet.scraped_sheet(d, deliveries, _side)
    innings, scores = [], []
    for n, i in enumerate(raw, 1):
        k = _side(i["team"])
        opp = next(x for x in sides if x != k)
        r, w, balls = (i.get(key) for key in ("runs", "wickets", "balls"))
        if not all(type(x) is int and x >= 0 for x in (r, w, balls)) or w > 10 or not balls:
            return None
        overs = balls // 6 + balls % 6 / 10
        batting, bowling = [], []
        place = {row[0]: (at, row[1]) for s in full if _side(s["t"]) == k for at, row in enumerate(s["bat"])}
        for p in players[k]:
            m = _int_getter(p)
            how = place.get(p["player"], (0, ""))[1]
            if m("balls") or m("runs") or (how and how != "not out"):  # run out without facing is still a wicket
                batting.append({"name": p["player"], "id": p.get("source_player_id", ""), "team": sides[k],
                                "runs": m("runs"), "balls": m("balls"), "fours": m("fours"), "sixes": m("sixes"),
                                "sr": 100 * m("runs") / m("balls") if m("balls") else None, **_how_out(how)})
        batting.sort(key=lambda x: place.get(x["name"], (len(place), ""))[0])
        for p in players[opp]:
            m = _int_getter(p)
            bb = m("balls_bowled")
            if bb:
                bowling.append({"name": p["player"], "id": p.get("source_player_id", ""), "team": sides[opp],
                                "overs": bb // 6 + bb % 6 / 10, "conceded": m("runs_conceded"),
                                "wickets": m("wickets"), "econ": 6 * m("runs_conceded") / bb})
        xi = [{"name": p["player"], "id": p.get("source_player_id", "")} for p in players[k]]
        if len(xi) != 11 or len({p["id"] for p in xi if p["id"]}) != 11:
            xi = []  # incomplete data cannot announce a playing XI
        innings.append({"n": n, "team": sides[k], "runs": r, "wkts": w, "overs": overs,
                        "batters": batting, "bowlers": bowling, "xi": xi})
        scores.append({"name": sides[k], "runs": r, "wkts": w, "overs": overs, "display": f"{r}/{w}"})
    return {"status": "final", "archivedSummary": True, "start": row["start_utc"], "fmt": row["format"],
            "summary": summary, "teams": scores, "card": innings}



def _washed_out(summary: str) -> bool:
    return bool(re.search(r"\bno result\b|\babandon", summary or "", re.I))


def _innings_of(raw, sides: dict, washed_out: bool) -> bool:
    """Are these the innings of this match: one by each side, or for a washed-out match as far as it got."""
    if not isinstance(raw, list) or not all(isinstance(i, dict) for i in raw):
        return False
    teams = [_side(i.get("team", "")) for i in raw]
    return len(set(teams)) == len(teams) and set(teams) <= set(sides) and (len(teams) == 2 or (washed_out and len(teams) == 1))


def _reconciled_links(data_dir: Path) -> list[tuple[str, str]]:
    """(schedule id, official id) of the matches the reconcile step saw arrive (``data/reconcile_log.csv``), only where the scraped scorecard and the official one agree on the
    winner and on every player compared. Without this a finished match loses its scorecard the day its official record replaces the scraped one."""
    path = data_dir / "reconcile_log.csv"
    if not path.is_file():
        return []
    with path.open(encoding="utf-8", newline="") as fh:
        return sorted({(r["provisional_id"][5:], r["canonical_id"]) for r in csv.DictReader(fh)
                       if r["provisional_id"].startswith("crex-") and r["winner_ok"] == "true" and r["player_mismatches"] == "0" and r["players_compared"] not in ("", "0")})


def _verified_base_finals(data_dir: Path, zpath: Path | None) -> dict:
    """Only checked cross-source links (the hand list first, then the reconcile log); never infer a match by date and teams."""
    path = data_dir / "mappings" / "fixture_base_scorecards.csv"
    if zpath is None:
        return {}
    pairs = []
    if path.is_file():
        with path.open(encoding="utf-8", newline="") as fh:
            pairs = [(r["schedule_match_id"], r["base_match_id"]) for r in csv.DictReader(fh)]
    by_hand = {a for a, _ in pairs} | {b for _, b in pairs}
    pairs += [(a, b) for a, b in _reconciled_links(data_dir) if a not in by_hand and b not in by_hand]
    if not pairs:
        return {}
    schedules = Counter(a for a, _ in pairs)
    bases = Counter(b for _, b in pairs)
    out = {}
    with zipfile.ZipFile(zpath) as archive:
        for a, b in pairs:
            if schedules[a] != 1 or bases[b] != 1 or not re.fullmatch(r"\d+", b):
                continue
            try:
                doc = json.loads(archive.read(b + ".json"))
                if not isinstance(doc, dict):
                    continue
                parsed = parse_match(b, doc)
            except (KeyError, TypeError, ValueError, zipfile.BadZipFile):
                continue
            if parsed:
                out[a] = (parsed, doc.get("info", {}), sheet.from_doc(doc))
    return out


def _completed_base_card(row: dict, entry: tuple) -> dict | None:
    m, info, card = entry
    if (row["status"] != "Completed" or row["format"] not in ("T20", "ODI", "T10")
            or row["format"] != FORMAT_NAMES[m["fmt"]] or m["date"] != row["start_utc"][:10]
            or info.get("gender") != row["gender"] or m["bpo"] != 6):
        return None
    a, b = row["team_a"], row["team_b"]
    sides = {_side(a): a, _side(b): b}
    venue = _norm_team(row.get("venue") or "")
    base_venue = _norm_team(m["venue"])
    ar = m["innings"]
    limit = INN_LEN[m["fmt"]] * 6
    washed_out = m["res"] == 2
    # A row built from the archive carries no venue: the two sides, the day, the gender and the format already name the match,
    # and everything below still has to validate before a card is published.
    if (not base_venue or (venue and not venue.startswith(base_venue)) or len(sides) != 2
            or {_side(t) for t in m["teams"]} != set(sides) or not _innings_of(ar, sides, washed_out)
            or any(not 0 < i["balls"] <= limit or not 0 <= i["wkts"] <= 10 for i in ar)):
        return None
    schedule_result = row.get("result", "").strip()
    if washed_out:
        if schedule_result and not _washed_out(schedule_result):
            return None
        summary = schedule_result or "No result"
    else:
        outcome = info.get("outcome") or {}
        margin = outcome.get("by") or {}
        winner = sides.get(_side(m["winner"]))
        if (ar[0]["balls"] != limit and ar[0]["wkts"] != 10) or not winner or len(margin) != 1 or m["dls"]:
            return None
        metric, number = next(iter(margin.items()))
        if metric not in ("runs", "wickets") or type(number) is not int or number < 1:
            return None
        winning_innings = next(i for i in ar if _side(i["team"]) == _side(winner))
        losing_innings = next(i for i in ar if i is not winning_innings)
        # A qualified, complete finish must support the source's declared result.
        if (winning_innings["runs"] <= losing_innings["runs"]
                or (metric == "runs" and (winning_innings is not ar[0] or winning_innings["runs"] - losing_innings["runs"] != number
                                         or (ar[1]["balls"] != limit and ar[1]["wkts"] != 10)))
                or (metric == "wickets" and (winning_innings is not ar[1] or 10 - winning_innings["wkts"] != number))):
            return None
        if schedule_result and not re.search(rf"\bwon by {number} {metric.rstrip('s')}s?$", schedule_result, re.I):
            return None
        summary = f"{winner} won by {number} {metric.rstrip('s') if number == 1 else metric}"
    people = {pid: name for name, pid in (info.get("registry") or {}).get("people", {}).items()}
    innings, scores = [], []
    for i in ar:
        team, opp = sides[_side(i["team"])], sides[_side(i["opp"])]
        overs = i["balls"] // 6 + i["balls"] % 6 / 10
        outs = next(({row[0]: row[1] for row in s["bat"]} for s in card if _side(s["t"]) == _side(i["team"])), {})
        batting = [{"name": people[pid], "team": team, "runs": v["r"], "balls": v["b"],
                    "fours": v["f"], "sixes": v["s"], "sr": 100 * v["r"] / v["b"] if v["b"] else None,
                    **_how_out(outs.get(people[pid], ""))}
                   for pid, v in sorted(i["bat"].items(), key=lambda x: x[1]["o"]) if pid in people]
        bowling = [{"name": people[pid], "team": opp, "overs": v["bb"] // 6 + v["bb"] % 6 / 10,
                    "conceded": v["rc"], "wickets": v["w"], "econ": 6 * v["rc"] / v["bb"] if v["bb"] else None}
                   for pid, v in i["bowl"].items() if pid in people]
        innings.append({"n": i["no"], "team": team, "runs": i["runs"], "wkts": i["wkts"],
                        "overs": overs, "batters": batting, "bowlers": bowling, "xi": []})
        scores.append({"name": team, "runs": i["runs"], "wkts": i["wkts"], "overs": overs,
                       "display": f"{i['runs']}/{i['wkts']}"})
    # the elevens the official record names, both sides, so the Preview tab has them; the innings carry none (official short names must not settle a priced player as left out)
    named = {_side(k): v for k, v in (info.get("players") or {}).items() if isinstance(v, list)}
    squads = [{"team": sides[k], "players": [{"id": "", "name": n} for n in named[k]], "complete": True, "kind": "confirmed"}
              for k in sides if len(named.get(k, ())) >= 11]
    return {"status": "final", "archivedSummary": True, "archiveSource": "cricsheet",
            "start": row["start_utc"], "fmt": row["format"], "teams": scores, "card": innings, "summary": summary,
            **({"squads": squads} if squads else {})}


def build_fixtures(data_dir: Path, vb_dir: Path | None, team_ix: dict, now: datetime | None = None, *, base_zip: Path | None = None) -> list[dict]:
    """Fixtures and start times come from Source A's schedule only (data/fixtures/upcoming.csv).

    The bookmaker feed is for odds: books serve different regions, so its start times and team labels are not trustworthy as a
    schedule. The one exception is a match the books already price that the schedule page has not reached yet (it lists about 10 days
    ahead): the archive (``value_bets/archive``, ``fixture`` still null) gives it a stop-gap row so its props show up, and the
    schedule's own row replaces that as soon as it appears."""
    rows = []
    p = data_dir / "fixtures" / "upcoming.csv"
    base_finals = _verified_base_finals(data_dir, base_zip)
    card_cache: dict = {}
    if p.exists():
        with p.open(encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                rows.append({"start": r["start_utc"], "fmt": r["format"], "gender": r["gender"], "a": r["team_a"],
                             "b": r["team_b"], "venue": r.get("venue", ""), "series": r.get("series", ""),
                             "status": r.get("status", ""), "result": r.get("result", ""), "source": "src"})
                card = _completed_fixture_card(data_dir, r, card_cache)
                if not card and (entry := base_finals.get(r["match_id"])):
                    card = _completed_base_card(r, entry)
                if card:
                    rows[-1]["archivedFinal"] = card
                    rows[-1]["result"] = card["summary"]
    _name_series(rows)
    now = now or datetime.now(timezone.utc)
    coverage = None
    try:
        since, through = p.with_name("coverage.txt").read_text(encoding="utf-8").split()
        coverage = (_minutes(since), _minutes(through))
    except (OSError, ValueError):
        pass
    rows += _unscheduled_priced(vb_dir, rows, now, coverage=coverage)
    _attach_completed_cards(rows, data_dir, base_finals, base_zip)
    rows = _drop_ended_tests(rows, vb_dir, now)
    skip_fmt, skip_series = _untracked()
    rows = [r for r in rows if (r.get("status") == "Live" and r.get("source") == "src") or (r["fmt"] not in skip_fmt and not any(x in (r.get("series") or "").lower() for x in skip_series))]  # a match in play is always listed
    out, seen = [], set()
    canon = {(_norm_team(t), gg): t for (t, gg) in team_ix}
    for r in sorted(rows, key=lambda r: r["start"]):
        key = (r["start"][:10], frozenset((_side(r["a"]), _side(r["b"]))), r["gender"])
        if key in seen:
            continue
        seen.add(key)
        g = 1 if r["gender"] == "female" else 0
        for side in ("a", "b"):
            n = canon.get((_norm_team(one_team(r[side])), g))
            r[side + "_ix"] = team_ix.get((n, g), -1) if n else -1
        r["id"] = r.pop("archive_id", None) or f"{r['start'][:10]}-{_slug(r['a'])}-v-{_slug(r['b'])}"
        out.append(r)
    return out


# ------------------------------------------------------------------ prop hunter snapshot
BET_FIELDS = ["match", "start_utc", "start_ist", "format", "gender", "market", "selection", "player_matched_as", "line", "side",
              "best_odds", "best_source", "fair_odds", "edge_pct", "kelly_quarter_stake_pct", "confidence", "why", "notes",
              "rain_risk"]


def _public_id(match_id: str) -> str:
    """Provisional matches are published as prov-…, whatever the scraper called them."""
    return re.sub(r"^crex-", "prov-", match_id)


def _public(obj):
    """Book sources are published under the book's own name (the pipeline's source key names the feed it came through)."""
    return json.loads(json.dumps(obj).replace("moviodds_bet365", "bet365"))


def build_props(vb_dir: Path | None) -> dict:
    """Small snapshot of the value-bets output (the site also reads the live file from GitHub at view time)."""
    out = {"generated_at_utc": "", "generated_at_ist": "", "value_bets": [], "recent_alerts": [], "sources": {}, "stats": {}}
    if not vb_dir:
        return out
    latest = vb_dir / "value_bets_latest.json"
    if latest.exists():
        d = json.loads(latest.read_text(encoding="utf-8"))
        out.update(generated_at_utc=d.get("generated_at_utc", ""), generated_at_ist=d.get("generated_at_ist", ""),
                   sources=d.get("sources", {}), stats=d.get("stats", {}))
        out["value_bets"] = [{k: v.get(k) for k in BET_FIELDS} for v in d.get("value_bets", [])]
    hist = vb_dir / "alerts_history.jsonl"
    if hist.exists():
        from cricket_data import quarantine  # local import: keeps the parser usable standalone

        rows = []
        for n, x in enumerate(hist.read_text(encoding="utf-8").splitlines(), 1):
            if not x.strip():
                continue
            try:
                rows.append(json.loads(x))
            except ValueError as e:  # a line cut off by an interrupted write is one lost alert, not a failed build
                quarantine.add("alerts_history", f"line {n}", e)
        out["recent_alerts"] = rows[-60:]
    return _public(out)


def build_lines(vb_dir: Path | None) -> dict:
    """Bookmaker / exchange player lines (value_bets/out/book_lines.json); the site also reads the live file from GitHub at view time."""
    f = vb_dir / "book_lines.json" if vb_dir else None
    if f and f.exists():
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            return _public({"generated_at_utc": d.get("generated_at_utc", ""), "lines": d.get("lines", []), "events": d.get("events", []), "fancy": d.get("fancy", []), "moves": d.get("moves", []), **({"price_moves": d["price_moves"]} if d.get("price_moves") else {})})
        except ValueError:
            pass  # a half-written file must not fail the site build
    return {"generated_at_utc": "", "lines": [], "events": [], "fancy": [], "moves": []}


# ------------------------------------------------------------------ main
def build(zpath: Path, data_dir: Path, out: Path, vb_dir: Path | None = None, workers: int = 4,
          geo_path: Path | None = None, people_path: Path | None = None, photos: bool = False, site_url: str = "",
          crex_cache: Path | None = None) -> dict:
    canonical = parse_zip(zpath, workers)
    names = player_names(zpath)
    remembered, stock = source_memory() if photos else ([], set())
    scraped = provisional_people(data_dir, names)
    cx = crex_cached(crex_cache, canonical, names, load_cricinfo(people_path), scraped, remembered, stock) if photos else {"p": {}, "t": {}, "l": {}, "w": {}, "names": {}, "index": {"players": [], "teams": []}}
    if cx["index"]["players"]:
        add_checked_source_profiles(cx, data_dir)
    ident, review, cover = link_identity(cx, names, vb_dir, data_dir, stock, Counter(p for m in canonical for p in m.get("xi", [])))
    pdoc = profiles.build_json(profiles.load(data_dir), ident["s"])  # role / batting hand / bowling style per player, from data/profiles (fetched by cricket_site.profiles)
    pairs = head_to_head(canonical)  # named batter v bowler records; reads the delivery pairs apply_matchups then drops
    phases = phase_records(canonical)  # career powerplay / middle / death records, batting and bowling
    apply_matchups(canonical, pdoc)  # batter vs pace/spin + bowler vs LHB/RHB from profile style/hand
    prov, pstat = load_provisional(data_dir, canonical, cx["names"])
    apply_matchups(prov, pdoc)  # the same split for scraped matches with checked ball-by-ball
    geo = _load_geo(geo_path)
    venue_aliases: dict[str, list[str]] = {}
    if people_path:
        # Optional base registers sit beside people.csv in the site cache. Group grounds by
        # register id before assembly so their matches share one venue row and one page.
        vcanon, venue_aliases = registers.canonical_venues(
            [m["venue"] for m in canonical + prov], people_path.parent / "venues.csv", people_path.parent / "venue_names.csv")
        if vcanon:
            for m in canonical + prov:
                m["venue"] = vcanon.get(m["venue"], m["venue"])
            for old, new in vcanon.items():
                old_key, new_key = _norm_venue(old), _norm_venue(new)
                if old_key in geo and new_key not in geo:
                    geo[new_key] = geo[old_key]
    A = assemble(canonical, prov, geo, load_days(data_dir), pairs, phases)
    if venue_aliases:
        vix = {v: i for i, v in enumerate(A["venues"])}
        A["venueAliases"] = {v: sorted(names) for v, names in venue_aliases.items() if v in vix}
    if people_path:
        # Extra spellings from the people register are search aliases, never identity links.
        # An alias that already means another player is left out (the register has many
        # initials-and-surname variants such as "A Patel").
        reg_aliases = registers.people_aliases(people_path, people_path.parent / "names.csv")
        owner: dict[str, set[str]] = defaultdict(set)
        for pid, nm in names.items():
            owner[fold_name(nm)].add(pid)
        for pid, entry in scraped.items():
            owner[fold_name(entry["name"])].add(pid)
        for pid, vals in A["aliases"].items():
            for nm in vals:
                owner[fold_name(nm)].add(pid)
        for pid, vals in reg_aliases.items():
            if pid not in A["pix"]:
                continue
            for nm in vals:
                key = fold_name(nm)
                if key and owner.get(key, set()) - {pid}:
                    continue
                A["aliases"][pid].add(nm)
                owner[key].add(pid)
    names = {**{p: v["name"] for p, v in scraped.items()}, **names}  # a player only scraped matches know (Base has not named him) shows the scorecard's name, never his eight-hex id
    newest = max((m["date"] for m in canonical), default="")
    newest_prov = max((m["date"] for m in prov), default="")
    meta = write(out, A, names, {
        "newest_base": newest, "provisional_matches": len(prov), "newest_provisional": newest_prov,
        "provisional_included": bool(prov), "provisional_rows_unlinked": pstat["rows_unlinked"],
        "provisional_ball_data_short": pstat.get("deliveries_short", 0),
        "provisional_rows_linked": pstat.get("rows_linked_by_crex", 0),
        "identity_linked": len(ident["s"]), "identity_review": len(review), "profiles": len(pdoc["p"]), **cover,
        "zip_matches": len(canonical)}, load_cricinfo(people_path))
    (out / "identity.json").write_text(json.dumps(ident, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (out / "profiles.json").write_text(json.dumps(pdoc, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    if review:
        (out / "identity_review.json").write_text(json.dumps(review, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")  # for the job summary; not deployed
    else:
        (out / "identity_review.json").unlink(missing_ok=True)
    fx = build_fixtures(data_dir, vb_dir, A["team_ix"], base_zip=zpath)
    (out / "fixtures.json").write_text(json.dumps(fx, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    build_sitemap(out, A, names, site_url, fx)
    if photos:
        keep = set(A["pids"])
        # The day's crex_match.json cache freezes `t`. Re-match every Base side in the assembled index so a kit
        # (e.g. Afghanistan → Y) is not omitted when the cache predates that side appearing in bat/bowl rows.
        fill_team_ids(cx, A["teams"])
        (out / "photos.json").write_text(json.dumps({"p": faces(cx, keep, stock), "t": cx["t"], "l": cx.get("l", {})}, separators=(",", ":")), encoding="utf-8")
        (out / "crex_index.json").write_text(json.dumps(cx["index"], separators=(",", ":")), encoding="utf-8")  # for assets_sync; not deployed
        # full names for wide layouts: our names are initials plus surname ("P Rathnayake"); the source lists the full name for every linked player
        full = {pid: ca_display_name(nm) for _cid, nm, pid in cx["index"]["players"] if pid in keep and nm}
        (out / "names.json").write_text(json.dumps(full, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (out / "props.json").write_text(json.dumps(build_props(vb_dir), separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    (out / "lines.json").write_text(json.dumps(build_lines(vb_dir), separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    # Hourly board totals for priced gaps Source A missed (optional; empty stub when absent).
    board_src = vb_dir / "board_scores.json" if vb_dir else None
    if board_src and board_src.exists():
        try:
            (out / "board_scores.json").write_text(board_src.read_text(encoding="utf-8"), encoding="utf-8")
        except OSError:
            pass
    else:
        (out / "board_scores.json").write_text(
            json.dumps({"generated_at_utc": "", "source": "board", "matches": []}, separators=(",", ":")), encoding="utf-8")
    return meta


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--zip", required=True, help="Base all_json.zip")
    ap.add_argument("--data", default="data")
    ap.add_argument("--out", default="site/public/data")
    ap.add_argument("--value-bets", default="value_bets/out")
    ap.add_argument("--geo", default="value_bets/mappings/venue_geo.csv", help="venue -> country (optional)")
    ap.add_argument("--people", default="", help="Base register people.csv (also reads the name/venue files beside it; optional)")
    ap.add_argument("--photos", action="store_true", help="look up player photos on Wikidata (needs --people)")
    ap.add_argument("--site-url", default="", help="public base URL: enables sitemap.xml and robots.txt")
    ap.add_argument("--crex-cache", default="", help="directory caching the Source A/Wikidata matching for the day")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args(argv)
    meta = build(Path(a.zip), Path(a.data), Path(a.out), Path(a.value_bets), a.workers, Path(a.geo), Path(a.people) if a.people else None, a.photos and bool(a.people), a.site_url, Path(a.crex_cache) if a.crex_cache else None)
    print(json.dumps(meta))
    return 0


if __name__ == "__main__":
    sys.exit(main())
