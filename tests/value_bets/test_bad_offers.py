"""One unusable listing costs only itself; a source that changes shape still shows."""
from cricket_data import quarantine
from value_bets.pipeline import flag_broken_sources, resolve_events


class Teams:
    """Resolves the two names of this test; "Alias" is another spelling of Australia."""

    def resolve(self, raw, gender="male"):
        return {"australia": "Australia", "alias": "Australia", "india": "India"}.get((raw or "").strip().lower())


def offer(event, a, b, source="bookx", start="2026-10-01T10:00:00Z"):
    return {"source": source, "event_id": event, "team_a": a, "team_b": b, "start_utc": start,
            "competition": "Test Series", "market_type": "match_winner", "match": f"{a} v {b}", "market_raw": "", "selection": a}


def setup_function():
    quarantine.reset()


def test_both_sides_reading_as_one_team_no_longer_stops_the_run():
    """The crash of 13 December 2026: ``ta, tb = sorted(teams)`` with one team in the set."""
    rows = [offer("1", "Australia", "Alias"), offer("1", "Australia", "Alias"), offer("2", "Australia", "India")]
    clusters, _ = resolve_events(rows, None, Teams())
    assert [r["event_id"] for r in rows] == ["2"]
    assert len(clusters) == 1 and rows[0]["event_key"] in clusters
    assert list(quarantine.items("odds offer")) == [("odds offer", "bookx:1")]


def test_other_unusable_listings_are_set_aside_too():
    rows = [offer("no-side", "Australia", None), offer("neither", "", ""), offer("when", "Australia", "India", start="next tuesday"),
            offer("good", "Australia", "India")]
    resolve_events(rows, None, Teams())
    assert [r["event_id"] for r in rows] == ["good"]
    assert len(quarantine.items("odds offer")) == 3


def test_a_source_that_changes_shape_is_marked_failing_and_the_others_carry_on():
    rows = [offer(str(i), "Australia", "Alias", source="bookx") for i in range(8)] + \
           [offer(str(i), "Australia", "India", source="booky:exchange") for i in range(20)]
    offered = {"bookx": {("bookx", str(i)) for i in range(8)}, "booky": {("booky", str(i)) for i in range(20)}}
    resolve_events(rows, None, Teams())
    status = {"bookx": {"status": "ok", "rows": 8}, "booky": {"status": "ok", "rows": 20}}
    flag_broken_sources(status, offered, rows)
    assert status["bookx"]["status"] == "error" and status["bookx"]["reason"] == "8 of 8 offers unusable"
    assert status["booky"]["status"] == "ok"
