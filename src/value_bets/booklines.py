"""Bookmaker / exchange player lines for the site: every two-sided over/under price on a runs, sixes, fours or wickets line.

The pipeline already holds these rows (to price value bets) and used to discard them. ``book_lines`` keeps the ones whose
player was matched to the Base registry, so the site can show the market's line and decimal odds on that player's page
and use the market line as the default. Prices are decimal back prices only; no stake advice is made here.

When the negative-binomial model fitted a whole-match O/U line, ``attach_model`` copies ``expected`` (the NB mean) and
``model_prob`` (P the player finishes over the line) onto that published row. Both keys are omitted when there is no fit
(innings lines, points, a player the model skipped). They are not a price and not the site's hit-rate "Model edge".

A line is the whole match's unless it carries ``inn``: 1 or 2, the player's own side's first or second innings, which only a Test has. A Test's first-innings line is
a different bet from its match total (a book's 26.5 for the first innings and 72.5 for the match are two lines of one player), so ``inn`` is part of the line's key here,
in the archive and in the site's chart. A line with no ``inn`` is the whole match, which is how every line filed before the field existed reads.
"""
from __future__ import annotations

import datetime as dt
import json
import re
from collections import defaultdict

from cricket_site import linescope, testend
from cricket_site.sides import (
    WOMEN,
    alike,
    find_scheduled,
    match_gender,
    one_day,
    same_pair,
    scoped_sides,
    side_key,
    verified_event_context,
    youth_sides,
)

from . import fancy as fancy_mod
from .adapters import feede, feedf, feedg, feedh, feedi, feedj, feedk, feedl
from .util import parse_ts

STAT ={"batter_runs": "runs", "batter_sixes": "sixes", "batter_fours": "fours", "batter_boundaries": "boundaries", "bowler_wickets": "wickets", "player_points": "points"}
PROP_MARKETS = set(STAT) | {"top_batter_team", "top_batter_match", "top_bowler_team", "top_bowler_match", "batter_milestone", "bowler_milestone"}
PUBLIC_SOURCE = {"moviodds_bet365": "bet365"}
MATCH_TOTAL_SOURCES = ("moviodds_bet365",)  # see pipeline.MATCH_TOTAL_SOURCES: the one source that quotes a Test player's whole-match total  # published under the book's own name; the key names the feed it came through


def public_names() -> dict[str, str]:
    """Source key -> published name: the fixed ones, and the books Feed K, Feed E, Feed F, Feed G and Feed H are configured with (named in the environment, not here)."""
    return {**PUBLIC_SOURCE, **feedk.published(), **feede.published(), **feedf.published(), **feedg.published(), **feedh.published(), **feedi.published(), **feedj.published(), **feedl.published()}


def _unscoped_session_total(row: dict, names: dict) -> bool:
    """Legacy F/G session entries threw away their explicit overs. Never carry them forward as a total."""
    ids = (feedf.FANCY, feedg.SOURCE)
    return (row.get("key") == "team_total_runs" and row.get("scope") == "team" and row.get("bat_first")
            and row.get("source") in {*ids, *(names.get(k, k) for k in ids), "FairWin247 Fancy", "bc.game"})


def public(doc: dict) -> dict:
    """The document with every source key under its published name (rows carried over from an older pull included)."""
    s = json.dumps(doc)
    for key, name in sorted(public_names().items(), key=lambda kv: -len(kv[0])):  # longest first: one key may start another
        s = s.replace(key, json.dumps(name)[1:-1])
    return json.loads(s)
FMT = {"T20": "T20", "ODI": "ODI", "MULTI": "Test"}  # the pipeline calls a multi-day match MULTI; ``label_first_class`` renames the schedule's first-class ones to FC
MULTI_DAY = ("Test", "FC")  # two innings a side: scoped by innings and carried across days. Their numbers never join each other's


def prop_events(rows: list[dict]) -> list[dict]:
    """Every pre-match event on which any book prices a player prop (over/unders, top batter/bowler, milestones), not only the
    two-sided lines ``book_lines`` keeps. The site uses it to show which fixtures have props right now. Sorted by start time."""
    evs: dict[str, dict] = {}
    names = public_names()
    for r in rows:
        if r.get("market_type") not in PROP_MARKETS or r.get("in_play") or not r.get("back") or not r.get("event_key"):
            continue
        e = evs.setdefault(r["event_key"], {"match": r.get("match"), "competition": r.get("competition"), "start_utc": r.get("start_utc"),
                                            "markets": set(), "sources": set(), "n": 0})
        e["markets"].add(r["market_type"])
        e["sources"].add(names.get(r.get("source"), r.get("source")))
        e["n"] += 1
    out = [{**e, "markets": sorted(e["markets"]), "sources": sorted(x for x in e["sources"] if x)} for e in evs.values()]
    return sorted(out, key=lambda e: (e["start_utc"] or "", e["match"] or ""))


