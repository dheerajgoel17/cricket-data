"""Ball-by-ball (Base JSON) -> per-innings batting/bowling rows, partnerships and match-market aggregates.

Rules baked in here (see docs/SITE.md):
* balls faced exclude wides; a boundary four excludes `non_boundary` runs; sixes are batter runs == 6
* bowler wickets exclude run outs, retired and obstructing the field; "retired hurt" is never a wicket
* bowler `kd` is six counts in KINDS 1–6 order (bowled, caught, c&b, lbw, stumped, hit wicket)
* `fow` / `fowb` are the innings score and legal balls at each recorded wicket (parallel; worm markers)
* runs conceded = batter runs + wides + no-balls + penalty runs (byes / leg byes excluded), as in data/players
* penalty runs count in team totals, over totals and partnerships
* batting position = order in which a batter first appears at the crease (striker or non-striker)
* super-over innings are ignored
"""
from __future__ import annotations

import math
import re

# T20 = T20 + T20I, ODI = ODI + 50-over List A, Test = Tests only, FC = domestic multi-day ("MDM"): first-class is its own format and never counts as a Test.
# The Hundred (5-ball overs), T10 and 60-over are their own formats so their numbers never leak into T20/ODI.
FORMATS = {"T20": 0, "IT20": 0, "ODI": 1, "ODM": 1, "Test": 2, "T10": 4, "MDM": 6}
HUNDRED, T10, O60, FC = 3, 4, 5, 6
FORMAT_NAMES = ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"]
MULTI_DAY_FMTS = (2, FC)
INN_LEN = {0: 20, 1: 50, HUNDRED: 20, T10: 10, O60: 60}  # scheduled overs; Test (2) and FC use the result/overs rule instead
BOWLER_WICKETS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}
# counts packed on a bowling spell (`kd`): one slot per BOWLER_WICKETS kind, same order as KINDS[1:7]
BOWL_KIND_ORDER = ("bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket")
NOT_A_WICKET = {"retired hurt", "retired not out"}
KINDS = ["", "bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket", "run out",
         "retired out", "obstructing the field", "other", "retired hurt"]
KIND_CODE = {k: i for i, k in enumerate(KINDS)}
# DRS / umpire review decisions on a delivery (`info` review block). Unknown strings are dropped.
REVIEW_DECISIONS = ("struck down", "upheld", "technical failure")
REVIEW_CODE = {k: i for i, k in enumerate(REVIEW_DECISIONS)}
OFFICIAL_KEYS = ("umpires", "tv_umpires", "reserve_umpires", "match_referees")
# innings array layout (all ints, then the top-scorer player indices). `ov` (cumulative runs at the end of each
# completed over) is a parallel column on matches.json, not packed here: it is variable-length.
INN_FIELDS = ["team", "runs", "wkts", "balls", "f4", "f6", "n30", "n50", "n100", "n10", "nsd", "nduck",
              "ho", "mc", "ts", "ex", "ro", "mw", "mb", "md", "b100", "b50", "mp", "wk"]
PROG_BALLS = (10, 20, 30, 50, 75, 100, 150)  # a batter's runs after this many balls faced (`pr`): the data behind "30 off 20, how often does he reach 50" (a Test innings runs on to 150 and beyond)
INN_STATS = tuple(INN_FIELDS[1:])  # everything after team; compact rows insert opp between team and these
OVERS_QUAL = 0.8  # T20/ODI summary markets: void unless 80% of the scheduled overs were bowled in BOTH innings
# 1-based inclusive over ranges: powerplay / middle / death. Test/FC have none. Keep equal to engine/phase-splits.js.
PHASE_WINDOWS = {
    0: ((1, 6), (7, 15), (16, 20)),        # T20
    1: ((1, 10), (11, 40), (41, 50)),      # ODI
    HUNDRED: ((1, 5), (6, 15), (16, 20)),  # first 25 balls
    T10: ((1, 3), (4, 7), (8, 10)),
    O60: ((1, 12), (13, 48), (49, 60)),    # 20/60/20 like ODI
}
PHASE_N = 3


