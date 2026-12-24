import inspect
import json
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from cricket_data import crex_schedule as cs

# the key the source writes now (getFixture with a pipe-params payload), from the stored capture: a reader that only knows the bare path fails here
LIST_KEY = next(k for k in json.loads((Path(__file__).parent / "fixtures" / "source_state" / "schedule.json").read_text(encoding="utf-8")) if cs.KEY in k)


def page(items):
    state = json.dumps({LIST_KEY: items}).replace('"', "&q;")
    return f'<html><script id="app-root-state" type="application/json">{state}</script></html>'


def item(**kw):
    base = {"t": 1792744200000, "team1": "India Women", "team2": "Zimbabwe Women", "g": 0, "formats": "ODI", "n": "Zimbabwe Women tour of India 2026",
            "venue": "Kotambi Stadium, Vadodara", "status": 0, "link": "/cricket-live-score/ind-w-vs-zim-w-1st-odi-x-1221"}
    base.update(kw)
    return base


def test_paged_schedule_reads_ten_days_ahead():
    sig = inspect.signature(cs.fetch_schedule_paged)
    assert sig.parameters["days"].default == 10
    assert sig.parameters["max_pages"].default == 24


def test_parse_schedule_maps_time_format_gender_and_status():
    rows = cs.parse_schedule(page([
        item(),
        item(t=1792731600000, team1="Afghanistan U19", team2="Bangladesh U19", g=1, formats="Youth ODI", status=1, link="/cricket-live-score/afg-u19-x-14SY"),
        item(t=1792825200000, team1="New Zealand", team2="India", g=1, formats="T20I", link="/cricket-live-score/nz-vs-ind-1st-t20i-x-14Z"),
    ]))
    assert [r["start_utc"] for r in rows] == ["2026-10-23T05:00Z", "2026-10-23T08:30Z", "2026-10-24T07:00Z"]  # sorted by start
    live, women, nz = rows
    assert live["status"] == "Live" and live["gender"] == "male" and live["format"] == "ODI"
    assert women["gender"] == "female" and women["format"] == "ODI" and women["team_a"] == "India Women"
    assert nz["format"] == "T20" and nz["url"] == "/cricket-live-score/nz-vs-ind-1st-t20i-x-14Z"
    assert women["match_id"] == "ind-w-vs-zim-w-1st-odi-x-1221"


def test_format_labels():
    f = cs.format_of
    assert [f("T20I"), f("T20"), f("ODI"), f("One Day"), f("List A"), f("Youth ODI"), f("Test"), f("First Class"), f("First Class Only"), f("")] == \
        ["T20", "T20", "ODI", "ODI", "ODI", "ODI", "Test", "FC", "FC", ""]
    assert f("T10") == "T10" and f("10 overs") == "T10" and f("T20") != "T10"
    assert f("60 overs") == "O60" and f("The Hundred") == "Hundred"


def test_garbage_pages_yield_nothing_instead_of_raising():
    assert cs.parse_schedule("<html>no state</html>") == []
    assert cs.parse_schedule('<script id="app-root-state">{not json}</script>') == []
    assert cs.parse_schedule(page([{"t": None, "team1": "A", "team2": "B"}, {"t": 1, "team1": "", "team2": "B"}])) == []


def test_merge_keeps_far_future_rows_but_lets_the_schedule_replace_the_near_term(tmp_path):
    import csv

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(start, a, b):
        return {**{k: "" for k in FIELDS}, "start_utc": start, "match_id": f"{a}-{b}-{start}", "team_a": a, "team_b": b}

    old = [row("2026-10-25T05:00Z", "Old", "Cancelled"), row("2027-03-06T03:50Z", "Australia Women", "New Zealand Women")]
    path = tmp_path / "upcoming.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(old)
    fresh = [row("2026-10-24T07:00Z", "New Zealand", "India"), row("2026-10-26T03:00Z", "A", "B")]
    merged = _merge_fixtures(fresh, path, datetime(2026, 10, 24, 12, 0))
    assert [r["team_a"] for r in merged] == ["New Zealand", "A", "Australia Women"]   # the old near-term game (25 Oct) is gone, the 2027 tour stays
    assert _merge_fixtures([], path) == []


