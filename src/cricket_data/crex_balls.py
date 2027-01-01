"""Ball-by-ball from Source A's commentary feed -> one row per delivery, checked against the scorecard.

The match page (summary tab) loads its commentary through ``getBallFeeds``, newest first, a page at a
time as the reader scrolls (the next page is requested with ``lastDocId`` = the oldest event id seen).
``CREXBrowser.capture`` scrolls the real page and collects those responses, so we only ever visit URLs
that $LIVE_SOURCE_BASE's robots.txt allows, at the browser's own pace.

Event kinds (``type``): ``b`` a delivery, ``w`` a wicket card, ``o`` an over summary, ``t`` plain text and
``tm``/``ac``/``pl``/... milestones that we ignore. ``inning`` is 0-based (-1 = pre-match chatter).

Ball codes (``b``): digits = runs off the bat, ``W`` wicket, ``WD`` wide, ``<n>lb`` leg byes, ``<n>b``
byes, ``<n>nb`` no-ball and ``<n>wd`` wide (n = the runs on top of the one extra for the ball itself, so
``4wd`` is five), ``<n>+<m>`` runs run plus overthrows (all off the bat), ``<n>W`` a wicket after n runs. The
number can come after the letters too (``NB6``). ``WDW`` / ``NBW`` are a wicket on a wide or a no-ball, and
``4B+NB`` / ``nbb4`` byes off a no-ball (five runs, one of them the bowler's); an over summary writes the same
as ``wd+W``, ``nb+W``, ``4b+nb``. A four or six run with overthrows (``0+4``) is the batter's runs but not a
boundary (``non_boundary``). ``5P`` is penalty runs: an entry of its own, no delivery. An entry the scorer added
afterwards (``delivery`` -1: a penalty, a missed ball) is filed under over 0; its own over is in ``o``. A code with no rule is never read as a dot ball: ``unknown_codes`` fails the match, and an
over summary that holds one does not correct that ball.
Only the code is used: the running score ``s`` ("111/4") is stamped by the scorer a ball late now and then.
``reconcile`` proves the whole parse against the scorecard, and ``collect`` stores a match only when it does.
"""
from __future__ import annotations

import base64
import gzip
import json
import re
import time
from collections import Counter
from dataclasses import asdict, dataclass, fields
from itertools import zip_longest

from .crex_scorecard import KIND_OF_CODE
from .days import day_rows, teams_of
from .provisional import read_docs

BALL_FIELDS = ("match_key", "innings", "seq", "over", "ball", "legal", "batting_team", "striker", "non_striker",
               "bowler", "bat_runs", "extra_type", "extra_runs", "total", "wicket", "dismissed", "dismissal",
               "score", "text", "team_name", "striker_name", "non_striker_name", "bowler_name", "dismissed_name", "at", "non_boundary")
BALL_COLUMNS = ("match_id", "date") + BALL_FIELDS
FEED_PART = "/getBallFeeds"  # the version in the path (v1/v2/v3) differs from match to match

_CODE = re.compile(r"^(?P<n>\d*)(?P<k>wd|nb|lb|b|pen|p|w)?(?P<m>\d*)$", re.I)  # the number on either side: "4nb", "NB6"
RETIRED_HURT = 11  # a card's dismissal code for a batter who left hurt: off the field, not a wicket
_PLUS = re.compile(r"^(\d+)\+(\d+)$")  # "1+4": one run and four overthrows
_EXTRA_WICKET = re.compile(r"^(wd|nb)\+?w$", re.I)
_NB_BYES = re.compile(r"^(?:(?P<n>\d+)(?P<k>b|lb)\+nb|nb(?P<k2>b|lb)(?P<m>\d+))$", re.I)
_KIND = re.compile(r"^(?:(?P<ro>run out)|(?P<st>st\b)|(?P<lbw>lbw\b)|(?P<cb>c\s*&\s*b\b)|(?P<c>c\b)|(?P<b>b\b)|"
                   r"(?P<hw>hit wicket)|(?P<other>[a-z ]+))", re.I)


@dataclass
class Ball:
    match_key: str
    innings: int  # 1-based
    seq: int  # order within the innings, 1-based, every delivery incl. wides/no-balls
    over: int  # 0-based over number
    ball: int  # legal balls bowled in the over including this one
    legal: int  # 1 if the delivery counts as one of the over's six, else 0 (wide / no-ball)
    batting_team: str = ""
    striker: str = ""
    non_striker: str = ""
    bowler: str = ""
    bat_runs: int = 0
    extra_type: str = ""  # wd | nb | lb | b | pen | nb+b | nb+lb (byes off a no-ball: extra_runs holds both)
    extra_runs: int = 0
    total: int = 0
    wicket: int = 0
    dismissed: str = ""
    dismissal: str = ""
    score: str = ""  # innings score after the ball as Source A stamped it, "111/4"
    text: str = ""  # start of the commentary
    team_name: str = ""  # names come from the scorecard, so they are what the player table and the site use
    striker_name: str = ""
    non_striker_name: str = ""
    bowler_name: str = ""
    dismissed_name: str = ""
    at: int = 0  # Source A event id: epoch milliseconds, the delivery's timestamp (day splits in days.py)
    non_boundary: int = 0  # 1: a four or six run with overthrows, which no scorecard counts as a boundary

    def row(self) -> dict:
        return asdict(self)


def _plain(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "").replace("&nbsp;", " ").replace("&amp;", "&")
    return re.sub(r"\s+", " ", text).strip()


