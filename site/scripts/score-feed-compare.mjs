// Reads each live match every round, from the polled score record, from the match page we scrape and (with SITE_URL) from our own /api/live,
// and records which showed a new score first and where the decoding disagrees. Changes nothing the site shows. The manual score-log.yml diagnostic runs it with --store
// (SUPABASE_URL, SUPABASE_SERVICE_KEY) so there is a log to look back at; --idle ends a run after that many minutes with nothing live.
//   LIVE_SOURCE_BASE=… LIVE_FEED_BASE=… node scripts/score-feed-compare.mjs [--minutes 10] [--every 4] [--matches 3] [--fmt T20] [--out log.jsonl] [--store] [--idle 15]
// LIVE_FEED_BASE is where the records are, as the site's own LIVE_FEED_BASE.
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { mergeSchedule, parseSchedule } from "../packages/engine/live.js";
import { diffScores, lagTracker, matchKey, pageRecord, parsePageScore, parseScoreFeed, siteStateId, stateId } from "../packages/engine/score-feed.js";
import { readScores } from "./inplay-log.mjs";
import { scoreLog } from "./score-log-storage.mjs";

const { values: opt } = parseArgs({ options: { minutes: { type: "string", default: "10" }, every: { type: "string", default: "4" }, matches: { type: "string", default: "3" }, fmt: { type: "string" }, store: { type: "boolean" }, idle: { type: "string" }, out: { type: "string" } } });
const base = String(process.env.LIVE_SOURCE_BASE || "").replace(/\/+$/, ""), feedBase = String(process.env.LIVE_FEED_BASE || "").replace(/\/+$/, "");
if (!base || !feedBase) throw new Error("set LIVE_SOURCE_BASE and LIVE_FEED_BASE");

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
async function read(url) {
  const t = Date.now();
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { body: await r.text(), ms: Date.now() - t };
}
const store = opt.store ? scoreLog({ base: String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key: process.env.SUPABASE_SERVICE_KEY || "" }) : null;
const siteUrl = process.env.SITE_URL || "", FLUSH_MS = 5 * 60e3;
let pending = [], flushed = Date.now();
const log = (row) => {
  const full = { at: new Date().toISOString(), ...row };
  if (opt.out) appendFileSync(opt.out, `${JSON.stringify(full)}\n`);
  if (store) pending.push(full);
};
async function flush() {
  flushed = Date.now();
  const rows = pending.splice(0);
  if (!store || !rows.length) return;
  await store.write(rows).catch((e) => { pending.unshift(...rows); console.error("log not saved:", e.message); });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);

const watched = new Map(), sampled = new Set();
const fresh = (m) => ({ m, shown: new Set(), lag: lagTracker(), site: lagTracker(), rounds: 0, usable: 0, errors: { feed: 0, page: 0 }, ms: { feed: [], page: [] }, checked: 0, wrong: {} });

async function discover() {
  const [home, schedule] = await Promise.all([read(`${base}/`), read(`${base}/schedule`)]);
  const live = mergeSchedule(parseSchedule(home.body, base), parseSchedule(schedule.body, base)).filter((m) => m.status === "live" && (!opt.fmt || m.fmt === opt.fmt));
  for (const w of watched.values()) w.done = !live.some((m) => m.url === w.m.url); // a finished match keeps its figures and gives up its place
  const active = () => [...watched.values()].filter((w) => !w.done).length;
  for (const m of live) if (!watched.has(m.url) && active() < Number(opt.matches)) { watched.set(m.url, fresh(m)); console.log("watching", matchKey(m.url), m.fmt); }
}

