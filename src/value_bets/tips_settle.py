"""Settle open tipster tips from completed cricket results (back/lay units PnL)."""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from collections import defaultdict
from collections.abc import Callable
from datetime import date, datetime, timedelta
from math import prod
from pathlib import Path
from typing import Any

from cricket_data.crex_scorecard import stated_falls
from cricket_data.registry import _provisional_docs, pending_provisional
from cricket_data.store import Store
from cricket_site import ball_checks
from cricket_site.build import _dls_margin
from cricket_site.crex_doc import balls_doc
from cricket_site.guard import max_len_s
from cricket_site.parse import (
    INN_LEN,
    KIND_CODE,
    MULTI_DAY_FMTS,
    NOT_A_WICKET,
    _ended_naturally,
    parse_match,
)
from cricket_site.parse import qualifies as _qualifies_as_scheduled
from cricket_site.sides import ONE_TEAM, UNSCOPED_GEOGRAPHY, alike, same_pair

from . import archive, ledger, tips_auction, tips_glossary, tipster_settings
from .tips_parse import (
    announced_bundle,
    classify_tip_intent,
    clean_sides,
    is_personal_slip,
    is_slip,
    loss_removal,
    parse_tip_text,
    tip_market_text,
)
from .util import now_utc, parse_ts


def exchange_qualifies(m: dict) -> int:
    """The 80% rule of the exchanges (at least 80%), judged against the overs scheduled when the bet was struck (docs/BETTING_RULES.md 2.2).

    A pick posted before the start of a match that was then cut before a ball (rain: 50 overs became 30) was priced for the full length, so
    the books measure 80% against the full length: a 10% cut still stands, a 40% cut voids. ``judge_overs`` carries that length; without it the
    scorecard's own scheduled overs are used (a pick posted after the cut is priced for the new length). Saved in-play lines and the site's
    own statistics are graded by this rule."""
    return _qualifies_as_scheduled({**m, "overs": m["judge_overs"]} if m.get("judge_overs") else m)


def qualifies(m: dict) -> int:
    """The rule for tipster tips: `exchange_qualifies`, and an innings cut short must have had MORE than 80% of its scheduled balls
    (owner ruling, 1 Jan 2027): 16 of 20 overs is not enough."""
    if not exchange_qualifies(m):
        return 0
    priced = {**m, "overs": m["judge_overs"]} if m.get("judge_overs") else m
    if priced["fmt"] in MULTI_DAY_FMTS:
        return 1
    full = INN_LEN[priced["fmt"]]
    scheduled = (priced["overs"] if 0 < priced["overs"] <= full else full) * priced["bpo"]
    return int(all(_over_80(priced["innings"][k]["balls"], scheduled) or _ended_naturally(priced, k) for k in (0, 1)))


def _over_80(balls: int, scheduled: int) -> bool:
    return balls * 5 > scheduled * 4


def _reduced(score: dict) -> bool:
    """Was the match shortened from outside: a revised target, fewer overs than the format's, or no result?"""
    return bool(score.get("dls") or _cut_before_start(score) or score.get("res") not in (0, 1))


# "Bet void if rain", "no bet if overs are reduced", "valid only if the full 20 overs are played": the post's own condition beats the 80% rule.
_WEATHER = r"(?:rain(?:s|ed)?|reduc\w*|shorten\w*|curtail\w*|d/?l\s?s?)"
_RAIN_VOID = re.compile(
    rf"\b(?:void(?:ed)?|cancel(?:led)?|no\s+bet)\b[^.!?\n]{{0,30}}\b(?:if|in\s+case\s+of)\b[^.!?\n]{{0,30}}\b{_WEATHER}\b"
    rf"|\bif\b[^.!?\n]{{0,30}}\b{_WEATHER}\b[^.!?\n]{{0,30}}\b(?:void(?:ed)?|cancel(?:led)?|no\s+bet)\b"
    r"|\b(?:valid|stands?)\s+only\s+(?:if|for)\b[^.!?\n]{0,20}\bfull\b",
    re.I,
)


def _cut_before_start(score: dict) -> bool:
    full = INN_LEN.get(score.get("fmt"))
    return bool(full) and score.get("fmt") not in MULTI_DAY_FMTS and 0 < (score.get("overs") or 0) < full


def _posted_pre_match(tip: dict, arc: dict | None) -> bool:
    posted, start = parse_ts(tip.get("posted_at")), (arc or {}).get("start") or parse_ts(tip.get("start_utc"))
    return bool(posted and start and posted < start)


def _as_priced(tip: dict, score: dict, arc: dict | None) -> dict:
    """The scorecard as the pick saw it: a pre-match pick in a match cut before the start is judged against the format's full length."""
    if _cut_before_start(score) and _posted_pre_match(tip, arc) and not re.fullmatch(rf"overs_{score['overs']}", str(tip.get("market") or "")):
        return {**score, "judge_overs": INN_LEN[score["fmt"]]}
    return score


def _so_far(score: dict, stat: str, side: str = "", inn: int = 0) -> int | None:
    """A count that can only go up, as far as play got: the match's (or one side's) runs, fours, sixes, boundaries or wickets.
    Used for "result already determined": a line the count has passed settles even when the match is then cut short or abandoned."""
    rows = [i for i in score.get("innings") or [] if not side or archive.team_key(i["team"]) == archive.team_key(side)]
    if side and inn:
        rows = rows[inn - 1:inn]
    if not rows:
        return None
    field = {"runs": "runs", "fours": "f4", "sixes": "f6", "dismissals": "wkts"}.get(stat)
    if stat == "boundaries":
        if any(i.get("f4") is None or i.get("f6") is None for i in rows):
            return None
        return sum(i["f4"] + i["f6"] for i in rows)
    if not field or any(i.get(field) is None for i in rows):
        return None
    return sum(i[field] for i in rows)


def _determined(tip: dict, value: Any) -> bool:
    return value is not None and tip.get("line") is not None and value > tip["line"]


def tip_pnl_u(status: str, odds, *, action: str = "back", units: float = 1.0) -> float:
    """Back: units = stake. Lay: units = liability; stake held = liability / (odds - 1)."""
    u = float(units) if units and float(units) > 0 else 1.0
    try:
        o = float(odds) if odds is not None else None
    except (TypeError, ValueError):
        o = None
    odds_ok = o is not None and o >= 1.01
    if status in ("push", "void"):
        return 0.0
    if (action or "back") == "lay":
        stake = (u / (o - 1.0)) if odds_ok else u
        if status == "won":
            return round(stake, 4)
        if status == "lost":
            return round(-u, 4)
        return 0.0
    if status == "won":
        return round(u * (o - 1.0), 4) if odds_ok else 0.0
    if status == "lost":
        return round(-u, 4)
    return 0.0


def is_structured_tip(tip: dict[str, Any]) -> bool:
    """A reviewed private backfill has no public transcript, but its pick is still a tip."""
    return classify_tip_intent(tip.get("text") or "", tip) == "tip" or (
        tipster_settings.setting(tip.get("tipster_key"), "private_transcript") and tip.get("source") == "telegram"
        and tip.get("text") == "" and tip.get("kind") in ("prop", "fancy")
        and tip.get("side") in ("over", "under") and tip.get("line") is not None
    )


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ARCHIVE = ROOT / "value_bets" / "archive"
UA = "cricket-props-hub-tips-settle/0.1"


def _sb() -> tuple[str, str] | None:
    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    return (base, key) if base and key else None


