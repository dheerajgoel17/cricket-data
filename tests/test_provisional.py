import csv
import json
from datetime import date, datetime, timedelta, timezone

import pytest
from conftest import make_match

from cricket_data import cli
from cricket_data.cli import main
from cricket_data.cricsheet import parse_match
from cricket_data.models import MatchRecord, PlayerPerf
from cricket_data.provisional import (
    incomplete_crex_slugs,
    load_provisional,
    reconcile,
    same_meeting_a_day_off,
    write_provisional,
)
from cricket_data.registry import meeting_mark, pending_provisional
from cricket_data.scrapers import archive_finish_slugs, finished_fixture_slugs
from cricket_data.store import Store


def prov(winner="Australia", runs=30):
    return MatchRecord(match_id="", date="2026-09-30", team_a="Australia", team_b="South Africa",
                       winner=winner, source="test",
                       players=[PlayerPerf(match_id="", date="2026-09-30", player="M Renshaw", runs=runs)])


def test_pending_provisional_kept(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, prov())
    assert reconcile(s, today=date(2026, 10, 1)) == {"landed": 0, "mismatched": 0, "pending": 1, "stale": 0, "permanent_kept": 0}
    assert len(load_provisional(s)) == 1


def test_reconcile_reads_provisional_audit_metadata_without_rewriting_it(tmp_path):
    s = Store(tmp_path)
    rec = prov()
    rec.innings = [{"team": "Australia", "runs": 171, "wickets": 10, "balls": 115}]
    rec.players[0].source_player_id = "synthetic-source-id"
    rec.players[0].player_id = "synthetic-player-id"
    path = write_provisional(s, rec)
    doc = json.loads(path.read_text())
    doc["checked"] = "2026-10-01"
    doc["players"][0]["split_from"] = "synthetic-prior-id"
    path.write_text(json.dumps(doc), encoding="utf-8")
    original = path.read_bytes()

    [(loaded_path, loaded)] = load_provisional(s)
    assert loaded_path == path
    assert loaded.innings == rec.innings
    assert loaded.players == rec.players
    assert reconcile(s, today=date(2026, 10, 2))["pending"] == 1
    assert path.read_bytes() == original


def test_landing_deletes_provisional_and_logs(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, prov())
    s.upsert([parse_match("77", make_match(date="2026-10-01"))])  # canonical a day later: still matches
    st = reconcile(s, today=date(2026, 10, 2))
    assert st["landed"] == 1 and st["mismatched"] == 0
    assert load_provisional(s) == [] and not list((tmp_path / "provisional").glob("prov-*.json"))
    log = list(csv.DictReader(open(tmp_path / "reconcile_log.csv")))
    assert log[0]["canonical_id"] == "77" and log[0]["winner_ok"] == "true"


def test_mismatch_is_flagged(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, prov(winner="South Africa", runs=5))
    s.upsert([parse_match("77", make_match())])
    st = reconcile(s, today=date(2026, 10, 2))
    assert st["landed"] == 1 and st["mismatched"] == 1


def test_stale_flagged(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, prov())
    assert reconcile(s, today=date(2026, 12, 31))["stale"] == 1


def test_update_end_to_end_with_inbox(tmp_path, make_zip, monkeypatch):
    inbox = tmp_path / "provisional" / "inbox"
    inbox.mkdir(parents=True)
    (inbox / "x.json").write_text(json.dumps({
        "date": date.today().isoformat(), "team_a": "India", "team_b": "West Indies",
        "winner": "India", "players": [{"player": "S Gill", "runs": 50}]}))
    z = make_zip(make_match(date="2020-01-01"))
    assert main(["--data-dir", str(tmp_path), "update", "--zip", str(z)]) == 0
    assert len(load_provisional(Store(tmp_path))) == 1
    # Base publishes the match: next update must delete the provisional copy
    landed = make_match(date=date.today().isoformat(), teams=("India", "West Indies"), winner="India")
    z2 = make_zip(landed, name="n.zip")
    assert main(["--data-dir", str(tmp_path), "update", "--zip", str(z2)]) == 0
    assert load_provisional(Store(tmp_path)) == []
    assert not list(inbox.glob("*.json"))  # inbox file deleted once landed


