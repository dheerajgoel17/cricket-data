"""Mirror of site/packages/engine/tips-parse.js for the Python poller (no Node required)."""
from __future__ import annotations

import math
import re
from typing import Any

from . import tipster_settings
from .fancy import day_runs_key

_STAT_MAP = {
    "run": "runs", "runs": "runs",
    "wicket": "wickets", "wickets": "wickets", "wkt": "wickets", "wkts": "wickets",
    "four": "fours", "fours": "fours", "4s": "fours",
    "six": "sixes", "sixes": "sixes", "6s": "sixes",
    "ball": "balls", "balls": "balls",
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
    r"([A-Za-z][A-Za-z .'-]{1,40}?(?:\s+(?:U|Under\s?)\d{2})?)\s+\b(over|under|overs|unders|o|u)\b\s+(\d+(?:\.\d+)?)"
    r"(?:\s+\b(runs?|balls?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?",
    re.I,
)
_TEAM_MARKET = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z .&'-]{0,45}?(?:\s+U19)?)\s+"
    r"(?:(?P<inn>[12])(?:st|nd)\s+inn(?:s|ings)?\s+)?"
    r"(?:(?P<overs>\d{1,2})\s*(?:over|ov)s?(?:\s+(?:runs?|total))?|(?:team\s+(?:total\s+)?|total\s+)(?P<stat>runs|fours|sixes)|innings\s+total|(?P<inn2>[12])(?:st|nd)\s+inn(?:s|ings)?\s+runs?)"
    r"\s*[:–—-]?\s*(?:(?P<side>over|under|overs|unders|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<exchange_line>\d+(?:\.\d+)?)\s+(?P<exchange_side>over|under|overs|unders|yes|not|no|o|u))"
    r"(?=$|[\s✅🔻@])", re.I,
)
_SESSION_IN_OVERS = re.compile(  # "Australia over 48.5 in 15 overs - 2nd Innings of the current test": a side's session, not a player "Australia"
    r"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,45}?(?:\s+U19)?)\s+(?P<side>over|under|o|u|yes|not|no)\s+(?P<line>\d+(?:\.\d+)?)\s+in\s+(?P<overs>\d{1,2})\s*overs?(?=$|[\s✅🔻@,–—-])", re.I,
)
_TO_SCORE = re.compile(
    r"^(?:backed|laid)\s+(?P<team>[A-Za-z][A-Za-z .&'-]{0,45}?)\s+to\s+score\s+(?P<line>\d+(?:\.\d+)?)\s+"
    r"(?P<side>yes|not|no|over|under)\s+in\s+(?P<overs>\d{1,2})\s+overs?(?=$|[\s✅🔻@])", re.I,
)
_SESSION_FIRST = re.compile(  # "6 OVER AUS 60 RUNS YES KARO", "6 Over 44 YES": the session first, then the side and its line
    r"^(?P<overs>\d{1,2})\s*overs?\s+(?:(?P<team>[A-Za-z][A-Za-z .&'-]{0,30}?)\s+)?(?P<line>\d+(?:\.\d+)?)\s*(?:runs?\s+)?(?P<side>yes|not|no|over|under)\b", re.I,
)
_MATCH_TOTAL = re.compile(
    r"\b(?:total\s+(?:match\s+)?|match\s+(?:total\s+)?)(?P<stat>runs|boundaries|fours|sixes|impact\s+overs|six\s+hitters|dismissals|wickets?|wkts?|overs|(?:in\s+the\s+)?highest\s+(?:scoring\s+)?over)\s*[:–—-]?\s+"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|"
    r"(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])", re.I,
)
_FOW = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+fall\s+of\s+(?:(?:1st|first)\s+)?(?P<n>\d{1,2})(?:st|nd|rd|th)?\s+wickets?\s+(?:runs?\s*)?[:–—-]?\s*"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])", re.I,
)
_FOW_WKT = re.compile(  # "Melbourne Stars 3 Wkt Runs 80 Not": score at the fall of the 3rd wicket
    r"(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+(?P<n>\d{1,2})(?:st|nd|rd|th)?\s+(?:wkt|wickets?)\s+runs?\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>over|under|yes|not|no|o|u)\b", re.I,
)
_COMPACT_VS = re.compile(r"\b([A-Z]{2,12}(?:U19)?)(?:vs|v)([A-Z]{2,12}(?:U19)?)\b")
_RUNLINE = re.compile(
    r"^(?:(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,35}?)\s+)?(?P<market>lambi|first innings total)\s+"
    r"(?P<line>\d+(?:\.\d+)?)\s*[|:]?\s+(?P<side>yes|no|not|over|under)\b", re.I,
)
_FIRST_INN_SIDE = re.compile(r"^first\s+innings\s+(?:total|runs)\s+(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)\b", re.I)
_TEAM_STAT_LINE = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+(?:total\s+)?(?P<stat>fours?|forus|sixes?|dismissals?)\s+(?:line\s+)?(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)\b", re.I,
)
_TEAM_LINE_STAT = re.compile(  # "Scorchers 12.5 over fours": the same line with the stat said last
    r"^(?P<team>[A-Za-z][A-Za-z .&'-]{1,40}?)\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>over|under)\s+(?P<stat>fours?|sixes?)\b", re.I,
)
# A sportsbook receipt can put the fixture and competition before an innings-market label.
# Preserve that market's named team instead of letting the generic "total sixes" matcher eat it.
_IMAGE_TEAM_STAT = re.compile(
    r"\b(?:(?P<inn>first|second|1st|2nd)\s+)?l?[il]nnings\s*[-–—:]\s*"
    r"(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{1,35}?)\s+total\s+(?P<stat>fours?|sixes?)"
    r"\s+(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)\b", re.I,
)
_FILLER = re.compile(r"^(?:same\s+bet|same\s+match\s+maii|(?:else\s+)?(?:(?:you|u)\s+)?can\s+take|also|and)\s+", re.I)
_IMAGE_TOTAL = re.compile(r"^Image market:\s*(first|second) innings - ([A-Za-z][A-Za-z .'-]{0,45}) total\s*$", re.M | re.I)
_BUNDLE_TEAM_LINE = re.compile(r"^([A-Za-z][A-Za-z .'-]{1,35})\s+(\d+(?:\.\d+)?)\s+(yes|not|no|over|under)\b", re.I)
_STAKED_RUNLINE = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z .'-]{1,30})\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>yes|not|no|overs?|unders?)\s*[!✅]*$", re.I,
)
_TEAM_LINE_FIRST = re.compile(  # "AUS women 340.5 UNDERS @ 1.87 Take it in sportsbook"
    r"^(?P<team>[A-Za-z][A-Za-z .'-]{1,40}?)\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>yes|not|no|overs?|unders?|over|under)\b", re.I,
)
_WINNER_PREFIX = re.compile(
    r"^(?P<act>backed|backing|laid|laying)(?:\s+(?:again|more))?\s+"
    r"(?P<sel>[A-Za-z][A-Za-z0-9 .&'-]{0,45}?)(?:\s+(?:again|more))?\s+"
    r"(?:(?:@|at\b)\s*)?(?P<odds>\d+(?:\.\d+)?|evens?)(?=$|[\s✅🔻#])", re.I,
)
# "Karnataka win @1.78" / "Perth Scorchers to win @ 1.9": a winner backed, named by the side alone on the first line with its price.
_WINS_AT = re.compile(r"^(?P<team>[A-Za-z][A-Za-z .&'-]{2,40}?)\s+(?:to\s+)?win\s*@\s*(?P<odds>\d+(?:\.\d+)?)[^\w\n]*$", re.I)
_ANNOUNCED_PP = re.compile(
    r"^(?P<player>[A-Za-z][A-Za-z .'-]{1,40})\s+PP\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>yes|not|no|over|under)\b", re.I,
)
_PERFORMANCE = re.compile(
    r"^(?P<player>[A-Za-z][A-Za-z .'-]{1,40}?)\s+(?:(?:player\s+)?performance|PP)\s+"
    r"(?P<side>yes|not|no|over|under)\s+(?P<line>\d+(?:\.\d+)?)\b", re.I,
)
_PERFORMANCE_LINE_FIRST = re.compile(  # "Holder player performance 30 yes": the line before the side
    r"^(?P<player>[A-Za-z][A-Za-z .'-]{1,40}?)\s+(?:(?:player\s+)?performance|PP)\s+"
    r"(?P<line>\d+(?:\.\d+)?)\s+(?P<side>yes|not|no|over|under)\b", re.I,
)
_ANNOUNCED_HIGH_OVER = re.compile(
    r"^highest\s+runs?\s+in\s+an\s+over\s+(?P<line>\d+(?:\.\d+)?)\s+(?P<side>yes|not|no|over|under)\b", re.I,
)
_PREMATCH = re.compile(r"^pre[ -]?match\s+(?:bets?|beta)\s+for\b", re.I)