def _req(method: str, url: str, key: str, data: Any = None) -> tuple[int, str]:
    body = None if data is None else json.dumps(data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method=method,
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
            "User-Agent": UA,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
            return r.status, r.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def _settlement_rows(base: str, key: str, filters: str) -> list[dict[str, Any]]:
    out, start = [], 0
    while True:
        url = f"{base}/rest/v1/tips?select=*&{filters}&order=posted_at,id&limit=500&offset={start}"
        code, body = _req("GET", url, key)
        if code >= 400:
            raise RuntimeError(f"list open tips HTTP {code}: {body[:120]}")
        rows = json.loads(body)
        out.extend(rows)
        if len(rows) < 500:
            return out
        start += 500


def list_open(base: str, key: str) -> list[dict[str, Any]]:
    return _settlement_rows(base, key, "status=eq.open")


def patch_tip(base: str, key: str, tip_id: str, payload: dict[str, Any], *, cashout: bool = False, prior: dict | None = None) -> None:
    q = urllib.parse.quote(tip_id, safe="")
    filters = "status=in.(won,lost,push)&result_value=is.null" if cashout else "status=eq.open"
    if prior:
        filters = urllib.parse.urlencode({"status": f"eq.{prior['status']}",
                                          "result_value": f"eq.{prior['result_value']}",
                                          "settled_at": f"eq.{prior['settled_at']}"})
    code, body = _req("PATCH", f"{base}/rest/v1/tips?id=eq.{q}&{filters}", key, payload)
    if code >= 400:
        raise RuntimeError(f"patch tip HTTP {code}: {body[:120]}")


_TEAM_PICK = re.compile(
    r"(?P<team>[a-z][a-z .&'-]{0,45}?(?:\s+u\d{2})?)"
    r"(?:\s+(?P<inn>[12])(?:st|nd)\s+inn(?:s|ings)?)?"
    r"(?:\s+(?:total\s+)?(?P<stat>runs|fours|sixes|dismissals|wickets))?\s+"
    r"(?P<side>over|under|o|u)\s+(?P<line>\d+(?:\.\d+)?)"
    r"(?:\s+(?P<after>runs|fours|sixes))?"
    r"(?:\s+(?:backed|laid))?(?:\s+with\s+\d+(?:\.\d+)?\s+(?:points|units?))?"
    r"(?:\s+in\s+(?P<overs>\d+)\s+overs?)?(?:\s*[@]\s*\d+(?:\.\d+)?)?[\s✅🔻\ufe0f]*",
    re.I,
)
_WOMEN = re.compile(r"\b(?:women'?s?|girls)\b|\(w\)|\sw$", re.I)
_FANCY = {"team_total_runs": "runs", "team_total_fours": "fours", "team_total_sixes": "sixes", "team_dismissals": "dismissals", "team_total_wickets": "dismissals"}


_NATIONAL = {
    "AUS": "Australia", "IND": "India", "ENG": "England", "NZ": "New Zealand", "SA": "South Africa", "PAK": "Pakistan",
    "SL": "Sri Lanka", "BAN": "Bangladesh", "AFG": "Afghanistan", "ZIM": "Zimbabwe", "WI": "West Indies",
    "IRE": "Ireland", "NED": "Netherlands", "SCO": "Scotland", "NEP": "Nepal", "UAE": "United Arab Emirates",
    "USA": "United States of America", "OMAN": "Oman", "NAM": "Namibia", "CAN": "Canada", "THA": "Thailand",
}

# Association / state codes tipsters write for Australian domestic sides (SACA v WACA). Not in SAME_SIDE:
# SA alone is South Africa, and a bare code must still resolve against the fixture's two sides.
_DOMESTIC_CODES = {
    "SACA": "South Australia", "WACA": "Western Australia",
    "NSWCA": "New South Wales", "VCA": "Victoria", "QCA": "Queensland", "TCA": "Tasmania",
}


# Nicknames only one of the two teams of a city uses: the plain name is shared, so dropping the nickname would cross men and women.
_MEN_NICKNAMES = frozenset({"aucklandaces", "canterburykings", "wellingtonfirebirds", "otagovolts"})
_WOMEN_NICKNAMES = frozenset({"aucklandhearts", "canterburymagicians", "centralhinds", "otagosparks", "wellingtonblaze"})
# Words that make a pick a women's one: "SA W", "#SAWvINDW", a women's league.
_WOMEN_LEAGUE = re.compile(r"\b(?:wbbl|wpl|wcpl|wncl|wodi|wt20i?|ladies)\b", re.I)
_WOMEN_CODE = re.compile(r"\b[A-Z]{2,5} W\b|\b[A-Z]{2,4}Wv[A-Z]{2,4}W\b")


def _other_gender(name: str, female: bool, sides: tuple[str, str]) -> bool:
    """Does the name belong to the men's side only (and this is a women's match), or the other way round?"""
    key = re.sub(r"[^a-z]", "", (name or "").lower())
    if female:
        return key in _MEN_NICKNAMES
    return key in _WOMEN_NICKNAMES and not any(_WOMEN.search(s) for s in sides)


def _says_women(tip: dict) -> bool:
    words = [str(tip.get(k) or "").strip() for k in ("team", "match_a", "match_b", "match_key", "text")]
    if any(_WOMEN.search(w) or _WOMEN_LEAGUE.search(w) or _WOMEN_CODE.search(w) for w in words):
        return True
    squashed = re.sub(r"[^a-z]", "", " ".join(words).lower())  # "#WomensSuperSmash", "Auckland Hearts"
    if "women" in squashed or any(n in squashed for n in _WOMEN_NICKNAMES):
        return True
    return any(re.fullmatch(r"[A-Z]{2,4}W", w) and w[:-1] in _NATIONAL for w in words[:3])


def _other_half(tip: dict, match: dict, fixtures: list[dict]) -> list[dict]:
    """The other half of a double header: the same two sides in the other gender within a day of ``match`` (``fixtures``: the schedule and the
    finished matches), of those the pick's team can be in."""
    def pair(row: dict) -> frozenset:
        return frozenset(archive.team_key(_WOMEN.sub("", row.get(k) or "").strip()) for k in ("team_a", "team_b"))

    female = match.get("gender") == "female"
    other, day, team = "male" if female else "female", date.fromisoformat(match["date"]), str(tip.get("team") or "")
    found = []
    for row in fixtures:
        when = str(row.get("start_utc") or row.get("date") or "")[:10]
        if row.get("gender") != other or not when or abs((date.fromisoformat(when) - day).days) > 1 or not same_pair(pair(match), pair(row)):
            continue
        if not team or _team_match(team, (row["team_a"], row["team_b"]), not female, prefix=True):
            found.append(row)
    return found


def _women_of(tip: dict, match: dict) -> bool:
    """Do the pick's own words put a side of this match in the women's game ("IND W", "India Women", "#INDWvSLW", a women's league)?"""
    words = " ".join(str(tip.get(k) or "") for k in ("team", "match_a", "match_b", "match_key", "text"))
    if _WOMEN_LEAGUE.search(re.sub(r"\bladies\b", " ", words, flags=re.I)):  # "Ladies and gentlemen" is not a league
        return True
    for side in (match["team_a"], match["team_b"]):
        if re.search(rf"\b{re.escape(side)}\s+(?:women(?:'?s)?\b|\(w\))", words, re.I):
            return True
        for code in (c for c, name in _NATIONAL.items() if name == side):
            if re.search(rf"\b{code} W\b|\b{code}Wv[A-Z]{{2,4}}W\b|\b[A-Z]{{2,4}}Wv{code}W\b", words):
                return True
            if f"{code}W" in (str(tip.get(k) or "").strip() for k in ("team", "match_a", "match_b")):
                return True
    return False


def _gradable(tip: dict, matches: list[dict], fixtures: list[dict]) -> list[dict]:
    """The finished matches a pick may be graded on. Of a double header, a player pick goes by whose squad has the player; any other, or a player
    in both squads or neither, is the men's unless it says women, even while that match is still to finish. A parlay that says women keeps both:
    its legs may be either."""
    women, name, pid = _says_women(tip), tip.get("player_name") or "", tip.get("player_id") or ""
    if women and tip.get("kind") == "parlay":
        return matches

    def meant(match: dict) -> bool:
        if match.get("gender") == "male" and _women_of(tip, match):
            return False
        other = _other_half(tip, match, fixtures)
        if not other:
            return True
        if name or pid:
            here, there = bool(_player(match, name, pid)), any(_player(row, name, pid) for row in other)
            if here != there:
                return here
        return (match.get("gender") == "female") == women

    return [m for m in matches if meant(m)]


def _named_side(name: str) -> str:
    """Expand a tipster code or spelling to the side name settlement matches on."""
    raw = (name or "").strip()
    keyed = archive.team_key(raw)
    return _SPELLED.get(keyed, _NATIONAL.get(raw.upper(), _DOMESTIC_CODES.get(raw.upper(), raw)))


def _code_hit(name: str, side: str, female: bool = False, prefix: bool = False) -> bool:
    """A channel's team code (AUS, SA, AS W) against a full side name by initials. Leading letters (IND for
    India, but also Indonesia) are accepted only when a #AAAvBBB tag confirms the opponent (prefix=True)."""
    name = name.strip()
    if re.fullmatch(r"[A-Za-z]{2,4} ?(?:A|U\d{2})", name):
        name = name.upper()  # "PAk A" is PAK A
    if not re.fullmatch(r"[A-Z][A-Z0-9 ]{1,8}", name):
        return False
    young = re.fullmatch(r"([A-Z]{2,4}) ?(A|U\d{2})", name)  # IND A, PAK A, BAN U19: a national code and its A or youth side
    if young and young[1] in _NATIONAL:
        return archive.team_key(re.sub(r"\bunder[ -]?(\d{2})\b", r"U\1", side, flags=re.I)) == archive.team_key(f"{_NATIONAL[young[1]]} {young[2]}")
    code = re.sub(r"[^A-Z]", "", name.upper())
    words = [w for w in re.findall(r"[A-Za-z]+", side) if w.lower() not in ("women", "womens")]
    if not words:
        return False
    initials = "".join(w[0] for w in words).upper()
    parts = name.split()
    if len(parts) > 1 and len(parts) == len(words) and all(w.upper().startswith(x) for x, w in zip(parts, words, strict=True)):
        return True  # MI E for MI Emirates: each part opens the same word of the side
    forms = {code, code[:-1]} if female and code.endswith("W") and len(code) > 2 else {code}
    named = [_NATIONAL[f] for f in forms if f in _NATIONAL]
    franchise = _FRANCHISE_CODES.get(code)
    if franchise and archive.team_key(franchise) == archive.team_key(side):
        return True
    domestic = _DOMESTIC_CODES.get(code)
    if domestic and archive.team_key(domestic) == archive.team_key(side):
        return True
    if named:  # a national code names one country exactly, never a longer name that starts alike
        return any(archive.team_key(side) == archive.team_key(n) for n in named)
    return initials in forms or (prefix and any(len(f) >= 3 and words[0].upper().startswith(f) for f in forms))


# A franchise's own code. The source writes it in its fixture address (crex-brh-vs-sys-…) and names the two sides on that page,
# so the code is read from the source rather than inferred from the team's letters. Checked against every fixture in the store
# that carries one of these codes: 14 fixtures, no contradiction.
_FRANCHISE_CODES = {"MIE": "MI Emirates",  # the two-letter MI brand supplies two letters to the code
                    "ADS": "Adelaide Strikers", "BRH": "Brisbane Heat", "HBH": "Hobart Hurricanes",
                    "MLR": "Melbourne Renegades", "MLS": "Melbourne Stars", "PRS": "Perth Scorchers",
                    "SYS": "Sydney Sixers", "SYT": "Sydney Thunder"}


_HASH_VS = re.compile(r"#([A-Za-z]{2,6})v([A-Za-z]{2,6})\b")


_SPELLED = {"pondicherry": "Puducherry", "banglamong": "Bangladesh", "banglamongs": "Bangladesh",  # the tipsters' nickname for Bangladesh
            "kerla": "Kerala", "vidharbha": "Vidarbha", "srillanka": "Sri Lanka"}  # spellings tipsters keep using


_NATIONAL_KEYS = {archive.team_key(n) for n in _NATIONAL.values()}
_NAME_FILLER = {"women", "womens", "team", "total", "side", "boys", "lads", "guys", "u19", "a"}


def _fits_national(name: str, side: str) -> bool:
    """A franchise that shares one word with a country ("MI Emirates" / "United Arab Emirates") is not that country: against a national side every word of a
    multi-word name must be a word of the side. A single word or a code keeps the looser rules."""
    if archive.team_key(_WOMEN.sub("", side).strip()) not in _NATIONAL_KEYS:
        return True
    words = [w for w in re.findall(r"[a-z]+", name.lower()) if w not in _NAME_FILLER]
    have = set(re.findall(r"[a-z]+", side.lower()))
    return len(words) < 2 or all(w in have for w in words)


# Franchise nicknames are reused across leagues ("Gulf Giants", "Gujarat Giants") and cities across franchises ("Sydney Thunder", "Sydney Sixers").
_NICKNAMES = frozenset("bulls capitals challengers falcons giants kings knight knights lions panthers renegades riders royals scorchers sixers stars "
                       "strikers sunrisers super superchargers thunder tigers titans vipers warriors".split())


def _other_franchise(x: str, y: str) -> bool:
    """Do two names that share a word belong to two franchises: nothing but a nickname in common ("Gulf Giants" / "Yalla Shabab Giants"),
    or a different nickname each ("Sydney Thunder" / "Sydney Sixers"), while both say something the other does not?"""
    a, b = ({"warriors" if w == "warriorz" else w for w in re.findall(r"[a-z]{3,}", _WOMEN.sub(" ", n).lower())} for n in (x, y))
    only_a, only_b, shared = a - b, b - a, a & b
    if not (only_a and only_b and shared):
        return False
    return shared <= _NICKNAMES or bool(only_a & _NICKNAMES and only_b & _NICKNAMES)


def _fixture_city_hit(name: str, sides: tuple[str, str]) -> str | None:
    """An unscoped city word ("Sydney") names the one side in this fixture that carries it.

    ``alike`` refuses city-only tokens globally (Thunder and Sixers both say Sydney). Inside one fixture the
    opponent disambiguates: Sydney vs Heat is the Sixers; Sydney vs Sydney is left open."""
    bare = archive.team_key(_WOMEN.sub("", name or "").strip())
    if bare not in UNSCOPED_GEOGRAPHY:
        return None
    hits = [s for s in sides if bare in set(re.findall(r"[a-z]{3,}", _WOMEN.sub(" ", s).lower()))]
    return hits[0] if len(hits) == 1 else None


def _initials(side: str) -> set[str]:
    """The initials a side goes by under any of its names ("Northern Brave" is still written "ND", for Northern Districts)."""
    bare = _WOMEN.sub("", side).strip()
    names = (bare, ONE_TEAM.get(bare, bare), *(old for old, new in ONE_TEAM.items() if new == bare))
    return {"".join(word[0] for word in re.findall(r"[A-Za-z]+", n)).upper() for n in names}


def _team_match(name: str, sides: tuple[str, str], female: bool, prefix: bool = False) -> str | None:
    if not name or (_WOMEN.search(name) and not female) or _other_gender(name, female, sides):
        return None
    name = re.sub(r"(?<=\S)\s+BBL$", "", name)  # "HH BBL": the league written after the code
    name = _named_side(name)  # "Eng" is England: a national code is case-insensitive
    if code_women := re.fullmatch(r"([A-Za-z]{2,4})\s+(?:women|womens|women's)", name.strip(), re.I):
        name = code_women[1].upper() + " W"  # "AUS women" is the same side as the sheet's "AUS W"
    name = re.sub(r"\bgirls\b", "Women", name, flags=re.I)
    if squad := re.fullmatch(r"(.+?)\s+A", name.strip()):  # "AFRICA A" / "SA A" is the A side, never the senior team of that country
        base = squad[1]
        sides = tuple(s for s in sides if re.search(r"\sA$", s) or not (alike(base, s) and len(re.findall(r"\w+", s)) <= len(re.findall(r"\w+", base)) + 1))
        if not sides:
            return None
    if youth := re.fullmatch(r"([A-Z]{2,4})\s*U19", name, re.I):
        country = _NATIONAL.get(youth[1].upper())
        if country:
            hits = [s for s in sides if archive.team_key(re.sub(r"\bu(?:nder[ -]?)?19\b", "U19", s, flags=re.I))
                    == archive.team_key(country + " U19")]
            return hits[0] if len(hits) == 1 else None
    name = _SPELLED.get(archive.team_key(name), name)
    key = archive.team_key(name)
    exact = [s for s in sides if archive.team_key(s) == key]
    hits = exact or [
        s for s in sides if (alike(name, s) and not _other_franchise(name, s) and _fits_national(name, s)) or (
            re.fullmatch(r"[A-Z]{2}", name) and name in _initials(s)
        ) or _code_hit(name, s, female, prefix)
    ]
    if len(hits) == 1:
        return hits[0]
    if not hits:
        if city := _fixture_city_hit(name, sides):
            return city
        last = name.split()[-1].lower()
        if f"{last}s" in _NICKNAMES and not last.endswith("s"):  # "Sixer" for the Sixers; two such sides stay open
            if side := _team_match(f"{name}s", sides, female, prefix):
                return side
        plural = len(name) > 6 and name.upper().endswith("S") and name.split()[-1].lower() not in _NICKNAMES  # "Melbourne star" would be any Star
        return _team_match(name[:-1], sides, female, prefix) if plural else None  # THUNDERS for Thunder
    return None


def _test_days(tip: dict) -> set[str]:
    """A Test keeps its start date for five days, so a tip can come up to six days after it."""
    stamp = parse_ts(tip.get("start_utc")) or parse_ts(tip.get("posted_at"))
    return {(stamp - timedelta(days=n)).date().isoformat() for n in range(1, 7)} if stamp else set()


def _date_ok(m: dict, days: set[str], tdays: set[str]) -> bool:
    return m["date"] in days or (m.get("match_type") == "Test" and m["date"] in tdays)


def _pick(tip: dict) -> tuple[str, str, int, int, bool]:
    """Recover team market and scope without trusting ambiguous screenshot text."""
    market = str(tip.get("market") or "").lower()
    if tip.get("kind") == "fancy":
        key = market.removesuffix("_bf")
        if fall := re.fullmatch(r"fow_(\d+)", key):
            return tip.get("team") or "", f"fow{fall[1]}", int(tip.get("inn") or 0), 0, False
        session = re.fullmatch(r"overs_(\d+)", key)
        if key in _FANCY or session:
            return tip.get("team") or "", _FANCY.get(key, "runs"), int(tip.get("inn") or 0), int(session[1]) if session else 0, market.endswith("_bf")
    raw = re.split(r"\n\s*(?:available at\b|#)", tip.get("text") or "", maxsplit=1, flags=re.I)[0]
    match = _TEAM_PICK.fullmatch(" ".join(raw.split()))
    if match and match["side"][0].lower() == tip["side"][0] and float(match["line"]) == tip["line"]:
        team = match["team"].strip()
        stat = (match["stat"] or match["after"] or "runs").lower()
        return team, stat, int(match["inn"] or 0), int(match["overs"] or 0), False
    return "", "", 0, 0, False


def _match_days(tip: dict, ahead: bool = False) -> set[str]:
    start = parse_ts(tip.get("start_utc"))
    stamp = start or parse_ts(tip.get("posted_at"))
    if stamp is None:
        return set()
    # The feed timestamps are UTC, while fixture dates may use the competition's local date.
    return {(stamp + timedelta(hours=h)).date().isoformat() for h in (-12, 0, 14)} if start else {(stamp + timedelta(hours=h)).date().isoformat() for h in ((24,) if ahead else (0, 5.5))}


_TWO_WAY_FORMATS = ("T20", "IT20", "T20I", "ODI", "ODM", "List A", "T10", "Hundred", "O60")


def is_cashout_opponent(tip: dict, quote: str, matches: list[dict], same: bool = False, *, unique: bool = False, final: bool = False) -> bool:
    """A reply names the other team (or, with ``same``, the entry's own team under another spelling: "SA A" for "AFRICA A") in one verified limited-overs fixture."""
    if tip.get("market") != "match_winner" or not tip.get("team") or not quote:
        return False
    hits = _matches(tip, matches, [], tip["team"], "", "")
    if unique:
        if len(hits) != 1:
            return False
        m = hits[0][0]
        # The ordinary matcher folds provider copies by pair/date. It must not
        # hide two distinct matches from the same provider for a hedge.
        pair = frozenset(archive.team_key(m[n]) for n in ("team_a", "team_b"))
        by_source = defaultdict(set)
        for candidate in matches:
            if (candidate["date"] == m["date"] and candidate.get("gender") == m.get("gender")
                    and candidate["match_type"] == m["match_type"]
                    and same_pair(pair, frozenset(archive.team_key(candidate[n]) for n in ("team_a", "team_b")))):
                mid = str(candidate.get("match_id") or "")
                source = candidate.get("source") or ("crex" if mid.startswith("crex-") else "canonical")
                if mid:
                    by_source[source].add(mid)
        if any(len(ids) > 1 for ids in by_source.values()) or (final and m.get("result") != "win"):
            return False
    eligible = []
    for match, entry_side, _ in hits:
        sides = match["team_a"], match["team_b"]
        quote_side = _team_match(quote, sides, match.get("gender") == "female")
        if quote_side and (quote_side == entry_side) == same:
            eligible.append(match)
    return len(eligible) == 1 and eligible[0]["match_type"] in _TWO_WAY_FORMATS


def _matches(tip: dict, matches: list[dict], index: list[dict], team: str, player: str, pid: str) -> list[tuple[dict, str | None, dict | None]]:
    hits = _matches_as_written(tip, matches, index, team, player, pid)
    if hits:
        return hits
    named = _glossary_names(tip, team)  # the tipster's own short names, learned from bets already graded: tried only when the words as written find nothing
    if named is None:
        return []
    return _matches_as_written(named[0], matches, index, named[1], player, pid)


_GLOSSARY: dict | None = None


def _glossary_names(tip: dict, team: str) -> tuple[dict, str] | None:
    global _GLOSSARY
    if _GLOSSARY is None:
        _GLOSSARY = tips_glossary.load()
    key = str(tip.get("tipster_key") or "")
    swap = {k: tips_glossary.alias(_GLOSSARY, key, str(tip.get(k) or "")) for k in ("match_a", "match_b")}
    full = tips_glossary.alias(_GLOSSARY, key, team) if team else None
    if not any(swap.values()) and not full:
        return None
    named = {**tip, **{k: v for k, v in swap.items() if v}, **({"team": full} if full else {})}
    if named.get("match_a") and named.get("match_b"):
        named["match_key"] = f"{named['match_a']} vs {named['match_b']}"
    return named, full or team


def _matches_as_written(tip: dict, matches: list[dict], index: list[dict], team: str, player: str, pid: str) -> list[tuple[dict, str | None, dict | None]]:
    for ahead in (False, True):  # a pre-match post can come the day before the match
        hits = _one_each(_matches_by(tip, matches, index, team, player, pid, False, ahead))
        if not hits and team and re.fullmatch(r"[A-Z]{3,6}", team):  # WAR for Warriors: leading letters, accepted only when that day has one such side
            hits = _one_each(_matches_by(tip, matches, index, team, player, pid, True, ahead))
            hits = hits if len(hits) == 1 else []
        if hits:
            return hits
    if not hits and (team or player or pid):
        # OCR or a pre-#704 sheet header can leave the fixture pair unreadable ("PREMATCH HBH" / "BRH Tim David").
        # The team/player and posting day are still evidence: only a single candidate from that search may settle.
        loose = {**tip, "match_a": "", "match_b": "", "match_key": ""}
        for ahead in (False, True):
            loose_hits = _one_each(_matches_by(loose, matches, index, team, player, pid, False, ahead))
            if loose_hits:
                return loose_hits if len(loose_hits) == 1 and not _names_another_side(tip, loose_hits[0][0]) else []
    if tip.get("match_a") and tip.get("match_b") and not tip.get("start_utc") and (posted := parse_ts(tip.get("posted_at"))):
        for n in (2, 3):  # a post that names both sides can come days early: the first later day with exactly that one match
            later = {**tip, "posted_at": (posted + timedelta(days=n)).isoformat()}
            hits = _one_each(_matches_by(later, matches, index, team, player, pid, False))
            if hits:
                return hits if len(hits) == 1 else []
    return []


def _names_another_side(tip: dict, match: dict) -> bool:
    """The post names a national side this match does not have: "IND vs SL" is not South Africa v India, though "India" alone fits it. The match it
    names may simply not be over yet, so the pick waits. A name that is no national side (a garbled header, a player inside it) says nothing."""
    a, b = tip.get("match_a"), tip.get("match_b")
    if not (a and b):
        a, b = archive._sides({"match": tip.get("match_key")})
    sides, female = (match["team_a"], match["team_b"]), match.get("gender") == "female"
    return any(archive.team_key(_named_side(n)) in _NATIONAL_KEYS and not _team_match(n, sides, female, prefix=True) for n in (a, b) if n)


def _bbl_opener_hits(tip: dict, matches: list[dict], index: list[dict]) -> list | None:
    """Treat the verified opener label as fixture context, not part of a team name."""
    a, b = tip.get("match_a"), tip.get("match_b")
    if not (a and b):
        pair = re.split(r"\s+vs?\s+", tip.get("match_key") or "", maxsplit=1, flags=re.I)
        if len(pair) != 2:
            return None
        a, b = pair
    suffix = re.fullmatch(r"(.+?)\s+BBL\s+Opener", b or "", re.I)
    if not suffix:
        return None
    aliases = {"ps": "Perth Scorchers", "perthscorchers": "Perth Scorchers",
               "mr": "Melbourne Renegades", "melbournerenegades": "Melbourne Renegades"}
    labels = [aliases.get(archive.team_key(n or "")) for n in (a, suffix[1])]
    if None in labels or labels[0] == labels[1]:
        return []
    normalized = {**tip, "match_a": labels[0], "match_b": labels[1]}
    eligible = [m for m in matches if m.get("source") == "cricsheet" and m.get("gender") == "male"
                and m.get("match_type") == "T20"
                and re.fullmatch(r"Big Bash League(?:\s+\d{4}(?:[-/]\d{2,4})?)?", m.get("event") or "", re.I)]
    hits = {h[0]["match_id"]: h for ahead in (False, True)
            for h in _matches_by(normalized, eligible, index, "", "", "", False, ahead)}
    return list(hits.values()) if len(hits) == 1 else []


def _one_each(hits: list[tuple[dict, str | None, dict | None]]) -> list[tuple[dict, str | None, dict | None]]:
    """One match listed twice (the canonical file and a provisional one that spells a side differently): keep the canonical one. The men's and
    the women's matches of two sides are two."""
    out: list[tuple[dict, str | None, dict | None]] = []
    for hit in sorted(hits, key=lambda h: str(h[0].get("match_id") or "").startswith("crex-")):
        keys = frozenset(archive.team_key(n) for n in (hit[0]["team_a"], hit[0]["team_b"]))
        if not any(o[0]["date"] == hit[0]["date"] and (o[0].get("gender") == "female") == (hit[0].get("gender") == "female")
                   and same_pair(keys, frozenset(archive.team_key(n) for n in (o[0]["team_a"], o[0]["team_b"]))) for o in out):
            out.append(hit)
    return out


def _widen(side: str | None, team: str) -> str | None:
    """A side saved by its first word ("Mi") when the bet's own team names it in full ("Mi emirates"): the full name settles it.
    Dec 14: Rocking's "Mi emirates sixes" was saved as "Mi vs Dubai capitals" and never found its match (Mi is also Mumbai Indians)."""
    return team if side and team and team.casefold().startswith(side.strip().casefold() + " ") else side


def _source_codes(a: str | None, b: str | None, match: dict) -> bool:
    """The fixture's own two team codes, from the source's address for it (crex-brh-vs-sys-…).

    A tip that writes those same two codes names this fixture, in whichever order it writes them. The source pairs the codes
    with its own names on that page, so this reads a label instead of guessing at an abbreviation: "SYS" settles against
    Sydney Sixers because the source's own address for the fixture says brh-vs-sys."""
    hit = re.match(r"crex-([a-z0-9]+)-vs-([a-z0-9]+)-", str(match.get("match_id") or ""), re.I)
    if not hit:
        return False
    written = {re.sub(r"[^a-z0-9]", "", (n or "").lower()) for n in (a, b)} - {""}
    return len(written) == 2 and written == {hit[1].lower(), hit[2].lower()}


def _matches_by(tip: dict, matches: list[dict], index: list[dict], team: str, player: str, pid: str, prefix: bool, ahead: bool = False) -> list[tuple[dict, str | None, dict | None]]:
    a, b = tip.get("match_a"), tip.get("match_b")
    if not (a and b):
        a, b = archive._sides({"match": tip.get("match_key")})
    full = str(tip.get("team") or "").strip()
    a, b = _widen(a, full), _widen(b, full)
    keys = frozenset(archive.team_key(_named_side(n)) for n in (a, b) if n)
    start = parse_ts(tip.get("start_utc"))
    days, tdays = _match_days(tip, ahead), _test_days(tip)
    hits = []
    for m in matches:
        if not _date_ok(m, days, tdays):
            continue
        sides = m["team_a"], m["team_b"]
        female = m.get("gender") == "female"
        side = _team_match(team, sides, female, prefix) if team else None
        if any(_other_gender(n, female, sides) for n in (a, b)):
            continue
        if len(keys) == 2:
            codes = all(re.fullmatch(r"[A-Z][A-Z ]{1,7}", n or "") for n in (a, b))  # a header like "ADKR vs GG"
            resolved_codes = (codes or all(len(n or "") >= 4 for n in (a, b))) and len({_team_match(n, sides, female, prefix=True) for n in (a, b)} - {None}) == 2  # ADKR vs GG, or HOBART vs RENEGADES
            if (any(_WOMEN.search(n) for n in (a, b)) and not female
                    or not (same_pair(keys, frozenset(archive.team_key(n) for n in sides)) or resolved_codes
                            or _source_codes(a, b, m))):
                continue
        if team and not side:
            continue
        if not team and len(keys) != 2 and not _player(m, player, pid):
            continue
        arcs = [arc for arc in index if same_pair(arc["k"], frozenset(archive.team_key(n) for n in sides))
                and arc["start"].date().isoformat() in days and
                (start is None or abs((arc["start"] - start).total_seconds()) < archive.SAME)
                and _archive_gender(arc) == female]
        if start and not arcs and m["date"] != start.date().isoformat():
            continue
        hits.append((m, side, arcs[0] if len(arcs) == 1 else None))
    if team:
        exact = [hit for hit in hits if archive.team_key(hit[1]) == archive.team_key(team)]
        return exact or hits
    if start:
        return [hit for hit in hits if hit[2]] or hits
    return hits


def _archive_gender(arc: dict) -> bool:
    return any(_WOMEN.search(n) for n in archive._sides({"match": arc["match"]}))


def _player(match: dict, name: str, pid: str, surname_only: bool = True) -> dict | None:
    rows = match.get("players") or []
    named = [p for p in rows if name and ledger._name_key(p.get("player", "")) == ledger._name_key(name)]
    hits = [p for p in rows if pid and p.get("player_id") == pid] or named
    if not hits and name:  # "Nicola Carey" for "NJ Carey": the surname and the first initial, when that is one player in the match
        words = name.split()
        initial = words[0][:1].upper()
        surname = words[-1].lower()  # a channel that writes names in capitals ("N H SHANTO") must still match "Nazmul Hossain Shanto"

        def same_initial(p: dict) -> bool:
            parts = (p.get("player") or "").split()
            return len(words) > 1 and len(parts) > 1 and (parts[0] or "")[:1].upper() == initial

        hits = [p for p in rows if same_initial(p) and (p.get("player") or "").split()[-1].lower() == surname]
        if not hits and len(surname) >= 5:  # one letter off ("CURRUN" for "Curran"), accepted only when that is a single player with that first initial
            hits = [p for p in rows if same_initial(p) and _one_letter_off(surname, (p.get("player") or "").split()[-1].lower())]
        if not hits and surname_only and len(words) == 1 and len(surname) >= 4:  # "Pretorius" for "LG Pretorius": the surname alone, when one player in the match has it
            hits = [p for p in rows if (p.get("player") or "").split()[-1:] and (p.get("player") or "").split()[-1].lower() == surname]
            if not hits:
                hits = [p for p in rows if (p.get("player") or "").split()[-1:] and _swapped(surname, (p.get("player") or "").split()[-1].lower())]
    if not hits and name:  # a two-word surname ("De Kock" for "Q de Kock"), when exactly one player's name ends with it
        key = ledger._name_key(name)
        suffix = [p for p in rows if ledger._name_key(p.get("player") or "").endswith(key)]
        if len(suffix) == 1:
            hits = suffix
    return hits[0] if len(hits) == 1 else None


def _not_in_squads(match: dict, name: str, pid: str) -> bool:
    """True only when both XIs are listed (20+ players) and nobody in them has this id or this surname, so a spelling slip never voids a played player."""
    rows = match.get("players") or []
    if len(rows) < 20 or not name:
        return False
    if pid and any(p.get("player_id") == pid for p in rows):
        return False
    surname = name.split()[-1].lower()
    return not any((p.get("player") or "").split()[-1:] and (_s := (p.get("player") or "").split()[-1].lower()) and (_s == surname or _one_letter_off(surname, _s)) for p in rows)


def _swapped(a: str, b: str) -> bool:
    """Same word but for two neighbouring letters typed in the other order ("Sathgare" for "Satghare"); at least five letters."""
    if len(a) != len(b) or len(a) < 5:
        return False
    off = [i for i, (x, y) in enumerate(zip(a, b, strict=True)) if x != y]
    return len(off) == 2 and off[1] == off[0] + 1 and a[off[0]] == b[off[1]] and a[off[1]] == b[off[0]]


def _one_letter_off(a: str, b: str) -> bool:
    """Same word but for one substituted, missing or extra letter, or two neighbours swapped; both at least five letters so short names never
    blur together."""
    if a == b or min(len(a), len(b)) < 5 or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b, strict=True)) == 1 or _swapped(a, b)
    short, long_ = sorted((a, b), key=len)
    return any(long_[:i] + long_[i + 1:] == short for i in range(len(long_)))