def test_a_test_at_stumps_stays_live_and_home_rows_win_over_the_schedule_page():
    stumps = item(status=2, formats="Test", team1="South Africa", team2="Australia", result="",
                  link="/cricket-live-score/aus-vs-sa-3rd-test-x-10MS")
    assert cs.parse_schedule(page([stumps]))[0]["status"] == "Live"
    home = [cs.parse_schedule(page([stumps]))[0]]
    sched = [cs.parse_schedule(page([item(status=0, team1="Pakistan", team2="Sri Lanka",
                                           link="/cricket-live-score/pak-vs-sl-x-1")]))[0]]
    merged = cs.merge_rows(home, sched)
    assert [r["team_a"] for r in merged] == ["South Africa", "Pakistan"]
    dropped = cs.parse_schedule(page([stumps]))[0]
    again = {**dropped, "status": "Upcoming", "venue": ""}
    assert cs.merge_rows([again], [dropped])[0]["status"] == "Live"


def test_a_match_that_has_dropped_off_the_page_is_kept_for_three_days(tmp_path):
    import csv

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(start, a, b, status="Upcoming"):
        return {**{k: "" for k in FIELDS}, "start_utc": start, "match_id": f"{a}-{b}", "team_a": a, "team_b": b, "status": status}

    path = tmp_path / "upcoming.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows([row("2026-10-27T07:00Z", "New Zealand", "India", "Live"), row("2026-10-22T07:00Z", "Long", "Ago"), row("2026-10-27T05:00Z", "Still", "Listed"),
                     row("2026-10-27T08:00Z", "Withdrawn", "Fixture")])
    fresh = [row("2026-10-27T05:00Z", "Still", "Listed", "Live"), row("2026-10-28T08:30Z", "India Women", "Zimbabwe Women")]
    merged = _merge_fixtures(fresh, path, datetime(2026, 10, 27, 12, 0))
    assert [(r["team_a"], r["status"]) for r in merged] == [("Still", "Live"), ("New Zealand", "Started"), ("India Women", "Upcoming")]  # 5 days ago is gone


