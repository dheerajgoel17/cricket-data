import json
import os
from datetime import date
from pathlib import Path
from zipfile import ZipFile

from cricket_data.models import MatchRecord, PlayerPerf
from cricket_data.store import Store
from value_bets import tips_settle
from value_bets.tips_settle import _scorecard, archive_stale, settle_one, settlement_patches

DAY = "2026-11-29"
MATCH = {"date": DAY, "team_a": "North Stars", "team_b": "South", "result": "win", "gender": "female"}
TIP = {"kind": "fancy", "posted_at": f"{DAY}T08:00:00Z", "side": "over", "line": 40, "odds": 1.8, "units": 2}


def innings(team, runs, balls=120, **extras):
    return {"team": team, "runs": runs, "balls": balls, "wkts": 3, **extras}


def card(*rows, winner="South", dls=0):
    return {"innings": list(rows), "fmt": 0, "overs": 20, "bpo": 6, "winner": winner, "res": 0, "dls": dls}


def test_recovers_team_session_misparsed_as_prop():
    tip = {**TIP, "kind": "prop", "player_name": "Stars Women", "text": "Stars Women over 40 backed with 2 points in 6 overs"}
    score = card(innings("North Stars", 150, ov=[9, 17, 26, 32, 38, 48]), innings("South", 151))
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["kind"], got["market"], got["match_key"]) == ("fancy", "overs_6", "North Stars vs South")
    assert (got["result_value"], got["status"], got["pnl_u"]) == (48, "won", 1.6)
    slow = card(innings("North Stars", 150, ov=[5, 9, 12, 20, 25, 30]), innings("East", 151))
    assert settle_one(tip, [], [MATCH, {**MATCH, "team_b": "East"}], scorecard=lambda m: slow if m["team_b"] == "East" else score) is None  # two fits, two grades
    both = settle_one(tip, [], [MATCH, {**MATCH, "team_b": "East"}], scorecard=lambda _: score)  # two fits, the same grade
    assert both["status"] == "won" and "match_key" not in both
    assert settle_one(tip, [], [{**MATCH, "gender": "male"}], scorecard=lambda _: score) is None


def test_fancy_uses_real_totals_and_void_rules():
    tip = {**TIP, "text": "North Stars Total Fours\nOver 10.5 ✅️\n\nAvailable at the book", "line": 10.5}
    score = card(innings("North Stars", 150, f4=10), innings("South", 151, balls=55))
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["pnl_u"]) == (10, "lost", -2)
    shortened = card(innings("North Stars", 60, balls=60, f4=7), innings("South", 55, balls=60), winner="North Stars", dls=1)
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: shortened)["status"] == "void"
    batting_first = {**TIP, "team": "South", "market": "team_total_runs_bf"}
    assert settle_one(batting_first, [], [MATCH], scorecard=lambda _: score)["status"] == "void"


def test_reread_keeps_team_dismissals_out_of_the_player_prop_bucket():
    tip = {"id": "tg:Rockingbets0105:2832", "source": "telegram", "tipster_key": "rocking_bets", "status": "open", "kind": "fancy",
           "market": "team_dismissals", "team": "Adelaide Strikers", "side": "over", "line": 5.5, "units": 1.0, "inn": 0,
           "text": "Adelaide strickers dismissals over 5.5 \n\nBbl bet 2026 \n\nAdelaide vs thunder match \n\nAvailable on stakeline.games sportsbook\n\nLive bet"}
    got = tips_settle.reread(tip)
    assert got is not None and got["market"] == "team_dismissals" and got["stat"] == "" and got["units"] == 1.0


def test_a_player_tip_with_a_garbled_fixture_header_still_finds_the_single_candidate():
    match = {"date": "2026-12-17", "team_a": "Hobart Hurricanes", "team_b": "Brisbane Heat", "gender": "male",
             "match_type": "T20", "result": "win", "winner": "Brisbane Heat",
             "players": [{"player": "BR McDermott", "player_id": "p1", "team": "Hobart Hurricanes", "points": "12"}]}
    tip = {"kind": "prop", "posted_at": "2026-12-17T05:50:45+00:00", "side": "over", "line": 24.5, "odds": 2.0,
           "units": 1.95, "player_name": "Ben Mcdermott", "stat": "points", "inn": 0,
           "match_a": "PREMATCH HBH", "match_b": "BRH Tim David", "match_key": "PREMATCH HBH vs BRH Tim David"}
    got = settle_one(tip, [], [match], scorecard=lambda _: None)
    assert (got["status"], got["result_value"], got["player_name"], got["pnl_u"]) == ("lost", 12, "BR McDermott", -1.95)
    assert settle_one(tip, [], [match, {**match, "team_b": "Melbourne Stars"}], scorecard=lambda _: None) is None  # two candidates stay open


def test_national_codes_are_case_insensitive_and_aus_women_is_aus_w():
    from value_bets.tips_settle import _team_match

    assert _team_match("Eng", ("South Africa", "England"), False) == "England"
    assert _team_match("AUS women", ("Sri Lanka Women", "Australia Women"), True) == "Australia Women"
    assert _team_match("AUS Women's", ("Sri Lanka Women", "Australia Women"), True) == "Australia Women"


def test_aus_women_team_total_voids_on_a_no_result_match_after_normalising_the_code():
    tip = {**TIP, "team": "AUS women", "market": "team_total_runs", "side": "under", "line": 340.5,
           "posted_at": "2026-12-18T05:11:06+00:00", "match_key": "AUSW vs SLW", "match_a": "AUSW", "match_b": "SLW"}
    match = {**MATCH, "date": "2026-12-18", "team_a": "Sri Lanka Women", "team_b": "Australia Women",
             "gender": "female", "match_type": "ODI", "result": "no result"}
    score = {"innings": [{"team": "Australia Women", "runs": 170, "balls": 164, "wkts": 1},
                         {"team": "Sri Lanka Women", "runs": 40, "balls": 34, "wkts": 3}],
             "fmt": 1, "overs": 50, "bpo": 6, "winner": "", "res": 0, "dls": 0}
    got = settle_one(tip, [], [match], scorecard=lambda _: score)
    assert (got["status"], got["result_value"], got["pnl_u"], got["team"]) == ("void", None, 0.0, "Australia Women")


def test_team_dismissals_grades_wickets_lost_by_that_side():
    tip = {**TIP, "team": "North Stars", "market": "team_dismissals", "line": 5.5, "text": "North Stars dismissals over 5.5"}
    score = card(innings("North Stars", 150, wkts=3), innings("South", 151))
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["market"]) == (3, "lost", "team_total_wickets")
    two_big = card(innings("North Stars", 150, wkts=7), innings("South", 151))
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: two_big)["status"] == "won"


def test_session_requires_checkpoint_or_natural_end():
    tip = {**TIP, "text": "South over 40 in 6 overs"}
    quick_chase = card(innings("North Stars", 35), innings("South", 36, balls=23))
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: quick_chase)
    assert (got["result_value"], got["status"]) == (36, "lost")
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**quick_chase, "dls": 1}) is None
    full_chase = card(innings("North Stars", 150), innings("South", 151, balls=110))
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: full_chase) is None


def test_player_name_recovered_and_missing_archive_result_stays_open():
    p = PlayerPerf("m", DAY, "Asha Rao", player_id="player", runs=43, balls=30).row()
    match = {**MATCH, "players": [p]}
    tip = {**TIP, "kind": "prop", "text": "Asha Rao over 40 runs"}
    got = settle_one(tip, [], [match])
    assert (got["player_id"], got["result_value"], got["status"]) == ("player", 43, "won")
    assert settle_one({**tip, "text": "unidentified pick", "player_id": "bad"}, [], [match]) is None


def test_base_zip_supplies_next_day_score_for_open_tip(tmp_path: Path):
    data = tmp_path / "data"
    store = Store(data)
    store.upsert([MatchRecord("123", DAY, "T20", gender="female", team_a="North Stars", team_b="South", result="win", winner="South")])
    archive = tmp_path / "base.zip"
    doc = {"info": {"dates": [DAY], "teams": ["North Stars", "South"], "match_type": "T20",
                    "outcome": {"winner": "South"}},
           "innings": [{"team": "North Stars", "overs": [{"over": 0, "deliveries": [
               {"batter": "A", "non_striker": "B", "bowler": "C", "runs": {"total": 1, "batter": 1, "extras": 0}}
               for _ in range(6)]}]}]}
    with ZipFile(archive, "w") as z:
        z.writestr("123.json", json.dumps(doc))
    tip = {**TIP, "id": "tip", "posted_at": "2026-11-28T12:00:00Z", "text": "North Stars over 5 in 1 over", "line": 5}
    [(tip_id, result)] = list(settlement_patches([tip], tmp_path / "archive", data, archive))
    assert (tip_id, result["status"], result["result_value"]) == ("tip", "won", 6)


def test_base_deliveries_that_contradict_the_result_grade_nothing(tmp_path: Path):
    data = tmp_path / "data"
    Store(data).upsert([MatchRecord("123", DAY, "T20", gender="female", team_a="North Stars", team_b="South", result="win", winner="South")])
    over = {"over": 0, "deliveries": [{"batter": "A", "non_striker": "B", "bowler": "C", "runs": {"total": 1, "batter": 1, "extras": 0}} for _ in range(6)]}
    doc = {"info": {"dates": [DAY], "teams": ["North Stars", "South"], "match_type": "T20", "outcome": {"winner": "South", "by": {"wickets": 10}}},
           "innings": [{"team": "North Stars", "overs": [over]}, {"team": "South", "overs": [over]}]}  # "won by wickets" with no more runs: a ball is missing
    archive = tmp_path / "base.zip"
    with ZipFile(archive, "w") as z:
        z.writestr("123.json", json.dumps(doc))
    tip = {**TIP, "id": "tip", "posted_at": "2026-11-28T12:00:00Z", "text": "North Stars over 5 in 1 over", "line": 5}
    assert list(settlement_patches([tip], tmp_path / "archive", data, archive)) == []


def test_player_archive_match_without_start_or_match_key():
    from value_bets.util import parse_ts

    archived = {"match": "North Stars vs South", "start": parse_ts(f"{DAY}T07:55:00Z"),
                "k": frozenset(("northstars", "south")), "results": {("p1", "runs", 0): 43},
                "lines": [{"pid": "p1", "player": "Asha Rao", "stat": "runs"}]}
    tip = {**TIP, "kind": "prop", "player_id": "stale", "player_name": "Asha Rao"}
    got = settle_one(tip, [archived])
    assert (got["match_key"], got["player_id"], got["status"]) == ("North Stars vs South", "p1", "won")
    assert settle_one(tip, [{**archived, "results": {}}]) is None
    assert settle_one(tip, [archived, {**archived, "match": "North Stars vs East"}]) is None


def test_team_initials_with_explicit_test_innings():
    match = {**MATCH, "team_a": "South Africa", "team_b": "Bangladesh", "gender": "male"}
    tip = {**TIP, "side": "under", "line": 442.5, "text": "SA 1st Inns Runs\nUnder 442.5 🔻"}
    score = {**card(innings("South Africa", 494), innings("Bangladesh", 135),
                    innings("Bangladesh", 140), winner="South Africa"), "fmt": 2}
    got = settle_one(tip, [], [match], scorecard=lambda _: score)
    assert (got["team"], got["inn"], got["result_value"], got["status"]) == ("South Africa", 1, 494, "lost")


