"""Link provisional (scraped) player names to Base registry IDs, and read canonical + provisional together.

Scrapers such as Source A give full names ("Harry Brook"); Base uses initials ("HC Brook") and an 8-hex
registry id. `link_players` fills `player_id` in provisional files from, in order:
  0. an unambiguous hand-checked source player key from player_identity.csv (a minted row of the same name on the same team joins that id too);
  1. data/mappings/player_aliases.csv (raw_name, team, player_id), team may be blank (and a name all its aliases give to one player
     stands in for a minted id on any other team);
  2. an exact name match within the team's canonical roster;
  3. same surname + compatible first name/initials, accepted only when exactly one roster player fits;
  4. a team Base has no roster for at all (Afghanistan, many associates): the one Base player with exactly this full name on any team, else
     a minted id (`minted_id`), so the side's matches build a history and its players can be priced like any other;
  5. a newcomer to a side Base does cover: a full name that nobody in Base could be (`new_to_base`) gets a minted id too.
  6. a name the team's roster does not hold (a player who has moved), when the source's own player number on the row already belongs to exactly one
     player in the scraped rows and one of those rows spells the name the same (`_source_history`).
Anything else stays blank and is listed in data/provisional_unmatched.csv; an ambiguous name is never settled this way.
A name guess (surname + initial and the like) also has to be one person (`_same_person`): a Base id does not take a match from long before its debut, nor a
second given name. Rows linked wrongly before are moved to the name's own minted id; a hand-checked alias or source key always wins.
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
from .provisional import claimed_canonicals, figures_of, read_docs, same_meeting_a_day_off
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


DEBUT_SLACK = 5 * 365  # a backfilled scorecard may be older than Base's first sight of a player, but not by more than this


def _similar(a: str, b: str) -> bool:
    return a == b or difflib.SequenceMatcher(None, a, b).ratio() >= 0.72


def _given(name: str) -> str:
    """The spelled-out first name, lower case; "" for initials or a single word."""
    t = _tokens(name)
    return t[0].lower() if len(t) > 1 and not _initials(t[0]) else ""


def base_players(store: Store) -> dict[str, tuple[str, str, set[str]]]:
    """player_id -> (latest Base name, first date, team keys) over all of Base."""
    out: dict[str, tuple[str, str, set[str]]] = {}
    for m in store.months("players"):
        for r in store.read("players", m):
            if pid := r.get("player_id"):
                _, first, teams = out.get(pid, ("", r["date"], set()))
                out[pid] = (r["player"], min(first, r["date"]), teams | {_team(r.get("team", ""))} - {""})
    return out


def _owners(docs, base: dict[str, tuple[str, str, set[str]]], rosters, aliases) -> tuple[dict[str, str], dict[str, str]]:
    """Base id -> the given name its scraped rows belong to (Base's own when it spells one, else the most seen of those starting with Base's initial),
    and Base id -> the source's key of the player with that name, where a row carries one."""
    seen: dict[str, Counter] = defaultdict(Counter)
    keys: dict[str, Counter] = defaultdict(Counter)  # (id) -> Counter of (given, source key)
    for doc in docs:
        for pl in doc.get("players", []):
            if pl.get("split_from"):
                continue
            pid = pl.get("player_id", "")
            if not pid or pid == minted_id(pl.get("player", ""), _gender(doc.get("gender", ""), pl.get("team", ""))):
                # a row about to be linked, or one moved off an id before, still counts: the answer must not change from run to run
                pid = resolve(pl.get("player", ""), pl.get("team", ""), rosters, aliases, doc.get("gender", ""))[0]
            if pid in base and _given(pl.get("player", "")) and _debut_ok(base[pid], pl.get("player", ""), doc.get("date", "")):
                seen[pid][_given(pl["player"])] += 1
                if pl.get("source_player_id"):
                    keys[pid][(_given(pl["player"]), pl["source_player_id"])] += 100 if _team(pl.get("team", "")) in base[pid][2] else 1  # a Base team says more
    out = {}
    for pid, names in seen.items():
        name = base[pid][0]
        fits = [g for g in names if g[0] == name[:1].lower()] or list(names)
        spelled = [t.lower() for t in _tokens(name)[:-1] if not _initials(t) and len(t) > 2]  # 'P Nitesh Reddy' says who it is
        out[pid] = spelled[0] if spelled else max(fits, key=lambda g: (names[g], g))
    own_key = {}
    for pid, found in keys.items():
        mine = {k: n for (g, k), n in found.items() if _similar(g, out[pid])}
        if mine:
            own_key[pid] = max(mine, key=lambda k: (mine[k], k))
    return out, own_key


