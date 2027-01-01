"""Readers for the base dataset's optional people and venue registers.

The people register adds name variants for player search; the venue register links former
and current names to one ground so they can share a venue page. Both files sit next to
``people.csv`` in the site cache. A missing register is not an error: the old behaviour is
kept and a half-downloaded file cannot stop the build.
"""
from __future__ import annotations

import csv
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path


def _rows(path: Path | None):
    if not path:
        return
    try:
        with path.open(encoding="utf-8", errors="replace", newline="") as fh:
            yield from csv.DictReader(fh)
    except OSError:
        return


def _key(value: str) -> str:
    """Same shape as ``build._norm_venue`` plus a diacritic fold for register spellings."""
    text = unicodedata.normalize("NFKD", value or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", text)).strip()


def people_aliases(people_path: Path | None, names_path: Path | None) -> dict[str, list[str]]:
    """``{player id: [other names the register knows]}`` from the two people files.

    The register's primary ``name`` is already the name in the match data, so it is left out;
    ``unique_name`` is added only when it differs.
    """
    by_id: dict[str, set[str]] = defaultdict(set)
    for r in _rows(people_path):
        ident = (r.get("identifier") or "").strip()
        if not ident:
            continue
        name = (r.get("name") or "").strip()
        unique = (r.get("unique_name") or "").strip()
        if unique and unique != name:
            by_id[ident].add(unique)
    for r in _rows(names_path):
        ident = (r.get("identifier") or "").strip()
        name = (r.get("name") or "").strip()
        if ident and name:
            by_id[ident].add(name)
    return {ident: sorted(names) for ident, names in by_id.items() if names}


def canonical_venues(venues, venues_path: Path | None, venue_names_path: Path | None) -> tuple[dict[str, str], dict[str, list[str]]]:
    """Group our venue spellings by register id and pick one display spelling for each group.

    Returns ``(by_old, other_names_by_canonical)``. The display spelling is the one our data
    uses most (alphabetical on a tie), not the register's preferred name, so a page title does
    not change merely because the register spells a ground differently. Names that occur in
    more than one register group are left alone.
    """
    names = list(venues)
    by_key: dict[str, set[str]] = defaultdict(set)
    for r in _rows(venues_path):
        ident = (r.get("identifier") or "").strip()
        for column in ("name", "unique_name"):
            key = _key(r.get(column) or "")
            if ident and key:
                by_key[key].add(ident)
    for r in _rows(venue_names_path):
        ident = (r.get("identifier") or "").strip()
        key = _key(r.get("name") or "")
        if ident and key:
            by_key[key].add(ident)

    groups: dict[str, list[str]] = defaultdict(list)
    for name in names:
        ids = by_key.get(_key(name), set())
        if len(ids) == 1:
            groups[next(iter(ids))].append(name)

    by_old: dict[str, str] = {}
    others: dict[str, list[str]] = {}
    for group in groups.values():
        counts = Counter(group)
        canonical = sorted(counts, key=lambda n: (-counts[n], n))[0]
        aliases = sorted(set(group) - {canonical})
        if not aliases:
            continue
        for name in group:
            by_old[name] = canonical
        others[canonical] = aliases
    return by_old, others


# One ground, many spellings: the website's rules (``sameVenue`` / ``venueStem`` in site/packages/engine/markets.js) for Python, so the pricing
# model keys a ground the way the site shows it. A test holds both lists equal; add a name in both places.
SHARED_GROUNDS = frozenset({
    "county ground",
    "nehru stadium",
    "national stadium",
    "university oval",
    "gymkhana club ground",
    "queen s park",
})
GROUND_ALIASES = {
    "optus stadium": "perth stadium",
    "the gabba": "brisbane cricket ground",
    "gabba": "brisbane cricket ground",
    "marvel stadium": "docklands stadium",
    "gmhba stadium": "kardinia park",
    "emirates old trafford": "old trafford",
    "rose bowl": "the rose bowl",
    "ageas bowl": "the rose bowl",
    "the ageas bowl": "the rose bowl",
    "utilita bowl": "the rose bowl",
    "feroz shah kotla": "arun jaitley stadium",
    "feroz shah kotla ground": "arun jaitley stadium",
    "motera stadium": "narendra modi stadium",
    "chinnaswamy stadium": "m chinnaswamy stadium",
    "carrara oval": "metricon stadium",
    "carrara stadium": "metricon stadium",
    "heritage bank stadium": "metricon stadium",
    "people first stadium": "metricon stadium",
    "kennington oval": "the oval",
    "lord s cricket ground": "lord s",
    "edgbaston cricket ground": "edgbaston",
    "sher e bangla national stadium": "shere bangla national stadium",
    "st lawrence ground canterbury": "st lawrence ground",
    "cricket academy": "icc academy",
    "high performance center oval": "high performance oval",
    "al amerat cricket ground ministry turf 1": "al amerat cricket ground oman cricket ministry turf 1",
    "al amerat cricket ground ministry turf 2": "al amerat cricket ground oman cricket ministry turf 2",
    "zayed cricket stadium": "sheikh zayed stadium",
    "the wanderers stadium": "wanderers stadium",
    "western australia cricket ground": "waca",
    "old hararians sports club": "old hararians",
    "university of otago oval": "university oval",
    "sedgars park": "jb marks oval",
    "senwes park": "jb marks oval",
    "north west cricket stadium": "jb marks oval",
    "the county ground": "county ground",
    "sharad pawar cricket academy bkc": "bandra kurla complex",
    "sharad pawar cricket academy ground": "bandra kurla complex",
    # one ground: the same matches under both names in two feeds, or a published rename
    "karwan cricket ground": "karwan sports club cricket ground",
    "seven districts ground": "seven districts sports club",
    "jsca international cricket stadium complex": "jsca international stadium complex",
    "grand prairie cricket stadium": "grand prairie stadium",
    "niranjan shah cricket stadium": "niranjan shah stadium",
    "saurashtra cricket stadium": "niranjan shah stadium",
    "dr y s rajasekhara reddy aca vdca cricket stadium": "andhra cricket visakhapatnam district cricket association stadium",
    "engie stadium": "sydney showground stadium",
    "sydney showground stadium sydney": "sydney showground stadium",
    "westpac stadium": "hnry stadium",
    "sky stadium": "hnry stadium",
    "zahur ahmed chowdhury stadium": "bir sreshtho flight lieutenant matiur rahman stadium",
    "national bank cricket arena": "national stadium",
    "punjab cricket stadium": "punjab cricket is bindra stadium",
    "beausejour stadium": "darren sammy national cricket stadium",
    "daren sammy national cricket stadium": "darren sammy national cricket stadium",
    "subrata roy sahara stadium": "maharashtra cricket stadium",
    "jade stadium": "ami stadium",
}
# A name that says which ground only together with its town: (name, words of the town) -> name.
TOWN_ALIASES = {
    ("vca stadium", "civil lines"): "vidarbha cricket ground",  # the old Nagpur ground, not the one at Jamtha
    ("sardar patel stadium", "ahmedabad"): "narendra modi stadium",
}


def _ground_words(value: str) -> str:
    """``norm`` of the engine: marks dropped, lower case, everything else than letters and digits a space."""
    text = "".join(c for c in unicodedata.normalize("NFKD", value) if not "\u0300" <= c <= "\u036f").lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", text)).strip()


def ground_key(venue) -> str | None:
    """The one key of a ground: its name without the town, renames applied. A name several grounds share keeps the town after a ``|``
    ("county ground|bristol"), so two "County Ground"s are never one. None for no name."""
    if not isinstance(venue, str):
        return None
    head, _, rest = venue.partition(",")
    name = _ground_words(re.sub(r"\bassociation\b", "", head, count=1, flags=re.I))
    name = GROUND_ALIASES.get(name, name)
    town_words = f" {_ground_words(rest)} "
    name = next((to for (other, where), to in TOWN_ALIASES.items() if other == name and f" {where} " in town_words), name)
    if not name:
        return None
    town = _ground_words(rest) if name in SHARED_GROUNDS else ""
    return f"{name}|{town}" if town else name


def match_ground(venue, keys) -> str | None:
    """The key in ``keys`` (from ``ground_key``) for the ground ``venue`` names, or None. A shared name matches on its town only ("Nairobi
    Kenya" is Nairobi); with no town to tell by, or two towns that fit, it is nobody's."""
    key = ground_key(venue)
    if key is None or key in keys:
        return key
    name, _, town = key.partition("|")
    if name not in SHARED_GROUNDS or not town:
        return None
    found = [k for k in keys if (p := k.partition("|"))[0] == name and p[2] and (f" {town} " in f" {p[2]} " or f" {p[2]} " in f" {town} ")]
    return found[0] if len(found) == 1 else None