_PSHIP = re.compile(
    r"\bhighest\s+(?:pship|partnership)\s+balls?\s+"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@|])", re.I,
)
_BOWLER_RUNS = re.compile(
    r"\b(?:most|highest)\s+runs?\s+(?:given|conceded)\s+by\s+a\s+bowler\s+"
    r"(?:(?P<side>over|under|yes|not|no|o|u)\s+(?P<line>\d+(?:\.\d+)?)|(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])", re.I,
)
_BOWLER_DOTS = re.compile(
    r"\b(?:most|highest)\s+dot\s+balls?\s+by\s+(?:a|one|any)\s+bowler\s*[:–—-]?\s+"
    r"(?:(?P<side>over|under|yes|not|no)\s+(?P<line>\d+(?:\.\d+)?)|"
    r"(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|not|no))\b", re.I,
)
_FIXTURE_NOISE = re.compile(r"\s+(?:live|don|play|playing|taking|let|match|test|starts?|asia|ilt20|smat|stake|very|take|hope|tough|good|everyone|available|bet|better|plenty|syad|syed|no)\b.*$|\s+\d.*$", re.I)
_SERIES_TAIL = re.compile(r"\s+(?:\d+(?:st|nd|rd|th)\s+)?(?:odi|t20i?|test|match)\b.*$", re.I)
_SITE = r"(?:https?://)?[\w-]+(?:\.[\w-]+)*\.(?:com|net|pro|in|co|io|org|app)\b\S*"


def _fixture_vs(text: str, raw: str):
    """The match of ``_VS`` that names the fixture. A line that is only the fixture ("AUS VS ENG" under "TOMMOROW MATCH") is read alone, so the
    lines around it never become part of a side; otherwise the whole post, as before."""
    for line in (text or "").splitlines():
        line = re.sub(r"^[^A-Za-z0-9]+", "", re.sub(_SITE, " ", line)).strip()
        if line and (header := _VS.fullmatch(line)):
            return header
    for line in (text or "").splitlines():  # chatter above the fixture ("This is still very much on" / "SS W v MS W ...") stays out of the first side
        line = re.sub(r"^[^A-Za-z0-9]+", "", re.sub(_SITE, " ", line)).strip()
        if line and (found := _VS.search(line)):
            return found
    return _VS.search(re.sub(_SITE, " ", raw))
_WINNER = re.compile(
    r"^(?P<sel>draw|(?!(?:will|i|we|you|may|might|should|would)\b)[A-Za-z][A-Za-z0-9 .&'-]{0,45}?)\s+(?P<act>backed|back|laid|lay)(?:\s+(?:again|more))?\s*"
    r"(?:(?:@|at\b)\s*)?(?P<odds>\d+(?:\.\d+)?|evens?)(?=$|[\s✅🔻#])", re.I,
)
_PP = re.compile(
    r"^(?P<name>[A-Za-z][A-Za-z .'-]{1,40}?)\s+PP\s+(?P<line>\d+(?:\.\d+)?)\s*(?P<side>yes|not|no|over|under)\b", re.I,
)  # "Nicola Carey PP 40.5 YES": player performance points (1 a run, 20 a wicket, 10 a catch, 25 a stumping)
_FANCY_NAME = re.compile(r"\b(total|team|innings|fancy|session|overs?)\b", re.I)
_RESULTISH = re.compile(
    r"\b(won|wins|winning|lost|loss|lose|losing|done|booked|cashed?\s*out|"
    r"green(?:ed|ing)?\s*up|profit|personally|my\s+pnl|banked)\b",
    re.I,
)
_CASHOUT = re.compile(
    r"\b(?:green(?:ed|ing)?(?:\s+(?:up|out|both\s+sides?)|(?=\s+(?:at|@|odds)))|cash(?:ed|ing)?[ -]?out|"
    r"red(?:ded|ding)?\s+out|"
    r"(?:full\s+)?exit(?:ed|ing)?(?:\s+(?:(?:the|my|our)\s+)?position\b|(?=\s+(?:at|@|odds)))|"
    r"squar(?:e|ed|ing)[ -]+off|book(?:ed|ing)?\s+(?:(?:profit\s+)?(?:on\s+)?both\s+sides?|(?:profit|loss)(?=\s+(?:at|@|odds))))\b", re.I,
)

_ADJUSTMENT = re.compile(
    r"\b(?:partial(?:ly)?\s+(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|exit(?:ed|ing)?)|"
    r"(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|cover(?:ed|ing)?)\s+half|"
    r"(?:cut|reduce[ds]?|trim(?:med|ming)?)\s+(?:the\s+)?(?:stake|exposure|liability)|"
    r"(?:add(?:ed|ing)?|top(?:ped|ping)?\s+up)\s+\d+(?:\.\d+)?\s*(?:u|units?|points?)\b)", re.I,
)


_PLANNED_EXIT = re.compile(r"\b(?:will|would|plan to|looking to|look to|want to)\s+(?:look to\s+)?(?:green|exit|cash|hedge)\b", re.I)
_LIABILITY_OFF = re.compile(r"\b(?:all liability off|no liability left|free[ -]?roll)\b", re.I)


def _tip_caption(text: str) -> str:
    return re.split(r"\n\s*(?:available at\b|#)", text, maxsplit=1, flags=re.I)[0]


_NEGATED_EXIT = re.compile(r"\b(?:no point|not worth|not going to|won'?t|don'?t|do not|never|will not)\s+(?:in\s+)?(?:green|cash|exit|hedge|book)", re.I)


_EXITED_WITHOUT_PRICE = re.compile(
    r"^\W*(?:fully\s+)?exited(?:\s+(?:(?:(?:this|the|my|our)\s+)?position|this bet|here|it))?\W*$", re.I,
)
_EXIT_ADVICE = re.compile(r"(?im)^\s*cover\s+this\s+bet\s+and\s+exit\s+it\W*$")


def is_unpriced_exit(text: str) -> bool:
    first = _tip_caption(text).strip().split("\n", 1)[0]
    return bool(_EXITED_WITHOUT_PRICE.fullmatch(first))


def is_exit_advice(text: str) -> bool:
    return bool(_EXIT_ADVICE.search(_tip_caption(text)))


_LOSS_REMOVED = re.compile(
    r"^loss removed\s+(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+(?:(?:at|@)\s*)?(?P<odds>\d+\.\d+)\s*[!.✅\ufe0f]*$", re.I,
)
_LOSS_REMOVED_CONDITION = re.compile(r"\b(?:if|when|once|could|might|not|or|target|maybe)\b", re.I)


def loss_removal(text: str) -> tuple[str, float] | None:
    """An announced loss-only hedge, not an equal-profit exit."""
    first = _tip_caption(text).strip().split("\n", 1)[0].strip()
    match = _LOSS_REMOVED.fullmatch(first)
    if not match or _LOSS_REMOVED_CONDITION.search(match["team"]):
        return None
    odds = _extract_odds(f'@ {match["odds"]}')
    return (match["team"], odds) if odds is not None else None


def is_position_update(text: str) -> bool:
    if is_unpriced_exit(text) or is_exit_advice(text) or loss_removal(text):
        return True
    caption = _tip_caption(text)
    return not _PLANNED_EXIT.search(caption) and not _NEGATED_EXIT.search(caption) and bool(_CASHOUT.search(caption) or _ADJUSTMENT.search(caption) or _LIABILITY_OFF.search(caption))


_PROFIT_SHIFT = re.compile(r"^\W*shift(?:ed|ing)?\s+(?:all\s+(?:the\s+)?)?profits?\s+(?:on|to)\s+[A-Za-z][A-Za-z0-9 .&'-]{0,40}?\s+(?:at|@)\s*\d+(?:\.\d+)?\b", re.I)


def is_profit_shift(text: str) -> bool:
    """"Shifted all profits on ENG A at 2.4": a new risk-free back, sized from the earlier trade at ingest."""
    return bool(_PROFIT_SHIFT.search(_tip_caption(text).split("\n", 1)[0]))


def cashout_odds(text: str) -> float | None:
    text = _tip_caption(text)
    if _PLANNED_EXIT.search(text) or _LIABILITY_OFF.search(text) or _ADJUSTMENT.search(text):
        return None
    update = _CASHOUT.search(text)
    if not update:
        return None
    # Hedging words veto the line that names the exit, not the chatter under it ("One wkt here could ...").
    line = text[text.rfind("\n", 0, update.start()) + 1:].split("\n", 1)[0]
    if re.search(r"\b(?:partial(?:ly)?|half|if|when|once|target|can|could|might|avoid|never|wait|not)\b|%|don't", line, re.I):
        return None
    quote = re.sub(r"^\s*(?:now\s+)?(?:at\s*|@\s*|odds\s+)?", "", text[update.end():], count=1, flags=re.I)
    price = re.match(r"^(\d+\.\d+)\b", quote)
    if price and not re.match(r"\s*(?:(?:or|to)\b|[-–/])", quote[price.end():], re.I):
        return _extract_odds(f"@ {price[1]}")
    # Only the exit's own line can name the side: a quoted pick under it ("NZ Backed @ 2.15") is not the exit price.
    own = re.sub(r"^[ \t]*(?:now\s+)?(?:at\s*|@\s*|odds\s+)?", "", text[update.end():].split("\n", 1)[0], count=1, flags=re.I)
    named = _NAMED_EXIT.match(own)
    if named and not re.match(r"\s*(?:(?:or|to)\b|[-–/])", own[named.end():], re.I):
        return _extract_odds(f"@ {named['odds']}")
    return parse_odds_words(quote) if re.match(r"^(?:[a-z]+|\d+)\s+point\s+", quote, re.I) else None


# "Green out Stars 1.12": the side named before its price, on the exit's own line.
_NAMED_EXIT = re.compile(
    r"^(?:on\s+)?(?P<team>(?!(?:at|odds|now|or|to|and|here|it|this|now)\b)[A-Za-z][A-Za-z.'&-]*(?:\s+[A-Za-z][A-Za-z.'&-]*){0,3}?)"
    r"\s+(?:at\s*|@\s*)?(?P<odds>\d+\.\d+)\b", re.I)


