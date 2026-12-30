"""Wrong rows found by re-reading graded tips against their posts (30 Dec 2026): each case has the shape of a real post in made-up words, with numbers worked by hand."""
import pytest

from value_bets import tips_edgegod, tips_parse, tips_poll, tips_read, tips_settle


@pytest.mark.parametrize("text, odds", [("Backing Alpha at 75 paisa", 1.75), ("Backing Beta plus at 40 paisa", 1.40), ("Backing Alpha at 5 paise", 1.05)])
def test_a_rate_in_paisa_is_the_profit_on_one_unit(text, odds):
    pick = tips_parse.parse_tip_text(text)
    assert pick["odds"] == odds  # 75 paisa won returns 0.75 per unit, never 74
    assert tips_read._price({"price_text": text.split(" at ")[1].split()[0]}, text) == odds  # the model copies the bare figure


@pytest.mark.parametrize("bet, line", [("Total sixes 12 Yes", 11.5), ("Total Sixes 9 yes", 8.5), ("Total fours 30 No", 29.5), ("Total fours o24.5", 24.5)])
def test_a_sheet_yes_no_line_is_a_half_line_whatever_the_side_column_says(bet, line):
    under = bet.endswith("No")
    got = tips_edgegod.map_bet({"BET TYPE": "Fours/Sixes", "MATCH": "Alpha vs Beta", "BET": bet, "OVERS/UNDERS/NA": "Unders" if under else "Overs", "ODDS": "1.9", "STAKE": "2"})
    assert (got["line"], got["side"]) == (line, "under" if under else "over")


def test_two_quoted_lines_in_one_runline_cell_are_not_a_bet():
    assert tips_edgegod.map_bet({"BET TYPE": "Tests Runline", "MATCH": "Alpha vs Beta", "BET": "Beta 210/140 yes", "OVERS/UNDERS/NA": "NA", "ODDS": "2", "STAKE": "2.5"}) is None


def test_one_star_is_not_blue_star():
    assert tips_settle._team_match("Melbourne stars", ("Blue Star", "Citizens Bank"), False) is None
    assert tips_settle._team_match("Melbourne stars", ("Hobart Hurricanes", "Melbourne Stars"), False) == "Melbourne Stars"
    assert tips_settle._team_match("Sydney Thunders", ("Sydney Thunder", "Perth Scorchers"), False) == "Sydney Thunder"
    assert tips_settle._team_match("Blue Star", ("Blue Star", "Citizens Bank"), False) == "Blue Star"


def test_to_score_a_figure_is_a_yes_at_that_figure():
    play = {"market": "team_total_runs", "subject": "AB", "stat": "", "side_word": "over", "line_text": "172", "price_text": "", "action": "back", "number": "", "quote": ""}
    assert tips_read.play_pick(play, "AB to Score 172 Runs in 20 Overs")["line"] == 171.5  # 172 wins, 171 loses
    assert tips_read.play_pick({**play, "line_text": "172.5"}, "AB over 172.5")["line"] == 172.5


def test_a_pick_number_is_not_part_of_the_line():
    pick = tips_parse.parse_tip_text("Pick3 AUS 10 Over Runs 61 Yes")
    assert (pick["market"], pick["team"], pick["line"], pick["side"]) == ("overs_10", "AUS", 60.5, "over")


SCHEDULE = """start_utc,team_a,team_b,gender,format,status
2026-12-26T08:00Z,South Africa,England,male,Test,Started
2026-12-29T08:00Z,South Africa Women,India Women,female,Test,Scheduled
2026-12-27T12:00Z,Alpha,Beta,male,T20,Finished
2026-12-22T08:00Z,Gamma,Delta,male,Test,Finished
"""


def test_a_test_begun_on_an_earlier_day_is_still_offered(tmp_path, monkeypatch):
    (tmp_path / "data" / "fixtures").mkdir(parents=True)
    (tmp_path / "data" / "fixtures" / "upcoming.csv").write_text(SCHEDULE, encoding="utf-8")
    monkeypatch.setattr(tips_poll, "ROOT", tmp_path)
    monkeypatch.setattr(tips_poll, "_FIXTURES", {})
    listed = tips_poll._fixtures_for("2026-12-28T13:27:00+00:00")
    assert [(f["a"], f.get("running", False)) for f in listed] == [("South Africa", True), ("South Africa Women", False)]  # not the T20, not a Test six days old
    assert tips_read._listed("M2", listed, "Laying SA 1.55 with 2 points")["a"] == "South Africa"  # the men are playing it now
    assert tips_read._listed("M2", listed, "Laying SA Women 1.55 with 2 points")["a"] == "South Africa Women"
    assert "still on" in tips_read._listing(listed).splitlines()[-2]


def test_advice_words_are_not_the_team_and_fours_are_not_runs():
    pick = tips_parse.parse_tip_text("can take Scorchers 12.5 over fours")
    assert (pick["market"], pick["team"], pick["line"], pick["side"]) == ("team_total_fours", "Scorchers", 12.5, "over")