def _summed_innings(tip: dict, fmt: str, value: Any, arc: dict | None = None, pid: str = "") -> bool:
    """A multi-day match stores a player's two innings added together. With no innings named, a total below the line settles (neither innings can be higher);
    one at or over it says nothing about either. A book's own whole-match line on this player at the tip's number says the tip is on that total."""
    if any(x.get("whole") and x.get("pid") == pid and x.get("stat") == (tip.get("stat") or "runs") and x.get("line") == tip.get("line")
           for x in (arc or {}).get("lines") or []):
        return False
    return (fmt in ("Test", "FC", "MDM") and not int(tip.get("inn") or 0) and (tip.get("stat") or "") != "points"
            and value is not None and value >= float(tip.get("line") or 0))


# Words that say a Test player line counts both innings together.
_BOTH_INNINGS = re.compile(
    r"\b(?:both\s+inn\w*|(?:2|two)\s+inn(?:s|ings)|(?:whole|full|entire)\s+match|runs\s+in\s+(?:the\s+)?match|total\s+match\s+runs|(?<!test\s)match\s+(?:total\s+)?runs)\b",
    re.I,
)
_SAID_PRE = re.compile(r"\bpre[ -]?match\b", re.I)
_SAID_LIVE = re.compile(r"\b(?:in[ -]?play|live\s+(?:bet|tip|entry))\b", re.I)


def _before_start(tip: dict, match: dict, arc: dict | None) -> bool | None:
    """Was the post made before the match started? None when neither its words nor the start time say."""
    text, posted = tip.get("text") or "", parse_ts(tip.get("posted_at"))
    if _SAID_LIVE.search(text):
        return False
    if _SAID_PRE.search(text):
        return True
    if not posted:
        return None
    if start := parse_ts(tip.get("start_utc")) or (arc or {}).get("start"):
        return posted < start
    # no start time: only a post made before the match's day had begun anywhere on earth is surely early
    first_light = parse_ts(f"{match.get('date')}T00:00:00+00:00")
    return True if first_light and posted < first_light - timedelta(hours=14) else None


def _innings_meant(tip: dict, match: dict, arc: dict | None, score: dict, team: str, pid: str) -> int | None:
    """Which innings of the player's side a Test runs pick is on when it names none (owner ruling, 1 Jan 2027): 1 for a pre-match pick, the
    one being played or next to come for a live pick, 0 for both together when the words or a book's whole-match line say so, None when it
    cannot be told (no ball timings for a live pick)."""
    if _BOTH_INNINGS.search(tip.get("text") or "") or any(
            x.get("whole") and x.get("pid") == pid and x.get("stat") == "runs" and x.get("line") == tip.get("line") for x in (arc or {}).get("lines") or []):
        return 0
    early = _before_start(tip, match, arc)
    if early:
        return 1
    posted, spans = parse_ts(tip.get("posted_at")), score.get("inn_at") or {}
    if early is None or not posted or not spans:
        return None
    mine = _side_innings(score, team)
    for turn, no in enumerate(mine, 1):
        if no not in spans:
            return None
        if posted.timestamp() * 1000 <= spans[no][1]:
            return turn
    return 2 if len(mine) == 1 else None


def _side_innings(score: dict, team: str) -> list[int]:
    """The match innings numbers in which ``team`` batted, in order."""
    return [i.get("no") or n + 1 for n, i in enumerate(score.get("innings") or []) if archive.team_key(i.get("team")) == archive.team_key(team)]


def _turn_runs(tip: dict, arc: dict | None, score: dict, p: dict, turn: int) -> tuple[int | None, bool]:
    """(runs, did not bat) of the player's innings in his side's ``turn``-th turn; (None, False) when neither the archive nor the card say."""
    if arc:
        _, value = _archive_player({**tip, "inn": turn, "stat": "runs", "player_id": p.get("player_id"), "player_name": p["player"]}, arc)
        if value is not None:
            return value, False
    rows, mine = score.get("bat") or [], _side_innings(score, p.get("team") or "")
    if not rows or not p.get("player_id") or not mine:
        return None, False
    row = next((b for b in rows if len(mine) >= turn and b.get("pid") == p["player_id"] and b.get("inn") == mine[turn - 1]), None)
    return (int(row["r"]), False) if row else (None, True)


def _either_innings(tip: dict, arc: dict | None, score: dict, p: dict) -> int | None:
    """For a Test runs pick that cannot be tied to an innings: the player's first-innings runs when he batted twice and both figures fall the
    same side of the line, so the innings meant cannot change the result. None otherwise."""
    if len(_side_innings(score, p.get("team") or "")) != 2:
        return None
    figures = [_turn_runs(tip, arc, score, p, turn) for turn in (1, 2)]
    if any(value is None or absent for value, absent in figures) or len({ledger.line_verdict(v, tip["line"]) for v, _ in figures}) != 1:
        return None
    return figures[0][0]


def _innings_times(deliveries: list[dict]) -> dict[int, tuple[int, int]]:
    """When each innings' first and last stored ball were seen (milliseconds), from the live collector's timings."""
    seen: dict[int, list[int]] = defaultdict(list)
    for b in deliveries:
        if str(b.get("at") or "").isdigit() and str(b.get("innings") or "").isdigit():
            seen[int(b["innings"])].append(int(b["at"]))
    return {no: (min(at), max(at)) for no, at in seen.items()}


def _archive_player(tip: dict, arc: dict) -> tuple[str | None, Any]:
    stat = tip.get("stat") or "runs"
    pid = ledger.resolve_player_id({**tip, "stat": stat, "selection": tip.get("player_name") or ""}, arc)
    inn = int(tip.get("inn") or 0)
    value = arc["results"].get((pid, stat, inn))
    if value is None and tip.get("player_id") and tip.get("player_name"):
        pid = ledger.resolve_player_id({"stat": stat, "selection": tip["player_name"]}, arc)
        value = arc["results"].get((pid, stat, inn))
    return pid, value


