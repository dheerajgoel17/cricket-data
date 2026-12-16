"""Feed L: BetConstruct-class Swarm parent — synthetic markets only (never a live socket)."""
import datetime as dt

from value_bets.adapters import feedl

STAMP = "2026-11-20T12:00:00Z"
COMMON = dict(
    source="feedl", source_type="bookmaker", event_id="1", match="Australia vs England",
    team_a="Australia", team_b="England", gender_hint=None, competition="ODI Series",
    start_utc="2026-11-21T05:00:00Z", in_play=False, fetched_at=STAMP, fmt="ODI",
)


def mkt(name, type_, events, base=None):
    return {"id": 1, "name": name, "type": type_, "base": base, "event": {
        str(i): {"name": n, "price": p, "base": b} for i, (n, p, b) in enumerate(events)
    }}


def test_parse_fifty_and_top_and_fancy():
    markets = [
        mkt("HC Brook (England) to Score a Fifty in the Match", "BatsmantoScoreaFiftyintheMatch",
            [("Yes", 3.65, None), ("No", 1.24, None)]),
        mkt("Top Batter", "TopMatchBatsman",
            [("MR Marsh", 5.0, None), ("PD Salt", 6.0, None), ("T Banton", 7.0, None)]),
        mkt("Total Sixes", "TotalMatchSixes", [("Over ", 1.78, 13.5), ("Under ", 1.92, 13.5)], base=13.5),
        mkt("Australia Total Fours", "Team1TotalMatchFours", [("Over ", 1.87, 13.5), ("Under ", 1.83, 13.5)], base=13.5),
        mkt("England 1st Over Total Runs", "Team21stOverTotalRuns", [("Over ", 1.78, 6.5), ("Under ", 1.92, 6.5)], base=6.5),
        mkt("Match Winner", "P1XP2", [("W1", 1.9, None), ("W2", 2.0, None)]),
    ]
    rows, fancy, cat, left = feedl.parse_markets(markets, COMMON)
    assert any(r["market_type"] == "batter_milestone" and r["player"] == "HC Brook" and r["side"] == "over" for r in rows)
    assert any(r["market_type"] == "top_batter_match" and r["player"] == "MR Marsh" for r in rows)
    assert any(f["key"] == "match_sixes" and f["line"] == 13.5 for f in fancy)
    assert any(f["key"] == "team_total_fours" and f["team"] == "Australia" for f in fancy)
    assert any(f["key"] == "overs_1" and f["team"] == "England" for f in fancy)
    assert "Match Winner" in left
    assert any(c["mapped"] == "batter_milestone" for c in cat)


def test_settings_empty_without_env(monkeypatch):
    monkeypatch.delenv("FEEDL_WS", raising=False)
    monkeypatch.delenv("FEEDL_SITE", raising=False)
    monkeypatch.delenv("FEEDL_NAME", raising=False)
    assert feedl.settings() == {}
    assert feedl.published() == {}


def test_settings_ok(monkeypatch):
    monkeypatch.setenv("FEEDL_WS", "wss://swarm.feedl.invalid/")
    monkeypatch.setenv("FEEDL_SITE", "1")
    monkeypatch.setenv("FEEDL_NAME", "SwarmDemo")
    assert feedl.settings()["SITE"] == 1
    assert feedl.published() == {"feedl": "SwarmDemo"}


def test_toss_winner_pair():
    rows, fancy, cat, left = feedl.parse_markets([mkt("To Win the Toss", "TossWinner", [("Australia", 1.9, None), ("England", 1.9, None)])], COMMON)
    assert [(f["key"], f["team"], f["over"]) for f in fancy] == [("toss_winner", "Australia", 1.9), ("toss_winner", "England", 1.9)]
    assert not rows and "To Win the Toss" not in left


def test_live_lines_read_existing_fancy_and_ignore_match_odds():
    markets = [
        mkt("England Runs in Over 4", "OverRuns", [("Over ", 1.78, 6.5), ("Under ", 1.92, 6.5)], base=6.5),
        mkt("Match Winner", "P1XP2", [("England", 1.9, None), ("Australia", 2.0, None)]),
    ]
    assert feedl.live_lines(markets, "Test Book") == [
        {"kind": "ou", "market": "England Runs in Over 4", "line": 6.5, "over": 1.78, "under": 1.92, "book": "Test Book"}
    ]


