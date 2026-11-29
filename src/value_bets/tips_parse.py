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
    "fourteen": 14, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}

_VS = re.compile(
    r"\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)(?:\s+(?:v(?:s\.?|ersus)?)\s+|\s*🆚\s*)([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b",
    re.I,
)
_PROP = re.compile(
    r"([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)"
    r"(?:\s+\b(runs?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?",
    re.I,
)
_TEAM_MARKET = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z .&'-]{0,45}?)\s+"
    r"(?:(?P<inn>[12])(?:st|nd)\s+inn(?:s|ings)?\s+)?"
    r"(?:(?P<overs>\d{1,2})\s*(?:over|ov)s?(?:\s+runs?)?|(?:team\s+(?:total\s+)?|total\s+)(?P<stat>runs|fours|sixes)|innings\s+total|(?P<inn2>[12])(?:st|nd)\s+inn(?:s|ings)?\s+runs?)"
    r"\s*[:–—-]?\s*(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<exchange_line>\d+(?:\.\d+)?)\s+(?P<exchange_side>over|under|yes|not|no|o|u))"
    r"(?=$|[\s✅🔻@])", re.I,
)
_TO_SCORE = re.compile(
    r"^(?:backed|laid)\s+(?P<team>[A-Za-z][A-Za-z .&'-]{0,45}?)\s+to\s+score\s+(?P<line>\d+(?:\.\d+)?)\s+"
    r"(?P<side>yes|not|no|over|under)\s+in\s+(?P<overs>\d{1,2})\s+overs?(?=$|[\s✅🔻@])", re.I,
)
_MATCH_TOTAL = re.compile(
    r"\btotal\s+(?:match\s+)?(?P<stat>boundaries|fours|sixes|impact\s+overs|(?:in\s+the\s+)?highest\s+(?:scoring\s+)?over)\s*[:–—-]?\s+"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|"
    r"(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])", re.I,
)
_BOWLER_RUNS = re.compile(
    r"\b(?:most|highest)\s+runs?\s+(?:given|conceded)\s+by\s+a\s+bowler\s+"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])", re.I,
)
_SERIES_TAIL = re.compile(r"\s+(?:\d+(?:st|nd|rd|th)\s+)?(?:odi|t20i?|test|match)\b.*$", re.I)
_WINNER = re.compile(
    r"^(?P<sel>draw|[A-Za-z][A-Za-z .&'-]{0,45}?)\s+(?P<act>backed|back|laid|lay)(?:\s+(?:again|more))?\s*"
    r"(?:@\s*)?(?P<odds>\d+(?:\.\d+)?|evens?)(?=$|[\s✅🔻#])", re.I,
)
_FANCY_NAME = re.compile(r"\b(total|team|innings|fancy|session|overs?)\b", re.I)
_RESULTISH = re.compile(
    r"\b(won|wins|winning|lost|loss|lose|losing|done|booked|cashed?\s*out|"
    r"green(?:ed|ing)?\s*up|profit|personally|my\s+pnl|banked)\b",
    re.I,
)
_CASHOUT = re.compile(
    r"\b(?:green(?:ed|ing)?(?:\s+(?:up|out|both\s+sides?)|(?=\s+(?:at|@|odds)))|cash(?:ed|ing)?[ -]?out|"
    r"(?:full\s+)?exit(?:ed|ing)?(?=\s+(?:at|@|odds))|"
    r"squar(?:e|ed|ing)[ -]+off|book(?:ed|ing)?\s+(?:(?:profit\s+)?(?:on\s+)?both\s+sides?|(?:profit|loss)(?=\s+(?:at|@|odds))))\b", re.I,
)

_ADJUSTMENT = re.compile(
    r"\b(?:partial(?:ly)?\s+(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|exit(?:ed|ing)?)|"
    r"(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|cover(?:ed|ing)?)\s+half|"
    r"(?:cut|reduce[ds]?|trim(?:med|ming)?)\s+(?:the\s+)?(?:stake|exposure|liability)|"
    r"(?:add(?:ed|ing)?|top(?:ped|ping)?\s+up)\s+\d+(?:\.\d+)?\s*(?:u|units?|points?)\b)", re.I,
)