def _fancy_value(m: dict, side: str, stat: str, inn: int, overs: int, bat_first: bool, day: int = 0, line: float | None = None,
                 valid: Callable[[dict], int] = qualifies) -> tuple[Any, bool]:
    innings = m.get("innings") or []
    if not innings:
        return None, False
    if bat_first and not inn and innings[0]["team"] != side:
        return None, True
    if stat.startswith("fow"):  # the side's score when its nth wicket fell; an innings that ends with fewer wickets counts its final total
        rows = [i for i in innings if i["team"] == side]
        rows = rows[inn - 1:inn] if inn else rows
        short = m["fmt"] not in MULTI_DAY_FMTS and not valid(m)
        if len(rows) != 1 or m.get("incomplete"):
            return None, short
        fow, n = rows[0].get("fow"), int(stat[3:])
        if short and rows[0]["wkts"] < n:  # a wicket that did fall is already determined, however short the match
            return None, True
        if fow is None:
            return None, False
        return (fow[n - 1], False) if len(fow) >= n else (rows[0]['runs'], False)  # an innings that ends before the nth wicket counts its final total
    if m["fmt"] in MULTI_DAY_FMTS and not inn and (overs or stat in ("fours", "sixes")):
        inn = 1 + min(day // 2, 1)  # no scope in a Test: the side's innings of the day it was posted (days 1-2 its first, day 3 on its second)
    rows = [i for i in innings if i["team"] == side]
    if inn:
        rows = rows[inn - 1:inn]
    if not rows:
        return None, False
    if overs:
        if stat != "runs" or (not inn and len(rows) > 1) or overs > INN_LEN.get(m["fmt"], overs):
            return None, False
        row = rows[0]
        if len(row.get("ov", [])) >= overs:
            if (at := row.get("at")) and at[overs - 1] is not None:
                return at[overs - 1], False
            value = row["ov"][overs - 1]
            return (None, False) if line is not None and row.get("slack") and value <= line < value + row["slack"] else (value, False)
        if overs == INN_LEN.get(m["fmt"]) and row["balls"] >= overs * m["bpo"]:  # the whole innings is the session: no tape needed
            return row["runs"], False
        if row["balls"] < overs * m["bpo"] and (row["wkts"] >= 10 or
                (row is innings[-1] and m["fmt"] not in MULTI_DAY_FMTS and m.get("winner") == side
                 and len(innings) == 2 and row["runs"] > innings[0]["runs"] and not m["dls"])):
            return row["runs"], False
        return None, False
    if m.get("incomplete"):
        return None, False
    if m["fmt"] in MULTI_DAY_FMTS and not inn:  # plain team-total text gives no scope in a multi-innings match
        return None, False
    if m["fmt"] in MULTI_DAY_FMTS:  # a multi-day innings market stands once that innings is over (all out, or the next one has begun), however the match ended
        row = rows[0]
        if not (row["wkts"] >= 10 or innings.index(row) < len(innings) - 1 or m.get("res") in (0, 1)):
            return None, False
    elif m.get("dls") and stat in ("runs", "fours", "sixes"):
        # An Indian-fancy team total is void when DLS reduces the match, even if it
        # reaches the 80% threshold (owner ruling, Sydney Thunder over 172.5).
        # settle_one still settles a line already passed before the reduction.
        # An innings that ran its full overs, or was all out, was not reduced and stands (owner ruling, Hobart over 187.5).
        sched = (m.get("judge_overs") or m.get("overs") or INN_LEN.get(m["fmt"], 0)) * m["bpo"]
        if not (sched and all(i["wkts"] >= 10 or i["balls"] >= sched for i in rows)):
            return None, True
    elif not valid(m):
        return None, True
    field = {"runs": "runs", "fours": "f4", "sixes": "f6", "dismissals": "wkts"}[stat]
    return (sum(i[field] for i in rows), False) if all(i.get(field) is not None for i in rows) else (None, False)


def _over_totals(row: dict) -> tuple[list[int], int]:
    """An innings' running totals after each over, and the runs they may lack: none when every stamp placed them (``_trusted_totals``)."""
    at = row.get("at")
    return (at, 0) if at and None not in at else (row.get("ov") or [], row.get("slack") or 0)


def _impact_overs(innings: list[dict], bpo: int, line: float | None = None) -> int | None:
    """Overs with 10 or more runs across the match. Needs every innings' over-by-over tape; an unfinished last over that already holds 10 runs is ambiguous, so it stays
    open. A tape that lacks a run (``slack``) could turn an over of 9 into a ten: the count is given unless the line sits where those overs could move it."""
    count = flex = 0
    for row in innings:
        cum, slack = _over_totals(row)
        if not cum or len(cum) != row["balls"] // bpo:
            return None
        prev, nines = 0, 0
        for total in cum:
            count += total - prev >= 10
            nines += total - prev == 9
            prev = total
        flex += min(nines, slack)
        if row["balls"] % bpo and row["runs"] - prev >= 10:
            return None
    return None if line is not None and count <= line < count + flex else count


def _highest_over(innings: list[dict], bpo: int, line: float | None = None) -> int | None:
    """The most runs in one over across the match (a part over counts as it was bowled). Needs every innings' over-by-over tape."""
    best = slack = 0
    for row in innings:
        cum, short = _over_totals(row)
        if not cum or len(cum) != row["balls"] // bpo:
            return None
        slack += short
        prev = 0
        for total in [*cum, *([row["runs"]] if row["balls"] % bpo else [])]:
            best = max(best, total - prev)
            prev = total
    return None if line is not None and slack and best <= line < best + slack else best


_WHOLE_MATCH = ("runs", "boundaries", "fours", "sixes", "boundary_free_overs")


def _stands_whole(tip: dict, m: dict, stat: str) -> bool:
    """A rain-hit (DLS) match total stands when more than 80% of the two innings' scheduled balls, counted together, were bowled (owner ruling,
    Renegades v Hurricanes). A match-runs Yes / No (fancy) keeps the usual rules unless the tipster's ``fancy_80`` setting says otherwise."""
    overs = m.get("judge_overs") or m.get("overs") or INN_LEN.get(m["fmt"], 0)
    if (not m.get("dls") or stat not in _WHOLE_MATCH or m["fmt"] in MULTI_DAY_FMTS or len(m.get("innings") or []) != 2
            or m.get("res") not in (0, 1) or not overs):
        return False
    if (stat == "runs" and re.search(r"\b(?:yes|no|not|lambi)\b", tip.get("text") or "", re.I)
            and not tipster_settings.setting(tip.get("tipster_key") or "", "fancy_80")):
        return False
    return _over_80(sum(i["balls"] for i in m["innings"]), 2 * overs * m["bpo"])


def _match_total(m: dict, stat: str, line: float | None = None, *, stands: bool = False) -> tuple[Any, bool]:
    innings = m.get("innings") or []
    if not innings or m.get("incomplete"):
        return None, False
    if stat == "first_over_runs":
        # No book-rule assumption for reduced, no-result or incomplete games.
        expected = INN_LEN.get(m["fmt"])
        if (m["fmt"] in MULTI_DAY_FMTS or not expected or m["bpo"] != 6 or m.get("res") not in (0, 1)
                or m.get("dls") or m.get("overs") not in (0, expected) or len(innings) != 2
                or any(i["balls"] < m["bpo"] for i in innings)):
            return None, False
        return m.get("first_over_runs"), False
    if stat == "first_innings_runs":
        return (None, True) if m.get("dls") else (innings[0]["runs"], False)
    if stat == "boundary_free_overs":
        if stands:
            return m.get("boundary_free_overs"), False
        expected = INN_LEN.get(m["fmt"])
        if not expected or m["fmt"] in MULTI_DAY_FMTS or m.get("res") not in (0, 1) or len(innings) != 2:
            return None, False
        if m.get("dls") or 0 < (m.get("overs") or 0) < expected:
            return None, True  # an explicit revised allocation, not fewer balls bowled
        if (m.get("overs") or expected) != expected:
            return None, False
        limit = expected * m["bpo"]
        for n, inn in enumerate(innings):
            # A normal all-out or a winning chase can finish before the allotted overs.
            won_chase = (n == 1 and m.get("res") == 0 and m.get("winner") == inn["team"]
                         and inn["runs"] > innings[0]["runs"])
            if not 0 < inn["balls"] <= limit or (
                inn["balls"] < limit and (inn.get("wkts") or 0) < 10 and not won_chase
            ):
                return None, False
        return m.get("boundary_free_overs"), False
    if not stands and not qualifies(m):
        return None, True
    if stat == "first_innings_top_score":
        return max((b["r"] for b in innings[0].get("bat", {}).values()), default=None), False
    if stat == "match_top_score":
        return max((b["r"] for i in innings for b in i.get("bat", {}).values()), default=None), False
    if stat == "first_innings_runs_premium":
        return innings[0]["runs"], False
    if stat == "runs":
        return sum(i["runs"] for i in innings), False
    if stat == "overs":  # completed overs from legal balls: 1890 balls is 315 overs, so "315 Yes" (over 314.5) wins on exactly 315 overs and 1889 balls (314.5 overs) is still under
        return sum(i["balls"] for i in innings) // m["bpo"], False
    if stat == "impact_overs":
        return _impact_overs(innings, m["bpo"], line), False
    if stat == "highest_over":
        return _highest_over(innings, m["bpo"], line), False
    if stat == "bowler_dots":
        return m.get("bowler_dots"), False
    if stat == "six_hitters":
        return m.get("six_hitters"), False
    if stat == "dismissals":  # every wicket of the match, run outs and retirements out included
        return (sum(i["wkts"] for i in innings), False) if all(i.get("wkts") is not None for i in innings) else (None, False)
    fours, sixes = (sum(i.get(k) for i in innings) if all(i.get(k) is not None for i in innings) else None
                    for k in ("f4", "f6"))
    if fours is None or sixes is None:
        return None, False
    return {"boundaries": fours + sixes, "fours": fours, "sixes": sixes}[stat], False


def _draw_matches(tip: dict, matches: list[dict]) -> list[tuple[dict, str | None, dict | None]]:
    """Matches on the post's days whose two sides both resolve from the post's #AAAvBBB codes."""
    found = _HASH_VS.search(tip.get("text") or "")
    if not found:
        return []
    days, tdays, hits = _match_days(tip), _test_days(tip), []
    for m in matches:
        if not _date_ok(m, days, tdays):
            continue
        sides = m["team_a"], m["team_b"]
        female = m.get("gender") == "female"
        a, b = (_team_match(code.upper(), sides, female, prefix=True) for code in found.groups())
        if a and b and a != b:
            hits.append((m, None, None))
    return hits


def _stand(streaks: list[int], complete: bool) -> dict[str, Any]:
    return {"max": max(streaks, default=0), "complete": complete}


def _stand_rows(deliveries: list[dict], stated: list[dict]) -> dict[str, Any] | None:
    """The longest stand in legal balls (a wicket ends it; the innings' last stand runs to its end), from a ball tape. Complete when every innings' legal balls equal the stated ones."""
    if not deliveries:
        return None
    streaks, legal_by_inn = [], defaultdict(int)
    run: dict[str, int] = defaultdict(int)
    for b in sorted(deliveries, key=lambda x: (int(x["innings"]), int(x["seq"]))):
        inn = str(b["innings"])
        n = int(b.get("legal") or 0)
        legal_by_inn[inn] += n
        run[inn] += n
        if str(b.get("wicket") or "0") not in ("", "0"):
            streaks.append(run[inn])
            run[inn] = 0
    streaks += list(run.values())
    return _stand(streaks, bool(stated) and all(legal_by_inn[str(k + 1)] == row["balls"] for k, row in enumerate(stated)))


def _stand_json(doc: dict) -> dict[str, Any] | None:
    """The same from a ball-by-ball match file (wides and no-balls are not legal balls)."""
    streaks = []
    for inn in doc.get("innings") or []:
        run = 0
        for over in inn.get("overs") or []:
            for d in over.get("deliveries") or []:
                extras = d.get("extras") or {}
                run += 0 if "wides" in extras or "noballs" in extras else 1
                if d.get("wickets"):
                    streaks.append(run)
                    run = 0
        streaks.append(run)
    return _stand(streaks, True) if streaks else None


def _max_bowler_dots(doc: dict) -> int | None:
    """Count legal deliveries with zero runs charged to each bowler."""
    dots: dict[tuple[str, str], int] = defaultdict(int)
    legal = 0
    people = (doc.get("info", {}).get("registry") or {}).get("people", {})
    for inn in doc.get("innings") or []:
        if inn.get("super_over"):
            continue
        for over in inn.get("overs") or []:
            for ball in over["deliveries"]:
                extras = ball.get("extras") or {}
                if "wides" in extras or "noballs" in extras:
                    continue
                bowler = ball.get("bowler")
                if not bowler or not inn.get("team"):
                    return None
                legal += 1
                runs = ball["runs"]
                byes = extras.get("byes", 0) + extras.get("legbyes", 0)
                dots[inn["team"], people.get(bowler) or bowler] += int(runs["batter"] == 0 and runs["total"] == byes)
    return max(dots.values()) if legal else None


def _six_hitters(doc: dict) -> int | None:
    """Different batters who hit at least one six off the bat across the match (a super over is its own game)."""
    hitters, balls = set(), 0
    for inn in doc.get("innings") or []:
        if inn.get("super_over"):
            continue
        for over in inn.get("overs") or []:
            for ball in over["deliveries"]:
                balls += 1
                if ball["runs"]["batter"] == 6:
                    hitters.add((inn.get("team"), ball.get("batter")))
    return len(hitters) if balls else None


def _fow_from_doc(doc: dict) -> list[list[int]]:
    """Per innings (super overs left out), the team score after each wicket, from a ball-by-ball match file."""
    out = []
    for inn in doc.get("innings") or []:
        if inn.get("super_over"):
            continue
        total, falls = 0, []
        for over in inn.get("overs") or []:
            for ball in over["deliveries"]:
                total += ball["runs"]["total"]
                falls.extend(total for w in ball.get("wickets") or [] if w.get("kind") not in NOT_A_WICKET)
        out.append(falls)
    return out


def _fow_from_rows(rows: list[dict]) -> list[int] | None:
    """The same from one innings' ball rows, using the score printed on every ball ("runs/wickets").

    What is printed can be taken back. A score higher than the next ball's is read as the next ball's. A count can rise with no wicket, so its first rise is not a
    fall: the balls marked as wickets are the falls when there are as many as the count the innings ends on; otherwise the count is followed down as well as up."""
    count, marked = [], []
    try:
        ordered = sorted(rows, key=lambda x: int(x["seq"]))
        printed = [tuple(int(x) for x in str(b["score"]).split("/")) for b in ordered]
        for n, (b, (runs, wkts)) in enumerate(zip(ordered, printed, strict=True)):
            if n + 1 < len(printed):
                runs = min(runs, printed[n + 1][0])
            del count[wkts:]
            count.extend(runs for _ in range(wkts - len(count)))
            if str(b.get("wicket")) == "1" and b.get("dismissal") not in NOT_A_WICKET:
                marked.append(runs)
    except (IndexError, KeyError, ValueError):
        return None
    return marked if len(marked) == len(count) else count


def _stamped_overs(rows: list[dict], runs: int, bpo: int) -> list[int] | None:
    """Running score after each completed over as stamped on the ball rows, when the innings ends on the stated total. A stamp can be a ball late or early, so it is only
    read for balls that do not add up to that total (``_trusted_totals``)."""
    ordered = sorted(rows, key=lambda b: int(b["seq"]))
    try:
        if not ordered or int(str(ordered[-1]["score"]).split("/")[0]) != runs:
            return None
        legal: dict[int, int] = defaultdict(int)
        last: dict[int, int] = {}
        for b in ordered:
            legal[int(b["over"])] += int(b["legal"] or 0)
            last[int(b["over"])] = int(str(b["score"]).split("/")[0])
    except (KeyError, ValueError):
        return None
    return [last[k] for k in sorted(last) if legal[k] >= bpo]


def _trusted_totals(summed: list[int], stamped: list[int]) -> list[int | None]:
    """The stamped running totals that can be believed when the balls are one run short of the card; None for the rest. The run is missing from one ball, so a right stamp
    reads the same as the balls added up before that over and one more from it on. The over where it changes is the one most stamps agree with: a stamp off that pattern
    is wrong, and an over the best fits disagree about stays unknown."""
    gap = [s - b for s, b in zip(stamped, summed, strict=True)]
    miss = [sum(g != (k >= j) for k, g in enumerate(gap)) for j in range(len(gap) + 1)]
    best = [j for j, n in enumerate(miss) if n == min(miss)]
    return [s if all(g == (k >= j) for j in best) else None for k, (s, g) in enumerate(zip(stamped, gap, strict=True))]


def _boundary_free_overs(doc: dict, score: dict) -> int | None:
    """Require complete legal-ball and run totals for both innings, never infer from innings sums."""
    innings = [i for i in doc.get("innings", []) if not i.get("super_over")]
    if len(innings) != 2 or len(score["innings"]) != 2:
        return None
    bpo = score["bpo"]
    count = 0
    for inn, official in zip(innings, score["innings"], strict=True):
        overs = inn.get("overs") or []
        complete, partial = divmod(official["balls"], bpo)
        if inn.get("team") != official["team"] or len(overs) != complete + bool(partial):
            return None
        if [o.get("over") for o in overs] != list(range(len(overs))):
            return None
        observed_runs = 0
        for n, over in enumerate(overs):
            balls = over.get("deliveries") or []
            need = partial if n == complete else bpo
            if sum(not ({"wides", "noballs"} & (b.get("extras") or {}).keys()) for b in balls) != need:
                return None
            observed_runs += sum(b["runs"]["total"] for b in balls)
            has_boundary = any(b["runs"]["batter"] in (4, 6) and not b["runs"].get("non_boundary") for b in balls)
            # A scorecard may not say whether extras/overthrows reached the rope.
            # It cannot change the count if this over already has a bat boundary.
            if not has_boundary and any(
                b["runs"].get("extras", 0) >= 4 or b["runs"].get("batter", 0) > 6 for b in balls
            ):
                return None
            # Count the final partial over as played; never add unbowled overs.
            count += not has_boundary
        if observed_runs != official["runs"]:
            return None
    return count


def _opening_overs(doc: dict, score: dict) -> int | None:
    """Two complete regulation opening overs, using delivery totals including extras."""
    innings = [inn for inn in doc.get("innings", []) if not inn.get("super_over")]
    if (len(innings) != 2 or len(score["innings"]) != 2 or score["bpo"] != 6
            or len({inn.get("team") for inn in innings}) != 2):
        return None
    total = 0
    for inn, stated in zip(innings, score["innings"], strict=True):
        overs = inn.get("overs") or []
        if (inn.get("team") != stated["team"] or not overs or overs[0].get("over") != 0
                or sum(over.get("over") == 0 for over in overs) != 1):
            return None
        deliveries = overs[0].get("deliveries") or []
        legal = [not ({"wides", "noballs"} & (ball.get("extras") or {}).keys()) for ball in deliveries]
        if sum(legal) != score["bpo"] or not legal[-1]:
            return None
        runs = [(ball.get("runs") or {}).get("total") for ball in deliveries]
        if any(type(value) is not int or value < 0 for value in runs):
            return None
        total += sum(runs)
    return total


def _scorecard(m: dict, deliveries: list[dict], base: zipfile.ZipFile | None) -> dict | None:
    mid = m["match_id"]
    if base and f"{mid}.json" in base.NameToInfo:
        doc = json.loads(base.read(f"{mid}.json"))
        if ball_checks.problems(doc):
            return None  # the deliveries contradict themselves or the result: nothing is graded from them until someone looks
        full = parse_match(mid, doc)
        if full:
            full["stand"] = _stand_json(doc)
            full["boundary_free_overs"] = _boundary_free_overs(doc, full)
            full["first_over_runs"] = _opening_overs(doc, full)
            full["bowler_dots"] = _max_bowler_dots(doc)
            full["six_hitters"] = _six_hitters(doc)
            outcome = (doc.get("info") or {}).get("outcome") or {}
            full["eliminator"] = outcome.get("eliminator") or outcome.get("bowl_out") or ""  # "" = a tie that stayed a tie
            falls = _fow_from_doc(doc)
            if len(falls) == len(full["innings"]):
                for row, fow in zip(full["innings"], falls, strict=True):
                    row["fow"] = fow
        return full
    info = {"dates": [m["date"]], "teams": [m["team_a"], m["team_b"]],
            "event": m.get("event"), "match_type": m.get("match_type"),
            "outcome": {"winner": m.get("winner"), "result": m.get("result"),
                        **({"method": "DLS"} if _dls_margin(m) else {})}}
    score = parse_match(mid, {"info": info, "innings": []})
    stated = m.get("innings") or []
    if not score or not stated:
        return None
    # The provisional file supplies official innings totals including extras. Only
    # use a delivery tape when its ending score and ball count corroborate it.
    tape_doc = balls_doc(deliveries, info) if deliveries else None
    if tape_doc and any(p.code in ("over-gap", "short-over") for p in ball_checks.problems(tape_doc)):
        tape_doc = None  # deliveries are missing: an over read from this tape could be wrong, whatever its totals say
    tape = parse_match(mid, tape_doc) if tape_doc else None
    for n, row in enumerate(stated):
        team = next((name for name in info["teams"] if archive.team_key(name) == archive.team_key(row["team"])), None)
        if team is None:
            return None
        i = {"team": team, "runs": row["runs"], "wkts": row["wickets"], "balls": row["balls"]}
        if row.get("card") and len(falls := stated_falls(row)[0]) == row["wickets"]:  # the card's own fall of wickets: the official one
            i["fow"] = falls
        if tape and n < len(tape["innings"]):
            t = tape["innings"][n]
            slack = i["runs"] - t["runs"]  # a run or two the tape lacks (a penalty, a missed extra) still gives the right overs, but not a line it could change
            if all(t[k] == i[k] for k in ("team", "balls", "wkts")) and t["team"] == i["team"] and 0 <= slack <= 1:
                mine = [b for b in deliveries if str(b.get("innings")) == str(n + 1)]  # boundaries off the bat, counted ball by ball
                i["ov"], i["slack"] = t["ov"], slack  # balls that add up to the card are the overs; the stamped score is read only to place a missing run
                if slack and (stamped := _stamped_overs(mine, i["runs"], score["bpo"])) and len(stamped) == len(t["ov"]):
                    i["at"] = _trusted_totals(t["ov"], stamped)
                if "fow" not in i:  # the card gives none: the tape's, from its balls, or one run short, from stamps that stay within that run of them
                    summed = _fow_from_doc(tape_doc)[n]
                    falls = (_fow_from_rows(mine) or []) if slack else summed
                    if len(falls) == len(summed) == i["wkts"] and all(0 <= f - b <= slack for f, b in zip(falls, summed, strict=True)):
                        i["fow"] = falls
                if not slack:  # a short tape may have short-changed a batter or lost a boundary: the card's player rows decide
                    i["bat"] = t["bat"]
                    i["_f4"], i["_f6"] = (sum(str(b.get("bat_runs")) == str(k) and str(b.get("non_boundary")) != "1" for b in mine) for k in (4, 6))
        if score["fmt"] not in MULTI_DAY_FMTS and m.get("players"):
            batters = [p for p in m["players"] if archive.team_key(p.get("team")) == archive.team_key(team)]
            if batters and sum(int(p.get("balls") or 0) for p in batters) >= i["balls"]:
                i.setdefault("bat", {n: {"r": int(p["runs"])} for n, p in enumerate(batters)
                                     if str(p.get("runs", "")).isdigit()})
                i.update(f4=sum(int(p.get("fours") or 0) for p in batters), f6=sum(int(p.get("sixes") or 0) for p in batters))
        tape_f4, tape_f6 = i.pop("_f4", None), i.pop("_f6", None)
        if i.get("f4") is None and tape_f4 is not None:  # the players' rows are the official count; the ball tape fills in when they are missing
            i["f4"], i["f6"] = tape_f4, tape_f6
        score["innings"].append(i)
    score["stand"] = _stand_rows(deliveries, stated)
    if tape and len(stated) == len(tape["innings"]) and all(
        all(official[k] == recorded[k] for k in ("team", "runs", "balls", "wkts"))
        for official, recorded in zip(score["innings"], tape["innings"], strict=True)
    ):
        score["first_over_runs"] = _opening_overs(tape_doc, score)
        score["bowler_dots"] = _max_bowler_dots(tape_doc)
        score["six_hitters"] = _six_hitters(tape_doc)
    if score["fmt"] not in MULTI_DAY_FMTS:
        if len(stated) != 2:
            return None
        if not score["dls"] and score["winner"] == score["innings"][1]["team"] and stated[1]["runs"] <= stated[0]["runs"]:
            score["incomplete"] = True  # incomplete chase or an unmarked weather adjustment
    return score


_DAY_MARKET = re.compile(r"day_([1-5])_runs")
DAY_BALLS = 432  # 80% of a Test day's 90 overs: a shorter day is a reduced one


def verified_test_days(days: dict[str, list[dict]], path: Path) -> dict[str, list[dict]]:
    """Use a sourced, completed day only when the normal day table has no row for it."""
    if not path.is_file():
        return days
    out = {key: list(rows) for key, rows in days.items()}

    def fixture(row):
        return row.get("date"), frozenset(archive.team_key(row.get(k)) for k in ("team_a", "team_b"))

    candidates = defaultdict(list)
    with path.open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            try:
                when = date.fromisoformat(row["date"])
                day, runs, balls, wickets = (int(row[k]) for k in ("day", "runs", "balls", "wickets"))
                sides = fixture(row)[1]
                source = urllib.parse.urlsplit(row["source_url"])
                if (not 1 <= day <= 5 or runs < 0 or balls < DAY_BALLS or not 0 <= wickets <= 40
                        or len(sides) != 2 or not all(sides) or source.scheme != "https" or not source.hostname):
                    continue
            except (KeyError, TypeError, ValueError):
                continue
            candidates[(when, sides, day)].append(row)
    for (when, sides, day), rows in candidates.items():
        if len(rows) != 1:  # conflicting or duplicate evidence is not enough to settle
            continue
        same = [key for key, group in out.items() if group and fixture(group[0]) == (when.isoformat(), sides)]
        if len(same) > 1:
            continue
        if same and any(not r.get("session") and str(r.get("day")) == str(day) for r in out[same[0]]):
            continue
        key = same[0] if same else f"verified-test-day:{when}:{':'.join(sorted(sides))}"
        out.setdefault(key, []).append(rows[0])
    return out


def settle_day(tip: dict, days: dict[str, list[dict]], matches: list[dict] = ()) -> dict[str, Any] | None:
    """A Test day total from the days table (data/days/). The line passed is settled; short of it, a day under 80% of its overs is void unless
    the match was won that day. The post may come up to four days before the first ball, or during the match."""
    day = _DAY_MARKET.fullmatch(str(tip.get("market") or ""))
    posted = parse_ts(tip.get("posted_at"))
    names = (tip.get("match_a"), tip.get("match_b"))
    if not day or not posted or not all(names) or tip.get("line") is None:
        return None
    keys = frozenset(archive.team_key(_named_side(n)) for n in names)
    near = {(posted + timedelta(days=n)).date().isoformat() for n in range(-5, 5)}
    hits = [rows for rows in days.values() if rows[0]["date"] in near
            and same_pair(keys, frozenset(archive.team_key(rows[0][k]) for k in ("team_a", "team_b")))]
    if len(hits) != 1:
        return None
    whole = {int(r["day"]): r for r in hits[0] if not r.get("session")}
    row = whole.get(int(day[1]))
    if not row:
        return None
    value, a, b = int(row["runs"]), row["team_a"], row["team_b"]
    won = any(m.get("result") == "win" and m["date"] == row["date"] and same_pair(keys, frozenset(archive.team_key(m[k]) for k in ("team_a", "team_b"))) for m in matches)
    last_day_of_win = won and int(day[1]) == max(whole)
    voided = value <= tip["line"] and int(row["balls"]) < DAY_BALLS and not last_day_of_win
    status = "void" if voided else ledger.side_outcome(tip["side"], ledger.line_verdict(value, tip["line"]))
    return {"match_key": f"{a} vs {b}", "match_a": a, "match_b": b, "status": status, "result_value": value,
            "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back", units=tip.get("units") or 1),
            "settled_at": now_utc().isoformat()}



