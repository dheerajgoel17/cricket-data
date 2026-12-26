"""Data guard: invariants over the freshly built site data and the published book lines, checked on every build before the deploy.

    python -m cricket_site.guard --site site/public/data --data data [--live URL_OR_FILE] [--summary FILE]

Prints a table (markdown; also appended to ``--summary``, the job summary) and exits 1 only when a *hard* check finds something: the build stops before the deploy and the
last good deploy stays up. With ``--quarantine`` (the deploy) a hard check that found at most ``SET_ASIDE`` bad records takes them out of this build, or keeps the
conservative reading, and reports them as warnings: one bad record must not hold every other one back. More than that, or a wrong computation (c), still stops it. Warnings are listed and never stop a build. Each rule is restated here in plain terms on purpose: a check that called the builder's or the
engine's own function would agree with a bug in it (the one place the engine is asked, check c, is compared with a recount).

    a  hard  a fixture published as Live has the schedule's word for it (a stop-gap row from the books cannot know); warn: the live body lists a match in play with no score and no players
    a-gap  warn  every match the schedule calls Live or Started is in the live body (when --live is given)
    b  hard  a match flagged in play is inside its keep window (24 h, a Test 6 days) and has no result; published book lines are inside the pipeline's own carry window (a match the schedule still has open: 6 days)
    c  hard  each edition's bat-first win % equals a recount over every match in it with a winner (the engine is run on the built data)
    d  hard  a complete match (both innings ran their course) is not void; warn: the share of void summary-market matches per format per week
    e  warn  a scraped innings' stated total agrees with the batters' runs plus extras and with ball by ball
    f  hard  one pair of sides is not two fixtures within 12 h, and a stop-gap row from the books is not a scheduled match under other names (same start, both sides alike)
    g  warn  priced players that could not be linked to the live source
    h  warn  the published hot rows file (when there is one) is for this build of the data, is well formed and kept most of the priced lines it was asked to score
    i  warn  a recent completed fixture with independent archive evidence publishes the correct innings totals
    j  hard  a finished priced archive (results within 7 days) has a match_id/url stamp or a published archivedFinal
    k  warn  nothing is shown live past the longest its format can last (``MAX_LEN_S``); never stops a build, the alerts workflow opens an issue for it (docs/OPERATIONS.md "Alerts")
"""
from __future__ import annotations

import argparse
import csv
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from cricket_data.quarantine import MAX_BAD as SET_ASIDE

from . import linescope
from .build import _side
from .parse import FORMAT_NAMES, INN_LEN
from .sides import find_scheduled, same_pair, side_key
from .wrap import unwrap

HARD, WARN = "hard", "warn"
H = 3600
# Windows. Kept equal to BOOK_KEEP_MS / TEST_KEEP_MS in site/packages/engine/lines.js and LIVE_KEEP / TEST_KEEP in src/value_bets/booklines.py (tests/site/test_guard.py checks both).
KEEP_S, TEST_KEEP_S = 24 * H, 6 * 24 * H
CARRY_S, TEST_CARRY_S = 40 * H, 6 * 24 * H
LIVE_EARLY_S = 3 * H  # LIVE_EARLY_MS in site/packages/engine/live.js: the toss, or a delay before the first ball
LINES_STALE_S = 3 * H  # two missed hourly runs
GRACE_S = H  # the build runs hourly: a row inside its window at the last build may be a little past it now
DUP_S = 12 * H
VOID_WARN, VOID_MIN, VOID_WEEKS = 0.2, 10, 8
SKEW_MIN, REVERSE_TOL, MATCH_RUNS_MIN = 0.6, 0.002, 60  # check b-sides
SHOWN = 12  # findings listed per check in the summary
BALLS = {0: 120, 1: 300, 3: 100, 4: 60, 5: 360}  # scheduled balls per innings by format index (T20, ODI, Hundred, T10, 60-over); a Test has none
MULTI_DAY = ("Test", "FC")
# The longest a match can run from its start, rain delays and the cut-off included (check k, and the tips "open after the end" alert in value_bets.tips_settle). Shorter than
# the keep windows above on purpose: a match past this is over whatever the source still says, while the keep window only says when to stop listing it.
MAX_LEN_S = {"T10": 3 * H, "T20": 6 * H, "IT20": 6 * H, "T20I": 6 * H, "Hundred": 6 * H, "ODI": 12 * H, "ODM": 12 * H, "List A": 12 * H, "O60": 12 * H,
             "Test": 4 * 24 * H + 10 * H, "FC": 4 * 24 * H + 10 * H}  # a Test or first-class match: five days of play, the last one ending before its evening
ROOT = Path(__file__).resolve().parents[2]


@dataclass
class Check:
    id: str
    title: str
    level: str
    checked: int = 0
    problems: list[str] = field(default_factory=list)
    skipped: str = ""
    note: str = ""
    fixes: list = field(default_factory=list)  # one per problem that can be set aside: (file it changes or None, what to do)

    def add(self, problem: str, file: str | None = None, fix=None) -> None:
        """A finding and how to set it aside; ``file`` None keeps the data as it is (the reading it already has is the cautious one)."""
        self.problems.append(problem)
        self.fixes.append((file, fix))

    @property
    def status(self) -> str:
        if self.skipped:
            return f"skipped: {self.skipped}"
        if not self.problems:
            return "ok"
        return f"{'FAIL' if self.level == HARD else 'warn'} ({len(self.problems)})"


