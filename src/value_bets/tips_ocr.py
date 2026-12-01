"""Optional free OCR (Tesseract) for tipster images. No-op when binary or pytesseract missing."""
from __future__ import annotations

import io
import re
import urllib.parse
import urllib.request
from typing import Any


def ocr_image_bytes(data: bytes, *, lang: str = "eng", psm: int = 3, preserve_lines: bool = False, scale: int = 1) -> str:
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
        if scale > 1:  # a small market board reads wrong at its own size (a price loses its decimal point)
            img = img.resize((img.width * scale, img.height * scale), Image.LANCZOS)
        text = pytesseract.image_to_string(img, lang=lang, config=f"--psm {psm}", timeout=15) or ""
        return text.strip() if preserve_lines else " ".join(text.split())
    except Exception:
        return ""


def merge_caption_ocr(caption: str, ocr: str) -> str:
    cap = (caption or "").strip()
    oc = (ocr or "").strip()
    if cap and oc:
        return f"{cap}\n{oc}"
    return cap or oc


def market_context(text: str, ocr: str, line: float) -> str:
    """Append a unique screenshot market heading only when its line is visible."""
    if not re.search(rf"(?<![\d.]){re.escape(f'{line:g}')}(?![\d.])", ocr):
        return text
    labels = {(scope.lower(), team.strip()) for scope, team in re.findall(
        r"\b(first|second)\s+innings\s*[-–—:]\s*([A-Za-z][A-Za-z .'-]{0,45}?)\s+total\b", ocr, re.I
    )}
    if len(labels) != 1:
        return text
    scope, team = labels.pop()
    if not team:
        return text
    return f"{text.rstrip()}\nImage market: {scope} innings - {team} total"


def _public_photo(url: str) -> bytes:
    if urllib.parse.urlsplit(url).scheme != "https":
        return b""
    limit = 5 * 1024 * 1024
    try:
        with urllib.request.urlopen(url, timeout=10) as response:  # noqa: S310 - photo URL from preview markup
            if not response.headers.get_content_type().startswith("image/"):
                return b""
            data = response.read(limit + 1)
    except (OSError, ValueError):
        return b""
    return data if len(data) <= limit else b""


def ocr_public_photo(url: str, *, psm: int = 6, preserve_lines: bool = False) -> str:
    return ocr_image_bytes(_public_photo(url), psm=psm, preserve_lines=preserve_lines)


_PRICE = re.compile(r"(?<![\d.])([1-9]\d?\.\d{2})(?![\d])")


def board_prices(text: str) -> dict[str, float]:
    """Over / Under prices from the OCR of a market board ("Over Under 17.5 1.90 17.5 1.75"): only when the board names Over before Under and shows exactly two prices."""
    low = (text or "").lower()
    over, under = low.find("over"), low.find("under")
    prices = [float(m) for m in _PRICE.findall(text or "") if 1.01 <= float(m) <= 50]
    if 0 <= over < under and len(prices) == 2:
        return {"over": prices[0], "under": prices[1]}
    return {}


def board_odds(url: str) -> dict[str, float]:
    """The prices on a bet-board screenshot a tipster attached, read at 3x size; empty when the image or the board is unclear."""
    data = _public_photo(url)
    return board_prices(ocr_image_bytes(data, psm=11, scale=3)) if data else {}


async def ocr_telethon_message(client: Any, msg: Any, *, psm: int = 3, sink: list | None = None, preserve_lines: bool = False) -> str:
    """Download photo (if any) from a Telethon message and OCR it. ``sink`` receives the raw bytes."""
    photo = getattr(msg, "photo", None)
    if not photo:
        return ""
    try:
        buf = io.BytesIO()
        await client.download_media(msg, file=buf)
        if sink is not None:
            sink.append(buf.getvalue())
        return ocr_image_bytes(buf.getvalue(), psm=psm, preserve_lines=preserve_lines)
    except Exception:
        return ""
