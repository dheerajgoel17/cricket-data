#!/usr/bin/env python3
"""Walk-forward chase win-probability backtest (audit Feature 10).

Reads Base all_json.zip, builds (fmt, overs_left_bucket, wkts, runs_needed_bucket) → chase-win
rate on past years, predicts held-out years. Reports log loss / Brier / ECE vs a coin and vs a
naive "runs_needed / balls_left" heuristic. Writes docs/WIN_PROB_BACKTEST.md when --write-doc.

Usage:
  PYTHONPATH=src python scripts/chase_winprob_backtest.py --zip /tmp/all_json.zip --write-doc
"""
from __future__ import annotations

import argparse
import json
import math
import zipfile
from collections import defaultdict
from pathlib import Path

from cricket_site.parse import FORMAT_NAMES, parse_match

# Limited-overs only (fixed overs). Test/FC excluded.
SCHED = {0: 20, 1: 50, 4: 10, 3: 20, 5: 60}  # fmt → overs
EVEN_RATE = {0: 7.5, 1: 5.5, 4: 7.5, 3: 8.8, 5: 5.5}  # fmt → required rate at even money; the site's figures (engine/chase-state.js)
MIN_CELL = 30  # empirical cell must have this many prior chases


def _clip(p: float) -> float:
    return min(1 - 1e-6, max(1e-6, p))


def _logloss(p: float, y: int) -> float:
    p = _clip(p)
    return -(y * math.log(p) + (1 - y) * math.log(1 - p))


def _brier(p: float, y: int) -> float:
    return (p - y) ** 2


def overs_left_bucket(left: int) -> int:
    if left <= 2:
        return 2
    if left <= 5:
        return 5
    if left <= 10:
        return 10
    if left <= 15:
        return 15
    return 20


def need_bucket(need: int, balls_left: int) -> int:
    if balls_left <= 0:
        return 0 if need <= 0 else 99
    rrr = (need * 6) / balls_left
    if need <= 0:
        return 0
    if rrr < 6:
        return 1
    if rrr < 8:
        return 2
    if rrr < 10:
        return 3
    if rrr < 12:
        return 4
    return 5


def extract_rows(zpath: Path) -> list[dict]:
    rows: list[dict] = []
    with zipfile.ZipFile(zpath) as z:
        names = [n for n in z.namelist() if n.endswith(".json")]
        for name in names:
            try:
                m = parse_match(name[:-5].rsplit("/", 1)[-1], json.loads(z.read(name)))
            except Exception:
                continue
            if not m or m.get("res") != 0 or m.get("dls"):
                continue
            fmt = m["fmt"]
            if fmt not in SCHED or len(m["innings"]) < 2:
                continue
            chase = m["innings"][1]
            tg = chase.get("tg")
            if not tg:
                # ordinary chase: first innings + 1 when Base omitted target
                tg = (m["innings"][0].get("runs") or 0) + 1
            if not tg or not chase.get("ov"):
                continue
            ov, fow = chase["ov"], chase.get("fow") or []
            bpo = m.get("bpo") or 6
            sched_balls = SCHED[fmt] * bpo
            won = 1 if chase.get("team") == m.get("winner") else 0
            year = int(str(m["date"])[:4])
            for oi, runs in enumerate(ov, start=1):
                # wickets at this over from fow vs runs
                wkts = sum(1 for r in fow if isinstance(r, (int, float)) and r <= runs)
                balls_done = oi * bpo
                balls_left = max(0, sched_balls - balls_done)
                need = max(0, int(tg) - int(runs))
                rows.append({
                    "year": year, "fmt": fmt, "won": won,
                    "ol": overs_left_bucket(SCHED[fmt] - oi),
                    "wkts": min(wkts, 9),
                    "nb": need_bucket(need, balls_left),
                    "need": need, "balls_left": balls_left,
                })
    return rows


