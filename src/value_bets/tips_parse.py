"""Mirror of site/packages/engine/tips-parse.js for the Python poller (no Node required)."""
from __future__ import annotations

import re
from typing import Any

_STAT_MAP = {
    "run": "runs", "runs": "runs",
    "wicket": "wickets", "wickets": "wickets", "wkt": "wickets", "wkts": "wickets",
    "four": "fours", "fours": "fours", "4s": "fours",
    "six": "sixes", "sixes": "sixes", "6s": "sixes",
    "catch": "catches", "catches": "catches", "caught": "catches",
    "stump": "stumpings", "stumping": "stumpings", "stumpings": "stumpings",
}

_VS = re.compile(
    r"\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+v(?:s\.?|ersus)?\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b",
    re.I,
)
_ODDS = re.compile(r"(?:@|at)\s*(\d+(?:\.\d+)?)", re.I)
_PROP = re.compile(
    r"([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)"
    r"(?:\s+\b(runs?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?",
    re.I,
)
_FANCY_NAME = re.compile(r"\b(total|team|innings|fancy|session|overs?)\b", re.I)


def _side(s: str) -> str | None:
    t = (s or "").lower()
    if t in ("o", "over"):
        return "over"
    if t in ("u", "under"):
        return "under"
    return None


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip(" :.-–—"))


def parse_tip_text(text: str) -> dict[str, Any] | None:
    raw = re.sub(r"\s+", " ", (text or "").strip())
    if not raw:
        return None
    vs = _VS.search(raw)
    match_bits: dict[str, str] = {}
    if vs:
        match_bits = {"match_a": _clean(vs.group(1)), "match_b": _clean(vs.group(2))}
    odds_m = _ODDS.search(raw)
    odds_bits: dict[str, float] = {}
    if odds_m:
        o = float(odds_m.group(1))
        if o >= 1.01:
            odds_bits["odds"] = o

    prop = _PROP.search(raw)
    if prop:
        side = _side(prop.group(2))
        line = float(prop.group(3))
        has_stat = bool(prop.group(4))
        name = _clean(prop.group(1))
        if side and name and not _FANCY_NAME.search(name):
            # Without an explicit stat, lines ≥ 50 are team/match totals (fancy).
            if not has_stat and line >= 50:
                return {"kind": "fancy", "side": side, "line": line, "team": name, "market": name, **odds_bits, **match_bits}
            stat = _STAT_MAP.get((prop.group(4) or "runs").lower(), "runs")
            return {"kind": "prop", "side": side, "line": line, "player_name": name, "stat": stat, **odds_bits, **match_bits}

    fancy = re.compile(
        r"\b(?:total|team\s*runs?|innings|fancy|session)\b\s+(?:([A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+)?"
        r"\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)",
        re.I,
    ).search(raw)
    if fancy:
        side = _side(fancy.group(2))
        line = float(fancy.group(3))
        team = _clean(fancy.group(1) or "")
        if side:
            team_ok = team if team and not re.match(r"^(total|innings|fancy|session|team)$", team, re.I) else ""
            return {
                "kind": "fancy",
                "side": side,
                "line": line,
                "team": team_ok,
                "market": team_ok or "total",
                **odds_bits,
                **match_bits,
            }
    return None


def tip_id_telegram(chat_key: str, msg_id: int | str) -> str:
    return f"tg:{chat_key}:{msg_id}"


def tip_id_twitter(status_id: int | str) -> str:
    return f"x:{status_id}"
