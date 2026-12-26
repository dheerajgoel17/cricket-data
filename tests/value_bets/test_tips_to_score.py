"""TC Edge's "{side} to score N runs" wording is the side's team run line."""
import pytest

from value_bets import tips_parse, tips_poll

POST = "#Pick6\n\nMS to Score 183 Runs\n\n#BBL\n\nAvailable at https://t.co/oRnXPnm4jj"
TC = {"tipster_key": "tc_edge", "name": "TC Edge"}


def _pick(text, key="tc_edge"):
    return tips_parse.parse_tip_text(tips_parse.tip_market_text(text, key))


@pytest.mark.parametrize("text,team,line,odds", [
    (POST, "MS", 182.5, 2.0),  # 183 or more wins
    ("Melbourne Stars to Score 183 Runs", "Melbourne Stars", 182.5, 2.0),
    ("MS to Score 183 Runs @ 1.90", "MS", 182.5, 1.9),
    ("MS to Score Over 183 Runs", "MS", 183.0, 1.85),  # a team, not a player called MS
])
def test_side_run_line(text, team, line, odds):
    pick = _pick(text)
    assert (pick["intent"], pick["kind"], pick["market"], pick["team"], pick["side"], pick["line"], pick["odds"]) == (
        "tip", "fancy", "team_total_runs", team, "over", line, odds)


@pytest.mark.parametrize("text", [
    "Kohli to Score 110 Runs",  # a player
    "MS to Score 100 Runs",  # could be a batter's century
    "MS to Score 45 Runs",
])
def test_left_as_posted(text):
    assert tips_parse.tip_market_text(text, "tc_edge") == text


def test_only_the_tipsters_with_the_setting():
    assert _pick("MS to Score 183 Runs", "the_boss") is None


def test_poller_sends_it_without_asking_the_readers(monkeypatch):
    monkeypatch.setattr(tips_poll.tips_read, "enabled", lambda: True)
    monkeypatch.setattr(tips_poll.tips_read, "vet", lambda *a, **k: pytest.fail("readers asked"))
    rows = tips_poll._announced_rows(TC, source="twitter", ext_id="x:1", text=POST, posted_at="2026-12-26T11:30:00Z")
    assert [(r["pick"]["market"], r["pick"]["team"], r["pick"]["line"], r["pick"]["odds"], r["text"]) for r in rows] == [
        ("team_total_runs", "MS", 182.5, 2.0, POST)]
