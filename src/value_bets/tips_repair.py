"""Re-read stored tips whose line was saved before exchange Yes/No became a half-point line.

"200 Yes" is over 199.5 and "200 No" is under 199.5, so an equal score never pushes. Older rows stored 200,
which graded an exact 200 as a push. Only tips whose re-read text differs by exactly that half point (same side)
are touched; the result fields are cleared so the next settlement run grades them again from scorecards.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Any
from urllib.parse import urlencode

from .tips_parse import parse_tip_text
from .tips_settle import _req, _sb, _settlement_rows, boundary_free_repair


def repair_patch(tip: dict[str, Any]) -> dict[str, Any] | None:
    """The corrective patch for one stored tip, or None when it is already right or not safely re-readable."""
    if tip.get("status") in ("unsettled", "unparseable") or tip.get("parent_id") or tip.get("line") is None:
        return None
    if tip["status"] in ("won", "lost", "push", "void") and tip.get("result_value") is None:
        return None  # closed by a cash-out, not by a result
    parsed = parse_tip_text(tip.get("text") or "")
    if not parsed or parsed.get("intent") != "tip" or parsed.get("side") != tip.get("side"):
        return None
    if parsed.get("kind") != tip.get("kind") or round(float(tip["line"]) - float(parsed["line"]), 4) != 0.5:
        return None
    return {"line": parsed["line"], "status": "open", "result_value": None, "pnl_u": None, "settled_at": None}


def run(*, dry_run: bool = False) -> dict[str, Any]:
    sb = _sb()
    if not sb:
        return {"ok": False, "error": "SUPABASE_URL / SUPABASE_SERVICE_KEY missing"}
    base, key = sb
    fixed, start = [], 0
    while True:
        code, body = _req("GET", f"{base}/rest/v1/tips?select=*&kind=in.(prop,fancy)&order=posted_at,id&limit=500&offset={start}", key)
        if code >= 400:
            return {"ok": False, "error": f"HTTP {code}"}
        rows = json.loads(body)
        for tip in rows:
            if patch := repair_patch(tip):
                if not dry_run:
                    code, _ = _req("PATCH", f"{base}/rest/v1/tips?id=eq.{tip['id']}", key, patch)
                    if code >= 400:
                        return {"ok": False, "error": f"patch HTTP {code}", "fixed": len(fixed)}
                fixed.append({"was": f"{tip['status']} {tip['side']} {tip['line']}", "now": f"open {patch['line']}"})
        if len(rows) < 500:
            break
        start += 500
    return {"ok": True, "dry_run": dry_run, "re_read": len(fixed), "changes": fixed[:40]}


def run_boundary_free(*, dry_run: bool = True) -> dict[str, Any]:
    sb = _sb()
    if not sb:
        return {"ok": False, "error": "SUPABASE_URL / SUPABASE_SERVICE_KEY missing"}
    base, key = sb
    rows = _settlement_rows(base, key, "tipster_key=eq.tc_edge&kind=eq.fancy&market=eq.match_total_overs&status=in.(open,won,lost)&parent_id=is.null")
    changes, applied = [], 0
    for tip in rows:
        patch = boundary_free_repair(tip, reopen_scored=True)
        if not patch:
            continue
        changes.append({"id": tip["id"], "status": tip["status"], "line": tip["line"], "new_market": patch["market"]})
        if not dry_run:
            guard = {"id": f"eq.{tip['id']}", "market": "eq.match_total_overs", "status": f"eq.{tip['status']}",
                     "tipster_key": "eq.tc_edge", "parent_id": "is.null"}
            if tip["status"] != "open":
                guard.update(result_value=f"eq.{tip['result_value']}", settled_at=f"eq.{tip['settled_at']}")
            code, _ = _req("PATCH", f"{base}/rest/v1/tips?{urlencode(guard)}", key, patch)
            if code >= 400:
                return {"ok": False, "error": f"patch HTTP {code}", "submitted": applied}
            applied += 1
    return {"ok": True, "dry_run": dry_run, "candidates": len(changes), "submitted": applied, "changes": changes[:40]}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Re-read tips saved with whole-number Yes/No lines")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--boundary-free", action="store_true", help="Audit only the confirmed TradeCric no-boundary-overs mix-up (dry-run unless --apply)")
    ap.add_argument("--apply", action="store_true", help="Apply the verified boundary-free repair")
    args = ap.parse_args(argv)
    if args.apply and (not args.boundary_free or args.dry_run):
        ap.error("--apply requires --boundary-free and cannot be combined with --dry-run")
    out = run_boundary_free(dry_run=not args.apply) if args.boundary_free else run(dry_run=args.dry_run)
    print(json.dumps(out, indent=2))
    return 0 if out.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
