"""Poll tipster Telegram (public HTML + private MTProto) and X syndication → POST /api/tips-ingest."""
from __future__ import annotations

import argparse
import base64
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from . import (
    tips_auction,
    tips_edgegod,
    tips_followups,
    tips_parse,
    tips_posts,
    tips_read,
    tips_seal,
    tips_tg_private,
    tips_tg_public,
    tips_x,
)

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG = ROOT / "config" / "tipsters.json"
_SHEET_READERS = {tips_edgegod.KEY: tips_edgegod}  # a tipster's "sheet" setting names its reader
DEFAULT_STATE = ROOT / "value_bets" / "out" / "tips_poll_state.json"
UA = "cricket-props-hub-tips-poll/0.1"


def load_tipsters(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    return list(data.get("tipsters") or [])


def load_state(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"tg": {}, "x": {}}
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"tg": {}, "x": {}}
    for key in ("held", "held_dropped"):
        if state.get(key):
            state[key] = [_opened(h) for h in state[key]]
    return state


def _opened(hold: dict) -> dict:
    """A sealed post with its words back, when this run holds the session that sealed them; as it is otherwise."""
    words = tips_seal.unseal(hold["sealed"], tips_seal.secret()) if hold.get("sealed") and tips_seal.secret() else None
    return hold if words is None else {**{k: v for k, v in hold.items() if k != "sealed"}, **words}


def _for_disk(hold: dict) -> dict:
    """The picture link of a held post names a hosted service and is never written. Words are written as they are only for a public channel."""
    hold = {**hold, "kwargs": {k: v for k, v in (hold.get("kwargs") or {}).items() if k != "avatar"}}
    if hold.get("public"):
        return hold
    words = {k: hold.pop(k) for k in tips_seal.FIELDS if k in hold}
    if words and tips_seal.secret():
        hold["sealed"] = tips_seal.seal(words, tips_seal.secret())
    return hold


