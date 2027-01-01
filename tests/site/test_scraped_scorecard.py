"""A scraped match's scorecard is the record. Stored deliveries are read only when they give its runs, wickets and balls; a
super over is no innings of the match; a multi-day match is one innings per card innings. Every figure below is added by hand."""
import json

from cricket_data.store import Store
from cricket_site import build as B
from cricket_site.parse import INN_FIELDS
from value_bets.tips_settle import _fancy_value, _highest_over, _impact_overs, _scorecard, _trusted_totals

MID, DAY = "crex-alp-vs-bet-test", "2026-11-14"
R, W, BALLS, F4, F6 = (INN_FIELDS.index(k) + 1 for k in ("runs", "wkts", "balls", "f4", "f6"))  # packed rows carry the opponent after the team

# Alpha, 12 balls: 4 1 0 6 1 2 | 0 1 4 0 W 1 = 20 for 1. "Al One" makes 19 off 11 and is bowled; "Al Two" takes the last ball for 1.
ALPHA = [4, 1, 0, 6, 1, 2, 0, 1, 4, 0, "W", 1]
BETA = [1] * 12  # 12 for 0, all by "Be One"
ID = {"Al One": "a1", "Al Two": "a2", "Al Three": "a3", "Be One": "b1", "Be Two": "b2"}


def tape(no: int, team: str, balls: list, striker: str, bowler: str, then: str = "") -> list[dict]:
    """One innings of stored delivery rows; after a wicket the next batter is ``then``."""
    out, runs, wkts, on = [], 0, 0, striker
    for n, x in enumerate(balls):
        wicket = x == "W"
        bat = 0 if wicket else x
        runs, wkts = runs + bat, wkts + wicket
        out.append({"innings": no, "seq": n + 1, "over": n // 6, "ball": n % 6 + 1, "legal": 1, "striker": ID[on], "non_striker": "", "bowler": ID[bowler],
                    "bat_runs": bat, "extra_type": "", "extra_runs": 0, "total": bat, "wicket": int(wicket), "dismissed": ID[on] if wicket else "",
                    "dismissal": "bowled" if wicket else "", "score": f"{runs}/{wkts}", "team_name": team, "striker_name": on, "bowler_name": bowler,
                    "non_striker_name": then or on, "dismissed_name": on if wicket else ""})
        if wicket:
            on = then
    return out


def row(player: str, team: str, **kw) -> dict:
    opp = "Beta" if team == "Alpha" else "Alpha"
    return {"player": player, "player_id": f"id-{ID[player]}", "source_player_id": ID[player], "team": team, "opponent": opp, **{k: str(v) for k, v in kw.items()}}


def scorecard(**extra) -> dict:
    alpha = {"team": "Alpha", "runs": 20, "wickets": 1, "balls": 12, "card": {"bat": ["a1.19.11.2.1.11.19.1.b1", "a2.1.1.0.0"], "bowl": ["b1.20.12.0.1"]}}
    beta = {"team": "Beta", "runs": 12, "wickets": 0, "balls": 12, "card": {"bat": ["b1.12.12.0.0"], "bowl": ["a3.12.12.0.0"]}}
    players = [row("Al One", "Alpha", runs=19, balls=11, fours=2, sixes=1), row("Al Two", "Alpha", runs=1, balls=1),
               row("Al Three", "Alpha", balls_bowled=12, runs_conceded=12), row("Be One", "Beta", runs=12, balls=12, balls_bowled=12, runs_conceded=20, wickets=1)]
    return {"match_id": MID, "date": DAY, "match_type": "T20", "gender": "male", "team_a": "Alpha", "team_b": "Beta", "winner": "Alpha",
            "result": "win", "result_margin": "8 runs", "toss_winner": "Alpha", "toss_decision": "bat", "innings": [alpha, beta], "players": players, **extra}


def both() -> list[dict]:
    return tape(1, "Alpha", ALPHA, "Al One", "Be One", then="Al Two") + tape(2, "Beta", BETA, "Be One", "Al Three")


def built(tmp_path, doc: dict, deliveries: list[dict] | None):
    data = tmp_path / "data"
    (data / "provisional").mkdir(parents=True)
    (data / "provisional" / f"{doc['match_id']}.json").write_text(json.dumps(doc), encoding="utf-8")
    if deliveries:
        Store(data).upsert_balls(doc["match_id"], doc["date"], deliveries)
    (m,), stat = B.load_provisional(data, [])
    return m, stat