def _ts(iso: str) -> float | None:
    """Seconds since the epoch for an ISO start ("2026-11-01T07:30Z", with seconds or a date only); None when unreadable."""
    s = (iso or "").strip().replace("Z", "")
    try:
        if len(s) == 10:
            return datetime.fromisoformat(s).replace(tzinfo=timezone.utc).timestamp() + 12 * H
        return datetime.fromisoformat(s[:19]).replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def _name(f: dict) -> str:
    return f"{f.get('a')} v {f.get('b')} ({str(f.get('start'))[:16]})"


def _drop(rows: list, row) -> None:
    """Take this very row out of `rows` (by identity: two equal rows are two records)."""
    rows[:] = [r for r in rows if r is not row]


def keep_s(fmt: str) -> int:
    return TEST_KEEP_S if fmt in MULTI_DAY else KEEP_S


def max_len_s(fmt) -> int | None:
    """The longest a match of this format can last from its start (``MAX_LEN_S``); None for a format we do not know, which is then never judged."""
    return MAX_LEN_S.get(str(fmt or "").strip())


# ------------------------------------------------------------------ a: evidence for "in play"
def check_live_evidence(fixtures: list[dict], live: dict | None = None, now: float | None = None) -> list[Check]:
    c = Check("a", "Live has evidence: only the schedule's word makes a fixture Live", HARD, len(fixtures))
    for f in fixtures:
        if f.get("status") == "Live" and f.get("source") != "src":
            c.add(f"{_name(f)} is Live from source '{f.get('source')}', which cannot know (only the schedule says Live)", "fixtures.json", lambda f=f: f.update(status="Started"))
    c.note = f"{sum(f.get('status') == 'Started' for f in fixtures)} started with no word on play (shown as Started, no score), {sum(f.get('status') == 'Live' for f in fixtures)} Live"
    if live is None:
        return [c]
    w = Check("a-live", "The live body has a score or players for every match in play, and none before it starts", WARN, 0)
    for m in live.get("matches") or []:
        if m.get("status") != "live":
            continue
        w.checked += 1
        scored = any((t or {}).get("display") for t in m.get("teams") or [])
        start = _ts(str(m.get("start") or ""))
        if not scored and now is not None and start is not None and start > now + LIVE_EARLY_S:
            w.problems.append(f"{' v '.join(str((t or {}).get('name')) for t in m.get('teams') or [])} is in play {(start - now) / H:.0f} h before its start ({str(m.get('start'))[:16]})")
        if not (scored or m.get("innings") or m.get("players")):
            w.problems.append(f"{' v '.join(str((t or {}).get('name')) for t in m.get('teams') or [])} ({str(m.get('start'))[:16]}) is in play with no score and no players")
    return [c, w]


_WOMEN_MARK = re.compile(r"\(w\)|\(wom\)|\bwomen|\sw$", re.I)


def check_live_gap(fixtures: list[dict], live: dict | None, now: float) -> Check:
    """Every match the schedule calls Live or Started (inside its keep window) is in the live body. The body scores only the matches the published book lines price, so a match whose rows
    left that file (books pull their markets at the toss, a rule that dropped an event row at the first ball) loses its score mid-play with nothing else to say so (25 Nov 2026). Men's and
    women's sides share a pair of names, so the women's marker is compared too."""
    c = Check("a-gap", "The live body has every match the schedule calls Live or Started", WARN)
    bodies = [(frozenset(side_key(t.get("name")) for t in m.get("teams") or []), any(_WOMEN_MARK.search(str(t.get("name") or "")) for t in m.get("teams") or [])) for m in (live or {}).get("matches") or []]
    for f in fixtures:
        t = _ts(f.get("start"))
        if f.get("status") not in ("Live", "Started") or t is None or now > t + keep_s(f.get("fmt")):
            continue
        c.checked += 1
        pair, female = frozenset((side_key(f.get("a")), side_key(f.get("b")))), f.get("gender") == "female"
        if not any(same_pair(pair, p) and w == female for p, w in bodies):
            c.problems.append(f"{_name(f)} is {f['status']} on the schedule but not in the live body: no score")
    return c