def _read(code: str) -> tuple[int, str, int, bool, bool] | None:
    """(bat_runs, extra_type, extra_runs, legal, wicket) for a ball code with a rule, else None."""
    code = (code or "").strip()
    if both := _EXTRA_WICKET.match(code):
        return 0, both[1].lower(), 1, False, True
    if byes := _NB_BYES.match(code):
        return 0, f"nb+{(byes['k'] or byes['k2']).lower()}", int(byes["n"] or byes["m"]) + 1, False, False
    if plus := _PLUS.match(code):
        code = str(int(plus[1]) + int(plus[2]))
    m = _CODE.match(code)
    if not m or (m.group("n") and m.group("m")):
        return None
    digits = m.group("n") or m.group("m")
    n = int(digits) if digits else None
    k = (m.group("k") or "").lower()
    if k == "wd":
        return 0, "wd", (n or 0) + 1, False, False  # like a no-ball: the number is what came on top of the wide itself
    if k == "nb":
        return n or 0, "nb", 1, False, False  # the number is runs off the bat; the no-ball is one more
    if k in ("pen", "p"):
        return 0, "pen", n if n is not None else 5, False, False
    if k in ("lb", "b"):
        return 0, k, n if n is not None else 1, True, False
    if k == "w":
        return n or 0, "", 0, True, True  # '1W' = a run-out after one run
    return n or 0, "", 0, True, False


def unknown_codes(events: list[dict]) -> list[str]:
    """Delivery codes ``decode`` has no rule for. Each would read as a dot ball, so a tape holding one is not proven."""
    return sorted({c for e in events or [] if isinstance(e, dict) and e.get("type") == "b" and e.get("inning", -1) >= 0
                   if (c := str(e.get("b", "")).strip()) and _read(c) is None})


def decode(code: str) -> tuple[int, str, int, bool, bool]:
    """``_read``, with a code that has no rule as a dot ball (``unknown_codes`` then fails the match)."""
    return _read(code) or (0, "", 0, True, False)


def dismissal_kind(desc: str) -> str:
    """'c D Kulkarni b R Dhawan' -> 'caught', 'run out (X)' -> 'run out', ... ('' if unreadable)."""
    m = _KIND.match(_plain(desc))
    if not m:
        return ""
    for name, label in (("ro", "run out"), ("st", "stumped"), ("lbw", "lbw"), ("cb", "caught and bowled"),
                        ("c", "caught"), ("b", "bowled"), ("hw", "hit wicket")):
        if m.group(name):
            return label
    return (m.group("other") or "").strip().lower()


def _card_kind(card: dict) -> str:
    """A wicket card's dismissal: its words, and where it has none the number the scorecard uses for it."""
    words = card.get("wicketDesc") or card.get("dismissal") or ""
    return dismissal_kind(words) if isinstance(words, str) else KIND_OF_CODE.get(words, "")


def _penalty(code) -> bool:
    return decode(str(code))[1] == "pen"


def _summary_balls(summary: dict) -> list[str]:
    """An over summary's codes, one per delivery (penalty runs are listed among them but are none)."""
    return [t for t in str(summary["rb"]).split(".") if not _penalty(t)]


def _whole_overs(events: list[dict], latest: dict) -> set[tuple]:
    """Overs whose summary lists exactly as many balls as there are cards: every card is a real ball, however it is numbered."""
    cards = Counter((e["inning"], e.get("on")) for e in latest.values() if e["type"] == "b" and not _penalty(e.get("b", "")))
    return {k for k, summary in _summaries(events).items() if len(_summary_balls(summary)) == cards.get(k)}


def _summaries(events: list[dict]) -> dict[tuple, dict]:
    """The newest over summary of each (inning, over)."""
    latest: dict[tuple, dict] = {}
    for e in events or []:
        if isinstance(e, dict) and e.get("type") == "o" and e.get("inning", -1) >= 0 and e.get("rb"):
            k = (e["inning"], e.get("on"))
            if k not in latest or e.get("id", 0) > latest[k].get("id", 0):
                latest[k] = e
    return latest


def _own_over(deliveries: list[dict]) -> list[dict]:
    """Balls the source filed under the next over, moved back to their own.

    The feed can give the end of an over (or all of it) the next over's number. It shows as an over with more than six
    legal balls, begun by one bowler and finished by another, while the over before is short by exactly the first
    bowler's legal balls and holds nobody else's. An injured bowler's over finished by another never looks like that: the
    over before is then whole, and by a third bowler.
    """
    overs: dict[tuple, list[dict]] = {}
    for d in deliveries:
        overs.setdefault((d["inning"], int(d.get("on", 0))), []).append(d)

    def legal(balls: list[dict]) -> int:
        return sum(decode(str(d.get("b", "")))[3] for d in balls)

    moved: dict[int, int] = {}
    for (inning, over) in sorted(overs):
        balls = sorted(overs[inning, over], key=lambda d: (d.get("delivery", 0), d["id"]))
        if not over or legal(balls) <= 6:
            continue
        first = balls[0].get("bf")
        lead = next((i for i, d in enumerate(balls) if d.get("bf") != first), 0)
        before = overs.get((inning, over - 1), [])
        if lead and all(d.get("bf") == first for d in before) and legal(before) + legal(balls[:lead]) == 6:
            moved.update({d["id"]: over - 1 for d in balls[:lead]})
    return [{**d, "on": moved[d["id"]]} if d["id"] in moved else d for d in deliveries]


