"""A pick is graded on the match it means: not the women's half of a double header when it does not say women, not another game because
the one it names is unplayed, and a pair of run lines that the toss splits stands only for the side batting first. Dec 27: three such grades."""
import csv
from datetime import date
from pathlib import Path

from cricket_data.models import MatchRecord
from cricket_data.store import Store
from value_bets import tips_edgegod, tips_read, tips_settle
from value_bets.tips_parse import valid_only_if_bats_first
from value_bets.tips_settle import live_patches, settle_one, settlement_patches

DAY = "2026-12-27"
WOMEN = {"date": DAY, "team_a": "Otago Women", "team_b": "Canterbury Women", "result": "win", "winner": "Canterbury Women",
         "gender": "female", "match_type": "T20"}
MEN = {**WOMEN, "team_a": "Otago", "team_b": "Canterbury", "winner": "Canterbury", "gender": "male"}
MEN_TO_COME = {"start_utc": f"{DAY}T03:20Z", "gender": "male", "team_a": "Otago", "team_b": "Canterbury"}
TIP = {"kind": "fancy", "side": "over", "inn": 0, "action": "back", "posted_at": f"{DAY}T04:56:00Z", "odds": 1.9, "units": 1}


def innings(team, runs, **extras):
    return {"team": team, "runs": runs, "balls": 120, "wkts": 3, **extras}


def card(*rows):
    return {"innings": list(rows), "fmt": 0, "overs": 20, "bpo": 6, "winner": rows[-1]["team"], "res": 0, "dls": 0}


def cards(match):
    women = match["gender"] == "female"
    names = (match["team_a"], match["team_b"])
    return card(innings(names[0], 176, f4=9 if women else 12), innings(names[1], 177, f4=17))


def grade(tip, matches, fixtures):
    return settle_one(tip, [], tips_settle._gradable(tip, matches, fixtures), scorecard=cards)


def test_a_mens_pick_waits_for_the_mens_game_and_is_graded_on_it():
    fours = {**TIP, "market": "team_total_fours", "team": "Otago", "line": 11.5, "match_a": "OTG", "match_b": "CANT",
             "text": "OTG vs CANT\nOtago over 11.5 fours @ 1.9"}
    assert grade(fours, [WOMEN], [MEN_TO_COME, WOMEN]) is None  # the women's game is over, the men's is not
    got = grade(fours, [WOMEN, MEN], [MEN_TO_COME, WOMEN, MEN])
    assert (got["match_key"], got["result_value"], got["status"], got["pnl_u"]) == ("Otago vs Canterbury", 12, "won", 0.9)


def test_a_pick_that_says_women_is_still_the_womens():
    for words in ({"team": "Otago Women", "text": "Otago Women over 8.5 fours"}, {"team": "Otago", "text": "OTG W over 8.5 fours"},
                  {"team": "Otago", "text": "#WBBL Otago over 8.5 fours"}):
        tip = {**TIP, "market": "team_total_fours", "line": 8.5, **words}
        got = grade(tip, [WOMEN], [MEN_TO_COME, WOMEN])
        assert (got["result_value"], got["status"]) == (9, "won"), words
    assert grade({**TIP, "market": "team_total_fours", "team": "Otago", "line": 8.5, "text": "Otago over 8.5 fours"}, [WOMEN], [WOMEN])["status"] == "won"  # no men's game that day


def test_a_mens_nickname_never_names_the_womens_side():
    women, men = ("Auckland Women", "Northern Brave Women"), ("Auckland", "Northern Brave")
    assert tips_settle._team_match("Auckland Aces", women, True) is None
    assert tips_settle._team_match("Auckland Aces", men, False) == "Auckland"
    assert tips_settle._team_match("Auckland Hearts", women, True) == "Auckland Women"
    assert tips_settle._team_match("Auckland Hearts", men, False) is None