async function round(w) {
  w.rounds++;
  const key = matchKey(w.m.url);
  const side = async (name, url, handle) => {
    try {
      const { body, ms } = await read(url);
      w.ms[name].push(ms);
      handle(body, Date.now());
    } catch (e) {
      w.errors[name]++;
      log({ key, fmt: w.m.fmt, side: name, error: String(e.message).slice(0, 80) });
    }
  };
  // each score is logged when a reader first shows it, and the gap once both of a pair have: record against page, record against our site
  const see = (name, id, at) => {
    if (!id) return;
    const pairs = name === "feed" ? [[w.lag, "feed", "page"], [w.site, "feed", "site"]] : [[name === "page" ? w.lag : w.site, "page", name]];
    for (const [tracker, as, against] of pairs) {
      const lag = tracker.see(as, id, at);
      if (lag) { console.log(key, lag.id, `record ahead of ${against} ${(lag.lagMs / 1000).toFixed(1)} s`); log({ key, fmt: w.m.fmt, against, ...lag }); }
    }
    if (!w.shown.has(`${name} ${id}`)) { w.shown.add(`${name} ${id}`); log({ key, fmt: w.m.fmt, side: name, state: id }); }
  };
  w.seeSite = (id, at) => see("site", id, at);
  await Promise.all([
    side("feed", `${feedBase}/getSV3?key=${key}`, (body, at) => {
      const s = parseScoreFeed(JSON.parse(body));
      if (s) w.usable++;
      see("feed", stateId(s), at);
    }),
    side("page", w.m.url, (body, at) => {
      const sv = pageRecord(body), s = parsePageScore(sv);
      see("page", stateId(s), at);
      if (!s) return;
      w.checked++;
      const diffs = diffScores(parseScoreFeed(sv), s);
      for (const d of diffs) w.wrong[d.field.replace(/ \d+$/, "")] = (w.wrong[d.field.replace(/ \d+$/, "")] || 0) + 1;
      const kind = `${key}:${diffs.map((d) => d.field)}`;
      if (diffs.length) log({ key, fmt: w.m.fmt, diffs: sampled.has(kind) ? diffs.map((d) => ({ field: d.field })) : diffs, ...(sampled.has(kind) ? {} : { record: { ...sv, cl: undefined } }) }); // the first of a kind keeps the record, to decode it later
      sampled.add(kind);
    }),
  ]);
}

/** Our own live scores, read once a round and matched on the match key. */
async function readSite() {
  if (!siteUrl) return;
  try {
    const doc = await readScores({ siteUrl, wrapKey: process.env.DATA_WRAP_KEY || "" }), at = Date.now();
    for (const w of watched.values()) {
      const m = !w.done && (doc?.matches || []).find((x) => String(x.id) === matchKey(w.m.url));
      if (m) w.seeSite?.(siteStateId(m), at);
    }
  } catch (e) {
    log({ key: "site", side: "site", error: String(e.message).slice(0, 80) });
  }
}

function report() {
  for (const w of watched.values()) {
    const lags = w.lag.lags().map((l) => l.lagMs / 1000), missed = w.lag.unmatched();
    const row = {
      key: matchKey(w.m.url), fmt: w.m.fmt, rounds: w.rounds, siteBehindRecordS: median(w.site.lags().map((l) => l.lagMs / 1000)), feedUsable: w.usable, errors: w.errors,
      medianReadMs: { feed: median(w.ms.feed), page: median(w.ms.page) },
      feedAheadS: { states: lags.length, median: median(lags), min: lags.length ? Math.min(...lags) : null, max: lags.length ? Math.max(...lags) : null },
      seenByOneOnly: { feed: missed.feed.length, page: missed.page.length },
      decodeChecks: w.checked, decodeMismatches: w.wrong,
    };
    console.log(JSON.stringify(row));
    log({ summary: row });
  }
}

const end = Date.now() + Number(opt.minutes) * 60e3;
let looked = 0, busy = Date.now(), stop = false;
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stop = true; });
while (!stop && Date.now() < end) {
  const t = Date.now();
  if (t - looked >= 120e3) { await discover().catch((e) => console.error("discovery failed:", e.message)); looked = t; }
  const active = [...watched.values()].filter((w) => !w.done);
  if (active.length) busy = t;
  else if (opt.idle && t - busy >= Number(opt.idle) * 60e3) break;
  await Promise.all([...active.map(round), active.length ? readSite() : null]);
  if (Date.now() - flushed >= FLUSH_MS) await flush();
  await sleep(Math.max(0, Number(opt.every) * 1000 - (Date.now() - t)));
}
report();
await flush();
