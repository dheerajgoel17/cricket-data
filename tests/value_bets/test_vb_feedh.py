import copy
import urllib.error
import urllib.parse

import pytest

from value_bets import booklines, fancy, pipeline
from value_bets.adapters import feedh

STAMP = "2026-10-30T12:00:00Z"
ROOT = "https://feedh.invalid"


def ou(desc, line, over, under, mid=1):
    return {"id": mid, "description": desc, "status": "open", "outcomes": [
        {"description": f"Over {line}", "hidden": False, "withdrawn": False,
         "consolidatedPrice": {"currentPrice": {"decimal": over}}},
        {"description": f"Under {line}", "hidden": False, "withdrawn": False,
         "consolidatedPrice": {"currentPrice": {"decimal": under}}}]}


def named(desc, runners, mid=1):
    return {"id": mid, "description": desc, "status": "open", "outcomes": [
        {"description": n, "hidden": False, "withdrawn": False, "consolidatedPrice": {"currentPrice": {"decimal": p}}}
        for n, p in runners]}


def event(markets, **kw):
    ev = {"id": 44628333, "description": "New Zealand vs India", "sportCode": "CRIC",
          "eventDate": "2026-11-01T07:00:00.000+00:00",
          "opponents": [{"name": "New Zealand"}, {"name": "India"}],
          "eventPaths": [{"name": "Cricket"}, {"name": "International"}, {"name": "T20 Series New Zealand vs India"}],
          "markets": markets}
    ev.update(kw)
    return ev


MARKETS = [
    ou("Batsman Runs - Suryavanshi, Vaibhav", 25.5, 1.85, 1.85, 1),
    ou("Batsman Sixes - Suryavanshi, Vaibhav", 1.5, 1.9, 1.8, 13),
    ou("Bowler Wickets - Bumrah, Jasprit", 1.5, 1.72, 2.05, 14),
    ou("Player Performance - Kishan, Ishan", 36.5, 1.83, 1.87, 2),
    ou("To score 50 - Sharma, Abhishek", 49.5, 2.1, 1.71, 3),
    ou("Match Total Runs", 401.5, 1.85, 1.85, 4),
    ou("Total Spreads - India", 203.5, 1.85, 1.85, 5),
    ou("Total fours", 28.5, 1.9, 1.8, 6),
    ou("Total sixes - New Zealand", 9.5, 1.88, 1.82, 7),
    ou("Top batter total", 72.5, 1.9, 1.8, 8),
    named("Top Batsman - New Zealand", [("Conway, Devon", 3.5), ("Allen, Finn", 4.2)], 9),
    named("Head To Head", [("New Zealand", 2.16), ("India", 1.67)], 10),
    ou("Total runs for over 1 in 1st inning - New Zealand", 6.5, 1.65, 2.1, 11),
    ou("Allen, Finn to score 50 and Duffy, Jacob to take 2 wickets", 1.5, 3.0, 1.35, 12),
    ou("First Innings Total Runs", 200.5, 1.85, 1.85, 20),
    ou("Total in the highest scoring over", 16.5, 1.9, 1.8, 21),
    ou("Total in the highest scoring over - India", 14.5, 1.9, 1.8, 22),
    ou("Total Ducks", 2.5, 1.85, 1.85, 23),
    ou("Total run outs", 1.5, 1.8, 1.9, 24),
    ou("Total runs after 5 overs", 35.5, 1.85, 1.85, 25),
    ou("Total runs after 10 overs - India", 70.5, 1.85, 1.85, 26),
]


def test_to_score_priced_as_yes_no_is_a_milestone_line():
    # the book also prices "To score N" with Yes / No runners, not only Over / Under N-0.5
    yn = named("To score 50 - Brathwaite, Eboni", [("Yes", 6.0), ("No", 1.12)], 30)
    big = named("To score 100 - Matthews, Hayley", [("No", 1.04), ("Yes", 11.0)], 31)
    combo = named("To Score 75 - Matthews, Hayley + Taylor, Stafanie", [("Yes", 9.0), ("No", 1.05)], 32)
    one = named("To score 50 - Ameen, Sidra", [("Yes", 4.0)], 33)
    rows, _, cat, left = feedh.parse_event(event([yn, big, combo, one]), "feedh_d", STAMP)
    ms = [(r["player"], r["side"], r["line"], r["back"], r["selection"]) for r in rows if r["market_type"] == "batter_milestone"]
    assert ms == [("Eboni Brathwaite", "over", 49.5, 6.0, "Eboni Brathwaite 50+ yes"),
                  ("Eboni Brathwaite", "under", 49.5, 1.12, "Eboni Brathwaite 50+ no"),
                  ("Hayley Matthews", "over", 99.5, 11.0, "Hayley Matthews 100+ yes"),
                  ("Hayley Matthews", "under", 99.5, 1.04, "Hayley Matthews 100+ no")]
    mapped = {x["name"]: (x["mapped"], x["line"]) for x in cat}
    assert mapped["To score 50 - Brathwaite, Eboni"] == ("batter_milestone", 49.5)
    assert mapped["To score 50 - Ameen, Sidra"] == (None, None)  # one side only: not a line
    assert left["To score 50 - Ameen, Sidra"] == 1


