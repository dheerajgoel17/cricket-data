"""Two feeds' names for one competition read alike everywhere a competition is keyed."""
import re
from pathlib import Path

from cricket_site.crex_assets import league_key
from cricket_site.parse import SAME_COMPETITION, one_event

ENGINE = Path(__file__).parents[2] / "site" / "packages" / "engine" / "tournament.js"


def test_the_two_lists_are_the_same():
    js = ENGINE.read_text(encoding="utf-8")
    pairs = re.search(r"const SAME_COMPETITION = \[(.*?)\n\];", js, re.S).group(1)
    assert dict(re.findall(r'\["([^"]+)", "([^"]+)"\]', pairs)) == SAME_COMPETITION


def test_either_name_is_one_competition_in_any_season():
    for other, name in SAME_COMPETITION.items():
        assert one_event(other) == name
        assert league_key(f"{other} 2026-27") == league_key(name)


def test_the_groups_of_a_qualifier_stay_apart():
    a, b = (f"Men's T20 World Cup Asia Sub-Regional Qualifier {g}" for g in "AB")
    assert one_event(a) != one_event(b) and league_key(a) != league_key(b)
    assert one_event("Uzbekistan tour of Thailand") == "Uzbekistan tour of Thailand"  # a tour's name is reused season to season: not aliased