def test_update_with_scraper_enabled(tmp_path, make_zip, monkeypatch):
    """Test that --enable-scraper flag works in the update command."""

    from cricket_data.scrapers import ScraperSource
    
    # Mock the ScraperSource to return a test match
    mock_match = MatchRecord(
        match_id="test-scraper",
        date=date.today().isoformat(),
        team_a="Test Team A",
        team_b="Test Team B",
        winner="Test Team A",
        source="test",
        status="provisional",
    )
    
    # Create a minimal Base zip
    z = make_zip(make_match(date="2020-01-01"))
    
    # Mock ScraperSource.fetch to return our test match
    original_fetch = ScraperSource.fetch
    
    def mock_fetch(self, since):
        return [mock_match]
    
    monkeypatch.setattr(ScraperSource, "fetch", mock_fetch)
    
    # Run update with scraper enabled
    assert main(["--data-dir", str(tmp_path), "update", "--zip", str(z), "--enable-scraper", "--backfill-batch-size", "0"]) == 0
    
    # Check that the scraped match was added
    store = Store(tmp_path)
    provisionals = load_provisional(store)
    assert len(provisionals) == 1
    assert provisionals[0][1].team_a == "Test Team A"
    
    # Restore original method
    monkeypatch.setattr(ScraperSource, "fetch", original_fetch)


def test_backfill_command_runs_end_to_end(tmp_path, make_zip):
    """`backfill` (the weekly re-sync) shares update's pipeline; it once crashed on a missing option."""
    z = make_zip(make_match(date="2020-01-01"))
    assert main(["--data-dir", str(tmp_path), "backfill", "--zip", str(z)]) == 0
    assert Store(tmp_path).months("matches")


def test_backfill_accepts_every_update_option(monkeypatch):
    """Every option `update` has, `backfill` has too, so _cmd_update never meets a missing attribute."""
    from cricket_data import cli

    seen = {}
    monkeypatch.setattr(cli, "cmd_update", lambda a: seen.setdefault("update", a) and 0)
    monkeypatch.setattr(cli, "cmd_backfill", lambda a: seen.setdefault("backfill", a) and 0)
    cli.main(["update", "--zip", "x.zip"])
    cli.main(["backfill", "--zip", "x.zip"])
    assert set(vars(seen["update"])) <= set(vars(seen["backfill"]))
    assert seen["backfill"].dataset == "all_json.zip" and seen["backfill"].provisional_days == 30


def test_the_innings_summary_is_stored_and_read_back(tmp_path):
    s = Store(tmp_path)
    rec = prov()
    rec.innings = [{"team": "Australia", "runs": 171, "wickets": 10, "balls": 115}, {"team": "South Africa", "runs": 172, "wickets": 2, "balls": 88}]
    path = write_provisional(s, rec)
    assert json.loads(path.read_text())["innings"][1]["balls"] == 88
    assert load_provisional(s)[0][1].innings == rec.innings
    assert "innings" not in prov().row()  # not a CSV column: the match table keeps its columns


def test_a_failed_re_scrape_never_empties_a_stored_scorecard_nor_changes_a_permanent_status(tmp_path):
    s = Store(tmp_path)
    path = write_provisional(s, prov())
    write_provisional(s, MatchRecord(match_id=path.stem, date="2026-09-30", team_a="Australia", team_b="South Africa", winner="Australia", source="test"))  # page unreadable
    assert json.loads(path.read_text())["players"][0]["runs"] == "30"
    keep = prov()
    keep.match_id, keep.status = "crex-afg", "cricsheet_withheld"
    p2 = write_provisional(s, keep)
    again = prov()
    again.match_id = "crex-afg"
    write_provisional(s, again)
    assert json.loads(p2.read_text())["status"] == "cricsheet_withheld"


def test_a_re_scrape_keeps_stored_innings_when_the_new_page_has_none(tmp_path):
    """refresh-innings may fill totals before players arrive; a later write without innings must not wipe them."""
    s = Store(tmp_path)
    first = MatchRecord(match_id="crex-keep-innings", date="2026-12-15", team_a="Brisbane Heat", team_b="Sydney Sixers",
                        winner="Sydney Sixers", result="win", source="test")
    first.innings = [{"team": "Brisbane Heat", "runs": 181, "wickets": 8, "balls": 120},
                     {"team": "Sydney Sixers", "runs": 182, "wickets": 4, "balls": 110}]
    path = write_provisional(s, first)
    again = MatchRecord(match_id="crex-keep-innings", date="2026-12-15", team_a="Brisbane Heat", team_b="Sydney Sixers",
                        winner="Sydney Sixers", result="win", source="test",
                        players=prov().players)
    write_provisional(s, again)
    doc = json.loads(path.read_text())
    assert doc["innings"][0]["runs"] == 181
    assert doc["players"][0]["player"]


