"""The same two sides meet again: one meeting's prices never reach the other."""
import datetime as dt

from value_bets.booklines import carry_started, hold_started, track_moves

FIRST, SECOND = "2026-12-13T08:30:00Z", "2026-12-16T08:30:00Z"
NOW = dt.datetime(2026, 12, 13, 18, 30, tzinfo=dt.timezone.utc)  # the first meeting has been played, the second is days away


def line(start, *books, value=31.5, match="India vs Sri Lanka"):
    return {"pid": "p1", "player": "KL Rahul", "team": "India", "fmt": "ODI", "stat": "runs", "line": value, "match": match, "competition": "", "start_utc": start,
            "books": [{"source": name, "kind": "bookmaker", "over": over, "under": 1.8} for name, over in books]}


def doc(*lines, **kw):
    return {"generated_at_utc": "x", "events": [], "fancy": [], "lines": list(lines), **kw}


def prices(out):
    return {x["start_utc"]: {b["source"]: b["over"] for b in x["books"]} for x in out["lines"]}


def test_the_earlier_meetings_closing_prices_stay_on_it():
    out = carry_started(doc(line(SECOND, ("A", 1.9))), doc(line(FIRST, ("A", 1.85), ("B", 1.83))), NOW)
    assert prices(out) == {FIRST: {"A": 1.85, "B": 1.83}, SECOND: {"A": 1.9}}


def test_two_meetings_in_one_day_and_in_one_pull_are_two_rows():
    early, late = "2026-12-13T16:00:00Z", "2026-12-13T21:00:00Z"
    out = carry_started(doc(line(early, ("A", 1.9)), line(late, ("A", 1.7))), doc(line(early, ("B", 1.8))), NOW)
    assert prices(out) == {early: {"A": 1.9, "B": 1.8}, late: {"A": 1.7}}


def test_a_start_stamped_a_little_differently_is_still_that_meeting():
    out = carry_started(doc(line("2026-12-13T17:00:00Z", ("A", 1.9))), doc(line("2026-12-13T16:00:00Z", ("B", 1.8))), NOW)
    assert prices(out) == {"2026-12-13T17:00:00Z": {"A": 1.9, "B": 1.8}}


def test_an_in_play_line_is_not_let_in_by_another_meetings_line():
    started = "2026-12-13T16:00:00Z"
    held_book, held = hold_started(doc(line(started, ("A", 2.4))), doc(line("2026-12-12T16:00:00Z", ("A", 1.85))), NOW)
    assert held["lines"] == 1 and held_book["lines"] == []


def test_a_line_move_is_within_one_meeting():
    two_days_before = dt.datetime(2026, 12, 11, 12, 0, tzinfo=dt.timezone.utc)
    assert track_moves(doc(line(SECOND, ("A", 1.9), value=35.5)), doc(line(FIRST, ("A", 1.85))), two_days_before) == []
    (move,) = track_moves(doc(line(SECOND, ("A", 1.9), value=35.5)), doc(line(SECOND, ("A", 1.85))), two_days_before)
    assert (move["open"], move["line"], move["start_utc"]) == (31.5, 35.5, SECOND)
