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
