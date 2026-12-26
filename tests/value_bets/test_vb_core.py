import gzip
import io
import json

import pytest

from value_bets import config, store, util
from value_bets.adapters import betfair, moviodds, oddsapi, smarkets
from value_bets.names import PlayerResolver, TeamResolver, norm_team
from value_bets.pricing import devig, edge, effective_odds, exchange_mid, kelly_pct
from value_bets.util import ist, parse_ts


def test_devig_two_way_and_power():
    p = devig([1.83, 1.83])
    assert abs(sum(p) - 1) < 1e-9 and abs(p[0] - 0.5) < 1e-9
    q = devig([2.0, 4.0, 6.0, 15.0, 30.0])
    assert abs(sum(q) - 1) < 1e-6
    raw = [1 / o for o in (2.0, 4.0, 6.0, 15.0, 30.0)]
    # power method takes proportionally more margin off longshots
    assert q[-1] / (raw[-1] / sum(raw)) < q[0] / (raw[0] / sum(raw))


def test_edge_kelly_commission():
    assert abs(edge(0.5, 2.2, "moviodds_bet365") - 0.1) < 1e-9
    assert effective_odds(3.0, "smarkets") == pytest.approx(1 + 2 * 0.98)
    assert kelly_pct(0.4, 2.0, "x") == 0.0
    k = kelly_pct(0.55, 2.0, "x")
    assert 0 < k <= config.get("MAX_STAKE_PCT")
    assert exchange_mid(2.0, 2.04) == pytest.approx((0.5 + 1 / 2.04) / 2)
    assert exchange_mid(2.0, 4.0) is None  # spread too wide


def test_parse_ts_variants():
    assert ist(parse_ts("2026-10-17T13:30:00Z")) == "2026-10-17 19:00 IST"
    assert ist(parse_ts("2026-10-17 13:30:00+00")) == "2026-10-17 19:00 IST"
    assert ist(parse_ts("2026-10-17T03:38:15.875591596Z"))[:10] == "2026-10-17"


def test_team_resolver():
    t = TeamResolver({"male": {"India": 100, "Queensland": 50, "West Indies": 90},
                      "female": {"Australia": 40, "New Zealand": 40}})
    assert t.resolve("India T20", "male") == "India"
    assert t.resolve("Queensland Bulls", "male") == "Queensland"
    assert norm_team("Australia (W)") == ("australia", "female")
    assert t.resolve("New Zealand Women", "female") == "New Zealand"
    assert t.resolve("Afghanistan", "male") is None


def test_team_resolver_nz_domestic():
    """The schedule says "Auckland" / "Northern Brave", the books "Auckland Aces" / "Northern Districts": one side each, so a priced match finds its fixture."""
    t = TeamResolver({"male": {"Auckland": 40, "Auckland Aces": 60, "Wellington": 40, "Wellington Firebirds": 60, "Otago": 30, "Otago Volts": 60,
                               "Northern Districts": 80, "Canterbury": 90, "Central Stags": 70}})
    for sched, book in [("Auckland", "Auckland Aces"), ("Wellington", "Wellington Firebirds"), ("Otago", "Otago Volts"),
                        ("Northern Brave", "Northern Districts"), ("Canterbury", "Canterbury Kings"), ("Central Stags", "Central Stags")]:
        assert t.resolve(sched, "male") == t.resolve(book, "male") is not None, (sched, book)


def test_team_resolver_boland_is_the_rocks():
    """The schedule says "Rocks" (the side the recent matches are filed under), the books "Boland" (the old Base name): one side, so a priced match finds its fixture."""
    t = TeamResolver({"male": {"Boland": 22, "Rocks": 30, "Dolphins": 90}})
    assert t.resolve("Boland", "male") == t.resolve("Rocks", "male") == "Rocks"


def test_australian_state_aliases_join_the_scheduled_first_class_fixture():
    from value_bets.pipeline import detect_fmt, fixture_for_cluster, resolve_events

    tres = TeamResolver({"male": {"Australia": 150, "New South Wales": 40, "Western Australia": 40, "Tasmania": 45, "South Australia": 45},
                         "female": {"Australia": 80}})
    assert tres.resolve("South Australia Redbacks") == "South Australia"
    assert tres.resolve("Tasmania Tigers") == tres.resolve("Tasmanian Tigers") == "Tasmania"
    assert tres.resolve("Western Australia Warriors", "female") is None

    start = "2026-12-02T23:30:00Z"
    book = {"source": "book", "event_id": "1", "gender_hint": "male", "team_a": "New South Wales", "team_b": "Western Australia Warriors", "start_utc": start}
    clusters, unmatched = resolve_events([book], None, tres)
    assert unmatched == []
    cluster = clusters[book["event_key"]]
    assert cluster["canon"] == ("New South Wales", "Western Australia")
    cluster["canon_teams"] = list(cluster["canon"])
    fixture = {"gender": "male", "team_a": "New South Wales", "team_b": "Western Australia", "start_utc": start, "format": "FC"}
    assert fixture_for_cluster(cluster, [fixture], tres) == fixture
    assert detect_fmt([], False, fixture["format"], "ODI") == ("MULTI", "fixtures")