def _tip_caption(text: str) -> str:
    return re.split(r"\n\s*(?:available at\b|#)", text, maxsplit=1, flags=re.I)[0]


def is_position_update(text: str) -> bool:
    caption = _tip_caption(text)
    return bool(_CASHOUT.search(caption) or _ADJUSTMENT.search(caption))


def cashout_odds(text: str) -> float | None:
    text = _tip_caption(text)
    if _ADJUSTMENT.search(text) or re.search(r"\b(?:partial(?:ly)?|half|if|when|once|target|can|could|might|avoid|never|wait|not)\b|%|don't", text, re.I):
        return None
    update = _CASHOUT.search(text)
    if not update:
        return None
    quote = re.sub(r"^\s*(?:now\s+)?(?:at\s*|@\s*|odds\s+)?", "", text[update.end():], count=1, flags=re.I)
    price = re.match(r"^(\d+\.\d+)\b", quote)
    if price and not re.match(r"\s*(?:(?:or|to)\b|[-–/])", quote[price.end():], re.I):
        return _extract_odds(f"@ {price[1]}")
    return parse_odds_words(quote) if re.match(r"^(?:[a-z]+|\d+)\s+point\s+", quote, re.I) else None


_RECAP = re.compile(
    r"\b(?:cash(?:ed|out|\s+out)\b|green(?:ed|ing)?\s+up|my\s+pnl|personally|"
    r"(?:easy|easiest|another|session|big)\s+win|(?:won|lost|booked|banked)\b|what you guys (?:done|did))\b", re.I,
)
_SLIP = re.compile(
    r"\b(?:select match:\s*all|show details|stakes\s+(?:total|\d)|"
    r"\d{1,2} [a-z]{3} \d{4},? \d{1,2}:\d{2}\s+(?:open|won|lost))\b", re.I,
)


_EXCHANGE_WORDS = ("yes", "no", "not")


def _half(side_word: str, line: float) -> float:
    """Exchange Yes/No at N: Yes wins on N or more (over N-0.5), No on N-1 or fewer (under N-0.5)."""
    return line - 0.5 if side_word.lower() in _EXCHANGE_WORDS and line == int(line) else line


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
        r"\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s*point\s*"
        r"(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]+(one|two|three|four|five|six|seven|eight|nine))?|"
        r"(zero|one|two|three|four|five|six|seven|eight|nine|\d{1,2}))\b",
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
    frac = _WORD_NUM[m[2]] + _WORD_NUM.get(m[3], 0) if m[2] else _WORD_NUM.get(m[4], m[4])
    try:
        n = float(f"{whole}.{frac}")
    except ValueError:
        return None
    return n if n >= 1.01 else None


def _extract_odds(raw: str) -> float | None:
    words = parse_odds_words(raw)
    if words is not None:
        return words
    if re.search(r"(?:@|at|odds)\s*evens?\b", raw, re.I):
        return 2.0
    m = re.search(r"(?:@|at|odds)\s*(\d+(?:\.\d+)?)", raw, re.I)
    if not m:
        return None
    o = float(m.group(1))
    return o if o >= 1.01 else None


def _extract_action(raw: str) -> str:
    if re.search(r"\b(laying|lays|laid|lay)\b", raw, re.I):
        return "lay"
    if re.search(r"\b(backing|backs|back)\b", raw, re.I):
        return "back"
    return "back"


_UNIT_AMOUNT = 10_000
_NUM = r"\d{1,3}(?:,\d{2,3})+|\d{4,7}"
_AMOUNT = re.compile(
    rf"(?:(?:₹|\brs\.?|\binr)\s*(?P<a>{_NUM})\b)|(?:\b(?P<b>{_NUM})\s*(?:₹|/-|\brs\b|\binr\b))|"
    rf"(?:\b(?:stake|amount|bet|invest\w*)\s*[:\-]?\s*(?P<c>{_NUM})\b)", re.I,
)