def book_lines(rows: list[dict], generated_at: str, fancy: list[dict] | None = None) -> dict:
    """rows: pipeline rows after player resolution. Returns {"generated_at_utc", "lines": [...], "events": [...], "fancy": [...]}; lines are sorted by start time, player, stat, line."""
    groups: dict[tuple, dict] = {}
    names = public_names()
    scoped_fancy, _ = fancy_mod.scope_test_session_fancy([x for x in fancy or [] if not _unscoped_session_total(x, names)])
    for r in rows:
        stat = STAT.get(r.get("market_type"))
        pid, line, side, back = r.get("player_id"), r.get("line"), r.get("side"), r.get("back")
        if not stat or not pid or line is None or side not in ("over", "under") or not back or r.get("in_play"):
            continue
        fmt = FMT.get(r.get("fmt") or "")
        inn = r.get("inn") or 0
        if fmt is None or (inn and fmt not in MULTI_DAY):  # only a multi-day match has an innings of its own to price
            continue
        key = (r["event_key"], pid, stat, inn, float(line))
        g = groups.setdefault(key, {
            "pid": pid, "player": r.get("player_hist_name") or r.get("player"), "book_name": r.get("player"), "team": r.get("player_team"), "fmt": fmt, "stat": stat,
            "line": float(line), **({"inn": inn} if inn else {}), **({"whole": True} if r.get("whole") else {}), "match": r.get("match"), "competition": r.get("competition"), "start_utc": r.get("start_utc"), "_books": defaultdict(dict)})
        g["_books"][(r["source"], r.get("source_type"))][side] = round(float(back), 3)
    lines = []
    for g in groups.values():
        books = [{"source": names.get(s, s), "kind": k, "over": sides.get("over"), "under": sides.get("under")}
                 for (s, k), sides in sorted(g.pop("_books").items(), key=lambda kv: kv[0])
                 ]  # an exchange's Yes (over) and No (under) sit on their own lines: each is a line of its own, with the other side empty
        if books:
            lines.append({**g, "books": books})
    lines.sort(key=lambda x: (x["start_utc"] or "", x["player"] or "", x["stat"], x.get("inn", 0), x["line"]))
    return {"generated_at_utc": generated_at, "lines": linescope.scoped(lines), "events": prop_events(rows), "fancy": scoped_fancy}


def _model_key(row: dict) -> tuple:
    return (row.get("pid") or row.get("player_id"), row.get("stat"), row.get("inn") or 0, row.get("line"), row.get("match"))


def _model_key_loose(row: dict) -> tuple:
    return (row.get("pid") or row.get("player_id"), row.get("stat"), row.get("inn") or 0, row.get("line"))


def attach_model(book: dict, fits: dict) -> int:
    """Stamp ``expected`` (NB mean) and ``model_prob`` (P over the line) onto matching player lines.

    ``fits`` is ``{(pid, stat, inn, line[, match]): (expected, model_prob)}``. A five-part key wins over the
    four-part one when both exist. Either value may be omitted (``None``): that key is not written. A line with
    no fit keeps a previous run's numbers if they are real, and never gains ``null`` keys. Returns how many
    lines carry at least one of the fields after the pass.
    """
    exact, loose = {}, {}
    for key, val in (fits or {}).items():
        if not val or len(key) < 4:
            continue
        if len(key) >= 5:
            exact[key[:5]] = val
        loose[key[:4]] = val
    n = 0
    for ln in book.get("lines") or []:
        fit = exact.get(_model_key(ln)) or loose.get(_model_key_loose(ln))
        if fit is not None:
            expected, model_prob = fit[0], fit[1]
            if expected is None:
                ln.pop("expected", None)
            else:
                ln["expected"] = expected
            if model_prob is None:
                ln.pop("model_prob", None)
            else:
                ln["model_prob"] = model_prob
        if ln.get("expected") is None:
            ln.pop("expected", None)
        if ln.get("model_prob") is None:
            ln.pop("model_prob", None)
        if "expected" in ln or "model_prob" in ln:
            n += 1
    return n


LIVE_KEEP = dt.timedelta(hours=40)  # buffer past the site's 24 h keep so a late pull still has the closing line
TEST_KEEP = dt.timedelta(days=6)  # a multi-day match carries on across days
PRE_HOLD = dt.timedelta(hours=3)  # books pull their player markets before the first ball (at the toss, or while a start is delayed): the last prices are carried from this long before the start


def rescope_prev(prev: dict) -> dict:
    """The previous pull with a Test's earlier complete-match player lines from books that do not quote the match total moved to their 1st-innings entry
    (`pipeline.scope_multiday_rows`), and unscoped Test side session / team-runs fancy moved the same way (`fancy.scope_test_session_fancy`). bet365's own
    match totals stay. Carrying the old scope would keep wrong CMM / match-total keys for the rest of the match."""
    total = {public_names().get(k, k) for k in MATCH_TOTAL_SOURCES}
    out, moved = [], []
    for x in prev.get("lines") or []:
        if x.get("fmt") not in MULTI_DAY or x.get("inn") or x.get("whole") or x.get("stat") not in ("runs", "fours", "sixes", "wickets"):
            out.append(x)
            continue
        keep = [b for b in x.get("books") or [] if b.get("source") in total]
        other = [b for b in x.get("books") or [] if b.get("source") not in total]
        if keep:
            out.append({**x, "books": keep})
        if other:
            moved.append({**x, "inn": 1, "books": other})
    fancy_out, fancy_moved = [], []
    removed = False
    names = public_names()
    for x in prev.get("fancy") or []:
        if _unscoped_session_total(x, names):
            removed = True
            continue
        if fancy_mod.needs_test_session_scope(x):
            fancy_moved.append({**x, "inn": 1})
        else:
            fancy_out.append(x)
    if not moved and not fancy_moved and not removed:
        return prev
    return {**prev, "lines": out + moved, "fancy": fancy_out + fancy_moved}