def test_mapped_player_lines_fancy_and_the_full_catalogue():
    rows, fx, cat, left = feedh.parse_event(event(MARKETS), "feedh_d", STAMP)
    runs = [(r["player"], r["side"], r["line"], r["back"]) for r in rows if r["market_type"] == "batter_runs"]
    assert runs == [("Vaibhav Suryavanshi", "over", 25.5, 1.85), ("Vaibhav Suryavanshi", "under", 25.5, 1.85)]
    six = [(r["player"], r["side"], r["line"], r["back"]) for r in rows if r["market_type"] == "batter_sixes"]
    assert six == [("Vaibhav Suryavanshi", "over", 1.5, 1.9), ("Vaibhav Suryavanshi", "under", 1.5, 1.8)]
    wk = [(r["player"], r["side"], r["line"], r["back"]) for r in rows if r["market_type"] == "bowler_wickets"]
    assert wk == [("Jasprit Bumrah", "over", 1.5, 1.72), ("Jasprit Bumrah", "under", 1.5, 2.05)]
    pts = [(r["player"], r["side"], r["line"], r["back"]) for r in rows if r["market_type"] == "player_points"]
    assert pts == [("Ishan Kishan", "over", 36.5, 1.83), ("Ishan Kishan", "under", 36.5, 1.87)]
    ms = [(r["player"], r["side"], r["line"], r["selection"]) for r in rows if r["market_type"] == "batter_milestone"]
    assert ms == [("Abhishek Sharma", "over", 49.5, "Abhishek Sharma 50+ yes"),
                  ("Abhishek Sharma", "under", 49.5, "Abhishek Sharma 50+ no")]
    top = [(r["player"], r["team"], r["back"]) for r in rows if r["market_type"] == "top_batter_team"]
    assert top == [("Devon Conway", "New Zealand", 3.5), ("Finn Allen", "New Zealand", 4.2)]
    assert rows[0]["match"] == "New Zealand vs India" and rows[0]["source"] == "feedh_d" and rows[0]["in_play"] is False
    keys = {(x["key"], x["team"], x["line"]) for x in fx}
    assert keys == {("match_runs", None, 401.5), ("team_total_runs", "India", 203.5), ("match_fours", None, 28.5),
                    ("team_total_sixes", "New Zealand", 9.5), ("top_score", None, 72.5),
                    ("overs_1", "New Zealand", 6.5), ("first_innings_runs", None, 200.5),
                    ("highest_over", None, 16.5), ("team_total_highest_over", "India", 14.5),
                    ("match_ducks", None, 2.5), ("match_runouts", None, 1.5),
                    ("overs_5", None, 35.5), ("overs_10", "India", 70.5)}
    assert {x["name"] for x in cat} >= {"Batsman Runs - Suryavanshi, Vaibhav", "Head To Head",
                                        "Total runs for over 1 in 1st inning - New Zealand",
                                        "Allen, Finn to score 50 and Duffy, Jacob to take 2 wickets"}
    mapped = {x["name"]: x["mapped"] for x in cat}
    assert mapped["Batsman Runs - Suryavanshi, Vaibhav"] == "batter_runs"
    assert mapped["Player Performance - Kishan, Ishan"] == "player_points"
    assert mapped["Total runs for over 1 in 1st inning - New Zealand"] == "overs_1"
    assert mapped["First Innings Total Runs"] == "first_innings_runs"
    assert mapped["Head To Head"] is None
    assert "Head To Head" not in {r["market_raw"] for r in rows}
    assert left == {}