def _confirmed_rain_cut(match: dict, score: dict, side: str, overs: int) -> bool:
    # Dec 10 first T20I: rain reduced only the Bangladesh chase to 19 overs.
    # NZC scorecard: https://archive.nzc.nz/Scorecards/1455/1455473.html
    # Do not generalize a short innings into a weather reduction.
    if (str(match.get("match_id")), match.get("date"), match.get("match_type"), match.get("gender"), overs) != (
            "1539521", "2026-12-10", "T20", "female", 20):
        return False
    if archive.team_key(side) != "bangladesh":
        return False
    innings = score.get("innings", [])
    return (len(innings) == 2 and innings[-1]["team"] == side and innings[-1]["balls"] == 19 * score["bpo"]
            and innings[0]["balls"] == 20 * score["bpo"] and archive.team_key(innings[0]["team"]) == "newzealand")


def _prop_stands(tip: dict, match: dict, p: dict, stat: str, value: int, scorecard, arc: dict | None) -> bool:
    """A player line in a match cut short (under 80% of the overs scheduled when the pick was posted) or abandoned is void unless already
    determined: the count passed the line, or (batting) the batter was out. A completed full match always stands."""
    if value > (tip.get("line") or 0):
        return True
    score = scorecard(match) if scorecard else None
    if score and score.get("fmt") in MULTI_DAY_FMTS:
        return True
    if match.get("result") != "no result":
        if not score:
            return True  # no scorecard to judge the overs by: graded as before
        if qualifies(_as_priced(tip, score, arc)):
            return True
    if stat in ("runs", "balls", "fours", "sixes"):
        out = [b for b in (score or {}).get("bat") or [] if b.get("pid") and b["pid"] == p.get("player_id")]
        retired_hurt = KIND_CODE.get("retired hurt")
        if out and any(b.get("k") and b["k"] != retired_hurt for b in out):
            return True  # dismissed: his score could not change
    return False