def exit_selection(text: str) -> str | None:
    """The side an exit was taken on: "green up at 1.28 ANDHRA" or "Green out Stars 1.12"."""
    first = _tip_caption(text).split("\n", 1)[0]
    after = re.search(r"(?:\bat\b|@)\s*\d+\.\d+\s+([A-Za-z0-9][A-Za-z0-9 .'-]*)", first, re.I)
    if after:
        return re.sub(r"\s+(?:boys|lads|guys|team|side)$", "", after[1].strip(), flags=re.I)
    update = _CASHOUT.search(first)
    if not update:
        return None
    quote = re.sub(r"^\s*(?:now\s+)?", "", first[update.end():], count=1, flags=re.I)
    named = _NAMED_EXIT.match(quote)
    return named["team"].strip() if named else None


_RECAP = re.compile(
    r"\b(?:cash(?:ed|out|\s+out)\b|green(?:ed|ing)?\s+up|my\s+pnl|personally|"
    r"done\s*(?:&|and)\s*dusted|(?:easy|easiest|another|session|big)\s+win|"
    r"(?:won(?!['’]t\b|\s+in\s+\d+\s+out\s+of\b)|lost|booked|banked)\b|what you guys (?:done|did)|you beauty|streak broken|good on (?:ya|you|u),? (?:lads|boys|guys))\b", re.I,
)
_SLIP = re.compile(
    r"\b(?:P&L|potential win\s+\d|select match:\s*all|show details|stakes[ \t]+(?:total|\d+)|"
    r"\d{1,2} [a-z]{3} \d{4},? \d{1,2}:\d{2}\s+(?:open|won|lost))\b", re.I,
)


_SLIP_START = re.compile(r"\bselect match\b|\bshow details\b|\bSINGLE\s+\d{1,2}\s+[A-Za-z]{3}\s+\d{4}|\b(?:1\s*st|ist|first|2\s*nd|second)\s+inn(?:ings)?\s*-", re.I)


def slip_caption(text: str) -> str:
    """What the tipster wrote with the screenshot: the text before the slip's own screen text (and without links)."""
    head = _SLIP_START.split(text or "", maxsplit=1)[0]
    return re.sub(r"https?://\S+", " ", head).strip()


def is_slip(text: str) -> bool:
    return bool(_SLIP.search(_tip_caption(text)))


_RESULTED = re.compile(r"\b(?:won|lost|you won|P&L)\b|[+-]\d[\d,]*\.\d{2}\b", re.I)


def is_personal_slip(text: str) -> bool:
    """A bookmaker slip that already has its result (WON / LOST, a P&L figure) or sits under a win recap: a record of a bet, not a new play. A slip with no result is the bet
    itself (`slip_picks` reads it)."""
    caption = _tip_caption(text)
    return bool(_SLIP.search(caption) and (_RESULTED.search(caption) or _RECAP.search(caption)))


_EXCHANGE_WORDS = ("yes", "no", "not")


def _half(side_word: str, line: float) -> float:
    """Exchange Yes/No at N: Yes wins on N or more (over N-0.5), No on N-1 or fewer (under N-0.5)."""
    return line - 0.5 if side_word.lower() in _EXCHANGE_WORDS and math.isfinite(line) and float(line).is_integer() else line


def _side(s: str) -> str | None:
    t = (s or "").lower()
    if t in ("o", "over", "overs"):
        return "over"
    if t in ("u", "under", "unders"):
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
    return n if math.isfinite(n) and n >= 1.01 else None


_WHOLE_YES_NO = re.compile(  # "143 YES", "46 Not", "137 UNDERS", "Yes 143": a whole-number line, never "156.5 YES" or "1.5 units"
    r"(?<![\d.])\d{2,3}(?![\d.]|,\d)\s*[|:]?\s+(?:yes|not|no|unders?|overs?)\b|\b(?:yes|not|no)\s+\d{2,3}(?![\d.]|,\d)\b", re.I)


_PAISA = re.compile(r"(?<![\d.])(\d{1,3})\s*(?:paisa|paise)\b", re.I)


def paisa_odds(raw: str) -> float | None:
    """A rate in paisa is the profit on one unit: "75 paisa" is decimal 1.75, never 75."""
    found = _PAISA.search(raw or "")
    return round(1 + int(found[1]) / 100, 2) if found and int(found[1]) else None


def _extract_odds(raw: str) -> float | None:
    raw = re.sub(r"https?://\S+|#\w+", "", raw, flags=re.I)
    if (paisa := paisa_odds(raw)) is not None:
        return paisa
    words = parse_odds_words(raw)
    if words is not None:
        return words
    if re.search(r"(?:@\s*|\bat\s+|\bodds\s*:?\s*)evens?\b", raw, re.I):
        return 2.0
    for m in re.finditer(r"(?:@\s*|\bat\s+|\bodds\s*:?\s*)(\d+(?:\.\d+)?)(?!\w|[./]\d)", raw, re.I):
        if re.match(r"\s*(?:units?|u|points?|stakes?)\b", raw[m.end():], re.I):
            continue  # "Available at <blank>\n5 Units evenly for both": the 5 is a stake, not odds
        o = float(m.group(1))
        if math.isfinite(o) and o >= 1.01:
            return o
    return None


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


_STAKE_WORDS = {"very small": 0.2, "tiny": 0.2, "small": 0.5, "big": 2.0, "double": 2.0, "heavy": 2.0}
_STAKE_WORD = re.compile(
    r"(?:\b(?P<w>very\s+small|tiny|small|big|double|heavy)\s+(?:stakes?|bets?|plays?|limit|units?|one|position|entry)\b"
    r"|(?:^|\s)(?P<w2>very\s+small|small|big|double)\s*[!.]*\s*$)", re.I)  # the text is one line by now: the word may close it
# Sizing said in words (owner's list, 1 January 2027): "small", "play with less" and "kam se lena" are half a unit, "very small" a fifth, "heavy" two.
_TINY = re.compile(r"\b(?:play|take|bet|lena|khelna)\s+(?:very\s+small|tiny)\b|^\W*(?:very\s+small|tiny)(?:\s+(?:here|one|stakes?))?\W*$", re.I | re.M)
_SMALL = re.compile(
    r"\bkam\s+se\s+(?:lena|le\b|khelna|khelo|lagana)|\bkam\s+se\W*$"
    r"|\bbada\s+(?:mat|na|nahi)\s+(?:khelna|khelo|lena|lagana|lagao)"
    r"|\b(?:don'?t|do\s+not|not)\s+(?:play|go|bet)\s+(?:very\s+)?(?:big|heavy|high)\b"
    r"|\bplay(?:ing)?\s+(?:it\s+)?(?:with\s+(?:less|small)|less|small|lite|light)\b(?!\s+(?:than|runs?|overs?|wickets?|boundar))"
    r"|\btake\s+(?:it\s+)?(?:with\s+)?(?:less|small)\s+(?:here|stakes?|amount)\b"
    r"|\bwith\s+(?:less|small|low)\s+(?:stakes?|amount)\b|\b(?:less\s+stakes?|stake\s+(?:less|small))\b"
    r"|\b(?:lena|lagana|khelna)\s+small\b|\bsmall\s+(?:lena|khelna|lagana)\b", re.I | re.M)
_STAKE_LINE = re.compile(r"^\W*(?P<w>small|big|heavy|double)(?:\s+(?:here|one|stakes?))?\W*$", re.I | re.M)  # the word is the whole line
_GOING_BIG = re.compile(r"\b(?:go|going)\s+(?:big|heavy)\s+(?:here|on\s+(?:this|it))\b|^\W*(?:go|going)\s+(?:big|heavy)\W*$", re.I | re.M)
_MORE_UNITS = re.compile(r"^\W*(?:add(?:ing)?\s+)?(\d(?:\.\d+)?)\s+more(?:\s+here)?\W*$", re.I | re.M)  # "0.5 More": that much again on the position
_MAX_AMOUNT_UNITS = 10  # a bigger figure on a post is a balance or a return on a slip, not a stake


# "Low" is sizing only in a stake instruction, not in match commentary.
_LOW_STAKE = re.compile(
    r"(?:^\W*(?:low[ \t]+stakes?|(?:take|taking)[ \t]+(?:\d+(?:\.\d+)?[ \t]+)?low"
    r"(?:[ \t]+here)?(?:[ \t]+also)?)|\b(?:over|under|yes|not|no)[ \t]+\d+(?:\.\d+)?"
    r"[ \t]+low(?:[ \t]+stakes?)?)"
    r"[ \t]*[!.]*[ \t]*$", re.I,
)


