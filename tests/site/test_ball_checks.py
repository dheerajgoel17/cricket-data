"""Ball by ball that is not whole, or disagrees with its card or result, is named."""
from cricket_site.ball_checks import problems, shortened

TEAMS = ["North Stars", "South"]


def ball(runs=1, extras=None, wicket=False):
    d = {"batter": "A", "non_striker": "B", "bowler": "C", "runs": {"batter": 0 if extras else runs, "extras": runs if extras else 0, "total": runs}}
    if extras:
        d["extras"] = {extras: runs}
    if wicket:
        d["wickets"] = [{"player_out": "A", "kind": "bowled"}]
    return d


def innings(team, *overs, **more):
    return {"team": team, "overs": [{"over": n, "deliveries": list(o)} for n, o in enumerate(overs)], **more}


def six(runs=1):
    return [ball(runs) for _ in range(6)]


def doc(*inns, outcome=None, overs=2, match_type="T20"):
    return {"info": {"teams": TEAMS, "match_type": match_type, "overs": overs, "outcome": outcome or {}}, "innings": list(inns)}


def codes(*a, **k):
    return [p.code for p in problems(*a, **k)]


def test_a_whole_match_has_no_problem():
    chase = innings("South", six(2), [ball(1)])
    assert codes(doc(innings("North Stars", six(), six()), chase, outcome={"winner": "South", "by": {"wickets": 10}})) == []
    assert shortened(doc(innings("North Stars", six(), six()), chase)) == []


def test_missing_deliveries():
    gap = innings("North Stars", six(), six())
    gap["overs"][1]["over"] = 2
    assert codes(doc(gap)) == ["over-gap"]
    assert codes(doc(innings("North Stars", six()[:5], six()))) == ["short-over"]
    assert codes(doc(innings("North Stars", six()[:5] + [ball(1, "wides")], six()))) == ["short-over"]  # a wide is no legal ball
    assert codes(doc(innings("North Stars", six()[:5], six(), miscounted_overs={"0": {"balls": 5}}))) == []


def test_totals_and_wickets_against_the_card():
    one = doc(innings("North Stars", six(), [ball(0, wicket=True), *six()[:5]]))
    card = {"team": "North Stars", "runs": 11, "wickets": 1, "balls": 12}
    assert codes(one, [card]) == []
    assert codes(one, [{**card, "runs": 14}]) == ["total"]
    assert codes(one, [{**card, "runs": 16, "penalty": 5}]) == []  # penalty runs are on no delivery
    assert codes(one, [{**card, "wickets": 2}]) == ["wickets"]
    assert codes(one, [card, {"team": "South", "runs": 12}]) == ["total"]  # an innings with no deliveries


def test_the_result_margin():
    first, second = innings("North Stars", six(2), six(2)), innings("South", six(), six())
    assert codes(doc(first, second, outcome={"winner": "North Stars", "by": {"runs": 12}})) == []
    assert codes(doc(first, second, outcome={"winner": "North Stars", "by": {"runs": 13}})) == ["margin"]
    assert codes(doc(first, second, outcome={"winner": "South", "by": {"wickets": 4}})) == ["margin"]
    assert codes(doc(first, second, outcome={"winner": "North Stars", "by": {"runs": 9}, "method": "D/L"})) == []


def test_another_matchs_side_and_rows_without_a_team():
    assert codes(doc(innings("West", six()))) == ["teams"]
    assert codes(doc(innings("", six())), [{"team": "North Stars", "runs": 6}]) == []


def test_a_shortened_innings():
    assert shortened(doc(innings("North Stars", six()), innings("South", six(), six()))) == [1]
    assert shortened(doc(innings("North Stars", six(), six()), innings("South", six()))) == [2]
    assert shortened(doc(innings("North Stars", six()), match_type="Test")) == []
