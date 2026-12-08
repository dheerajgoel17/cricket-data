"""Incremental backfill of matches Base will never have, from Source A.

Two kinds of task live in one persistent queue (``data/state/backfill_queue.json``):

* ``cricsheet_missing``: every match on $BASE_DATA_URL/missing/;
* ``cricsheet_withheld``: Afghanistan men's matches, enumerated from Source A's own sitemap;
* ``cricsheet_missing`` too: the history of every youth side (``enumerate_youth_history``).

Sides that play soon and have little history stored are taken first (``prioritize_upcoming``).

Each run takes a small batch, looks every task up with ``crex_lookup.find_match`` (strict date /
team / format confirmation on the rendered page) and saves what it finds. The outcome of a task is
always one of:

* ``done``: the match was found, confirmed and **written to disk**;
* ``not_found``: Source A was checked (candidates rendered and rejected, or none plausible in the
  sitemap) and the reason is recorded; it is never retried;
* ``already_in_cricsheet``: Base now has the match, nothing to scrape;
* ``failed``: network/render trouble; retried up to ``max_retries`` times, then parked.
"""
from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field, replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from .crex_lookup import (
    NATIONS,
    LookupResult,
    code_is,
    code_plausible,
    confirm,
    fetch_record,
    find_match,
    parse_match_page,
)
from .crex_sitemap import CREXSitemapIndex, MatchEntry, season_years
from .hosts import rel
from .permanent_matches import MissingMatch, fetch_cricsheet_missing_matches

Category = Literal["cricsheet_missing", "cricsheet_withheld"]

# The sitemap stamps upcoming and live matches with the time it was refreshed: nothing stamped this recently is enumerated
# (the recent-match scraper owns those hours), and a page that turned out not to be finished waits this long before it is tried again.
RECENT = timedelta(hours=6)
DEFER_FOR = timedelta(hours=12)


def _too_recent(entry: MatchEntry, now: datetime | None = None) -> bool:
    """Is the sitemap's own stamp for this match under ``RECENT`` old (or in the future)?"""
    if not entry.lastmod:
        return False
    try:
        stamp = datetime.fromisoformat(entry.lastmod)
    except ValueError:
        return False
    if stamp.tzinfo is None:
        return False
    return (now or datetime.now(timezone.utc)) - stamp < RECENT

# Competition slugs Source A would use for the Afghanistan Premier League (none exist in its sitemap today).
WITHHELD_COMPETITION_PATTERN = re.compile(r"afghanistan-premier-league")


@dataclass
class BackfillTask:
    """A single match to backfill."""
    date: str
    team_a: str
    team_b: str
    match_type: str
    gender: str
    category: Category
    attempts: int = 0
    last_attempt: str | None = None
    last_error: str | None = None
    crex_url: str | None = None  # known Source A page (Afghanistan tasks come from the sitemap)
    rejected_ids: list[str] = field(default_factory=list)  # candidate pages already ruled out
    names_from_page: bool = False  # the sitemap slug only has codes: the page's own team names stand in for the task's

    def key(self) -> str:
        return f"{self.date}-{self.team_a}-{self.team_b}"


def _task_from_json(d: dict) -> BackfillTask:
    known = BackfillTask.__dataclass_fields__
    return BackfillTask(**{k: v for k, v in d.items() if k in known})


