"""EdgeGod tipster: public Google Sheet CSV → structured tips (source=sheet)."""
from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from . import tips_parse

KEY = "edgegod"
NAME = "EdgeGod"
DEFAULT_FLOOR = date(2026, 11, 1)
UA = "cricket-props-hub-tips-poll/0.1"
ROOT = Path(__file__).resolve().parents[2]

_WIN = re.compile(r"^(?P<team>.+?)\s+to\s+win\b", re.I)
# Compact book shorthand: "Stars o153.5", "Sophie Devine u50.5", "Voll o18.5".
_OU = r"(?:over|under|yes|not|no|o|u)"
_SIDE_LINE = re.compile(
    rf"^(?:(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+)?"
    rf"(?P<a>{_OU})\s*(?P<line>\d+(?:\.\d+)?)|"
    rf"^(?:(?P<team2>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+)?"
    rf"(?P<line2>\d+(?:\.\d+)?)\s+(?P<b>{_OU})\b",
    re.I,
)
_BATTER = re.compile(
    rf"^(?P<player>[A-Za-z][A-Za-z .'-]{{1,40}}?)\s+"
    rf"(?:to\s+score\s+)?(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)(?:\s*(?P<side>{_OU}))?\b",
    re.I,
)
_FOURS = re.compile(
    rf"^(?:(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+)?"
    rf"(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)(?:\s*(?:fours?|4s))?(?:\s+(?P<b>{_OU}))?\b|"
    rf"^(?:(?P<a2>{_OU})\s*)?(?P<line2>\d+(?:\.\d+)?)\s+fours?\b",
    re.I,
)
_MATCH_RUNS = re.compile(
    rf"(?:total\s+(?:match\s+)?runs|match\s+runs|runs)?\s*"
    rf"(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)(?:\s*(?:total\s+)?(?:match\s+)?runs?)?"
    rf"(?:\s+(?P<b>{_OU}))?",
    re.I,
)
_SESSION = re.compile(
    rf"^(?:(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+)?"
    rf"(?P<overs>\d{{1,2}})\s*overs?\s+(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)|"
    rf"^(?:(?P<team2>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+)?"
    rf"(?:(?P<a2>{_OU})\s*)?(?P<line2>\d+(?:\.\d+)?)\s+in\s+(?P<overs2>\d{{1,2}})(?:\s*overs?)?\b|"
    rf"^(?P<team3>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+(?:(?P<a3>{_OU})\s*)?(?P<line3>\d+(?:\.\d+)?)\s+in\s+(?P<overs3>\d{{1,2}})\b|"
    rf"^(?P<team4>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+(?P<overs4>\d{{1,2}})\s*overs?\s+(?:(?P<a4>{_OU})\s*)?(?P<line4>\d+(?:\.\d+)?)\b|"
    rf"^(?P<a5>under|u)\s*(?P<uline>\d+(?:\.\d+)?)\s+in\s+an\s+over\b",
    re.I,
)
_TEAM_RUNS = re.compile(
    rf"^(?P<team>[A-Za-z][A-Za-z0-9 .&'-]{{0,40}}?)\s+"
    rf"(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)(?:\s*(?P<b>{_OU}))?\b",
    re.I,
)
_INNINGS_TOTAL = re.compile(
    rf"^(?:1st|first)\s+innings\s+(?:(?P<a>{_OU})\s*)?(?P<line>\d+(?:\.\d+)?)\b",
    re.I,
)
_NON_CRICKET = re.compile(
    r"\b(?:goals?|asian\s+handicap|fth|games?\b|handicap|bublik|zheng|tennis|qualify)\b",
    re.I,
)
_SKIP_TYPES = {"Goals", "Asian Handicap"}
_SHEET_WOMEN = re.compile(r"\bW(?:BBL|PL|CPL|T20I?)\b|\bwomen\b|\bW\b", re.I)
_FIX_WOMEN = re.compile(r"\bwomen\b|\(w\)", re.I)
# The sheet gives only a date. A pick on a known fixture is placed this far from its start: before it for a PreMatch row, after it for
# an InPlay row, so the interrupted-match rules (tips_settle._posted_pre_match) see the side of the start the sheet says.
START_MARGIN = timedelta(minutes=30)