def save_state(path: Path, state: dict[str, Any]) -> None:
    """The file is committed to a public repo (``_for_disk``)."""
    for key in ("held", "held_dropped"):
        if state.get(key):
            state = {**state, key: [_for_disk(h) for h in state[key]]}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(state, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def parse_since(raw: str | None) -> datetime | None:
    """Parse YYYY-MM-DD or ISO datetime as UTC start bound (inclusive)."""
    if not raw or not str(raw).strip():
        return None
    s = str(raw).strip()
    if len(s) == 10 and s[4] == "-" and s[7] == "-":
        return datetime(int(s[0:4]), int(s[5:7]), int(s[8:10]), tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError as e:
        raise SystemExit(f"invalid --since {raw!r}: {e}") from e
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def site_ingest_url() -> str:
    base = (os.environ.get("SITE_URL") or os.environ.get("TIPS_INGEST_URL") or "").rstrip("/")
    if not base:
        return ""
    if base.endswith("/api/tips-ingest"):
        return base
    return f"{base}/api/tips-ingest"


def post_tips(tips: list[dict[str, Any]]) -> dict[str, Any]:
    url = site_ingest_url()
    token = (os.environ.get("TIPS_INGEST_TOKEN") or "").strip()
    if not url or not token or not tips:
        return {"skipped": True, "reason": "missing SITE_URL/TIPS_INGEST_TOKEN or empty", "n": len(tips)}
    # Chunk so the Worker stays under body + subrequest limits (batched tipster + tip upserts).
    picks = [tip for tip in tips if tip.get("pick")]
    updates = sorted((tip for tip in tips if not tip.get("pick")), key=lambda tip: tip["posted_at"])
    _confirm_opponent_quotes(picks, updates)
    batches = [rows[i:i + size] for rows, size in ((picks, 40), (updates, 12)) for i in range(0, len(rows), size)]
    upserted = 0
    last: dict[str, Any] = {}
    for batch in batches:
        body = json.dumps({"tips": batch}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            method="POST",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "User-Agent": UA,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as r:  # noqa: S310
                last = json.loads(r.read().decode("utf-8"))
                upserted += int(last.get("upserted") or last.get("n") or len(last.get("accepted") or []) or 0)
                held = sum(row.get("intent") == "loss_removal_needs_timing_review" for row in (last.get("skipped") or []))
                if held:
                    print(f"::warning::{held} loss-removal reply(s) retained without reliable in-play timing; review required")
                if retired := last.get("retired"):
                    print(f"::notice::re-dated sheet row(s), old copy no longer counted: {', '.join(retired)}")
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")[:240]
            raise RuntimeError(f"ingest HTTP {e.code}: {detail}") from e
    last["upserted_total"] = upserted
    last["chunks"] = len(batches)
    return last


def _confirm_opponent_quotes(picks: list[dict], updates: list[dict]) -> None:
    from cricket_data.registry import pending_provisional
    from cricket_data.store import Store

    from .tips_settle import (
        _gradable,
        _live_body,
        _match_days,
        _req,
        _sb,
        is_cashout_opponent,
        loss_removal_live_proof,
    )

    entries = {r["id"]: {**r, **r["pick"]} for r in picks}
    candidates = []
    creds = _sb()
    for update in updates:
        parent_id = update.get("parent_id")
        loss = tips_parse.loss_removal(update["text"])
        if loss and not (update.get("source") == "telegram" and re.fullmatch(r"tg:[^:]+:\d+", parent_id or "")
                         and re.fullmatch(r"tg:[^:]+:\d+", update["id"])
                         and parent_id.rsplit(":", 1)[0].lower() == update["id"].rsplit(":", 1)[0].lower()):
            continue
        selection = tips_parse.exit_selection(update["text"])
        if not (parent_id and (loss or (selection and tips_parse.cashout_odds(update["text"]) is not None))):
            continue
        parent = entries.get(parent_id)
        if not parent and creds:
            base, key = creds
            query = urllib.parse.urlencode({"id": f"eq.{parent_id}", "tipster_key": f"eq.{update['tipster_key']}", "limit": 1})
            try:
                code, body = _req("GET", f"{base}/rest/v1/tips?{query}", key)
                if code == 200:
                    parent = next(iter(json.loads(body)), None)
            except (OSError, ValueError):
                continue
        if parent and parent.get("market") == "match_winner" and parent["tipster_key"] == update["tipster_key"]:
            candidates.append((update, parent, loss[0] if loss else selection, bool(loss)))
    if not candidates:
        return
    store = Store(ROOT / "data")
    days = set().union(*(_match_days(p) | _match_days(p, ahead=True) for _, p, _, _ in candidates))
    matches = [m for m in pending_provisional(store) if m["date"] in days]
    for month in sorted({d[:7] for d in days}):
        matches.extend(m for m in store.read("matches", month) if m["date"] in days)
    schedule = store.root / "fixtures" / "upcoming.csv"
    if schedule.is_file():
        with schedule.open(encoding="utf-8", newline="") as f:
            matches.extend({**m, "date": m["start_utc"][:10], "match_type": m["format"]} for m in csv.DictReader(f)
                           if m["start_utc"][:10] in days)
    live = (_live_body() or {}) if any(loss for _, _, _, loss in candidates) else {}
    for update, parent, quote, loss in candidates:
        meant = _gradable(parent, matches, matches)  # of a double header, the half the position is on
        if is_cashout_opponent(parent, quote, meant, unique=loss):
            update["opponent_quote"] = quote
            if loss and (proof := loss_removal_live_proof(parent, quote, update["posted_at"], live, datetime.now(timezone.utc))):
                update["loss_live_proof"] = proof
        elif not loss and is_cashout_opponent(parent, quote, meant, same=True):
            update["same_quote"] = quote


def _payload(
    tipster: dict[str, Any],
    *,
    source: str,
    ext_id: str,
    text: str,
    posted_at: str,
    url: str = "",
    avatar: str = "",
    parent_id: str = "",
    announced_pick: dict[str, Any] | None = None,
    rule_text: str = "",
) -> dict[str, Any] | None:
    """Build the announced pick or position update from a post."""
    decision = rule_text.strip() or text
    if tips_parse.is_conditional_entry(decision) or tips_parse.is_personal_slip(decision) or (announced_pick is None and tips_parse.is_slip(text)):
        return None  # a resulted slip is a record; a bet slip is read bet by bet (`announced_bundle`), never as one junk pick
    market_text = tips_parse.tip_market_text(decision, str(tipster.get("tipster_key") or tipster.get("key") or ""))
    pick = announced_pick or tips_parse.parse_tip_text(market_text)
    if announced_pick and market_text != decision:  # a reader's play reads the post as written: the tipster's own wording rule still sets its line and price
        ruled = tips_parse.parse_tip_text(market_text) or {}
        if all(ruled.get(k) == announced_pick.get(k) for k in ("kind", "market", "side")):
            pick = {**announced_pick, "line": ruled["line"], "odds": ruled["odds"]}
    intent = (pick or {}).get("intent") or "commentary"
    if tips_parse.is_position_update(decision) or tips_parse.is_profit_shift(decision):
        return {"id": ext_id, "source": source, "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
                "tipster_name": tipster.get("name"), "posted_at": posted_at, "text": text, "url": url, "parent_id": parent_id}
    # Only structured tips are ingested. Result-only / personal win posts are skipped.
    if intent != "tip":
        return None
    if not pick or (pick.get("kind") != "parlay" and (pick.get("kind") not in ("prop", "fancy") or pick.get("line") is None)):
        return None
    from . import tips_avatar

    if tipster.get("lay_units") == "stake" and pick.get("action") == "lay" and (pick.get("odds") or 0) > 1:
        # This tipster sizes a lay by what it wins ("LAID 2 STAKES" wins 2): store the liability, like every other lay.
        liability = round(float(pick.get("units") or 1) * (float(pick["odds"]) - 1), 4)
        pick = {**pick, "units": liability, "liability_u": liability}

    row: dict[str, Any] = {
        "id": ext_id,
        "source": source,
        "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
        "tipster_name": tipster.get("name") or tipster.get("tipster_name") or tipster.get("tipster_key") or "",
        "posted_at": posted_at or "1970-01-01T00:00:00Z",
        "text": text,
        "pick": pick,
        **({"match_key": pick["match_key"]} if tips_auction.MARKET.fullmatch(str(pick.get("market") or "")) else {}),
        "action": pick.get("action") or "back",
        "units": pick.get("units") if pick.get("units") is not None else 1,
    }
    if url:
        row["url"] = url
    face = avatar or tipster.get("avatar") or ""
    if not face and source == "twitter" and not tipster.get("tg_channel"):  # a Telegram tipster keeps its channel photo
        face = tips_avatar.x_avatar_url(str(tipster.get("x_handle") or tipster.get("twitter") or ""))
    if face:
        row["avatar"] = face
    return row


def _untracked_row(tipster: dict[str, Any], *, source: str, ext_id: str, text: str, why: str, posted_at: str = "", url: str = "", avatar: str = "",
                   parent_id: str = "", **_: Any) -> dict[str, Any]:
    """A post with a bet in it that the parser and the readers did not read the same way: saved with its words and no market, so the site shows it as text
    ("not tracked") and it is never graded. Nothing is guessed for it."""
    row: dict[str, Any] = {
        "id": ext_id, "source": source, "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
        "tipster_name": tipster.get("name") or tipster.get("tipster_name") or tipster.get("tipster_key") or "",
        "posted_at": posted_at or "1970-01-01T00:00:00Z", "text": text, "pick": {"intent": "tip", "untracked": why}, "action": "back", "units": 1,
    }
    if url:
        row["url"] = url
    if avatar or tipster.get("avatar"):
        row["avatar"] = avatar or tipster.get("avatar")
    return row


def _is_update(text: str) -> bool:
    return tips_parse.is_position_update(text) or tips_parse.is_profit_shift(text)


def _own_link(caption: str, handle: str) -> str:
    """The tipster's own X post a Telegram post shares: the link alone, or the link with a line of chatter ("... Go and check bet there").
    A post that is itself a pick keeps its own words."""
    urls = re.findall(r"https://\S+", caption)
    # A post that replies to one of his own tweets can list that tweet first: the one it shares is the last.
    status = next((sid for url in reversed(urls) if (sid := tips_x.own_status_id(url, handle))), "")
    if not status:
        return ""
    rest = re.sub(r"https://\S+", " ", caption).strip()
    pick = tips_parse.parse_tip_text(rest) if rest else None
    return "" if pick and pick.get("intent") == "tip" else status


def _pick_key(row: dict) -> tuple:
    pick = row.get("pick") or {}
    sides = tuple(sorted(str(pick.get(k) or "").casefold().strip() for k in ("match_a", "match_b")))
    return (pick.get("market"), pick.get("side"), pick.get("line"), str(pick.get("team") or "").lower(),
            pick.get("player_name"), pick.get("stat"), pick.get("inn") or 0, pick.get("action") or "back", sides)


def drop_receipts(rows: list[dict], parent_rows: list[dict]) -> list[dict]:
    """A reply that quotes a receipt of the play it answers (same market, side, line and selection) is that play, not a new entry."""
    seen = {_pick_key(r) for r in parent_rows if r.get("pick")}
    return [r for r in rows if not (r.get("pick") and _pick_key(r) in seen)]


def _announced_rows(tipster: dict, *, ext_id: str, text: str, image: str = "", photo_url: str = "", thread: str = "",
                    photo_data: dict | None = None, caption: str = "", **kwargs) -> list[dict]:
    """The rows to send for one post: the rules' reading, checked and completed by the reader model (``tips_read``; off unless enabled)."""
    decision = caption.strip() or text  # the caption decides entry/exit; OCR board text must not turn a bet into a CASHOUT
    if not kwargs.get("parent_id") and tips_parse.cashout_odds(decision) is not None and tips_parse.exit_selection(decision):
        # "Green out Stars 1.12" posted without replying to the trade: it closes the tipster's one recent match trade, if there is one.
        key = str(tipster.get("tipster_key") or tipster.get("key") or "")
        if parent := _unreplied_exit_parent(key, str(kwargs.get("posted_at") or ""), ext_id):
            kwargs = {**kwargs, "parent_id": parent}
    if tips_parse.loss_removal(decision):
        # Keep only a native reply; do not ask the pick model to reinterpret these words.
        return _read_rows(tipster, ext_id=ext_id, text=text, image=image, rule_text=decision, **kwargs) if kwargs.get("parent_id") else []
    if tips_auction.is_auction_bid(text):
        if kwargs.get("parent_id") or _is_update(decision) or tips_parse.is_outcome_caption(decision):
            return []
        pick = tips_auction.auction_pick(text, str(kwargs.get("source") or ""), str(kwargs.get("url") or ""))
        row = _payload(tipster, ext_id=ext_id, text=text, announced_pick=pick, **kwargs) if pick else None
        return [row] if row else []  # never hand unknown or auction-recap text to match or model parsing
    if tips_parse.is_unpriced_exit(decision) or tips_parse.is_exit_advice(decision):
        # A deterministic reply is a position note, not a pick to reinterpret.
        return _read_rows(tipster, ext_id=ext_id, text=text, image=image, rule_text=decision, **kwargs)
    rows = _read_rows(tipster, ext_id=ext_id, text=text, image=image, rule_text=decision, **kwargs)
    rows = _board_odds(rows, text, photo_url)
    if rows and tips_parse.reads_verified_wording(decision, str(tipster.get("tipster_key") or tipster.get("key") or "")):
        return rows  # a verified wording the readers do not know: they could only hold it or keep it as text
    posted_at = str(kwargs.get("posted_at") or "")
    fixtures = _fixtures_for(posted_at) if tips_read.enabled() else None

    def rebuild(picks: list[dict]) -> list[dict]:  # the reader's bets as rows, each with its own words
        return [row for i, pick in enumerate(picks) if
                (row := _payload(tipster, ext_id=f"{ext_id}#{i+1}" if i else ext_id, text=pick.get("line_text") or text,
                                 announced_pick={k: v for k, v in pick.items() if k != "line_text"}, **kwargs))]

    def untracked(why: str) -> list[dict]:  # the parser and the readers did not read the same bet: the post is kept as text, never graded
        return [_untracked_row(tipster, ext_id=ext_id, text=text, why=why, **kwargs)]

    explicit_pp = bool(re.search(r"\b(?:pp|(?:player\s+)?performance)\b", text, re.I))

    deterministic = any(
        str((r.get("pick") or {}).get("market") or "").startswith("day_")
        or (r.get("pick") or {}).get("market") in ("match_total_boundary_free_overs", tips_parse.FIRST_OVER_BOTH_INNINGS)
        or (explicit_pp and (r.get("pick") or {}).get("stat") == "points")
        for r in rows
    )  # a reader may vet the post, but cannot replace an explicit performance/count market
    before = len(tips_read._STATE.get("held") or [])
    out = tips_read.vet(rows, text, str(tipster.get("tipster_key") or tipster.get("key") or "unknown"), ext_id, str(kwargs.get("parent_id") or ""),
                        photo_url, fixtures, _recent_context, None if deterministic else rebuild,
                        thread=thread, photo_data=photo_data, rules_text=decision, posted_at=posted_at,
                        **({"untracked": untracked} if tips_read.gate_enabled() else {}))
    held = tips_read._STATE.get("held") or []
    if rows and not out and len(held) > before and held[-1].get("id") == ext_id:
        _HOLDS[ext_id] = {"id": ext_id, "tipster_key": str(tipster.get("tipster_key") or tipster.get("key") or "unknown"), "text": text, "image": image,
                          "public": _is_public(tipster), "thread": thread, "caption": caption,
                          "photo_url": photo_url, "why": str(held[-1].get("why") or ""), "entry": "entry" in [held[-1].get("rules"), *(held[-1].get("models") or [])],
                          "kwargs": {k: v for k, v in kwargs.items() if v is None or isinstance(v, (str, int, float, bool))}}
    if EXPLAIN is not None:
        EXPLAIN.append({"id": ext_id, "tipster": str(tipster.get("tipster_key") or tipster.get("key") or "unknown"), "at": str(kwargs.get("posted_at") or ""),
                        "text": " / ".join(text.split())[:160] if _is_public(tipster) else _unquoted(text), "rules": [_brief(r) for r in rows] or [_why_empty(text)], "sent": [_brief(r) for r in out],
                        "held": _HOLDS[ext_id]["why"] if ext_id in _HOLDS else ""})
    return out


def _is_public(tipster: dict) -> bool:
    return (tipster.get("tg_kind") or "public") == "public"


def _unquoted(text: str) -> str:
    """What the public run log says in place of a private channel's words."""
    return f"({len(text)} characters, not quoted)"


EXPLAIN: list[dict] | None = None  # set by ``run(explain=True)``: one record per post read, so "what did the poller do with this post?" has an answer


def _brief(row: dict) -> str:
    pick = row.get("pick") or {}
    if not pick:
        return "exit / update of an earlier tip"
    who = pick.get("team") or pick.get("player_name") or ""
    parts = [pick.get("market") or pick.get("stat") or pick.get("kind"), who, pick.get("side"), pick.get("line"), f"@{pick['odds']}" if pick.get("odds") else "",
             f"{pick['units']}u" if pick.get("units") else "", pick.get("action")]
    return " ".join(str(x) for x in parts if x not in (None, ""))


def _why_empty(text: str) -> str:
    """What the rules made of a post that produced no row."""
    pick = tips_parse.parse_tip_text(text)
    if (pick or {}).get("intent") == "result_update" or tips_parse.is_recap_post(text):
        return "none: recap / result of an earlier tip"
    if tips_parse.is_conditional_entry(text):
        return "none: conditional (not a bet yet)"
    if tips_parse.is_slip(text) or tips_parse.is_personal_slip(text):
        return "none: a slip"
    if pick:
        return f"none: read {pick.get('market') or pick.get('kind')} but intent={pick.get('intent')}"
    return "none: no bet in it"


# A post the rules read as a play but the two models did not confirm is held back. A reader's answer can differ from one call to the next, and a post
# that is dropped at the first hold is never looked at again (the cursor has moved on), so each hold is kept in the poll state and asked again later.
HOLD_TRIES, HOLD_GAP_S, HOLD_MAX_AGE_S, HOLD_LOG = 4, 240, 3 * 3600, 40
_HOLDS: dict[str, dict] = {}  # posts held in this process, by id; ``collect`` moves them into the state


def _say_hold(kind: str, hold: dict) -> None:
    words = str(hold["text"])[:100] if hold.get("public") else _unquoted(str(hold.get("text") or ""))
    print(f"HELD POST {kind} {hold['tipster_key']} {hold['id']} (read {hold.get('tries', 1)}x): {hold.get('why') or '-'} :: {words!r}", file=sys.stderr)


_LAST_RESORT = ("rules read entry, the models read chatter", "the models close a different entry than the reply points at")


def _last_resort(tipster: dict, hold: dict) -> list[dict]:
    """With the gate on (``tips_read.gate_enabled``), a held post that had a bet in it is kept as text, not tracked, once the retries are spent: the readers
    never agreed with the parser, so nothing is graded. Otherwise: A post the readers kept holding for one of two reasons, the rules reading a clean entry that the models call chatter, or an exit whose reply link the models
    dispute, is still the tipster's play: after the retries the rules' own reading is used (its numbers come from the post, never from a model). Any other disagreement stays dropped."""
    if tips_read.gate_enabled():
        if not (hold.get("entry") or str(hold.get("why") or "").startswith(_LAST_RESORT[0])):
            return []
        kwargs = {k: v for k, v in (hold.get("kwargs") or {}).items() if k in ("source", "posted_at", "url", "avatar", "parent_id")}
        return [_untracked_row(tipster, ext_id=hold["id"], text=hold["text"], why=f"held: {hold.get('why') or 'the readers did not agree'}", **kwargs)]
    if not str(hold.get("why") or "").startswith(_LAST_RESORT):
        return []
    kwargs = hold.get("kwargs") or {}
    rows = _read_rows(tipster, ext_id=hold["id"], text=hold["text"], image=hold.get("image") or "", **kwargs)
    return _board_odds(rows, hold["text"], hold.get("photo_url") or "")


def _retry_held(tipsters: list[dict], held: list[dict], now: datetime) -> tuple[list[dict], list[dict], list[dict]]:
    """Ask the readers again about each held post that is due. -> (rows now accepted, posts still waiting, posts given up on)."""
    by_key = {str(t.get("tipster_key") or t.get("key") or ""): t for t in tipsters}
    released: list[dict] = []
    waiting: list[dict] = []
    dropped: list[dict] = []
    for hold in held:
        tipster = by_key.get(hold.get("tipster_key"))
        first = tips_tg_public._parse_dt(str(hold.get("first_held_at") or ""))
        last = tips_tg_public._parse_dt(str(hold.get("last_try_at") or ""))
        if not tipster or (first and (now - first).total_seconds() > HOLD_MAX_AGE_S):
            if tipster and "text" in hold and (rows := _last_resort(tipster, hold)):
                released.extend(rows)
                _say_hold("KEPT AS TEXT (not tracked)" if tips_read.gate_enabled() else "RELEASED (rules, models still disagree)", hold)
            else:
                dropped.append(hold)
                _say_hold("DROPPED", hold)
        elif "text" not in hold or (last and (now - last).total_seconds() < HOLD_GAP_S):  # no words: sealed under a session this run lacks
            waiting.append(hold)
        else:
            _HOLDS.pop(hold["id"], None)
            rows = _announced_rows(tipster, ext_id=hold["id"], text=hold["text"], image=hold.get("image") or "", photo_url=hold.get("photo_url") or "",
                                   thread=str(hold.get("thread") or ""), caption=str(hold.get("caption") or ""), **(hold.get("kwargs") or {}))
            again = _HOLDS.pop(hold["id"], None)
            if rows:
                released.extend(rows)
                _say_hold("RELEASED", hold)
            elif again:
                hold = {**hold, "why": again["why"], "tries": int(hold.get("tries") or 1) + 1, "last_try_at": now.isoformat()}
                if hold["tries"] >= HOLD_TRIES:
                    if rows := _last_resort(tipster, hold):
                        released.extend(rows)
                        _say_hold("KEPT AS TEXT (not tracked)" if tips_read.gate_enabled() else "RELEASED (rules, models still disagree)", hold)
                    else:
                        dropped.append(hold)
                        _say_hold("DROPPED", hold)
                else:
                    waiting.append(hold)
    return released, waiting, dropped


EXIT_LINK_HOURS = 12


def _unreplied_exit_parent(tipster_key: str, posted_at: str, ext_id: str) -> str:
    """The trade an exit posted without a reply closes: the tipster's only match-winner or draw trade in the hours before it.
    Two or more such trades, or none, leave the exit unlinked; ingest then checks that the named side is the trade's opponent."""
    from .tips_settle import _req, _sb

    creds = _sb()
    try:
        at = datetime.fromisoformat(posted_at.replace("Z", "+00:00"))
    except ValueError:
        return ""
    if not creds or not tipster_key:
        return ""
    base, key = creds
    source = ext_id.split(":", 1)[0]
    query = urllib.parse.urlencode([
        ("select", "id,posted_at,status"), ("tipster_key", f"eq.{tipster_key}"), ("parent_id", "is.null"),
        ("market", "in.(match_winner,match_draw)"), ("status", "neq.void"), ("id", f"like.{source}:*"),
        ("posted_at", f"gte.{(at - timedelta(hours=EXIT_LINK_HOURS)).isoformat()}"), ("posted_at", f"lt.{at.isoformat()}"),
        ("order", "posted_at.desc"), ("limit", "3"),
    ])
    try:
        code, body = _req("GET", f"{base}/rest/v1/tips?{query}", key)
        rows = json.loads(body) if code < 400 else []
    except (OSError, ValueError):
        return ""
    if len(rows) != 1:
        return ""
    parent = str(rows[0].get("id") or "")
    # A Telegram exit closes only a trade from the same channel (ingest checks this too).
    if source == "tg" and parent.rsplit(":", 1)[0] != ext_id.rsplit(":", 1)[0]:
        return ""
    return parent


def _recent_context(tipster_key: str) -> tuple[list[str], list[dict]]:
    """What the models need to link a new post to an earlier one: the tipster's posts and entries from the last day (empty without the database)."""
    from .tips_settle import _req, _sb

    creds = _sb()
    if not creds:
        return [], []
    base, key = creds
    since = urllib.parse.quote((datetime.now(timezone.utc) - timedelta(hours=30)).isoformat(), safe="")
    url = (f"{base}/rest/v1/tips?select=id,posted_at,text,kind,market,team,player_name,action,side,line,status,parent_id"
           f"&tipster_key=eq.{urllib.parse.quote(tipster_key, safe='')}&posted_at=gte.{since}&order=posted_at.asc&limit=80")
    try:
        code, body = _req("GET", url, key)
        rows = json.loads(body) if code < 400 else []
    except (OSError, ValueError):
        return [], []
    posts = [str(r.get("text") or "") for r in rows if r.get("text")][-12:]
    entries = [tips_read._entry(r["id"], {"team": r.get("team"), "player_name": r.get("player_name"), "action": r.get("action"),
                                          **({"side": r.get("side"), "line": r.get("line")} if r.get("status") == "open" else {})}, str(r.get("text") or ""))
               for r in rows if r.get("kind") in ("prop", "fancy") and not r.get("parent_id")][-12:]
    return posts, entries


_FIXTURES: dict[tuple, list[dict]] = {}
_DAYS_RUNNING = {"Test": 4, "FC": 3, "MDM": 3}  # how many days after its first a multi-day match can still be in play


def _fixtures_for(posted_at: str) -> list[dict]:
    """The matches around a post's time (schedule, pending scrapes, stored matches) with gender, format and start, for the reader to choose from."""
    from cricket_data.registry import pending_provisional
    from cricket_data.store import Store

    from .tips_settle import _match_days

    days = tuple(sorted(_match_days({"posted_at": posted_at}) | _match_days({"posted_at": posted_at}, ahead=True)))
    if not days:
        return []
    first = date.fromisoformat(days[0])  # the post's own day: a Test that began before it may still be on
    earlier = {(first - timedelta(days=n)).isoformat(): n for n in range(1, max(_DAYS_RUNNING.values()) + 1)}

    def running(m: dict, day: str) -> bool:
        return day in earlier and earlier[day] <= _DAYS_RUNNING.get(m.get("match_type") or "", 0)

    if days not in _FIXTURES:
        store, found = Store(ROOT / "data"), []
        schedule = store.root / "fixtures" / "upcoming.csv"
        if schedule.is_file():
            with schedule.open(encoding="utf-8", newline="") as f:
                found.extend({**m, "date": m["start_utc"][:10], "match_type": m.get("format")} for m in csv.DictReader(f))
        found.extend(pending_provisional(store))
        for month in sorted({d[:7] for d in [*days, *earlier]}):
            found.extend(store.read("matches", month))
        found = [{**m, "running": True} for m in found if running(m, m["date"])] + [m for m in found if m["date"] in days]  # first, so the cap never drops them
        seen: dict[tuple, dict] = {}
        for m in found:
            if m.get("team_a") and m.get("team_b"):
                seen.setdefault((m["team_a"], m["team_b"], m.get("gender") or "", m["date"]),
                                {"a": m["team_a"], "b": m["team_b"], "gender": m.get("gender") or "", "type": m.get("match_type") or "",
                                 "start": m.get("start_utc") or m["date"], **({"running": True} if m.get("running") else {})})
        _FIXTURES[days] = list(seen.values())[:120]
    return _FIXTURES[days]


def _board_odds(rows: list[dict], text: str, photo_url: str) -> list[dict]:
    """A post that names no price but attaches the bet board takes his side's price from the image, not the 1.85 default."""
    if not photo_url or tips_parse._extract_odds(text) is not None or not any(
            (r.get("pick") or {}).get("side") in ("over", "under") and (r.get("pick") or {}).get("action") != "lay" for r in rows):
        return rows
    from . import tips_ocr

    boards: dict[float, dict[str, float]] = {}
    for r in rows:
        pick = r.get("pick") or {}
        if pick.get("side") not in ("over", "under") or pick.get("action") == "lay" or pick.get("line") is None:
            continue
        line = float(pick["line"])
        if line not in boards:
            boards[line] = tips_ocr.board_odds(photo_url, line)
        if pick["side"] in boards[line]:
            pick["odds"] = boards[line][pick["side"]]
    return rows


SETTLE_IN_S = 60  # a post the tipster deletes within its first minute was a slip of the thumb, not a bet; one that stays longer is his record, deleted or not


def _too_new(post: dict, now: datetime, since: datetime | None) -> bool:
    """A live poll leaves a post younger than a minute for the next run: if it is gone by then it never counts; once read, a later delete does not remove it."""
    if since:
        return False
    stamp = tips_tg_public._parse_dt(str(post.get("posted_at") or ""))
    return bool(stamp and (now - stamp).total_seconds() < SETTLE_IN_S)


def _read_rows(tipster: dict, *, ext_id: str, text: str, image: str = "", rule_text: str = "", **kwargs) -> list[dict]:
    decision = rule_text.strip() or text
    if _is_update(decision):
        row = _payload(tipster, ext_id=ext_id, text=text, rule_text=rule_text, **kwargs)
        return [row] if row else []
    if tips_parse.is_outcome_caption(decision):
        return []  # do not turn attached/quoted lines into picks or trust the outcome as a grade
    if tips_parse.is_parlay_post(text):
        pick = tips_parse.parse_parlay(text, image=image)
        row = _payload(tipster, ext_id=ext_id, text=text, announced_pick=pick, **kwargs) if pick else None
        return [row] if row else []
    picks = tips_parse.announced_bundle(decision)
    if not picks:
        row = _payload(tipster, ext_id=ext_id, text=text, rule_text=rule_text, **kwargs)
        return [row] if row else []
    return [row for i, pick in enumerate(picks) if
            (row := _payload(tipster, ext_id=f"{ext_id}#{i+1}" if i else ext_id, text=pick.get("line_text") or text,
                             announced_pick={k: v for k, v in pick.items() if k != "line_text"}, rule_text=rule_text, **kwargs))]


def _check_coverage(tips: list[dict], diagnostics: dict[str, Any]) -> None:
    """Check which parsed picks are absent in production without exposing raw posts."""
    from urllib.parse import urlencode

    from .tips_settle import _req, _sb

    creds = _sb()
    if not creds:
        return
    base, key = creds
    for source, stats in diagnostics.items():
        provider, owner = source.split(":", 1)
        ids = sorted({r["id"] for r in tips if r["source"] == provider and r["tipster_key"] == owner and r.get("pick")})
        visible = set()
        for i in range(0, len(ids), 40):
            query = urlencode({"select": "id", "id": "in.(" + ",".join(ids[i:i + 40]) + ")", "status": "neq.unparseable"})
            code, body = _req("GET", f"{base}/rest/v1/tips?{query}", key)
            if code != 200:
                stats["coverage_status"] = f"http_{code}"
                break
            visible.update(r["id"] for r in json.loads(body))
        else:
            missing = sorted(set(ids) - visible)
            stats["parsed_picks_missing_from_db"] = len(missing)
            stats["missing_pick_ids"] = missing


def _say_tg_read(tipster_key: str, status: str) -> None:
    """A Telegram read that failed, in the poll log (a source that is not set up is not one)."""
    if status not in ("ok", "missing_configuration"):
        print(f"TG READ FAILED {tipster_key}: {status}", file=sys.stderr)


def read_results(sources: dict[str, Any]) -> list[dict[str, Any]]:
    """Each source's read in one poll, as the status page takes it: "ok" (whether or not anything was new), "off" (not set up), or what failed."""
    out = []
    for key, d in sources.items():
        status = str(d.get("status") or "failed")
        if status == "missing_configuration" and not d.get("feed") and not d.get("relay"):
            status = "off"
        elif key.startswith("twitter:"):
            status = str(d.get("feed") or status) if tips_x.read_failed(d) else "ok"
        out.append({"key": key, "status": status, "posts": int(d.get("posts") or 0)})
    return out


def send_beat(sources: dict[str, Any]) -> None:
    """Tell the status page (status/worker.js) what each source's read did. Off unless STATUS_URL and STATUS_BEAT_TOKEN are set; never fails the poll."""
    base, token = (os.environ.get("STATUS_URL") or "").strip().rstrip("/"), (os.environ.get("STATUS_BEAT_TOKEN") or "").strip()
    if not base or not token or not sources:
        return
    try:
        req = urllib.request.Request(f"{base}/beat", data=json.dumps({"tips": read_results(sources)}).encode(), method="POST",
                                     headers={"User-Agent": UA, "Content-Type": "application/json", "Authorization": f"Bearer {token}"})
        with urllib.request.urlopen(req, timeout=15) as r:  # noqa: S310 — the status page's own URL from env
            r.read()
    except Exception as e:  # noqa: BLE001 — never fails the poll
        print(f"::warning::the status page was not told about this poll ({type(e).__name__})", file=sys.stderr)


def collect(
    tipsters: list[dict[str, Any]],
    state: dict[str, Any],
    *,
    since: datetime | None = None,
    until: datetime | None = None,
    diagnostics: dict[str, Any] | None = None,
    avatars: bool = True,
    telegram_only: bool = False,
    audit_posts: list[tuple[str, str, bool, str]] | None = None,
    evidence: list[dict[str, Any]] | None = None,
    post_log: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """``post_log``, when given, receives the post archive rows and edit or delete events (tips_posts) for `run` to write."""
    tips: list[dict[str, Any]] = []
    book = tips_posts.load_book() if post_log is not None else None
    if post_log is not None:
        post_log.setdefault("rows", [])
        post_log.setdefault("events", [])

    def archive(seen: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Record the page; return the edited posts whose edit came within a minute, to be read again as edited."""
        if book is None or post_log is None:
            return []
        rows, events = tips_posts.observe(book, seen, cursors=state.get("tg"))
        post_log["rows"].extend(rows)
        post_log["events"].extend(events)
        return [e["post"] for e in events if e["kind"] == "edited" and e["rule"] == "use_edit"]

    diagnostics = diagnostics if diagnostics is not None else {}
    # Backfill from ``since`` ignores saved cursors so November history is pulled once.
    tg_state = {} if since else dict(state.get("tg") or {})
    x_state = {} if since else dict(state.get("x") or {})
    # Keep prior cursors so we can write max(old, new) after a backfill.
    tg_keep = dict(state.get("tg") or {})
    x_keep = dict(state.get("x") or {})
    shared = dict(state.get("shared_x") or {})
    # Posts the models held on an earlier poll are asked about again first; a backfill leaves the saved ones alone.
    now = datetime.now(timezone.utc)
    held_saved = list(state.get("held") or [])
    if since:
        waiting, dropped = held_saved, []
    else:
        released, waiting, dropped = _retry_held(tipsters, held_saved, now)
        tips.extend(released)

    public = [t for t in tipsters if (t.get("tg_kind") or "public") == "public" and t.get("tg_channel")]
    private = [t for t in tipsters if t.get("tg_kind") == "private" and t.get("tg_channel")]
    by_session: list[dict[str, Any]] = []  # public channels whose preview page came back empty

    def audit_context(post: dict, captions: dict[str, str], previous: list[str], body: str) -> str:
        if not body.strip():
            return ""
        parent = captions.get(str(post.get("reply_to") or ""), "")
        context = "\n".join(caption[:250] for caption in previous[-4:] if caption)
        if parent and parent not in previous:
            context += "\nReply parent: " + parent[:450]
        return f"Context: {context}\nTARGET: {body}" if context else body

    for t in public:
        chan = str(t["tg_channel"]).lstrip("@")
        after = int(tg_state.get(chan) or 0)
        read: dict[str, str] = {}
        page: list[dict[str, Any]] = []
        posts = tips_tg_public.fetch_public_channel(chan, after_id=after, since=since, include_media_only=audit_posts is not None, diagnostics=read,
                                                    observed=page if book is not None else None)
        if until:
            posts = [post for post in posts if (stamp := tips_tg_public._parse_dt(post.get("posted_at", ""))) and stamp < until]
        if page:
            for seen in page:
                seen["tipster_key"] = t["tipster_key"]
            have = {str(post["id"]) for post in posts}
            for edited in archive(page):  # edited within a minute: the edited words are the pick, under the same id
                if str(edited["id"]) not in have:
                    posts.append({"id": str(edited["id"]), "text": edited.get("text") or "", "posted_at": edited.get("posted_at") or "",
                                  "reply_to": edited.get("reply_to"), "url": ""})
        prior: list[str] = []
        captions = {str(post["id"]): post.get("preview_text") or post.get("text") or "" for post in posts}
        if read.get("status") == "no_posts_on_page" and tips_tg_private.session_ready():
            # The channel's preview page shows nothing (it can be switched off or blocked), but the channel is still public:
            # read it through the signed-in Telegram session below instead, with the same ids and cursor.
            print(f"TG preview empty for {t['tipster_key']}: reading it through the Telegram session")
            by_session.append({**t, "tg_kind": "private"})
            continue
        stats = diagnostics[f"telegram:{t['tipster_key']}"] = {"status": read.get("status", "ok"), "posts": len(posts)}
        _say_tg_read(t["tipster_key"], stats["status"])
        handle = str(t.get("x_handle") or "").lstrip("@")
        face = ""
        if posts and avatars and not t.get("avatar"):  # a public channel has no MTProto photo: take the one its preview page shows
            from . import tips_avatar

            face = tips_avatar.upload_from_url(t["tipster_key"], tips_tg_public.public_avatar_url(chan))
        changes = tips_followups.follow_ups(posts)  # a withdrawal or a corrected line within a minute of a pick
        answers, by_id = {c["by"] for c in changes.values()}, {str(post["id"]): post for post in posts}
        for p in sorted(posts, key=lambda post: int(post["id"])):
            change = changes.get(str(p["id"]))
            if _too_new(p, now, since) or (change and _too_new(by_id[change["by"]], now, since)):
                break  # this and later posts wait for the next run; the cursor stays before them
            mid = int(p["id"])
            if str(mid) in answers:  # it acted on its pick above: not a pick of its own
                tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)
                continue
            caption = p.get("text") or ""
            ext_id = tips_parse.tip_id_telegram(chan, mid)
            parent = tips_parse.tip_id_telegram(chan, p["reply_to"]) if p.get("reply_to") else ""
            status_id = _own_link(caption, handle) if handle else ""
            if audit_posts is not None:
                from . import tips_ocr

                photo = p.get("photo_url")
                photo_text = tips_ocr.ocr_public_photo(photo) if photo else ""
                audit_body = tips_ocr.merge_caption_ocr(captions[str(mid)], photo_text)
                if photo and not photo_text:
                    stats["photos_needing_review"] = stats.get("photos_needing_review", []) + [mid]
                audit_body = audit_context(p, captions, prior, audit_body)
                prior.append(captions[str(mid)])
                del prior[:-4]
            if status_id:
                preview = p.get("preview_text") if tips_x.own_status_id(p.get("preview_url", ""), handle) == status_id else ""
                caption = preview or tips_x.fetch_status_text(handle, status_id)
                stats["linked_x_posts"] = stats.get("linked_x_posts", 0) + 1
                if not caption:
                    stats["unreadable_x_posts"] = stats.get("unreadable_x_posts", 0) + 1
                    # The short timeline can temporarily lose an embed. Leave it for a dated replay.
                    tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)
                    if audit_posts is not None:
                        audit_posts.append((t["tipster_key"], audit_body, False, ext_id))
                    continue
                shared[ext_id] = tips_parse.tip_id_twitter(status_id)
                if not _is_update(caption):  # an exit / green-up keeps its Telegram id: ingest closes the earlier pick by it (the X timeline can be empty)
                    ext_id = shared[ext_id]
            image = ""
            if p.get("photo_url") and tips_parse.is_parlay_post(caption):
                from . import tips_ocr

                image = tips_ocr.ocr_public_photo(p["photo_url"], psm=3, preserve_lines=True)
                if not tips_parse.parse_parlay(caption, image=image):
                    image = tips_tg_private.public_photo_ocr(chan, mid)
            elif p.get("photo_url") and (parsed := tips_parse.parse_tip_text(caption)) and parsed.get("market") == "runline":
                from . import tips_ocr

                caption = tips_ocr.market_context(caption, tips_ocr.ocr_public_photo(p["photo_url"]), parsed["line"])
            reply_text = captions.get(str(p.get("reply_to") or ""), "") if p.get("reply_to") else ""
            thread = (("Reply parent: " + reply_text.strip()[:1200]) if reply_text.strip() else "") + (
                ("\nQuoted post: " + str(p.get("quote_text") or "").strip()[:1200]) if p.get("quote_text") else "")
            rows = _announced_rows(
                t,
                source="telegram",
                ext_id=ext_id,
                text=caption,
                image=image,
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                avatar=face,
                photo_url=str(p.get("photo_url") or ""),
                parent_id=shared.get(parent, parent),
                thread=thread,
                caption=caption,
            )
            if change:
                rows = tips_followups.apply(rows, change)
            if not rows and tips_parse.is_parlay_post(caption):
                stats["unreadable_parlays"] = stats.get("unreadable_parlays", 0) + 1
            if audit_posts is not None:
                audit_posts.append((t["tipster_key"], audit_body, any(r.get("pick") for r in rows), tips_parse.tip_id_telegram(chan, mid)))
            if not status_id or _is_update(caption) or all(r.get("pick") for r in rows):
                tips.extend(rows)
            tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)

    private += by_session
    if private:
        private_status: dict[str, str] = {}
        try:
            priv_page: list[dict[str, Any]] = []
            priv_posts = tips_tg_private.fetch_private_channels(private, tg_state, since=since, until=until, diagnostics=private_status, avatars=avatars,
                                                                audit=audit_posts is not None or evidence is not None, media=True,
                                                                observed=priv_page if book is not None else None)
            have = {(str(p.get("channel")), int(p["id"])) for p in priv_posts}
            for edited in archive(priv_page):  # edited within a minute: the edited words are the pick, under the same id
                if (str(edited["channel"]), int(edited["id"])) not in have:
                    owner = next((t for t in private if t["tipster_key"] == edited.get("tipster_key")), {})
                    priv_posts.append({"tipster_key": edited.get("tipster_key"), "tipster_name": owner.get("name") or edited.get("tipster_key"),
                                       "channel": edited["channel"], "id": int(edited["id"]), "reply_to": edited.get("reply_to"),
                                       "text": edited.get("text") or "", "has_photo": bool(edited.get("has_photo")),
                                       "posted_at": edited.get("posted_at") or "", "url": ""})
        except Exception as exc:
            priv_posts = []
            private_status["session"] = type(exc).__name__
        for t in private:
            key = t["tipster_key"]
            diagnostics[f"telegram:{key}"] = {
                "status": private_status.get(key) or private_status.get("session") or "unavailable",
                "posts": sum(p.get("tipster_key") == key for p in priv_posts),
            }
            _say_tg_read(key, diagnostics[f"telegram:{key}"]["status"])
        private_context: dict[str, list[str]] = {}
        private_captions: dict[str, dict[str, str]] = {}
        private_texts: dict[tuple[str, str], str] = {(str(p.get("channel")), str(p.get("id"))): str(p.get("text") or "") for p in priv_posts}
        if audit_posts is not None:
            priv_posts.sort(key=lambda post: (str(post["channel"]), int(post["id"])))
            for post in priv_posts:
                private_captions.setdefault(str(post["channel"]), {})[str(post["id"])] = post.get("audit_text") or ""
        announced: dict[int, list[dict]] = {}
        priv_posts.sort(key=lambda post: (str(post["channel"]), int(post["id"])))  # parents before replies
        waiting_chans: set[str] = set()
        channels = {str(p.get("channel") or "") for p in priv_posts}
        changes = {c: tips_followups.follow_ups([p for p in priv_posts if str(p.get("channel") or "") == c]) for c in channels}
        answers = {(c, change["by"]) for c, found in changes.items() for change in found.values()}
        by_id = {(str(p.get("channel") or ""), str(p.get("id"))): p for p in priv_posts}
        for p in priv_posts:
            chan = str(p.get("channel") or "")
            change = changes[chan].get(str(p.get("id")))
            if chan in waiting_chans or _too_new(p, now, since) or (change and _too_new(by_id[(chan, change["by"])], now, since)):
                waiting_chans.add(chan)  # this and later posts of the channel wait for the next run
                continue
            if (chan, str(p.get("id"))) in answers:
                tg_state[chan] = max(int(tg_state.get(chan) or 0), int(p["id"]))
                continue
            mid = int(p["id"])
            owner = next((t for t in private if str(t.get("tg_channel") or "").lstrip("@") == chan
                          or str(t.get("tg_channel") or "") in (chan, f"-{chan.lstrip('-')}")), private[0])
            # Prefer matching by tipster_key from the private fetch when present.
            by_key = next((t for t in private if t.get("tipster_key") == p.get("tipster_key")), None)
            if by_key:
                owner = by_key
            reply_text = private_texts.get((chan, str(p.get("reply_to") or "")), "") if p.get("reply_to") else ""
            thread = (("Reply parent: " + reply_text.strip()[:1200]) if reply_text.strip() else "") + (
                ("\nQuoted post: " + str(p.get("quote_text") or "").strip()[:1200]) if p.get("quote_text") else "")
            img = p.get("image") or b""
            photo_data = None
            if img:
                mime = "image/png" if img[:8] == b"\x89PNG\r\n\x1a\n" else "image/webp" if img[:4] == b"RIFF" and img[8:12] == b"WEBP" else "image/jpeg"
                photo_data = {"inline_data": {"mime_type": mime, "data": base64.b64encode(img).decode()}}
            rows = _announced_rows(
                owner,
                source="telegram",
                ext_id=tips_parse.tip_id_telegram(chan, mid),
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                avatar=str(p.get("avatar") or ""),
                parent_id=tips_parse.tip_id_telegram(chan, p["reply_to"]) if p.get("reply_to") else "",
                thread=thread,
                photo_data=photo_data,
                caption=p.get("caption") or "",
            )
            if p.get("reply_to") and rows:
                rows = drop_receipts(rows, announced.get(int(p["reply_to"]), []))
            if change:
                rows = tips_followups.apply(rows, change)
            announced[mid] = rows
            if evidence is not None:
                parsed = tips_parse.parse_tip_text(p.get("audit_text") or "") or {}
                evidence.append({
                    "id": tips_parse.tip_id_telegram(chan, mid), "tipster_key": owner["tipster_key"],
                    "posted_at": p.get("posted_at"), "reply_to": p.get("reply_to"),
                    "caption": p.get("caption"), "ocr": p.get("ocr"), "text": p.get("text"),
                    "quote_text": p.get("quote_text"), "fwd": p.get("fwd"), "urls": p.get("urls"),
                    "has_photo": p.get("has_photo"), "image": p.get("image") or b"", "media_kind": p.get("media_kind"), "fwd_origin": p.get("fwd_origin"),
                    "parsed": {k: parsed.get(k) for k in ("intent", "kind", "market", "side", "line", "odds", "units", "action")},
                    "position_update": tips_parse.is_position_update(p.get("audit_text") or ""),
                    "rows": [r["id"] for r in rows if r.get("pick")],
                })
            if audit_posts is not None:
                body = p.get("audit_text") or ""
                previous = private_context.setdefault(chan, [])
                context = audit_context(p, private_captions[chan], previous, body)
                audit_posts.append((owner["tipster_key"], context, any(r.get("pick") for r in rows), tips_parse.tip_id_telegram(chan, mid)))
                previous.append(body)
                del previous[:-4]
            audit = diagnostics[f"telegram:{owner['tipster_key']}"]
            if audit_posts is not None and p.get("has_photo") and not p.get("audit_photo_readable"):
                audit.setdefault("photos_needing_review", []).append(mid)
            if p.get("has_photo"):
                category = "readable_photo_posts" if p.get("text") else "unreadable_photo_posts"
                audit[category] = audit.get(category, 0) + 1
            if not rows and re.search(r"\b(?:over|under|fours?|sixes?|wickets?|innings|session)\b", p.get("text") or "", re.I):
                audit["not_published_with_market_terms"] = audit.get("not_published_with_market_terms", 0) + 1
            tips.extend(rows)
            tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)

    shared_ids = {r["id"] for r in tips if r.get("pick")}
    for t in ([] if telegram_only else tipsters):
        handle = str(t.get("x_handle") or t.get("twitter") or "").lstrip("@")
        if not handle:
            continue
        after = int(x_state.get(handle) or 0)
        timeline: dict[str, str] = {}
        posts = tips_x.fetch_handle_timeline(handle, after_id=after, since=since, diagnostics=timeline)
        if tips_x.read_failed(timeline):  # a missed X read must show up in the poll log, not vanish
            print(f"X READ FAILED {t.get('tipster_key')}: feed={timeline.get('feed') or '-'} fallback={timeline.get('status') or '-'}", file=sys.stderr)
        if not since and not after:  # the free feed also lists old and pinned posts: a first read takes only the last two months
            floor = datetime.now(timezone.utc).timestamp() - 60 * 86400
            posts = [p for p in posts if (stamp := tips_tg_public._parse_dt(str(p.get("posted_at") or ""))) is None or stamp.timestamp() >= floor]
        diagnostics[f"twitter:{t['tipster_key']}"] = {**timeline, "posts": len(posts)}
        changes = tips_followups.follow_ups(posts)
        answers, by_id = {c["by"] for c in changes.values()}, {str(p.get("id")): p for p in posts}
        young = [int(p["id"]) for p in posts if str(p.get("id") or "").isdigit() and (
            _too_new(p, now, since) or (str(p["id"]) in changes and _too_new(by_id[changes[str(p["id"])]["by"]], now, since)))]
        for p in posts:
            sid = str(p["id"])
            if young and sid.isdigit() and int(sid) >= min(young):
                continue  # read on the next run, once it has stood a minute
            if sid in answers:
                x_state[handle] = max(int(x_state.get(handle) or 0), int(sid))
                continue
            ext_id = tips_parse.tip_id_twitter(sid)
            if ext_id in shared_ids:
                x_state[handle] = max(int(x_state.get(handle) or 0), int(sid))
                continue
            caption = p.get("text") or ""
            photo_url = p.get("photo_url") or ""
            image = ""
            if photo_url and (not caption or tips_parse.is_parlay_post(caption)):
                from . import tips_ocr

                image = tips_ocr.ocr_public_photo(photo_url, psm=3, preserve_lines=True)
                if tips_ocr.quoted_post(image, caption, (handle,)):
                    image = ""  # a screenshot of someone else's post: their bet is not this tipster's
            rows = _announced_rows(
                t,
                source="twitter",
                ext_id=ext_id,
                text=caption or image,
                photo_url=photo_url,
                image=image,
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                parent_id=tips_parse.tip_id_twitter(p["reply_to"]) if p.get("reply_to") else "",
                thread=("Quoted post: " + p["quoted_text"].strip()[:1200]) if p.get("quoted_text") else "",
                caption=caption,
            )
            if change := changes.get(sid):
                rows = tips_followups.apply(rows, change)
            tips.extend(rows)
            try:
                x_state[handle] = max(int(x_state.get(handle) or 0), int(sid))
            except ValueError:
                x_state[handle] = sid
        if young and str(x_state.get(handle) or "").isdigit():
            x_state[handle] = min(int(x_state[handle]), min(young) - 1)

    # Sheet tipsters (EdgeGod): structured rows, no AI hold path.
    sheet_keep = {k: list(v) for k, v in (state.get("sheet") or {}).items()}
    if not telegram_only:
        for t in tipsters:
            sheet_key = str(t.get("sheet") or "").strip()
            if sheet_key not in _SHEET_READERS:
                continue
            seen = set() if since else set(sheet_keep.get(sheet_key) or [])
            reader = _SHEET_READERS[sheet_key]
            floor = since.date() if since else (None if seen else reader.DEFAULT_FLOOR)
            diag: dict[str, Any] = {}
            face = ""
            if avatars:
                from . import tips_avatar

                local = reader.local_avatar_bytes(str(t.get("avatar_local") or f"config/tipster_avatars/{sheet_key}.jpg"))
                if local:
                    face = tips_avatar.upload_tipster_avatar(t["tipster_key"], local[0], local[1])
                face = face or str(t.get("avatar") or "")
            rows, new_seen = reader.fetch_tips(since=floor, seen=seen, diagnostics=diag)
            if face:
                for row in rows:
                    row["avatar"] = face
            tips.extend(rows)
            diagnostics[f"sheet:{t['tipster_key']}"] = diag
            # Keep the cursor bounded: ids from the floor window only (sha digests, not unbounded history).
            sheet_keep[sheet_key] = sorted(new_seen)[-5000:]

    # Merge cursors: never move backwards after a since-backfill.
    for k, v in tg_state.items():
        tg_keep[k] = max(int(tg_keep.get(k) or 0), int(v or 0))
    for k, v in x_state.items():
        try:
            x_keep[k] = max(int(x_keep.get(k) or 0), int(v or 0))
        except (TypeError, ValueError):
            x_keep[k] = v
    for source, stats in diagnostics.items():
        provider, key = source.split(":", 1)
        stats["picks"] = sum(row["source"] == provider and row["tipster_key"] == key and bool(row.get("pick"))
                             for row in tips)
    waiting = [h for h in waiting if h["id"] not in _HOLDS]
    for hold in list(_HOLDS.values()):  # held in this poll: kept for the next ones (the cursors move on either way)
        waiting.append({**hold, "tries": 1, "first_held_at": now.isoformat(), "last_try_at": now.isoformat()})
        _say_hold("HELD", {**hold, "tries": 1})
    _HOLDS.clear()
    gave_up = ([*(state.get("held_dropped") or []), *dropped])[-HOLD_LOG:]
    return tips, {"tg": tg_keep, "x": x_keep, **({"sheet": sheet_keep} if sheet_keep else {}),
                  **({"shared_x": shared} if shared else {}), **({"held": waiting} if waiting else {}),
                  **({"held_dropped": gave_up} if gave_up else {})}


def run(
    *,
    config: Path = DEFAULT_CONFIG,
    state_path: Path = DEFAULT_STATE,
    dry_run: bool = False,
    telegram_only: bool = False,
    since: datetime | None = None,
    until: datetime | None = None,
    ai_audit: bool = False,
    tipster: str = "",
    evidence_dir: Path | None = None,
    explain: bool = False,
) -> dict[str, Any]:
    global EXPLAIN
    tipsters = load_tipsters(config)
    if tipster:
        tipsters = [t for t in tipsters if t["tipster_key"] == tipster]
        if not tipsters:
            raise ValueError("unknown tipster key")
    state = load_state(state_path)
    sources: dict[str, Any] = {}
    posts: list[tuple[str, str, bool, str]] | None = [] if ai_audit else None
    evidence: list[dict[str, Any]] | None = None
    if evidence_dir:
        evidence, dry_run, telegram_only = [], True, True
    if explain:
        dry_run, EXPLAIN = True, []  # read-only: nothing is sent and no cursor moves
    if ai_audit:
        from . import tips_audit

        dry_run = telegram_only = True
        try:
            endpoint, token = tips_audit.audit_config()
            smoke, _ = tips_audit._classify(["North Stars total fours 10.5 Yes", "Good morning"], endpoint, token)
        except tips_audit.AuditError as exc:
            return {"ok": False, "audit_error": str(exc)}
        if smoke != ["fancy", "commentary"]:
            return {"ok": False, "audit_error": "synthetic_classification_failed", "synthetic_labels": smoke}
        print(json.dumps({"workers_ai_authenticated": True, "synthetic_labels": smoke}), flush=True)
    post_log: dict[str, Any] | None = None if (dry_run or since or until or evidence is not None) else {}
    tips, new_state = collect(tipsters, state, since=since, until=until, diagnostics=sources, avatars=not dry_run,
                              telegram_only=telegram_only, audit_posts=posts, evidence=evidence, post_log=post_log)
    if not (dry_run or telegram_only or since or until):  # the full poll, every five minutes, reads every source
        send_beat(sources)
    result: dict[str, Any] = {"tipsters": len(tipsters), "collected": len(tips), "sources": sources}
    if new_state.get("held"):
        result["held_posts"] = [{"id": h["id"], "tries": h.get("tries", 1), "why": h.get("why")} for h in new_state["held"]]
    if tips_read.enabled():
        result["ai_read"] = tips_read.usage()
        if line := tips_read.status_line():
            print(line, file=sys.stderr)  # the loop log shows it, so "did the models work?" is answerable from the log
    if posts is not None:
        result["ai_audit"] = tips_audit.audit_posts(posts, endpoint, token)
    if evidence is not None:
        from . import tips_evidence

        result["evidence"] = tips_evidence.write_bundle(evidence, evidence_dir)
    if EXPLAIN is not None:
        result["explain"] = EXPLAIN
        for e in EXPLAIN:
            print(f"EXPLAIN {e['tipster']} {e['at'][11:16]} {e['id']} | {e['text'][:90]!r} | rules: {'; '.join(e['rules'])} | sent: {'; '.join(e['sent']) or '-'}"
                  + (f" | HELD: {e['held']}" if e["held"] else ""), file=sys.stderr)
    if since:
        result["since"] = since.isoformat()
    if until:
        result["until"] = until.isoformat()
    if dry_run:
        if tipster or ai_audit:
            _check_coverage(tips, sources)
        result["dry_run"] = True
        return result
    if tips:
        try:
            result["ingest"] = post_tips(tips)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as e:
            result["ingest_error"] = str(e)[:200]
            return result
    if post_log:
        result["posts"] = _record_posts(post_log)
    save_state(state_path, new_state)
    result["ok"] = True
    return result


def _record_posts(post_log: dict[str, Any]) -> dict[str, Any]:
    """Write the post archive and apply the delete rule: void a post's tips when it was gone within a minute."""
    events = post_log.get("events") or []
    out: dict[str, Any] = tips_posts.write(post_log.get("rows") or [])
    void = [e["id"] for e in events if e["kind"] == "deleted" and e["rule"] == "void"]
    out["voided"] = tips_posts.void_deleted(void)
    for e in events:
        if e["rule"] == "review":
            what = "deleted" if e["kind"] == "deleted" else "edited after a minute before it was first read"
            print(f"::warning::tip post {e['id']} was {what}: check by hand whether its tip stands")
    out["edited"] = sum(e["kind"] == "edited" for e in events)
    out["deleted"] = sum(e["kind"] == "deleted" for e in events)
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Poll tipster channels and ingest tips")
    ap.add_argument("--config", type=Path, default=DEFAULT_CONFIG)
    ap.add_argument("--state", type=Path, default=DEFAULT_STATE)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--telegram-only", action="store_true")
    ap.add_argument("--ai-audit", action="store_true")
    ap.add_argument("--tipster", default="", help="Only poll this configured tipster key")
    ap.add_argument(
        "--since",
        default="",
        help="Backfill from this UTC date (YYYY-MM-DD). Ignores prior cursors for the pull.",
    )
    ap.add_argument("--until", default="", help="Exclusive end date or ISO timestamp for an AI audit batch.")
    ap.add_argument("--evidence-dir", type=Path, default=None,
                    help="Write an encrypted evidence bundle (private posts, OCR, screenshots) here; read-only, no ingest.")
    ap.add_argument("--explain", action="store_true",
                    help="Read-only: print what the poller made of every post in the window (rules, what would be sent, held posts). Needs --since.")
    args = ap.parse_args(argv)
    since = parse_since(args.since or None)
    if args.explain and since is None:
        ap.error("--explain requires --since")
    if args.ai_audit and since is None:
        ap.error("--ai-audit requires --since")
    until = parse_since(args.until or None)
    if args.evidence_dir and since is None:
        ap.error("--evidence-dir requires --since")
    if until and (not (args.ai_audit or args.evidence_dir) or since is None or until <= since):
        ap.error("--until requires --ai-audit or --evidence-dir and must be later than --since")
    out = run(config=args.config, state_path=args.state, dry_run=args.dry_run, telegram_only=args.telegram_only,
              since=since, until=until, ai_audit=args.ai_audit, tipster=args.tipster, evidence_dir=args.evidence_dir, explain=args.explain)
    if args.ai_audit and "ai_audit" in out:
        audit = out["ai_audit"]
        audit["review_rows"] = len(audit.pop("posts", []))
        for stats in out["sources"].values():
            stats.pop("missing_pick_ids", None)
            photos = stats.pop("photos_needing_review", None)
            if photos is not None:
                stats["photos_needing_review_count"] = len(photos)
    print(json.dumps(out, indent=2))
    if out.get("audit_error"):
        return 1
    return 0 if out.get("ok") or out.get("dry_run") or out.get("collected") == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
