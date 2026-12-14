"""Optional free OCR (Tesseract) for tipster images. No-op when binary or pytesseract missing."""
from __future__ import annotations

import base64
import io
import json
import os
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


_HANDLE = re.compile(r"@([A-Za-z0-9_]{3,15})")
_POST_FOOTER = re.compile(r"\b\d{1,2}:\d{2}\s*(?:[AP]M)?\s*[-·•]\s*\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4}\b|\b\d[\d.,]*[KM]?\s+Views\b", re.I)


def quoted_post(ocr: str, caption: str = "", own: tuple[str, ...] | list[str] = ()) -> bool:
    """A screenshot of someone else's post (a follower's tweet: "Arun Kumar @ArunKumar09 ... Backing Hyderabad 289 YES ... 11:26 - 14 Dec 26 - 214 Views"):
    a post's footer, and a header that names another account.
    Its words are that person's bet, never the tipster's; a watermark handle the caption also names (the book he posts for) is not a header."""
    if not _POST_FOOTER.search(ocr or ""):
        return False  # a bet board or a slip, not a post
    head = (ocr or "")[:80]
    mine = {h.lower().lstrip("@") for h in own if h}
    cap = (caption or "").lower()
    for handle in _HANDLE.findall(head):
        low = handle.lower()
        if low in mine or low.rstrip("_0123456789")[:6] in cap:
            continue
        return True
    return False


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


def fair_pair(prices: dict[str, float]) -> bool:
    """Both sides of one market, each a real price, and together a book's margin (the two chances add up to 98% to 125%): not two numbers from different rows."""
    over, under = prices.get("over"), prices.get("under")
    if not (isinstance(over, (int, float)) and isinstance(under, (int, float)) and 1.01 <= over <= 50 and 1.01 <= under <= 50):
        return False
    return 0.98 <= 1 / over + 1 / under <= 1.25


_HEAD = {"over": "over", "yes": "over", "under": "under", "no": "under", "not": "under"}


def located_prices(words: list[dict]) -> dict[str, float]:
    """Over / Under prices placed by where they sit on the board, not by the order the OCR happened to read them in:
    each price goes to the column header (Over / Yes, Under / No / Not) above it and nearest across. ``words``: OCR words with their boxes."""
    heads = {}
    for w in words:
        side = _HEAD.get(re.sub(r"[^a-z]", "", str(w.get("text") or "").lower()))
        if side and side not in heads:
            heads[side] = w
    if set(heads) != {"over", "under"}:
        return {}
    mid = lambda w: w["left"] + w["width"] / 2  # noqa: E731
    found: dict[str, list[float]] = {"over": [], "under": []}
    top = min(h["top"] for h in heads.values())
    for w in words:
        m = _PRICE.fullmatch(str(w.get("text") or "").strip())
        if not m or w["top"] < top:
            continue
        side = min(heads, key=lambda k: abs(mid(heads[k]) - mid(w)))
        found[side].append(float(m[1]))
    if len(found["over"]) != 1 or len(found["under"]) != 1:
        return {}
    prices = {"over": found["over"][0], "under": found["under"][0]}
    return prices if fair_pair(prices) else {}


def ocr_words(data: bytes, *, scale: int = 3) -> list[dict]:
    """The words OCR finds on an image with their boxes; empty without Tesseract."""
    try:
        import pytesseract  # type: ignore
        from PIL import Image  # type: ignore
    except ImportError:
        return []
    try:
        img = Image.open(io.BytesIO(data))
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        if scale > 1:
            img = img.resize((img.width * scale, img.height * scale), Image.LANCZOS)
        d = pytesseract.image_to_data(img, config="--psm 11", output_type=pytesseract.Output.DICT, timeout=15)
        return [{"text": t, "left": d["left"][i], "top": d["top"][i], "width": d["width"][i]} for i, t in enumerate(d["text"]) if str(t).strip()]
    except Exception:
        return []


VISION_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
VISION_PROMPT = (
    "The image is a cricket betting market board. Find the market whose line is {line} (a runs, fours, sixes or wickets line). "
    "Reply with JSON only: {{\"line\": <the line shown>, \"over\": <decimal price to back Over / Yes on that line>, "
    "\"under\": <decimal price to back Under / No on that line>}}. Use null for anything not clearly printed. Never guess a price."
)


def vision_prices(data: bytes, line: float, *, mime: str = "image/jpeg") -> dict[str, float]:
    """The Over / Under prices for one line, read off the board by a vision model (Gemini, when GEMINI_API_KEY is set).
    Kept only when the board's line is the tip's and the two prices are one market's pair; empty otherwise."""
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key or not data or len(data) > 4_000_000:
        return {}
    body = {"contents": [{"role": "user", "parts": [{"text": VISION_PROMPT.format(line=f"{line:g}")},
                                                     {"inline_data": {"mime_type": mime, "data": base64.b64encode(data).decode()}}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}
    model = os.getenv("TIPS_BOARD_GEMINI_MODEL") or os.getenv("TIPS_READ_GEMINI_MODEL") or "gemini-3.5-flash-lite"
    req = urllib.request.Request(VISION_ENDPOINT.format(model=model), data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310 - fixed HTTPS endpoint
            out = json.load(r)
        raw = json.loads(out["candidates"][0]["content"]["parts"][0]["text"])
    except Exception:  # never the key in a log; an unread board keeps the OCR reading
        return {}
    return checked_vision(raw, line)


def checked_vision(raw: Any, line: float) -> dict[str, float]:
    """A vision answer is used only for the tip's own line (within half a run) and a fair pair of prices."""
    if not isinstance(raw, dict):
        return {}
    try:
        shown = float(raw.get("line"))
        prices = {"over": float(raw.get("over")), "under": float(raw.get("under"))}
    except (TypeError, ValueError):
        return {}
    return prices if abs(shown - float(line)) <= 0.5 and fair_pair(prices) else {}


def board_odds(url: str, line: float | None = None) -> dict[str, float]:
    """The prices on a bet-board screenshot a tipster attached: a vision model's reading of the tip's line first, then OCR that places each price
    under its Over / Under column. Empty when neither is sure: the 1.85 default stays rather than a price from the wrong side or the wrong row."""
    data = _public_photo(url)
    if not data:
        return {}
    if line is not None and (prices := vision_prices(data, line)):
        return prices
    return located_prices(ocr_words(data))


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
