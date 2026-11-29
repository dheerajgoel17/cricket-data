"""Settle open tipster tips from value_bets/archive player results (back/lay units PnL)."""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from . import ledger
from .util import now_utc


def tip_pnl_u(status: str, odds, *, action: str = "back", units: float = 1.0) -> float:
    """Back: units = stake. Lay: units = liability; stake held = liability / (odds - 1)."""
    u = float(units) if units and float(units) > 0 else 1.0
    try:
        o = float(odds) if odds is not None else None
    except (TypeError, ValueError):
        o = None
    odds_ok = o is not None and o >= 1.01
    if status in ("push", "void"):
        return 0.0
    if (action or "back") == "lay":
        stake = (u / (o - 1.0)) if odds_ok else u
        if status == "won":
            return round(stake, 4)
        if status == "lost":
            return round(-u, 4)
        return 0.0
    if status == "won":
        return round(u * (o - 1.0), 4) if odds_ok else 0.0
    if status == "lost":
        return round(-u, 4)
    return 0.0


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ARCHIVE = ROOT / "value_bets" / "archive"
UA = "cricket-props-hub-tips-settle/0.1"


def _sb() -> tuple[str, str] | None:
    base = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or "").strip()
    return (base, key) if base and key else None


def _req(method: str, url: str, key: str, data: Any = None) -> tuple[int, str]:
    body = None if data is None else json.dumps(data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method=method,
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
            "User-Agent": UA,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:  # noqa: S310
            return r.status, r.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def list_open(base: str, key: str) -> list[dict[str, Any]]:
    out, start = [], 0
    while True:
        url = f"{base}/rest/v1/tips?select=*&status=eq.open&order=posted_at&limit=500&offset={start}"
        code, body = _req("GET", url, key)
        if code >= 400:
            raise RuntimeError(f"list open tips HTTP {code}: {body[:120]}")
        rows = json.loads(body)
        out.extend(rows)
        if len(rows) < 500:
            return out
        start += 500


def patch_tip(base: str, key: str, tip_id: str, payload: dict[str, Any]) -> None:
    q = urllib.parse.quote(tip_id, safe="")
    code, body = _req("PATCH", f"{base}/rest/v1/tips?id=eq.{q}&status=eq.open", key, payload)
    if code >= 400:
        raise RuntimeError(f"patch tip HTTP {code}: {body[:120]}")


def resolve_value(tip: dict[str, Any], arc: dict[str, Any]) -> tuple[Any, bool]:
    """Return (value, voided)."""
    if tip.get("kind") != "prop":
        return None, False
    pid = tip.get("player_id") or ledger.resolve_player_id({
        "player_id": tip.get("player_id"),
        "stat": tip.get("stat"),
        "selection": tip.get("player_name") or "",
    }, arc)
    stat = tip.get("stat") or "runs"
    inn = int(tip.get("inn") or 0)
    if not pid:
        return None, False
    key = (pid, stat, inn)
    if key in arc.get("results") or {}:
        return arc["results"][key], False
    if arc.get("has_results"):
        return None, True  # played out, player missing → void
    return None, False


def settle_one(tip: dict[str, Any], index: list[dict]) -> dict[str, Any] | None:
    match = tip.get("match_key") or ""
    if tip.get("match_a") and tip.get("match_b") and not match:
        match = f"{tip['match_a']} vs {tip['match_b']}"
    arc = ledger._find_archive(index, match, tip.get("start_utc"))
    if not arc or not arc.get("has_results"):
        return None
    value, voided = resolve_value(tip, arc)
    if voided:
        return {"status": "void", "result_value": None, "pnl_u": 0.0, "settled_at": now_utc().isoformat()}
    if value is None:
        return None
    verdict = ledger.line_verdict(value, tip.get("line"))
    status = ledger.side_outcome(tip.get("side"), verdict)
    return {
        "status": status,
        "result_value": value,
        "pnl_u": tip_pnl_u(
            status,
            tip.get("odds"),
            action=str(tip.get("action") or "back"),
            units=float(tip.get("units") or 1),
        ),
        "settled_at": now_utc().isoformat(),
    }


def run(*, archive_root: Path = DEFAULT_ARCHIVE) -> dict[str, Any]:
    sb = _sb()
    if not sb:
        return {"ok": False, "error": "SUPABASE_URL / SUPABASE_SERVICE_KEY missing"}
    base, key = sb
    index = ledger._archive_index(archive_root)
    open_tips = list_open(base, key)
    settled = 0
    for tip in open_tips:
        if tip.get("kind") != "prop" or tip.get("line") is None:
            continue
        patch = settle_one(tip, index)
        if not patch:
            continue
        patch_tip(base, key, tip["id"], patch)
        settled += 1
    return {"ok": True, "open": len(open_tips), "settled": settled}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Settle open tipster tips from the archive")
    ap.add_argument("--archive", type=Path, default=DEFAULT_ARCHIVE)
    args = ap.parse_args(argv)
    out = run(archive_root=args.archive)
    print(json.dumps(out, indent=2))
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