def test_total_match_boundaries_sum_both_innings_and_void_when_shortened():
    tip = {**TIP, "side": "over", "line": 20.5, "market": "match_total_boundaries", "match_a": "North Stars", "match_b": "South",
           "text": "North Stars v South #PreMatch Total Match Boundaries 20.5 Yes ✅"}
    score = card(innings("North Stars", 150, f4=10, f6=4), innings("South", 151, f4=5, f6=2))
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["market"]) == (21, "won", "match_total_boundaries")
    assert settle_one({**tip, "line": 21}, [], [MATCH], scorecard=lambda _: score)["status"] == "push"  # 21 on a 21 line
    assert settle_one({**tip, "line": 22.5}, [], [MATCH], scorecard=lambda _: score)["status"] == "lost"
    short = card(innings("North Stars", 60, balls=60, f4=6, f6=2), innings("South", 55, balls=60, f4=5, f6=1), dls=1)
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: short)["status"] == "void"


def test_impact_overs_count_double_digit_overs_across_innings():
    tip = {**TIP, "side": "over", "line": 4.5, "market": "match_total_impact_overs", "match_a": "North Stars", "match_b": "South",
           "text": "North Stars v South #PreMatch Total Match Impact Overs 4.5 Yes ✅"}
    # North Stars per over 12, 8, 14, 6 (two impact overs); South 10, 9, 11, 10 (three) -> 5 in the match
    first = innings("North Stars", 40, balls=24, ov=[12, 20, 34, 40])
    second = innings("South", 40, balls=24, ov=[10, 19, 30, 40])
    score = {**card(first, second), "overs": 4}
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (5, "won")
    assert settle_one({**tip, "line": 5}, [], [MATCH], scorecard=lambda _: score)["status"] == "push"
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**card(innings("North Stars", 40, balls=24), second), "overs": 4}) is None  # no tape
    partial = innings("South", 52, balls=27, ov=[10, 19, 30, 40])  # unfinished 5th over already holds 12
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**card(first, partial), "overs": 4}) is None


def _winner_tip(text, **kw):
    return {**TIP, "kind": "fancy", "side": "over", "line": 0.5, "odds": 2.1, "units": 1, "text": text, **kw}


def test_match_winner_back_and_lay_from_the_result():
    men = {"date": DAY, "team_a": "Australia", "team_b": "England", "result": "win", "winner": "Australia", "gender": "male"}
    back = _winner_tip("AUS Backed @ 2.1", market="match_winner", team="AUS")
    got = settle_one(back, [], [men])
    assert (got["status"], got["result_value"], got["pnl_u"], got["team"], got["match_key"]) == ("won", 1, 1.1, "Australia", "Australia vs England")
    lost = settle_one(_winner_tip("ENG Backed @ 2.1", market="match_winner", team="ENG"), [], [men])
    assert (lost["status"], lost["pnl_u"]) == ("lost", -1)
    lay = settle_one(_winner_tip("ENG Laid @ 2.0", market="match_winner", team="ENG", side="under", action="lay", odds=2.0, units=3), [], [men])
    assert (lay["status"], lay["pnl_u"]) == ("won", 3)  # liability 3 at 2.0 -> stake 3
    assert settle_one(back, [], [{**men, "result": "tie"}]) is None            # super over unknown: stays open
    assert settle_one(back, [], [{**men, "gender": "female"}]) is None         # AUS without W is not the women's match
    assert settle_one(back, [], [men, {**men, "team_b": "Pakistan", "winner": "Pakistan"}]) is None  # ambiguous


def test_draw_market_uses_hashtag_codes_and_the_test_result():
    test = {"date": DAY, "team_a": "New Zealand", "team_b": "India", "result": "draw", "winner": None, "gender": "male"}
    draw = _winner_tip("Draw Laid @ 2.4\n\n#NZvIND", market="match_draw", team="", side="under", action="lay", odds=2.4, units=2)
    got = settle_one(draw, [], [test])
    assert (got["status"], got["result_value"], got["pnl_u"]) == ("lost", 1, -2)  # laid the draw and it drew
    won = {**test, "result": "win", "winner": "India"}
    assert settle_one(draw, [], [won])["status"] == "won"
    assert settle_one({**draw, "text": "Draw Laid @ 2.4"}, [], [test]) is None  # no way to tell which match
    back_team = settle_one(_winner_tip("IND Backed @ 3", market="match_winner", team="IND", odds=3.0), [], [test])
    assert (back_team["status"], back_team["pnl_u"]) == ("lost", -1)  # a draw loses a team-winner bet


def test_exchange_yes_and_no_at_the_same_score_never_push():
    score = card(innings("North Stars", 200), innings("South", 150))
    yes = {**TIP, "side": "over", "line": 199.5, "market": "team_total_runs", "team": "North Stars", "inn": 0, "text": "North Stars team total runs 200 Yes"}
    no = {**yes, "side": "under", "text": "North Stars team total runs 200 No"}
    assert settle_one(yes, [], [MATCH], scorecard=lambda _: score)["status"] == "won"   # 200 or more wins a 200 Yes
    assert settle_one(no, [], [MATCH], scorecard=lambda _: score)["status"] == "lost"   # a 200 No needs 199 or fewer


def test_team_codes_women_tag_indonesia_and_hashtag_prefix():
    wbbl = {"date": DAY, "team_a": "Adelaide Strikers", "team_b": "Perth Scorchers", "result": "win", "winner": "Perth Scorchers", "gender": "female"}
    got = settle_one(_winner_tip("AS W Backed @ 2.0", market="match_winner", team="AS W", odds=2.0), [], [wbbl])
    assert (got["status"], got["team"]) == ("lost", "Adelaide Strikers")
    assert settle_one(_winner_tip("AS Backed @ 2.0", market="match_winner", team="AS", odds=2.0), [], [wbbl]) is None  # no W: not the women's match
    indonesia = {"date": DAY, "team_a": "Indonesia", "team_b": "China", "result": "win", "winner": "Indonesia", "gender": "male"}
    assert settle_one(_winner_tip("IND Backed @ 2.0", market="match_winner", team="IND", odds=2.0), [], [indonesia]) is None
    fiji = {"date": DAY, "team_a": "Fijian Warriors", "team_b": "Samoa Stars", "result": "win", "winner": "Fijian Warriors", "gender": "male"}
    tagged = _winner_tip("FIJ Backed @ 2.0\n#FIJvSAM", market="match_winner", team="FIJ", odds=2.0)
    assert settle_one(tagged, [], [fiji])["status"] == "won"  # leading letters accepted only with the tag naming both sides


def test_test_tip_without_scope_is_the_innings_of_the_day_it_was_posted():
    test = {"date": "2026-11-26", "team_a": "South Africa", "team_b": "Bangladesh", "result": "win", "winner": "South Africa",
            "gender": "male", "match_type": "Test"}
    tip = {**TIP, "posted_at": "2026-11-29T08:00:00Z", "side": "over", "line": 100.5, "market": "overs_20", "team": "SA", "inn": 0, "text": "SA 20 Over Runs Over 100.5"}
    first, second = innings("South Africa", 300, balls=480, ov=[0] * 19 + [104]), innings("Bangladesh", 200, balls=400)
    again = innings("South Africa", 90, balls=200, ov=[0] * 19 + [50])
    score = {**card(first, second, again, winner="South Africa"), "fmt": 2, "res": 0, "days": 5}
    got = settle_one({**tip, "posted_at": "2026-11-26T08:00:00Z"}, [], [test], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["match_key"]) == (104, "won", "South Africa vs Bangladesh")  # posted on day 1: first innings
    got = settle_one(tip, [], [test], scorecard=lambda _: score)  # posted on day 4: the side's second innings
    assert (got["result_value"], got["status"]) == (50, "lost")
    assert settle_one({**tip, "posted_at": "2026-12-05T08:00:00Z"}, [], [test], scorecard=lambda _: score) is None  # beyond the window


def test_a_test_player_bet_with_no_innings_named_is_not_marked_from_two_innings_added():
    test = {"date": DAY, "team_a": "North Stars", "team_b": "South", "result": "draw", "gender": "female", "match_type": "Test",
            "players": [{"player": "A Batter", "team": "North Stars", "runs": "93", "balls": "172", "player_id": "p1"}]}
    tip = {**TIP, "kind": "prop", "player_name": "A Batter", "stat": "runs", "line": 53.5, "text": "A Batter To Score Over 53.5"}
    assert settle_one(tip, [], [test]) is None  # 93 over two innings: she may have made 40 and 53
    got = settle_one({**tip, "line": 120.5}, [], [test])
    assert (got["result_value"], got["status"]) == (93, "lost")  # under 121 in total, so under it in each innings
    assert settle_one({**tip, "line": 120.5, "side": "under"}, [], [test])["status"] == "won"
    one_day = {**test, "match_type": "ODI", "result": "win", "winner": "South"}
    assert settle_one(tip, [], [one_day])["status"] == "won"


def test_a_test_player_points_total_is_a_match_total_not_an_innings_sum_ambiguity():
    test = {"date": DAY, "team_a": "North Stars", "team_b": "South", "result": "draw", "gender": "female", "match_type": "Test",
            "players": [{"player": "M Kapp", "team": "North Stars", "runs": "80", "points": "120", "balls": "167", "player_id": "p1"}]}
    tip = {**TIP, "kind": "prop", "market": "", "player_name": "M Kapp", "stat": "points", "line": 100.5, "inn": 0, "text": "M Kapp over 100.5 PPP"}
    got = settle_one(tip, [], [test])
    assert (got["result_value"], got["status"]) == (120, "won")


def test_player_lookup_accepts_a_two_word_surname():
    from value_bets.tips_settle import _player

    match = {"players": [{"player": "Q de Kock", "player_id": "p1", "runs": "0", "points": "10", "balls": "0"}]}
    assert _player(match, "De Kock", "")["player"] == "Q de Kock"


