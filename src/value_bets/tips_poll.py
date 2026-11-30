"""Poll tipster Telegram (public HTML + private MTProto) and X syndication → POST /api/tips-ingest."""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import tips_parse, tips_tg_private, tips_tg_public, tips_x

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG = ROOT / "config" / "tipsters.json"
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
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"tg": {}, "x": {}}


def save_state(path: Path, state: dict[str, Any]) -> None:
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
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", errors="replace")[:240]
            raise RuntimeError(f"ingest HTTP {e.code}: {detail}") from e
    last["upserted_total"] = upserted
    last["chunks"] = len(batches)
    return last


def _confirm_opponent_quotes(picks: list[dict], updates: list[dict]) -> None:
    from cricket_data.registry import pending_provisional
    from cricket_data.store import Store

    from .tips_settle import _match_days, _req, _sb, is_cashout_opponent

    entries = {r["id"]: {**r, **r["pick"]} for r in picks}
    candidates = []
    creds = _sb()
    for update in updates:
        parent_id = update.get("parent_id")
        selection = re.search(r"(?:\bat\b|@)\s*\d+\.\d+\s+([A-Za-z0-9][A-Za-z0-9 .'-]*)", update["text"].split("\n")[0], re.I)
        if not (parent_id and selection and tips_parse.cashout_odds(update["text"]) is not None):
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
            candidates.append((update, parent, selection[1].strip()))
    if not candidates:
        return
    store = Store(ROOT / "data")
    days = set().union(*(_match_days(p) | _match_days(p, ahead=True) for _, p, _ in candidates))
    matches = [m for m in pending_provisional(store) if m["date"] in days]
    for month in sorted({d[:7] for d in days}):
        matches.extend(m for m in store.read("matches", month) if m["date"] in days)
    schedule = store.root / "fixtures" / "upcoming.csv"
    if schedule.is_file():
        with schedule.open(encoding="utf-8", newline="") as f:
            matches.extend({**m, "date": m["start_utc"][:10], "match_type": m["format"]} for m in csv.DictReader(f)
                           if m["start_utc"][:10] in days)
    for update, parent, quote in candidates:
        if is_cashout_opponent(parent, quote, matches):
            update["opponent_quote"] = quote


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
) -> dict[str, Any] | None:
    """Build the announced pick or position update from a post."""
    if tips_parse.is_conditional_entry(text) or tips_parse.is_personal_slip(text) or (announced_pick is None and tips_parse.is_slip(text)):
        return None  # a resulted slip is a record; a bet slip is read bet by bet (`announced_bundle`), never as one junk pick
    pick = announced_pick or tips_parse.parse_tip_text(text)
    if not (pick and pick.get("intent") == "tip") and not tips_parse.is_position_update(text):
        from . import tips_ai

        recovered = tips_ai.recover_pick(text) if not (pick and pick.get("intent") == "result_update") else None
        if recovered:
            pick = recovered
    intent = (pick or {}).get("intent") or "commentary"
    if tips_parse.is_position_update(text):
        return {"id": ext_id, "source": source, "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
                "tipster_name": tipster.get("name"), "posted_at": posted_at, "text": text, "url": url, "parent_id": parent_id}
    # Only structured tips are ingested. Result-only / personal win posts are skipped.
    if intent != "tip":
        return None
    if not pick or pick.get("kind") not in ("prop", "fancy") or pick.get("line") is None:
        return None
    from . import tips_avatar

    row: dict[str, Any] = {
        "id": ext_id,
        "source": source,
        "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
        "tipster_name": tipster.get("name") or tipster.get("tipster_name") or tipster.get("tipster_key") or "",
        "posted_at": posted_at or "1970-01-01T00:00:00Z",
        "text": text,
        "pick": pick,
        "action": pick.get("action") or "back",
        "units": pick.get("units") if pick.get("units") is not None else 1,
    }
    if url:
        row["url"] = url
    face = avatar or tipster.get("avatar") or ""
    if not face and source == "twitter":
        face = tips_avatar.x_avatar_url(str(tipster.get("x_handle") or tipster.get("twitter") or ""))
    if face:
        row["avatar"] = face
    return row