KINDS = ("events", "lines", "fancy")


def _rows_of(src: dict) -> list:
    return [x for kind in KINDS for x in src.get(kind) or []]


def _test_starts(*docs: dict) -> tuple[set, dict]:
    """(the names of the Tests in these documents, per Test pairing every (start, raw) seen): the next Test of a series (same pair) is a window of its own."""
    rows = [x for d in docs for x in _rows_of(d)]
    names = {x.get("match") for x in rows if x.get("fmt") in MULTI_DAY}
    starts: dict[str, list] = {}
    for m in names:
        for x in rows:
            st = parse_ts(x.get("start_utc")) if x.get("match") == m else None
            if st:
                starts.setdefault(m, []).append((st, x.get("start_utc")))
    return names, starts


def _first_start(row: dict, starts: dict) -> tuple | None:
    """(start, raw) of the first morning of the Test this row belongs to: the earliest start seen within ``TEST_WINDOW`` before the row's own. None for a match that is not a Test."""
    if row.get("fmt") and row["fmt"] not in MULTI_DAY:
        return None  # a row its book calls an ODI or a T20 is never a day of a Test, even one that shares its two names
    st = parse_ts(row.get("start_utc"))
    if st and row.get("match") in starts:
        return min((c for c in starts[row["match"]] if dt.timedelta(0) <= st - c[0] < testend.TEST_WINDOW), default=None)
    return None


def _line_key(x: dict):
    return (x.get("match"), x.get("pid") or x.get("player"), x.get("stat"), x.get("inn", 0), x.get("line"))


def _fancy_key(x: dict):
    return (x.get("match"), x.get("key"), x.get("scope"), x.get("team") or "", x.get("inn", 0), x.get("line"), x.get("source"), x.get("kind"))


SAME_START = dt.timedelta(minutes=90)  # one match however its books stamp it, as in cricket_site.sides.find_scheduled


def _meetings(*docs: dict | None):
    """-> f(row): which meeting of its two sides a row is on, as a start time. The same sides meet again (the next day, or twice in one day) and each match has its own prices, so nothing
    is compared or merged by the teams' names alone. A row within ``SAME_START`` of a start already seen for its match is that meeting; ``docs`` are read in order, so the first names them."""
    seen: dict = defaultdict(list)

    def of(row: dict):
        st = parse_ts(row.get("start_utc"))
        if not st:
            return row.get("start_utc")
        known = seen[row.get("match")]
        found = next((a for a in known if abs(st - a) <= SAME_START), None)
        if found is None:
            known.append(st)
        return found or st

    for doc in docs:
        for kind in ("lines", "fancy"):
            for x in (doc or {}).get(kind) or []:
                of(x)
    return of


def hold_started(book: dict, prev: dict | None, now: dt.datetime) -> tuple[dict, dict]:
    """The pull without the lines and fancy lines of a match that has started and that the previous published file did not have: ``(book, {"lines": n, "fancy": n})`` with the counts held back.

    The file is pre-match prices only, and statistics and settlement read it that way. A book stops listing a match at the first ball, but a **Test** is listed again between days
    under the next morning's start, with every price conditional on the score so far: a batter on 57 at stumps is priced 95.5 for his innings, and the pull files that as a 1st-innings
    line beside his real pre-match 31.5. Nothing in the row says it is in play (the book calls the event not started), so the rule is about when the line first shows: once the match has
    begun, whatever was not in the file before is not a pre-match line and is not added. What the file already had is untouched (closing prices still refresh, a book that stops quoting
    is carried by ``carry_started``). A Test has begun when the first morning of its window (restamped days included, ``TEST_WINDOW``) has passed; any other match when the row's own
    start has. Applies to every league and format. Events are not prices and are left alone. With no previous file there is nothing to tell new from old, so nothing is held back.
    """
    none = {"lines": 0, "fancy": 0}
    if not prev or not (prev.get("lines") or prev.get("fancy")):
        return book, none
    prev = rescope_prev(prev)
    _, starts = _test_starts(prev, book)
    meet = _meetings(book, prev)
    keyed = {"lines": _line_key, "fancy": _fancy_key}

    def meeting(row: dict):
        first = _first_start(row, starts)
        return meet({**row, "start_utc": first[1]} if first else row)

    known = {kind: {(key(x), meeting(x)) for x in prev.get(kind) or []} for kind, key in keyed.items()}

    def begun(row: dict) -> bool:
        first = _first_start(row, starts)
        st = first[0] if first else parse_ts(row.get("start_utc"))
        return bool(st) and st <= now

    out, held = dict(book), dict(none)
    for kind, key in keyed.items():
        keep = [x for x in book.get(kind) or [] if (key(x), meeting(x)) in known[kind] or not begun(x)]
        held[kind] = len(book.get(kind) or []) - len(keep)
        out[kind] = keep
    return out, held


