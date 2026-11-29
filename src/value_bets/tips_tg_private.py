"""Private Telegram channels via optional Telethon user session (account must already be a member)."""
from __future__ import annotations

import asyncio
import os
from typing import Any


def session_ready() -> bool:
    return bool(
        os.environ.get("TIPS_TG_API_ID")
        and os.environ.get("TIPS_TG_API_HASH")
        and os.environ.get("TIPS_TG_SESSION")
    )


async def _fetch_async(channels: list[dict[str, Any]], cursors: dict[str, int]) -> list[dict[str, Any]]:
    try:
        from telethon import TelegramClient  # type: ignore
        from telethon.sessions import StringSession  # type: ignore
    except ImportError:
        return []

    api_id = int(os.environ["TIPS_TG_API_ID"])
    api_hash = os.environ["TIPS_TG_API_HASH"]
    session = os.environ["TIPS_TG_SESSION"]
    out: list[dict[str, Any]] = []
    async with TelegramClient(StringSession(session), api_id, api_hash) as client:
        for ch in channels:
            key = str(ch.get("tg_channel") or ch.get("channel") or "").lstrip("@")
            if not key:
                continue
            after = int(cursors.get(key) or 0)
            try:
                entity = await client.get_entity(key if not key.lstrip("-").isdigit() else int(key))
            except Exception:
                continue
            try:
                messages = await client.get_messages(entity, limit=40)
            except Exception:
                continue
            for msg in reversed(list(messages or [])):
                mid = int(getattr(msg, "id", 0) or 0)
                text = (getattr(msg, "message", None) or "").strip()
                if mid <= after or not text:
                    continue
                date = getattr(msg, "date", None)
                out.append({
                    "tipster_key": ch.get("tipster_key") or key,
                    "tipster_name": ch.get("name") or ch.get("tipster_name") or key,
                    "channel": key,
                    "id": mid,
                    "text": text,
                    "posted_at": date.isoformat() if date else "",
                    "url": "",
                })
    return out


def fetch_private_channels(channels: list[dict[str, Any]], cursors: dict[str, int] | None = None) -> list[dict[str, Any]]:
    """No-op when Telethon or session secrets are missing."""
    if not session_ready() or not channels:
        return []
    return asyncio.run(_fetch_async(channels, cursors or {}))
