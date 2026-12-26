import gzip
import io
import json
import urllib.error
import urllib.parse
from pathlib import Path

import pytest

from value_bets import booklines, pipeline
from value_bets.adapters import feedg
from value_bets.util import parse_ts


def test_live_session_quotes_keep_the_verified_side_and_skip_suspended_markets():
    names = ["45 Over Runs PAK U19", "Fall Of 5th Wkt Runs PAK U19", "17th Over Runs PAK U19",
             "Huzaifa Ahsan Runs", "20 Over Runs PAK", "Match Odds", "20 Over Runs ENG U19"]
    catalogue = [{"name": name, "market_id": str(i), "fancy_type": "RUN"} for i, name in enumerate(names)]
    quote = {"status": "1", "active_rate": "1", "back_price": "114", "back_rate": "90", "lay_price": "113", "lay_rate": "110"}
    odds = {str(i): dict(quote, ball_running="1" if i == 6 else "0") for i in range(len(names))}
    rows = feedg.live_lines(catalogue, odds, ("Pakistan U19", "England U19"), "Test Book")
    assert {r.get("market") or r.get("player") for r in rows} == {
        "Pakistan U19 45 Over Runs", "Pakistan U19 Runs at Fall of Wicket 5", "Pakistan U19 Runs in Over 17", "Huzaifa Ahsan"}
    assert [(r["line"], r["over"], r["under"]) for r in rows[:2]] == [(113.5, 1.9, None), (112.5, None, 1.909)]

FIX = Path(__file__).parent / "fixtures"
STAMP = "2026-10-28T10:00:00Z"
ENV = {"FEEDG_NAME": "Test Book", "FEEDG_API": "https://api.invalid"}


def J(name):
    return json.loads((FIX / name).read_text())


