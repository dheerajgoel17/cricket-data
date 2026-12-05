from value_bets import config
from value_bets.names import PlayerResolver


def test_checked_player_scope_keeps_same_day_mens_and_womens_pairs_separate(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MAPPINGS", tmp_path)
    (tmp_path / "players_scoped.csv").write_text(
        "raw_name,player_id,team,date,opponent,note,market_scope,verified_name,gender\n"
        "J Shared,female-id,County A,2026-11-21,County B,date checked,fixture,Jane Shared,female\n"
        "J Shared,male-id,County A,2026-11-21,County B,date checked,fixture,James Shared,male\n",
        encoding="utf-8",
    )
    resolver = PlayerResolver({})
    teams = ["County A", "County B"]
    kw = dict(match_date="2026-11-21", fixture_teams=teams)
    assert resolver.resolve("J Shared", teams, **kw, gender="female")["player_id"] == "female-id"
    assert resolver.resolve("J Shared", teams, **kw, gender="male")["player_id"] == "male-id"
    assert resolver.resolve("J Shared", teams, **kw) is None
    assert resolver.resolve("J Shared", teams, "2026-11-22", teams, gender="female") is None
    assert resolver.resolve("J Shared", teams, "2026-11-21", ["County A", "County C"], gender="female") is None
    assert resolver.resolve("J Shared", ["County B"], **kw, scope_team="County B", gender="female") is None


def test_fixture_scope_never_bypasses_gender_with_an_explicit_team(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "MAPPINGS", tmp_path)
    (tmp_path / "players_scoped.csv").write_text(
        "raw_name,player_id,team,date,opponent,note,market_scope,verified_name,gender\n"
        "J Shared,female-id,County A,2026-11-21,County B,date checked,team,Jane Shared,female\n",
        encoding="utf-8",
    )
    resolver = PlayerResolver({})
    teams = ["County A", "County B"]
    kw = dict(match_date="2026-11-21", fixture_teams=teams)
    assert resolver.resolve("J Shared", ["County A"], **kw, scope_team="County A", gender="male") is None
    assert resolver.resolve("J Shared", ["County A"], **kw, scope_team="County A") is None
    assert resolver.resolve("J Shared", teams, **kw, gender="female") is None
    assert resolver.resolve("J Shared", ["County A"], **kw, scope_team="County A",
                            gender="female")["player_id"] == "female-id"


def test_hobart_teammates_with_same_surname_keep_separate_ids():
    resolver = PlayerResolver({})
    teams = ["Hobart Hurricanes Women", "Perth Scorchers Women"]
    kw = dict(match_date="2026-11-27", fixture_teams=teams)
    assert resolver.resolve("Lauren Smith", teams, **kw, gender="female")["player_id"] == "9c515112"
    assert resolver.resolve("Linsey Smith", teams, **kw, gender="female")["player_id"] == "340202b0"
    assert resolver.resolve("L Smith", teams, **kw, gender="female") is None
    assert resolver.resolve("Linsey Smith", teams, **kw, gender="male") is None



def test_checked_womens_scope_uses_runtime_team_labels_without_inference():
    resolver = PlayerResolver({})
    teams = ["Hobart Hurricanes", "Sydney Thunder (Wom)"]
    result = resolver.resolve("Linsey Smith", teams, "2026-11-21", teams, gender="female")
    assert (result["player_id"], result["team"]) == ("340202b0", "Hobart Hurricanes")
    teams = ["Hobart Hurricanes Women", "Sydney Thunder Women"]
    result = resolver.resolve("Linsey Smith", ["Hobart Hurricanes"], "2026-11-21", teams,
                              scope_team="Hobart Hurricanes", gender="female")
    assert (result["player_id"], result["team"]) == ("340202b0", "Hobart Hurricanes Women")
    assert resolver.resolve("Linsey Smith", teams, "2026-11-21", teams, gender="male") is None
    assert resolver.resolve("Linsey Smith", teams, "2026-11-21", teams) is None
    assert resolver.resolve("Linsey Smith", teams, "2026-11-22", teams, gender="female") is None