def _extract_units(raw: str, *, stake_text: str | None = None) -> float:
    split = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:units?|u|points?)\s+(?:evenly|equally|each)\s+(?:for|between)\s+(?:both|the two|the 2|two)\b", raw, re.I)
    if split:  # "5 Units evenly for both" is 2.5 on each of the two picks
        return round(float(split.group(1)) / 2, 4)
    patterns = [
        re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:units?|u)\b", re.I),
        re.compile(r"\b(\d+(?:\.\d+)?)\s+stake[sa]?\b", re.I),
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
        if cre is patterns[1] and re.search(r"\b(?:over|under|yes|not|no)\s*$", raw[max(0, m.start(1) - 8):m.start(1)], re.I):
            continue  # "under 11.5 Stake less": the number is the line, "stake" opens the next words
        before_number = raw[max(0, m.start(1) - 12):m.start(1)]
        if re.search(r"(?:@|\bodds)\s*$", before_number, re.I) and n < 5 and "." in m.group(1):
            continue
        return round(n, 4)
    lines = raw if stake_text is None else stake_text
    if (more := _MORE_UNITS.search(lines)) and 0 < float(more[1]) <= 5:
        return round(float(more[1]), 4)
    amount = _AMOUNT.search(raw)
    if amount:  # 1 unit is 10,000, so 12,500 is 1.25 units
        value = float((amount["a"] or amount["b"] or amount["c"]).replace(",", "")) / _UNIT_AMOUNT
        year = amount["c"] and re.fullmatch(r"(?:19|20)\d{2}", amount["c"])  # "Bbl bet 2026" is the season, not 0.2026 units
        if 0 < value <= _MAX_AMOUNT_UNITS and not year:
            return round(value, 4)
    if re.search(r"\bhalf\s+stakes?\b", raw, re.I):
        return 0.5
    word_u = re.search(r"\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:full\s+)?(?:units?|u|points?|stakes?)\b", raw, re.I)
    if word_u and word_u.group(1).lower() in _WORD_NUM:  # a number said in words beats a size word
        return float(_WORD_NUM[word_u.group(1).lower()])
    # no number anywhere: the size words (never a word like "Big Bash")
    if _TINY.search(lines):
        return 0.2
    if _SMALL.search(lines):  # before the size words, so "don't go big" is not read as big
        return 0.5
    if m := _STAKE_WORD.search(raw):
        return _STAKE_WORDS[re.sub(r"\s+", " ", (m["w"] or m["w2"]).lower())]
    if m := _STAKE_LINE.search(lines):
        return _STAKE_WORDS[m["w"].lower()]
    if _GOING_BIG.search(lines):
        return 2.0
    if any(_LOW_STAKE.search(line) for line in lines.splitlines()):
        return 0.5
    return 1.0


# A side, not a player, before "to score": nations, their short names and the words a side's name carries ("Women", "XI", "A").
_KNOWN_SIDE = re.compile(
    r"\b(?:india|pakistan|australia|england|south\s+africa|new\s+zealand|sri\s+lanka|bangladesh|afghanistan|west\s+indies|ireland|zimbabwe|"
    r"scotland|netherlands|nepal|oman|uae|usa|canada|namibia|kuwait|hong\s+kong|ind|pak|aus|eng|sa|nz|sl|ban|afg|wi|ire|zim|"
    r"women|w|xi|a|u19|kings|royals|capitals|titans|giants|strikers|stars|heat|thunder|sixers|scorchers|hurricanes|renegades|"
    r"super|riders|knights|warriors|tigers|lions|eagles|panthers|emirates|team)\b", re.I)
_RESULT_MARK = re.compile(r"[❌✅🏆]")


def is_outcome_caption(text: str) -> bool:
    """An explicit outcome starts the original caption, never a new paid selection."""
    return bool(re.match(r"^\W*(?:void(?:ed)?(?!\s+if\b)|straight\s+loss|loss(?!\s+remov)(?=[^\n]*\d)|(?:easily\s+)?done(?=\s*[✅❌])|settled\s+(?:won|lost|void))\b", text.lstrip(), re.I))


_RESULT_LEAD = re.compile(
    r"^\W*(?:done\s+in\s+\d+(?:\.\d)?\s+(?:overs?|balls?)\b|(?:[^\n]{0,40}[✅🏆][^\n]{0,20})?\bthank\s*(?:you|u)\s+(?:boys|guys|all|everyone|fam(?:ily)?)\b)", re.I)


def is_result_lead(text: str) -> bool:
    """A post that opens on the result of an earlier pick ("Done in 18 overs ✅ Thank You Boys / MUMBAI 200 YES") repeats that pick; it is not a new one."""
    return bool(_RESULT_LEAD.match(" ".join(str(text or "").split())))


def is_recap_post(text: str) -> bool:
    """A reaction to an earlier pick ("Winner From Adelaide 😍✅🏆", "Horrible ❌") followed by that pick: the first line carries a result mark and no play of its own."""
    lines = [ln.strip() for ln in str(text or "").splitlines() if ln.strip() and not re.fullmatch(r"(?:[#@]\S+\s*)+", ln.strip())]
    return len(lines) >= 2 and bool(_RESULT_MARK.search(lines[0])) and not re.search(r"\d", lines[0])


def classify_tip_intent(raw: str, pick: dict[str, Any] | None) -> str:
    if is_conditional_entry(raw) or not (pick and pick.get("kind") and pick.get("side") is not None and pick.get("line") is not None):
        return "commentary"
    caption = _tip_caption(raw)
    pinned = re.match(r"^[^\n]{1,80}\bpinned\s+«", caption, re.I)
    return "result_update" if pinned or is_outcome_caption(raw) or is_result_lead(raw) or is_recap_post(raw) or _CASHOUT.search(caption) or _ADJUSTMENT.search(caption) or _RECAP.search(caption) or is_personal_slip(raw) else "tip"


def is_conditional_entry(text: str) -> bool:
    return bool(re.match(r"^[^A-Za-z0-9]*(?:will|may|might|would|plan to|looking to)\s+(?:back|lay)\b", text, re.I))


# A line on each side, only one of which the toss leaves standing: "On exchange .. one will be void after toss".
_ONE_VOID_AT_TOSS = re.compile(r"\b(?:one|other)\b[^\n.!?]{0,20}\bvoid(?:ed)?\b[^\n.!?]{0,15}\b(?:after|at|on)\s+(?:the\s+)?toss\b", re.I)


def valid_only_if_bats_first(text: str) -> bool:
    """A team line that stands only if that side bats first ("Valid only if MI E Bats First", or a pair where "one will be void after toss";
    the _bf market suffix)."""
    return bool(re.search(r"\b(?:valid|stands?)\s+only\s+(?:if|when)\b[^()]*\bbats?\s+first\b", text or "", re.I) or _ONE_VOID_AT_TOSS.search(text or ""))


def clean_sides(a: str, b: str, player: str = "") -> tuple[str, str]:
    """A bet card read from a picture runs its heading into the fixture ("PREMATCH IND vs SL Nissanka"): drop the heading word, and the pick's own player from the second side."""
    a = re.sub(r"^pre[ -]?match\s+", "", a or "", flags=re.I)
    last = (player or "").split()[-1:]
    if last and b:
        names = "|".join(re.escape(n) for n in (player.strip(), last[0]))
        b = re.sub(rf"(?<=\S)\s+(?:{names})$", "", b, flags=re.I)
    return a, b or ""


def match_sides(text: str) -> dict[str, str]:
    """The fixture a post names ("Australia vs England", "NZ🆚IND", "AUSvENG") as match_a / match_b; empty when it names none. The same reading ``parse_tip_text`` uses."""
    raw = re.sub(r"\s+", " ", (text or "").strip())
    raw = _FILLER.sub("", re.sub(r"^[^A-Za-z0-9]+", "", raw))
    bits: dict[str, str] = {}
    if vs := _fixture_vs(text, raw):
        a, b = _clean(vs.group(1)), _clean(_SERIES_TAIL.sub("", vs.group(2)))
        if len(a) > 28 or len(b) > 28 or _FIXTURE_NOISE.search(a) or _FIXTURE_NOISE.search(b):
            a = re.split(r"\b(?:under|over|bet|live|yes|not)\b|\b\d+(?:\.\d+)?\b", a, flags=re.I)[-1].strip()
            b = _FIXTURE_NOISE.sub("", b).strip()
        bits = {"match_a": a, "match_b": b}
    if compact := _COMPACT_VS.search(text or ""):
        bits = {"match_a": compact[1], "match_b": compact[2]}
    if bits:
        bits["match_a"] = clean_sides(bits["match_a"], "")[0]
    return bits


_DAY_QUOTE = re.compile(r"(?P<line>\d{2,3}(?:\.\d+)?)\s*(?:runs?\s+)?(?P<side>yes|not|no|over|under)\b[^A-Za-z0-9]*", re.I)


def day_total(lines: list[str]) -> tuple[str, float, str] | None:
    """A Test's day total: the market on one line ("Total 1st Day Runs"), the quote on the next ("295 Runs Not"). Sessions are not read: their numbering is approximate."""
    for head, quote in zip(lines, lines[1:], strict=False):
        key = day_runs_key(head)
        if key and "_s" not in key and (m := _DAY_QUOTE.fullmatch(quote)):
            return key, float(m["line"]), m["side"].lower()
    return None


FIRST_OVER_BOTH_INNINGS = "match_total_first_over_runs"
_FIRST_OVER_BOTH = re.compile(
    r"^(?:the\s+)?(?:1st|first)\s+over\s+runs?\s+in\s+both\s+(?:the\s+)?innings\s*[:–—-]?\s+"
    r"(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)(?![\d.,])\b", re.I)


_BOUNDARY_FREE = re.compile(
    r"\btotal\s+(?:match\s+)?(?:no[- ]boundar(?:y|ies)\s+overs?|boundary[- ]free\s+overs?|overs?\s+without\s+(?:a\s+)?boundar(?:y|ies))\s+"
    r"(?:(?P<side>over|under|yes|no|not)\s+(?P<line>\d+(?:\.\d+)?)|(?P<xline>\d+(?:\.\d+)?)\s+(?P<xside>over|under|yes|no|not))\b", re.I)
