from datetime import datetime, timedelta, timezone

from cricket_data import ball_log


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