@pytest.mark.parametrize("fmt, hours, status", [("ODI", 5.8, "Started"), ("ODI", 11, "Completed"), ("T20", 5, "Started"), ("T20", 7, "Completed")])
def test_a_limited_overs_match_dropped_mid_game_is_not_completed_until_its_longest_length(tmp_path, fmt, hours, status):
    """22 Dec 2026: a one-day chase left both of the source's lists and read Completed 5 h 50 m after its start."""
    import csv

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(start, a, b, status="Upcoming"):
        return {**{k: "" for k in FIELDS}, "start_utc": start, "match_id": f"{a}-{b}", "team_a": a, "team_b": b, "status": status, "format": fmt}

    now = datetime(2026, 12, 22, 23, 0)
    path = tmp_path / "upcoming.csv"
    for held in ("Live", "Started"):
        with path.open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
            w.writeheader()
            w.writerows([row((now - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%MZ"), "South Africa Women", "India Women", held)])
        merged = _merge_fixtures([row("2026-12-24T03:30Z", "X", "Y")], path, now)
        assert merged[0]["status"] == status


def test_priced_limited_overs_is_carried_seven_days_until_reconciled(tmp_path):
    import csv
    import json

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(start, a, b, mid, status="Completed"):
        return {**{k: "" for k in FIELDS}, "start_utc": start, "match_id": mid, "team_a": a, "team_b": b,
                "status": status, "format": "T20", "result": f"{a} won"}

    path = tmp_path / "upcoming.csv"
    mid = "alpha-v-beta-1st-t20-AB99"
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows([row("2026-12-10T16:00Z", "Alpha", "Beta", mid)])
    archive = tmp_path / "archive" / "2026-12"
    archive.mkdir(parents=True)
    (archive / "2026-12-10-alpha-v-beta.json").write_text(json.dumps({
        "id": "2026-12-10-alpha-v-beta", "fixture": {"a": "Alpha", "b": "Beta", "match_id": mid},
    }))
    fresh = [{**{k: "" for k in FIELDS}, "start_utc": "2026-12-16T08:00Z", "match_id": "other", "team_a": "X", "team_b": "Y"}]
    kept = _merge_fixtures(fresh, path, datetime(2026, 12, 16, 12, 0), archive_root=tmp_path / "archive", reconciled=set())
    assert any(r["match_id"] == mid and r["status"] == "Completed" for r in kept)
    dropped = _merge_fixtures(fresh, path, datetime(2026, 12, 16, 12, 0), archive_root=tmp_path / "archive", reconciled={mid})
    assert not any(r["match_id"] == mid for r in dropped)


def test_a_dropped_test_is_kept_six_days_as_started_without_a_result(tmp_path):
    """Off the page with no result it may be at stumps or over: Started (no word on play), never Live; the site asks its match page."""
    import csv

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(start, a, b, status="Upcoming", fmt="T20", result=""):
        return {**{k: "" for k in FIELDS}, "start_utc": start, "match_id": f"{a}-{b}", "team_a": a, "team_b": b,
                "status": status, "format": fmt, "result": result}

    path = tmp_path / "upcoming.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows([row("2026-10-27T08:30Z", "South Africa", "Australia", "Live", "Test"),
                     row("2026-10-22T07:00Z", "Old", "Test", "Live", "Test")])
    fresh = [row("2026-10-30T07:00Z", "India", "New Zealand")]
    merged = _merge_fixtures(fresh, path, datetime(2026, 10, 30, 12, 0))
    by = {r["team_a"]: r["status"] for r in merged}
    assert by["South Africa"] == "Started" and "Old" not in by  # day 4 of the Test is kept; 8 days ago is gone
    done = [row("2026-10-27T08:30Z", "South Africa", "Australia", "Live", "Test", "South Africa won by 5 wickets")]
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(done)
    over = _merge_fixtures(fresh, path, datetime(2026, 10, 30, 12, 0))
    assert [r["status"] for r in over if r["team_a"] == "South Africa"] == ["Completed"]


def test_a_finished_match_is_completed_with_its_result_line():
    r = cs.parse_schedule(page([item(status=2, result="IND Won by 6 wickets")]))[0]
    assert r["status"] == "Completed" and r["result"] == "IND Won by 6 wickets"
    assert cs.parse_schedule(page([item(status=1)]))[0]["result"] == ""


def test_a_later_page_card_becomes_a_row_and_a_live_or_odd_card_is_skipped():
    from cricket_data.crex_schedule import row_from_card

    card = {"day": "Thu, 29 Oct 2026", "href": "/cricket-live-score/ind-w-vs-zim-w-3rd-odi-zimbabwe-women-tour-of-india-2026-match-updates-1223", "teams": ["India Women", "Zimbabwe Women"],
            "time": "2:00 PM", "fmt": "ODI", "meta": "3rd ODI, Zimbabwe Women tour of India 2026"}
    r = row_from_card(card)
    assert (r["start_utc"], r["format"], r["gender"], r["series"], r["status"], r["venue"]) == ("2026-10-29T14:00Z", "ODI", "female", "Zimbabwe Women tour of India 2026", "Upcoming", "")
    assert r["match_id"].endswith("match-updates-1223") and r["url"].startswith("/cricket-live-score/")
    assert row_from_card({**card, "time": ""}) is None  # a live card shows a score, not a start time
    assert row_from_card({**card, "teams": ["Only one"]}) is None
    assert row_from_card({**card, "meta": "1st Multi Day, Sheffield Shield", "fmt": "Multi Day", "teams": ["Tasmania", "New South Wales"], "href": "/cricket-live-score/tas-vs-nsw-x-1"})["format"] == "FC"


def test_a_row_with_no_venue_gets_the_held_one_else_its_match_page_and_a_failing_page_costs_nothing(monkeypatch):
    monkeypatch.setenv("LIVE_SOURCE_BASE", "https://example.test")
    ld = '<script type="application/ld+json" id="sports-event-schema">{"@type":"SportsEvent","name":"A v B","startDate":"2026-10-29T14:30:00+00:00","location":{"name":"Sharjah Cricket Stadium, Sharjah"},"competitor":[{"name":"A"},{"name":"B"}]}</script>'
    rows = [{"match_id": "held", "venue": "", "start_utc": "2026-10-29T10:00Z", "url": "/m/held"}, {"match_id": "page", "venue": "", "start_utc": "2026-10-29T14:30Z", "url": "/m/page"},
            {"match_id": "bad", "venue": "", "start_utc": "2026-10-30T14:30Z", "url": "/m/bad"}, {"match_id": "has", "venue": "Here", "start_utc": "2026-10-31T14:30Z", "url": "/m/has"}]

    class F:
        got: list[str] = []

        def get(self, url):
            self.got.append(url)
            if url.endswith("/bad"):
                raise OSError("down")
            return f"<html>{ld}</html>"

    f = F()
    assert cs.fill_venues(rows, [{"match_id": "held", "venue": "Kept Oval"}], f, cap=5) == 2
    assert [r["venue"] for r in rows] == ["Kept Oval", "Sharjah Cricket Stadium, Sharjah", "", "Here"]
    assert f.got == ["https://example.test/m/page", "https://example.test/m/bad"]  # the held one and the one with a venue are not fetched


def test_a_game_whose_series_says_its_length_is_not_carried_past_it(tmp_path):
    """A four-day game the page stopped listing, with no result line, stayed Live for six days; it is let go the day after its fourth."""
    from cricket_data.cli import _merge_fixtures

    head = "start_utc,match_id,series,format,gender,team_a,team_b,venue,status,url,result\n"
    row = "2026-12-09T08:00Z,{id},{series},FC,male,{a},B,Ground,Live,/x,\n"
    path = tmp_path / "upcoming.csv"
    path.write_text(head + row.format(id="four", series="CSA 4-Day Series Division 1", a="A") + row.format(id="open", series="Trophy final", a="C"), encoding="utf-8")
    fresh = [{"start_utc": "2026-12-15T03:00Z", "match_id": "new", "team_a": "D", "team_b": "E", "series": "S", "format": "T20", "gender": "male", "status": "Upcoming"}]
    on_day_five = {r["match_id"] for r in _merge_fixtures(fresh, path, datetime(2026, 12, 13, 12, 0))}
    on_day_six = {r["match_id"] for r in _merge_fixtures(fresh, path, datetime(2026, 12, 14, 12, 0))}
    assert {"four", "open"} <= on_day_five
    assert "four" not in on_day_six and "open" not in on_day_six  # a first-class game is over five days after its start, its length said or not


def test_a_finished_copy_with_a_result_wins_over_a_stale_live_copy():
    live = cs.parse_schedule(page([item(status=1, formats="FC", team1="South Africa A", team2="England A", link="/cricket-live-score/x-128O")]))[0]
    done = {**live, "status": "Completed", "result": "Match drawn"}
    for groups in ([live], [done]), ([done], [live]):
        merged = cs.merge_rows(*groups)
        assert (merged[0]["status"], merged[0]["result"]) == ("Completed", "Match drawn")


def test_a_live_row_past_its_longest_length_is_no_longer_live():
    """The same clock cap as the site's live feed (maxPlayMs): 6 h for a T20, 10 for a one-day game, 5 days for a first-class game, 6 for a Test."""
    from datetime import timezone

    now = datetime(2026, 12, 16, 15, 0, tzinfo=timezone.utc)
    row = lambda mid, fmt, start, **o: {"match_id": mid, "format": fmt, "start_utc": start, "status": "Live", "result": "", **o}  # noqa: E731
    rows = [row("stuck", "ODI", "2026-12-16T03:30Z"), row("t20", "T20", "2026-12-16T08:00Z"), row("on", "ODI", "2026-12-16T12:00Z"),
            row("test", "Test", "2026-12-12T04:00Z"), row("fc", "FC", "2026-12-11T04:00Z"), row("won", "ODI", "2026-12-16T03:30Z", result="A won by 4 runs"),
            {**row("up", "ODI", "2026-12-16T03:30Z"), "status": "Upcoming"}]
    got = {r["match_id"]: r["status"] for r in cs.close_overdue(rows, now)}
    assert got == {"stuck": "Completed", "t20": "Completed", "on": "Live", "test": "Live", "fc": "Started", "won": "Live", "up": "Upcoming"}
    assert cs.max_play_hours("Test") == 144 and cs.max_play_hours("Hundred") == 6 and cs.max_play_hours("O40") == 10


def test_a_match_the_lists_drop_is_asked_of_its_own_page(tmp_path):
    """24 Dec 2026: a T20 left the schedule page at the toss, 29 minutes before its start, and vanished from the site."""
    import csv

    from cricket_data.cli import _merge_fixtures
    from cricket_data.fixtures import FIELDS

    def row(at, a, b):
        return {**{k: "" for k in FIELDS}, "start_utc": at, "match_id": f"{a}-{b}", "team_a": a, "team_b": b, "status": "Upcoming", "format": "T20",
                "url": f"/{a}-{b}"}

    path = tmp_path / "upcoming.csv"
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows([row("2026-12-24T08:15Z", "Toss", "A"), row("2026-12-24T06:00Z", "Delayed", "B"), row("2026-12-24T07:00Z", "Gone", "C"),
                     row("2026-12-24T07:10Z", "Unread", "D"), row("2026-12-24T07:20Z", "Moved", "E"), row("2026-12-28T07:00Z", "Far", "F")])
    pages = {"Toss-A": {"status": "Upcoming", "start_utc": "2026-12-24T08:15Z"}, "Delayed-B": {"status": "Upcoming", "start_utc": "2026-12-24T09:30Z"},
             "Gone-C": None}
    asked = []

    def ask(r):
        asked.append(r["match_id"])
        if r["match_id"] == "Unread-D":
            raise OSError("down")
        return pages[r["match_id"]]

    fresh = [{**row("2026-12-25T07:00Z", "Moved", "E"), "match_id": "new"}, row("2026-12-30T03:30Z", "X", "Y")]
    merged = _merge_fixtures(fresh, path, datetime(2026, 12, 24, 7, 46), ask=ask)
    assert sorted(asked) == ["Delayed-B", "Gone-C", "Toss-A", "Unread-D"]
    assert {r["team_a"]: r["start_utc"][11:16] for r in merged} == {"Toss": "08:15", "Delayed": "09:30", "Unread": "07:10", "Moved": "07:00", "X": "03:30"}


@pytest.mark.parametrize("said, start, expected", [
    ("Live", "2026-12-24T07:00+00:00", "Live"), ("Live", "2026-12-24T08:15+00:00", "Upcoming"), ("Upcoming", "2026-12-24T13:45+05:30", "Upcoming"),
    ("Finished", "2026-12-24T03:00+00:00", "Completed"), ("EventCancelled", "2026-12-24T07:00+00:00", None),
])
def test_the_match_page_word(monkeypatch, said, start, expected):
    import json

    from cricket_data.cli import _match_page_word

    monkeypatch.setenv("LIVE_SOURCE_BASE", "https://src.test")
    ld = {"@type": "SportsEvent", "name": "A vs B", "startDate": start, "eventStatus": said, "competitor": [{"name": "A"}, {"name": "B"}]}

    class Pages:
        def get(self, url):
            return f'<script type="application/ld+json" id="sports-event-schema">{json.dumps(ld)}</script>'

    word = _match_page_word({"url": "/m", "start_utc": "2026-12-24T07:00Z"}, Pages(), datetime(2026, 12, 24, 7, 46))
    assert (word and word["status"]) == expected