def settle_one(tip: dict, index: list[dict], matches: list[dict] = (), *, scorecard=None, cashout: bool = False) -> dict[str, Any] | None:
    if tips_auction.is_auction_tip(tip):
        return None  # non-match results have a separate evidence-only path
    if tip.get("kind") not in ("prop", "fancy") or tip.get("side") not in ("over", "under") or tip.get("line") is None:
        return None
    if not is_structured_tip(tip):
        return None
    pid, player = tip.get("player_id"), tip.get("player_name") or ""
    if tip.get("kind") == "prop" and tip.get("match_a") and tip.get("match_b"):
        a, b = clean_sides(tip["match_a"], tip["match_b"], player)
        if (a, b) != (tip["match_a"], tip["match_b"]):
            tip = {**tip, "match_a": a, "match_b": b, "match_key": f"{a} vs {b}"}
    team, stat, inn, overs, bat_first = _pick(tip) if tip["kind"] == "fancy" or not pid else ("", "", 0, 0, False)
    if tip.get("kind") == "prop" and not player and not pid:
        parsed = parse_tip_text(tip.get("text") or "") or {}
        if parsed.get("intent") == "tip" and parsed.get("kind") == "prop" and (parsed.get("side"), parsed.get("line")) == (tip["side"], tip["line"]):
            player = parsed.get("player_name") or ""
    value, voided, resolved = None, False, {}
    mtotal = re.fullmatch(r"match_total_(runs|boundaries|fours|sixes|six_hitters|dismissals|overs|impact_overs|boundary_free_overs|first_over_runs|highest_over|bowler_runs|bowler_dots|pship_balls)", str(tip.get("market") or "")) if tip["kind"] == "fancy" else None
    total_market = mtotal[1] if mtotal else None
    if tip.get("market") in ("first_innings_runs", "first_innings_runs_premium", "first_innings_top_score"):
        total_market = tip["market"]
    hits = _matches(tip, matches, index, team, player, pid) if team else []
    if total_market == "first_over_runs":
        # Do not collapse same-day rematches or infer a fixture from the competition alone.
        a, b = tip.get("match_a"), tip.get("match_b")
        if not (a and b):
            a, b = archive._sides({"match": tip.get("match_key")})
        if not a or not b or archive.team_key(a) == archive.team_key(b):
            return None
        raw_hits = _matches_by(tip, matches, index, "", "", "", False)
        if not raw_hits and not tip.get("start_utc"):
            raw_hits = _matches_by(tip, matches, index, "", "", "", False, ahead=True)
        hits = list({h[0]["match_id"]: h for h in raw_hits}.values())
        if len(hits) != 1:
            return None
    elif total_market:
        opener = _bbl_opener_hits(tip, matches, index) if total_market == "boundary_free_overs" else None
        hits = _matches(tip, matches, index, "", "", "") if opener is None else opener
    if team and tip["kind"] == "fancy" and len(pair := _draw_matches(tip, matches)) == 1:
        m = pair[0][0]
        if side := _team_match(team, (m["team_a"], m["team_b"]), m.get("gender") == "female", prefix=True):
            hits = [(m, side, None)]
    if len(hits) > 1 and team and not total_market and scorecard:  # two matches fit (the code names no opponent): the same grade in each is still the grade
        outs = [settle_one(tip, index, [h[0]], scorecard=scorecard) for h in hits]
        if all(o and o["status"] == outs[0]["status"] and o["status"] != "void" for o in outs):
            return {k: v for k, v in outs[0].items() if k not in ("match_key", "match_a", "match_b", "start_utc")}
        return None
    wmarket = str(tip.get("market") or "") if tip["kind"] == "fancy" and tip.get("market") in ("match_winner", "match_winner_super_over", "match_draw") else ""
    if wmarket:
        winner_market = wmarket != "match_draw"
        hits = _matches(tip, matches, index, tip.get("team") or "", "", "") if winner_market else \
            (_matches(tip, matches, index, "", "", "") if tip.get("match_a") and tip.get("match_b") else _draw_matches(tip, matches))
        if winner_market and len(pair := _draw_matches(tip, matches)) == 1:
            m = pair[0][0]
            if side := _team_match(tip.get("team") or "", (m["team_a"], m["team_b"]), m.get("gender") == "female", prefix=True):
                hits = [(m, side, None)]
        if winner_market:  # a code like AUS carries no women's tag unless the channel wrote one
            team_w = bool(_WOMEN.search(tip.get("team") or "") or re.fullmatch(r"(?:[A-Z]{2,4})W", tip.get("team") or "") and (tip.get("team") or "")[:-1] in _NATIONAL)  # PAKW
            team_w = team_w or _says_women(tip) and any(h[0].get("gender") == "female" for h in hits)  # "#WBBL Otago": the post says it, the name does not
            same_gender = [h for h in hits if team_w == (h[0].get("gender") == "female")]
            full_name = len(tip.get("team") or "") >= 6 and not team_w  # RENEGADES is a whole name, so a women's match it alone fits is that match (a short code like AUS stays the men's)
            hits = same_gender or (hits if full_name and len({h[0].get("gender") for h in hits}) == 1 else [])
        if len(hits) > 1 and all(h[0].get("result") == "win" for h in hits):  # the same two sides on two days: a winner both times is still the winner
            winners = {archive.team_key(h[0].get("winner")) for h in hits}
            if len(winners) == 1:
                hits = hits[:1]
        if wmarket == "match_winner_super_over":
            age = re.search(r"\bU(\d{2})\b", tip.get("team") or "", re.I)
            if age:
                age_tag = rf"\b(?:U|Under)[ -]?{age[1]}\b"
                hits = [hit for hit in hits if re.search(age_tag, hit[1] or "", re.I) or re.search(age_tag, hit[0].get("event") or "", re.I)]
            if len(hits) != 1 or hits[0][0].get("result") == "tie":
                return None  # A unique fixture and a verified winner are required.
        tied = len(hits) == 1 and wmarket == "match_winner" and hits[0][0].get("result") == "tie" and (
            hits[0][0].get("match_type") in _TWO_WAY_FORMATS
        )
        decider = ""  # a Super Over's winner counts for the match winner (owner ruling, 1 Jan 2027)
        if tied:
            card = (scorecard(hits[0][0]) if scorecard else None) or {}
            decider = card.get("eliminator") or ""
            if not decider and "eliminator" not in card and hits[0][0].get("source") not in (None, "", "cricsheet"):
                return None  # only the official file says whether a Super Over followed
            tied = not decider
        if cashout and not tied:
            return None
        if len(hits) == 1 and (tied or hits[0][0].get("result") == "no result"):
            match, side, _ = hits[0]
            a, b = match["team_a"], match["team_b"]
            return {"kind": "fancy", "team": side or "", "inn": 0, "player_id": None, "player_name": "", "stat": "", "market": wmarket,
                    "match_key": f"{a} vs {b}", "match_a": a, "match_b": b, "status": "void", "result_value": None, "pnl_u": 0.0,
                    "settled_at": now_utc().isoformat()}
        if len(hits) == 1 and (decider or hits[0][0].get("result") in ("win", "draw")):
            match, side, _ = hits[0]
            if wmarket == "match_draw":
                value = int(match["result"] == "draw")
            elif decider:
                value = int(archive.team_key(decider) == archive.team_key(side))
            else:
                value = int(match["result"] == "win" and archive.team_key(match.get("winner")) == archive.team_key(side))
            resolved = {"kind": "fancy", "team": side or "", "inn": 0, "player_id": None, "player_name": "", "stat": "", "market": wmarket}
    arc = None
    if value is None and not wmarket and len(hits) == 1 and scorecard and hits[0][0].get("result") in ("win", "tie", "draw", "no result"):
        match, side, arc = hits[0]
        score = scorecard(match)
        score = _as_priced(tip, score, arc) if score else score
        if mtotal and mtotal[1] == "pship_balls":  # settles the moment a stand reaches the line; a shorter one needs the whole tape
            stand = (score or {}).get("stand")
            if stand and (stand["max"] > tip["line"] or stand["complete"]):
                value = stand["max"]
            resolved = {"kind": "fancy", "team": "", "inn": 0, "player_id": None, "player_name": "", "stat": "", "market": tip["market"]}
        elif mtotal and mtotal[1] == "bowler_runs":  # the most runs any one bowler conceded, from the players' rows
            conceded = [int(p["runs_conceded"]) for p in match.get("players") or [] if str(p.get("runs_conceded") or "").strip().isdigit()]
            if score and score.get("bowl"):
                conceded = [b["rc"] for b in score["bowl"]]
            if conceded and score:
                value, voided = (None, True) if not qualifies(score) else (max(conceded), False)
            resolved = {"kind": "fancy", "team": "", "inn": 0, "player_id": None, "player_name": "", "stat": "", "market": tip["market"]}
        elif score and total_market:
            value, voided = _match_total(score, total_market, tip["line"], stands=_stands_whole(tip, score, total_market))
            if voided and _determined(tip, part := _so_far(score, total_market)):
                value, voided = part, False  # the line was passed before play stopped: the result was already determined
            resolved = {"kind": "fancy", "team": "", "inn": 0, "player_id": None, "player_name": "", "stat": "",
                        "market": tip["market"]}
        elif score:
            if score["fmt"] == 2 and not inn and stat == "runs" and re.search(r"\blambi\b", tip.get("text") or "", re.I):
                if sum(i["team"] == side for i in score["innings"]) == 1:
                    inn = 1
            day = (parse_ts(tip.get("posted_at")).date() - date.fromisoformat(match["date"])).days if parse_ts(tip.get("posted_at")) else 0
            value, voided = _fancy_value(score, side, stat, inn, overs, bat_first, max(day, 0), tip["line"])
            batted = not (bat_first and not inn and score["innings"] and score["innings"][0]["team"] != side)
            if (voided and batted and not overs and score["fmt"] not in MULTI_DAY_FMTS and stat in ("runs", "fours", "sixes")
                    and _determined(tip, part := _so_far(score, stat, side, inn))):
                value, voided = part, False  # the side had already passed the line when play stopped
            if _confirmed_rain_cut(match, score, side, overs):
                value, voided = None, True
            if overs and value is None and match.get("result") == "no result" and any(
                    i["team"] == side and i["balls"] < overs * score["bpo"] and i["wkts"] < 10 for i in score["innings"]):
                voided = True  # play stopped for good before the session's overs were bowled
            stat_key = "wickets" if stat == "dismissals" else stat
            resolved = {"kind": "fancy", "team": side, "inn": inn, "player_id": None, "player_name": "", "stat": "",
                        "market": tip["market"] if stat.startswith("fow") else (f"overs_{overs}" if overs else f"team_total_{stat_key}") + ("_bf" if bat_first else "")}
    elif not hits and tip.get("kind") == "prop":
        candidates = _matches(tip, matches, index, "", player, pid)
        if len(candidates) == 1:
            match, _, arc = candidates[0]
            p = _player(match, player, pid)
            turn = None  # the innings of his side a Test runs pick is on; 0 = both together
            card = None
            if p and match.get("result") in ("win", "tie", "draw") and not int(tip.get("inn") or 0) and (
                    str(match.get("match_type") or "") == "Test" and (tip.get("stat") or "runs") == "runs"):
                card = (scorecard(match) if scorecard else None) or {}
                turn = _innings_meant(tip, match, arc, card, p.get("team") or "", p.get("player_id") or "")
                if turn:
                    value, voided = _turn_runs(tip, arc, card, p, turn)
                    if value is not None or voided:
                        resolved = {"player_id": p.get("player_id") or None, "player_name": p["player"], "stat": "runs", "inn": turn}
            if turn:
                pass  # graded on that innings, or left open until its card says
            elif p and match.get("result") in ("win", "tie", "draw", "no result") and not int(tip.get("inn") or 0):
                prop_stat = tip.get("stat") or "runs"
                participation = {"runs": "balls", "balls": "balls", "fours": "balls", "sixes": "balls",
                                 "wickets": "balls_bowled", "runs_conceded": "balls_bowled"}
                field = participation.get(prop_stat)
                if field and p.get(prop_stat) not in (None, ""):
                    value = int(p[prop_stat])
                    if not int(p.get(field) or 0) and not value:
                        value, voided = None, True
                if prop_stat == "points" and p.get("points") not in (None, ""):
                    value = int(p["points"])
                if value is not None and not _prop_stands(tip, match, p, prop_stat, value, scorecard, arc):
                    value, voided = None, True
                resolved = {"player_id": p.get("player_id") or None, "player_name": p["player"], "stat": prop_stat}
            elif not p and match.get("result") in ("win", "tie", "draw") and not int(tip.get("inn") or 0) and _not_in_squads(match, player, pid):
                voided = True  # named by the tipster but in neither side's XI: the book voids a player who did not play
                resolved = {"player_id": None, "player_name": player, "stat": tip.get("stat") or "runs"}
            if value is None and not voided and arc and not turn:
                player_id, value = _archive_player({**tip, "player_name": player, **resolved}, arc)
                if player_id:
                    resolved["player_id"] = player_id
            if value is None and not voided and p and int(tip.get("inn") or 0) and scorecard:
                # A Test player line names the innings. The archive only has lines it has seen in books; a sheet's own
                # line (Carey 28 Yes) may be missing there, so read the innings from the Base scorecard's batter row.
                score = scorecard(match) or {}
                stat = tip.get("stat") or "runs"
                field = {"runs": "r", "balls": "b", "fours": "f", "sixes": "s"}.get(stat)
                # "2nd innings" is the side's second turn, which is not match innings 2 for the side that batted second.
                mine, named = _side_innings(score, p.get("team") or ""), int(tip.get("inn") or 0)
                no = mine[named - 1] if 0 < named <= len(mine) else None
                row = next((b for b in score.get("bat") or [] if no and b.get("pid") == p.get("player_id") and b.get("inn") == no), None)
                if field and not row and mine and score.get("bat") and p.get("player_id"):
                    voided = True  # the side's turn came and went (or never came) without him batting in it
                    resolved.update(player_id=p.get("player_id") or None, player_name=p["player"], stat=stat)
                elif field and row and row.get(field) is not None:
                    value = int(row[field])
                    if not _prop_stands(tip, match, p, stat, value, scorecard, arc):
                        value, voided = None, True
                    resolved.update(player_id=p.get("player_id") or None, player_name=p["player"], stat=stat)
            if turn is None and _summed_innings(tip, str(match.get("match_type") or ""), value, arc, resolved.get("player_id") or ""):
                value = _either_innings(tip, arc, card, p) if card else None  # a two-innings total says nothing; two equal results do
            hits = candidates
        elif not candidates:
            a, b = archive._sides({"match": tip.get("match_key")})
            a, b = (a, b) if a and b else (tip.get("match_a") or "", tip.get("match_b") or "")
            keys = frozenset(archive.team_key(name) for name in (a, b) if name)
            start = parse_ts(tip.get("start_utc"))
            days = _match_days(tip)
            archives = []
            for item in index:
                if item["start"].date().isoformat() not in days:
                    continue
                if start and abs((item["start"] - start).total_seconds()) >= archive.SAME:
                    continue
                if len(keys) == 2 and (not same_pair(keys, item["k"]) or
                                       ((_WOMEN.search(a) or _WOMEN.search(b)) and not _archive_gender(item))):
                    continue
                player_id, result = _archive_player({**tip, "player_name": player}, item)
                if player_id and (len(keys) == 2 or any(line.get("pid") == player_id for line in item["lines"])):
                    archives.append((item, player_id, result))
            if len(archives) == 1:
                arc, player_id, value = archives[0]
                turn = None
                if arc.get("fmt") == "Test" and not int(tip.get("inn") or 0) and (tip.get("stat") or "runs") == "runs":
                    turn = _innings_meant(tip, {"date": arc["start"].date().isoformat()}, arc, {}, "", player_id)
                if turn:
                    value = arc["results"].get((player_id, "runs", turn))
                    resolved["inn"] = turn
                elif turn is None:
                    value = None if _summed_innings(tip, arc.get("fmt") or "", value, arc, player_id) else value
                a, b = archive._sides(arc)
                resolved.update(match_key=arc["match"], match_a=a, match_b=b, player_id=player_id)
    if len(hits) == 1 and scorecard and not voided and _RAIN_VOID.search(tip.get("text") or ""):
        card = scorecard(hits[0][0])
        if card and _reduced(card) and _before_start(tip, hits[0][0], hits[0][2]):
            voided, value = True, None
    if value is None and not voided:
        return None
    if len(hits) == 1:
        match, _, arc = hits[0]
        a, b = match["team_a"], match["team_b"]
        resolved.update(match_key=f"{a} vs {b}", match_a=a, match_b=b)
    if arc:
        resolved["start_utc"] = arc["start"].isoformat()
    status = "void" if voided else ledger.side_outcome(tip["side"], ledger.line_verdict(value, tip["line"]))
    return {**resolved, "status": status, "result_value": value,
            "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back", units=tip.get("units") or 1),
            "settled_at": now_utc().isoformat()}


def settle_parlay(tip: dict, index: list[dict], matches: list[dict], *, scorecard=None) -> dict | None:
    legs = tip.get("legs") or []
    if len(legs) < 2:
        return None
    results = [settle_one({**leg, "posted_at": tip["posted_at"]}, index, matches, scorecard=scorecard) for leg in legs]
    statuses = [result["status"] if result else "open" for result in results]
    odds = tip["odds"]
    if "lost" in statuses:
        status = "lost"
    elif "open" in statuses:
        return None
    elif "won" in statuses:
        status = "won"
        # A quoted price may include a boost. A reduced ticket uses the remaining leg prices; when the slip priced only the whole ticket, what a
        # reduced one pays is not known, so the stake is returned rather than a price made up.
        if any(leg_status != "won" for leg_status in statuses):
            left = [leg.get("odds") for leg, leg_status in zip(legs, statuses, strict=True) if leg_status == "won"]
            if all(left):
                odds = prod(left)
            else:
                status = "void"
    else:
        status = "push" if "push" in statuses else "void"
    return {"status": status, "pnl_u": tip_pnl_u(status, odds, units=tip["units"]),
            "settled_at": now_utc().isoformat()}


def _match_signature(m: dict) -> tuple | None:
    """Exact-date and exact-team fallback for a canonical row whose ball ZIP has not arrived."""
    if not all(m.get(key) for key in ("date", "team_a", "team_b", "match_type", "gender", "result")):
        return None
    if m["result"] not in ("win", "tie", "draw") or (m["result"] == "win" and not m.get("winner")):
        return None
    return (m["date"], frozenset(archive.team_key(m[n]) for n in ("team_a", "team_b")), m["match_type"],
            m["gender"], m["result"], archive.team_key(m.get("winner")), bool(_dls_margin(m)))


def loss_removal_live_proof(tip: dict, opponent: str, posted_at: str, body: dict, now: datetime) -> dict | None:
    """Refresh time is not match-end time: only a fresh, actively priced card after the reply can qualify."""
    posted, as_of = parse_ts(posted_at), parse_ts(body.get("asOf"))
    if not posted or not as_of or not (posted <= as_of <= now + timedelta(seconds=5)):
        return None
    if as_of - posted > timedelta(minutes=2) or now - as_of > timedelta(seconds=30):
        return None
    live = _live_matches(body)
    hits = _matches(tip, live, [], tip.get("team") or "", "", "")
    if len(hits) != 1 or not is_cashout_opponent(tip, opponent, live, unique=True):
        return None
    match = hits[0][0]
    card = match["live"]
    start = parse_ts(card["start"])
    tip_start = parse_ts(tip.get("start_utc"))
    if (card.get("stale") or card.get("inplayPriced") is not True or not start or start > as_of
            or (tip_start and abs(start - tip_start) > timedelta(minutes=15))):
        return None
    return {"a": match["team_a"], "b": match["team_b"], "start": start.isoformat(), "as_of": as_of.isoformat()}


def loss_removal_grade(tip: dict, grade: dict, replies: list[dict], matches: list[dict]) -> dict | None:
    """A loss removal leaves two outcomes: the entry's side losing is a push, and its side winning keeps the
    profit less the hedge that covers the whole loss (opponent laid for a lay, backed for a back)."""
    if (tip.get("market"), tip.get("source"), tip.get("kind")) != ("match_winner", "telegram", "fancy"):
        return None
    if (tip.get("action"), tip.get("side"), tip.get("line")) not in (("lay", "under", 0.5), ("back", "over", 0.5)):
        return None
    if grade.get("status") not in ("won", "lost") or grade.get("result_value") not in (0, 1):
        return None
    parent = re.fullmatch(r"tg:([^:]+):(\d+)", tip.get("id") or "")
    opened, graded = parse_ts(tip.get("posted_at")), parse_ts(tip.get("settled_at") or grade.get("settled_at"))
    if not parent or not (opened and graded):
        return None
    quotes = set()
    for reply in replies:
        child = re.fullmatch(r"tg:([^:]+):(\d+)", reply.get("id") or "")
        when = parse_ts(reply.get("posted_at"))
        if (not child or child[1].casefold() != parent[1].casefold() or int(child[2]) <= int(parent[2])
                or reply.get("parent_id") != tip["id"] or reply.get("tipster_key") != tip.get("tipster_key")
                or reply.get("source") != "telegram" or not when or not opened < when < graded):
            continue
        start = parse_ts(reply.get("start_utc"))
        a, b = reply.get("match_a"), reply.get("match_b")
        if not start or not a or not b:
            continue
        pair = frozenset(archive.team_key(n) for n in (a, b))
        grade_pair = frozenset(archive.team_key(grade.get(n)) for n in ("match_a", "match_b"))
        final = [m for m in matches if m["date"] == start.date().isoformat()
                 and same_pair(pair, frozenset(archive.team_key(m[n]) for n in ("team_a", "team_b")))]
        parsed = loss_removal(reply.get("text") or "")
        if (len(grade_pair) == 2 and same_pair(pair, grade_pair) and parsed and parsed == (reply.get("team"), reply.get("odds"))
                and is_cashout_opponent(tip, parsed[0], matches, unique=True, final=True)
                and is_cashout_opponent(tip, parsed[0], final, unique=True, final=True)):
            quotes.add(parsed)
    if not quotes:
        return None
    # Competing adjustments to one position have no single hedge to price.
    pnl = None
    if len(quotes) == 1:
        if grade["status"] == "lost":
            pnl = 0.0
        else:
            pnl = _loss_removed_win(tip, next(iter(quotes))[1])
    status = "unsettled" if pnl is None else "push" if pnl == 0 else "won"
    return {**grade, "status": status, "pnl_u": pnl}


def _loss_removed_win(tip: dict, quote: float) -> float | None:
    """Units kept when the hedge at `quote` was sized to take the loss to zero; None where that leaves no profit."""
    try:
        odds, lay = float(tip.get("odds")), tip.get("action") == "lay"
        size = float((lay and tip.get("liability_u")) or tip.get("units") or 1)
    except (TypeError, ValueError):
        return None
    if odds < 1.01 or quote < 1.01 or size <= 0:
        return None
    # Lay: the hedge stake is the liability. Back: it is the stake / (quote - 1).
    value = size / (odds - 1) - size * (quote - 1) if lay else size * (odds - 1) - size / (quote - 1)
    return round(value, 4) if value > 0 else None


