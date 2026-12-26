"""A whole-match number filed under an innings is skipped on read (and stays on disk), whatever source sent it."""
from cricket_site import guard, linescope


def line(n, stat="runs", source="A", over=1.85, under=1.85, **kw):
    return {"pid": "p", "stat": stat, "line": n, "books": [{"source": source, "over": over, "under": under}], **kw}


def test_a_copy_of_the_books_own_whole_match_line_is_skipped():
    whole, copy, moved, real = line(47.5, whole=True), line(47.5, inn=1), line(45.5, inn=1), line(20.5, inn=1)
    assert linescope.scoped([whole, copy, moved, real]) == [whole, real]
    other = line(47.5, source="B", inn=1)
    assert linescope.scoped([whole, other]) == [whole, other]


def test_an_innings_cannot_be_even_money_at_two_far_apart_numbers():
    real, copy = line(3.5, "fours", inn=1), line(9.5, "fours", source="B", inn=1)
    assert linescope.scoped([real, copy]) == [real]
    ladder = line(9.5, "fours", over=5.0, under=1.15, inn=1)  # an alternative line: long odds, not the middle
    assert linescope.scoped([real, ladder]) == [real, ladder]
    near = line(31.5, inn=1)
    assert linescope.scoped([line(24.5, inn=1), near])[-1] is near


def test_only_the_wrong_books_quote_goes():
    real = line(24.5, inn=1)
    mixed = {**line(69.5, inn=1), "books": [{"source": "A", "over": 1.85, "under": 1.85}, {"source": "B", "over": 4.0, "under": 1.22}]}
    assert [b["source"] for b in linescope.scoped([real, mixed])[1]["books"]] == ["B"]


def test_a_wickets_line_no_single_innings_has():
    assert linescope.scoped([line(4.5, "wickets", inn=1)]) == []
    assert linescope.scoped([line(2.5, "wickets", inn=1)]) != []


def test_the_guard_reports_one_that_slipped_through():
    c = guard.check_innings_scope({"lines": [line(3.5, "fours", inn=1), line(9.5, "fours", inn=1)]})
    assert c.status == "warn (1)"


def test_an_old_innings_sixes_or_wickets_line_is_the_matchs():
    sixes, runs = line(0.5, "sixes", inn=1), line(24.5, inn=1)
    got = linescope.scoped([sixes, line(4.5, "wickets", inn=1), runs], "2026-12-26T08:00:00Z")
    assert [(x["stat"], x.get("inn"), x.get("whole")) for x in got] == [("sixes", None, True), ("wickets", None, True), ("runs", 1, None)]
    assert linescope.scoped([sixes], "2027-01-03T08:00:00Z") == [sixes]
    both = linescope.scoped([line(0.5, "sixes", source="B"), sixes], "2026-12-26T08:00:00Z")
    assert [[b["source"] for b in x["books"]] for x in both] == [["B", "A"]]
