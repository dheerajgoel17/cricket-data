"""1 Jan 2027: two picks stayed open on a team's short name, and a thank-you post was graded as a new tip."""

from value_bets import tips_parse
from value_bets.tips_settle import _team_match


def test_singular_nickname_and_backing_lead_find_the_side():
    assert _team_match("Sixer", ("Melbourne Renegades", "Sydney Sixers"), False) == "Sydney Sixers"
    assert _team_match("Sixer", ("Sydney Thunder", "Perth Scorchers"), False) is None
    pick = tips_parse.parse_tip_text("Backing Sydney Sixers To Score Over 171.5 @ Evens")
    assert pick["team"] == "Sydney Sixers" and pick["line"] == 171.5


def test_thanking_the_followers_is_not_a_new_tip():
    text = "Hobart 2 Overs 9 Runs Against Marnus 🏏\n\nGood On Ya Lads 👍🏻\n\n#BBL16"
    assert tips_parse.classify_tip_intent(text, tips_parse.parse_tip_text(text)) == "result_update"