@dataclass
class BackfillQueue:
    """Persistent queue. Saved to data/state/backfill_queue.json and carried between runs."""
    pending: list[BackfillTask] = field(default_factory=list)
    in_progress: list[BackfillTask] = field(default_factory=list)
    done: list[dict] = field(default_factory=list)  # {key, match_id, crex_url, saved_at}
    failed: list[BackfillTask] = field(default_factory=list)
    not_found: list[dict] = field(default_factory=list)  # {key, reason, checked, checked_at}
    already_in_cricsheet: list[dict] = field(default_factory=list)
    afghanistan_enumerated_at: str | None = None
    deferred: dict[str, str] = field(default_factory=dict)  # task key -> when its page was found not finished; not queued again for DEFER_FOR
    max_retries: int = 3
    batch_size: int = 5
    delay_between_requests: float = 5.0

    # ---- persistence ----------------------------------------------------------------------------
    @classmethod
    def load(cls, path: Path) -> BackfillQueue:
        if not path.exists():
            return cls()
        data = json.loads(path.read_text(encoding="utf-8"))
        q = cls(
            pending=[_task_from_json(t) for t in data.get("pending", [])],
            in_progress=[_task_from_json(t) for t in data.get("in_progress", [])],
            failed=[_task_from_json(t) for t in data.get("failed", [])],
            # older state files stored bare key strings; those carry no evidence, keep them as keys only
            done=[d if isinstance(d, dict) else {"key": d} for d in data.get("done", [])],
            # ...and not_found keys written by the old lookup were never verified: drop them so the
            # missing list re-queues those matches for a real lookup
            # a page that was not finished (upcoming / live) says nothing about the match: it is looked at again, not parked
            not_found=[d for d in data.get("not_found", []) if isinstance(d, dict) and "not finished" not in str(d.get("reason", ""))
                       and not str(d.get("reason", "")).startswith("teams 'USA U19 ")  # rejected before "USA U19" was read as the long name
                       and " v USA U19' != " not in str(d.get("reason", ""))],
            already_in_cricsheet=data.get("already_in_cricsheet", []),
            afghanistan_enumerated_at=data.get("afghanistan_enumerated_at"),
            deferred=dict(data.get("deferred", {})),
            max_retries=data.get("max_retries", 3),
            batch_size=data.get("batch_size", 5),
            delay_between_requests=data.get("delay_between_requests", 5.0),
        )
        q._drop_unsourced_withheld()
        q._dedupe()
        q._sort()  # a saved queue keeps the order of the day it was written
        return q

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        data = {
            "pending": [asdict(t) for t in self.pending],
            "in_progress": [asdict(t) for t in self.in_progress],
            "done": self.done,
            "failed": [asdict(t) for t in self.failed],
            "not_found": self.not_found,
            "already_in_cricsheet": self.already_in_cricsheet,
            "afghanistan_enumerated_at": self.afghanistan_enumerated_at,
            "deferred": {k: v for k, v in self.deferred.items() if self._waiting(k)},
            "max_retries": self.max_retries,
            "batch_size": self.batch_size,
            "delay_between_requests": self.delay_between_requests,
        }
        path.write_text(json.dumps(data, indent=1, sort_keys=True) + "\n", encoding="utf-8")

    def _drop_unsourced_withheld(self) -> None:
        """Withheld tasks must come from the Source A sitemap (they carry a crex_url); older hand-typed
        ones do not and are discarded so they get re-derived."""
        self.pending = [t for t in self.pending if not (t.category == "cricsheet_withheld" and not t.crex_url)]
        self.in_progress = [t for t in self.in_progress if not (t.category == "cricsheet_withheld" and not t.crex_url)]
        self.failed = [t for t in self.failed if not (t.category == "cricsheet_withheld" and not t.crex_url)]

    def _dedupe(self) -> None:
        seen: set[str] = set()
        for bucket in (self.pending, self.in_progress, self.failed):
            keep = []
            for t in bucket:
                if t.key() in seen:
                    continue
                seen.add(t.key())
                keep.append(t)
            bucket[:] = keep

    # ---- membership -----------------------------------------------------------------------------
    def known_keys(self) -> set[str]:
        keys = {t.key() for t in self.pending + self.in_progress + self.failed}
        for bucket in (self.done, self.not_found, self.already_in_cricsheet):
            keys.update(d["key"] for d in bucket)
        return keys

    def initialize_from_missing_list(self, missing: list[MissingMatch]) -> int:
        known = self.known_keys()
        added = 0
        for m in missing:
            task = BackfillTask(date=m.date, team_a=m.team_a, team_b=m.team_b, match_type=m.match_type,
                                gender=m.gender, category="cricsheet_missing")
            if task.key() not in known:
                known.add(task.key())
                self.pending.append(task)
                added += 1
        self._sort()
        return added

    def _waiting(self, key: str) -> bool:
        at = self.deferred.get(key)
        try:
            return bool(at) and datetime.now() - datetime.fromisoformat(at) < DEFER_FOR
        except ValueError:
            return False

    def add_task(self, task: BackfillTask) -> bool:
        if task.key() in self.known_keys() or self._waiting(task.key()):
            return False
        self.pending.append(task)
        self._sort()
        return True

    def _sort(self) -> None:
        """Newest first, but the last week goes to the back: the recent-match scraper covers those days, and the sitemap stamps unplayed
        matches with them, which took whole batches."""
        last_week = (date.today() - timedelta(days=7)).isoformat()
        self.pending.sort(key=lambda t: t.date, reverse=True)
        self.pending.sort(key=lambda t: t.date >= last_week)

    def prioritize(self, prefixes: list[str]) -> int:
        """Move pending tasks whose key starts with any prefix to the front (manual runs)."""
        prefixes = [p for p in (x.strip() for x in prefixes) if p]
        first = [t for t in self.pending if any(t.key().startswith(p) for p in prefixes)]
        self.pending = first + [t for t in self.pending if t not in first]
        return len(first)

    # ---- state transitions ----------------------------------------------------------------------
    def next_task(self) -> BackfillTask | None:
        if self.in_progress:  # leftover from an interrupted run
            self.pending.extend(self.in_progress)
            self.in_progress.clear()
            self._sort()
        while self.pending:
            task = self.pending.pop(0)
            if task.attempts >= self.max_retries:
                self.failed.append(task)
                continue
            self.in_progress.append(task)
            return task
        return None

    def _release(self, task: BackfillTask) -> None:
        if task in self.in_progress:
            self.in_progress.remove(task)

    def mark_done(self, task: BackfillTask, match_id: str, crex_url: str) -> None:
        self._release(task)
        self.done.append({"key": task.key(), "match_id": match_id, "crex_url": crex_url,
                          "saved_at": datetime.now().isoformat(timespec="seconds")})

    def mark_not_found(self, task: BackfillTask, reason: str, checked: list[str] | None = None) -> None:
        self._release(task)
        self.not_found.append({"key": task.key(), "reason": reason, "checked": checked or [],
                               "checked_at": datetime.now().isoformat(timespec="seconds")})

    def mark_already_in_cricsheet(self, task: BackfillTask, canonical_id: str) -> None:
        self._release(task)
        self.already_in_cricsheet.append({"key": task.key(), "canonical_id": canonical_id})

    def mark_failed(self, task: BackfillTask, error: str, rejected: list[str] | None = None) -> None:
        self._release(task)
        task.attempts += 1
        task.last_attempt = datetime.now().isoformat(timespec="seconds")
        task.last_error = error[:300]
        for r in rejected or []:
            if r not in task.rejected_ids:
                task.rejected_ids.append(r)
        (self.pending if task.attempts < self.max_retries else self.failed).append(task)

    def stats(self) -> dict[str, int]:
        s = {"pending": len(self.pending), "in_progress": len(self.in_progress), "done": len(self.done),
             "failed": len(self.failed), "not_found": len(self.not_found),
             "already_in_cricsheet": len(self.already_in_cricsheet)}
        s["total"] = sum(s.values())
        return s


