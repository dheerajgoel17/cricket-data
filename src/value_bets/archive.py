"""Permanent archive of what the books priced for every match: ``value_bets/archive/YYYY-MM/<fixture id>.json``, one file per match, never deleted.

``book_lines.json`` carries a match for a day and a half after it starts and is then let go. The archive keeps the match's props for good, so a link to
the fixture keeps showing them, and the files are the start of a historical record. A file only grows: a later pull adds the lines it did not have, and
changes the price of a line already there only inside the last ``CLOSE`` before the start (the closing prices), so an hourly run does not rewrite every
file. Feed H also files ``catalogue``: every open market of a fetched match (mapped or not) as compact rows of name, player, line and both decimal
prices, so a later mapping can be pointed at a market we already stored. An empty catalogue is not written, so older files are not rewritten just to
add the key. The file name is the fixture id the site uses (``start date`` + team slugs, from the schedule when it lists the match).
When the schedule row is known, ``fixture`` also keeps ``match_id``, host-relative ``url``, and ``result`` so a scorecard can be rebuilt after the CSV carry drops.

Once a match is over its file also gets ``results``: ``[{pid, stat, value}]``, what each priced player actually did, as the site's live route settled it
(``settle``). They are only ever added, never changed, so an old fixture page needs neither the live feed nor any name matching to show how its lines went.
The run that first stores a Test's whole-match results also records ``settled_at`` (a field added once, never changed; other formats have none): when the Test was first
seen over, which is what lets it go from the lists a day later instead of after its 6 days (``cricket_site.testend``).

A file may also carry ``held_in_play``: ``{reason, held_on, lines, fancy, results}``, the records of lines first priced after their match had started (a Test re-listed between days
with prices that know the score) that were taken out of ``lines`` / ``fancy`` / ``results`` by hand and kept here, so nothing is lost and no reader (the site, ``settle``, the identity table,
``heal_book``) takes one for a pre-match price: they read the three named keys only. ``update`` carries it unchanged and never files one of its keys back as a line.

A Test's first-innings line (``inn``: 1, see ``booklines``) is a line of its own: the same player, stat and number as a match-total line is a different bet, so ``inn`` is
part of the key of a line and of its result (``{pid, stat, inn, value}``). A line or result with no ``inn`` is the whole match's, which is every one filed before the
field existed, and those files read and sort exactly as they did.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import time
import urllib.request
from pathlib import Path

from cricket_site.sides import (
    SAME_SIDE,
    WOMEN,
    match_gender,
    normalize_age,
    same_pair,
    scoped_sides,
    verified_event_context,
    youth_sides,
)
from cricket_site.wrap import unwrap as unwrap_data

from . import config
from .booklines import public
from .util import parse_ts

CLOSE = dt.timedelta(hours=3)  # prices are refreshed inside this window before the start: the last pull is the closing price
SAME = 14 * 3600  # seconds: books and the schedule disagree on kick-off by hours
KINDS = ("events", "lines", "fancy", "catalogue", "moves")
SHARED = ("match", "competition", "start_utc")  # carried once per file, not on every line


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")


def fixture_id(start: str, a: str, b: str) -> str:
    """The site's fixture id (``cricket_site.build.build_fixtures``): the start date and the two team names."""
    return f"{start[:10]}-{_slug(a)}-v-{_slug(b)}"




def team_key(n: str) -> str:
    """The site's ``teamKey``: case, "(W)" / "Women" / a trailing W, and punctuation ignored, and a side the books and the schedule name differently is one key (``SAME_SIDE`` in site/src/engine/util.js)."""
    k = re.sub(r"[^a-z0-9]", "", normalize_age(WOMEN.sub(" ", str(n or ""))).lower())
    return SAME_SIDE.get(k, k)


def _pair_key(a: str, b: str) -> frozenset[str]:
    # Public URL lookup keeps historical shorthand. New automatic joins need
    # scoped_sides() evidence before treating bare Central as the men's Stags.
    return frozenset("central" if WOMEN.sub(" ", n or "").strip().lower() == "central" else team_key(n) for n in (a, b))


def _sides(x: dict) -> tuple[str, str]:
    if x.get("home") and x.get("away"):
        return x["home"], x["away"]
    p = re.split(r"\s+vs\s+", str(x.get("match") or ""), maxsplit=1, flags=re.I)
    return (p[0], p[1]) if len(p) == 2 else ("", "")