def test_the_schedule_holds_the_womens_result_back_until_the_men_have_played(tmp_path: Path):
    """End to end: the double header is read from the schedule file the settler runs with."""
    store = Store(tmp_path)
    store.upsert([MatchRecord("w", DAY, "T20", gender="female", team_a="Auckland Women", team_b="Northern Brave Women", result="win",
                              winner="Northern Brave Women")])
    (tmp_path / "fixtures").mkdir()
    with (tmp_path / "fixtures" / "upcoming.csv").open("w", encoding="utf-8", newline="") as fh:
        out = csv.DictWriter(fh, ["start_utc", "match_id", "gender", "team_a", "team_b", "status", "result"])
        out.writeheader()
        out.writerow({"start_utc": f"{DAY}T03:15Z", "match_id": "m", "gender": "male", "team_a": "Auckland", "team_b": "Northern Brave", "status": "Started"})
    tip = {**TIP, "id": "tip", "market": "match_winner", "team": "Auckland", "line": 0.5, "text": "Auckland Backed @ 1.9"}
    assert list(settlement_patches([tip], tmp_path / "archive", tmp_path)) == []
    store.upsert([MatchRecord("m", DAY, "T20", gender="male", team_a="Auckland", team_b="Northern Brave", result="win", winner="Auckland")])
    [(_, patch)] = list(settlement_patches([tip], tmp_path / "archive", tmp_path))
    assert (patch["match_key"], patch["status"], patch["pnl_u"]) == ("Auckland vs Northern Brave", "won", 0.9)


def test_a_named_opponent_who_has_not_played_yet_is_not_swapped_for_another_match():
    other = {"date": "2026-12-26", "team_a": "South Africa Women", "team_b": "India Women", "result": "win", "winner": "India Women",
             "gender": "female", "match_type": "T20"}
    tip = {**TIP, "market": "team_total_runs", "team": "India", "line": 218.5, "units": 2, "odds": 2.0, "posted_at": "2026-12-26T14:35:58Z",
           "match_a": "IND", "match_b": "SL", "match_key": "IND vs SL", "text": "India 219 yes .. 2U"}

    def score(match):
        return card(innings(match["team_a"], 150), innings(match["team_b"], 159))

    assert settle_one(tip, [], [other], scorecard=score) is None
    played = {**other, "date": DAY, "team_a": "India", "team_b": "Sri Lanka", "winner": "Sri Lanka", "gender": "male"}
    got = settle_one(tip, [], [other, played], scorecard=score)
    assert (got["match_key"], got["result_value"], got["status"], got["pnl_u"]) == ("India vs Sri Lanka", 150, "lost", -2)


def test_one_of_a_pair_is_void_after_the_toss():
    post = "Pre match : IND vs SL 3rd T20I\n\nIndia 219 yes .. 2U\nSrilanka 179 yes .. 2U\n\nOn exchange .. one will be void after toss"
    assert valid_only_if_bats_first(post)
    assert not valid_only_if_bats_first("India 219 yes. Match void if no toss")
    picks = [tips_read.play_pick({"market": "team_total_runs", "subject": team, "side_word": "yes", "line_text": line, "action": "back"}, post)
             for team, line in (("India", "219"), ("Srilanka", "179"))]
    assert [(p["market"], p["line"]) for p in picks] == [("team_total_runs_bf", 218.5), ("team_total_runs_bf", 178.5)]
    total = tips_read.play_pick({"market": "match_total_sixes", "side_word": "yes", "line_text": "219", "action": "back"}, post)
    assert total["market"] == "match_total_sixes"  # a whole-match line has no batting side

    match = {"date": DAY, "team_a": "India", "team_b": "Sri Lanka", "result": "win", "winner": "India", "gender": "male", "match_type": "T20"}
    sri_lanka_first = card(innings("Sri Lanka", 185), innings("India", 186))
    graded = [settle_one({**TIP, **pick, "posted_at": "2026-12-26T14:35:58Z", "units": 2, "text": pick["team"]}, [], [match], scorecard=lambda _: sri_lanka_first)
              for pick in picks]
    assert [(g["status"], g["pnl_u"]) for g in graded] == [("void", 0.0), ("won", 2.0)]  # India batted second; Sri Lanka 185 > 178.5 at 2.0


