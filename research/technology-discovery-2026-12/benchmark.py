#!/usr/bin/env python3
"""Reproducible, read-only benchmark harness for the 17 Dec 2026 technology discovery.

It reads a local generated-data directory (site/public/data or equivalent) and the local
value_bets/inplay archive. It never fetches, uploads or changes repository data. All derived
Parquet files and benchmark results go to --out.

See README.md. This is not production code and is not imported by the site or tests.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import platform
import statistics
import subprocess
import sys
import time
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def group_stats(files: list[Path]) -> dict:
    return {
        "files": len(files),
        "raw_bytes": sum(f.stat().st_size for f in files),
        "gzip_bytes": sum(len(gzip.compress(f.read_bytes(), 6)) for f in files),
    }


def data_footprint(data_dir: Path, manifest: Path) -> dict:
    root_json = sorted(f for f in data_dir.glob("*.json") if f.is_file())
    players = sorted((data_dir / "p").glob("*.json"))
    progress = sorted((data_dir / "pp").glob("*.json"))
    competitions = sorted((data_dir / "ev").glob("*.json"))
    files = root_json + players + progress
    out = {
        "root_files": group_stats(root_json),
        "player_shards": group_stats(players),
        "progression_shards": group_stats(progress),
        "core_subset": group_stats(files),
        "competition_files": group_stats(competitions) if competitions else None,
        "core_subset_names": [str(f.relative_to(data_dir)) for f in files],
    }
    if manifest.is_file():
        m = read_json(manifest)
        out["manifest_ev_files"] = sum(1 for k in m if str(k).startswith("ev/"))
    return out


def prepare_parquet(data_dir: Path, archive_dir: Path, out_dir: Path) -> dict:
    index = read_json(data_dir / "index.json")
    matches = read_json(data_dir / "matches.json")
    fmt_names = index["formats"]
    team_names = [t["n"] for t in index["teams"]]
    venue_names = index["venues"]
    event_names = index["events"]

    bat_rows = []
    bowl_rows = []
    for f in sorted((data_dir / "p").glob("*.json")):
        d = read_json(f)
        b = d.get("bat", {})
        for k in range(len(b.get("p", []))):
            m = b["m"][k]
            bat_rows.append({
                "pidx": b["p"][k], "midx": m, "date": matches["d"][m], "fmt": fmt_names[matches["f"][m]],
                "gender": matches["g"][m],
                "venue": venue_names[matches["v"][m]] if matches["v"][m] >= 0 else "",
                "event": event_names[matches["e"][m]] if matches["e"][m] >= 0 else "",
                "team": team_names[b["t"][k]], "opponent": team_names[b["q"][k]],
                "innings": b["i"][k] or 0, "position": b["o"][k] or 0,
                "runs": b["r"][k], "balls": b["b"][k], "fours": b["f"][k], "sixes": b["s"][k],
                "dismissed": 1 if b["k"][k] >= 0 else 0,
            })
        w = d.get("bowl", {})
        for k in range(len(w.get("p", []))):
            m = w["m"][k]
            bowl_rows.append({
                "pidx": w["p"][k], "midx": m, "date": matches["d"][m], "fmt": fmt_names[matches["f"][m]],
                "gender": matches["g"][m],
                "venue": venue_names[matches["v"][m]] if matches["v"][m] >= 0 else "",
                "event": event_names[matches["e"][m]] if matches["e"][m] >= 0 else "",
                "team": team_names[w["t"][k]], "opponent": team_names[w["q"][k]],
                "innings": w["i"][k] or 0, "wickets": w["w"][k],
                "runs_conceded": w["c"][k], "balls_bowled": w["n"][k],
            })

    bat = pa.Table.from_pylist(bat_rows)
    bowl = pa.Table.from_pylist(bowl_rows)
    pq.write_table(bat, out_dir / "batting.parquet", compression="zstd")
    pq.write_table(bowl, out_dir / "bowling.parquet", compression="zstd")

    inplay_rows = []
    inplay_files = 0
    for f in sorted(archive_dir.glob("*/*.json")):
        doc = json.loads(f.read_text(encoding="utf-8"))
        if "lines" not in doc:
            continue
        inplay_files += 1
        for line in doc["lines"]:
            opened = line.get("opened") or {}
            inplay_rows.append({
                "id": doc.get("id"), "a": doc.get("a"), "b": doc.get("b"),
                "league": doc.get("league"), "fmt": doc.get("fmt"), "gender": doc.get("gender"),
                "start": doc.get("start"), "at": line.get("at"), "book": line.get("book"),
                "kind": line.get("kind"), "market": line.get("market"), "player": line.get("player"),
                "team": line.get("team"), "inn": line.get("inn"), "line": line.get("line"),
                "over": line.get("over"), "under": line.get("under"), "result": line.get("result"),
                "verdict": line.get("verdict"), "void": line.get("void"), "opened_at": opened.get("at"),
                "opened_line": opened.get("line"), "opened_over": opened.get("over"),
                "opened_under": opened.get("under"),
                "outcomes": json.dumps(line.get("outcomes"), separators=(",", ":")) if line.get("outcomes") is not None else None,
                "opened_outcomes": json.dumps(opened.get("outcomes"), separators=(",", ":")) if opened.get("outcomes") is not None else None,
            })
    inplay = pa.Table.from_pylist(inplay_rows)
    pq.write_table(inplay, out_dir / "inplay_lines.parquet", compression="zstd")

    return {
        "batting_rows": bat.num_rows, "bowling_rows": bowl.num_rows, "inplay_rows": inplay.num_rows,
        "inplay_match_files": inplay_files,
        "batting_parquet_bytes": (out_dir / "batting.parquet").stat().st_size,
        "bowling_parquet_bytes": (out_dir / "bowling.parquet").stat().st_size,
        "inplay_parquet_bytes": (out_dir / "inplay_lines.parquet").stat().st_size,
    }


def sql_path(path: Path) -> str:
    return str(path).replace("'", "''")


def time_query(con: duckdb.DuckDBPyConnection, sql: str, iterations: int) -> dict:
    t0 = time.perf_counter()
    con.execute(sql).fetchall()
    first = (time.perf_counter() - t0) * 1000
    times = []
    for _ in range(iterations):
        t0 = time.perf_counter()
        con.execute(sql).fetchall()
        times.append((time.perf_counter() - t0) * 1000)
    times.sort()
    return {
        "first_ms": round(first, 2), "median_ms": round(statistics.median(times), 2),
        "p95_ms": round(times[int(0.95 * (len(times) - 1))], 2),
        "rows": con.execute(sql).fetchall()[:5],
    }


def benchmark_duckdb(out_dir: Path, pidx: int, iterations: int) -> dict:
    bat = sql_path(out_dir / "batting.parquet")
    bowl = sql_path(out_dir / "bowling.parquet")
    inplay = sql_path(out_dir / "inplay_lines.parquet")
    con = duckdb.connect()
    queries = {
        "ground_leaderboard": f"""WITH f AS (
            SELECT * FROM read_parquet('{bat}')
            WHERE fmt='T20' AND venue='Wankhede Stadium, Mumbai' AND date >= '2024-01-01')
          SELECT pidx, any_value(team) team, count(*) innings, sum(runs) runs, round(avg(runs),1) avg_runs
          FROM f GROUP BY pidx HAVING count(*) >= 5 ORDER BY runs DESC LIMIT 10""",
        "player_line": f"""SELECT count(*) FILTER (WHERE runs > 29.5) over_,
            count(*) FILTER (WHERE runs < 29.5) under_,
            count(*) FILTER (WHERE runs = 29.5) push, count(*) n
          FROM read_parquet('{bat}') WHERE pidx={int(pidx)} AND fmt='T20'""",
        "opposition_form": f"""SELECT pidx, count(*) n, round(avg(runs),2) avg
          FROM read_parquet('{bat}') WHERE fmt='T20' AND opponent='India'
          AND date>='2024-01-01' GROUP BY 1 ORDER BY n DESC LIMIT 5""",
        "inplay_player_cross_match": f"""SELECT id, book, market, count(*) n,
            min("at") AS min_at, max("at") AS max_at
          FROM read_parquet('{inplay}')
          WHERE kind='player_runs' AND player='Cameron Bancroft'
          GROUP BY 1,2,3 ORDER BY n DESC LIMIT 10""",
        "inplay_match_series": f"""SELECT book, kind, market, line, over, under, "at"
          FROM read_parquet('{inplay}') WHERE id='2026-12-09-australia-v-new-zealand'
          ORDER BY "at" LIMIT 50""",
    }
    out = {}
    for name, sql in queries.items():
        out[name] = time_query(con, sql, iterations)
    out["batting_parquet_bytes"] = (out_dir / "batting.parquet").stat().st_size
    out["bowling_parquet_bytes"] = (out_dir / "bowling.parquet").stat().st_size
    out["inplay_parquet_bytes"] = (out_dir / "inplay_lines.parquet").stat().st_size
    con.close()
    return out


def benchmark_inplay_json(archive_dir: Path) -> dict:
    files = sorted(archive_dir.glob("*/*.json"))
    values = []
    last = 0
    for _ in range(4):
        t0 = time.perf_counter()
        n = 0
        for f in files:
            d = json.loads(f.read_text(encoding="utf-8"))
            if "lines" in d:
                n += len(d["lines"])
        values.append((time.perf_counter() - t0) * 1000)
        last = n
    values.sort()
    return {"files": len(files), "line_records": last, "runs_ms": [round(x, 1) for x in values],
            "median_ms": round(statistics.median(values), 1)}


def run_js(data_dir: Path, search_iterations: int) -> dict:
    cmd = [
        "node", str(HERE / "bench_js.mjs"), "--data-dir", str(data_dir),
        "--search-iterations", str(search_iterations),
    ]
    p = subprocess.run(cmd, cwd=REPO, text=True, capture_output=True, check=True)
    return json.loads(p.stdout)


def repo_head() -> str | None:
    try:
        return subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, text=True, capture_output=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def node_version() -> str | None:
    try:
        return subprocess.run(["node", "--version"], text=True, capture_output=True, check=True).stdout.strip()
    except OSError:
        return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", type=Path, default=REPO / "site/public/data")
    ap.add_argument("--archive-dir", type=Path, default=REPO / "value_bets/inplay")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--iterations", type=int, default=30)
    ap.add_argument("--search-iterations", type=int, default=200)
    ap.add_argument("--manifest", type=Path, default=None)
    args = ap.parse_args()

    data_dir = args.data_dir.resolve()
    archive_dir = args.archive_dir.resolve()
    out_dir = args.out.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    for f in ("meta.json", "index.json", "matches.json"):
        if not (data_dir / f).is_file():
            raise SystemExit(f"missing generated data file: {data_dir / f}")
    if not (data_dir / "p").is_dir():
        raise SystemExit(f"missing player shard directory: {data_dir / 'p'}")
    manifest = args.manifest or (data_dir.parent / "data-manifest.json")

    meta = read_json(data_dir / "meta.json")
    index = read_json(data_dir / "index.json")
    print("preparing Parquet extracts...", file=sys.stderr)
    prepared = prepare_parquet(data_dir, archive_dir, out_dir)
    print("benchmarking JavaScript...", file=sys.stderr)
    js = run_js(data_dir, args.search_iterations)
    print("benchmarking DuckDB...", file=sys.stderr)
    duck = benchmark_duckdb(out_dir, js["player_report"]["idx"], args.iterations)
    print("benchmarking the JSON in-play scan...", file=sys.stderr)
    scan = benchmark_inplay_json(archive_dir)

    js_line = js["player_report"]
    db_line = duck["player_line"]["rows"][0]
    checks = {
        "js_duckdb_player_line_equal": [js_line["over"], js_line["under"], js_line["push"], js_line["n"]] == list(db_line),
        "all_player_shards_loaded": js["all_shards_count"] == index["nshard"],
        "ground_leaderboard_top_equal": duck["ground_leaderboard"]["rows"][0][0] == js["top_players_by_runs"][0]["pidx"],
        "inplay_records_equal": prepared["inplay_rows"] == scan["line_records"],
    }
    result = {
        "schema": 1,
        "repo_head": repo_head(),
        "generated_at_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "snapshot": {
            "built_at": meta.get("built_at"), "data_dir": str(data_dir), "archive_dir": str(archive_dir),
            "meta_sha256": sha256(data_dir / "meta.json"),
            "index_sha256": sha256(data_dir / "index.json"),
            "matches_sha256": sha256(data_dir / "matches.json"),
            "data_manifest_sha256": sha256(manifest) if manifest.is_file() else None,
        },
        "environment": {
            "python": sys.version.split()[0], "node": node_version(), "platform": platform.platform(),
            "machine": platform.machine(), "processor": platform.processor(), "duckdb": duckdb.__version__,
            "pyarrow": pa.__version__,
        },
        "data_footprint": data_footprint(data_dir, manifest),
        "prepared": prepared, "duckdb": duck, "inplay_json_scan": scan, "js": js, "checks": checks,
    }
    (out_dir / "results.json").write_text(json.dumps(result, indent=1, default=str), encoding="utf-8")
    print(json.dumps({"out": str(out_dir / "results.json"), "checks": checks, "prepared": prepared}, indent=1))
    return 0 if all(checks.values()) else 2


if __name__ == "__main__":
    raise SystemExit(main())
