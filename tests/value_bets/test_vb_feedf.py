import datetime as dt
import json
import urllib.error
from collections import Counter
from pathlib import Path

import pytest

from value_bets import booklines, pipeline
from value_bets.adapters import feedf
from value_bets.adapters.base import multi_day
from value_bets.util import parse_ts

FIX = Path(__file__).parent / "fixtures"
STAMP = "2026-10-28T10:00:00Z"
ENV = {"FEEDF_NAME": "Test Book", "FEEDF_API": "https://api.invalid", "FEEDF_PREMIUM": "https://sb.invalid", "FEEDF_TENANT": "42"}


def J(name):
    return json.loads((FIX / name).read_text())


@pytest.fixture
def env(monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setenv("CV_FEEDF_SPACING_SECS", "0")


def england_sri_lanka():
    stub = next(c for c in J("feedf_names.json")["data"]["children"] if c["eventId"] == "36246014")
    return feedf._event(stub, feedf.menu_index(J("feedf_menu.json"))["36246014"], STAMP)


def test_live_fancy_reads_the_fresh_verified_fixture_and_only_approved_run_types(env, monkeypatch):
    event = {"eventId": "7", "eventName": "Pakistan U19 v England U19", "eventTypeId": "4", "eventDateTime": "05/12/2026 10:00:00"}
    names = {"data": {"children": [event]}}
    menu = {"data": {"children": [{"eventId": "7"}]}}
    price = {"backRuns": 8, "backOdds": 100, "layRuns": 7, "layOdds": 100}
    offers = {"data": [{"categoryDetails": {"catName": "Fancy Market"}, "markets": [
        {"marketType": name, "status": status, "runners": [price]} for name, status in (
            ("Only 21 Over Run PAK U19", "OPEN"), ("5th Wkt PAK U19", "OPEN"),
            ("45 Over Run PAK U19", "OPEN"), ("Hasnain Abbas Dar Run", "OPEN"),
            ("1st Inning 30 Over Last Digit", "OPEN"), ("25 Over Run PAK U19", "SUSPENDED"),
        )]}]}
    monkeypatch.setattr(feedf, "http_json", lambda url, **_: (
        names if "getEventNames" in url else menu if "loadPlayerMenu" in url else offers, {}))
    fixture = {"team_a": "Pakistan U19", "team_b": "England U19", "start_utc": "2026-12-05T04:30Z", "status": "Live", "format": "ODI"}
    now = parse_ts("2026-12-05T05:00:00Z")
    lines = feedf.live_matches(now, [fixture])[0]["lines"]
    assert {r.get("market") or r.get("player") for r in lines} == {
        "Pakistan U19 Runs in Over 21", "Pakistan U19 Runs at Fall of Wicket 5",
        "Pakistan U19 45 Over Runs", "Hasnain Abbas Dar",
    }
    assert feedf.live_matches(now, [{**fixture, "status": "Started"}]) == []
    assert feedf.live_matches(now, [{**fixture, "team_a": "Pakistan"}]) == []
    assert feedf.fetch("2026-12-05T05:00:00Z")[0] == []


def test_a_session_rate_is_even_money_at_100_and_back_and_lay_read_it_oppositely():
    # Yes (back) at R: 100 staked wins R. No (lay) at R: R staked wins 100.
    assert [feedf.dec(r) for r in (100, 85, 115, 0, None, "x")] == [2.0, 1.85, 2.15, None, None, None]
    assert [feedf.dec(r, lay=True) for r in (100, 115, 85, 130, 0, None)] == [2.0, 1.87, 2.176, 1.769, None, None]


def test_the_event_list_is_read_in_ist_and_the_menu_links_the_two_ids():
    ev = england_sri_lanka()
    assert (ev["home"], ev["away"], ev["sr"], ev["common"]["competition"]) == ("England", "Sri Lanka", 75329894, "One Day Internationals")
    assert ev["common"]["start_utc"] == "2026-10-29T08:00:00Z"  # 13:30 in Asia/Calcutta
    assert feedf.menu_index(J("feedf_menu.json")) == {"36246014": (75329894, "One Day Internationals"), "36246415": (75400001, "Emirates D20")}
    assert feedf.event_start("29/10/2026 20:00:00") == "2026-10-29T14:30:00Z" and feedf.event_start("nope") is None


def test_premium_gives_decimal_player_rows_and_two_way_fancy_lines_and_skips_suspended_markets():
    rows, fx, left = feedf.parse_premium(J("feedf_premium.json")["data"], england_sri_lanka(), STAMP)
    runs = [(r["player"], r["line"], r["side"], r["back"]) for r in rows if r["market_type"] == "batter_runs"]
    assert runs == [("Joe Root", 36.5, "over", 1.85), ("Joe Root", 36.5, "under", 1.85), ("Ben Duckett", 30.5, "over", 1.85), ("Ben Duckett", 30.5, "under", 1.85)]
    ms = {(r["player"], r["line"], r["side"]): r["back"] for r in rows if r["market_type"] == "batter_milestone"}
    assert ms[("Ben Duckett", 99.5, "over")] == 6.25 and ms[("Ben Duckett", 99.5, "under")] == 1.1 and ms[("Joe Root", 49.5, "over")] == 2.35  # "to score 100" is 99.5
    assert {r["source"] for r in rows} == {"feedf_p"} and {f["source"] for f in fx} == {"feedf_p"}
    got = {(f["key"], f["team"]): (f["line"], f["over"], f["under"], f["rules"]) for f in fx}
    assert got[("match_fours", None)] == (48.5, 1.9, 1.8, "void_below_80pct") and got[("match_sixes", None)] == (13.5, 1.75, 1.95, "void_below_80pct")
    assert got[("team_total_sixes", "England")] == (8.5, 2.15, 1.65, "void_below_80pct")  # the suspended duplicate of this market carries no prices
    assert len([f for f in fx if f["key"] == "team_total_sixes"]) == 2 and all("bat_first" not in f for f in fx)  # no batting-order condition in premium
    pp = [(r["player"], r["line"], r["side"], r["back"]) for r in rows if r["market_type"] == "player_points"]
    assert pp == [("Harry Brook", 34.5, "over", 1.85), ("Harry Brook", 34.5, "under", 1.85)]  # the suspended duplicate has no prices
    assert left["Winner (incl. super over)"] == 1 and left["Top batter"] == 1 and "Brook, Harry total player performance" not in left


def test_fancy_yes_is_over_line_minus_half_and_no_is_under_line_minus_half():
    rows, fx, left = feedf.parse_fancy(J("feedf_fancy.json")["data"], england_sri_lanka(), STAMP)
    # B Duckett 30 / 30 at rates 85 / 115: Yes wins at 30 or more (over 29.5, back 85 = 1.85), No wins at 29 or fewer (under 29.5, lay 115: 115 staked wins 100 = 1.87)
    assert [(r["player"], r["line"], r["side"], r["back"]) for r in rows if r["player"] == "B Duckett"] == [("B Duckett", 29.5, "over", 1.85), ("B Duckett", 29.5, "under", 1.87)]
    assert {r["source"] for r in rows} == {"feedf_f"} and {f["source"] for f in fx} == {"feedf_f"}
    by = {(f["key"], f["line"]): f for f in fx}
    # 50 over runs, England: Yes 316 (over 315.5) and No 312 (under 311.5), both at rate 100: two one-sided lines a gap apart
    assert (by["overs_50", 315.5]["over"], by["overs_50", 315.5]["under"]) == (2.0, None)
    assert (by["overs_50", 311.5]["over"], by["overs_50", 311.5]["under"]) == (None, 2.0)
    assert by["overs_50", 315.5]["team"] == "England" and by["overs_50", 315.5]["bat_first"] and by["overs_50", 315.5]["rules"] == "void_any_ball"
    # 10 Over Run ENG 61 / 59: over 60.5 and under 58.5; fancy side run lines void if that side bowls first
    assert (by["overs_10", 60.5]["over"], by["overs_10", 58.5]["under"], by["overs_10", 60.5]["team"]) == (2.0, 2.0, "England")
    assert by["overs_10", 60.5]["bat_first"] and by["overs_50", 315.5]["bat_first"]
    # Match 1st Over Run Adv 5 / 4: over 4.5 and under 3.5
    assert (by["first_over", 4.5]["over"], by["first_over", 3.5]["under"]) == (2.0, 2.0)
    # match fours 50 / 47: over 49.5, under 46.5; fifties 3 / 3 at 80 / 130: one two-way line at 2.5
    assert (by["match_fours", 49.5]["over"], by["match_fours", 46.5]["under"]) == (2.0, 2.0)
    assert (by["match_50s", 2.5]["over"], by["match_50s", 2.5]["under"], by["match_50s", 2.5]["rules"]) == (1.8, 1.769, "not_voided_by_lost_balls")
    # player performance (fantasy points: 1 per run, 20 per wicket, 10 per catch, 25 per stumping): H Brook 32 / 34 at 100 / 100 is Yes at 34 (over 33.5) and No at 32 (under 31.5)
    assert [(r["player"], r["market_type"], r["line"], r["side"], r["back"]) for r in rows if r["market_type"] == "player_points"] == [("H Brook", "player_points", 33.5, "over", 2.0), ("H Brook", "player_points", 31.5, "under", 2.0)]
    # not read: wicket-fall, meter and khado markets
    assert {"1st Wkt Meter Eng"} <= set(left) and "H Brook" not in left and "Match 1st Over Run Adv" not in left


def test_a_suspended_or_ball_running_market_is_not_a_price():
    data = J("feedf_fancy.json")["data"]
    for c in data:
        for m in c["markets"]:
            m["status"] = "SUSPENDED"
    assert feedf.parse_fancy(data, england_sri_lanka(), STAMP)[:2] == ([], [])
    prem = J("feedf_premium.json")["data"]
    for m in prem:
        m["marketStatus"] = "Suspended"
    assert feedf.parse_premium(prem, england_sri_lanka(), STAMP)[:2] == ([], [])


def test_team_abbreviations_match_one_side_only():
    assert feedf.abbreviates("ENG", "England") and feedf.abbreviates("SL", "Sri Lanka") and feedf.abbreviates("AFG", "Afghanistan")
    assert not feedf.abbreviates("SL", "England") and not feedf.abbreviates("ENG", "Sri Lanka")
    assert feedf.person("Duckett", "Ben") == "Ben Duckett"


def test_a_test_day_and_session_run_market_is_a_match_line_not_a_player_called_day():
    data = [{"categoryDetails": {"catName": "Fancy Market"}, "markets": [
        {"marketId": "1", "marketType": "Total 2nd Day Runs", "status": "OPEN", "runners": [
            {"backOdds": 100, "layOdds": 100, "backRuns": 300, "layRuns": 298}]},
        {"marketId": "2", "marketType": "First Day Runs", "status": "OPEN", "runners": [
            {"backOdds": 100, "layOdds": 100, "backRuns": 320, "layRuns": 320}]},
        {"marketId": "3", "marketType": "Day 3 - 1st Session", "status": "OPEN", "runners": [
            {"backOdds": 100, "layOdds": 100, "backRuns": 90, "layRuns": 88}]},
    ]}]
    rows, fx, left = feedf.parse_fancy(data, england_sri_lanka(), STAMP)
    assert rows == []
    by = {(f["key"], f["scope"], f["line"]): (f["over"], f["under"]) for f in fx}
    assert by[("day_2_runs", "match", 299.5)] == (2.0, None) and by[("day_2_runs", "match", 297.5)] == (None, 2.0)
    assert by[("day_1_runs", "match", 319.5)] == (2.0, 2.0)  # the book quoted Yes and No on the same line
    assert by[("day_3_s1_runs", "match", 89.5)][0] == 2.0 and by[("day_3_s1_runs", "match", 87.5)][1] == 2.0  # a day's session is its own match line


def test_not_configured_is_skipped_and_the_book_is_published_under_its_configured_name(env, monkeypatch):
    assert feedf.published() == {"feedf_p": "Test Book Premium", "feedf_f": "Test Book Fancy"}  # one book, two feeds, two names
    assert booklines.public({"a": "feedf_p", "b": "feedf_f"}) == {"a": "Test Book Premium", "b": "Test Book Fancy"}
    assert "feedf" in {m.NAME for m in pipeline.adapters()}
    for k in ENV:
        monkeypatch.delenv(k)
    assert feedf.published() == {} and feedf.settings() == {}
    with pytest.raises(feedf.Skip):
        feedf.fetch(STAMP)


def serve(monkeypatch, fail=None):
    calls = []

    def get(url, headers=None, retries=0, **_):
        calls.append((url, headers))
        if fail and fail in url:
            raise urllib.error.HTTPError(url, 429, "slow down", {}, None)
        for key, name in (("getEventNames", "feedf_names.json"), ("loadPlayerMenu", "feedf_menu.json"), ("getFancyEventDetails", "feedf_fancy.json"), ("getMarketWithOdds", "feedf_premium.json")):
            if key in url:
                return J(name), {}
        raise AssertionError(url)

    monkeypatch.setattr(feedf, "http_json", get)
    return calls


def test_a_run_reads_the_list_and_menu_once_and_each_upcoming_match_twice(env, monkeypatch):
    calls = serve(monkeypatch)
    rows, raw = feedf.fetch(STAMP)  # now is 10:00 UTC on the 28th: England v Sri Lanka (29th, 08:00) and Afghanistan v Zimbabwe (29th, 14:30) are in the horizon
    paths = [u.replace("https://api.invalid", "").replace("https://sb.invalid", "SB") for u, _ in calls]
    assert paths[:2] == ["/exchange/v2/dashboard/getEventNames", "/exchange/v2/dashboard/loadPlayerMenu"]
    assert sum("getFancyEventDetails" in p for p in paths) == 2 and sum("getMarketWithOdds" in p for p in paths) == 2
    assert "SB/exsr/v1/sports/getMarketWithOdds?eventId=75329894&etId=21" in paths and "SB/exsr/v1/sports/getMarketWithOdds?eventId=75400001&etId=21" in paths
    assert all(h == {"x-timeZone": "Asia/Calcutta", "Tenant-ID": "42"} for _, h in calls)  # the only headers: a time zone and the account id; no session
    assert {r["source"] for r in rows} == {"feedf_p", "feedf_f"} and all(r["start_utc"] in ("2026-10-29T08:00:00Z", "2026-10-29T14:30:00Z") for r in rows)
    assert raw["books"]["Test Book"]["events"] == 2 and len(raw["fancy"]) == raw["books"]["Test Book"]["fancy"] > 0
    assert {f["source"] for f in raw["fancy"]} == {"feedf_p", "feedf_f"} and all(f["kind"] == "bookmaker" for f in raw["fancy"])
    # the same market in both feeds (match fours) stays two lines from two sources: premium 48.5 two-way, fancy 49.5 / 46.5 one-sided
    fours = {(f["source"], f["line"]) for f in raw["fancy"] if f["key"] == "match_fours"}
    assert {("feedf_p", 48.5), ("feedf_f", 49.5), ("feedf_f", 46.5)} <= fours


def test_an_http_error_ends_the_run_for_the_book_and_keeps_what_was_read(env, monkeypatch):
    serve(monkeypatch, fail="getMarketWithOdds")
    rows, raw = feedf.fetch(STAMP)
    assert raw["books"]["Test Book"]["stopped"] == "HTTP 429" and raw["books"]["Test Book"]["events"] == 0
    assert rows  # the first match's fancy rows were read before the premium call failed


def test_a_stray_comma_in_the_event_name_is_dropped_and_multi_day_matches_are_read(env, monkeypatch):
    stub = {"eventId": "1", "eventName": "South Australia v Western Australia,", "eventDateTime": "29/10/2026 05:30:00"}
    ev = feedf._event(stub, (1, "Sheffield Shield 2026-27"), STAMP)
    assert (ev["home"], ev["away"], ev["common"]["match"]) == ("South Australia", "Western Australia", "South Australia vs Western Australia")
    assert all(multi_day(c) for c in ("Test Matches", "Sheffield Shield 2026-27", "Ranji Trophy Plate 2026-27", "Presidents Trophy"))
    assert not any(multi_day(c) for c in ("One Day Internationals", "Ford Trophy", "Global T20 Canada", "International Twenty20 Matches", "WBBL"))
    names = J("feedf_names.json")
    names["data"]["children"].append({**stub, "eventTypeId": "4"})
    menu = J("feedf_menu.json")
    menu["data"][0]["children"].append({"data": {"name": "Sheffield Shield"}, "children": [{"betRadarId": "sr:match:7", "eventId": "1", "eventName": stub["eventName"]}]})
    monkeypatch.setattr(feedf, "http_json", lambda url, headers=None, retries=0, **_: (names if "getEventNames" in url else menu if "loadPlayerMenu" in url else (J("feedf_fancy.json") if "Fancy" in url else J("feedf_premium.json")), {}))
    rows, raw = feedf.fetch(STAMP)
    assert "multi-day match" not in raw["books"]["Test Book"]["left_out"]
    assert "South Australia vs Western Australia" in {r["match"] for r in rows}


def test_the_fairwin_test_menu_is_read_with_the_innings_it_names():
    """The live FairWin Test menu (captured 2026-12-16): 22 of its 24 market names now read; only the two first-wicket partnership-boundary markets (need ball by ball) stay out."""
    data = J("feedf_test_fancy.json")["data"]
    stub = {"eventId": "36394674", "eventName": "South Africa v England", "eventDateTime": "17/12/2026 13:30:00"}
    ev = feedf._event(stub, (None, "Test Matches"), STAMP)
    rows, fx, left = feedf.parse_fancy(data, ev, STAMP)
    assert len(rows) == 36 and Counter(r["market_type"] for r in rows) == Counter(
        {"player_points": 20, "batter_runs": 8, "batter_boundaries": 8})
    assert all(r["inn"] == 1 for r in rows if r["market_type"] != "player_points")
    assert {f["key"] for f in fx} == {"first_over", "overs_5", "overs_10", "match_fours", "match_extras",
                                      "match_50s", "match_wickets", "match_ducks", "highest_over", "top_score", "fow1"}
    assert len(fx) == 25
    # the new fall-of-1st-wicket market is a side's own innings, never "void if that side bowls first"
    falls = sorted((f["team"], f["line"]) for f in fx if f["key"] == "fow1")
    assert falls == [("England", 22.5), ("South Africa", 25.5)]
    assert not any(f.get("bat_first") for f in fx if f["key"] == "fow1")
    # the 1st-Inn player names carry inn=1 (not the whole Test) and use the new boundaries stat
    players = {(r["player"], r["market_type"]) for r in rows if r["market_type"] != "player_points"}
    assert players == {("A Markram", "batter_runs"), ("M Ackerman", "batter_runs"), ("B Duckett", "batter_runs"), ("E Gay", "batter_runs"),
                       ("A Markram", "batter_boundaries"), ("M Ackerman", "batter_boundaries"), ("B Duckett", "batter_boundaries"), ("E Gay", "batter_boundaries")}
    assert all(r["inn"] == 1 for r in rows if r["market_type"] != "player_points")
    assert dict(left) == {"1st Wkt Pship Boundaries SA  Adv": 1, "1st Wkt Pship Boundaries ENG  Adv": 1}


def test_a_multi_day_teams_first_innings_fours_line_is_scoped_to_its_first_innings():
    ev = feedf._event({"eventId": "36394674", "eventName": "South Africa v England", "eventDateTime": "17/12/2026 13:30:00"},
                      (None, "Test Matches"), STAMP)
    mk = {"marketName": "1st innings - England total fours", "marketStatus": "Active", "marketId": 9,
          "uofOutComeOdds": [{"name": "over 22.5", "odd": 1.85, "active": True}, {"name": "under 22.5", "odd": 1.95, "active": True}]}
    _, fx, _ = feedf.parse_premium([mk], ev, STAMP)
    assert [(f["key"], f["team"], f.get("inn")) for f in fx] == [("team_total_fours", "England", 1)]
    # limited overs keep the same key unscoped, as before
    limited, limfx, _ = feedf.parse_premium([mk], england_sri_lanka(), STAMP)
    assert limfx and limfx[0].get("inn") is None


def test_a_player_performance_name_without_a_comma_is_read_as_it_is():
    ev = england_sri_lanka()
    mk = {"marketName": "Samantha Bates total player performance", "marketStatus": "Active", "marketId": 5, "uofOutComeOdds": [{"name": "over 40.5", "odd": 1.85, "active": True}, {"name": "under 40.5", "odd": 1.85, "active": True}]}
    rows, _, left = feedf.parse_premium([mk], ev, STAMP)
    assert [(r["player"], r["market_type"], r["line"], r["side"], r["back"]) for r in rows] == [("Samantha Bates", "player_points", 40.5, "over", 1.85), ("Samantha Bates", "player_points", 40.5, "under", 1.85)] and not left


def test_a_premium_players_lines_carry_the_innings_the_market_name_wrote():
    rows, _, _ = feedf.parse_premium(J("feedf_premium.json")["data"], england_sri_lanka(), STAMP)
    named = [r for r in rows if r["market_type"] in ("batter_runs", "batter_milestone")]
    assert named and all(r["inn_hint"] == 1 for r in named)  # "1st innings - <Last, First> total / to score N"
    assert all(r.get("inn_hint") is None for r in rows if r["market_type"] == "player_points")


def test_a_leading_acronym_stays_whole_in_a_short_name():
    assert feedf.abbreviates("MIE", "MI Emirates")
    assert not feedf.abbreviates("MIE", "Sharjah Warriors")
    assert feedf.live_side("MIE", ("MI Emirates", "Sharjah Warriors")) == "MI Emirates"


def test_started_match_is_found_under_the_books_other_name_for_a_side():
    from value_bets.inplay_extra import verified_live

    now = dt.datetime(2026, 12, 5, 6, tzinfo=dt.timezone.utc)
    start = dt.datetime(2026, 12, 4, 23, 30, tzinfo=dt.timezone.utc)
    row = {"team_a": "New South Wales", "team_b": "Western Australia", "status": "Live", "start_utc": "2026-12-04T23:30Z", "format": "FC", "series": "Sheffield Shield", "gender": "male"}
    assert verified_live([row], now, "New South Wales Blues", "Western Australia", start)
    assert not verified_live([row], now, "New South Wales Blues W", "Western Australia W", start)
    assert not verified_live([row], now, "New South Wales Blues", "Victoria", start)


def test_a_first_class_match_relisted_each_day_is_ours_and_keeps_our_start():
    from value_bets.inplay_extra import fixture_kickoff, schedule_row

    now = dt.datetime(2026, 12, 5, 6, tzinfo=dt.timezone.utc)
    row = {"team_a": "South Australia", "team_b": "Tasmania", "status": "Live", "start_utc": "2026-12-03T00:00Z", "format": "FC", "series": "Sheffield Shield", "gender": "male"}
    day3 = dt.datetime(2026, 12, 5, 0, tzinfo=dt.timezone.utc)
    got = schedule_row([row], now, "South Australia Redbacks", "Tasmanian Tigers", day3)
    assert got is row and fixture_kickoff(got, "2026-12-05T00:00:00Z") == "2026-12-03T00:00:00Z"
    # another hour of the day is another match, and a one-day match is never re-dated
    assert schedule_row([row], now, "South Australia", "Tasmania", day3 + dt.timedelta(hours=4)) is None
    assert schedule_row([{**row, "format": "T20"}], now, "South Australia", "Tasmania", day3) is None


def test_live_session_keeps_other_markets_under_their_own_names():
    sides = ("Pakistan U19", "England U19")
    names = lambda name: [q["market"] for q in feedf.live_session(name, sides, "B", (4.5, 1.9), (4.5, 1.8))]  # noqa: E731
    assert names("5th wkt Pship Boundaries  PAK U19") == ["Pakistan U19 5th wkt Pship Boundaries"]
    assert names("5th  wkt Caught Out  PAK U19") == ["Pakistan U19 5th wkt Caught Out"]
    assert names("Huzaifa Ahsan Boundaries") == ["Huzaifa Ahsan Boundaries"]
    for left_out in ("Match Odds", "1st Inning 30 Over Last Digit", "Next Ball Run", "Lucky Number"):
        assert names(left_out) == [], left_out


def test_a_premium_batters_fours_are_his_and_a_live_innings_total_is_a_side_total():
    ou = [{"name": "over 2.5", "odd": 1.9, "active": True}, {"name": "under 2.5", "odd": 1.8, "active": True}]
    mk = {"marketName": "1st innings - Brits, Tiaan total fours", "marketStatus": "Active", "marketId": 5, "uofOutComeOdds": ou}
    rows, fancy, _ = feedf.parse_premium([mk], {"id": 1, "home": "Titans", "away": "Lions", "common": {}}, "2026-12-07T00:00:00Z")
    assert [(r["player"], r["market_type"], r["side"], r["inn_hint"]) for r in rows] == [("Tiaan Brits", "batter_fours", "over", 1), ("Tiaan Brits", "batter_fours", "under", 1)] and fancy == []
    for name in ("1st Innings Run DOL", "Dolphins 1st Inning Runs"):
        got = feedf.live_session(name, ("Dolphins", "Lions"), "B", (256.5, 2.0), (254.5, 2.0))
        assert [(x["kind"], x["team"], x["inn"], x["line"]) for x in got] == [("team_runs", "Dolphins", 1, 256.5), ("team_runs", "Dolphins", 1, 254.5)], name


def test_numbered_odi_sessions_and_50_over_quotes_never_share_a_market():
    event = england_sri_lanka()
    marks = [
        {"marketType": f"{overs} Over Run {team} Adv", "status": "OPEN",
         "runners": [{"backRuns": line, "backOdds": 100}]}
        for overs, team, line in [(20, "ENG", 121), (25, "ENG", 172), (30, "ENG", 192),
                                 (50, "ENG", 344), (20, "SL", 95), (50, "SL", 273)]
    ]
    _, fx, _ = feedf.parse_fancy(
        [{"categoryDetails": {"catName": "Fancy Market"}, "markets": marks}], event, STAMP)
    assert [(x["key"], x["team"], x["line"], x["over"], x["under"], x["bat_first"]) for x in fx] == [
        (f"overs_{n}", team, line - 0.5, 2.0, None, True)
        for n, team, line in [(20, "England", 121), (25, "England", 172), (30, "England", 192),
                              (50, "England", 344), (20, "Sri Lanka", 95), (50, "Sri Lanka", 273)]
    ]