def test_a_test_player_line_with_an_innings_falls_back_to_the_scorecards_batter_row():
    test = {"date": DAY, "team_a": "Australia", "team_b": "New Zealand", "result": "draw", "gender": "male", "match_type": "Test",
            "players": [{"player": "AT Carey", "team": "Australia", "runs": "69", "points": "114", "balls": "224", "player_id": "p1"}]}
    score = {**card(innings("Australia", 379), innings("New Zealand", 480), innings("Australia", 307)), "fmt": 2,
             "bat": [{"pid": "p1", "inn": 1, "team": "Australia", "r": 9, "b": 22},
                     {"pid": "p1", "inn": 3, "team": "Australia", "r": 60, "b": 202}]}
    tip = {**TIP, "kind": "prop", "player_name": "Carey", "stat": "runs", "line": 27.5, "inn": 1, "text": "Carey 28 Yes"}
    got = settle_one(tip, [], [test], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (9, "lost")


def test_header_team_codes_resolve_the_match_for_a_match_total():
    m = {"date": DAY, "team_a": "Abu Dhabi Knight Riders", "team_b": "Gulf Giants", "result": "win", "winner": "Gulf Giants", "gender": "male"}
    tip = {**TIP, "side": "under", "line": 25.0, "market": "match_total_fours", "match_a": "ADKR", "match_b": "GG", "odds": 1.85,
           "text": "ILT20 | ADKR vs GG | 8 PM Total Fours: Under 25 | 1 Unit / ₹10,000"}
    score = card(innings("Abu Dhabi Knight Riders", 150, f4=12, f6=5), innings("Gulf Giants", 151, f4=10, f6=4))
    got = settle_one(tip, [], [m], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["match_key"]) == (22, "won", "Abu Dhabi Knight Riders vs Gulf Giants")  # 12 + 10 fours, under 25
    assert settle_one({**tip, "match_b": "XX"}, [], [m], scorecard=lambda _: score) is None


def live_body(**match):
    base = {"id": "m1", "status": "live", "fmt": "T20", "start": f"{DAY}T04:00:00Z",
            "teams": [{"name": "North Stars"}, {"name": "South"}],
            "innings": [{"n": 1, "team": "North Stars", "runs": 52, "wkts": 1, "overs": 7.2}],
            "players": [{"name": "A Singh", "team": "North Stars", "runs": 38, "wickets": None},
                        {"name": "B Rao", "team": "South", "runs": None, "wickets": 2}]}
    return {"matches": [{**base, **match}]}


def test_live_session_line_settles_once_passed():
    from value_bets.tips_settle import live_patches
    tip = {"id": "t1", **TIP, "market": "overs_10", "team": "North Stars", "text": "North Stars 10 Over Runs Over 49.5", "line": 49.5}
    got = dict(live_patches([tip], live_body(), Path("none")))["t1"]
    assert (got["status"], got["result_value"], got["market"], got["pnl_u"]) == ("won", 52, "overs_10", 1.6)
    lay = {**tip, "id": "t2", "side": "under"}
    assert dict(live_patches([lay], live_body(), Path("none")))["t2"]["status"] == "lost"
    assert not dict(live_patches([{**tip, "line": 52}], live_body(), Path("none")))  # level with a whole line is not passed
    assert not dict(live_patches([{**tip, "line": 60.5}], live_body(), Path("none")))  # still to play for: never a miss
    later = live_body(innings=[{"n": 1, "team": "North Stars", "runs": 90, "wkts": 2, "overs": 12.0}])
    assert not dict(live_patches([tip], later, Path("none")))  # past 10 overs the total is no longer the session score
    assert not dict(live_patches([{**tip, "market": "team_total_runs", "text": "North Stars Over 49.5"}], live_body(), Path("none")))  # team totals wait


def test_live_player_line_and_guards():
    from value_bets.tips_settle import live_patches
    tip = {"id": "p1", "kind": "prop", "posted_at": f"{DAY}T08:00:00Z", "side": "over", "line": 34.5, "odds": 1.9, "units": 1,
           "player_name": "A Singh", "stat": "runs", "match_a": "North Stars", "match_b": "South", "text": "A Singh runs Over 34.5"}
    got = dict(live_patches([tip], live_body(), Path("none")))["p1"]
    assert (got["status"], got["result_value"], got["pnl_u"]) == ("won", 38, 0.9)
    assert not dict(live_patches([tip], live_body(status="final"), Path("none")))
    assert not dict(live_patches([tip], live_body(fmt="Test"), Path("none")))


def test_channel_codes_resolve_a_sides_parts_and_spellings():
    def hit(team, a, b, **extra):
        m = {**MATCH, "team_a": a, "team_b": b, "gender": "male"}
        tip = {**TIP, "kind": "fancy", "market": "overs_50", "team": team, "line": 300.5, **extra}
        score = {**card(innings(a, 320, balls=300), innings(b, 250, balls=300), winner=a), "fmt": 1, "overs": 50}
        return settle_one(tip, [], [m], scorecard=lambda _: score)
    assert hit("IND A", "India A", "Nepal")["result_value"] == 320
    assert hit("PAk A", "United Arab Emirates", "Pakistan A")["result_value"] == 250  # the A side batted second
    assert hit("IND A", "India", "Nepal") is None  # India is not India A
    win = {**MATCH, "team_a": "MI Emirates", "team_b": "Desert Vipers", "gender": "male", "winner": "MI Emirates"}
    bet = {**TIP, "market": "match_winner", "team": "MI E", "line": 0.5, "text": "MI E Backed more @ Evens"}
    assert settle_one(bet, [], [win])["status"] == "won"
    assert settle_one({**bet, "team": "Pondicherry", "market": "overs_20", "text": "x"}, [], [{**win, "team_a": "Keralam", "team_b": "Puducherry"}],
                      scorecard=lambda _: card(innings("Keralam", 150), innings("Puducherry", 190), winner="Puducherry"))["result_value"] == 190


def test_prefix_code_only_when_one_side_fits_and_abandoned_winner_is_void():
    day = {**MATCH, "gender": "male", "team_a": "Warriors", "team_b": "Dolphins"}
    tip = {**TIP, "market": "overs_20", "team": "WAR", "line": 213.5}
    got = settle_one(tip, [], [day], scorecard=lambda _: card(innings("Warriors", 214, ov=[0] * 19 + [214]), innings("Dolphins", 150), winner="Warriors"))
    assert (got["result_value"], got["status"]) == (214, "won")
    other = {**day, "team_a": "Warwickshire", "team_b": "Wales"}
    assert settle_one(tip, [], [day, other], scorecard=lambda _: card(innings("Warriors", 214), innings("Dolphins", 150))) is None
    washed = {**MATCH, "gender": "female", "team_a": "Melbourne Stars", "team_b": "Melbourne Renegades", "result": "no result"}
    bet = {**TIP, "market": "match_winner", "team": "MS W", "line": 0.5, "text": "MS W Backed @ 2.4"}
    got = settle_one(bet, [], [washed])
    assert (got["status"], got["pnl_u"]) == ("void", 0.0)


def test_twenty_over_line_settles_without_an_over_tape():
    tip = {**TIP, "market": "overs_20", "team": "North Stars", "line": 191.5, "text": "North Stars 20 Over Runs Over 191.5"}
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: card(innings("North Stars", 171), innings("South", 172, balls=100), winner="South"))
    assert (got["result_value"], got["status"]) == (171, "lost")


def test_highest_over_bowler_runs_and_test_team_fours():
    first = [4, 5, 11, 5, 6, 5] + [5] * 14  # runs of each over: the best is 11
    ov = [sum(first[:n + 1]) for n in range(20)]
    score = card(innings("North Stars", ov[-1], ov=ov), innings("South", 60, ov=[3 * (n + 1) for n in range(20)]))
    highest = {**TIP, "market": "match_total_highest_over", "text": "Total Highest Scoring Over 11 Yes", "line": 10.5, "side": "over", "team": "", "match_a": "North Stars", "match_b": "South"}
    got = settle_one(highest, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (11, "won")
    assert settle_one({**highest, "line": 11.5}, [], [MATCH], scorecard=lambda _: score)["status"] == "lost"
    assert settle_one(highest, [], [MATCH], scorecard=lambda _: card(innings("North Stars", 150), innings("South", 100))) is None  # no over tape: stays open
    players = [{"player": "A", "runs_conceded": "31"}, {"player": "B", "runs_conceded": "48"}, {"player": "C", "runs_conceded": ""}]
    bowler = {**TIP, "market": "match_total_bowler_runs", "text": "Most Runs Given By A Bowler 48 Not", "line": 47.5, "side": "under", "team": "", "match_a": "North Stars", "match_b": "South"}
    got = settle_one(bowler, [], [{**MATCH, "players": players}], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (48, "lost")  # a bowler gave 48: the under 47.5 lost
    test = {**MATCH, "match_type": "Test", "team_a": "West Indies", "team_b": "Bangladesh", "result": "draw"}
    test_card = {"innings": [innings("West Indies", 300, balls=500, f4=30, wkts=10), innings("Bangladesh", 280, balls=500, f4=34, wkts=10), innings("West Indies", 100, balls=200, f4=9)],
                 "fmt": 2, "overs": 0, "bpo": 6, "winner": None, "res": 3, "dls": 0, "days": 5}
    fours = {**TIP, "kind": "prop", "player_name": "Bangladesh", "stat": "fours", "side": "over", "line": 33.5, "text": "Bangladesh over 33.5 Fours backed with 5 points"}
    got = settle_one(fours, [], [test], scorecard=lambda _: test_card)
    assert (got["result_value"], got["status"]) == (34, "won")  # no scope in a Test is the first innings of that side; a draw does not void it


def test_pre_match_post_a_day_ahead_and_one_match_listed_twice():
    day_after = {**MATCH, "date": "2026-11-30", "team_a": "New Zealand", "team_b": "India", "gender": "male", "result": "win", "winner": "India"}
    tip = {**TIP, "market": "match_total_fours", "text": "NZ v IND 4th ODI #PreMatch Total Match Fours 50 Yes", "match_a": "NZ", "match_b": "IND", "line": 49.5, "team": ""}
    score = {**card(innings("New Zealand", 280, balls=300, f4=26, f6=0), innings("India", 281, balls=290, f4=25, f6=0), winner="India"), "fmt": 1, "overs": 50}
    got = settle_one(tip, [], [day_after], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (51, "won")
    twin = {**day_after, "team_a": "Keralam", "team_b": "Puducherry", "match_id": "1"}
    copy = {**twin, "team_a": "Kerala", "match_id": "crex-ker-vs-pud"}
    bet = {**TIP, "market": "overs_20", "team": "Pondicherry", "line": 183.5, "text": "Pondicherry 20 Over Runs Over 183.5", "posted_at": "2026-11-30T08:00:00Z"}
    won = settle_one(bet, [], [copy, twin], scorecard=lambda _: card(innings("Puducherry", 190), innings("Keralam", 150), winner="Puducherry"))
    assert (won["result_value"], won["status"]) == (190, "won")


def test_reread_does_not_turn_a_personal_slip_into_an_announced_pick():
    from value_bets.tips_settle import reread
    slip = "https://x.test/s Select Match: All 1St Innings - P&L Eastern Storm Stakes Total Fours Over 11.5 15580 Odds:1.9"
    old = {"status": "open", "kind": "fancy", "side": "over", "line": 11.5, "team": "Fours", "market": "Fours", "inn": 0, "text": slip, "units": 1, "odds": 1.85}
    assert reread(old) is None
    assert reread({**old, "text": "no pick here at all"}) is None
    assert reread({**old, "status": "won"}) is None


def test_bowler_market_uses_scorecard_and_clean_match_sides():
    from value_bets.tips_settle import settle_one

    tip = {"kind": "fancy", "market": "match_total_bowler_runs", "line": 47.5, "side": "under",
           "match_key": "AUS vs ENG 1st T20I", "match_a": "AUS", "match_b": "ENG",
           "posted_at": "2026-11-20T17:52:00Z", "odds": 1.85, "text": "Most runs given by a bowler 48 Not"}
    match = {"match_id": "123", "date": "2026-11-21", "team_a": "Australia", "team_b": "England",
             "match_type": "T20", "gender": "male", "result": "win"}
    score = {"fmt": 0, "overs": 20, "bpo": 6, "dls": 0, "res": 0, "winner": "Australia",
             "innings": [{"team": "England", "runs": 187, "balls": 120, "wkts": 5},
                         {"team": "Australia", "runs": 191, "balls": 119, "wkts": 7}],
             "bowl": [{"rc": 22}, {"rc": 49}]}
    result = settle_one(tip, [], [match], scorecard=lambda _: score)
    assert (result["status"], result["result_value"], result["pnl_u"]) == ("lost", 49, -1.0)


def test_first_innings_fancy_voids_on_dls_premium_uses_exchange_qualification():
    from value_bets.tips_settle import _match_total

    full = {"fmt": 1, "overs": 50, "bpo": 6, "dls": 1, "res": 0,
            "innings": [{"runs": 134, "balls": 246, "wkts": 5}, {"runs": 113, "balls": 246, "wkts": 5}]}
    assert _match_total(full, "first_innings_runs") == (None, True)
    assert _match_total(full, "first_innings_runs_premium") == (134, False)
    full["innings"][1]["balls"] = 156
    assert _match_total(full, "first_innings_runs_premium") == (None, True)


def test_opponent_quote_requires_one_verified_two_way_fixture():
    from value_bets.tips_settle import is_cashout_opponent

    tip = {"market": "match_winner", "team": "Adelaide Girls", "posted_at": "2026-11-29T06:36:01+00:00"}
    match = {"match_id": "1", "date": "2026-11-29", "team_a": "Adelaide Strikers Women",
             "team_b": "Hobart Hurricanes Women", "gender": "female", "match_type": "T20"}
    assert is_cashout_opponent(tip, "Hobart", [match])
    assert not is_cashout_opponent(tip, "Adelaide", [match])
    assert not is_cashout_opponent(tip, "Perth", [match])
    assert not is_cashout_opponent(tip, "Hobart", [{**match, "match_type": "Test"}])
    assert not is_cashout_opponent(tip, "Hobart", [{**match, "gender": "male"}])
    youth = {"market": "match_winner", "team": "India U19", "posted_at": "2026-11-08T08:00:00+00:00"}
    odi = {**match, "date": "2026-11-08", "team_a": "India U19", "team_b": "Pakistan U19", "gender": "male", "match_type": "ODI"}
    assert is_cashout_opponent(youth, "PAKU19", [odi])


def test_partnership_balls_settle_from_the_ball_tape_and_the_line():
    from value_bets.tips_settle import _stand_json, _stand_rows
    rows = [{"innings": "1", "seq": str(n), "legal": "1", "wicket": "1" if n in (10, 58) else "0"} for n in range(1, 61)]
    assert _stand_rows(rows, [{"balls": 60}]) == {"max": 48, "complete": True}  # stands of 10, 48 and 2 balls
    assert _stand_rows(rows, [{"balls": 70}])["complete"] is False
    doc = {"innings": [{"overs": [{"deliveries": [{"extras": {"wides": 1}}, {}, {"wickets": [{}]}, {}, {"extras": {"noballs": 1}}, {}]}]}]}
    assert _stand_json(doc) == {"max": 2, "complete": True}  # a wide and a no-ball are not legal balls: 2 before the wicket, 2 after
    tip = {**TIP, "market": "match_total_pship_balls", "text": "Highest Pship balls 47 Not", "line": 46.5, "side": "under", "team": "", "match_a": "North Stars", "match_b": "South"}
    score = {**card(innings("North Stars", 150), innings("South", 100)), "stand": {"max": 48, "complete": False}}
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (48, "lost")  # a 48 ball stand beats 46.5 whatever else is missing
    short = {**score, "stand": {"max": 40, "complete": False}}
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: short) is None
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**short, "stand": {"max": 40, "complete": True}})["status"] == "won"