def test_player_resolver(monkeypatch, tmp_path):
    # Exercise roster matching with synthetic IDs, independent of generated production aliases.
    monkeypatch.setattr(config, "MAPPINGS", tmp_path)
    ros = {"India": [("Ishan Kishan", "a1", "2026-10-11", 30), ("Kuldeep Yadav", "a2", "2026-10-11", 40),
                     ("MP Yadav", "a3", "2026-10-11", 10), ("Prince Yadav", "a4", "2026-10-11", 5)],
           "West Indies": [("SD Hope", "b1", "2026-10-11", 60)]}
    p = PlayerResolver(ros)
    assert p.resolve("IPKP Kishan", ["India", "West Indies"])["player_id"] == "a1"
    assert p.resolve("Shai Hope", ["India", "West Indies"])["player_id"] == "b1"
    assert p.resolve("Kuldeep Singh Yadav", ["India"])["player_id"] == "a2"
    assert p.resolve("Mayank Yadav", ["India"])["player_id"] == "a3"
    assert p.resolve("Nobody Atall", ["India"]) is None


def test_checked_full_name_cannot_borrow_a_different_roster_id(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "MAPPINGS", tmp_path)
    (tmp_path / "players.csv").write_text("Shai Hope,1fc6ef83\n")
    teams = ["India", "West Indies"]

    def roster(pid):
        return {"West Indies": [("SD Hope", pid, "2026-10-11", 60)]}

    assert PlayerResolver(roster("b1")).resolve("Shai Hope", teams) is None
    assert PlayerResolver(roster("1fc6ef83")).resolve("Shai Hope", teams)["player_id"] == "1fc6ef83"


def test_player_resolver_hand_link_follows_a_player_who_moved(monkeypatch):
    """A checked spelling in players.csv finds the player when the match names one side and the registry holds him under another (Dunkley: England, now the Sixers)."""
    ros = {"England": [("SIR Dunkley", "d1", "2026-10-01", 50)], "Sydney Sixers": [("A Other", "o1", "2026-10-01", 5)]}
    p = PlayerResolver(ros)
    p.map = {"dunkley": ["d1"]}
    assert p.resolve("Dunkley", ["Sydney Sixers"])["player_id"] == "d1"
    assert p.resolve("Dunkley", ["Sydney Sixers"])["team"] == "Sydney Sixers"
    both = p.resolve("Dunkley", ["Sydney Sixers", "Perth Scorchers"])  # no side on the line: he gets his id, the side stays open
    assert both["player_id"] == "d1" and both["team"] is None
    assert p.resolve("Nobody", ["Sydney Sixers"]) is None
    # a bare initial + surname: the roster decides first
    ros2 = {"England": [("SIR Dunkley", "d1", "2026-10-01", 50)], "Perth": [("D Shaw", "s1", "2026-10-01", 9)]}
    q = PlayerResolver(ros2)
    q.map = {"d shaw": ["d1"]}
    assert q.resolve("D Shaw", ["Perth"])["player_id"] == "s1", "the other D Shaw on his own roster is not overridden"
    assert q.resolve("D Shaw", ["Sydney Sixers"])["player_id"] == "d1", "nobody on the roster: the checked id is used"


def test_optional_adapters_noop(monkeypatch):
    for k in ("ODDS_API_KEY", "BETFAIR_APP_KEY", "BETFAIR_USERNAME", "BETFAIR_PASSWORD"):
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(oddsapi.Skip):
        oddsapi.fetch("t")
    with pytest.raises(betfair.Skip):
        betfair.fetch("t")


def test_oddsapi_budget_guard(monkeypatch, tmp_path):
    monkeypatch.setenv("ODDS_API_KEY", "dummy")
    st = tmp_path / "u.json"
    from value_bets.util import iso, now_utc
    st.write_text(json.dumps({"month": now_utc().strftime("%Y-%m"), "credits": 3, "last_call": iso(now_utc())}))
    monkeypatch.setattr(oddsapi, "STATE", st)
    with pytest.raises(oddsapi.Skip):  # called within the min interval -> no network, no credits spent
        oddsapi.fetch("t")