# ---- Afghanistan enumeration ---------------------------------------------------------------------
def _afg_side(entry: MatchEntry) -> tuple[str, str] | None:
    """(afghanistan_code, opponent_code) when this is a *men's senior* Afghanistan match."""
    if entry.is_women:
        return None
    a, b = entry.codes
    if code_is(a, "afg"):
        return a, b
    if code_is(b, "afg"):
        return b, a
    return None


def _nation_name(code: str) -> str | None:
    for base, name in NATIONS.items():
        if code_is(code, base):
            return name
    return None


def enumerate_afghanistan_matches(queue: BackfillQueue, index: CREXSitemapIndex,
                                  today: date | None = None) -> dict[str, int]:
    """Queue every finished Afghanistan men's match listed in Source A's match sitemap.

    Nothing is hard-coded: opponents, dates and URLs all come from the sitemap, and the page is
    re-confirmed when the task is processed. Matches whose opponent is not a known national side
    (``tbc`` placeholders, Afghanistan A / U19 sides) and matches not yet played are skipped.
    """
    today = today or date.today()
    index.load()
    stats = {"seen": 0, "queued": 0, "skipped_unplayed": 0, "skipped_unknown_opponent": 0}
    for e in index.matches:
        side = _afg_side(e)
        if side is None:
            continue
        stats["seen"] += 1
        d = e.start_date
        if d is None or d >= today or _too_recent(e):
            stats["skipped_unplayed"] += 1
            continue
        opp = _nation_name(side[1])
        if opp is None:
            stats["skipped_unknown_opponent"] += 1
            continue
        # the slug names the format ("1st-t20", "3rd-odi", "only-test"); when it does not, leave it
        # blank so the lookup does not guess (and then reject the right page for a guessed format)
        match_type = {"T20": "T20I", "ODI": "ODI", "Test": "Test", "FC": "MDM"}.get(e.format_hint or "", "")
        task = BackfillTask(date=d.isoformat(), team_a="Afghanistan", team_b=opp, match_type=match_type,
                            gender="male", category="cricsheet_withheld", crex_url=rel(e.url))
        stats["queued"] += int(queue.add_task(task))
    queue.afghanistan_enumerated_at = datetime.now().isoformat(timespec="seconds")
    return stats