def tip_id_sheet(tipster_key: str, day: date, match: str, bet: str, stake: str, odds: str) -> str:
    """The row's id from its own cells. The sheet has no row key (no id column; a row's position moves when one is inserted or removed
    above it), so a corrected stake or price is a new id. Kept as it is: every stored EdgeGod tip and the poll cursor use these ids, and
    the ingest ignores a duplicate id, so a position-based id would neither update a corrected row nor avoid re-adding every stored one."""
    raw = "|".join((match.strip().casefold(), bet.strip().casefold(), stake.strip(), odds.strip()))
    digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:12]
    return f"sheet:{tipster_key}:{day.strftime('%Y%m%d')}:{digest}"


def _row_id(day: date, row: dict[str, str]) -> str:
    return tip_id_sheet(KEY, day, row.get("MATCH") or "", row.get("BET") or "", row.get("STAKE") or "", row.get("ODDS") or "")


def _dated_rows(csv_text: str) -> list[tuple[date, dict[str, str]]] | None:
    """Every row of the sheet that has a date, as its named cells; None when the header row is missing."""
    rows = list(csv.reader(io.StringIO(csv_text)))
    hdr_i = next((i for i, r in enumerate(rows) if r and (r[0] or "").strip() == "DATE"), -1)
    if hdr_i < 0:
        return None
    header = [(c or "").strip() for c in rows[hdr_i]]
    return [(day, {header[j]: (r[j] if j < len(r) else "").strip() for j in range(len(header))})
            for r in rows[hdr_i + 1:] if r and (day := _parse_day(r[0]))]


def sheet_csv_url() -> str:
    return (os.environ.get("TIPS_EDGEGOD_SHEET_CSV") or "").strip()


def fetch_csv(url: str | None = None, *, diagnostics: dict[str, str] | None = None) -> str:
    """GET the published CSV; empty string on failure."""
    target = (url or sheet_csv_url()).strip()
    read = diagnostics if diagnostics is not None else {}
    if not target:
        read["status"] = "missing_url"
        return ""
    if not target.startswith("https://"):
        read["status"] = "bad_url"
        return ""
    try:
        req = urllib.request.Request(target, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=45) as r:  # noqa: S310 — tipster sheet URL from env
            body = r.read(8_000_000).decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        read["status"] = type(exc).__name__
        return ""
    read["status"] = "ok"
    return body


def _parse_day(raw: str) -> date | None:
    s = (raw or "").strip()
    try:
        return datetime.strptime(s, "%d/%m/%Y").date()
    except ValueError:
        return None


def _num(raw: str) -> float | None:
    try:
        v = float(str(raw).strip().replace(",", ""))
    except (TypeError, ValueError):
        return None
    return v if v == v else None  # noqa: PLR0124 — reject NaN


def _vs(match: str) -> tuple[str, str]:
    parts = re.split(r"\s+vs\.?\s+", (match or "").strip(), maxsplit=1, flags=re.I)
    if len(parts) != 2:
        return "", ""
    return tips_parse._clean(parts[0]), tips_parse._clean(parts[1])


def _ou_word(col: str, bet: str) -> str | None:
    c = (col or "").strip().lower()
    if c.startswith("over"):
        return "over"
    if c.startswith("under"):
        return "under"
    m = re.search(r"\b(over|under|yes|not|no)\b", bet or "", re.I)
    return m.group(1).lower() if m else None


def _side_from(word: str | None) -> str | None:
    if not word:
        return None
    w = word.lower()
    if w in ("over", "o", "yes"):
        return "over"
    if w in ("under", "u", "no", "not"):
        return "under"
    return None


def _exchange_word(word: str | None, side: str | None) -> str:
    """Word for tips_parse._half: keep yes/no/not; map o/u to over/under."""
    w = (word or "").lower()
    if w in tips_parse._EXCHANGE_WORDS:
        return w
    return side or w or "over"


def _line_side(bet: str, ou_col: str) -> tuple[float | None, str | None, str]:
    """Return (line, over/under, team) from BET + OVERS/UNDERS column."""
    text = tips_parse._clean(bet)
    if "/" in text:  # dual lines like o20.5/u39
        return None, None, ""
    m = _SIDE_LINE.search(text)
    if m:
        side_w = (m.group("a") or m.group("b") or "").lower()
        line = float(m.group("line") or m.group("line2"))
        team = tips_parse._clean(m.group("team") or m.group("team2") or "")
        side = _side_from(side_w) or _side_from(_ou_word(ou_col, text))
        return tips_parse._half(_exchange_word(side_w, side), line), side, team
    bare = re.search(r"(?<![\d.])(\d+(?:\.\d+)?)(?![\d.])", text)
    side = _side_from(_ou_word(ou_col, text))
    if bare and side:
        line = float(bare.group(1))
        side_w = "yes" if side == "over" and "yes" in text.lower() else (
            "no" if side == "under" and re.search(r"\b(?:no|not)\b", text, re.I) else side
        )
        return tips_parse._half(_exchange_word(side_w, side), line), side, ""
    return None, side, ""