def test_smarkets_classifier():
    assert smarkets.classify("Winner") == ("match_winner", None)
    assert smarkets.classify("India top batsman") == ("top_batter_team", "India")
    assert smarkets.classify("Team with Top Batsman") == (None, None)
    assert smarkets.classify("India top batsman - Innings 1") == (None, None)


def test_moviodds_parse(monkeypatch):
    sample = {"matches": [{"id": "1", "home": "India", "away": "West Indies", "league": "x T20", "in_play": False,
                           "kickoff_utc": "2026-10-17T13:30:00Z", "quotes": [
        {"group_name": "To Win the Match", "label": "India", "odds_dec": 1.33, "market_id": "1246"},
        {"group_name": "Batsman Match Runs", "side": "Over", "line": "SV Samson", "handicap": "27.5",
         "label": "27.5", "n2": "India", "odds_dec": 1.8333, "market_id": "300331"},
        {"group_name": "Player of the Match", "label": "X", "odds_dec": 9.0, "market_id": "346"}]},
                          {"id": "2", "home": "A", "away": "B", "league": "x", "in_play": True, "kickoff_utc": "2026-10-17T13:30:00Z",
                           "quotes": [{"group_name": "Batsman Match Runs", "side": "Over", "line": "X", "handicap": "10.5",
                                       "label": "10.5", "n2": "A", "odds_dec": 1.9, "market_id": "9"}]}]}
    seen = {}

    def fake_http(url, **kw):
        seen["headers"] = kw.get("headers") or {}
        return sample, {}

    monkeypatch.setenv("PRICE_FEED_KEY", "mo_test_key")
    monkeypatch.setattr(moviodds, "http_json", fake_http)
    monkeypatch.setattr(moviodds, "host", lambda name: "https://feed.invalid/odds?sport=cricket")
    rows, _ = moviodds.fetch("t")
    assert seen["headers"].get("X-API-Key") == "mo_test_key"
    assert len(rows) == 2  # in-play match dropped
    r = rows[1]
    assert r["market_type"] == "batter_runs" and r["line"] == 27.5 and r["side"] == "over"
    assert r["start_ist"] == "2026-10-17 19:00 IST"
    assert r["in_play"] is False


def test_moviodds_api_headers_empty_without_key(monkeypatch):
    monkeypatch.delenv("PRICE_FEED_KEY", raising=False)
    assert moviodds.api_headers() == {}


def test_alert_dedupe(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "ALERTS", tmp_path / "alerted.json")
    monkeypatch.setattr(config, "OUT", tmp_path)
    v = {"event_key": "e", "market_type": "match_winner", "team_scope": "", "selection": "India", "line": None,
         "side": None, "edge": 0.06, "start_utc": "2999-01-01T00:00:00Z"}
    assert len(store.new_alerts([v])) == 1
    assert len(store.new_alerts([v])) == 0                      # same bet: no repeat
    assert len(store.new_alerts([{**v, "edge": 0.08}])) == 0    # +2pp: below re-alert delta
    out = store.new_alerts([{**v, "edge": 0.095}])               # +3.5pp vs last alert
    assert len(out) == 1 and out[0]["realert"]


def test_innings_scoped_prices_never_reach_the_pricing():
    from value_bets.pipeline import whole_match
    rows = [{"id": 1, "inn": None}, {"id": 2, "inn": 1}, {"id": 3}, {"id": 4, "inn": 2}]
    assert [r["id"] for r in whole_match(rows)] == [1, 3]


def test_performance_markets_lists_what_sources_offered_and_no_adapter_reads():
    from value_bets.pipeline import performance_markets
    raws = {"feedk": {"books": {"A": {"left_out": {"Player Performance": 2, "Top Batter": 1}}}},
            "moviodds_bet365": {"matches": [{"quotes": [{"group_name": "Player Performance Points"}, {"group_name": "Match Totals"}]}]},
            "feedf": {"books": {"B": {"left_out": {"Winner": 1}}}}, "smarkets": None}
    assert performance_markets(raws) == {"feedk": ["Player Performance"], "moviodds_bet365": ["Player Performance Points"]}
    raws["moviodds_bet365"]["matches"][0]["quotes"].append({"group_name": "Player Performance"})  # a group the mirror adapter reads is not "not read yet"
    assert performance_markets(raws)["moviodds_bet365"] == ["Player Performance Points"]


