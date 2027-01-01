"""Every tipster post as it was read: full text, image, edits and deletions (table `tip_posts`, private bucket `tip-media`).

Each poll reads a channel's newest page. A post on that page is "seen"; a post we saw before whose id falls inside the page's id
range but is no longer on it was deleted. Telegram gives a session-read post's exact edit time; a preview page only says "edited".

What was captured first is never written over: a first read is inserted only when the post has no row yet, later writes carry
just what changed, and a page read that changes nothing writes nothing. A page also lists posts far older than the watch window
(KEEP); one the channel cursor has already passed was archived by an earlier poll and is left alone.

The maintainer's rules (Dec 14):
* a post edited within a minute of posting counts as edited; a later edit leaves the original as the pick;
* a post deleted within a minute is void; one deleted later is graded as posted.
We only know a deletion happened between the last read that saw the post and the first that did not, so a deletion is "within a
minute" for certain only when that first missing read is within a minute of posting, and certainly later when the last read that
saw it was more than a minute after posting. Anything between is left for review rather than guessed.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from . import tips_evidence_store

MINUTE = timedelta(seconds=60)
KEEP = timedelta(days=3)  # how long a post is watched for edits and deletions
MAX_IMAGE = 5_000_000
UA = "cricket-data-tips/1.0"
CONTEXT = ("reply_to", "has_photo", "forwarded_from", "link", "link_title", "link_text", "ocr")


def _ts(raw: Any) -> datetime | None:
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt: datetime | None) -> str | None:
    return dt.astimezone(timezone.utc).isoformat() if dt else None


def _hash(text: str) -> str:
    return hashlib.sha1((text or "").strip().encode("utf-8")).hexdigest()[:16]


def edit_rule(posted_at: Any, edited_at: Any) -> str:
    """use_edit when the edit came within a minute of posting, else keep_original (also when the edit time is unknown)."""
    posted, edited = _ts(posted_at), _ts(edited_at)
    if posted and edited and edited - posted <= MINUTE:
        return "use_edit"
    return "keep_original"


def delete_rule(posted_at: Any, last_seen_at: Any, missing_at: Any) -> str:
    """void when the post was certainly gone within a minute, grade when it was certainly still up after one, else review."""
    posted, last, missing = _ts(posted_at), _ts(last_seen_at), _ts(missing_at)
    if not posted:
        return "review"
    if missing and missing - posted <= MINUTE:
        return "void"
    if last and last - posted > MINUTE:
        return "grade"
    return "review"


def observe(book: dict[str, dict[str, Any]], seen: list[dict[str, Any]], now: datetime | None = None,
            cursors: dict[str, Any] | None = None) -> tuple[list[dict], list[dict]]:
    """Compare this poll's pages with what earlier polls saw (``book``, from `load_book`; updated in place).

    ``seen`` holds every post on the pages read this run: id, channel, tipster_key, posted_at, text, and when known edited_at
    (a time), edited (a flag), image (bytes), photo_url and the CONTEXT fields. ``cursors`` is each channel's last message id before this poll.
    Returns (archive rows to write, events); a row marked ``_new`` is inserted only if the post has no row yet.
    An event is {"kind": "edited" | "deleted", "id", "rule", ...}; the caller acts on "use_edit" and "void".
    The book lives in the private table, never in the public poll state: it is built from post text.
    """
    now = now or datetime.now(timezone.utc)
    rows: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    spans: dict[str, tuple[int, int]] = {}
    owners: dict[str, str] = {}
    present: set[str] = set()
    for post in seen:
        channel = str(post.get("channel") or "").lstrip("@")
        try:
            mid = int(post["id"])
        except (KeyError, TypeError, ValueError):
            continue
        if not channel:
            continue
        lo, hi = spans.get(channel, (mid, mid))
        spans[channel] = (min(lo, mid), max(hi, mid))
        owners[channel] = post.get("tipster_key") or owners.get(channel, "")
        pid = f"tg:{channel}:{mid}"
        present.add(pid)
        text = str(post.get("text") or "")
        posted = _ts(post.get("posted_at"))
        known = book.get(pid)
        row: dict[str, Any] = {"id": pid, "source": "telegram", "tipster_key": post.get("tipster_key") or "", "channel": channel,
                               "message_id": mid, "last_seen_at": _iso(now)}
        if known is None:
            # The book only holds the watch window, so an older post looks new on every read of its page.
            if posted and now - posted > KEEP and mid <= int((cursors or {}).get(channel) or 0):
                continue
            book[pid] = {"at": _iso(posted), "first": _iso(now), "last": _iso(now), "h": _hash(text)}
            row.update(_new=True, posted_at=_iso(posted), first_seen_at=_iso(now), text=text)
            if post.get("image") or post.get("photo_url"):
                row["_image"] = post.get("image") or b""
                row["_photo_url"] = post.get("photo_url") or ""
            if context := {k: post[k] for k in CONTEXT if post.get(k)}:
                row["_context"] = context  # for the evidence copy only: the table has no column for it
            # A post read for the first time may already carry its edit: the text we have is the edited one.
            if _ts(post.get("edited_at")):
                rule = edit_rule(posted, post.get("edited_at"))
                row.update(edited_at=_iso(_ts(post.get("edited_at"))), edited_text=text)
                if rule == "keep_original":  # edited after a minute, before our first read: the original words are lost
                    rule = "review"
                    events.append({"kind": "edited", "id": pid, "rule": rule, "post": post, "edited_at": row["edited_at"]})
                row["rule"] = rule
            rows.append(row)
            continue
        # last_seen_at only has to move until a read more than a minute after posting is on record (`delete_rule`).
        recorded, at = _ts(known.get("last")), _ts(known.get("at"))
        changed = not (recorded and at and recorded - at > MINUTE)
        known["last"] = _iso(now)
        if known.get("gone"):  # it came back (a deletion seen in error, or a page that skipped it)
            known.pop("gone", None)
            row["deleted_seen_at"] = None
            row["rule"] = None
            changed = True
        if _hash(text) != known.get("h"):
            edited = _ts(post.get("edited_at"))
            rule = edit_rule(posted, edited) if edited else "keep_original"
            known.update(h=_hash(text), edited=_iso(edited or now))
            row.update(edited_at=_iso(edited or now), edited_text=text, rule=rule)
            events.append({"kind": "edited", "id": pid, "rule": rule, "post": post, "edited_at": _iso(edited or now)})
            changed = True
        if changed:
            rows.append(row)
    for pid, known in list(book.items()):
        channel, _, mid = pid[3:].rpartition(":")
        at = _ts(known.get("at"))
        if at and now - at > KEEP:
            del book[pid]
            continue
        if pid in present or known.get("gone") or channel not in spans:
            continue
        lo, hi = spans[channel]
        if not (lo <= int(mid) <= hi):
            continue  # not on this page: says nothing
        known["gone"] = _iso(now)
        rule = delete_rule(known.get("at"), known.get("last"), now)
        # tipster_key is required by the table: without it the whole write is refused.
        rows.append({"id": pid, "source": "telegram", "tipster_key": owners.get(channel, ""), "channel": channel, "message_id": int(mid),
                     "deleted_seen_at": _iso(now), "rule": rule})
        events.append({"kind": "deleted", "id": pid, "rule": rule, "posted_at": known.get("at"), "last_seen_at": known.get("last"),
                       "missing_at": _iso(now)})
    return rows, events


def load_book(now: datetime | None = None) -> dict[str, dict[str, Any]] | None:
    """What earlier polls saw of the last few days' posts, from the private table. None when it cannot be read."""
    sb = _sb()
    if not sb:
        return None
    base, key = sb
    since = ((now or datetime.now(timezone.utc)) - KEEP).isoformat()
    query = urllib.parse.urlencode({"select": "id,posted_at,last_seen_at,text,edited_text,deleted_seen_at", "posted_at": f"gte.{since}", "limit": "5000"})
    req = urllib.request.Request(f"{base}/rest/v1/tip_posts?{query}",
                                 headers={"Authorization": f"Bearer {key}", "apikey": key, "User-Agent": UA, "Accept-Encoding": "gzip"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
            raw = r.read()
            if r.headers.get("Content-Encoding", "").lower() == "gzip":
                raw = gzip.decompress(raw)
            rows = json.loads(raw.decode("utf-8") or "[]")
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        print(f"::warning::tip post archive: read failed ({type(exc).__name__}); edits and deletions are not checked this run")
        return None
    return {row["id"]: {"at": row.get("posted_at"), "last": row.get("last_seen_at"), "h": _hash(row.get("edited_text") or row.get("text") or ""),
                        **({"gone": row["deleted_seen_at"]} if row.get("deleted_seen_at") else {})} for row in rows if row.get("id")}


def _sb() -> tuple[str, str] | None:
    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    return (base, key) if base and key else None


def _image_bytes(row: dict[str, Any]) -> bytes:
    body = row.get("_image") or b""
    if body or not row.get("_photo_url"):
        return body if len(body) <= MAX_IMAGE else b""
    try:
        req = urllib.request.Request(row["_photo_url"], headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — the preview page's own image address
            body = r.read(MAX_IMAGE + 1)
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return b""
    return body if len(body) <= MAX_IMAGE else b""


def _upload(base: str, key: str, path: str, body: bytes) -> bool:
    req = urllib.request.Request(f"{base}/storage/v1/object/tip-media/{urllib.parse.quote(path)}", data=body, method="POST",
                                 headers={"Authorization": f"Bearer {key}", "apikey": key, "Content-Type": "image/jpeg", "x-upsert": "true"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310 — the project's own storage
            return r.status in (200, 201)
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def write(rows: list[dict[str, Any]]) -> dict[str, int]:
    """Upload new images and write the rows: a ``_new`` one never replaces an existing row, any other updates only the columns it
    carries. Without the service key nothing is written (a pull request never writes)."""
    out = {"rows": 0, "images": 0, "failed": 0}
    sb = _sb()
    if not sb or not rows:
        return out
    base, key = sb
    clean: list[dict[str, Any]] = []
    copies: list[tuple[dict[str, Any], bytes, dict[str, Any] | None]] = []
    for row in rows:
        row = dict(row)
        context = row.pop("_context", None)
        body = b""
        photo = "_image" in row or "_photo_url" in row
        if photo:
            body = _image_bytes(row)
            path = f"{row['channel']}/{row['message_id']}.jpg"
            if body and _upload(base, key, path, body):
                row["image_path"] = f"tip-media/{path}"
                out["images"] += 1
            else:
                out["failed"] += 1
        row.pop("_image", None)
        row.pop("_photo_url", None)
        row["updated_at"] = datetime.now(timezone.utc).isoformat()
        clean.append(row)
        copies.append((dict(row), body, context))
    # PostgREST needs one key set per batch: group the rows by their keys (and by how a conflict is handled).
    groups: dict[tuple[Any, ...], list[dict[str, Any]]] = {}
    for row in clean:
        new = bool(row.pop("_new", False))
        groups.setdefault((new, *sorted(row)), []).append(row)
    for (new, *_), batch in groups.items():
        resolution = "ignore-duplicates" if new else "merge-duplicates"
        for i in range(0, len(batch), 200):
            part = batch[i:i + 200]
            req = urllib.request.Request(f"{base}/rest/v1/tip_posts?on_conflict=id", data=json.dumps(part, default=str).encode("utf-8"),
                                         method="POST", headers={"Authorization": f"Bearer {key}", "apikey": key, "Content-Type": "application/json",
                                                                 "Prefer": f"resolution={resolution},return=minimal", "User-Agent": UA})
            try:
                with urllib.request.urlopen(req, timeout=30):  # noqa: S310
                    out["rows"] += len(part)
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                out["failed"] += len(part)
                print(f"::warning::tip post archive: write failed ({type(exc).__name__})")
    if tips_evidence_store.configured():  # after the table: the bucket is a second copy and never holds up the first
        out["evidence"] = tips_evidence_store.keep(copies)
    return out


def void_deleted(ids: list[str]) -> int:
    """Void the tips of posts deleted within a minute of posting (the tip id or its numbered siblings). Returns rows changed."""
    sb = _sb()
    if not sb or not ids:
        return 0
    base, key = sb
    changed = 0
    for pid in ids:
        query = urllib.parse.urlencode({"or": f'(id.eq."{pid}",id.like."{pid}#*")', "status": "neq.void"})
        body = json.dumps({"status": "void", "pnl_u": 0, "settled_at": datetime.now(timezone.utc).isoformat()}).encode("utf-8")
        req = urllib.request.Request(f"{base}/rest/v1/tips?{query}", data=body, method="PATCH",
                                     headers={"Authorization": f"Bearer {key}", "apikey": key, "Content-Type": "application/json",
                                              "Prefer": "return=representation", "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
                changed += len(json.loads(r.read().decode("utf-8") or "[]"))
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            print(f"::warning::tip post archive: void failed ({type(exc).__name__})")
    return changed
