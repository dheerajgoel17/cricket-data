from value_bets import tips_poll, tips_verify


def test_an_explicit_stake_range_is_held_instead_of_choosing_one():
    text = "If u bet 0.8 unit on Ben stokes\n\nSo invest shai hope on 0.4 or 0.3 unit"
    assert tips_verify.ambiguous_stake(text) == "ambiguous stake: 0.4 or 0.3 units"
    assert tips_verify.validate_play({"kind": "prop", "player_name": "Shai Hope"}, text) == "ambiguous stake: 0.4 or 0.3 units"
    assert tips_verify.ambiguous_stake("2U on Ben Stokes") == ""


def test_a_team_name_is_never_accepted_as_a_player_prop_subject():
    fixtures = [{"a": "Australia", "b": "New Zealand"}]
    wrong = {"kind": "prop", "player_name": "Australia", "stat": "runs", "market": "player_stat"}
    right = {**wrong, "player_name": "Travis Head"}
    assert "fixture team, not a player" in tips_verify.validate_play(wrong, "Australia over 48.5 in 15 overs", fixtures)
    assert tips_verify.validate_play(right, "Travis Head over 48.5 in 15 overs", fixtures) == ""


def test_ocr_cashout_text_does_not_turn_a_clean_caption_bet_into_a_lay_or_exit(monkeypatch):
    monkeypatch.delenv("TIPS_AI_READ", raising=False)
    caption = "BANGLADESH Over 233.5 @ Evens"
    ocr = "CASHOUT LAY Bangladesh 1.55"
    text = caption + "\n\n" + ocr
    assert tips_poll._is_update(text)  # OCR alone would have marked the post an exit
    rows = tips_poll._announced_rows({"tipster_key": "tester"}, ext_id="tg:c:1", text=text, caption=caption,
                                     source="telegram", posted_at="2026-12-20T10:00:00Z")
    assert len(rows) == 1
    assert rows[0]["pick"]["intent"] == "tip" and rows[0]["action"] == "back"
    assert rows[0]["pick"]["market"] == "team_total_runs" and rows[0]["pick"]["team"] == "BANGLADESH"