def test_a_test_match_keeps_unscoped_player_lines_in_the_catalogue_only():
    ev = event([ou("Batsman Runs - Conway, Devon", 40.5, 1.9, 1.8, 1), ou("Match Total Runs", 500.5, 1.85, 1.85, 2)])
    ev["eventPaths"][-1]["name"] = "Test Series South Africa vs Australia"
    rows, fx, cat, _ = feedh.parse_event(ev, "feedh_d", STAMP)
    assert rows == [] and [x["key"] for x in fx] == ["match_runs"]
    assert any(x["name"].startswith("Batsman Runs") and x["mapped"] is None for x in cat)


def test_virtual_and_one_sided_markets_are_not_rows():
    ev = event(MARKETS)
    ev["sportCode"] = "VICR"
    assert feedh.parse_event(ev, "feedh_d", STAMP) == ([], [], [], feedh.Counter())
    m = ou("Batsman Runs - Conway, Devon", 20.5, 1.9, 1.8, 1)
    m["outcomes"][1]["hidden"] = True
    rows, _, cat, left = feedh.parse_event(event([m]), "feedh_d", STAMP)
    assert rows == [] and left["Batsman Runs - Conway, Devon"] == 1 and cat[0]["mapped"] is None


def test_team_player_sixes_and_fours_are_over_only_rows():
    # UI "Australia Player Sixes - Match"; API name often drops " - Match". Outcomes are over-only "to Hit Over N".
    markets = [
        named("Australia Player Sixes", [
            ("M. Marsh to Hit Over 0.5 Sixes", 1.50),
            ("Tim David to Hit Over 0.5 Sixes", 1.40),
        ], 30),
        named("England Player Sixes - Match", [
            ("Banton to Hit Over 0.5 Sixes", 1.60),
        ], 31),
        named("Australia Player Fours", [
            ("M. Marsh to Hit Over 2.5 Fours", 1.75),
        ], 32),
        named("Australia Player to Hit a Six & Over 2.5 Fours", [  # combo market: catalogue only
            ("M. Marsh To Hit A Six & Over 2.5 Fours", 3.50),
        ], 33),
    ]
    rows, _, cat, left = feedh.parse_event(event(markets), "feedh_d", STAMP)
    six = [(r["player"], r["team"], r["line"], r["side"], r["back"]) for r in rows if r["market_type"] == "batter_sixes"]
    assert six == [
        ("M. Marsh", "Australia", 0.5, "over", 1.5),
        ("Tim David", "Australia", 0.5, "over", 1.4),
        ("Banton", "England", 0.5, "over", 1.6),
    ]
    fours = [(r["player"], r["team"], r["line"], r["side"], r["back"]) for r in rows if r["market_type"] == "batter_fours"]
    assert fours == [("M. Marsh", "Australia", 2.5, "over", 1.75)]
    aus_six = [x for x in cat if x["name"] == "Australia Player Sixes"]
    assert {(x["player"], x["line"], x["mapped"], x["over"]) for x in aus_six} == {
        ("M. Marsh", 0.5, "batter_sixes", 1.5), ("Tim David", 0.5, "batter_sixes", 1.4)}
    assert next(x for x in cat if x["name"] == "England Player Sixes - Match")["mapped"] == "batter_sixes"
    assert next(x for x in cat if x["name"] == "Australia Player Fours")["mapped"] == "batter_fours"
    assert next(x for x in cat if x["name"] == "Australia Player to Hit a Six & Over 2.5 Fours")["mapped"] is None
    assert "Australia Player to Hit a Six & Over 2.5 Fours" not in {r["market_raw"] for r in rows}
    assert left == {}


def test_team_player_hit_on_a_test_is_catalogue_only():
    m = named("Australia Player Sixes", [("M. Marsh to Hit Over 0.5 Sixes", 1.50)], 40)
    ev = event([m])
    ev["eventPaths"][-1]["name"] = "Test Series Australia vs England"
    rows, _, cat, _ = feedh.parse_event(ev, "feedh_d", STAMP)
    assert rows == [] and cat[0]["mapped"] == "batter_sixes" and cat[0]["player"] == "M. Marsh" and cat[0]["line"] == 0.5


