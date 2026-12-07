from value_bets.tips_settle import settle_one


def match(**extra):
    return {"match_id": "1", "date": "2026-11-24", "match_type": "T20", "team_a": "MI Emirates", "team_b": "Gulf Giants", "gender": "male",
            "result": "win", "winner": "MI Emirates", **extra}


def card(first, second, **extra):
    return {"fmt": 0, "overs": 20, "bpo": 6, "res": 0, "dls": 0, "winner": "MI Emirates",
            "innings": [{"team": "MI Emirates", "balls": first[0], "wkts": 5, "runs": first[1], "f4": 9, "f6": 3},
                        {"team": "Gulf Giants", "balls": second[0], "wkts": 5, "runs": second[1], "f4": 6, "f6": 2}], **extra}


FOURS = {"kind": "fancy", "posted_at": "2026-11-22T18:25:00+00:00", "match_a": "Gulf Giants", "match_b": "MI Emirates", "team": "",
         "market": "match_total_fours", "side": "under", "line": 25.5, "odds": 1.85, "units": 1, "text": "Total fours under 25.5\n\nGulf giants vs mi emirates"}


def test_a_post_two_days_early_that_names_both_sides_finds_the_match():
    out = settle_one(FOURS, [], [match()], scorecard=lambda _: card((120, 170), (120, 160)))
    assert (out["status"], out["result_value"]) == ("won", 15)


def test_two_matches_of_the_pair_on_that_later_day_stay_open():
    twice = [match(), match(match_id="2", team_a="Gulf Giants", team_b="MI Emirates", date="2026-11-30")]
    assert settle_one({**FOURS, "posted_at": "2026-11-10T00:00:00+00:00"}, [], twice, scorecard=lambda _: card((120, 170), (120, 160))) is None


def test_a_team_total_in_a_match_with_no_result_is_void():
    tip = {**FOURS, "posted_at": "2026-11-24T05:00:00+00:00", "match_a": "", "match_b": "", "team": "MI Emirates", "market": "team_total_runs",
           "side": "over", "line": 180.5, "text": "MI Emirates 181 YES"}
    out = settle_one(tip, [], [match(result="no result", winner="")], scorecard=lambda _: card((120, 170), (24, 16), res=2, winner=""))
    assert (out["status"], out["pnl_u"]) == ("void", 0)