def _quotes(doc: dict | None, meet) -> dict[tuple, set]:
    """``{(kind, who, source, book kind): lines}`` one source quotes on one market of one match: a player's stat (``who`` = match, player, stat, innings) or a fancy market
    (match, key, scope, team, innings). More than one line for a key is a ladder of alternatives, which is not a move."""
    out: dict[tuple, set] = defaultdict(set)
    for x in (doc or {}).get("lines") or []:
        for b in x.get("books") or []:
            if x.get("line") is not None:
                out[("line", (x.get("match"), meet(x), x.get("pid") or x.get("player"), x.get("stat"), x.get("inn", 0)), b.get("source"), b.get("kind"))].add(float(x["line"]))
    for x in (doc or {}).get("fancy") or []:
        if x.get("line") is not None and x.get("source"):
            out[("fancy", (x.get("match"), meet(x), x.get("key"), x.get("scope"), x.get("team") or "", x.get("inn", 0)), x.get("source"), x.get("kind"))].add(float(x["line"]))
    return out


def _move_id(m: dict, meet) -> tuple:
    return (m["t"], m.get("match"), meet(m), m.get("pid") or m.get("key"), m.get("stat") or m.get("scope"), (m.get("team") or "") if m["t"] == "fancy" else "", m.get("inn", 0), m.get("source"), m.get("kind"))


def track_moves(book: dict, prev: dict | None, now: dt.datetime) -> list[dict]:
    """The pre-match line moves to publish as ``book_lines.json`` ``moves``: where one source's single line on a market changed between the previous published file and this pull
    (a player's fours 16.5 -> 17.5, a team total, a session line). Each entry is ``{t: "line" | "fancy", ..., source, kind, open, line, at, n}``: ``open`` is the first line this source
    was seen with, ``line`` the one it quotes now, ``n`` how many times it moved, ``at`` when it last did. A line that moves back to ``open`` is no move and is dropped.

    Only a match that has not started is tracked (a started match's lines are held: ``hold_started``), and only a source that quotes exactly one line before and after (a ladder of
    alternative lines is not one price moving). The source's line before is the latest move's ``line`` when it has one: the previous file keeps an old line beside the new within ``PRE_HOLD`` of the start
    (``carry_started``), so its lines alone would be a ladder. Moves of a match go with the match (``LIVE_KEEP``, ``TEST_KEEP``). Nothing here prices or changes a line."""
    meet = _meetings(book, prev)
    moves = {_move_id(m, meet): m for m in (prev or {}).get("moves") or [] if isinstance(m, dict) and m.get("t")}
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    before, after = _quotes(rescope_prev(prev) if prev else None, meet), _quotes(book, meet)
    meta: dict[tuple, dict] = {}
    for x in book.get("lines") or []:
        for b in x.get("books") or []:
            meta[("line", (x.get("match"), meet(x), x.get("pid") or x.get("player"), x.get("stat"), x.get("inn", 0)), b.get("source"), b.get("kind"))] = {
                "t": "line", "match": x.get("match"), "start_utc": x.get("start_utc"), "pid": x.get("pid"), "player": x.get("player"), "team": x.get("team"),
                "fmt": x.get("fmt"), "stat": x.get("stat"), **({"inn": x["inn"]} if x.get("inn") else {}), "source": b.get("source"), "kind": b.get("kind")}
    for x in book.get("fancy") or []:
        meta[("fancy", (x.get("match"), meet(x), x.get("key"), x.get("scope"), x.get("team") or "", x.get("inn", 0)), x.get("source"), x.get("kind"))] = {
            "t": "fancy", "match": x.get("match"), "start_utc": x.get("start_utc"), "key": x.get("key"), "scope": x.get("scope"), **({"team": x["team"]} if x.get("team") else {}),
            "fmt": x.get("fmt"), **({"inn": x["inn"]} if x.get("inn") else {}), "source": x.get("source"), "kind": x.get("kind")}
    for k, now_lines in after.items():
        m = meta[k]
        st = parse_ts(m.get("start_utc"))
        if len(now_lines) != 1 or not st or st <= now:
            continue
        (line,) = now_lines
        old = moves.get(_move_id(m, meet))
        was = old["line"] if old else (next(iter(before[k])) if len(before.get(k, ())) == 1 else None)
        if was is None or was == line:
            continue
        opened = old["open"] if old else was
        n = (old["n"] if old else 0) + 1
        if line == opened:
            moves.pop(_move_id(m, meet), None)
            continue
        moves[_move_id(m, meet)] = {**m, "open": opened, "line": line, "at": stamp, "n": n}

    def keep(m: dict) -> bool:
        st = parse_ts(m.get("start_utc"))
        return bool(st) and now < st + (TEST_KEEP if m.get("fmt") in MULTI_DAY else LIVE_KEEP)

    return public({"moves": sorted((m for m in moves.values() if keep(m)), key=lambda m: (m.get("start_utc") or "", m.get("match") or "", m.get("at") or ""))})["moves"]


