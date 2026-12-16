"""Tests for web scrapers and conflict resolution."""
import json
from datetime import date
from unittest.mock import patch

import pytest

from cricket_data.cli import _retry_order
from cricket_data.models import MatchRecord, PlayerPerf
from cricket_data.scrapers import (
    CREXScraper,
    ESPNcricinfoScraper,
    MultiSourceScraper,
    ScraperError,
    ScraperRegistry,
    ScraperSource,
    _match_key,
    _norm,
)


def test_norm():
    assert _norm("India") == "india"
    assert _norm("West Indies") == "westindies"
    assert _norm("New Zealand") == "newzealand"


def test_incomplete_retry_order_rotates_older_cards_without_losing_recent_ones():
    slugs = [f"match-{i}" for i in range(35)]
    runs = [_retry_order(slugs, h)[:12] for h in range(27)]
    assert all(row[:8] == slugs[:8] for row in runs)  # the newest eight are in every run
    assert set(slugs) == set().union(*map(set, runs))  # and the rest still come round


def test_match_key():
    rec = MatchRecord(
        match_id="test",
        date="2026-10-09",
        team_a="India",
        team_b="Australia",
    )
    key = _match_key(rec)
    assert key == ("2026-10-09", "australia", "india")  # Sorted alphabetically


def test_match_key_same_for_reversed_teams():
    rec1 = MatchRecord(match_id="1", date="2026-10-09", team_a="India", team_b="Australia")
    rec2 = MatchRecord(match_id="2", date="2026-10-09", team_a="Australia", team_b="India")
    assert _match_key(rec1) == _match_key(rec2)


@pytest.fixture
def espn_match_json():
    """Fixture: Source B match JSON response."""
    return {
        "match": {
            "info": {
                "start_date_raw": "2026-10-08T14:00:00.000Z",
                "match_type_class": "T20",
                "team_type_name": "international",
                "gender": "male",
                "series": {"name": "India vs Australia T20I Series"},
                "venue": {"name": "Wankhede Stadium"},
            },
            "teams": [
                {"team": {"name": "India"}},
                {"team": {"name": "Australia"}},
            ],
            "toss": {"winner": "India", "decision": "bat"},
            "result": {
                "winner": "India",
                "result_type": "win",
                "result_text": "India won by 7 wickets",
            },
            "innings": [
                {
                    "batting_team": "Australia",
                    "bowling_team": "India",
                    "batsmen": [
                        {
                            "batsman": {"known_as": "D Warner", "object_id": 123},
                            "runs": 45,
                            "balls_faced": 32,
                            "fours": 6,
                            "sixes": 1,
                        },
                        {
                            "batsman": {"known_as": "S Smith", "object_id": 124},
                            "runs": 23,
                            "balls_faced": 18,
                            "fours": 2,
                            "sixes": 0,
                        },
                    ],
                    "bowlers": [
                        {
                            "bowler": {"known_as": "J Bumrah", "object_id": 125},
                            "wickets": 2,
                            "overs": 4,
                            "runs": 25,
                        },
                    ],
                },
                {
                    "batting_team": "India",
                    "bowling_team": "Australia",
                    "batsmen": [
                        {
                            "batsman": {"known_as": "V Kohli", "object_id": 126},
                            "runs": 52,
                            "balls_faced": 35,
                            "fours": 4,
                            "sixes": 2,
                        },
                    ],
                    "bowlers": [
                        {
                            "bowler": {"known_as": "P Cummins", "object_id": 127},
                            "wickets": 1,
                            "overs": 3,
                            "runs": 30,
                        },
                    ],
                },
            ],
            "wickets": [
                {
                    "fielders": [{"known_as": "V Kohli", "team": "India"}],
                    "dismissal": "caught",
                },
            ],
        }
    }


@pytest.fixture
def espn_match_list_json():
    """Fixture: Source B match list JSON."""
    return {
        "matches": [
            {
                "object_id": 12345,
                "start_date_raw": "2026-10-08T14:00:00.000Z",
                "match_status": "Complete",
            },
            {
                "object_id": 12346,
                "start_date_raw": "2026-10-07T10:00:00.000Z",
                "match_status": "Complete",
            },
            {
                "object_id": 12347,
                "start_date_raw": "2026-10-09T14:00:00.000Z",
                "match_status": "Live",  # Should be excluded
            },
            {
                "object_id": 12340,
                "start_date_raw": "2026-09-20T10:00:00.000Z",
                "match_status": "Complete",  # Older than the 7-day window: excluded
            },
        ]
    }


