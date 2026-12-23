"""Best-effort free X timeline via public syndication/embed (base URL from env). No paid API."""
from __future__ import annotations

import html
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from typing import Any

UA = "Mozilla/5.0 (compatible; cricket-props-hub-tips-poll/0.1)"
# Snowflake epoch (ms) used when created_at is missing.
_SNOWFLAKE_EPOCH_MS = 1288834974657
FEED_TRIES = 3
# The mirror's default profile-timeline query fails upstream (404/500); its replies query still returns the timeline.
FEED_QUERY = "?with_replies=1"


def read_failed(diagnostics: dict[str, str]) -> bool:
    """Was this account's timeline not read properly? The feed failed (whatever the stale embed then said), or no source answered."""
    return bool(diagnostics.get("feed")) or diagnostics.get("status") not in ("ok", "no_new_posts")


def syndication_base() -> str:
    return (os.environ.get("TIPS_X_SYNDICATION_BASE") or "").rstrip("/")


def feed_base() -> str:
    """A public RSS mirror of X timelines (host from env, like the syndication base); empty when not configured."""
    return (os.environ.get("TIPS_X_FEED_BASE") or "").rstrip("/")


def relay_url() -> str:
    """The site's token-gated relay that reads X timelines from Cloudflare's network (GitHub's addresses can be refused); empty when off."""
    return (os.environ.get("TIPS_X_RELAY_URL") or "").rstrip("/") if os.environ.get("TIPS_INGEST_TOKEN") else ""

def api_base() -> str:
    """An optional public JSON timeline API fallback (host from env), used when the relay/mirror surfaces fail."""
    return (os.environ.get("TIPS_X_API_BASE") or "").rstrip("/")