def _final_codes(events: list[dict], deliveries: list[dict]) -> dict[int, str]:
    """Ball code per delivery id, taken from the over summary's ``rb`` when it covers the over exactly.

    A scorer who corrects a ball ("1" -> "2") updates the over summary but not always the ball card, so
    the summary is the final word. Only used when the summary lists as many balls as the feed has.
    """
    latest = _summaries(events)
    by_over: dict[tuple, list[dict]] = {}
    for d in deliveries:
        if not _penalty(d.get("b", "")):
            by_over.setdefault((d["inning"], d.get("on")), []).append(d)
    out: dict[int, str] = {}
    for k, summary in latest.items():
        tokens = _summary_balls(summary)
        balls = sorted(by_over.get(k, []), key=lambda d: (d.get("delivery", 0), d["id"]))
        if balls and len(tokens) == len(balls):
            out.update({d["id"]: t for d, t in zip(balls, tokens, strict=True) if _read(t) is not None})
    return out


def parse_balls(events: list[dict], key: str = "", scorecard=None, *, summary: bool = True, by_bowler: bool = True) -> list[Ball]:
    """Normalise a captured feed (any order, duplicates and re-entered balls allowed), oldest first.

    ``scorecard`` (a ``crex_scorecard.Scorecard``) supplies the batting order, which makes the
    non-striker exact; without it the non-striker is inferred and may be blank early in an innings.
    ``summary`` and ``by_bowler`` choose between the two readings of an ambiguous feed (see ``prove``).
    """
    latest: dict[tuple, dict] = {}
    for e in events or []:
        if isinstance(e, dict) and "id" in e and e.get("type") in ("b", "w") and e.get("inning", -1) >= 0:
            slot = (e["type"], e["inning"], e.get("delivery") if e["type"] == "b" else e.get("o"), e.get("o"))
            if e["type"] == "b" and e.get("delivery") == -1 and e.get("o"):  # added afterwards: filed under over 0, its own over is in "o"
                e = {**e, "on": int(str(e["o"]).split(".")[0])}
            if slot not in latest or e["id"] > latest[slot]["id"]:
                latest[slot] = e  # a corrected re-entry carries the same delivery number and a newer id
    whole = _whole_overs(events, latest) if summary else set()
    legal: dict[tuple, dict] = {}  # a second legal ball with one number is the scorer's correction under a new delivery number ...
    extras: list[dict] = []
    for e in sorted((e for e in latest.values() if e["type"] == "b"), key=lambda e: e["id"]):
        if decode(str(e.get("b", "")))[3] and e.get("o") and (e["inning"], e.get("on")) not in whole:
            legal[e["inning"], e["o"], e.get("bf", "") if by_bowler else ""] = e  # ... unless another bowler bowled it: the source can number an over's last ball and the next over's first the same
        else:
            extras.append(e)
    deliveries = _own_over(sorted([*legal.values(), *extras], key=lambda e: (e["inning"], e["id"])))
    cards = {(e["inning"], e.get("o")): e for e in latest.values() if e["type"] == "w"}
    codes = _final_codes(events, deliveries) if summary else {}

    names = scorecard.names if scorecard else {}
    teams = scorecard.teams if scorecard else {}
    order = {}
    if scorecard:
        for i, inn in enumerate(scorecard.innings):
            order[i] = [b.pid for b in inn.batters]
    out: list[Ball] = []
    seq: dict[int, int] = {}
    legal_in_over: dict[tuple[int, int], int] = {}
    pair: dict[int, list[str]] = {}
    queue: dict[int, list[str]] = {}
    for e in deliveries:
        inn = e["inning"]
        if inn not in pair:
            pair[inn], queue[inn] = list(order.get(inn, [])[:2]), list(order.get(inn, [])[2:])
        striker, p = e.get("pf", ""), pair[inn]
        if striker and striker not in p:  # not in the order we expected (no card, retired batter back, ...)
            p.append(striker)
            if striker in queue[inn]:
                queue[inn].remove(striker)
            if len(p) > 2:
                p.pop(0)
        non = next((x for x in p if x != striker), "")
        code = codes.get(e["id"], str(e.get("b", ""))).strip()
        bat, ex_type, ex_runs, legal, wicket = decode(code)
        over = int(e.get("on", 0))
        lo = legal_in_over.get((inn, over), 0) + (1 if legal else 0)
        legal_in_over[(inn, over)] = lo
        # a wicket card is numbered like its ball, but on a wide by the legal balls bowled so far: the ball after has the wide's number
        card = (cards.get((inn, f"{over}.{lo}")) if wicket and ex_type == "wd" else None) or cards.get((inn, e.get("o")))
        kind = _card_kind(card) if card else ""
        seq[inn] = seq.get(inn, 0) + 1
        dismissed = ""
        if wicket:
            dismissed = (card or {}).get("player_fkey") or striker
            if dismissed in p:
                p.remove(dismissed)
                while queue[inn] and len(p) < 2:
                    nxt = queue[inn].pop(0)
                    if nxt not in p:
                        p.append(nxt)
        stamp = e.get("id")
        out.append(Ball(match_key=key or e.get("mfkey", ""), innings=inn + 1, seq=seq[inn], over=over, ball=lo,
                        legal=int(legal), batting_team=e.get("bat_team_fkey", ""), striker=striker,
                        non_striker=non, bowler=e.get("bf", ""), bat_runs=bat, extra_type=ex_type,
                        extra_runs=ex_runs, total=bat + ex_runs, wicket=int(wicket), dismissed=dismissed,
                        dismissal=kind if wicket else "", score=e.get("s", ""),
                        text=_plain(e.get("c2") or e.get("c1") or e.get("c") or "")[:200],
                        team_name=teams.get(e.get("bat_team_fkey", ""), ""), striker_name=names.get(striker, ""),
                        non_striker_name=names.get(non, ""), bowler_name=names.get(e.get("bf", ""), ""),
                        dismissed_name=names.get(dismissed, ""),
                        at=int(stamp) if str(stamp).isdigit() else 0,
                        non_boundary=int(bat in (4, 6) and bool(_PLUS.match(code)))))
    return out


