"""The old first-innings copy of a whole-match line is skipped on read and stays on disk."""
from value_bets import archive


def test_only_the_copy_of_a_whole_match_line_is_skipped():
    def line(n, source="Book", **extra):
        return {"pid": "p", "stat": "runs", "line": n, "books": [{"source": source}], **extra}

    whole, copy, first = line(47.5, whole=True), line(47.5, inn=1), line(20.5, inn=1)
    other_book = line(47.5, "Other", inn=1)
    assert archive.scoped_lines([whole, copy, first]) == [whole, first]
    assert archive.scoped_lines([whole, other_book]) == [whole, other_book]
    assert archive.scoped_lines([copy]) == [copy]
