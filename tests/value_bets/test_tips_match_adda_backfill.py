from copy import deepcopy

import pytest

from value_bets.tips_match_adda_backfill import normalize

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


def test_accepts_team_sixes_and_session_overs_with_sheet_odds():
    sixes = dict(post=95, posted_at="2026-12-02T08:00:00Z", start_utc="2026-12-02T04:00:00Z",
                 match_a="England", match_b="Australia", market="team_total_sixes", team="Australia",
                 side="over", line=8.5, odds=1.9, units=1, inn=1)
    session = dict(post=46, posted_at="2026-11-20T14:00:00Z", start_utc="2026-11-20T12:00:00Z",
                   match_a="India A", match_b="Nepal", market="overs_10", team="Nepal",
                   side="under", line=42.5, odds=2.0, units=1, inn=0)
    tips = normalize([sixes, session])
    assert [t["pick"]["market"] for t in tips] == ["team_total_sixes", "overs_10"]
    assert tips[0]["pick"]["odds"] == 1.9
    assert tips[1]["pick"]["line"] == 42.5
