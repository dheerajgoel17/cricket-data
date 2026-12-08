"""Routine check of the stored scraped matches against the source's own scorecard pages: ``python -m cricket_data.verify_players --limit 60``.

Each run re-reads a batch of scorecards: first those that can settle a doubtful player (one id holding several names), then the matches checked longest ago.
It writes the source's player key on every row it can place (``registry.link_players`` trusts that key over any name), and records what disagrees in
``data/state/data_check.json``: scores that differ from the stored ones, an id with two source keys (two people mixed) and a source key with two ids
(one person split). Scores are reported, never rewritten.
"""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import date
from pathlib import Path

from .crex_scorecard import parse_scorecard, player_rows
from .crex_sitemap import base
from .polite import PoliteFetcher
from .registry import _given, _key, link_players
from .store import Store

FIGURES = ("runs", "balls", "wickets", "balls_bowled", "runs_conceded")


def doubtful(docs: list[dict]) -> list[int]:
    """Indices of the fewest matches that give every (id, name) of a doubtful id a source key: an id is doubtful when its rows spell several given names."""
    groups: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    keyed: set[tuple[str, str]] = set()
    for i, d in enumerate(docs):
        for p in d.get("players", []):
            pid = p.get("split_from") or p.get("player_id", "")
            if pid and (g := _given(p.get("player", ""))):
                groups[pid][g].append(i)
                if p.get("source_player_id"):
                    keyed.add((pid, g))
    out: dict[int, None] = {}
    for pid, names in groups.items():
        if len(names) > 1:
            for g, found in names.items():
                if (pid, g) not in keyed:
                    out[next((i for i in found if i in out), found[-1])] = None
    return list(out)


def check(doc: dict, rows) -> list[dict]:
    """Put the source key on each stored row that one scorecard row matches by name; return the figures that disagree."""
    by_name: dict[str, list] = defaultdict(list)
    for r in rows:
        by_name[_key(r.player)].append(r)
    wrong = []
    for p in doc.get("players", []):
        found = by_name.get(_key(p.get("player", "")), [])
        if len(found) != 1:
            continue
        p["source_player_id"] = found[0].source_player_id
        for f in FIGURES:
            if int(p.get(f) or 0) != getattr(found[0], f):
                wrong.append({"match_id": doc["match_id"], "player": p["player"], "field": f, "stored": int(p.get(f) or 0), "source": getattr(found[0], f)})
    return wrong


def conflicts(docs: list[dict]) -> tuple[dict, dict]:
    keys: dict[str, set[str]] = defaultdict(set)
    ids: dict[str, set[str]] = defaultdict(set)
    for d in docs:
        for p in d.get("players", []):
            if p.get("player_id") and p.get("source_player_id"):
                keys[p["player_id"]].add(p["source_player_id"])
                ids[p["source_player_id"]].add(p["player_id"])
    return ({k: sorted(v) for k, v in keys.items() if len(v) > 1}, {k: sorted(v) for k, v in ids.items() if len(v) > 1})


def run(store: Store, limit: int, fetch, today: str = "", link: bool = True, daily: bool = False) -> dict:
    today = today or date.today().isoformat()
    paths = sorted((store.root / "provisional").glob("*.json"))
    docs = [json.loads(p.read_text(encoding="utf-8")) for p in paths]
    first = doubtful(docs)
    rest = sorted((i for i in range(len(docs)) if i not in set(first)), key=lambda i: docs[i].get("date", ""), reverse=True)
    rest.sort(key=lambda i: docs[i].get("checked", ""))
    out = store.root / "state" / "data_check.json"
    report = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    if daily and report.get("date") == today:
        print("data check already ran today")
        return report
    wrong = {(w["match_id"], w["player"], w["field"]): w for w in report.get("score_mismatches", [])}
    checked = failed = 0
    for i in (first + rest)[:limit]:
        doc = docs[i]
        try:
            card = parse_scorecard(fetch(doc["match_id"].removeprefix("crex-")))
        except Exception as exc:  # one page failing must not stop the check
            print(f"{doc['match_id']}: {type(exc).__name__}")
            card = None
        if card is None:
            failed += 1
            continue
        wrong = {k: v for k, v in wrong.items() if k[0] != doc["match_id"]}
        wrong.update({(w["match_id"], w["player"], w["field"]): w for w in check(doc, player_rows(card, doc["match_id"], doc["date"]))})
        doc["checked"] = today
        paths[i].write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        checked += 1
    linked = link_players(store) if link else "left to the next update"
    mixed, split = conflicts([json.loads(p.read_text(encoding="utf-8")) for p in paths])
    report = {"date": today, "checked": checked, "failed": failed, "never_checked": sum(not d.get("checked") for d in docs),
              "score_mismatches": sorted(wrong.values(), key=lambda w: (w["match_id"], w["player"], w["field"])), "mixed_ids": mixed, "split_players": split}
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"checked {checked}, failed {failed}, never checked {report['never_checked']}, score mismatches {len(wrong)}, "
          f"mixed ids {len(mixed)}, split players {len(split)}, links {linked}")
    if wrong or mixed:
        print(f"::warning::data check: {len(wrong)} scores differ from the source, {len(mixed)} ids mix two players (data/state/data_check.json)")
    return report


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--data", default="data")
    ap.add_argument("--limit", type=int, default=60)
    ap.add_argument("--delay", type=float, default=2.0)
    ap.add_argument("--no-link", action="store_true", help="leave the re-linking to the next update run")
    ap.add_argument("--daily", action="store_true", help="do nothing if the check already ran today")
    a = ap.parse_args(argv)
    fetcher = PoliteFetcher(min_interval=a.delay)
    run(Store(Path(a.data)), a.limit, lambda slug: fetcher.get(f"{base()}/cricket-live-score/{slug}/match-scorecard"), link=not a.no_link, daily=a.daily)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
