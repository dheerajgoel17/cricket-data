"""Private Telegram channels via optional Telethon user session (account must already be a member)."""
from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone
from typing import Any

from . import tipster_settings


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


def _forward_binding(env: str) -> tuple[str, int] | None:
    """Protected peer and last exported message ID (``peer:floor`` in the tipster's ``forward_binding_env``); both are required for forward intake."""
    peer, _, floor = os.environ.get(env, "").partition(":")
    if not peer.startswith("-100") or not peer[4:].isascii() or not peer[4:].isdigit():
        return None
    if not floor.isascii() or not floor.isdigit() or len(floor) > 10 or int(floor) <= 0:
        return None
    return peer, int(floor)


def _channel_peer(key: str) -> int:
    """Normalize a raw channel id to its marked Telegram peer id."""
    return int(key) if key.startswith("-100") else int(f"-100{abs(int(key))}")


def _media_kind(msg) -> dict[str, Any]:
    """What a post without readable text carries: media class, document type and size, poll question, service action."""
    media = getattr(msg, "media", None)
    out: dict[str, Any] = {"media": type(media).__name__ if media else "", "action": type(getattr(msg, "action", None)).__name__ if getattr(msg, "action", None) else ""}
    doc = getattr(media, "document", None)
    if doc is not None:
        out.update(mime=getattr(doc, "mime_type", ""), size=getattr(doc, "size", 0),
                   attrs=[type(a).__name__ for a in getattr(doc, "attributes", [])],
                   duration=next((getattr(a, "duration", 0) for a in getattr(doc, "attributes", []) if hasattr(a, "duration")), 0),
                   name=next((a.file_name for a in getattr(doc, "attributes", []) if hasattr(a, "file_name")), ""))
    poll = getattr(media, "poll", None)
    if poll is not None:
        q = getattr(poll, "question", "")
        out["poll"] = {"q": getattr(q, "text", q), "answers": [getattr(getattr(a, "text", ""), "text", getattr(a, "text", "")) for a in poll.answers]}
    out["views"] = getattr(msg, "views", None)
    out["raw"] = ascii(getattr(msg, "message", None) or "")[:200]
    out["entities"] = [type(e).__name__ for e in getattr(msg, "entities", None) or []]
    out["flags"] = {k: bool(getattr(msg, k, None)) for k in ("sticker", "gif", "video", "voice", "audio", "document", "web_preview", "contact", "geo", "dice", "game", "invoice", "venue", "forward")}
    return out


async def _channel_entity(client, key: str, dialogs: dict[int, Any]):
    if not key.lstrip("-").isdigit():
        return await client.get_entity(key)
    peer = _channel_peer(key)
    if peer in dialogs:
        return dialogs[peer]
    return await client.get_entity(peer)