def test_espn_scraper_parse_match(espn_match_json):
    scraper = ESPNcricinfoScraper()
    match = scraper._parse_match("12345", espn_match_json)
    
    assert match.match_id == "espn-12345"
    assert match.date == "2026-10-08"
    assert match.match_type == "T20"
    assert match.team_type == "international"
    assert match.team_a == "India"
    assert match.team_b == "Australia"
    assert match.winner == "India"
    assert match.result == "win"
    assert match.source == "espncricinfo"
    assert match.venue == "Wankhede Stadium"
    
    # Check players
    player_names = [p.player for p in match.players]
    assert "D Warner" in player_names
    assert "V Kohli" in player_names
    assert "J Bumrah" in player_names
    
    # Check Warner's stats
    warner = next(p for p in match.players if p.player == "D Warner")
    assert warner.runs == 45
    assert warner.balls == 32
    assert warner.fours == 6
    assert warner.sixes == 1
    
    # Check Bumrah's bowling
    bumrah = next(p for p in match.players if p.player == "J Bumrah")
    assert bumrah.wickets == 2
    assert bumrah.balls_bowled == 24  # 4 overs = 24 balls
    assert bumrah.runs_conceded == 25


class _FrozenDate(date):
    """`date` with a fixed today(), so the fixture's dates stay inside the scraper's window."""

    @classmethod
    def today(cls):
        return cls(2026, 10, 10)


def test_espn_scraper_recent_match_ids(espn_match_list_json):
    scraper = ESPNcricinfoScraper()

    with patch.object(scraper.fetcher, "get") as mock_get, \
            patch("cricket_data.scrapers.date", _FrozenDate):
        mock_get.return_value = json.dumps(espn_match_list_json)
        
        match_ids = scraper.fetch_recent_match_ids(days=7)
        
        # Should only include completed matches
        assert "12345" in match_ids
        assert "12346" in match_ids
        assert "12347" not in match_ids  # Live match excluded
        assert "12340" not in match_ids  # outside the window


def test_espn_scraper_fetch_match(espn_match_json):
    scraper = ESPNcricinfoScraper()
    
    with patch.object(scraper.fetcher, "get") as mock_get:
        mock_get.return_value = json.dumps(espn_match_json)
        
        match = scraper.fetch_match("12345")
        
        assert match is not None
        assert match.match_id == "espn-12345"
        assert match.team_a == "India"


def test_multi_source_single_source_no_conflict():
    """Single source should pass through without conflict."""
    match1 = MatchRecord(
        match_id="espn-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="espncricinfo",
        players=[
            PlayerPerf(match_id="espn-1", date="2026-10-08", player="V Kohli", runs=50, wickets=0)
        ],
    )
    
    scraper = MultiSourceScraper()
    resolved = scraper._resolve_conflict([match1])
    
    assert resolved.winner == "India"
    assert resolved.source == "espncricinfo"
    assert len(scraper.get_conflict_log()) == 0


def test_multi_source_agreement():
    """Multiple sources agreeing should not log conflict."""
    match1 = MatchRecord(
        match_id="espn-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="espncricinfo",
        players=[PlayerPerf(match_id="espn-1", date="2026-10-08", player="V Kohli", runs=50)],
    )
    match2 = MatchRecord(
        match_id="cb-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="cricbuzz",
        players=[PlayerPerf(match_id="cb-1", date="2026-10-08", player="V Kohli", runs=50)],
    )
    
    scraper = MultiSourceScraper()
    resolved = scraper._resolve_conflict([match1, match2])
    
    assert resolved.winner.lower() == "india"
    assert len(scraper.get_conflict_log()) == 0


def test_multi_source_winner_conflict():
    """Different winners should be resolved by majority vote."""
    match1 = MatchRecord(
        match_id="espn-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="espncricinfo",
        players=[],
    )
    match2 = MatchRecord(
        match_id="cb-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="cricbuzz",
        players=[],
    )
    match3 = MatchRecord(
        match_id="other-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="Australia",
        source="other",
        players=[],
    )
    
    scraper = MultiSourceScraper()
    resolved = scraper._resolve_conflict([match1, match2, match3])
    
    # India wins 2-1
    assert resolved.winner.lower() == "india"
    assert len(scraper.get_conflict_log()) == 1
    
    log = scraper.get_conflict_log()[0]
    assert log["teams"] == "India vs Australia"
    assert len(log["sources"]) == 3
    assert any(d["field"] == "winner" for d in log["disagreements"])


