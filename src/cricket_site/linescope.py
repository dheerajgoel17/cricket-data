"""Innings lines that can only be whole-match numbers, whatever source sent them. Stdlib only; mirrored in ``site/packages/engine/lines.js`` (``scopedLines``).

A source that does not say which scope a Test line is has it filed as the 1st innings. The price gives it away: one innings cannot be near even money at both 3.5 and 9.5 fours.
"""
from __future__ import annotations

EVEN = (0.42, 0.58)  # the implied chance of the over, margin removed, of a line quoted as the book's middle
GAP = {"runs": 15, "boundaries": 3, "fours": 3, "sixes": 2, "wickets": 2, "points": 20}
RATIO = 1.8
MAX_INNINGS_WICKETS = 4.5  # an even-money 4.5+ wickets is two innings of bowling


def _even(b: dict) -> bool:
    over, under = b.get("over"), b.get("under")
    return bool(over and under) and EVEN[0] <= (1 / over) / (1 / over + 1 / under) <= EVEN[1]


def scoped(lines: list[dict]) -> list[dict]:
    """``lines`` without the quotes of a whole-match number filed under an innings (a line left with no book goes too; an untouched line is the same object). A quote on an innings
    line is one when: the same player, stat and innings is near even money at a number far below it; or its own book has that player's whole-match line and this is 80% or more
    of it; or it is an even-money innings wickets line of 4.5 or more."""
    def who(x: dict) -> tuple:
        return (x.get("match"), x.get("start_utc"), x.get("pid") or x.get("player"), x.get("stat"))

    middle: dict[tuple, float] = {}
    whole: dict[tuple, float] = {}
    for x in lines:
        for b in x.get("books") or []:
            if x.get("inn") and _even(b):
                k = (*who(x), x["inn"])
                middle[k] = min(middle.get(k, x["line"]), x["line"])
            if x.get("whole"):
                k = (*who(x), b.get("source"))
                whole[k] = min(whole.get(k, x["line"]), x["line"])

    def wrong(x: dict, b: dict) -> bool:
        line, full = x["line"], whole.get((*who(x), b.get("source")))
        if x["inn"] == 1 and full is not None and line >= 0.8 * full:
            return True
        if not _even(b):
            return False
        if x.get("stat") == "wickets" and line >= MAX_INNINGS_WICKETS:
            return True
        low = middle.get((*who(x), x["inn"]), line)
        return line >= RATIO * low and line - low >= GAP.get(x.get("stat"), 3)

    out = []
    for x in lines:
        books = x.get("books") or []
        keep = [b for b in books if not wrong(x, b)] if x.get("inn") else books
        if len(keep) == len(books):
            out.append(x)
        elif keep:
            out.append({**x, "books": keep})
    return out
