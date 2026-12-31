"""A women's side is one team in the ratings, whether a match writes it "Alpha" (official) or "Alpha Women" (scraped)."""
import pandas as pd
import pytest

from value_bets.history import History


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
