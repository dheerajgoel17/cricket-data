import pandas as pd

from value_bets.history import _gender_rosters


def test_womens_alias_roster_joins_spelling_not_gender_age_or_duplicate_match():
    rows = [
        ("Adelaide Strikers", "T McGrath", "f1", "f-match"),
        ("Adelaide Strikers Women", "Tahlia McGrath", "f1", "f-match"),
        ("Adelaide Strikers Women", "M Schutt", "f2", "other-match"),
        ("Adelaide Strikers U19 Women", "Other Player", "y1", "u-match"),
        (None, "Unnamed Side", "u1", "unknown-match"),
    ]
    team_data = pd.DataFrame(rows, columns=["team", "player", "player_id", "match_id"])
    team_data["date"] = pd.Timestamp("2026-11-26")
    female = _gender_rosters(team_data, "female")
    assert sorted({(p, n) for _, p, _, n in female["Adelaide Strikers Women"]}) == [("f1", 1), ("f2", 1)]
    assert female["Adelaide Strikers"] == female["Adelaide Strikers Women"]
    assert {p for _, p, _, _ in female["Adelaide Strikers U19 Women"]} == {"y1"}
    assert None not in female
    male_data = team_data.iloc[:1].assign(player_id="m1")
    male = _gender_rosters(male_data, "male")
    assert "Adelaide Strikers Women" not in male
    assert {p for _, p, _, _ in male["Adelaide Strikers"]} == {"m1"}


def test_roster_expansion_requires_an_exact_name_and_preserves_existing_resolution():
    from value_bets.names import PlayerResolver
    from value_bets.pipeline import resolve_priced_player

    hobart = "Hobart Hurricanes Women"
    other = "Sydney Thunder Women"
    keys = [hobart, other]
    legacy = PlayerResolver({})
    expanded = PlayerResolver({hobart: [("Lauren Smith", "lauren", "2026-11-29", 1),
                                        ("LG Smith", "lauren", "2026-11-29", 1)]})

    def match(raw, resolver=legacy, gender="female"):
        return resolve_priced_player(
            resolver, expanded, raw, keys, match_date="2026-12-29", fixture_teams=keys,
            scope_team=None, gender=gender,
        )

    assert match("Lauren Smith")["player_id"] == "lauren"
    assert match("Linsey Smith") is None
    assert match("L Smith") is None
    assert match("Lg Smith")["player_id"] == "lauren"
    assert match("Lauren Smith", gender="male") is None
    baseline = PlayerResolver({hobart: [("Lauren Smith", "existing", "2026-11-29", 1)]})
    assert match("Lauren Smith", baseline)["player_id"] == "existing"