def _prices(doc: dict | None, meet) -> dict[tuple, tuple[float, dict]]:
    """``{(kind, who, source, book kind, line): (over price, what it is)}`` for every line quoted on both sides, players and fancy."""
    out: dict[tuple, tuple[float, dict]] = {}
    rows = [("line", r, b) for r in (doc or {}).get("lines") or [] for b in r.get("books") or []] + [("fancy", r, r) for r in (doc or {}).get("fancy") or []]
    for t, x, b in rows:
        if x.get("line") is None or not b.get("source") or not (b.get("over") or 0) > 1 or not (b.get("under") or 0) > 1:
            continue
        m = {"t": t, **{k: x[k] for k in ("match", "start_utc", "pid", "player", "key", "scope", "team", "fmt", "stat", "inn") if x.get(k)}, "source": b["source"], "kind": b.get("kind"), "line": x["line"]}
        out[(t, m["match"], meet(x), x.get("pid") or x.get("player") or x.get("key"), x.get("stat") or x.get("scope"), (x.get("team") or "") if t == "fancy" else "", x.get("inn", 0), m["source"], m["kind"], float(x["line"]))] = (b["over"], m)
    return out


def track_prices(book: dict, prev: dict | None, now: dt.datetime) -> list[dict]:
    """The over prices that changed while the line stayed (runs over 24.5, 1.67 -> 1.83), published as ``book_lines.json`` ``price_moves``: ``{t, ..., source, kind, line, open, price, at, n}``,
    ``open`` the first price this source was seen with at that line and ``price`` the one it quotes now. Same rules as ``track_moves``: only before the start, only one source against itself, back
    to ``open`` is no move; an entry goes when its match starts or its line is no longer quoted. For the site's tape only: never archived, never read by pricing or settlement."""
    meet = _meetings(book, prev)
    before, after = _prices(prev, meet), _prices(book, meet)
    old = {k: m for m in (prev or {}).get("price_moves") or [] if isinstance(m, dict) and m.get("match")
           for k in [(m.get("t"), m["match"], meet(m), m.get("pid") or m.get("player") or m.get("key"), m.get("stat") or m.get("scope"), (m.get("team") or "") if m.get("t") == "fancy" else "", m.get("inn", 0), m.get("source"), m.get("kind"), float(m["line"]))]}
    out = []
    for k, (price, m) in after.items():
        st = parse_ts(m.get("start_utc"))
        if not st or st <= now or k not in before:
            continue
        was, had = before[k][0], old.get(k)
        opened = had["open"] if had else was
        if price == opened:
            continue
        out.append({**m, "open": opened, "price": price, "at": had["at"] if had and was == price else now.strftime("%Y-%m-%dT%H:%M:%SZ"), "n": (had["n"] if had else 0) + (was != price)})
    return public({"m": sorted(out, key=lambda m: (m["start_utc"], m["match"], m["at"]))})["m"]


SCHEDULE_START_DELTA = dt.timedelta(hours=12)  # books and the schedule often disagree on a start by hours (the join the pipeline's fixture match uses)


SCHEDULE_FMT = {"T20I": "T20", "List A": "ODI"}  # the schedule's names for the formats the lines are filed under


def one_day_row(x: dict, kind: str, fmt: str) -> None:
    """Refile a row wrongly called a Test as limited overs; a player's line then carries no innings (only a Test's does)."""
    x["fmt"] = fmt
    if kind == "lines":
        x.pop("inn", None)


