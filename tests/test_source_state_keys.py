"""The page's state keys carry a query string or pipe-params payload on some endpoints, and which ones has changed without notice.

On 2026-12-15 the live source began keying the scorecard as ``.../api/v3/getSC4?key=<matchId>`` instead of
``.../api/v3/getSC4``. ``state_at`` compared a strict suffix, so every scorecard read as "unavailable" and the
ball-by-ball job stopped verifying matches (7 "scorecard unavailable, cannot verify" in one run, 0 saved) while
its own fixture — keyed with the bare path — kept passing.

On 2026-12-15/16 the schedule key became ``.../fixture/getFixture|{"type":"0",...}``. The pipe payload is not a
``?`` query, so the earlier strip still missed it: live ODIs (WI-W vs PAK-W) stayed off ``/api/live`` and the
committed schedule file kept saying Upcoming. These tests pin both real key shapes.
"""
import json

from cricket_data import crex_schedule as cs
from cricket_data.crex_scorecard import parse_scorecard
from cricket_data.hosts import state_at


def page(key: str, value) -> str:
    state = json.dumps({key: value}).replace('"', "&q;")
    return f'<html><script id="app-root-state" type="application/json">{state}</script></html>'


# one innings as the source writes it: batter row = id.runs.balls.4s.6s.ballsAtFall.runsAtFall.code.bowler.fielder
INNINGS = [{"c": "T1", "d": "160/5(120", "b": ["AAA.40.25.8.0.39.58.2.8KW.NUD/-/"], "a": ["BBB.19.24.0.3"]}]

SCHEDULE_ITEM = {"t": 1792744200000, "team1": "India Women", "team2": "Zimbabwe Women", "g": 0, "formats": "ODI",
                 "n": "Zimbabwe Women tour of India 2026", "venue": "Kotambi Stadium, Vadodara", "status": 0,
                 "link": "/cricket-live-score/ind-w-vs-zim-w-1st-odi-x-1221"}

LIVE_SCHEDULE_ITEM = {
    **SCHEDULE_ITEM,
    "status": 1,
    "team1": "West Indies Women",
    "team2": "Pakistan Women",
    "s1": "39/2",
    "o1": "11.0",
    "link": "/cricket-live-score/pak-w-vs-wi-w-1st-odi-pakistan-women-tour-of-west-indies-2026-match-updates-1585",
    "mf": "1585",
}


def test_scorecard_is_read_when_the_state_key_carries_a_query_string():
    sc = parse_scorecard(page("https://stats.test/api/v3/getSC4?key=13W5", INNINGS))
    assert sc is not None, "a scorecard keyed with ?key= must still be read"
    assert len(sc.innings) == 1
    assert sc.innings[0].batters[0].runs == 40
    assert sc.innings[0].batters[0].balls == 25


def test_scorecard_is_read_when_the_state_key_is_bare():
    assert parse_scorecard(page("/api/v3/getSC4", INNINGS)) is not None


def test_schedule_is_read_when_the_state_key_carries_a_query_string():
    assert cs.parse_schedule(page(f"https://stats.test{cs.KEY}?p=1", [SCHEDULE_ITEM]))


def test_schedule_is_read_when_the_state_key_carries_a_pipe_params_payload():
    rows = cs.parse_schedule(page(
        f'https://stats.test{cs.KEY}|{{"type":"0","page":0,"wise":"1","lang":"en","formatType":""}}',
        [LIVE_SCHEDULE_ITEM],
    ))
    assert len(rows) == 1
    assert rows[0]["status"] == "Live"
    assert rows[0]["team_a"] == "West Indies Women"


def test_state_at_ignores_the_query_and_nothing_else():
    assert state_at({"https://a.test/v3/getSC4?key=X": ["hit"], "/v3/getSC4": ["bare"]}, "/v3/getSC4") == ["hit"]
    assert state_at({"https://a.test/v3/getSC4?key=X": ["hit"]}, "/v3/getSC4") == ["hit"]
    assert state_at({"https://a.test/v3/getSC40": ["no"]}, "/v3/getSC4") is None
    assert state_at(None, "/v3/getSC4") is None


def test_state_at_ignores_a_pipe_params_payload():
    key = 'https://a.test/fixture/getFixture|{"type":"0","page":0}'
    assert state_at({key: ["hit"]}, "/fixture/getFixture") == ["hit"]
    assert state_at({key: ["hit"]}, "/fixture/getFixtureExtra") is None