def test_the_book_a_mirror_reads_player_performance_like_its_other_over_unders(monkeypatch):
    quote = lambda side: {"group_name": "Player Performance", "line": "Hayley Matthews", "n2": "Melbourne Renegades", "side": side, "handicap": "45.5", "odds_dec": 1.9, "market_id": "7"}  # noqa: E731
    feed = {"matches": [{"id": "m1", "home": "Melbourne Renegades", "away": "Sydney Thunder", "kickoff_utc": "2026-10-29T04:40:00Z", "in_play": False, "league": "WBBL", "quotes": [quote("Over"), quote("Under")]}]}
    monkeypatch.setattr(moviodds, "http_json", lambda *a, **k: (feed, {}))
    monkeypatch.setattr(moviodds, "host", lambda name: "https://feed.invalid")
    rows, _ = moviodds.fetch("2026-10-28T10:00:00Z")
    assert [(r["market_type"], r["player"], r["side"], r["line"], r["back"]) for r in rows] == [("player_points", "Hayley Matthews", "over", 45.5, 1.9), ("player_points", "Hayley Matthews", "under", 45.5, 1.9)]


def test_book_odds_join_the_schedule_parent_by_teams_and_kickoff_delta():
    """Books send two team names and a start with the odds. The parent is the schedule fixture with those sides whose kickoff is within MATCH_START_DELTA_HOURS of the book's — even if that kickoff is days away. A later meeting of the same two sides is a different parent."""
    from datetime import datetime, timezone

    from value_bets.pipeline import fixture_for_cluster

    tres = TeamResolver({"male": {"Pakistan": 100, "Sri Lanka": 80}})
    fixtures = [
        {"gender": "male", "team_a": "Pakistan", "team_b": "Sri Lanka", "start_utc": "2026-10-31T08:00:00Z", "venue": "Gaddafi"},
        {"gender": "male", "team_a": "Pakistan", "team_b": "Sri Lanka", "start_utc": "2026-11-06T08:00:00Z", "venue": "later"},
    ]
    soon = {"gender": "male", "canon_teams": ["Pakistan", "Sri Lanka"],
            "start": datetime(2026, 10, 31, 8, 0, tzinfo=timezone.utc)}
    later = {**soon, "start": datetime(2026, 11, 6, 8, 30, tzinfo=timezone.utc)}  # 30 min off the schedule
    drifted = {**soon, "start": datetime(2026, 11, 1, 4, 0, tzinfo=timezone.utc)}  # 20 h off either row
    assert fixture_for_cluster(soon, fixtures, tres)["venue"] == "Gaddafi"
    assert fixture_for_cluster(later, fixtures, tres)["venue"] == "later"
    assert fixture_for_cluster(drifted, fixtures, tres) is None
    assert config.get("WINDOW_HOURS") == 168.0
    assert config.get("MATCH_START_DELTA_HOURS") == 12.0


def test_trailing_w_marks_a_womens_side():
    from value_bets.names import norm_team
    assert norm_team("Melbourne Renegades W") == ("melbourne renegades", "female")
    assert norm_team("Melbourne Renegades Women") == norm_team("Melbourne Renegades (W)") == ("melbourne renegades", "female")
    assert norm_team("West Indies")[1] is None


def test_a_test_relisted_on_a_later_morning_joins_its_schedule_fixture():
    """A book (1xBet) lists a Test again under day 2's start with no competition text: it must join the Test's schedule row, or its format falls back to the last meeting (an ODI)."""
    from datetime import datetime, timezone

    from value_bets.pipeline import fixture_for_cluster

    tres = TeamResolver({"male": {"New Zealand": 100, "India": 120}})
    fixtures = [
        {"gender": "male", "team_a": "New Zealand", "team_b": "India", "start_utc": "2026-11-18T22:00Z", "format": "Test", "venue": "Basin Reserve"},
        {"gender": "male", "team_a": "New Zealand", "team_b": "India", "start_utc": "2026-11-27T22:00Z", "format": "Test", "venue": "Hagley Oval"},
    ]
    base = {"gender": "male", "canon_teams": ["India", "New Zealand"]}
    day2 = {**base, "start": datetime(2026, 11, 19, 22, 0, tzinfo=timezone.utc)}
    day4 = {**base, "start": datetime(2026, 11, 21, 22, 0, tzinfo=timezone.utc)}
    second = {**base, "start": datetime(2026, 11, 27, 21, 30, tzinfo=timezone.utc)}
    before = {**base, "start": datetime(2026, 11, 17, 22, 0, tzinfo=timezone.utc)}  # a Test is never joined to a start before its own first morning (beyond the delta)
    assert fixture_for_cluster(day2, fixtures, tres)["venue"] == "Basin Reserve"
    assert fixture_for_cluster(day4, fixtures, tres)["venue"] == "Basin Reserve"
    assert fixture_for_cluster(second, fixtures, tres)["venue"] == "Hagley Oval"
    assert fixture_for_cluster(before, fixtures, tres) is None
    odi = [{**fixtures[0], "format": "ODI"}]
    assert fixture_for_cluster(day2, odi, tres) is None  # only a multi-day match is restamped day by day


