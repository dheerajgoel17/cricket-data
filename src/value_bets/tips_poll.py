"""Poll tipster Telegram (public HTML + private MTProto) and X syndication → POST /api/tips-ingest."""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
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
    body = json.dumps({"tips": tips}).encode("utf-8")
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
    with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
        return json.loads(r.read().decode("utf-8"))


def _payload(tipster: dict[str, Any], *, source: str, ext_id: str, text: str, posted_at: str, url: str = "") -> dict[str, Any]:
    pick = tips_parse.parse_tip_text(text)
    row: dict[str, Any] = {
        "id": ext_id,
        "source": source,
        "tipster_key": tipster.get("tipster_key") or tipster.get("key") or "unknown",
        "tipster_name": tipster.get("name") or tipster.get("tipster_name") or tipster.get("tipster_key") or "",
        "posted_at": posted_at or "1970-01-01T00:00:00Z",
        "text": text,
        "url": url,
    }
    if pick:
        row["pick"] = pick
    return row


def collect(tipsters: list[dict[str, Any]], state: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    tips: list[dict[str, Any]] = []
    tg_state = dict(state.get("tg") or {})
    x_state = dict(state.get("x") or {})

    public = [t for t in tipsters if (t.get("tg_kind") or "public") == "public" and t.get("tg_channel")]
    private = [t for t in tipsters if t.get("tg_kind") == "private" and t.get("tg_channel")]

    for t in public:
        chan = str(t["tg_channel"]).lstrip("@")
        after = int(tg_state.get(chan) or 0)
        posts = tips_tg_public.fetch_public_channel(chan, after_id=after)
        for p in posts:
            mid = int(p["id"])
            tips.append(_payload(
                t,
                source="telegram",
                ext_id=tips_parse.tip_id_telegram(chan, mid),
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
            ))
            tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)

    if private:
        priv_posts = tips_tg_private.fetch_private_channels(private, tg_state)
        for p in priv_posts:
            chan = str(p.get("channel") or "")
            mid = int(p["id"])
            owner = next((t for t in private if str(t.get("tg_channel") or "").lstrip("@") == chan), private[0])
            tips.append(_payload(
                owner,
                source="telegram",
                ext_id=tips_parse.tip_id_telegram(chan, mid),
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
            ))
            tg_state[chan] = max(int(tg_state.get(chan) or 0), mid)

    for t in tipsters:
        handle = str(t.get("x_handle") or t.get("twitter") or "").lstrip("@")
        if not handle:
            continue
        after = int(x_state.get(handle) or 0)
        posts = tips_x.fetch_handle_timeline(handle, after_id=after)
        for p in posts:
            sid = str(p["id"])
            tips.append(_payload(
                t,
                source="twitter",
                ext_id=tips_parse.tip_id_twitter(sid),
                text=p.get("text") or "",
                posted_at=p.get("posted_at") or "",
                url=p.get("url") or "",
            ))
            try:
                x_state[handle] = max(int(x_state.get(handle) or 0), int(sid))
            except ValueError:
                x_state[handle] = sid

    return tips, {"tg": tg_state, "x": x_state}


def run(*, config: Path = DEFAULT_CONFIG, state_path: Path = DEFAULT_STATE, dry_run: bool = False) -> dict[str, Any]:
    tipsters = load_tipsters(config)
    state = load_state(state_path)
    tips, new_state = collect(tipsters, state)
    result: dict[str, Any] = {"tipsters": len(tipsters), "collected": len(tips)}
    if dry_run:
        result["dry_run"] = True
        result["sample"] = tips[:5]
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
    args = ap.parse_args(argv)
    out = run(config=args.config, state_path=args.state, dry_run=args.dry_run)
    print(json.dumps(out, indent=2))
    return 0 if out.get("ok") or out.get("dry_run") or out.get("collected") == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