def totals(m) -> list[tuple]:
    return [(i[0], i[R], i[W], i[BALLS]) for i in m["inn"]]


def batting(m) -> dict:
    return {(r[0], r[1]): (r[5], r[6], r[7], r[8]) for r in m["bat"]}  # (player, innings) -> runs, balls, fours, sixes


def test_whole_deliveries_are_read(tmp_path):
    m, stat = built(tmp_path, scorecard(), both())
    assert totals(m) == [("Alpha", 20, 1, 12), ("Beta", 12, 0, 12)]
    assert m["ov"] == [[14, 20], [6, 12]] and "bx" not in m and stat["with_deliveries"] == 1


def test_a_run_missing_from_the_deliveries_leaves_the_card_total_and_nothing_derived(tmp_path):
    short = both()
    short[1]["bat_runs"] = short[1]["total"] = 0  # Al One's single is lost: the tape says 19, the card 20
    m, stat = built(tmp_path, scorecard(), short)
    assert totals(m) == [("Alpha", 20, 1, 12), ("Beta", 12, 0, 12)]
    assert m["ov"] == [[], []] and m["bx"] == 1 and stat["deliveries_short"] == 1 and stat["with_deliveries"] == 0
    assert batting(m)[("id-a1", 0)] == (19, 11, 2, 1)  # the card's row, not the tape's 18


def test_a_missing_delivery_a_missing_innings_and_a_missing_wicket_are_all_refused(tmp_path):
    no_ball = [r for r in both() if not (r["innings"] == 2 and r["seq"] == 12)]
    first_only = tape(1, "Alpha", ALPHA, "Al One", "Be One", then="Al Two")
    no_wicket = [{**r, "wicket": 0} for r in both()]
    for n, deliveries in enumerate((no_ball, first_only, no_wicket)):
        m, _ = built(tmp_path / str(n), scorecard(), deliveries)
        assert totals(m) == [("Alpha", 20, 1, 12), ("Beta", 12, 0, 12)] and m["bx"] == 1 and m["ov"] == [[], []]


def test_penalty_runs_are_on_no_delivery_so_the_tape_stays(tmp_path):
    doc = scorecard()
    doc["innings"][0]["runs"] = 25
    doc["innings"][0]["card"]["extras"] = "0.0.0.0.5"  # byes, leg byes, wides, no balls, penalty
    m, _ = built(tmp_path, doc, both())
    assert totals(m)[0] == ("Alpha", 25, 1, 12) and m["ov"][0] == [14, 20] and "bx" not in m


def test_a_shortened_innings_that_the_card_agrees_with_is_whole(tmp_path):
    doc = scorecard(result_margin="8 runs (DLS Method)")
    doc["innings"][1].update(runs=6, balls=6)  # rain: Beta faced one over
    doc["innings"][1]["card"].update(bat=["b1.6.6.0.0"], bowl=["a3.6.6.0.0"])
    m, _ = built(tmp_path, doc, both()[:12] + tape(2, "Beta", BETA[:6], "Be One", "Al Three"))
    assert totals(m)[1] == ("Beta", 6, 0, 6) and m["ov"][1] == [6] and "bx" not in m


def test_the_card_sets_who_batted_first_when_the_deliveries_are_refused(tmp_path):
    doc = scorecard(toss_winner="", toss_decision="", team_a="Beta", team_b="Alpha")
    m, _ = built(tmp_path, doc, both()[:-1])
    assert m["first"] == "Alpha"


def with_super_over() -> dict:
    doc = scorecard()
    doc["innings"][0]["runs"] = doc["innings"][1]["runs"] = 20
    doc["innings"][1]["card"]["bat"] = ["b1.20.12.2.0"]
    doc["innings"] += [{"team": "Beta", "runs": 6, "wickets": 0, "balls": 2, "card": {"bat": ["b1.6.2.0.1"], "bowl": ["a3.6.2.0.0"]}},
                       {"team": "Alpha", "runs": 8, "wickets": 0, "balls": 2, "card": {"bat": ["a1.8.2.2.0"], "bowl": ["b1.8.2.0.0"]}}]
    # the scraped rows add the super over to the match figures
    doc["players"] = [row("Al One", "Alpha", runs=27, balls=13, fours=4, sixes=1), row("Al Two", "Alpha", runs=1, balls=1),
                      row("Al Three", "Alpha", balls_bowled=14, runs_conceded=18), row("Be One", "Beta", runs=26, balls=14, fours=2, sixes=1, balls_bowled=14, runs_conceded=28, wickets=1)]
    return doc