def test_multi_source_player_stat_conflict():
    """Different player stats should be resolved by majority."""
    match1 = MatchRecord(
        match_id="espn-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="espncricinfo",
        players=[
            PlayerPerf(match_id="espn-1", date="2026-10-08", player="V Kohli", runs=50, wickets=0)
        ],
    )
    match2 = MatchRecord(
        match_id="cb-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="cricbuzz",
        players=[
            PlayerPerf(match_id="cb-1", date="2026-10-08", player="V Kohli", runs=50, wickets=0)
        ],
    )
    match3 = MatchRecord(
        match_id="other-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="other",
        players=[
            PlayerPerf(match_id="other-1", date="2026-10-08", player="V Kohli", runs=48, wickets=0)
        ],
    )
    
    scraper = MultiSourceScraper()
    resolved = scraper._resolve_conflict([match1, match2, match3])
    
    # 50 runs wins 2-1
    kohli = next(p for p in resolved.players if "Kohli" in p.player)
    assert kohli.runs == 50
    
    log = scraper.get_conflict_log()
    assert len(log) == 1
    assert any("player_V Kohli" in d["field"] for d in log[0]["disagreements"])


def test_multi_source_player_merge():
    """Players from different sources should be merged correctly."""
    match1 = MatchRecord(
        match_id="espn-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="espncricinfo",
        players=[
            PlayerPerf(match_id="espn-1", date="2026-10-08", player="V Kohli", runs=50),
            PlayerPerf(match_id="espn-1", date="2026-10-08", player="R Sharma", runs=30),
        ],
    )
    match2 = MatchRecord(
        match_id="cb-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="cricbuzz",
        players=[
            PlayerPerf(match_id="cb-1", date="2026-10-08", player="V Kohli", runs=50),
            PlayerPerf(match_id="cb-1", date="2026-10-08", player="J Bumrah", wickets=2),
        ],
    )
    
    scraper = MultiSourceScraper()
    resolved = scraper._resolve_conflict([match1, match2])
    
    # Should have all three players
    player_names = {p.player for p in resolved.players}
    assert "V Kohli" in player_names
    assert "R Sharma" in player_names
    assert "J Bumrah" in player_names


def test_scraper_source_marks_provisional():
    """ScraperSource should mark all matches as provisional."""
    scraper_source = ScraperSource()
    
    # Mock the underlying scraper
    mock_match = MatchRecord(
        match_id="test-1",
        date="2026-10-08",
        team_a="India",
        team_b="Australia",
        winner="India",
        source="test",
    )
    
    with patch.object(scraper_source.scraper, "fetch") as mock_fetch:
        mock_fetch.return_value = [mock_match]
        
        matches = scraper_source.fetch(date(2026, 10, 1))
        
        assert len(matches) == 1
        assert matches[0].status == "provisional"


def test_scraper_registry_registration():
    """Test ScraperRegistry registration and retrieval."""
    # Clear registry for clean test
    ScraperRegistry.clear()
    
    # Create a mock scraper class
    class MockScraper:
        name = "mock"
        def __init__(self, fetcher=None):
            pass
        def fetch_recent_match_ids(self, days=7):
            return []
        def fetch_match(self, match_id):
            return None
    
    # Register it
    ScraperRegistry.register(MockScraper)
    
    # Should be retrievable
    scrapers = ScraperRegistry.get_all()
    assert len(scrapers) == 1
    assert scrapers[0].name == "mock"
    
    # Get by name
    scraper = ScraperRegistry.get_by_name("mock")
    assert scraper is not None
    assert scraper.name == "mock"
    
    # Clean up
    ScraperRegistry.clear()


def test_scraper_registry_duplicate_registration():
    """Test that duplicate registrations are ignored."""
    ScraperRegistry.clear()
    
    class MockScraper:
        name = "mock"
        def __init__(self, fetcher=None):
            pass
    
    ScraperRegistry.register(MockScraper)
    ScraperRegistry.register(MockScraper)  # Duplicate
    
    scrapers = ScraperRegistry.get_all()
    assert len(scrapers) == 1
    
    ScraperRegistry.clear()