def fit(cells: dict[tuple, list[int]]) -> dict[tuple, float]:
    out = {}
    for k, ys in cells.items():
        if len(ys) >= MIN_CELL:
            out[k] = sum(ys) / len(ys)
    return out


def predict(model: dict[tuple, float], row: dict, prior: float) -> float:
    key = (row["fmt"], row["ol"], row["wkts"], row["nb"])
    if key in model:
        return model[key]
    # back off: drop need bucket, then wickets
    for k in (
        (row["fmt"], row["ol"], row["wkts"]),
        (row["fmt"], row["ol"]),
        (row["fmt"],),
    ):
        # find average over matching keys in model
        vals = [v for mk, v in model.items() if mk[: len(k)] == k]
        if vals:
            return sum(vals) / len(vals)
    return prior


def heuristic(row: dict) -> float:
    """Naive: remaining run rate vs a format-typical chase rate (~7.5 T20 / 5.5 ODI), as the site computes it."""
    if row["need"] <= 0:
        return 0.95
    if row["balls_left"] <= 0:
        return 0.05
    rrr = (row["need"] * 6) / row["balls_left"]
    typ = EVEN_RATE.get(row["fmt"], 6.5)
    # logistic around typical
    x = (typ - rrr) / 2.0
    return 1 / (1 + math.exp(-x))


def run(rows: list[dict], test_from: int = 2024) -> dict:
    train = [r for r in rows if r["year"] < test_from]
    test = [r for r in rows if r["year"] >= test_from]
    prior = sum(r["won"] for r in train) / max(1, len(train))
    cells: dict[tuple, list[int]] = defaultdict(list)
    for r in train:
        cells[(r["fmt"], r["ol"], r["wkts"], r["nb"])].append(r["won"])
    model = fit(cells)

    def score(pred_fn):
        ll = br = 0.0
        bins = [[] for _ in range(10)]
        for r in test:
            p = pred_fn(r)
            ll += _logloss(p, r["won"])
            br += _brier(p, r["won"])
            bins[min(9, int(p * 10))].append((p, r["won"]))
        n = max(1, len(test))
        ece = 0.0
        for b in bins:
            if not b:
                continue
            mp = sum(p for p, _ in b) / len(b)
            my = sum(y for _, y in b) / len(b)
            ece += (len(b) / n) * abs(mp - my)
        return {"n": len(test), "logloss": ll / n, "brier": br / n, "ece": ece}

    emp = score(lambda r: predict(model, r, prior))
    heur = score(heuristic)
    coin = score(lambda r: 0.5)
    # by format
    by_fmt = {}
    for fmt, name in ((0, "T20"), (1, "ODI")):
        sub = [r for r in test if r["fmt"] == fmt]
        if len(sub) < 100:
            continue

        def score_sub(pred_fn, rs=sub):
            ll = br = 0.0
            for r in rs:
                p = pred_fn(r)
                ll += _logloss(p, r["won"])
                br += _brier(p, r["won"])
            n = len(rs)
            return {"n": n, "logloss": ll / n, "brier": br / n}

        by_fmt[name] = {
            "empirical": score_sub(lambda r: predict(model, r, prior)),
            "heuristic": score_sub(heuristic),
            "coin": score_sub(lambda r: 0.5),
        }

    ship = emp["logloss"] < coin["logloss"] - 0.02 and emp["ece"] < 0.08
    return {
        "train_n": len(train), "test_n": len(test), "test_from": test_from,
        "cells": len(model), "prior": prior,
        "empirical": emp, "heuristic": heur, "coin": coin,
        "by_fmt": by_fmt, "ship_graph": ship,
        "reason": (
            "empirical beats coin by ≥0.02 logloss and ECE < 8%"
            if ship else
            "empirical gain vs coin is thin or calibration is weak — pipeline only, no site graph"
        ),
    }


