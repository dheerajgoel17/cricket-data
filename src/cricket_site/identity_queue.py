"""Evidence review queue for priced player identities and known identity/fixture conflicts (DAT-2).

The hand-checked CSV is the only way a link is accepted. This module only reads the current evidence and writes a
review queue; it never writes ``identity.json``, the CSV or a fixture. A person accepts a candidate by adding a note
to ``data/mappings/player_identity.csv`` (our id, source id, what was checked) or, for a priced book name, by adding
``value_bets/mappings/players.csv`` (book name, Base player id). The next build then reads that line through the
existing identity code.

    python -m cricket_site.identity_queue --data data --vb value_bets \\
        --review site/public/data/identity_review.json --fixtures site/public/data/fixtures.json \\
        --out /tmp/identity_queue.json --summary "$GITHUB_STEP_SUMMARY"

Inputs are optional: a missing review/fixtures file leaves that section marked "not checked", and no online request is made. The queue
merges the site build's unlinked priced players (``identity_review.json``), priced book names the odds job could not
place (``value_bets_latest.json``) and the known conflicts in ``state/data_check.json``. Fixture conflicts are
computed with the same ``sides`` helpers the guard uses (same side key / pair, 12 h window, ``find_scheduled``),
never a new match registry. Stdlib only.
"""
from __future__ import annotations

import argparse
import csv
import difflib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

from . import identity as ident
from . import link_suggest as ls
from .crex_assets import fold
from .guard import DUP_S, _ts
from .sides import find_scheduled, side_key, women_only

SHARED_NOTE = "Second record for "
SINCE = "2022-01-01"
LIMIT_NAMES = 40