_TRADECRIC_BOUNDARY_FREE = re.compile(r"\btotal\s+boundaries\s+overs?\s+(not|no)\s+\d+(?:\.\d+)?\b", re.I)


# A tipster with the terse_runline setting (config/tipsters.json) posts whole-number team run lines as "{team} over|under N [backed with …]" (Yes / No).
# Verified for those tipsters only: rewrite to lambi / Yes or No so exchange rate 100 (odds 2.0)
# and the half-point line apply. Decimal totals and other tipsters stay untouched.
# Only when the words name a side: a market ("Total runs over 160", "First innings over 165") or a player ("Kohli over 100")
# is left as posted. The word lists are the same in site/packages/engine/tips-parse.js (tests/value_bets/test_tips_boss_runline.py).
_BOSS_SIDE_WORDS = frozenset("""
india pakistan australia england africa southafrica zealand newzealand lanka srilanka bangladesh afghanistan indies westindies
ireland zimbabwe scotland netherlands nepal oman uae usa canada namibia kuwait kong hongkong uganda png qatar bahrain singapore
malaysia italy germany jersey ind pak aus eng sa nz sl ban afg wi ire zim
women w xi a u19 club cc team
kings royals capitals titans giants strikers stars heat thunder sixers scorchers hurricanes renegades super riders knights knight
warriors tigers lions eagles panthers emirates indians sunrisers challengers qalandars zalmi united sultans gladiators invincibles
spirit rockets fire phoenix originals brave superchargers vipers bulls falcons patriots tallawahs
melbourne sydney perth adelaide brisbane hobart canberra tasmania victoria queensland nsw auckland wellington canterbury otago
northern districts mumbai chennai delhi kolkata punjab rajasthan gujarat lucknow hyderabad bangalore bengaluru karachi lahore
islamabad multan peshawar quetta barbados jamaica trinidad guyana antigua durban paarl pretoria johannesburg joburg dubai sharjah
colombo kandy galle jaffna dambulla dhaka chattogram sylhet rangpur khulna comilla barishal london birmingham manchester leeds
nottingham southampton cardiff surrey essex kent sussex somerset yorkshire lancashire warwickshire hampshire middlesex durham
""".split())
_BOSS_MARKET_WORDS = frozenset("""
total totals match innings inning inns runs run over overs wicket wickets wkt wkts four fours six sixes boundary boundaries
partnership first second 1st 2nd powerplay session extras player batter batsman bowler opening fow highest lowest most ducks
maidens wides balls dots century fifty
""".split())


# Indian domestic sides, for ``_names_side``: the Boss list leaves them out on purpose (his posts never name them).
_DOMESTIC_SIDE_WORDS = frozenset("""
karnataka bengal kerala assam odisha bihar baroda goa haryana jharkhand maharashtra saurashtra vidarbha tripura puducherry
pondicherry services railways andhra uttar madhya himachal uttarakhand tamil nadu jammu kashmir sikkim manipur mizoram
meghalaya nagaland arunachal chhattisgarh chandigarh
""".split())


def _names_side(words: str) -> bool:
    """Does a name before "over/under N" hold a side word (a nation, franchise, city or Indian domestic side)?"""
    return any(t in _BOSS_SIDE_WORDS or t in _DOMESTIC_SIDE_WORDS for t in re.findall(r"[a-z0-9]+", words.lower()))


def _boss_side(words: str) -> bool:
    """Do the words before "over N" name a side (a known side word, no market word)?"""
    tokens = re.findall(r"[a-z0-9]+", words.lower())
    return not any(t in _BOSS_MARKET_WORDS for t in tokens) and any(t in _BOSS_SIDE_WORDS for t in tokens)


_BOSS_WINDOW_RUNLINE = re.compile(  # "<team> over 91 backed in 10 overs": the score after 10 overs, at 91 Yes
    r"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)[ \t]+(?P<side>over|under)[ \t]+(?P<line>\d{2,3})(?P<mid>(?:[ \t]+backed\b[^\n]*?)?)"
    r"[ \t]+in[ \t]+(?P<overs>\d{1,2})[ \t]*overs?\b(?P<tail>[^\n]*)$", re.I | re.M)
_BOSS_TERSE_RUNLINE = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)[ \t]+(?P<side>over|under)[ \t]+(?P<line>[1-9]\d{2})"
    r"(?P<stake>[ \t]+backed with[ \t]+\d+(?:\.\d+)?[ \t]+points?)?"
    r"(?=[ \t]*(?:(?:@|at\b)[ \t]*(?:\d+(?:\.\d+)?|evens?)[ \t]*)?$)", re.I | re.M,
)


# A tipster with the to_score_runline setting posts a side's run line as "{side} to score N runs": Yes at N (N or more wins, even odds),
# or "to score over N" as a plain over. Only a whole line, only a side (a side word or a team code), and only above 100: a lower or
# century number can be a batter's, so those stay as posted.
_TO_SCORE_RUNS = re.compile(
    r"^(?P<team>[A-Za-z][A-Za-z .&'-]{0,40}?)[ \t]+to[ \t]+score[ \t]+(?:(?P<over>over)[ \t]+)?(?P<line>10[1-9]|1[1-9]\d|[2-9]\d{2})[ \t]+runs?"
    r"(?P<price>[ \t]*(?:@|\bat\b)[ \t]*(?:\d+(?:\.\d+)?|evens?))?[ \t]*$", re.I | re.M,
)
_TEAM_CODE = re.compile(r"[A-Z]{2,4}(?: W)?")


def _to_score_runline(m: re.Match[str]) -> str:
    team = m["team"]
    if not (_boss_side(team) or _TEAM_CODE.fullmatch(team)):
        return m[0]
    line = f"{team} team total runs over {m['line']}" if m["over"] else f"{team} lambi {m['line']} Yes"
    return line + (m["price"] or "")


# A tipster with the more_on_winner setting adds to a match bet with "More On {side} @ price": a second winner bet at that price.
_MORE_ON = re.compile(r"^(?:add(?:ed)?[ \t]+)?more[ \t]+on[ \t]+(?P<team>[A-Za-z][A-Za-z .&'-]{0,40}?)[ \t]*(?P<price>@[ \t]*\d+(?:\.\d+)?)", re.I | re.M)


def _more_on(m: re.Match[str]) -> str:
    team = m["team"]
    return f"{team} backed {m['price']}" if _boss_side(team) or _TEAM_CODE.fullmatch(team) else m[0]


def _verified_wording(text: str, tipster_key: str) -> str:
    """The post with the tipster's own verified wordings (config/tipsters.json) put into words the rules read."""
    if tipster_settings.setting(tipster_key, "to_score_runline"):
        text = _TO_SCORE_RUNS.sub(_to_score_runline, text)
    if tipster_settings.setting(tipster_key, "more_on_winner"):
        text = _MORE_ON.sub(_more_on, text)
    return text


def reads_verified_wording(text: str, tipster_key: str) -> bool:
    """Is this post in one of the tipster's verified wordings? The rules alone read it: the readers are not asked."""
    return _verified_wording(text, tipster_key) != text


def tip_market_text(text: str, tipster_key: str) -> str:
    """Normalize verified tipster-specific phrasing without changing the source text (the tipster's settings in config/tipsters.json)."""
    text = _verified_wording(text, tipster_key)
    if tipster_settings.setting(tipster_key, "terse_runline"):
        text = _BOSS_WINDOW_RUNLINE.sub(lambda m: f"{m['team']} {m['overs']} Over Runs {m['line']} {'Yes' if m['side'].lower() == 'over' else 'No'}{m['mid']}{m['tail']}"
                                        if _boss_side(m["team"]) else m[0], text)
    if tipster_settings.setting(tipster_key, "boundary_rewrite"):
        return _TRADECRIC_BOUNDARY_FREE.sub(lambda m: re.sub(r"boundaries\s+overs?", "no-boundary overs", m[0], flags=re.I), text)
    if tipster_settings.setting(tipster_key, "terse_runline"):
        return _BOSS_TERSE_RUNLINE.sub(lambda m: f"{m['team']} lambi {m['line']} {'Yes' if m['side'].lower() == 'over' else 'No'}{m['stake'] or ''}" if _boss_side(m["team"]) else m[0], text)
    return text


_BACKING_LEAD = re.compile(r"^(?:backing|backed)\s+(?=\S)", re.I)


def parse_tip_text(text: str) -> dict[str, Any] | None:
    out = _parse_tip_text(text)
    if out and out.get("team"):  # "Backing Sydney Sixers To Score ...": the verb is not part of the team's name
        out["team"] = _BACKING_LEAD.sub("", out["team"])
    return out


