from value_bets import tips_glossary


def _tip(**kw):
    return {"tipster_key": "rocking", "match_a": "Mi", "match_b": "Dubai Capitals", "team": "Mi", **kw}


def _patch(**kw):
    return {"status": "won", "match_a": "MI Emirates", "match_b": "Dubai Capitals", "team": "MI Emirates", **kw}


def test_a_graded_bet_teaches_the_tipster_s_short_name_for_a_team():
    g = {"aliases": {}}
    assert tips_glossary.learn(g, [(_tip(), _patch())]) == 1
    assert tips_glossary.alias(g, "rocking", "MI") == "MI Emirates"
    assert tips_glossary.alias(g, "other", "MI") is None  # names are kept per tipster


def test_an_open_bet_teaches_nothing_and_a_name_seen_again_is_counted():
    g = {"aliases": {}}
    assert tips_glossary.learn(g, [(_tip(), _patch(status="open"))]) == 0
    tips_glossary.learn(g, [(_tip(), _patch()), (_tip(), _patch())])
    assert g["aliases"]["rocking"]["mi"]["seen"] == 2


def test_a_short_name_used_for_two_teams_is_never_used():
    g = {"aliases": {}}
    tips_glossary.learn(g, [(_tip(), _patch())])
    tips_glossary.learn(g, [(_tip(match_b="Gulf Giants", team="Mi"), _patch(match_a="Mumbai Indians", match_b="Gulf Giants", team="Mumbai Indians"))])
    assert tips_glossary.alias(g, "rocking", "Mi") is None


def test_a_longer_written_name_is_not_learned_as_a_short_one():
    g = {"aliases": {}}
    assert tips_glossary.learn(g, [(_tip(match_a="Mumbai Indians Emirates", team=""), _patch())]) == 0


def test_the_file_round_trips_with_the_seed_under_it(tmp_path):
    seed = tmp_path / "seed.json"
    seed.write_text('{"aliases": {"rocking": {"ADKR": {"name": "Abu Dhabi Knight Riders", "seen": 0}}}}')
    g = tips_glossary.load(tmp_path / "missing.json", seed)
    tips_glossary.learn(g, [(_tip(), _patch())])
    tips_glossary.save(g, tmp_path / "out.json")
    again = tips_glossary.load(tmp_path / "out.json", seed)
    assert tips_glossary.alias(again, "rocking", "adkr") == "Abu Dhabi Knight Riders"
    assert tips_glossary.alias(again, "rocking", "MI") == "MI Emirates"