def totals(balls: list[Ball]) -> dict[int, dict]:
    """Per-innings sums used by ``reconcile`` and handy for quick checks."""
    t: dict[int, dict] = {}
    for b in balls:
        d = t.setdefault(b.innings, {"runs": 0, "wkts": 0, "legal": 0, "bat": {}, "bowl": {}})
        d["runs"] += b.total
        d["wkts"] += b.wicket
        d["legal"] += b.legal
        s = d["bat"].setdefault(b.striker, [0, 0, 0, 0])  # runs, balls faced, fours, sixes
        for k, v in enumerate(_vec(b)):
            s[k] += v
        w = d["bowl"].setdefault(b.bowler, [0, 0])  # legal balls, runs conceded (byes and leg-byes are not the bowler's)
        w[0] += b.legal
        w[1] += b.total - (b.extra_runs if b.extra_type in ("lb", "b", "pen") else b.extra_runs - 1 if b.extra_type.startswith("nb+") else 0)
    return t


def reconcile(balls: list[Ball], scorecard) -> list[str]:
    """Differences between the deliveries and a ``crex_scorecard.Scorecard`` (empty = proven).

    Messages start with ``innings:`` / ``bat:`` (the parse is wrong or incomplete) or ``bowl:`` (Source A's own
    feed and card sometimes disagree by a ball or a run: a warning, see ``is_hard``).
    """
    issues: list[str] = []
    t = totals(balls)
    if len(t) != len(scorecard.innings):
        issues.append(f"innings: balls {len(t)} vs scorecard {len(scorecard.innings)}")
    for i, inn in enumerate(scorecard.innings, 1):
        d = t.get(i)
        if not d:
            issues.append(f"innings: {i} has no deliveries")
            continue
        for b in inn.batters:
            if not b.balls and not b.runs:
                continue
            got = d["bat"].get(b.pid, [0, 0, 0, 0])
            if got != [b.runs, b.balls, b.fours, b.sixes]:
                issues.append(f"bat: innings {i} {scorecard.names.get(b.pid, b.pid)} {got} vs card "
                              f"{[b.runs, b.balls, b.fours, b.sixes]} (runs, balls, 4s, 6s)")
        for bw in inn.bowlers:
            got = d["bowl"].get(bw.pid, [0, 0])
            if got != [bw.balls, bw.runs]:
                issues.append(f"bowl: innings {i} {scorecard.names.get(bw.pid, bw.pid)} {got} vs card "
                              f"{[bw.balls, bw.runs]} (balls, runs)")
        out = sum(1 for b in inn.batters if b.code and b.code != RETIRED_HURT)
        if d["wkts"] != out:
            issues.append(f"bat: innings {i} wickets {d['wkts']} vs card {out}")
    return issues


def _vec(b: Ball) -> tuple[int, int, int, int]:
    """What a ball adds to its striker's line: runs, balls faced, fours, sixes. A no-ball counts as a ball faced, a wide
    does not; the source's card counts a penalty entry among the striker's balls."""
    boundary = not b.non_boundary
    return (b.bat_runs, 0 if b.extra_type == "wd" else 1, int(boundary and b.bat_runs == 4), int(boundary and b.bat_runs == 6))


def _solve_moves(to_b: dict, to_a: dict, want: tuple, limit: int) -> tuple[int, list[tuple]] | None:
    """Fewest balls to move so that A's line drops by ``want`` (and B's rises by it).

    ``to_b``/``to_a``: balls grouped by their (runs, faced, 4, 6) vector that A faced / that B faced.
    Returns (balls moved, [(vector, net count)]) with a positive count meaning A -> B.
    """
    types = sorted(set(to_b) | set(to_a))
    best: list = [None]

    def rec(i: int, acc: tuple, moved: int, plan: list) -> None:
        if moved > limit or (best[0] and moved >= best[0][0]):
            return
        if i == len(types):
            if acc == want:
                best[0] = (moved, list(plan))
            return
        t = types[i]
        for n in range(-min(len(to_a.get(t, [])), limit), min(len(to_b.get(t, [])), limit) + 1):
            plan.append((t, n))
            rec(i + 1, tuple(a + n * x for a, x in zip(acc, t, strict=True)), moved + abs(n), plan)
            plan.pop()

    rec(0, (0, 0, 0, 0), 0, [])
    return best[0]


