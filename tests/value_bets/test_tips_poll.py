

def test_receipt_reply_is_not_a_new_entry():
    from value_bets.tips_poll import drop_receipts

    play = {"id": "tg:-1:334", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "WP"}}
    receipt = {"id": "tg:-1:335", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "wp"}}
    again = {"id": "tg:-1:336", "pick": {"market": "team_total_fours", "side": "over", "line": 12.5, "team": "WP"}}
    assert drop_receipts([receipt], [play]) == []
    assert drop_receipts([again], [play]) == [again]  # a different line is a repeat entry and keeps its own stake and price
    assert drop_receipts([receipt], []) == [receipt]


def test_stake_sized_lays_are_stored_as_liability():
    from value_bets.tips_poll import _payload

    pick = {"intent": "tip", "kind": "fancy", "market": "match_winner", "side": "under", "line": 0.5, "action": "lay", "units": 2.0, "odds": 1.5, "liability_u": 2.0, "team": "India U19"}
    stake = {"tipster_key": "x_iamenaam", "name": "Enaam", "lay_units": "stake"}
    other = {"tipster_key": "the_boss", "name": "Boss"}
    assert _payload(stake, source="telegram", ext_id="x:1", text="INDIA U19 LAID AT 1.5 TWO STAKES", posted_at="2026-11-08T10:56:00Z", announced_pick=pick)["units"] == 1.0
    assert _payload(other, source="telegram", ext_id="x:2", text="Laying India U19 1.5 with 2 points", posted_at="2026-11-08T10:56:00Z", announced_pick=pick)["units"] == 2.0


def test_a_first_read_of_the_x_feed_ignores_posts_older_than_two_months(monkeypatch):
    from datetime import datetime, timedelta, timezone

    from value_bets import tips_poll, tips_x

    now = datetime.now(timezone.utc)
    posts = [{"id": "1", "text": "Hobart To Score Over 150.5 @ Evens", "posted_at": (now - timedelta(days=3)).isoformat()},
             {"id": "2", "text": "Old Team Over 150.5 @ Evens", "posted_at": (now - timedelta(days=400)).isoformat()}]
    monkeypatch.setattr(tips_x, "fetch_handle_timeline", lambda handle, **kw: list(posts))
    tips, _ = tips_poll.collect([{"tipster_key": "x_t", "name": "T", "x_handle": "t"}], {"tg": {}, "x": {}}, avatars=False)
    assert [t["id"] for t in tips] == ["x:1"]
