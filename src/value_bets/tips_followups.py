"""What the next post within a minute does to a pick (owner rules, 1 January 2027).

A withdrawal inside 60 seconds takes the pick back; a later one changes nothing. A corrected line inside 60 seconds replaces the line of the
pick it corrects. Only a short post that is clearly one of the two counts: a reply to the pick, or the very next post on the channel. A live
poll reads a post once it is a minute old, so its follow-ups are already on the page. The posts themselves stay archived either way.
"""
from __future__ import annotations

import re
from typing import Any

from . import tips_parse
from .util import parse_ts

WINDOW_S = 60
_WITHDRAWN = re.compile(
    r"^\W*(?:(?:please|pls|plz)\s+)?(?:"
    r"ignore(?:\s+(?:this|that|it|above|the\s+above|this\s+one|last(?:\s+(?:one|tip|bet|post))?))?"
    r"|(?:cancel(?:led)?|void)\s+(?:this|that|it|above|this\s+(?:one|bet|tip)|the\s+(?:bet|tip))|cancel(?:led)?"
    r"|withdrawn?(?:\s+(?:this|that|it))?"
    r"|(?:do\s+not|don'?t)\s+(?:play|take|bet)(?:\s+(?:this|that|it|this\s+one))?"
    r"|not\s+to\s+play|wrong\s+(?:post|tip|msg|message))(?:\s+(?:please|pls|guys|sorry))?\W*$", re.I)
_RELINE = re.compile(
    r"^\W*(?:sorry[\s,!.]+)?(?:(?:take|make)\s+it|correction\s*[:\-]?|read\s+(?:it\s+)?as|line\s+is)\s+"
    r"(?P<line>\d+(?:\.\d+)?)(?:\s*(?P<side>yes|not|no|over|under)\b)?[^\d]{0,40}$", re.I)


def _words(post: dict) -> str:
    return str(post.get("text") or post.get("caption") or "").strip()


def follow_ups(posts: list[dict]) -> dict[str, dict[str, Any]]:
    """``{id of the pick's post: {"by": id of the follow-up, "withdrawn": True | "line": n, "side": word, "text": words}}`` for one channel's posts."""
    ordered = sorted((p for p in posts if str(p.get("id") or "").isdigit()), key=lambda p: int(p["id"]))
    out: dict[str, dict[str, Any]] = {}
    for n, later in enumerate(ordered):
        words, when = _words(later), parse_ts(later.get("posted_at"))
        if not words or not when:
            continue
        reline = _RELINE.match(words)
        if not (reline or _WITHDRAWN.match(words)):
            continue
        replied = str(later.get("reply_to") or "")
        first = next((p for p in ordered[:n] if str(p["id"]) == replied), None) if replied else (ordered[n - 1] if n else None)
        stamp = parse_ts(first.get("posted_at")) if first else None
        if not stamp or not 0 <= (when - stamp).total_seconds() <= WINDOW_S:
            continue
        change = {"line": float(reline["line"]), "side": (reline["side"] or "").lower(), "text": words} if reline else {"withdrawn": True}
        out[str(first["id"])] = {"by": str(later["id"]), **change}
    return out


def apply(rows: list[dict], change: dict[str, Any]) -> list[dict]:
    """The pick's rows after its follow-up: none when withdrawn; the one line replaced when corrected. A correction that names the other side, or a
    post with several picks, changes nothing: it cannot say which line it means."""
    if change.get("withdrawn"):
        return []
    picks = [r for r in rows if r.get("pick")]
    if len(picks) != 1 or picks[0]["pick"].get("legs") or picks[0]["pick"].get("line") is None:
        return rows
    row, pick = picks[0], picks[0]["pick"]
    side, line = change.get("side") or "", change["line"]
    if side and ("over" if side in ("over", "yes") else "under") != pick.get("side"):
        return rows
    old = float(pick["line"])
    # a whole "45 Yes" is stored as over 44.5: a whole-number correction of such a line is read the same way
    converted = old % 1 == 0.5 and f"{old:g}" not in str(row.get("text") or "")
    if converted and line % 1 == 0:
        line = tips_parse._half("yes", line)
    new = {**row, "pick": {**pick, "line": line}, "text": f"{row.get('text') or ''}\n\n{change['text']}".strip()}
    return [new if r is row else r for r in rows]
