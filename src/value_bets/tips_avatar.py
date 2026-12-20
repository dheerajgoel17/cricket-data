"""Tipster profile photos → public `avatars` bucket (`tipsters/{key}.jpg`)."""
from __future__ import annotations

import hashlib
import os
import urllib.error
import urllib.request
from typing import Any


def _sb() -> tuple[str, str] | None:
    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    return (base, key) if base and key else None


def upload_tipster_avatar(tipster_key: str, body: bytes, content_type: str = "image/jpeg") -> str:
    """Upsert bytes into avatars/tipsters/{key}.jpg; return the public URL or ''."""
    sb = _sb()
    if not sb or not tipster_key or not body or len(body) > 200_000:
        return ""
    base, key = sb
    path = f"tipsters/{tipster_key}.jpg"
    public_url = f"{base}/storage/v1/object/public/avatars/{path}"
    # A tips poll runs every five minutes. Rewriting an unchanged avatar deletes and re-creates the object on
    # Storage and was the largest write-amplification loop in the database's disk-IO budget (6k PUTs + 6.8k
    # deletes on 20 Dec). The public object's ETag is the md5 of its bytes; skip the POST when it already matches.
    digest = hashlib.md5(body, usedforsecurity=False).hexdigest()
    try:
        with urllib.request.urlopen(urllib.request.Request(public_url, method="HEAD"), timeout=10) as r:
            etag = (r.headers.get("ETag") or "").strip()
            if etag.startswith("W/"):
                etag = etag[2:]
            if etag.strip('"').lower() == digest:
                return public_url
    except (urllib.error.URLError, TimeoutError, OSError):
        pass
    req = urllib.request.Request(
        f"{base}/storage/v1/object/avatars/{path}",
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {key}",
            "apikey": key,
            "Content-Type": content_type.split(";")[0] or "image/jpeg",
            "x-upsert": "true",
            "Cache-Control": "max-age=86400",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            if r.status not in (200, 201):
                return ""
    except (urllib.error.URLError, TimeoutError, OSError):
        return ""
    return public_url


def upload_from_url(tipster_key: str, url: str) -> str:
    """Copy a profile photo from a URL into the avatars bucket; the public URL or ''."""
    if not url.startswith("https://"):
        return ""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "cricket-props-hub-tips-poll/0.1"})
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — a photo URL the channel page gave
            body = r.read(250_000)
            kind = r.headers.get("Content-Type") or "image/jpeg"
    except (urllib.error.URLError, TimeoutError, OSError):
        return ""
    return upload_tipster_avatar(tipster_key, body, kind)


def x_avatar_url(handle: str) -> str:
    """Free X avatar proxy (unavatar). Empty when handle missing."""
    h = (handle or "").lstrip("@").strip()
    return f"https://unavatar.io/twitter/{h}" if h else ""


async def fetch_telegram_avatar(client: Any, entity: Any, tipster_key: str) -> str:
    """Download a Telegram channel/user profile photo once and store it."""
    if not tipster_key:
        return ""
    try:
        import io

        buf = io.BytesIO()
        got = await client.download_profile_photo(entity, file=buf)
        if not got:
            return ""
        data = buf.getvalue()
        if not data:
            return ""
        return upload_tipster_avatar(tipster_key, data, "image/jpeg")
    except Exception:
        return ""
