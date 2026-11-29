"""Optional free OCR (Tesseract) for tipster images. No-op when binary or pytesseract missing."""
from __future__ import annotations

import io
from typing import Any


def ocr_image_bytes(data: bytes, *, lang: str = "eng") -> str:
    """Return OCR text or empty string. Never raises to the poller."""
    if not data:
        return ""
    try:
        import pytesseract  # type: ignore
        from PIL import Image  # type: ignore
    except ImportError:
        return ""
    try:
        img = Image.open(io.BytesIO(data))
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        text = pytesseract.image_to_string(img, lang=lang) or ""
        return " ".join(text.split())
    except Exception:
        return ""


def merge_caption_ocr(caption: str, ocr: str) -> str:
    cap = (caption or "").strip()
    oc = (ocr or "").strip()
    if cap and oc:
        return f"{cap}\n{oc}"
    return cap or oc


async def ocr_telethon_message(client: Any, msg: Any) -> str:
    """Download photo (if any) from a Telethon message and OCR it."""
    photo = getattr(msg, "photo", None)
    if not photo:
        return ""
    try:
        buf = io.BytesIO()
        await client.download_media(msg, file=buf)
        return ocr_image_bytes(buf.getvalue())
    except Exception:
        return ""