def _debut_ok(base_row: tuple[str, str, set[str]], raw: str, day: str) -> bool:
    name, first = base_row[:2]
    if _key(name) == _key(raw) or not day:
        return True
    try:
        return (date.fromisoformat(first) - date.fromisoformat(day)).days <= DEBUT_SLACK
    except ValueError:
        return True


def _same_person(pid: str, pl: dict, day: str, base: dict[str, tuple[str, str, set[str]]], owners: tuple[dict[str, str], dict[str, str]]) -> bool:
    """Can this scraped row on this date be Base player `pid`? Yes for the right name on a team Base lists them for, or the owner's source key; no for
    another source key; else only a spelled-out name or a date long before the debut can say no."""
    if pid not in base:
        return True
    raw, sid, given, owner = pl.get("player", ""), pl.get("source_player_id", ""), _given(pl.get("player", "")), owners[0].get(pid, "")
    if sid and owners[1].get(pid) == sid:
        return True
    if not _debut_ok(base[pid], raw, day):
        return False
    if _team(pl.get("team", "")) in base[pid][2] and (_key(base[pid][0]) == _key(raw) or (given and _similar(given, owner))):
        return True
    if sid and pid in owners[1]:
        return False
    if _key(base[pid][0]) == _key(raw):
        return True
    return not given or not owner or any(_similar(t.lower(), owner) for t in _tokens(raw)[:-1])  # any given word: some names lead with the family's


def _named_by_checked_key(docs: list[dict], source_players: dict[str, str]) -> dict[tuple[str, str, str], str]:
    """(gender, full name, team) -> id, for a name whose rows on that team the source's own hand-checked key (player_identity.csv) gives to one player.

    A row scraped before the key was checked, or from a page that carried no key, got the name's minted id; this lets that row join the
    player's checked id, so one player never keeps two histories (Nathan McSweeney's Australia A one-dayers sat under a minted id while
    his other rows had his Base id). Scoped to the team: a name alone is not one person (Afghanistan's Rashid Khan is not Nepal's)."""
    ids: dict[tuple[str, str, str], set[str]] = defaultdict(set)
    for doc in docs:
        for pl in doc.get("players", []):
            if (pid := source_players.get(pl.get("source_player_id", ""), "")) and _key(pl.get("player", "")) and _team(pl.get("team", "")):
                ids[(_gender(doc.get("gender", ""), pl.get("team", "")), _key(pl["player"]), _team(pl["team"]))].add(pid)
    return {k: next(iter(v)) for k, v in ids.items() if len(v) == 1}


