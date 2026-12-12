from cricket_site.parse import qualifies
from value_bets import tips_parse
from value_bets.tips_settle import settle_day

POST = "AUS v NZ 1st Test #PreMatch\n\nTotal 1st Day Runs\n\n295 Runs Not 🔻\n\nAvailable at the book"


def tip(**extra):
    return {"posted_at": "2026-12-06T18:23:00+00:00", "market": "day_1_runs", "match_a": "AUS", "match_b": "NZ",
            "side": "under", "line": 294.5, "odds": 2.0, "units": 1, **extra}


def days(runs, balls, date="2026-12-09"):
    return {"m": [{"date": date, "team_a": "Australia", "team_b": "New Zealand", "day": "1", "session": "", "runs": str(runs), "balls": str(balls)}]}


def test_day_total_post_is_read():
    pick = tips_parse.parse_tip_text(POST)
    assert (pick["market"], pick["side"], pick["line"], pick["odds"], pick["match_a"], pick["match_b"]) == ("day_1_runs", "under", 294.5, 2.0, "AUS", "NZ")


def test_full_day_is_graded_and_a_post_may_come_days_early():
    assert settle_day(tip(), days(280, 540))["status"] == "won"
    out = settle_day(tip(), days(301, 540))
    assert (out["status"], out["result_value"], out["pnl_u"]) == ("lost", 301, -1)


def test_reduced_day_is_void_unless_the_line_was_passed():
    assert settle_day(tip(), days(120, 300))["status"] == "void"
    assert settle_day(tip(), days(296, 300))["status"] == "lost"


def test_unknown_match_or_day_stays_open():
    assert settle_day(tip(), {}) is None
    assert settle_day(tip(), days(280, 540, "2026-12-20")) is None
    assert settle_day(tip(market="day_2_runs"), days(280, 540)) is None


def test_a_chase_that_lost_with_a_batter_unable_to_bat_does_not_void_the_match():
    """South Africa 357 in 50 overs, Bangladesh nine down in 39.4 (238 balls, under the 240 the 80% rule asks)."""
    match = {"fmt": 1, "overs": 50, "bpo": 6, "res": 0, "dls": 0, "full": 1, "winner": "South Africa",
             "innings": [{"team": "South Africa", "balls": 300, "wkts": 8}, {"team": "Bangladesh", "balls": 238, "wkts": 9}]}
    assert qualifies(match) == 1
    assert qualifies({**match, "dls": 1}) == 0


def live_body(summary="Stumps - Day 1", session="Stumps", innings=({"runs": 280, "overs": 87.3},), start="2026-12-09T02:20:00Z", status="live"):
    return {"matches": [{"id": "1", "fmt": "Test", "status": status, "start": start, "summary": summary, "session": session,
                         "teams": [{"name": "Australia"}, {"name": "New Zealand"}], "innings": list(innings)}]}


def test_day_one_total_is_graded_at_stumps_from_the_live_card():
    from value_bets.tips_settle import settle_live_day

    out = settle_live_day(tip(), live_body())
    assert (out["status"], out["result_value"], out["match_key"]) == ("won", 280, "Australia vs New Zealand")
    assert settle_live_day(tip(), live_body(innings=({"runs": 301, "overs": 90.0},)))["status"] == "lost"
    two = ({"runs": 150, "overs": 40.0}, {"runs": 100, "overs": 35.0})  # both sides batted on day 1
    assert settle_live_day(tip(), live_body(innings=two))["result_value"] == 250


def test_live_day_one_total_waits_for_stumps_and_voids_a_short_day():
    from value_bets.tips_settle import settle_live_day

    assert settle_live_day(tip(), live_body(summary="Live", session="")) is None  # play is on: the day is not over
    assert settle_live_day(tip(), live_body(summary="Stumps - Day 2")) is None  # day 2: the card holds two days
    assert settle_live_day(tip(market="day_2_runs"), live_body()) is None
    assert settle_live_day(tip(), live_body(innings=({"runs": 120, "overs": 50.0},)))["status"] == "void"  # 300 balls, a reduced day
    assert settle_live_day(tip(), live_body(innings=({"runs": 296, "overs": 50.0},)))["status"] == "lost"  # the line was passed anyway
    assert settle_live_day(tip(), live_body(start="2026-12-20T02:20:00Z")) is None


def test_verified_completed_day_is_fallback_not_an_override(tmp_path):
    from value_bets.tips_settle import verified_test_days

    path = tmp_path / "verified_test_days.csv"
    header = "date,team_a,team_b,day,session,runs,wickets,balls,source_url\n"
    row = "2026-12-09,Australia,New Zealand,1,,294,6,540,https://example.org/day-one-report\n"
    path.write_text(header + row)
    posted = tip(posted_at="2026-12-06T18:23:00Z", match_a="AUS", match_b="NZ", line=294.5)
    result = settle_day(posted, verified_test_days({}, path))
    assert (result["status"], result["result_value"]) == ("won", 294)
    existing = {"normal": [{"date": "2026-12-09", "team_a": "Australia", "team_b": "New Zealand",
                            "day": "1", "session": "", "runs": "295", "balls": "540"}]}
    assert verified_test_days(existing, path) == existing
    path.write_text(header + row + row)
    assert verified_test_days({}, path) == {}


def test_completed_test_innings_settles_before_match_result():
    from value_bets.tips_settle import settle_completed_test_innings

    pick = {"kind": "fancy", "market": "team_total_runs", "team": "IND W", "side": "under", "line": 370.5,
            "inn": 1, "odds": 2, "units": 1, "posted_at": "2026-12-10T08:22:00Z",
            "match_a": "SAW", "match_b": "INDW", "text": "IND W 1st Inns Runs 371 Not"}
    a, b = "South Africa Women", "India Women"
    card = {"fmt": "Test", "status": "live", "start": "2026-12-09T08:00:00Z", "teams": [{"name": a}, {"name": b}],
            "innings": [{"n": 1, "team": a, "runs": 276, "wkts": 10}, {"n": 2, "team": b, "runs": 457, "wkts": 10},
                        {"n": 3, "team": a, "runs": 159, "wkts": 2}]}
    grade = settle_completed_test_innings(pick, {"matches": [card]})
    assert (grade["status"], grade["result_value"], grade["pnl_u"]) == ("lost", 457, -1.0)
    assert settle_completed_test_innings({**pick, "inn": 0}, {"matches": [card]}) is None
    assert settle_completed_test_innings({**pick, "inn": 2}, {"matches": [card]}) is None
    card["innings"][1]["wkts"] = 9
    assert settle_completed_test_innings(pick, {"matches": [card]}) is None
