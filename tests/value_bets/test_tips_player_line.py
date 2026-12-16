"""A batter's runs line posted with no stat word ("Warner under 58") is a player prop, not a team total for a side called "Warner"."""
import re
from pathlib import Path

from value_bets import tips_parse
from value_bets.tips_parse import parse_tip_text, tip_market_text

ROOT = Path(__file__).resolve().parents[2]


def test_batter_runs_line_is_a_prop():
    for text, name, side, line in (
        ("Warner under 58 backed with 1 point", "Warner", "under", 58.0),
        ("David Warner Under 57.5 @ 1.90", "David Warner", "under", 57.5),
        ("Virat Kohli over 50.5", "Virat Kohli", "over", 50.5),
    ):
        pick = parse_tip_text(tip_market_text(text, "the_boss"))
        assert pick["kind"] == "prop", text
        assert (pick["player_name"], pick["stat"], pick["side"], pick["line"]) == (name, "runs", side, line), text


def test_side_lines_stay_team_totals():
    for text, team in (
        ("India over 406 backed with 5 points", "India"),  # 100 and up is always a side
        ("Karnataka over 65.5", "Karnataka"),  # an Indian domestic side under 100
        ("Perth over 60.5", "Perth"),
        ("Sydney Thunder over 160.5 @ 1.85", "Sydney Thunder"),
    ):
        pick = parse_tip_text(tip_market_text(text, "the_boss"))
        assert pick["kind"] == "fancy" and pick["market"] == "team_total_runs" and pick["team"] == team, text


def test_domestic_word_list_is_the_sites():
    src = (ROOT / "site" / "packages" / "engine" / "tips-parse.js").read_text()
    words = frozenset(re.search(r"DOMESTIC_SIDE_WORDS = new Set\(`(.*?)`", src, re.S)[1].split())
    assert words == tips_parse._DOMESTIC_SIDE_WORDS