def _extract_units(raw: str) -> float:
    patterns = [
        re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:units?|u)\b", re.I),
        re.compile(r"\b(\d+(?:\.\d+)?)\s*points?\b", re.I),
        re.compile(r"\b(?:lay|lays|laid|laying|back|backs|backing)\s+(\d+(?:\.\d+)?)\b", re.I),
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
    amount = _AMOUNT.search(raw)
    if amount:  # 1 unit is 10,000, so 12,500 is 1.25 units
        value = float((amount["a"] or amount["b"] or amount["c"]).replace(",", "")) / _UNIT_AMOUNT
        if 0 < value <= 1000:
            return round(value, 4)
    word_u = re.search(r"\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:units?|u|points?)\b", raw, re.I)
    if word_u and word_u.group(1).lower() in _WORD_NUM:
        return float(_WORD_NUM[word_u.group(1).lower()])
    return 1.0


def classify_tip_intent(raw: str, pick: dict[str, Any] | None) -> str:
    if not (pick and pick.get("kind") and pick.get("side") is not None and pick.get("line") is not None):
        return "commentary"
    caption = _tip_caption(raw)
    return "result_update" if _CASHOUT.search(caption) or _ADJUSTMENT.search(caption) or _RECAP.search(caption) or _SLIP.search(caption) else "tip"