def test_generic_fours_distinguishes_fixture_side_confirmed_player_and_unknown_label():
    markets = [
        ou("Total Fours - Jaiswal, Yashasvi", 3.5, 1.91, 1.82, 1),
        ou("Total Fours - India", 17.5, 1.84, 1.87, 2),
        ou("Total Fours - Unverified, Person", 2.5, 1.90, 1.90, 3),
        named("Top Batsman - India", [("Jaiswal, Yashasvi", 3.5)], 4),
    ]
    rows, fx, cat, _ = feedh.parse_event(event(markets), "feedh_d", STAMP)
    fours = [r for r in rows if r["market_type"] == "batter_fours"]
    assert [(r["player"], r["team"], r["side"], r["line"], r["back"]) for r in fours] == [
        ("Yashasvi Jaiswal", None, "over", 3.5, 1.91), ("Yashasvi Jaiswal", None, "under", 3.5, 1.82),
    ]
    assert [r["key"] for r in fx] == ["team_total_fours"]
    recovered = {r["name"]: r for r in cat}
    unknown = recovered["Total Fours - Unverified, Person"]
    assert (unknown["player"], unknown["team"], unknown["mapped"], unknown["line"]) == (None, None, None, 2.5)
    assert pipeline.supported_market_scope(fours[0], {"fmt": "T20", "fmt_src": "name"})
    assert not pipeline.supported_market_scope(fours[0], {"fmt": "T20", "fmt_src": "last-meeting"})
    assert not pipeline.supported_market_scope(fours[0], {"fmt": "T20", "fixture": {"format": "T10"}})
    assert not pipeline.supported_market_scope(fours[0], {"fmt": "MULTI", "fmt_src": "fixtures"})


def test_generic_multiday_fours_require_a_book_supplied_innings():
    markets = [
        ou("Total Fours - Jaiswal, Yashasvi", 3.5, 1.91, 1.82, 1),
        ou("Total Fours - Jaiswal, Yashasvi (2nd Innings)", 4.5, 1.91, 1.82, 2),
        named("Top Batsman - India", [("Jaiswal, Yashasvi", 3.5)], 3),
    ]
    ev = event(markets)
    ev["eventPaths"][-1]["name"] = "Test Series New Zealand vs India"
    rows, fx, cat, _ = feedh.parse_event(ev, "feedh_d", STAMP)
    fours = [r for r in rows if r["market_type"] == "batter_fours"]
    assert not fx and len(fours) == 2
    assert all(r["line"] == 4.5 and r["inn_hint"] == 2 for r in fours)
    assert any(r["player"] == "Yashasvi Jaiswal" and r["line"] == 3.5 and r["mapped"] is None for r in cat)
    assert pipeline.supported_market_scope(fours[0], {"fmt": "MULTI", "fmt_src": "fixtures"})
    for row in fours:
        row["fmt"] = "MULTI"
    assert pipeline.scope_multiday_rows(fours) == 2
    assert {r["inn"] for r in fours} == {2}
    assert pipeline.whole_match(fours) == []


def test_settings_and_published_names_come_from_the_environment(monkeypatch):
    monkeypatch.delenv("FEEDH_URL", raising=False)
    monkeypatch.delenv("FEEDH_NAME", raising=False)
    assert feedh.settings() == {} and feedh.published() == {}
    with pytest.raises(feedh.Skip):
        feedh.fetch(STAMP)
    monkeypatch.setenv("FEEDH_URL", ROOT + "/")
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    assert feedh.settings() == {"URL": ROOT, "NAME": "Dafabet"}
    assert feedh.published() == {"feedh_d": "Dafabet"}
    assert booklines.public_names()["feedh_d"] == "Dafabet"
    assert booklines.public({"s": "feedh_d"}) == {"s": "Dafabet"}
    assert "feedh" in {m.NAME for m in pipeline.adapters()}