def _source_history(docs: list[dict]) -> dict[str, tuple[str, str, set[str]]]:
    """Source player key -> (player id, gender, name keys), for a key whose linked rows all name one player who carries no other key. A key seen on two
    players says nothing, and neither does a player with two keys: that is two namesakes under one id, or an old wrong link."""
    ids: dict[str, set[tuple[str, str]]] = defaultdict(set)
    names: dict[str, set[str]] = defaultdict(set)
    for doc in docs:
        for pl in doc.get("players", []):
            if (sid := pl.get("source_player_id", "")) and pl.get("player_id") and not pl.get("split_from"):
                ids[sid].add((pl["player_id"], _gender(doc.get("gender", ""), pl.get("team", ""))))
                names[sid].add(_key(pl.get("player", "")))
    keys = Counter(pid for found in ids.values() for pid in {p for p, _ in found})
    return {sid: (pid, g, names[sid]) for sid, found in ids.items() if len(found) == 1 for pid, g in found if keys[pid] == 1}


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
    stats = {"files": 0, "rows": 0, "already": 0, "linked": 0, "minted": 0, "unmatched": 0, "split": 0, "files_changed": 0}
    unmatched = []
    saved = read_docs(store)
    paths, docs = [p for p, _ in saved], [d for _, d in saved]
    base = base_players(store)
    owners = _owners(docs, base, rosters, aliases)
    keyed = _named_by_checked_key(docs, source_players)
    history = _source_history(docs)
    for path, doc in zip(paths, docs, strict=True):
        stats["files"] += 1
        changed = False
        players = doc.get("players", [])
        pid_counts = Counter(pl["player_id"] for pl in players if pl.get("player_id"))
        # A name-only guess must not claim an id first when the source identifies someone else in this match.
        for pl in sorted(players, key=lambda pl: pl.get("source_player_id", "") not in source_players):
            stats["rows"] += 1
            checked = source_players.get(pl.get("source_player_id", ""), "")
            if (left := pl.get("split_from")) and pl.get("player_id"):
                # moved off a wrong id before: a hand-checked line or the source's own key may move it on, a name guess never
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                back = checked or aliases.get((_key(pl.get("player", "")), _team(pl.get("team", "")))) or aliases.get((_key(pl.get("player", "")), ""))
                if not back and pl.get("source_player_id") and owners[1].get(left) == pl["source_player_id"]:
                    back = left
                if back and back != pl["player_id"] and pid_counts[back] == 0:
                    pid_counts[pl["player_id"]] -= 1
                    pid_counts[back] += 1
                    pl["player_id"], changed = back, True
                    del pl["split_from"]
                    stats["linked"] += 1
                else:
                    stats["already"] += 1
                continue
            if pl.get("player_id"):
                # An id minted before Base (or a hand-checked alias) knew the player is replaced once the alias exists, so a scrape that raced a mapping fix heals itself.
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                old_pid = pl["player_id"]
                alias = checked or aliases.get((_key(pl.get("player", "")), _team(pl.get("team", "")))) or aliases.get((_key(pl.get("player", "")), ""))
                alias = alias or named.get((g, _key(pl.get("player", "")))) or keyed.get((g, _key(pl.get("player", "")), _team(pl.get("team", ""))))
                if alias and alias != old_pid and old_pid == minted_id(pl.get("player", ""), g) and pid_counts[alias] == 0:
                    pl["player_id"], changed = alias, True
                    pid_counts[old_pid] -= 1
                    pid_counts[alias] += 1
                    stats["linked"] += 1
                    continue
                if not checked and old_pid == minted_id(pl.get("player", ""), g):  # Base has since listed him for this side: his Base id replaces the minted one
                    found, reason, _ = resolve(pl.get("player", ""), pl.get("team", ""), rosters, aliases, doc.get("gender", ""))
                    if found and reason in ("exact", "surname_initial") and pid_counts[found] == 0 and _same_person(found, pl, doc.get("date", ""), base, owners):
                        pl["player_id"], changed = found, True
                        pid_counts[old_pid] -= 1
                        pid_counts[found] += 1
                        stats["linked"] += 1
                        continue
                # Linked by a name guess to a player it cannot be: give the name its own id.
                if alias != old_pid and checked != old_pid and not _same_person(old_pid, pl, doc.get("date", ""), base, owners):
                    own = minted_id(pl["player"], g)
                    if own not in base_ids and pid_counts[own] == 0:
                        pl["player_id"], pl["split_from"], changed = own, old_pid, True
                        pid_counts[old_pid] -= 1
                        pid_counts[own] += 1
                        stats["split"] += 1
                        continue
                stats["already"] += 1
                continue
            pid, reason, cands = ((checked, "source_key", "") if checked else
                                  resolve(pl.get("player", ""), pl.get("team", ""), rosters, aliases, doc.get("gender", "")))
            minted_now = False
            if pid and reason in ("exact", "surname_initial", "token_subset") and not _same_person(pid, pl, doc.get("date", ""), base, owners):
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                pid, minted_now = minted_id(pl["player"], g), True
            if not pid and reason == "team_not_in_cricsheet" and _key(pl.get("player", "")):
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                same = by_name.get((g, _key(pl["player"])), set())
                if len(same) == 1 and _same_person(next(iter(same)), pl, doc.get("date", ""), base, owners):
                    pid = next(iter(same))
                elif (m := minted_id(pl["player"], g)) not in base_ids:
                    pid, minted_now = m, True
                else:
                    reason = "id_clash"
            elif not pid and reason == "no_candidate":
                g = _gender(doc.get("gender", ""), pl.get("team", ""))
                if new_to_base(pl.get("player", ""), pl.get("team", ""), rosters, everyone, g) and (m := minted_id(pl["player"], g)) not in base_ids:
                    pid, minted_now = m, True
                elif (seen := history.get(pl.get("source_player_id", ""))) and seen[1] == g and _key(pl.get("player", "")) in seen[2] \
                        and _same_person(seen[0], pl, doc.get("date", ""), base, owners):
                    pid, reason = seen[0], "source_history"
            if minted_now and (known := named.get((_gender(doc.get("gender", ""), pl.get("team", "")), _key(pl["player"])))
                               or keyed.get((_gender(doc.get("gender", ""), pl.get("team", "")), _key(pl["player"]), _team(pl.get("team", ""))))):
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
def _fixture_key(d: str, m: dict) -> tuple[str, frozenset, str]:
    """(date, sides, gender): the men's and the women's matches of two sides are two fixtures, though ``_team`` gives both the same names."""
    a, b = m["team_a"], m["team_b"]
    return d, frozenset({_team(a), _team(b)}), _gender(m.get("gender", ""), a)


