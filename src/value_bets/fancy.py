"""Match-level "fancy" over/under lines from the Feed P (Book A mirror) feed, for the site's Match Fancy tab.

A fancy line is the whole match's (or one side's across the match) unless it carries ``inn``: 1 or 2, one side's first or second innings, which only a Test has (Feed K and
Feed E give those). ``inn`` is part of the line's key. The Match Fancy tab scores an innings team total on that side's own 1st/2nd innings as its own row, never mixed into the match total.

These markets are about the whole match or one side (total runs, sixes, fours, boundaries, first-innings score, highest over, top score, run-outs,
a team's sixes / fours / boundaries) rather than a player, so they bypass the player-prop pipeline: they are read straight from the raw feed,
paired into a line with its over and under decimal prices, and published as ``fancy`` in ``book_lines.json``. Keys match the site's engine
markets (``site/packages/engine/markets.js``). Back prices only; nothing here prices or recommends a bet.

A Test side session / innings-runs market with no ``inn`` is the side's **1st innings** when scraped pre-match (books do not quote a complete-match
team total the way they do for ``match_runs``; a "BAN · Runs · CMM" row is wrong). In-play lines that appear only after the start take their
innings from the live card (``liveMerge`` / the feed's own Inn N tag) — typically 2nd when that side comes in and the session was not offered
pre-match. ``scope_test_session_fancy`` tags the pre-match case.
"""
from __future__ import annotations

import re

from .util import iso, parse_ts

SOURCE = "moviodds_bet365"

# Side session / full-innings run markets on a Test: unscoped pre-match ⇒ 1st innings (never "complete match").
TEST_SESSION_KEYS = frozenset({
    "team_total_runs",
    "overs_1", "overs_5", "overs_6", "overs_10", "overs_15", "overs_20",
})


def needs_test_session_scope(row: dict) -> bool:
    """True when a Test fancy row is a side session / innings-runs market with no innings yet."""
    return (
        row.get("fmt") in ("Test", "FC")
        and not row.get("inn")
        and (row.get("key") in TEST_SESSION_KEYS or re.fullmatch(r"overs_[1-9][0-9]{0,2}", row.get("key") or ""))
        and bool(row.get("team") or (row.get("key") or "").startswith("overs_"))
    )


def scope_test_session_fancy(fancy: list[dict] | None) -> tuple[list[dict], int]:
    """Tag unscoped Test side session / team-runs fancy as 1st innings. Returns (rows, how many tagged)."""
    out, n = [], 0
    for x in fancy or []:
        if needs_test_session_scope(x):
            out.append({**x, "inn": 1})
            n += 1
        else:
            out.append(x)
    return out, n


# Toss winner: a two-way market on the sides, not an over/under. One fancy row per side (scope "team", ``team`` the side, ``line`` 0, ``over`` the side's decimal price, no ``under``),
# so the archive, the stale-line hold, the name map and the guard handle it like any other fancy line. The site reads both rows of a source as one market (engine ``toss.js``);
# a match no book lists shows both sides at the default there, never here. A coin flip carries no history edge, so nothing scores it.
TOSS_KEY = "toss_winner"
TOSS_NAME = re.compile(r"^\s*(?:who\s+(?:will\s+)?wins?\s+(?:the\s+)?(?:coin\s+)?toss|to\s+win\s+(?:the\s+)?(?:coin\s+)?toss|toss\s+winner)\b", re.I)
TOSS_COMBO = re.compile(r"&|\band\b|match|tosscast|decision|elect|bat|field", re.I)


def is_toss_name(name: str | None) -> bool:
    """A plain "who wins the toss" market name; "toss and match", "Tosscast", the toss decision and any combo are not."""
    n = (name or "").strip()
    return bool(TOSS_NAME.match(n)) and not TOSS_COMBO.search(re.sub(r"\(.*?\)", "", n))


