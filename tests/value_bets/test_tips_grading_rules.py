"""Tipster grading rules confirmed by the owner on 1 January 2027. Every post and player here is made up."""
from value_bets import tips_settle
from value_bets.tips_settle import _gradable, _not_in_squads, _player, qualifies, settle_one, settle_parlay

DAY = "2026-12-26"
T20 = {"match_id": "1", "date": DAY, "team_a": "North Stars", "team_b": "South", "result": "win", "winner": "South",
       "gender": "female", "match_type": "T20", "source": "cricsheet"}


def innings(team, runs, balls=120, **extras):
    return {"team": team, "runs": runs, "balls": balls, "wkts": 3, **extras}


def card(*rows, winner="South", dls=0, overs=20):
    return {"innings": list(rows), "fmt": 0, "overs": overs, "bpo": 6, "winner": winner, "res": 0, "dls": dls}


def squad(*extra):
    return [{"player": f"AB Filler{chr(65 + i)}{chr(65 + i)}", "player_id": f"f{i}", "team": "South", "points": "1"} for i in range(21)] + list(extra)


def pick(**kw):
    return {"kind": "prop", "posted_at": f"{DAY}T06:00:00+00:00", "side": "over", "line": 15.5, "odds": 1.8, "units": 2, "stat": "points", **kw}


def test_two_swapped_letters_never_void_a_player_who_played():
    player = {"player": "SG Satghare", "player_id": "p1", "team": "North Stars", "points": "0", "balls": "0", "balls_bowled": "36"}
    match = {**T20, "players": squad(player)}
    for name in ("Sathgare", "Sonal Sathgare"):
        assert _player(match, name, "")["player"] == "SG Satghare"
        assert not _not_in_squads(match, name, "")
        got = settle_one(pick(player_name=name, match_a="North Stars", match_b="South"), [], [match])
        assert (got["status"], got["result_value"], got["pnl_u"]) == ("lost", 0, -2)  # 0 points is a loss; not batting does not void it
    assert _not_in_squads(match, "Nobodyatall", "")


def test_a_runs_pick_on_a_player_who_did_not_bat_still_voids():
    player = {"player": "SG Satghare", "player_id": "p1", "team": "North Stars", "runs": "0", "balls": "0", "points": "0"}
    got = settle_one(pick(player_name="Satghare", stat="runs", match_a="North Stars", match_b="South"), [], [{**T20, "players": squad(player)}])
    assert got["status"] == "void"


def winner_pick(team, **kw):
    return {"kind": "fancy", "market": "match_winner", "team": team, "side": "over", "line": 0.5, "odds": 1.8, "units": 2,
            "posted_at": f"{DAY}T06:00:00+00:00", "text": f"{team} to win", "match_a": "North Stars", "match_b": "South", **kw}


def test_a_super_over_decides_the_match_winner():
    tied = {**T20, "gender": "male", "result": "tie", "winner": ""}
    official = {**card(innings("North Stars", 150), innings("South", 150)), "eliminator": "South"}
    got = settle_one(winner_pick("South"), [], [tied], scorecard=lambda _: official)
    assert (got["status"], got["pnl_u"]) == ("won", 1.6)
    assert settle_one(winner_pick("North Stars"), [], [tied], scorecard=lambda _: official)["status"] == "lost"
    assert settle_one(winner_pick("South"), [], [tied], cashout=True, scorecard=lambda _: official) is None  # the cash-out stands
    # the official file with no Super Over: still a tie, still void
    assert settle_one(winner_pick("South"), [], [tied], scorecard=lambda _: {**official, "eliminator": ""})["status"] == "void"
    # a scraped card cannot say who won a Super Over: the pick waits for the official one
    assert settle_one(winner_pick("South"), [], [{**tied, "source": "live"}], scorecard=lambda _: card(innings("North Stars", 150), innings("South", 150))) is None


def test_a_parlay_leg_lost_in_a_super_over_loses_the_ticket():
    tied = {**T20, "gender": "male", "result": "tie", "winner": ""}
    legs = [{**winner_pick("North Stars"), "odds": 1.2}, {**winner_pick("South"), "odds": 1.3}]
    ticket = {"kind": "parlay", "posted_at": f"{DAY}T06:00:00+00:00", "odds": 1.56, "units": 2, "legs": legs, "text": "parlay"}
    got = settle_parlay(ticket, [], [tied], scorecard=lambda _: {**card(innings("North Stars", 150), innings("South", 150)), "eliminator": "South"})
    assert (got["status"], got["pnl_u"]) == ("lost", -2)


