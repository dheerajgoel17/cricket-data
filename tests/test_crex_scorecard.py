"""Crex batting-row FOW (indices 5/6) and the crossed-fields swap, matching live.js fixFall."""
from pathlib import Path

from cricket_data.crex_scorecard import Innings, _batter, fix_fall, innings_falls, parse_scorecard

FIX = Path(__file__).parent / "fixtures" / "crex"


def test_batter_reads_fow_score_and_balls_before_the_code():
    b = _batter("FL.52.37.6.2.70.107.2.AXL.A9")
    assert (b.runs, b.balls, b.fours, b.sixes) == (52, 37, 6, 2)
    assert (b.fow_runs, b.fow_balls, b.code) == (70, 107, 2)
    no = _batter("CFG.0.1.0.0")  # not out: stops after sixes, no FOW
    assert no.code == 0 and no.fow_runs is None


def test_fix_fall_swaps_crossed_runs_and_balls():
    """171/10 after 115 balls: a fall written 113 @ 171 is the innings total crossed with the balls."""
    w = fix_fall({"runs": 113, "balls": 171}, 171, 115)
    assert (w["runs"], w["balls"]) == (171, 113)
    keep = fix_fall({"runs": 70, "balls": 107}, 171, 115)
    assert (keep["runs"], keep["balls"]) == (70, 107)


def test_innings_falls_sorts_and_keeps_parallel_fowb():
    inn = Innings(
        batting_team="t",
        batters=[
            _batter("A.10.8.1.0.20.30.1.B"),
            _batter("C.5.4.0.0.40.48.2.B.F"),
            _batter("D.15.10.2.0"),
        ],
        bowlers=[],
        runs=50, wickets=2, balls=60,
    )
    fow, fowb = innings_falls(inn)
    assert fow == [20, 40] and fowb == [30, 48]


def test_innings_falls_drops_fowb_when_balls_go_backwards():
    inn = Innings(
        batting_team="t",
        batters=[
            _batter("A.10.8.1.0.20.40.1.B"),
            _batter("C.5.4.0.0.30.30.2.B.F"),  # earlier ball than the previous wicket
        ],
        bowlers=[],
        runs=40, wickets=2, balls=60,
    )
    fow, fowb = innings_falls(inn)
    assert fow == [20, 30] and fowb == []


def test_fixture_scorecard_falls_never_exceed_the_innings_total():
    sc = parse_scorecard((FIX / "ind_wi_1st_t20_2026_scorecard.html").read_text())
    fow, fowb = innings_falls(sc.innings[0])
    assert len(fow) == sc.innings[0].wickets
    assert all(r <= sc.innings[0].runs for r in fow)
    assert fow == sorted(fow)
    assert not fowb or (len(fowb) == len(fow) and all(b <= sc.innings[0].balls for b in fowb))
