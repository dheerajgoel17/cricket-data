"""Public Telegram channel preview → posts. Preview base URL from env (never a hardcoded host)."""
from __future__ import annotations

import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from typing import Any

UA = "cricket-props-hub-tips-poll/0.1 (+https://github.com; tipster public preview)"


class _PreviewParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.posts: list[dict[str, Any]] = []
        self._cur: dict[str, Any] | None = None
        self._capture: str | None = None
        self._buf: list[str] = []
        self.avatar = ""
        self._in_photo = False
        self._preview = False
        self._meta = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        d = {k: v or "" for k, v in attrs}
        cls = d.get("class", "")
        if "tgme_page_photo_image" in cls.split():
            self._in_photo = True
        if tag == "img" and self._in_photo and not self.avatar and d.get("src", "").startswith("http"):
            self.avatar = d["src"]  # the channel's own profile photo, as the preview page serves it
        if tag == "div" and "tgme_widget_message" in cls.split() and "data-post" in d:
            post = d["data-post"]  # channel/id
            mid = post.rsplit("/", 1)[-1]
            self._cur = {"id": mid, "channel": post.split("/", 1)[0], "text": "", "posted_at": "", "url": ""}
            self.posts.append(self._cur)
            self._preview = False
        if not self._cur:
            return
        if tag == "a" and "tgme_widget_message_photo_wrap" in cls.split():
            photo = re.search(r"""background-image\s*:\s*url\(\s*['"]?(https://[^)'"]+)""", d.get("style", ""))
            if photo:
                self._cur.setdefault("photo_url", photo[1])
        if tag == "div" and "tgme_widget_message_text" in cls and "js-message_text" in cls:
            self._capture = "text"
            self._buf = []
        if tag == "a" and "tgme_widget_message_link_preview" in cls.split():
            self._preview = True
            self._cur["preview_url"] = d.get("href", "")
        if tag == "div" and self._preview and "link_preview_description" in cls.split():
            self._capture = "preview_text"
            self._buf = []
        if tag == "a" and "tgme_widget_message_date" in cls:
            self._cur["url"] = d.get("href", "")
        if tag == "a" and "tgme_widget_message_reply" in cls.split():
            path = urllib.parse.urlparse(d.get("href", "")).path.rstrip("/")
            parts = path.rsplit("/", 2)
            if len(parts) == 3 and parts[1].casefold() == self._cur["channel"].casefold() and parts[2].isdigit():
                self._cur["reply_to"] = parts[2]
        if tag == "span" and (self._meta or "tgme_widget_message_meta" in cls.split()):
            self._meta += 1  # depth inside the post's meta line (views, "edited", time)
        if tag == "time" and d.get("datetime"):
            self._cur["posted_at"] = d["datetime"]
        if tag == "br" and self._capture:
            self._buf.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag == "span" and self._meta:
            self._meta -= 1
        if tag == "a":
            self._preview = False
        if tag == "div" and self._capture and self._cur is not None:
            self._cur[self._capture] = "".join(self._buf).strip()
            self._capture = None
            self._buf = []

    def handle_data(self, data: str) -> None:
        if self._meta and self._cur is not None and data.strip().casefold() == "edited":
            self._cur["edited"] = True  # the page marks an edited post, without the edit's time
        if self._capture:
            self._buf.append(data)


def preview_base() -> str:
    return (__import__("os").environ.get("TIPS_TG_PREVIEW_BASE") or "").rstrip("/")


def _parse_dt(raw: str) -> datetime | None:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def fetch_public_channel(
    username: str,
    *,
    after_id: int = 0,
    pause: float = 1.0,
    since: datetime | None = None,
    max_pages: int = 40,
    include_media_only: bool = False,
    diagnostics: dict[str, str] | None = None,
    observed: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Posts newer than ``after_id`` (``observed`` collects every post on the pages read, old ones too: tips_posts). With ``since``, pages backwards until that date.
    ``diagnostics["status"]`` says whether the channel was read: an empty list alone does not tell a failed read from no new posts."""
    read = diagnostics if diagnostics is not None else {}
    read["status"] = "ok"
    base = preview_base()
    if not base:
        read["status"] = "missing_configuration"
        return []
    user = username.lstrip("@")
    since_utc = since.astimezone(timezone.utc) if since and since.tzinfo else (
        since.replace(tzinfo=timezone.utc) if since else None
    )
    pages = max_pages if since_utc else 1
    before: int | None = None
    seen: set[int] = set()
    out: list[dict[str, Any]] = []
    for _ in range(pages):
        url = f"{base}/{user}" if before is None else f"{base}/{user}?before={before}"
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
                html = r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            read["status"] = f"http_{e.code}"
            break
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            read["status"] = type(e).__name__
            break
        time.sleep(max(0.0, pause))
        p = _PreviewParser()
        p.feed(html)
        if before is None and not p.posts:  # a public channel's page always carries its latest posts
            read["status"] = "no_posts_on_page"
        page_ids: list[int] = []
        reached_since = False
        for post in p.posts:
            try:
                mid = int(post["id"])
            except (TypeError, ValueError):
                continue
            page_ids.append(mid)
            if observed is not None and mid not in seen:
                observed.append({"channel": user, "id": mid, "posted_at": post.get("posted_at") or "", "text": post.get("text") or "",
                                 "photo_url": (post.get("photo_url") or "") if mid > after_id else "", "edited": bool(post.get("edited")),
                                 "reply_to": post.get("reply_to")})
            if mid in seen or mid <= after_id or (not include_media_only and not post.get("text")):
                continue
            dt = _parse_dt(str(post.get("posted_at") or ""))
            if since_utc and dt and dt < since_utc:
                reached_since = True
                continue
            seen.add(mid)
            out.append(post)
        if not page_ids or reached_since:
            break
        oldest = min(page_ids)
        if before is not None and oldest >= before:
            break
        before = oldest
    out.sort(key=lambda x: int(x["id"]))
    return out


def public_avatar_url(username: str) -> str:
    """The channel's profile photo URL from its preview page, or ''."""
    base = preview_base()
    if not base:
        return ""
    req = urllib.request.Request(f"{base}/{username.lstrip('@')}", headers={"User-Agent": UA, "Accept": "text/html"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
            html = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError, OSError):
        return ""
    p = _PreviewParser()
    p.feed(html)
    return p.avatar


def parse_preview_html(html: str) -> list[dict[str, Any]]:
    """Test helper: parse fixture HTML without network."""
    p = _PreviewParser()
    p.feed(html)
    return [x for x in p.posts if x.get("text")]