def test_resulted_slips_are_records_and_a_receipt_of_an_announced_bet_is_not_a_second_play():
    from value_bets.tips_parse import announced_bundle, is_personal_slip
    from value_bets.tips_settle import duplicate_slips
    bet = "Western Province v Lions Ist Innings - Western Province Total Fours Over 11.5 Stakes 18655 1943 Stakes 20000"
    won = "SINGLE 8 Nov 2026, 18:49 WON Pakistan vs Sri Lanka linnings overs 0 to 10 - Sri Lanka total over 28.5 Total Odds 1.75 Stake 48855.13 You Won 85496.48"
    assert not is_personal_slip(bet) and is_personal_slip(won)
    assert [(p["team"], p["market"], p["inn"], p["line"]) for p in announced_bundle(bet)] == [("Western Province", "team_total_fours", 1, 11.5)]
    assert announced_bundle(won) == []
    fields = {"tipster_key": "edge", "side": "over", "line": 11.5, "team": "Western Province", "market": "team_total_fours", "inn": 1}
    fields.update(start_utc="2026-11-07T16:00:00Z", match_a="Western Province", match_b="Lions")
    slip = {**fields, "id": "b", "posted_at": "2026-11-07T17:28:00Z", "text": bet, "status": "open"}
    first = {**fields, "id": "a", "posted_at": "2026-11-07T16:04:00Z", "text": "WP Total Fours\nOver 11.5 ✅", "status": "won"}
    assert duplicate_slips([slip], [first, slip]) == ["b"]
    assert duplicate_slips([slip], [{**first, "start_utc": "2026-11-08T16:00:00Z"}]) == []
    assert duplicate_slips([slip], [{**first, "start_utc": None}]) == []
    assert duplicate_slips([slip], [{**first, "action": "lay"}]) == []
    assert duplicate_slips([slip], [slip]) == []  # no earlier announcement: the slip is the play


def test_a_slip_with_the_tipsters_own_play_in_the_text_is_only_that_play():
    from value_bets.tips_parse import announced_bundle, slip_caption
    ocr = "Select Match: All 1St Innings - Eastern Storm Stakes Total Fours Over 10.5 Odds:1.85 1st Innings - Eastern Storm Stakes Total Sixes Over 4.5 Odds:1.9"
    post = f"AUS 6 Over Runs\n\n48 Yes ✅\n\n{ocr}"
    assert slip_caption(post).startswith("AUS 6 Over Runs") and "Eastern" not in slip_caption(post)
    (only,) = announced_bundle(post)
    assert (only["team"], only["market"], only["line"]) == ("AUS", "overs_6", 47.5)  # the slip's fours and sixes are other bets
    assert [(p["market"], p["line"]) for p in announced_bundle(ocr)] == [("team_total_fours", 10.5), ("team_total_sixes", 4.5)]  # a bare slip is read bet by bet


def test_the_image_text_fills_in_what_the_tipsters_words_leave_out():
    from value_bets.tips_parse import announced_bundle
    post = "Total over 11.5 ✅\n\nSelect Match: All 1St Innings - Eastern Storm Stakes Total Fours Over 11.5 Odds:1.9 1st Innings - Eastern Storm Stakes Total Sixes Over 4.5"
    got = announced_bundle(post)
    assert [(p["team"], p["market"], p["inn"], p["line"]) for p in got] == [("Eastern Storm", "team_total_fours", 1, 11.5)]


def test_bowler_dots_count_only_legal_balls_with_nothing_charged_to_bowler():
    from value_bets.tips_settle import _max_bowler_dots

    def ball(bowler, runs=0, **extras):
        return {"bowler": bowler, "runs": {"batter": runs, "total": runs + sum(extras.values())}, "extras": extras}

    def tape(team, *deliveries, super_over=False):
        return {"team": team, "super_over": super_over, "overs": [{"deliveries": deliveries}]}

    doc = {"innings": [
        tape("North Stars", ball("A"), ball("A", byes=1), ball("A", legbyes=2), ball("A", wides=1),
             ball("A", noballs=1, legbyes=1), ball("A", 1), ball("A", penalty=5)),
        tape("South", ball("B"), ball("B")),
        tape("North Stars", ball("A")),
        tape("South", *(ball("B") for _ in range(6)), super_over=True),
    ]}
    assert _max_bowler_dots(doc) == 4  # A's zero-charge balls across both innings
    assert _max_bowler_dots({"innings": [tape("North Stars", ball(""))]}) is None

    tip = {**TIP, "market": "match_total_bowler_dots", "line": 11.5, "side": "under",
           "text": "Most dot balls by a bowler 12 Not", "match_a": "North Stars", "match_b": "South"}
    score = card(innings("North Stars", 150), innings("South", 155))
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: score) is None
    for actual, status in ((11, "won"), (12, "lost")):
        result = settle_one(tip, [], [MATCH], scorecard=lambda _, actual=actual: {**score, "bowler_dots": actual})
        assert (result["status"], result["result_value"]) == (status, actual)
    rain = card(innings("North Stars", 150, balls=90), innings("South", 80, balls=36), dls=1)
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**rain, "bowler_dots": 12})["status"] == "void"


def test_tied_two_way_match_voids_team_winner_and_any_prior_cashout():
    tip = {**TIP, "team": "North Stars Women", "market": "match_winner", "line": 0.5,
           "text": "North Stars Women laid @ 1.60"}
    tied = {**MATCH, "result": "tie", "match_type": "T20"}
    for cashout in (False, True):
        patch = settle_one(tip, [], [tied], cashout=cashout)
        assert (patch["status"], patch["pnl_u"], patch["result_value"]) == ("void", 0, None)
    assert settle_one(tip, [], [{**tied, "match_type": "Test"}], cashout=True) is None
    assert settle_one(tip, [], [{**tied, "result": "win", "winner": "South"}], cashout=True) is None


def test_player_performance_bet_settles_from_points_with_a_name_given_in_full():
    from value_bets.tips_parse import announced_bundle
    post = "PREMATCH BET FOR HOBARTvsRENEGADES:-\n\n● Nicola Carey PP 40.5 YES\nHALF STAKE\n\nShe bats, bowls and fields."
    (pick,) = announced_bundle(post)
    assert (pick["player_name"], pick["stat"], pick["side"], pick["line"], pick["units"]) == ("Nicola Carey", "points", "over", 40.5, 0.5)
    match = {"date": DAY, "team_a": "Hobart Hurricanes", "team_b": "Melbourne Renegades", "result": "win", "winner": "Melbourne Renegades", "gender": "female",
             "players": [{"player": "NJ Carey", "points": "102", "runs": "62", "wickets": "2"}, {"player": "NM Hancock", "points": "10"}]}
    tip = {"kind": "prop", "posted_at": f"{DAY}T04:00:00Z", "side": "over", "line": 40.5, "odds": 1.85, "units": 0.5, "action": "back", "text": post, **{k: pick[k] for k in ("player_name", "stat", "match_a", "match_b")}}
    got = settle_one(tip, [], [match])
    assert (got["result_value"], got["status"], got["pnl_u"]) == (102, "won", 0.425)  # 62 runs + 2 wickets x 20, half a unit at 1.85
    assert settle_one({**tip, "player_name": "Nina Smith"}, [], [match]) is None  # nobody of that name in the match


def test_whole_team_names_and_repeated_fixtures_for_match_winner():
    women = {"date": DAY, "team_a": "Hobart Hurricanes", "team_b": "Melbourne Renegades", "result": "win", "winner": "Melbourne Renegades", "gender": "female"}
    lay = _winner_tip("RENEGADES LAID AT 1.38 2 STAKES", market="match_winner", team="RENEGADES", side="under", action="lay", odds=1.38, units=2)
    assert settle_one(lay, [], [women])["status"] == "lost"  # a whole name that only the women's match fits is that match
    assert settle_one(_winner_tip("AUS Backed @ 2.0", market="match_winner", team="AUS", odds=2.0), [], [{**women, "team_a": "Australia", "team_b": "England"}]) is None  # a short code is the men's
    twice = [{"date": DAY, "team_a": "West Indies A", "team_b": "England A", "result": "win", "winner": "England A", "gender": "male"},
             {"date": "2026-11-30", "team_a": "West Indies A", "team_b": "England A", "result": "win", "winner": "England A", "gender": "male"}]
    laid = _winner_tip("West Indies A LAID AT 1.8", market="match_winner", team="West Indies A", side="under", action="lay", odds=1.8, units=1)
    assert settle_one(laid, [], twice)["status"] == "won"  # England A won both: the lay won whichever one it was