# Day-scoped run markets on a multi-day match ("1st Day Runs", "Day 2 Total Runs", "Total 3rd Day Runs"): the whole
# day's play, both innings. The day is part of the key (``day_2_runs``) rather than a new field, so the archive, the
# line key and the engine read it like any other market; the day's runs come from the days table (data/days/, written
# by the ball scrape), and a match the table has no day for is scored on nothing, never guessed. A day's session
# ("Day 3 - 1st Session") is the same idea one level down: that session's runs, ``day_3_s1_runs``.
DAY_KEY = re.compile(r"^day_([1-5])_(?:s([1-3])_)?runs$")
_DAY_WORD = {"first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5}
_DAY_TOKEN = (r"(?:day\s*(?P<dnum>[1-5])|(?P<dord>[1-5])(?:st|nd|rd|th)\s+day|"
              r"(?P<dword>first|second|third|fourth|fifth)\s+day)")
_SESS_TOKEN = (r"(?:session\s*(?P<snum>[1-3])|(?P<sord>[1-3])(?:st|nd|rd|th)\s+session|"
               r"(?P<sword>first|second|third)\s+session)")
_TAIL = r"(?:[\s:-]+(?:total\s+)?(?:match\s+)?runs?)?$"
_DAY_RUNS = re.compile(rf"^(?:total\s+)?{_DAY_TOKEN}\s*(?:total\s+)?(?:match\s+)?runs?$", re.I)
_SESSION_DAY = re.compile(rf"^(?:total\s+)?{_DAY_TOKEN}[\s:-]+{_SESS_TOKEN}{_TAIL}", re.I)
_SESSION_DAY_REV = re.compile(rf"^(?:total\s+)?{_SESS_TOKEN}[\s:-]+{_DAY_TOKEN}{_TAIL}", re.I)


def day_runs_key(name: str | None) -> str | None:
    """``day_2_runs`` (or ``day_3_s1_runs`` for a session) for a book's day run market, else None.

    A session is the whole day's play only when the book names a session. A side's day runs (a team label), a day's
    wickets / fours / sixes and a "when will the Test finish" quote are other markets, so none match.
    """
    n = re.sub(r"\s+", " ", (name or "").strip())
    n = re.sub(r"\s+Adv$", "", n, flags=re.I)
    n = re.sub(r"\s*\([^()]*\)$", "", n).strip()
    m = _SESSION_DAY.match(n) or _SESSION_DAY_REV.match(n)
    if m:
        day = int(m["dnum"] or m["dord"] or _DAY_WORD[m["dword"].lower()])
        sess = int(m["snum"] or m["sord"] or _DAY_WORD[m["sword"].lower()])
        return f"day_{day}_s{sess}_runs"
    m = _DAY_RUNS.match(n)
    if not m:
        return None
    day = int(m["dnum"] or m["dord"] or _DAY_WORD[m["dword"].lower()])
    return f"day_{day}_runs"


def _side_key(n: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (n or "").lower()).strip()


def toss_fancy(home: str, away: str, named: list[tuple[str, float]], *, match: str, start_utc, fmt, competition, source: str) -> list[dict]:
    """The two toss-winner rows of one book's market, from its named outcomes ``[(side, decimal price)]``, or [] unless both sides are priced."""
    sides = {_side_key(home): home, _side_key(away): away}
    px: dict[str, float] = {}
    for n, p in named:
        s = sides.get(_side_key(n))
        if s and p and p > 1:
            px[s] = round(float(p), 3)
    if len(px) != 2 or home == away:
        return []
    return [{"match": match, "home": home, "away": away, "start_utc": start_utc, "fmt": fmt, "competition": competition, "key": TOSS_KEY, "scope": "team",
             "team": s, "line": 0, "over": px[s], "source": source, "kind": "bookmaker"} for s in (home, away)]


def _fmt(m: dict) -> str | None:
    """Format from the book's own league name. T10 is not T20; 60-over is not ODI; a T20 in a Test series cannot price the Test."""
    t = f"{m.get('league') or ''} {m.get('home') or ''} {m.get('away') or ''}".lower()
    if re.search(r"\bt10\b", t) or ("10 over" in t and "t20" not in t):
        return "T10"
    if "the hundred" in t or "100 balls" in t or "100-ball" in t:
        return "Hundred"
    if re.search(r"\b60[- ]overs?\b", t):
        return "O60"
    if re.search(r"\b40[- ]overs?\b", t):
        return "O40"
    if re.search(r"\btest\b", t) or "first class" in t or "first-class" in t:
        return "Test"
    if "t20" in t or "twenty20" in t:
        return "T20"
    if "odi" in t or "one day" in t or "one-day" in t or "50 over" in t or "list a" in t:
        return "ODI"
    return None

# group name -> (engine market key, scope) for groups whose quotes carry the side in `label` (or `side`) and the line in `handicap`
MATCH_GROUPS = {"Total Match Runs": "match_runs", "Most Runs in a Single Over": "highest_over", "1st Innings Score": "first_innings_runs",
                "Total Run Outs - Match": "match_runouts"}
# "Match Totals" holds several lines in one group; the quote's `line` names which
TOTALS = {"Boundaries": "match_boundaries", "Sixes": "match_sixes", "Fours": "match_fours"}
# team totals: the quote's `line` is the team name
TEAM_GROUPS = {"Team Total Match Sixes": "team_total_sixes", "Team Total Match Fours": "team_total_fours", "Total Match Boundaries - Team": "team_total_boundaries"}


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def _side(q) -> str | None:
    s = (q.get("side") or "").strip().lower()
    if s in ("over", "under"):
        return s
    lab = (q.get("label") or "").strip().lower()
    for w in ("over", "under"):
        if lab == w or lab.startswith(w + " "):
            return w
    return None


def _line(q):
    ln = _num(q.get("handicap"))
    if ln is None:  # "Over 72.5" style labels carry the line in the label
        parts = (q.get("label") or "").split()
        ln = _num(parts[-1]) if len(parts) == 2 else _num(q.get("label"))
    return ln


def adapter_fancy(raws: dict) -> list[dict]:
    """The fancy lines other adapters read themselves: a raw feed may carry ``fancy`` in the shape ``match_fancy`` returns (Feed E's match sixes / fours)."""
    out = [x for raw in raws.values() if isinstance(raw, dict) for x in raw.get("fancy") or []]
    out, _ = scope_test_session_fancy(out)
    return sorted(out, key=lambda x: (x["start_utc"] or "", x["match"], x["key"], x["team"] or "", x.get("inn", 0), x["line"], x["source"]))


def match_fancy(raw: dict | None) -> list[dict]:
    """Pre-match over/under lines with both prices, sorted by start time. `raw` is the Feed P feed (or None)."""
    out = []
    for m in (raw or {}).get("matches", []):
        if m.get("in_play"):
            continue
        name = f"{m['home']} vs {m['away']}"
        start = iso(parse_ts(m["kickoff_utc"])) if m.get("kickoff_utc") else None
        fmt = _fmt(m)
        pairs: dict[tuple, dict] = {}
        for q in m.get("quotes", []):
            g = (q.get("group_name") or "").strip()
            price, side, line = _num(q.get("odds_dec")), _side(q), _line(q)
            if not price or price <= 1 or side is None or line is None:
                continue
            if g in MATCH_GROUPS:
                key, scope, team = MATCH_GROUPS[g], "match", None
            elif g == "Match Totals" and (q.get("line") or "").strip() in TOTALS:
                key, scope, team = TOTALS[q["line"].strip()], "match", None
            elif g in TEAM_GROUPS and (q.get("line") or "").strip():
                key, scope, team = TEAM_GROUPS[g], "team", q["line"].strip()
            elif g == "Highest Individual Score":
                key, scope, team = "top_score", "match", None
            else:
                continue
            pairs.setdefault((key, scope, team, line), {})[side] = round(price, 3)
        for (key, scope, team, line), px in pairs.items():
            if "over" in px and "under" in px:  # a one-sided price is not a line
                out.append({"match": name, "home": m["home"], "away": m["away"], "start_utc": start, "fmt": fmt,
                            "competition": m.get("league") or None, "key": key, "scope": scope, "team": team,
                            "line": line, "over": px["over"], "under": px["under"], "source": SOURCE, "kind": "bookmaker"})
    out, _ = scope_test_session_fancy(out)
    return sorted(out, key=lambda x: (x["start_utc"] or "", x["match"], x["key"], x["team"] or "", x.get("inn", 0), x["line"]))