def heal(balls: list[Ball], scorecard, limit: int = 4) -> int:
    """Repair the one error Source A's feed makes: a ball credited to the wrong one of the two batters at the crease.

    When exactly two partners' lines are off by equal and opposite amounts against the scorecard, the fewest
    balls (at most ``limit``) are moved between them until both lines match. The pair, the innings total, the
    extras and every partnership are unchanged by such a move. Anything else (a lone line off, three batters,
    no small fix) is left alone for ``reconcile`` to reject. Returns the number of balls moved.
    """
    names = scorecard.names
    moved_total = 0
    for i, inn in enumerate(scorecard.innings, 1):
        mine = [b for b in balls if b.innings == i]
        diffs: dict[str, tuple] = {}
        got = totals(mine).get(i, {"bat": {}})["bat"]
        for b in inn.batters:
            d = tuple(g - w for g, w in zip(got.get(b.pid, [0, 0, 0, 0]), (b.runs, b.balls, b.fours, b.sixes), strict=True))
            if any(d):
                diffs[b.pid] = d
        done: set[str] = set()
        for a in list(diffs):
            for c in list(diffs):
                if a >= c or a in done or c in done or any(x + y for x, y in zip(diffs[a], diffs[c], strict=True)):
                    continue
                ab = {}, {}
                for b in mine:
                    if b.wicket:
                        continue
                    if (b.striker, b.non_striker) == (a, c):
                        ab[0].setdefault(_vec(b), []).append(b)
                    elif (b.striker, b.non_striker) == (c, a):
                        ab[1].setdefault(_vec(b), []).append(b)
                sol = _solve_moves(ab[0], ab[1], diffs[a], limit)
                if not sol:
                    continue
                for vec, n in sol[1]:
                    if n == 0:
                        continue
                    for b in (ab[0][vec][:n] if n > 0 else ab[1][vec][:-n]):
                        b.striker, b.non_striker = b.non_striker, b.striker
                        b.striker_name, b.non_striker_name = names.get(b.striker, ""), names.get(b.non_striker, "")
                moved_total += sol[0]
                done |= {a, c}
    return moved_total


def is_hard(issue: str) -> bool:
    return not issue.startswith("bowl:")


# (over summaries correct the ball cards, a second legal ball with one number is a correction only from the same bowler)
_READINGS = ((True, True), (False, True), (True, False), (False, False))


def _total_gap(balls: list[Ball], scorecard) -> int:
    """How far each innings' runs and legal balls are from the card's own summary line (extras included)."""
    t = totals(balls)
    gap = 0
    for i, inn in enumerate(scorecard.innings, 1):
        d = t.get(i, {"runs": 0, "legal": 0})
        gap += sum(abs(got - want) for got, want in ((d["runs"], getattr(inn, "runs", None)), (d["legal"], getattr(inn, "balls", None))) if want is not None)
    return gap


def prove(events: list[dict], key: str, scorecard) -> tuple[list[Ball], list[str], int]:
    """(balls, issues, balls healed) for the reading of the feed that the scorecard confirms.

    The feed is ambiguous in two places: an over summary usually, not always, holds the scorer's corrections, and two legal
    balls with one number are usually one ball re-entered, sometimes two different balls. Each reading is checked against the
    card and the one it confirms is kept (fewest mismatches, then innings totals closest to the card's). Nothing is invented:
    a reading only chooses which of the source's events count.
    """
    unknown = [f"codes: no rule for ball code {c!r}" for c in unknown_codes(events)]
    best = None
    for summary, by_bowler in _READINGS:
        balls = parse_balls(events, key, scorecard, summary=summary, by_bowler=by_bowler)
        issues = reconcile(balls, scorecard)
        moved = 0
        if any(is_hard(i) for i in issues) and (moved := heal(balls, scorecard)):
            issues = reconcile(balls, scorecard)
        rank = (sum(map(is_hard, issues)), _total_gap(balls, scorecard), moved)
        if best is None or rank < best[0]:
            best = (rank, balls, issues, moved)
        if rank == (0, 0, 0):
            break
    return best[1], unknown + best[2], best[3]


def rows_for(match_id: str, date: str, balls: list[Ball]) -> list[dict]:
    return [{"match_id": match_id, "date": date, **b.row()} for b in balls]


def feed_events(html: str, bodies: list) -> list[dict]:
    """The newest events embedded in the page's state plus every page the scroll loaded."""
    from .crex_scorecard import parse_state

    events: list[dict] = []
    for k, v in (parse_state(html) or {}).items():
        if FEED_PART in k and isinstance(v, list):
            events += [e for e in v if isinstance(e, dict)]
    for body in bodies:
        if isinstance(body, list):
            events += [e for e in body if isinstance(e, dict)]
    return events


def match_key(url: str) -> str:
    """Source A's short match key: the id at the end of the slug (``...-match-updates-13W5`` -> ``13W5``)."""
    return url.rstrip("/").rsplit("-", 1)[-1]


MAX_PAGES = 600  # feed pages of ~10 events a full read may scroll; a Test has well over a thousand events, and the read stops as soon as the feed ends
READ_TRIES = 2  # reads of a feed that does not reach the first over
CUT_SHORT = "cut short"  # how a read that begins mid-match says so


def first_over(events: list[dict]) -> tuple[int, int] | None:
    """The earliest (innings, over), both 0-based, any delivery of the feed is from; None without deliveries."""
    return min(((e["inning"], int(e.get("on") or 0)) for e in events if e.get("type") == "b" and e.get("inning", -1) >= 0), default=None)


def fetch_events(browser, url: str) -> list[dict]:
    """Scroll a match's summary page and return every feed event it loads (empty if Source A has none).

    The page serves the newest events first and loads older ones as it is scrolled, so a scroll that stalls leaves a
    read that begins mid-match. One that does not reach the first over is made once more and the two are put together.
    """
    events: list[dict] = []
    for _ in range(READ_TRIES):
        page, bodies = browser.capture(url, FEED_PART, max_scrolls=MAX_PAGES)
        seen = {(e.get("type"), e.get("id")) for e in events}
        events += [e for e in feed_events(page.html, bodies) if (e.get("type"), e.get("id")) not in seen]
        if first_over(events) in (None, (0, 0)):
            break
    return events


def _stored_meta(store, match_id: str) -> dict:
    """The provisional file's own fields (sides, format) for a match being scraped; {} when it is gone."""
    p = store.root / "provisional" / f"{match_id}.json"
    if not p.exists():
        return {}
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except ValueError:
        return {}


