"""Command line: `cricket-data update | backfill | fixtures | query | stats | link-players | freshness | export-sqlite`."""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sqlite3
import sys
import urllib.error
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import __version__
from .cricsheet import download, iter_zip
from .hosts import host
from .models import MATCH_FIELDS, PLAYER_FIELDS
from .polite import PoliteFetcher
from .provisional import (
    card_gaps,
    find_canonical,
    incomplete_crex_slugs,
    innings_gaps,
    load_provisional,
    provisional_complete,
    read_docs,
    reconcile,
    refresh_innings,
    write_provisional,
)
from .registry import freshness, iter_combined, link_players
from .scraper_monitor import ScraperFailure, ScraperRunReport, save_report
from .scrapers import FINISHED_PER_RUN, ScraperSource, archive_finish_slugs, finished_fixture_slugs
from .sources import InboxSource, load_extra_sources
from .store import Store

DEFAULT_DATA = "data"

def _write_scraper_report(store: Store, conflicts: list) -> None:
    """Write scraper conflict report to a CSV file."""
    import json as json_mod
    report_path = store.root / "scraper_report.csv"
    new = not report_path.exists()
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with report_path.open("a", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["timestamp", "date", "teams", "sources", "disagreements"], lineterminator="\n")
        if new:
            w.writeheader()
        for conflict in conflicts:
            w.writerow({
                "timestamp": date.today().isoformat(),
                "date": conflict["date"],
                "teams": conflict["teams"],
                "sources": ",".join(conflict["sources"]),
                "disagreements": json_mod.dumps(conflict["disagreements"]),
            })


def _ingest_zip(store: Store, zip_path: Path) -> dict[str, int]:
    return store.upsert(iter_zip(zip_path))


def _enumerate_sitemap(store: Store, queue, index) -> dict[str, dict[str, int]]:
    """Queue the youth matches and every other finished sitemap match (since 2015) that nothing stored covers and is not saved yet."""
    from datetime import date

    from .backfill import enumerate_gaps, enumerate_youth_history

    prov = store.root / "provisional"
    have = {p.stem.removeprefix("crex-") for p in prov.glob("crex-*.json")} if prov.exists() else set()
    return {"youth": enumerate_youth_history(queue, index, have=have),
            "gaps": enumerate_gaps(queue, index, store, have=have, since=date(2015, 1, 1))}


