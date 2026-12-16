"""The books' "boundaries" player market: fours plus sixes, wired from the card to the model."""
import pandas as pd

from value_bets import backtest, booklines, context, pipeline, propmodel
from value_bets.props_live import PropEngine


def test_the_boundaries_stat_is_fitted_and_has_lines():
    s = propmodel.STATS["boundaries"]
    assert (s["kind"], s["y"], s["form"], s["vol"], s["n"]) == ("bat", "y_boundaries", "form_boundaries", "form_balls", "w_bat")
    assert propmodel.LINES["boundaries"] == [1.5, 2.5, 3.5, 4.5]


def test_a_batter_boundaries_market_is_published_and_carries_its_innings():
    assert pipeline.OU_MKTS["batter_boundaries"] == "boundaries"
    assert "batter_boundaries" in pipeline.INNINGS_SCOPED_MKTS
    assert booklines.STAT["batter_boundaries"] == "boundaries"


def test_the_target_and_the_form_feature_are_fours_plus_sixes():
    df = pd.DataFrame([
        dict(match_id="m1", day=100, fmt="T20", gender="male", venue="V", team_type="international", player_id="p1",
             team="A", opponent="B", runs=40, balls=30, sixes=2, fours=3, wickets=0, balls_bowled=0, date="2026-01-01"),
        dict(match_id="m2", day=110, fmt="T20", gender="male", venue="V", team_type="international", player_id="p1",
             team="A", opponent="C", runs=20, balls=18, sixes=1, fours=4, wickets=0, balls_bowled=0, date="2026-01-11"),
    ])
    _, bat_rows, _ = context.build(df, record_from_day=0)
    assert [(r["y_fours"], r["y_sixes"], r["y_boundaries"]) for r in bat_rows] == [(3, 2, 5), (4, 1, 5)]
    assert all(r["form_boundaries"] == r["form_fours"] + r["form_sixes"] for r in bat_rows)


def test_a_stat_with_no_fitted_model_publishes_without_an_edge():
    pe = PropEngine.__new__(PropEngine)
    pe.models, pe.meta = {}, {}
    assert pe.mu("boundaries", "T20", {}) == (None, None)
    assert pe.p_over("boundaries", "T20", {}, 2.5) == (None, None, None)


def test_the_backtest_baseline_reads_and_compares_boundaries():
    """Refitting must not fall over on the new stat: its empirical baseline needs the boundaries column too."""
    day = lambda s: (pd.Timestamp(s) - pd.Timestamp("2000-01-01")).days  # noqa: E731
    p = pd.DataFrame([
        dict(player_id="p1", day=day("2024-01-01"), fmt="T20", gender="male", runs=20, sixes=1, fours=2, boundaries=3,
             wickets=0, balls=20, balls_bowled=0),
        dict(player_id="p1", day=day("2024-02-01"), fmt="T20", gender="male", runs=30, sixes=2, fours=4, boundaries=6,
             wickets=0, balls=25, balls_bowled=0),
    ])
    b = backtest.Baseline(p, day("2024-03-01"))
    probs, _ = b.probs({"pid": "p1", "day": day("2024-03-01"), "fmt": "T20", "gender": "male"}, "boundaries", [1.5, 2.5])
    assert probs == [1.0, 1.0]
