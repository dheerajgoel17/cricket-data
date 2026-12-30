import csv
import json
from datetime import datetime, timedelta, timezone

from cricket_data import ball_live, ball_log


def test_a_change_writes_the_next_revision_and_keeps_the_old_one(monkeypatch, tmp_path):
    path = ball_log.log_path(tmp_path, "m1")
    t0 = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    ball = {"id": 101, "type": "b", "b": "1", "inning": 0, "o": 1}
    assert ball_log.record_events(path, "m1", [ball], t0) == [101]
    assert ball_log.record_events(path, "m1", [ball], t0) == []  # a resent page is not a revision
    assert len(ball_log.load_log(path)) == 1
    changed = {**ball, "b": "2"}
    assert ball_log.record_events(path, "m1", [changed], t0 + timedelta(minutes=1)) == [101]
    rows = ball_log.load_log(path)
    assert [(r["rev"], r["superseded_by"]) for r in rows] == [(1, 2), (2, None)]
    assert rows[0]["payload_hash"] != rows[1]["payload_hash"]
    assert ball_log.current_events(path) == [changed]


def test_the_doc_id_not_the_ball_position_is_the_key(tmp_path):
    path = ball_log.log_path(tmp_path, "m2")
    now = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    wide = {"id": 7, "type": "b", "b": "wd", "inning": 0, "o": 1, "delivery": 1}
    legal = {"id": 7, "type": "b", "b": "1", "inning": 0, "o": 1, "delivery": 1}
    # a correction that turns a wide into a legal ball is one doc id at rev 2, not two deliveries
    ball_log.record_events(path, "m2", [wide], now)
    ball_log.record_events(path, "m2", [legal], now + timedelta(minutes=2))
    assert len(ball_log.current_events(path)) == 1 and ball_log.current_events(path)[0]["b"] == "1"
    assert len(ball_log.load_log(path)) == 2


def test_stable_only_after_the_five_minute_correction_window(tmp_path):
    path = ball_log.log_path(tmp_path, "m3")
    t0 = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    ball_log.record_events(path, "m3", [{"id": 1, "type": "b", "b": "1"}, {"id": 2, "type": "b", "b": "2"}], t0)
    assert not ball_log.stable(path, t0 + timedelta(minutes=4, seconds=59))
    assert ball_log.stable(path, t0 + timedelta(minutes=5))
    ball_log.record_events(path, "m3", [{"id": 2, "type": "b", "b": "3"}], t0 + timedelta(minutes=3))
    assert not ball_log.stable(path, t0 + timedelta(minutes=5))
    assert ball_log.stable(path, t0 + timedelta(minutes=8))


def _fixture_file(path, rows):
    with path.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["match_id", "status", "url"])
        w.writeheader()
        w.writerows(rows)


def test_live_targets_are_only_priced_page_slugs_still_in_play(tmp_path):
    (tmp_path / "arch" / "2026-12").mkdir(parents=True)
    (tmp_path / "arch" / "2026-12" / "a.json").write_text(json.dumps(
        {"fixture": {"url": "/cricket-live-score/a-vs-b-1-match-AAA"}}))
    fixtures = tmp_path / "upcoming.csv"
    _fixture_file(fixtures, [
        {"match_id": "a-vs-b-1-match-AAA", "status": "Live", "url": "/cricket-live-score/a-vs-b-1-match-AAA"},
        {"match_id": "c-vs-d-1-match-BBB", "status": "Live", "url": "/cricket-live-score/c-vs-d-1-match-BBB"},
        {"match_id": "a-vs-b-1-match-AAA", "status": "Completed", "url": "/cricket-live-score/a-vs-b-1-match-AAA"},
    ])
    assert [r["match_id"] for r in ball_live.target_rows(fixtures, tmp_path / "arch")] == ["a-vs-b-1-match-AAA"]


def test_poll_reads_each_target_and_only_counts_changed_events(tmp_path):
    t0 = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    seen_urls = []
    ev = [{"id": 1, "type": "b", "b": "1"}]
    def fetch(browser, url):
        seen_urls.append(url)
        return ev
    rows = [{"match_id": "m1", "status": "Live", "url": "/cricket-live-score/m1-AAA"}]
    out = ball_live.poll(None, tmp_path, rows, "https://source.invalid", t0, fetch)
    assert out == {"matches": 1, "changed": 1, "errors": []}
    assert seen_urls == ["https://source.invalid/cricket-live-score/m1-AAA"]
    meta = json.loads(ball_live.meta_path(tmp_path, "m1").read_text())
    assert meta["match_id"] == "m1" and meta["status"] == "Live"
    assert ball_live.poll(None, tmp_path, rows, "https://source.invalid", t0, fetch)["changed"] == 0
    ev[:] = [{"id": 1, "type": "b", "b": "2"}]
    assert ball_live.poll(None, tmp_path, rows, "https://source.invalid", t0, fetch)["changed"] == 1
    assert len(ball_log.load_log(ball_log.log_path(tmp_path, "m1"))) == 2


def test_the_live_reader_bounds_scrolling_to_the_newest_pages():
    from types import SimpleNamespace
    calls = []
    class Browser:
        def capture(self, url, part, **kw):
            calls.append((url, part, kw))
            return SimpleNamespace(html=""), []
    assert ball_live.fetch_latest_events(Browser(), "https://source.invalid/page") == []
    assert calls == [("https://source.invalid/page", "/getBallFeeds", {"max_scrolls": 4, "idle_limit": 1, "settle_ms": 6000})]


def test_the_finished_match_finds_a_log_by_the_key_ending_the_id(tmp_path):
    t0 = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    ball_log.record_events(ball_log.log_path(tmp_path, "a-vs-b-1-match-AAA"), "a-vs-b-1-match-AAA", [{"id": 1, "type": "b", "b": "1"}], t0)
    assert [e["id"] for e in ball_live.logged_events(tmp_path, "crex-a-vs-b-first-t20i-match-AAA")] == [1]
    assert ball_live.logged_events(tmp_path, "crex-a-vs-b-1-match-BBB") == []


def test_old_live_logs_are_dropped(tmp_path):
    t0 = datetime(2026, 12, 17, 4, 0, tzinfo=timezone.utc)
    for mid in ("m1-AAA", "m2-BBB"):
        ball_live.poll(None, tmp_path, [{"match_id": mid, "status": "Live", "url": f"/cricket-live-score/{mid}"}], "https://source.invalid",
                       t0 if mid == "m1-AAA" else t0 + timedelta(days=8), lambda browser, url: [{"id": 1, "type": "b", "b": "1"}])
    assert ball_live.prune(tmp_path, t0 + timedelta(days=9)) == 1
    assert not ball_log.log_path(tmp_path, "m1-AAA").exists() and ball_log.log_path(tmp_path, "m2-BBB").exists()
