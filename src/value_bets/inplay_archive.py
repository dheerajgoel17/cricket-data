"""In-play lines kept for good and graded: ``value_bets/inplay/YYYY-MM/<fixture id>.json``, one file per match, never deleted.

The minute job keeps one snapshot of what the books offer in play, holding a suspended or pulled market's last quotes (``holdLines``). This reads that snapshot once an hour and files every
line under its match: one record per book and market (batter or side, innings and name), its first saved quote (``opened``) beside its latest. Once the match's scorecard is in the data, each
record gets ``result`` and ``verdict`` (over / under / push) or ``void``, by the same scorecard readers that settle tips. A market whose scope or value cannot be read for certain stays
ungraded. Nothing here is a pre-match line: ``value_bets/archive`` and ``book_lines.json`` are never touched.

``summary.json`` beside the files counts, by kind of market and price band, how often the side at that price came in. It is built from the first quote saved here, which is the first hourly
read of a market and not its opening price; every change of price stays in the in-play log.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cricket_data.registry import pending_provisional
from cricket_data.store import Store
from cricket_site.parse import MULTI_DAY_FMTS
from cricket_site.sides import find_scheduled, match_gender, same_pair

from . import archive, config
from .adapters.feede import STRETCH
from .tips_settle import _fancy_value, _player, _scorecard
from .util import parse_ts

ROOT = config.ROOT / "inplay"
MULTI_DAY = ("Test", "FC")
_ORD = r"(?:st|nd|rd|th)"
# market name -> (what it counts, group names); the side is matched against the match's two names afterwards
_MARKETS = (
    ("over_odd_even", re.compile(rf"^(?P<n>\d+){_ORD} Over,\s*(?P<team>.+?)\s*-\s*Total Runs Odd/Even$", re.I)),
    ("over_odd_even", re.compile(r"^(?P<team>.+?)\s+Runs in Over (?P<n>\d+)\s+odd or even$", re.I)),
    ("over_runs", re.compile(r"^(?P<team>.+?)\s+Runs in Over (?P<n>\d+)$", re.I)),
    ("fow", re.compile(rf"^(?P<team>.+?)\s+Runs at Fall of (?P<n>\d+){_ORD} Wicket$", re.I)),
    ("fow", re.compile(r"^(?P<team>.+?)\s+Runs at Fall of Wicket (?P<n>\d+)$", re.I)),
    ("session", re.compile(r"^(?P<team>.+?)\s+(?:First\s+)?(?P<n>\d+)\s+Overs?\s+Runs$", re.I)),
    ("session", re.compile(r"^(?P<team>.+?)\s+Overs 0-(?P<n>\d+)\s+Runs$", re.I)),
    ("innings", re.compile(r"^(?P<team>.+?)\s+Total Runs$", re.I)),
    ("player_milestone", re.compile(r"^(?P<player>.+?)\s+To Score (?P<n>\d+)$", re.I)),
)
_INNINGS = (re.compile(rf"^(?P<inn>[12]){_ORD} Innings,\s*", re.I), re.compile(rf"\s+(?P<inn>[12]){_ORD} Innings$", re.I))


def parse_market(line: dict) -> dict | None:
    """What a saved line counts: ``{stat, team, player, n, inn}``, or None for a market no scorecard reader covers (a single ball, dismissal method, combinations)."""
    kind = line.get("kind")
    if kind == "player_runs":
        return {"stat": "player_runs", "player": line.get("player") or "", "team": "", "n": 0, "inn": 0}
    if kind == "team_runs":
        return {"stat": "innings", "team": line.get("team") or "", "player": "", "n": 0, "inn": line.get("inn") or 0}
    name, inn = str(line.get("market") or "").strip(), 0
    for pattern in _INNINGS:
        found = pattern.search(name)
        if found:
            inn, name = int(found["inn"]), pattern.sub("", name)
    for stat, pattern in _MARKETS:
        found = pattern.match(name)
        if found:
            got = found.groupdict()
            return {"stat": stat, "team": got.get("team") or "", "player": got.get("player") or "", "n": int(got.get("n") or 0), "inn": inn}
    return None


def line_key(line: dict) -> str:
    """One record per book and market: the line value and prices are what it says, not what it is. A book that quotes each side at its own line keeps two records."""
    sides = "" if (line.get("over") is None) == (line.get("under") is None) else "over" if line.get("under") is None else "under"
    return "|".join([*(str(line.get(k) or "").strip().lower() for k in ("book", "kind", "player", "team", "inn", "market")), sides])


def normal_line(line: dict) -> dict:
    """A line filed as a side total that is not one, as what it is (the engine's ``normalLine``): "<batter> -" is his runs, "<side> Overs 0-10" or a single delivery is its own market."""
    if line.get("kind") != "team_runs":
        return line
    team, rest = str(line.get("team") or ""), {k: v for k, v in line.items() if k not in ("kind", "team", "inn")}
    if team.endswith(" -"):
        return {**rest, "kind": "player_runs", "player": team[:-2].strip()}
    if STRETCH.search(team):
        return {**rest, "kind": "ou", "market": f"{team} Runs {'2nd' if line.get('inn') == 2 else '1st'} innings"}
    return line


def merge_records(records: list[dict]) -> dict[str, dict]:
    """``{line_key: record}``; two records of one market keep the graded or latest quote and the earliest ``opened``."""
    out: dict[str, dict] = {}
    for record in map(normal_line, records):
        key = line_key(record)
        if other := out.get(key):
            first = min((x["opened"] for x in (other, record) if x.get("opened")), key=lambda q: str(q.get("at")), default=None)
            record = max(other, record, key=lambda x: ("verdict" in x or bool(x.get("void")), str(x.get("at"))))
            record = {**record, "opened": first} if first else record
        out[key] = record
    return out


def repair(root: Path) -> int:
    """Refile saved records that were kept as side totals. Returns how many files changed."""
    changed = 0
    for path in sorted(root.glob("*/*.json")):
        doc = _load(path)
        if any(normal_line(x) is not x for x in doc["lines"]):
            have = merge_records(doc["lines"])
            _write(path, {**doc, "lines": [have[k] for k in sorted(have)]})
            changed += 1
    return changed


def _quote(line: dict) -> dict:
    return {k: line[k] for k in ("line", "over", "under", "outcomes") if line.get(k) is not None}


def _pair(a: str, b: str) -> frozenset:
    return frozenset((archive.team_key(a), archive.team_key(b)))


def find_fixture(match: dict, schedule: list[dict], seen: datetime, kept: list[dict] = ()) -> dict:
    """The fixture a snapshot match is filed under: the schedule's, else a match already saved (``kept``, so two books' names for an unlisted match share a file), else its own names
    and start. Same two sides first (started within 14 h, 6 days for a multi-day one), then ``find_scheduled``'s other-names check."""
    start = parse_ts(match.get("kickoff")) or seen
    a, b = match.get("home") or "", match.get("away") or ""
    gender = match_gender(a, b, match.get("league"))
    for rows in (schedule, kept):
        best, loose = None, []
        for f in rows:
            at = parse_ts(f.get("start_utc"))
            if not at:
                continue
            gap = (start - at).total_seconds()
            days = f.get("format") in MULTI_DAY and 0 <= gap <= 6 * 86400
            if same_pair(_pair(a, b), _pair(f.get("team_a"), f.get("team_b"))) and (abs(gap) <= 14 * 3600 or days):
                if best is None or abs(gap) < best[0]:
                    best = (abs(gap), f)
            female = match_gender(f.get("team_a"), f.get("team_b"), f.get("series"), f.get("gender")) == "female"
            loose.append((f, f.get("team_a"), f.get("team_b"), start.timestamp() if days else at.timestamp(), female))
        f = best[1] if best else find_scheduled(a, b, start.timestamp(), gender == "female", loose, match.get("league"))
        if f:
            return {"start": f["start_utc"], "a": f["team_a"], "b": f["team_b"], "fmt": f.get("format", ""), "gender": f.get("gender", "")}
    return {"start": start.strftime("%Y-%m-%dT%H:%MZ"), "a": a, "b": b, "fmt": "", "gender": gender}


def saved_matches(root: Path, seen: datetime) -> list[dict]:
    """The matches already filed that a snapshot could still belong to, in the schedule's shape."""
    out = []
    for path in sorted(root.glob("*/*.json")):
        if path.stem[:10] < (seen - timedelta(days=7)).strftime("%Y-%m-%d"):
            continue
        d = _load(path)
        out.append({"start_utc": d["start"], "team_a": d["a"], "team_b": d["b"], "format": d.get("fmt", ""), "gender": d.get("gender", ""), "series": d.get("league", "")})
    return out


def _load(path: Path) -> dict | None:
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None


def _write(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    tmp.replace(path)


def save(root: Path, body: dict, schedule: list[dict]) -> list[str]:
    """File the snapshot's lines under their matches. A record only gains: a newer quote replaces its latest one, ``opened`` and a graded record never change. Returns the ids written."""
    seen = parse_ts(body.get("asOf"))
    if not seen:
        return []
    written = []
    for match in body.get("matches") or []:
        if not (match.get("home") and match.get("away") and match.get("lines")):
            continue
        fx = find_fixture(match, schedule, seen, saved_matches(root, seen))
        fid = archive.fixture_id(fx["start"], fx["a"], fx["b"])
        path = root / fx["start"][:7] / f"{fid}.json"
        doc = _load(path) or {"id": fid, **fx, "league": match.get("league") or "", "lines": []}
        have = merge_records(doc["lines"])
        changed = False
        for line in map(normal_line, match["lines"]):
            at = line.get("heldAt") if line.get("held") else body["asOf"]
            old = have.get(line_key(line))
            if old and ("verdict" in old or old.get("void") or _quote(old) == _quote(line)):
                continue
            who = {k: line[k] for k in ("book", "kind", "player", "team", "inn", "market") if line.get(k) not in (None, "")}
            have[line_key(line)] = {**who, **_quote(line), "at": at, "opened": old["opened"] if old else {**_quote(line), "at": at}}
            changed = True
        if changed:
            doc["lines"] = [have[k] for k in sorted(have)]
            _write(path, doc)
            written.append(fid)
    return written


def value_of(spec: dict, match: dict, card: dict, line: float | None, multi: bool) -> tuple[float | None, bool]:
    """``(value, void)`` of one market from a finished scorecard; ``(None, False)`` while it cannot be read for certain."""
    if spec["stat"] in ("player_runs", "player_milestone"):
        if multi:  # which of his innings the book meant is not in the line
            return None, False
        row = _player(match, spec["player"], "")
        if not row or match.get("result") not in ("win", "tie", "draw"):  # not found is never read as DNP: it may be another spelling
            return None, False
        runs, balls = int(row.get("runs") or 0), int(row.get("balls") or 0)
        return (None, True) if not (runs or balls) else (runs, False)  # named but never batted: void
    side = next((t for t in (match["team_a"], match["team_b"]) if same_pair(_pair(t, "x"), _pair(spec["team"], "x"))), None)
    if side is None or (multi and not spec["inn"]):
        return None, False
    if not multi:  # "2nd innings" of a limited-overs match is the match's second innings, which the side's own row already is
        spec = {**spec, "inn": 0}
    if spec["stat"] == "session":
        return _fancy_value(card, side, "runs", spec["inn"], spec["n"], False, line=line)
    if spec["stat"] == "innings":
        return _fancy_value(card, side, "runs", spec["inn"], 0, False, line=line)
    if spec["stat"] == "fow":
        return _fancy_value(card, side, f"fow{spec['n']}", spec["inn"], 0, False, line=line)
    rows = [i for i in card.get("innings") or [] if i["team"] == side]
    rows = rows[spec["inn"] - 1:spec["inn"]] if spec["inn"] else rows
    if len(rows) != 1:
        return None, False
    tape, n = rows[0].get("ov") or [], spec["n"]
    if rows[0].get("slack") or n < 1 or len(tape) < n:
        return None, False
    return tape[n - 1] - (tape[n - 2] if n > 1 else 0), False


def verdict_of(record: dict, value: float) -> dict | None:
    if record.get("kind") == "pick":
        spec = parse_market(record) or {}
        if spec.get("stat") == "over_odd_even":
            wanted = "odd" if value % 2 else "even"
        elif spec.get("stat") == "player_milestone":
            wanted = "yes" if value >= spec["n"] else "no"
        else:
            return None
        hit = next((o["label"] for o in record.get("outcomes") or [] if str(o.get("label", "")).lower() == wanted), None)
        return {"result": value, "verdict": hit} if hit else None
    line = record.get("line")
    if line is None:
        return None
    return {"result": value, "verdict": "over" if value > line else "under" if value < line else "push"}


def grade(root: Path, data_root: Path, base_zip: Path | None, now: datetime) -> int:
    """Grade the ungraded records of matches that have started, from the scorecards in the data. Returns how many records were graded."""
    docs = []
    for path in sorted(root.glob("*/*.json")):
        doc = _load(path)
        start = parse_ts(doc.get("start"))
        if start and start < now and now - start < timedelta(days=21) and any("verdict" not in x and not x.get("void") and parse_market(x) for x in doc["lines"]):
            docs.append((path, doc, start))
    if not docs:
        return 0
    days = {(start + timedelta(days=d)).strftime("%Y-%m-%d") for _, _, start in docs for d in range(-1, 6)}
    store = Store(data_root)
    matches = [m for m in pending_provisional(store) if m["date"] in days]
    players, deliveries = defaultdict(list), defaultdict(list)
    for month in sorted({d[:7] for d in days}):
        matches.extend(m for m in store.read("matches", month) if m["date"] in days)
        for p in store.read("players", month):
            players[p["match_id"]].append(p)
        for ball in store.read("balls", month):
            deliveries[ball["match_id"]].append(ball)
    base = zipfile.ZipFile(base_zip) if base_zip else None
    graded = 0
    try:
        for path, doc, start in docs:
            multi = doc.get("fmt") in MULTI_DAY
            near = {(start + timedelta(days=d)).strftime("%Y-%m-%d") for d in (-1, 0, 1)}
            found = [m for m in matches if m["date"] in near and same_pair(_pair(m["team_a"], m["team_b"]), _pair(doc["a"], doc["b"]))
                     and (m.get("gender") == "female") == (doc.get("gender") == "female")]
            if len(found) != 1 or not found[0].get("result"):  # none yet, two that fit (never guess), or a match still on: an unfinished innings must not void a line
                continue
            match = {**found[0], "players": found[0].get("players") or players[found[0]["match_id"]]}
            card = _scorecard(match, deliveries[match["match_id"]], base)
            if not card:
                continue
            changed = False
            for record in doc["lines"]:
                spec = parse_market(record)
                if not spec or "verdict" in record or record.get("void"):
                    continue
                value, void = value_of(spec, match, card, record.get("line"), multi or card["fmt"] in MULTI_DAY_FMTS)
                out = {"void": True} if void else verdict_of(record, value) if value is not None else None
                if out:
                    record.update(out)
                    graded += 1
                    changed = True
            if changed:
                _write(path, doc)
    finally:
        if base:
            base.close()
    return graded


BANDS = ((1.0, 1.5), (1.5, 1.8), (1.8, 2.0), (2.0, 2.5), (2.5, 4.0), (4.0, 1000.0))


def summarise(root: Path) -> dict:
    """``{market: {side: {band: {n, hit}}}}`` over every graded record, by its first saved price; a push counts for neither."""
    out: dict = {}
    for path in sorted(root.glob("*/*.json")):
        for record in _load(path)["lines"]:
            spec = parse_market(record)
            if not spec or record.get("verdict") in (None, "push"):
                continue
            first = record.get("opened") or record
            if record.get("kind") == "pick":
                sides = [(str(o.get("label")).lower(), o.get("price"), o.get("label") == record["verdict"]) for o in first.get("outcomes") or []]
            else:
                if first.get("line") != record.get("line"):  # the verdict is of the latest line; a moved line's first price is another bet
                    first = record
                sides = [(side, first.get(side), record["verdict"] == side) for side in ("over", "under")]
            for side, price, hit in sides:
                band = next((f"{lo}-{hi}" for lo, hi in BANDS if isinstance(price, (int, float)) and lo < price <= hi), None)
                if band:
                    cell = out.setdefault(spec["stat"], {}).setdefault(side, {}).setdefault(band, {"n": 0, "hit": 0})
                    cell["n"] += 1
                    cell["hit"] += bool(hit)
    return out


def read_snapshot() -> dict | None:
    base, key = os.environ.get("SUPABASE_URL", "").rstrip("/"), os.environ.get("SUPABASE_SERVICE_KEY", "").strip()
    if not base or not key:
        return None
    headers = {"apikey": key, "accept": "application/json", "user-agent": "cricket-props-hub-inplay/1"}
    if key.count(".") == 2:  # a legacy service-role JWT also goes in Authorization
        headers["authorization"] = f"Bearer {key}"
    with urllib.request.urlopen(urllib.request.Request(f"{base}/rest/v1/inplay_lines?select=body&id=eq.1", headers=headers), timeout=30) as r:
        rows = json.load(r)
    return rows[0]["body"] if rows else None


def read_schedule(path: Path) -> list[dict]:
    if not path.is_file():
        return []
    with path.open(encoding="utf-8", newline="") as fh:
        return list(csv.DictReader(fh))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Keep and grade in-play lines")
    ap.add_argument("--root", default=str(ROOT))
    ap.add_argument("--data", default=str(config.DATA_REPO / "data"))
    ap.add_argument("--base", help="the Base ball-by-ball archive, when downloaded")
    ap.add_argument("--snapshot", help="a snapshot file instead of the live row")
    args = ap.parse_args(argv)
    root, data = Path(args.root), Path(args.data)
    body = json.loads(Path(args.snapshot).read_text()) if args.snapshot else read_snapshot()
    schedule = read_schedule(data / "fixtures" / "upcoming.csv")
    repair(root)
    saved = save(root, body, schedule) if body else []
    base = Path(args.base) if args.base and Path(args.base).is_file() else None
    graded = grade(root, data, base, datetime.now(timezone.utc))
    if root.is_dir():
        _write(root / "summary.json", summarise(root))
    print(json.dumps({"saved": len(saved), "graded": graded}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