class _Pages:
    def __init__(self, html, status=200):
        self.html, self.status, self.urls = html, status, []

    def render(self, url, wait_selector=None, timeout_ms=0, force_browser=False, marker=None):
        from cricket_data.crex_browser import RenderedPage

        self.urls.append(url)
        return RenderedPage(url, self.status, self.html, "", "")


def _scorecard_fixture():
    from pathlib import Path

    from cricket_data.crex_scorecard import parse_scorecard

    html = (Path(__file__).parent / "fixtures" / "crex" / "ind_wi_1st_t20_2026_scorecard.html").read_text()
    sc = parse_scorecard(html)
    return html, [sc.teams[i.batting_team] for i in sc.innings]


def _saved(tmp_path, teams, mid, date, status="provisional", runs=(163, 171), innings=None, players=None, **extra):
    d = {"match_id": mid, "date": date, "team_a": teams[0], "team_b": teams[1], "status": status,
         "players": players if players is not None else [{"team": teams[0], "runs": str(runs[0])}, {"team": teams[1], "runs": str(runs[1])}]}
    if innings:
        d["innings"] = innings
    d.update(extra)
    path = tmp_path / "provisional" / f"{mid}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(d, indent=2, sort_keys=True) + "\n")
    return path


def test_refresh_innings_stores_the_stated_totals_of_every_saved_match_provisional_first_newest_first(tmp_path):
    from cricket_data.provisional import innings_gaps, refresh_innings

    html, teams = _scorecard_fixture()
    paths = {m: _saved(tmp_path, teams, f"crex-{m}", d, status=st) for m, d, st in
             (("old", "2026-10-01", "provisional"), ("new", "2026-10-30", "provisional"), ("perm", "2026-10-31", "cricsheet_withheld"))}
    done = _saved(tmp_path, teams, "crex-done", "2026-10-29", innings=[{"team": teams[0], "runs": 1, "wickets": 1, "balls": 6}])
    before = json.loads(paths["new"].read_text())
    assert [d["match_id"] for _, d in innings_gaps(Store(tmp_path))] == ["crex-new", "crex-old", "crex-perm"]  # provisional newest first, then the permanent class
    pages = _Pages(html)
    assert refresh_innings(Store(tmp_path), pages, "https://src.test/cricket-live-score/", limit=2) == {"saved": 2, "failed": 0, "left": 2}  # perm, and "done" for its scorecard rows
    assert [u.rsplit("/", 2)[-2] for u in pages.urls] == ["new", "old"] and pages.urls[0].endswith("/new/match-scorecard")
    got = json.loads(paths["new"].read_text())
    inns = got.pop("innings")
    assert [(i["team"], i["runs"], i["wickets"], i["balls"]) for i in inns] == [(teams[0], 171, 10, 115), (teams[1], 172, 2, 88)]
    assert inns[0]["fow"] and len(inns[0]["fow"]) == 10
    assert got == before  # nothing else in the saved match changed
    assert "innings" not in json.loads(paths["perm"].read_text())
    assert refresh_innings(Store(tmp_path), _Pages(html), "https://src.test/cricket-live-score/", limit=5)["saved"] == 1  # the permanent match is reached too
    assert json.loads(paths["perm"].read_text())["status"] == "cricsheet_withheld" and len(json.loads(done.read_text())["innings"]) == 1


def test_refresh_innings_adds_the_scorecard_rows_to_a_match_that_only_has_totals(tmp_path):
    from cricket_data.provisional import card_gaps, refresh_innings

    html, teams = _scorecard_fixture()
    totals = [{"team": teams[0], "runs": 171, "wickets": 10, "balls": 115}, {"team": teams[1], "runs": 172, "wickets": 2, "balls": 88}]
    new = _saved(tmp_path, teams, "crex-new", "2026-10-30", innings=totals)
    other = _saved(tmp_path, teams, "crex-other", "2026-07-01", innings=[{**totals[0], "runs": 170}, totals[1]])
    before = json.loads(new.read_text())
    assert [d["match_id"] for _, d in card_gaps(Store(tmp_path))] == ["crex-new", "crex-other"]
    assert refresh_innings(Store(tmp_path), _Pages(html), "u/", limit=5) == {"saved": 1, "failed": 1, "left": 0}
    got = json.loads(new.read_text())
    cards = [i.pop("card") for i in got["innings"]]
    assert got == before and len(cards[0]["bat"]) == 11 and cards[0]["bowl"] and cards[0]["partnerships"] and cards[0]["names"]
    assert "card" not in json.dumps(json.loads(other.read_text()))  # the page states other totals than the saved ones
    assert [d["match_id"] for _, d in card_gaps(Store(tmp_path))] == ["crex-other"]


