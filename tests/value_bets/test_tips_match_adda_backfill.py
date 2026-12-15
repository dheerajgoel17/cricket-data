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
