"""A book's "Match Runs" line stays the whole match, and a reader's play keeps the tipster's own price rule."""
from value_bets import booklines, pipeline, tips_poll


def test_a_match_runs_line_is_not_moved_to_the_first_innings():
    base = {"fmt": "MULTI", "source": "x", "market_type": "batter_runs"}
    rows = [{**base, "whole": True}, dict(base)]
    pipeline.scope_multiday_rows(rows)
    assert [r.get("inn") for r in rows] == [None, 1]
    line = {"fmt": "Test", "stat": "runs", "line": 47.5, "whole": True, "books": [{"source": "x"}]}
    assert booklines.rescope_prev({"lines": [line]})["lines"] == [line]


def test_a_reader_play_of_the_boss_under_takes_the_even_money_rule():
    play = {"intent": "tip", "kind": "fancy", "market": "team_total_runs", "team": "India", "side": "under", "line": 215, "odds": 1.85, "units": 5}
    row = tips_poll._payload({"tipster_key": "the_boss"}, ext_id="1", source="telegram", text="India under 215 backed with 5 points",
                             posted_at="2026-12-24T13:41:31+00:00", announced_pick=play)
    assert (row["pick"]["line"], row["pick"]["odds"]) == (214.5, 2.0)