# ---- youth side history ----------------------------------------------------------------------------
_YOUTH_NAME = re.compile(r"^(?P<nation>.+?)\s+U(?P<age>\d{2})(?P<w>[\s-]*Women)?$", re.I)
_NATION_CODE = {name.lower(): code for code, name in NATIONS.items()}
_YOUTH_CODE = re.compile(r"^(?P<base>[a-z]+?)(?P<w>w)?u(?P<age>\d{2})$")


def youth_side(name: str) -> tuple[str, int, bool] | None:
    """(nation code, age band, women) for a national youth side's name ("England U19", "India U23", "India U19-Women"); None for any other side."""
    m = _YOUTH_NAME.match((name or "").strip())
    code = _NATION_CODE.get(m.group("nation").lower()) if m else None
    return (code, int(m.group("age")), bool(m.group("w"))) if m and code else None


def _youth_code(code: str) -> tuple[str, int, bool] | None:
    """(nation code, age band, women) for a slug code of a youth side ("eng-u19", "canu19", "engwu19", "ind-u23")."""
    parts = code.split("-")  # the slug split can leave the match label on ("indwu19-1st")
    while len(parts) > 1 and re.fullmatch(r"\d+(?:st|nd|rd|th)|qtr|only|place|\d+", parts[-1]):
        parts.pop()
    m = _YOUTH_CODE.match("".join(parts))
    if not m or m.group("base") not in NATIONS:
        return None
    return m.group("base"), int(m.group("age")), bool(m.group("w"))


def enumerate_youth_history(queue: BackfillQueue, index: CREXSitemapIndex, today: date | None = None,
                            have: set[str] | None = None) -> dict[str, int]:
    """Queue every finished youth match (U16 / U17 / U19 / U23 ..., men's and women's) that Source A's match sitemap lists.

    Base carries no youth cricket and the recent-match scraper only reaches back a few days, so a youth side with a fixture coming up
    had a handful of matches (one tour, one tournament) and the Match Fancy tab said "Not enough history". Both sides must be national
    youth sides of the same age band (a youth side against a senior or club team is skipped); the page is re-confirmed when the task
    is processed; ``have`` is the slugs already saved, which are not fetched again. Saved as permanent matches: Base never publishes
    them, and if it ever does, Base wins.
    """
    today = today or date.today()
    index.load()
    stats = {"seen": 0, "queued": 0, "skipped_unplayed": 0}
    for e in index.matches:
        a, b = (_youth_code(c) for c in e.codes)
        if not a or not b or a[1:] != b[1:]:
            continue
        stats["seen"] += 1
        d = e.start_date
        if d is None or d >= today or _too_recent(e):
            stats["skipped_unplayed"] += 1
            continue
        if have and e.match_id in have:
            continue
        women = a[2]
        names = [f"{NATIONS[c]} U{age}{' Women' if women else ''}" for c, age, _ in (a, b)]
        match_type = {"T20": "T20", "ODI": "ODI", "Test": "Test", "FC": "MDM"}.get(e.format_hint or "", "")
        task = BackfillTask(date=d.isoformat(), team_a=names[0], team_b=names[1], match_type=match_type,
                            gender="female" if women else "male", category="cricsheet_missing", crex_url=rel(e.url))
        stats["queued"] += int(queue.add_task(task))
    return stats


