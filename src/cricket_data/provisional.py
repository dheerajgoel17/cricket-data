"""Provisional (not yet in Base) matches, and reconciliation when they land.

A provisional match is one JSON file under <data>/provisional/. There are three statuses:

1. **provisional**: Normal lag between live match and Base release.
   When Base publishes the match, reconcile compares, logs, and DELETES the file.

2. **cricsheet_missing**: Match is on Base's missing-matches list.
   Keep permanently as source of truth. If Base later provides it, reconcile
   and prefer Base (then delete the scraped version).

3. **cricsheet_withheld**: Afghanistan men's team or APL matches withheld by Base.
   Keep permanently. If Base ever restores them, reconcile and prefer Base.

Permanent matches (statuses 2 and 3) are never deleted unless Base provides them.
"""
from __future__ import annotations

import csv
import json
import re
from dataclasses import fields
from datetime import date, timedelta
from pathlib import Path

from cricket_site.sides import plain_side

from . import quarantine
from .models import MatchRecord, MatchStatus, PlayerPerf
from .store import Store

LOG_FIELDS = ["checked_on", "provisional_id", "canonical_id", "date", "status", "winner_ok", "players_compared", "player_mismatches", "action"]
STALE_DAYS = 45


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def claimed_canonicals(store: Store) -> set[str]:
    """Canonical match ids a scraped record has already been matched to (``reconcile_log.csv``)."""
    path = store.root / "reconcile_log.csv"
    if not path.is_file():
        return set()
    with path.open(encoding="utf-8", newline="") as fh:
        return {r["canonical_id"] for r in csv.DictReader(fh)}


def figures_of(store: Store, canonical: dict, players: list[tuple[str, int, int, int]]) -> tuple[int, int]:
    """(players compared, players who differ) between a scraped scorecard's (name, runs, wickets, catches) and a canonical match."""
    theirs = {r["player"]: r for r in store.read("players", canonical["date"][:7]) if r["match_id"] == canonical["match_id"]}
    both = [(theirs[name], runs, wickets) for name, runs, wickets, catches in players if name in theirs and (runs or wickets or catches)]
    return len(both), sum((int(c["runs"]), int(c["wickets"])) != (runs, wickets) for c, runs, wickets in both)


def same_meeting_a_day_off(compared: int, differ: int, claimed: bool) -> bool:
    """Is a canonical match of the same sides dated a day from the scraped record that record's match? Sources can date one match a day apart, and sides also play on consecutive
    days. A canonical match another record already landed on is taken only when every compared figure agrees; a free one unless most figures differ."""
    if claimed:
        return compared > 0 and differ == 0
    return compared == 0 or differ * 2 < compared


def slug(rec: MatchRecord) -> str:
    teams = "-".join(sorted([_norm(rec.team_a), _norm(rec.team_b)]))
    return f"prov-{rec.date}-{teams}"


def _dir(store: Store) -> Path:
    return store.root / "provisional"


def provisional_complete(doc: dict) -> bool:
    """A finished scrape is done only when both the player rows and the innings totals are present.

    A result-only shell (winner, no scorecard) may be written first so match-winner tips settle the same day;
    it stays incomplete until a later scrape fills players and innings, or Base lands and reconcile deletes it."""
    return bool(doc.get("players")) and bool(doc.get("innings"))


