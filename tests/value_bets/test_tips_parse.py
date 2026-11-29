from value_bets.tips_parse import (
    classify_tip_intent,
    parse_odds_words,
    parse_tip_text,
    tip_id_telegram,
    tip_id_twitter,
)
from value_bets.tips_settle import tip_pnl_u


def test_prop_and_ids():
    p = parse_tip_text("Virat Kohli Over 24.5 runs @ 1.85")
    assert p["kind"] == "prop"
    assert p["units"] == 1
    assert p["action"] == "back"
    assert p["intent"] == "tip"
    assert tip_id_telegram("c", 1) == "tg:c:1"
    assert tip_id_twitter(9) == "x:9"
    assert parse_tip_text("Kohli u 30.5")["odds"] == 1.85


def test_lay_units_liability():
    p = parse_tip_text("Lay 5 units Kohli Over 24.5 runs at one point fifty")
    assert p["action"] == "lay"
    assert p["units"] == 5
    assert p["liability_u"] == 5
    assert p["odds"] == 1.5
    assert parse_odds_words("one point fifty") == 1.5


def test_commentary_not_tip():
    p = parse_tip_text("Won personally today lads")
    assert p["intent"] == "commentary"
    assert classify_tip_intent("Won personally", None) == "commentary"
    assert parse_tip_text("good luck") is None


def test_tip_pnl_back_lay():
    assert tip_pnl_u("won", 1.9) == 0.9
    assert tip_pnl_u("lost", 1.9) == -1.0
    assert tip_pnl_u("won", 1.5, action="lay", units=5) == 10.0
    assert tip_pnl_u("lost", 1.5, action="lay", units=5) == -5.0