def phase_windows(fmt: int):
    """PP / middle / death over ranges for a format index, or None for Test/FC."""
    return PHASE_WINDOWS.get(fmt)


def phase_index(over_no: int, windows) -> int | None:
    """0/1/2 for the phase that 1-based over `over_no` sits in. Overs past death count as death."""
    if not windows or over_no < 1:
        return None
    for i, (a, b) in enumerate(windows):
        if a <= over_no <= b:
            return i
    if over_no > windows[-1][1]:
        return len(windows) - 1
    return None


def _official_ids(officials: dict | None, people: dict, key: str) -> list[str]:
    """Registry ids for one officials list; unknown names are dropped."""
    if not isinstance(officials, dict):
        return []
    out, seen = [], set()
    for nm in officials.get(key) or []:
        pid = people.get(nm) or ""
        if pid and pid not in seen:
            seen.add(pid)
            out.append(pid)
    return out



# Bowling style from profiles (`bowl`): pace vs spin matchup buckets. Unknown / missing style is excluded (never guessed).
PACE_STYLES = frozenset({"RF", "RFM", "RM", "LF", "LFM", "LM"})
SPIN_STYLES = frozenset({"OB", "LB", "SLA", "SLC"})
MATCHUP_KEYS = ("r", "b", "out", "f", "s", "d")  # runs, balls faced, outs, fours, sixes, dots


def style_bucket(style: str | None) -> str | None:
    """'pace' / 'spin' from a profile bowling code, or None when unknown."""
    if not style:
        return None
    if style in PACE_STYLES:
        return "pace"
    if style in SPIN_STYLES:
        return "spin"
    return None


def hand_bucket(hand: str | None) -> str | None:
    """'lhb' / 'rhb' from a profile batting hand, or None when unknown."""
    if hand == "LHB":
        return "lhb"
    if hand == "RHB":
        return "rhb"
    return None


def _empty_mw() -> dict:
    return {k: {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0} for k in ("pace", "spin")}


def _empty_bw() -> dict:
    return {k: {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0} for k in ("lhb", "rhb")}


def _bump(cell: dict, *, runs: int, faced: bool, four: bool, six: bool, out: bool = False) -> None:
    cell["r"] += runs
    if faced:
        cell["b"] += 1
        if runs == 0:
            cell["d"] += 1
    if four:
        cell["f"] += 1
    if six:
        cell["s"] += 1
    if out:
        cell["out"] += 1


def pack_matchup(bucket: dict | None) -> list | None:
    """Fixed [r, b, out, f, s, d] for one pace/spin or lhb/rhb cell; None when empty."""
    if not bucket or not bucket.get("b"):
        return None
    return [bucket.get(k, 0) for k in MATCHUP_KEYS]


def pack_mw(mw: dict | None) -> list | None:
    """[[pace…], [spin…]] or None when neither bucket has balls."""
    if not mw:
        return None
    pace, spin = pack_matchup(mw.get("pace")), pack_matchup(mw.get("spin"))
    if pace is None and spin is None:
        return None
    z = [0, 0, 0, 0, 0, 0]
    return [pace or z, spin or z]


def pack_bw(bw: dict | None) -> list | None:
    """[[lhb…], [rhb…]] or None when neither bucket has balls."""
    if not bw:
        return None
    lhb, rhb = pack_matchup(bw.get("lhb")), pack_matchup(bw.get("rhb"))
    if lhb is None and rhb is None:
        return None
    z = [0, 0, 0, 0, 0, 0]
    return [lhb or z, rhb or z]


def squad_quality(sizes: list[int], lo: int = 9, hi: int = 13) -> int:
    """1 when both sides' named XI looks complete (9-13 players). Anything else (missing list, a half-scraped scorecard, a whole
    15-man squad) is unreliable: "not in the XI" / "in the XI" cannot be trusted, so the site shows N/A instead of DNP / VOID."""
    return int(len(sizes) == 2 and all(lo <= n <= hi for n in sizes))


def kind_code(kind: str) -> int:
    return KIND_CODE.get(kind, KIND_CODE["other"])