def test_rain_needs_more_than_80_percent_of_the_scheduled_balls():
    def chase(balls):
        return card(innings("North Stars", 160), innings("South", 90, balls=balls), winner="North Stars", dls=1)
    assert not qualifies(chase(96))  # 16 of 20 overs is exactly 80%
    assert qualifies(chase(97))
    assert qualifies(card(innings("North Stars", 160), innings("South", 161, balls=60)))  # a finished chase is complete
    assert qualifies({**card(innings("North Stars", 120, balls=96), innings("South", 121, balls=96), dls=1, overs=16)})  # struck after the cut


def test_rain_hit_match_totals_use_the_two_innings_together():
    sixes = {"kind": "fancy", "market": "match_total_sixes", "side": "over", "line": 8.5, "odds": 1.9, "units": 1,
             "posted_at": f"{DAY}T06:00:00+00:00", "text": "Total Sixes Over 8.5", "match_a": "North Stars", "match_b": "South", "team": ""}

    def score(first, second):
        return card(innings("North Stars", 150, balls=first, f4=10, f6=6), innings("South", 90, balls=second, f4=5, f6=4), winner="North Stars", dls=1)
    assert settle_one(sixes, [], [T20], scorecard=lambda _: score(96, 96))["status"] == "won"  # 10 sixes already past 8.5: determined
    short = {**sixes, "line": 12.5}
    assert settle_one(short, [], [T20], scorecard=lambda _: score(96, 96))["status"] == "void"  # 192 of 240 is not more than 80%
    assert settle_one(short, [], [T20], scorecard=lambda _: score(97, 96))["status"] == "lost"  # 193 of 240 stands


def test_the_posts_own_rain_condition_beats_the_80_percent_rule():
    base = {"kind": "fancy", "market": "match_total_sixes", "side": "over", "line": 12.5, "odds": 1.9, "units": 1, "start_utc": f"{DAY}T09:00:00+00:00",
            "posted_at": f"{DAY}T06:00:00+00:00", "match_a": "North Stars", "match_b": "South", "team": ""}
    cut = card(innings("North Stars", 150, balls=120, f4=10, f6=6), innings("South", 90, balls=110, f4=5, f6=4), winner="North Stars", dls=1)
    full = card(innings("North Stars", 150, f4=10, f6=6), innings("South", 90, f4=5, f6=4), winner="North Stars")

    def grade(text, score, **kw):
        return settle_one({**base, "text": text, **kw}, [], [T20], scorecard=lambda _: score)["status"]
    assert grade("Total Sixes Over 12.5", cut) == "lost"
    for words in ("Total Sixes Over 12.5, bet void if rain", "Total Sixes Over 12.5. If overs are reduced, bet cancelled",
                  "Total Sixes Over 12.5. Valid only if full 20 overs"):
        assert grade(words, cut) == "void", words
        assert grade(words, full) == "lost", words  # nothing was cut
    assert grade("Total Sixes Over 12.5, bet void if rain", cut, posted_at=f"{DAY}T10:00:00+00:00") == "lost"  # posted in play


TEST = {"match_id": "9", "date": DAY, "team_a": "North Stars", "team_b": "South", "result": "win", "winner": "South", "gender": "male",
        "match_type": "Test", "source": "cricsheet",
        "players": [{"player": "AK Opener", "player_id": "p1", "team": "North Stars", "runs": "92", "balls": "150"},
                    {"player": "BR Chaser", "player_id": "p2", "team": "South", "runs": "40", "balls": "60"}]}


def test_card(**extra):
    return {"fmt": 2, "overs": 0, "bpo": 6, "winner": "South", "res": 0, "dls": 0, "days": 4,
            "innings": [{"team": t, "runs": 200, "balls": 400, "wkts": 10, "no": n} for n, t in enumerate(("North Stars", "South", "North Stars", "South"), 1)],
            "bat": [{"pid": "p1", "inn": 1, "r": 12}, {"pid": "p1", "inn": 3, "r": 80}, {"pid": "p2", "inn": 4, "r": 40}], **extra}


test_card.__test__ = False


def runs(name="AK Opener", **kw):
    return pick(player_name=name, stat="runs", start_utc=f"{DAY}T09:00:00+00:00", match_a="North Stars", match_b="South", **{"line": 28.5, **kw})