# ------------------------------------------------------------------ b: keep windows
def check_keep_window(fixtures: list[dict], lines: dict | None, now: float, schedule: list[dict] | None = None) -> Check:
    c = Check("b", "Nothing finished or long gone is flagged in play (24 h; a Test 6 days)", HARD)
    for f in fixtures:
        if f.get("status") not in ("Live", "Started"):
            continue
        c.checked += 1
        t = _ts(f.get("start"))
        if (f.get("result") or "").strip():
            c.add(f"{_name(f)} is {f['status']} but has a result: {f['result']}", "fixtures.json", lambda f=f: f.update(status="Completed"))
        elif t is not None and now > t + keep_s(f.get("fmt")) + GRACE_S:
            c.add(f"{_name(f)} is {f['status']} {(now - t) / H:.0f} h after its start (keep {keep_s(f.get('fmt')) // H} h)", "fixtures.json", lambda f=f: _drop(fixtures, f))
    # the published book lines: the pipeline carries a started match 40 h (a Test 6 days) at the moment it writes the file; older rows mean a finished match was kept
    ref = _ts((lines or {}).get("generated_at_utc")) or now
    rows = [x for k in ("lines", "events", "fancy") for x in (lines or {}).get(k) or []]
    tests = {x.get("match") for x in rows if x.get("fmt") in ("Test", "FC")}
    # the pipeline keeps a match the schedule has not called over for up to 6 days whatever its format (25 Nov 2026: four-day matches the source left open held the deploy at 40 h):
    # a row whose match is an open fixture of the schedule (not Completed, same sides, same women's marker, start within 12 h) has the 6-day window too
    if schedule is None:
        open_ = [(frozenset((side_key(f.get("a")), side_key(f.get("b")))), _ts(f.get("start")), f.get("gender") == "female")
                 for f in fixtures if f.get("source") == "src" and f.get("status") != "Completed"]
    else:
        open_ = [(frozenset((side_key(r.get("team_a")), side_key(r.get("team_b")))), _ts(r.get("start_utc")), r.get("gender") == "female")
                 for r in schedule if r.get("status") != "Completed"]

    def is_open(x: dict, t: float) -> bool:
        a, b = (re.split(r"\s+vs\s+", str(x.get("match") or ""), maxsplit=1, flags=re.I) + ["", ""])[:2]
        if not (a and b):
            return False
        pair, female = frozenset((side_key(a), side_key(b))), bool(_WOMEN_MARK.search(str(x.get("match") or "")))
        return any(st is not None and abs(st - t) <= DUP_S and w == female and same_pair(pair, p) for p, st, w in open_)

    stale: dict[tuple, float] = {}
    for x in rows:
        t = _ts(x.get("start_utc"))
        if t is None:
            continue
        c.checked += 1
        limit = TEST_CARRY_S if x.get("fmt") in ("Test", "FC") or x.get("match") in tests or is_open(x, t) else CARRY_S
        if ref > t + limit + GRACE_S:
            stale[(x.get("match"), x.get("start_utc"))] = (ref - t) / H
    def forget(match, start) -> None:
        for k in ("lines", "events", "fancy"):
            if (lines or {}).get(k):
                lines[k][:] = [x for x in lines[k] if (x.get("match"), x.get("start_utc")) != (match, start)]

    for (m, s), h in sorted(stale.items(), key=lambda kv: str(kv[0])):
        c.add(f"book lines for {m} ({s[:16]}) were written {h:.0f} h after the start", "lines.json", lambda m=m, s=s: forget(m, s))
    return c


def check_lines_fresh(lines: dict | None, now: float) -> Check:
    """The book lines file is written hourly; one older than this has stopped being kept up, and every started match in it is stale."""
    c = Check("b-fresh", f"The published book lines are less than {LINES_STALE_S // H} h old", WARN, 1)
    t = _ts((lines or {}).get("generated_at_utc"))
    if t is None:
        c.problems.append("the book lines carry no generated_at_utc")
    elif now - t > LINES_STALE_S:
        c.problems.append(f"the book lines were written {(now - t) / H:.0f} h ago ({lines['generated_at_utc'][:16]})")
    return c


def check_book_sides(lines: dict | None) -> Check:
    """Two books never quote the exact reverse of each other on a clearly skewed line, and no match total is a handful of runs.

    A source whose over and under came out swapped (the same two prices on the other sides; Over 1.5 wickets at 1.167) is the bug this catches: it
    prices the under as the over, and every edge it shows is fake. A reversal needs a skew of 0.6 or more (1.8 / 1.91 either way is a coin flip) and
    prices equal to 0.002, which two honest books do not produce by chance. ``match_runs`` below MATCH_RUNS_MIN is another market linked to the key.
    """
    c = Check("b-sides", "No source quotes over and under the wrong way round, and no match total is tiny", HARD)
    rows = (lines or {}).get("lines") or []
    fancy = (lines or {}).get("fancy") or []
    groups: list[tuple[str, list[dict]]] = [(f"{x.get('match')} {x.get('player')} {x.get('stat')} {x.get('line')}", x.get("books") or []) for x in rows]
    owner = {id(x.get("books")): x for x in rows if x.get("books")}

    def unquote(books: list, a: dict, b: dict) -> None:
        """Which of the two is swapped cannot be told, so both go: the two quotes of a player line, or the two fancy rows."""
        row = owner.get(id(books))
        for q in (a, b):
            _drop(books if row is not None else fancy, q)
        if row is not None and not books:
            _drop(rows, row)
    fx: dict[tuple, list[dict]] = defaultdict(list)
    for x in fancy:
        fx[(x.get("match"), x.get("start_utc"), x.get("key"), x.get("scope"), x.get("team"), x.get("line"))].append(x)
        if x.get("key") == "match_runs" and isinstance(x.get("line"), (int, float)) and x["line"] < MATCH_RUNS_MIN:
            c.checked += 1
            c.add(f"{x.get('match')}: {x.get('source')} match_runs line {x['line']} is not a match total", "lines.json", lambda x=x: _drop(fancy, x))
    groups += [(f"{k[0]} {k[2]} {k[5]}", v) for k, v in fx.items()]
    seen: set[tuple] = set()
    for label, books in groups:
        bs = [b for b in books if isinstance(b.get("over"), (int, float)) and isinstance(b.get("under"), (int, float))]
        source_list = books
        c.checked += len(bs)
        for i, a in enumerate(bs):
            for b in bs[i + 1:]:
                if a.get("source") == b.get("source") or abs(a["over"] - a["under"]) < SKEW_MIN:
                    continue
                if abs(a["over"] - b["under"]) <= REVERSE_TOL and abs(a["under"] - b["over"]) <= REVERSE_TOL:
                    key = (label, *sorted((str(a.get("source")), str(b.get("source")))))
                    if key not in seen:
                        seen.add(key)
                        c.add(f"{label}: {a.get('source')} {a['over']}/{a['under']} is the reverse of {b.get('source')} {b['over']}/{b['under']}",
                              "lines.json", lambda books=source_list, a=a, b=b: unquote(books, a, b))
    return c