def test_fetch_lists_then_reads_a_few_events(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    stub = event([])
    full = event(MARKETS)
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        assert retries == 0
        if "includeMarkets=false" in url:
            return [stub, {**stub, "id": 2, "sportCode": "VICR", "eventDate": "2026-11-01T08:00:00.000+00:00"}], {}
        return [copy.deepcopy(full)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    rows, raw = feedh.fetch(STAMP)
    assert len(rows) > 0 and raw["fancy"] and raw["catalogue"]
    assert raw["books"]["Dafabet"]["events"] == 1
    assert "xapi/rest/events" in calls[0] and "eventPathIds=215" in calls[0]
    assert "&ids=44628333" in calls[1]
    assert {x["key"] for x in fancy.adapter_fancy({"feedh": raw})} == {x["key"] for x in raw["fancy"]}


def test_a_competition_node_is_fetched_as_a_path_not_an_event(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    path = {"id": 22908454, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "International"}]}
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        if "includeMarkets=false" in url:
            return [path], {}
        return [event(MARKETS)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    rows, raw = feedh.fetch(STAMP)
    assert len(rows) > 0
    assert "eventPathIds=22908454" in calls[1]
    assert "&ids=" not in calls[1]
    assert raw["books"]["Dafabet"]["events"] == 1


def test_a_400_on_an_event_id_retries_the_same_id_as_a_path(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    stub = event([])
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        if "includeMarkets=false" in url:
            return [stub], {}
        if "&ids=" in url:
            raise urllib.error.HTTPError(url, 400, "x", {}, None)
        return [event(MARKETS)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    rows, raw = feedh.fetch(STAMP)
    assert len(rows) > 0
    assert any("&ids=44628333" in u for u in calls)
    assert any("eventPathIds=44628333" in u for u in calls)
    assert raw["books"]["Dafabet"].get("stopped") is None


def test_an_in_horizon_game_is_fetched_before_a_club_path(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    monkeypatch.setenv("CV_FEEDH_MAX_EVENTS", "1")
    club = {"id": 1001, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "Grade"}]}
    game = event([])
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        if "includeMarkets=false" in url:
            return [club, game], {}
        return [event(MARKETS)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    feedh.fetch(STAMP)
    assert any("&ids=44628333" in u for u in calls)
    assert not any("eventPathIds=1001" in u for u in calls)


def test_international_paths_are_fetched_before_club_paths(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    monkeypatch.setenv("CV_FEEDH_MAX_EVENTS", "1")
    club = {"id": 1001, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "Grade"}]}
    intl = {"id": 22908454, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "International"}]}
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        if "includeMarkets=false" in url:
            return [club, intl], {}
        return [event(MARKETS)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    feedh.fetch(STAMP)
    assert "eventPathIds=22908454" in calls[1]
    assert not any("eventPathIds=1001" in u for u in calls)


def test_every_listed_page_is_fetched_when_the_cap_allows(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    a = {"id": 11, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "International"}]}
    b = {"id": 22, "sportCode": "CRIC", "eventPaths": [{"name": "Cricket"}, {"name": "Grade"}]}
    calls = []

    def fake(url, retries=1, **kw):
        calls.append(url)
        if "includeMarkets=false" in url:
            return [a, b], {}
        eid = 11 if "eventPathIds=11" in url else 22
        return [event(MARKETS, id=eid)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    _, raw = feedh.fetch(STAMP)
    assert raw["books"]["Dafabet"]["events"] == 2
    assert any("eventPathIds=11" in u for u in calls) and any("eventPathIds=22" in u for u in calls)


def test_a_429_stops_the_book_for_the_run(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    stub = event([])

    def fake(url, retries=1, **kw):
        if "includeMarkets=false" in url:
            return [stub], {}
        raise urllib.error.HTTPError(url, 429, "x", {}, None)

    monkeypatch.setattr(feedh, "http_json", fake)
    rows, raw = feedh.fetch(STAMP)
    assert rows == [] and raw["books"]["Dafabet"]["stopped"] == "HTTP 429"


def test_the_mumbai_relay_is_used_when_configured(monkeypatch):
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("FEEDH_RELAY", "https://relay.invalid/api/relay")
    monkeypatch.setenv("FEEDH_RELAY_KEY", "k-1")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    stub = event([])
    seen = []

    def fake(url, retries=1, headers=None, **kw):
        seen.append((url, (headers or {}).get("x-relay-key")))
        if "includeMarkets=false" in url or "includeMarkets%3Dfalse" in url:
            return [stub], {}
        return [event(MARKETS)], {}

    monkeypatch.setattr(feedh, "http_json", fake)
    feedh.fetch(STAMP)
    assert all(u.startswith("https://relay.invalid/api/relay?u=") for u, _ in seen)
    assert {k for _, k in seen} == {"k-1"}


def test_a_laptop_never_calls_the_book(monkeypatch):
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.setenv("FEEDH_URL", "https://book.example/sports")
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.setenv("FEEDH_RELAY", "https://relay.invalid/api/relay")
    monkeypatch.setenv("FEEDH_RELAY_KEY", "k-1")
    called = []
    monkeypatch.setattr(feedh, "http_json", lambda *a, **k: called.append(a) or ({}, {}))
    with pytest.raises(feedh.Skip, match="local machine"):
        feedh.fetch(STAMP)
    assert called == []


class _Body:
    def __init__(self, text):
        self._raw = text.encode()

    def read(self):
        return self._raw

    def close(self):
        pass


def test_a_relay_403_keeps_the_worker_body(monkeypatch):
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("FEEDH_RELAY", "https://relay.invalid/api/relay")
    monkeypatch.setenv("FEEDH_RELAY_KEY", "k-1")

    def fake(url, retries=1, **kw):
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, _Body("host not allowed"))

    monkeypatch.setattr(feedh, "http_json", fake)
    with pytest.raises(urllib.error.HTTPError) as ei:
        feedh.request("https://book.example/x")
    assert ei.value.code == 403 and ei.value.reason == "host not allowed"


def test_github_actions_never_calls_the_book_directly(monkeypatch):
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("FEEDH_URL", "https://book.example/sports")
    monkeypatch.setenv("FEEDH_NAME", "Dafabet")
    monkeypatch.delenv("FEEDH_RELAY", raising=False)
    monkeypatch.delenv("FEEDH_RELAY_KEY", raising=False)
    monkeypatch.delenv("FEEDG_RELAY", raising=False)
    monkeypatch.delenv("FEEDG_RELAY_KEY", raising=False)
    called = []
    monkeypatch.setattr(feedh, "http_json", lambda *a, **k: called.append(a) or ({}, {}))
    with pytest.raises(feedh.Skip, match="never call the book directly"):
        feedh.fetch(STAMP)
    assert called == []


# ---- the innings a market names: in its period field, or at either end of its name
def test_strip_innings_reads_either_end_of_a_market_name():
    s = feedh.strip_innings
    assert s("Batsman Runs - Brook, Harry") == ("Batsman Runs - Brook, Harry", None)
    assert s("1st Innings - Batsman Runs - Brook, Harry") == ("Batsman Runs - Brook, Harry", 1)
    assert s("1st Innings: Batsman Runs - Brook, Harry") == ("Batsman Runs - Brook, Harry", 1)
    assert s("Batsman Runs - Brook, Harry - 2nd Innings") == ("Batsman Runs - Brook, Harry", 2)
    assert s("Batsman Runs - Brook, Harry (First Innings)") == ("Batsman Runs - Brook, Harry", 1)
    assert s("Total runs for over 1 in 1st inning - India") == ("Total runs for over 1 in 1st inning - India", None)  # in the middle: part of the market's own name
    assert s("Second innings - Batsman Fours - Cox, Jordan") == ("Batsman Fours - Cox, Jordan", 2)
    assert feedh.period_inn({"period": {"fullDescription": "1st Innings"}}) == 1
    assert feedh.period_inn({"period": {"fullDescription": "2nd Innings"}}) == 2
    assert feedh.period_inn({"period": {"fullDescription": "Match"}}) is None
    assert feedh.period_inn({}) is None


def test_a_players_line_carries_the_innings_its_book_wrote_wherever_it_wrote_it():
    def with_period(m, desc):
        return {**m, "period": {"id": 196, "fullDescription": desc}}

    markets = [
        with_period(ou("Batsman Runs - Brook, Harry", 26.5, 1.85, 1.85, 1), "1st Innings"),            # in the period
        ou("1st Innings - Batsman Fours - Cox, Jordan", 2.5, 1.9, 1.8, 2),                           # at the start of the name
        ou("Bowler Wickets - Wood, Mark - 2nd Innings", 1.5, 1.9, 1.8, 3),                           # at the end
        ou("Batsman Sixes - Pope, Ollie", 0.5, 1.9, 1.8, 4),                                         # nowhere
    ]
    rows, _, _, _ = feedh.parse_event(event(markets), feedh.SOURCE, STAMP)
    by = {r["player"]: r for r in rows}
    assert by["Harry Brook"]["inn_hint"] == 1
    assert by["Jordan Cox"]["inn_hint"] == 1 and by["Jordan Cox"]["market_type"] == "batter_fours"  # the player name is not polluted by the innings text
    assert by["Mark Wood"]["inn_hint"] == 2 and by["Mark Wood"]["market_type"] == "bowler_wickets"
    assert by["Ollie Pope"]["inn_hint"] is None


def test_the_pipeline_scopes_a_tests_lines_by_the_innings_the_book_wrote_else_the_first():
    from value_bets.pipeline import scope_multiday_rows

    base = dict(fmt="MULTI", source="feedh_x", market_type="batter_runs", line=26.5)
    rows = [{**base, "inn_hint": 2}, {**base, "inn_hint": None}, {**base, "inn_hint": 1}, {**base, "fmt": "T20", "inn_hint": 2}]
    scope_multiday_rows(rows)
    assert [r.get("inn") for r in rows] == [2, 1, 1, None]  # a limited-overs match never takes the hint


def test_toss_winner_is_a_fancy_pair_and_the_combos_are_not():
    mk = [named("Who Will Win The Toss?", [("New Zealand", 1.92), ("India", 1.88)], 30),
          named("Which team wins the coin toss and the match", [("New Zealand", 3.05), ("India", 3.5)], 31)]
    _, fx, cat, _ = feedh.parse_event(event(mk), "feedh_d", STAMP)
    assert [(x["key"], x["team"], x["over"]) for x in fx] == [("toss_winner", "New Zealand", 1.92), ("toss_winner", "India", 1.88)]
    assert {c["mapped"] for c in cat if c["name"] == "Who Will Win The Toss?"} == {"toss_winner"}
    assert {c["mapped"] for c in cat if "and the match" in c["name"]} == {None}


def test_every_day_and_session_run_market_is_a_match_fancy_line_not_a_batter():
    mk = [ou("Total 1st Day Runs", 320.5, 1.9, 1.9, 40),
          ou("Day 2 Total Runs", 300.5, 1.85, 1.95, 41),
          ou("Day 1 - 1st Session", 90.5, 1.9, 1.9, 42)]
    _, fx, cat, _ = feedh.parse_event(event(mk), "feedh_d", STAMP)
    assert [(x["key"], x["scope"], x["team"], x["line"]) for x in fx] == [
        ("day_1_runs", "match", None, 320.5), ("day_2_runs", "match", None, 300.5), ("day_1_s1_runs", "match", None, 90.5)]
    mapped = {c["name"]: c["mapped"] for c in cat}
    assert mapped["Total 1st Day Runs"] == "day_1_runs" and mapped["Day 2 Total Runs"] == "day_2_runs"
    assert mapped["Day 1 - 1st Session"] == "day_1_s1_runs"


def test_the_newer_site_names_sides_and_competitions_by_description():
    newer = event(MARKETS, opponents=[{"description": "New Zealand"}, {"description": "India"}], description="NZ v IND",
                  eventPaths=[{"description": "Cricket"}, {"description": "International"}, {"description": "T20 Series New Zealand vs India"}])
    assert feedh.parse_event(newer, feedh.SOURCE, "2026-10-31T00:00:00Z") == feedh.parse_event(event(MARKETS, description="NZ v IND"), feedh.SOURCE, "2026-10-31T00:00:00Z")
    virtual = event(MARKETS, eventPaths=[{"description": "Cricket"}, {"description": "Virtual Cricket"}])
    assert feedh.parse_event(virtual, feedh.SOURCE, "2026-10-31T00:00:00Z")[:3] == ([], [], [])


def _moved_book(monkeypatch, answer):
    """A relay in front of ``answer(book_url)``, which returns JSON or raises ``_status``; -> the book addresses asked."""
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("FEEDH_URL", ROOT)
    monkeypatch.setenv("FEEDH_NAME", "Bookname")
    monkeypatch.setenv("FEEDH_RELAY", "https://relay.invalid/api/relay")
    monkeypatch.setenv("FEEDH_RELAY_KEY", "k-1")
    monkeypatch.setenv("CV_FEEDH_SPACING_SECS", "0")
    asked = []

    def fake(url, retries=1, **kw):
        assert url.startswith("https://relay.invalid/api/relay?u=")  # a redirect is never followed around the relay
        asked.append(urllib.parse.unquote(url.split("?u=", 1)[1]))
        return answer(asked[-1]), {}

    monkeypatch.setattr(feedh, "http_json", fake)
    return asked


def _status(code, location=None, body=""):
    return urllib.error.HTTPError("https://relay.invalid/api/relay", code, "Moved Permanently", {"x-relay-location": location} if location else {}, _Body(body))


def _reason(err) -> str:
    assert "invalid" not in err.reason  # the run's logs are public: a reason names no host
    return err.reason


def test_a_book_that_moved_is_followed_through_the_relay_and_remembered(monkeypatch):
    def answer(url):
        if url.startswith(ROOT):
            raise _status(301, url.replace(ROOT, "https://moved.invalid/sb"))
        return [event([])] if "includeMarkets=false" in url else [event(MARKETS)]

    asked = _moved_book(monkeypatch, answer)
    rows, _ = feedh.fetch(STAMP)
    assert rows
    assert asked[0].startswith(f"{ROOT}/xapi/") and all(u.startswith("https://moved.invalid/sb/xapi/") for u in asked[1:])


def test_a_redirect_to_another_page_is_an_error_that_says_where_without_naming_it(monkeypatch):
    def answer(url):
        raise _status(302, "https://bookname-notice.invalid/bookname/closed")

    asked = _moved_book(monkeypatch, answer)
    with pytest.raises(urllib.error.HTTPError) as ei:
        feedh.fetch(STAMP)
    assert len(asked) == 1 and ei.value.code == 302
    assert _reason(ei.value) == "the book moved to another domain, path /…/closed with a different query: set FEEDH_URL (docs/OPERATIONS.md)"


def test_a_redirect_the_relay_does_not_pass_on_says_to_redeploy_it(monkeypatch):
    def answer(url):
        raise _status(301)

    _moved_book(monkeypatch, answer)
    with pytest.raises(urllib.error.HTTPError) as ei:
        feedh.fetch(STAMP)
    assert "redeploy relay/" in _reason(ei.value)


def test_a_new_host_the_relay_refuses_says_to_add_it(monkeypatch):
    def answer(url):
        if url.startswith(ROOT):
            raise _status(301, url.replace(ROOT, "https://moved.invalid"))
        raise _status(403, body="host not allowed:moved.invalid")

    _moved_book(monkeypatch, answer)
    with pytest.raises(urllib.error.HTTPError) as ei:
        feedh.fetch(STAMP)
    assert ei.value.code == 403 and "RELAY_ALLOW_FEEDH" in _reason(ei.value)


def test_a_redirect_loop_ends(monkeypatch):
    def answer(url):
        other = url.replace(ROOT, "https://b.invalid") if url.startswith(ROOT) else url.replace("https://b.invalid", ROOT)
        raise _status(301, other)

    asked = _moved_book(monkeypatch, answer)
    with pytest.raises(urllib.error.HTTPError):
        feedh.fetch(STAMP)
    assert len(asked) == feedh.HOPS + 1


def test_the_refused_host_is_kept_out_of_the_reason(monkeypatch):
    def answer(url):
        raise _status(403, body="host not allowed:feedh.invalid")

    _moved_book(monkeypatch, answer)
    with pytest.raises(urllib.error.HTTPError) as ei:
        feedh.fetch(STAMP)
    assert ei.value.reason == "host not allowed"


def test_only_the_same_request_over_https_counts_as_a_move():
    url = "https://a.invalid/sports/xapi/rest/events?x=1"
    assert feedh.moved_root(url, "https://b.invalid/xapi/rest/events?x=1") == "https://b.invalid"
    assert feedh.moved_root(url, "/en/xapi/rest/events?x=1") == "https://a.invalid/en"
    for elsewhere in ("https://b.invalid/", "https://b.invalid/xapi/rest/events", "http://b.invalid/xapi/rest/events?x=1", url):
        assert feedh.moved_root(url, elsewhere) is None, elsewhere


def test_a_redirect_is_described_without_a_host():
    asked = "https://sports.book.invalid/xapi/rest/events?x=1"
    assert feedh.describe(asked, "/blocked") == "the same host, path /blocked with a different query"
    assert feedh.describe(asked, "https://www.sports.book.invalid/xapi/rest/events?x=1") == "the same host with www added or removed, path /xapi/rest/events"
    assert feedh.describe(asked, "https://m.book.invalid/xapi/rest/events?x=1").startswith("another subdomain of the same domain, path")
    assert feedh.describe(asked, "http://other.test/").startswith("another domain, path / (over http)")


def test_the_probe_names_no_host(monkeypatch):
    _moved_book(monkeypatch, lambda url: {})
    seen = []

    def peek(url, rl):
        seen.append(url)
        if len(seen) > 1:
            return 403, "", b"host not allowed:www.feedh.invalid", ""
        return 301, "https://moved.invalid/xapi/rest/events", b"", "301"

    out = feedh.probe(peek)
    assert "invalid" not in "\n".join(out)
    assert out[0].startswith("events, as configured: HTTP 301 from the book, empty, redirects to another domain")
    assert out[2] == "events, www added: HTTP 403 from the relay, not the book, text (the relay's allow list refuses that host)"