def parse_profile_api(body: str, *, handle: str = "", after_id: int = 0, since: datetime | None = None) -> list[dict[str, Any]]:
    """Posts from a public X profile JSON (the fallback used when the relay/mirror is unavailable), oldest first."""
    try:
        data = json.loads(body)
    except ValueError:
        return []
    results = data.get("results") if isinstance(data, dict) else None
    if not isinstance(results, list):
        return []
    since_utc = since.astimezone(timezone.utc) if since is not None and since.tzinfo else (since.replace(tzinfo=timezone.utc) if since is not None else None)
    out: list[dict[str, Any]] = []
    for r in results:
        if not isinstance(r, dict) or r.get("type") not in (None, "status"):
            continue
        sid = str(r.get("id") or "")
        if not sid.isdigit() or int(sid) <= after_id:
            continue
        author = r.get("author") if isinstance(r.get("author"), dict) else {}
        if handle and author.get("screen_name") and str(author["screen_name"]).casefold() != handle.casefold():
            continue
        text = str(r.get("text") or "").strip()
        if not text:
            continue
        posted = ""
        ts = r.get("created_timestamp")
        try:
            if ts is not None:
                posted = datetime.fromtimestamp(int(ts), timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            else:
                dt = parsedate_to_datetime(str(r.get("created_at") or ""))
                posted = dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        except (TypeError, ValueError, OSError):
            posted = ""
        if since_utc and posted:
            try:
                if datetime.fromisoformat(posted.replace("Z", "+00:00")).astimezone(timezone.utc) < since_utc:
                    continue
            except ValueError:
                pass
        post = {"id": sid, "text": text, "posted_at": posted, "url": f"https://x.com/{handle}/status/{sid}"}
        reply = r.get("replying_to")
        if reply:
            post["reply_to"] = str(reply)
        out.append(post)
    out.sort(key=lambda p: int(p["id"]))
    return out


def _feed_photo(markup: str) -> str:
    """Resolve a feed's first X photo to the public image CDN before the OCR fetch."""
    for source in re.findall(r"""<img\b[^>]*?\s+src\s*=\s*["']([^"']+)["']""", markup, re.I):
        if "/pic/" in source:
            source = urllib.parse.unquote(source.split("/pic/", 1)[1])
            if source.startswith("media/"):
                source = "https://pbs.twimg.com/" + source
        try:
            url = urllib.parse.urlsplit(source)
        except ValueError:
            continue
        if url.scheme == "https" and url.netloc == "pbs.twimg.com" and re.fullmatch(r"/media/[A-Za-z0-9_.-]+", url.path):
            return url.geturl()
    return ""


def parse_feed(xml: str, *, handle: str = "", after_id: int = 0, since: datetime | None = None) -> list[dict[str, Any]]:
    """Posts from an RSS timeline feed, oldest first: status id from the item link, time from pubDate, text from the description."""
    since_utc = since.astimezone(timezone.utc) if since is not None and since.tzinfo else (since.replace(tzinfo=timezone.utc) if since is not None else None)
    out: list[dict[str, Any]] = []
    for item in re.findall(r"<item>(.*?)</item>", xml or "", re.S):
        link = re.search(r"<link>\s*([^<\s]+)\s*</link>", item)
        status = re.search(r"/([A-Za-z0-9_]+)/status/(\d{15,22})(?:[/?#]|$)", link[1]) if link else None
        desc = re.search(r"<description>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</description>", item, re.S)
        when = re.search(r"<pubDate>\s*([^<]+?)\s*</pubDate>", item)
        if not status or not desc or int(status[2]) <= after_id or (handle and status[1].casefold() != handle.casefold()):
            continue
        markup = html.unescape(desc[1])
        photo = _feed_photo(markup)
        text = re.sub(r"<[^>]+>", " ", re.sub(r"<br\s*/?>|</p>", "\n", markup))
        text = re.sub(r"\n{3,}", "\n\n", "\n".join(" ".join(line.split()) for line in text.splitlines())).strip()
        quoted = re.search(r"<blockquote\b[^>]*>(.*?)</blockquote>", markup, re.S | re.I)
        quoted_text = ""
        if quoted:
            qt = re.sub(r"<[^>]+>", " ", re.sub(r"<br\s*/?>|</p>", "\n", quoted[1]))
            quoted_text = re.sub(r"\s+", " ", qt).strip()[:1200]
        try:
            posted = parsedate_to_datetime(when[1]).astimezone(timezone.utc) if when else None
        except (TypeError, ValueError):
            posted = None
        if not (text or photo) or (since_utc and posted and posted < since_utc):
            continue
        author, sid = status.groups()
        out.append({"id": sid, "text": text, "posted_at": posted.strftime("%Y-%m-%dT%H:%M:%SZ") if posted else normalize_posted_at("", sid),
                    "url": f"https://x.com/{author}/status/{sid}",
                    **({"photo_url": photo} if photo else {}), **({"quoted_text": quoted_text} if quoted_text else {})})
    return sorted(out, key=lambda p: int(p["id"]))


def _read_feed(xml: str, handle: str, after_id: int, since: datetime | None) -> list[dict[str, Any]]:
    """A 200 response is not a timeline until at least one usable own post is present."""
    if not isinstance(xml, str) or not parse_feed(xml, handle=handle):
        raise ValueError("feed has no verifiable own posts")
    return parse_feed(xml, handle=handle, after_id=after_id, since=since)


def own_status_id(url: str, handle: str) -> str:
    try:
        parsed = urllib.parse.urlsplit(url)
    except ValueError:
        return ""
    match = re.fullmatch(r"/([A-Za-z0-9_]+)/status/(\d{15,22})/?", parsed.path)
    if parsed.scheme == "https" and parsed.netloc.lower() in {"x.com", "www.x.com", "twitter.com", "www.twitter.com"}:
        if match and match[1].casefold() == handle.casefold():
            return match[2]
    return ""


class _EmbedText(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self.in_text = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "p":
            self.in_text = True
        elif self.in_text and tag == "br":
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag == "p":
            self.in_text = False

    def handle_data(self, data: str) -> None:
        if self.in_text:
            self.parts.append(data)


def fetch_status_text(handle: str, status_id: str) -> str:
    endpoint = os.environ.get("TIPS_X_OEMBED_URL", "")
    if not endpoint:
        return ""
    query = urllib.parse.urlencode({"url": f"https://x.com/{handle}/status/{status_id}", "omit_script": "true"})
    req = urllib.request.Request(f"{endpoint}?{query}", headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=6) as response:  # noqa: S310
            data = json.loads(response.read(65536))
    except (OSError, ValueError):
        return ""
    html = data.get("html") if isinstance(data, dict) else None
    if not isinstance(html, str):
        return ""
    parser = _EmbedText()
    parser.feed(html)
    return "".join(parser.parts).strip()


def snowflake_time(tid: int | str) -> datetime | None:
    try:
        n = int(str(tid))
    except ValueError:
        return None
    if n <= 0:
        return None
    return datetime.fromtimestamp(((n >> 22) + _SNOWFLAKE_EPOCH_MS) / 1000.0, tz=timezone.utc)


def normalize_posted_at(raw: str, tid: str = "") -> str:
    if raw:
        try:
            return parsedate_to_datetime(raw).astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError, IndexError):
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.astimezone(timezone.utc).isoformat()
            except ValueError:
                pass
    sf = snowflake_time(tid)
    return sf.isoformat() if sf else raw


def fetch_handle_timeline(
    handle: str,
    *,
    after_id: int = 0,
    pause: float = 1.5,
    since: datetime | None = None,
    diagnostics: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Return recent posts newer than ``after_id``. Empty when env unset or the surface throttles.

    Free syndication only returns a short recent window — a Nov backfill is best-effort for X.
    """
    user = handle.lstrip("@")
    if relay := relay_url():  # first: the relay, which asks the mirror from Cloudflare
        try:
            req = urllib.request.Request(f"{relay}?h={urllib.parse.quote(user, safe='')}", headers={
                "User-Agent": UA, "Accept": "application/json", "Authorization": f"Bearer {os.environ['TIPS_INGEST_TOKEN'].strip()}"})
            with urllib.request.urlopen(req, timeout=25) as r:  # noqa: S310 — the site's own URL from env
                payload = json.load(r)
                if not isinstance(payload, dict):
                    raise ValueError("relay response is not an object")
                posts = _read_feed(payload.get("xml") or "", user, after_id, since)
            time.sleep(max(0.0, pause))
            if diagnostics is not None:
                diagnostics.update(status="ok" if posts else "no_new_posts", via="relay")
            return posts
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            if diagnostics is not None:
                diagnostics["relay"] = f"http_{exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
    if api := api_base():
        try:
            req = urllib.request.Request(f"{api}/2/profile/{urllib.parse.quote(user, safe='')}/statuses?with_replies=1", headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=25) as r:  # noqa: S310 — host from env
                body = r.read().decode("utf-8", "replace")
            posts = parse_profile_api(body, handle=user, after_id=after_id, since=since)
            time.sleep(max(0.0, pause))
            if diagnostics is not None:
                diagnostics.update(status="ok" if posts else "no_new_posts", via="api")
                for key in ("feed", "feed_says"):
                    diagnostics.pop(key, None)
            return posts
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            if diagnostics is not None:
                diagnostics["api"] = f"http_{exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
    if mirror := feed_base():  # the full timeline as RSS first: it is not throttled like the embed surface; the embed below is the fallback
        for attempt in range(FEED_TRIES):  # the mirror answers "not found" or an empty page now and then and works a moment later
            try:
                req = urllib.request.Request(f"{mirror}/{user}/feed.xml{FEED_QUERY}", headers={"User-Agent": UA, "Accept": "application/rss+xml,text/xml"})
                with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
                    body = r.read().decode("utf-8", "replace")
                posts = _read_feed(body, user, after_id, since)
                time.sleep(max(0.0, pause))
                if diagnostics is not None:
                    diagnostics.update(status="ok" if posts else "no_new_posts", via="feed")
                    for key in ("feed", "feed_says"):
                        diagnostics.pop(key, None)
                return posts
            except (urllib.error.URLError, TimeoutError, ValueError) as exc:
                if diagnostics is not None:
                    diagnostics["feed"] = f"http_{exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
                    if isinstance(exc, urllib.error.HTTPError):  # what the mirror said, so a block can be told from a wrong address
                        try:
                            diagnostics["feed_says"] = " ".join(re.sub(r"<[^>]+>", " ", exc.read(400).decode("utf-8", "replace")).split())[:120]
                        except OSError:
                            pass
                if attempt + 1 < FEED_TRIES:
                    time.sleep(2 * (attempt + 1))
    base = syndication_base()
    if not base:
        if diagnostics is not None:
            diagnostics.setdefault("status", "missing_configuration")
        return []
    # Path shape is env-defined; default suffix is the common embed timeline profile path.
    path = os.environ.get("TIPS_X_SYNDICATION_PATH") or "/srv/timeline-profile/screen-name/{handle}"
    url = base + path.format(handle=user)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — host from env
            body = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError) as exc:
        if diagnostics is not None:
            diagnostics["status"] = f"http_{exc.code}" if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
        return []
    time.sleep(max(0.0, pause))
    posts = parse_syndication_body(body, since=since)
    new = [p for p in posts if int(p["id"]) > after_id]
    if diagnostics is not None:
        diagnostics["status"] = "ok" if new else "no_new_posts" if posts else "empty_timeline"
    return new


def parse_syndication_body(
    body: str,
    *,
    after_id: int = 0,
    since: datetime | None = None,
) -> list[dict[str, Any]]:
    """Extract posts from a syndication HTML/JSON body (fixture-friendly)."""
    data = None
    if body.lstrip().startswith("{"):
        try:
            data = json.loads(body)
        except ValueError:
            data = None
    if data is None:
        m = re.search(r'<script id="__NEXT_DATA__" type="application/json">(.+?)</script>', body, re.S)
        if m:
            try:
                data = json.loads(m.group(1))
            except ValueError:
                return []
        else:
            return []
    since_utc = None
    if since is not None:
        since_utc = since if since.tzinfo else since.replace(tzinfo=timezone.utc)
        since_utc = since_utc.astimezone(timezone.utc)
    posts: list[dict[str, Any]] = []
    # Walk a few known shapes without depending on a fixed host schema.
    stack = [data]
    while stack:
        cur = stack.pop()
        if isinstance(cur, dict):
            tid = cur.get("id_str") or cur.get("rest_id") or cur.get("id")
            text = cur.get("full_text") or cur.get("text") or cur.get("legacy", {}).get("full_text") if isinstance(cur.get("legacy"), dict) else cur.get("full_text") or cur.get("text")
            if isinstance(cur.get("legacy"), dict) and not text:
                text = cur["legacy"].get("full_text") or cur["legacy"].get("text")
            created = cur.get("created_at") or (cur.get("legacy") or {}).get("created_at") if isinstance(cur.get("legacy"), dict) else cur.get("created_at")
            if tid is not None and text:
                try:
                    n = int(str(tid))
                except ValueError:
                    n = 0
                if n > after_id:
                    posted = normalize_posted_at(str(created or ""), str(tid))
                    if since_utc and posted:
                        try:
                            dt = datetime.fromisoformat(posted.replace("Z", "+00:00"))
                            if dt.tzinfo is None:
                                dt = dt.replace(tzinfo=timezone.utc)
                            if dt.astimezone(timezone.utc) < since_utc:
                                continue
                        except ValueError:
                            pass
                    legacy = cur.get("legacy") if isinstance(cur.get("legacy"), dict) else {}
                    reply = cur.get("in_reply_to_status_id_str") or legacy.get("in_reply_to_status_id_str")
                    posts.append({"id": str(tid), "text": str(text), "posted_at": posted, "url": "",
                                  **({"reply_to": str(reply)} if reply else {})})
            stack.extend(cur.values())
        elif isinstance(cur, list):
            stack.extend(cur)
    # de-dupe by id, oldest first
    seen: set[str] = set()
    out = []
    for p in sorted(posts, key=lambda x: int(x["id"]) if str(x["id"]).isdigit() else 0):
        if p["id"] in seen:
            continue
        seen.add(p["id"])
        out.append(p)
    return out