def check_innings_scope(lines: dict | None) -> Check:
    """No source's whole-match number is published as an innings line (``linescope``). The price file is cleaned where it is made, so anything here slipped past that."""
    c = Check("b-scope", "No innings line is really a whole-match number", WARN)
    rows = (lines or {}).get("lines") or []
    c.checked = sum(1 for x in rows if x.get("inn"))
    kept = {id(x) for x in linescope.scoped(rows)}
    for x in rows:
        if id(x) not in kept:
            c.add(f"{x.get('match')} {x.get('player')} {x.get('stat')} {x.get('line')} innings {x.get('inn')}: {', '.join(str(b.get('source')) for b in x.get('books') or [])}")
    return c


# ------------------------------------------------------------------ c: bat-first win %
def recount_bat_first(M: dict, ids: list[str]) -> tuple[int, float | None]:
    """(decided, bat-first win %) over every match in `ids` that has a winner and a known first-innings side: no summary-market filter."""
    at = {i: k for k, i in enumerate(M["id"])}
    decided = wins = 0
    for i in ids:
        k = at.get(i)
        if k is not None and M["r"][k] == 0 and M["w"][k] >= 0 and M["fi"][k] >= 0:
            decided += 1
            wins += M["w"][k] == M["fi"][k]
    # Round exact half-tenths up, as the engine does (9/16 is 56.25%, shown as 56.3%).
    return decided, ((2000 * wins + decided) // (2 * decided) / 10 if decided else None)


def check_bat_first(M: dict, editions: list[dict] | None) -> Check:
    c = Check("c", "Each edition's bat-first win % is a recount over every match with a winner", HARD)
    if editions is None:
        c.skipped = "node is not available"
        return c
    for e in editions:
        c.checked += 1
        n, pct = recount_bat_first(M, e["ids"])
        if n != e["decided"] or (pct is None) != (e["pct"] is None) or (pct is not None and abs(pct - e["pct"]) > 0.051):
            c.problems.append(f"{e['event']} {e['name']}: the site says {e['pct']}% over {e['decided']}, a recount says {pct}% over {n}")
    return c


def engine_editions(site: Path) -> list[dict] | None:
    """The engine's own edition numbers for the built data (site/scripts/edition-bat-first.mjs); None without node."""
    node = shutil.which("node")
    if not node:
        return None
    r = subprocess.run([node, str(ROOT / "site" / "scripts" / "edition-bat-first.mjs"), str(site)], capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError(f"the engine could not read the built data: {r.stderr.strip()[-400:]}")
    return json.loads(r.stdout)


# ------------------------------------------------------------------ d: void summary markets
def check_toss(M: dict) -> Check:
    """The toss columns (`tw` the winner's team index, `td` 1 bat / 0 field) name one of the match's own sides, and a decision never stands without a winner. Absent in an older build: skipped."""
    c = Check("toss", "A match's toss winner is one of its two sides", HARD)
    tw, td = M.get("tw"), M.get("td")
    if tw is None or td is None:
        c.skipped = "the build has no toss columns"
        return c
    for k in range(len(M["id"])):
        c.checked += 1
        if tw[k] not in (-1, M["a"][k], M["b"][k]) or (tw[k] == -1) != (td[k] == -1) or td[k] not in (-1, 0, 1):
            def blank(k=k):
                tw[k] = td[k] = -1
            c.add(f"{M['id'][k]}: toss winner {tw[k]} / decision {td[k]} for sides {M['a'][k]} v {M['b'][k]}", "matches.json", blank)
    return c


def _sched_balls(fmt: int, overs: int) -> int:
    default = BALLS[fmt]
    per = default // INN_LEN[fmt]
    return overs * per if 0 < overs <= INN_LEN[fmt] else default


def complete_match(M: dict, k: int) -> bool:
    """Both innings of a limited-overs match ran their course: the first all out or its overs bowled, the second also if it overtook the first and won."""
    inn = M["inn"][k]
    if len(inn) < 2 or M["f"][k] not in BALLS:
        return False
    sched = _sched_balls(M["f"][k], M["o"][k] or 0)
    (t1, r1, w1, b1), (t2, r2, w2, b2) = [(i[0], i[1] or 0, i[2] or 0, i[3] or 0) for i in inn[:2]]
    first = w1 >= 10 or b1 >= sched
    second = w2 >= 10 or b2 >= sched or (M["r"][k] == 0 and M["w"][k] == t2 and r2 > r1)
    return first and second


def check_complete_not_void(M: dict) -> Check:
    c = Check("d-complete", "A complete match is not void for summary markets (no weather, no early finish)", HARD)
    dls = M.get("dls")  # the weather flag, when the build publishes it
    for k in range(len(M["id"])):
        if M["f"][k] not in BALLS or M["q"][k] == -1:
            continue
        c.checked += 1
        if M["q"][k] == 0 and not (dls and dls[k]) and complete_match(M, k):
            c.add(f"{M['id'][k]} ({M['d'][k]}, {FORMAT_NAMES[M['f'][k]]}) is void for summary markets but both innings ran their course")  # it stays out of them
    return c


def void_share(M: dict, today: date, weeks: int = VOID_WEEKS) -> dict[tuple[str, str], tuple[int, int]]:
    """{(format, ISO week): (void, matches)} for the last `weeks` weeks, over matches whose validity is known."""
    out: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    since = today - timedelta(weeks=weeks)
    for k in range(len(M["id"])):
        if M["q"][k] not in (0, 1) or M["f"][k] not in BALLS:
            continue
        d = date.fromisoformat(M["d"][k])
        if d < since or d > today:
            continue
        y, w, _ = d.isocalendar()
        v = out[(FORMAT_NAMES[M["f"][k]], f"{y}-W{w:02d}")]
        v[0] += M["q"][k] == 0
        v[1] += 1
    return {k: (v[0], v[1]) for k, v in out.items()}


def check_void_share(M: dict, today: date) -> Check:
    c = Check("d-share", f"Void summary-market matches per format per week stay under {VOID_WARN:.0%}", WARN)
    share = void_share(M, today)
    c.checked = sum(n for _, n in share.values())
    for (fmt, wk), (v, n) in sorted(share.items()):
        if n >= VOID_MIN and v / n > VOID_WARN:
            c.problems.append(f"{fmt} {wk}: {v} of {n} matches void ({v / n:.0%})")
    if share:
        c.note = "; ".join(f"{fmt} {sum(v for (f, _), (v, _n) in share.items() if f == fmt)} of {sum(n for (f, _), (_v, n) in share.items() if f == fmt)}" for fmt in FORMAT_NAMES if any(f == fmt for f, _ in share)) + f" void in {VOID_WEEKS} weeks"
    return c


# ------------------------------------------------------------------ e: scraped totals
def _fold(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _int(x) -> int:
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return 0


def check_scraped_totals(docs: list[dict], balls: dict[str, dict[str, tuple[int, int]]] | None) -> Check:
    """`balls` is {match id: {team: (total, extras)}} for the first two innings. Extras are the ball by ball's; the scorecard states a total only."""
    c = Check("e", "A scraped innings' stated total is the batters' runs plus extras and the ball-by-ball total", WARN)
    for d in docs:
        if d.get("match_type") in ("Test", "FC", "MDM"):  # four innings: the ball data and the stated totals cover the first two only
            continue
        bat: dict[str, int] = defaultdict(int)
        for p in d.get("players") or []:
            bat[_fold(p.get("team"))] += _int(p.get("runs"))
        stated = {_fold(i.get("team")): _int(i["runs"]) for i in d.get("innings") or [] if i.get("runs") is not None}
        bb = {_fold(t): v for t, v in (balls or {}).get(d.get("match_id", ""), {}).items()}
        for t in sorted(set(stated) | set(bb)):
            s, b, x = stated.get(t), bat.get(t, 0), bb.get(t)
            if s is None and x is None:
                continue
            if s is not None and x is None:
                c.checked += 1
                if s < b:
                    c.problems.append(f"{d['match_id']} {t}: the stated {s} is below the batters' {b}")
                continue
            c.checked += 1
            total, extras = x
            if (s is not None and not s == total == b + extras) or (s is None and b + extras != total):
                c.problems.append(f"{d['match_id']} {t}: stated {s if s is not None else '-'}, batters {b} + extras {extras} = {b + extras}, ball by ball {total}")
    return c


def ball_totals(data: Path, match_ids: set[str]) -> dict[str, dict[str, tuple[int, int]]]:
    """Ball-by-ball totals (runs, extras) per batting side for the first two innings of the given matches (data/balls/*.csv.gz); a team batting in two innings of a Test is left out."""
    acc: dict[str, dict[tuple[str, str], list]] = defaultdict(dict)
    for f in sorted((data / "balls").glob("*.csv.gz")):
        with gzip.open(f, "rt", encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                if r["match_id"] not in match_ids or r["innings"] not in ("1", "2"):
                    continue
                a = acc[r["match_id"]].setdefault((r["innings"], r["team_name"]), [0, 0])
                a[0] += _int(r["total"])
                a[1] += _int(r["extra_runs"])
    out: dict[str, dict[str, tuple[int, int]]] = {}
    for mid, innings in acc.items():
        teams = [t for _, t in innings]
        out[mid] = {t: (v[0], v[1]) for (_, t), v in innings.items() if teams.count(t) == 1}
    return out


# ------------------------------------------------------------------ k: shown live too long
def check_live_too_long(fixtures: list[dict], live: dict | None, now: float) -> Check:
    """A match shown live (the schedule's Live, or ``live`` in the live body) longer after its start than its format can last is stuck: the source never called it over.
    A warning only (check b stops the deploy past the keep window); the alerts workflow runs the same check on the committed schedule and opens an issue."""
    c = Check("k", "Nothing is shown live past the longest its format can last (T20 6 h, ODI 12 h, Test 4 days 10 h)", WARN)
    seen: list[tuple[frozenset, float]] = []
    rows = [(f.get("a"), f.get("b"), f.get("start"), f.get("fmt")) for f in fixtures if f.get("status") == "Live"]
    rows += [(*([str((t or {}).get("name") or "") for t in m.get("teams") or []] + ["", ""])[:2], m.get("start"), m.get("fmt"))
             for m in (live or {}).get("matches") or [] if m.get("status") == "live"]
    for a, b, start, fmt in rows:
        t, most = _ts(str(start or "")), max_len_s(fmt)
        if t is None or most is None or not (a and b):
            continue
        c.checked += 1
        pair = frozenset((side_key(a), side_key(b)))
        if now <= t + most or any(abs(t - st) <= DUP_S and same_pair(pair, p) for p, st in seen):
            continue
        seen.append((pair, t))
        c.problems.append(f"{a} v {b} ({str(start)[:16]}, {fmt}) is still shown live; a {fmt} lasts at most {most // H} h from its start")
    return c


def schedule_fixtures(schedule: list[dict]) -> list[dict]:
    """The schedule's rows (``data/fixtures/upcoming.csv``) in the shape of ``fixtures.json`` that check k reads, for a run without a built site (the alerts workflow)."""
    return [{"a": r.get("team_a"), "b": r.get("team_b"), "start": r.get("start_utc"), "fmt": r.get("format"), "status": r.get("status"), "gender": r.get("gender"),
             "result": r.get("result") or "", "source": "src"} for r in schedule]


# ------------------------------------------------------------------ f: duplicate fixtures
def check_duplicate_fixtures(fixtures: list[dict]) -> Check:
    c = Check("f", "One pair of sides is not two fixtures within 12 h", HARD, len(fixtures))
    by: dict[tuple, list[tuple[float, dict]]] = defaultdict(list)
    for f in fixtures:
        t = _ts(f.get("start"))
        if t is not None:
            by[(f.get("gender"), frozenset((_side(f.get("a")), _side(f.get("b")))))].append((t, f))
    for rows in by.values():
        rows.sort(key=lambda r: r[0])
        for (t1, f1), (t2, f2) in zip(rows, rows[1:], strict=False):
            if t2 - t1 < DUP_S:
                stopgap = next((f for f in (f2, f1) if f.get("source") == "books"), None)  # two rows of the schedule are both kept: they may be a double-header
                c.add(f"{_name(f1)} and {_name(f2)} are {(t2 - t1) / H:.1f} h apart", "fixtures.json" if stopgap else None, (lambda f=stopgap: _drop(fixtures, f)) if stopgap else None)
    sched = [(f, f.get("a"), f.get("b"), _ts(f.get("start")), f.get("gender") == "female") for f in fixtures if f.get("source") != "books" and f.get("fmt") not in ("Test", "FC") and _ts(f.get("start")) is not None]
    for f in fixtures:
        t = _ts(f.get("start"))
        if f.get("source") == "books" and f.get("fmt") not in ("Test", "FC") and t is not None and (
            g := find_scheduled(f.get("a"), f.get("b"), t, f.get("gender") == "female", sched, warn_untagged_youth=True)
        ):
            c.add(f"{_name(f)} (from the books) is the scheduled {_name(g)}: same start, sides alike", "fixtures.json", lambda f=f: _drop(fixtures, f))
    return c


# ------------------------------------------------------------------ g: unlinked priced players
def check_unlinked(review: list[dict] | None, linked: int | None = None) -> Check:
    c = Check("g", "Every priced player is linked to the live source", WARN, (linked or 0) + len(review or []))
    c.problems = [f"{r.get('name')} (`{r.get('pid')}`): {r.get('why')}" for r in review or []]
    return c


HOT_FIELDS = ("idx", "name", "line", "prior", "opp", "venue", "l5", "l10", "season", "h2h", "ven", "last", "max")  # `settled` is left out: it is absent until the match is in the data


def check_hot_rows(hot: dict | None, meta: dict, now: float) -> Check:
    """``hot-rows.json`` (docs/PROJECT_GUIDE.md 5.11) is optional: the apps score on the phone without it. A file that is there must be for this build of the data (its row numbers are
    positions in that build's player list), well formed, recent, and not a collapse of the pass (most of the lines it was asked to score have a row)."""
    c = Check("h", "The hot rows file matches this build and kept most of its lines", WARN)
    if hot is None:
        c.skipped = "no hot rows file (the apps score on the phone)"
        return c
    rows = hot.get("rows")
    if hot.get("v") != 1 or not isinstance(rows, dict):
        c.problems.append("not a version 1 file with a rows object")
        return c
    c.checked = len(rows)
    if hot.get("build") != meta.get("built_at"):
        c.problems.append(f"built for data {hot.get('build')}, the site data is {meta.get('built_at')}")
    t = _ts(str(hot.get("generated_at_utc") or ""))
    if t is None or now - t > 6 * H:
        c.problems.append(f"generated {hot.get('generated_at_utc')}, more than 6 h ago")
    if hot.get("scored") != len(rows):
        c.problems.append(f"says {hot.get('scored')} rows scored, holds {len(rows)}")
    n = int(hot.get("lines") or 0)
    if n >= 20 and len(rows) < 0.5 * n:
        c.problems.append(f"only {len(rows)} of {n} priced lines have a row")
    bad = [k for k, r in rows.items() if not isinstance(r, dict) or any(f not in r for f in HOT_FIELDS)]
    if bad:
        c.problems.append(f"{len(bad)} rows lack a field, e.g. `{bad[0]}`")
    return c


def check_final_fixture_cards(fixtures: list[dict], schedule: list[dict] | None,
                              docs: list[dict], now: float) -> Check:
    """Report-only cross-check: keyed to stable source identity, never to the nearest match."""
    c = Check("i", "Recent finals retain their verified scorecard", WARN)
    if schedule is None:
        c.skipped = "schedule unavailable"
        return c
    exact, codes, published = {}, defaultdict(list), defaultdict(list)
    for d in docs:
        mid = str(d.get("match_id") or "")
        if mid.startswith("crex-"):
            exact[mid[5:]] = d
            codes[mid.rsplit("-", 1)[-1]].append(d)
    for f in fixtures:
        pair = frozenset((_side(f.get("a") or ""), _side(f.get("b") or "")))
        published[(_ts(f.get("start")), pair, f.get("gender"), f.get("fmt"))].append(f)
    screened = unverified = incomplete = 0
    for r in schedule:
        st, fmt = _ts(r.get("start_utc")), r.get("format")
        if (r.get("status") != "Completed" or st is None or not 0 <= now - st <= 72 * H
                or fmt not in ("T20", "ODI", "T10") or re.search(r"abandoned|no result", r.get("result") or "", re.I)):
            continue
        screened += 1
        name = f"{r.get('team_a')} v {r.get('team_b')} ({r.get('start_utc')})"
        mid = r.get("match_id") or ""
        code = mid.rsplit("-", 1)[-1]
        aliases = codes[code] if re.fullmatch(r"[A-Z0-9]{2,8}", code) else []
        d = exact.get(mid) or (aliases[0] if len(aliases) == 1 else None)
        pair = frozenset((_side(r.get("team_a") or ""), _side(r.get("team_b") or "")))
        if (not d or len(pair) != 2 or d.get("gender") != r.get("gender")
                or ("ODI" if d.get("match_type") == "ODM" else d.get("match_type")) != fmt
                or frozenset(_side(d.get(k) or "") for k in ("team_a", "team_b")) != pair):
            unverified += 1
            continue
        ar = d.get("innings")
        if not isinstance(ar, list) or len(ar) != 2 or not d.get("winner"):
            incomplete += 1
            continue
        expected = {_side(i.get("team") or ""): (i.get("runs"), i.get("wickets")) for i in ar if isinstance(i, dict)}
        if set(expected) != pair or any(type(n) is not int or n < 0 for t in expected.values() for n in t):
            incomplete += 1
            continue
        ar_time = _ts(d.get("date"))
        if ar_time is None or abs(datetime.fromtimestamp(ar_time, timezone.utc).date().toordinal()
                                  - datetime.fromtimestamp(st, timezone.utc).date().toordinal()) > 1:
            unverified += 1
            continue
        c.checked += 1
        matches = published[(st, pair, r.get("gender"), fmt)]
        if len(matches) != 1:
            c.problems.append(f"{name}: expected one published fixture, found {len(matches)}")
            continue
        archived = matches[0].get("archivedFinal") or {}
        card = archived.get("card") or []
        actual = {_side(i.get("team") or ""): (i.get("runs"), i.get("wkts")) for i in card if isinstance(i, dict)}
        if len(card) != 2 or actual != expected:
            c.problems.append(f"{name}: stored scorecard exists but built fallback is missing or differs")
        elif not (matches[0].get("result") or "").strip() and d.get("winner"):
            c.problems.append(f"{name}: stored winner exists but built fixture result is blank")
    c.note = f"{screened} screened, {unverified} unverified, {incomplete} incomplete archive"
    if not c.checked:
        c.skipped = "no comparable completed scorecards"
    return c


def check_priced_archive_cards(fixtures: list[dict], archive_root: Path | None, now: float) -> Check:
    """Warn when a finished priced archive has no path back to a scorecard (stamp or published card)."""
    c = Check("j", "Finished priced archives keep a score authority", HARD)
    if archive_root is None or not archive_root.is_dir():
        c.skipped = "archive unavailable"
        return c
    by_id = {f.get("id"): f for f in fixtures if f.get("id")}
    for path in sorted(archive_root.glob("*/*.json")):
        d = _read(path)
        if not isinstance(d, dict) or not d.get("results"):
            continue
        start = _ts((d.get("fixture") or {}).get("start") or d.get("start_utc"))
        if start is None or not 0 <= now - start <= 7 * 24 * H:
            continue
        c.checked += 1
        fx = d.get("fixture") or {}
        fid = d.get("id") or path.stem
        pub = by_id.get(fid) or {}
        if pub.get("archivedFinal") or fx.get("match_id") or fx.get("url"):
            continue
        c.problems.append(f"{fid}: priced archive has results but no match_id/url stamp and no published scorecard")
    if not c.checked:
        c.skipped = "no recent settled archives"
    return c


# ------------------------------------------------------------------ run and report
def _read(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def load_live(src: str) -> dict | None:
    """The /api/live body from a file or a URL (unwrapped with DATA_WRAP_KEY when the route wraps it); None when it cannot be read (the check is then skipped, never failed)."""
    try:
        if re.match(r"https?://", src):
            with urllib.request.urlopen(src, timeout=20) as r:  # noqa: S310
                body = json.loads(r.read().decode("utf-8"))
        else:
            body = json.loads(Path(src).read_text(encoding="utf-8"))
        body = unwrap(body, os.environ.get("DATA_WRAP_KEY", "").strip())
    except (OSError, ValueError):
        return None
    return body if isinstance(body, dict) and isinstance(body.get("matches"), list) else None


def set_aside(checks: list[Check], site: Path, docs: dict) -> list[str]:
    """Take isolated bad records out of the built files (``docs``: name -> the object the checks judged) and turn their checks into warnings; returns the files rewritten."""
    changed: set[str] = set()
    for c in checks:
        if c.level != HARD or not c.problems or len(c.fixes) != len(c.problems) or len(c.problems) > SET_ASIDE:
            continue
        for file, fix in c.fixes:
            if fix:
                fix()
                changed.add(file)
        c.level = WARN
        c.note = "; ".join(filter(None, [c.note, f"{len(c.problems)} bad record{'s' if len(c.problems) > 1 else ''} set aside, the rest ships"]))
    for file in changed:
        (site / file).write_text(json.dumps(docs[file], separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return sorted(changed)


def run(site: Path, data: Path, live: dict | None = None, now: float | None = None, editions: list[dict] | None | str = "run", docs_out: dict | None = None) -> list[Check]:
    now = datetime.now(timezone.utc).timestamp() if now is None else now
    today = datetime.fromtimestamp(now, timezone.utc).date()
    fixtures = _read(site / "fixtures.json", [])
    lines = _read(site / "lines.json", {})
    M = _read(site / "matches.json")
    if M is None:
        raise FileNotFoundError(f"{site / 'matches.json'} is missing or unreadable")
    meta = _read(site / "meta.json", {})
    if docs_out is not None:
        docs_out.update({"fixtures.json": fixtures, "lines.json": lines, "matches.json": M})
    schedule = None
    schedule_path = data / "fixtures" / "upcoming.csv"
    if schedule_path.is_file():
        with schedule_path.open(encoding="utf-8", newline="") as fh:
            schedule = list(csv.DictReader(fh))
    checks = [*check_live_evidence(fixtures, live, now), *([check_live_gap(fixtures, live, now)] if live is not None else []), check_keep_window(fixtures, lines, now, schedule), check_lines_fresh(lines, now), check_book_sides(lines), check_innings_scope(lines)]
    checks.append(check_bat_first(M, engine_editions(site) if editions == "run" else editions))
    checks += [check_complete_not_void(M), check_void_share(M, today), check_toss(M)]
    docs = [d for f in sorted((data / "provisional").glob("*.json")) if (d := _read(f))]
    checks.append(check_scraped_totals(docs, ball_totals(data, {d.get("match_id", "") for d in docs}) if (data / "balls").is_dir() else None))
    checks.append(check_final_fixture_cards(fixtures, schedule, docs, now))
    archive_root = data.resolve().parent / "value_bets" / "archive"
    checks.append(check_priced_archive_cards(fixtures, archive_root if archive_root.is_dir() else None, now))
    checks += [check_duplicate_fixtures(fixtures), check_unlinked(_read(site / "identity_review.json", []), meta.get("identity_linked"))]
    checks.append(check_hot_rows(_read(site / "hot-rows.json"), meta, now))
    checks.append(check_live_too_long(fixtures, live, now))
    return checks


def to_markdown(checks: list[Check]) -> str:
    hard = [c for c in checks if c.level == HARD and c.problems]
    head = f"### Data guard: {'FAILED, ' + str(len(hard)) + ' hard check' + ('s' if len(hard) > 1 else '') if hard else 'passed'}"
    rows = ["| | check | level | checked | result |", "|---|---|---|---|---|"]
    rows += [f"| {c.id} | {c.title}{f' ({c.note})' if c.note else ''} | {c.level} | {c.checked} | {c.status} |" for c in checks]
    body = []
    for c in checks:
        if c.problems:
            body += ["", f"**{c.id}: {c.title}**", *[f"- {p}" for p in c.problems[:SHOWN]]]
            if len(c.problems) > SHOWN:
                body.append(f"- … and {len(c.problems) - SHOWN} more")
    return "\n".join([head, "", *rows, *body]) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--site", default="site/public/data", help="the built site data")
    ap.add_argument("--data", default="data", help="the dataset (provisional matches, ball by ball)")
    ap.add_argument("--live", default="", help="a /api/live body, as a file or URL (optional: its findings are warnings)")
    ap.add_argument("--summary", default="", help="append the table to this file (the job summary)")
    ap.add_argument("--now", default="", help="judge by this ISO time instead of the clock (replays and tests)")
    ap.add_argument("--quarantine", action="store_true", help=f"take up to {SET_ASIDE} bad records per hard check out of the build instead of stopping it (the deploy)")
    a = ap.parse_args(argv)
    live = load_live(a.live) if a.live else None
    docs: dict = {}
    try:
        checks = run(Path(a.site), Path(a.data), live, _ts(a.now) if a.now else None, docs_out=docs)
        if a.quarantine:
            set_aside(checks, Path(a.site), docs)
    except (OSError, RuntimeError) as exc:
        print(f"::error title=Data guard::{exc}")
        return 2
    if a.live and live is None:
        checks.append(Check("a-live", "The live body has a score or players for every match in play", WARN, skipped="the live body could not be read"))
    md = to_markdown(checks)
    print(md)
    if a.summary:
        with open(a.summary, "a", encoding="utf-8") as fh:
            fh.write(md)
    for c in checks:
        for p in c.problems[:5]:
            print(f"::{'error' if c.level == HARD else 'warning'} title=Data guard {c.id}::{p}")
    return 1 if any(c.level == HARD and c.problems for c in checks) else 0


if __name__ == "__main__":
    sys.exit(main())