def test_total_match_overs_counts_legal_balls_and_boundary_at_315():
    test = {**MATCH, "match_type": "Test", "team_a": "South Africa", "team_b": "Bangladesh", "result": "win", "winner": "South Africa"}

    def total(balls):
        return {"innings": [innings("South Africa", 400, balls=balls // 2, wkts=10), innings("Bangladesh", 200, balls=balls - balls // 2, wkts=10)],
                "fmt": 2, "overs": 0, "bpo": 6, "winner": "South Africa", "res": 0, "dls": 0, "days": 5}
    under = {**TIP, "market": "match_total_overs", "text": "SA v BAN 1st Test Total Match Overs 315 Not", "line": 314.5, "side": "under", "team": "", "match_a": "South Africa", "match_b": "Bangladesh"}
    got = settle_one(under, [], [test], scorecard=lambda _: total(1695))  # 282 overs 3 balls
    assert (got["result_value"], got["status"]) == (282, "won")
    assert settle_one(under, [], [test], scorecard=lambda _: total(1889))["status"] == "won"  # 314 overs 5 balls is still under 315
    assert settle_one(under, [], [test], scorecard=lambda _: total(1890))["status"] == "lost"  # exactly 315 overs
    over = {**under, "side": "over", "text": "Total Match Overs 315 Yes"}
    assert settle_one(over, [], [test], scorecard=lambda _: total(1890))["status"] == "won"


def test_youth_team_line_without_a_scope_settles_on_that_side():
    match = {**MATCH, "team_a": "Sri Lanka U19", "team_b": "Bangladesh U19", "gender": "male", "result": "win", "winner": "Bangladesh U19"}
    tip = {**TIP, "market": "Bangladesh U19", "team": "Bangladesh U19", "text": "Bangladesh U19 over 241 backed with 5 points", "line": 241.0, "side": "over", "units": 5,
           "match_a": "Sri Lanka U19", "match_b": "Bangladesh U19"}
    score = card(innings("Sri Lanka U19", 200), innings("Bangladesh U19", 245), winner="Bangladesh U19")
    got = settle_one(tip, [], [match], scorecard=lambda _: score)
    assert got and (got["result_value"], got["status"]) == (245, "won")


def test_six_hitters_count_different_batters():
    tip = {**TIP, "market": "match_total_six_hitters", "text": "Total Match Six Hitters 4 Yes", "line": 3.5, "side": "over", "team": "", "match_a": "North Stars", "match_b": "South"}
    score = {**card(innings("North Stars", 150), innings("South", 100)), "six_hitters": 4}
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: score)["status"] == "won"
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**score, "six_hitters": 3})["status"] == "lost"
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: {**score, "six_hitters": None}) is None


def test_fall_of_wicket_runs_uses_the_score_at_that_wicket():
    north = {**innings("North Stars", 150), "fow": [10, 40, 90, 113, 140]}
    short = {**innings("South", 60), "fow": [5, 20]}
    tip = {**TIP, "market": "fow_4", "team": "North Stars", "text": "North Stars Fall of 4 wicket Runs 115 Not", "line": 114.5, "side": "under", "match_a": "North Stars", "match_b": "South"}
    score = card(north, short)
    got = settle_one(tip, [], [MATCH], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["market"]) == (113, "won", "fow_4")
    assert settle_one({**tip, "line": 112.5}, [], [MATCH], scorecard=lambda _: score)["status"] == "lost"
    got = settle_one({**tip, "team": "South", "text": "South Fall of 4 wicket Runs 115 Not"}, [], [MATCH], scorecard=lambda _: score)  # only two wickets fell: the final total of 60 counts
    assert (got["result_value"], got["status"]) == (60, "won")


def test_reread_keeps_the_odds_already_on_the_row():
    from value_bets.tips_settle import reread

    tip = {"id": "x:1", "status": "open", "kind": "fancy", "side": "over", "line": 64.5, "team": "ENG L", "market": "overs_10", "inn": 0, "odds": 2.0, "units": 1,
           "text": "England A 10 Over Runs 65 Yes", "match_a": "England A", "match_b": "West Indies A"}
    got = reread(tip)
    assert got is None or got["odds"] == 2.0


def test_reread_does_not_clobber_the_second_play_of_a_multi_bet_post():
    from value_bets.tips_settle import reread

    tip = {"id": "tg:1:693#2", "source": "telegram", "status": "open", "kind": "fancy", "side": "under", "line": 335.5,
           "team": "AUS W", "market": "overs_50_bf", "inn": 0, "odds": 2.0, "units": 2.5, "text": "AUS W 50 Over Runs 336 Not"}
    assert reread(tip) is None


def test_reread_does_not_reparse_a_structured_sheet_pick_from_its_synthetic_text():
    from value_bets.tips_settle import reread

    tip = {"id": "sheet:edgegod:20261216:157b3ce96756", "source": "sheet", "status": "open", "kind": "fancy",
           "side": "over", "line": 328.5, "team": "", "market": "match_total_runs", "inn": 0, "odds": 1.82, "units": 1.5,
           "text": "Gulf Giants vs Abu Dhabi Knight Riders\nTotal Runs 328.5 @ 1.82 · 1.5u"}
    assert reread(tip) is None


def test_dismissals_count_every_wicket_of_the_match():
    tip = {**TIP, "market": "match_total_dismissals", "text": "Total dismissals OVER 13.5", "line": 13.5, "side": "over", "team": "", "match_a": "North Stars", "match_b": "South"}
    score = card(innings("North Stars", 150, wkts=8), innings("South", 100, wkts=6))
    assert settle_one(tip, [], [MATCH], scorecard=lambda _: score)["status"] == "won"
    assert settle_one({**tip, "line": 14.5}, [], [MATCH], scorecard=lambda _: score)["status"] == "lost"


def test_parlay_books_one_stake_and_reprices_neutral_legs(monkeypatch):
    from value_bets import tips_settle

    def grade(leg, *args, **kwargs):
        return {"status": leg["test_status"]} if leg["test_status"] else None

    monkeypatch.setattr(tips_settle, "settle_one", grade)
    ticket = {"posted_at": "2026-12-01T00:00:00Z", "units": 2, "odds": 3.2}

    def result(*statuses):
        legs = [{"odds": price, "test_status": status} for price, status in zip((1.5, 2), statuses, strict=True)]
        patch = tips_settle.settle_parlay({**ticket, "legs": legs}, [], [])
        return (patch["status"], patch["pnl_u"]) if patch else None

    assert result("won", "won") == ("won", 4.4)
    assert result("won", "void") == ("won", 1.0)
    assert result("push", "void") == ("push", 0.0)
    assert result("void", "void") == ("void", 0.0)
    assert result("lost", None) == ("lost", -2.0)
    assert result("won", None) is None

    # a slip that priced only the whole ticket: full price when every leg wins; a reduced ticket cannot be priced, so the stake comes back
    def unpriced(*statuses):
        patch = tips_settle.settle_parlay({**ticket, "legs": [{"odds": None, "test_status": s} for s in statuses]}, [], [])
        return patch["status"], patch["pnl_u"]

    assert unpriced("won", "won") == ("won", 4.4)
    assert unpriced("won", "void") == ("void", 0.0)
    assert unpriced("won", "lost") == ("lost", -2.0)


def test_first_innings_top_score_uses_only_first_innings():
    from value_bets.tips_settle import _match_total

    score = {"fmt": 2, "res": 0, "innings": [{"bat": {"a": {"r": 49}, "b": {"r": 50}}}, {"bat": {"c": {"r": 90}}}]}
    assert _match_total(score, "first_innings_top_score", 49.5) == (50, False)
    score["innings"][0].pop("bat")
    assert _match_total(score, "first_innings_top_score", 49.5) == (None, False)


def test_a_side_name_never_matches_the_senior_team():
    from value_bets.tips_settle import _team_match

    assert _team_match("AFRICA A", ("South Africa", "Bangladesh"), False) is None
    assert _team_match("SA A", ("South Africa", "Bangladesh"), False) is None
    assert _team_match("AFRICA A", ("South Africa A", "England A"), False) == "South Africa A"
    assert _team_match("ENG A", ("South Africa A", "England Lions"), False) == "England Lions"
    assert _team_match("South Africa", ("South Africa", "Bangladesh"), False) == "South Africa"


def test_same_side_quote_spells_the_entry_team_differently():
    from value_bets.tips_settle import is_cashout_opponent

    tip = {"market": "match_winner", "team": "AFRICA A", "posted_at": "2026-12-01T11:44:20+00:00"}
    match = {"match_id": "1", "date": "2026-12-01", "team_a": "England A", "team_b": "South Africa A",
             "gender": "male", "match_type": "ODI"}
    assert is_cashout_opponent(tip, "SA A", [match], same=True)
    assert not is_cashout_opponent(tip, "SA A", [match])
    assert is_cashout_opponent(tip, "ENG A", [match])
    assert not is_cashout_opponent(tip, "ENG A", [match], same=True)


def test_banglamong_is_bangladesh():
    from value_bets.tips_settle import _team_match

    for name in ("BANGLAMONG", "Banglamongs", "banglamong"):
        assert _team_match(name, ("South Africa", "Bangladesh"), False) == "Bangladesh", name
    assert _team_match("BANGLAMONG", ("South Africa", "Pakistan"), False) is None


def test_balls_faced_prop_grades_from_the_players_row():
    p = PlayerPerf("m", DAY, "MK Lomror", player_id="player", runs=13, balls=16).row()
    tip = {**TIP, "kind": "prop", "text": "Mahipal Lomror To Face Over 16.5 Balls", "player_name": "Mahipal Lomror", "stat": "balls", "line": 16.5, "side": "over"}
    got = settle_one(tip, [], [{**MATCH, "players": [p]}])
    assert (got["result_value"], got["status"]) == (16, "lost")
    unused = PlayerPerf("m", DAY, "MK Lomror", player_id="player").row()
    assert settle_one(tip, [], [{**MATCH, "players": [unused]}])["status"] == "void"  # never faced a ball


def test_a_misspelt_opponent_still_finds_the_match():
    match = {**MATCH, "team_a": "Delhi", "team_b": "Vidarbha"}
    tip = {**TIP, "team": "Delhi", "market": "team_total_fours", "line": 16.5, "side": "under", "text": "Delhi fours under 16.5", "match_a": "Delhi", "match_b": "Vidharbha", "match_key": "Delhi vs Vidharbha"}
    score = card(innings("Delhi", 150, f4=14), innings("Vidarbha", 151))
    got = settle_one(tip, [], [match], scorecard=lambda _: score)
    assert (got["result_value"], got["status"]) == (14, "won")


