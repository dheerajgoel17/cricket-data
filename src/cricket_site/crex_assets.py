"""Player photos and team logos from Source A's public sitemaps (the repo already scrapes Source A), with Wikidata as the fallback.

Source A lists every player (`/player/<name-slug>-<ID>`), team (`/team/<name-slug>-<ID>`) and series season (`/series/<name-slug>-<year>-<ID>`) in its sitemaps, and serves images at
`$IMG_CDN_BASE/players/org/<ID>.png`, `.../Teams/<ID>.png` and `.../Series/<ID>.png`. We only store the ids; the browser loads the images.
Matching a Source A full name ("harry-brook") to a Base name ("HC Brook") is deliberately conservative: surname must match,
the first initial must agree, and an ambiguous name is skipped rather than guessed (a wrong face is worse than a silhouette).
"""
from __future__ import annotations

import re
import unicodedata
import urllib.request

from cricket_data.hosts import host
from cricket_site.parse import SAME_COMPETITION

UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.1; +https://github.com/dheerajgoel17/cricket-data)"
_PLAYER = re.compile(r"/player/(.+)-([0-9A-Z]+)(?:/matches)?$")
_TEAM = re.compile(r"/team/(.+)-([0-9A-Z]+)(?:/[a-z-]+)?$")
_SERIES = re.compile(r"/series/([^/]+)-([0-9A-Z]+)$")  # a season's own page only: `/matches`, `/team-squad`, `/points-table` pages are skipped
PARTICLES = {"van", "der", "de", "den", "du", "la", "le", "di", "da", "bin", "al", "el", "mc", "von", "ten", "te"}


def fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    return re.sub(r"[^a-z0-9 ]+", " ", "".join(c for c in s if not unicodedata.combining(c)).lower()).strip()


_LOWER = {"van", "der", "de", "den", "du", "la", "le", "di", "da", "dos", "bin", "al", "el", "von", "ten", "te", "ul"}
_VOWELS = set("aeiou")


def _initials_token(t: str, nxt: str | None) -> bool:
    """True when the source slug uses initials as a given name ("ms dhoni", "vvs laxman", "ab de villiers"), not a real word ("adam")."""
    if not (2 <= len(t) <= 4 and t.isalpha()):
        return False
    if not any(c in _VOWELS for c in t):
        return True  # ms, kl, vvs, bj, jj, ...
    return len(t) == 2 and nxt in _LOWER  # ab de villiers: two-letter initials before a particle


def display_name(slug_name: str) -> str:
    """The source's lower-cased slug name ("bevon john jacobs", "quinton de kock") as a readable full name ("Bevon John Jacobs", "Quinton de Kock").
    Particles stay lower-case after the first word, "mc" names keep their capital ("McDermott"), and initials-only tokens stay upper
    ("MS Dhoni", "KL Rahul", "AB de Villiers"). It is a display form only, never used to match."""
    toks = slug_name.split()
    out = []
    for i, t in enumerate(toks):
        nxt = toks[i + 1] if i + 1 < len(toks) else None
        if i and t in _LOWER:
            out.append(t)
        elif _initials_token(t, nxt):
            out.append(t.upper())
        elif t.startswith("mc") and len(t) > 2:
            out.append("Mc" + t[2:].capitalize())
        elif t.startswith("o'") and len(t) > 2:
            out.append("O'" + t[2:].capitalize())
        else:
            out.append(t.capitalize())
    return " ".join(out)


def parse_sitemap(xml: str, kind: str) -> list[tuple[str, str]]:
    """-> [(name tokens joined by space, crex id)], de-duplicated by id."""
    rx = _PLAYER if kind == "player" else _TEAM
    out, seen = [], set()
    for loc in re.findall(r"<loc>([^<]+)</loc>", xml):
        m = rx.search(loc.strip())
        if m and m.group(2) not in seen:
            seen.add(m.group(2))
            out.append((m.group(1).replace("-", " "), m.group(2)))
    return out


def parse_series(xml: str) -> list[tuple[str, str]]:
    """-> [(series slug words, Source A series id)], one per season, de-duplicated by id."""
    out, seen = [], set()
    for loc in re.findall(r"<loc>([^<]+)</loc>", xml):
        m = _SERIES.search(loc.strip())
        if m and m.group(2) not in seen:
            seen.add(m.group(2))
            out.append((m.group(1).replace("-", " "), m.group(2)))
    return out


def merge_remembered(current: list[tuple[str, str]], remembered: list[tuple[str, str]]) -> tuple[list[tuple[str, str]], int]:
    """The source's list can lose a player from one day to the next while his page and image stay up (a link to a player we hold a photo of vanished from 1500+ of our players).
    `current` wins; an id only `remembered` has is appended. -> (the merged list, how many were remembered only). Both are [(name tokens joined by space, source id)]."""
    have = {cid for _, cid in current}
    extra = [(nm, cid) for nm, cid in remembered if cid and nm and cid not in have]
    return current + extra, len(extra)


