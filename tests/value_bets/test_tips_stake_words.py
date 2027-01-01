"""Stake words and the toss condition (owner's list, 1 January 2027). The posts are made up; ``site/tests/tips-stake.test.mjs`` runs the same cases."""
import json
from pathlib import Path

import pytest

from value_bets.tips_parse import parse_tip_text, valid_only_if_bats_first

CASES = json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "stake_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("words,units", CASES, ids=[w for w, _ in CASES])
def test_the_stake_a_post_states(words, units):
    assert parse_tip_text(f"Virat Kohli Over 24.5 runs @ 1.85\n\n{words}")["units"] == units


@pytest.mark.parametrize("condition", [
    "Bet stands only if PS W bat first.", "Valid only if PS W Bats First", "Stand only when PS W bat first",
])
def test_a_toss_condition_marks_the_line_bat_first(condition):
    assert valid_only_if_bats_first(condition)
    got = parse_tip_text(f"PS W v ST W\n\nPS W 20 Over Runs\n\n158 Not\n{condition}")
    assert got["market"].endswith("_bf"), got["market"]


def test_a_line_with_no_condition_is_not_marked():
    assert not parse_tip_text("PS W v ST W\n\nPS W 20 Over Runs\n\n158 Not")["market"].endswith("_bf")


@pytest.mark.parametrize("post,team,odds", [
    ("Karnataka win @1.78", "Karnataka", 1.78), ("Karnataka to win @ 1.78\n\nRisky hai", "Karnataka", 1.78), ("Perth Scorchers win @1.9", "Perth Scorchers", 1.9),
])
def test_a_side_backed_to_win_at_a_price(post, team, odds):
    got = parse_tip_text(post)
    assert (got["market"], got["team"], got["odds"], got["side"], got["action"], got["units"]) == ("match_winner", team, odds, "over", "back", 1)


@pytest.mark.parametrize("post", ["India win ✅", "India win @1.5 ✅", "We win @ 1.8", "Karnataka win @1.78\n\nDone in style, thank you boys"])
def test_a_win_that_is_not_a_pick_stays_unread(post):
    assert (parse_tip_text(post) or {}).get("market") != "match_winner"
