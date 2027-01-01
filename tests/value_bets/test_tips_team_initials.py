"""Two-letter codes match a side under any of its names."""
from value_bets.tips_settle import _team_match


def test_initials_of_a_sides_other_name_find_it():
    brave = ("Northern Brave", "Central Stags")
    assert _team_match("ND", brave, False, prefix=True) == "Northern Brave"
    assert _team_match("CD", brave, False, prefix=True) == "Central Stags"
    districts = ("Central Districts", "Northern Districts")
    assert _team_match("CS", districts, False, prefix=True) == "Central Districts"
    assert _team_match("NB", districts, False, prefix=True) == "Northern Districts"


def test_initials_of_neither_side_find_nothing():
    assert _team_match("ND", ("Wellington", "Otago"), False, prefix=True) is None