def incomplete_crex_slugs(store: Store, floor: date | None = None) -> list[str]:
    """Source page slugs of incomplete crex provisionals, newest match date first (for re-scrape).

    ``floor`` is the oldest match date still worth retrying; the update run passes today minus
    ``--incomplete-retry-days`` (90 by default). Without it a match whose scorecard will never exist
    (washed out, abandoned, an unofficial game Base skips) is re-scraped on every run forever: the store
    keeps 66 such files, the oldest from 2016."""
    rows: list[tuple[str, str]] = []
    for p in _dir(store).glob("crex-*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if provisional_complete(d):
            continue
        if floor and (d.get("date") or "") < floor.isoformat():
            continue
        rows.append((d.get("date") or "", p.stem.removeprefix("crex-")))
    rows.sort(reverse=True)
    return [slug for _, slug in rows]


def write_provisional(store: Store, rec: MatchRecord) -> Path:
    if rec.status not in (MatchStatus.CRICSHEET_MISSING.value, MatchStatus.CRICSHEET_WITHHELD.value):
        rec.status = MatchStatus.PROVISIONAL.value  # permanent classes keep the status they were given
    rec.match_id = rec.match_id or slug(rec)
    for pl in rec.players:
        pl.match_id, pl.date = rec.match_id, rec.date
    path = _dir(store) / f"{rec.match_id}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    kept_innings = None
    if path.exists():  # a re-scrape adds what was missing; it never replaces a stored scorecard with an emptier one
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            old = {}
        if old.get("players") and not rec.players:
            return path
        if old.get("status") in (MatchStatus.CRICSHEET_MISSING.value, MatchStatus.CRICSHEET_WITHHELD.value):
            rec.status = old["status"]
        rec.method = rec.method or old.get("method") or ""  # a later read without the result line keeps the mark
        # refresh-innings may have filled totals before players arrived; keep them when this write has none
        if old.get("innings") and not rec.innings:
            kept_innings = old["innings"]
    doc = {**rec.row(), "players": [{**p.row(), **({"source_player_id": p.source_player_id} if p.source_player_id else {})}
                                   for p in rec.players]}
    if rec.method:
        doc["method"] = rec.method
    if rec.innings:
        doc["innings"] = rec.innings
    elif kept_innings:
        doc["innings"] = kept_innings
    path.write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return path


_INTS = {"runs", "balls", "fours", "sixes", "wickets", "balls_bowled", "runs_conceded",
         "catches", "stumpings", "run_outs"}
_PLAYER_KEYS = {f.name for f in fields(PlayerPerf)}
_MATCH_KEYS = {f.name for f in fields(MatchRecord)} - {"players"}


def _check_doc(doc) -> dict:
    """What every reader of a saved match relies on; raises when one of them would fail on this document.
    Absent fields are allowed here (each reader copes, or leaves the match out); a wrong value is not."""
    if not isinstance(doc, dict):
        raise ValueError("not a JSON object")
    saved = doc.get("players", [])
    if not isinstance(saved, list) or not all(isinstance(p, dict) for p in saved):
        raise ValueError("players is not a list of objects")
    if doc.get("date"):
        date.fromisoformat(doc["date"])
    for p in saved:
        if not isinstance(p.get("player"), str) or not p["player"].strip():
            raise ValueError("a player without a name")
        for key in _INTS & p.keys():
            if p[key] not in ("", None):
                int(p[key])
    return doc


def record_from_doc(doc: dict) -> MatchRecord:
    """The score records of one saved match. A saved document also carries metadata its audit and repair jobs
    write (``checked``, ``points``, ``split_from``, ...), so only the record's own fields are read: a new
    metadata key can never break a reader. Raises when the document does not make a whole record."""
    _check_doc(doc)
    for key in ("match_id", "date", "team_a", "team_b"):
        if not isinstance(doc.get(key), str) or not doc[key].strip():
            raise ValueError(f"missing {key}")
    players = [PlayerPerf(**{k: (int(v) if k in _INTS and v != "" else v)
                             for k, v in pl.items() if k in _PLAYER_KEYS}) for pl in doc.get("players", [])]
    return MatchRecord(**{k: v for k, v in doc.items() if k in _MATCH_KEYS}, players=players)


def _read(store: Store, make) -> list[tuple[Path, object]]:
    """``make(document)`` for every saved match. An unusable file is reported and left untouched on disk."""
    out, bad = [], 0
    paths = sorted(_dir(store).glob("*.json"))
    for p in paths:
        try:
            out.append((p, make(json.loads(p.read_text(encoding="utf-8")))))
        except (OSError, ValueError, TypeError) as e:
            quarantine.add("provisional", p.name, e)
            bad += 1
    quarantine.check("provisional", bad, len(paths))
    return out


def read_docs(store: Store) -> list[tuple[Path, dict]]:
    """The one way to read every saved match as its document (metadata included)."""
    return _read(store, _check_doc)


def load_provisional(store: Store) -> list[tuple[Path, MatchRecord]]:
    return _read(store, record_from_doc)


def _same_fixture(a: MatchRecord | dict, b: MatchRecord | dict) -> bool:
    """The same two sides, and not one the men's match and the other the women's: Base names a women's side with no suffix, a scrape with " Women"."""
    def read(x):
        g = (lambda k: x.get(k)) if isinstance(x, dict) else (lambda k: getattr(x, k))
        gender = g("gender")
        return {_norm(plain_side(g("team_a"), gender)), _norm(plain_side(g("team_b"), gender))}, gender
    (teams_a, gender_a), (teams_b, gender_b) = read(a), read(b)
    return teams_a == teams_b and {gender_a, gender_b} != {"male", "female"}


def find_canonical(store: Store, prov: MatchRecord) -> dict[str, str] | None:
    """The canonical match a scraped record became: the one of its own date, else one a day off that is not another meeting (``same_meeting_a_day_off``)."""
    try:
        d = date.fromisoformat(prov.date)
    except ValueError:
        return None
    near = {(d + timedelta(days=i)).isoformat() for i in (-1, 1)}
    off = []
    for month in sorted({w[:7] for w in near | {prov.date}}):
        for row in store.read("matches", month):
            if row["status"] != "canonical" or not _same_fixture(row, prov):
                continue
            if row["date"] == prov.date:
                return row
            if row["date"] in near:
                off.append(row)
    if off:
        claimed = claimed_canonicals(store)
        players = [(p.player, p.runs, p.wickets, p.catches) for p in prov.players]
        for row in off:
            if same_meeting_a_day_off(*figures_of(store, row, players), row["match_id"] in claimed):
                return row
    return None


def reconcile(store: Store, today: date | None = None) -> dict[str, int]:
    """Verify provisional matches against canonical ones and delete those that landed.
    
    Respects match status:
    - provisional: Delete after Base arrival
    - cricsheet_missing: Keep permanently unless Base provides it
    - cricsheet_withheld: Keep permanently unless Base restores it
    
    Returns stats dict with counts by action taken.
    """
    today = today or date.today()
    stats = {"landed": 0, "mismatched": 0, "pending": 0, "stale": 0, "permanent_kept": 0}
    log_path = store.root / "reconcile_log.csv"
    
    for path, prov in load_provisional(store):
        # Determine match status
        status = prov.status or "provisional"
        is_permanent = status in (MatchStatus.CRICSHEET_MISSING.value, MatchStatus.CRICSHEET_WITHHELD.value)
        
        canon = find_canonical(store, prov)
        if canon is None:
            stats["pending"] += 1
            if is_permanent:
                stats["permanent_kept"] += 1
            try:
                if (today - date.fromisoformat(prov.date)).days > STALE_DAYS:
                    stats["stale"] += 1
            except ValueError:
                pass
            continue
        
        # Found canonical version - compare and decide
        month = canon["date"][:7]
        cplayers = {r["player"]: r for r in store.read("players", month) if r["match_id"] == canon["match_id"]}
        compared = mism = 0
        for p in prov.players:
            c = cplayers.get(p.player)
            if c is None or not p.runs and not p.wickets and not p.catches:
                continue
            compared += 1
            if (int(c["runs"]), int(c["wickets"])) != (p.runs, p.wickets):
                mism += 1
        winner_ok = not prov.winner or _norm(plain_side(prov.winner, prov.gender)) == _norm(canon["winner"])
        
        # Log the reconciliation
        new = not log_path.exists()
        log_path.parent.mkdir(parents=True, exist_ok=True)
        
        # Determine action based on status
        if is_permanent:
            # Permanent match: Base has now provided it
            # Prefer Base and delete scraped version
            action = "replaced_by_cricsheet"
            should_delete = True
        else:
            # Provisional match: normal case, delete after landing
            action = "landed_deleted"
            should_delete = True
        
        with log_path.open("a", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=LOG_FIELDS, lineterminator="\n")
            if new:
                w.writeheader()
            w.writerow({
                "checked_on": today.isoformat(),
                "provisional_id": prov.match_id,
                "canonical_id": canon["match_id"],
                "date": canon["date"],
                "status": status,
                "winner_ok": str(winner_ok).lower(),
                "players_compared": compared,
                "player_mismatches": mism,
                "action": action
            })
        
        stats["landed"] += 1
        stats["mismatched"] += int(not winner_ok or mism > 0)
        
        if should_delete:
            path.unlink()  # canonical copy exists: free the space
    
    return stats


REFRESH_TRIES = 3  # a page that gives no usable scorecard this many times is left alone (only when players are already stored)


def innings_gaps(store: Store) -> list[tuple[Path, dict]]:
    """Saved scraped matches that lack their stated innings summary: still-provisional ones first, then the permanent classes, newest first in each."""
    out = []
    for p in _dir(store).glob("crex-*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if not d.get("innings") and d.get("date"):
            out.append((p, d))
    out.sort(key=lambda x: x[1]["date"], reverse=True)
    out.sort(key=lambda x: x[1].get("status") != MatchStatus.PROVISIONAL.value)  # stable: provisional first, each group newest first
    return out


def card_gaps(store: Store) -> list[tuple[Path, dict]]:
    """Saved matches that have innings totals but not the scorecard rows (``innings[].card``), newest first."""
    out = []
    for p in _dir(store).glob("crex-*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            continue
        inns = d.get("innings")
        if inns and d.get("players") and d.get("date") and not all("card" in i for i in inns):
            out.append((p, d))
    out.sort(key=lambda x: x[1]["date"], reverse=True)
    return out


def refresh_innings(store: Store, browser, base: str, *, limit: int = 20, max_seconds: float = 600.0, clock=None) -> dict:
    """Store the stated innings summary (runs / wickets / balls) of saved scraped matches that lack it, a few per run, by fetching just the scorecard page.

    Matches that have totals but no scorecard rows (`card_gaps`) follow, on the same limit: only `innings[].card` is added, and only when the page states the saved totals.
    Only the `innings` key is added; nothing else in a saved match changes. A scorecard is accepted only when its teams are the match's own and no side's batters
    out-score its stated total. Files that still lack players are left to a full re-scrape (not retired here). A file that already has players but a bad
    scorecard page is counted in `data/state/innings_refresh.json` and left alone after `REFRESH_TRIES` tries."""
    import time

    from .crex_lookup import stated_innings
    from .crex_scorecard import parse_scorecard

    clock = clock or time.monotonic
    started = clock()
    ledger_path = store.root / "state" / "innings_refresh.json"
    ledger: dict[str, int] = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {}
    res = {"saved": 0, "failed": 0, "left": 0}
    todo: list[tuple[Path, dict]] = []
    for p, d in innings_gaps(store):
        mid = d["match_id"]
        if not d.get("players"):
            ledger.pop(mid, None)  # full re-scrape recovers these; never permanently retire
            continue
        if ledger.get(mid, 0) < REFRESH_TRIES:
            todo.append((p, d))
    todo += [(p, d) for p, d in card_gaps(store) if ledger.get(f"card:{d['match_id']}", 0) < REFRESH_TRIES]
    for p, d in todo:
        if res["saved"] + res["failed"] >= limit or clock() - started > max_seconds:
            res["left"] += 1
            continue
        mid = d["match_id"]
        saved = d.get("innings")
        key = f"card:{mid}" if saved else mid
        try:
            page = browser.render(f"{base.rstrip('/')}/{mid.removeprefix('crex-')}/match-scorecard", marker="getSC4")
            sc = parse_scorecard(page.html) if page.status < 400 else None
        except Exception:
            sc = None
        innings = stated_innings(sc, (d.get("team_a", ""), d.get("team_b", ""))) if sc else []
        sides = {d.get("team_a"), d.get("team_b")}
        batters: dict[str, int] = {}
        for pl in d.get("players", []):
            batters[pl.get("team", "")] = batters.get(pl.get("team", ""), 0) + int(pl.get("runs") or 0)
        if saved:  # the same card as the saved totals, innings for innings (a side that batted twice has its runs summed in the player rows)
            said = lambda rows: [(i.get("team"), i.get("runs"), i.get("wickets")) for i in rows]  # noqa: E731
            usable = said(saved) == said(innings) and all(i.get("card") for i in innings)
            if usable:
                innings = [{**old, "card": new["card"]} for old, new in zip(saved, innings, strict=True)]
        else:
            usable = bool(innings) and not any(i["team"] not in sides or i["runs"] < batters.get(i["team"], 0) for i in innings)
        if not usable:
            ledger[key] = ledger.get(key, 0) + 1
            res["failed"] += 1
            continue
        d["innings"] = innings
        p.write_text(json.dumps(d, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        ledger.pop(key, None)
        res["saved"] += 1
    ledger_path.parent.mkdir(parents=True, exist_ok=True)
    ledger_path.write_text(json.dumps(ledger, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return res