def _announced_rows(tipster: dict, *, ext_id: str, text: str, **kwargs) -> list[dict]:
    picks = tips_parse.announced_bundle(text)
    if not picks:
        row = _payload(tipster, ext_id=ext_id, text=text, **kwargs)
        return [row] if row else []
    return [row for i, pick in enumerate(picks) if
            (row := _payload(tipster, ext_id=f"{ext_id}#{i+1}" if i else ext_id, text=text, announced_pick=pick, **kwargs))]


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
            stats["parsed_picks_missing_from_db"] = len(set(ids) - visible)


def collect(
    tipsters: list[dict[str, Any]],
    state: dict[str, Any],
    *,
    since: datetime | None = None,
    diagnostics: dict[str, Any] | None = None,
    avatars: bool = True,
    telegram_only: bool = False,
    audit_posts: list[tuple[str, str, bool]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    tips: list[dict[str, Any]] = []
    diagnostics = diagnostics if diagnostics is not None else {}
    # Backfill from ``since`` ignores saved cursors so November history is pulled once.
    tg_state = {} if since else dict(state.get("tg") or {})
    x_state = {} if since else dict(state.get("x") or {})
    # Keep prior cursors so we can write max(old, new) after a backfill.
    tg_keep = dict(state.get("tg") or {})
    x_keep = dict(state.get("x") or {})
    shared = dict(state.get("shared_x") or {})

    public = [t for t in tipsters if (t.get("tg_kind") or "public") == "public" and t.get("tg_channel")]
    private = [t for t in tipsters if t.get("tg_kind") == "private" and t.get("tg_channel")]

    for t in public:
        chan = str(t["tg_channel"]).lstrip("@")
        after = int(tg_state.get(chan) or 0)
        posts = tips_tg_public.fetch_public_channel(chan, after_id=after, since=since)
        stats = diagnostics[f"telegram:{t['tipster_key']}"] = {"status": "ok", "posts": len(posts)}
        handle = str(t.get("x_handle") or "").lstrip("@")
        face = ""
        if posts and avatars and not t.get("avatar"):  # a public channel has no MTProto photo: take the one its preview page shows
            from . import tips_avatar

            face = tips_avatar.upload_from_url(t["tipster_key"], tips_tg_public.public_avatar_url(chan))
        for p in posts:
            mid = int(p["id"])
            caption = p.get("text") or ""
            ext_id = tips_parse.tip_id_telegram(chan, mid)
            parent = tips_parse.tip_id_telegram(chan, p["reply_to"]) if p.get("reply_to") else ""
            status_id = tips_x.own_status_id(caption.strip(), handle) if handle and re.fullmatch(r"https://\S+", caption.strip()) else ""
            if status_id:
                preview = p.get("preview_text") if tips_x.own_status_id(p.get("preview_url", ""), handle) == status_id else ""
                caption = preview or tips_x.fetch_status_text(handle, status_id)
                stats["linked_x_posts"] = stats.get("linked_x_posts", 0) + 1
                if not caption:
                    stats["unreadable_x_posts"] = stats.get("unreadable_x_posts", 0) + 1
                    # The short timeline can temporarily lose an embed. Leave it for a dated replay.
                    tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)
                    continue
                shared[ext_id] = tips_parse.tip_id_twitter(status_id)
                ext_id = shared[ext_id]
            if p.get("photo_url") and (parsed := tips_parse.parse_tip_text(caption)) and parsed.get("market") == "runline":
                from . import tips_ocr

                caption = tips_ocr.market_context(caption, tips_ocr.ocr_public_photo(p["photo_url"]), parsed["line"])
            rows = _announced_rows(
                t,
                source="telegram",
                ext_id=ext_id,
                text=caption,
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                avatar=face,
                parent_id=shared.get(parent, parent),
            )
            if audit_posts is not None:
                audit_posts.append((t["tipster_key"], p.get("text") or "", any(r.get("pick") for r in rows)))
            if not status_id or all(r.get("pick") for r in rows):
                tips.extend(rows)
            tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)

    if private:
        private_status: dict[str, str] = {}
        try:
            priv_posts = tips_tg_private.fetch_private_channels(private, tg_state, since=since, diagnostics=private_status, avatars=avatars, audit=audit_posts is not None)
        except Exception as exc:
            priv_posts = []
            private_status["session"] = type(exc).__name__
        for t in private:
            key = t["tipster_key"]
            diagnostics[f"telegram:{key}"] = {
                "status": private_status.get(key) or private_status.get("session") or "unavailable",
                "posts": sum(p.get("tipster_key") == key for p in priv_posts),
            }
        for p in priv_posts:
            chan = str(p.get("channel") or "")
            mid = int(p["id"])
            owner = next((t for t in private if str(t.get("tg_channel") or "").lstrip("@") == chan
                          or str(t.get("tg_channel") or "") in (chan, f"-{chan.lstrip('-')}")), private[0])
            # Prefer matching by tipster_key from the private fetch when present.
            by_key = next((t for t in private if t.get("tipster_key") == p.get("tipster_key")), None)
            if by_key:
                owner = by_key
            rows = _announced_rows(
                owner,
                source="telegram",
                ext_id=tips_parse.tip_id_telegram(chan, mid),
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                avatar=str(p.get("avatar") or ""),
                parent_id=tips_parse.tip_id_telegram(chan, p["reply_to"]) if p.get("reply_to") else "",
            )
            if audit_posts is not None:
                audit_posts.append((owner["tipster_key"], p.get("audit_text") or "", any(r.get("pick") for r in rows)))
            audit = diagnostics[f"telegram:{owner['tipster_key']}"]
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
        diagnostics[f"twitter:{t['tipster_key']}"] = {**timeline, "posts": len(posts)}
        for p in posts:
            sid = str(p["id"])
            ext_id = tips_parse.tip_id_twitter(sid)
            rows = _announced_rows(
                t,
                source="twitter",
                ext_id=ext_id,
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
                parent_id=tips_parse.tip_id_twitter(p["reply_to"]) if p.get("reply_to") else "",
            )
            if ext_id not in shared_ids:
                tips.extend(rows)
            try:
                x_state[handle] = max(int(x_state.get(handle) or 0), int(sid))
            except ValueError:
                x_state[handle] = sid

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
    return tips, {"tg": tg_keep, "x": x_keep, **({"shared_x": shared} if shared else {})}


