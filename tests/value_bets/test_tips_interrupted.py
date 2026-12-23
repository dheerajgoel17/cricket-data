"""Interrupted matches, settled the way the books do (docs/BETTING_RULES.md 2 and 2.2):
judge the 80% rule against the overs scheduled when the pick was posted, and settle any line that was already determined."""
from cricket_data.models import PlayerPerf
from cricket_site.parse import KIND_CODE
from value_bets.tips_settle import settle_one

DAY = "2026-12-15"
START = f"{DAY}T08:00:00+00:00"


def match(**extra):
    return {"match_id": "1", "date": DAY, "match_type": "T20", "team_a": "MI Emirates", "team_b": "Gulf Giants", "gender": "male",
            "result": "win", "winner": "MI Emirates", **extra}


def card(first, second, overs=20, **extra):
    return {"fmt": 0, "overs": overs, "bpo": 6, "res": 0, "dls": 0, "winner": "MI Emirates",
            "innings": [{"team": "MI Emirates", "balls": first[0], "wkts": 5, "runs": first[1], "f4": first[2], "f6": 3},
                        {"team": "Gulf Giants", "balls": second[0], "wkts": 5, "runs": second[1], "f4": second[2], "f6": 2}], **extra}


TEAM = {"kind": "fancy", "posted_at": "2026-12-15T06:00:00+00:00", "start_utc": START, "match_a": "MI Emirates", "match_b": "Gulf Giants",
        "team": "MI Emirates", "market": "team_total_runs", "side": "over", "line": 150.5, "odds": 1.9, "units": 1, "text": "MI Emirates 151 YES"}


def test_a_pre_match_pick_is_void_when_rain_cuts_the_match_by_more_than_a_fifth_before_the_start():
    cut = card((72, 110, 9), (72, 100, 7), overs=12)  # 20 overs became 12 a side: 60% of what the pick was priced for
    assert settle_one(TEAM, [], [match()], scorecard=lambda _: cut)["status"] == "void"


def test_a_pick_posted_after_the_cut_is_graded_on_the_new_length():
    cut = card((72, 110, 9), (72, 100, 7), overs=12)
    tip = {**TEAM, "posted_at": "2026-12-15T09:30:00+00:00", "line": 100.5}
    assert (settle_one(tip, [], [match()], scorecard=lambda _: cut)["status"]) == "won"


def test_a_cut_of_a_tenth_still_stands_for_a_pre_match_pick():
    cut = card((108, 140, 9), (108, 130, 7), overs=18)  # 18 of 20 overs is 90%: over the 80% bar
    out = settle_one({**TEAM, "line": 135.5}, [], [match()], scorecard=lambda _: cut)
    assert (out["status"], out["result_value"]) == ("won", 140)


def test_a_line_already_passed_before_play_was_abandoned_settles():
    nr = card((96, 162, 14), (12, 10, 1), res=2, winner="")
    over = settle_one(TEAM, [], [match(result="no result", winner="")], scorecard=lambda _: nr)
    under = settle_one({**TEAM, "side": "under"}, [], [match(result="no result", winner="")], scorecard=lambda _: nr)
    assert (over["status"], over["result_value"], under["status"]) == ("won", 162, "lost")


def test_a_line_not_yet_passed_when_play_was_abandoned_is_void():
    nr = card((96, 140, 14), (12, 10, 1), res=2, winner="")
    assert settle_one(TEAM, [], [match(result="no result", winner="")], scorecard=lambda _: nr)["status"] == "void"


def test_match_fours_already_passed_in_a_rain_ruined_game_settle():
    short = card((120, 170, 18), (40, 30, 12), res=2, winner="")  # the chase washed out at 6.4 overs
    tip = {**TEAM, "team": "", "market": "match_total_fours", "line": 25.5, "text": "Total fours over 25.5"}
    out = settle_one(tip, [], [match(result="no result", winner="")], scorecard=lambda _: short)
    assert (out["status"], out["result_value"]) == ("won", 30)


def test_a_side_that_did_not_bat_first_stays_void_even_past_the_line():
    nr = card((96, 162, 14), (12, 10, 1), res=2, winner="")
    tip = {**TEAM, "team": "Gulf Giants", "line": 5.5, "market": "team_total_runs_bf", "text": "Gulf Giants lambi 6 YES"}
    out = settle_one(tip, [], [match(result="no result", winner="")], scorecard=lambda _: nr)
    assert out is None or out["status"] == "void"


PLAYER = {"kind": "prop", "posted_at": "2026-12-15T06:00:00+00:00", "start_utc": START, "match_a": "MI Emirates", "match_b": "Gulf Giants",
          "player_name": "Asha Rao", "player_id": "p1", "stat": "runs", "side": "over", "line": 30.5, "odds": 1.8, "units": 1,
          "text": "Asha Rao over 30.5 runs"}


def players(runs):
    return [PerfRow(runs)]


def PerfRow(runs):  # noqa: N802 - reads as a row
    return PlayerPerf("1", DAY, "Asha Rao", player_id="p1", team="MI Emirates", opponent="Gulf Giants", runs=runs, balls=20).row()


def test_player_runs_past_the_line_before_an_abandonment_settle():
    m = match(result="no result", winner="", players=players(41))
    out = settle_one(PLAYER, [], [m], scorecard=lambda _: card((60, 80, 8), (0, 0, 0), res=2, winner=""))
    assert (out["status"], out["result_value"]) == ("won", 41)


def test_player_runs_short_of_the_line_in_a_shortened_match_are_void_unless_out():
    m = match(result="no result", winner="", players=players(22))
    not_out = card((60, 80, 8), (0, 0, 0), res=2, winner="", bat=[{"pid": "p1", "r": 22, "k": 0}])
    out = card((60, 80, 8), (0, 0, 0), res=2, winner="", bat=[{"pid": "p1", "r": 22, "k": KIND_CODE["caught"]}])
    assert settle_one(PLAYER, [], [m], scorecard=lambda _: not_out)["status"] == "void"
    assert settle_one(PLAYER, [], [m], scorecard=lambda _: out)["status"] == "lost"  # dismissed: the result was determined


def test_player_runs_in_a_full_match_stand_as_before():
    m = match(players=players(22))
    assert settle_one(PLAYER, [], [m], scorecard=lambda _: card((120, 170, 9), (120, 160, 7)))["status"] == "lost"


def test_a_dls_reduced_fancy_team_total_is_void_even_at_85_percent_overs():
    # The reviewed Sydney Thunder case: 17 overs a side from a 20-over match,
    # with DLS used. A fancy team total is void, unlike the book's 80% rule.
    cut = card((102, 163, 6), (102, 163, 7), overs=20, dls=1)
    out = settle_one({**TEAM, "side": "over", "line": 172.5}, [], [match(dls=1)], scorecard=lambda _: cut)
    assert (out["status"], out["pnl_u"]) == ("void", 0)