def label_first_class(book: dict | None, fixtures: list[dict] | None) -> int:
    """File the lines of a match the schedule calls first-class under ``FC``, in place: the books and the pipeline only know "multi-day", and a first-class line filed as a Test never
    reaches its fixture (formats are never mixed). Only the schedule says which it is; the sides must be the same two and the start within the match (a day before to four after the
    first morning, since a book re-lists the match day by day). Returns how many rows were renamed."""
    first = []
    for f in fixtures or []:
        st = parse_ts(f.get("start_utc"))
        if f.get("format") == "FC" and st and f.get("team_a") and f.get("team_b"):
            first.append((frozenset((side_key(f["team_a"]), side_key(f["team_b"]))), st, f.get("gender") == "female"))
    limited = []  # the schedule's limited-overs matches: a "Test" row that sits exactly on one of them (and on no multi-day fixture) is that match
    multi = []
    for f in fixtures or []:
        st = parse_ts(f.get("start_utc"))
        if st and f.get("team_a") and f.get("team_b"):
            gender = match_gender(f["team_a"], f["team_b"], f.get("series"), f.get("gender"))
            xa, xb = scoped_sides(f["team_a"], f["team_b"], f.get("series"), gender)
            (multi if f.get("format") in ("Test", "FC") else limited).append((frozenset((side_key(xa), side_key(xb))), st, gender == "female", f.get("format")))
    n = 0
    for kind in ("lines", "fancy", "events"):
        for x in (book or {}).get(kind) or []:
            a, b = (re.split(r"\s+vs\s+", str(x.get("match") or ""), maxsplit=1, flags=re.I) + ["", ""])[:2]
            st = parse_ts(x.get("start_utc"))
            if x.get("fmt") != "Test" or not (a and b and st):
                continue
            comp = x.get("competition")
            if one_day(comp):
                one_day_row(x, kind, "ODI")
                n += 1
                continue
            female = match_gender(a, b, comp, x.get("gender")) == "female"
            a, b = scoped_sides(*youth_sides(a, b, comp), comp, "female" if female else "male")
            key = frozenset((side_key(a), side_key(b)))
            if any(female == w and same_pair(key, k) and -dt.timedelta(days=1) <= st - s <= dt.timedelta(days=4) for k, s, w in first):
                x["fmt"] = "FC"
                n += 1
            elif not any(female == w and same_pair(key, k) and -dt.timedelta(days=1) <= st - s <= dt.timedelta(days=4) for k, s, w, _ in multi):
                hit = {SCHEDULE_FMT.get(fm, fm) for k, s, w, fm in limited if female == w and same_pair(key, k) and abs(st - s) <= SCHEDULE_START_DELTA and fm}
                if len(hit) == 1 and hit <= {"T20", "ODI"}:  # a women's T20I the pipeline once filed under "Test" beside a men's series of the same names: it stayed a Test for six days
                    one_day_row(x, kind, hit.pop())
                    n += 1
    return n


def schedule_active(fixtures: list[dict] | None):
    """``row -> bool``: does the schedule say the match of this book row is still to be played or being played? Its status is the source's word and is anything but ``Completed``
    (a finished, abandoned or no-result match is ``Completed`` with the result in the row). A delay, a rain break or a resumed day then moves nothing: the match is kept until the
    source says it is over, not for a fixed number of hours. Sides are matched by ``same_pair`` and the women's marker (Ireland men and women share their names), the start by
    ``SCHEDULE_START_DELTA``."""
    open_ = []
    for f in fixtures or []:
        st = parse_ts(f.get("start_utc"))
        if f.get("status") == "Completed" or not st:
            continue
        open_.append((frozenset((side_key(f.get("team_a")), side_key(f.get("team_b")))), st, f.get("gender") == "female"))

    def active(row: dict) -> bool:
        a, b = (re.split(r"\s+vs\s+", str(row.get("match") or ""), maxsplit=1, flags=re.I) + ["", ""])[:2]
        st = parse_ts(row.get("start_utc"))
        if not (a and b and st):
            return False
        comp = row.get("competition")
        gender = match_gender(a, b, comp, row.get("gender"))
        a, b = scoped_sides(*youth_sides(a, b, comp), comp, gender)
        key, female = frozenset((side_key(a), side_key(b))), gender == "female"
        return any(same_pair(key, k) and female == w and abs(st - s) <= SCHEDULE_START_DELTA for k, s, w in open_)
    return active


