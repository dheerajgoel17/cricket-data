"""CricketRahul7 adds to a match bet with "More On {side} @ price": a second winner bet."""
import pytest

from value_bets import tips_parse, tips_poll

POST = "More On Perth @ 2.40 🏏\n\n#BBL16"
RAHUL = {"tipster_key": "x_cricketrahul7", "name": "CricketRahul7"}


def test_poller_sends_a_second_bet_without_asking_the_readers(monkeypatch):
    monkeypatch.setattr(tips_poll.tips_read, "enabled", lambda: True)
    monkeypatch.setattr(tips_poll.tips_read, "vet", lambda *a, **k: pytest.fail("readers asked"))
    rows = tips_poll._announced_rows(RAHUL, source="twitter", ext_id="x:2", text=POST, posted_at="2026-12-26T12:30:00Z")
    assert [(r["id"], r["pick"]["market"], r["pick"]["team"], r["pick"]["odds"], r["units"], r["action"], r["text"]) for r in rows] == [
        ("x:2", "match_winner", "Perth", 2.4, 1, "back", POST)]


@pytest.mark.parametrize("text", [
    "More On Kohli @ 2.40",  # not a side
    "More On Perth later",  # no price
    "More on Perth at 8 tonight",  # a time, not a price
])
def test_left_as_posted(text):
    assert tips_parse.tip_market_text(text, "x_cricketrahul7") == text


def test_only_the_tipsters_with_the_setting():
    assert tips_parse.tip_market_text(POST, "tc_edge") == POST
