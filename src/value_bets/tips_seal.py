"""The poll state is committed to a public repository, so a private channel's words are never written to it as they are.

A held post is asked about again on a later poll, so its words have to last between runs: they are sealed with keys derived from the Telegram
session the poll already holds (HMAC-SHA256 in counter mode). The nonce is derived from the words, so an unchanged post seals to the same text
and makes no new commit; it doubles as the check that the right session opened it.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import os

SECRET_ENV = "TIPS_TG_SESSION"
FIELDS = ("text", "image", "photo_url")


def secret() -> str:
    return os.getenv(SECRET_ENV, "").strip()


def _mac(key: str, label: bytes, data: bytes) -> bytes:
    return hmac.new(hmac.new(key.encode(), b"tips-poll-state-v1:" + label, hashlib.sha256).digest(), data, hashlib.sha256).digest()


def _xor(data: bytes, key: str, nonce: bytes) -> bytes:
    stream = b"".join(_mac(key, b"stream", nonce + i.to_bytes(4, "big")) for i in range((len(data) + 31) // 32))
    return bytes(a ^ b for a, b in zip(data, stream[:len(data)], strict=True))


def seal(words: dict, key: str) -> str:
    plain = json.dumps(words, sort_keys=True).encode()
    nonce = _mac(key, b"nonce", plain)[:16]
    return base64.b64encode(nonce + _xor(plain, key, nonce)).decode("ascii")


def unseal(sealed: str, key: str) -> dict | None:
    """The words, or None when ``key`` did not seal them."""
    try:
        raw = base64.b64decode(sealed, validate=True)
    except (binascii.Error, ValueError):
        return None
    plain = _xor(raw[16:], key, raw[:16])
    if not hmac.compare_digest(raw[:16], _mac(key, b"nonce", plain)[:16]):
        return None
    return json.loads(plain)