def test_archive_is_stale_only_while_older_than_match_data_it_lacks(tmp_path: Path):
    data = tmp_path / "data"
    Store(data).upsert([MatchRecord("123", DAY, "T20", team_a="North", team_b="South", source="cricsheet")])
    archive = tmp_path / "base.zip"
    with ZipFile(archive, "w") as z:
        z.writestr("999.json", "{}")
    today = date.fromisoformat(DAY)
    os.utime(archive, (0, 0))
    assert archive_stale(archive, data, today)
    os.utime(archive)  # fetched after the data landed: ask again only when new data arrives
    assert not archive_stale(archive, data, today)
    with ZipFile(archive, "w") as z:
        z.writestr("123.json", "{}")
    os.utime(archive, (0, 0))
    assert not archive_stale(archive, data, today)


def test_player_names_in_capitals_and_one_letter_off_still_find_the_player():
    from value_bets.tips_settle import _player
    match = {"players": [{"player": "Nazmul Hossain Shanto", "player_id": "a"}, {"player": "J Overton", "player_id": "b"}, {"player": "SM Curran", "player_id": "c"}, {"player": "TK Curran", "player_id": "d"}]}
    assert _player(match, "N H SHANTO", "")["player_id"] == "a"
    assert _player(match, "JAMIE OVERTON", "")["player_id"] == "b"
    assert _player(match, "SAM CURRAN", "")["player_id"] == "c"  # the first initial tells the two Currans apart
    assert _player(match, "SAM CURRUN", "")["player_id"] == "c"  # a typo, one letter off
    assert _player(match, "TOM CURRUN", "")["player_id"] == "d"
    assert _player(match, "JAMES OVERTON", "")["player_id"] == "b"  # first initial J, surname exact
    assert _player(match, "RAJ OVERTON", "") is None  # wrong first initial
    assert _player(match, "SAM CURRYN", "")["player_id"] == "c"
    assert _player({"players": [{"player": "A Khan"}, {"player": "A Kahn"}]}, "ALI KHAN", "")["player"] == "A Khan"  # exact beats one letter off
    assert _player({"players": [{"player": "A Khan"}, {"player": "A Khan"}]}, "ALI KHAN", "") is None  # two players: no guess


def test_surname_alone_finds_the_one_player_with_it():
    """"Pretorius Over 30.5" names the player by surname only; the scorecard has "LG Pretorius"."""
    match = {"players": [{"player": "LG Pretorius", "runs": "124"}, {"player": "T Stubbs", "runs": "136"}, {"player": "Q de Kock", "runs": "3"}]}
    assert tips_settle._player(match, "Pretorius", "")["runs"] == "124"
    assert tips_settle._player(match, "Stubbs", "")["runs"] == "136"
    assert tips_settle._player(match, "Ngidi", "") is None
    twin = {"players": [{"player": "A Khan", "runs": "1"}, {"player": "B Khan", "runs": "2"}]}
    assert tips_settle._player(twin, "Khan", "") is None  # two players with the surname: never a guess


def test_prop_on_a_player_in_neither_xi_is_void():
    """Both XIs listed and nobody has the name: the player did not play, so the book voids it. A misspelt name of a player who did play must not void."""
    xi = [{"player": f"A{i} Smith{i}", "player_id": f"p{i}", "runs": "10", "balls": "9"} for i in range(22)] + [{"player": "K Rabada", "player_id": "r", "runs": "7", "balls": "6"}]
    match = {**MATCH, "players": xi}
    tip = {**TIP, "kind": "prop", "player_name": "Ngidi", "stat": "runs", "match_a": "North Stars", "match_b": "South", "text": "Ngidi over 1.5 runs"}
    got = tips_settle.settle_one(tip, [], [match])
    assert (got["status"], got["pnl_u"]) == ("void", 0)
    near = {**tip, "player_name": "Rabda"}
    assert (tips_settle.settle_one(near, [], [match]) or {}).get("status") != "void"
    short = {**MATCH, "players": xi[:5]}
    assert tips_settle.settle_one(tip, [], [short]) is None  # squads not listed: unknown, not void


def test_a_franchise_sharing_a_word_with_a_country_is_not_that_country():
    from value_bets.tips_settle import _team_match

    sides = ("Canada", "United Arab Emirates")
    assert _team_match("MI Emirates Total", sides, False) is None  # MI Emirates (ILT20) is not the national side
    assert _team_match("MI Emirates", sides, False) is None
    assert _team_match("UAE", sides, False) == "United Arab Emirates"
    assert _team_match("United Arab Emirates", sides, False) == "United Arab Emirates"
    assert _team_match("South Africa Women", ("South Africa Women", "India Women"), True) == "South Africa Women"


def test_loss_removal_grades_only_the_protected_outcome_and_accepts_late_ingest():
    from value_bets.tips_settle import loss_removal_grade

    entry = {"id": "tg:example:3", "source": "telegram", "tipster_key": "example", "kind": "fancy",
             "market": "match_winner", "team": "Otago", "action": "lay", "side": "under", "line": 0.5, "posted_at": f"{DAY}T08:00:00Z"}
    reply = {"id": "tg:example:4", "source": "telegram", "tipster_key": "example", "parent_id": entry["id"],
             "posted_at": f"{DAY}T09:00:00Z", "team": "Wellington", "odds": 1.65,
             "text": "Loss removed Wellington 1.65", "match_a": "Otago", "match_b": "Wellington",
             "start_utc": f"{DAY}T08:30:00Z"}
    match = {"match_id": "synthetic-1", "date": DAY, "team_a": "Otago", "team_b": "Wellington",
             "gender": "male", "match_type": "T20", "result": "win"}
    lost = {"status": "lost", "pnl_u": -1.0, "result_value": 1, "settled_at": f"{DAY}T11:00:00Z",
            "match_a": "Otago", "match_b": "Wellington"}
    won = {**lost, "status": "won", "pnl_u": 2.0, "result_value": 0}
    assert loss_removal_grade(entry, lost, [reply], [match]) == {**lost, "status": "push", "pnl_u": 0.0}
    assert loss_removal_grade({**entry, **lost}, lost, [reply, reply], [match]) == {**lost, "status": "push", "pnl_u": 0.0}
    assert loss_removal_grade(entry, won, [reply], [match]) == {**won, "status": "unsettled", "pnl_u": None}
    # Lay 5 liability at 1.9 wins 5 / 0.9 = 5.5556; the hedge lays 5 at 1.34, costing 5 * 0.34 = 1.7.
    priced = {**entry, "odds": 1.9, "units": 5, "liability_u": 5}
    short = {**reply, "odds": 1.34, "text": "Loss removed Wellington 1.34"}
    assert loss_removal_grade(priced, won, [short], [match]) == {**won, "status": "won", "pnl_u": 3.8556}
    # Back 5 at 2.5 wins 7.5; backing the opponent at 2.0 with 5 / 1.0 = 5 covers the stake.
    backed = {**entry, "action": "back", "side": "over", "odds": 2.5, "units": 5}
    even = {**reply, "odds": 2.0, "text": "Loss removed Wellington 2.0"}
    assert loss_removal_grade(backed, won, [even], [match]) == {**won, "status": "won", "pnl_u": 2.5}
    assert loss_removal_grade(entry, {**lost, "status": "void"}, [reply], [match]) is None
    assert loss_removal_grade(entry, lost, [{**reply, "posted_at": lost["settled_at"]}], [match]) is None
    assert loss_removal_grade(entry, lost, [{**reply, "id": "tg:other:4"}], [match]) is None
    assert loss_removal_grade(entry, lost, [{**reply, "tipster_key": "other"}], [match]) is None
    assert loss_removal_grade(entry, lost, [{**reply, "team": "Otago"}], [match]) is None
    assert loss_removal_grade(entry, lost, [reply], [{**match, "match_type": "Test"}]) is None
    other = {**match, "match_id": "synthetic-2", "team_b": "Canterbury"}
    assert loss_removal_grade(entry, lost, [reply], [match, other]) is None
    different = {**reply, "id": "tg:example:5", "odds": 1.8, "text": "Loss removed Wellington 1.8"}
    assert loss_removal_grade(entry, lost, [reply, different], [match]) == {**lost, "status": "unsettled", "pnl_u": None}
    assert loss_removal_grade(entry, lost, [reply], [match, {**match, "match_id": "synthetic-3"}]) is None


def test_settler_updates_original_loss_but_not_an_already_closed_position(tmp_path: Path):
    store = Store(tmp_path)
    store.upsert([MatchRecord("synthetic", DAY, "T20", gender="male", team_a="Otago", team_b="Wellington",
                              result="win", winner="Otago")])
    tip = {**TIP, "id": "tg:demo:7", "tipster_key": "demo", "source": "telegram", "market": "match_winner",
           "team": "Otago", "line": 0.5, "action": "lay", "side": "under", "text": "Otago laid @ 1.80"}
    reply = {"id": "tg:demo:9", "tipster_key": "demo", "source": "telegram", "parent_id": tip["id"],
             "posted_at": f"{DAY}T09:00:00Z", "team": "Wellington", "odds": 1.65,
             "text": "Loss removed Wellington 1.65", "match_a": "Otago", "match_b": "Wellington",
             "start_utc": f"{DAY}T08:30:00Z"}
    replies = {tip["id"]: [reply]}
    archive = tmp_path / "archive"
    [(tid, patch)] = list(settlement_patches([tip], archive, tmp_path, loss_replies=replies))
    assert (tid, patch["status"], patch["result_value"], patch["pnl_u"]) == (tip["id"], "push", 1, 0)
    before = f"{DAY}T11:00:00Z"
    lost = {**tip, "status": "lost", "result_value": 1, "pnl_u": -2, "settled_at": before}
    [(tid, patch)] = list(settlement_patches([lost], archive, tmp_path, loss_replies=replies, already_graded={tip["id"]}))
    assert (tid, patch["status"], patch["settled_at"]) == (tip["id"], "push", before)
    closed = {**lost, "result_value": None}
    assert list(settlement_patches([closed], archive, tmp_path, loss_replies=replies, already_graded={tip["id"]})) == []



def test_loss_removal_requires_current_inplay_snapshot_after_the_reply():
    from value_bets.tips_settle import loss_removal_live_proof
    from value_bets.util import parse_ts

    tip = {"team": "Otago", "market": "match_winner", "posted_at": f"{DAY}T08:00:00Z"}
    card = {"id": "synthetic", "status": "live", "inplayPriced": True, "fmt": "T20",
            "start": f"{DAY}T08:30:00Z", "teams": [{"name": "Otago"}, {"name": "Wellington"}]}
    reply = f"{DAY}T09:00:00Z"
    fresh = f"{DAY}T09:00:30Z"
    now = parse_ts(f"{DAY}T09:00:35Z")
    verify = loss_removal_live_proof
    assert verify(tip, "Wellington", reply, {"asOf": fresh, "matches": [card]}, now)["a"] == "Otago"
    for stale in (
        {"asOf": f"{DAY}T08:59:59Z", "matches": [card]},
        {"asOf": f"{DAY}T09:02:01Z", "matches": [card]},
        {"asOf": fresh, "matches": [{**card, "stale": True}]},
        {"asOf": fresh, "matches": [{**card, "inplayPriced": False}]},
        {"asOf": fresh, "matches": [{**card, "status": "final"}]},
    ):
        assert verify(tip, "Wellington", reply, stale, now) is None
    other = {**card, "id": "synthetic-2"}
    assert verify(tip, "Wellington", reply, {"asOf": fresh, "matches": [card, other]}, now) is None