def grade(tip, score=None):
    got = settle_one(tip, [], [TEST], scorecard=lambda _: score or test_card())
    return got and (got["status"], got["result_value"], got.get("inn"))


def test_a_pre_match_test_runs_pick_is_on_the_first_innings():
    assert grade(runs()) == ("lost", 12, 1)  # 12 in the first innings, whatever the 92 in the match
    assert grade(runs(text="AK Opener over 28.5 match runs")) == ("won", 92, None)
    assert grade(runs(text="AK Opener 28.5 both innings")) == ("won", 92, None)
    assert grade(runs("BR Chaser")) == ("void", None, 1)  # South's first innings was match innings 2: the player did not bat in it
    assert grade(runs(posted_at=f"{DAY}T10:00:00+00:00", text="PreMatch AK Opener 28.5")) == ("lost", 12, 1)


def test_a_live_test_runs_pick_follows_the_innings_timings():
    live = f"{DAY}T10:00:00+00:00"
    assert grade(runs(posted_at=live)) is None  # no ball timings: 92 in the match says nothing about either innings
    under = runs(posted_at=live, side="under", line=100.5)
    assert grade(under) == ("won", 92, None)  # both together are under: each innings is too

    def ms(hour, day=0):
        return int(tips_settle.parse_ts(f"2026-12-{26 + day}T{hour:02d}:00:00+00:00").timestamp() * 1000)
    timed = test_card(inn_at={1: (ms(9), ms(12)), 2: (ms(13), ms(17)), 3: (ms(9, 1), ms(15, 1)), 4: (ms(16, 1), ms(17, 1))})
    assert grade(runs(posted_at=live), timed) == ("lost", 12, 1)  # the side was batting
    assert grade(runs(posted_at=f"{DAY}T14:00:00+00:00"), timed) == ("won", 80, 2)  # its first innings over: the second
    assert grade(runs(posted_at="2026-12-27T18:00:00+00:00"), timed) is None  # after both: cannot be meant


def test_a_live_pick_that_loses_on_either_innings_is_graded_without_ball_timings():
    live = f"{DAY}T10:00:00+00:00"
    assert grade(runs(posted_at=live, line=81.5)) == ("lost", 12, None)  # 12 and 80: under 81.5 whichever innings was meant
    assert grade(runs(posted_at=live, line=8.5)) == ("won", 12, None)  # both over 8.5
    assert grade(runs(posted_at=live, line=8.5, side="under")) == ("lost", 12, None)
    assert grade(runs(posted_at=live, line=28.5)) is None  # 12 loses, 80 wins
    once = test_card(bat=[{"pid": "p1", "inn": 1, "r": 12}])  # did not bat the second time: a pick on it would be void, not lost
    assert grade(runs(posted_at=live, line=81.5), once) is None


def test_a_named_innings_is_the_sides_own_turn():
    # South batted second, so its first innings is match innings 2 and its second is match innings 4
    assert grade(runs("BR Chaser", inn=2, line=28.5)) == ("won", 40, None)  # 40 in match innings 4
    assert grade(runs("BR Chaser", inn=1)) == ("void", None, None)  # did not bat in match innings 2
    assert grade(runs(inn=2, line=79.5)) == ("won", 80, None)  # North Stars' second turn is match innings 3


def test_ball_timings_give_each_innings_its_first_and_last_ball():
    balls = [{"innings": "1", "at": "1000"}, {"innings": "1", "at": "5000"}, {"innings": "2", "at": "9000"}, {"innings": "2", "at": ""}]
    assert tips_settle._innings_times(balls) == {1: (1000, 5000), 2: (9000, 9000)}


def test_a_womens_post_is_never_graded_on_a_mens_fixture_it_was_pinned_to():
    men = {"match_id": "m", "date": DAY, "team_a": "India", "team_b": "Sri Lanka", "gender": "male", "result": "win"}
    women = {**men, "match_id": "w", "gender": "female"}
    tip = {"kind": "fancy", "team": "India", "match_a": "India", "match_b": "Sri Lanka", "posted_at": f"{DAY}T06:00:00+00:00"}
    for words in ("IND W Total Fours Over 26.5", "India Women total fours over 26.5", "#INDWvSLW fours 26.5"):
        assert _gradable({**tip, "text": words}, [men], [men]) == [], words
        assert _gradable({**tip, "text": words}, [men, women], [men, women]) == [women], words
    plain = {**tip, "text": "IND Total Fours Over 26.5"}
    assert _gradable(plain, [men], [men]) == [men]
