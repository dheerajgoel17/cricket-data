import pytest

from cricket_site.sides import scoped_sides, verified_event_context
from value_bets.pipeline import detect_fmt, verified_player_team


@pytest.mark.parametrize("pid", ["25f7b7d6", "3f1066d0"])
def test_sharjah_roster_needs_resolved_id_and_exact_fixture(pid):
    sides = ["MI Emirates", "Sharjah Warriorz"]
    assert verified_player_team(pid, sides, "2026-12-11", "male") == "Sharjah Warriorz"
    assert verified_player_team(pid, sides, "2026-12-06", "male") is None
    assert verified_player_team(pid, sides, "2026-12-11", "female") is None
    assert verified_player_team(pid, ["Gulf Giants", sides[1]], "2026-12-11", "male") is None
    assert verified_player_team(None, sides, "2026-12-11", "male") is None


@pytest.mark.parametrize(("home", "away", "canon"), [
    ("Northern Brave", "Wellington Blaze", "Northern Districts Women"),
    ("Northern Districts (Wom)", "Wellington Blaze (Wom)", "Northern Districts Women"),
    ("Central Hinds", "Canterbury Magicians", "Central Hinds Women"),
    ("Otago Sparks", "Auckland Hearts", "Otago Sparks Women"),
])
def test_nzc_round_five_exact_time_sides_and_competition(home, away, canon):
    start = "2026-12-11T21:30Z"
    a, b, comp = verified_event_context(home, away, None, start)
    assert scoped_sides(a, b, comp, "female")[0] == canon
    assert verified_event_context(home, away, None, "2026-12-12T21:30Z") is None
    assert verified_event_context(home, away, "Men's Ford Trophy", start) is None
    assert verified_event_context("Northern Districts", "Wellington Firebirds", None, start) is None
    assert detect_fmt([], False, "List A", None)[0] == "ODI"
