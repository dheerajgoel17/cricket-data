#!/usr/bin/env python3
"""Sizes of the generated site data, as a Markdown table, so a change's effect on what the site ships can be read off its CI run.

    python scripts/build_report.py site/public/data

A folder is one row (its files are fetched one at a time, so "largest" is what one request can cost); the biggest single files at the top level are listed
by name. Compressed sizes are gzip level 6, close to but not exactly what the host sends.
"""
from __future__ import annotations

import gzip
import sys
from pathlib import Path

LISTED = 8  # top-level files named one by one, the largest first


def measure(root: Path) -> list[tuple[str, int, int, int, int]]:
    """``(name, files, bytes, gzipped bytes, largest file gzipped)`` per folder and per top-level file."""
    groups: dict[str, list[tuple[int, int]]] = {}
    for f in root.rglob("*"):
        if f.is_file():
            rel = f.relative_to(root)
            raw = f.read_bytes()
            groups.setdefault(f"{rel.parts[0]}/" if len(rel.parts) > 1 else rel.name, []).append((len(raw), len(gzip.compress(raw, 6))))
    return [(name, len(v), sum(r for r, _ in v), sum(z for _, z in v), max(z for _, z in v)) for name, v in groups.items()]


def report(root: Path) -> str:
    rows = sorted(measure(root), key=lambda r: -r[2])
    folders = [r for r in rows if r[0].endswith("/")]
    files = [r for r in rows if not r[0].endswith("/")]
    rest = files[LISTED:]
    shown = folders + files[:LISTED]
    if rest:
        shown.append((f"{len(rest)} smaller files", len(rest), sum(r[2] for r in rest), sum(r[3] for r in rest), max(r[4] for r in rest)))
    kb = lambda n: f"{n / 1024:,.0f}"  # noqa: E731
    lines = ["### Site data sizes (KB)", "", "| what | files | raw | gzip | largest gzip |", "|---|---:|---:|---:|---:|"]
    lines += [f"| {name} | {n:,} | {kb(r)} | {kb(z)} | {kb(big)} |" for name, n, r, z, big in shown]
    lines.append(f"| **all** | **{sum(r[1] for r in rows):,}** | **{kb(sum(r[2] for r in rows))}** | **{kb(sum(r[3] for r in rows))}** | |")
    return "\n".join(lines)


if __name__ == "__main__":
    try:
        print(report(Path(sys.argv[1])))
    except Exception as e:  # a measurement must never stop a deploy; the warning shows on the run
        print(f"::warning::size report failed: {type(e).__name__}: {e}")
