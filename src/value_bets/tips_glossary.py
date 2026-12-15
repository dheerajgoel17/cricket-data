"""Each tipster's own words for teams, learned from bets that were graded.

A tipster writes "Mi" for MI Emirates or "ADKR" for Abu Dhabi Knight Riders. When a bet is graded from the scorecard, the names it was saved
with are compared with the match it settled on, and a short name that stood for a full one is kept for that tipster. Only bets that passed
the agreement gate are saved as bets at all, so a name is learned only from a post the parser and the readers read the same way.

A learned name is a fallback: settlement tries the words as written first, and uses the glossary only when they find no match. It stays a
name for one team; it never makes a match that the day's schedule does not have.

The file holds team names and counts only, never a post's words.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from . import archive

ROOT = Path(__file__).resolve().parents[2]
PATH = ROOT / "value_bets" / "out" / "tips_glossary.json"
SEED = ROOT / "config" / "tips_glossary_seed.json"
GRADED = ("won", "lost", "void", "push")


def load(path: Path = PATH, seed: Path = SEED) -> dict[str, Any]:
    """{"aliases": {tipster_key: {short_key: {"name": full, "seen": n}}}}: the seed first, then what was learned."""
    out: dict[str, Any] = {"aliases": {}}
    for source in (seed, path):
        try:
            data = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for tipster, names in (data.get("aliases") or {}).items():
            out["aliases"].setdefault(tipster, {}).update({archive.team_key(k): v for k, v in names.items() if isinstance(v, dict) and v.get("name")})
    return out


def save(glossary: dict[str, Any], path: Path = PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(glossary, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")


def alias(glossary: dict[str, Any], tipster_key: str, name: str) -> str | None:
    """The full team a tipster means by a short name, if a graded bet showed it."""
    if not name:
        return None
    hit = (glossary.get("aliases") or {}).get(tipster_key or "", {}).get(archive.team_key(name))
    return hit["name"] if hit and not hit.get("conflict") else None


def _pairs(tip: dict, patch: dict) -> list[tuple[str, str]]:
    """(written, settled) pairs for the names a graded bet was saved with that differ from the match it settled on."""
    written = [str(tip.get(k) or "").strip() for k in ("match_a", "match_b")]
    settled = [str(patch.get(k) or "").strip() for k in ("match_a", "match_b")]
    out: list[tuple[str, str]] = []
    if all(written) and all(settled):
        keys = [archive.team_key(n) for n in settled]
        same = [archive.team_key(w) in keys for w in written]
        if same.count(True) == 1:  # one side as written, so the other written name is the other side
            short = written[same.index(False)]
            full = next(n for n in settled if archive.team_key(n) != archive.team_key(written[same.index(True)]))
            out.append((short, full))
    team, side = str(tip.get("team") or "").strip(), str(patch.get("team") or "").strip()
    if team and side and archive.team_key(team) != archive.team_key(side) and side in settled:
        out.append((team, side))
    seen: dict[str, tuple[str, str]] = {}
    for w, f in out:
        if 1 < len(archive.team_key(w)) < len(archive.team_key(f)):
            seen.setdefault(archive.team_key(w), (w, f))
    return list(seen.values())  # a shorter name for a longer one, never the other way


def learn(glossary: dict[str, Any], graded: list[tuple[dict, dict]]) -> int:
    """Add the short names that graded bets showed. -> how many names were new. A short name already learned for another team is dropped
    for that tipster: one name, two teams is a name the glossary cannot use."""
    new = 0
    book = glossary.setdefault("aliases", {})
    for tip, patch in graded:
        if patch.get("status") not in GRADED or not tip.get("tipster_key"):
            continue
        names = book.setdefault(str(tip["tipster_key"]), {})
        for short, full in _pairs(tip, patch):
            key = archive.team_key(short)
            have = names.get(key)
            if have is None:
                names[key] = {"name": full, "seen": 1}
                new += 1
            elif have.get("name") == full:
                have["seen"] = int(have.get("seen") or 0) + 1
            elif not have.get("conflict"):
                names[key] = {"name": have["name"], "seen": 0, "conflict": True}  # kept so it is not learned again, never used
    return new