def test_a_shared_nickname_or_city_is_not_the_same_franchise():
    """A tip on one franchise must not be graded on another league's side of the same nickname."""
    other = ("Majees Titans", "Yalla Shabab Giants")
    assert tips_settle._team_match("Gulf Giants", other, False) is None
    assert tips_settle._team_match("Gujarat Giants", ("Desert Vipers", "Gulf Giants"), False) is None
    assert tips_settle._team_match("Trinbago Knight Riders", ("Abu Dhabi Knight Riders", "Gulf Giants"), False) is None
    assert tips_settle._team_match("Sydney Thunder", ("Sydney Sixers", "Perth Scorchers"), False) is None
    assert tips_settle._team_match("Gulf Giants", ("Desert Vipers", "Gulf Giants"), False) == "Gulf Giants"
    assert tips_settle._team_match("Giants", ("Desert Vipers", "Gulf Giants"), False) == "Gulf Giants"
    assert tips_settle._team_match("Sharjah Warriors", ("Sharjah Warriorz", "Gulf Giants"), False) == "Sharjah Warriorz"
    assert tips_settle._team_match("Royal Champs", ("Royal Desert Champions", "Gulf Giants"), False) == "Royal Desert Champions"


def test_sydney_city_token_links_only_when_one_side_in_the_fixture_carries_it():
    """UNSCOPED_GEOGRAPHY blocks a global Sydney→Sixers alias; the opponent in the fixture disambiguates."""
    bbl = ("Brisbane Heat", "Sydney Sixers")
    derby = ("Sydney Thunder", "Sydney Sixers")
    assert tips_settle._team_match("Sydney", bbl, False) == "Sydney Sixers"
    assert tips_settle._team_match("Sydney", derby, False) is None
    assert tips_settle._team_match("Sydney", ("Melbourne Stars", "Perth Scorchers"), False) is None
    tip = {**TIP, "kind": "fancy", "market": "team_total_runs", "team": "Sydney", "side": "over", "line": 176.5,
           "match_a": "Sydney", "match_b": "heat", "text": "Sydney fours under 14.5"}
    m = {"date": DAY, "team_a": "Brisbane Heat", "team_b": "Sydney Sixers", "result": "win", "winner": "Sydney Sixers",
         "gender": "male", "match_type": "T20", "match_id": "crex-heat-sixers"}
    score = card(innings("Brisbane Heat", 150), innings("Sydney Sixers", 182))
    got = settle_one(tip, [], [m], scorecard=lambda _: score)
    assert (got["status"], got["result_value"], got["match_key"]) == ("won", 182, "Brisbane Heat vs Sydney Sixers")
    alone = {**tip, "match_a": "", "match_b": "", "match_key": "", "text": "Sydney over 177 backed with 5 points"}
    assert settle_one(alone, [], [m], scorecard=lambda _: score)["status"] == "won"
    # Two fixtures that day each have one Sydney side: no unique grade
    other = {**m, "match_id": "crex-stars-thunder", "team_a": "Melbourne Stars", "team_b": "Sydney Thunder",
             "winner": "Sydney Thunder"}
    other_score = card(innings("Melbourne Stars", 140), innings("Sydney Thunder", 141))
    assert settle_one(alone, [], [m, other],
                      scorecard=lambda row: score if row["match_id"] == m["match_id"] else other_score) is None


def test_shield_association_codes_resolve_saca_vs_waca():
    """SACA/WACA are association codes, not SAME_SIDE aliases (SA alone is South Africa)."""
    sides = ("South Australia", "Western Australia")
    assert tips_settle._team_match("SACA", sides, False) == "South Australia"
    assert tips_settle._team_match("WACA", sides, False) == "Western Australia"
    tip = {**TIP, "kind": "fancy", "market": "match_total_fours", "team": "", "side": "over", "line": 56.5,
           "match_a": "SACA", "match_b": "WACA", "match_key": "SACA vs WACA", "text": "SACA v WACA Total Match Fours 57 Yes"}
    m = {"date": DAY, "team_a": "South Australia", "team_b": "Western Australia", "result": "win",
         "winner": "Western Australia", "gender": "male", "match_type": "List A", "match_id": "crex-sa-wa"}
    score = card(innings("South Australia", 250, f4=20, f6=4), innings("Western Australia", 251, f4=22, f6=5))
    got = settle_one(tip, [], [m], scorecard=lambda _: score)
    assert (got["status"], got["result_value"], got["match_key"]) == ("lost", 42, "South Australia vs Western Australia")


def test_short_country_code_in_any_case_names_the_match_and_a_washout_voids():
    # "Ban vs Africa": the channel wrote the code in title case; a full-match team total in a game washed out after 5.1 overs is void
    washed = {"date": "2026-12-13", "team_a": "South Africa", "team_b": "Bangladesh", "result": "no result", "gender": "male", "match_type": "T20",
              "match_id": "crex-ban-vs-sa-x", "source": "crex", "innings": [{"team": "Bangladesh", "runs": 32, "balls": 31, "wickets": 5}, {"team": "South Africa", "runs": 0, "balls": 0, "wickets": 0}], "players": []}
    tip = {"kind": "fancy", "posted_at": "2026-12-13T15:36:50Z", "side": "over", "line": 7.5, "odds": 1.8, "units": 1, "text": "Bangladesh sixes over 7.5",
           "match_key": "Ban vs Africa", "match_a": "Ban", "match_b": "Africa", "team": "Bangladesh", "market": "team_total_sixes", "inn": 0}
    got = settle_one(tip, [], [washed], scorecard=lambda m: _scorecard(m, [], None))
    assert (got["status"], got["pnl_u"], got["match_a"], got["match_b"]) == ("void", 0.0, "South Africa", "Bangladesh")


def test_a_side_saved_by_its_first_word_is_read_as_the_team_the_bet_names():
    """Dec 14: Rocking's "Mi emirates sixes under 9.5" was saved as "Mi vs Dubai capitals"; Mi is also Mumbai Indians, so the match was never found."""
    m = {"date": DAY, "team_a": "MI Emirates", "team_b": "Dubai Capitals", "result": "win", "winner": "Dubai Capitals", "gender": "male"}
    tip = {**TIP, "kind": "fancy", "market": "team_total_sixes", "team": "Mi emirates", "side": "under", "line": 9.5, "match_a": "Mi", "match_b": "Dubai capitals",
           "text": "Mi emirates sixes under 9.5"}
    score = card(innings("MI Emirates", 150, f4=12, f6=4), innings("Dubai Capitals", 151, f4=10, f6=7))
    got = settle_one(tip, [], [m], scorecard=lambda _: score)
    assert (got["result_value"], got["status"], got["match_key"]) == (4, "won", "MI Emirates vs Dubai Capitals")


def test_source_codes_settle_the_stuck_edgegod_tips():
    """Production tips from 2026-12-12/14/15 that never linked (sheet:edgegod): the source's own codes for the fixture
    (crex-brh-vs-sys-…, crex-asm-vs-ker-…) name the match, so the tip grades against the card the store holds."""
    sixers = {"date": "2026-12-15", "team_a": "Brisbane Heat", "team_b": "Sydney Sixers", "result": "win", "winner": "Sydney Sixers",
              "gender": "male", "match_type": "T20",
              "match_id": "crex-brh-vs-sys-2nd-t20-big-bash-league-2026-27-match-updates-1302"}
    bbl = card(innings("Sydney Sixers", 225, balls=120, wkts=4), innings("Brisbane Heat", 169, balls=112, wkts=10))
    over_sixers = {"kind": "fancy", "posted_at": "2026-12-15T12:00:00Z", "side": "over", "line": 178.5, "odds": 1.85, "units": 1.5,
                   "match_key": "SYS vs BRH", "match_a": "SYS", "match_b": "BRH", "team": "Sydney Sixers", "market": "overs_20", "inn": 0,
                   "text": "SYS vs BRH\nSydney Sixers 20 Over Runs o178.5 @ 1.85"}
    got = settle_one(over_sixers, [], [sixers], scorecard=lambda _: bbl)
    assert (got["status"], got["result_value"], got["match_key"]) == ("won", 225, "Brisbane Heat vs Sydney Sixers")
    over_heat = {**over_sixers, "line": 162.5, "team": "Brisbane Heat"}
    assert settle_one(over_heat, [], [sixers], scorecard=lambda _: bbl)["result_value"] == 169
    # The same codes in the other order, and against a day with a second fixture: still one match.
    other = {**sixers, "match_id": "crex-sta-vs-thu-3rd-t20-big-bash-league-2026-27-x",
             "team_a": "Melbourne Stars", "team_b": "Sydney Thunder", "winner": "Sydney Thunder"}
    assert settle_one(over_sixers, [], [sixers, other], scorecard=lambda m: bbl if m is sixers else None)["result_value"] == 225

    hazare = {"date": "2026-12-14", "team_a": "Assam", "team_b": "Kerala", "result": "win", "winner": "Kerala",
              "gender": "male", "match_type": "List A",
              "match_id": "crex-asm-vs-ker-4th-list-a-vijay-hazare-trophy-elite-2026-27-match-updates-141J"}
    fifty = {**card(innings("Kerala", 283, balls=300, wkts=10), innings("Assam", 256, balls=297, wkts=10), winner="Kerala"), "fmt": 1, "overs": 50}
    kerala = {"kind": "fancy", "posted_at": "2026-12-14T12:00:00Z", "side": "over", "line": 330.5, "odds": 1.85, "units": 1.5,
              "match_key": "KER vs ASM", "match_a": "KER", "match_b": "ASM", "team": "Kerala", "market": "overs_50", "inn": 0,
              "text": "KER vs ASM\nKerala 50 Over Runs o330.5 @ 1.85"}
    got = settle_one(kerala, [], [hazare], scorecard=lambda _: fifty)
    assert (got["status"], got["result_value"]) == ("lost", 283)


def test_franchise_codes_settle_the_bbl_fixture_with_no_source_label():
    """MLR vs PRS on 2026-12-12 is a cricsheet fixture, so no source address carries its codes: the code table names it."""
    renegades = {"date": "2026-12-12", "team_a": "Melbourne Renegades", "team_b": "Perth Scorchers", "result": "win",
                 "winner": "Perth Scorchers", "gender": "male", "match_type": "T20", "match_id": "1545498", "source": "cricsheet",
                 "players": [{"player": "AJ Turner", "player_id": "ff1e12a0", "runs": "63", "balls": "35", "fours": "5", "sixes": "4"},
                             {"player": "W Sutherland", "player_id": "bc2d4f2e", "runs": "40", "balls": "27", "fours": "4", "sixes": "2"}]}
    bbl = card(innings("Melbourne Renegades", 163, balls=120, wkts=6), innings("Perth Scorchers", 164, balls=105, wkts=6), winner="Perth Scorchers")
    total = {"kind": "fancy", "posted_at": "2026-12-12T12:00:00Z", "side": "over", "line": 342.5, "odds": 1.85, "units": 1.5,
             "match_key": "MLR vs PRS", "match_a": "MLR", "match_b": "PRS", "team": "", "market": "match_total_runs", "inn": 0,
             "text": "MLR vs PRS\nTotal Match Runs o342.5 @ 1.85"}
    got = settle_one(total, [], [renegades], scorecard=lambda _: bbl)
    assert (got["status"], got["result_value"], got["match_key"]) == ("lost", 327, "Melbourne Renegades vs Perth Scorchers")
    prop = {"kind": "prop", "posted_at": "2026-12-12T12:00:00Z", "side": "over", "line": 21.5, "odds": 1.85, "units": 1.5,
            "match_key": "MLR vs PRS", "match_a": "MLR", "match_b": "PRS", "player_name": "A Tuner", "stat": "runs", "inn": 0,
            "text": "MLR vs PRS\nA Tuner o21.5 runs @ 1.85"}
    got = settle_one(prop, [], [renegades], scorecard=lambda _: bbl)
    assert (got["status"], got["result_value"], got["player_name"]) == ("won", 63, "AJ Turner")


