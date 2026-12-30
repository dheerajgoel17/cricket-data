"""The live ball log: append-only commentary events in ``data/balls_live/<match_id>.jsonl``.

The feed's own event id (``doc_id``) is the key, never the over/ball position: a scoring correction can turn a
wide into a legal delivery and shift every later position. Every changed payload gets the next ``rev``; the
previous version stays and points at it with ``superseded_by``. Numbers derived from the log are always
recomputed from the current version of each event (``current_events``), never patched in place.

The log lives outside git. The finished-match job writes the canonical ``data/balls`` rows, reading this log to fill gaps.
"""
from __future__ import annotations

import hashlib
import json
import os
from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

STABLE_FOR = timedelta(minutes=5)


def log_path(root: Path, match_id: str) -> Path:
    return Path(root) / "data" / "balls_live" / f"{match_id}.jsonl"


def _hash(event: dict[str, Any]) -> str:
    raw = json.dumps(event, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def load_log(path: Path) -> list[dict[str, Any]]:
    if not Path(path).is_file():
        return []
    return [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines() if line.strip()]


def record_events(path: Path, match_id: str, events: Iterable[dict[str, Any]], seen_at: datetime | str) -> list[int | str]:
    """Record a captured page; return the doc ids whose payload changed (new or revised)."""
    at = seen_at.isoformat().replace("+00:00", "Z") if isinstance(seen_at, datetime) else str(seen_at)
    rows = load_log(path)
    latest: dict[str, dict[str, Any]] = {}
    for row in rows:
        doc = str(row.get("doc_id", ""))
        if doc and (doc not in latest or int(row.get("rev") or 0) >= int(latest[doc].get("rev") or 0)):
            latest[doc] = row
    changed: list[int] = []
    for event in events or []:
        if not isinstance(event, dict) or event.get("id") is None:
            continue  # an event without its own id has no stable row key
        doc = str(event["id"])
        digest = _hash(event)
        old = latest.get(doc)
        if old and old.get("payload_hash") == digest:
            continue  # a resent page or overlapping page, not a revision
        rev = int(old.get("rev") or 0) + 1 if old else 1
        if old:
            old["superseded_by"] = rev
        row = {"match_id": match_id, "doc_id": doc, "rev": rev, "seen_at": at, "payload_hash": digest,
               "payload": event, "superseded_by": None}
        rows.append(row)
        latest[doc] = row
        changed.append(int(doc) if doc.isdigit() else doc)
    if changed:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text("".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n" for row in rows),
                       encoding="utf-8")
        os.replace(tmp, path)
    return changed


def current_events(path_or_rows: Path | list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The payload of the highest rev for every doc id, in feed id order."""
    rows = load_log(path_or_rows) if isinstance(path_or_rows, Path) else list(path_or_rows)
    latest: dict[str, dict[str, Any]] = {}
    for row in rows:
        doc = str(row.get("doc_id", ""))
        if doc and (doc not in latest or int(row.get("rev") or 0) >= int(latest[doc].get("rev") or 0)):
            latest[doc] = row
    return [row["payload"] for _, row in sorted(latest.items(), key=lambda kv: int(kv[0]) if kv[0].isdigit() else kv[0])]


def current_rows(path_or_rows: Path | list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The highest revision of every doc id (with its payload hash and seen_at)."""
    rows = load_log(path_or_rows) if isinstance(path_or_rows, Path) else list(path_or_rows)
    latest: dict[str, dict[str, Any]] = {}
    for row in rows:
        doc = str(row.get("doc_id", ""))
        if doc and (doc not in latest or int(row.get("rev") or 0) >= int(latest[doc].get("rev") or 0)):
            latest[doc] = row
    return list(latest.values())


def stable(rows: list[dict[str, Any]] | Path, now: datetime | None = None,
           stable_for: timedelta = STABLE_FOR) -> bool:
    """Every current ball's payload has gone unchanged for the correction window."""
    current = current_rows(rows)
    if not current:
        return False
    now = now or datetime.now(timezone.utc)
    cutoff = now - stable_for
    for row in current:
        seen = str(row.get("seen_at") or "").replace("Z", "+00:00")
        try:
            at = datetime.fromisoformat(seen)
        except ValueError:
            return False
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        if at > cutoff:
            return False
    return True
