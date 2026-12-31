"""One-off correction of saved fall-of-wicket grades in ``value_bets/inplay`` (graded before the fall reader was fixed).

    python scripts/regrade_fow.py --base all_json.zip                 # count only, writes nothing
    python scripts/regrade_fow.py --base all_json.zip --write         # correct the files and write the flag file

Only ``result`` / ``verdict`` / ``void`` of fall-of-wicket numbers that already have a grade change, and only to what the
current reader says. A grade the reader cannot check (no trustworthy figure) is left as it is and listed in the flag file, and
so is every row the flag file already marks ``held``: the first check could not confirm those, and they were kept unchanged by
decision even where a figure can be read now (``now`` says what it is). Lines, prices, quote times and ungraded numbers are
never touched, so a second run changes nothing.

Only matches that started on or after ``SINCE`` are corrected. Earlier ones stay as saved, by decision: their files are not opened for writing.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from cricket_data.registry import _provisional_docs, pending_provisional  # noqa: E402
from cricket_data.store import Store  # noqa: E402
from cricket_site.parse import MULTI_DAY_FMTS  # noqa: E402
from value_bets import inplay_archive as ia  # noqa: E402
from value_bets.tips_settle import _scorecard  # noqa: E402
from value_bets.util import parse_ts  # noqa: E402

FLAGS = ROOT / "value_bets" / "regrade" / "fow_unverified.json"
SINCE = "2026-12-19T18:30Z"  # the start of 20 December in India: the owner asked for corrections from there on only
NO_FIGURE = "no trustworthy figure"
SCORE = re.compile(r"^\s*(\d+)/(\d+)")


def official_scores(base: zipfile.ZipFile | None, match_id: str) -> list[dict]:
    """The official ball-by-ball of a match as rows carrying only the score after each ball; [] when the archive has none."""
    name, rows = f"{match_id}.json", []
    if not base or name not in base.NameToInfo:
        return rows
    for inn in json.loads(base.read(name)).get("innings") or []:
        runs = wickets = 0
        for over in inn.get("overs") or []:
            for ball in over["deliveries"]:
                runs += ball["runs"]["total"]
                wickets += sum(w.get("kind") not in ("retired hurt", "retired not out") for w in ball.get("wickets") or [])
                rows.append({"score": f"{runs}/{wickets}"})
    return rows


def passes_through(doc: dict, rows: list[dict]) -> float:
    """Share of the scores saved with this file's in-play lines that the ball-by-ball ``rows`` of one match pass through.
    Only scores of 30 or more count (low ones come up in every match) and fewer than ten prove nothing."""
    saved = {(int(hit[1]), int(hit[2])) for market in (doc.get("moves") or {}).values() for point in market.get("points") or []
             if (hit := SCORE.match(str(point.get("score") or ""))) and int(hit[1]) >= 30}
    tape = {(int(hit[1]), int(hit[2])) for row in rows if (hit := SCORE.match(str(row.get("score") or "")))}
    return len(saved & tape) / len(saved) if len(saved) >= 10 else 0.0


def the_match(doc: dict, found: list[dict], deliveries: dict, base: zipfile.ZipFile | None = None) -> dict | None:
    """The match a file's lines belong to. A series can put two meetings within a day of each other, which the hourly job
    never chooses between; here the one whose balls pass through the saved scores is taken (four in five or more)."""
    official = {m["date"] for m in found if base and f"{m['match_id']}.json" in base.NameToInfo}  # it replaces a scrape of the same day
    found = [m for m in found if m["date"] not in official or f"{m['match_id']}.json" in base.NameToInfo]
    if len(found) == 1:
        return found[0]
    seen: dict = {}  # one match saved under two page names: the same day and the same totals
    for m in found:
        seen.setdefault((m["date"], str(sorted((i.get("team"), i.get("runs"), i.get("wickets")) for i in m.get("innings") or [])) if m.get("innings") else m["match_id"]), m)
    if len(seen) == 1:
        return next(iter(seen.values()))
    fit = [m for m in found if passes_through(doc, official_scores(base, m["match_id"]) or deliveries[m["match_id"]]) >= 0.8]
    # the official record and a scrape of it dated a day away (a start late at night): both fit, and it is one match
    record = [m for m in fit if base and f"{m['match_id']}.json" in base.NameToInfo]
    if len(record) == 1 and all(abs((date.fromisoformat(m["date"]) - date.fromisoformat(record[0]["date"])).days) <= 1 for m in fit):
        return record[0]
    return fit[0] if len(fit) == 1 else None


def stored_grade(bet: dict):
    if bet.get("void"):
        return "void"
    return (bet.get("result"), bet.get("verdict")) if "verdict" in bet else None


def numbers(doc: dict):
    """``(where, record, bet)`` for every number of a match file that can carry a grade, with a stable address."""
    for record in doc.get("lines") or []:
        for k, bet in enumerate(ia.bets_of(record)):
            yield {"line_key": ia.line_key(record), "number": "latest" if k == 0 else "opened"}, record, bet
    for key, market in (doc.get("moves") or {}).items():
        for point in market.get("points") or []:
            yield {"move": key, "at": point.get("at")}, market, point


def address(row: dict) -> tuple:
    """What names one graded number for good: its file and its record, never what the number says."""
    return row["file"], row.get("line_key"), row.get("number"), row.get("move"), row.get("at")


def read_flags(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["unverified"] if path.is_file() else []


def load_matches(data_root: Path, docs: list[tuple]):
    days = {(start + timedelta(days=d)).strftime("%Y-%m-%d") for _, _, start in docs for d in range(-1, 6)}
    store = Store(data_root)
    matches = [m for m in pending_provisional(store) if m["date"] in days]
    have = {m["match_id"] for m in matches}
    # pending_provisional drops a women's match behind a men's match of the same two names on the same day: take those from the saved files
    matches += [m for m in _provisional_docs(store) if m.get("date") in days and m.get("gender") == "female" and m.get("match_id") not in have]
    players, deliveries = defaultdict(list), defaultdict(list)
    for month in sorted({d[:7] for d in days}):
        matches.extend(m for m in store.read("matches", month) if m["date"] in days)
        for p in store.read("players", month):
            players[p["match_id"]].append(p)
        for ball in store.read("balls", month):
            deliveries[ball["match_id"]].append(ball)
    return matches, players, deliveries


def regrade(root: Path, data_root: Path, base_zip: Path | None, write: bool, held: frozenset = frozenset(), since: str | None = None) -> dict:
    """``{"counts", "changes", "unverified", "files"}``; with ``write`` the changed match files are rewritten. A number whose
    address is in ``held`` is never changed, and neither is anything of a match that started before ``since``."""
    docs, first = [], parse_ts(since) if since else None
    for path in sorted(root.glob("*/*.json")):
        doc = ia._load(path)
        start = parse_ts(doc.get("start")) if doc else None
        if start and not (first and start < first) and any(stored_grade(bet) is not None and (ia.parse_market(rec) or {}).get("stat") == "fow" for _, rec, bet in numbers(doc)):
            docs.append((path, doc, start))
    matches, players, deliveries = load_matches(data_root, docs)
    counts, changes, unverified, cards = Counter(), [], [], {}
    base = zipfile.ZipFile(base_zip) if base_zip else None
    try:
        for path, doc, start in docs:
            multi = doc.get("fmt") in ia.MULTI_DAY
            near = {(start + timedelta(days=d)).strftime("%Y-%m-%d") for d in (-1, 0, 1)}
            found = [m for m in matches if m["date"] in near and ia.same_pair(ia._pair(m["team_a"], m["team_b"]), ia._pair(doc["a"], doc["b"]))
                     and (m.get("gender") == "female") == (doc.get("gender") == "female")]
            match = card = None
            one = the_match(doc, found, deliveries, base)
            if one and one.get("result"):
                mid = one["match_id"]
                match = {**one, "players": one.get("players") or players[mid]}
                if mid not in cards:
                    cards[mid] = _scorecard(match, deliveries[mid], base)
                card = cards[mid]
            touched = False
            for where, record, bet in numbers(doc):
                spec, stored = ia.parse_market(record), stored_grade(bet)
                if not spec or spec["stat"] != "fow" or stored is None:
                    continue
                new = None
                if card:
                    value, void = ia.value_of(spec, match, card, bet.get("line"), multi or card["fmt"] in MULTI_DAY_FMTS)
                    out = ia.verdict_of({**record, "line": bet.get("line")}, value) if value is not None else None
                    new = "void" if void else (out["result"], out["verdict"]) if out else None
                entry = {"file": path.relative_to(root).as_posix(), **where, "match_id": match["match_id"] if match else None,
                         "team": spec["team"], "wicket": spec["n"], "innings": spec["inn"], "line": bet.get("line"), "stored": stored}
                if address(entry) in held:
                    counts["held: left as saved"] += 1
                    now = "no figure" if new is None else "confirms the saved grade" if new == stored else new
                    unverified.append({**entry, "why": "the first check could not confirm it", "held": True, "now": now})
                elif new is None:
                    counts["unverified: left as saved"] += 1
                    why = "no finished match found" if not match else "no scorecard" if not card else NO_FIGURE
                    unverified.append({**entry, "why": why})
                elif new == stored:
                    counts["already right"] += 1
                else:
                    kind = "wrong outcome" if "void" in (stored, new) or stored[1] != new[1] else "right outcome, wrong figure"
                    counts[kind] += 1
                    changes.append({**entry, "correct": new, "kind": kind})
                    for k in ("result", "verdict", "void"):
                        bet.pop(k, None)
                    if new == "void":
                        bet["void"] = True
                    else:
                        bet["result"], bet["verdict"] = new
                    touched = True
            if touched and write:
                ia._write(path, doc)
    finally:
        if base:
            base.close()
    return {"counts": dict(counts), "files": len({c["file"] for c in changes}), "changes": changes, "unverified": unverified}


def write_flags(path: Path, unverified: list[dict]) -> None:
    """The grades left as saved: every one this run could not confirm, and every held one. A held row is never dropped."""
    have = {address(row): row for row in read_flags(path) if row.get("held")}
    have.update({address(row): row for row in unverified})
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = ",\n".join(json.dumps(have[k], separators=(",", ":"), sort_keys=True) for k in sorted(have, key=lambda k: tuple(str(x) for x in k)))
    note = ("Fall-of-wicket grades saved by the earlier reader and left unchanged in value_bets/inplay: nothing could confirm them, or "
            "(held) the first check could not. Do not rely on them.")
    path.write_text('{"note":' + json.dumps(note) + ',"unverified":[\n' + rows + "\n]}\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Correct saved fall-of-wicket grades")
    ap.add_argument("--root", default=str(ia.ROOT))
    ap.add_argument("--data", default=str(ROOT / "data"))
    ap.add_argument("--base", help="the Base ball-by-ball archive")
    ap.add_argument("--flags", default=str(FLAGS))
    ap.add_argument("--since", default=SINCE, help="correct matches that started at or after this time (UTC)")
    ap.add_argument("--report", help="write every change and flag to this file")
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args(argv)
    held = frozenset(address(row) for row in read_flags(Path(args.flags)) if row.get("held"))
    got = regrade(Path(args.root), Path(args.data), Path(args.base) if args.base else None, args.write, held, args.since)
    if args.write:
        write_flags(Path(args.flags), got["unverified"])
    if args.report:
        Path(args.report).write_text(json.dumps(got), encoding="utf-8")
    print(json.dumps({"counts": got["counts"], "files_to_change": got["files"], "written": args.write}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