def _parse_tip_text(text: str) -> dict[str, Any] | None:
    from .tips_auction import is_auction_bid

    if is_auction_bid(text or "") or is_conditional_entry(text):
        return None
    text = re.sub(r"\bforus\b", "fours", text or "", flags=re.I)  # a channel's usual typo ("Total forus under 25.5")
    text = re.sub(r"#?\bpick\s*\d+\b", "", text or "", flags=re.I)  # "#Pick1" / "Pick3": a multi-pick marker, not part of the market or the side
    raw = re.sub(r"\s+", " ", (text or "").strip())
    raw = re.sub(r"^[^A-Za-z0-9]+", "", raw)  # leading marker emoji (✴️ 🌟 •) would defeat the anchored patterns
    raw = _FILLER.sub("", raw)  # "Same bet Total fours under 54.5": the bet is what follows
    if not raw:
        return None
    vs = _fixture_vs(text, raw)  # "Available at zircon7.com NZ🆚IND": the site is not a side
    match_bits: dict[str, str] = {}
    if vs:
        a, b = _clean(vs.group(1)), _clean(_SERIES_TAIL.sub("", vs.group(2)))
        if len(a) > 28 or len(b) > 28 or _FIXTURE_NOISE.search(a) or _FIXTURE_NOISE.search(b):  # a sentence around the fixture ("... under 22.5 Live bet England lion vs wi a Don't go high")
            a = re.split(r"\b(?:under|over|bet|live|yes|not)\b|\b\d+(?:\.\d+)?\b", a, flags=re.I)[-1].strip()
            b = _FIXTURE_NOISE.sub("", b).strip()
        match_bits = {"match_a": a, "match_b": b}

    if compact := _COMPACT_VS.search(text):
        match_bits = {"match_a": compact[1], "match_b": compact[2]}

    # Missing odds → a default: 2.0 for a whole-number Yes / Not / No line (rate 100), 1.85 otherwise (tipster posts often omit price).
    odds = _extract_odds(raw)
    if odds is None:
        odds = 2.0 if _WHOLE_YES_NO.search(raw) else 1.85
    action = _extract_action(raw)
    units = _extract_units(raw, stake_text=text)
    stake_bits: dict[str, Any] = {"action": action, "units": units, "odds": odds}
    if action == "lay":
        stake_bits["liability_u"] = units

    lines = [re.sub(r"^[^A-Za-z0-9]+", "", line.strip()) for line in text.splitlines() if line.strip()]
    first = lines[0] if lines else raw

    def on_lines(rx: re.Pattern[str]):
        """The anchored pattern on the line that carries the pick: a line of chatter above it ("Loss", "You Beauty") is not part of the side's name."""
        return next((m for ln in lines if (m := rx.match(_FILLER.sub("", " ".join(ln.split()))))), None) or rx.match(raw) or next(
            (m for ln in lines for seg in re.split("[\U0001F3CF\u274c\u2705]\ufe0f?", ln) if (m := rx.match(_FILLER.sub("", " ".join(seg.split()))))), None)  # "Chatter 🏏 Team Fall Of 5 Wickets Over 179.5 @ 1.90 🏏 #TAG": the pick sits between a bat, tick or cross

    selection = lines[1] if len(lines) > 1 and _PREMATCH.match(first) else first
    pick: dict[str, Any] | None = None
    boundary_free = on_lines(_BOUNDARY_FREE) or _BOUNDARY_FREE.search(raw)
    if opening := on_lines(_FIRST_OVER_BOTH):
        pick = {"kind": "fancy", "team": "", "market": FIRST_OVER_BOTH_INNINGS, "inn": 0,
                "side": opening["side"].lower(), "line": float(opening["line"]), **stake_bits, **match_bits}
    if not pick and boundary_free:
        side = (boundary_free["side"] or boundary_free["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_boundary_free_overs", "inn": 0,
                "side": "over" if side in ("over", "yes") else "under",
                "line": _half(side, float(boundary_free["line"] or boundary_free["xline"])), **stake_bits,
                **match_bits}
    if not pick and (day := day_total(lines)):
        key, number, word = day
        pick = {"kind": "fancy", "team": "", "market": key, "inn": 0, "side": "over" if word in ("yes", "over") else "under",
                "line": _half(word, number), **stake_bits, "odds": _extract_odds(raw) or (2.0 if word in ("yes", "no", "not") else 1.85), **match_bits}
    pp = _ANNOUNCED_PP.match(selection) or next((match for ln in lines if (match := _PERFORMANCE.match(ln) or _PERFORMANCE_LINE_FIRST.match(ln))), None)
    high = _ANNOUNCED_HIGH_OVER.match(selection)
    runs = _STAKED_RUNLINE.fullmatch(first) if re.search(r"\bstakes?\b", raw, re.I) else None
    if not pick and (quote := pp or high or runs):
        side = quote["side"].lower()
        pick = {"kind": "prop" if pp else "fancy", "side": "over" if side in ("yes", "over", "overs") else "under",
                "line": _half(side, float(quote["line"])), **stake_bits, **match_bits}
        if pp:
            pick.update(player_name=_clean(pp["player"]), stat="points")
        elif high:
            pick.update(team="", market="match_total_highest_over", inn=0)
        elif runs:
            pick.update(team=_clean(runs["team"]), market="team_total_runs", inn=0)
    first_side = _FIRST_INN_SIDE.match(raw)
    if not pick and first_side:  # "First innings total under 293.5"
        pick = {"kind": "fancy", "team": "", "market": "first_innings_runs_premium" if re.search(r"\bpremium\b", raw, re.I) else "first_innings_runs", "inn": 0,
                "side": first_side["side"].lower(), "line": float(first_side["line"]), **stake_bits, **match_bits}
    image_stat = next((m for ln in lines if (m := _IMAGE_TEAM_STAT.search(ln))), None)
    if not pick and image_stat:
        market_inn = (image_stat["inn"] or "").lower()
        stat = "sixes" if image_stat["stat"].lower().startswith("six") else "fours"
        # Only use a separate fixture heading. An OCR market and fixture on one line can
        # run together; the named team plus posting date will still narrow settlement.
        region = _fixture_vs(text.splitlines()[0], text.splitlines()[0])
        fixture = {"match_a": _clean(region[1]), "match_b": _clean(_SERIES_TAIL.sub("", region[2]))} if region else {}
        if any(len(v) > 28 or _FIXTURE_NOISE.search(v) for v in fixture.values()):
            fixture = {}
        pick = {"kind": "fancy", "team": _clean(image_stat["team"]), "market": f"team_total_{stat}",
                "inn": 1 if market_inn in ("first", "1st") else 2 if market_inn in ("second", "2nd") else 0,
                "side": image_stat["side"].lower(), "line": float(image_stat["line"]), **stake_bits, **fixture}
    team_stat = on_lines(_TEAM_STAT_LINE) or on_lines(_TEAM_LINE_STAT)
    if not pick and team_stat and not (_VS.search(team_stat["team"]) or re.match(r"(?:total|match|team)\b", team_stat["team"], re.I)) and float(team_stat["line"]) >= (3.5 if team_stat["stat"].lower().startswith(("six", "dismiss")) else 5):
        # "West Indies a fours under 22.5" / "Adelaide dismissals over 5.5": a line no single player reaches is a team line
        stat = team_stat["stat"].lower()
        market = "team_dismissals" if stat.startswith("dismiss") else f"team_total_{'sixes' if stat.startswith('six') else 'fours'}"
        pick = {"kind": "fancy", "team": _clean(team_stat["team"]), "market": market, "inn": 0, "side": team_stat["side"].lower(),
                "line": float(team_stat["line"]), **stake_bits, **match_bits}
    runline = on_lines(_RUNLINE)
    if not pick and runline:
        first_innings = runline["market"].lower() == "first innings total"
        team = _clean(runline["team"] or "")
        innings = 0
        if not team and not first_innings and (evidence := _IMAGE_TOTAL.search(text)):
            team = _clean(evidence[2])
            innings = 1 if evidence[1].lower() == "first" else 2
        market = ("first_innings_runs_premium" if re.search(r"\bpremium\b", raw, re.I) else "first_innings_runs") if first_innings else (
            "team_total_runs" if team else "runline"
        )
        side = runline["side"].lower()
        pick = {"kind": "fancy", "team": team, "market": market, "inn": innings,
                "side": "over" if side in ("over", "yes") else "under", "line": _half(side, float(runline["line"])),
                **stake_bits, **match_bits}
    pp = _PP.match(re.sub(r"^[^A-Za-z0-9]+", "", raw))
    if not pick and pp:
        side = pp["side"].lower()
        pick = {"kind": "prop", "player_name": _clean(pp["name"]), "stat": "points", "side": "over" if side in ("over", "yes") else "under",
                "line": _half(side, float(pp["line"])), **stake_bits, **match_bits}
    body = re.sub(r"^.{1,80}?#pre[ -]?match\s+(?:#pick\d+\s+)?", "", raw, flags=re.I) if _VS.search(raw.split("#", 1)[0]) else ""
    labelled = on_lines(_TEAM_MARKET) or (_TEAM_MARKET.match(body) if body else None)  # "PAK v SL #PreMatch SL 1st Inns 10 Over Runs Over 28.5"
    if not pick and labelled and not (_VS.search(labelled["team"]) or re.match(r"(?:total|match)\b", labelled["team"], re.I)):
        overs = int(labelled["overs"] or 0)
        stat = (labelled["stat"] or "runs").lower()
        side = (labelled["side"] or labelled["exchange_side"]).lower()
        pick = {"kind": "fancy", "team": _clean(labelled["team"]),
                "market": (f"overs_{overs}" if overs else f"team_total_{stat}") + ("_bf" if valid_only_if_bats_first(raw) else ""),
                "inn": int(labelled["inn"] or labelled["inn2"] or 0), "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(labelled["line"] or labelled["exchange_line"])), **stake_bits, **match_bits}
    fow = on_lines(_FOW)
    if not pick and fow:  # "ENG Fall of 4 wicket Runs 115 Not": the side's score when its nth wicket falls
        side = (fow["side"] or fow["xside"]).lower()
        pick = {"kind": "fancy", "team": _clean(fow["team"]), "market": f"fow_{int(fow['n'])}", "inn": 0, "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(fow["line"] or fow["xline"])), **stake_bits, **match_bits}
    if not pick and (fow_wkt := _FOW_WKT.search(raw)):
        side = fow_wkt["side"].lower()
        pick = {"kind": "fancy", "team": _clean(fow_wkt["team"]), "market": f"fow_{int(fow_wkt['n'])}", "inn": 0, "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(fow_wkt["line"])), **stake_bits, **match_bits}
    scored = on_lines(_TO_SCORE)
    if not pick and scored:
        side = scored["side"].lower()
        pick = {"kind": "fancy", "team": _clean(scored["team"]), "market": f"overs_{int(scored['overs'])}",
                "inn": 0, "side": "over" if side in ("yes", "over") else "under",
                "line": _half(side, float(scored["line"])), **stake_bits, **match_bits}
    session = next((m for ln in lines if (m := _SESSION_FIRST.match(ln))), None)
    if not pick and session and 1 <= int(session["overs"]) <= 50 and session["team"] and not re.fullmatch(r"(?:runs?|total|score)", session["team"].strip(), re.I):
        side = session["side"].lower()  # a session line with no team named stays unread: no side to grade it on
        pick = {"kind": "fancy", "team": _clean(session["team"]), "market": f"overs_{int(session['overs'])}", "inn": 0,
                "side": "over" if side in ("yes", "over") else "under", "line": _half(side, float(session["line"])), **stake_bits, **match_bits}
    won = _WINNER.match(first) or _WINNER_PREFIX.match(first)
    if not pick and won and not re.search(r"\b(?:to\s+score|total|runs?|overs?)\b", first, re.I):
        back = won["act"].lower().startswith("back")
        draw = bool(re.fullmatch(r"draw(?:\s+in\s+[A-Za-z .&'-]+?\s+tests?)?", won["sel"].strip(), re.I))  # "Draw in Bangladesh test" is the draw, not a team
        pick = {"kind": "fancy", "team": "" if draw else _clean(won["sel"]), "inn": 0,
                "market": "match_draw" if draw else "match_winner", "side": "over" if back else "under", "line": 0.5,
                **stake_bits, "action": "back" if back else "lay", **match_bits}
        pick["odds"] = paisa_odds(raw) or _extract_odds(f"@ {won['odds']}") or 1.85
    head = re.sub(r"^[^A-Za-z0-9]+", "", (text.strip().splitlines() or [""])[0])
    if not pick and (named := _WINS_AT.match(head)) and _names_side(named["team"]) and not (_RESULT_MARK.search(text) or _RESULTISH.search(text)):
        pick = {"kind": "fancy", "team": _clean(named["team"]), "inn": 0, "market": "match_winner", "side": "over", "line": 0.5,
                **stake_bits, "action": "back", **match_bits}
        pick["odds"] = float(named["odds"])
    totals = list(_MATCH_TOTAL.finditer(raw))
    mtotal = next((m for m in totals if m["stat"].lower() != "runs"), totals[0] if totals else None)
    if not pick and mtotal:
        side = (mtotal["side"] or mtotal["xside"]).lower()
        stat_word = mtotal["stat"].lower()
        stat_key = "highest_over" if "highest" in stat_word else "dismissals" if re.fullmatch(r"wickets?|wkts?", stat_word) else re.sub(r"\s+", "_", stat_word)
        pick = {"kind": "fancy", "team": "", "market": "match_total_" + stat_key, "inn": 0,  # "Total Match Wkt 13.5 YES": the wickets in the match
                "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(mtotal["line"] or mtotal["xline"])), **stake_bits, **match_bits}
    pship = _PSHIP.search(raw)
    if not pick and pship:
        side = (pship["side"] or pship["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_pship_balls", "inn": 0, "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(pship["line"] or pship["xline"])), **stake_bits, **match_bits}
    bowler = _BOWLER_RUNS.search(raw)
    if not pick and bowler:
        side = (bowler["side"] or bowler["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_bowler_runs", "inn": 0, "side": "over" if side in ("over", "o", "yes") else "under",
                "line": _half(side, float(bowler["line"] or bowler["xline"])), **stake_bits, **match_bits}
    dots = _BOWLER_DOTS.search(raw)
    if not pick and dots:
        side = (dots["side"] or dots["xside"]).lower()
        pick = {"kind": "fancy", "team": "", "market": "match_total_bowler_dots", "inn": 0,
                "side": "over" if side in ("over", "yes") else "under",
                "line": _half(side, float(dots["line"] or dots["xline"])), **stake_bits, **match_bits}
    session_in_overs = on_lines(_SESSION_IN_OVERS)
    if not pick and session_in_overs:
        side = _side(session_in_overs["side"])
        if side:
            scope = re.search(r"\b(1st|first|2nd|second)\s+innings?\b", raw, re.I)
            inn = 2 if scope and scope.group(1).lower().startswith(("2", "second")) else 1 if scope else 0
            pick = {"kind": "fancy", "team": _clean(session_in_overs["team"]), "market": f"overs_{int(session_in_overs['overs'])}",
                    "inn": inn, "side": side, "line": _half(side, float(session_in_overs["line"])), **stake_bits, **match_bits}
    prop = _PROP.search(raw)
    if not pick and prop:
        side = _side(prop.group(2))
        line = float(prop.group(3))
        has_stat = bool(prop.group(4))
        name = _clean(prop.group(1))
        if side and name and not _FANCY_NAME.search(name):
            to_score = re.search(r"\s+to\s+score$", name, re.I)
            # Under 100 with no side word is a batter's runs ("Warner under 58", "David Warner Under 57.5"): no side's full innings is that low.
            team_line = line >= 100 or _names_side(name)
            runs_word = (prop.group(4) or "").lower() in ("run", "runs")
            # "Eng over 438 Runs" is a side's total too: a side word before "over N Runs" is a team, not a player.
            team_words = (not has_stat or (runs_word and _names_side(name)))
            if team_words and line >= 50 and team_line and not (to_score and line < 100 and not _KNOWN_SIDE.search(name[:to_score.start()])):
                name = re.sub(r"\s+to\s+score$", "", name, flags=re.I)  # "South Africa To Score Over 299.5": the side is South Africa
                pick = {"kind": "fancy", "side": side, "line": line, "team": name, "market": "team_total_runs", "inn": 0, **stake_bits, **match_bits}
            else:
                stat = _STAT_MAP.get((prop.group(4) or "runs").lower(), "runs")
                if re.search(r"\s+to\s+face$", name, re.I) and stat in ("runs", "balls"):  # "Maddy Green To Face Over 19.5 Balls": the balls she faces
                    name, stat = re.sub(r"\s+to\s+face$", "", name, flags=re.I), "balls"
                name = re.sub(r"\s+to\s+score$", "", name, flags=re.I)  # "Wolvaardt To Score Over 53.5": her runs; no side scores under 100 in a full innings
                pick = {"kind": "prop", "side": side, "line": line, "player_name": name, "stat": stat, **stake_bits, **match_bits}

    exchange_team = next((m for ln in lines if (m := _TEAM_LINE_FIRST.match(ln))), None)
    if not pick and exchange_team and _names_side(exchange_team["team"]):
        side = _side(exchange_team["side"])
        if side:
            pick = {"kind": "fancy", "side": side, "line": float(exchange_team["line"]), "team": _clean(exchange_team["team"]),
                    "market": "team_total_runs", "inn": 0, **stake_bits, **match_bits}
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

    if (pick and pick.get("team") and re.fullmatch(r"overs_\d+|team_total_[a-z]+", str(pick.get("market") or "")) and valid_only_if_bats_first(raw)):
        pick = {**pick, "market": pick["market"] + "_bf"}  # whichever pattern read the line, the post's toss condition goes with it
    if pick and not all(v is None or (isinstance(v, (int, float)) and math.isfinite(v)) for v in (pick.get("line"), pick.get("odds"))):
        pick = None  # a number too large for float() is not a line or a price
    intent = classify_tip_intent(text, pick)
    if not pick and is_result_lead(text):
        intent = "result_update"  # never handed to a model to recover a pick from: it is the result of one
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


def tip_id_sheet(tipster_key: str, day_ymd: str, digest: str) -> str:
    return f"sheet:{tipster_key}:{day_ymd}:{digest}"


_PARLAY_HEADING = re.compile(r"^\s*(?:playing this\s+)?(?:\d+[ -]leg\s+)?(?:parlay|parley|accumulator)\b", re.I)
_PARLAY_ODDS = re.compile(r"^\s*(?:total|combined|parlay) odds\s*:?\s*(\d+(?:\.\d+)?)\s*$", re.M | re.I)
_PARLAY_LEG = re.compile(r"^\s*(?:[•●]|\d+[.)])\s*(.+)$")
_PARLAY_WINNER = re.compile(r"^(?:back\s+)?([A-Za-z][A-Za-z .&'-]{1,39}?)\s+(?:to win|match winner)\s*(?:@|at\b|odds\b)", re.I)
_FIRST_INNINGS_SCORE = re.compile(r"^any player to score (\d{1,3}) in (?:the )?first innings (yes|no)\b", re.I)


def is_parlay_post(text: str) -> bool:
    return bool(_PARLAY_HEADING.match(text))


def _parlay_slip_legs(caption: str, image: str) -> list[dict[str, Any]]:
    """Read decimal prices beside the selections or in a separate OCR column."""
    price_pattern = r"[1-9]\d*\.\d{2}"
    rows = [line.strip() for line in image.splitlines() if line.strip() and not _PARLAY_ODDS.fullmatch(line)]
    odds, labels, inline = [], [], []
    for line in rows:
        if re.fullmatch(price_pattern, line):
            odds.append(float(line))
        elif price := re.fullmatch(rf"(.+?)\s+({price_pattern})", line):
            inline.append(len(labels))
            labels.append(price[1])
            odds.append(float(price[2]))
        elif not re.fullmatch(r"[^A-Za-z0-9]*[A-Za-z]{0,2}[^A-Za-z0-9]*", line):
            labels.append(line)
    if not 2 <= len(odds) <= 12 or len(labels) != 3 * len(odds) or any(price < 1.01 for price in odds):
        return []
    if inline and inline != list(range(1, len(labels), 3)):
        return []
    legs = []
    for n, price in enumerate(odds):
        fixture, selection, market = labels[3*n:3*n+3]
        fixture = re.sub(r"\s+x$", "", fixture, flags=re.I)
        selection = _clean(selection)
        sides = re.fullmatch(r"([A-Za-z][A-Za-z0-9 .&'-]+?)\s+[-–—]\s+([A-Za-z][A-Za-z0-9 .&'-]+)", fixture)
        if not sides:
            return []
        pick = {"kind": "fancy", "line": 0.5, "side": "over", "odds": price, "text": f"{selection} {market}"}
        if re.fullmatch(r"Winner \(Incl\. Super Over\)", market, re.I):
            selected = [side for side in sides.groups() if re.search(rf"\b{re.escape(side)}$", selection, re.I)]
            if len(selected) != 1:
                return []
            pick.update(market="match_winner_super_over", team=selected[0], text=f"{selected[0]} {market}")
            if not fixture.endswith("..."):
                pick.update(match_a=sides[1], match_b=sides[2])
        elif re.match(r"1st Innings\s*-\s*Any Player to Sco", market, re.I):
            score = re.search(r"any player to score (\d{1,3}) in (?:the )?first innings (yes|no)\b", caption, re.I)
            if not score or not re.search(rf"\b{score[2]}$", selection, re.I) or fixture.endswith("...") or n != len(odds) - 1:
                return []
            pick.update(market="first_innings_top_score", line=int(score[1]) - 0.5,
                        side="over" if score[2].lower() == "yes" else "under", match_a=sides[1], match_b=sides[2])
        else:
            return []
        legs.append(pick)
    return legs


def parse_parlay(text: str, *, image: str = "") -> dict[str, Any] | None:
    """Read one announced ticket. Every leg needs an explicit price and identifiable selection."""
    if not is_parlay_post(text) or is_personal_slip(text) or _RECAP.search(_tip_caption(text)):
        return None
    legs = []
    for line in text.splitlines()[1:]:
        match = _PARLAY_LEG.match(line)
        if not match:
            continue
        selection = match[1]
        odds = _extract_odds(selection)
        pick = parse_tip_text(selection)
        if not pick and (winner := _PARLAY_WINNER.match(selection)):
            pick = {"kind": "fancy", "market": "match_winner", "team": _clean(winner[1]),
                    "line": 0.5, "side": "over", "intent": "tip"}
        if score := _FIRST_INNINGS_SCORE.match(selection):
            fixture = re.split(r"@|\bodds\b|\bat\s+\d", selection, maxsplit=1, flags=re.I)[0]
            sides = _VS.search(fixture[score.end():].strip(" -–—"))
            pick = {"kind": "fancy", "market": "first_innings_top_score", "line": int(score[1]) - 0.5,
                    "side": "over" if score[2].lower() == "yes" else "under", "intent": "tip",
                    "match_a": _clean(sides[1]), "match_b": _clean(sides[2])} if sides else None
        if not (odds and pick and pick.get("intent") == "tip" and pick.get("action") != "lay"
                and (pick.get("team") or pick.get("player_name") or pick.get("match_a") and pick.get("match_b"))):
            return None
        legs.append({**pick, "odds": odds, "text": selection})
    legs = legs or _parlay_slip_legs(text, image)
    if not 2 <= len(legs) <= 12:
        return None
    count = re.search(r"\b(\d+|two|three|four|five|six|seven|eight|nine|ten)[ -]+(?:good[ -]+)?(?:legs?|events?)\b", text, re.I)
    if count and (int(count[1]) if count[1].isdigit() else _WORD_NUM[count[1].lower()]) != len(legs):
        return None
    quoted = {float(price) for price in _PARLAY_ODDS.findall(text + "\n" + image)}
    if len(quoted) > 1 or any(price < 1.01 for price in quoted):
        return None
    return {"kind": "parlay", "legs": legs, "intent": "tip", "units": _extract_units(text),
            **({"odds": quoted.pop()} if quoted else {})}


_ALSO = re.compile(r"^\s*(?:also|and|plus|\+|&)\s+", re.I)


def _also_picks(text: str) -> list[dict[str, Any]]:
    """One post, two plays: "Bangladesh Over 233.5 @ Evens" then "Also Hridoy To Score Over 27.5 @ 1.90". Each line is its own play with its own words and price."""
    lines = [ln.strip() for ln in _tip_caption(text).splitlines() if ln.strip() and not re.fullmatch(r"(?:[#@]\S+\s*)+", ln.strip())]
    if len(lines) < 2 or not all(_ALSO.match(ln) for ln in lines[1:]):
        return []
    picks = []
    for i, ln in enumerate(lines):
        body = _ALSO.sub("", ln) if i else ln
        pick = parse_tip_text(body)
        if not (pick and pick.get("intent") == "tip" and pick.get("kind") in ("prop", "fancy") and _extract_odds(body) is not None):
            return []
        picks.append({**pick, "line_text": body})
    return picks


def announced_bundle(text: str) -> list[dict[str, Any]]:
    """Explicit bullet picks in a pre-match post. A paired team run line is batting-first only."""
    if _SLIP.search(_tip_caption(text)) and not is_personal_slip(text):
        # The tipster's own words are the play; the bets on the screenshot may be his other markets. Only a bare slip is read bet by bet.
        official = parse_tip_text(slip_caption(text)) if slip_caption(text) else None
        if official and official.get("intent") == "tip":
            if not official.get("team") and official.get("kind") == "fancy":  # the image says which side and innings the words mean
                image = next((p for p in slip_picks(text) if p["side"] == official["side"] and p["line"] == official["line"]), None)
                if image:
                    official = {**official, "team": image["team"], "inn": image["inn"], "market": image["market"]}
            return [official]
        return slip_picks(text)
    if also := _also_picks(text):
        return also
    heading, _, body = text.partition("\n")
    sides = _COMPACT_VS.search(heading)
    if not sides or not re.match(r"^pre[ -]?match bet(?:s|a)?\s+for\b", heading.strip(), re.I) or is_personal_slip(text):
        return []
    fixture = {"match_a": sides[1], "match_b": sides[2]}
    units = 0.5 if re.search(r"\bhalf stakes?\b", body, re.I) else _extract_units(body)
    picks = []
    for line in re.findall(r"^\s*[●•]\s*(.+)$", body, re.M):
        team_line = _BUNDLE_TEAM_LINE.match(line)
        if team_line and team_line[1].casefold() in (sides[1].casefold(), sides[2].casefold()):
            side = team_line[3].lower()
            pick = {"kind": "fancy", "team": team_line[1], "inn": 0, "market": "team_total_runs_bf",
                    "line": _half(side, float(team_line[2])), "side": "over" if side in ("over", "yes") else "under",
                    "intent": "tip", "action": "back", "odds": _extract_odds(line) or 1.85}
        else:
            pick = parse_tip_text(line)
        if pick and pick.get("intent") == "tip":
            picks.append({**pick, **fixture, "units": units})
    # Keep the existing id on the same selection when a replay adds the other announced picks.
    original = parse_tip_text(text) or {}
    picks.sort(key=lambda p: not all(p.get(key) == original.get(key) for key in ("market", "side", "line")))
    return picks if len(picks) > 1 or (picks and picks[0].get("stat") == "points") else []


_SLIP_FOURS = re.compile(
    r"(?P<inn>1\s*st|ist|[1l]|first|2\s*nd|second)\s*inn(?:ings)?\s*-\s*(?:P&L\s*)?(?P<team>[A-Za-z][A-Za-z .&']*?)\s+(?:Stakes\s+)?(?:P&L\s+)?"
    r"Total\s+(?P<stat>Fours|Sixes)\s+(?P<side>Over|Under)\s+(?P<line>\d+(?:\.\d+)?)(?:[^A-Za-z]{0,60}?Odds:\s*(?P<odds>\d+(?:\.\d+)?))?", re.I,
)
_SLIP_SESSION = re.compile(
    r"(?P<inn>[1Il2]|first|second)\s*inn(?:ings)?\s+overs\s+0\s+to\s+(?P<n>\d{1,3})\s*-\s*(?P<team>[A-Za-z][A-Za-z .&']*?)\s+total\s+"
    r"(?P<side>over|under)\s+(?P<line>\d+(?:\.\d+)?)(?P<tail>.{0,120})", re.I,
)


def _slip_inn(token: str) -> int:
    return 2 if token.lower().startswith(("2", "second")) else 1


def slip_picks(text: str) -> list[dict[str, Any]]:
    """Every bet on a bookmaker slip screenshot (OCR text): a team's 1st / 2nd innings total fours or sixes, a Test session line (overs 0 to N).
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
    return picks
