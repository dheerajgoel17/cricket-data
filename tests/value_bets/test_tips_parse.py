from value_bets.tips_parse import parse_tip_text, tip_id_telegram, tip_id_twitter


def test_prop_over():
    p = parse_tip_text("Virat Kohli Over 24.5 runs @ 1.85")
    assert p["kind"] == "prop"
    assert p["side"] == "over"
    assert p["line"] == 24.5
    assert p["stat"] == "runs"
    assert p["odds"] == 1.85


def test_fancy_under():
    p = parse_tip_text("India under 165.5")
    assert p["kind"] == "fancy"
    assert p["side"] == "under"
    assert p["team"] == "India"


def test_unparseable():
    assert parse_tip_text("glhf") is None


def test_ids():
    assert tip_id_telegram("c", 1) == "tg:c:1"
    assert tip_id_twitter(9) == "x:9"