def fetch_sitemap(kind: str) -> str:
    req = urllib.request.Request(f"{host('LIVE_SOURCE_BASE')}/{host('LIVE_SITEMAP_DIR')}/{kind}.xml", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def _split_cricsheet(name: str) -> tuple[str, str, str]:
    """'HC Brook' -> (initials 'hc', given '', surname 'brook'); 'Rashid Khan' -> ('', 'rashid', 'khan')."""
    toks = name.split()
    k = 0
    while k < len(toks) - 1 and re.fullmatch(r"[A-Z]{1,4}", toks[k]):
        k += 1
    initials = "".join(toks[:k]).lower()
    rest = [fold(t) for t in toks[k:]]
    given = " ".join(rest[:-1]) if not initials else ""
    sur = " ".join(rest) if initials else (rest[-1] if rest else "")
    return initials, given, sur


def match_players(players: list[dict], crex: list[tuple[str, str]], named: dict[str, int] | None = None) -> dict[int, str]:
    """players: [{'idx', 'name', 'n', 'last'}] -> {player idx: Source A id}. Unique or clearly dominant matches only.

    If `named` is given it is filled with {folded Source A full name: player idx} for every accepted match (used to link scraped names).
    """
    by_sur: dict[str, list[tuple[dict, str, str]]] = {}
    for p in players:
        ini, given, sur = _split_cricsheet(p["name"])
        for key in {sur, sur.split(" ")[-1]}:
            if key:
                by_sur.setdefault(key, []).append((p, ini, given))
    best: dict[int, tuple[int, str]] = {}
    crex_sur: dict[str, int] = {}
    for name, _ in crex:
        t = fold(name).split()
        if t:
            crex_sur[t[-1]] = crex_sur.get(t[-1], 0) + 1
    for name, cid in crex:
        toks = fold(name).split()
        if len(toks) < 2:
            continue
        cands: dict[int, dict] = {}
        for take in (1, 2, 3):  # surname may carry particles ("van der Merwe")
            if len(toks) <= take:
                break
            sur, given = " ".join(toks[-take:]), toks[:-take]
            if take > 1 and toks[-take] not in PARTICLES:
                continue
            for p, ini, g in by_sur.get(sur, []):
                if ini:
                    ok = ini[0] == given[0][0] and (len(given) < 2 or len(ini) < 2 or ini[1] == given[1][0])
                else:
                    ok = g.split(" ")[0] == given[0] or (len(given[0]) > 2 and g.startswith(given[0][:3]) and g.split(" ")[0][:1] == given[0][:1] and g.split(" ")[0] == given[0])
                if ok:
                    cands[p["idx"]] = p
        if not cands and crex_sur.get(toks[-1]) == 1 and len(by_sur.get(toks[-1], [])) == 1:
            # second pass for an uncommon surname: the only Base player and the only Source A player with it, and his
            # initials contain the given name's first letter ("MD Shanaka" = "Dasun Shanaka")
            p, ini, g = by_sur[toks[-1]][0]
            if (ini and toks[0][0] in ini) or (not ini and g[:1] == toks[0][:1]):
                cands[p["idx"]] = p
        if not cands:
            continue
        ranked = sorted(cands.values(), key=lambda p: -p["n"])
        if len(ranked) > 1 and ranked[0]["n"] < 3 * ranked[1]["n"]:
            continue  # ambiguous: leave the silhouette
        p = ranked[0]
        prev = best.get(p["idx"])
        # Two different source namesakes at the same strength ("rydham sharma" and "rohit sharma" for "RG Sharma"): do not
        # keep whichever the sitemap listed first (a wrong face is worse than a silhouette). A longer name still wins.
        if prev is None or (prev[1] is not None and prev[0] < len(toks)):
            best[p["idx"]] = (len(toks), cid, fold(name))
        elif prev[1] is not None and prev[0] == len(toks) and prev[2] != fold(name):
            best[p["idx"]] = (len(toks), None, None)
    if named is not None:
        counts: dict[str, int] = {}
        for _, _, nm in best.values():
            if nm:
                counts[nm] = counts.get(nm, 0) + 1
        for i, (_, _, nm) in best.items():
            if nm and counts[nm] == 1:  # two Base players behind one Source A name would be a guess: leave it out
                named[nm] = i
    return {i: cid for i, (_, cid, _) in best.items() if cid}


# Base names for franchises that were renamed or spelled differently on Source A (folded names)
TEAM_ALIASES = {
    "royal challengers bangalore": "royal challengers bengaluru", "kings xi punjab": "punjab kings", "delhi daredevils": "delhi capitals",
    "rising pune supergiants": "rising pune supergiant", "st kitts and nevis patriots": "st kitts nevis patriots", "jammu kashmir": "jammu and kashmir",
    "manchester originals": "manchesters super giants", "hyderabad india": "hyderabad", "lucknow super giants": "lucknow super giants",
    "united states of america": "united states", "usa": "united states",
}


def match_teams(teams: list[dict], crex: list[tuple[str, str]]) -> dict[str, str]:
    """teams: [{'name', 'g'}] (Base) -> {folded Base team name: Source A id}. Men's / unisex ids win under the plain name; a women's side (`g` 1) whose
    "<name> women" team the source also lists is stored under "<name> women" (the key the site looks up first for a women's side, with its own "W" logo)."""
    avail: dict[str, str] = {}
    women: dict[str, str] = {}
    for name, cid in crex:
        f = fold(name)
        m = re.fullmatch(r"(.+?) (?:women|w)", f)
        if m and not re.search(r"\b(u19|u 19|under 19|ii|2nd xi|academy)$", m.group(1)):
            women.setdefault(m.group(1), cid)
        if re.search(r"\b(women|w|u19|u 19|under 19|ii|2nd xi|academy)$", f):
            continue
        avail.setdefault(f, cid)
    out: dict[str, str] = {}
    for t in teams:
        f = fold(t["name"].replace("&", " and "))
        raw = fold(t["name"])
        for cand in (raw, f, TEAM_ALIASES.get(raw), TEAM_ALIASES.get(f)):
            if cand and cand in avail:
                out[raw] = avail[cand]
                break
        if t.get("g"):
            for cand in (raw, f, TEAM_ALIASES.get(raw), TEAM_ALIASES.get(f)):
                if cand and cand in women:
                    out[f"{raw} women"] = women[cand]
                    break
    return out


# ------------------------------------------------------------------ league logos
_YEAR = re.compile(r"\b(?:19|20)\d{2}(?:[ -]\d{2,4})?\b")  # "2026", "2025-26", "2024 26": the season, which is not part of a league's identity
_LEAGUE_STOP = {"the", "s", "men", "mens", "icc"}
# Base names a league differently from the source: the folded Base name (season removed) -> the source's name for it. Add a line when a headline league does not match.
LEAGUE_ALIASES = {
    "vitality blast": "t20 blast", "vitality blast men": "t20 blast", "natwest t20 blast": "t20 blast", "vitality blast women": "t20 blast women",
    "royal london one day cup": "england domestic one day cup", "ecb women s one day cup": "england women one day cup",
    "the hundred men s competition": "the hundred men", "the hundred women s competition": "the hundred women",
    "icc world twenty20": "t20 world cup", "world t20": "t20 world cup", "icc cricket world cup": "world cup", "icc world cup": "world cup",
}


_SAME = {" ".join(fold(a).split()): " ".join(fold(b).split()) for a, b in SAME_COMPETITION.items()}


def league_key(name: str) -> str:
    """A league's name reduced to the words that tell it apart: no season, no "the" / "men's" / "ICC", "women" kept, Twenty20 = T20, so Base's "Women's Big Bash League" and
    the source's `womens-big-bash-league` meet while the men's league and the women's one do not. The words keep their order."""
    f = re.sub(r"\s+", " ", _YEAR.sub(" ", fold((name or "").replace("&", " and ")))).strip()
    f = _SAME.get(f, f)
    f = LEAGUE_ALIASES.get(f, f)
    f = re.sub(r"\bplay ?offs?\b", "playoff", re.sub(r"\bcricket world cup\b", "world cup", re.sub(r"\bc?wc\b", "world cup", f)))
    f = re.sub(r"\btrophy (?:elite|plate)\b", "trophy", f)  # a trophy's divisions are one competition (parse.one_event)
    toks = list(dict.fromkeys("women" if t == "womens" else "t20" if t in ("twenty20", "t20i") else t for t in f.split() if t not in _LEAGUE_STOP))
    if "women" in toks:  # "Big Bash League Women" and "Women's Big Bash League" are one league; the order of the other words stays ("India tour of England" is not "England tour of India")
        toks.remove("women")
        toks.insert(0, "women")
    return " ".join(toks)


def match_leagues(events: list[str], series: list[tuple[str, str]]) -> dict[str, str]:
    """events: Base event names -> {folded event name: Source A series id}, the newest season's id of the same league (each season has its own logo file; the newest is the current one).
    An exact match on the league's words only (`league_key`); a bilateral series, a qualifier or a warm-up has its own name and is matched or left out on that name, never guessed."""
    newest: dict[str, tuple[int, str]] = {}
    for name, sid in series:
        year = max((int(y) for y in re.findall(r"\b(?:19|20)\d{2}\b", fold(name))), default=0)
        k = league_key(name)
        if k and (k not in newest or year > newest[k][0]):
            newest[k] = (year, sid)
    out: dict[str, str] = {}
    for ev in events:
        k = league_key(ev)
        if ev and k in newest:
            out[re.sub(r"\s+", " ", fold(ev))] = newest[k][1]  # the site folds the same way (one space between words)
    return out