async def _fetch_async(
    channels: list[dict[str, Any]],
    cursors: dict[str, int],
    *,
    since: datetime | None = None,
    until: datetime | None = None,
    diagnostics: dict[str, str] | None = None,
    avatars: bool = True,
    audit: bool = False,
    media: bool = False,
    observed: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    try:
        from telethon import TelegramClient, utils  # type: ignore
        from telethon.sessions import StringSession  # type: ignore
    except ImportError:
        return []

    api_id = int(os.environ["TIPS_TG_API_ID"])
    api_hash = os.environ["TIPS_TG_API_HASH"]
    session = os.environ["TIPS_TG_SESSION"]
    out: list[dict[str, Any]] = []
    since_utc = _as_utc(since)
    async with TelegramClient(StringSession(session), api_id, api_hash) as client:
        # A fresh StringSession lacks cached access hashes for private numeric
        # peers. Dialogs supply the entities for channels the account can read.
        dialogs = {}
        try:
            async for dialog in client.iter_dialogs():
                if dialog.is_channel:
                    dialogs[utils.get_peer_id(dialog.entity)] = dialog.entity
        except Exception as exc:
            if diagnostics is not None:
                diagnostics["dialogs"] = type(exc).__name__
        for ch in channels:
            key = str(ch.get("tg_channel") or ch.get("channel") or "").lstrip("@")
            if not key:
                continue
            tipster_key = str(ch.get("tipster_key") or key)
            after = int(cursors.get(key) or 0)
            peer, floor = key, 0
            if binding_env := tipster_settings.setting(tipster_key, "forward_binding_env"):
                binding = _forward_binding(binding_env)
                # media=True is how the normal poll gives the image to the reader. It is not an audit/backfill mode:
                # forward-bound channels must still be read on every normal poll (GUARD: no since/until/audit).
                if not binding or since or until or audit:
                    if diagnostics is not None:
                        diagnostics[tipster_key] = "missing_configuration" if not binding else "forward_only"
                    continue
                peer, floor = binding
                after = max(after, floor)
            try:
                entity = await _channel_entity(client, peer, dialogs)
            except Exception as exc:
                if diagnostics is not None:
                    diagnostics[tipster_key] = f"resolve_{type(exc).__name__}"
                continue
            if diagnostics is not None:
                diagnostics[tipster_key] = "ok"
            from . import tips_avatar

            avatar = await tips_avatar.fetch_telegram_avatar(client, entity, tipster_key) if avatars else ""
            offset_id = 0
            reached_since = False
            while True:
                # Telethon rejects offset_id=None (max(None, int) TypeError); omit when 0.
                try:
                    kwargs: dict[str, Any] = {"limit": 100}
                    if floor:
                        kwargs["min_id"] = floor
                    if offset_id:
                        kwargs["offset_id"] = offset_id
                    messages = await client.get_messages(entity, **kwargs)
                except Exception as exc:
                    if diagnostics is not None:
                        diagnostics[tipster_key] = f"history_{type(exc).__name__}"
                    break
                batch = list(messages or [])
                if not batch:
                    break
                from . import tips_ocr, tips_parse

                # A channel with the cricket_marker setting publishes several sports. Require its cricket
                # marker, or a direct reply to a cricket-marked post on this page.
                cricket_only = bool(tipster_settings.setting(tipster_key, "cricket_marker"))
                cricket_parents = {
                    int(getattr(msg, "id", 0) or 0) for msg in batch
                    if "🏏" in (getattr(msg, "message", None) or "") and "🎾" not in (getattr(msg, "message", None) or "")
                } if cricket_only else set()
                for msg in batch:
                    mid = int(getattr(msg, "id", 0) or 0)
                    if floor and mid <= floor:
                        continue
                    caption = (getattr(msg, "message", None) or "").strip()
                    if cricket_only and (
                        "🎾" in caption
                        or (mid not in cricket_parents and getattr(msg, "reply_to_msg_id", None) not in cricket_parents)
                    ):
                        continue
                    date = _as_utc(getattr(msg, "date", None))
                    if since_utc and date and date < since_utc:
                        reached_since = True
                        break
                    if until and (not date or date >= until):
                        continue
                    photo = bool(getattr(msg, "photo", None))
                    entry: dict[str, Any] = {}
                    if observed is not None:  # every post on the page, old ones too: edits and deletions are found by comparing pages
                        entry = _context(msg)
                        observed.append(entry)
                        entry.update({"channel": key, "tipster_key": tipster_key, "id": mid, "posted_at": date.isoformat() if date else "",
                                         "text": caption, "reply_to": getattr(msg, "reply_to_msg_id", None), "has_photo": photo,
                                         "edited_at": edited.isoformat() if (edited := _as_utc(getattr(msg, "edit_date", None))) else None,
                                         "_msg": msg if photo and mid > after else None})
                    if mid <= after:
                        continue
                    pick = tips_parse.parse_tip_text(caption)
                    caption_is_pick = (pick and pick.get("intent") == "tip") or tips_parse.is_position_update(caption)
                    needs_context = pick and pick.get("market") == "runline"
                    raw: list[bytes] = []
                    ocr = await tips_ocr.ocr_telethon_message(client, msg, psm=6 if needs_context else 3, sink=raw) if photo and (audit or needs_context or not caption_is_pick) else ""
                    if ocr and observed is not None:
                        entry["ocr"] = ocr
                    if caption_is_pick:
                        # OCR often contains account controls or old lines alongside a valid caption.
                        text = tips_ocr.market_context(caption, ocr, pick["line"]) if needs_context else caption
                    elif tips_ocr.quoted_post(ocr, caption, (key, str(ch.get("x_handle") or ch.get("twitter") or ""))):
                        text = caption  # a screenshot of someone else's post: their bet is not this tipster's
                    else:
                        text = tips_ocr.merge_caption_ocr(caption, ocr)
                    if not text and not photo and not audit:
                        continue
                    row = {
                        "tipster_key": tipster_key,
                        "tipster_name": ch.get("name") or ch.get("tipster_name") or key,
                        "channel": key,
                        "id": mid,
                        "reply_to": getattr(msg, "reply_to_msg_id", None),
                        "text": text,
                        "has_photo": photo,
                        "posted_at": date.isoformat() if date else "",
                        "url": "",
                    }
                    if audit:
                        row["audit_text"] = tips_ocr.merge_caption_ocr(caption, ocr)
                        row["audit_photo_readable"] = bool(ocr)
                    if media:
                        reply = getattr(msg, "reply_to", None)
                        fwd = getattr(msg, "fwd_from", None)
                        if photo and not raw:
                            try:  # the image goes to the LLM even when the caption alone was a valid pick
                                raw.append(await client.download_media(msg, file=bytes) or b"")
                            except Exception:
                                pass
                        row.update(
                            media_kind=_media_kind(msg),
                            caption=caption, ocr=ocr, image=raw[0] if raw else b"",
                            quote_text=getattr(reply, "quote_text", None) or "",
                            fwd=str(getattr(fwd, "from_name", "") or getattr(getattr(fwd, "from_id", None), "channel_id", "") or "") if fwd else "",
                            urls=[u for u in [getattr(getattr(getattr(msg, "media", None), "webpage", None), "url", "")] if u],
                        )
                    if media and fwd is not None and not (caption or ocr):
                        origin = {"channel_post": getattr(fwd, "channel_post", None), "fwd_date": str(getattr(fwd, "date", "")), "post_author": getattr(fwd, "post_author", None)}
                        try:  # the original post, when this account can read the source channel
                            source = await client.get_messages(getattr(fwd, "from_id", None), ids=origin["channel_post"])
                            origin.update(readable=bool(source), text=(getattr(source, "message", "") or "")[:600], kind=_media_kind(source) if source else {})
                        except Exception as exc:
                            origin["fetch_error"] = type(exc).__name__
                        row["fwd_origin"] = origin
                    if avatar:
                        row["avatar"] = avatar
                    out.append(row)
                if observed is not None:
                    for seen in observed:
                        msg = seen.pop("_msg", None)
                        if msg is not None and not seen.get("image"):
                            try:  # the full image, kept privately with the post
                                seen["image"] = await client.download_media(msg, file=bytes) or b""
                            except Exception:
                                seen["image"] = b""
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
    until: datetime | None = None,
    diagnostics: dict[str, str] | None = None,
    avatars: bool = True,
    audit: bool = False,
    media: bool = False,
    observed: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """No-op when Telethon or session secrets are missing. ``observed`` collects every post on the pages read (tips_posts)."""
    if not session_ready() or not channels:
        if diagnostics is not None and channels:
            diagnostics["session"] = "missing_configuration"
        return []
    return asyncio.run(_fetch_async(channels, cursors or {}, since=since, until=until, diagnostics=diagnostics, avatars=avatars, audit=audit, media=media, observed=observed))



def _context(msg: Any) -> dict[str, Any]:
    """What the message itself carries beyond its words: who it was forwarded from and the link preview. No extra request."""
    fwd = getattr(msg, "fwd_from", None)
    page = getattr(getattr(msg, "media", None), "webpage", None)
    found = {
        "forwarded_from": str(getattr(fwd, "from_name", "") or getattr(getattr(fwd, "from_id", None), "channel_id", "") or "") if fwd else "",
        "link": getattr(page, "url", None),
        "link_title": getattr(page, "title", None),
        "link_text": getattr(page, "description", None),
    }
    return {k: v for k, v in found.items() if v}


def public_photo_ocr(channel: str, message_id: int) -> str:
    """Use the configured Telegram session when the public preview image is unavailable."""
    if not session_ready():
        return ""

    async def read() -> str:
        from telethon import TelegramClient
        from telethon.sessions import StringSession

        from .tips_ocr import ocr_telethon_message

        async with TelegramClient(StringSession(os.environ["TIPS_TG_SESSION"]), int(os.environ["TIPS_TG_API_ID"]),
                                  os.environ["TIPS_TG_API_HASH"], request_retries=0, connection_retries=0) as client:
            message = await client.get_messages(channel, ids=message_id)
            return await ocr_telethon_message(client, message, preserve_lines=True) if getattr(message, "photo", None) else ""

    async def timed_read() -> str:
        return await asyncio.wait_for(read(), timeout=20)

    try:
        return asyncio.run(timed_read())
    except Exception:
        return ""