def map_bet(row: dict[str, str], bat_first: str = "") -> dict[str, Any] | None:
    """Map one sheet row to a structured pick, or None to skip. ``bat_first`` is the sheet's name for the side that batted first, when known."""
    bet_type = (row.get("BET TYPE") or "").strip()
    bet = tips_parse._clean(row.get("BET") or "")
    ou = (row.get("OVERS/UNDERS/NA") or "").strip()
    if not bet or bet_type in _SKIP_TYPES or _NON_CRICKET.search(bet) or _NON_CRICKET.search(bet_type):
        return None
    if "&" in bet or re.search(r"\bhedg", bet, re.I):
        return None
    odds = _num(row.get("ODDS") or "")
    units = _num(row.get("STAKE") or "")
    if odds is None or units is None or not (1.01 <= odds <= 100) or not (0 < units <= 50):
        return None
    match_a, match_b = _vs(row.get("MATCH") or "")

    def done(pick: dict[str, Any]) -> dict[str, Any]:
        pick = {**pick, "intent": "tip", "action": "back", "odds": odds, "units": units}
        if match_a and match_b:
            pick.setdefault("match_a", match_a)
            pick.setdefault("match_b", match_b)
        return pick

    if bet_type == "Match Odds":
        m = _WIN.match(bet)
        if not m:
            return None
        team = tips_parse._clean(m.group("team"))
        if not team:
            return None
        return done({"kind": "fancy", "market": "match_winner", "team": team, "side": "over", "line": 0.5, "inn": 0})

    if bet_type in ("20 over Runline", "50 over Runline"):
        overs = 20 if bet_type.startswith("20") else 50
        inn_m = _INNINGS_TOTAL.match(bet)
        if inn_m:
            side_w = (inn_m.group("a") or _ou_word(ou, bet) or "over").lower()
            side = _side_from(side_w)
            if side is None:
                return None
            line = tips_parse._half(_exchange_word(side_w, side), float(inn_m.group("line")))
            # First-innings total without a named side: the side batting first when the scorecard says who that is,
            # otherwise the first innings of the match whoever bats (never a guess at one side).
            if bat_first:
                return done({"kind": "fancy", "market": "team_total_runs", "team": bat_first, "side": side, "line": line, "inn": 1})
            return done({"kind": "fancy", "market": "first_innings_runs", "team": "", "side": side, "line": line, "inn": 0})
        line, side, team = _line_side(bet, ou)
        if not team:
            m = _TEAM_RUNS.match(bet)
            if m:
                team = tips_parse._clean(m.group("team") or "")
                if line is None:
                    side_w = (m.group("a") or m.group("b") or _ou_word(ou, bet) or "yes").lower()
                    side = _side_from(side_w)
                    if side is None:
                        return None
                    line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line")))
        if not team or line is None or side is None:
            return None
        return done({"kind": "fancy", "market": f"overs_{overs}", "team": team, "side": side, "line": line, "inn": 0})

    if bet_type == "Batter Runline":
        if "/" in bet:
            return None
        m = _BATTER.match(bet)
        if not m:
            return None
        side_w = (m.group("a") or m.group("side") or _ou_word(ou, bet) or "yes").lower()
        side = _side_from(side_w)
        if not side:
            return None
        line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line")))
        return done({
            "kind": "prop", "market": "", "stat": "runs", "player_name": tips_parse._clean(m.group("player")),
            "team": "", "side": side, "line": line, "inn": 0,
        })

    if bet_type == "PPP":
        if "/" in bet:
            return None
        text = tips_parse._clean(re.sub(r"\bPPP\b", " ", bet, flags=re.I))
        m = _BATTER.match(text) or _BATTER.match(bet)
        if not m:
            return None
        side_w = (m.group("a") or m.group("side") or _ou_word(ou, bet) or "yes").lower()
        side = _side_from(side_w)
        if not side:
            return None
        line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line")))
        return done({
            "kind": "prop", "market": "", "stat": "points", "player_name": tips_parse._clean(m.group("player")),
            "team": "", "side": side, "line": line, "inn": 0,
        })

    if bet_type == "Fours/Sixes":
        if re.search(r"\bmost\b", bet, re.I) or "/" in bet:
            return None  # race market, or a dual line, not one price
        boundaries = bool(re.search(r"\bboundar(?:y|ies)\b", bet, re.I))
        six = bool(re.search(r"\bsixes?\b", bet, re.I))
        stat = "boundaries" if boundaries else "sixes" if six else "fours"
        m = _FOURS.search(bet)
        if not m:
            line, side, team = _line_side(bet, ou)
        else:
            side_w = (m.group("a") or m.group("b") or m.group("a2") or _ou_word(ou, bet) or "over").lower()
            side = _side_from(side_w)
            line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line") or m.group("line2")))
            team = tips_parse._clean(m.group("team") or "")
        if line is None or side is None:
            return None
        if team and re.fullmatch(r"(?:total\s+)?(?:fours?|sixes?|boundar(?:y|ies))", team, re.I):
            # The sheet labels a whole-match total just "Total fours / Total sixes / Total boundaries" (no side).
            return done({"kind": "fancy", "market": f"match_total_{stat}", "team": "", "side": side, "line": line, "inn": 0})
        if team:
            return done({"kind": "fancy", "market": f"team_total_{stat}", "team": team, "side": side, "line": line, "inn": 0})
        return done({"kind": "fancy", "market": f"match_total_{stat}", "team": "", "side": side, "line": line, "inn": 0})

    if bet_type == "Total Match Runs":
        if "/" in bet:
            return None  # two quoted lines in one sheet cell — do not silently pick one
        m = _MATCH_RUNS.search(bet)
        if not m:
            line, side, _ = _line_side(bet, ou)
        else:
            side_w = (m.group("a") or m.group("b") or _ou_word(ou, bet) or "over").lower()
            side = _side_from(side_w)
            line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line")))
        if line is None or side is None:
            return None
        return done({"kind": "fancy", "market": "match_total_runs", "team": "", "side": side, "line": line, "inn": 0})

    if bet_type == "Session Lines":
        m = _SESSION.search(bet)
        if not m:
            return None
        if m.group("uline"):
            side_w = (m.group("a5") or "under").lower()
            line = tips_parse._half(_exchange_word(side_w, "under"), float(m.group("uline")))
            return done({"kind": "fancy", "market": "match_total_highest_over", "team": "", "side": "under", "line": line, "inn": 0})
        overs = int(m.group("overs") or m.group("overs2") or m.group("overs3") or m.group("overs4"))
        line = float(m.group("line") or m.group("line2") or m.group("line3") or m.group("line4"))
        team = tips_parse._clean(m.group("team") or m.group("team2") or m.group("team3") or m.group("team4") or "")
        side_w = (m.group("a") or m.group("a2") or m.group("a3") or m.group("a4") or _ou_word(ou, bet) or "yes").lower()
        side = _side_from(side_w)
        if not team or side is None:
            return None
        return done({
            "kind": "fancy", "market": f"overs_{overs}", "team": team, "side": side,
            "line": tips_parse._half(_exchange_word(side_w, side), line), "inn": 0,
        })

    if bet_type == "Tests Runline":
        if "/" in bet:
            return None  # "210/140 yes": two quoted lines in one cell
        line, side, team = _line_side(bet, ou)
        m = _TEAM_RUNS.match(bet)
        if m and not team:
            team = tips_parse._clean(m.group("team") or "")
            if line is None:
                side_w = (m.group("a") or m.group("b") or _ou_word(ou, bet) or "over").lower()
                side = _side_from(side_w)
                if side is None:
                    return None
                line = tips_parse._half(_exchange_word(side_w, side), float(m.group("line")))
        if not team or line is None or side is None:
            return None
        return done({"kind": "fancy", "market": "team_total_runs", "team": team, "side": side, "line": line, "inn": 1})

    return None


