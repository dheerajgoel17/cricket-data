"""The compact full scorecard (``cricket_site.sheet``), with hand-computed numbers."""
from pathlib import Path

from cricket_data.crex_lookup import stated_innings
from cricket_data.crex_scorecard import parse_scorecard
from cricket_site import sheet


def _ball(striker, other, bowler, runs=0, wicket=None, **extras):
    d = {"batter": striker, "non_striker": other, "bowler": bowler, "runs": {"batter": runs, "extras": sum(extras.values()), "total": runs + sum(extras.values())}}
    if extras:
        d["extras"] = extras
    if wicket:
        d["wickets"] = [wicket]
    return d


def test_a_card_from_deliveries_has_every_section():
    over1 = [_ball("A", "B", "X", 4), _ball("A", "B", "X", 1), _ball("B", "A", "X", wides=1), _ball("B", "A", "X", 6),
             _ball("B", "A", "X", legbyes=2), _ball("B", "A", "X", wicket={"kind": "caught", "player_out": "B", "fielders": [{"name": "F"}]}),
             _ball("C", "A", "X")]
    over2 = [_ball("A", "C", "Y") for _ in range(6)]  # a maiden
    over3 = [_ball("C", "A", "X", noballs=1), _ball("C", "A", "X", wicket={"kind": "run out", "player_out": "A", "fielders": [{"name": "F"}, {"name": "G"}]})]
    doc = {"info": {"players": {"Alpha": ["A", "B", "C", "D"]}},
           "innings": [{"team": "Alpha", "overs": [{"over": 0, "deliveries": over1}, {"over": 1, "deliveries": over2}, {"over": 2, "deliveries": over3}]},
                       {"team": "Beta", "super_over": True, "overs": []}]}
    (i,) = sheet.from_doc(doc)
    assert (i["t"], i["r"], i["w"], i["b"]) == ("Alpha", 15, 2, 13)
    assert i["bat"] == [["A", "run out (F/G)", 5, 8, 1, 0, 15, 13], ["B", "c F b X", 6, 3, 0, 1, 14, 5], ["C", "not out", 0, 3, 0, 0, None, None]]
    assert i["bowl"] == [["X", 7, 0, 13, 1], ["Y", 6, 1, 0, 0]]  # leg byes are not the bowler's; a run out is not either
    assert i["x"] == [0, 2, 1, 1, 0] and i["y"] == ["D"]
    # A & B put on 14 off 5 balls (A 5 off 2, B 6 off 3); A & C then 1 (the no ball) off 9
    assert i["p"] == [[0, 5, 2, 1, 6, 3, 14, 5], [0, 0, 6, 2, 0, 3, 1, 9]]


def test_a_batter_who_leaves_without_a_wicket_is_not_shown_as_still_in():
    overs = [{"over": 0, "deliveries": [_ball("A", "B", "X", 2), _ball("C", "B", "X", 1)]}]
    (i,) = sheet.from_doc({"innings": [{"team": "Alpha", "overs": overs}]})
    assert [(b[0], b[1]) for b in i["bat"]] == [("A", "retired not out"), ("B", "not out"), ("C", "not out")]


def test_a_card_from_the_kept_rows_matches_the_page():
    html = (Path(__file__).parent.parent / "fixtures" / "crex" / "ind_wi_1st_t20_2026_scorecard.html").read_text()
    sc = parse_scorecard(html)
    teams = tuple(sc.teams[i.batting_team] for i in sc.innings)
    first, second = (sheet.from_rows(i) for i in stated_innings(sc, teams))
    assert (first["r"], first["w"], first["b"]) == (171, 10, 115)
    assert len(first["bat"]) == 11 and sum(row[1] != "not out" for row in first["bat"]) == 10
    assert first["bat"][0][:2] == ["Shai Hope", "c Axar Patel b Naman Dhir"]
    assert first["x"] and sum(row[2] for row in first["bat"]) + sum(first["x"]) == first["r"]
    assert sum(w[1] for w in first["bowl"]) == first["b"] and first["p"] and all(row[0] and row[1] for row in second["bat"])
    assert sum(row[2] for row in second["bat"]) + sum(second["x"]) == second["r"] == 172


def test_from_deliveries_the_saved_figures_and_totals_win_and_an_unseen_wicket_withdraws_not_out():
    def row(seq, striker, other, runs="0"):
        return {"innings": "1", "seq": str(seq), "over": "0", "striker_name": striker, "non_striker_name": other, "striker": striker,
                "non_striker": other, "bowler_name": "Z", "bowler": "Z", "bat_runs": runs, "extra_runs": "0", "total": runs,
                "extra_type": "", "wicket": "0", "dismissed": "", "dismissal": "", "team_name": "Alpha"}

    d = {"innings": [{"team": "Alpha", "runs": 9, "wickets": 1, "balls": 2}],
         "players": [{"player": "A", "team": "Alpha", "runs": "5", "balls": "2", "fours": "1"}, {"player": "B", "team": "Alpha"},
                     {"player": "C", "team": "Alpha"}, {"player": "Z", "team": "Beta", "balls_bowled": "2", "runs_conceded": "9"}]}
    (i,) = sheet.scraped_sheet(d, [row(1, "A", "B", "4"), row(2, "A", "B")], str.lower)
    assert (i["r"], i["w"], i["b"]) == (9, 1, 2)
    assert [b[:4] for b in i["bat"]] == [["A", "", 5, 2], ["B", "", 0, 0]]
    assert i["bowl"] == [["Z", 2, None, 9, 0]] and i["y"] == ["C"] and i["x"] == 4  # no breakdown that makes 9: the total alone
    assert i["p"] == []  # runs and a wicket are missing from these balls: no partnerships, no maidens from them


def test_the_running_score_places_the_wicket_and_a_short_ball_hides_the_partnerships():
    def row(seq, runs, score, wicket="0"):
        return {"innings": "1", "seq": str(seq), "over": "0", "striker_name": "A", "non_striker_name": "B", "striker": "a", "non_striker": "b",
                "bowler_name": "Z", "bowler": "z", "bat_runs": runs, "extra_runs": "0", "total": runs, "extra_type": "", "wicket": wicket,
                "dismissed": "a" if wicket == "1" else "", "dismissed_name": "A" if wicket == "1" else "",
                "dismissal": "bowled" if wicket == "1" else "", "team_name": "Alpha", "score": score}

    def card(last_ball_runs):
        rows = [row(1, "4", "4/0"), row(2, last_ball_runs, "6/0"), row(3, "0", "6/1", "1")]
        players = [{"player": "A", "team": "Alpha", "runs": "6", "balls": "3", "fours": "1"}, {"player": "B", "team": "Alpha"}]
        d = {"innings": [{"team": "Alpha", "runs": 6, "wickets": 1, "balls": 3}], "players": players}
        return sheet.scraped_sheet(d, rows, str.lower)[0]

    whole, short = card("2"), card("1")
    assert whole["p"] == [[0, 6, 3, 1, 0, 0, 6, 3]] and whole["bowl"][0][2] == 0
    assert short["p"] == [] and short["bowl"][0][2] is None
    assert short["bat"][0] == ["A", "b Z", 6, 3, 1, 0, 6, 3]  # the figures are the scorecard's, the fall the source's score


def test_a_bucket_is_stable():
    assert sheet.bucket("1234567") == sheet.bucket("1234567") < sheet.SHARDS
    assert sheet.bucket("") == 0x811C9DC5 % sheet.SHARDS