def _loss_removals(base: str, key: str, open_tips: list[dict]) -> tuple[dict, dict]:
    since = urllib.parse.quote((now_utc() - timedelta(days=7)).isoformat(), safe="")
    rows = _settlement_rows(base, key, f"market=eq.loss_removal_evidence&status=eq.unsettled&posted_at=gte.{since}")
    replies = defaultdict(list)
    for row in rows:
        if row.get("parent_id"):
            replies[row["parent_id"]].append(row)
    missing = sorted(set(replies) - {t["id"] for t in open_tips})
    graded = {}
    for i in range(0, len(missing), 40):
        ids = ",".join(urllib.parse.quote(t, safe="") for t in missing[i:i + 40] if re.fullmatch(r"tg:[\w-]+:\d+", t))
        if ids:
            graded.update({t["id"]: t for t in _settlement_rows(base, key,
                           f"id=in.({ids})&market=eq.match_winner&status=in.(won,lost)&result_value=not.is.null")})
    return replies, graded


def settlement_patches(open_tips: list[dict], archive_root: Path, data_root: Path, base_zip: Path | None = None, *, cashouts=frozenset(), loss_replies=None, already_graded=frozenset()):
    auctions = [t for t in open_tips if tips_auction.is_auction_tip(t)]
    if auctions:
        evidence = tips_auction.official_auction_rows(data_root / "fixtures" / "verified_ipl_auction_results.json")
        for tip in auctions:
            if result := tips_auction.auction_result(tip, evidence):
                status, value = result
                yield tip["id"], {"status": status, "result_value": value,
                                  "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back",
                                                     units=tip.get("units") or 1),
                                  "settled_at": now_utc().isoformat()}
        open_tips = [t for t in open_tips if not tips_auction.is_auction_tip(t)]
    if not open_tips:
        return
    index = ledger._archive_index(archive_root)
    store = Store(data_root)
    selections = [{**leg, "posted_at": tip["posted_at"]} for tip in open_tips
                  for leg in (tip.get("legs") if tip.get("kind") == "parlay" else [tip]) or []]
    days = set().union(*(_match_days(tip) | _match_days(tip, ahead=True) | _test_days(tip) for tip in selections))
    days |= {(posted + timedelta(days=n)).date().isoformat() for tip in selections if (posted := parse_ts(tip.get("posted_at"))) for n in (2, 3)}
    months = {d[:7] for d in days}
    matches = [m for m in pending_provisional(store) if m["date"] in days]
    players = defaultdict(list)
    deliveries = defaultdict(list)
    for month in sorted(months):
        matches.extend(m for m in store.read("matches", month) if m["date"] in days)
        for p in store.read("players", month):
            if p["date"] in days:
                players[p["match_id"]].append(p)
        for ball in store.read("balls", month):
            if ball["date"] in days:
                deliveries[ball["match_id"]].append(ball)
    for m in matches:
        m.setdefault("players", players[m["match_id"]])
    # A scraped card's margin drops "(DLS Method)"; the schedule's result line keeps it. Without the mark a rain-hit chase looks like a
    # half-read card (the "winner" has fewer runs) and its team and match lines never grade.
    schedule = _schedule(data_root)
    weather = {row.get("match_id") for row in schedule if _dls_margin({"result_margin": row.get("result")})}
    for m in matches:
        if m["match_id"].removeprefix("crex-") in weather:
            m["method"] = "DLS"
    base = zipfile.ZipFile(base_zip) if base_zip else None
    scores = {}
    provisional_by_signature = defaultdict(list)
    canonical_by_signature = defaultdict(list)
    for report in _provisional_docs(store):
        if report.get("date") in days and report.get("innings") and (signature := _match_signature(report)):
            provisional_by_signature[signature].append(report)
    for m in matches:
        if m.get("source") == "cricsheet" and (signature := _match_signature(m)):
            canonical_by_signature[signature].append(m["match_id"])
    day_totals = verified_test_days(store.days_by_match(), data_root / "fixtures" / "verified_test_days.csv")

    def scorecard(m):
        mid = m["match_id"]
        if mid not in scores:
            scores[mid] = _scorecard(m, deliveries[mid], base)
            if scores[mid] and (timed := deliveries[mid] or [b for r in provisional_by_signature.get(_match_signature(m), []) for b in deliveries[r["match_id"]]]
                                if m.get("match_type") == "Test" else []):
                scores[mid]["inn_at"] = _innings_times(timed)
            if not scores[mid] and m.get("source") == "cricsheet" and (signature := _match_signature(m)):
                alternatives = provisional_by_signature[signature]
                if len(alternatives) == len(canonical_by_signature[signature]) == 1:
                    report = alternatives[0]
                    # Official player scores remain canonical. A provisional
                    # tape is usable only when _scorecard corroborates it.
                    scores[mid] = _scorecard({**m, "match_id": report["match_id"], "innings": report["innings"]},
                                             deliveries[report["match_id"]], None)
        return scores[mid]

    fixtures = [*schedule, *matches]
    try:
        for tip in open_tips:
            eligible = _gradable(tip, matches, fixtures)
            patch = (settle_day(tip, day_totals, eligible) if _DAY_MARKET.fullmatch(str(tip.get("market") or ""))
                     else settle_parlay(tip, index, eligible, scorecard=scorecard) if tip.get("kind") == "parlay"
                     else settle_one(tip, index, eligible, scorecard=scorecard, cashout=tip["id"] in cashouts))
            replies = (loss_replies or {}).get(tip["id"])
            changed = loss_removal_grade(tip, patch, replies, eligible) if patch and replies else None
            if tip["id"] in already_graded:
                if changed and tip["status"] == patch["status"] and tip["result_value"] == patch["result_value"]:
                    yield tip["id"], {**changed, "settled_at": tip["settled_at"]}
            elif patch:
                yield tip["id"], changed or patch
    finally:
        if base:
            base.close()


_LIVE_STAT = {"runs": "runs", "fours": "fours", "sixes": "sixes", "wickets": "wickets", "runs_conceded": "conceded"}


def _live_matches(body: dict) -> list[dict]:
    """The site's live body as the match rows the matchers read. Only a limited-overs match being played: a Test has two innings per side and a
    count that can start again, so it waits for its end like before."""
    out = []
    for m in (body or {}).get("matches") or []:
        names = [t.get("name") for t in m.get("teams") or []]
        start = parse_ts(m.get("start"))
        if m.get("status") != "live" or len(names) != 2 or not start or m.get("fmt") == "Test":
            continue
        out.append({"match_id": f"live-{m.get('id') or start.isoformat()}", "date": start.date().isoformat(), "team_a": names[0], "team_b": names[1],
                    "gender": "female" if any(_WOMEN.search(n or "") for n in names) else "male", "match_type": m.get("fmt"), "result": "live",
                    "players": [{"player": p.get("name") or "", "player_id": "", **{k: p.get(f) for k, f in _LIVE_STAT.items()}} for p in m.get("players") or []],
                    "live": m})
    return out


def settle_live(tip: dict, live: list[dict], index: list[dict]) -> dict[str, Any] | None:
    """Grade a tip while its match is still on, when the count has already passed the line: counts only go up, so an over is won and an under is lost for good.
    A miss is never read mid-match. Session lines (first N overs) and a player's runs / fours / sixes / wickets / runs conceded settle this way; a team's innings
    total waits for the match to qualify (a shortened match voids it). Whole-number lines need the count to go above the line, never level with it."""
    if tip.get("kind") not in ("prop", "fancy") or tip.get("side") not in ("over", "under") or tip.get("line") is None:
        return None
    if not is_structured_tip(tip):
        return None
    pid, player = tip.get("player_id"), tip.get("player_name") or ""
    team, stat, inn, overs, bat_first = _pick(tip) if tip["kind"] == "fancy" or not pid else ("", "", 0, 0, False)
    resolved: dict[str, Any] = {}
    if tip["kind"] == "fancy":
        if not (team and overs and stat == "runs" and not inn and not bat_first):
            return None
        hits = _matches(tip, live, index, team, "", "")
        if len(hits) != 1:
            return None
        match, side, _ = hits[0]
        rows = [i for i in match["live"].get("innings") or [] if archive.team_key(i.get("team")) == archive.team_key(side)]
        row = rows[0] if len(rows) == 1 else None
        if not row or row.get("runs") is None or row.get("overs") is None or row["overs"] > overs:
            return None  # past the session the live total is no longer the session score
        value = row["runs"]
        resolved = {"kind": "fancy", "team": side, "inn": 0, "player_id": None, "player_name": "", "stat": "", "market": f"overs_{overs}"}
    else:
        if int(tip.get("inn") or 0):
            return None
        hits = _matches(tip, live, index, "", player, pid or "")
        if len(hits) != 1:
            return None
        match = hits[0][0]
        p = _player(match, player, "")
        prop_stat = tip.get("stat") or "runs"
        if not p or prop_stat not in _LIVE_STAT or p.get(prop_stat) is None:
            return None
        value = p[prop_stat]
        resolved = {"player_id": None, "player_name": p["player"], "stat": prop_stat}
    if not value > tip["line"]:
        return None
    a, b = match["team_a"], match["team_b"]
    resolved.update(match_key=f"{a} vs {b}", match_a=a, match_b=b)
    status = ledger.side_outcome(tip["side"], ledger.line_verdict(value, tip["line"]))
    return {**resolved, "status": status, "result_value": value,
            "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back", units=tip.get("units") or 1),
            "settled_at": now_utc().isoformat()}


def settle_completed_test_innings(tip: dict, body: dict) -> dict[str, Any] | None:
    """Settle an all-out team Test innings from the normal live scorecard, not the match result."""
    if (tip.get("kind") != "fancy" or tip.get("market") != "team_total_runs"
            or tip.get("side") not in ("over", "under") or tip.get("line") is None
            or not tip.get("team") or not is_structured_tip(tip)):
        return None
    a, b = (tip.get("match_a"), tip.get("match_b"))
    if not (a and b):
        a, b = archive._sides({"match": tip.get("match_key")})
    if not (a and b):  # a team name by itself isn't a fixture
        return None
    tip = {**tip, "match_a": a, "match_b": b}
    live = []
    for m in (body or {}).get("matches", []):
        names = [t.get("name") for t in m.get("teams") or []]
        start = parse_ts(m.get("start"))
        if m.get("fmt") != "Test" or m.get("status") not in ("live", "final") or not start or len(names) != 2 or not all(names):
            continue
        live.append({"match_id": f"live-{m.get('id') or start.isoformat()}", "date": start.date().isoformat(),
                     "team_a": names[0], "team_b": names[1], "match_type": "Test", "live": m,
                     "gender": "female" if any(_WOMEN.search(n) for n in names) else "male"})
    hits = _matches(tip, live, [], tip["team"], "", "")
    if len(hits) != 1:
        return None
    match, side, _ = hits[0]
    innings = match["live"].get("innings") or []
    if not all(isinstance(i.get("n"), int) and 1 <= i["n"] <= 4 for i in innings) or len({i["n"] for i in innings}) != len(innings):
        return None
    own = sorted((i for i in innings if archive.team_key(i.get("team")) == archive.team_key(side)), key=lambda i: i["n"])
    ordinal = int(tip.get("inn") or 0)
    if ordinal == 0:
        # Without explicit scope, don't infer an innings once the Test has moved beyond the two first innings.
        if len(own) != 1 or any(i["n"] > 2 for i in innings):
            return None
        ordinal = 1
    if ordinal not in (1, 2) or len(own) < ordinal:
        return None
    target = own[ordinal - 1]
    value = target.get("runs")
    if target.get("wkts") != 10 or not isinstance(value, int) or value < 0:
        return None  # an innings still underway or an unverified declaration
    status = ledger.side_outcome(tip["side"], ledger.line_verdict(value, tip["line"]))
    a, b = match["team_a"], match["team_b"]
    return {"match_key": f"{a} vs {b}", "match_a": a, "match_b": b, "status": status, "result_value": value,
            "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back", units=tip.get("units") or 1),
            "settled_at": now_utc().isoformat()}


def _balls(overs) -> int | None:
    """Overs as the source writes them (87.3 is 87 overs and 3 balls) in balls."""
    try:
        whole, _, part = f"{float(overs):.1f}".partition(".")
        return int(whole) * 6 + int(part)
    except (TypeError, ValueError):
        return None


def settle_live_day(tip: dict, body: dict) -> dict[str, Any] | None:
    """The first-day total of a Test, graded at stumps of day 1 from the live scorecard, hours before the ball-by-ball history lands in data/days/. Only the
    window between the day-1 stumps and the next ball is read (the innings runs are then exactly the day's runs); later days wait for the history."""
    day = _DAY_MARKET.fullmatch(str(tip.get("market") or ""))
    posted = parse_ts(tip.get("posted_at"))
    names = (tip.get("match_a"), tip.get("match_b"))
    if not day or day[1] != "1" or not posted or not all(names) or tip.get("line") is None or tip.get("side") not in ("over", "under"):
        return None
    keys = frozenset(archive.team_key(_named_side(n)) for n in names)
    hits = []
    for m in (body or {}).get("matches") or []:
        start, teams = parse_ts(m.get("start")), [t.get("name") for t in m.get("teams") or []]
        if m.get("fmt") != "Test" or m.get("status") != "live" or len(teams) != 2 or not start or abs((start - posted).days) > 5:
            continue
        if same_pair(keys, frozenset(archive.team_key(t) for t in teams)):
            hits.append(m)
    if len(hits) != 1:
        return None
    m = hits[0]
    at_day = re.search(r"\bday\s*(\d+)\b", str(m.get("summary") or ""), re.I)
    if str(m.get("session") or "") != "Stumps" or not at_day or at_day[1] != "1":
        return None
    innings = [i for i in m.get("innings") or [] if i.get("runs") is not None]
    balls = [_balls(i.get("overs")) for i in innings]
    if not innings or None in balls:
        return None
    value, a, b = sum(int(i["runs"]) for i in innings), m["teams"][0]["name"], m["teams"][1]["name"]
    voided = value <= tip["line"] and sum(balls) < DAY_BALLS
    status = "void" if voided else ledger.side_outcome(tip["side"], ledger.line_verdict(value, tip["line"]))
    return {"match_key": f"{a} vs {b}", "match_a": a, "match_b": b, "status": status, "result_value": value,
            "pnl_u": tip_pnl_u(status, tip.get("odds"), action=tip.get("action") or "back", units=tip.get("units") or 1),
            "settled_at": now_utc().isoformat()}


def live_patches(open_tips: list[dict], body: dict, archive_root: Path, fixtures: list[dict] = ()):
    remaining = []
    for tip in open_tips:
        if tips_auction.is_auction_tip(tip):
            continue
        if _DAY_MARKET.fullmatch(str(tip.get("market") or "")):
            if patch := settle_live_day(tip, body):
                yield tip["id"], patch
        elif patch := settle_completed_test_innings(tip, body):
            yield tip["id"], patch
        else:
            remaining.append(tip)
    live = _live_matches(body)
    open_tips = remaining
    if not live or not open_tips:
        return
    index = ledger._archive_index(archive_root)
    for tip in open_tips:
        if patch := settle_live(tip, _gradable(tip, live, [*fixtures, *live]), index):
            yield tip["id"], patch


def _live_body() -> dict | None:
    site = (os.environ.get("SITE_URL") or "").rstrip("/")
    if not site:
        return None
    try:
        return archive._read_body(f"{site}/api/live")
    except (OSError, ValueError) as e:  # the live route being down must not fail the run: the next one tries again
        print(f"::warning::live route not read ({type(e).__name__}); no mid-match settlement")
        return None


def list_recent(base: str, key: str, days: int = 10) -> list[dict[str, Any]]:
    since = (now_utc() - timedelta(days=days)).isoformat()
    url = f"{base}/rest/v1/tips?select=id,tipster_key,posted_at,start_utc,match_key,match_a,match_b,kind,side,line,team,market,inn,player_id,player_name,stat,action,text,status&kind=in.(prop,fancy)&posted_at=gte.{urllib.parse.quote(since, safe='')}&limit=2000"
    code, body = _req("GET", url, key)
    return json.loads(body) if code < 400 else []


def duplicate_slips(open_tips: list[dict], recent: list[dict]) -> list[str]:
    """Discard receipts only when both entries prove the same fixture and selection."""
    same = ("tipster_key", "kind", "side", "line", "team", "market", "inn", "player_id", "player_name", "stat", "action")

    def fixture(row):
        start = parse_ts(row.get("start_utc"))
        a, b = (row.get("match_a"), row.get("match_b"))
        if not (a and b):
            a, b = archive._sides({"match": row.get("match_key")})
        pair = frozenset(archive.team_key(side) for side in (a, b) if side)
        female = bool(_WOMEN.search(a or "") or _WOMEN.search(b or ""))
        return (start, pair, female) if start and len(pair) == 2 else None
    out = []
    for tip in open_tips:
        if not is_slip(tip.get("text") or "") or is_personal_slip(tip.get("text") or ""):
            continue
        posted = parse_ts(tip.get("posted_at"))
        event = fixture(tip)
        if not event:
            continue
        for other in recent:
            if other["id"] == tip["id"] or is_slip(other.get("text") or "") or not posted:
                continue
            when = parse_ts(other.get("posted_at"))
            if when and 0 < (posted - when).total_seconds() <= 3 * 86400 and fixture(other) == event and all(
                (other.get(k) or "") == (tip.get(k) or "") for k in same
            ):
                out.append(tip["id"])
                break
    return out


