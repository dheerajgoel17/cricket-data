"""The full scorecard of a finished match in one compact shape, whatever it was read from (stdlib only).

One innings::

    {"t": side, "r": runs, "w": wickets, "b": legal balls,
     "bat":  [[name, how out, runs, balls, fours, sixes, score at the fall, legal balls at the fall]],   # batting order
     "bowl": [[name, legal balls, maidens, runs, wickets]],                                             # bowling order
     "x":    [byes, leg byes, wides, no balls, penalty]  # or the total alone, or None when unknown
     "p":    [[i, runs, balls, j, runs, balls, stand runs, stand balls]],                               # i, j index ``bat``
     "y":    [names that did not bat]}

``how out`` is "" when unknown. ``engine/sheet.js`` turns this into the card the page draws; published as ``sc/NNN.json``.
"""
from __future__ import annotations

from .crex_doc import balls_doc, match_innings
from .parse import BOWLER_WICKETS, NOT_A_WICKET

SHARDS = 256
_EXTRAS = ("byes", "legbyes", "wides", "noballs", "penalty")


def bucket(match_id: str) -> int:
    """Which ``sc/NNN.json`` holds a match (FNV-1a, the same sum as ``engine/sheet.js``)."""
    h = 0x811C9DC5
    for byte in match_id.encode():
        h = ((h ^ byte) * 0x01000193) & 0xFFFFFFFF
    return h % SHARDS


def from_doc(doc: dict) -> list[dict]:
    """Innings of a ball-by-ball document: the official one, or stored deliveries shaped like it by ``balls_doc``."""
    from cricket_data.crex_scorecard import dismissal_text

    info = doc.get("info") or {}
    bpo = int(info.get("balls_per_over") or 6)
    squads = info.get("players") or {}
    out = []
    for inn in doc.get("innings") or []:
        if inn.get("super_over"):
            continue
        team = inn.get("team", "")
        bat: dict[str, list] = {}
        bowl: dict[str, list] = {}
        extras = [0, 0, 0, 0, 0]
        stands: list[dict] = []
        stand: dict | None = None
        runs = wickets = legal = 0

        def batter(name: str, bat: dict = bat) -> list:
            return bat.setdefault(name, [name, "not out", 0, 0, 0, 0, None, None])

        for over in inn.get("overs") or []:
            in_over = charged = 0
            used: set[str] = set()
            for d in over.get("deliveries") or []:
                striker, other, bowler = d["batter"], d["non_striker"], d["bowler"]
                for name in (striker, other):
                    row = batter(name)
                    if row[1] in NOT_A_WICKET:  # back after retiring
                        row[1] = "not out"
                r, ex = d["runs"], d.get("extras") or {}
                scored = d.get("score", runs + r["total"]) - runs
                runs += scored
                for k, key in enumerate(_EXTRAS):
                    extras[k] += ex.get(key, 0)
                me = bat[striker]
                faced = "wides" not in ex
                me[2] += r["batter"]
                me[3] += faced
                me[4] += r["batter"] == 4 and not r.get("non_boundary")
                me[5] += r["batter"] == 6
                w = bowl.setdefault(bowler, [bowler, 0, 0, 0, 0])
                gave = r["batter"] + ex.get("wides", 0) + ex.get("noballs", 0) + ex.get("penalty", 0)
                w[3] += gave
                charged += gave
                used.add(bowler)
                if faced and "noballs" not in ex:
                    w[1] += 1
                    legal += 1
                    in_over += 1
                if stand is None or set(stand["pair"]) != {striker, other}:
                    order = list(bat)
                    stand = {"pair": sorted((striker, other), key=order.index), "runs": 0, "balls": 0, "own": {}}
                    stands.append(stand)
                stand["runs"] += scored
                stand["balls"] += faced
                own = stand["own"].setdefault(striker, [0, 0])
                own[0] += r["batter"]
                own[1] += faced
                for wk in d.get("wickets") or []:
                    kind = wk.get("kind", "")
                    row = batter(wk.get("player_out", ""))
                    stand = None
                    if kind in NOT_A_WICKET:
                        row[1] = kind
                        continue
                    row[1] = dismissal_text(kind, bowler, [f.get("name", "") for f in wk.get("fielders") or []])
                    wickets += 1
                    row[6], row[7] = runs, legal
                    if kind in BOWLER_WICKETS:
                        w[4] += 1
            if in_over >= bpo and len(used) == 1 and not charged:
                bowl[next(iter(used))][2] += 1
        if stands:  # "not out" is a batter still in at the end: anyone else who left without a wicket retired
            for row in bat.values():
                if row[1] == "not out" and row[0] not in stands[-1]["pair"]:
                    row[1] = "retired not out"
        awarded = sum((inn.get("penalty_runs") or {}).values())
        runs += awarded
        extras[4] += awarded
        index = {name: i for i, name in enumerate(bat)}
        partnerships = []
        for s in stands:
            if len(s["pair"]) == 2:
                a, b = s["pair"]
                partnerships.append([index[a], *s["own"].get(a, [0, 0]), index[b], *s["own"].get(b, [0, 0]), s["runs"], s["balls"]])
        sheet = {"t": team, "r": runs, "w": wickets, "b": legal, "bat": list(bat.values()), "bowl": list(bowl.values()),
                 "x": extras, "p": partnerships, "y": [n for n in squads.get(team, []) if n not in bat]}
        if bpo != 6:
            sheet["bpo"] = bpo
        out.append(sheet)
    return out


