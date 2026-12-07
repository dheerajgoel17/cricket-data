"""Link provisional (scraped) player names to Base registry IDs, and read canonical + provisional together.

Scrapers such as Source A give full names ("Harry Brook"); Base uses initials ("HC Brook") and an 8-hex
registry id. `link_players` fills `player_id` in provisional files from, in order:
  0. an unambiguous hand-checked source player key from player_identity.csv;
  1. data/mappings/player_aliases.csv (raw_name, team, player_id), team may be blank (and a name all its aliases give to one player
     stands in for a minted id on any other team);
  2. an exact name match within the team's canonical roster;
  3. same surname + compatible first name/initials, accepted only when exactly one roster player fits;
  4. a team Base has no roster for at all (Afghanistan, many associates): the one Base player with exactly this full name on any team, else
     a minted id (`minted_id`), so the side's matches build a history and its players can be priced like any other;
  5. a newcomer to a side Base does cover: a full name that nobody in Base could be (`new_to_base`) gets a minted id too.
Anything else stays blank and is listed in data/provisional_unmatched.csv.
"""
from __future__ import annotations

import csv
import difflib
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Iterator
from datetime import date, timedelta

from .models import MATCH_FIELDS, PLAYER_FIELDS
from .store import Store

UNMATCHED_FIELDS = ["date", "match_id", "team", "player", "reason", "candidates"]


def _fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in s if not unicodedata.combining(c))


def _tokens(name: str) -> list[str]:
    return [t for t in re.split(r"[\s.\-]+", _fold(name).strip()) if t]


def _key(name: str) -> str:
    return " ".join(t.lower() for t in _tokens(name))


def _team(s: str) -> str:
    s = (s or "").lower().replace("&", " and ")
    s = re.sub(r"\(.*?\)", "", s)
    s = re.sub(r"\s+(women|w)$", "", s.strip())
    k = re.sub(r"[^a-z0-9]", "", s)
    return {"rocks": "boland", "bolandrocks": "boland"}.get(k, k)


def _gender(g: str, team: str = "") -> str:
    g = (g or "").lower()
    if g in ("male", "female"):
        return g
    return "female" if re.search(r"\b(women|w)$", (team or "").lower().strip()) else "male"


def _initials(tok: str) -> bool:
    return tok.isalpha() and tok.isupper() and len(tok) <= 4


def _first_ok(raw_first: list[str], canon_first: list[str]) -> bool:
    """Do the given-name tokens agree? ('Harry' vs 'HC', 'Abhishek' vs 'Abhishek', 'Q' vs 'Quinton')."""
    if not raw_first or not canon_first:
        return False
    r0, c0 = raw_first[0], canon_first[0]
    if r0.lower() == c0.lower():
        return True
    if _initials(c0) and not _initials(r0):
        return c0[0] == raw_first[0][0].upper()
    if _initials(r0) and not _initials(c0):
        return r0[0] == c0[0].upper()
    if _initials(r0) and _initials(c0):
        return r0 == c0
    return False