def test_team_specific_alias_keeps_yasir_ali_namesakes_separate():
    resolver = PlayerResolver({
        "Bangladesh": [("Yasir Ali Chowdhury", "5791b840", "2026-11-27", 30)],
        "Spain": [("Yasir Ali", "79209272", "2026-11-27", 30)],
    })
    bangladesh = resolver.resolve("Yasir Ali", ["Bangladesh A", "Pakistan A"])
    assert (bangladesh["player_id"], bangladesh["team"]) == ("5791b840", "Bangladesh A")
    assert resolver.resolve("Yasir Ali", ["Spain"])["player_id"] == "79209272"


def test_fixture_scoped_aliases_require_the_checked_pair_and_date():
    resolver = PlayerResolver({
        "Afghanistan A": [("Imran Mir", "16fb6e35", "2026-11-23", 10)],
        # Only one candidate has match history on a fixture. A known two-player
        # ambiguity still cannot fall through to fuzzy matching.
        "Desert Vipers": [("Ishtiaq Ahmad", "056b433b", "2026-11-28", 5)],
        "United Arab Emirates": [("Ibrar Ahmad", "aa47439d", "2026-11-29", 5)],
    })

    def resolve(raw, date, a, b, team=None):
        return resolver.resolve(raw, [team] if team else [a, b], match_date=date,
                                fixture_teams=[a, b], scope_team=team)

    assert resolve("Imran", "2026-12-01", "Gulf Giants", "Sharjah Warriorz")["player_id"] == "16fb6e35"
    assert resolve("Imran", "2026-11-23", "Afghanistan A", "Hong Kong")["team"] == "Afghanistan A"
    assert resolve("Imran", "2026-12-01", "Gulf Giants", "Sharjah Warriorz", "Sharjah Warriorz") is None
    assert resolve("Imran", "2026-12-01", "Gulf Giants", "Dubai Capitals") is None
    assert resolve("Imran", "2026-12-06", "Gulf Giants", "Sharjah Warriorz") is None
    assert resolver.resolve("Imran", ["Gulf Giants"]) is None

    assert resolve("I Ahmed", "2026-12-02", "Abu Dhabi Knight Riders", "Desert Vipers") is None
    assert resolve("I Ahmed", "2026-12-02", "Abu Dhabi Knight Riders", "Desert Vipers",
                   "Abu Dhabi Knight Riders")["player_id"] == "aa47439d"
    assert resolve("I Ahmed", "2026-12-02", "Abu Dhabi Knight Riders", "Desert Vipers",
                   "Desert Vipers")["player_id"] == "056b433b"
    assert resolve("I Ahmed", "2026-11-25", "Dubai Capitals", "Desert Vipers")["player_id"] == "056b433b"


def test_verified_fixture_identity_does_not_require_inventing_an_innings():
    resolver = PlayerResolver({})
    pair = ["Sharjah Warriorz", "Gulf Giants"]
    for label in ("A Selvaraj", "Arun Selvaraj"):
        assert resolver.resolve(label, pair, "2026-11-22", pair) == {
            "player_id": "2b89f5dc", "name": "Arunraj Selvaraj", "team": "Sharjah Warriorz", "score": 100,
        }
        assert resolver.resolve(label, pair, "2026-11-20", pair) is None
    pair = ["Rocks", "Dolphins"]
    assert resolver.resolve("Tim Saulez", pair, "2026-12-03", pair)["player_id"] == "58eb267c"
    assert not resolver.rosters


