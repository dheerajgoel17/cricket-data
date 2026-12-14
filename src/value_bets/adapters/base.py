import random
import re
import time

from ..util import decimal_ok, iso, ist, parse_ts

FIELDS = ["source", "source_type", "event_id", "match", "team_a", "team_b", "gender_hint", "competition",
          "start_utc", "start_ist", "in_play", "market_type", "market_raw", "group_key", "selection",
          "player", "team", "line", "side", "back", "lay", "back_size", "liquidity", "fetched_at", "venue", "ms_scope", "inn"]


def row(**kw):
    r = {k: None for k in FIELDS}
    r.update(kw)
    st = parse_ts(r["start_utc"]) if r["start_utc"] else None
    r["start_utc"] = iso(st)
    r["start_ist"] = ist(st)
    r["back"] = decimal_ok(r["back"])
    r["lay"] = decimal_ok(r["lay"])
    return r


class Pace:
    """One request at a time, at least ``gap`` seconds apart, plus a small random jitter so pulls do not look metronomic.
    ``get`` is the adapter's own fetch (one attempt, no retries), looked up at call time."""

    def __init__(self, gap: float, get):
        self.gap, self.last, self._get = gap, 0.0, get

    def get(self, url: str):
        wait = self.last + self.gap - time.monotonic()
        jitter = random.uniform(0.05, max(0.15, self.gap * 0.35)) if self.gap > 0 else 0.0
        if wait > 0:
            time.sleep(wait + jitter)
        elif jitter:
            time.sleep(jitter * 0.5)
        try:
            return self._get(url)
        finally:
            self.last = time.monotonic()


WOMEN_RE = re.compile(r"\s*(\(w\)|\bwomen\b|\bwomens\b|\bwomen's\b)\s*", re.I)


def split_teams(name):
    for sep in (" vs ", " v ", " @ ", " at "):
        if sep in name:
            a, b = name.split(sep, 1)
            return a.strip(), b.strip()
    return None, None


def gender_hint(*names):
    return "female" if any(n and WOMEN_RE.search(n) for n in names) else None


_TEST_ASHES = re.compile(r"\btests?\b|ashes", re.I)
_MULTI = re.compile(r"shield|first.class|championship|ranji|presidents? trophy", re.I)
_LIMITED = re.compile(r"\bodi\b|one.day|\bt20i?\b|twenty20|\bt10\b|list.a\b|\b(20|50)[ -]overs?\b|hundred|hallyburton", re.I)
_ONE_DAY = re.compile(r"\bodi\b|\bone.day\b|\blist.a\b|\b50[ -]overs?\b|hallyburton.johnstone", re.I)  # "list.a": a slug writes it "list-a"; the Hallyburton Johnstone Shield is one-day cricket


def multi_day(*texts) -> bool:
    """Is this competition multi-day cricket? A Test or the Ashes always is; "shield", "first-class", "championship" and the like are, unless the same text says limited overs
    ("ICC ODI Championship", "T20 Championship": limited-overs leagues that happen to be called a championship). One definition for every adapter."""
    t = " ".join(str(x or "") for x in texts)
    if _TEST_ASHES.search(t):
        return True
    return bool(_MULTI.search(t)) and not _LIMITED.search(t)


def one_day(*texts) -> bool:
    """Does this competition name say 50-over cricket outright? Such a match is never a Test, whatever else it is called ("Shield", "Trophy") or whatever a book offers on it."""
    t = " ".join(str(x or "") for x in texts)
    return bool(_ONE_DAY.search(t)) and not _TEST_ASHES.search(t)
