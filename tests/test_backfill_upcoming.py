import json
from datetime import date

from cricket_data.backfill import BackfillQueue, BackfillTask, prioritize_upcoming
from cricket_data.store import Store


def _url(slug):
    return f"/cricket-live-score/{slug}-match-updates-AAA"


def _task(day, slug):
    return BackfillTask(date=day, team_a="X", team_b="Y", match_type="", gender="female", category="cricsheet_missing", crex_url=_url(slug))


def _fixture(start, status="Upcoming"):
    return {"start_utc": start, "status": status, "format": "ODI", "gender": "female", "team_a": "India A Women",
            "team_b": "England A Women", "url": _url("engw-a-vs-indw-a-1st-one-day-england-a-women-tour-of-india-2026")}


def _queue():
    return BackfillQueue(pending=[
        _task("2026-11-20", "mum-vs-vid-61st-match-some-trophy-2026"),
        _task("2026-09-17", "ausw-a-vs-indw-a-3rd-t20-a-tour-2026"),
        _task("2026-07-04", "engw-a-vs-indw-a-3rd-odi-a-tour-2026"),
        _task("2025-01-01", "eng-a-vs-sa-a-1st-odi-a-tour-2025"),
    ])


def test_thin_sides_playing_soon_go_first_their_format_before_others(tmp_path):
    q = _queue()
    n = prioritize_upcoming(q, [_fixture("2026-12-08T03:30Z")], Store(tmp_path), today=date(2026, 12, 8))
    # the ODI of these sides, then their newer T20; the men's A side and the other league stay where they were
    assert n == 2
    assert [t.date for t in q.pending] == ["2026-07-04", "2026-09-17", "2026-11-20", "2025-01-01"]


def test_sides_with_enough_history_or_no_fixture_soon_change_nothing(tmp_path):
    prov = tmp_path / "provisional"
    prov.mkdir()
    for i in range(10):
        (prov / f"m{i}.json").write_text(json.dumps(
            {"match_type": "ODI", "gender": "female", "team_a": "India A Women", "team_b": "England A Women"}), encoding="utf-8")
    store = Store(tmp_path)
    for fixtures in ([_fixture("2026-12-08T03:30Z")], [_fixture("2027-03-01T03:30Z")], [_fixture("2026-12-08T03:30Z", "Completed")]):
        q = _queue()
        assert prioritize_upcoming(q, fixtures, store, today=date(2026, 12, 8)) == 0
        assert [t.date for t in q.pending] == ["2026-11-20", "2026-09-17", "2026-07-04", "2025-01-01"]
