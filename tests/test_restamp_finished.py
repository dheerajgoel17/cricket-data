import datetime as dt

from value_bets import booklines

NOW = dt.datetime(2026, 12, 11, 13, 30, tzinfo=dt.timezone.utc)


def fx(start, status, a="West Indies Women", b="Pakistan Women", fmt="T20"):
    return {"start_utc": start, "team_a": a, "team_b": b, "format": fmt, "gender": "female", "status": status, "series": "Pakistan Women tour of West Indies 2026"}


FIXTURES = [fx("2026-12-08T22:30Z", "Completed"), fx("2026-12-10T22:30Z", "Completed"), fx("2026-12-13T22:30Z", "Upcoming"), fx("2026-12-15T18:00Z", "Upcoming")]


def book(start):
    row = {"match": "West Indies (W) vs Pakistan (W)", "start_utc": start, "competition": "International Twenty20 (W) / Matches", "fmt": "T20"}
    return {"lines": [dict(row, player="E Brathwaite", stat="runs", line=16.5)], "events": [dict(row)]}


def test_series_rows_on_a_finished_match_move_to_the_next_open_one():
    b = book("2026-12-08T22:30:00Z")
    out = booklines.restamp_finished(b, FIXTURES, NOW)
    assert [m["to"] for m in out] == ["2026-12-13T22:30:00Z"]
    assert {x["start_utc"] for k in ("lines", "events") for x in b[k]} == {"2026-12-13T22:30:00Z"}


def test_a_match_the_source_has_not_finished_is_left_alone():
    b = book("2026-12-13T22:30:00Z")
    assert booklines.restamp_finished(b, FIXTURES, NOW) == []
    assert b["lines"][0]["start_utc"] == "2026-12-13T22:30:00Z"


def test_no_open_match_to_move_to_leaves_the_rows():
    b = book("2026-12-08T22:30:00Z")
    assert booklines.restamp_finished(b, FIXTURES[:2], NOW) == []
    assert b["lines"][0]["start_utc"] == "2026-12-08T22:30:00Z"


def test_a_multi_day_format_is_never_restamped():
    b = book("2026-12-08T22:30:00Z")
    for k in ("lines", "events"):
        for x in b[k]:
            x["fmt"] = "Test"
    assert booklines.restamp_finished(b, FIXTURES, NOW) == []