def backfill_targets(store, start: str, end: str, index, skip: set[str], limit: int = 0) -> list[tuple[str, str, str, bool]]:
    """Source A pages for Base multi-day matches in ``[start, end]`` whose days are not stored yet.

    The page comes from Source A's sitemap, matched by date and side codes (``crex_lookup.candidates_for``). A wrong
    pick is harmless: its days are stored under its own id, so the builder's fixture join never attaches them to the
    Base match; it only costs a scrape. The 4th element makes ``collect`` store the day and session rows even when
    the tape holds a single day. ``skip`` holds source ids already tried or already scraped.
    """
    from datetime import date as _date
    from datetime import timedelta
    from types import SimpleNamespace

    from .crex_lookup import candidates_for

    def pair(d: str, a: str, b: str):
        def norm(s: str) -> str:
            return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()

        x, y = norm(a), norm(b)
        return (d, frozenset((x, y))) if x and y else None

    have = store.days_by_match()
    # a backfilled Test's days are stored under its scraped id: skip the Base match whose fixture they already cover
    have_pairs = {k for rows in have.values() for r in rows
                  if (k := pair(r.get("date", ""), r.get("team_a", ""), r.get("team_b", "")))}
    out: list[tuple[str, str, str, bool]] = []
    for r in store.iter_all("matches"):
        if r.get("match_type") not in ("Test", "FC", "MDM") or not (start <= r.get("date", "") <= end):
            continue
        if r["match_id"] in have:
            continue
        try:
            day = _date.fromisoformat(r["date"])
            nearby = {pair((day + timedelta(days=off)).isoformat(), r.get("team_a", ""), r.get("team_b", "")) for off in (-1, 0, 1)}
        except (KeyError, ValueError):
            nearby = set()
        if have_pairs & nearby:
            continue
        task = SimpleNamespace(date=r["date"], match_type=r["match_type"], gender=r.get("gender", ""),
                               team_a=r.get("team_a", ""), team_b=r.get("team_b", ""))
        for entry in candidates_for(task, index):
            match_id = f"crex-{entry.match_id}"
            if match_id in skip:
                continue
            out.append((match_id, r["date"], entry.url, True))
            break
        if limit and len(out) >= limit:
            break
    return out


def collect(browser, store, targets: list[tuple], min_balls: int = 60, verbose: bool = True, max_minutes: float = 0,
            clock=time.monotonic, *, logged=None, save: bool = True, dump: bool = False) -> dict:
    """Scrape and store ball-by-ball for ``targets`` = [(match_id, date, url[, store_days])], one match at a time.

    A match is stored only if the parse reconciles with the scorecard (no hard issues); otherwise it is
    reported and skipped, so wrong numbers never reach the dataset. Returns counts plus the problems, in
    ``saved_ids`` the matches this run proved and in ``why`` what stopped each one it did not. ``logged(match_id)`` gives the events the live logger
    saw: they fill what the finished page no longer serves. ``save=False`` reads and checks without writing
    (a replay); ``dump`` then prints a rejected match's events and card for offline work.

    ``max_minutes`` stops new matches being started, so a run ends in time to commit what it has (a job killed by its time limit keeps nothing);
    ``attempted`` says how many targets were started.
    """
    from .crex_scorecard import parse_scorecard

    out = {"saved": 0, "healed": 0, "no_feed": 0, "rejected": 0, "failed": 0, "warnings": 0, "attempted": 0, "problems": [], "why": {}, "saved_ids": set()}
    started = clock()

    def skip(match_id: str, kind: str, why: str, line: str) -> None:
        out[kind] += 1
        out["why"][match_id] = why[:200]
        out["problems"].append(f"{match_id}: {line}")
        if verbose:
            print(f"balls: {match_id}: {line}")

    for target in targets:
        if max_minutes and clock() - started >= max_minutes * 60:
            break
        out["attempted"] += 1
        match_id, date, url = target[:3]
        force_days = bool(target[3]) if len(target) > 3 else False  # a Test backfill: its only day still gets a row
        try:
            events = fetch_events(browser, url)
            seen = {e.get("id") for e in events}
            extra = [e for e in logged(match_id) if e.get("id") not in seen] if logged else []
            start = first_over(events + extra)
            short = "" if start in (None, (0, 0)) else f"{CUT_SHORT}: the feed starts at innings {start[0] + 1} over {start[1] + 1}"
            if sum(1 for e in events + extra if e.get("type") == "b") < min_balls:
                if short:
                    skip(match_id, "failed", short, short)
                else:
                    skip(match_id, "no_feed", NO_FEED, "Source A has no ball-by-ball feed for this match")
                continue
            page = browser.render(url + "/match-scorecard", marker="getSC4")
            sc = parse_scorecard(page.html) if page.status < 400 else None
            if sc is None:
                skip(match_id, "failed", "no scorecard", "scorecard unavailable, cannot verify")
                continue
            balls, issues, moved = prove(events, match_key(url), sc)
            if extra and any(map(is_hard, issues)):
                merged = prove(events + extra, match_key(url), sc)
                if not any(map(is_hard, merged[1])):
                    balls, issues, moved = merged
                    out["problems"].append(f"{match_id}: completed with {len(extra)} event(s) from the live log")
        except Exception as exc:  # one bad match must not stop the run
            why = f"{type(exc).__name__}: {(str(exc).splitlines() or [''])[0]}".rstrip(": ")
            skip(match_id, "failed", why, why[:160])
            continue
        hard = [i for i in issues if is_hard(i)]
        if hard:
            skip(match_id, "rejected", short or hard[0], f"rejected, {len(hard)} hard mismatch(es): " + "; ".join(([short] if short else []) + hard[:6]))
            if dump:
                print(dump_line(match_id, events + extra, sc))
            continue
        if moved:
            out["healed"] += 1
            out["problems"].append(f"{match_id}: healed, {moved} ball(s) credited to the other batter at the crease")
        out["warnings"] += len(issues)
        if save:
            store.upsert_balls(match_id, date, rows_for(match_id, date, balls))
            meta = _stored_meta(store, match_id)
            rows = day_rows(balls, match_id, date, *teams_of(balls, (meta.get("team_a", ""), meta.get("team_b", ""))))
            if rows and (len({r["day"] for r in rows}) > 1 or force_days or meta.get("match_type") in ("Test", "FC", "MDM")):
                # None = the tape predates timestamps and cannot be split; [] = no deliveries; one day of a
                # limited-overs match is its match total, already in the innings rows, so it is not stored twice
                store.upsert_days(match_id, date, rows)
                out["days"] = out.get("days", 0) + len(rows)
        out["saved"] += 1
        out["saved_ids"].add(match_id)
        if verbose:
            got = totals(balls)
            runs = "/".join(str(got.get(n, {}).get("runs", 0)) for n in range(1, len(sc.innings) + 1))
            stated = "/".join(str(i.runs) for i in sc.innings)
            print(f"balls: {match_id}: {len(balls)} deliveries, runs {runs}" + (f" (card {stated})" if runs != stated else "")
                  + (f" ({len(issues)} warning(s))" if issues else ""))
    return out