def _provisional_docs(store: Store) -> list[dict]:
    return [d for _, d in read_docs(store)]


def meeting_mark(doc: dict) -> tuple[str, int]:
    """(match number in the page's name, batter runs): what tells two meetings of one day apart. ``...-4th-t20i-...`` -> ("4", runs)."""
    n = re.search(r"-(\d+)(?:st|nd|rd|th)-", str(doc.get("match_id", "")))
    return n.group(1) if n else "", sum(int(p.get("runs") or 0) for p in doc.get("players") or [])


def another_meeting(mark: tuple[str, int], earlier: list[tuple[str, int]]) -> bool:
    """True only when every earlier same-day match of these sides has a different number and a different run total, both known.
    Anything less is taken for one match saved twice."""
    return all(mark[0] and n and mark[0] != n and mark[1] and r and mark[1] != r for n, r in earlier)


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
    canon: dict[tuple, list[dict]] = defaultdict(list)
    for m in sorted(months):
        for r in store.read("matches", m):
            canon[_fixture_key(r["date"], r)].append(r)
    claimed = claimed_canonicals(store)
    out, seen, days = [], set(), defaultdict(list)
    taped = store.balls_match_ids()  # a fixture saved under two page names: keep the one whose ball-by-ball is stored
    for d in sorted(docs, key=lambda d: d.get("match_id") not in taped):
        try:
            x = date.fromisoformat(d.get("date", ""))
        except ValueError:
            continue
        if not (d.get("team_a") and d.get("team_b") and d.get("match_id")):
            continue  # without two sides and an id a saved match is not a fixture
        keys = [_fixture_key((x + timedelta(days=i)).isoformat(), d) for i in (-1, 0, 1)]
        if keys[1] in canon or d["match_id"] in seen:
            continue
        mark = meeting_mark(d)
        if keys[1] in days and not another_meeting(mark, days[keys[1]]):
            continue
        if off := [c for k in (keys[0], keys[2]) for c in canon.get(k, [])]:  # a day away: the same match dated differently, or the sides' other meeting
            players = [(p.get("player", ""), int(p.get("runs") or 0), int(p.get("wickets") or 0), int(p.get("catches") or 0)) for p in d.get("players") or []]
            if any(same_meeting_a_day_off(*figures_of(store, c, players), c["match_id"] in claimed) for c in off):
                continue
        seen.add(d["match_id"])
        days[keys[1]].append(mark)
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