@pytest.fixture
def env(monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    monkeypatch.setenv("CV_FEEDG_SPACING_SECS", "0")


def parsed():
    stub = J("feedg_list.json")["data"]["events"][0]
    ev = feedg._ev(stub, STAMP)
    cat = J("feedg_event.json")["data"]
    odds = feedg.decode(J("feedg_odds.json"), cat["fancy_odds_keys"])
    return ev, feedg.parse_event(cat["event"]["fancy"], odds, ev)


def test_the_event_is_read_in_utc_and_a_women_s_side_is_recognised():
    ev, _ = parsed()
    assert (ev["home"], ev["away"], ev["common"]["start_utc"], ev["common"]["gender_hint"]) == ("Melbourne Renegades W", "Sydney Thunder W", "2026-10-29T04:40:00Z", "female")
    assert feedg.split_event("South Australia v Western Australia,") == ("South Australia", "Western Australia") and feedg.split_event("Winner") is None
    assert feedg.start_of("nope") is None


def test_session_rows_read_back_and_lay_rates_as_the_exchange_does_hand_computed():
    _, (rows, fx, left) = parsed()
    # C Webb 18 / 18 at back 90 and lay 110: Yes wins at 18+ (over 17.5, 100 staked wins 90: 1.90), No wins at 17- (under 17.5, 110 staked wins 100: 1.909)
    webb = [(r["line"], r["side"], r["back"]) for r in rows if r["player"] == "C Webb"]
    assert webb == [(17.5, "over", 1.9), (17.5, "under", 1.909)]
    assert {r["source"] for r in rows} == {"feedg_f"} and all(r["market_type"] == "batter_runs" for r in rows)
    by = {(f["key"], f["team"], f["line"]): (f["over"], f["under"]) for f in fx}
    # total match fours 33 / 30 at 100 / 100: over 32.5 and under 29.5, one-sided each, 2.00
    assert by["match_fours", None, 32.5] == (2.0, None) and by["match_fours", None, 29.5] == (None, 2.0)
    # 30s 3 / 3 at 100 / 150: one two-way line at 2.5: 2.00 and 1 + 100 / 150
    assert by["match_30s", None, 2.5] == (2.0, 1.667)
    # the book names this 20-over session; 150 / 147 gives over 149.5 and under 146.5
    assert by["overs_20", "Melbourne Renegades W", 149.5] == (2.0, None) and by["overs_20", "Melbourne Renegades W", 146.5] == (None, 2.0)
    assert by["team_total_fours", "Sydney Thunder W", 16.5] == (2.0, None)  # "1st Inn Total Match Fours ST W"
    assert ("top_score", None, 58.5) in by and ("highest_over", None, 17.5) in by
    # 6 Over Runs MR W 43 / 41 at 100 / 100: over 42.5 and under 40.5; extras 19 / 17; most wickets 4 / 3; first over 6 / 5
    assert by["overs_6", "Melbourne Renegades W", 42.5] == (2.0, None) and by["overs_6", "Melbourne Renegades W", 40.5] == (None, 2.0)
    assert by["match_extras", None, 18.5] == (2.0, None) and by["max_wickets", None, 3.5] == (2.0, None)
    assert by["first_over", None, 5.5] == (2.0, None) and by["first_over", None, 4.5] == (None, 2.0)
    side = [f for f in fx if f["key"] == "overs_20"]
    assert all(f["bat_first"] and f["rules"] == "void_any_ball" for f in side) and all("bat_first" not in f and f["rules"] == "not_voided_by_lost_balls" for f in fx if f["scope"] == "match")
    sess = [f for f in fx if f["key"].startswith("overs_")]
    assert sess and all(f["bat_first"] and f["rules"] == "void_any_ball" for f in sess)


def test_a_test_day_and_session_run_market_is_a_match_fancy_line():
    ev = {"id": "1", "home": "Australia", "away": "New Zealand",
          "common": {"match": "Australia vs New Zealand", "start_utc": STAMP, "fmt": "MULTI"}}
    cat = [{"name": "Total 1st Day Runs", "market_id": "d1", "fancy_type": "RUN"},
           {"name": "Day 2 Total Runs", "market_id": "d2", "fancy_type": "RUN"},
           {"name": "Day 3 - 1st Session", "market_id": "d3", "fancy_type": "RUN"}]
    quote = {"status": "1", "active_rate": "1", "back_price": "320", "back_rate": "100", "lay_price": "320", "lay_rate": "100"}
    rows, fx, left = feedg.parse_event(cat, {k: dict(quote) for k in ("d1", "d2", "d3")}, ev)
    assert rows == []
    by = {(f["key"], f["scope"], f["line"]): (f["over"], f["under"]) for f in fx}
    assert by[("day_1_runs", "match", 319.5)] == (2.0, 2.0) and by[("day_2_runs", "match", 319.5)] == (2.0, 2.0)
    assert by[("day_3_s1_runs", "match", 319.5)] == (2.0, 2.0) and not left


def test_odd_even_and_per_batter_boundaries_are_left_out():
    _, (rows, fx, left) = parsed()
    assert {"6 Over Odd Even Run Bhav MR W Adv", "T Wilson Boundaries Adv"} <= set(left)


def test_a_closed_market_is_not_a_price():
    ev, _ = parsed()
    cat = J("feedg_event.json")["data"]
    odds = feedg.decode(J("feedg_odds.json"), cat["fancy_odds_keys"])
    for o in odds.values():
        o["suspended"] = "1"
    assert feedg.parse_event(cat["event"]["fancy"], odds, ev)[:2] == ([], [])
    odds = feedg.decode(J("feedg_odds.json"), cat["fancy_odds_keys"])
    for o in odds.values():
        o["ball_running"] = "1"
    assert feedg.parse_event(cat["event"]["fancy"], odds, ev)[:2] == ([], [])


def test_the_book_is_published_under_its_configured_name_and_off_without_it(env, monkeypatch):
    assert feedg.published() == {"feedg_f": "Test Book Fancy"}
    assert booklines.public({"s": "feedg_f"}) == {"s": "Test Book Fancy"}
    assert "feedg" in {m.NAME for m in pipeline.adapters()}
    for k in ENV:
        monkeypatch.delenv(k)
    assert feedg.published() == {} and feedg.settings() == {}
    with pytest.raises(feedg.Skip):
        feedg.fetch(STAMP)


def serve(monkeypatch, fail=None):
    calls = []

    def get(url, method="GET", headers=None, data=None, retries=0, **_):
        calls.append((method, url, data))
        if fail and fail in url:
            raise urllib.error.HTTPError(url, 429, "slow down", {}, None)
        if url.endswith("/api/guest/event_list"):
            return J("feedg_list.json"), {}
        if "/api/guest/event/" in url:
            return J("feedg_event.json"), {}
        if url.endswith("/ws/getMarketDataNew"):
            return J("feedg_odds.json"), {}
        raise AssertionError(url)

    monkeypatch.setattr(feedg, "http_json", get)
    return calls


def test_a_run_reads_the_list_then_each_upcoming_cricket_match_with_a_catalogue_and_an_odds_call(env, monkeypatch):
    calls = serve(monkeypatch)
    rows, raw = feedg.fetch(STAMP)  # 10:00 on the 28th: the women's match (04:40 on the 29th) is upcoming, the other cricket event started days ago, the racing one is not cricket
    paths = [(m, u.replace("https://api.invalid", "API").replace("https://hub.invalid", "HUB")) for m, u, _ in calls]
    assert paths == [("GET", "API/api/guest/event_list"), ("POST", "API/api/guest/event/36224613"), ("POST", "HUB/ws/getMarketDataNew")]
    body = calls[2][2].decode()
    assert body.count("market_ids[]=") == 22 and "9.226102812490004" in body  # the 22 run markets of this match (the 4 odd/even ones are not asked for), in one call
    assert raw["books"]["Test Book"]["events"] == 1 and raw["books"]["Test Book"]["fancy"] == len(raw["fancy"]) > 0 and rows
    assert {f["source"] for f in raw["fancy"]} == {"feedg_f"}


def test_an_upcoming_match_flagged_in_play_is_still_read_before_it_starts(env, monkeypatch):
    calls = serve(monkeypatch)
    listing = J("feedg_list.json")
    for e in listing["data"]["events"]:
        e["in_play"] = 1  # the list sets it days ahead of the start
    get = feedg.http_json
    monkeypatch.setattr(feedg, "http_json", lambda url, **kw: (listing, {}) if url.endswith("/api/guest/event_list") else get(url, **kw))
    rows, raw = feedg.fetch(STAMP)
    assert [url for _, url, _ in calls if "/api/guest/event/" in url] == ["https://api.invalid/api/guest/event/36224613"]  # the started one stays out
    assert raw["books"]["Test Book"]["events"] == 1 and rows


def test_live_reader_uses_only_the_sources_started_events(env, monkeypatch):
    calls = serve(monkeypatch)
    matches = feedg.live_matches(parse_ts(STAMP))
    assert any(url.endswith("/api/guest/event/36224253") for _, url, _ in calls)
    assert not any(url.endswith("/api/guest/event/36224613") for _, url, _ in calls)
    assert len(matches) == 1 and matches[0]["home"] == "South Africa"
    assert matches[0]["lines"]


def test_an_http_error_ends_the_run_for_the_book_with_nothing_read(env, monkeypatch):
    serve(monkeypatch, fail="/api/guest/event/")
    rows, raw = feedg.fetch(STAMP)
    assert rows == [] and raw["fancy"] == [] and raw["books"]["Test Book"]["stopped"] == "HTTP 429" and raw["books"]["Test Book"]["events"] == 0


def refuse(monkeypatch):
    def get(url, **_):
        raise urllib.error.HTTPError(url, 403, "blocked", {}, None)

    monkeypatch.setattr(feedg, "http_json", get)


def test_when_the_book_refuses_this_network_the_runners_last_read_is_used_if_fresh_and_upcoming_only(env, monkeypatch, tmp_path):
    state = tmp_path / "feedg_latest.json"
    monkeypatch.setattr(feedg, "STATE", state)
    serve(monkeypatch)
    rows, raw = feedg.fetch(STAMP)
    feedg.write_state(rows, raw, STAMP)
    refuse(monkeypatch)
    got_rows, got = feedg.fetch("2026-10-28T11:30:00Z")  # 90 minutes later, before the match (04:40 on the 29th)
    assert got_rows == rows and got["fancy"] == raw["fancy"] and got["books"]["Test Book"]["from_state"] == STAMP
    d = json.loads(state.read_text())  # a read made at 03:00 on the 29th: at 04:50 the match has started
    d["fetched_at"] = "2026-10-29T03:00:00Z"
    state.write_text(json.dumps(d))
    started_rows, started = feedg.fetch("2026-10-29T04:50:00Z")
    assert started_rows == [] and started["fancy"] == []


def test_a_stale_read_is_not_used_and_a_refusal_with_no_read_is_an_error(env, monkeypatch, tmp_path):
    monkeypatch.setattr(feedg, "STATE", tmp_path / "feedg_latest.json")
    refuse(monkeypatch)
    with pytest.raises(urllib.error.HTTPError):
        feedg.fetch(STAMP)  # no read yet
    serve(monkeypatch)
    rows, raw = feedg.fetch(STAMP)
    feedg.write_state(rows, raw, STAMP)
    refuse(monkeypatch)
    with pytest.raises(urllib.error.HTTPError):
        feedg.fetch("2026-10-28T14:00:00Z")  # four hours old: past the 3 hour limit
    with pytest.raises(urllib.error.HTTPError):
        feedg.fetch(STAMP, use_state=False)  # a live read never falls back to the state file


def test_with_a_relay_every_call_goes_through_it_with_the_key_and_the_real_address_in_u(env, monkeypatch):
    monkeypatch.setenv("FEEDG_RELAY", "https://relay.invalid/api/relay")
    monkeypatch.setenv("FEEDG_RELAY_KEY", "k-1")
    calls = []

    def get(url, method="GET", headers=None, data=None, retries=0, **_):
        calls.append((method, url, headers, data))
        real = urllib.parse.unquote(url)
        if "event_list" in real:
            return J("feedg_list.json"), {}
        if "/api/guest/event/" in real:
            return J("feedg_event.json"), {}
        return J("feedg_odds.json"), {}

    monkeypatch.setattr(feedg, "http_json", get)
    rows, raw = feedg.fetch(STAMP)
    assert rows and raw["books"]["Test Book"]["events"] == 1
    assert all(u.startswith("https://relay.invalid/api/relay?u=https%3A%2F%2F") and h["x-relay-key"] == "k-1" for _, u, h, _ in calls)
    assert all(h.get("x-relay-origin", "").startswith("https://") and h.get("x-relay-referer", "").endswith("/") for _, _, h, _ in calls)
    assert [m for m, *_ in calls] == ["GET", "POST", "POST"] and calls[0][1].endswith("%2Fapi%2Fguest%2Fevent_list")
    assert calls[1][2]["Content-Type"] == "application/x-www-form-urlencoded" and calls[2][3].startswith(b"market_ids[]=")
    assert all(h["Accept-Encoding"] == "gzip" for _, _, h, _ in calls)
    assert [h.get("x-relay-sport") for _, _, h, _ in calls] == [str(feedg.CRICKET), None, None]  # only the list of every sport is trimmed
    monkeypatch.delenv("FEEDG_RELAY_KEY")
    assert feedg.relay() is None  # no key: direct calls


def test_the_relay_s_refusal_is_passed_on_without_the_host_it_refused():
    err = urllib.error.HTTPError("u", 403, "Forbidden", {}, io.BytesIO(b"host not allowed:moved.invalid"))
    assert feedg._http_body(err) == "host not allowed"


def test_a_live_read_says_what_it_listed_and_why_it_gave_nothing(env, monkeypatch, capsys):
    serve(monkeypatch)
    feedg.live_matches(parse_ts(STAMP))
    assert capsys.readouterr().err.strip() == "inplay feedg listed=2 live=1 matches=1"
    serve(monkeypatch, fail="/api/guest/event/")
    assert feedg.live_matches(parse_ts(STAMP)) == []
    assert capsys.readouterr().err.strip() == "inplay feedg listed=2 live=1 matches=0 stopped=HTTP 429"


def test_longest_offered_session_does_not_become_full_innings():
    ev, _ = parsed()
    cat = [{"name": f"{n} Over Runs MR W Adv", "market_id": str(n), "fancy_type": "RUN"} for n in (10, 25, 30)]
    quote = {"status": "1", "active_rate": "1", "back_price": "171", "back_rate": "100"}
    _, lines, _ = feedg.parse_event(cat, {c["market_id"]: quote for c in cat}, ev)
    assert [(row["key"], row["bat_first"], row["line"], row["over"], row["under"]) for row in lines] == [
        (f"overs_{n}", True, 170.5, 2.0, None) for n in (10, 25, 30)
    ]


# The 48 market names the ReddyBook Test page published for South Africa v England on 2026-12-17, captured off the page as text
# (its guest API refused the payload, so these are the page's own strings, double spaces and all). The platform words some markets differently
# from the exchange feedg was written against: "50s" for fifties, "Duck Out", "Total Runs of the Match", "Most Wkts by a Bowler in an Inn".
REDDYBOOK_TEST_MARKETS = [
    "10 Over Runs SA Adv",
    "5 Over Runs ENG Adv",
    "10 Over Runs ENG Adv",
    "5 Over Runs SA Adv",
    "1st Day 1st Session Run  (SA vs ENG) Adv",
    "1st Day 2nd Session Run  (SA vs ENG) Adv",
    "1st Day Total Run  (SA vs ENG) Adv",
    "Match 1st Over Run Adv",
    "Fall of 1st wkt Runs SA Adv",
    "Fall of 1st wkt Runs ENG Adv",
    "A Markram Match Runs Adv",
    "E Gay Match Runs Adv",
    "E Gay 1st Inn Runs Adv",
    "B Duckett Match Runs Adv",
    "B Duckett 1st Inn Runs Adv",
    "M Ackerman Match Runs Adv",
    "M Ackerman 1st Inn Runs Adv",
    "A Markram 1st Inn Runs Adv",
    "E Gay Match Boundaries Adv",
    "E Gay 1st Inn Boundaries Adv",
    "B Duckett Match Boundaries Adv",
    "M Ackerman Match Boundaries Adv",
    "M Ackerman 1st Inn Boundaries Adv",
    "A Markram Match Boundaries Adv",
    "A Markram 1st Inn Boundaries  Adv",
    "B Duckett 1st Inn Boundaries Adv",
    "1st wkt Pship Boundaries  SA Adv",
    "1st wkt Pship Boundaries  ENG Adv",
    "Total Player Facing 50 Plus Balls  (SA vs ENG) Adv",
    "Most Wkts by a Bowler in an Inn (SA vs ENG) Adv",
    "Total Bowlers Giving 100 Runs in an Inn (SA vs ENG) Adv",
    "Total Runs of the Match (SA vs ENG) Adv",
    "Total Overs of the Match (SA vs ENG) Adv",
    "Highest Pship Runs in the Match (SA vs ENG) Adv",
    "Highest Scoring Over Runs in Match  (SA vs ENG) Adv",
    "Top Batsman Runs in Match (SA vs ENG) Adv",
    "Most Balls Faced by a Batsman in an Inn (SA vs ENG) Adv",
    "Most Runs given by a Bowler in an Inn (SA vs ENG) Adv",
    "Total Match Wicketkeeper's Dismissals (SA vs ENG) Adv",
    "Total Match Double Digit Scores (SA vs ENG) Adv",
    "Total Match Single Digit Scores (SA vs ENG) Adv",
    "Total Match Duck Out (SA vs ENG) Adv",
    "Total Match Maidens  (SA vs ENG) Adv",
    "Total Match Wkts (SA vs ENG) Adv",
    "Total Match 100s (SA vs ENG) Adv",
    "Total Match 50s  (SA vs ENG) Adv",
    "Total Match Extras (SA vs ENG) Adv",
    "Total Match Fours (SA vs ENG) Adv",
]


def test_reddybook_wording_reads_as_the_match_market_it_names():
    ev = {"id": "36394674", "home": "South Africa", "away": "England",
          "common": {"match": "South Africa vs England", "start_utc": STAMP, "fmt": "MULTI"}}
    cat = [{"name": n, "market_id": str(i), "fancy_type": "RUN"} for i, n in enumerate(REDDYBOOK_TEST_MARKETS)]
    quote = {"status": "1", "active_rate": "1", "back_price": "500", "back_rate": "100", "lay_price": "500", "lay_rate": "100"}
    rows, fx, left = feedg.parse_event(cat, {c["market_id"]: dict(quote) for c in cat}, ev)
    assert len(rows) == 32 and {r["market_type"] for r in rows} == {"batter_runs", "batter_boundaries"}  # 16 player markets, over and under
    assert {f["key"] for f in fx} == {
        "match_runs", "match_fours", "match_wickets", "match_extras", "match_50s", "match_ducks", "max_wickets",
        "highest_over", "top_score", "first_over", "day_1_runs", "day_1_s1_runs", "day_1_s2_runs", "overs_5", "overs_10",
        "match_100s", "match_double_digits", "match_single_digits", "max_conceded", "max_balls", "match_overs", "match_maidens",
        "max_pship", "match_bowl_100s", "match_bat_50balls", "match_keeper_dismissals", "fow1"}
    # the four the book words its own way read as the same whole-match markets, one two-way line at 499.5
    by = {f["key"]: (f["scope"], f["team"], f["line"], f["over"], f["under"]) for f in fx if f["scope"] == "match"}
    assert by["match_runs"] == ("match", None, 499.5, 2.0, 2.0) and by["match_50s"] == ("match", None, 499.5, 2.0, 2.0)
    assert by["match_ducks"] == ("match", None, 499.5, 2.0, 2.0) and by["max_wickets"] == ("match", None, 499.5, 2.0, 2.0)
    # nothing else was swept in: only the first-wicket partnership boundaries, which need the ball log, still drop
    assert set(left) == {"1st wkt Pship Boundaries SA Adv", "1st wkt Pship Boundaries ENG Adv"}


# Each market the white-label books name in their own words, and the key it is worth. One test per name so a key that stops being read says which one.
REDDYBOOK_NAMED = [
    ("Total Runs of the Match (SA vs ENG) Adv", "match_runs", None),
    ("Total Match 50s  (SA vs ENG) Adv", "match_50s", None),
    ("Total Match 100s (SA vs ENG) Adv", "match_100s", None),
    ("Total Match Duck Out (SA vs ENG) Adv", "match_ducks", None),
    ("Total Match Double Digit Scores (SA vs ENG) Adv", "match_double_digits", None),
    ("Total Match Single Digit Scores (SA vs ENG) Adv", "match_single_digits", None),
    ("Total Match Maidens  (SA vs ENG) Adv", "match_maidens", None),
    ("Total Overs of the Match (SA vs ENG) Adv", "match_overs", None),
    ("Total Bowlers Giving 100 Runs in an Inn (SA vs ENG) Adv", "match_bowl_100s", None),
    ("Total Player Facing 50 Plus Balls  (SA vs ENG) Adv", "match_bat_50balls", None),
    ("Most Wkts by a Bowler in an Inn (SA vs ENG) Adv", "max_wickets", None),
    ("Most Runs given by a Bowler in an Inn (SA vs ENG) Adv", "max_conceded", None),
    ("Most Balls Faced by a Batsman in an Inn (SA vs ENG) Adv", "max_balls", None),
    ("Highest Pship Runs in the Match (SA vs ENG) Adv", "max_pship", None),
    ("Total Match Wicketkeeper's Dismissals (SA vs ENG) Adv", "match_keeper_dismissals", None),
    ("Fall of 1st wkt Runs SA Adv", "fow1", "South Africa"),
    ("Fall of 1st wkt Runs ENG Adv", "fow1", "England"),
]


@pytest.mark.parametrize("name,key,team", REDDYBOOK_NAMED)
def test_a_market_the_books_name_in_their_own_words_reads_as_its_key(name, key, team):
    ev = {"id": "1", "home": "South Africa", "away": "England",
          "common": {"match": "South Africa vs England", "start_utc": STAMP, "fmt": "MULTI"}}
    cat = [{"name": name, "market_id": "m", "fancy_type": "RUN"}]
    quote = {"status": "1", "active_rate": "1", "back_price": "100", "back_rate": "100", "lay_price": "100", "lay_rate": "100"}
    rows, fx, left = feedg.parse_event(cat, {"m": dict(quote)}, ev)
    assert rows == [] and not left
    assert [(f["key"], f["scope"], f["team"], f["line"], f["over"], f["under"]) for f in fx] == [(key, "team" if team else "match", team, 99.5, 2.0, 2.0)]


def test_a_player_market_the_books_scope_in_its_name_carries_that_innings():
    ev = {"id": "1", "home": "South Africa", "away": "England",
          "common": {"match": "South Africa vs England", "start_utc": STAMP, "fmt": "MULTI"}}
    names = ["A Markram Match Runs Adv", "A Markram 1st Inn Runs Adv", "B Duckett Match Boundaries Adv", "B Duckett 1st Inn Boundaries Adv"]
    cat = [{"name": n, "market_id": str(i), "fancy_type": "RUN"} for i, n in enumerate(names)]
    quote = {"status": "1", "active_rate": "1", "back_price": "30", "back_rate": "100"}
    rows, fx, left = feedg.parse_event(cat, {c["market_id"]: dict(quote) for c in cat}, ev)
    assert fx == [] and not left
    assert [(r["player"], r["market_type"], r["inn"], r["side"], r["line"], r["back"]) for r in rows] == [
        ("A Markram", "batter_runs", None, "over", 29.5, 2.0),
        ("A Markram", "batter_runs", 1, "over", 29.5, 2.0),
        ("B Duckett", "batter_boundaries", None, "over", 29.5, 2.0),
        ("B Duckett", "batter_boundaries", 1, "over", 29.5, 2.0),
    ]


def test_the_market_that_needs_the_ball_log_leaves_out():
    ev = {"id": "1", "home": "South Africa", "away": "England",
          "common": {"match": "South Africa vs England", "start_utc": STAMP, "fmt": "MULTI"}}
    names = ["1st wkt Pship Boundaries  SA Adv"]
    cat = [{"name": n, "market_id": str(i), "fancy_type": "RUN"} for i, n in enumerate(names)]
    quote = {"status": "1", "active_rate": "1", "back_price": "30", "back_rate": "100"}
    rows, fx, left = feedg.parse_event(cat, {c["market_id"]: dict(quote) for c in cat}, ev)
    assert rows == [] and fx == [] and len(left) == 1


def test_a_packed_refusal_from_the_relay_is_still_read():
    page = gzip.compress(b"<!doctype html><title>Just a moment...</title>")
    err = urllib.error.HTTPError("u", 403, "Forbidden", {"Content-Encoding": "gzip"}, io.BytesIO(page))
    assert "cloudflare challenge" in feedg._http_body(err)
