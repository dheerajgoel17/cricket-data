import datetime as dt
import gzip
import json
import random
import re
import time
import urllib.error
import urllib.request

from . import config

UTC = dt.timezone.utc
IST = dt.timezone(dt.timedelta(hours=5, minutes=30), "IST")
# Rotate among ordinary Chromium UAs so book pulls are not one sticky fingerprint (free hops only; no paid proxy).
_UA_POOL = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
)
UA = _UA_POOL[0]


def _ua() -> str:
    return random.choice(_UA_POOL)


def now_utc():
    return dt.datetime.now(UTC)


def parse_ts(s):
    """Parse many ISO-ish timestamps to aware UTC datetime."""
    if s is None or s == "":
        return None
    if isinstance(s, dt.datetime):
        return s if s.tzinfo else s.replace(tzinfo=UTC)
    s = str(s).strip().replace(" ", "T")
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    if len(s) >= 3 and (s[-3] in "+-") and s[-3:].lstrip("+-").isdigit():  # '+00'
        s = s + ":00"
    # trim nanoseconds
    m = re.match(r"^(.*?T\d{2}:\d{2}:\d{2})\.(\d+)(.*)$", s)
    if m:  # exactly 6 fractional digits (Python 3.10's fromisoformat is strict), keep the offset
        s = m.group(1) + "." + m.group(2)[:6].ljust(6, "0") + m.group(3)
    d = dt.datetime.fromisoformat(s)
    return d if d.tzinfo else d.replace(tzinfo=UTC)


def iso(d):
    return d.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ") if d else None


def ist(d):
    return d.astimezone(IST).strftime("%Y-%m-%d %H:%M IST") if d else None


def unzipped(raw: bytes, headers) -> bytes:
    """A reply's body before compression: urllib hands a gzip reply over still packed."""
    return gzip.decompress(raw) if headers and str(headers.get("Content-Encoding") or "").lower() == "gzip" else raw


def http_json(url, method="GET", headers=None, data=None, timeout=None, retries=1):
    h = {"User-Agent": _ua(), "Accept": "application/json", "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8"}
    h.update(headers or {})
    body = None
    if data is not None:
        if isinstance(data, (dict, list)) and h.get("Content-Type", "application/json") == "application/json":
            body = json.dumps(data).encode()
            h.setdefault("Content-Type", "application/json")
        elif isinstance(data, dict):
            body = urllib.parse.urlencode(data).encode()
        else:
            body = data if isinstance(data, bytes) else str(data).encode()
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, data=body, headers=h, method=method)
            with urllib.request.urlopen(req, timeout=timeout or config.get("HTTP_TIMEOUT")) as r:
                raw = unzipped(r.read(), r.headers)
                return json.loads(raw), dict(r.headers)
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (400, 401, 403, 404, 451):
                raise
        except Exception as e:  # noqa
            last = e
        time.sleep(1.5 * (attempt + 1))
    raise last


import urllib.parse  # noqa: E402


def decimal_ok(x):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return round(x, 4) if 1.0 < x < 1000 else None