# ---- every other sitemap match we do not have --------------------------------------------------------
def _stored_fixtures(store) -> dict[str, list[tuple[str, str]]]:
    """date -> [(team_a, team_b)] of every match already in the store (Base and scraped), for the coverage check."""
    out: dict[str, list[tuple[str, str]]] = {}
    for month in store.months("matches"):
        for r in store.read("matches", month):
            out.setdefault(r["date"], []).append((r["team_a"], r["team_b"]))
    return out


def _covered(entry: MatchEntry, d: date, stored: dict[str, list[tuple[str, str]]]) -> bool:
    """Is a match of these two sides on (or a day either side of) ``d`` already stored? Deliberately loose (code_plausible only ranks)."""
    ca, cb = entry.codes
    for off in (-1, 0, 1):
        for ta, tb in stored.get((d + timedelta(days=off)).isoformat(), ()):
            if (code_plausible(ca, ta) and code_plausible(cb, tb)) or (code_plausible(ca, tb) and code_plausible(cb, ta)):
                return True
    return False


def _code_name(code: str) -> str:
    base = re.sub(r"(?:-(?:\d+(?:st|nd|rd|th)|qtr|only|place|\d+))+$", "", code)
    return NATIONS.get(base) or base.upper()


def enumerate_gaps(queue: BackfillQueue, index: CREXSitemapIndex, store, today: date | None = None,
                   have: set[str] | None = None, since: date | None = None) -> dict[str, int]:
    """Queue every finished sitemap match no stored match covers (A sides, leagues Base does not carry, anything else).

    The slug only has side codes, so the task carries placeholder names and the page's own names replace them when it is
    rendered (``names_from_page``); date, format, gender and finished status are still confirmed. Sitemap entries whose codes
    cannot be told apart from a stored match on that date are treated as covered, so this under-queues rather than re-fetches.
    """
    today = today or date.today()
    index.load()
    stored = _stored_fixtures(store)
    stats = {"seen": 0, "covered": 0, "queued": 0, "bad_date": 0}
    for e in index.matches:
        d = e.start_date
        if d is None or d >= today or _too_recent(e) or (since and d < since) or (have and e.match_id in have):
            continue
        years = season_years(e.series_name or e.match_id)
        if years and d.year > years[1] + 1:  # the sitemap stamps some old matches with the day it was refreshed: a date the page will not agree with
            stats["bad_date"] += 1
            continue
        if _afg_side(e) or all(_youth_code(c) for c in e.codes):
            continue  # queued by their own enumerations, under their own names
        stats["seen"] += 1
        if _covered(e, d, stored):
            stats["covered"] += 1
            continue
        a, b = e.codes
        match_type = {"T20": "T20", "ODI": "ODI", "Test": "Test", "FC": "MDM"}.get(e.format_hint or "", "")
        task = BackfillTask(date=d.isoformat(), team_a=_code_name(a), team_b=_code_name(b), match_type=match_type,
                            gender="female" if e.is_women else "male", category="cricsheet_missing",
                            crex_url=rel(e.url), names_from_page=True)
        stats["queued"] += int(queue.add_task(task))
    return stats


# ---- sides with a fixture coming up first ----------------------------------------------------------
THIN = 10      # a side with fewer stored matches than this in the fixture's format gets its history fetched first
PER_SIDE = 10  # newest pending matches moved up for each side of such a fixture
_FORMAT = {"IT20": "T20", "ODM": "ODI", "MDM": "FC"}
_SLUG_FORMAT = (("T20", r"t20i?|20-20"), ("ODI", r"odi|one-day"), ("Test", r"test"), ("FC", r"first-class|[34]-?day"))


def _side(name: str) -> str:
    return re.sub(r"[\s-]*(?:\(w\)|women)$", "", name.strip(), flags=re.I).lower()