_REREAD = ("kind", "side", "line", "team", "market", "inn")


def boundary_free_repair(tip: dict, *, reopen_scored: bool = False) -> dict[str, Any] | None:
    """Repair exactly the confirmed TradeCric market mix-up, preserving the entry and exposure."""
    if not tipster_settings.setting(tip.get("tipster_key"), "boundary_rewrite") or (tip.get("kind"), tip.get("market")) != ("fancy", "match_total_overs") or tip.get("parent_id"):
        return None
    status = tip.get("status")
    if status != "open" and not (reopen_scored and status in ("won", "lost") and tip.get("result_value") is not None):
        return None
    original = tip.get("text") or ""
    canonical = tip_market_text(original, tip["tipster_key"])
    if canonical == original:
        return None  # preserve entries without exact evidence in the original post
    pick = parse_tip_text(canonical)
    if not pick or pick.get("intent") != "tip" or pick.get("market") != "match_total_boundary_free_overs":
        return None
    if pick["side"] != tip.get("side") or pick["line"] != tip.get("line"):
        return None
    sides = {k: pick[k] for k in ("match_a", "match_b") if pick.get(k) and not tip.get(k)}
    patch = {"market": pick["market"], **sides}
    if status != "open":
        patch.update(status="open", result_value=None, pnl_u=None, settled_at=None)
    return patch


def reread(tip: dict) -> dict[str, Any] | None:
    """Refresh an announced open tip when the current reader recognizes its saved text."""
    if tips_auction.is_auction_tip(tip):
        return None
    if tip.get("source") == "sheet":
        return None  # the sheet's pick is already structured; re-reading its synthetic text invents a different market
    if "#" in str(tip.get("id") or ""):
        return None  # a second play of a multi-bet post: its saved text is just that play, not the whole post
    if tip.get("status") != "open" or tip.get("parent_id") or tip.get("kind") not in ("prop", "fancy"):
        return None
    if patch := boundary_free_repair(tip):
        return patch
    text = tip.get("text") or ""
    parsed_text = tip_market_text(text, str(tip.get("tipster_key") or ""))
    bundle = announced_bundle(parsed_text)
    suffix = re.search(r"#(\d+)$", tip.get("id") or "")
    index = int(suffix[1]) - 1 if suffix else 0
    pick = bundle[index] if 0 <= index < len(bundle) else parse_tip_text(parsed_text) if not bundle and not is_personal_slip(text) else None
    if not pick or pick.get("intent") != "tip" or pick.get("kind") not in ("prop", "fancy") or pick.get("line") is None:
        return None
    fresh = {"kind": pick["kind"], "side": pick["side"], "line": float(pick["line"]), "team": pick.get("team") or "", "market": pick.get("market") or "",
             "inn": int(pick.get("inn") or 0)}
    sides = {key: pick[key] for key in ("match_a", "match_b") if pick.get(key) and not tip.get(key)}
    unchanged = all((tip.get(k) if k == "line" else tip.get(k) or ("" if k != "inn" else 0)) == v for k, v in fresh.items())
    if unchanged and not sides and (not bundle or tip.get("units") == pick["units"]):
        if pick["kind"] == "prop" and pick.get("stat") == "points" and tip.get("stat") != "points":
            return {"stat": "points", "player_name": tip.get("player_name") or pick.get("player_name") or ""}
        return None
    return {**fresh, "player_name": pick.get("player_name") or "", "stat": pick.get("stat") or "", "units": tip.get("units") or pick.get("units") or 1,
            "odds": tip.get("odds") or pick.get("odds"), **sides}


def run(*, archive_root: Path = DEFAULT_ARCHIVE, data_root: Path = ROOT / "data",
        base_zip: Path | None = None, dry_run: bool = False, seen: dict[str, str] | None = None) -> dict[str, Any]:
    sb = _sb()
    if not sb:
        return {"ok": False, "error": "SUPABASE_URL / SUPABASE_SERVICE_KEY missing"}
    base, key = sb
    open_tips = list_open(base, key)
    reread_n = 0
    for tip in open_tips:
        if fields := reread(tip):
            reread_n += 1
            if not dry_run:
                patch_tip(base, key, tip["id"], fields)
            tip.update(fields)
    counts: dict[str, int] = {}
    graded_ids: list[tuple[str, dict]] = []
    closed = _settlement_rows(base, key, "market=eq.match_winner&status=in.(won,lost,push)&result_value=is.null")
    cashouts = {t["id"] for t in closed}
    loss_replies, loss_races = _loss_removals(base, key, open_tips)
    dupes = set(duplicate_slips(open_tips, list_recent(base, key)))
    if not dry_run:
        for tip_id in dupes:
            patch_tip(base, key, tip_id, {"status": "unparseable"})
    pending = [tip for tip in open_tips if tip["id"] not in dupes] + closed + list(loss_races.values())
    for tip_id, patch in settlement_patches(pending, archive_root, data_root, base_zip, cashouts=cashouts,
                                            loss_replies=loss_replies, already_graded=loss_races):
        graded_ids.append((tip_id, patch))
        if not dry_run:
            patch_tip(base, key, tip_id, patch, cashout=tip_id in cashouts, prior=loss_races.get(tip_id))
        status = patch["status"]
        counts[status] = counts.get(status, 0) + 1
    graded = {tip_id for tip_id, _ in graded_ids}
    learned = 0
    if not dry_run and graded_ids:  # each bet graded here shows which team a tipster's short name meant
        by_id = {t["id"]: t for t in pending}
        glossary = tips_glossary.load()
        learned = tips_glossary.learn(glossary, [(by_id[i], p) for i, p in graded_ids if i in by_id])
        if learned:
            tips_glossary.save(glossary)
    graded |= dupes
    junk = [t["id"] for t in open_tips if t["id"] not in graded and t.get("kind") in ("prop", "fancy")
            and not tips_auction.is_auction_tip(t)
            and not is_structured_tip(t)]  # a menu screenshot or a recap saved as a pick by an older reader: never gradable
    if junk and not dry_run:
        for tip_id in junk:
            patch_tip(base, key, tip_id, {"status": "unparseable"})
    graded |= set(junk)
    live_n = 0
    if body := _live_body():
        for tip_id, patch in live_patches([t for t in open_tips if t["id"] not in graded], body, archive_root, _schedule(data_root)):
            graded.add(tip_id)
            live_n += 1
            if not dry_run:
                patch_tip(base, key, tip_id, patch)
            counts[patch["status"]] = counts.get(patch["status"], 0) + 1
    cutoff = now_utc() - timedelta(hours=48)
    stale = sum(1 for tip in open_tips if tip["id"] not in graded and (parse_ts(tip.get("posted_at")) or now_utc()) < cutoff)
    late, ended = open_after_end([t for t in open_tips if t["id"] not in graded], _schedule(data_root), now_utc(), seen or {})
    return {"ok": True, "dry_run": dry_run, "open": len(open_tips), "graded": sum(counts.values()), "outcomes": counts,
            "reread": reread_n, "mid_match": live_n, "names_learned": learned, "unparseable": len(junk) + len(dupes), "open_over_48h": stale,
            "open_after_end": len(late), "open_after_end_tips": late, "_ended": ended}


TIP_LATE = timedelta(hours=6)  # a tip still open this long after its fixture ended is stuck: the alerts workflow opens an issue (docs/OPERATIONS.md "Alerts")
ENDED_KEEP = timedelta(days=8)  # how long the first sighting of a fixture's result is carried in the alerts file


def _schedule(data_root: Path) -> list[dict]:
    path = data_root / "fixtures" / "upcoming.csv"
    rows = []
    if path.is_file():
        with path.open(encoding="utf-8", newline="") as fh:
            rows = list(csv.DictReader(fh))
    # The rolling upcoming file drops a fixture once its day is over. The result store keeps it; include those
    # completed matches too so the "still open after the match" alert does not go blind to older open tips.
    seen = {row.get("match_id") for row in rows if row.get("match_id")}
    store = Store(data_root)
    cutoff = (now_utc().date() - timedelta(days=45)).isoformat()
    for file in sorted((data_root / "matches").glob("*.csv.gz")):
        if file.name[:7] < cutoff[:7]:
            continue
        for match in store.read("matches", file.name[:7]):
            mid = match.get("match_id")
            if not mid or mid in seen or (match.get("date") or "") < cutoff:
                continue
            seen.add(mid)
            rows.append({"start_utc": f"{match.get('date', '')}T12:00Z", "match_id": mid,
                         "format": match.get("match_type") or "", "gender": match.get("gender") or "",
                         "team_a": match.get("team_a") or "", "team_b": match.get("team_b") or "",
                         "status": "Completed" if match.get("result") else "", "result": match.get("result") or ""})
    return rows


def _fixture_key(row: dict) -> str:
    return row.get("match_id") or f"{row.get('team_a')}|{row.get('team_b')}|{row.get('start_utc')}"


def fixture_end(row: dict, now: datetime, seen: dict[str, str]) -> datetime | None:
    """When a schedule row's match ended, or None while it may still be on. A row with a result ended when a settle run first saw the result (``seen``, carried
    between runs in the alerts file; this run when it is new), never later than its start plus the longest its format can last (``max_len_s``). A row with no
    result is taken as over once that longest length has passed, whatever the source still says. A format we do not know is never judged without a result."""
    start = parse_ts(row.get("start_utc"))
    if not start:
        return None
    most = max_len_s(row.get("format"))
    cap = start + timedelta(seconds=most) if most else None
    if row.get("status") == "Completed" or (row.get("result") or "").strip():
        first = parse_ts(seen.get(_fixture_key(row))) or now
        return min(first, cap) if cap else first
    return cap if cap and now >= cap else None


def tip_fixture(tip: dict, schedule: list[dict]) -> dict | None:
    """The one schedule row a tip names: both of its sides (``match_a`` / ``match_b``, else ``match_key``) and a start that fits the tip's own start, or its post time
    when it has none. None when no row or more than one fits: the alert counts only tips it can pin to a match."""
    a, b = tip.get("match_a"), tip.get("match_b")
    if not (a and b):
        a, b = archive._sides({"match": tip.get("match_key")})
    if not (a and b):
        return None
    start, posted = parse_ts(tip.get("start_utc")), parse_ts(tip.get("posted_at"))
    hits = []
    for row in schedule:
        st = parse_ts(row.get("start_utc"))
        if not st:
            continue
        sides, female = (row.get("team_a") or "", row.get("team_b") or ""), row.get("gender") == "female"
        x, y = _team_match(a, sides, female), _team_match(b, sides, female)
        if not x or not y or x == y:
            continue
        span = timedelta(seconds=max(max_len_s(row.get("format")) or 0, 12 * 3600))
        if (start and -timedelta(hours=12) <= start - st <= span) or (not start and posted and st - timedelta(hours=36) <= posted <= st + span):
            hits.append(row)
    return hits[0] if len(hits) == 1 else None


def open_after_end(tips: list[dict], schedule: list[dict], now: datetime, seen: dict[str, str]) -> tuple[list[dict], dict[str, str]]:
    """Open tips whose fixture ended more than ``TIP_LATE`` ago (by the fixture's end, never the post time), and the result sightings to carry to the next run."""
    ended = {k: v for k, v in seen.items() if (t := parse_ts(v)) and now - t <= ENDED_KEEP}
    for row in schedule:
        st = parse_ts(row.get("start_utc"))
        if st and now - st <= ENDED_KEEP and (row.get("status") == "Completed" or (row.get("result") or "").strip()):
            ended.setdefault(_fixture_key(row), now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    late = []
    for tip in tips:
        row = tip_fixture(tip, schedule)
        end = fixture_end(row, now, ended) if row else None
        if end and now - end > TIP_LATE:
            late.append({"match": f"{row.get('team_a')} v {row.get('team_b')}", "match_id": row.get("match_id") or "", "start_utc": row.get("start_utc"), "format": row.get("format") or "",
                         "ended_utc": end.strftime("%Y-%m-%dT%H:%M:%SZ"), "hours_after_end": round((now - end).total_seconds() / 3600, 1),
                         "kind": tip.get("kind") or "", "market": tip.get("market") or ""})
    late.sort(key=lambda x: (-x["hours_after_end"], x["match"], x["market"]))
    return late, ended


def explain_matches(match_ids: list[str], data_root: Path, base_zip: Path | None) -> list[dict[str, Any]]:
    """What settlement sees for a match: format, innings, rain flags and the exchange qualification verdict."""
    store = Store(data_root)
    wanted = set(match_ids)
    found = [m for month in sorted({d.name[:7] for d in (data_root / "matches").glob("*.csv.gz")}) for m in store.read("matches", month) if m["match_id"] in wanted]
    base = zipfile.ZipFile(base_zip) if base_zip else None
    out = []
    for m in found:
        card = _scorecard(m, [], base)
        out.append({"match_id": m["match_id"], "date": m["date"], "teams": [m["team_a"], m["team_b"]], "result": m.get("result"), "margin": m.get("result_margin"),
                    "has_card": bool(card), **({"fmt": card["fmt"], "overs": card["overs"], "res": card.get("res"), "dls": card.get("dls"), "incomplete": card.get("incomplete"),
                                                "qualifies": qualifies(card), "innings": [{k: i.get(k) for k in ("team", "runs", "balls", "wkts")} for i in card["innings"]]} if card else {})})
    return out


def archive_stale(base_zip: Path, data_root: Path, today: date | None = None, days: int = 7) -> bool:
    """True when the Base ZIP lacks a recent match the repository already has: without its file there is no scorecard, so team and match lines wait. A ZIP written
    after the match files is left alone, so a match the source has not published yet is asked for once per data update, not on every round."""
    today = today or now_utc().date()
    since = (today - timedelta(days=days)).isoformat()
    months = sorted({since[:7], today.isoformat()[:7]})
    files = [f for month in months for f in (data_root / "matches").glob(f"{month}*")]
    if not files or (base_zip.exists() and base_zip.stat().st_mtime >= max(f.stat().st_mtime for f in files)):
        return False
    store = Store(data_root)
    with zipfile.ZipFile(base_zip) as base:
        held = set(base.NameToInfo)
    return any(m["date"] >= since and m.get("source") == "cricsheet" and f"{m['match_id']}.json" not in held for month in months for m in store.read("matches", month))


def _read_json(path: Path) -> dict:
    try:
        body = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return body if isinstance(body, dict) else {}


def write_alerts(path: Path, late: list[dict], ended: dict[str, str]) -> None:
    """``value_bets/out/tips_alerts.json``: committed by the tips loop and read by the alerts workflow (``cricket_site.alerts``). Match names, formats and market keys
    only, never a tip's text or its source."""
    body = {"generated_at_utc": now_utc().strftime("%Y-%m-%dT%H:%M:%SZ"), "tip_late_hours": TIP_LATE.total_seconds() / 3600,
            "open_after_end": late, "ended": dict(sorted(ended.items()))}
    path.write_text(json.dumps(body, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Settle open tipster tips from completed cricket data")
    ap.add_argument("--archive", type=Path, default=DEFAULT_ARCHIVE)
    ap.add_argument("--data", type=Path, default=ROOT / "data")
    ap.add_argument("--zip", type=Path, help="Base ball-by-ball ZIP for canonical innings and sessions")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--explain", nargs="+", default=[], metavar="MATCH_ID", help="Print the scorecard summary settlement reads for these match ids (public match data only)")
    ap.add_argument("--archive-stale", action="store_true", help="Exit 0 when the --zip lacks a recent match the repository has, else 1")
    ap.add_argument("--alerts-out", type=Path, help="Write the open-after-the-end tips (and the result sightings carried between runs) here for the alerts workflow")
    args = ap.parse_args(argv)
    if args.archive_stale:
        return 0 if args.zip and args.zip.exists() and archive_stale(args.zip, args.data) else 1
    if args.explain:
        print(json.dumps(explain_matches(args.explain, args.data, args.zip), indent=2))
        return 0
    prev = _read_json(args.alerts_out) if args.alerts_out else {}
    out = run(archive_root=args.archive, data_root=args.data, base_zip=args.zip, dry_run=args.dry_run, seen=prev.get("ended") or {})
    ended = out.pop("_ended", {})
    if args.alerts_out and out.get("ok"):
        write_alerts(args.alerts_out, out["open_after_end_tips"], ended)
    if out.get("open_after_end"):
        print(f"::warning title=Tips open after their fixture ended::{out['open_after_end']} tips are still open "
              f"more than {TIP_LATE.total_seconds() / 3600:g}h after the fixture finished", file=sys.stderr)
    print(json.dumps(out, indent=2))
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