# Two feeds' names for one competition, each pair seen on the same matches. `league_key` (crex_assets.py) and `seriesKey` (engine/tournament.js) read them alike,
# so a fixture under either name meets its history.
SAME_COMPETITION = {
    "Men's CWC Challenge League A": "CWC Challenge League",
    "Men's T20 World Cup Asia Sub-Regional Qualifier A": "ICC Men's T20 World Cup Sub Regional Asia Qualifier A",
    "Men's T20 World Cup Asia Sub-Regional Qualifier B": "ICC Men's T20 World Cup Sub Regional Asia Qualifier B",
    "Bhutan T20I Tri-Series": "Bhutan Tri-Nation T20I Series",
    "ODI Tri Series in Pakistan": "Pakistan ODI Tri-Series",
}

# One competition under its sponsors' and divisions' names: its history, records and league page are one. A women's competition keeps its own name.
EVENT_NAMES = {
    "NatWest T20 Blast": "Vitality Blast", "Vitality Blast Men": "Vitality Blast", "T20 Blast": "Vitality Blast",
    "LV= County Championship": "County Championship", "Specsavers County Championship": "County Championship",
    "County Championship Division One": "County Championship", "County Championship Division Two": "County Championship",
    "Royal London One-Day Cup": "One-Day Cup",
    "MiWAY T20 Challenge": "CSA T20 Challenge", "Ram Slam T20 Challenge": "CSA T20 Challenge",
    "The Marsh Cup": "One-Day Cup (Australia)", "Australia Domestic One-Day Cup": "One-Day Cup (Australia)",
    "Marsh Sheffield Shield": "Sheffield Shield",
    **SAME_COMPETITION,
}


# A trophy's divisions ("Syed Mushtaq Ali Trophy Elite", "... Plate") are one competition, like County Championship Division One and Two above.
# `seriesKey` (engine/tournament.js) and `league_key` (crex_assets.py) read a schedule's series name the same way, so the two still meet.
_DIVISION = re.compile(r"(?<= Trophy) (?:Elite|Plate)$")


def one_event(name: str) -> str:
    plain = _DIVISION.sub("", (name or "").strip())
    return EVENT_NAMES.get(plain, plain or name)


def _is_legal(extras: dict) -> bool:
    return "wides" not in extras and "noballs" not in extras


def _balls_in(overs: float) -> int:
    """Balls in an "overs.balls" figure of six-ball overs: 16.3 is 99."""
    return int(overs) * 6 + min(6, round((overs - int(overs)) * 10))


def _cut_known_at_start(fmt: int, overs: float, innings: dict) -> bool:
    """Whether a rain-cut chase's length was already set when it began, told by its opening powerplay: a side that knows of the cut
    plays a shorter one (T20 about 30% of the overs, one-day 20% rounded up to an over). A full-length or over-long one was played
    before the cut. False when there is nothing to tell by: no powerplay, another format, or a cut too small to shorten it."""
    spans = [p for p in innings.get("powerplays") or [] if p.get("type") == "mandatory"]
    if fmt not in (0, 1) or not spans:
        return False
    first = min(spans, key=lambda p: p["from"])
    seen = _balls_in(first["to"]) - _balls_in(first["from"]) + 1
    n = _balls_in(overs) / 6
    most, full = (6 * int(0.3 * n + 0.5) + 2, 36) if fmt == 0 else (6 * math.ceil(round(0.2 * n, 6)), 60)
    return seen < full and seen <= most