def _side_codes(url: str) -> list[str]:
    slug = url.rsplit("/", 1)[-1]
    return [re.sub(r"(?:-(?:\d+(?:st|nd|rd|th)|qtr|only|place|\d+))+$", "", c) for c in MatchEntry(url=url, match_id=slug).codes]


def _other_format(url: str, fmt: str) -> bool:
    """Does the slug name a format other than ``fmt``? (A slug naming none may be any format.)"""
    said = next((f for f, p in _SLUG_FORMAT if re.search(rf"(?:^|-)(?:{p})(?:-|$)", url)), None)
    return bool(fmt and said and said != fmt)


def _history_counts(store) -> dict[tuple[str, str, str], int]:
    """(side, gender, format) -> matches stored, Base and scraped; format "" counts them all."""
    rows = list(store.iter_all("matches"))
    rows += [json.loads(p.read_text(encoding="utf-8")) for p in sorted((store.root / "provisional").glob("*.json"))]
    out: dict[tuple[str, str, str], int] = {}
    for r in rows:
        fmt = _FORMAT.get(r.get("match_type", ""), r.get("match_type", ""))
        for name in (r.get("team_a", ""), r.get("team_b", "")):
            for f in {fmt, ""}:
                key = (_side(name), r.get("gender", ""), f)
                out[key] = out.get(key, 0) + 1
    return out


def prioritize_upcoming(queue: BackfillQueue, fixtures: list[dict], store, today: date | None = None) -> int:
    """Move to the front the history of sides that play soon and have little of it stored.

    The queue is thousands long and a run takes a few dozen, so newest-first left an A side, a new league or a touring side with
    "Not enough history" on match day although its matches were queued. For every unfinished fixture in the next two weeks (soonest
    first) where either side has under ``THIN`` matches in that format, both sides' newest ``PER_SIDE`` pending matches go first,
    the fixture's format before the others. Sides are told apart by the slug codes, which carry women / A / youth tags.
    """
    today = today or date.today()
    first, last = (today - timedelta(days=4)).isoformat(), (today + timedelta(days=14)).isoformat()
    have = _history_counts(store)
    by_code: dict[str, list[BackfillTask]] = {}
    for t in queue.pending:
        for code in _side_codes(t.crex_url) if t.crex_url else ():
            by_code.setdefault(code, []).append(t)
    front: list[BackfillTask] = []
    taken: set[str] = set()
    for f in sorted(fixtures, key=lambda r: r["start_utc"]):
        if f["status"] == "Completed" or not first <= f["start_utc"][:10] <= last:
            continue
        if min(have.get((_side(f[s]), f["gender"], f["format"]), 0) for s in ("team_a", "team_b")) >= THIN:
            continue
        for code in _side_codes(f["url"]):
            if code in ("", "tbc"):
                continue
            newest = sorted(by_code.get(code, []), key=lambda t: t.date, reverse=True)
            newest.sort(key=lambda t: _other_format(t.crex_url, f["format"]))
            for t in newest[:PER_SIDE]:
                if t.key() not in taken:
                    taken.add(t.key())
                    front.append(t)
    queue.pending = front + [t for t in queue.pending if t.key() not in taken]
    return len(front)


def initialize_backfill_queue(queue_path: Path, verbose: bool = True) -> BackfillQueue:
    """Load the queue and top it up from Base's missing list (adds only new matches)."""
    queue = BackfillQueue.load(queue_path)
    if verbose:
        print("Fetching Base missing-matches list for backfill...")
    missing = fetch_cricsheet_missing_matches()
    if missing:
        added = queue.initialize_from_missing_list(missing)
        if verbose and added:
            print(f"Added {added} new missing match(es) to backfill queue")
    queue.save(queue_path)
    return queue