def _window(day: date) -> list[date]:
    return [day - timedelta(days=1), day, day + timedelta(days=1)]


def load_fixtures(days: set[date], root: Path = ROOT) -> list[dict[str, Any]]:
    """Fixtures on these sheet dates and the day either side: sides, start (archive, schedule) and the side that batted first (stored
    scorecards: the toss)."""
    from cricket_data.store import Store

    want = {d for day in days for d in _window(day)}
    out: list[dict[str, Any]] = []
    for d in sorted(want):
        for f in sorted((root / "value_bets" / "archive" / f"{d:%Y-%m}").glob(f"{d.isoformat()}-*.json")):
            try:
                doc = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            a, b = _vs(doc.get("match") or "")
            if a and b and doc.get("start_utc"):
                out.append({"a": a, "b": b, "date": d, "start": doc["start_utc"], "female": bool(_FIX_WOMEN.search(doc.get("match") or ""))})
    schedule = root / "data" / "fixtures" / "upcoming.csv"
    if schedule.is_file():
        with schedule.open(encoding="utf-8", newline="") as fh:
            for m in csv.DictReader(fh):
                d = _iso_day(m.get("start_utc") or "")
                if d in want and m.get("team_a") and m.get("team_b"):
                    out.append({"a": m["team_a"], "b": m["team_b"], "date": d, "start": m["start_utc"], "female": m.get("gender") == "female"})
    store = Store(root / "data")
    for month in sorted({f"{d:%Y-%m}" for d in want}):
        try:
            rows = store.read("matches", month)
        except (OSError, ValueError):
            continue
        for m in rows:
            d = _iso_day(m.get("date") or "")
            toss, call = m.get("toss_winner") or "", (m.get("toss_decision") or "").lower()
            if d not in want or not (m.get("team_a") and m.get("team_b") and toss in (m["team_a"], m["team_b"]) and call in ("bat", "field")):
                continue
            first = toss if call == "bat" else (m["team_b"] if toss == m["team_a"] else m["team_a"])
            out.append({"a": m["team_a"], "b": m["team_b"], "date": d, "start": "", "female": m.get("gender") == "female", "bat_first": first})
    return out


