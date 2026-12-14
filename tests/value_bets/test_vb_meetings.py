"""The same two sides meet again: one meeting's prices never reach the other."""
import datetime as dt
import json

from value_bets.archive import own_meeting_only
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


def filed(root, start, *lines, fancy=()):
    path = root / start[:7] / f"{start[:10]}-india-v-sri-lanka.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"match": "India vs Sri Lanka", "start_utc": start, "lines": list(lines), "fancy": list(fancy)}), encoding="utf-8")


def session(start, source):
    return {"match": "India vs Sri Lanka", "start_utc": start, "key": "overs_10", "scope": "team", "team": "India", "line": 80.5, "source": source, "kind": "bookmaker"}


def test_a_started_match_loses_what_only_another_meeting_was_quoted(tmp_path):
    before, started = "2026-12-12T16:00:00Z", "2026-12-13T16:00:00Z"
    filed(tmp_path, before, line(before, ("A", 1.85), ("B", 1.83)), fancy=[session(before, "B")])
    filed(tmp_path, started, line(started, ("A", 1.9)), fancy=[session(started, "A")])
    book = doc(line(started, ("A", 1.9), ("B", 1.83)), line(before, ("A", 1.85), ("B", 1.83)))
    book["fancy"] = [session(started, "A"), session(started, "B")]
    out, gone = own_meeting_only(book, tmp_path, NOW)
    assert prices(out) == {started: {"A": 1.9}, before: {"A": 1.85, "B": 1.83}} and [x["source"] for x in out["fancy"]] == ["A"] and gone == 2


def test_a_move_measured_from_another_meeting_goes_and_a_real_one_stays(tmp_path):
    filed(tmp_path, FIRST, line(FIRST, ("A", 1.85), ("B", 1.83)))
    filed(tmp_path, SECOND, line(SECOND, ("B", 1.8), value=28.5), line(SECOND, ("A", 1.9), value=35.5), line(SECOND, ("B", 1.8), value=35.5))
    move = {"t": "line", "match": "India vs Sri Lanka", "start_utc": SECOND, "pid": "p1", "stat": "runs", "fmt": "ODI", "kind": "bookmaker", "line": 35.5, "n": 1}
    out, gone = own_meeting_only(doc(moves=[{**move, "source": "A", "open": 31.5}, {**move, "source": "B", "open": 28.5}]), tmp_path, NOW)
    assert [m["source"] for m in out["moves"]] == ["B"] and gone == 1


def test_nothing_is_judged_without_the_meetings_own_file_or_for_a_multi_day_match(tmp_path):
    started = "2026-12-13T16:00:00Z"
    filed(tmp_path, "2026-12-12T16:00:00Z", line("2026-12-12T16:00:00Z", ("B", 1.83)))
    book = doc(line(started, ("B", 1.83)))
    assert own_meeting_only(book, tmp_path, NOW) == (book, 0)
    filed(tmp_path, started, {**line(started, ("A", 1.9)), "pid": "someone-else"})  # a file of that name that records nothing of this market
    assert own_meeting_only(book, tmp_path, NOW) == (book, 0)
    filed(tmp_path, started, line(started, ("A", 1.9)))
    day_two = doc({**line(started, ("B", 1.83)), "fmt": "Test"})
    assert own_meeting_only(day_two, tmp_path, NOW) == (day_two, 0)