def run(
    *,
    config: Path = DEFAULT_CONFIG,
    state_path: Path = DEFAULT_STATE,
    dry_run: bool = False,
    telegram_only: bool = False,
    since: datetime | None = None,
    ai_audit: bool = False,
    tipster: str = "",
) -> dict[str, Any]:
    tipsters = load_tipsters(config)
    if tipster:
        tipsters = [t for t in tipsters if t["tipster_key"] == tipster]
        if not tipsters:
            raise ValueError("unknown tipster key")
    state = load_state(state_path)
    sources: dict[str, Any] = {}
    posts: list[tuple[str, str, bool]] | None = [] if ai_audit else None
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
    tips, new_state = collect(tipsters, state, since=since, diagnostics=sources, avatars=not dry_run,
                              telegram_only=telegram_only, audit_posts=posts)
    result: dict[str, Any] = {"tipsters": len(tipsters), "collected": len(tips), "sources": sources}
    from . import tips_ai

    if tips_ai.enabled():
        result["ai_recovery"] = tips_ai.usage()
    if posts is not None:
        result["ai_audit"] = tips_audit.audit_posts(posts, endpoint, token)
    if since:
        result["since"] = since.isoformat()
    if dry_run:
        if tipster:
            _check_coverage(tips, sources)
        result["dry_run"] = True
        return result
    if tips:
        try:
            result["ingest"] = post_tips(tips)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as e:
            result["ingest_error"] = str(e)[:200]
            return result
    save_state(state_path, new_state)
    result["ok"] = True
    return result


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
    args = ap.parse_args(argv)
    since = parse_since(args.since or None)
    if args.ai_audit and since is None:
        ap.error("--ai-audit requires --since")
    out = run(config=args.config, state_path=args.state, dry_run=args.dry_run, telegram_only=args.telegram_only,
              since=since, ai_audit=args.ai_audit, tipster=args.tipster)
    print(json.dumps(out, indent=2))
    if out.get("audit_error"):
        return 1
    return 0 if out.get("ok") or out.get("dry_run") or out.get("collected") == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