def test_live_markets_take_the_names_the_engine_reads():
    markets = [
        mkt("Huzaifa Ahsan Total Runs 2 Way", "x", [("Over ", 1.8, 45.5), ("Under ", 1.9, 45.5)], base=45.5),
        mkt("Pakistan U19 Total Runs", "x", [("Over ", 1.8, 270.5), ("Under ", 1.9, 270.5)], base=270.5),
        mkt("30th Over, Pakistan U19 - Total Runs", "x", [("Over ", 1.8, 5.5), ("Under ", 1.9, 5.5)], base=5.5),
        mkt("2nd Innings, 53rd Over, England U19 - Total Runs", "x", [("Over ", 1.8, 2.5), ("Under ", 1.9, 2.5)], base=2.5),
    ]
    teams = ("Pakistan U19", "England U19")
    got = feedl.live_lines(markets, "Test Book", teams, limited=True)
    assert [(g["kind"], g.get("player") or g.get("team") or g.get("market"), g.get("inn")) for g in got] == [
        ("player_runs", "Huzaifa Ahsan", None), ("team_runs", "Pakistan U19", 1), ("ou", "Pakistan U19 Runs in Over 30", None), ("ou", "England U19 Runs in Over 53 2nd Innings", None)]
    # a match that may have two innings a side: the total does not say which, so it is not filed as an innings total
    assert feedl.live_lines(markets, "Test Book", teams)[1]["kind"] == "ou"


def test_an_over_written_without_its_ordinal_is_that_over_not_a_side_total():
    markets = [mkt("1st Innings, 61 Over, Lions - Total Runs", "x", [("Over ", 1.8, 3.5), ("Under ", 1.9, 3.5)], base=3.5)]
    [got] = feedl.live_lines(markets, "Test Book", ("Lions", "Dolphins"))
    assert (got["kind"], got["market"]) == ("ou", "Lions Runs in Over 61 1st Innings")


def test_live_listing_reads_the_books_integer_live_flag(monkeypatch):
    for k, v in (("FEEDL_WS", "wss://swarm.feedl.invalid/"), ("FEEDL_SITE", "1"), ("FEEDL_NAME", "SwarmDemo")):
        monkeypatch.setenv(k, v)
    started = {"team1_name": "Pakistan U19", "team2_name": "England U19", "start_ts": 1796443200, "markets_count": 2, "is_live": 1, "id": 7}

    class Fake:
        def __init__(self, *a):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *e):
            pass

        def call(self, command, params):
            if "game" in params["what"]:
                return {"data": {"game": {"7": started, "8": {**started, "id": 8, "is_live": 0}}}}
            return {"data": {"market": {"1": mkt("Huzaifa Ahsan Total Runs 2 Way", "x", [("Over ", 1.8, 45.5), ("Under ", 1.9, 45.5)], base=45.5)}}}

    monkeypatch.setattr(feedl, "Swarm", Fake)
    got = feedl.live_matches(dt.datetime(2026, 12, 5, 8, tzinfo=dt.timezone.utc), [])
    assert [(m["home"], [line["kind"] for line in m["lines"]]) for m in got] == [("Pakistan U19", ["player_runs"])]


def test_match_first_over_top_score_and_run_outs_take_the_keys_the_site_reads():
    """15 Dec 2026: the match's "1st Over Total Runs" was filed under a side key the site has no match row for, and the top score and run outs were not read."""
    markets = [
        mkt("1st Over Total Runs", "1stOverTotalRuns", [("Over ", 1.85, 4.5), ("Under ", 1.85, 4.5)], base=4.5),
        mkt("Highest Individual Score", "HighestIndividualScore", [("Over ", 1.83, 87.5), ("Under ", 1.87, 87.5)], base=87.5),
        mkt("Total Run Outs", "TotalRunOuts", [("Over ", 2.1, 0.5), ("Under ", 1.65, 0.5)], base=0.5),
    ]
    _rows, fancy, _cat, left = feedl.parse_markets(markets, COMMON)
    got = {(f["key"], f["scope"], f["team"], f["line"]) for f in fancy}
    assert got == {("first_over", "match", None, 4.5), ("top_score", "match", None, 87.5), ("match_runouts", "match", None, 0.5)}
    assert not left