_DUMP_KEYS = ("type", "id", "inning", "on", "o", "delivery", "b", "pf", "bf", "s", "rb", "player_fkey", "bat_team_fkey", "wicketDesc", "dismissal")


def dump_line(match_id: str, events: list[dict], scorecard) -> str:
    """One line holding a match's deliveries and card figures (no commentary text), to replay a rejection offline."""
    body = {"events": [{k: e[k] for k in _DUMP_KEYS if k in e} for e in events if e.get("type") in ("b", "w", "o")],
            "names": scorecard.names, "teams": scorecard.teams,
            "innings": [{"team": i.batting_team, "runs": i.runs, "wickets": i.wickets, "balls": i.balls,
                         "bat": [[b.pid, b.runs, b.balls, b.fours, b.sixes, b.code] for b in i.batters],
                         "bowl": [[b.pid, b.balls, b.runs] for b in i.bowlers]} for i in scorecard.innings]}
    packed = base64.b64encode(gzip.compress(json.dumps(body, separators=(",", ":")).encode(), mtime=0)).decode()
    return f"balls-dump {match_id} {packed}"


assert tuple(f.name for f in fields(Ball)) == BALL_FIELDS


_FORMAT_TYPES = {"T20": ("T20", "IT20"), "ODI": ("ODI", "ODM"), "Test": ("Test",), "FC": ("MDM",)}


def fixture_history_targets(store, base: str, have: set[str], now, per_side: int = 10, ahead_days: int = 3,
                            sides: list[str] | None = None) -> list[tuple[str, str, str]]:
    """Scraped matches without deliveries among the last ``per_side`` of every side that plays from today to ``ahead_days`` days on, same format,
    the side that plays soonest first.

    Over, session and fall-of-wicket markets read the ball-by-ball tape; the recent-days scrape never reaches a side's older matches,
    so a side whose history was backfilled had totals but no tape and those markets showed nothing.
    """
    import csv
    from datetime import timedelta

    path = store.root / "fixtures" / "upcoming.csv"
    if not sides and not path.exists():
        return []
    first, last = now.strftime("%Y-%m-%d"), (now + timedelta(days=ahead_days)).strftime("%Y-%m-%d")
    wanted: dict[tuple[str, str], str] = {}  # (side, format) -> its first start
    rows: list[dict] = []
    if sides:  # named by hand: every format, whatever the schedule says
        wanted = {(n.strip().casefold(), fmt): "" for n in sides if n.strip() for fmt in _FORMAT_TYPES}
    else:
        with path.open(encoding="utf-8", newline="") as fh:
            rows = list(csv.DictReader(fh))
        for r in rows:
            if first <= r.get("start_utc", "")[:10] <= last and r.get("format") in _FORMAT_TYPES:
                for k in ("team_a", "team_b"):
                    if r.get(k):
                        key = (r[k].casefold(), r["format"])
                        wanted[key] = min(wanted.get(key, r["start_utc"]), r["start_utc"])
    seen: dict[tuple[str, str], list[tuple[str, str]]] = {}
    for f, d in read_docs(store):
        if not f.name.startswith("crex-") or not d.get("players"):
            continue  # abandoned or no scorecard: there is no tape to fetch
        for team in (d.get("team_a", ""), d.get("team_b", "")):
            for fmt, types in _FORMAT_TYPES.items():
                if d.get("match_type") in types and (team.casefold(), fmt) in wanted:
                    seen.setdefault((team.casefold(), fmt), []).append((d.get("date", ""), d["match_id"]))
    out: dict[str, tuple[str, str, str]] = {}
    for key in sorted(seen, key=lambda k: wanted[k]):  # the side that plays soonest first
        for day, mid in sorted(seen[key], reverse=True)[:per_side]:
            if mid not in have:
                out.setdefault(mid, (mid, day, base + mid[len("crex-"):]))
    return list(out.values())


