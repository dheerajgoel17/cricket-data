"""Private Telegram channels via optional Telethon user session (account must already be a member)."""
from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone
from typing import Any


def session_ready() -> bool:
    return bool(
        os.environ.get("TIPS_TG_API_ID")
        and os.environ.get("TIPS_TG_API_HASH")
        and os.environ.get("TIPS_TG_SESSION")
    )


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


async def _fetch_async(
    channels: list[dict[str, Any]],
    cursors: dict[str, int],
    *,
    since: datetime | None = None,
) -> list[dict[str, Any]]:
    try:
        from telethon import TelegramClient  # type: ignore
        from telethon.sessions import StringSession  # type: ignore
    except ImportError:
        return []

    api_id = int(os.environ["TIPS_TG_API_ID"])
    api_hash = os.environ["TIPS_TG_API_HASH"]
    session = os.environ["TIPS_TG_SESSION"]
    out: list[dict[str, Any]] = []
    since_utc = _as_utc(since)
    async with TelegramClient(StringSession(session), api_id, api_hash) as client:
        for ch in channels:
            key = str(ch.get("tg_channel") or ch.get("channel") or "").lstrip("@")
            if not key:
                continue
            after = int(cursors.get(key) or 0)
            try:
                entity = await client.get_entity(key if not key.lstrip("-").isdigit() else int(key))
            except Exception:
                # Channel peer ids from web often need the -100 prefix.
                if key.lstrip("-").isdigit():
                    n = abs(int(key))
                    alt = int(f"-100{n}") if not str(n).startswith("100") else -n
                    try:
                        entity = await client.get_entity(alt)
                        key = str(alt)
                    except Exception:
                        continue
                else:
                    continue
            tipster_key = str(ch.get("tipster_key") or key)
            from . import tips_avatar

            avatar = await tips_avatar.fetch_telegram_avatar(client, entity, tipster_key)
            offset_id = 0
            reached_since = False
            while True:
                # Telethon rejects offset_id=None (max(None, int) TypeError); omit when 0.
                try:
                    kwargs: dict[str, Any] = {"limit": 100}
                    if offset_id:
                        kwargs["offset_id"] = offset_id
                    messages = await client.get_messages(entity, **kwargs)
                except Exception:
                    break
                batch = list(messages or [])
                if not batch:
                    break
                from . import tips_ocr

                for msg in batch:
                    mid = int(getattr(msg, "id", 0) or 0)
                    caption = (getattr(msg, "message", None) or "").strip()
                    date = _as_utc(getattr(msg, "date", None))
                    if since_utc and date and date < since_utc:
                        reached_since = True
                        break
                    if mid <= after:
                        continue
                    ocr = ""
                    if getattr(msg, "photo", None):
                        ocr = await tips_ocr.ocr_telethon_message(client, msg)
                    text = tips_ocr.merge_caption_ocr(caption, ocr)
                    if not text:
                        continue
                    row = {
                        "tipster_key": tipster_key,
                        "tipster_name": ch.get("name") or ch.get("tipster_name") or key,
                        "channel": key,
                        "id": mid,
                        "reply_to": getattr(msg, "reply_to_msg_id", None),
                        "text": text,
                        "posted_at": date.isoformat() if date else "",
                        "url": "",
                    }
                    if avatar:
                        row["avatar"] = avatar
                    out.append(row)
                if reached_since:
                    break
                # Incremental poll: stop once we hit messages we already have.
                if after and all(int(getattr(m, "id", 0) or 0) <= after for m in batch):
                    break
                oldest = int(getattr(batch[-1], "id", 0) or 0)
                if oldest <= 0 or oldest == offset_id:
                    break
                offset_id = oldest
                if not since_utc:
                    # Hourly run: one page of newest is enough when not backfilling.
                    break
    return out


def fetch_private_channels(
    channels: list[dict[str, Any]],
    cursors: dict[str, int] | None = None,
    *,
    since: datetime | None = None,
) -> list[dict[str, Any]]:
    """No-op when Telethon or session secrets are missing."""
    if not session_ready() or not channels:
        return []
    return asyncio.run(_fetch_async(channels, cursors or {}, since=since))
