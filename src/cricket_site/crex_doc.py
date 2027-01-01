"""Source A deliveries (``data/balls``) -> a Base-shaped match document, so ``parse.parse_match`` reads them unchanged.

Only the fields the parser uses are produced: per-delivery batter / non-striker / bowler names, runs, extras
(wides, noballs, legbyes, byes, penalty) and wickets. Names are the scorecard's, so ``registry`` (name -> player
id) decides which players the site knows.

The scorecard rules of a scraped match live here too: which innings are the match (a super over is not one),
and whether the stored deliveries are complete enough to read anything from.
"""
from __future__ import annotations

from collections import Counter, defaultdict

MULTI_DAY_TYPES = {"Test", "MDM", "FC"}
EXTRA_KEY = {"wd": "wides", "nb": "noballs", "lb": "legbyes", "b": "byes", "pen": "penalty"}


def _side(name: str) -> str:
    return "".join(ch for ch in (name or "").lower() if ch.isalnum())


def match_innings(d: dict) -> list[dict]:
    """A scraped scorecard's innings that are the match itself, in the order played. A limited-overs match has one a
    side: what a side bats after that is a super over, which counts for nothing here."""
    inns = d.get("innings") or []
    if d.get("match_type") in MULTI_DAY_TYPES:
        return inns
    first: dict[str, dict] = {}
    for i in inns:
        first.setdefault(_side(i.get("team", "")), i)
    return list(first.values())


def without_super_overs(d: dict) -> dict:
    """``d`` with player rows that count the match's own innings only. Scraped rows add a super over's runs, balls,
    wickets and catches to the match figures, so each figure is read again from the card rows of the match's innings.
    ``d`` itself when there was no super over, or when the card rows that would show the split were not kept."""
    main = match_innings(d)
    if len(main) == len(d.get("innings") or []) or not all((i.get("card") or {}).get("bat") for i in main):
        return d
    got = card_figures(main)
    return {**d, "players": [{**p, **{k: got[p["source_player_id"]][k] for k in FIGURES}} if p.get("source_player_id") else p
                             for p in d.get("players") or []]}


FIGURES = ("runs", "balls", "fours", "sixes", "balls_bowled", "runs_conceded", "wickets", "catches", "stumpings", "run_outs")


def card_figures(innings: list[dict]) -> defaultdict[str, Counter]:
    """What each player (by source id) did in these innings, from the card rows; counted as the scraper counts it."""
    from cricket_data.crex_scorecard import (  # keeps the parser usable standalone
        CAUGHT,
        CAUGHT_BOWLED,
        RUN_OUT,
        STUMPED,
        _batter,
        _bowler,
    )

    out: defaultdict[str, Counter] = defaultdict(Counter)
    for i in innings:
        card = i.get("card") or {}
        for b in map(_batter, card.get("bat") or []):
            out[b.pid].update(runs=b.runs, balls=b.balls, fours=b.fours, sixes=b.sixes)
            if b.code == CAUGHT and b.fielders:
                out[b.fielders[0]]["catches"] += 1
            elif b.code == CAUGHT_BOWLED:
                out[b.bowler]["catches"] += 1
            elif b.code == STUMPED and b.fielders:
                out[b.fielders[0]]["stumpings"] += 1
            elif b.code == RUN_OUT:
                for pid in b.fielders:
                    out[pid]["run_outs"] += 1
        for w in map(_bowler, card.get("bowl") or []):
            out[w.pid].update(balls_bowled=w.balls, runs_conceded=w.runs, wickets=w.wickets)
    return out


def _penalty_runs(inn: dict) -> int:
    """The card's penalty runs: ``extras`` reads byes.legbyes.wides.noballs.penalty."""
    f = str((inn.get("card") or {}).get("extras") or "").split(".")
    return int(f[4]) if len(f) > 4 and f[4].isdigit() else 0