def test_multi_source_uses_registry():
    """Test that MultiSourceScraper uses registered scrapers when none provided."""
    ScraperRegistry.clear()
    
    # Register mock scrapers
    class MockScraper1:
        name = "mock1"
        def __init__(self, fetcher=None):
            pass
        def fetch_recent_match_ids(self, days=7):
            return ["1"]
        def fetch_match(self, match_id):
            return MatchRecord(
                match_id="mock1-1",
                date="2026-10-08",
                team_a="India",
                team_b="Australia",
                winner="India",
                source="mock1",
            )
    
    class MockScraper2:
        name = "mock2"
        def __init__(self, fetcher=None):
            pass
        def fetch_recent_match_ids(self, days=7):
            return ["1"]
        def fetch_match(self, match_id):
            return MatchRecord(
                match_id="mock2-1",
                date="2026-10-08",
                team_a="India",
                team_b="Australia",
                winner="India",
                source="mock2",
            )
    
    ScraperRegistry.register(MockScraper1)
    ScraperRegistry.register(MockScraper2)
    
    # Create MultiSourceScraper without explicit scrapers
    multi = MultiSourceScraper()
    
    # Should use registered scrapers
    matches = multi.fetch(date(2026, 10, 1))
    
    # Should get one match (deduplicated)
    assert len(matches) == 1
    # Source should indicate multi-source
    assert "multi" in matches[0].source
    
    ScraperRegistry.clear()


def test_crex_scraper_graceful_failure():
    """Browser trouble: a broken home page is a reported failure, a broken match page is skipped."""
    from cricket_data.crex_browser import BrowserError

    class Broken:
        def links(self, *a, **k):
            raise BrowserError("timeout")

        def render(self, *a, **k):
            raise BrowserError("timeout")

    scraper = CREXScraper(browser=Broken())
    with pytest.raises(ScraperError):
        scraper.fetch_recent_match_ids(days=7)
    assert scraper.fetch_match("123") is None


def test_crex_scraper_builds_record_from_rendered_page():
    from pathlib import Path

    from cricket_data.crex_browser import RenderedPage

    fix = Path(__file__).parent / "fixtures" / "crex"
    html = (fix / "afg_ind_1st_t20i_2024.html").read_text()

    class Fixture:
        def render(self, url, wait_selector=None, timeout_ms=0):
            return RenderedPage(url, 200, html, (fix / "afg_ind_1st_t20i_2024.txt").read_text(), "t")

    slug = "afg-vs-ind-1st-t20-afghanistan-tour-of-india-2024-match-updates-LR3"
    rec = CREXScraper(browser=Fixture()).fetch_match(slug)
    assert rec.date == "2024-01-11"  # the match's own date, not today's
    assert (rec.team_a, rec.team_b, rec.winner) == ("India", "Afghanistan", "India")
    assert rec.venue.startswith("Punjab Cricket Association")
    assert rec.match_id == "crex-" + slug and rec.source == "crex"


def test_crex_scraper_skips_live_matches():
    from pathlib import Path

    from cricket_data.crex_browser import RenderedPage

    fix = Path(__file__).parent / "fixtures" / "crex"

    class Live:
        def render(self, url, wait_selector=None, timeout_ms=0):
            return RenderedPage(url, 200, (fix / "afg_ban_only_test_2026.html").read_text(), "", "t")

    assert CREXScraper(browser=Live()).fetch_match("afg-vs-ban-only-test-x-match-updates-13TH") is None


def test_crex_scraper_interface():
    scraper = CREXScraper()
    assert hasattr(scraper, "fetch_recent_match_ids") and hasattr(scraper, "fetch_match")
    assert scraper.name == "crex"
    scraper.close()  # never started a browser: must be a no-op