def test_tazmin_brits_stays_separate_from_tiaan_brits_on_lions_roster():
    resolver = PlayerResolver({
        "Lions": [("Tiaan Brits", "bc041ce9", "2026-11-26", 1)],
        "South Africa": [("T Brits", "06659caa", "2026-11-01", 140)],
    })
    assert resolver.resolve("Tazmin Brits", ["Lions", "Dolphins"])["player_id"] == "06659caa"
    assert resolver.resolve("Tiaan Brits", ["Lions", "Dolphins"])["player_id"] == "bc041ce9"


def test_source_health_names_the_books_and_carries_last_ok():
    """The source-status page needs each source's published book names and since when a failing one last priced."""
    from value_bets.pipeline import source_health

    names = {"feedg_f": "BookG Fancy", "feedf_p": "BookF Premium", "feedf_f": "BookF Fancy", "moviodds_bet365": "bet365"}
    prev = {"feedg": {"status": "ok", "last_ok_utc": "2026-12-04T10:00:00Z"}, "feedf": {"status": "error", "last_ok_utc": "2026-12-03T00:00:00Z"}}
    status = {
        "feedg": {"status": "error", "reason": "HTTPError: HTTP Error 402"},
        "feedf": {"status": "ok", "rows": 5},
        "moviodds_bet365": {"status": "ok", "rows": 9},
        "smarkets": {"status": "ok", "rows": 3},
        "feedh": {"status": "skipped", "reason": "not set"},
    }
    out = source_health(status, prev, names, "2026-12-04T15:00:00Z")
    assert out["feedg"] == {"status": "error", "reason": "HTTPError: HTTP Error 402", "books": ["BookG Fancy"], "last_ok_utc": "2026-12-04T10:00:00Z",
                            "failing_since_utc": "2026-12-04T15:00:00Z"}
    assert out["feedf"]["books"] == ["BookF Fancy", "BookF Premium"] and out["feedf"]["last_ok_utc"] == "2026-12-04T15:00:00Z"
    assert out["moviodds_bet365"]["books"] == ["bet365"]
    assert "books" not in out["smarkets"] and out["smarkets"]["last_ok_utc"] == "2026-12-04T15:00:00Z"
    assert "last_ok_utc" not in out["feedh"] and status["feedg"] == {"status": "error", "reason": "HTTPError: HTTP Error 402"}  # input untouched


def test_source_health_dates_a_string_of_failures_from_its_first_run():
    from value_bets.pipeline import source_health

    def runs(*statuses):
        prev = {}
        for hour, status in enumerate(statuses):
            prev = source_health({"feedh": status}, prev, {}, f"2026-12-04T{hour:02d}:00:00Z")
        return prev["feedh"].get("failing_since_utc")

    ok, down = {"status": "ok", "rows": 5}, {"status": "error", "reason": "HTTPError: HTTP Error 301"}
    empty = {"status": "ok", "rows": 0, "stopped": "HTTP 503"}
    assert runs(down, down, down) == "2026-12-04T00:00:00Z"
    assert runs(down, ok) is None and runs(down, ok, down) == "2026-12-04T02:00:00Z"
    assert runs(empty, down) == "2026-12-04T00:00:00Z"  # stopped early with nothing is a failure too
    assert runs({"status": "ok", "rows": 0}) is None and runs({"status": "ok", "rows": 3, "stopped": "time budget"}) is None
    assert runs(down, {"status": "skipped", "reason": "not set"}) is None


def test_a_state_named_after_its_country_is_not_the_national_side():
    """One offer "South Australia (W) v Western Australia (W)" read both sides as Australia: it crashed the pipeline, and with only one
    state side it would have scored that side on the national team's record."""
    t = TeamResolver({"male": {"Australia": 300, "Ireland": 90, "South Africa": 200},
                      "female": {"Australia": 150, "Wales": 5, "New Zealand": 90}})
    for name in ("South Australia", "Western Australia", "Northern Ireland"):
        assert t.resolve(name, "male") is None, name
    for name in ("South Australia (W)", "Western Australia Women", "New South Wales (W)"):
        assert t.resolve(name, "female") is None, name
    assert t.resolve("Australia", "male") == "Australia" and t.resolve("South Africa", "male") == "South Africa"
    assert t.resolve("Australia (W)", "female") == "Australia" and t.resolve("New Zealand Women", "female") == "New Zealand"



def test_http_json_reads_a_packed_reply(monkeypatch):
    class Reply(io.BytesIO):
        headers = {"Content-Encoding": "gzip"}

    monkeypatch.setattr(util.urllib.request, "urlopen", lambda req, timeout=None: Reply(gzip.compress(b'{"a": 1}')))
    assert util.http_json("https://book.invalid/x")[0] == {"a": 1}