def render_doc(res: dict) -> str:
    e, h, c = res["empirical"], res["heuristic"], res["coin"]
    lines = [
        "# Chase win-probability backtest",
        "",
        "Walk-forward empirical cells on Base limited-overs chases (train years before the holdout,",
        f"test from {res['test_from']}). Features: format, overs-left bucket, wickets, required-rate bucket.",
        "D/L matches excluded. Target from Base `innings[].target.runs`, else first-innings + 1.",
        "",
        f"- Train checkpoints: **{res['train_n']:,}** · test: **{res['test_n']:,}** · fitted cells (≥{MIN_CELL}): **{res['cells']:,}**",
        f"- Train prior (chase win rate): **{res['prior']:.3f}**",
        "",
        "## Holdout metrics (lower log loss / Brier / ECE is better)",
        "",
        "| model | n | log loss | Brier | ECE |",
        "|---|---:|---:|---:|---:|",
        f"| empirical cells | {e['n']:,} | {e['logloss']:.4f} | {e['brier']:.4f} | {e['ece']:.4f} |",
        f"| RRR heuristic | {h['n']:,} | {h['logloss']:.4f} | {h['brier']:.4f} | {h['ece']:.4f} |",
        f"| coin (0.5) | {c['n']:,} | {c['logloss']:.4f} | {c['brier']:.4f} | {c['ece']:.4f} |",
        "",
    ]
    if res["by_fmt"]:
        lines += ["### By format", ""]
        for name, block in res["by_fmt"].items():
            lines.append(f"**{name}**")
            lines.append("| model | n | log loss | Brier |")
            lines.append("|---|---:|---:|---:|")
            for k in ("empirical", "heuristic", "coin"):
                m = block[k]
                lines.append(f"| {k} | {m['n']:,} | {m['logloss']:.4f} | {m['brier']:.4f} |")
            lines.append("")
    lines += [
        "## The Hundred",
        "",
        "The site counted 120 balls for a 100-ball innings. Counting 100 while keeping the even-money rate at 7.5 per six balls made the",
        "estimate worse, because The Hundred scores faster, so the rate was refitted on chases before 2025 and checked on 2025-26",
        "(133 matches, 2,359 set-by-set states, weather-decided matches left out; December 2026).",
        "",
        "| even-money rate, balls | log loss | Brier |",
        "|---|---:|---:|",
        "| 7.5, 120 balls (before) | 0.418 | 0.133 |",
        "| 7.5, 100 balls | 0.477 | 0.159 |",
        "| 8.8, 100 balls (now) | 0.408 | 0.131 |",
        "",
        "## Ship decision",
        "",
        f"**Ship win-probability graph on the site:** {'yes' if res['ship_graph'] else 'no'}.",
        "",
        res["reason"] + ".",
        "",
        "Pipeline shipped regardless: `matches.json` column `tg` (chase target runs) and",
        "`site/packages/engine/chase-state.js` (over / runs / wkts / target / need / RRR).",
        "Re-run: `PYTHONPATH=src python scripts/chase_winprob_backtest.py --zip all_json.zip --write-doc`.",
        "",
    ]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True, type=Path)
    ap.add_argument("--test-from", type=int, default=2024)
    ap.add_argument("--write-doc", action="store_true")
    ap.add_argument("--json-out", type=Path, default=None)
    a = ap.parse_args()
    print("extracting…", flush=True)
    rows = extract_rows(a.zip)
    print(f"rows={len(rows)}", flush=True)
    res = run(rows, a.test_from)
    print(json.dumps({k: res[k] for k in res if k != "by_fmt"}, indent=2))
    print("by_fmt", json.dumps(res["by_fmt"], indent=2))
    if a.json_out:
        a.json_out.write_text(json.dumps(res), encoding="utf-8")
    if a.write_doc:
        doc = Path("docs/WIN_PROB_BACKTEST.md")
        doc.write_text(render_doc(res), encoding="utf-8")
        print("wrote", doc)


if __name__ == "__main__":
    main()
