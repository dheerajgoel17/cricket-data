import datetime as dt

from value_bets import booklines

NOW = dt.datetime(2026, 12, 11, 13, 30, tzinfo=dt.timezone.utc)


def fx(start, status, a="West Indies Women", b="Pakistan Women", fmt="T20"):
    return {"start_utc": start, "team_a": a, "team_b": b, "format": fmt, "gender": "female", "status": status, "series": "Pakistan Women tour of West Indies 2026"}


FIXTURES = [fx("2026-12-08T22:30Z", "Completed"), fx("2026-12-10T22:30Z", "Completed"), fx("2026-12-13T22:30Z", "Upcoming"), fx("2026-12-15T18:00Z", "Upcoming")]


def book(start):
    row = {"match": "West Indies (W) vs Pakistan (W)", "start_utc": start, "competition": "International Twenty20 (W) / Matches", "fmt": "T20"}
    return {"lines": [dict(row, player="E Brathwaite", stat="runs", line=16.5)], "events": [dict(row)]}


def test_a_limited_overs_match_filed_as_test_is_relabelled_from_the_schedule():
    b = book("2026-12-08T22:30:00Z")
    for x in b["lines"]:
        x["fmt"] = "Test"
    assert booklines.label_first_class(b, FIXTURES) == 1
    assert b["lines"][0]["fmt"] == "T20"


def test_a_real_test_row_stays_a_test():
    b = book("2026-12-08T22:30:00Z")
    b["lines"][0]["fmt"] = "Test"
    fixtures = [fx("2026-12-08T22:30Z", "Upcoming", fmt="Test")]
    assert booklines.label_first_class(b, fixtures) == 0
    assert b["lines"][0]["fmt"] == "Test"