def _sound_falls(bat: list[list]) -> None:
    """Wickets fall in order: where a later fall has an earlier ball, neither ball is kept (``dropOutOfOrderBalls`` in ``live.js``)."""
    falls = sorted((row for row in bat if row[6] is not None), key=lambda row: (row[6], row[7] or 0))
    kept: list[list] = []
    for row in falls:
        if row[7] is None:
            continue
        bad = False
        while kept and kept[-1][7] > row[7]:
            kept.pop()[7] = None
            bad = True
        if bad:
            row[7] = None
        else:
            kept.append(row)


def from_rows(inn: dict) -> dict:
    """One innings from the scorecard rows a scrape kept (``inn["card"]``): the source's own figures, catchers and all."""
    from cricket_data.crex_scorecard import KIND_OF_CODE, RETIRED, _batter, _bowler, dismissal_text

    card = inn["card"]
    names = card.get("names") or {}
    bat, yet, index = [], [], {}
    for raw in card.get("bat") or []:
        b = _batter(raw)
        if not b.batted:
            if names.get(b.pid):
                yet.append(names[b.pid])
            continue
        how, fall = "not out", (None, None)
        if b.code:
            how = dismissal_text(KIND_OF_CODE.get(b.code, ""), names.get(b.bowler, ""), [names.get(x, "") for x in b.fielders])
            if b.code != RETIRED and b.fow_runs is not None and (inn.get("runs") is None or b.fow_runs <= inn["runs"]):
                fall = (b.fow_runs, b.fow_balls)
        index[b.pid] = len(bat)
        bat.append([names.get(b.pid) or b.pid, how, b.runs, b.balls, b.fours, b.sixes, *fall])
    _sound_falls(bat)
    bowl = [[names.get(w.pid) or w.pid, w.balls, w.maidens, w.runs, w.wickets] for w in map(_bowler, card.get("bowl") or [])]
    extras = str(card.get("extras") or "")
    partnerships = []
    for raw in card.get("partnerships") or []:
        f = str(raw).split(".")
        if len(f) >= 8 and f[0] in index and f[3] in index:
            n = [int(x) if x.isdigit() else 0 for x in f[:8]]
            partnerships.append([index[f[0]], n[1], n[2], index[f[3]], n[4], n[5], n[6], n[7]])
    return {"t": inn.get("team", ""), "r": inn.get("runs"), "w": inn.get("wickets"), "b": inn.get("balls"), "bat": bat, "bowl": bowl,
            "x": [int(x) if x.isdigit() else 0 for x in (extras.split(".") + ["0"] * 5)[:5]] if extras else None,
            "p": partnerships, "y": yet}


def scraped_sheet(d: dict, rows: list[dict] | None, side) -> list[dict]:
    """The sheet of a scraped match: from the scorecard rows it kept, else from its stored deliveries; [] when neither.

    ``side`` folds a team name to its key. From deliveries, a one-innings-a-side match takes its figures and totals from the
    saved scorecard, and "not out" is withdrawn when the deliveries show fewer wickets than the innings had. The catcher is
    not in the deliveries (``c b Bowler``). What the deliveries cannot account for is left out, never guessed: maidens and
    partnerships unless every run, ball and wicket of the innings is there, the fall of wickets unless every ball and wicket is.
    """
    inns = match_innings(d)
    if inns and all(i.get("card") for i in inns):
        return [from_rows(i) for i in inns]
    if not rows:
        return []
    try:
        sheet = from_doc(balls_doc(rows, {"match_type": d.get("match_type")}))
    except (KeyError, TypeError, ValueError):
        return []
    players = [p for p in d.get("players") or [] if p.get("player") and p.get("team")]
    single = len({side(i.get("team", "")) for i in inns}) == len(inns)
    for s in sheet:
        squad = {p["player"]: p for p in players if side(p["team"]) == side(s["t"])}
        batted = {b[0] for b in s["bat"]}
        s["y"] = [name for name in squad if name not in batted]
        stated = next((i for i in inns if side(i.get("team", "")) == side(s["t"]) and (single or i.get("runs") == s["r"])), None)
        whole = bool(stated) and (s["w"], s["b"]) == (stated.get("wickets"), stated.get("balls"))
        accounted = whole and s["r"] == stated.get("runs") and sum(b[2] for b in s["bat"]) + sum(s["x"]) == s["r"]
        if single:
            for b in s["bat"]:
                if p := squad.get(b[0]):
                    figures = [int(p.get(k) or 0) for k in ("runs", "balls", "fours", "sixes")]
                    accounted = accounted and figures[0] == b[2]
                    b[2:6] = figures
            others = {p["player"]: p for p in players if side(p["team"]) != side(s["t"])}
            for w in s["bowl"]:
                if p := others.get(w[0]):
                    w[1], w[3], w[4] = (int(p.get(k) or 0) for k in ("balls_bowled", "runs_conceded", "wickets"))
        if not accounted:
            s["p"] = []
            for w in s["bowl"]:
                w[2] = None
        if not whole:
            for b in s["bat"]:
                b[6] = b[7] = None
        if not (single and stated):
            continue
        if s["w"] != stated.get("wickets"):
            for b in s["bat"]:
                if b[1] == "not out":
                    b[1] = ""
        s["r"], s["w"], s["b"] = stated.get("runs"), stated.get("wickets"), stated.get("balls")
        spare = (s["r"] or 0) - sum(b[2] for b in s["bat"])
        if sum(s["x"]) != spare:  # the deliveries' breakdown does not make the stated total: give the total alone
            s["x"] = spare if spare >= 0 else None
    return sheet
