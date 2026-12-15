"""The page's state keys carry a query string on some endpoints, and which ones has changed without notice.

On 2026-12-15 the live source began keying the scorecard as ``.../api/v3/getSC4?key=<matchId>`` instead of
``.../api/v3/getSC4``. ``state_at`` compared a strict suffix, so every scorecard read as "unavailable" and the
ball-by-ball job stopped verifying matches (7 "scorecard unavailable, cannot verify" in one run, 0 saved) while
its own fixture — keyed with the bare path — kept passing. These tests pin the real key shape.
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


def test_state_at_ignores_the_query_and_nothing_else():
    assert state_at({"https://a.test/v3/getSC4?key=X": ["hit"], "/v3/getSC4": ["bare"]}, "/v3/getSC4") == ["hit"]
    assert state_at({"https://a.test/v3/getSC4?key=X": ["hit"]}, "/v3/getSC4") == ["hit"]
    assert state_at({"https://a.test/v3/getSC40": ["no"]}, "/v3/getSC4") is None
    assert state_at(None, "/v3/getSC4") is None