def group(book: dict) -> list[dict]:
    """A pull's events, lines and fancy lines gathered per match: the same two sides, starts within 14 hours."""
    out: list[dict] = []
    for kind in KINDS:
        for x in book.get(kind, []):
            a, b = _sides(x)
            st = parse_ts(x.get("start_utc"))
            if not (a and b and st):
                continue
            comp = x.get("competition")
            context = verified_event_context(a, b, comp, x.get("start_utc"), x.get("gender"))
            if context:
                a, b, comp = context
            gender = match_gender(a, b, comp, x.get("gender"))
            ya, yb = scoped_sides(*youth_sides(a, b, comp), comp, gender, x.get("start_utc"))
            named = x.get("match") if not context and (ya, yb) == (a, b) else f"{ya} vs {yb}"  # "India" v "UAE" in the U19 Asia Cup is the U19 match, filed with it
            a, b = ya, yb
            k = _pair_key(a, b)
            g = next((g for g in out if g["gender"] == gender and same_pair(g["k"], k) and abs((g["start"] - st).total_seconds()) < SAME), None)
            if g is None:
                g = {"k": k, "gender": gender, "start": st, "match": named or f"{a} vs {b}", "start_utc": x["start_utc"], "competition": comp,
                     **{kind: [] for kind in KINDS}}
                out.append(g)
            elif not g["competition"] and x.get("competition"):
                g["competition"] = x["competition"]
            g[kind].append(x)
    return out


def _fixture(g: dict, fx_of: dict, schedule: list[dict]) -> dict | None:
    """The schedule row of this match: as the pipeline resolved it (names and aliases), else by the two team names and the start."""
    for kind in KINDS:
        for x in g[kind]:
            if (f := fx_of.get((x.get("match"), x.get("start_utc")))) and _fixture_gender(f) == g["gender"]:
                return f
    candidates = []
    for f in schedule:
        st = parse_ts(f.get("start_utc"))
        comp = f.get("series")
        gender = _fixture_gender(f)
        a, b = scoped_sides(f.get("team_a") or "", f.get("team_b") or "", comp, gender)
        if not st or gender != g["gender"] or not same_pair(_pair_key(a, b), g["k"]):
            continue
        gap = (g["start"] - st).total_seconds()
        # A multi-day match can be relisted each morning, but never before day one.
        days = {"Test": 6, "FC": 4}.get(f.get("format"), 0)
        if abs(gap) < 12 * 3600 or 0 <= gap < days * 86400:
            candidates.append((abs(gap), f))
    candidates.sort(key=lambda c: c[0])
    if candidates and (len(candidates) == 1 or candidates[0][0] < candidates[1][0]):
        return candidates[0][1]
    return None


def _fixture_gender(f: dict) -> str:
    return match_gender(f.get("team_a"), f.get("team_b"), f.get("series"), f.get("gender"))


def _archived_gender(old: dict) -> str:
    f = old.get("fixture") or {}
    a, b = _sides(old)
    return match_gender(f.get("a") or a, f.get("b") or b, old.get("competition") or f.get("series"), f.get("gender"))


