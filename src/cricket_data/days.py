"""Per-day and per-session totals of a multi-day match, split from Source A's delivery timestamps.

A Test's day market is the runs scored on one day of play, both innings together ("Total 1st Day
Runs"). The scorecard carries no day, but every Source A delivery event id is an epoch-millisecond
timestamp (``crex_balls.Ball.at``), so the days are the delivery tape cut at the overnight gaps: a
delivery more than ``DAY_GAP_MS`` after the previous one starts a new day. Play inside a day (and a
long rain break) is well under the gap, an overnight one well over it.

A day is also split into its sessions at lunch, tea and any break long enough to stop play
(``SESSION_GAP_MS``): a delivery more than that after the previous one starts a new session. Drinks
and the ten-minute innings change are shorter than the gap; lunch and tea are longer. A long rain
break therefore reads as a new session, so a rain-hit day's later session numbers are approximate.

A day with no deliveries cannot appear in the tape, so it is not invented: the day number is the
day of play, which is the scheduled day in a Test that was not washed out. A match whose stored
deliveries predate ``at`` (an older ``data/balls`` row) gives ``None`` rather than a guessed split.
"""
from __future__ import annotations

DAY_COLUMNS = ("match_id", "date", "team_a", "team_b", "day", "session", "runs", "wickets", "balls")
DAY_GAP_MS = 8 * 60 * 60 * 1000  # comfortably over one day's play, comfortably under a night
SESSION_GAP_MS = 15 * 60 * 1000  # over drinks and the innings change, under lunch and tea


def _groups(balls: list, gap: int) -> list[list]:
    groups: list[list] = []
    for b in balls:
        if not groups or b.at - groups[-1][-1].at >= gap:
            groups.append([])
        groups[-1].append(b)
    return groups


def _row(match_id: str, date: str, team_a: str, team_b: str, day: int, session: int, group: list) -> dict:
    return {"match_id": match_id, "date": date, "team_a": team_a, "team_b": team_b, "day": str(day),
            "session": str(session) if session else "", "runs": str(sum(b.total for b in group)),
            "wickets": str(sum(b.wicket for b in group)), "balls": str(sum(b.legal for b in group))}


def day_rows(balls: list, match_id: str, date: str, team_a: str = "", team_b: str = "") -> list[dict] | None:
    """One row per day (``session`` empty) and one per session of it, both innings together.

    ``None`` when any delivery has no timestamp (the split cannot be proved), ``[]`` for no
    deliveries. ``runs`` is the period's total (bat runs plus extras), ``wickets`` the wickets that
    fell and ``balls`` the legal deliveries bowled.
    """
    if not balls:
        return []
    if any(not getattr(b, "at", 0) for b in balls):
        return None
    ordered = sorted(balls, key=lambda b: (b.at, b.innings, b.seq))
    rows: list[dict] = []
    for n, day in enumerate(_groups(ordered, DAY_GAP_MS), 1):
        rows.append(_row(match_id, date, team_a, team_b, n, 0, day))
        for s, session in enumerate(_groups(day, SESSION_GAP_MS), 1):
            rows.append(_row(match_id, date, team_a, team_b, n, s, session))
    return rows


def teams_of(balls: list, fallback: tuple[str, str] = ("", "")) -> tuple[str, str]:
    """The two sides a tape names, scorecard spelling, from the batting teams it holds; ``fallback`` when it names fewer."""
    seen: list[str] = []
    for b in balls:
        if b.team_name and b.team_name not in seen:
            seen.append(b.team_name)
    out = tuple(seen[:2])
    return (out + tuple(fallback))[:2] if len(out) < 2 else (out[0], out[1])