def tape_pairs(d: dict, parsed: list[dict]) -> list[tuple[dict, dict]] | None:
    """Each parsed innings of the stored deliveries beside the scorecard innings it is, or None when the deliveries are
    not the whole match: an innings is missing, or its runs, wickets or balls are not the card's. Penalty runs are on no
    delivery, so a tape that is short by exactly those is whole. A card with no innings cannot contradict the tape."""
    card = [i for i in match_innings(d) if i.get("runs") or i.get("balls") or i.get("wickets")]
    if not card:
        return [(t, {}) for t in parsed]
    left: defaultdict[str, list[dict]] = defaultdict(list)
    for t in parsed:
        left[_side(t["team"])].append(t)
    pairs = []
    for i in card:
        mine = left.get(_side(i.get("team", "")))
        if not mine:
            return None
        t = mine.pop(0)
        off = i.get("runs") is not None and i["runs"] - t["runs"] not in (0, _penalty_runs(i))
        if off or i.get("wickets") not in (None, t["wkts"]) or i.get("balls") not in (None, t["balls"]):
            return None
        pairs.append((t, i))
    return None if any(left.values()) else pairs


def _award(delivery: dict, runs: int) -> None:
    delivery["runs"]["extras"] += runs
    delivery["runs"]["total"] += runs
    extras = delivery.setdefault("extras", {})
    extras["penalty"] = extras.get("penalty", 0) + runs


def balls_doc(rows: list[dict], info: dict) -> dict:
    """``rows``: stored delivery rows of one match (string values). ``info``: the Base-style ``info`` block. In a
    limited-overs match (``info["match_type"]`` says which) a third or later innings is a super over."""
    by_inn: dict[int, list[dict]] = {}
    for r in rows:
        by_inn.setdefault(int(r["innings"]), []).append(r)
    innings = []
    for no in sorted(by_inn):
        deliveries = sorted(by_inn[no], key=lambda r: int(r["seq"]))
        overs: dict[int, list[dict]] = {}
        held, dl = 0, None  # penalty runs awarded between balls: Base keeps them on a delivery, never as one of their own
        for r in deliveries:
            bat, extra, total = int(r["bat_runs"]), int(r["extra_runs"]), int(r["total"])
            g = r.get  # rows saved before the *_name columns existed still convert (by Source A id, so no site players)
            if r["extra_type"] == "pen" and str(g("legal")) == "0":
                held += extra
                continue
            striker = g("striker_name") or r["striker"]
            dl = {"batter": striker, "bowler": g("bowler_name") or r["bowler"],
                  "non_striker": g("non_striker_name") or r["non_striker"] or striker,
                  "runs": {"batter": bat, "extras": extra, "total": total}}
            if r["extra_type"] in EXTRA_KEY:
                dl["extras"] = {EXTRA_KEY[r["extra_type"]]: extra}
            elif r["extra_type"].startswith("nb+"):  # byes off a no-ball: one run is the no-ball, the rest are byes
                dl["extras"] = {"noballs": 1, EXTRA_KEY[r["extra_type"][3:]]: extra - 1}
            if str(g("non_boundary")) == "1":
                dl["runs"]["non_boundary"] = True
            if held:
                _award(dl, held)
                held = 0
            score = str(g("score") or "").split("/")[0]
            if score.isdigit():  # the source's running score: right even where a ball's own runs are short
                dl["score"] = int(score)
            if r["wicket"] == "1":
                dl["wickets"] = [{"player_out": g("dismissed_name") or r["dismissed"] or striker,
                                  "kind": r["dismissal"] or "caught"}]
            overs.setdefault(int(r["over"]), []).append(dl)
        if held and dl:
            _award(dl, held)
        innings.append({"team": deliveries[0].get("team_name", ""),
                        "overs": [{"over": o, "deliveries": overs[o]} for o in sorted(overs)]})
        if no > 2 and info.get("match_type") and info["match_type"] not in MULTI_DAY_TYPES:
            innings[-1]["super_over"] = True
    return {"info": info, "innings": innings}