def parse_match(mid: str, doc: dict, style_of=None, hand_of=None) -> dict | None:
    """Parse one Base match. Optional ``style_of(bowler_id)`` / ``hand_of(batter_id)`` fill live
    pace/spin and LHB/RHB buckets when profiles are already known; otherwise delivery pairs in
    ``xp`` are joined to profiles at build time (``apply_matchups``)."""
    info = doc.get("info", {})
    fmt = FORMATS.get(info.get("match_type"))
    if fmt is None:
        return None
    ev = info.get("event")
    event = ((ev.get("name") or "") if isinstance(ev, dict) else str(ev or "")).lower()
    overs = info.get("overs") or 0
    if info.get("balls_per_over") == 5 or "hundred" in event:
        fmt = HUNDRED
    elif fmt in (0, 4) and (overs == 10 or "t10" in event):
        fmt = T10
    elif fmt == 1 and (overs == 60 or "60 over" in event or "60-over" in event):
        fmt = O60
    dates = info.get("dates") or []
    if not dates or not info.get("teams") or len(info["teams"]) != 2:
        return None
    people = (info.get("registry") or {}).get("people", {})
    outcome = info.get("outcome") or {}
    bpo = info.get("balls_per_over") or 6
    sched_overs = info.get("overs") or 0
    toss = info.get("toss") or {}
    winner = outcome.get("winner", "")
    docs_innings = [i for i in doc.get("innings", []) if not i.get("super_over")]
    # decided by a weather adjustment: the outcome names a method, or the chase was set a target over fewer overs than the match was scheduled for
    dls = int(bool(outcome.get("method")) or any(0 < ((i.get("target") or {}).get("overs") or 0) < (info.get("overs") or 0) for i in docs_innings))
    if winner:
        res = 0
    elif outcome.get("result") == "tie" or "eliminator" in outcome:
        res = 1
    elif outcome.get("result") == "draw":
        res = 3
    else:
        res = 2  # no result / abandoned
    m = {
        "id": mid, "date": dates[0], "fmt": fmt, "gender": 1 if info.get("gender") == "female" else 0,
        "intl": 1 if info.get("team_type") == "international" else 0,
        "event": one_event((info.get("event") or {}).get("name", "") if isinstance(info.get("event"), dict) else str(info.get("event") or "")),
        "venue": info.get("venue", "") or "", "city": info.get("city", "") or "",
        "teams": list(info["teams"]), "winner": winner, "res": res, "overs": sched_overs, "bpo": bpo,
        "days": len(dates), "dls": dls, "full": int(bool(docs_innings)), "toss_winner": toss.get("winner", ""), "toss_decision": toss.get("decision", ""),
        "pom": list(info.get("player_of_match") or []),
    }
    officials = info.get("officials") or {}
    for key in OFFICIAL_KEYS:
        m[key] = _official_ids(officials, people, key)
    innings, bat, bowl, fld, parts, reviews = [], [], [], [], [], []
    wides = noballs = balls = lbw = bwk = 0
    k = 0
    for inn in doc.get("innings", []):
        if inn.get("super_over"):
            continue
        k += 1
        team = inn.get("team")
        if team not in info["teams"]:
            continue
        opp = info["teams"][1 - info["teams"].index(team)]
        r = _parse_innings(inn, people, bpo, phase_windows(fmt), style_of=style_of, hand_of=hand_of)
        tgt = inn.get("target") if isinstance(inn.get("target"), dict) else None
        runs_tgt = (tgt or {}).get("runs")
        r["tg"] = int(runs_tgt) if isinstance(runs_tgt, (int, float)) and runs_tgt > 0 else None
        overs_tgt = (tgt or {}).get("overs")  # the chase's length as set, "16.3" overs.balls; differs from the format's when rain cut it
        r["tgo"] = overs_tgt if isinstance(overs_tgt, (int, float)) and overs_tgt > 0 else None
        if r["tgo"] is not None and r["tgo"] < sched_overs and not _cut_known_at_start(fmt, r["tgo"], inn):
            r["tgo"] = 0  # cut, but no one target held from the first ball: the chase chart draws nothing
        r["team"], r["opp"], r["no"] = team, opp, k
        innings.append(r)
        wides += r["wides"]
        noballs += r["noballs"]
        balls += r["balls"]
        lbw += r["lbw"]
        bwk += r["bwk"]
        reviews.extend(r["reviews"])
        for p, b in r["bat"].items():
            bat.append({"pid": p, "inn": k, "team": team, "opp": opp, **b})
        for p, b in r["bowl"].items():
            bowl.append({"pid": p, "inn": k, "team": opp, "opp": team, **b})
        for p, b in r["fld"].items():
            fld.append({"pid": p, "inn": k, "team": opp, "opp": team, **b})
        for pt in r["parts"]:
            parts.append({"inn": k, **pt})
    m["innings"] = innings
    m["bat"], m["bowl"], m["fld"], m["parts"] = bat, bowl, fld, parts
    m["reviews"] = reviews
    m["wides"], m["noballs"], m["balls"], m["lbw"], m["bwk"] = wides, noballs, balls, lbw, bwk
    # the named playing XI (registry ids): in the XI but never batting / bowling means player bets on that stat are void
    m["xi"] = [people[n] for names in (info.get("players") or {}).values() for n in names if people.get(n)]
    m["xq"] = squad_quality([len(v) for v in (info.get("players") or {}).values()])
    m["first"] = innings[0]["team"] if innings else ""
    _market_aggregates(m)
    return m