def share_slots(history: list, recent: list, limit: int) -> list:
    """Half a run's slots go to upcoming sides' history, the rest to recent matches; either takes what the other leaves."""
    ids = {t[0] for t in history}
    recent = [t for t in recent if t[0] not in ids]
    if not limit:
        return history + recent
    n = min(len(history), max((limit + 1) // 2, limit - len(recent)))
    return history[:n] + recent[: limit - n]


TRIED = "_tried.json"  # data/balls/_tried.json: {match_id: [attempts, last attempt ISO time, parser, what stopped it]}, so matches that keep failing stop taking every slot of a run
PARSER = 3  # bump when the reading of the feed changes: a match an older parser could not store is due again at once
NO_FEED = "no feed"
NO_FEED_HOURS = 72  # a page with no feed rarely gains one
MISMATCH = ("bat:", "innings:", "codes:", CUT_SHORT)  # how a read that does not add up to the card says so
MISMATCH_HOURS = 72  # an older match's feed that does not add up rarely changes (a newer parser makes it due at once)
MISMATCH_DAYS = 7  # a newer match may still be settling, so it keeps the short wait


def attempts(mid: str, tried: dict) -> int:
    """Failed attempts that still count: those of the current parser."""
    row = tried.get(mid) or []
    return row[0] if len(row) > 2 and row[2] == PARSER else 0


def match_keys(*paths) -> set[str]:
    """The key ending each match id or slug: what the schedule, the priced files and the stored matches agree on (their raw ids differ)."""
    return {str(p).rstrip("/").rsplit("-", 1)[-1] for p in paths if p}


def tries_due(mid: str, tried: dict, now, retry_after_hours: int = 12, free_tries: int = 2, day: str = "") -> bool:
    """Is a match that failed before due for another try? (The first `free_tries` attempts need no wait.) ``day`` is the match's date."""
    from datetime import date, datetime, timedelta

    n = attempts(mid, tried)
    if not n:
        return True
    row = tried[mid]
    why = row[3] if len(row) > 3 else ""
    if why == NO_FEED:
        retry_after_hours = max(retry_after_hours, NO_FEED_HOURS)
    elif why.startswith(MISMATCH) and day and (now.date() - date.fromisoformat(day)).days > MISMATCH_DAYS:
        retry_after_hours = max(retry_after_hours, MISMATCH_HOURS)
    return n < free_tries or not row[1] or now - datetime.fromisoformat(row[1]) >= timedelta(hours=retry_after_hours)


def pick_targets(cands: list[tuple[str, str, str]], tried: dict, now, limit: int = 0, retry_after_hours: int = 12, free_tries: int = 2,
                 first: set[str] = frozenset(), ahead: set[str] = frozenset()) -> list[tuple[str, str, str]]:
    """Candidates to scrape this run: a match that failed `free_tries` times waits `retry_after_hours` before the next try; newest dates first, so a failing
    pile never starves an older match that has not been tried (the run used to take the first `limit` by file name, and the same failing ones took them all).
    ``first`` (match keys) go ahead of the rest among those with as many attempts; ``ahead`` (match ids) take the first slot and every other
    one after it, so a long list of them does not hold up the rest for days."""
    # fewest attempts first; within the same attempts the wanted ones, then the newest date
    due_c = sorted((c for c in cands if tries_due(c[0], tried, now, retry_after_hours, free_tries, c[1])),
                   key=lambda c: (attempts(c[0], tried), not (match_keys(c[0]) & first), -int(c[1].replace("-", "") or 0)))
    turns = zip_longest((c for c in due_c if c[0] in ahead), (c for c in due_c if c[0] not in ahead))
    due_c = [c for pair in turns for c in pair if c]
    return due_c[:limit] if limit else due_c


def suspect_matches(store) -> set[str]:
    """Stored matches whose innings totals are not the ones the scorecard states: an older reading of the feed stored them."""
    runs: dict[str, dict[int, int]] = {}
    for r in store.iter_all("balls"):
        inning = runs.setdefault(r["match_id"], {})
        inning[int(r["innings"])] = inning.get(int(r["innings"]), 0) + int(r["total"])
    out = set()
    for mid, got in runs.items():
        f = store.root / "provisional" / f"{mid}.json"
        if not f.exists():
            continue
        stated = [i.get("runs") for i in json.loads(f.read_text(encoding="utf-8")).get("innings") or []]
        if any(v is not None and got.get(n, 0) != int(v) for n, v in enumerate(stated, 1)):
            out.add(mid)
    return out


def reread_due(mid: str, tried: dict) -> bool:
    """A suspect match is read once by each parser (twice if the read fails); what that leaves is the source's own difference."""
    row = tried.get(mid) or []
    done = len(row) > 2 and row[2] == PARSER and row[0] == 0
    return not done and attempts(mid, tried) < 2


def record_tries(tried: dict, targets: list[tuple[str, str, str]], saved_ids: set[str], now, why: dict | None = None,
                 reread: set[str] = frozenset()) -> dict:
    """A scraped match that saved nothing counts one more attempt and keeps what stopped it; a saved one is forgotten,
    unless it was a second read of a stored match (``reread``), which is noted so it is not read a third time."""
    out = dict(tried)
    for t in targets:
        mid = t[0]
        if mid in saved_ids:
            out.pop(mid, None)
            if mid in reread:
                out[mid] = [0, now.isoformat(timespec="seconds"), PARSER, ""]
        else:
            out[mid] = [attempts(mid, out) + 1, now.isoformat(timespec="seconds"), PARSER, (why or {}).get(mid, "")]
    return out