def test_misspelt_srilanka_settles_the_match_winner():
    """sheet:edgegod:20261213 wrote the side as "SrilLanka": Sri Lanka won, and the tip must grade won, not stay open."""
    india = {"date": "2026-12-13", "team_a": "India", "team_b": "Sri Lanka", "result": "win", "winner": "Sri Lanka",
             "gender": "male", "match_type": "ODI", "match_id": "1529235", "source": "cricsheet"}
    tip = {"kind": "fancy", "posted_at": "2026-12-13T12:00:00Z", "side": "over", "line": 0.5, "odds": 1.85, "units": 1.5,
           "match_key": "IND vs SL", "match_a": "IND", "match_b": "SL", "team": "SrilLanka", "market": "match_winner", "inn": 0,
           "text": "IND vs SL\nSrilLanka to win @ 1.85"}
    got = settle_one(tip, [], [india])
    assert (got["status"], got["result_value"]) == ("won", 1)


def _sched(**kw):
    row = {"start_utc": "2026-12-15T08:00Z", "match_id": "eag-v-tus", "format": "T20", "gender": "male", "team_a": "Eagles", "team_b": "Tuskers", "status": "Live", "result": ""}
    return {**row, **kw}


def _open_tip(**kw):
    return {"id": "t1", "status": "open", "kind": "prop", "market": "player_runs", "match_a": "Eagles", "match_b": "Tuskers", "start_utc": "2026-12-15T08:00:00Z",
            "posted_at": "2026-12-15T07:00:00Z", **kw}


def test_a_tip_open_six_hours_after_its_fixture_ended_is_listed_by_the_end_not_the_post_time():
    from datetime import datetime, timezone

    from value_bets.tips_settle import open_after_end

    now = datetime(2026, 12, 15, 20, 0, tzinfo=timezone.utc)
    done = _sched(status="Completed", result="Eagles won by 5 runs")
    late, _ = open_after_end([_open_tip()], [done], now, {"eag-v-tus": "2026-12-15T13:30:00Z"})   # result first seen 6.5 h ago
    assert [(x["match"], x["hours_after_end"], x["market"]) for x in late] == [("Eagles v Tuskers", 6.5, "player_runs")]
    assert open_after_end([_open_tip()], [done], now, {"eag-v-tus": "2026-12-15T14:30:00Z"})[0] == []  # 5.5 h: settlement still has time
    # posted three days ago, but its (Test) fixture ended only 2 h ago: not late (the old open_over_48h clock would count it)
    test = _sched(format="Test", start_utc="2026-12-12T04:00Z", status="Completed", result="Eagles won by an innings")
    tip = _open_tip(start_utc="", posted_at="2026-12-12T03:00:00Z")
    assert open_after_end([tip], [test], now, {"eag-v-tus": "2026-12-15T18:00:00Z"})[0] == []


def test_a_tip_whose_match_is_still_in_play_is_not_listed_until_the_format_cannot_last_longer():
    from datetime import datetime, timezone

    from value_bets.tips_settle import fixture_end, open_after_end

    live = _sched()  # T20 from 08:00, no result: the longest a T20 lasts is 6 h, so it is over by 14:00 whatever the source says
    assert open_after_end([_open_tip()], [live], datetime(2026, 12, 15, 13, 0, tzinfo=timezone.utc), {})[0] == []
    assert fixture_end(live, datetime(2026, 12, 15, 13, 0, tzinfo=timezone.utc), {}) is None
    assert open_after_end([_open_tip()], [live], datetime(2026, 12, 15, 19, 59, tzinfo=timezone.utc), {})[0] == []
    late, _ = open_after_end([_open_tip()], [live], datetime(2026, 12, 15, 20, 30, tzinfo=timezone.utc), {})
    assert [x["ended_utc"] for x in late] == ["2026-12-15T14:00:00Z"]
    assert fixture_end(_sched(format=""), datetime(2026, 12, 20, tzinfo=timezone.utc), {}) is None  # a format we do not know: never judged without a result


def test_the_first_sighting_of_a_result_is_carried_and_old_ones_are_dropped():
    from datetime import datetime, timezone

    from value_bets.tips_settle import open_after_end

    now = datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc)
    done = _sched(status="Completed", result="Eagles won")
    _, ended = open_after_end([], [done], now, {"old": "2026-12-01T00:00:00Z"})
    assert ended == {"eag-v-tus": "2026-12-15T12:00:00Z"}
    _, again = open_after_end([], [done], datetime(2026, 12, 15, 13, 0, tzinfo=timezone.utc), ended)
    assert again == ended  # the first sighting stays


def test_schedule_for_the_stuck_alert_includes_completed_store_matches_dropped_from_upcoming(tmp_path):
    from value_bets.tips_settle import _schedule

    fixtures = tmp_path / "fixtures"
    fixtures.mkdir()
    (fixtures / "upcoming.csv").write_text("match_id,start_utc,format,gender,team_a,team_b,status,result\n", encoding="utf-8")
    Store(tmp_path).upsert([MatchRecord("1545501", "2026-12-17", "T20", team_a="Hobart Hurricanes", team_b="Brisbane Heat",
                                        gender="male", result="win", winner="Brisbane Heat", source="cricsheet")])
    row = next(r for r in _schedule(tmp_path) if r["match_id"] == "1545501")
    assert (row["team_a"], row["team_b"], row["status"], row["format"]) == ("Hobart Hurricanes", "Brisbane Heat", "Completed", "T20")
    assert row["start_utc"] == "2026-12-17T12:00Z"


def test_a_tip_is_pinned_to_one_fixture_or_none():
    from value_bets.tips_settle import tip_fixture

    rows = [_sched(), _sched(match_id="other", team_a="Lions", team_b="Rhinos")]
    assert tip_fixture(_open_tip(), rows)["match_id"] == "eag-v-tus"
    assert tip_fixture(_open_tip(match_a="", match_b="", match_key="Eagles vs Tuskers"), rows)["match_id"] == "eag-v-tus"
    assert tip_fixture(_open_tip(start_utc="2026-12-18T08:00:00Z"), rows) is None  # three days later: another meeting
    assert tip_fixture(_open_tip(match_a="", match_b=""), rows) is None
    assert tip_fixture(_open_tip(), [_sched(), _sched(match_id="twice", start_utc="2026-12-15T09:00Z")]) is None  # two fit: not counted


def test_the_settle_run_writes_the_alerts_file_and_carries_the_sightings(tmp_path, monkeypatch):
    out = tmp_path / "tips_alerts.json"
    out.write_text(json.dumps({"ended": {"eag-v-tus": "2026-12-15T13:00:00Z"}}))
    seen = {}

    def fake_run(**kw):
        seen.update(kw["seen"])
        return {"ok": True, "open_after_end": 1, "open_after_end_tips": [{"match": "Eagles v Tuskers"}], "_ended": {"eag-v-tus": "2026-12-15T13:00:00Z"}}

    monkeypatch.setattr(tips_settle, "run", fake_run)
    assert tips_settle.main(["--alerts-out", str(out)]) == 0
    body = json.loads(out.read_text())
    assert seen == {"eag-v-tus": "2026-12-15T13:00:00Z"}
    assert body["open_after_end"] == [{"match": "Eagles v Tuskers"}] and body["ended"] == seen and body["tip_late_hours"] == 6 and body["generated_at_utc"]


def test_reread_keeps_an_explicit_stake_on_a_model_quote_and_does_not_make_aus_a_player():
    from value_bets.tips_settle import reread

    # The saved text is the reader's one-line quote, which omits the original 2U and the scope words.
    tip = {"id": "tg:-1003486087344:1234", "source": "telegram", "tipster_key": "edgegod", "status": "open",
           "kind": "fancy", "market": "overs_15", "team": "Australia", "side": "over", "line": 48.5, "inn": 2,
           "odds": 1.85, "units": 2, "text": "Australia over 48.5 in 15 overs - 2nd Innings of the current test"}
    got = reread(tip)
    assert got is None or (got.get("market") == "overs_15" and got.get("units") == 2)


def test_match_top_score_uses_the_best_batting_score_across_both_innings():
    from value_bets.tips_settle import _match_total

    score = {"fmt": 2, "res": 0, "innings": [{"bat": {"a": {"r": 64}, "b": {"r": 20}}}, {"bat": {"c": {"r": 105}}}]}
    assert _match_total(score, "match_top_score", 99.5) == (105, False)
    assert _match_total(score, "first_innings_top_score", 99.5) == (64, False)
    score["innings"][1].pop("bat")
    assert _match_total(score, "match_top_score", 99.5) == (64, False)


def test_a_bet_card_heading_in_the_fixture_still_voids_a_player_in_neither_side():
    from value_bets.tips_parse import clean_sides, match_sides

    assert clean_sides("PREMATCH IND", "SL Nissanka", "Nissanka") == ("IND", "SL")
    assert clean_sides("India", "Sri Lanka", "Pathum Nissanka") == ("India", "Sri Lanka")
    assert match_sides("PREMATCH IND vs SL Nissanka 26 Yes PPP")["match_a"] == "IND"
    match = {**MATCH, "date": "2026-12-24", "team_a": "India", "team_b": "Sri Lanka", "gender": "male",
             "players": [{"player": f"Player {i}", "player_id": f"p{i}", "team": "India" if i < 11 else "Sri Lanka", "points": "5"} for i in range(22)]}
    tip = {"kind": "prop", "posted_at": "2026-12-24T12:29:14+00:00", "side": "over", "line": 25.5, "odds": 2.0, "units": 1.0,
           "player_name": "Nissanka", "stat": "points", "inn": 0,
           "match_a": "PREMATCH IND", "match_b": "SL Nissanka", "match_key": "PREMATCH IND vs SL Nissanka"}
    got = settle_one(tip, [], [match], scorecard=lambda _: None)
    assert (got["status"], got["pnl_u"], got["match_key"]) == ("void", 0.0, "India vs Sri Lanka")


def test_a_whole_match_book_line_lets_a_test_tip_at_that_number_win():
    from value_bets.tips_settle import _summed_innings

    arc = {"lines": [{"pid": "p1", "stat": "runs", "line": 47.5, "whole": True}]}
    tip = {"inn": 0, "stat": "runs", "line": 47.5}
    assert _summed_innings(tip, "Test", 60)  # no book line says which total: stays open
    assert not _summed_innings(tip, "Test", 60, arc, "p1")
    assert _summed_innings({**tip, "line": 21.5}, "Test", 60, arc, "p1")