def test_scraper_source_integration():
    """Test ScraperSource with MultiSourceScraper integration."""
    # Save original registry state
    original_scrapers = ScraperRegistry._scrapers.copy()
    original_instances = ScraperRegistry._instances.copy()
    
    # Clear and set up test scrapers
    ScraperRegistry.clear()
    
    # Create a mock scraper that returns matches
    class TestScraper:
        name = "test_scraper"
        def __init__(self, fetcher=None):
            pass
        def fetch_recent_match_ids(self, days=7):
            return ["123"]
        def fetch_match(self, match_id):
            return MatchRecord(
                match_id="test-123",
                date="2026-10-08",
                team_a="India",
                team_b="Australia",
                winner="India",
                source="test_scraper",
            )
    
    ScraperRegistry.register(TestScraper)
    
    scraper_source = ScraperSource()
    matches = scraper_source.fetch(date(2026, 10, 1))
    
    # All returned matches should be provisional
    for match in matches:
        assert match.status == "provisional"
    
    # Restore original registry state
    ScraperRegistry._scrapers = original_scrapers
    ScraperRegistry._instances = original_instances


def test_match_key_normalization():
    """Ensure match keys handle team name variations."""
    rec1 = MatchRecord(match_id="1", date="2026-10-08", team_a="West Indies", team_b="New Zealand")
    rec2 = MatchRecord(match_id="2", date="2026-10-08", team_a="New Zealand", team_b="West Indies")
    rec3 = MatchRecord(match_id="3", date="2026-10-08", team_a="WEST INDIES", team_b="new zealand")
    
    assert _match_key(rec1) == _match_key(rec2)
    assert _match_key(rec1) == _match_key(rec3)


def test_scraper_error_propagation():
    """Ensure ScraperError is raised on failures."""
    scraper = ESPNcricinfoScraper()
    
    with patch.object(scraper.fetcher, "get") as mock_get:
        mock_get.side_effect = Exception("Network error")
        
        with pytest.raises(ScraperError, match="Network error"):
            scraper.fetch_match("12345")


def test_crex_recent_ids_skip_matches_already_saved():
    class Home:
        def links(self, url, contains):
            from cricket_data.crex_browser import RenderedPage
            return RenderedPage(url, 200, "", "", ""), [
                {"href": "/cricket-live-score/a-vs-b-1st-t20-x-2026-match-updates-AAA", "text": "A Won"},
                {"href": "/cricket-live-score/c-vs-d-1st-t20-x-2026-match-updates-BBB", "text": "D Won"},
            ]

    scraper = CREXScraper(browser=Home())
    scraper.skip_ids = {"a-vs-b-1st-t20-x-2026-match-updates-AAA"}
    assert scraper.fetch_recent_match_ids() == ["c-vs-d-1st-t20-x-2026-match-updates-BBB"]


def test_sources_that_disallow_bots_are_not_registered():
    import importlib

    import cricket_data.scrapers as sc

    importlib.reload(sc)  # fresh default registry (other tests clear it)
    names = [getattr(c, "name", "") for c in sc.ScraperRegistry._scrapers if isinstance(c, type)]
    assert "crex" in names and "espncricinfo" not in names and "cricbuzz" not in names


def test_finished_schedule_matches_are_read_when_the_home_page_misses_them(tmp_path):
    from datetime import date, datetime, timezone

    from cricket_data.scrapers import finished_fixture_slugs

    path = tmp_path / "upcoming.csv"
    path.write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-13T03:15Z,1,Q,ODI,male,Uganda,Kuwait,K,Completed,/cricket-live-score/kuw-vs-ugn-15th-odi-x-156D,\n"
        "2026-12-14T03:30Z,2,V,ODI,male,Goa,Delhi,G,Completed,/cricket-live-score/del-vs-goa-6th-x-141K,\n"
        "2026-12-14T03:30Z,3,V,ODI,male,Assam,Kerala,G,Completed,/cricket-live-score/asm-vs-ker-4th-x-141J,\n"
        "2026-12-12T03:15Z,4,Q,ODI,male,Namibia,Canada,K,Completed,/cricket-live-score/nam-vs-can-x-156A,\n"
        "2026-12-14T08:30Z,5,W,ODI,female,India A Women,England A Women,M,Live,/cricket-live-score/indw-a-vs-engw-a-x-1230,\n"
        "2026-12-15T03:15Z,6,Q,ODI,male,Italy,Uganda,K,Upcoming,/cricket-live-score/ita-vs-ugn-x-156J,\n"
        "2026-12-01T03:15Z,7,Q,ODI,male,Nepal,Oman,K,Completed,/cricket-live-score/nep-vs-oma-x-150A,\n",
        encoding="utf-8")
    now = datetime(2026, 12, 14, 14, 30, tzinfo=timezone.utc)
    known = {"asm-vs-ker-4th-x-141J"}  # saved already
    landed = {("2026-12-12", frozenset({"namibia", "canada"}))}  # Base has it
    got = finished_fixture_slugs(path, date(2026, 12, 7), known, landed, now=now)
    assert got == ["del-vs-goa-6th-x-141K", "kuw-vs-ugn-15th-odi-x-156D"]  # newest first; live, upcoming, too old, saved and landed ones left out
    assert finished_fixture_slugs(path, date(2026, 12, 7), known, landed, now=now, limit=1) == ["del-vs-goa-6th-x-141K"]
    assert finished_fixture_slugs(tmp_path / "none.csv", date(2026, 12, 7), set()) == []