def load_aliases(store: Store) -> dict[tuple[str, str], str]:
    p = store.root / "mappings" / "player_aliases.csv"
    out: dict[tuple[str, str], str] = {}
    if p.exists():
        with p.open(encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                if r.get("raw_name") and r.get("player_id"):
                    out[(_key(r["raw_name"]), _team(r.get("team", "")))] = r["player_id"].strip()
    return out


def aliases_by_name(store: Store) -> dict[tuple[str, str], str]:
    """(gender, name) -> id, for a name every hand-checked alias of that gender gives to one player.

    Only a stand-in for a minted id (itself keyed by name and gender alone): a youth, A or domestic side Base has no roster of
    would otherwise give a checked player a second id on each new team name."""
    p = store.root / "mappings" / "player_aliases.csv"
    ids: dict[tuple[str, str], set[str]] = defaultdict(set)
    if p.exists():
        with p.open(encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                if r.get("raw_name") and r.get("player_id") and r.get("team"):
                    ids[(_gender("", r["team"]), _key(r["raw_name"]))].add(r["player_id"].strip())
    return {k: next(iter(v)) for k, v in ids.items() if len(v) == 1}


def _checked_source_players(store: Store) -> dict[str, str]:
    """Use only single-owner manual source keys; repeated keys can be photo-only site links."""
    path = store.root / "mappings" / "player_identity.csv"
    if not path.exists():
        return {}
    pairs: dict[str, set[str]] = defaultdict(set)
    owners: dict[str, str] = {}
    with path.open(encoding="utf-8", newline="") as fh:
        rows = csv.DictReader(line for line in fh if line.strip() and not line.lstrip().startswith("#"))
        for r in rows:
            pid, sid = ((r.get(k) or "").strip() for k in ("player_id", "source_id"))
            if re.fullmatch(r"[0-9a-f]{8}", pid) and sid:
                pairs[sid].add(pid)
                owners[pid] = sid
    return {sid: pid for sid, ids in pairs.items() if len(ids) == 1
            for pid in ids if owners[pid] == sid}


def build_rosters(store: Store, years: int = 6) -> dict[str, dict[str, tuple[str, str, int]]]:
    """team -> {player_id: (latest name, last date, appearances)} from canonical player rows."""
    cut = str(date.today().year - years)
    ros: dict[tuple[str, str], dict[str, list]] = defaultdict(dict)
    for m in store.months("players"):
        if m < cut:
            continue
        gender = {r["match_id"]: _gender(r.get("gender", "")) for r in store.read("matches", m)}
        for r in store.read("players", m):
            pid = r.get("player_id")
            if not pid:
                continue
            t = ros[(_team(r["team"]), gender.get(r["match_id"], "male"))]
            cur = t.get(pid)
            if cur is None:
                t[pid] = [r["player"], r["date"], 1]
            else:
                cur[2] += 1
                if r["date"] >= cur[1]:
                    cur[0], cur[1] = r["player"], r["date"]
    return {t: {pid: tuple(v) for pid, v in d.items()} for t, d in ros.items()}


def resolve(raw: str, team: str, rosters, aliases, gender: str = "") -> tuple[str, str, str]:
    """-> (player_id, reason, candidates). player_id '' when unmatched."""
    tk = _team(team)
    pid = aliases.get((_key(raw), tk)) or aliases.get((_key(raw), ""))
    if pid:
        return pid, "alias", ""
    roster = rosters.get((tk, _gender(gender, team)), {})
    if not roster:
        return "", "team_not_in_cricsheet", ""
    exact = [p for p, (n, _, _) in roster.items() if _key(n) == _key(raw)]
    if len(exact) == 1:
        return exact[0], "exact", ""
    rt = _tokens(raw)
    if not rt:
        return "", "empty_name", ""
    cands = []
    for p, (n, _, _) in roster.items():
        ct = _tokens(n)
        if not ct:
            continue
        # surname = last token; also allow a two-token surname ('de Kock', 'van der Dussen')
        for k in (1, 2, 3):
            if len(rt) > k and len(ct) > k and [x.lower() for x in rt[-k:]] == [x.lower() for x in ct[-k:]]:
                if _first_ok(rt[:-k], ct[:-k]):
                    cands.append(p)
                break
    cands = sorted(set(cands))
    reason = "surname_initial"
    if not cands:
        # 'Prasidh Krishna' -> 'M Prasidh Krishna', 'Varun Chakaravarthy' -> 'CV Varun': every non-initial
        # Base token is in the raw name (fuzzy, for spellings like Nitish/Nithish)
        raw_l = [t.lower() for t in rt]

        def has(tok):
            return any(t == tok or (len(tok) >= 5 and difflib.SequenceMatcher(None, t, tok).ratio() >= 0.85)
                       for t in raw_l)
        for p, (n, _, _) in roster.items():
            ct = _tokens(n)
            full = [t.lower() for t in ct if not _initials(t)]
            if not (full and all(has(t) for t in full) and (len(full) >= 2 or len(rt) == 2)):
                continue
            if len(full) == 1:
                # A single-word Base entry with initials ('CV Varun' -> 'Varun Chakaravarthy') must not
                # bypass surname_initial when both share a surname ('J Richards' vs 'Richard Seletswane',
                # 'RS Pillay' vs 'Semal Pillay', 'M Manack' vs 'Armaan Manack'), and every remaining raw
                # token must match one of Base's initials.
                if rt[-1].lower() == ct[-1].lower():
                    continue
                ini = {ch.lower() for t in ct if _initials(t) for ch in t}
                unmatched = [t.lower() for t in rt if t.lower() != full[0]
                             and not (len(full[0]) >= 5 and difflib.SequenceMatcher(None, t.lower(), full[0]).ratio() >= 0.85)]
                if unmatched and (not ini or any(u[0] not in ini for u in unmatched)):
                    continue
            cands.append(p)
        cands, reason = sorted(set(cands)), "token_subset"
    if len(cands) == 1:
        return cands[0], reason, ""
    if len(cands) > 1:
        return "", "ambiguous", ";".join(f"{roster[p][0]}={p}" for p in cands)
    return "", "no_candidate", ""


def minted_id(name: str, gender: str = "male") -> str:
    """An id for a player of a team Base publishes nothing for: 8 hex of the full name and gender, so every match of theirs shares it.
    Deterministic, so a later run (or a reader) recomputes it; a Base id for the player replaces it with a line in player_aliases.csv."""
    return hashlib.sha1(f"minted|{_gender(gender)}|{_key(name)}".encode()).hexdigest()[:8]


def new_to_base(raw: str, team: str, rosters, everyone: dict[str, set[str]], gender: str = "") -> bool:
    """True when a scraped full name cannot reasonably be anybody Base already has, so minting an id splits no history. Deliberately strict (a blank is
    fixed by one alias line, a split history misprices a player). All of:
    a given name and a surname (initials alone say too little); no Base player of this gender, in any year, whose surname is (nearly) any word of the name
    ('Hanuma Vihari' is 'GH Vihari'); nobody on this side sharing a name word of four letters or more ('Varun Chakaravarthy' is 'CV Varun'), or whose
    initials spell the name's first letters ('Wanindu Hasaranga' is 'PWH de Silva'). ``everyone``: gender -> every Base name."""
    rt = _tokens(raw)
    if len(rt) < 2 or _initials(rt[0]) or len(rt[-1]) < 3:
        return False

    def near(a: str, b: str) -> bool:
        return a == b or (min(len(a), len(b)) >= 5 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.85)

    g = _gender(gender, team)
    words = [t.lower() for t in rt if len(t) >= 4]
    surnames = {t[-1].lower() for n in everyone.get(g, ()) if (t := _tokens(n))}
    if any(near(w, s) for w in [*words, rt[-1].lower()] for s in surnames):
        return False
    spell = re.compile(".*".join(t[0].upper() for t in (rt[0], rt[-1])))
    for name, _, _ in rosters.get((_team(team), g), {}).values():
        ct = _tokens(name)
        if any(_initials(t) and spell.search(t) for t in ct):
            return False
        if any(near(w, t.lower()) for t in ct if len(t) >= 4 for w in words):
            return False
    return True


def link_players(store: Store, today: date | None = None) -> dict[str, int]:
    """Fill player_id in every provisional JSON file; write data/provisional_unmatched.csv."""
    rosters, aliases = build_rosters(store), load_aliases(store)
    source_players = _checked_source_players(store)
    named = aliases_by_name(store)
    by_name: dict[tuple[str, str], set[str]] = defaultdict(set)  # (gender, full name) -> Base ids, for a side Base has no roster of
    for (_, g), ros in rosters.items():
        for pid, (n, _, _) in ros.items():
            by_name[(g, _key(n))].add(pid)
    base_ids = {p for ids in by_name.values() for p in ids}
    everyone: dict[str, set[str]] = defaultdict(set)  # gender -> every name Base has ever listed, for `new_to_base`
    for (_, g), ros in build_rosters(store, years=100).items():
        everyone[g].update(n for n, _, _ in ros.values())
    stats = {"files": 0, "rows": 0, "already": 0, "linked": 0, "minted": 0, "unmatched": 0, "files_changed": 0}
    unmatched = []
    for path in sorted((store.root / "provisional").glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        stats["files"] += 1
        changed = False
        players = doc.get("players", [])
        pid_counts = Counter(pl["player_id"] for pl in players if pl.get("player_id"))
        # A name-only guess must not claim an id first when the source identifies someone else in this match.
        for pl in sorted(players, key=lambda pl: pl.get("source_player_id", "") not in source_players):
            stats["rows"] += 1
            checked = source_players.get(pl.get("source_player_id", ""), "")
            if pl.get("player_id"):
                # An id minted before Base (or a hand-checked alias) knew the player is replaced once the alias exists, so a scrape that raced a mapping fix heals itself.
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                old_pid = pl["player_id"]
                alias = checked or aliases.get((_key(pl.get("player", "")), _team(pl.get("team", "")))) or aliases.get((_key(pl.get("player", "")), ""))
                alias = alias or named.get((g, _key(pl.get("player", ""))))
                if alias and alias != old_pid and old_pid == minted_id(pl.get("player", ""), g) and pid_counts[alias] == 0:
                    pl["player_id"], changed = alias, True
                    pid_counts[old_pid] -= 1
                    pid_counts[alias] += 1
                    stats["linked"] += 1
                    continue
                if not checked and old_pid == minted_id(pl.get("player", ""), g):  # Base has since listed him for this side: his Base id replaces the minted one
                    found, reason, _ = resolve(pl.get("player", ""), pl.get("team", ""), rosters, aliases, doc.get("gender", ""))
                    if found and reason in ("exact", "surname_initial") and pid_counts[found] == 0:
                        pl["player_id"], changed = found, True
                        pid_counts[old_pid] -= 1
                        pid_counts[found] += 1
                        stats["linked"] += 1
                        continue
                stats["already"] += 1
                continue
            pid, reason, cands = ((checked, "source_key", "") if checked else
                                  resolve(pl.get("player", ""), pl.get("team", ""), rosters, aliases, doc.get("gender", "")))
            minted_now = False
            if not pid and reason == "team_not_in_cricsheet" and _key(pl.get("player", "")):
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                same = by_name.get((g, _key(pl["player"])), set())
                if len(same) == 1:
                    pid = next(iter(same))
                elif (m := minted_id(pl["player"], g)) not in base_ids:
                    pid, minted_now = m, True
                else:
                    reason = "id_clash"
            elif not pid and reason == "no_candidate":
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                if new_to_base(pl.get("player", ""), pl.get("team", ""), rosters, everyone, g) and (m := minted_id(pl["player"], g)) not in base_ids:
                    pid, minted_now = m, True
            if minted_now and (known := named.get((_gender(doc.get("gender", ""), pl.get("team", "")), _key(pl["player"])))):
                pid, minted_now = known, False
            if pid and pid_counts[pid] > 0:
                cands = pid
                pid, reason, minted_now = "", "duplicate_id", False
            if pid:
                pl["player_id"], changed = pid, True
                pid_counts[pid] += 1
                if minted_now:
                    stats["minted"] += 1
                stats["linked"] += 1
            else:
                stats["unmatched"] += 1
                unmatched.append({"date": doc.get("date", ""), "match_id": doc.get("match_id", ""),
                                  "team": pl.get("team", ""), "player": pl.get("player", ""),
                                  "reason": reason, "candidates": cands})
        if changed:
            path.write_text(json.dumps(doc, indent=2, sort_keys=True) + "\n", encoding="utf-8")
            stats["files_changed"] += 1
    rep = store.root / "provisional_unmatched.csv"
    unmatched.sort(key=lambda r: (r["date"], r["match_id"], r["player"]))
    with rep.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=UNMATCHED_FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(unmatched)
    return stats


# ---------------------------------------------------------------- combined reads
def _fixture_key(d: str, a: str, b: str) -> tuple[str, frozenset]:
    return d, frozenset({_team(a), _team(b)})


def _provisional_docs(store: Store) -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted((store.root / "provisional").glob("*.json"))]


def pending_provisional(store: Store) -> list[dict]:
    """Provisional docs whose fixture is not yet in the canonical store (+/-1 day). Deduped by fixture."""
    docs = _provisional_docs(store)
    months = set()
    for d in docs:
        try:
            x = date.fromisoformat(d.get("date", ""))
        except ValueError:
            continue
        months |= {(x + timedelta(days=i)).isoformat()[:7] for i in (-1, 1)}
    canon = set()
    for m in months:
        for r in store.read("matches", m):
            canon.add(_fixture_key(r["date"], r["team_a"], r["team_b"]))
    out, seen = [], set()
    taped = store.balls_match_ids()  # a fixture saved under two page names: keep the one whose ball-by-ball is stored
    for d in sorted(docs, key=lambda d: d.get("match_id") not in taped):
        try:
            x = date.fromisoformat(d.get("date", ""))
        except ValueError:
            continue
        keys = [_fixture_key((x + timedelta(days=i)).isoformat(), d["team_a"], d["team_b"]) for i in (-1, 0, 1)]
        if any(k in canon for k in keys) or keys[1] in seen or d["match_id"] in seen:
            continue
        seen |= {keys[1], d["match_id"]}
        out.append(d)
    return out


def iter_combined(store: Store, kind: str, include_provisional: bool = True) -> Iterator[dict[str, str]]:
    """Canonical rows, then provisional rows for matches Base has not published yet."""
    yield from store.iter_all(kind)
    if not include_provisional:
        return
    fields = MATCH_FIELDS if kind == "matches" else PLAYER_FIELDS
    for d in pending_provisional(store):
        if kind == "matches":
            yield {f: str(d.get(f, "")) for f in fields}
        else:
            for pl in d.get("players", []):
                yield {f: str(pl.get(f, "")) for f in fields}


def freshness(store: Store, today: date | None = None) -> dict:
    today = today or date.today()
    newest = ""
    for m in reversed(store.months("matches")):
        rows = [r["date"] for r in store.read("matches", m) if r.get("status", "canonical") == "canonical"]
        if rows:
            newest = max(rows)
            break
    age = (today - date.fromisoformat(newest)).days if newest else None
    pend = pending_provisional(store)
    after = [d for d in pend if newest and d.get("date", "") > newest]
    return {"newest_canonical": newest, "age_days": age, "provisional_pending": len(pend),
            "provisional_after_canonical": len(after),
            "newest_provisional": max((d.get("date", "") for d in pend), default="")}