def test_a_mens_session_line_is_not_graded_off_the_live_womens_game():
    live = {"matches": [{"id": "m1", "status": "live", "fmt": "T20", "start": f"{DAY}T00:00:00Z",
                         "teams": [{"name": "Otago Women"}, {"name": "Canterbury Women"}],
                         "innings": [{"n": 1, "team": "Otago Women", "runs": 52, "wkts": 1, "overs": 5.2}], "players": []}]}
    tip = {**TIP, "id": "t", "market": "overs_6", "team": "Otago", "line": 49.5, "text": "Otago 6 over 50 yes"}
    assert list(live_patches([tip], live, Path("none"), [MEN_TO_COME])) == []
    womens = {**tip, "text": "Otago Women 6 over 50 yes"}
    [(_, patch)] = list(live_patches([womens], live, Path("none"), [MEN_TO_COME]))
    assert (patch["result_value"], patch["status"]) == (52, "won")
    assert dict(live_patches([tip], live, Path("none")))["t"]["status"] == "won"  # no men's game about: as before


def test_a_sheet_row_from_a_womens_league_keeps_that_in_its_text():
    csv_text = """NET PROFIT ,,,THE BANK
1,,,2
DATE,SERIES,MATCH,BET,BET TYPE,PreMatch/InPlay,OVERS/UNDERS/NA,STAKE,ODDS,RESULT,P/L,BANK,Tweet Gen,100,Comments,
27/12/2026,WBBL,PRS vs ADS,Perth over 149.5,20 over Runline,PreMatch,Overs,1,1.85,,,,,,,
27/12/2026,BBL,PRS vs ADS,Perth over 169.5,20 over Runline,PreMatch,Overs,1,1.85,,,,,,,
"""
    tips, _ = tips_edgegod.parse_rows(csv_text, since=date(2026, 12, 1), fixtures=[])
    assert [(t["text"].splitlines()[0], tips_settle._says_women(t)) for t in tips] == [("PRS vs ADS (Women)", True), ("PRS vs ADS", False)]


def squad(match, *names):
    """The match with its players' rows, as the settler reads it: ``names`` batted."""
    return {**match, "match_id": f"page-{match['gender']}", "players": [{"player": n, "runs": 40, "balls": 30} for n in names]}


def test_both_halves_in_a_player_pick_goes_to_the_match_whose_squad_has_the_player():
    women, men = squad(WOMEN, "Sophie Devine"), squad(MEN, "Chad Bowes")
    fixtures = [MEN_TO_COME, women, men]
    pick = {**TIP, "kind": "prop", "stat": "runs", "line": 29.5, "match_a": "Otago", "match_b": "Canterbury", "match_key": "Otago vs Canterbury"}
    for name, matches in (("Chad Bowes", [women, men]), ("Sophie Devine", [men, women])):
        got = grade({**pick, "player_name": name, "text": f"{name} over 29.5 runs"}, matches, fixtures)
        assert (got["result_value"], got["status"]) == (40, "won"), name
    bowes = {**pick, "player_name": "Chad Bowes", "text": "Chad Bowes over 29.5 runs"}
    assert grade(bowes, [women], [MEN_TO_COME, women]) is None  # his match is still to finish: the women's card does not void him


def test_both_halves_in_a_team_pick_is_the_mens_unless_it_says_women():
    women, men = squad(WOMEN), squad(MEN)
    mens = {**TIP, "market": "team_total_fours", "team": "Otago", "line": 11.5, "text": "Otago over 11.5 fours"}
    womens = {**mens, "line": 8.5, "text": "OTG W over 8.5 fours"}
    for matches in ([women, men], [men, women]):
        assert grade(mens, matches, matches)["result_value"] == 12
        assert grade(womens, matches, matches)["result_value"] == 9
    assert grade(womens, [men], [{**MEN_TO_COME, "gender": "female"}, men]) is None  # says women, and the women are still to play
    winner = {**TIP, "market": "match_winner", "team": "Otago", "line": 0.5, "text": "#WBBL Otago to win"}
    got = grade(winner, [men, {**women, "winner": "Otago Women"}], [men, women])
    assert (got["match_key"], got["status"]) == ("Otago Women vs Canterbury Women", "won")


def test_an_opposing_quote_is_confirmed_on_a_double_header():
    women, men = squad(WOMEN), squad(MEN)
    entry = {**TIP, "market": "match_winner", "team": "Otago", "line": 0.5, "text": "Otago Backed @ 1.9"}
    for matches in ([women, men], [men, women]):
        assert tips_settle.is_cashout_opponent(entry, "Canterbury", tips_settle._gradable(entry, matches, matches), unique=True)