def _iso_day(raw: str) -> date | None:
    try:
        return date.fromisoformat(raw[:10])
    except ValueError:
        return None


def _when(value: Any) -> datetime | None:
    try:
        st = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return st if st.tzinfo else st.replace(tzinfo=timezone.utc)


def fixture_facts(day: date, match: str, series: str, fixtures: list[dict[str, Any]]) -> tuple[datetime | None, str]:
    """The sheet row's fixture start and the sheet's name for the side that batted first ("" when unknown), each only when exactly one
    known fixture fits: both sides named by the sheet, the same gender, on the sheet date (else the day either side)."""
    from .tips_settle import _team_match

    a, b = _vs(match)
    if not (a and b):
        return None, ""
    female = bool(_SHEET_WOMEN.search(f"{series} {match}"))
    near: dict[date, list[tuple[dict[str, Any], str]]] = {}
    for f in fixtures:
        if f.get("female", female) != female or f["date"] not in _window(day):
            continue
        sides = (f["a"], f["b"])
        hit_a, hit_b = _team_match(a, sides, female, prefix=True), _team_match(b, sides, female, prefix=True)
        if hit_a and hit_b and hit_a != hit_b:
            near.setdefault(f["date"], []).append((f, hit_a))
    start, first = None, ""
    for d in (day, day - timedelta(days=1), day + timedelta(days=1)):
        starts = {st for f, _ in near.get(d, ()) if (st := _when(f["start"])) is not None}
        if starts:
            start = next(iter(starts)) if len(starts) == 1 else None
            break
    for d in (day, day - timedelta(days=1), day + timedelta(days=1)):
        firsts = {(a if f["bat_first"] == hit_a else b) for f, hit_a in near.get(d, ()) if f.get("bat_first")}
        if firsts:
            first = next(iter(firsts)) if len(firsts) == 1 else ""
            break
    return start, first


