from copy import deepcopy

import pytest

from value_bets.tips_match_adda_backfill import normalize
from value_bets.tips_settle import tip_pnl_u

ROW = dict(post=11, posted_at="2026-12-01T05:10:00Z", start_utc="2026-12-01T05:00:00Z",
           match_a="Example A", match_b="Example B", market="match_winner", team="Example A",
           side="over", line=0.5, odds=2.25, units=0.5, inn=0)


def test_replay_uses_live_id_and_no_raw_text_or_settlement():
    [tip] = normalize([ROW])
    assert tip["id"] == "tg:match_adda_plays:11"
    assert tip["text"] == tip["url"] == ""
    assert tip["tipster_key"] == "match_adda_plays"
    assert tip["pick"]["odds"] == 2.25
    assert tip["pick"]["units"] == 0.5
    assert "status" not in tip and "pnl_u" not in tip


@pytest.mark.parametrize("changes", [
    {"market": "tennis_winner"}, {"odds": None}, {"odds": float("nan")}, {"units": True},
    {"start_utc": "2026-12-01T05:00:00"}, {"raw_caption": "not allowed"}, {"inn": 1},
    {"team": "Other C"}, {"match_b": "Example A"}, {"side": "under"},
])
def test_invalid_manifest_fails_closed(changes):
    with pytest.raises(ValueError, match="entry 2 failed validation"):
        normalize([ROW, {**ROW, "post": 12, **changes}])


def test_rejects_duplicate_post_or_duplicate_selection():
    for dup in (deepcopy(ROW), {**ROW, "post": 44, "match_a": "Example B", "match_b": "Example A"}):
        with pytest.raises(ValueError, match="entry 2 failed validation"):
            normalize([ROW, dup])


def test_normalizes_linked_trade_legs_without_public_source_text():
    row = {
        **ROW,
        "legs": [
            {"type": "loss_cut", "posted_at": "2026-12-01T05:20:00Z", "team": "Example B",
             "action": "back", "odds": 1.85, "units": 0.5, "evidence": ["caption", "receipt"]},
            {"type": "bookset", "posted_at": "2026-12-01T05:30:00Z", "team": "Example A",
             "action": "lay", "odds": 1.72, "units": 0.25, "evidence": ["receipt"]},
        ],
        "sheet_pnl_u": 0.0,
    }
    tips = normalize([row])
    assert [tip["id"] for tip in tips] == [
        "tg:match_adda_plays:11",
        "tg:match_adda_plays:11:leg-1",
        "tg:match_adda_plays:11:leg-2",
    ]
    assert tips[1]["parent_id"] == tips[2]["parent_id"] == tips[0]["id"]
    assert tips[1]["trade_leg"] == {"type": "loss_cut", "evidence": ["caption", "receipt"]}
    assert tips[2]["pick"]["action"] == "lay"
    assert all(tip["text"] == tip["url"] == "" for tip in tips)


def test_rejects_unpriced_or_unproven_trade_leg():
    leg = {"type": "exit", "posted_at": "2026-12-01T05:20:00Z", "team": "Example A",
           "action": "lay", "odds": 1.72, "units": 0.25, "evidence": ["screenshot"]}
    for change in ({"units": None}, {"team": "Other"}, {"evidence": []}, {"evidence": ["screenshot"]}):
        bad = {**ROW, "post": 12, "legs": [{**leg, **change}]}
        with pytest.raises(ValueError, match="entry 2 failed validation"):
            normalize([ROW, bad])


@pytest.mark.parametrize("entry,lay,liability,winning_net", [
    (2.84, 2.20, 1.20, 0.64),
    (3.10, 1.26, 0.26, 1.84),
    (2.50, 1.13, 0.13, 1.37),
])
def test_same_stake_loss_cut_is_outcome_dependent(entry, lay, liability, winning_net):
    row = {**ROW, "odds": entry, "units": 1, "legs": [{
        "type": "loss_cut", "posted_at": "2026-12-01T05:20:00Z", "team": "Example A",
        "action": "lay", "odds": lay, "units": liability,
        "evidence": ["caption", "sheet"], "stake_basis": "same_stake",
    }]}
    parent, leg = normalize([row])
    assert leg["pick"]["units"] == liability  # lay units record liability, not stake
    assert leg["trade_leg"]["stake_basis"] == "same_stake"
    assert tip_pnl_u("won", parent["pick"]["odds"], units=1) + tip_pnl_u(
        "lost", leg["pick"]["odds"], action="lay", units=liability,
    ) == pytest.approx(winning_net)
    assert tip_pnl_u("lost", entry, units=1) + tip_pnl_u(
        "won", lay, action="lay", units=liability,
    ) == pytest.approx(0)


@pytest.mark.parametrize("change", [
    {"units": 0.25}, {"action": "back"}, {"team": "Example B"},
    {"evidence": ["sheet"]}, {"evidence": ["caption", "scorecard"]},
    {"stake_basis": "balanced_cashout"},
])
def test_same_stake_guard_rejects_unsupported_or_mismatched_leg(change):
    leg = {"type": "bookset", "posted_at": "2026-12-01T05:20:00Z", "team": "Example A",
           "action": "lay", "odds": 1.26, "units": 0.26,
           "evidence": ["caption", "screenshot"], "stake_basis": "same_stake"}
    with pytest.raises(ValueError, match="entry 1 failed validation"):
        normalize([{**ROW, "odds": 3.1, "units": 1, "legs": [{**leg, **change}]}])


def test_accepts_team_sixes_and_session_overs():
    sixes = {**ROW, "post": 95, "market": "team_total_sixes", "team": "Example A", "line": 8.5, "odds": 1.9}
    session = {**ROW, "post": 46, "market": "overs_10", "team": "Example B", "line": 42.5, "inn": 0}
    tips = normalize([sixes, session])
    assert [tip["pick"]["market"] for tip in tips] == ["team_total_sixes", "overs_10"]
