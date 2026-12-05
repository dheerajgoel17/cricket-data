"""Match and gender scope for the audited NZ domestic source aliases."""
import pytest

from cricket_site.sides import hallyburton_history_sides, match_gender, scoped_sides, verified_event_context
from value_bets.archive import group
from value_bets.names import TeamResolver
from value_bets.pipeline import resolve_events


@pytest.mark.parametrize(("start", "other", "canonical", "series"), [
    ("2026-10-31T21:00:00Z", "Otago", "Otago", "The Ford Trophy 2026/27"),
    ("2026-10-31T21:30:00Z", "Otago Volts", "Otago", "The Ford Trophy 2026/27"),
    ("2026-11-03T21:30:00Z", "Auckland", "Auckland", "The Ford Trophy 2026/27"),
    ("2026-11-07T21:00:00Z", "Canterbury Kings", "Canterbury", "The Ford Trophy 2026/27"),
    ("2026-11-11T21:30:00Z", "Wellington Firebirds", "Wellington", "The Ford Trophy 2026/27"),
    ("2026-11-18T21:30:00Z", "Wellington", "Wellington Firebirds", "Plunket Shield 2026/27"),
    ("2026-11-26T21:30Z", "Northern Districts", "Northern Districts", "Plunket Shield 2026/27"),
])
def test_central_needs_checked_exact_opponent_and_start(start, other, canonical, series):
    assert verified_event_context("Central", other, " /  / ", start) == ("Central Stags", canonical, series)
    assert verified_event_context(other, "Central", None, start) == (canonical, "Central Stags", series)
    assert verified_event_context("Central", other, None, start.replace("T21:", "T20:")) is None
    assert verified_event_context("Central", other, "Super Smash", start) is None
    assert verified_event_context("Central", other, "The Ford Trophy U19", start) is None
    assert verified_event_context("Central", "North Zone", None, start) is None


@pytest.mark.parametrize("start", ["2026-11-27T21:00:00Z", "2026-11-27T21:30:00Z", "2026-11-28T21:30:00Z"])
def test_two_dated_hallyburton_hinds_matches_use_womens_regional_history(start):
    a, b, competition = verified_event_context("Central Hinds", "Otago Sparks", " / / ", start)
    assert match_gender(a, b, competition, "male") == "female"
    assert hallyburton_history_sides(a, b, competition, "female") == ("Central Districts", "Otago")
    assert hallyburton_history_sides(a, b, "Super Smash", "female") == (a, b)
    assert verified_event_context("Central Hinds", "Otago Sparks", "Men's Ford Trophy", start) is None
    assert verified_event_context("Central Hinds", "Otago Sparks", "Hallyburton Johnstone Shield U19", start) is None
    assert scoped_sides("Central", "Otago", competition, "female", start) == ("Central", "Otago")


def test_hallyburton_names_do_not_merge_two_consecutive_matches():
    aliases = ["Central Hinds vs Otago Sparks", "Central Hinds (Wom) vs Otago Sparks (Wom)"]
    events = [{"match": match, "start_utc": start, "competition": None} for match, start in [
        (aliases[0], "2026-11-27T21:00:00Z"), (aliases[1], "2026-11-27T21:30:00Z"),
        (aliases[0], "2026-11-28T21:30:00Z"),
    ]]
    rows = group({"events": events})
    assert len(rows) == 2 and [len(row["events"]) for row in rows] == [2, 1]
    assert all(row["gender"] == "female" and row["competition"] == "Hallyburton Johnstone Shield 2026/27" for row in rows)
    assert events[0]["match"] == aliases[0] and events[0]["competition"] is None


def test_pipeline_gets_hallyburton_womens_history_with_raw_row_intact():
    teams = TeamResolver({"female": {"Central Districts": 41, "Otago": 47, "Northern Districts": 43},
                          "male": {"Central Districts": 40, "Central Stags": 39, "Otago": 43}})
    row = {"team_a": "Central Hinds", "team_b": "Northern Districts", "source": "t", "event_id": 1,
           "gender_hint": "male", "competition": " / / ", "start_utc": "2026-11-13T21:30:00Z"}
    resolve_events([row], None, teams)
    assert (row["canon_a"], row["canon_b"], row["gender"]) == ("Central Districts", "Northern Districts", "female")
    assert (row["team_a"], row["team_b"], row["competition"]) == ("Central Hinds", "Northern Districts", " / / ")


def test_november_28_zones_corrected_only_at_checked_start():
    for start in ["2026-11-28T03:00:00Z", "2026-11-28T03:30:00Z"]:
        assert verified_event_context("North Zone", "North East Zone", None, start) == (
            "North Zone Women", "North East Zone Women", "Senior Women's Inter Zonal T20 Trophy")
    assert verified_event_context("North Zone", "North East Zone", None, "2026-11-28T02:30:00Z") is None


@pytest.mark.parametrize(("a", "b", "start", "history"), [
    ("Auckland Hearts", "Wellington Blaze", "2026-11-13T21:30:00Z", ("Auckland", "Wellington")),
    ("Auckland Hearts", "Wellington Blaze", "2026-11-14T21:00:00Z", ("Auckland", "Wellington")),
    ("Canterbury Magicians", "Otago Sparks", "2026-11-13T21:30:00Z", ("Canterbury", "Otago")),
    ("Canterbury Magicians", "Otago Sparks", "2026-11-14T21:00:00Z", ("Canterbury", "Otago")),
    ("Northern Districts", "Auckland Hearts", "2026-11-27T21:00:00Z", ("Northern Districts", "Auckland")),
    ("Northern Brave", "Auckland Hearts", "2026-11-27T21:30:00Z", ("Northern Districts", "Auckland")),
    ("Northern Brave", "Auckland Hearts", "2026-11-28T21:30:00Z", ("Northern Districts", "Auckland")),
    ("Wellington Blaze", "Canterbury Magicians", "2026-11-27T21:00:00Z", ("Wellington", "Canterbury")),
    ("Wellington Blaze", "Canterbury Magicians", "2026-11-27T21:30:00Z", ("Wellington", "Canterbury")),
    ("Wellington Blaze", "Canterbury Magicians", "2026-11-28T21:30:00Z", ("Wellington", "Canterbury")),
])
def test_checked_nz_womens_pairs_use_separate_womens_history(a, b, start, history):
    left, right, series = verified_event_context(a, b, " / / ", start, "male")
    assert (left, right, series) == (f"{a} Women", f"{b} Women", "Hallyburton Johnstone Shield 2026/27")
    assert hallyburton_history_sides(left, right, series, "female") == history
    assert hallyburton_history_sides(left, right, series, "male") == (left, right)
    assert verified_event_context(a, b, None, start.replace("T21:", "T20:")) is None
    assert verified_event_context(a, b, "Men's Ford Trophy", start) is None
    assert verified_event_context(a, b, "Hallyburton Johnstone Shield U19", start) is None
