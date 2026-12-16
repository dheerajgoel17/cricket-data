"""The golden tips corpus (tests/fixtures/tips_golden.json) through the Python reader, and the tipster settings file it covers.

site/tests/tips-golden.test.mjs runs the same cases through the JS reader."""

import json
import re
from pathlib import Path

from value_bets import tips_edgegod, tipster_settings
from value_bets.tips_parse import parse_tip_text, tip_market_text

ROOT = Path(__file__).resolve().parents[2]
GOLDEN = json.loads((ROOT / "tests" / "fixtures" / "tips_golden.json").read_text(encoding="utf-8"))["cases"]
CONFIG = json.loads((ROOT / "config" / "tipsters.json").read_text(encoding="utf-8"))
FIELDS = ("market", "side", "line", "odds")


def _got(pick):
    return None if not pick or pick.get("intent") != "tip" else {k: pick.get(k) for k in FIELDS}


def test_golden_cases_read_the_same_in_python():
    for case in GOLDEN:
        if "sheet_row" in case:
            pick = tips_edgegod.map_bet(case["sheet_row"])
            assert pick == case["pick"], case["sheet_row"]["BET"]
        else:
            pick = parse_tip_text(tip_market_text(case["text"], case["tipster"]))
        assert _got(pick) == case["expect"], case.get("text")


def test_every_tipster_in_the_settings_file_has_a_golden_case():
    assert {t["tipster_key"] for t in CONFIG["tipsters"]} <= {c["tipster"] for c in GOLDEN}
    assert {c["tipster"] for c in GOLDEN} <= set(tipster_settings.tipsters())


def test_settings_file_uses_only_described_settings_and_its_sources_match_its_channels():
    base = {"tipster_key", "name", "tg_kind", "tg_channel", "x_handle", "avatar", "avatar_local"}
    described = set(CONFIG["_settings"])
    for t in CONFIG["tipsters"]:
        assert set(t) - base <= described, t["tipster_key"]
        channels = {"telegram": "tg_channel", "twitter": "x_handle", "sheet": "sheet"}
        assert sorted(t["sources"]) == sorted(s for s, field in channels.items() if t.get(field)), t["tipster_key"]
    from value_bets.tips_poll import _SHEET_READERS

    assert {t["sheet"] for t in CONFIG["tipsters"] if t.get("sheet")} <= set(_SHEET_READERS)


def test_no_tipster_key_is_written_into_the_readers():
    """Tipster habits live in config/tipsters.json; the shared readers look them up instead of naming a tipster."""
    keys = [t["tipster_key"] for t in CONFIG["tipsters"]]
    files = ["src/value_bets/tips_parse.py", "src/value_bets/tips_settle.py", "src/value_bets/tips_poll.py", "src/value_bets/tips_tg_private.py",
             "src/value_bets/tips_repair.py", "site/packages/engine/tips-parse.js", "site/packages/engine/tips.js", "site/api/tips.js",
             "site/api/tips-ingest.js"]
    for rel in files:
        src = (ROOT / rel).read_text(encoding="utf-8")
        for key in keys:
            assert not re.search(rf"""["']{re.escape(key)}["']""", src), f"{rel} names {key}"