def test_a_super_over_is_not_the_team_total_and_leaves_the_player_rows(tmp_path):
    m, _ = built(tmp_path, with_super_over(), None)
    assert totals(m) == [("Alpha", 20, 1, 12), ("Beta", 20, 0, 12)]
    assert batting(m) == {("id-a1", 0): (19, 11, 2, 1), ("id-a2", 0): (1, 1, 0, 0), ("id-b1", 0): (20, 12, 2, 0)}
    assert sorted((r[0], r[4], r[5], r[6]) for r in m["bowl"]) == [("id-a3", 0, 12, 12), ("id-b1", 1, 20, 12)]  # wickets, runs, balls


def test_super_over_deliveries_are_left_out(tmp_path):
    doc = scorecard()
    doc["innings"] += [{"team": "Beta", "runs": 1, "wickets": 0, "balls": 1}]
    m, _ = built(tmp_path, doc, both() + tape(3, "Beta", [1], "Be One", "Al Three"))
    assert len(m["inn"]) == 2 and "bx" not in m and batting(m)[("id-b1", 2)][0] == 12


def first_class() -> dict:
    card = lambda bat, bowl: {"bat": bat, "bowl": bowl}  # noqa: E731
    inns = [{"team": "Alpha", "runs": 30, "wickets": 1, "balls": 60, "card": card(["a1.20.30.2.0.40.25.1.b1", "a2.8.20.1.0"], ["b1.30.60.0.1"])},
            {"team": "Beta", "runs": 55, "wickets": 0, "balls": 90, "card": card(["b1.55.90.6.1"], ["a3.55.90.0.0"])},
            {"team": "Alpha", "runs": 41, "wickets": 0, "balls": 80, "card": card(["a1.40.80.3.1"], ["b1.41.80.0.0"])},
            {"team": "Beta", "runs": 17, "wickets": 0, "balls": 30, "card": card(["b1.17.30.1.0"], ["a3.17.30.0.0"])}]
    players = [row("Al One", "Alpha", runs=60, balls=110, fours=5, sixes=1), row("Al Two", "Alpha", runs=8, balls=20, fours=1),
               row("Al Three", "Alpha", balls_bowled=120, runs_conceded=72), row("Be One", "Beta", runs=72, balls=120, fours=7, sixes=1, balls_bowled=140, runs_conceded=71, wickets=1)]
    return scorecard(match_type="Test", result="draw", winner="", innings=inns, players=players)


def test_a_multi_day_match_keeps_every_innings_and_splits_each_players_figures(tmp_path):
    m, _ = built(tmp_path, first_class(), None)
    assert totals(m) == [("Alpha", 30, 1, 60), ("Beta", 55, 0, 90), ("Alpha", 41, 0, 80), ("Beta", 17, 0, 30)]
    assert [(i[F4], i[F6]) for i in m["inn"]] == [(3, 0), (6, 1), (3, 1), (1, 0)]  # each innings' own, not the match's
    assert batting(m)[("id-a1", 1)] == (20, 30, 2, 0) and batting(m)[("id-a1", 3)] == (40, 80, 3, 1)
    assert [(r[1], r[4], r[5]) for r in m["bowl"] if r[0] == "id-b1"] == [(1, 1, 30), (3, 0, 41)]


def test_players_without_a_source_id_are_split_by_the_names_on_the_card(tmp_path):
    doc = first_class()
    keys = {p["source_player_id"]: p["player"] for p in doc["players"]}
    for inn in doc["innings"]:
        inn["card"]["names"] = keys
    for p in doc["players"]:
        del p["source_player_id"]
    m, _ = built(tmp_path, doc, None)
    assert batting(m)[("id-a1", 1)] == (20, 30, 2, 0) and batting(m)[("id-a1", 3)] == (40, 80, 3, 1)
    assert [(r[1], r[4], r[5]) for r in m["bowl"] if r[0] == "id-b1"] == [(1, 1, 30), (3, 0, 41)]