def _run_backfill(a: argparse.Namespace, store: Store, browser) -> None:
    """One backfill batch: top up the queue, look matches up on Source A, save what is confirmed."""
    import json as json_mod

    from .backfill import (
        enumerate_afghanistan_matches,
        initialize_backfill_queue,
        prioritize_upcoming,
        process_backfill_batch,
    )
    from .crex_sitemap import CREXSitemapIndex

    queue_path = store.root / "state" / "backfill_queue.json"
    queue = initialize_backfill_queue(queue_path)
    index = CREXSitemapIndex(cache_path=Path(".cache") / "crex_index.json")
    index.load()
    afg = enumerate_afghanistan_matches(queue, index)
    print(f"afghanistan: {afg['seen']} men's matches in Source A sitemap, {afg['queued']} newly queued")
    found = _enumerate_sitemap(store, queue, index)
    youth, gaps = found["youth"], found["gaps"]
    print(f"youth history: {youth['seen']} matches in Source A sitemap, {youth['queued']} newly queued")
    print(f"gaps: {gaps['seen']} sitemap matches checked, {gaps['covered']} already stored, {gaps['queued']} newly queued")
    queue.batch_size = a.backfill_batch_size
    upcoming = store.root / "fixtures" / "upcoming.csv"
    if upcoming.exists():
        with upcoming.open(encoding="utf-8", newline="") as fh:
            n = prioritize_upcoming(queue, list(csv.DictReader(fh)), store)
        print(f"backfill: {n} task(s) for sides playing soon moved to the front of the queue")
    if a.backfill_priority:
        n = queue.prioritize(a.backfill_priority.split(","))
        print(f"backfill: {n} task(s) moved to the front of the queue")
    stats = process_backfill_batch(queue, index, browser, store, verbose=True, save=lambda: queue.save(queue_path))
    queue.save(queue_path)
    qs = queue.stats()
    print(f"backfill: {stats['succeeded']} saved, {stats['not_found']} not found, {stats['failed']} failed, "
          f"{stats['already_in_cricsheet']} already in Base; queue {qs}")
    out = store.root / "state" / "last_backfill.json"
    out.write_text(json_mod.dumps({
        "ran_at": datetime.now().isoformat(timespec="seconds"), "batch": {k: v for k, v in stats.items()},
        "afghanistan_enumeration": afg, "youth_enumeration": youth, "gap_enumeration": gaps, "queue": qs}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def _reconciled_slugs(store: Store) -> set[str]:
    """Scraped matches that Base has since published (their files were deleted on landing): never scraped again."""
    path = store.root / "reconcile_log.csv"
    if not path.is_file():
        return set()
    with path.open(encoding="utf-8", newline="") as fh:
        return {r["provisional_id"].removeprefix("crex-") for r in csv.DictReader(fh) if r.get("provisional_id")}


def _landed_pairs(store: Store, since: date) -> set[tuple[str, frozenset]]:
    """(date, both sides) of every Base match and complete scraped match since ``since``."""
    side = lambda n: re.sub(r"[^a-z0-9]", "", (n or "").lower())  # noqa: E731
    months = sorted({since.isoformat()[:7], date.today().isoformat()[:7]})
    pairs = {(m["date"], frozenset((side(m["team_a"]), side(m["team_b"])))) for month in months for m in store.read("matches", month)
             if m["date"] >= since.isoformat() and m.get("source") == "cricsheet"}
    # a match saved under another of the source's page addresses ("eliminator-1" and "eliminator-1st-match") is the same match: not saved twice
    pairs |= {(d.get("date", ""), frozenset((side(d.get("team_a", "")), side(d.get("team_b", "")))))
              for _, d in read_docs(store) if d.get("date", "") >= since.isoformat() and provisional_complete(d)}
    return pairs


INCOMPLETE_RETRY_DAYS = 90  # a result-only card older than this drops out of the retry queue (Base is the backstop)


def _retry_order(slugs: list[str], hour: int) -> list[str]:
    """Keep the newest gaps in every run and rotate the rest so the per-run cap cannot strand older cards."""
    head, rest = slugs[:8], slugs[8:]
    if not rest:
        return head
    offset = hour % len(rest)
    return head + rest[offset:] + rest[:offset]


def cmd_update(a: argparse.Namespace) -> int:
    from .crex_browser import CREXBrowser
    browser = CREXBrowser()  # starts Chromium lazily; closed once, here
    try:
        return _cmd_update(a, browser)
    finally:
        browser.close()


def _cmd_update(a: argparse.Namespace, browser) -> int:
    store = Store(a.data_dir)
    
    # Initialize scraper run report
    report = ScraperRunReport(started_at=datetime.now().isoformat())
    
    z = None
    try:
        z = Path(a.zip) if a.zip else download(a.dataset)
    except RuntimeError as exc:
        # With scrapers on, Base is one source among several: the run records the failure and goes on (reconcile catches up once it is back). Without them it is the whole job.
        if not a.enable_scraper:
            raise
        print(f"warning: {exc}", file=sys.stderr)
        report.add_failure(ScraperFailure(source="base", error_type=type(exc).__name__, error_message=str(exc), timestamp=datetime.now().isoformat()))
    if z:
        try:
            print(f"cricsheet: {_ingest_zip(store, z)}")
        finally:
            if not a.zip:
                z.unlink(missing_ok=True)  # never keep the archive: saves space

    since = date.today() - timedelta(days=a.provisional_days)
    sources = [InboxSource(store.root / "provisional" / "inbox"), *load_extra_sources()]
    
    # Add web scraper if enabled
    if a.enable_scraper:
        # Result-only shells stay on the scrape queue until a full scorecard arrives or Base lands.
        known = {d["match_id"].removeprefix("crex-") for _, d in read_docs(store)
                 if str(d.get("match_id", "")).startswith("crex-") and provisional_complete(d)}
        floor = date.today() - timedelta(days=a.incomplete_retry_days)
        incomplete = incomplete_crex_slugs(store, floor)
        # finished games on our own schedule that are not saved yet, so their lines settle the same day instead of waiting for Base
        known_all = known | _reconciled_slugs(store)
        landed = _landed_pairs(store, since)
        archive_root = store.root.parent / "value_bets" / "archive"
        finished = finished_fixture_slugs(store.root / "fixtures" / "upcoming.csv", since, known_all, landed,
                                         archive_root=archive_root if archive_root.is_dir() else None)
        from_archive = archive_finish_slugs(archive_root if archive_root.is_dir() else None, since, known_all | set(finished), landed)
        finished = list(dict.fromkeys([*finished, *from_archive]))
        hour = int(datetime.now(timezone.utc).timestamp() // 3600)
        retries = _retry_order(incomplete, hour)
        extra = list(dict.fromkeys([*retries[:12], *finished, *retries[12:]]))[:FINISHED_PER_RUN]
        print(f"scraper: {len(finished)} finished schedule/archive match(es), {len(incomplete)} incomplete scorecard(s), {len(extra)} queued")
        scraper_source = ScraperSource(browser=browser, known_ids=known, extra_ids=extra)
        sources.append(scraper_source)
        
        # Track which scrapers were attempted
        report.sources_attempted = [s.name for s in scraper_source.scraper.scrapers]
    
    added = 0
    scraper_conflicts = []
    for src in sources:
        source_name = getattr(src, 'name', src.__class__.__name__)
        
        try:
            for rec in src.fetch(since):
                if find_canonical(store, rec) is None:  # skip anything Base already has
                    write_provisional(store, rec)
                    added += 1
            
            # Track successful scraper
            if isinstance(src, ScraperSource):
                # Mark sources that successfully returned data
                if added > 0:
                    for scraper in src.scraper.scrapers:
                        scraper_name = getattr(scraper, 'name', scraper.__class__.__name__)
                        report.mark_success(scraper_name, 0)  # Will be updated with actual count
                
                # Capture failures
                for source, error_type, error_msg in src.scraper.failures:
                    report.add_failure(ScraperFailure(
                        source=source,
                        error_type=error_type,
                        error_message=error_msg,
                        timestamp=datetime.now().isoformat(),
                    ))
                
                # Capture conflict log from scraper
                if src.scraper.conflict_log:
                    scraper_conflicts.extend(src.scraper.get_conflict_log())
        
        except Exception as exc:  # one broken source must not stop the daily run
            print(f"warning: source {source_name} failed: {exc}", file=sys.stderr)
            if a.enable_scraper and isinstance(src, ScraperSource):
                report.add_failure(ScraperFailure(
                    source=source_name,
                    error_type=type(exc).__name__,
                    error_message=str(exc),
                    timestamp=datetime.now().isoformat(),
                ))
    
    report.matches_scraped = added
    print(f"provisional: {added} written")
    
    # Report scraper conflicts
    if scraper_conflicts:
        report.conflicts_resolved = len(scraper_conflicts)
        print(f"scraper conflicts: {len(scraper_conflicts)} resolved", file=sys.stderr)
        _write_scraper_report(store, scraper_conflicts)

    inbox = InboxSource(store.root / "provisional" / "inbox")
    removed = inbox.cleanup(lambda rec: find_canonical(store, rec) is not None)
    if removed:
        print(f"inbox: {removed} landed file(s) deleted")
    rstats = reconcile(store)
    print(f"reconcile: {rstats}")
    print(f"link-players: {link_players(store)}")
    if rstats["mismatched"]:
        print("warning: provisional data disagreed with Base; see reconcile_log.csv", file=sys.stderr)
    
    # Process a backfill batch (after recent matches, low priority); shares the one browser session
    if a.enable_scraper and a.backfill_batch_size > 0:
        try:
            _run_backfill(a, store, browser)
        except Exception as exc:  # a broken backfill must not hide the recent-match results
            print(f"warning: backfill failed: {exc}", file=sys.stderr)
            report.add_failure(ScraperFailure(
                source="crex-backfill", error_type=type(exc).__name__, error_message=str(exc),
                timestamp=datetime.now().isoformat()))
        print(f"link-players after backfill: {link_players(store)}")  # the saved matches' players, in this run, not the next one

    # Complete and save report
    report.completed_at = datetime.now().isoformat()
    save_report(report, store.root / "scraper_run_report.json")
    
    # Print summary
    if a.enable_scraper:
        print("\n" + report.summary())
        
        # Return error code if scrapers failed
        if report.sources_failed:
            print(f"\nWarning: {len(report.sources_failed)} source(s) failed", file=sys.stderr)
            return 1
    
    return 0


def cmd_crex_balls(a: argparse.Namespace) -> int:
    """Ball-by-ball for Source A matches into data/balls/ (only matches that reconcile with the scorecard)."""
    import json as json_mod

    from .ball_live import logged_events, priced_slugs
    from .crex_balls import (
        TRIED,
        attempts,
        backfill_targets,
        collect,
        fixture_history_targets,
        match_keys,
        pick_targets,
        record_tries,
        reread_due,
        share_slots,
        suspect_matches,
        tries_due,
    )
    from .crex_browser import CREXBrowser

    store = Store(a.data_dir)
    root = Path(a.data_dir).resolve().parent
    if a.prune and not a.dry_run:  # a match's provisional file is deleted once Base publishes it: its Source A deliveries go with it
        live = {json_mod.loads(f.read_text(encoding="utf-8"))["match_id"] for f in (store.root / "provisional").glob("crex-*.json")}
        print(f"crex-balls: pruned {store.prune_balls(live)} delivery row(s) of matches Base now has")
    base = f"{host('LIVE_SOURCE_BASE')}/cricket-live-score/"
    tried_path = store.root / "balls" / TRIED
    tried = json_mod.loads(tried_path.read_text(encoding="utf-8")) if tried_path.exists() else {}
    stale: set[str] = set()  # stored, but by a reading that got it wrong
    targets: list[tuple] = []
    for u in a.url:
        targets.append((f"crex-{u.rstrip('/').rsplit('/', 1)[-1]}", a.date or "", u))
    for mid in a.match:  # named by hand: no retry rules, and stored matches too
        mid = mid if mid.startswith("crex-") else f"crex-{mid}"
        f = store.root / "provisional" / f"{mid}.json"
        day = json_mod.loads(f.read_text(encoding="utf-8")).get("date", "") if f.exists() else a.date
        targets.append((mid, day, base + mid[len("crex-"):]))
    if a.provisional_days and not a.match:
        since = (date.today() - timedelta(days=a.provisional_days)).isoformat()
        stale = set() if a.force else {m for m in suspect_matches(store) if reread_due(m, tried)}
        have = set() if a.force else store.balls_match_ids() - stale
        for f in sorted((store.root / "provisional").glob("crex-*.json"), reverse=True):
            d = json_mod.loads(f.read_text(encoding="utf-8"))
            long_since = (date.today() - timedelta(days=a.provisional_days + 5)).isoformat()  # dated by its first day, up to five days before it ends
            if d.get("date", "") >= (long_since if d.get("match_type") in ("Test", "FC", "MDM") else since) and d["match_id"] not in have:
                targets.append((d["match_id"], d["date"], base + d["match_id"][len("crex-"):]))
    if a.sides:
        now = datetime.utcnow()
        history = fixture_history_targets(store, base, set() if a.force else store.balls_match_ids(), now, sides=a.sides.split(","))
        targets = [t for t in history if tries_due(t[0], tried, now)][: a.limit or None]
    elif a.provisional_days and not a.match:
        now = datetime.utcnow()
        history = fixture_history_targets(store, base, set() if a.force else store.balls_match_ids(), now)
        alerts = root / "value_bets" / "out" / "tips_alerts.json"
        late = json_mod.loads(alerts.read_text(encoding="utf-8")).get("open_after_end") or [] if alerts.exists() else []
        waiting = match_keys(*(t.get("match_id") for t in late))  # matches with tips that are still open
        priced = match_keys(*priced_slugs(root / "value_bets" / "archive"))
        # open tips take the run's first slots for two tries each; then failing matches wait their turn, priced ones ahead of the rest, newest first
        urgent = [t for t in pick_targets(targets, tried, now, first=waiting) if match_keys(t[0]) & waiting and attempts(t[0], tried) < 2]
        urgent = urgent[: a.limit] if a.limit else urgent
        taken = {t[0] for t in urgent}
        # a stored match whose totals are wrong goes before one with nothing stored: its over figures stay wrong until it is read again
        rest = pick_targets([t for t in targets if t[0] not in taken], tried, now, first=priced, ahead=stale)
        history = [t for t in history if t[0] not in taken and tries_due(t[0], tried, now, day=t[1])]
        if not a.limit:
            targets = urgent + share_slots(history, rest, 0)
        else:
            targets = urgent + (share_slots(history, rest, a.limit - len(urgent)) if a.limit > len(urgent) else [])
    elif a.limit and not a.match:
        targets = targets[: a.limit]
    if a.tests:
        from .crex_sitemap import CREXSitemapIndex

        start, _, end = a.tests.partition("..")
        try:
            date.fromisoformat(start)
            date.fromisoformat(end or start)
        except ValueError:
            print("crex-balls: --tests wants YYYY-MM-DD or YYYY-MM-DD..YYYY-MM-DD", file=sys.stderr)
            return 2
        index = CREXSitemapIndex(cache_path=Path(".cache") / "crex_index.json")
        now = datetime.utcnow()
        skip = store.balls_match_ids() | {mid for mid in tried if not tries_due(mid, tried, now)}
        extra = backfill_targets(store, start, end or start, index, skip, a.limit)
        print(f"crex-balls: {len(extra)} multi-day match(es) in {start}..{end or start} matched to a Source A page")
        targets += extra
    if any(not t[1] for t in targets):
        print("crex-balls: --url needs --date YYYY-MM-DD (the month file the deliveries go into)", file=sys.stderr)
        return 2
    print(f"crex-balls: {len(targets)} match(es) to scrape")
    with CREXBrowser(min_interval=a.min_interval) as browser:
        res = collect(browser, store, targets, max_minutes=a.max_minutes, save=not a.dry_run, dump=a.dry_run,
                      logged=lambda mid: logged_events(root, mid))
    if (a.provisional_days or a.tests or a.sides) and not (a.match or a.dry_run):  # a Test backfill that failed should also wait its turn, not retry every run
        tried_path.parent.mkdir(parents=True, exist_ok=True)
        live_ids = {m for m in tried} | {t[0] for t in targets}
        kept = record_tries(tried, targets[: res["attempted"]], store.balls_match_ids(), datetime.utcnow(), res["why"], reread=stale)
        tried_path.write_text(json_mod.dumps({k: v for k, v in kept.items() if k in live_ids}, sort_keys=True, indent=0), encoding="utf-8")
    print(f"crex-balls: {res['saved']} {'confirmed, nothing written' if a.dry_run else 'saved'} ({res['healed']} healed), {res['no_feed']} without a feed, {res['rejected']} rejected, "
          f"{res['failed']} failed, {res['warnings']} bowler warning(s)")
    for p in res["problems"]:
        print("  -", p)
    return 0


def cmd_refresh_innings(a: argparse.Namespace) -> int:
    """Store the stated innings summary of every saved scraped match that lacks it (all formats and leagues, permanent matches too), a few per run."""
    from .crex_browser import CREXBrowser

    store = Store(a.data_dir)
    base = f"{host('LIVE_SOURCE_BASE')}/cricket-live-score/"
    before, uncarded = len(innings_gaps(store)), len(card_gaps(store))
    with CREXBrowser(min_interval=a.min_interval) as browser:
        res = refresh_innings(store, browser, base, limit=a.limit, max_seconds=a.max_minutes * 60)
    print(f"refresh-innings: {res['saved']} saved, {res['failed']} without a usable scorecard, {res['left']} left for later runs ({before} lacked totals and {uncarded} lacked the full scorecard before this run)")
    return 0


def cmd_health(a: argparse.Namespace) -> int:
    from .crex_browser import CREXBrowser
    from .health import run_checks, write_report
    from .polite import PoliteFetcher

    out = Path(a.out)
    with CREXBrowser() as browser:
        results = run_checks(browser, PoliteFetcher(min_interval=2.0, timeout=120.0), out)
    write_report(results, out)
    for r in results:
        print(f"{'ok  ' if r.ok else 'FAIL'} {r.name}: {r.detail}" + (f"  -> {r.hint}" if r.hint else ""))
    return 0 if all(r.ok for r in results) else 1


def cmd_backfill(a: argparse.Namespace) -> int:
    # Same pipeline as `update`, on the full archive. Its options come from _add_update_options,
    # so every attribute _cmd_update reads exists here too (a missing one crashed the weekly heal).
    return cmd_update(a)


def _carry_days(row: dict, *, extended: bool = False) -> int:
    """How long a started match the page no longer lists is carried: 3 days for limited overs (7 when still priced and
    not yet Base-landed), 6 for a Test (a reserve day), 5 for a first-class game. A series that says its length (4-Day)
    is carried one day past that."""
    if row.get("format") not in ("Test", "FC"):
        return 7 if extended else 3
    longest = 6 if row.get("format") == "Test" else 5
    said = re.search(r"\b([345])[- ]day\b", row.get("series") or "", re.I)
    return min(longest, int(said.group(1)) + 1) if said else longest


def _reconciled_schedule_ids(data_dir: Path) -> set[str]:
    """Schedule ``match_id`` values already linked to Base in ``reconcile_log.csv``."""
    path = data_dir / "reconcile_log.csv"
    if not path.is_file():
        return set()
    out: set[str] = set()
    with path.open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            pid = (r.get("provisional_id") or "").strip()
            if pid.startswith("crex-"):
                out.add(pid[5:])
    return out


def _archive_covers(archive_root: Path | None, row: dict) -> bool:
    """True when the props archive has this schedule match (stamped match_id or date+sides file)."""
    if not archive_root or not archive_root.is_dir():
        return False
    start = row.get("start_utc") or ""
    if len(start) < 10:
        return False
    folder = archive_root / start[:7]
    if not folder.is_dir():
        return False
    mid = (row.get("match_id") or "").strip()
    day = start[:10]
    a, b = row.get("team_a") or "", row.get("team_b") or ""
    pair = frozenset((_side_key(a), _side_key(b)))
    for f in folder.glob("*.json"):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError, TypeError):
            continue
        fx = d.get("fixture") or {}
        if mid and fx.get("match_id") == mid:
            return True
        if str(d.get("id") or "").startswith(day) and frozenset((_side_key(fx.get("a") or ""), _side_key(fx.get("b") or ""))) == pair:
            return True
    return False


def _side_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def _merge_fixtures(fresh: list[dict], path: Path, now_dt: datetime | None = None, *,
                    archive_root: Path | None = None, reconciled: set[str] | None = None,
                    ask: Callable[[dict], dict | None] | None = None) -> list[dict]:
    """The schedule page only reaches ~1-2 days ahead. Rows we already hold that start after its horizon (e.g. tours announced weeks
    ahead) are kept until they pass; anything inside the horizon is replaced by the page, so cancelled or moved games drop out."""
    from .crex_schedule import max_play_hours

    if not path.exists() or not fresh:
        return fresh
    horizon = max(r["start_utc"] for r in fresh)
    now_dt = now_dt or datetime.now()
    now = now_dt.strftime("%Y-%m-%dT%H:%MZ")
    with path.open(encoding="utf-8", newline="") as fh:
        held = list(csv.DictReader(fh))
    # The board independently lists these rounds. Absence from the CREX page
    # does not cancel the game. Prefer a matching new score or schedule row.
    from cricket_site.sides import find_scheduled

    candidates = [(f, f["team_a"], f["team_b"], datetime.fromisoformat(f["start_utc"].replace("Z", "+00:00")).timestamp(),
                   f.get("gender") == "female") for f in fresh if f.get("start_utc")]
    old = []
    for r in held:
        if r["match_id"].startswith("nzc-hbj-20261212-"):
            start = datetime.fromisoformat(r["start_utc"].replace("Z", "+00:00"))
            if (start.timestamp() + 86400 > now_dt.timestamp()
                    and not find_scheduled(r["team_a"], r["team_b"], start.timestamp(), True, candidates, r["series"])):
                old.append({**r, "status": "Started" if r["start_utc"] <= now else "Upcoming"})
        elif r["start_utc"] > max(horizon, now):
            old.append(r)
    seen = {(r["start_utc"][:10], frozenset((r["team_a"], r["team_b"]))) for r in fresh}
    key = lambda r: (r["start_utc"][:10], frozenset((r["team_a"], r["team_b"])))  # noqa: E731
    keep = [r for r in old if key(r) not in seen]
    reconciled = reconciled or set()
    # A list is not the word on a match: the page drops one at the toss, before it starts (24 Dec 2026: a T20 left 29 minutes early and vanished from the
    # site). One missing around its start is asked of its own page, which says whether it is on, delayed, moved or over.
    asked = _ask_the_source(held, fresh, now_dt, horizon, ask) if ask else {}
    keep += asked.values()
    # Limited-overs stay 3 days as Completed (7 while still priced and not Base-landed). Test/FC keep their length.
    done = []
    for r in held:
        if r["match_id"].startswith("nzc-hbj-20261212-"):
            continue
        mid = (r.get("match_id") or "").strip()
        extended = (r.get("format") not in ("Test", "FC") and mid not in reconciled
                    and _archive_covers(archive_root, r))
        days = _carry_days(r, extended=extended)
        since = (now_dt - timedelta(days=days)).strftime("%Y-%m-%dT%H:%MZ")
        if not (since < r["start_utc"] <= now) or key(r) in seen:
            continue
        result = (r.get("result") or "").strip()
        if mid in asked:
            continue  # its own page has spoken
        if r.get("status") == "Upcoming" and not result:
            continue  # a missing fixture that was never seen playing has no finish to carry
        # A limited-overs match the lists drop mid-game is not over: Started (no word on play) until its longest length has passed, so its match page is asked
        playing = (r.get("status") in ("Live", "Started")
                   and r["start_utc"] > (now_dt - timedelta(hours=max_play_hours(r.get("format") or ""))).strftime("%Y-%m-%dT%H:%MZ"))
        if not result and (r.get("format") in ("Test", "FC") or playing):
            done.append({**r, "status": "Started"})
        else:
            done.append({**r, "status": "Completed"})
    return sorted(fresh + keep + done, key=lambda r: (r["start_utc"], r["match_id"]))


def _ask_the_source(held: list[dict], fresh: list[dict], now_dt: datetime, horizon: str,
                    ask: Callable[[dict], dict | None], cap: int = 30) -> dict[str, dict]:
    """``match_id`` -> the row as its own match page has it, for each held ``Upcoming`` row the lists no longer carry that could be on now or in the
    next day. ``ask`` gives ``{"status", "start_utc"}``, ``None`` when the source has no such page or has called the match off (the row is then left
    out of the result and dropped by the ordinary rules), and raises when the page would not load: unsure, so the row is held as it was. A row whose
    two sides are listed again within 36 hours of it was moved or re-linked, and is not asked."""
    from .crex_schedule import max_play_hours

    stamp = lambda t: t.strftime("%Y-%m-%dT%H:%MZ")  # noqa: E731
    at = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731
    ids = {r.get("match_id") for r in fresh}
    last = min(stamp(now_dt + timedelta(hours=24)), horizon)
    out: dict[str, dict | None] = {}
    for r in held:
        start, mid = r.get("start_utc") or "", r.get("match_id") or ""
        if (mid in ids or not mid or not r.get("url") or r.get("status") != "Upcoming" or r.get("result")
                or not stamp(now_dt - timedelta(hours=max_play_hours(r.get("format") or ""))) < start <= last
                or any({f["team_a"], f["team_b"]} == {r["team_a"], r["team_b"]}
                       and abs((at(f["start_utc"]) - at(start)).total_seconds()) < 36 * 3600 for f in fresh)):
            continue
        if len(out) >= cap:
            break
        try:
            said = ask(r)
        except Exception as exc:  # noqa: BLE001  one page that will not load must not cost the match or the schedule
            print(f"match page not read for {mid} ({type(exc).__name__}: {exc}); held as it was", file=sys.stderr)
            out[mid] = r
            continue
        if said:
            out[mid] = {**r, **said}
    return out


def _match_page_word(r: dict, fetcher, now_dt: datetime) -> dict | None:
    """What the source's match page says of a row: its start, and ``Upcoming`` / ``Live`` / ``Completed``. ``None``: no such match any more."""
    from .crex_lookup import parse_match_page
    from .hosts import host

    try:
        facts = parse_match_page(fetcher.get(f"{host('LIVE_SOURCE_BASE')}{r['url']}"), url=r["url"])
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise
    if facts is None:
        raise ValueError("no match facts on the page")
    said = facts.status.rsplit("/", 1)[-1].lower()
    if "cancel" in said or "postpone" in said:
        return None
    start = facts.start.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%MZ") if facts.start and facts.start.tzinfo else r["start_utc"]
    over = "finish" in said or "complete" in said or bool(facts.result)
    live = "live" in said and start <= now_dt.strftime("%Y-%m-%dT%H:%MZ")  # nothing is in play before it starts
    return {"start_utc": start, "status": "Completed" if over else "Live" if live else "Upcoming"}


def cmd_fixtures(a: argparse.Namespace) -> int:
    from .crex_schedule import fetch_schedule
    from .fixtures import FIELDS

    out = Path(a.data_dir) / "fixtures" / "upcoming.csv"
    if a.sitemap:  # the old candidate-page crawl (kept for team-filtered runs)
        from .crex_sitemap import CREXSitemapIndex
        from .fixtures import collect, write_fixtures

        index = CREXSitemapIndex(cache_path=Path(".cache") / "crex_index.json")
        index.load()
        teams = [t.strip().lower() for t in a.team.split(",") if t.strip()]
        found = collect(index.matches, PoliteFetcher(min_interval=3.0), teams=teams, days=a.days, max_pages=a.max_pages)
        write_fixtures(out, found)
        rows = [f.row() for f in found]
    else:
        checked = datetime.now(timezone.utc)
        through = ""
        try:  # the first page only reaches ~1-2 days; the paged read goes 10 days ahead and must never cost us the plain one
            from .crex_schedule import fetch_schedule_paged
            rows, through = fetch_schedule_paged(now=checked)
        except Exception as exc:  # noqa: BLE001
            print(f"paged schedule failed ({type(exc).__name__}: {exc}); using the first page only", file=sys.stderr)
            rows = []
        if not rows:
            rows = fetch_schedule()
        if not rows:  # a failed or empty fetch must never wipe the schedule we already have
            print("no fixtures parsed from the Source A schedule page; leaving the existing file alone", file=sys.stderr)
            return 1
        held = list(csv.DictReader(out.open(encoding="utf-8", newline=""))) if out.exists() else []
        try:
            from .crex_schedule import fill_venues
            fill_venues(rows, held, PoliteFetcher(min_interval=2.0))
        except Exception as exc:  # noqa: BLE001  a missing venue must never cost the schedule
            print(f"venues not filled ({type(exc).__name__}: {exc})", file=sys.stderr)
        archive_root = Path(a.data_dir).resolve().parent / "value_bets" / "archive"
        if not archive_root.is_dir():
            archive_root = None
        pages = PoliteFetcher(min_interval=2.0)
        rows = _merge_fixtures(rows, out, checked, archive_root=archive_root,
                               reconciled=_reconciled_schedule_ids(Path(a.data_dir)),
                               ask=lambda r: _match_page_word(r, pages, checked))
        from .crex_schedule import close_overdue
        rows = close_overdue(rows, checked)
        buf = io.StringIO(newline="")
        w = csv.DictWriter(buf, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(buf.getvalue(), encoding="utf-8")
        if through:
            since = (checked - timedelta(days=1)).strftime("%Y-%m-%dT%H:%MZ")
            out.with_name("coverage.txt").write_text(f"{since} {through}\n", encoding="utf-8")
    print(f"{len(rows)} upcoming fixtures -> {out}")
    for r in rows[:20]:
        print(f"  {r['start_utc']}  {r['team_a']} v {r['team_b']}  ({r['format']}, {r['venue']})")
    return 0


def cmd_stats(a: argparse.Namespace) -> int:
    store = Store(a.data_dir)
    months = store.months("matches")
    n = sum(len(store.read("matches", m)) for m in months)
    prov = load_provisional(store)
    print(f"matches: {n}  partitions: {len(months)}  range: {months[0] if months else '-'}..{months[-1] if months else '-'}")
    print(f"provisional pending: {len(prov)}")
    return 0


def cmd_query(a: argparse.Namespace) -> int:
    store = Store(a.data_dir)
    q = a.player.lower()
    inc = not a.canonical_only
    rows = [r for r in iter_combined(store, "players", inc)
            if q in r["player"].lower() and (not a.since or r["date"] >= a.since)
            and (not a.until or r["date"] <= a.until)]
    matches = {r["match_id"]: r for r in iter_combined(store, "matches", inc)}
    if a.format:
        rows = [r for r in rows if matches.get(r["match_id"], {}).get("match_type") == a.format]
    rows.sort(key=lambda r: r["date"])
    w = csv.writer(sys.stdout, lineterminator="\n")
    w.writerow(["date", "type", "player", "player_id", "team", "vs", "runs", "balls", "wkts", "catches", "stumpings", "points"])
    for r in rows[-a.limit:]:
        w.writerow([r["date"], matches.get(r["match_id"], {}).get("match_type", ""), r["player"],
                    r["player_id"], r["team"], r["opponent"], r["runs"], r["balls"], r["wickets"],
                    r["catches"], r["stumpings"], r["points"]])
    return 0


def cmd_link_players(a: argparse.Namespace) -> int:
    st = link_players(Store(a.data_dir))
    print(f"link-players: {st}  (unmatched rows -> provisional_unmatched.csv)")
    return 0


def cmd_freshness(a: argparse.Namespace) -> int:
    f = freshness(Store(a.data_dir))
    print(f"newest canonical match: {f['newest_canonical'] or '-'} ({f['age_days']} days old); "
          f"provisional pending: {f['provisional_pending']}, newer than canonical: "
          f"{f['provisional_after_canonical']}, newest provisional: {f['newest_provisional'] or '-'}")
    if f["age_days"] is None or f["age_days"] > a.max_age_days:
        print(f"STALE: canonical data is older than {a.max_age_days} days", file=sys.stderr)
        return 1
    return 0


def cmd_export_sqlite(a: argparse.Namespace) -> int:
    store = Store(a.data_dir)
    out = Path(a.out)
    out.unlink(missing_ok=True)
    db = sqlite3.connect(out)
    for table, fields in (("matches", MATCH_FIELDS), ("players", PLAYER_FIELDS)):
        db.execute(f"CREATE TABLE {table} ({', '.join(fields)})")
        ph = ",".join("?" * len(fields))
        db.executemany(f"INSERT INTO {table} VALUES ({ph})",
                       ([r[f] for f in fields] for r in store.iter_all(table)))
    for _, rec in load_provisional(store):
        db.execute(f"INSERT INTO matches VALUES ({','.join('?' * len(MATCH_FIELDS))})",
                   [rec.row()[f] for f in MATCH_FIELDS])
        db.executemany(f"INSERT INTO players VALUES ({','.join('?' * len(PLAYER_FIELDS))})",
                       ([p.row()[f] for f in PLAYER_FIELDS] for p in rec.players))
    db.execute("CREATE INDEX idx_players_name ON players(player)")
    db.execute("CREATE INDEX idx_matches_date ON matches(date)")
    db.commit()
    db.close()
    print(f"wrote {out}")
    return 0


def _add_update_options(p: argparse.ArgumentParser, *, dataset: str, provisional_days: int) -> None:
    """Options read by _cmd_update. Shared by `update` and `backfill` so they cannot drift apart."""
    p.add_argument("--dataset", default=dataset, help=f"Base zip to download (default: {dataset})")
    p.add_argument("--zip", help="use a local zip instead of downloading")
    p.add_argument("--provisional-days", type=int, default=provisional_days)
    p.add_argument("--incomplete-retry-days", type=int, default=INCOMPLETE_RETRY_DAYS,
                   help=f"oldest result-only scorecard still re-scraped each run, in days (default: {INCOMPLETE_RETRY_DAYS})")
    p.add_argument("--enable-scraper", action="store_true", help="enable web scraping from public sources")
    p.add_argument("--backfill-batch-size", type=int, default=5,
                   help="number of historical missing matches to backfill per run (default: 5, 0 to disable)")
    p.add_argument("--backfill-priority", default="",
                   help="comma-separated task-key prefixes (e.g. 2025-12-18-Jharkhand) to backfill first this run")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="cricket-data", description=__doc__)
    ap.add_argument("--version", action="version", version=__version__)
    ap.add_argument("--data-dir", default=DEFAULT_DATA)
    sub = ap.add_subparsers(dest="cmd", required=True)

    u = sub.add_parser("update", help="daily update: Base delta + extra sources + reconcile")
    _add_update_options(u, dataset="recently_added_30_json.zip", provisional_days=14)
    u.set_defaults(fn=cmd_update)

    h = sub.add_parser("health", help="check the Source A scraper's assumptions; save raw pages on failure")
    h.add_argument("--out", default="diagnostics")
    h.set_defaults(fn=cmd_health)

    b = sub.add_parser("backfill", help="load full history (all_json.zip); used by the weekly re-sync")
    _add_update_options(b, dataset="all_json.zip", provisional_days=30)
    b.set_defaults(fn=cmd_backfill)

    f = sub.add_parser("fixtures", help="refresh upcoming fixtures / schedule (data/fixtures/upcoming.csv)")
    f.add_argument("--sitemap", action="store_true", help="use the older Source A sitemap crawl instead of the schedule page")
    f.add_argument("--team", default="", help="with --sitemap: comma-separated Source A team codes, e.g. aus-w,ban-w")
    f.add_argument("--days", type=int, default=30, help="only fixtures starting within this many days")
    f.add_argument("--max-pages", type=int, default=40, help="cap on match pages fetched per run")
    f.set_defaults(fn=cmd_fixtures)

    cb = sub.add_parser("crex-balls", help="scrape Source A ball-by-ball into data/balls/ (verified against the scorecard)")
    cb.add_argument("--url", action="append", default=[], help="a Source A match page URL (repeatable); needs --date")
    cb.add_argument("--date", default="", help="match date for --url, YYYY-MM-DD")
    cb.add_argument("--match", action="append", default=[], help="a stored match id to read now, retry rules aside (repeatable)")
    cb.add_argument("--dry-run", action="store_true", help="read and check only: write nothing, and print what a rejected match held")
    cb.add_argument("--provisional-days", type=int, default=0,
                    help="also scrape Source A provisional matches from the last N days that have no deliveries yet")
    cb.add_argument("--limit", type=int, default=0, help="cap on matches per run (0 = no cap)")
    cb.add_argument("--min-interval", type=float, default=1.5, help="seconds between page loads / scrolls")
    cb.add_argument("--prune", action="store_true",
                    help="first delete deliveries of matches whose provisional file is gone (Base has published them)")
    cb.add_argument("--force", action="store_true", help="re-scrape matches that already have deliveries")
    cb.add_argument("--tests", default="",
                    help="backfill day/session rows for Base multi-day matches (Test / first-class) dated START or START..END (e.g. 2026-10-01..2026-12-31), finding each Source A page in its sitemap")
    cb.add_argument("--sides", default="", help="only the last 10 matches per format of these sides (comma-separated names)")
    cb.add_argument("--max-minutes", type=float, default=0, help="stop starting new matches after this long (0 = no limit)")
    cb.set_defaults(fn=cmd_crex_balls)

    ri = sub.add_parser("refresh-innings", help="store each saved scraped match's stated innings totals (runs / wickets / balls) a few per run")
    ri.add_argument("--limit", type=int, default=20, help="cap on matches per run")
    ri.add_argument("--max-minutes", type=float, default=10.0, help="stop starting new matches after this long")
    ri.add_argument("--min-interval", type=float, default=1.5, help="seconds between page loads")
    ri.set_defaults(fn=cmd_refresh_innings)

    s = sub.add_parser("stats", help="dataset summary")
    s.set_defaults(fn=cmd_stats)

    q = sub.add_parser("query", help="player performance lookup")
    q.add_argument("player")
    q.add_argument("--since")
    q.add_argument("--until")
    q.add_argument("--format", help="match_type, e.g. ODI, T20, Test")
    q.add_argument("--limit", type=int, default=50)
    q.add_argument("--canonical-only", action="store_true", help="ignore provisional (scraped) matches")
    q.set_defaults(fn=cmd_query)

    lp = sub.add_parser("link-players", help="fill Base player_id in provisional files; report unmatched")
    lp.set_defaults(fn=cmd_link_players)

    fr = sub.add_parser("freshness", help="exit 1 if the newest canonical match is too old")
    fr.add_argument("--max-age-days", type=int, default=3)
    fr.set_defaults(fn=cmd_freshness)

    e = sub.add_parser("export-sqlite", help="write a SQLite file for SQL tools / IDEs")
    e.add_argument("--out", default="cricket.db")
    e.set_defaults(fn=cmd_export_sqlite)

    a = ap.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
