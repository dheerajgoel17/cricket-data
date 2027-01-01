"""One ground, many spellings: the Python copy of the website's ground rules (``sameVenue``), and the pricing models that use it."""
import re
from pathlib import Path
from types import SimpleNamespace

from cricket_site import registers as R

ENGINE = Path(__file__).parents[2] / "site" / "packages" / "engine" / "markets.js"


def test_the_two_lists_are_the_websites():
    js = ENGINE.read_text(encoding="utf-8")
    shared = re.search(r"const SHARED_NAMES = new Set\(\[(.*?)\]\)", js, re.S).group(1)
    aliases = re.search(r"const VENUE_ALIASES = new Map\(\[(.*?)\n\]\);", js, re.S).group(1)
    assert set(re.findall(r'"([^"]+)"', shared)) == R.SHARED_GROUNDS
    assert dict(re.findall(r'\["([^"]+)", "([^"]+)"\]', aliases)) == R.GROUND_ALIASES
    towns = re.search(r"const TOWN_ALIASES = \[(.*?)\n\];", js, re.S).group(1)
    assert {(a, b): c for a, b, c in re.findall(r'\["([^"]+)", "([^"]+)", "([^"]+)"\]', towns)} == R.TOWN_ALIASES


def test_a_shared_name_keeps_its_town_and_a_renamed_ground_is_one():
    assert R.ground_key("County Ground, Bristol") == "county ground|bristol"
    assert R.ground_key("The County Ground, Derby") == "county ground|derby"
    assert R.ground_key("National Stadium, Karachi") != R.ground_key("National Stadium, Hamilton")
    assert R.ground_key("Feroz Shah Kotla") == R.ground_key("Arun Jaitley Stadium, Delhi") == "arun jaitley stadium"
    assert R.ground_key("Kennington Oval, London") == R.ground_key("The Oval") == "the oval"
    assert R.ground_key("Gaddafi Cricket Association Stadium") == "gaddafi cricket stadium"
    assert R.ground_key("") is None and R.ground_key(None) is None


def test_a_fixtures_spelling_finds_the_history_ground():
    keys = {"gymkhana club ground|nairobi", "gymkhana club ground|dar es salaam", "county ground|bristol", "the oval"}
    assert R.match_ground("Gymkhana Club Ground, Nairobi Kenya", keys) == "gymkhana club ground|nairobi"
    assert R.match_ground("Kennington Oval", keys) == "the oval"
    assert R.match_ground("County Ground", keys) is None  # no town to tell by
    assert R.match_ground("County Ground, Hove", keys) is None  # a town the history lacks is not another town's ground


def test_the_prop_model_never_guesses_between_grounds_that_share_a_name():
    from value_bets.props_live import PropEngine

    fake = SimpleNamespace(venues={("T20", "male"): {"county ground|bristol", "county ground|hove", "melbourne cricket ground"}})

    def key(raw):
        return PropEngine.venue_key(fake, raw, "T20", "male")

    assert key("County Ground, Hove") == "county ground|hove"
    assert key("County Ground") is None and key("County Ground, Derby") is None
    assert key("The Melbourne Cricket Ground, Melbourne") == "melbourne cricket ground"  # a near spelling of an unshared name still matches


def test_the_history_counts_one_ground_once():
    from value_bets.history import History

    venue = {("A", "male", "county ground|bristol"): 5, ("B", "male", "county ground|northampton"): 5}
    H = SimpleNamespace(rating=lambda *a, **k: (1500.0, 9))

    def home(ground):
        return History._features(H, {}, {}, venue, {}, "A", "B", "male", "T20", ground, None)["home"]

    assert (home("County Ground, Bristol"), home("County Ground, Northampton"), home("County Ground")) == (1.0, -1.0, 0.0)


def test_a_renamed_or_twice_spelled_ground_is_one():
    one = R.ground_key
    assert one("Westpac Stadium, Wellington") == one("Sky Stadium, Wellington") == one("Hnry Stadium, Wellington")
    assert one("ENGIE Stadium, Sydney") == one("Sydney Showground Stadium") == one("Sydney Showground Stadium Sydney")
    assert one("Karwan Cricket Ground, Ajman") == one("Karwan Sports Club Cricket Ground, Ajman")
    assert one("National Bank Cricket Arena, Karachi") == one("National Stadium, Karachi") != one("National Stadium, Hamilton")
    assert one("Saurashtra Cricket Association Stadium, Rajkot") == one("Niranjan Shah Cricket Stadium, Rajkot, Gujarat")
    assert one("VCA Stadium, Civil Lines, Nagpur") == one("Vidarbha Cricket Association Ground, Nagpur")
    assert one("Sardar Patel Stadium, Motera, Ahmedabad") == one("Narendra Modi Stadium, Ahmedabad")


def test_a_ground_that_only_looks_the_same_is_never_joined():
    one = R.ground_key
    # two feeds named different grounds for the same match: one of them is wrong, so neither name is an alias
    assert one("Punjab Cricket Association IS Bindra Stadium, Mohali") != one("Maharaja Yadavindra Singh International Cricket Stadium, New Chandigarh")
    assert one("Bayuemas Oval, Kuala Lumpur") != one("Selangor Turf Club, Kuala Lumpur")
    assert one("Namibia Cricket Ground, Windhoek") != one("High Performance Oval, Windhoek")
    # a name without the town that tells it apart
    assert one("VCA Stadium, Jamtha, Nagpur") != one("VCA Stadium, Civil Lines, Nagpur")
    assert one("Sardar Patel Stadium, Valsad") != one("Narendra Modi Stadium")
    # numbered grounds are separate grounds
    assert one("Botswana Cricket Association Oval 1, Gaborone") != one("Botswana Cricket Association Oval 2, Gaborone")
