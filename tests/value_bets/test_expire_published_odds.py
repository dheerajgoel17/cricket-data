import json

from cricket_site.guard import check_keep_window
from value_bets.archive import prune_settled_book
from value_bets.booklines import schedule_active
from value_bets.util import parse_ts

START = "2026-12-08T22:30:00Z"
REMATCH = "2026-12-12T22:30:00Z"
NOW = "2026-12-12T02:30:39Z"


def write_archive(root, **fixture_changes):
    path = root / "2026-12/2026-12-08-west-indies-women-v-pakistan-women.json"
    path.parent.mkdir(exist_ok=True)
    fixture = {"start": START, "a": "West Indies Women", "b": "Pakistan Women",
               "fmt": "T20", "gender": "female", **fixture_changes}
    path.write_text(json.dumps({"fixture": fixture, "results": [{"pid": "1", "stat": "runs", "value": 35}]}))
    return path


def test_expired_match_does_not_poison_rematch_or_history(tmp_path):
    archive = write_archive(tmp_path)
    original_archive = archive.read_bytes()
    old = {"match": "West Indies (W) vs Pakistan (W)", "start_utc": START}
    mislabeled = {"match": "West Indies vs Pakistan", "start_utc": START, "fmt": "Test", "competition": " /  / "}
    wrong_gender = {**mislabeled, "gender": "male", "competition": "Men's Test Series"}
    new = {**old, "start_utc": REMATCH, "fmt": "T20"}
    book = {"generated_at_utc": NOW, "events": [old], "fancy": [mislabeled],
            "lines": [{**old, "fmt": "T20"}, mislabeled, new], "moves": [mislabeled]}
    now = parse_ts(NOW)
    assert check_keep_window([], book, now.timestamp()).problems
    filtered = prune_settled_book(book, tmp_path, now)
    assert not check_keep_window([], filtered, now.timestamp()).problems
    assert filtered["lines"] == [new]
    assert filtered["events"] == filtered["fancy"] == []
    assert filtered["moves"] == book["moves"]
    assert archive.read_bytes() == original_archive
    assert prune_settled_book({"lines": [wrong_gender]}, tmp_path, now)["lines"] == [wrong_gender]


def test_never_prunes_live_recent_or_unconfirmed_matches(tmp_path):
    archive = write_archive(tmp_path)
    row = {"match": "West Indies W vs Pakistan W", "start_utc": START, "fmt": "T20"}
    book = {"lines": [row]}
    active = schedule_active([{"team_a": "West Indies Women", "team_b": "Pakistan Women",
                               "gender": "female", "status": "Live", "start_utc": START}])
    assert prune_settled_book(book, tmp_path, parse_ts(NOW), active) == book
    assert prune_settled_book(book, tmp_path, parse_ts("2026-12-09T22:30:00Z")) == book
    doc = json.loads(archive.read_text())
    doc["results"] = []
    archive.write_text(json.dumps(doc))
    assert prune_settled_book(book, tmp_path, parse_ts(NOW)) == book
    doc["fixture"]["fmt"] = "Test"
    doc["results"] = [{"pid": "1", "stat": "runs", "value": 35}]
    archive.write_text(json.dumps(doc))
    assert prune_settled_book(book, tmp_path, parse_ts(NOW)) == book
