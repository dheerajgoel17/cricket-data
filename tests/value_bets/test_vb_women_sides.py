"""A women's side is one team in the ratings, whether a match writes it "Alpha" (official) or "Alpha Women" (scraped)."""
import re
from pathlib import Path

import pandas as pd
import pytest

from cricket_site.sides import WOMEN_ONLY, match_gender, women_only
from value_bets.adapters.base import gender_hint
from value_bets.archive import group, team_key
from value_bets.history import History
from value_bets.names import norm_team


def played(day, gender, a, b, winner):
    return {"match_id": f"{day}-{gender}", "date": pd.Timestamp(day), "team_a": a, "team_b": b, "gender": gender, "fmt": "T20",
            "winner": winner, "result": "win", "venue": "Ground"}


def rated(*matches):
    h = History.__new__(History)
    h.matches = pd.DataFrame(list(matches))
    h._elo_pass()
    return h


def test_the_scraped_match_adds_to_the_official_sides_rating():
    h = rated(played("2026-12-01", "female", "Alpha", "Beta", "Alpha"),
              played("2026-12-08", "female", "Alpha Women", "Beta Women", "Alpha Women"),
              played("2026-12-09", "male", "Alpha", "Beta", "Beta"))
    # K = 24 * 1.6 = 38.4 for a side under 15 matches. First win from 1500 v 1500: +19.2. Second, expected 1 / (1 + 10 ** (-38.4 / 400)) = 0.55504: +17.09.
    for name in ("Alpha", "Alpha Women"):
        rating, n = h.rating(name, "female", "T20")
        assert rating == pytest.approx(1536.29, abs=0.01) and n == 2
    assert h.rating("Beta Women", "female", "T20")[0] == pytest.approx(1463.71, abs=0.01)
    assert h.rating("Alpha", "male", "T20") == (pytest.approx(1480.8), 1)  # the men's side of the same name is its own
    now = pd.Timestamp("2026-12-10")
    spelled = [h._features(h.R, h.N, h.venue, h.h2h, a, b, "female", "T20", "Ground", now) for a, b in (("Alpha", "Beta"), ("Alpha Women", "Beta Women"))]
    assert spelled[0] == spelled[1]
    assert spelled[0]["h2h"] > 0 and len(h.h2h[("female", "T20", "Alpha", "Beta")]) == 2 and h.venue[("Alpha", "female", "ground")] == 2


def test_a_mens_side_keeps_its_name_as_written():
    h = rated(played("2026-12-01", "male", "Alpha Women", "Beta", "Alpha Women"))  # a men's record is never renamed
    assert h.rating("Alpha Women", "male", "T20")[1] == 1 and h.rating("Alpha", "male", "T20")[1] == 0


@pytest.mark.parametrize("a, b", [("Auckland Hearts", "Canterbury Magicians"), ("Wellington Blaze", "Otago Sparks"), ("Central Hinds", "Northern Districts"),
                                  ("ACT Meteors", "New South Wales Breakers"), ("Queensland Fire", "Tasmania"), ("Scorpions (SA)", "Giants"), ("The Blaze", "Surrey")])
def test_a_womens_nickname_says_the_match_is_womens(a, b):
    # none of these books wrote "Women", and a provider's default "male" does not override the name
    assert match_gender(a, b) == match_gender(b, a) == match_gender(a, b, hint="male") == "female"
    assert women_only(f"{a} vs {b}") and gender_hint(a, b) == "female"


@pytest.mark.parametrize("a, b", [("Northern Brave", "Central Stags"), ("Tasmanian Tigers", "Victoria"), ("Brampton Blazers", "Surrey Jaguars"),
                                  ("Welsh Fire", "Oval Invincibles"), ("South Australia Redbacks", "Queensland Bulls"), ("Central Districts", "Otago Volts")])
def test_a_name_a_mens_side_uses_says_nothing(a, b):
    assert match_gender(a, b) == "male" and not women_only(f"{a} vs {b}") and gender_hint(a, b) is None


def test_a_nickname_and_the_schedules_name_are_one_side():
    for book, schedule in (("NSW Breakers", "NSW Women"), ("New South Wales Breakers", "NSW Women"), ("South Australian Scorpions", "SA Scorpions Women"),
                           ("Scorpions (SA)", "SA Scorpions Women"), ("Queensland Fire", "Queensland Fire Women"), ("ACT Meteors", "ACT Meteors Women")):
        assert team_key(book) == team_key(schedule), book
    assert norm_team("Otago Sparks")[1] == "female" and norm_team("Otago Volts")[1] is None


def test_an_unmarked_nickname_is_filed_with_the_womens_match():
    def book(match, gender=None):
        return {"match": match, "start_utc": "2026-12-12T22:00:00Z", "pid": "p1", "stat": "runs", "line": 20.5, "gender": gender,
                "books": [{"source": "s", "kind": "ou", "over": 1.9, "under": 1.9}]}

    groups = group({"lines": [book("Auckland Hearts vs Wellington Blaze"), book("Auckland Women vs Wellington Women", "female"), book("Auckland Aces vs Wellington Firebirds")]})
    assert sorted((g["gender"], len(g["lines"])) for g in groups) == [("female", 2), ("male", 1)]


def test_the_web_keeps_the_same_nicknames():
    src = (Path(__file__).resolve().parents[2] / "site/packages/engine/util.js").read_text()
    assert set(re.findall(r'"(\w+)"', re.search(r"WOMEN_ONLY = new Set\(\[(.*?)\]\)", src).group(1))) == WOMEN_ONLY
