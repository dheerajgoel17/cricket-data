#!/usr/bin/env node
// Read-only benchmark of the existing browser engine against a local generated-data directory.
// Run from anywhere with: node research/technology-discovery-2026-12/bench_js.mjs --data-dir site/public/data
import fs from "node:fs";
import { performance } from "node:perf_hooks";
import { Store } from "../../site/packages/engine/store.js";
import { Resolver } from "../../site/packages/engine/resolve.js";
import { playerReport } from "../../site/packages/engine/props.js";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const dataDir = arg("data-dir");
if (!dataDir) throw new Error("usage: bench_js.mjs --data-dir DIR [--search-iterations 200]");
const searchIterations = Number(arg("search-iterations", "200"));
const D = dataDir.replace(/\/+$/, "") + "/";
const read = (p) => fs.readFileSync(D + p, "utf8");
const out = {};

let t = performance.now();
const meta = JSON.parse(read("meta.json"));
const idx = JSON.parse(read("index.json"));
const M = JSON.parse(read("matches.json"));
out.index_matches_parse_ms = +(performance.now() - t).toFixed(1);

const get = async (p) => JSON.parse(read(p));
t = performance.now();
const store = new Store(meta, idx, M, get);
out.store_construct_ms = +(performance.now() - t).toFixed(1);
t = performance.now();
const rz = new Resolver(store);
out.resolver_construct_ms = +(performance.now() - t).toFixed(1);

const queries = ["kohli", "virat kohli", "rohit sharma", "bumrah", "jadeja", "abhishek sharma", "duckett", "brok", "maxwell", "warner"];
out.resolver_search = {};
for (const q of queries) {
  let r;
  for (let i = 0; i < 5; i++) r = rz.players(q, {}, 5);
  const s = performance.now();
  for (let i = 0; i < searchIterations; i++) r = rz.players(q, {}, 5);
  out.resolver_search[q] = { ms: +((performance.now() - s) / searchIterations).toFixed(3), top: r[0]?.name ?? null, score: r[0]?.score ?? null };
}

const player = rz.players("kohli", {}, 5)[0];
if (!player) throw new Error("the expected search term 'kohli' returned no player in this build");
const fmt = idx.formats.indexOf("T20");
t = performance.now();
let report = await playerReport(store, player.idx, { stat: "runs", line: 29.5, fmt });
out.player_report_cold_ms = +(performance.now() - t).toFixed(1);
out.player_report = { idx: player.idx, name: player.name, fmt: idx.formats[fmt], line: 29.5, n: report.n, over: report.summary.over, under: report.summary.under, push: report.summary.push, chartEntries: report.chart.entries.length };
const times = [];
for (let i = 0; i < 20; i++) {
  t = performance.now();
  report = await playerReport(store, player.idx, { stat: "runs", line: 29.5, fmt });
  times.push(performance.now() - t);
}
times.sort((a, b) => a - b);
out.player_report_warm_median_ms = +times[Math.floor(times.length / 2)].toFixed(1);

const shardFiles = fs.readdirSync(D + "p").filter((x) => x.endsWith(".json")).sort();
t = performance.now();
const shards = shardFiles.map((f) => JSON.parse(read("p/" + f)));
out.all_shards_parse_ms = +(performance.now() - t).toFixed(1);
out.all_shards_count = shards.length;
out.rss_mb_after_parse = +(process.memoryUsage().rss / 1e6).toFixed(1);

const venueIdx = idx.venues.indexOf("Wankhede Stadium, Mumbai");
if (venueIdx < 0) throw new Error("the expected benchmark venue is not in this build");
t = performance.now();
const agg = new Map();
for (const sh of shards) {
  const b = sh.bat;
  if (!b?.p) continue;
  for (let k = 0; k < b.p.length; k++) {
    const m = b.m[k];
    if (M.f[m] !== fmt || M.v[m] !== venueIdx || M.d[m] < "2024-01-01") continue;
    const p = b.p[k];
    let a = agg.get(p);
    if (!a) agg.set(p, (a = { runs: 0, n: 0 }));
    a.runs += b.r[k];
    a.n++;
  }
}
out.cross_player_scan_ms = +(performance.now() - t).toFixed(1);
out.rss_mb_after_scan = +(process.memoryUsage().rss / 1e6).toFixed(1);
out.top_players_by_runs = [...agg.entries()].filter(([, a]) => a.n >= 5).sort((a, b) => b[1].runs - a[1].runs).slice(0, 10).map(([p, a]) => ({ pidx: p, name: idx.players.nm[p], runs: a.runs, innings: a.n }));

console.log(JSON.stringify(out));