def stamp_fixtures(root: Path, schedule: list[dict], since: str, now: dt.datetime | None = None) -> list[str]:
    """Give an archive file the schedule's match id once the source has one.

    A fixture is filed the first time a book prices it, which can be before the source's schedule carries its id (or
    the match at all): ``_fixture_record`` stamps the row it is handed, and that row can still have a blank
    ``match_id``/``url``, while a file filed before the schedule listed the match has no fixture record. Nothing
    re-stamps the file afterwards, and the schedule only lists a rolling window, so such a file keeps no score authority
    for life (405 of the 418 finished files on 2026-12-16). This fills the stamp from the schedule row for the same two
    sides and start, and only when exactly one row fits.
    """
    out: list[str] = []
    rows = [(parse_ts(f.get("start_utc")), f) for f in schedule or []]
    rows = [(t, f) for t, f in rows if t and str(f.get("match_id") or "").strip()]
    if not rows or not root.exists():
        return out
    stamp = (now or dt.datetime.now(dt.timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for path in sorted(root.glob("*/*.json")):
        if path.stem[:10] < since:
            continue
        d = _read(path)
        if not isinstance(d, dict):
            continue
        fx = d.get("fixture") or {}
        if fx.get("match_id") or fx.get("url"):
            continue
        st = parse_ts(fx.get("start") or d.get("start_utc"))
        a, b = fx.get("a") or d.get("a") or "", fx.get("b") or d.get("b") or ""
        if not (a and b):
            a, b = _sides(d)
        if not st or not a or not b:
            continue
        pair = frozenset((team_key(a), team_key(b)))
        gender = _archived_gender(d)
        hits = [f for t, f in rows
                if same_pair(pair, frozenset((team_key(f.get("team_a") or ""), team_key(f.get("team_b") or ""))))
                and abs((t - st).total_seconds()) < 12 * 3600 and _fixture_gender(f) == gender]
        if len(hits) != 1:
            continue
        f = hits[0]
        if fx:
            fx["match_id"] = str(f["match_id"]).strip()
            if str(f.get("url") or "").strip():
                fx["url"] = str(f["url"]).strip()
            d["fixture"] = fx
        else:  # filed before the schedule had the match: take the whole identity from the one matching row
            d["fixture"] = _fixture_record(f, path.stem, d)
        d["updated"] = stamp
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(d, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        tmp.replace(path)
        out.append(path.stem)
    return out


def _fixture_record(f: dict, fid: str, old: dict | None = None) -> dict:
    """Schedule identity for this archive file. ``match_id`` / ``url`` / ``result`` are stamped once so a
    finished match keeps a score authority after the CSV carry drops the schedule row."""
    prev = (old or {}).get("fixture") or {}
    out = {"id": fid, "start": f["start_utc"], "fmt": f.get("format", ""), "gender": f.get("gender", ""),
           "a": f["team_a"], "b": f["team_b"], "venue": f.get("venue", ""), "series": f.get("series", "")}
    mid = str(f.get("match_id") or prev.get("match_id") or "").strip()
    url = str(f.get("url") or prev.get("url") or "").strip()
    result = str(f.get("result") or prev.get("result") or "").strip()
    if mid:
        out["match_id"] = mid
    if url:
        out["url"] = url
    if result:
        out["result"] = result
    return out


def _slim(line: dict) -> dict:
    return {k: v for k, v in line.items() if k not in SHARED}


KEY = {
    "lines": lambda x: (x["pid"], x["stat"], x.get("inn", 0), x["line"]),
    "events": lambda x: (x.get("match"), x.get("start_utc")),
    "fancy": lambda x: (x.get("key"), x.get("scope"), x.get("team") or "", x.get("inn", 0), x.get("line"), x.get("source"), x.get("kind")),
    "catalogue": lambda x: (x.get("name"), x.get("player") or "", x.get("team") or "", x.get("line") or 0, x.get("source") or ""),
    "moves": lambda x: (x.get("t"), x.get("pid") or x.get("key"), x.get("stat") or x.get("scope"), x.get("team") or "", x.get("inn", 0), x.get("source"), x.get("kind")),
}
ORDER = {
    "lines": lambda x: (x.get("player") or "", x["stat"], x.get("inn", 0), x["line"]),
    "events": lambda x: (x.get("match") or "", x.get("start_utc") or ""),
    "fancy": lambda x: (x.get("key") or "", x.get("scope") or "", x.get("team") or "", x.get("inn", 0), x.get("line") or 0, x.get("source") or ""),
    "catalogue": lambda x: (x.get("name") or "", x.get("player") or "", x.get("team") or "", x.get("line") or 0, x.get("source") or ""),
    "moves": lambda x: (x.get("at") or "", x.get("pid") or x.get("key") or "", x.get("source") or ""),
}


def _combine(kind: str, old: dict, new: dict, refresh: bool) -> dict:
    """The same line / event / fancy line seen again: what the old one had stays; the new prices replace the old only when ``refresh``."""
    if kind == "lines":
        books = {(b["source"], b["kind"]): b for b in old["books"]}
        for b in new["books"]:
            if refresh or (b["source"], b["kind"]) not in books:
                books[(b["source"], b["kind"])] = b
        return {**({**old, **new} if refresh else {**new, **old}), "books": [books[k] for k in sorted(books)]}  # a field the old line lacked (``book_name``) is added, never taken away
    if kind == "events":
        return {**(new if refresh else old), "markets": sorted({*old.get("markets", []), *new.get("markets", [])}),
                "sources": sorted({*old.get("sources", []), *new.get("sources", [])}), "n": max(old.get("n", 0), new.get("n", 0))}
    if kind == "moves":
        return new  # the latest word on a source's line: ``open`` stays the first line seen, ``n`` counts every move
    return new if refresh else old


def _merge(kind: str, old: list[dict], new: list[dict], refresh: bool) -> list[dict]:
    items = {KEY[kind](x): x for x in old}
    for x in new:
        k = KEY[kind](x)
        items[k] = _combine(kind, items[k], x, refresh) if k in items else x
    return sorted(items.values(), key=ORDER[kind])


def scoped_lines(lines: list[dict]) -> list[dict]:
    """A file's lines without the first-innings copies of a book's whole-match line: before "Match Runs" kept its scope it was also filed as innings 1, and the archive only grows,
    so the copy is skipped on read. A copy is a first-innings line at 80% or more of the lowest whole-match number that each of its books has for the same player and stat
    (a real innings line sits far below the match's; the whole-match number may have moved since the copy was filed). Mirrored in ``lines.js``."""
    low: dict[tuple, float] = {}
    for x in lines:
        if x.get("whole"):
            for b in x.get("books") or []:
                key = (x.get("pid"), x.get("stat"), b.get("source"))
                low[key] = min(low.get(key, x["line"]), x["line"])

    def copy(x: dict) -> bool:
        books = x.get("books") or []
        keys = [(x.get("pid"), x.get("stat"), b.get("source")) for b in books]
        return x.get("inn") == 1 and bool(books) and all(k in low and x["line"] >= 0.8 * low[k] for k in keys)

    return [x for x in lines if not copy(x)]


def _read(path: Path) -> dict | None:
    """The file, or None if there is none. An unreadable one raises: it is left as it is, never overwritten."""
    if not path.exists():
        return None
    d = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(d, dict):
        raise ValueError("not a match file")
    return d


def _held_keys(old: dict | None) -> dict[str, set]:
    """The keys of what ``held_in_play`` holds, by kind (empty when the file has none)."""
    h = (old or {}).get("held_in_play") or {}
    return {k: {KEY[k](x) for x in h.get(k) or [] if isinstance(x, dict)} for k in ("lines", "fancy")} if h else {}


def update(root: Path, book: dict, now: dt.datetime, fx_of: dict | None = None, schedule: list[dict] | None = None, force: bool = False) -> tuple[list[str], list[str]]:
    """Archive one pull of ``book_lines`` (before ``carry_started`` adds the old rows back). Returns (ids written, ids left alone because unreadable).

    ``fx_of`` maps (match, start_utc) to the schedule row the pipeline resolved; ``schedule`` is the fallback. ``force`` refreshes prices whatever the time."""
    written, bad = [], []
    for g in group(book):
        f = _fixture(g, fx_of or {}, schedule or [])
        a, b = (f["team_a"], f["team_b"]) if f else _sides({"match": g["match"]})
        fid = fixture_id(f["start_utc"] if f else g["start_utc"], a, b)
        path = root / fid[:7] / f"{fid}.json"
        try:
            old = _read(path)
            if old is not None and _archived_gender(old) != g["gender"]:
                # An old unlabeled fixture may share this date/side slug. Keep
                # both files and never append the other side's markets to it.
                tag = "Women" if g["gender"] == "female" else "Men"
                fid = fixture_id(f["start_utc"] if f else g["start_utc"], f"{a} {tag}", f"{b} {tag}")
                path = root / fid[:7] / f"{fid}.json"
                old = _read(path)
                if old is not None and _archived_gender(old) != g["gender"]:
                    bad.append(fid)
                    continue
        except (ValueError, OSError):
            bad.append(fid)
            continue
        refresh = force or g["start"] - CLOSE <= now
        held = _held_keys(old)
        if held:  # a line a past clean-up moved to ``held_in_play`` is never filed back as a price
            g = {**g, **{k: [x for x in g[k] if KEY[k](x) not in held[k]] for k in ("lines", "fancy")}}
        new = {"id": fid, "match": (old or g)["match"], "competition": (old or {}).get("competition") or g["competition"], "start_utc": (old or g)["start_utc"],
               "fixture": _fixture_record(f, fid, old) if f else (old or {}).get("fixture"),
               "first_seen": (old or {}).get("first_seen") or now.strftime("%Y-%m-%dT%H:%M:%SZ"),
               **{k: _merge(k, (old or {}).get(k, []), [_slim(x) if k == "lines" else x for x in g[k]], refresh) for k in KINDS},
               **({"results": old["results"]} if (old or {}).get("results") else {}),  # stored by ``settle``, never touched here
               **({"held_in_play": old["held_in_play"]} if (old or {}).get("held_in_play") else {}),  # set aside by hand, carried as it is
               **({"archive_sources": old["archive_sources"]} if (old or {}).get("archive_sources") else {}),
               **({"fixture_repair_evidence": old["fixture_repair_evidence"]} if (old or {}).get("fixture_repair_evidence") else {}),
               **({"settled_at": old["settled_at"]} if (old or {}).get("settled_at") else {})}
        for k in ("catalogue", "moves"):
            if not new.get(k) and not (old or {}).get(k):
                new.pop(k, None)  # do not rewrite every older file just to add an empty key
        if old is not None and {k: v for k, v in new.items() if k != "updated"} == {k: v for k, v in old.items() if k != "updated"}:
            continue
        new["updated"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(public(new), separators=(",", ":")), encoding="utf-8")
        tmp.replace(path)
        written.append(fid)
    return written, bad


def scheduled_wanted(schedule: list[dict] | None, now: dt.datetime) -> list[dict]:
    """The matches the schedule has still to be played or in play (its status is not ``Completed``) that began no longer ago than a Test is kept or start within ``PRE_HOLD``: wanted whether
    or not the book file lists them, because the file can lose a match (books pull their markets, a delay) that the source still has on."""
    from .booklines import PRE_HOLD, TEST_KEEP
    out = []
    for f in schedule or []:
        st = parse_ts(f.get("start_utc"))
        if f.get("status") == "Completed" or not st or st > now + PRE_HOLD or now >= st + TEST_KEEP:
            continue
        gender, comp = _fixture_gender(f), f.get("series")
        a, b = scoped_sides(f.get("team_a") or "", f.get("team_b") or "", comp, gender)
        out.append({"k": _pair_key(a, b), "gender": gender, "start": st, "match": f"{f.get('team_a')} vs {f.get('team_b')}",
                    "start_utc": f["start_utc"], "competition": f.get("series"), "scheduled": True})
    return out


def _wanted_matches(book: dict, extra: list[dict] | None = None) -> list[dict]:
    """Unique (sides, start) pairs still listed in the published book file, then those the schedule still has on (``scheduled_wanted``)."""
    out: list[dict] = list(extra or [])
    for kind in ("events", "lines", "fancy"):
        for x in book.get(kind) or []:
            a, b = _sides(x)
            st = parse_ts(x.get("start_utc"))
            if not (a and b and st):
                continue
            comp = x.get("competition")
            context = verified_event_context(a, b, comp, x.get("start_utc"), x.get("gender"))
            if context:
                a, b, comp = context
            gender = match_gender(a, b, comp, x.get("gender"))
            ya, yb = scoped_sides(*youth_sides(a, b, comp), comp, gender, x.get("start_utc"))
            named = x.get("match") if not context and (ya, yb) == (a, b) else f"{ya} vs {yb}"  # "India" v "UAE" in the U19 Asia Cup is the U19 match, filed with it
            a, b = ya, yb
            k = _pair_key(a, b)
            if any(g.get("gender", gender) == gender and same_pair(g["k"], k) and abs((g["start"] - st).total_seconds()) < SAME for g in out):
                continue
            out.append({"k": k, "gender": gender, "start": st, "match": named or f"{a} vs {b}",
                        "start_utc": x["start_utc"], "competition": x.get("competition")})
    return out


def _prev_from_archive(book: dict, root: Path, extra: list[dict] | None = None) -> dict:
    """Archive rows for matches still in ``book``, shaped like a previous ``book_lines`` pull (lines get match/start back)."""
    wanted = _wanted_matches(book, extra)
    prev: dict = {"events": [], "lines": [], "fancy": []}
    if not wanted or not root.exists():
        return prev
    for path in sorted(root.glob("*/*.json")):
        try:
            d = _read(path)
        except (ValueError, OSError):
            continue
        if not d:
            continue
        g = next((g for g in wanted if _same_match(d, g["k"], g["start"])), None)
        if not g:
            continue
        # a match the schedule has on is stamped with the schedule's start: the archive keeps the first start a book gave, which can be hours off (a delayed or re-timed match)
        shared = {"match": d.get("match") or g["match"], "competition": d.get("competition") or g.get("competition"),
                  "start_utc": g["start_utc"] if g.get("scheduled") else d.get("start_utc") or g["start_utc"]}
        prev["events"].extend(d.get("events") or [])
        prev["fancy"].extend(d.get("fancy") or [])
        prev["lines"].extend([{**shared, **ln} for ln in scoped_lines(d.get("lines") or [])])
    return prev



def prune_settled_book(book: dict, root: Path, now: dt.datetime, active=None) -> dict:
    """Do not publish expired short-format prices for a fixture with final results.

    The live schedule rolls forward, but verified fixture links and settlement
    survive in the archive. Match on kickoff, both sides and gender, never the
    team names alone: a rematch can already be priced. Only the current snapshot
    is filtered; the archive and chart moves are not modified.
    """
    from .booklines import LIVE_KEEP

    settled_by_date: dict = {}

    def keep(row: dict) -> bool:
        st = parse_ts(row.get("start_utc"))
        if not st or st + LIVE_KEEP > now or (active and active(row)):
            return True
        a, b = _sides(row)
        if not (a and b):
            return True
        date = st.astimezone(dt.timezone.utc).date().isoformat()
        if date not in settled_by_date:
            fixtures = []
            for path in (root / date[:7]).glob(f"{date}-*.json"):
                try:
                    record = _read(path)
                    f = (record or {}).get("fixture") or {}
                    if f.get("fmt") not in {"T20", "ODI", "T10", "List A"} or not any(
                        not x.get("inn") for x in record.get("results") or []
                    ):
                        continue
                    start = parse_ts(f.get("start"))
                    if start and f.get("a") and f.get("b") and f.get("gender") in {"female", "male"}:
                        fixtures.append((start, _pair_key(f["a"], f["b"]), f["gender"]))
                except (OSError, ValueError):
                    continue
            settled_by_date[date] = fixtures
        comp = row.get("competition")
        context = verified_event_context(a, b, comp, row.get("start_utc"), row.get("gender"))
        if context:
            a, b, comp = context
        gender = match_gender(a, b, comp, row.get("gender"))
        pair = _pair_key(*scoped_sides(*youth_sides(a, b, comp), comp, gender, row.get("start_utc")))
        return not any(st == start and gender == sex and same_pair(pair, sides)
                       for start, sides, sex in settled_by_date[date])

    return {**book, **{kind: [row for row in book[kind] if keep(row)]
                       for kind in ("events", "lines", "fancy") if kind in book}}

def heal_book(book: dict, root: Path, now: dt.datetime, ended: list | None = None, schedule: list[dict] | None = None, active=None) -> dict:
    """Re-add closing lines and fancy a partial post-start pull wiped, from the permanent archive.

    Only matches still listed in ``book`` (or that ``schedule`` still has on: a match the file lost while the source has it in play) and still in the carry window are healed (finished matches that left the
    file stay out). Uses ``booklines.carry_started`` so the same merge rules apply: missing player/stat/lines come
    back, and book sources a line still has in the archive but not in the published file are added without
    overwriting prices the published file still carries.
    """
    from .booklines import (
        carry_started,  # late: archive is imported by the pipeline before booklines finishes loading
        label_first_class,
    )

    prev = _prev_from_archive(book, root, scheduled_wanted(schedule, now))
    if not any(prev.get(k) for k in ("events", "lines", "fancy")):
        return book
    label_first_class(prev, schedule)  # archive rows once filed under "Test" for a limited-overs match must not keep it for six days
    return carry_started(book, prev, now, ended, active)


def own_meeting_only(book: dict, root: Path, now: dt.datetime) -> tuple[dict, int]:
    """``book`` without what one meeting of two sides took from another: ``(book, how many prices and line moves went)``. A started match loses a price its own match file never had and
    another meeting's did; a line move goes when only another meeting ever quoted its opening line (a coming match included). Limited overs only (a multi-day match is listed again day
    by day), and only a market this meeting's own file records is judged: a file found by name can hold nothing of it (another team of the same name)."""
    from .booklines import MULTI_DAY, SAME_START, TEST_KEEP  # late, as in ``heal_book``

    names = {x.get("match") for kind in ("lines", "fancy", "moves") for x in book.get(kind) or []}
    files: dict[str, list] = {}
    for path in root.glob("*/*.json"):
        try:
            d = _read(path)
        except (ValueError, OSError):
            continue
        st = parse_ts(d.get("start_utc")) if d and d.get("match") in names else None
        if st:
            files.setdefault(d["match"], []).append((st, d))
    long_form = [(x.get("match"), parse_ts(x.get("start_utc"))) for x in book.get("lines") or [] if x.get("fmt") in MULTI_DAY]

    def meetings(row: dict) -> tuple[list, list] | None:
        """(this meeting's files, other meetings' files), or None when the row cannot be judged."""
        st = parse_ts(row.get("start_utc"))
        if not st or row.get("fmt") in MULTI_DAY or any(m == row.get("match") and t and abs(t - st) <= TEST_KEEP for m, t in long_form):
            return None
        near = [(t, d) for t, d in files.get(row.get("match"), []) if abs(t - st) <= TEST_KEEP]
        if any((d.get("fixture") or {}).get("fmt") in MULTI_DAY or any(x.get("fmt") in MULTI_DAY for x in d.get("lines") or []) for _, d in near):
            return None
        own = [d for t, d in near if abs(t - st) <= SAME_START]
        other = [d for t, d in near if abs(t - st) > SAME_START]
        return (own, other) if own and other else None

    def line_of(x: dict, line) -> tuple:
        return (x.get("pid"), x.get("stat"), x.get("inn", 0), line)

    def fancy_of(x: dict, line) -> tuple:
        return (x.get("key"), x.get("scope"), x.get("team") or "", x.get("inn", 0), line, x.get("source"), x.get("kind"))

    def priced(docs: list, row: dict, line) -> set:
        """The (source, kind) pairs ``docs`` have on this player line."""
        return {(b.get("source"), b.get("kind")) for d in docs for y in d.get("lines") or [] if line_of(y, y.get("line")) == line_of(row, line) for b in y.get("books") or []}

    def fancied(docs: list, row: dict, line) -> bool:
        return any(fancy_of(y, y.get("line")) == fancy_of(row, line) for d in docs for y in d.get("fancy") or [])

    def recorded(docs: list, row: dict) -> bool:
        if row.get("key"):
            return any((y.get("key"), y.get("scope"), y.get("team") or "") == (row.get("key"), row.get("scope"), row.get("team") or "") for d in docs for y in d.get("fancy") or [])
        return any((y.get("pid"), y.get("stat")) == (row.get("pid"), row.get("stat")) for d in docs for y in d.get("lines") or [])

    def started(row: dict) -> bool:
        st = parse_ts(row.get("start_utc"))
        return bool(st) and st <= now

    out, gone = dict(book), 0
    lines, fancy, moves = [], [], []
    for x in book.get("lines") or []:
        found = meetings(x) if started(x) else None
        if found and recorded(found[0], x):
            alien = priced(found[1], x, x.get("line")) - priced(found[0], x, x.get("line"))
            books = [b for b in x["books"] if (b.get("source"), b.get("kind")) not in alien]
            gone += len(x["books"]) - len(books)
            if not books:
                continue
            x = {**x, "books": books}
        lines.append(x)
    for x in book.get("fancy") or []:
        found = meetings(x) if started(x) else None
        if found and recorded(found[0], x) and not fancied(found[0], x, x.get("line")) and fancied(found[1], x, x.get("line")):
            gone += 1
            continue
        fancy.append(x)
    for m in book.get("moves") or []:
        found = meetings(m)
        if found and recorded(found[0], m):
            mine, theirs = ((fancied(docs, m, m.get("open")) if m.get("t") == "fancy" else (m.get("source"), m.get("kind")) in priced(docs, m, m.get("open"))) for docs in found)
            if theirs and not mine:
                gone += 1
                continue
        moves.append(m)
    for kind, kept in (("lines", lines), ("fancy", fancy), ("moves", moves)):
        if kind in book:
            out[kind] = kept
    return out, gone


def book_names(root: Path, *books: dict) -> dict[str, str]:
    """{player id: the name the books use} for every player the archive and the given book files know by exactly one such name (two spellings: left out)."""
    seen: dict[str, set[str]] = {}
    docs = [*books]
    for f in sorted(root.glob("*/*.json")):
        try:
            docs.append(_read(f) or {})
        except (ValueError, OSError):
            pass
    for d in docs:
        for ln in d.get("lines", []):
            if ln.get("pid") and ln.get("book_name"):
                seen.setdefault(ln["pid"], set()).add(ln["book_name"])
    return {p: next(iter(n)) for p, n in seen.items() if len(n) == 1}


def backfill(root: Path, *books: dict) -> list[str]:
    """Add ``book_name`` to archived lines that were filed before the field existed, from the name the books use for that player on other lines.
    Only ever adds a field: no line, price or file is removed or changed. Returns the ids of the files that gained names."""
    names = book_names(root, *books)
    changed = []
    for f in sorted(root.glob("*/*.json")):
        try:
            d = _read(f)
        except (ValueError, OSError):
            continue  # an unreadable file is left alone
        todo = [ln for ln in (d or {}).get("lines", []) if not ln.get("book_name") and ln.get("pid") in names]
        if not todo:
            continue
        for ln in todo:
            ln["book_name"] = names[ln["pid"]]
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(public(d), separators=(",", ":")), encoding="utf-8")
        tmp.replace(f)
        changed.append(d["id"])
    return changed


def match_results(m: dict) -> dict[tuple[str, str, int], int | float]:
    """{(pid, stat, inn): value} (``inn`` 0 for the whole match) for the lines of a live match that are settled for good: the site's live route marks each priced line with
    its value and state, and a ``final`` state in a ``final`` match is a result. So is a ``final`` innings line (``inn`` set) in a match still being played: the innings is
    over once the side's next one has begun, and what a batter made in it cannot change. A player ruled out of the XI has no value; one whose lines disagree on it (never
    expected) is left out."""
    seen: dict[tuple[str, str, int], set] = {}
    for x in m.get("lines") or []:
        inn = x.get("inn") or 0
        if (m.get("status") == "final" or inn) and x.get("state") == "final" and x.get("value") is not None and not x.get("notInXI") and x.get("pid") and x.get("stat"):
            seen.setdefault((x["pid"], x["stat"], inn), set()).add(x["value"])
    return {k: next(iter(v)) for k, v in seen.items() if len(v) == 1}


def _same_match(d: dict, keys: frozenset, start: dt.datetime) -> bool:
    """Is this archive file the match between these two sides (``team_key``s) that started at ``start``?"""
    st = parse_ts(d.get("start_utc"))
    if not st or abs((st - start).total_seconds()) >= SAME:
        return False
    f = d.get("fixture") or {}
    return keys in (frozenset(team_key(x) for x in _sides({"match": d.get("match")})), frozenset((team_key(f.get("a")), team_key(f.get("b")))))


def settle(root: Path, bodies: list[dict], now: dt.datetime) -> tuple[list[str], list[str]]:
    """Store what finished matches decided: add ``results`` to the archive file of every match the live route (``/api/live``) reports as final.
    Takes the route's body read more than once, some time apart, and keeps only the values every read agrees on, so a card a few seconds behind the final ball is
    never written down. A file only gains results: a (player, stat, innings) already there is never changed, one that was missing is added later. Results are kept for lines
    the archive priced only. Returns (ids written, ids left alone because unreadable)."""
    written, bad = [], []
    if not bodies:
        return written, bad
    for m in bodies[0].get("matches") or []:
        got = match_results(m)
        for body in bodies[1:]:
            twin = next((x for x in body.get("matches") or [] if x.get("id") == m.get("id")), {})
            theirs = match_results(twin)
            got = {k: v for k, v in got.items() if k in theirs and theirs[k] == v}
        keys = frozenset(team_key(t.get("name")) for t in m.get("teams") or [])
        start = parse_ts(m.get("start"))
        if not got or len(keys) != 2 or not start:
            continue
        months = {(start + dt.timedelta(days=d)).strftime("%Y-%m") for d in (-1, 0, 1)}
        for path in sorted(p for mo in months for p in (root / mo).glob("*.json")):
            try:
                d = _read(path)
            except (ValueError, OSError):
                bad.append(path.stem)
                continue
            if not d or not _same_match(d, keys, start):
                continue
            priced = {(x["pid"], x["stat"], x.get("inn", 0)) for x in d.get("lines", [])}
            have = {(r["pid"], r["stat"], r.get("inn", 0)) for r in d.get("results", [])}
            add = [{"pid": p, "stat": s, **({"inn": i} if i else {}), "value": v} for (p, s, i), v in sorted(got.items()) if (p, s, i) in priced and (p, s, i) not in have]
            if not add:
                continue
            # the first time a Test's whole-match results are stored: it was first seen over now (its innings results are stored while it is still being played, and a file that had
            # the whole match's results before this field existed is left without one: its end is estimated, see ``cricket_site.testend.end_of``)
            whole = [r for r in add if not r.get("inn")]
            if whole and any(x.get("fmt") in ("Test", "FC") for x in d.get("lines", [])) and not any(not r.get("inn") for r in d.get("results", [])) and not d.get("settled_at"):
                d["settled_at"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
            d["results"] = sorted([*d.get("results", []), *add], key=lambda r: (r["pid"], r["stat"], r.get("inn", 0)))
            d["updated"] = now.strftime("%Y-%m-%dT%H:%M:%SZ")
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(public(d), separators=(",", ":")), encoding="utf-8")
            tmp.replace(path)
            written.append(d["id"])
    return written, bad


def _plain(doc):
    """Unwrap a live body when DATA_WRAP_KEY is set; a still-wrapped dict has no matches list."""
    secret = os.environ.get("DATA_WRAP_KEY", "").strip()
    out = unwrap_data(doc, secret)
    if isinstance(out, dict) and out.get("v") == 1 and "ct" in out:
        raise ValueError("wrapped live body")
    return out


def _read_body(src: str) -> dict:
    """The live route's body from a URL or a file."""
    if re.match(r"https?://", src):
        req = urllib.request.Request(src, headers={"user-agent": "cricket-props-hub-archive/1", "accept": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return _plain(json.load(r))
    return _plain(json.loads(Path(src).read_text(encoding="utf-8")))


def main(argv: list[str] | None = None, sleep=time.sleep) -> int:
    """Archive the matches in a book file as they are (the one-off start of the archive, or a rebuild from an old copy of the file).
    With --backfill-book-names it only adds the books' names to archived lines that lack them. With --results URL_OR_FILE it adds the results of finished matches
    (read from the site's live route, twice, --again seconds apart) to their files."""
    ap = argparse.ArgumentParser(description=main.__doc__)
    ap.add_argument("--book", default=str(config.OUT / "book_lines.json"))
    ap.add_argument("--schedule", default=str(config.DATA_REPO / "data" / "fixtures" / "upcoming.csv"))
    ap.add_argument("--backfill-book-names", action="store_true")
    ap.add_argument("--results", metavar="URL_OR_FILE")
    ap.add_argument("--again", type=float, default=60.0, help="seconds between the two reads of the live route (--results)")
    a = ap.parse_args(argv)
    if a.results:
        try:
            first = _read_body(a.results)
            if any(match_results(m) for m in first.get("matches") or []):  # something is settled for good: read it again to be sure
                sleep(a.again if a.results.startswith("http") else 0)
                bodies = [first, _read_body(a.results)]
            else:
                bodies = []
        except (OSError, ValueError) as e:  # the route being down must not fail the hourly run: the next one tries again
            print(f"::warning::live route not read ({type(e).__name__}); no results stored")
            return 0
        wrote, bad = settle(config.ARCHIVE, bodies, dt.datetime.now(dt.timezone.utc))
        print(json.dumps({"results_written": wrote, "unreadable": bad}))
        return 0
    if a.backfill_book_names:
        book = json.loads(Path(a.book).read_text(encoding="utf-8")) if Path(a.book).exists() else {}
        print(json.dumps({"filled": backfill(config.ARCHIVE, book)}))
        return 0
    sched = []
    if Path(a.schedule).exists():
        with open(a.schedule, encoding="utf-8", newline="") as fh:
            sched = list(csv.DictReader(fh))
    wrote, bad = update(config.ARCHIVE, json.loads(Path(a.book).read_text(encoding="utf-8")), dt.datetime.now(dt.timezone.utc), None, sched, force=True)
    print(json.dumps({"written": wrote, "unreadable": bad}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
