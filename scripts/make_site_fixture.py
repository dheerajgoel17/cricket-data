#!/usr/bin/env python3
"""Regenerate the tiny synthetic dataset the site's JS tests run on: site/tests/fixtures/data + expectations.json.

    python scripts/make_site_fixture.py

The numbers in expectations.json are computed straight from the scripted stats in tests/site/synth.py, independently of the
parser, so the JS engine tests check real arithmetic rather than echoing the build.
"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests" / "site")]

import synth  # noqa: E402

from cricket_site import build  # noqa: E402

OUT = ROOT / "site" / "tests" / "fixtures"


def _seed_matchup_profiles(data: Path) -> None:
    """Hand + bowling style for the synth Alpha/Beta cast so fixture shards carry `mw` / `bw`."""
    # Base id → (source_id, bat, bowl). Bowlers alternate pace/spin; batters LHB/RHB.
    rows = [
        (synth.BROOK, "sBrook", "RHB", ""),
        (synth.DUCKETT, "sDuck", "LHB", ""),
        (synth.KOHLI, "sKohli", "RHB", "RM"),
        ("G Gill", "sGill", "LHB", ""),
        *[(n, f"s{n.replace(' ', '')}", "RHB", style) for n, style in zip(synth.BETA_BOWL, ("RF", "OB", "RFM", "LB", "RM"))],
        *[(n, f"s{n.replace(' ', '')}", "RHB", style) for n, style in zip(synth.ALPHA_BOWL, ("LF", "SLA", "LM", "SLC", "LFM"))],
    ]
    (data / "profiles").mkdir(parents=True, exist_ok=True)
    (data / "mappings").mkdir(parents=True, exist_ok=True)
    with (data / "profiles" / "profiles.csv").open("w", encoding="utf-8", newline="") as fh:
        fh.write("source_id,role,bat,bowl,checked\n")
        for _name, sid, bat, bowl in rows:
            fh.write(f"{sid},,{bat},{bowl},2026-01-01\n")
    with (data / "mappings" / "player_identity.csv").open("w", encoding="utf-8", newline="") as fh:
        fh.write("player_id,source_id,note\n")
        for name, sid, _bat, _bowl in rows:
            fh.write(f"{synth.pid(name)},{sid},\n")


def generate(out: Path) -> dict:
    docs, exp = synth.make_dataset()
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        z = synth.write_zip(docs, tmp / "all_json.zip")
        data = tmp / "data"
        (data / "provisional").mkdir(parents=True)
        _seed_matchup_profiles(data)
        build.build(z, data, out / "data", None, workers=1)
    for shard in (out / "data" / "sc").glob("*.json"):  # 256 scorecard shards, almost all empty here: commit only the ones with a match
        if shard.read_text(encoding="utf-8") == "{}":
            shard.unlink()
    exp["ids"] = {"brook": synth.pid(synth.BROOK), "duckett": synth.pid(synth.DUCKETT), "kohli": synth.pid(synth.KOHLI)}
    (out / "expectations.json").write_text(json.dumps(exp, indent=1) + "\n", encoding="utf-8")
    return exp


if __name__ == "__main__":
    generate(OUT)
    print(f"wrote {OUT}")
