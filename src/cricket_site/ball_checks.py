"""Is a match's ball by ball whole, and does it agree with itself and with the result?

``problems`` reads one Base-shaped match document (a published one, or ``crex_doc.balls_doc`` output) and, when there is one, the scorecard's innings.
A problem names what is wrong and where; an empty list means nothing here contradicts the deliveries. It proves nothing about who was credited: ``crex_balls.reconcile``
does that against the batters' and bowlers' lines.

    python -m cricket_site.ball_checks --zip all_json.zip [--since 2026-12-20] [--out problems.json]
"""
from __future__ import annotations

import argparse
import json
import zipfile
from collections import Counter
from typing import NamedTuple

MULTI_DAY = {"Test", "MDM", "FC"}
NOT_A_WICKET = {"retired hurt", "retired not out"}
NOT_LEGAL = {"wides", "noballs"}


class Problem(NamedTuple):
    code: str  # teams | over-gap | short-over | ball-sum | wickets | total | margin | unfinished
    innings: int  # 1-based in the order played; 0 = the match
    text: str


def _totals(inn: dict) -> tuple[int, int, int]:
    """(runs with penalty runs, wickets, legal balls) of one innings."""
    runs, wickets, balls = sum((inn.get("penalty_runs") or {}).values()), 0, 0
    for over in inn.get("overs") or []:
        for d in over.get("deliveries") or []:
            runs += d["runs"]["total"]
            balls += not (NOT_LEGAL & set(d.get("extras") or {}))
            wickets += sum(w.get("kind") not in NOT_A_WICKET for w in d.get("wickets") or [])
    return runs, wickets, balls


def _innings_problems(inn: dict, n: int, teams: list, bpo: int) -> list[Problem]:
    found = []
    if teams and inn.get("team") and inn["team"] not in teams:  # rows saved before the team column carry no name
        found.append(Problem("teams", n, f"{inn.get('team')!r} is not a side of this match"))
    overs = inn.get("overs") or []
    numbers = [o.get("over") for o in overs]
    if numbers != list(range(len(overs))):
        missing = sorted(set(range((numbers[-1] if numbers else -1) + 1)) - set(numbers))
        found.append(Problem("over-gap", n, f"overs missing or out of order: {[m + 1 for m in missing][:6]}"))
    miscounted = {int(k) for k in (inn.get("miscounted_overs") or {})}  # an umpire's five- or seven-ball over, as recorded
    for over in overs[:-1]:
        legal = sum(not (NOT_LEGAL & set(d.get("extras") or {})) for d in over.get("deliveries") or [])
        if legal < bpo and over.get("over") not in miscounted:
            found.append(Problem("short-over", n, f"over {over.get('over', 0) + 1} has {legal} legal balls of {bpo}"))
    bad = sum(d["runs"]["total"] != d["runs"].get("batter", 0) + d["runs"].get("extras", 0)
              for over in overs for d in over.get("deliveries") or [])
    if bad:
        found.append(Problem("ball-sum", n, f"{bad} deliveries whose total is not batter runs plus extras"))
    if _totals(inn)[1] > 10:
        found.append(Problem("wickets", n, f"{_totals(inn)[1]} wickets in one innings"))
    return found


def _result_problems(info: dict, innings: list[dict]) -> list[Problem]:
    """The published margin against the deliveries: runs missing or wickets missing show here."""
    outcome = info.get("outcome") or {}
    by, winner = outcome.get("by") or {}, outcome.get("winner")
    if not winner or not by or outcome.get("method") or not innings:
        return []  # no winner, no margin, or a margin the rain rules set
    mine = [_totals(i) for i in innings if i.get("team") == winner]
    theirs = [_totals(i) for i in innings if i.get("team") != winner]
    if not mine or not theirs:
        return [Problem("margin", 0, "a side of the result has no innings")]
    if "runs" in by:
        gap = sum(t[0] for t in mine) - sum(t[0] for t in theirs)
        if gap != by["runs"]:
            return [Problem("margin", 0, f"won by {by['runs']} runs, the deliveries give {gap}")]
    elif "wickets" in by:
        lead = sum(t[0] for t in mine) - sum(t[0] for t in theirs)
        if lead <= 0:
            return [Problem("margin", 0, "won by wickets without passing the other side's runs")]
        if by["wickets"] > 10 - mine[-1][1]:
            return [Problem("margin", 0, f"won by {by['wickets']} wickets, the deliveries show {mine[-1][1]} lost")]
    return []


def problems(doc: dict, card: list[dict] | None = None) -> list[Problem]:
    """``card``: the scorecard's innings (``team``, ``runs``, ``wickets``, ``balls``, ``penalty``) in the order played, when the source states them.
    Penalty runs are on no delivery, so deliveries short by exactly the card's penalty runs agree with it."""
    info = doc.get("info") or {}
    innings = [i for i in doc.get("innings") or [] if not i.get("super_over")]
    teams, bpo = info.get("teams") or [], int(info.get("balls_per_over") or 6)
    found = [p for n, inn in enumerate(innings, 1) for p in _innings_problems(inn, n, teams, bpo)]
    stated = [c for c in card or [] if c.get("runs") is not None]
    if stated:
        seen = Counter()
        named = any(i.get("team") for i in innings)
        for at, c in enumerate(stated):
            side = [i for i in innings if i.get("team") == c.get("team")] if named else innings[at:at + 1]
            turn, seen[c.get("team")] = seen[c.get("team")], seen[c.get("team")] + 1
            turn = turn if named else 0
            if turn >= len(side):
                found.append(Problem("total", 0, f"no deliveries for {c.get('team')}'s innings {turn + 1}"))
                continue
            n, (runs, wickets, balls) = innings.index(side[turn]) + 1, _totals(side[turn])
            for name, said, got in (("runs", c.get("runs"), runs), ("wickets", c.get("wickets"), wickets), ("balls", c.get("balls"), balls)):
                if said is not None and said - got not in (0, (c.get("penalty") or 0) if name == "runs" else 0):
                    found.append(Problem("wickets" if name == "wickets" else "total", n, f"the card says {said} {name}, the deliveries give {got}"))
    else:
        found += _result_problems(info, innings)
    return found


def shortened(doc: dict) -> list[int]:
    """The limited-overs innings (1 or 2) that ended with overs and wickets left: rain, a reduced match, or a chase that was never finished.
    A chase that passed the first innings is not one."""
    info = doc.get("info") or {}
    overs = info.get("overs")
    if info.get("match_type") in MULTI_DAY or not overs:
        return []
    innings = [i for i in doc.get("innings") or [] if not i.get("super_over")]
    bpo = int(info.get("balls_per_over") or 6)
    out = []
    for n, inn in enumerate(innings[:2], 1):
        runs, wickets, balls = _totals(inn)
        chased = n == 2 and runs > _totals(innings[0])[0]
        if balls < overs * bpo and wickets < 10 and not chased:
            out.append(n)
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("--zip", required=True)
    ap.add_argument("--since", default="")
    ap.add_argument("--out")
    args = ap.parse_args(argv)
    checked, flagged, codes = 0, {}, Counter()
    with zipfile.ZipFile(args.zip) as zf:
        for name in zf.namelist():
            if not name.endswith(".json"):
                continue
            doc = json.loads(zf.read(name))
            if str((doc.get("info", {}).get("dates") or [""])[0]) < args.since:
                continue
            checked += 1
            if found := problems(doc):
                flagged[name[:-5]] = [p._asdict() for p in found]
                codes.update({p.code for p in found})
    print(f"{len(flagged)} of {checked} matches have a problem: {dict(codes)}")
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(flagged, fh, indent=1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