def _read(path: Path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


# ------------------------------------------------------------------ the hand-checked CSV
def read_links(data_dir: Path) -> list[dict]:
    """Rows of ``player_identity.csv`` (player_id, source_id, note); comments and the header are skipped."""
    path = Path(data_dir) / ident.OVERRIDES
    out: list[dict] = []
    if not path.exists():
        return out
    with path.open(encoding="utf-8", newline="") as fh:
        for r in csv.reader(x for x in fh if x.strip() and not x.lstrip().startswith("#")):
            if not r or r[0].strip().lower() == "player_id":
                continue
            out.append({"player_id": r[0].strip(), "source_id": r[1].strip() if len(r) > 1 else "",
                        "note": r[2].strip() if len(r) > 2 else ""})
    return out


def check_links(links: list[dict]) -> list[str]:
    """Problems that would make an accepted link ambiguous, duplicate or unreviewed."""
    problems: list[str] = []
    pids: dict[str, int] = {}
    sids: dict[str, int] = {}
    for i, r in enumerate(links, 1):
        pid, sid, note = r.get("player_id", ""), r.get("source_id", ""), r.get("note", "")
        where = f"link row {i} ({pid or '?'}, {sid or '?'})"
        if not pid or not sid:
            problems.append(f"{where}: player_id and source_id are both required")
        if not note:
            problems.append(f"{where}: no note (every accepted link says what was checked)")
        if pid:
            if pid in pids:
                problems.append(f"{where}: player id {pid} is listed again (row {pids[pid]}); the loader keeps only one line")
            pids[pid] = pids.get(pid, i)
        if sid:
            first = sids.get(sid)
            if first is not None and not note.startswith(SHARED_NOTE):
                problems.append(f"{where}: source id {sid} is already on row {first}; a second record needs the note '{SHARED_NOTE}<name>'")
            sids.setdefault(sid, i)
    return problems


def _owners(links: list[dict]) -> dict[str, str]:
    """{source id: our id} as ``identity.build`` reads the file: the first line for a source id holds the link."""
    out: dict[str, str] = {}
    for r in links:
        if r["source_id"] and r["player_id"] and r["source_id"] not in out:
            out[r["source_id"]] = r["player_id"]
    return out


# ------------------------------------------------------------------ local evidence
def _new_entry() -> dict:
    return {"names": Counter(), "teams": Counter(), "first": "", "last": "", "rows": 0}


def _add(entry: dict, row: dict) -> None:
    entry["rows"] += 1
    name = str(row.get("player") or "").strip()
    if name:
        entry["names"][name] += 1
    team = str(row.get("team") or "").strip()
    if team:
        entry["teams"][team] += 1
    date = str(row.get("date") or "")[:10]
    if date:
        if not entry["first"] or date < entry["first"]:
            entry["first"] = date
        if not entry["last"] or date > entry["last"]:
            entry["last"] = date


def evidence_index(data_dir: Path) -> dict:
    """Names, teams and dates behind each scraped (our id, source id) pair, our id and source id."""
    pair: dict[tuple[str, str], dict] = {}
    by_pid: dict[str, dict] = {}
    by_sid: dict[str, dict] = {}
    for f in sorted((Path(data_dir) / "provisional").glob("*.json")):
        doc = _read(f, {})
        rows = doc.get("players") if isinstance(doc, dict) else None
        for row in rows or []:
            pid = str(row.get("player_id") or "").strip()
            sid = str(row.get("source_player_id") or "").strip()
            if pid:
                _add(by_pid.setdefault(pid, _new_entry()), row)
            if sid:
                _add(by_sid.setdefault(sid, _new_entry()), row)
            if pid and sid:
                _add(pair.setdefault((pid, sid), _new_entry()), row)
    return {"pair": pair, "pid": by_pid, "sid": by_sid}


def load_profiles(data_dir: Path) -> dict[str, dict]:
    """{source id: role, bat, bowl, checked} from the committed profiles file (evidence only)."""
    path = Path(data_dir) / "profiles" / "profiles.csv"
    out: dict[str, dict] = {}
    if not path.exists():
        return out
    with path.open(encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            sid = (r.get("source_id") or "").strip()
            if sid:
                out[sid] = {k: (r.get(k) or "").strip() for k in ("role", "bat", "bowl", "checked")}
    return out


def _summary(entry: dict | None) -> str:
    if not entry or not entry.get("rows"):
        return ""
    names = ", ".join(n for n, _ in entry["names"].most_common(3))
    teams = ", ".join(t for t, _ in entry["teams"].most_common(3))
    dates = entry["first"] if entry["first"] == entry["last"] else f"{entry['first']}..{entry['last']}"
    bits = [f"{entry['rows']} scraped rows"]
    if names:
        bits.append(names)
    if teams:
        bits.append(f"teams {teams}")
    if dates:
        bits.append(dates)
    return "; ".join(bits)


def _source_evidence(sid: str, idx: dict, profiles: dict[str, dict]) -> list[str]:
    out = []
    seen = _summary(idx["sid"].get(sid))
    if seen:
        out.append(f"source id {sid} in scraped scorecards: {seen}")
    p = profiles.get(sid) or {}
    role = " ".join(x for x in (p.get("role"), p.get("bat"), p.get("bowl")) if x)
    if role:
        out.append("source profile: " + role + (f" (checked {p['checked']})" if p.get("checked") else ""))
    return out


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _similarity(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a, b).ratio() if a and b else 0.0


def _match(names: list[str], candidate_name: str) -> tuple[list[str], float, int, str, bool]:
    """Evidence, similarity, edit distance, block key and exact-alias flag for one candidate name."""
    names = [str(n).strip() for n in names if str(n).strip()]
    candidate_name = str(candidate_name or "").strip()
    fc = fold(candidate_name)
    if not fc or not names:
        return [], 0.0, 0, "", False
    best = max(names, key=lambda n: _similarity(fold(n), fc))
    fb = fold(best)
    sim = round(_similarity(fb, fc), 3)
    dist = _levenshtein(fb, fc)
    ct, bt = candidate_name.split(), best.split()
    ev: list[str] = []
    exact = any(fold(n) == fc for n in names)
    if exact:
        ev.append(f"exact alias: '{next(n for n in names if fold(n) == fc)}' is the source name")
    if ct and bt and fold(ct[-1]) == fold(bt[-1]):
        ev.append(f"same surname '{ct[-1]}'")
    else:
        if ct and bt:
            ev.append(f"near surname: '{bt[-1]}' vs '{ct[-1]}'")
    initials = {ident._initials(n.replace("-", " ")) for n in names if n}
    if ct and any(ct[0][:1] in ini for ini in initials):
        ev.append(f"given name starts with the initial in '{best}'")
    ev.append(f"edit distance {dist}, similarity {sim:.2f} over folded names")
    block = f"surname:{fold(ct[-1])}; initial:{ct[0][:1]}" if ct else ""
    return ev, sim, dist, block, exact


def _candidate(pid: str, sid: str, source_name: str, names: list[str], owner: dict[str, str], idx: dict,
               profiles: dict[str, dict], extra: list[str] | None = None) -> dict:
    ev, sim, dist, block, exact = _match(names, source_name)
    pair = idx["pair"].get((pid, sid))
    seen = _summary(pair)
    if seen:
        ev.append(f"scraped scorecards pair this player with this source id: {seen}")
    ev += _source_evidence(sid, idx, profiles)
    linked = owner.get(sid, "")
    return {
        "source_id": sid, "source_name": source_name, "block": block, "similarity": sim, "edit_distance": dist,
        "evidence": [*(extra or []), *ev], "exact_alias": exact, "seen_with_player": bool(seen),
        "already_linked_to": linked if linked and linked != pid else "", "in_csv_for_this_player": linked == pid,
    }


def _rank(cands: list[dict]) -> list[dict]:
    """Exact alias / seen-together evidence first, then the closest name; a source id taken by hand goes last."""
    def key(c: dict):
        return (1 if c["already_linked_to"] else 0, -(3 * c["exact_alias"] + 2 * c["seen_with_player"] + c["similarity"]),
                c["edit_distance"], c["source_id"])
    return sorted(cands, key=key)


# ------------------------------------------------------------------ priced players without a source link
def player_items(review: list[dict], data_check: dict, links: list[dict], idx: dict, profiles: dict[str, dict]) -> list[dict]:
    """One queue item per priced player the build could not link to the source (``identity_review.json``)."""
    owner, by_pid = _owners(links), defaultdict(list)
    for r in links:
        by_pid[r["player_id"]].append(r)
    mixed = data_check.get("mixed_ids") or {}
    out = []
    for item in review or []:
        pid = str(item.get("pid") or "")
        name = str(item.get("name") or "")
        books = [str(b) for b in item.get("books") or [] if b]
        reason = str(item.get("why") or "").strip() or "the build recorded no reason; review this item by hand"
        names = [name, *books]
        named = {str(s): str(n) for s, n in (item.get("suggest") or []) if s}
        for sid in mixed.get(pid, []):
            named.setdefault(str(sid), "")
        cands = []
        for sid, source_name in named.items():
            if not source_name:
                source_name = _most_common_name(idx["pair"].get((pid, sid)) or idx["sid"].get(sid))
            extra = [f"the data check pairs this player with source id {sid} in scraped scorecards"] if sid in mixed.get(pid, []) else []
            cands.append(_candidate(pid, sid, source_name, names, owner, idx, profiles, extra))
        context = _summary(idx["pid"].get(pid))
        out.append({
            "queue_id": f"player:{pid}", "kind": "priced_player_no_source_link", "player_id": pid, "name": name,
            "books": books, "reason": reason, "context": context,
            "candidates": _rank(cands),
            "csv_links": [{"source_id": r["source_id"], "note": r["note"]} for r in by_pid.get(pid, [])],
            "accept": f"check a candidate by hand, then add `{pid},<source_id>,<what you checked>` to data/mappings/player_identity.csv",
        })
    return out


def _most_common_name(entry: dict | None) -> str:
    return entry["names"].most_common(1)[0][0] if entry and entry.get("names") else ""


# ------------------------------------------------------------------ priced book names without a Base player
def name_contexts(ctxs: list[dict]) -> tuple[set[str], str, list[dict]]:
    """Teams, gender and the first contexts of one unmatched printed name (the same reading as ``link_suggest``)."""
    teams: set[str] = set()
    women = False
    for c in ctxs or []:
        for side in re.split(r"\s+vs\s+", str(c.get("match") or ""), flags=re.I):
            teams.add(ls.clean_team(side))
        women = women or bool(ls.WOMEN.search(f"{c.get('match', '')} {c.get('competition', '')}")) or women_only(c.get("match"))
    return teams, "female" if women else "male", list(ctxs or [])[:5]


def unmatched_items(unmatched: dict[str, list[dict]], base: dict, since: str = SINCE) -> list[dict]:
    """One queue item per priced book name the odds job could not resolve to a Base player."""
    out = []
    for raw, ctxs in sorted((unmatched or {}).items()):
        teams, gender, shown = name_contexts(ctxs)
        cands = ls.base_candidates(raw, gender, base, since)
        chosen, evidence, why_not = ls.choose(raw, cands, teams, base)
        reason = why_not or "one Base player fits the name and the fixture; a person must confirm it"
        candidates = []
        for pid, strength in cands[:10]:
            b = base[pid]
            base_evidence = [f"{b['n']} Base matches, last {b['last'] or '?'}"]
            top_teams = [t for t, _ in b["teams"].most_common(5)]
            if top_teams:
                base_evidence.append("teams " + ", ".join(top_teams))
            candidates.append({
                "player_id": pid, "base_name": b["name"], "name_fit": strength,
                "matches": b["n"], "last": b["last"],
                "teams": top_teams,
                "evidence": [*ls.evidence(pid, teams, base), *base_evidence, f"name fit: {strength}"],
                "recommended": pid == chosen,
            })
        for c in candidates:
            if c["recommended"] and evidence and evidence != c["evidence"]:
                c["evidence"] = list(dict.fromkeys([*evidence, *c["evidence"]]))
        out.append({
            "queue_id": f"name:{fold(raw)}", "kind": "priced_name_no_base_player", "name": raw,
            "gender": gender, "teams": sorted(t for t in teams if t), "matches": shown,
            "reason": reason, "recommended": chosen or "",
            "candidates": candidates, "candidates_more": max(0, len(cands) - len(candidates)),
            "accept": f"check the name and team, then add `{raw},<player_id>` to value_bets/mappings/players.csv",
        })
    return out


# ------------------------------------------------------------------ known identity conflicts (data_check.json)
def conflict_items(data_check: dict, links: list[dict], idx: dict, profiles: dict[str, dict], priced: set[str]) -> list[dict]:
    """Mixed ids (one of our ids under two source keys) and split players (one source key under two of our ids)."""
    by_pid, by_sid = defaultdict(list), defaultdict(list)
    for r in links:
        by_pid[r["player_id"]].append(r)
        by_sid[r["source_id"]].append(r)
    out = []
    for pid, sids in sorted((data_check.get("mixed_ids") or {}).items()):
        cands = []
        for sid in sorted(str(s) for s in sids):
            info = idx["sid"].get(sid)
            cands.append({
                "source_id": sid, "source_name": _most_common_name(info),
                "evidence": [f"the data check saw our id {pid} with source id {sid} in scored cards",
                             *([f"scraped rows: {_summary(idx['pair'].get((pid, sid)))}"] if _summary(idx["pair"].get((pid, sid))) else []),
                             *_source_evidence(sid, idx, profiles)],
                "in_csv": any(r["source_id"] == sid for r in by_pid.get(pid, [])),
            })
        out.append({
            "queue_id": f"mixed:{pid}", "kind": "mixed_ids", "player_id": pid,
            "reason": f"one stored player id has {len(sids)} source ids in the data check: {', '.join(sorted(str(s) for s in sids))}",
            "priced": pid in priced, "context": _summary(idx["pid"].get(pid)),
            "csv_links": [{"source_id": r["source_id"], "note": r["note"]} for r in by_pid.get(pid, [])],
            "candidates": cands,
            "accept": f"if one source id is the player, keep it in role and add `{pid},<source_id>,<what you checked>` to data/mappings/player_identity.csv; a wrong source key is a scorecard fix, not a link",
        })
    split = data_check.get("split_players") or {}
    for sid, pids in sorted((str(k), [str(p) for p in v]) for k, v in split.items()):
        cands = []
        for pid in pids:
            context = _summary(idx["pid"].get(pid))
            linked = [r for r in by_sid.get(sid, []) if r["player_id"] == pid]
            cands.append({
                "player_id": pid, "name": _most_common_name(idx["pid"].get(pid)), "context": context,
                "evidence": [f"the data check saw source id {sid} on our id {pid}", *([f"scraped rows: {context}"] if context else [])],
                "in_csv": bool(linked),
            })
        out.append({
            "queue_id": f"split:{sid}", "kind": "split_player", "source_id": sid, "player_ids": sorted(pids),
            "reason": f"one source id is attached to {len(pids)} stored player ids in the data check: {', '.join(sorted(pids))}",
            "priced": any(p in priced for p in pids),
            "csv_links": [{"player_id": r["player_id"], "source_id": r["source_id"], "note": r["note"]} for r in by_sid.get(sid, [])],
            "candidates": cands,
            "accept": f"if these ids are one person, add `{sid}` once and mark the other ids with a '{SHARED_NOTE}<name>' note; if they are two people, the source key on one is wrong",
        })
    out.sort(key=lambda c: (not c["priced"], c["kind"], c["queue_id"]))
    return out


# ------------------------------------------------------------------ known fixture conflicts
def _fixture_row(f: dict) -> dict:
    return {k: f.get(k) for k in ("a", "b", "start", "source", "fmt", "gender", "status", "result")}


def _fixture_item(kind: str, i1: int, f1: dict, i2: int, f2: dict, t1: float | None, t2: float | None,
                  evidence: list[str], reason: str) -> dict:
    gap = round((t2 - t1) / 3600, 1) if t1 is not None and t2 is not None else None
    return {
        "queue_id": f"fixture:{kind}:{i1}:{i2}", "kind": kind, "first": _fixture_row(f1), "second": _fixture_row(f2),
        "gap_hours": gap, "evidence": evidence, "reason": reason,
        "accept": "no automatic change; a person checks the schedule and books row and fixes the source data (guard f already drops a books stop-gap only when sides.find_scheduled settles it)",
    }


def fixture_conflicts(fixtures: list[dict]) -> list[dict]:
    """Known duplicate-fixture candidates, using the guard's side helpers and its 12 h window.

    This is a review queue only: no rows are rewritten and this is not a match registry.
    """
    out: list[dict] = []
    if not fixtures:
        return out
    by: dict[tuple, list[tuple[float, int, dict]]] = defaultdict(list)
    for i, f in enumerate(fixtures):
        t = _ts(f.get("start"))
        if t is not None:
            by[(f.get("gender"), frozenset((side_key(f.get("a")), side_key(f.get("b")))))].append((t, i, f))
    for rows in by.values():
        rows.sort(key=lambda r: r[0])
        for (t1, i1, f1), (t2, i2, f2) in zip(rows, rows[1:], strict=False):
            if t2 - t1 >= DUP_S:
                continue
            gap = round((t2 - t1) / 3600, 1)
            ev = [f"same side-key pair: {' v '.join(sorted(side_key(x) for x in (f1.get('a'), f1.get('b'))))}",
                  f"start {gap} h apart (within 12 h), same gender"]
            stopgap = "books" in (f1.get("source"), f2.get("source"))
            if stopgap:
                ev.append("one row is a books stop-gap; guard f already removes it only when it is the same scheduled match")
            out.append(_fixture_item("same_pair_within_12h", i1, f1, i2, f2, t1, t2, ev,
                                     f"{f1.get('a')} v {f1.get('b')} appears twice for the same pair within 12 h"))
    sched = [(f, f.get("a"), f.get("b"), _ts(f.get("start")), f.get("gender") == "female")
             for f in fixtures if f.get("source") != "books" and f.get("fmt") not in ("Test", "FC") and _ts(f.get("start")) is not None]
    for i, f in enumerate(fixtures):
        t = _ts(f.get("start"))
        if f.get("source") != "books" or f.get("fmt") in ("Test", "FC") or t is None:
            continue
        g = find_scheduled(f.get("a"), f.get("b"), t, f.get("gender") == "female", sched, warn_untagged_youth=True)
        if g is None:
            continue
        j = next((k for k, x in enumerate(fixtures) if x is g), -1)
        gt = _ts(g.get("start"))
        ev = [f"find_scheduled: the books sides '{f.get('a')}' v '{f.get('b')}' fit the scheduled '{g.get('a')}' v '{g.get('b')}'",
              "same gender and within the 90 min side window; side helpers (alike / same_pair) settle it"]
        out.append(_fixture_item("books_row_is_scheduled_match", i, f, j, g, t, gt, ev,
                                 f"the books row {f.get('a')} v {f.get('b')} is the scheduled {g.get('a')} v {g.get('b')} under other names"))
    out.sort(key=lambda c: c["queue_id"])
    return out


# ------------------------------------------------------------------ the queue
def build_queue(review: list[dict] | None = None, data_dir: Path = Path("data"), vb_dir: Path | None = None,
                fixtures: list[dict] | None = None, *, data_check: dict | None = None,
                matched_names: dict[str, list[dict]] | None = None, base: dict | None = None,
                priced: set[str] | None = None, now: str | None = None) -> dict:
    """Build the queue (no file writes). ``matched_names``/``base`` let tests feed the unmatched section directly."""
    data_dir = Path(data_dir)
    links = read_links(data_dir)
    problems = check_links(links)
    dc_supplied = data_check is not None
    if data_check is None:
        dc_supplied = (data_dir / "state" / "data_check.json").exists()
        data_check = _read(data_dir / "state" / "data_check.json", {}) or {}
    idx = evidence_index(data_dir)
    profiles = load_profiles(data_dir)
    if priced is None:
        priced = set(ident.collect_books((vb_dir / "out") if vb_dir else None))
    if matched_names is None and vb_dir is not None:
        matched_names = ls.unmatched_names(vb_dir)
    if matched_names and base is None:
        base = ls.load_base(data_dir)
    unmatched = unmatched_items(matched_names or {}, base or {})
    items = player_items(review or [], data_check, links, idx, profiles)
    conflicts = conflict_items(data_check, links, idx, profiles, priced)
    fixture = fixture_conflicts(fixtures or [])
    queue = {
        "v": 1,
        "generated_at_utc": now or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "note": ("The hand-checked CSV is the only way a link is accepted. This queue is read-only: it does not write "
                 "identity.json, a mapping or a fixture. Add a reviewed line with a note, then rebuild."),
        "inputs": {"review": review is not None, "fixtures": fixtures is not None,
                   "value_bets": matched_names is not None, "data_check": dc_supplied},
        "counts": {"priced_players_no_source_link": len(items), "priced_names_no_base_player": len(unmatched),
                   "identity_conflicts": len(conflicts), "fixture_conflicts": len(fixture),
                   "priced_identity_conflicts": sum(1 for c in conflicts if c.get("priced")),
                   "hand_links": len(links), "hand_link_problems": len(problems),
                   "without_reason": sum(1 for it in [*items, *unmatched, *conflicts, *fixture] if not it.get("reason"))},
        "hand_link_problems": problems,
        "players": items, "unmatched": unmatched, "identity_conflicts": conflicts, "fixture_conflicts": fixture,
    }
    return queue


def _md(s) -> str:
    return str(s or "").replace("|", "\\|").replace("\n", " ")


def to_markdown(q: dict) -> str:
    """The queue as a job-summary table; the JSON has every candidate and every conflict."""
    c = q.get("counts") or {}
    inputs = q.get("inputs") or {}
    lines = ["### Identity review queue", "",
             "The hand-checked CSV is the only way to accept a link. Add `<player_id>,<source_id>,<what you checked>` to "
             "`data/mappings/player_identity.csv` (or `<book name>,<player_id>` to `value_bets/mappings/players.csv`), "
             "then rebuild. Nothing in this queue is applied automatically.", "",
             f"{c.get('priced_players_no_source_link', 0)} priced players have no source link; "
             f"{c.get('priced_names_no_base_player', 0)} priced book names have no Base player; "
             f"{c.get('identity_conflicts', 0)} known identity conflicts ({c.get('priced_identity_conflicts', 0)} priced); "
             f"{c.get('fixture_conflicts', 0)} fixture conflicts; "
             f"{c.get('hand_link_problems', 0)} problems in the hand-checked CSV."]
    lines += ["", "#### Priced players with no source link", "",
              "| player | our id | reason | candidates (evidence in the JSON) |", "|---|---|---|---|"]
    if not inputs.get("review", True):
        lines.append("| - | - | the identity_review.json file was not supplied, so this section was not checked | - |")
    for it in q.get("players") or []:
        cands = "; ".join(
            f"{i + 1}. `{x['source_id']}` {_md(x['source_name'])}"
            + (f" (blocked: linked to {x['already_linked_to']})" if x.get("already_linked_to") else "")
            + (f" — {_md('; '.join(x['evidence'][:2]))}" if x.get("evidence") else "")
            for i, x in enumerate((it.get("candidates") or [])[:3])) or "no candidate suggested"
        lines.append(f"| {_md(it['name'])} | `{it['player_id']}` | {_md(it['reason'])} | {cands} |")
    if not q.get("players") and inputs.get("review", True):
        lines.append("| - | - | no priced player is waiting for a source link | - |")
    lines += ["", "#### Priced book names with no Base player", "",
              "| printed name | reason | candidates |", "|---|---|---|"]
    if not inputs.get("value_bets", True):
        lines.append("| - | the value_bets input was not loaded, so this section was not checked | - |")
    for it in (q.get("unmatched") or [])[:LIMIT_NAMES]:
        cands = ", ".join(f"`{x['player_id']}` {_md(x['base_name'])} ({_md(x['name_fit'])})" for x in it.get("candidates") or []) or "-"
        lines.append(f"| {_md(it['name'])} | {_md(it['reason'])} | {cands} |")
    if len(q.get("unmatched") or []) > LIMIT_NAMES:
        lines.append(f"| … {len(q['unmatched']) - LIMIT_NAMES} more | see the JSON | |")
    if not q.get("unmatched") and inputs.get("value_bets", True):
        lines.append("| - | no priced book name is waiting for a Base player | - |")
    conflicts = q.get("identity_conflicts") or []
    lines += ["", "#### Known identity conflicts", "",
              "| kind | id(s) | priced | reason |", "|---|---|---|---|"]
    if not inputs.get("data_check", True):
        lines.append("| - | - | - | data_check.json was not supplied, so this section was not checked |")
    for it in conflicts[:LIMIT_NAMES]:
        who = it.get("player_id") or it.get("source_id")
        lines.append(f"| {it['kind']} | `{who}` | {'yes' if it.get('priced') else 'no'} | {_md(it['reason'])} |")
    if len(conflicts) > LIMIT_NAMES:
        lines.append(f"| … | {len(conflicts) - LIMIT_NAMES} more in the JSON | | |")
    if not conflicts and inputs.get("data_check", True):
        lines.append("| - | - | - | none known |")
    fxs = q.get("fixture_conflicts") or []
    lines += ["", "#### Known fixture conflicts", ""]
    for it in fxs[:LIMIT_NAMES]:
        lines.append(f"- {_md(it['reason'])} — {'; '.join(_md(e) for e in it.get('evidence') or [])}")
    if len(fxs) > LIMIT_NAMES:
        lines.append(f"- … {len(fxs) - LIMIT_NAMES} more in the JSON")
    if not fxs and inputs.get("fixtures", True):
        lines.append("- none in the fixtures data given")
    elif not fxs:
        lines.append("- no fixtures.json was supplied, so fixture conflicts were not checked")
    problems = q.get("hand_link_problems") or []
    if problems:
        lines += ["", "#### Hand-checked CSV problems", "", *[f"- {_md(p)}" for p in problems[:LIMIT_NAMES]]]
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--data", type=Path, default=Path("data"))
    ap.add_argument("--vb", type=Path, default=Path("value_bets"))
    ap.add_argument("--review", type=Path, default=None, help="identity_review.json written by the site build")
    ap.add_argument("--fixtures", type=Path, default=None, help="the built fixtures.json (optional)")
    ap.add_argument("--out", type=Path, default=None, help="write the queue JSON here")
    ap.add_argument("--summary", type=Path, default=None, help="append the markdown queue to this file")
    ap.add_argument("--check", action="store_true", help="exit 1 when the hand-checked CSV has a duplicate id or a link without a note")
    a = ap.parse_args(argv)
    review = _read(a.review, []) if a.review and a.review.exists() else None
    if review is not None and not isinstance(review, list):
        review = []
    fixtures = _read(a.fixtures, []) if a.fixtures and a.fixtures.exists() else None
    if fixtures is not None and not isinstance(fixtures, list):
        fixtures = []
    q = build_queue(review, a.data, a.vb if a.vb.is_dir() else None, fixtures)
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps(q, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
    text = to_markdown(q)
    if a.summary:
        with open(a.summary, "a", encoding="utf-8") as fh:
            fh.write("\n" + text)
    print(text)
    return 1 if a.check and q["hand_link_problems"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