def carry_started(book: dict, prev: dict | None, now: dt.datetime, ended: list | None = None, active=None) -> dict:
    """Keep matches that have started in the published file. Books stop pricing a match at the first ball, so the next pull would drop it and
    the site would lose the match mid-play (the live board, "so far" numbers and the lines they are read against). A match that began recently
    and has no rows of a kind in this pull keeps the previous pull's rows of that kind: the last pre-match prices. So does a match due to start within
    ``PRE_HOLD``: books suspend their player markets at the toss or while a start is delayed, the pull then has none, and without this the rows would be gone before the first
    ball (and with them the live score, which is read only for matches this file prices). A match further from its start is never revived, and a match is let go after ``LIVE_KEEP`` (``TEST_KEEP`` for a multi-day one). A Test that has a result goes ``RESULT_KEEP`` after it ended instead of
    after ``TEST_KEEP``; ``active`` (``schedule_active``) says the source still has the match to be played or in play: it is then kept up to ``TEST_KEEP`` whatever the format, so a long
    delay or a resumed day does not end it on the clock, and only the source's "Completed" (abandoned, no result, a result) lets it go on the usual 40 h; ``ended`` is ``cricket_site.testend.ended`` (match, start, end) from the archive, and a Test with no result yet (stumps, a rain day) keeps its 6 days.

    A Test is one match: books restamp ``start_utc`` each morning, so rows of the same pair within ``TEST_KEEP`` keep the earliest start
    (the first morning) and merge by player / stat / inn / line. A first-innings line is not dropped when a later day's pull only has the match total.

    Rows merge only within one meeting (``_meetings``): the next match of a series has its own prices.

    Player lines (limited-overs too) merge by player / stat / inn / line: books drop off at different times, so a post-start pull that still has
    one book must not wipe another book's closing line for the same match. Fancy rows merge by market / team / line / source the same way.
    Events still key by match (and start for limited overs). When the same player line is in both pulls, sources the new pull lacks are kept
    from the previous one (closing prices); prices the new pull still has win.
    """
    if not prev:
        return book
    prev = rescope_prev(prev)
    kinds = KINDS
    test_names, starts = _test_starts(prev, book)

    def restamp(row: dict) -> dict:
        row = dict(row)
        first = _first_start(row, starts)
        if first:
            row["start_utc"] = first[1]
        return row

    def is_test(row: dict) -> bool:
        return row.get("fmt") in MULTI_DAY or row.get("match") in test_names

    def alive(row: dict) -> bool:
        st = parse_ts(row.get("start_utc"))
        if not st or st > now + PRE_HOLD:
            return False
        if st > now:
            return True  # due to start within PRE_HOLD: what the books priced a pull ago stays until they price it again
        if active and active(row):
            return now < st + TEST_KEEP  # the source has not called it over: no clock but the backstop
        if not is_test(row):
            return now < st + LIVE_KEEP
        over = [end for m, start, end in ended or [] if m == row.get("match") and abs(start - st) < testend.TEST_WINDOW]  # the Test's result, if the archive has one
        return now < st + TEST_KEEP and not (over and testend.gone(min(over), now))

    def order(x: dict):
        line = x.get("line")
        return (x.get("start_utc") or "", x.get("match") or "", x.get("player") or "", x.get("stat") or x.get("key") or "", x.get("team") or "", x.get("inn", 0),
                line if isinstance(line, (int, float)) else 0.0)

    meet = _meetings(book, prev)

    def row_key(kind: str, x: dict):
        if kind == "lines":
            return _line_key(x), meet(x)
        if kind == "fancy":
            return _fancy_key(x), meet(x)
        return x.get("match") if is_test(x) else (x.get("match"), x.get("start_utc"))

    def merge_books(cur: dict, old: dict) -> dict:
        books = {(b.get("source"), b.get("kind")): b for b in cur.get("books") or []}
        for b in old.get("books") or []:
            k = (b.get("source"), b.get("kind"))
            if k not in books:
                books[k] = b
        kept = {k: old[k] for k in ("expected", "model_prob") if k in old and k not in cur}
        return {**cur, **kept, "books": [books[k] for k in sorted(books)]}

    out = dict(book)
    for kind in kinds:
        by: dict = {}
        for x in book.get(kind) or []:
            y = restamp(x)
            k = row_key(kind, y)
            by[k] = merge_books(y, by[k]) if kind == "lines" and k in by else y  # one line from two spellings of the match (``one_name``): both sets of books
        for x in prev.get(kind) or []:
            y = restamp(x)
            if not alive(y):
                continue
            if kind == "lines" and y.get("match") in test_names and y.get("fmt") not in MULTI_DAY:
                continue  # a leftover of a pull that filed this Test under another format (no fixture join, no "test" in the competition): its real lines are the Test ones, carried or re-priced
            k = row_key(kind, y)
            if k not in by:
                by[k] = y
            elif kind == "lines":
                by[k] = merge_books(by[k], y)
        out[kind] = sorted(by.values(), key=order)
    out["lines"] = linescope.scoped(out.get("lines") or [])  # carried rows too: a whole-match number never stays filed as an innings line
    # an event row summarises the match's lines. A started match with none left keeps it while the match is on (LIVE_KEEP): the live feed reads which matches the books price from these
    # rows, so a match priced only by an event row (top batter, say) would lose its score at the first ball. Past LIVE_KEEP it is a leftover (a finished Test the books still list, its
    # lines let go) with no format to say how long to keep it, and the data guard read it as a limited-overs match days old.
    have = {x.get("match") for k in ("lines", "fancy") for x in out.get(k) or []}
    out["events"] = [e for e in out.get("events") or [] if e.get("match") in have or not ((st := parse_ts(e.get("start_utc"))) and st + LIVE_KEEP <= now)]
    return public(out)


def one_name(docs: list) -> int:
    """One spelling per meeting across ``docs``, read in order (the previous file first, so a match keeps the name it was published under). Two books spell one match
    differently (the sides the other way round, "(W)" for "(Women)", "Keralam" for "Kerala"); rows merge by the match's name, so the second spelling was a second row of the
    same lines with the same books, and the site listed a bookmaker twice. Exact side keys and gender only, within ``SAME_START``: a senior and an under-age match of the
    same two states can start together. Rows are renamed in place (``match``, ``home`` / ``away``, ``team``); returns how many."""
    def sides_in(name) -> list[str]:
        p = re.split(r"\s+vs\s+", str(name or ""), maxsplit=1, flags=re.I)
        return [x.strip() for x in p] if len(p) == 2 else []

    rows = [x for doc in docs for kind in ("lines", "fancy", "events", "moves", "price_moves") for x in (doc or {}).get(kind) or []]
    rows.sort(key=lambda x: not WOMEN.search(str(x.get("match") or "")))  # stable: a name marked as the women's comes first, so a match never loses that mark
    seen: dict = defaultdict(list)  # (side keys, women) -> [(start, name)]
    n = 0
    for x in rows:
        parts, st = sides_in(x.get("match")), parse_ts(x.get("start_utc"))
        if not parts or not st:
            continue
        known = seen[(frozenset(map(side_key, parts)), match_gender(*parts, x.get("competition")))]
        name = next((m for a, m in known if abs(st - a) <= SAME_START), None)
        if name is None:
            known.append((st, x["match"]))
        elif name != x["match"]:
            to = {side_key(s): s for s in sides_in(name)}
            for field in ("home", "away", "team"):
                if x.get(field) and side_key(x[field]) in to:
                    x[field] = to[side_key(x[field])]
            x["match"] = name
            n += 1
    return n


