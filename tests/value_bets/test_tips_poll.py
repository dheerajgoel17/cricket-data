

def test_receipt_reply_is_not_a_new_entry():
    from value_bets.tips_poll import drop_receipts

    play = {"id": "tg:-1:334", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "WP"}}
    receipt = {"id": "tg:-1:335", "pick": {"market": "team_total_fours", "side": "over", "line": 11.5, "team": "wp"}}
    again = {"id": "tg:-1:336", "pick": {"market": "team_total_fours", "side": "over", "line": 12.5, "team": "WP"}}
    assert drop_receipts([receipt], [play]) == []
    assert drop_receipts([again], [play]) == [again]  # a different line is a repeat entry and keeps its own stake and price
    assert drop_receipts([receipt], []) == [receipt]