def _tally(phs: dict, key: tuple, *fig: int) -> None:
    """Add one ball's figures (balls, runs, dots, fours, sixes, out) to a player's cell for a side and phase."""
    cell = phs.setdefault(key, [0] * len(fig))
    for i, v in enumerate(fig):
        cell[i] += v


def _parse_innings(inn: dict, people: dict, bpo: int = 6, windows=None, style_of=None, hand_of=None) -> dict:
    pid = lambda n: people.get(n) or ""  # noqa: E731 - unknown registry ids are dropped by the exporter
    B: dict[str, dict] = {}
    W: dict[str, dict] = {}
    F: dict[str, dict] = {}  # fielding credits: catches (a caught-and-bowled is the bowler's) and stumpings
    XP: dict[tuple[str, str], dict] = {}  # (batter name, bowler name) -> matchup cell; joined to profiles at build
    PHS: dict[tuple[int, str, int], list[int]] = {}  # (0 batting / 1 bowling, name, phase) -> _tally cell
    order: list[str] = []
    parts: list[dict] = []
    reviews: list[dict] = []
    runs = wkts = legal = extras = runouts = 0
    wides = noballs = lbw = bwk = 0
    ho = 0
    ov: list[int] = []  # cumulative runs at the end of each completed over (session / first-over markets)
    fow: list[int] = []  # innings score (runs) at each recorded wicket
    fowb: list[int] = []  # legal balls bowled when that wicket fell (exact worm / FOW markers)
    seg = None
    seg_k = 0
    empty_ph = [[0, 0, 0, 0] for _ in windows] if windows else None
    for over in inn.get("overs", []):
        orun = over_legal = 0
        over_rc: dict[str, int] = {}
        over_no = int(over.get("over", 0)) + 1  # Base overs are 0-based; phases are 1-based
        ph_i = phase_index(over_no, windows)
        for dl in over["deliveries"]:
            bt, ns, bw = dl["batter"], dl["non_striker"], dl["bowler"]
            for p in (bt, ns):
                if p not in B:
                    B[p] = {"r": 0, "b": 0, "f": 0, "s": 0, "k": 0, "o": len(order) + 1, "pr": [None] * len(PROG_BALLS),
                            "ph": [row[:] for row in empty_ph] if empty_ph else None,
                            "mw": _empty_mw()}
                    order.append(p)
            rr = dl["runs"]
            ex = dl.get("extras", {})
            tot = rr["total"]
            runs += tot
            orun += tot
            extras += sum(ex.values()) if ex else int(rr.get("extras") or 0)
            if "wides" in ex:
                wides += 1
            if "noballs" in ex:
                noballs += 1
            b = B[bt]
            b["r"] += rr["batter"]
            faced = "wides" not in ex
            if faced:
                b["b"] += 1
                if b["b"] in PROG_BALLS:
                    b["pr"][PROG_BALLS.index(b["b"])] = b["r"]
            four = rr["batter"] == 4 and not rr.get("non_boundary")
            six = rr["batter"] == 6
            if four:
                b["f"] += 1
            if six:
                b["s"] += 1
            if ph_i is not None and b.get("ph"):
                cell = b["ph"][ph_i]
                cell[0] += rr["batter"]
                if faced:
                    cell[1] += 1
                if four:
                    cell[2] += 1
                if six:
                    cell[3] += 1
            w = W.setdefault(bw, {"w": 0, "rc": 0, "bb": 0, "md": 0, "kd": [0] * len(BOWL_KIND_ORDER), "bw": _empty_bw()})
            conceded = rr["batter"] + ex.get("wides", 0) + ex.get("noballs", 0) + ex.get("penalty", 0)
            w["rc"] += conceded
            over_rc[bw] = over_rc.get(bw, 0) + conceded
            leg = _is_legal(ex)
            if leg:
                w["bb"] += 1
                legal += 1
                over_legal += 1
            if ph_i is not None:  # for the batter a ball is faced (no wides) and runs are his own; for the bowler it is legal and runs are those he conceded
                _tally(PHS, (0, bt, ph_i), faced, rr["batter"], faced and not rr["batter"], four, six, 0)
                _tally(PHS, (1, bw, ph_i), leg, conceded, leg and not conceded, four, six, 0)
            rev = dl.get("review")
            if isinstance(rev, dict):
                dec = REVIEW_CODE.get((rev.get("decision") or "").strip().lower())
                uid = pid(rev.get("umpire") or "")
                if dec is not None and uid:
                    reviews.append({
                        "umpire": uid, "decision": dec,
                        "umpires_call": bool(rev["umpires_call"]) if "umpires_call" in rev else None,
                        "batter": pid(rev.get("batter") or "") or "",
                        "type": (rev.get("type") or "") or "",
                    })
            # partnership segment
            pair = frozenset((bt, ns))
            if seg is not None and seg["pair"] != pair:  # pair changed without a wicket (retirement): close it
                parts.append(_close(seg, pid, None, 0))
                seg = None
            if seg is None:
                seg = {"pair": pair, "k": seg_k, "w": wkts + 1, "runs": 0, "balls": 0, "ra": {}}
                seg_k += 1
            seg["runs"] += tot
            if "wides" not in ex:
                seg["balls"] += 1
            seg["ra"][bt] = seg["ra"].get(bt, 0) + rr["batter"]
            ended = False
            bowler_out = False
            for wk in dl.get("wickets", []):
                kind = wk["kind"]
                out = wk["player_out"]
                if kind in NOT_A_WICKET:
                    if seg is not None:
                        parts.append(_close(seg, pid, out, kind_code(kind), counted=False))
                        seg = None
                    continue
                wkts += 1
                if ph_i is not None:
                    _tally(PHS, (0, out, ph_i), 0, 0, 0, 0, 0, 1)
                    if kind in BOWLER_WICKETS:
                        _tally(PHS, (1, bw, ph_i), 0, 0, 0, 0, 0, 1)
                fow.append(runs)
                fowb.append(legal)  # balls so far this innings (legal deliveries), including this ball when it was legal
                if kind == "run out":
                    runouts += 1
                if kind in ("caught", "caught and bowled", "stumped"):
                    names = [f["name"] for f in wk.get("fielders") or [] if f.get("name")] or ([bw] if kind == "caught and bowled" else [])
                    for nm in names[:1]:
                        c = F.setdefault(nm, {"ct": 0, "st": 0})
                        c["st" if kind == "stumped" else "ct"] += 1
                if out in B:
                    B[out]["k"] = kind_code(kind)
                if kind in BOWLER_WICKETS:
                    w["w"] += 1
                    w["kd"][BOWL_KIND_ORDER.index(kind)] += 1
                    bwk += 1
                    if kind == "lbw":
                        lbw += 1
                    if out == bt:
                        bowler_out = True
                if seg is not None and not ended:
                    parts.append(_close(seg, pid, out, kind_code(kind)))
                    seg = None
                    ended = True
            # batter–bowler pair for build-time profile join (style/hand from profiles, not ball-tracking)
            xp = XP.setdefault((bt, bw), {"r": 0, "b": 0, "out": 0, "f": 0, "s": 0, "d": 0})
            _bump(xp, runs=rr["batter"], faced=faced, four=four, six=six, out=bowler_out)
            bt_id, bw_id = pid(bt), pid(bw)
            if style_of and bt_id and bw_id:
                sk = style_bucket(style_of(bw_id))
                if sk and b.get("mw"):
                    _bump(b["mw"][sk], runs=rr["batter"], faced=faced, four=four, six=six, out=bowler_out)
            if hand_of and bt_id and bw_id:
                hk = hand_bucket(hand_of(bt_id))
                if hk and w.get("bw"):
                    _bump(w["bw"][hk], runs=rr["batter"], faced=faced, four=four, six=six, out=bowler_out)
        ho = max(ho, orun)
        if over_legal >= bpo:  # only a completed over is a session checkpoint; a partial last over stays in `runs`
            ov.append(runs)
            if len(over_rc) == 1:  # a maiden: a completed over whose bowler conceded nothing (byes and leg byes are not the bowler's)
                bw, rc = next(iter(over_rc.items()))
                if rc == 0:
                    W[bw]["md"] += 1
    if seg is not None:
        parts.append(_close(seg, pid, None, 0))
    bat = {}
    for p, v in B.items():
        i = pid(p)
        if not i:
            continue
        bat[i] = {**v, "mw": pack_mw(v.get("mw"))}
    bowl = {}
    for p, v in W.items():
        i = pid(p)
        if not i:
            continue
        bowl[i] = {**v, "bw": pack_bw(v.get("bw"))}
    xp = {(pid(bt), pid(bw)): cell for (bt, bw), cell in XP.items() if pid(bt) and pid(bw)}
    phs = {(side, pid(name), k): fig for (side, name, k), fig in PHS.items() if pid(name)}
    return {"bat": bat, "bowl": bowl, "fld": {pid(p): v for p, v in F.items() if pid(p)},
            "xp": xp, "phs": phs,
            "parts": [p for p in parts if p], "runs": runs, "wkts": wkts, "balls": legal, "ho": ho, "ex": extras, "ro": runouts, "ov": ov, "fow": fow, "fowb": fowb,
            "wides": wides, "noballs": noballs, "lbw": lbw, "bwk": bwk, "reviews": reviews,
            "declared": bool(inn.get("declared")), "order": [pid(p) for p in order]}