def one_row(book: dict, prev: dict | None = None) -> int:
    """``one_name`` again over the finished file, then one row per line: a row healed from an older match file can bring a second spelling back after the first pass, and the
    site then lists the same bookmaker twice. The books of both rows are joined, and the row already there wins. Returns how many rows went."""
    one_name([prev, book])
    meet, gone = _meetings(book), 0
    for kind, key in (("lines", _line_key), ("fancy", _fancy_key)):
        by: dict = {}
        for x in book.get(kind) or []:
            k = (key(x), meet(x))
            if k not in by:
                by[k] = x
                continue
            gone += 1
            if kind == "lines":
                books = {(b.get("source"), b.get("kind")): b for b in [*(x.get("books") or []), *(by[k].get("books") or [])]}
                by[k] = {**by[k], "books": [books[s] for s in sorted(books, key=str)]}
        if kind in book:
            book[kind] = list(by.values())
    return gone


def map_to_schedule(docs: list, fixtures: list[dict]) -> list[dict]:
    """Rename a book's match to the schedule's own when it is that match under other names, and say what was renamed.

    ``docs``: book documents (``{"lines", "events", "fancy", "catalogue"}``) or bare lists of rows, changed in place. A row whose two sides do not name a scheduled match exactly
    (``cricket_site.sides.find_scheduled``: same start, gender agrees, both sides alike, one candidate only) but are one scheduled match, takes that match's names in its ``match``,
    ``home`` / ``away`` and ``team``. Everything downstream (the archive's fixture link, the site's props, the stop-gap builder) then sees one match, not a second fixture
    with a priced name. Anything uncertain is left alone. A multi-day match is priced day by day and keeps its names. Returns one entry per rename for the run's log."""
    sched = []
    for f in fixtures:
        st = parse_ts(f.get("start_utc"))
        if st and f.get("format") not in ("Test", "FC") and f.get("team_a") and f.get("team_b"):
            sched.append((f, f["team_a"], f["team_b"], st.timestamp(),
                          match_gender(f["team_a"], f["team_b"], f.get("series"), f.get("gender")) == "female"))
    if not sched:
        return []
    done: dict[tuple, tuple | None] = {}
    out: list[dict] = []

    def sides_of(x: dict) -> tuple[str, str]:
        if x.get("home") and x.get("away"):
            return x["home"], x["away"]
        p = re.split(r"\s+vs\s+", str(x.get("match") or ""), maxsplit=1, flags=re.I)
        return (p[0].strip(), p[1].strip()) if len(p) == 2 else ("", "")

    def fix(x: dict) -> None:
        a, b = sides_of(x)
        st = parse_ts(x.get("start_utc"))
        if not (a and b and st) or x.get("fmt") in MULTI_DAY:
            return
        comp = x.get("competition")
        book_a, book_b = a, b
        context = verified_event_context(a, b, comp, x.get("start_utc"), x.get("gender"))
        if context:
            a, b, comp = context
        gender = match_gender(a, b, comp, x.get("gender"))
        key = (a, b, x.get("start_utc"), comp, gender)
        if key not in done:
            f = find_scheduled(a, b, st.timestamp(), gender == "female", sched, comp)
            if f is None:
                done[key] = None
            else:
                fa, fb = f["team_a"], f["team_b"]
                xa, xb = scoped_sides(*youth_sides(a, b, comp), comp, gender)
                ya, yb = scoped_sides(fa, fb, f.get("series"), gender)
                if not context and (xa, xb) == (a, b) and same_pair(frozenset((side_key(a), side_key(b))), frozenset((side_key(fa), side_key(fb)))):
                    done[key] = None  # the exact join already links it ("(W)" / "Women", an alias): names are not churned
                else:
                    na, nb = (fa, fb) if alike(xa, ya) and alike(xb, yb) else (fb, fa)
                    done[key] = (na, nb)
                    out.append({"book": f"{book_a} vs {book_b}", "schedule": f"{na} vs {nb}", "start_utc": x.get("start_utc")})
        to = done[key]
        if not to:
            return
        x["match"] = f"{to[0]} vs {to[1]}"
        if x.get("home") and x.get("away"):
            x["home"], x["away"] = to
        if x.get("team") in (book_a, book_b):
            x["team"] = to[0] if x["team"] == book_a else to[1]

    for doc in docs:
        for rows in (doc.values() if isinstance(doc, dict) else [doc]):
            if isinstance(rows, list):
                for x in rows:
                    if isinstance(x, dict):
                        fix(x)
    return out