def test_figures_the_card_rows_cannot_account_for_are_never_dropped(tmp_path):
    doc = first_class()
    doc["players"][0]["source_player_id"] = "another-key"  # on no card row, and the card gives no name for it
    m, _ = built(tmp_path, doc, None)
    assert totals(m) == [("Alpha", 30, 1, 60), ("Beta", 55, 0, 90), ("Alpha", 41, 0, 80), ("Beta", 17, 0, 30)]  # the innings are still the card's
    assert batting(m)[("id-a1", 0)] == (60, 110, 5, 1)  # his two innings stay added, as the player rows have them


def test_a_multi_day_match_without_card_rows_shows_no_innings_rather_than_a_merged_one(tmp_path):
    doc = first_class()
    del doc["innings"][2]["card"]
    m, _ = built(tmp_path, doc, None)
    assert m["inn"] == [] and batting(m)[("id-a1", 0)] == (60, 110, 5, 1)


def test_a_short_tape_gives_no_batter_figures_to_a_tip_grade():
    doc = scorecard()
    short = [{k: str(v) for k, v in r.items()} for r in both()]
    short[0]["bat_runs"] = short[0]["total"] = "3"  # Al One's four reads three
    score = _scorecard(doc, short, None)
    assert [i["runs"] for i in score["innings"]] == [20, 12]
    assert max(b["r"] for b in score["innings"][0]["bat"].values()) == 19  # the card's row; the tape would say 18


def strings(deliveries: list[dict]) -> list[dict]:
    return [{k: str(v) for k, v in r.items()} for r in deliveries]  # as the store reads them back


def test_balls_that_add_up_to_the_card_give_the_overs_whatever_their_stamps_say():
    doc = scorecard()
    del doc["innings"][0]["card"]  # no fall of wickets on the card, so it is the tape's
    rows = strings(both())
    rows[5]["score"] = "12/0"  # Alpha's first over ends on 14 (4 1 0 6 1 2); the last ball carries the score a ball late
    rows[10]["score"] = "23/1"  # the wicket fell on 19; that ball carries a score ahead of it
    alpha = _scorecard(doc, rows, None)["innings"][0]
    assert (alpha["ov"], alpha["slack"], alpha["fow"]) == ([14, 20], 0, [19]) and "at" not in alpha


def test_a_tape_one_run_short_takes_the_missing_run_from_the_stamps():
    doc = scorecard()
    del doc["innings"][0]["card"]
    rows = strings(both())
    rows[1]["bat_runs"] = rows[1]["total"] = "0"  # the second ball lost its single: the balls make 13 and 19, the stamps still 14 and 20
    score = _scorecard(doc, rows, None)
    alpha = score["innings"][0]
    assert (alpha["ov"], alpha["slack"], alpha["at"], alpha["fow"]) == ([13, 19], 1, [14, 20], [19])
    assert _fancy_value(score, "Alpha", "runs", 0, 1, False, line=13.5) == (14, False)


def test_a_stamp_that_cannot_place_the_missing_run_is_not_believed():
    balls = [6, 12, 18, 24, 30]  # one run short: a right stamp reads the same up to the over it went missing in, one more from there on
    assert _trusted_totals(balls, [6, 12, 19, 25, 31]) == [6, 12, 19, 25, 31]  # missing in the third over
    assert _trusted_totals(balls, [6, 12, 21, 25, 31]) == [6, 12, None, 25, 31]  # 21 is three above the balls
    assert _trusted_totals(balls, [6, 13, 18, 25, 31]) == [6, None, None, 25, 31]  # missing in the second over or the fourth: nothing between is known


def test_a_total_that_stays_unknown_keeps_the_one_run_margin():
    row = {"team": "Alpha", "runs": 31, "wkts": 0, "balls": 30, "ov": [6, 12, 18, 24, 30], "slack": 1, "at": [6, None, None, 25, 31]}
    card = {"fmt": 0, "bpo": 6, "overs": 20, "dls": 0, "res": 0, "winner": "Beta", "innings": [row]}

    def first(overs, line):
        return _fancy_value(card, "Alpha", "runs", 0, overs, False, line=line)

    assert first(4, 24.5) == (25, False)  # placed by the stamps
    assert first(2, 12.5) == (None, False) and first(2, 20.5) == (12, False)  # 12 or 13: only a line between them waits
    assert _highest_over([row], 6, line=6.5) is None and _highest_over([row], 6, line=9.5) == 6
    assert _impact_overs([row], 6, line=0.5) == 0
    placed = {**row, "at": [6, 12, 19, 25, 31]}  # every total placed: the third over was 7, no margin needed
    assert _highest_over([placed], 6, line=6.5) == 7