def _close(seg: dict, pid, out: str | None, kind: int, counted: bool = True) -> dict | None:
    """Close a partnership. `out` is who was dismissed (None = innings ended / still together)."""
    ids = sorted(pid(p) for p in seg["pair"])
    if len(ids) != 2 or not all(ids):
        return None
    a, b = ids
    outid = pid(out) if out else ""
    who = 1 if outid == a else 2 if outid == b else 0
    if not counted:  # retired hurt: the stand ended without a wicket
        who = 0
    ra = {pid(p): v for p, v in seg["ra"].items()}
    return {"a": a, "b": b, "open": 1 if seg["k"] == 0 else 0, "w": seg["w"], "runs": seg["runs"],
            "balls": seg["balls"], "ra": ra.get(a, 0), "rb": ra.get(b, 0), "x": who, "kd": kind}


def pack_inn(inn: dict) -> list:
    """One compact innings row: team, opp, INN_STATS, tops. `ov` is stored beside the innings list, not in it."""
    return [inn["team"], inn.get("opp", ""), *[inn.get(k) for k in INN_STATS], inn.get("tops") or []]


def _market_aggregates(m: dict) -> None:
    mc_by: dict[str, int] = {}
    mw_by: dict[str, int] = {}
    top_all = 0
    for inn in m["innings"]:
        sc = [v["r"] for v in inn["bat"].values()]
        inn["f4"] = sum(v["f"] for v in inn["bat"].values())
        inn["f6"] = sum(v["s"] for v in inn["bat"].values())
        inn["n30"] = sum(30 <= s < 50 for s in sc)
        inn["n50"] = sum(50 <= s < 100 for s in sc)
        inn["n100"] = sum(s >= 100 for s in sc)
        inn["n10"] = sum(s >= 10 for s in sc)
        inn["nsd"] = sum(1 <= s <= 9 for s in sc)  # single digits: ducks (dismissed for 0) are NOT single-digit
        inn["nduck"] = sum(1 for v in inn["bat"].values() if v["r"] == 0 and v["k"] and v["k"] != KIND_CODE["retired hurt"])
        inn["ts"] = max(sc) if sc else 0
        inn["mc"] = max((v["rc"] for v in inn["bowl"].values()), default=0)
        inn["mw"] = max((v["w"] for v in inn["bowl"].values()), default=0)
        inn["mb"] = max((v["b"] for v in inn["bat"].values()), default=0)
        inn["md"] = sum(v.get("md", 0) for v in inn["bowl"].values())
        inn["b100"] = sum(1 for v in inn["bowl"].values() if (v["rc"] or 0) >= 100)
        inn["b50"] = sum(1 for v in inn["bat"].values() if (v["b"] or 0) >= 50)
        falls = [x for x in (inn.get("fow") or []) if x is not None]
        prev = 0
        best = 0
        for x in falls:
            best = max(best, x - prev)
            prev = x
        inn["mp"] = max(best, (inn.get("runs") or 0) - prev)
        # Wicketkeeper dismissals: only stumpings, the one dismissal type that always belongs to the keeper (catches are
        # credited to a fielder without saying he kept). The card's fielding credits carry them per innings.
        inn["wk"] = sum(int(v.get("st") or 0) for v in (inn.get("fld") or {}).values())
        inn["tops"] = [p for p, v in inn["bat"].items() if v["r"] == inn["ts"] and inn["ts"] > 0]
        top_all = max(top_all, inn["ts"])
        for p, v in inn["bowl"].items():
            mc_by[p] = mc_by.get(p, 0) + v["rc"]
            mw_by[p] = mw_by.get(p, 0) + v["w"]
        for p, v in inn["bat"].items():
            others = [q for q in inn["bat"] if q != p and inn["bat"][q]["r"] == v["r"]]
            v["tb"] = 0 if v["r"] != inn["ts"] or v["r"] == 0 else (2 if others else 1)
    tied = sum(1 for i2 in m["innings"] for w in i2["bat"].values() if w["r"] == top_all and top_all > 0)
    for inn in m["innings"]:
        for v in inn["bat"].values():
            v["mt"] = 0 if v["r"] != top_all or top_all == 0 else (2 if tied > 1 else 1)
    m["mc"] = max(mc_by.values(), default=0)
    m["mw"] = max(mw_by.values(), default=0)
    m["ts"] = top_all
    m["ho"] = max((i["ho"] for i in m["innings"]), default=0)
    m["q"] = qualifies(m)