# ---- processing ----------------------------------------------------------------------------------
def _lookup(task: BackfillTask, index: CREXSitemapIndex, browser) -> LookupResult:
    """Strictly look the task up on Source A (Afghanistan tasks start from their sitemap URL)."""
    if task.crex_url:
        slug = task.crex_url.rsplit("/cricket-live-score/", 1)[-1]
        entry = index.by_slug(slug)
        if entry is None:
            return LookupResult("not_found", reason=f"{slug} is no longer in the Source A sitemap")
        try:
            page = browser.render(entry.url, wait_selector="script#sports-event-schema")
        except Exception as exc:
            return LookupResult("inconclusive", reason=str(exc)[:300])
        facts = parse_match_page(page.html, page.text, page.title, entry.url) if page.status < 400 else None
        checked = replace(task, team_a=facts.team_a, team_b=facts.team_b) if task.names_from_page and facts is not None else task
        verdict = confirm(checked, entry, facts)  # (the task itself keeps its key)
        if verdict.ok:
            return LookupResult("found", entry, facts)
        return LookupResult("not_found", checked=[entry.crex_id], reason="; ".join(verdict.reasons))
    return find_match(task, index, browser, skip_ids=set(task.rejected_ids))


def _already_in_cricsheet(store, task: BackfillTask) -> str | None:
    from .models import MatchRecord
    from .provisional import find_canonical
    stub = MatchRecord(match_id="", date=task.date, team_a=task.team_a, team_b=task.team_b)
    try:
        canon = find_canonical(store, stub)
    except Exception:
        return None
    return canon["match_id"] if canon else None


def process_backfill_batch(
    queue: BackfillQueue,
    index: CREXSitemapIndex,
    browser,
    store,
    verbose: bool = True,
    save: Callable[[], None] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    max_cheap: int = 400,
) -> dict:
    """Process up to ``queue.batch_size`` tasks that need a Source A page render.

    Tasks the sitemap alone can rule out (nothing plausible on that date) or that Base already
    has cost no page load and do not count towards the batch size (at most ``max_cheap`` per run).
    Returns counts plus ``saved``: one line per match actually written.
    """
    from .provisional import write_provisional

    stats = {"succeeded": 0, "failed": 0, "not_found": 0, "already_in_cricsheet": 0, "saved": []}
    rendered = cheap = 0
    first_render = True
    while rendered < queue.batch_size and cheap < max_cheap:
        task = queue.next_task()
        if task is None:
            break
        label = f"{task.date} {task.team_a} v {task.team_b} ({task.match_type})"
        canon = _already_in_cricsheet(store, task)
        if canon:
            queue.mark_already_in_cricsheet(task, canon)
            stats["already_in_cricsheet"] += 1
            cheap += 1
            if verbose:
                print(f"  {label}: already in Base as {canon}")
            continue

        if not first_render:
            sleep(queue.delay_between_requests)
        result = _lookup(task, index, browser)
        used_page = bool(result.checked) or result.status != "not_found" or bool(task.crex_url)
        if used_page:
            rendered += 1
            first_render = False
        else:
            cheap += 1

        if result.status == "found":
            rec = fetch_record(browser, result.entry, result.facts, task.date, task.match_type, task.category)
            write_provisional(store, rec)
            queue.mark_done(task, rec.match_id, rel(result.entry.url))
            stats["succeeded"] += 1
            line = f"{task.date} {rec.team_a} v {rec.team_b}: {rec.result_margin or rec.result or 'no result recorded'}"
            stats["saved"].append({"date": task.date, "teams": f"{rec.team_a} v {rec.team_b}",
                                   "result": rec.result_margin or rec.result, "match_id": rec.match_id,
                                   "category": task.category, "url": rel(result.entry.url)})
            if verbose:
                print(f"  {label}: SAVED {line}")
        elif result.status == "not_found" and "not finished" in result.reason:
            queue._release(task)
            queue.deferred[task.key()] = datetime.now().isoformat(timespec="seconds")  # upcoming or live: not a miss; the sitemap stamps those with its refresh day, so they come back once dated properly
            stats["deferred"] = stats.get("deferred", 0) + 1
            if verbose:
                print(f"  {label}: not finished yet, left for later")
        elif result.status == "not_found":
            queue.mark_not_found(task, result.reason, result.checked)
            stats["not_found"] += 1
            if verbose:
                print(f"  {label}: not found ({result.reason})")
        else:
            queue.mark_failed(task, result.reason, result.checked)
            stats["failed"] += 1
            if verbose:
                print(f"  {label}: inconclusive, will retry ({result.reason})")
        if save:
            save()
    return stats