def test_finished_slugs_prefer_priced_archive_stamps_and_archive_finish_queues_orphans(tmp_path):
    import json
    from datetime import date, datetime, timezone

    from cricket_data.scrapers import archive_finish_slugs, finished_fixture_slugs

    path = tmp_path / "upcoming.csv"
    path.write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-13T03:15Z,1,Q,ODI,male,Uganda,Kuwait,K,Completed,/cricket-live-score/kuw-vs-ugn-15th-odi-x-156D,\n"
        "2026-12-14T03:30Z,2,V,ODI,male,Goa,Delhi,G,Completed,/cricket-live-score/del-vs-goa-6th-x-141K,\n",
        encoding="utf-8")
    archive = tmp_path / "archive" / "2026-12"
    archive.mkdir(parents=True)
    (archive / "2026-12-13-uganda-v-kuwait.json").write_text(json.dumps({
        "id": "2026-12-13-uganda-v-kuwait",
        "fixture": {"a": "Uganda", "b": "Kuwait", "start": "2026-12-13T03:15Z", "url": "/cricket-live-score/kuw-vs-ugn-15th-odi-x-156D", "result": "Uganda won"},
        "results": [{"pid": "p", "stat": "runs", "value": 1}],
    }))
    now = datetime(2026, 12, 14, 14, 30, tzinfo=timezone.utc)
    got = finished_fixture_slugs(path, date(2026, 12, 7), set(), now=now, archive_root=tmp_path / "archive")
    assert got[0] == "kuw-vs-ugn-15th-odi-x-156D"  # priced stamp before newer unpriced
    assert got[1] == "del-vs-goa-6th-x-141K"
    orphans = archive_finish_slugs(tmp_path / "archive", date(2026, 12, 7), set(), now=now)
    assert orphans == ["kuw-vs-ugn-15th-odi-x-156D"]
    assert archive_finish_slugs(tmp_path / "archive", date(2026, 12, 7), {"kuw-vs-ugn-15th-odi-x-156D"}, now=now) == []
    # A pre-#698 row kept the schedule's match_id (the page slug) but lost the URL: the scrape queue still needs to pick it up.
    (archive / "2026-12-13-lions-v-warriors.json").write_text(json.dumps({
        "id": "2026-12-13-lions-v-warriors",
        "fixture": {"a": "Lions", "b": "Warriors", "start": "2026-12-13T08:00Z",
                    "match_id": "lio-vs-war-21st-first-class-csa-4-day-15CJ", "result": "Lions won"},
        "results": [{"pid": "p", "stat": "runs", "value": 1}],
    }))
    assert archive_finish_slugs(tmp_path / "archive", date(2026, 12, 7), set(), now=now) == [
        "lio-vs-war-21st-first-class-csa-4-day-15CJ", "kuw-vs-ugn-15th-odi-x-156D"]


def test_crex_recent_ids_add_schedule_matches_after_the_home_page():
    class Home:
        def links(self, url, contains):
            from cricket_data.crex_browser import RenderedPage
            return RenderedPage(url, 200, "", "", ""), [{"href": "/cricket-live-score/a-vs-b-x-AAA", "text": "A Won"}]

    scraper = CREXScraper(browser=Home())
    scraper.skip_ids = {"c-vs-d-x-BBB"}
    scraper.extra_ids = ["a-vs-b-x-AAA", "c-vs-d-x-BBB", "e-vs-f-x-CCC", "e-vs-f-x-CCC"]
    assert scraper.fetch_recent_match_ids() == ["a-vs-b-x-AAA", "e-vs-f-x-CCC"]
