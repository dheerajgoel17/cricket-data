"""Batting-row falls: index 5 is the ball, index 6 the score (the page prints ``17.27`` as "27-1, 2.5 overs")."""
from pathlib import Path

from cricket_data.crex_scorecard import Innings, _batter, innings_falls, parse_scorecard, stated_falls

FIX = Path(__file__).parent / "fixtures" / "crex"

# South Africa Women v India Women, 29 December 2026, 179/6 after 120 balls; the rows in card order.
ROWS = ["PK.2.6.0.0.9.5.1.AOT", "V6.11.13.1.0.39.47.1.F9K", "Q6.26.14.2.1.31.41.1.GCY", "Q8.71.39.6.3.97.139.2.M90.F9K",
        "VV.19.16.2.0.68.94.2.F9K.GCY", "6CD.20.20.0.2.116.171.2.M90.PN", "1H0.17.9.3.0", "74X.7.3.1.0", "DMK"]
CARD = {"runs": 179, "wickets": 6, "balls": 120, "card": {"bat": ROWS}}


def test_batter_reads_the_ball_then_the_score_before_the_code():
    b = _batter("VV.19.16.2.0.68.94.2.F9K.GCY")  # out after 68 balls (11.2 overs) with the side on 94
    assert (b.runs, b.balls, b.fours, b.sixes) == (19, 16, 2, 0)
    assert (b.fow_balls, b.fow_runs, b.code) == (68, 94, 2)
    no = _batter("CFG.0.1.0.0")  # not out: stops after sixes, no fall
    assert no.code == 0 and no.fow_runs is None and no.fow_balls is None
    unknown = _batter("A.4.3.0.0..20.2.B")  # the page left the ball blank: unknown, not ball 0
    assert (unknown.fow_balls, unknown.fow_runs) == (None, 20)


def test_stated_falls_are_the_scores_in_the_order_the_wickets_fell():
    assert stated_falls(CARD) == ([5, 41, 47, 94, 139, 171], [9, 31, 39, 68, 97, 116])


def test_stated_falls_never_read_the_lists_stored_beside_the_card():
    old = {**CARD, "fow": [9, 31, 39, 68, 139, 171], "fowb": [5, 41, 47, 94, 97, 116]}  # as written before the fix: ball numbers as the score
    assert stated_falls(old)[0] == [5, 41, 47, 94, 139, 171]
    assert stated_falls({k: v for k, v in old.items() if k != "card"}) == ([], [])  # no card, nothing to trust


def test_stated_falls_need_one_for_every_wicket():
    assert stated_falls({**CARD, "wickets": 7}) == ([], [])


def test_a_retirement_is_no_wicket():
    rows = ["A.55.12.0.9.29.93.11", "B.4.3.0.0.34.100.2.C.D"]  # code 11: retired not out at 93, then one wicket at 100
    assert stated_falls({"runs": 120, "wickets": 1, "balls": 36, "card": {"bat": rows}}) == ([100], [34])


def test_innings_falls_leaves_out_a_score_past_the_total():
    inn = Innings(batting_team="t", batters=[_batter("A.10.8.1.0.30.20.1.B"), _batter("C.5.4.0.0.55.960.2.B.F")], bowlers=[], runs=50, wickets=2, balls=60)
    assert innings_falls(inn) == ([20], [30])


def test_innings_falls_drops_fowb_when_balls_go_backwards():
    inn = Innings(batting_team="t", batters=[_batter("A.10.8.1.0.40.20.1.B"), _batter("C.5.4.0.0.30.30.2.B.F")], bowlers=[], runs=40, wickets=2, balls=60)
    assert innings_falls(inn) == ([20, 30], [])


def test_fixture_scorecard_falls_read_the_score_not_the_ball():
    sc = parse_scorecard((FIX / "ind_wi_1st_t20_2026_scorecard.html").read_text())
    for inn in sc.innings:
        fow, fowb = innings_falls(inn)
        assert len(fow) == inn.wickets and fow == sorted(fow) and all(r <= inn.runs for r in fow)
        assert not fowb or (len(fowb) == len(fow) and all(b <= inn.balls for b in fowb))
