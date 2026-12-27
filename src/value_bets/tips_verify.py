"""Post-read guardrails for tip plays that the model proposals and rule parser must pass before anything is written."""
from __future__ import annotations

import re
from typing import Any

# "0.4 or 0.3 unit": a stake given as a range; the reader takes its first figure
STAKE_RANGE = re.compile(
    r"(?<![\d.])(\d+(?:\.\d+)?)\s*(?:or|to|/)\s*(\d+(?:\.\d+)?)\s*(?:units?|u|stakes?)\b", re.I
)


def _is_fixture_team(name: Any, fixtures: list[dict] | None) -> bool:
    name = str(name or "").strip()
    if not name:
        return False
    from .tips_settle import _team_match

    for fixture in fixtures or []:
        a, b = str(fixture.get("a") or fixture.get("team_a") or ""), str(fixture.get("b") or fixture.get("team_b") or "")
        if not a or not b:
            continue
        for female in (False, True):
            if any((_team_match(name, (a, b), female) or "").casefold() == side.casefold() for side in (a, b)):
                return True
    return False


def validate_play(pick: dict, evidence_text: str, fixtures: list[dict] | None = None) -> str:
    """Return why a proposed play cannot be trusted, or "" when it passes: a team name entered as a player prop.

    The reader has already checked every number against the post/OCR.
    """
    if pick.get("kind") == "prop" and _is_fixture_team(pick.get("player_name"), fixtures):
        return f"player prop subject {pick.get('player_name')!r} is a fixture team, not a player"
    return ""