def test_refresh_innings_rejects_a_wrong_scorecard_and_gives_up_on_a_dead_page_after_three_tries(tmp_path):
    from cricket_data.provisional import REFRESH_TRIES, refresh_innings

    html, teams = _scorecard_fixture()
    store = Store(tmp_path)
    bad = _saved(tmp_path, teams, "crex-bad", "2026-10-30", runs=(999, 0))  # batters out-score the stated 171: not this match's card
    gone = _saved(tmp_path, teams, "crex-gone", "2026-10-29")
    assert refresh_innings(store, _Pages(html), "u/", limit=5) == {"saved": 1, "failed": 1, "left": 0}  # `gone` is fine, `bad` is refused
    assert "innings" not in json.loads(bad.read_text()) and "innings" in json.loads(gone.read_text())
    for _ in range(REFRESH_TRIES - 1):
        assert refresh_innings(store, _Pages("", status=404), "u/", limit=5)["failed"] == 1
    assert refresh_innings(store, _Pages(html), "u/", limit=5) == {"saved": 0, "failed": 0, "left": 0}  # tried three times: left alone


def test_refresh_innings_stops_starting_matches_when_its_time_is_up(tmp_path):
    from cricket_data.provisional import refresh_innings

    html, teams = _scorecard_fixture()
    for k in range(3):
        _saved(tmp_path, teams, f"crex-m{k}", f"2026-10-0{k + 1}")
    ticks = iter([0, 1, 2, 100, 200, 300])  # started at 0, the second match is still inside the 10 s budget, the third is not
    res = refresh_innings(Store(tmp_path), _Pages(html), "u/", limit=10, max_seconds=10, clock=lambda: next(ticks))
    assert res == {"saved": 2, "failed": 0, "left": 1}


def test_source_player_key_round_trips_only_in_provisional_json(tmp_path):
    store = Store(tmp_path)
    rec = prov()
    rec.players[0].source_player_id = "A1B"
    path = write_provisional(store, rec)
    stored = load_provisional(store)[0][1].players[0]
    assert json.loads(path.read_text())["players"][0]["source_player_id"] == stored.source_player_id == "A1B"
    assert stored.player_id == ""
    assert "source_player_id" not in stored.row()


def test_the_next_days_match_is_not_swallowed_by_the_one_before(tmp_path):
    """The same sides on consecutive days: the second match's scraped record stays when the first day's official record is already taken."""
    s = Store(tmp_path)
    s.upsert([parse_match("77", make_match(date="2026-09-30"))])
    write_provisional(s, prov())
    assert reconcile(s, today=date(2026, 10, 1))["landed"] == 1

    second = prov(runs=7)
    second.date = second.players[0].date = "2026-10-01"
    write_provisional(s, second)
    assert [d["date"] for d in pending_provisional(s)] == ["2026-10-01"]  # still counted in the stats
    assert reconcile(s, today=date(2026, 10, 2))["pending"] == 1
    assert [r.date for _, r in load_provisional(s)] == ["2026-10-01"]


def test_a_day_off_is_the_same_match_only_when_the_figures_allow_it():
    assert same_meeting_a_day_off(4, 0, claimed=False) and same_meeting_a_day_off(4, 1, claimed=False) and same_meeting_a_day_off(0, 0, claimed=False)
    assert not same_meeting_a_day_off(4, 2, claimed=False)  # half of them differ
    assert same_meeting_a_day_off(4, 0, claimed=True)  # one match saved under two page names
    assert not same_meeting_a_day_off(4, 1, claimed=True) and not same_meeting_a_day_off(0, 0, claimed=True)


