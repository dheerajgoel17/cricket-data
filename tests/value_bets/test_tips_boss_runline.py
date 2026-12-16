"""THE BOSS terse run-line rewrite reads team lines only; site/tests/tips.test.mjs runs the same cases through tipMarketText."""

import json
import re
from pathlib import Path

from value_bets import tips_parse
from value_bets.tips_parse import parse_tip_text, tip_market_text

ROOT = Path(__file__).resolve().parents[2]
CASES = json.loads((ROOT / "tests" / "fixtures" / "boss_runline_cases.json").read_text())["cases"]


def test_boss_rewrite_matches_the_shared_cases():
    for case in CASES:
        out = tip_market_text(case["text"], case["tipster"])
        assert out == case["out"], case["text"]
        if case["pick"]:
            pick = parse_tip_text(out)
            assert {k: pick[k] for k in case["pick"]} == case["pick"], case["text"]


def test_market_and_player_words_are_not_a_team():
    for text in ("Total runs over 160", "Match total over 320", "First innings over 165", "Kohli over 100"):
        assert tip_market_text(text, "the_boss") == text
        pick = parse_tip_text(tip_market_text(text, "the_boss"))
        assert (pick["line"], pick["odds"]) == (float(text.rsplit(" ", 1)[1]), 1.85)  # the posted line at the usual default, not the Boss rate 100


def test_word_lists_are_the_sites():
    src = (ROOT / "site" / "packages" / "engine" / "tips-parse.js").read_text()

    def js_words(name):
        return frozenset(re.search(name + r" = new Set\(`(.*?)`", src, re.S)[1].split())

    assert js_words("BOSS_SIDE_WORDS") == tips_parse._BOSS_SIDE_WORDS
    assert js_words("BOSS_MARKET_WORDS") == tips_parse._BOSS_MARKET_WORDS