def _posted(day: date, start: datetime | None, phase: str) -> str:
    """When the pick was posted, as far as the sheet tells: by the fixture start (PreMatch before it, InPlay after it), else noon UTC."""
    if start is None:
        at = datetime(day.year, day.month, day.day, 12, 0, 0, tzinfo=timezone.utc)
    else:
        at = start + START_MARGIN if re.search(r"in\s*-?\s*play", phase or "", re.I) else start - START_MARGIN
    return at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_rows(csv_text: str, *, since: date | None = None, seen: set[str] | None = None,
               fixtures: list[dict[str, Any]] | None = None) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Parse sheet CSV into ingest tips. ``seen`` ids are skipped (cursor). ``fixtures`` (``load_fixtures``; read from the repo when
    None) give a row its fixture start and batting order."""
    stats: dict[str, Any] = {"rows": 0, "mapped": 0, "skipped": 0, "non_cricket": 0, "duplicate": 0, "start_known": 0}
    tips: list[dict[str, Any]] = []
    have = set(seen or ())
    floor = since or DEFAULT_FLOOR
    rows = _dated_rows(csv_text)
    if rows is None:
        stats["status"] = "no_header"
        return [], stats
    listed: dict[str, set[str]] = {}  # an id's digest -> every date the sheet shows those cells on now, before the floor too
    for day, row in rows:
        listed.setdefault(_row_id(day, row).rsplit(":", 1)[1], set()).add(f"{day:%Y%m%d}")
    if fixtures is None:  # only the dates of rows not read before: the archive is large and the cursor skips the rest
        fresh = set()
        for day, row in rows:
            if day >= floor:
                if (row.get("BET TYPE") or "") in _SKIP_TYPES or _NON_CRICKET.search(f"{row.get('BET') or ''} {row.get('BET TYPE') or ''}"):
                    continue
                if _row_id(day, row) not in have:
                    fresh.add(day)
        fixtures = load_fixtures(fresh) if fresh else []
    for day, row in rows:
        if day < floor:
            continue
        stats["rows"] += 1
        bet_type = (row.get("BET TYPE") or "").strip()
        bet = row.get("BET") or ""
        if bet_type in _SKIP_TYPES or _NON_CRICKET.search(bet) or _NON_CRICKET.search(bet_type):
            stats["non_cricket"] += 1
            continue
        stake, odds = row.get("STAKE") or "", row.get("ODDS") or ""
        ext_id = _row_id(day, row)
        if ext_id in have:
            stats["duplicate"] += 1
            continue
        start, bat_first = fixture_facts(day, row.get("MATCH") or "", row.get("SERIES") or "", fixtures)
        pick = map_bet(row, bat_first)
        if not pick:
            stats["skipped"] += 1
            continue
        match_a = pick.pop("match_a", "")
        match_b = pick.pop("match_b", "")
        posted = _posted(day, start, row.get("PreMatch/InPlay") or "")
        match_cell = row.get("MATCH") or ""
        if _SHEET_WOMEN.search(row.get("SERIES") or "") and not _SHEET_WOMEN.search(match_cell):
            match_cell += " (Women)"  # the settler reads only the stored text: a WBBL row must not read as the men's
        text = f"{match_cell}\n{bet} @ {odds} · {stake}u".strip()
        tip: dict[str, Any] = {
            "id": ext_id,
            "source": "sheet",
            "tipster_key": KEY,
            "tipster_name": NAME,
            "posted_at": posted,
            "text": text,
            "url": "",
            "pick": pick,
            "action": "back",
            "units": pick.get("units") if pick.get("units") is not None else 1,
            # The id carries the date, so a re-dated row is a new tip: ingest hides the stored copy on a date no longer listed here.
            "sheet_days": sorted(listed[ext_id.rsplit(":", 1)[1]]),
        }
        if match_a and match_b:
            tip["match_a"] = match_a
            tip["match_b"] = match_b
        if start is not None:
            tip["start_utc"] = start.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
            stats["start_known"] += 1
        tips.append(tip)
        have.add(ext_id)
        stats["mapped"] += 1
    stats["status"] = "ok"
    return tips, stats


def local_avatar_bytes(rel: str = "config/tipster_avatars/edgegod.jpg") -> tuple[bytes, str] | None:
    path = ROOT / rel
    if not path.is_file():
        return None
    data = path.read_bytes()
    if not data or len(data) > 200_000:
        return None
    kind = "image/jpeg" if path.suffix.lower() in (".jpg", ".jpeg") else "image/png"
    return data, kind


def fetch_tips(
    *,
    since: date | None = None,
    seen: set[str] | None = None,
    csv_text: str | None = None,
    diagnostics: dict[str, Any] | None = None,
    fixtures: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], set[str]]:
    """Fetch + map EdgeGod sheet tips. Returns (tips, updated_seen_ids)."""
    read: dict[str, Any] = diagnostics if diagnostics is not None else {}
    body = csv_text if csv_text is not None else fetch_csv(diagnostics=read)
    if not body:
        read.setdefault("status", "empty")
        return [], set(seen or ())
    tips, stats = parse_rows(body, since=since, seen=seen, fixtures=fixtures)
    read.update(stats)
    read["posts"] = stats.get("rows", 0)
    new_seen = set(seen or ()) | {t["id"] for t in tips}
    rows = _dated_rows(body)
    if rows is not None:
        # An id the sheet no longer lists is forgotten: a row whose date is put back is then sent again, and ingest shows it again.
        new_seen &= {_row_id(day, row) for day, row in rows}
    return tips, new_seen