def test_second_meeting_of_a_day_is_its_own_match(tmp_path):
    """Two numbered games with different run totals are both pending; a copy under another name (same number, or same total) is not."""
    s = Store(tmp_path)
    (tmp_path / "provisional").mkdir(parents=True)
    for mid, runs in (("a-vs-b-4th-t20i-x", 300), ("a-vs-b-5th-t20i-y", 287), ("a-vs-b-4th-match-z", 301), ("a-vs-b-6th-t20i-w", 287)):
        d = {"match_id": mid, "date": "2026-12-14", "team_a": "A", "team_b": "B", "status": "provisional", "players": [{"player": "P", "runs": str(runs)}]}
        (tmp_path / "provisional" / f"{mid}.json").write_text(json.dumps(d), encoding="utf-8")
    kept = sorted(d["match_id"] for d in pending_provisional(s))
    assert len(kept) == 2
    assert {meeting_mark(d)[0] for d in pending_provisional(s)} in ({"4", "5"}, {"4", "6"})


def test_incomplete_crex_queue_is_bounded_by_the_retry_floor(tmp_path):
    s = Store(tmp_path)
    d = tmp_path / "provisional"
    d.mkdir(parents=True, exist_ok=True)

    def doc(mid, day, players=0, innings=0):
        return {"match_id": mid, "date": day, "team_a": "Alpha", "team_b": "Beta", "status": "provisional",
                "players": [{}] * players, "innings": [{}] * innings}

    (d / "crex-recent.json").write_text(json.dumps(doc("crex-recent", "2026-12-15")), encoding="utf-8")
    (d / "crex-old.json").write_text(json.dumps(doc("crex-old", "2016-08-04")), encoding="utf-8")
    (d / "crex-done.json").write_text(json.dumps(doc("crex-done", "2026-12-15", 22, 2)), encoding="utf-8")
    assert incomplete_crex_slugs(s) == ["recent", "old"]  # newest first; a complete file is not queued
    assert incomplete_crex_slugs(s, date(2026, 12, 2)) == ["recent"]  # a washed-out 2016 game is not re-scraped forever
    assert incomplete_crex_slugs(s, date(2016, 8, 1)) == ["recent", "old"]  # a floor older than both keeps both


def test_provisional_complete_needs_both_players_and_innings():
    from cricket_data.provisional import provisional_complete

    assert provisional_complete({"players": [{"team": "Alpha"}], "innings": [{"team": "Alpha", "runs": 171}]}) is True
    assert provisional_complete({"players": [{"team": "Alpha"}], "innings": []}) is False  # the result-only shell
    assert provisional_complete({"players": [], "innings": [{"team": "Alpha", "runs": 171}]}) is False
    assert provisional_complete({}) is False


def test_refresh_innings_never_retires_a_file_that_has_no_players(tmp_path):
    """The ledger caps a dead scorecard page only once players are stored: without them a full re-scrape is the way back."""
    from cricket_data.provisional import REFRESH_TRIES, refresh_innings

    html, teams = _scorecard_fixture()
    path = _saved(tmp_path, teams, "crex-noplayers", "2026-10-30", players=[])
    ledger = tmp_path / "state" / "innings_refresh.json"
    ledger.parent.mkdir(parents=True, exist_ok=True)
    ledger.write_text(json.dumps({"crex-noplayers": REFRESH_TRIES}), encoding="utf-8")  # already at the cap
    pages = _Pages(html)
    assert refresh_innings(Store(tmp_path), pages, "u/", limit=5) == {"saved": 0, "failed": 0, "left": 0}
    assert pages.urls == []  # not read here at all: the scrape queue owns it
    assert json.loads(ledger.read_text()) == {}  # the cap entry is dropped, not carried forever
    assert "innings" not in json.loads(path.read_text())


