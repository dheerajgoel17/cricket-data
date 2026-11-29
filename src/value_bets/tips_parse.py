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

_WORD_NUM = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13,
    "fourteen": 14, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
}

_VS = re.compile(
    r"\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+v(?:s\.?|ersus)?\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b",
    re.I,
)
_PROP = re.compile(
    r"([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)"
    r"(?:\s+\b(runs?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?",
    re.I,
)
_FANCY_NAME = re.compile(r"\b(total|team|innings|fancy|session|overs?)\b", re.I)
_RESULTISH = re.compile(
    r"\b(won|wins|winning|lost|loss|lose|losing|done|booked|cashed?\s*out|"
    r"green(?:ed|ing)?\s*up|profit|personally|my\s+pnl|banked)\b",
    re.I,
)
_GREENISH = re.compile(
    r"\b(green(?:ed|ing)?\s*up|cash(?:ed|ing)?\s*out|reduce(?:d|s)?\s+(?:stake|liability|units?)|hedge(?:d|s)?)\b",
    re.I,
)


def _side(s: str) -> str | None:
    t = (s or "").lower()
    if t in ("o", "over"):
        return "over"
    if t in ("u", "under"):
        return "under"
    return None


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip(" :.-–—"))


def parse_odds_words(raw: str) -> float | None:
    t = (raw or "").lower()
    m = re.search(
        r"\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s*point\s*(fifty|five|zero|\d{1,2})\b",
        t,
    )
    if not m:
        return None
    whole_s = m.group(1)
    whole = _WORD_NUM.get(whole_s, None)
    if whole is None:
        try:
            whole = int(whole_s)
        except ValueError:
            return None
    frac = m.group(2)
    if frac in ("fifty", "five"):
        frac = "5"
    if frac == "zero":
        frac = "0"
    try:
        n = float(f"{whole}.{frac}")
    except ValueError:
        return None
    return n if n >= 1.01 else None


def _extract_odds(raw: str) -> float | None:
    words = parse_odds_words(raw)
    if words is not None:
        return words
    m = re.search(r"(?:@|at|odds)\s*(\d+(?:\.\d+)?)", raw, re.I)
    if not m:
        return None
    o = float(m.group(1))
    return o if o >= 1.01 else None


def _extract_action(raw: str) -> str:
    if re.search(r"\b(laying|lays|lay)\b", raw, re.I):
        return "lay"
    if re.search(r"\b(backing|backs|back)\b", raw, re.I):
        return "back"
    return "back"


def _extract_units(raw: str) -> float:
    patterns = [
        re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:units?|u)\b", re.I),
        re.compile(r"\b(\d+(?:\.\d+)?)\s*points?\b", re.I),
        re.compile(r"\b(?:lay|lays|laying|back|backs|backing)\s+(\d+(?:\.\d+)?)\b", re.I),
        re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:unit|u)\s+(?:lay|back|at|@)", re.I),
    ]
    for cre in patterns:
        m = cre.search(raw)
        if not m:
            continue
        n = float(m.group(1))
        if n <= 0 or n > 1000:
            continue
        around = raw[max(0, m.start() - 8) : m.end() + 8]
        if re.search(r"(?:@|odds)\s*\d", around, re.I) and n < 5 and "." in m.group(1):
            continue
        return round(n, 4)
    word_u = re.search(r"\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:units?|u|points?)\b", raw, re.I)
    if word_u and word_u.group(1).lower() in _WORD_NUM:
        return float(_WORD_NUM[word_u.group(1).lower()])
    return 1.0


def classify_tip_intent(raw: str, pick: dict[str, Any] | None) -> str:
    has_pick = bool(pick and pick.get("kind") and pick.get("side") is not None and pick.get("line") is not None)
    if has_pick and not _RESULTISH.search(raw):
        return "tip"
    if has_pick and _RESULTISH.search(raw) and re.search(r"\b(over|under|lay|back|@|odds)\b", raw, re.I):
        return "tip"
    if _GREENISH.search(raw) and has_pick:
        return "result_update"
    if _RESULTISH.search(raw) and not has_pick:
        return "commentary"
    if has_pick:
        return "tip"
    return "commentary"


def parse_tip_text(text: str) -> dict[str, Any] | None:
    raw = re.sub(r"\s+", " ", (text or "").strip())
    if not raw:
        return None
    vs = _VS.search(raw)
    match_bits: dict[str, str] = {}
    if vs:
        match_bits = {"match_a": _clean(vs.group(1)), "match_b": _clean(vs.group(2))}

    # Missing odds → default 1.85 (tipster posts often omit price).
    odds = _extract_odds(raw)
    if odds is None:
        odds = 1.85
    action = _extract_action(raw)
    units = _extract_units(raw)
    stake_bits: dict[str, Any] = {"action": action, "units": units, "odds": odds}
    if action == "lay":
        stake_bits["liability_u"] = units

    pick: dict[str, Any] | None = None
    prop = _PROP.search(raw)
    if prop:
        side = _side(prop.group(2))
        line = float(prop.group(3))
        has_stat = bool(prop.group(4))
        name = _clean(prop.group(1))
        if side and name and not _FANCY_NAME.search(name):
            if not has_stat and line >= 50:
                pick = {"kind": "fancy", "side": side, "line": line, "team": name, "market": name, **stake_bits, **match_bits}
            else:
                stat = _STAT_MAP.get((prop.group(4) or "runs").lower(), "runs")
                pick = {"kind": "prop", "side": side, "line": line, "player_name": name, "stat": stat, **stake_bits, **match_bits}

    if not pick:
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
                pick = {
                    "kind": "fancy",
                    "side": side,
                    "line": line,
                    "team": team_ok,
                    "market": team_ok or "total",
                    **stake_bits,
                    **match_bits,
                }

    intent = classify_tip_intent(raw, pick)
    if not pick:
        # Only tag result/green chatter; plain chat stays None (poller skips either way).
        if intent == "result_update" or (intent == "commentary" and _RESULTISH.search(raw)):
            return {"intent": intent, **stake_bits, **match_bits}
        return None
    return {**pick, "intent": intent}


def tip_id_telegram(chat_key: str, msg_id: int | str) -> str:
    return f"tg:{chat_key}:{msg_id}"


def tip_id_twitter(status_id: int | str) -> str:
    return f"x:{status_id}"