def parse_tip_text(text: str) -> dict[str, Any] | None:
    raw = re.sub(r"\s+", " ", (text or "").strip())
    raw = re.sub(r"^[^A-Za-z0-9]+", "", raw)  # leading marker emoji (✴️ 🌟 •) would defeat the anchored patterns
    if not raw:
        return None
    vs = _VS.search(re.sub(r"(?:https?://)?[\w-]+(?:\.[\w-]+)*\.(?:com|net|pro|in|co|io|org|app)\b\S*", " ", raw))  # "Available at zircon7.com NZ🆚IND": the site is not a side
    match_bits: dict[str, str] = {}
    if vs:
        match_bits = {"match_a": _clean(vs.group(1)), "match_b": _clean(_SERIES_TAIL.sub("", vs.group(2)))}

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
    labelled = _TEAM_MARKET.match(raw)
    if labelled:
        overs = int(labelled["overs"] or 0)
        stat = (labelled["stat"] or "runs").lower()
        side = (labelled["side"] or labelled["exchange_side"]).lower()
        pick = {"kind": "fancy", "team": _clean(labelled["team"]),
                "market": f"overs_{overs}" if overs else f"team_total_{stat}",
                "inn": int(labelled["inn"] or labelled["inn2"] or 0), "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(labelled["line"] or labelled["exchange_line"])), **stake_bits, **match_bits}
    scored = _TO_SCORE.match(raw)
    if not pick and scored:
        side = scored["side"].lower()
        pick = {"kind": "fancy", "team": _clean(scored["team"]), "market": f"overs_{int(scored['overs'])}",
                "inn": 0, "side": "over" if side in ("yes", "over") else "under",
                "line": _half(side, float(scored["line"])), **stake_bits, **match_bits}
    won = _WINNER.match(raw)
    if not pick and won and not re.search(r"\b(?:to\s+score|total|runs?|overs?)\b", raw, re.I):
        back = won["act"].lower().startswith("back")
        draw = won["sel"].lower() == "draw"
        pick = {"kind": "fancy", "team": "" if draw else _clean(won["sel"]), "inn": 0,
                "market": "match_draw" if draw else "match_winner", "side": "over" if back else "under", "line": 0.5,
                **stake_bits, "action": "back" if back else "lay", **match_bits}
        pick["odds"] = _extract_odds(f"@ {won['odds']}") or 1.85
    mtotal = _MATCH_TOTAL.search(raw)
    if not pick and mtotal:
        side = (mtotal["side"] or mtotal["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_" + ("highest_over" if "highest" in mtotal["stat"].lower() else re.sub(r"\s+", "_", mtotal["stat"].lower())), "inn": 0,
                "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(mtotal["line"] or mtotal["xline"])), **stake_bits, **match_bits}
    bowler = _BOWLER_RUNS.search(raw)
    if not pick and bowler:
        side = (bowler["side"] or bowler["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_bowler_runs", "inn": 0, "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(bowler["line"] or bowler["xline"])), **stake_bits, **match_bits}
    prop = _PROP.search(raw)
    if not pick and prop:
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

    intent = classify_tip_intent(text, pick)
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


_SLIP_FOURS = re.compile(
    r"(?P<inn>1\s*st|ist|[1l]|first|2\s*nd|second)\s*inn(?:ings)?\s*-\s*(?:P&L\s*)?(?P<team>[A-Za-z][A-Za-z .&']*?)\s+(?:Stakes\s+)?(?:P&L\s+)?"
    r"Total\s+(?P<stat>Fours|Sixes)\s+(?P<side>Over|Under)\s+(?P<line>\d+(?:\.\d+)?)(?:[^A-Za-z]{0,60}?Odds:\s*(?P<odds>\d+(?:\.\d+)?))?", re.I,
)
_SLIP_SESSION = re.compile(
    r"(?P<inn>[1Il2]|first|second)\s*inn(?:ings)?\s+overs\s+0\s+to\s+(?P<n>\d{1,3})\s*-\s*(?P<team>[A-Za-z][A-Za-z .&']*?)\s+total\s+"
    r"(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)(?P<tail>.{0,120})", re.I,
)
_SLIP_20 = re.compile(
    r"(?P<n>\d{1,2})\s+Over\s+Runs?\s+(?P<team>[A-Za-z]{2,5})\s+Stakes\s+[\d.]+\s+[+-][\d.]+\s+Runs/Odds:\s*(?P<line>\d+)", re.I,
)


def _slip_inn(token: str) -> int:
    return 2 if token.lower().startswith(("2", "second")) else 1


def slip_picks(text: str) -> list[dict[str, Any]]:
    """Every bet on a bookmaker slip screenshot (OCR text): a team's 1st / 2nd innings total fours or sixes, a Test session line (overs 0 to N), a 20 over runs line.
    A slip lists several bets and the plain parser reads one, so this is tried first. The stake on a session slip (when the slip prints one) sets the units, 10,000 = 1."""
    raw = re.sub(r"\s+", " ", text or "")
    picks: list[dict[str, Any]] = []
    seen: set = set()

    def add(pick: dict[str, Any]) -> None:
        key = (pick["team"].lower(), pick["market"], pick["inn"], pick["side"], pick["line"])
        if key not in seen:
            seen.add(key)
            picks.append({**pick, "action": "back", "intent": "tip"})

    for m in _SLIP_FOURS.finditer(raw):
        stat = m["stat"].lower()
        add({"kind": "fancy", "team": _clean(m["team"]), "market": f"team_total_{stat}", "inn": _slip_inn(m["inn"]), "side": m["side"].lower(),
             "line": float(m["line"]), "units": 1.0, "odds": float(m["odds"]) if m["odds"] else 1.85})
    for m in _SLIP_SESSION.finditer(raw):
        tail = m["tail"]
        odds = re.search(r"Total Odds\s+(\d+(?:\.\d+)?)", tail)
        won = re.search(r"(?:You Won|Potential Win)\s+([\d.]+)", tail)
        stake = re.search(r"Stake\s+([\d.]+)", tail)
        o = float(odds[1]) if odds else 1.85
        amount = float(won[1]) / o if won and odds else (float(stake[1]) if stake else 0.0)
        add({"kind": "fancy", "team": _clean(m["team"]), "market": f"overs_{int(m['n'])}", "inn": _slip_inn(m["inn"]), "side": m["side"].lower(),
             "line": float(m["line"]), "units": round(amount / _UNIT_AMOUNT, 2) if amount >= 1000 else 1.0, "odds": o})
    for m in _SLIP_20.finditer(raw):
        add({"kind": "fancy", "team": _clean(m["team"]).upper(), "market": f"overs_{int(m['n'])}", "inn": 0, "side": "over",
             "line": float(m["line"]) - 0.5, "units": 1.0, "odds": 1.85})
    return picks