def test_update_queues_incomplete_scorecards_for_a_re_scrape(tmp_path, make_zip, monkeypatch):
    import argparse

    import cricket_data.cli as cli

    d = tmp_path / "provisional"
    d.mkdir(parents=True, exist_ok=True)
    today = date.today().isoformat()
    (d / "crex-gap.json").write_text(json.dumps({"match_id": "crex-gap", "date": today, "team_a": "Alpha", "team_b": "Beta",
                                                 "status": "provisional", "players": [], "innings": []}), encoding="utf-8")
    (d / "crex-done.json").write_text(json.dumps({"match_id": "crex-done", "date": today, "team_a": "Gamma", "team_b": "Delta",
                                                  "status": "provisional", "players": [{"team": "Gamma", "player": "A Player", "runs": "10"}],
                                                  "innings": [{"team": "Gamma", "runs": 10, "wickets": 1, "balls": 6}]}), encoding="utf-8")
    seen = {}

    class _Scraper:
        scrapers = []
        failures = []
        conflict_log = []

        def get_conflict_log(self):
            return []

    class FakeSource:
        name = "scraper"

        def __init__(self, **kw):
            seen.update(kw)
            self.scraper = _Scraper()

        def fetch(self, since):
            return []

    monkeypatch.setattr(cli, "ScraperSource", FakeSource)
    z = make_zip(make_match(date="2020-01-01"))
    args = argparse.Namespace(data_dir=tmp_path, zip=str(z), dataset="", provisional_days=7,
                              enable_scraper=True, backfill_batch_size=0, backfill_priority="",
                              incomplete_retry_days=90)
    assert cli._cmd_update(args, browser=None) == 0
    assert seen["extra_ids"] == ["gap"]  # the result-only card is queued; the complete one is not
    assert seen["known_ids"] == {"done"}


def test_update_drops_a_card_older_than_the_retry_floor(tmp_path, make_zip, monkeypatch):
    """--incomplete-retry-days bounds the queue; 90 is the default, and an older card never reaches the scraper."""
    import argparse

    import cricket_data.cli as cli

    d = tmp_path / "provisional"
    d.mkdir(parents=True, exist_ok=True)
    old = (date.today() - timedelta(days=120)).isoformat()
    (d / "crex-stale.json").write_text(json.dumps({"match_id": "crex-stale", "date": old, "team_a": "Alpha",
                                                   "team_b": "Beta", "status": "provisional", "players": [], "innings": []}),
                                       encoding="utf-8")
    seen = {}

    class _Scraper:
        scrapers = []
        failures = []
        conflict_log = []

        def get_conflict_log(self):
            return []

    class FakeSource:
        name = "scraper"

        def __init__(self, **kw):
            seen.update(kw)
            self.scraper = _Scraper()

        def fetch(self, since):
            return []

    monkeypatch.setattr(cli, "ScraperSource", FakeSource)
    z = make_zip(make_match(date="2020-01-01"))
    for days, expect in ((90, []), (200, ["stale"])):
        args = argparse.Namespace(data_dir=tmp_path, zip=str(z), dataset="", provisional_days=7,
                                  enable_scraper=True, backfill_batch_size=0, backfill_priority="",
                                  incomplete_retry_days=days)
        assert cli._cmd_update(args, browser=None) == 0
        assert seen["extra_ids"] == expect, f"floor {days} days"
    assert cli.INCOMPLETE_RETRY_DAYS == 90  # the default the flag and the help text carry


def scraped(match_id, gender, team_a="Auckland", team_b="Northern Brave", runs=150, day="2026-12-27"):
    """A hand-made scraped match as the source names it: a women's side carries its suffix."""
    tail = " Women" if gender == "female" else ""
    return MatchRecord(match_id=match_id, date=day, match_type="T20", gender=gender, team_a=team_a + tail, team_b=team_b + tail, source="test",
                       players=[PlayerPerf(match_id="", date=day, player=f"A {gender}", runs=runs)])


def landed(match_id, gender, day="2026-12-27"):
    """The same fixture in the Base store, which names a women's side with no suffix."""
    return MatchRecord(match_id, day, "T20", gender=gender, team_a="Auckland", team_b="Northern Brave")


def pending_ids(store):
    return sorted(d["match_id"] for d in pending_provisional(store))


def test_the_womens_match_is_not_taken_for_a_second_copy_of_the_mens(tmp_path):
    s = Store(tmp_path)
    for match_id, gender in (("page-men", "male"), ("page-women", "female")):
        write_provisional(s, scraped(match_id, gender))
    assert pending_ids(s) == ["page-men", "page-women"]


def test_one_match_saved_under_two_page_names_is_still_one_of_each_gender(tmp_path):
    s = Store(tmp_path)
    for gender in ("male", "female"):
        for page in ("2nd-t20-", "2nd-match-"):
            write_provisional(s, scraped(f"page-{gender}-{page}", gender))
    kept = pending_ids(s)
    assert [k.split("-")[1] for k in kept] == ["female", "male"]