def _ended_naturally(m: dict, k: int) -> bool:
    """True when innings `k` ended on its own: all out (nine down counts when a full match file shows a win without a weather adjustment: a batter could not bat), or (second innings) the target reached in such a match. Such an innings is complete however few balls it took."""
    i = m["innings"][k]
    if (i.get("wkts") or 0) >= 10:
        return True
    if m.get("res") != 0 or m.get("dls"):
        return False
    if m.get("full") and (i.get("wkts") or 0) == 9:  # a batter unable to bat: the full file says no weather cut the match, so nine down short of the overs is all out
        return True
    return k == 1 and bool(i.get("team")) and i.get("team") == m.get("winner")


def qualifies(m: dict) -> int:
    """Exchange-style validity of match-summary markets (1 valid, 0 void). The 80% rule is for matches cut short from outside (rain, light, a DLS result); an innings that ended naturally is complete."""
    inns = m["innings"]
    if m["fmt"] not in MULTI_DAY_FMTS:
        default = INN_LEN[m["fmt"]]
        overs = m["overs"] if 0 < m["overs"] <= default else default  # a few T20 files carry overs=50: use the format's own length
        sched = overs * m["bpo"]
        need = round(OVERS_QUAL * sched)
        return int(len(inns) >= 2 and all(inns[k]["balls"] >= need or _ended_naturally(m, k) for k in (0, 1)))
    if m["res"] in (0, 1):  # a multi-day match with a result (win or tie)
        return 1
    overs = sum(i["balls"] for i in inns) / m["bpo"]
    need = 300 if m["days"] >= 5 else 200
    return int(overs >= need)
