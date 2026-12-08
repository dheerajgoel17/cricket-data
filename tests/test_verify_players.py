from cricket_data.models import PlayerPerf
from cricket_data.verify_players import check, conflicts, doubtful


def _doc(mid, *players):
    return {"match_id": mid, "date": "2026-10-01", "players": [dict(p) for p in players]}


def test_doubtful_ids_are_checked_first_and_the_source_key_and_scores_are_compared():
    docs = [_doc("crex-1", {"player": "Anushka Sharma", "player_id": "x", "runs": "5"}),
            _doc("crex-2", {"player": "Amita Sharma", "player_id": "x"}),
            _doc("crex-3", {"player": "Joe Root", "player_id": "y"})]
    assert sorted(doubtful(docs)) == [0, 1]
    wrong = check(docs[0], [PlayerPerf(match_id="crex-1", date="2026-10-01", player="Anushka Sharma", runs=7, source_player_id="KAG")])
    assert docs[0]["players"][0]["source_player_id"] == "KAG"
    assert wrong == [{"match_id": "crex-1", "player": "Anushka Sharma", "field": "runs", "stored": 5, "source": 7}]
    docs[1]["players"][0]["source_player_id"] = "OLD"
    assert conflicts(docs) == ({"x": ["KAG", "OLD"]}, {})