def test_a_landed_match_dedupes_only_its_own_gender_a_day_either_side(tmp_path):
    for day in ("2026-12-26", "2026-12-27", "2026-12-28"):
        for gender, other in (("female", "male"), ("male", "female")):
            s = Store(tmp_path / f"{day}-{gender}")
            write_provisional(s, scraped("page-men", "male"))
            write_provisional(s, scraped("page-women", "female"))
            s.upsert([landed("77", gender, day)])
            assert pending_ids(s) == ["page-men" if other == "male" else "page-women"], (day, gender)


def test_a_landed_womens_match_does_not_delete_the_mens_scrape(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, scraped("page-men", "male"))
    s.upsert([landed("w", "female")])
    assert reconcile(s, today=date(2026, 12, 28))["landed"] == 0
    assert pending_ids(s) == ["page-men"]
    s.upsert([landed("m", "male")])
    assert reconcile(s, today=date(2026, 12, 29))["landed"] == 1 and pending_ids(s) == []


def womens_scrape(winner="Auckland", day="2026-12-27", gender="female"):
    rec = scraped("page-women", gender, day=day)
    rec.winner = f"{winner} Women"
    return rec


def official(match_id, gender, winner="Auckland", day="2026-12-27"):
    rec = landed(match_id, gender, day)
    rec.winner = winner
    return rec


def reconcile_log(root):
    with open(root / "reconcile_log.csv", encoding="utf-8", newline="") as fh:
        return [(r["canonical_id"], r["winner_ok"]) for r in csv.DictReader(fh)]


@pytest.mark.parametrize("day", ["2026-12-26", "2026-12-27", "2026-12-28"])
def test_a_womens_scrape_lands_on_the_official_row_that_has_no_suffix(tmp_path, day):
    s = Store(tmp_path)
    write_provisional(s, womens_scrape())
    s.upsert([official("m", "male", day=day)])  # the men's match of the same two sides is not it
    assert reconcile(s, today=date(2026, 12, 29))["landed"] == 0
    s.upsert([official("w", "female", day=day)])
    assert reconcile(s, today=date(2026, 12, 29)) == {"landed": 1, "mismatched": 0, "pending": 0, "stale": 0, "permanent_kept": 0}
    assert reconcile_log(tmp_path) == [("w", "true")] and load_provisional(s) == []


def test_a_womens_winner_who_disagrees_is_still_flagged(tmp_path):
    s = Store(tmp_path)
    write_provisional(s, womens_scrape(winner="Northern Brave"))
    s.upsert([official("w", "female")])
    assert reconcile(s, today=date(2026, 12, 28))["mismatched"] == 1
    assert reconcile_log(tmp_path) == [("w", "false")]


def test_a_side_marked_women_in_a_mens_record_is_not_taken_for_the_mens_side(tmp_path):
    s = Store(tmp_path)
    rec = scraped("page-odd", "female")
    rec.gender = "male"
    write_provisional(s, rec)
    s.upsert([official("m", "male")])
    assert reconcile(s, today=date(2026, 12, 28))["landed"] == 0


def test_a_finished_womens_match_the_official_store_has_is_not_scraped_again_and_leaves_the_mens_queued(tmp_path):
    s = Store(tmp_path)
    row = official("w", "female")
    row.source = "cricsheet"
    s.upsert([row])
    path = tmp_path / "upcoming.csv"
    path.write_text(
        "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
        "2026-12-27T01:00Z,w,S,T20,female,Auckland Women,Northern Brave Women,V,Completed,/cricket-live-score/page-women,x\n"
        "2026-12-27T05:00Z,m,S,T20,male,Auckland,Northern Brave,V,Completed,/cricket-live-score/page-men,x\n", encoding="utf-8")
    archive = tmp_path / "archive" / "2026-12"
    archive.mkdir(parents=True)
    (archive / "w.json").write_text(json.dumps({"fixture": {"url": "/cricket-live-score/page-women", "gender": "female", "start": "2026-12-27T01:00Z",
                                                            "a": "Auckland Women", "b": "Northern Brave Women", "result": "x"}}), encoding="utf-8")
    done = cli._landed_pairs(s, date(2026, 12, 20))
    now = datetime(2026, 12, 28, tzinfo=timezone.utc)
    assert finished_fixture_slugs(path, date(2026, 12, 20), set(), done, now=now) == ["page-men"]
    assert archive_finish_slugs(tmp_path / "archive", date(2026, 12, 20), set(), done, now=now) == []
