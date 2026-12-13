// The live source's own prices, saved by the site Worker itself (a SQLite Durable Object), so the fixture graphs are kept. While any upcoming or live match has prices an
// alarm reads our /api/live every 10 s (else every minute) and writes only what changed (engine/market-log.js). Nothing here updates or deletes a saved point.
import { marketRows } from "@cricket/engine/market-log.js";
import { pairOf } from "@cricket/engine/inplay-log.js";
import { unwrapJson } from "../api/load-data.js";

export const BUSY_MS = 10e3, QUIET_MS = 60e3;
const WINDOW_MS = 12 * 3600e3;
// Append fields only: old packed arrays have no match3 tail and remain readable unchanged.
const FIELDS = ["fav_abbr", "fav_name", "back", "lay", "session_a", "session_b", "session_overs", "lambi_a", "lambi_b", "lambi_overs", "runs", "wkts", "overs", "cur_inn", "match3"];

export class MarketStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec("create table if not exists matches (id integer primary key, key text unique, pair text, kickoff integer, home text, away text, sig text)");
    this.sql.exec("create index if not exists matches_pair on matches (pair, kickoff)");
    this.sql.exec("create table if not exists points (match integer, at integer, v text, primary key (match, at)) without rowid");
  }

  /** Writes the round's changed rows; returns how many matches had prices. */
  save(rows) {
    for (const r of rows) {
      const kickoff = Date.parse(r.kickoff);
      if (!Number.isFinite(kickoff)) continue;
      // the source's own match id is part of the stored key, so two matches listed for the same sides at the same time stay apart
      const key = r.match_id ? `${r.match_key}#${r.match_id}` : r.match_key;
      let m = this.sql.exec("select id, sig from matches where key = ?", key).toArray()[0];
      if (!m) {
        this.sql.exec("insert into matches (key, pair, kickoff, home, away) values (?, ?, ?, ?, ?)", key, r.pair, kickoff, r.home, r.away);
        m = this.sql.exec("select id, sig from matches where key = ?", key).toArray()[0];
      }
      if (m.sig === r.ctx.sig) continue;
      this.sql.exec("insert or ignore into points (match, at, v) values (?, ?, ?)", m.id, Date.parse(r.at), JSON.stringify(FIELDS.map((f) => r[f])));
      this.sql.exec("update matches set sig = ? where id = ?", r.ctx.sig, m.id);
    }
    return rows.length;
  }

  /** The saved rows of one match (the two sides, kickoff within 12 hours of `start`), oldest first, as the series are shaped from them. */
  read(a, b, start) {
    const t = Date.parse(start);
    if (!Number.isFinite(t)) return [];
    return this.sql.exec("select p.at as at, p.v as v, m.home as home, m.away as away, m.kickoff as kickoff, m.key as key from points p join matches m on m.id = p.match where m.pair = ? and m.kickoff between ? and ? order by p.at", pairOf(a, b), t - WINDOW_MS, t + WINDOW_MS)
      .toArray().map((r) => ({ at: new Date(r.at).toISOString(), home: r.home, away: r.away, kickoff: new Date(r.kickoff).toISOString(), match_id: r.key.split("#")[1] || null, ...Object.fromEntries(JSON.parse(r.v).map((v, i) => [FIELDS[i], v])) }));
  }

  /** Exact fixture and bounded pre-message history for one estimated tip exit. */
  readExitWindow(a, b, start, at) {
    const kickoff = Date.parse(start), end = Date.parse(at);
    if (!Number.isFinite(kickoff) || !Number.isFinite(end) || end < kickoff) return [];
    return this.sql.exec("select p.at as at, p.v as v, m.home as home, m.away as away from points p join matches m on m.id = p.match where m.pair = ? and m.kickoff = ? and p.at between ? and ? order by p.at desc limit 20",
      pairOf(a, b), kickoff, end - 45_000, end).toArray()
      .map((r) => ({ at: new Date(r.at).toISOString(), home: r.home, away: r.away, match3: JSON.parse(r.v)[FIELDS.indexOf("match3")] }));
  }

  /** One round of the recorder: read the live body, save what changed, and return how long to wait for the next. */
  async record(now = Date.now()) {
    const response = await this.env.SNAPSHOTS.getByName("/api/live").fetch("https://live.invalid/api/live");
    if (!response.ok) throw new Error(`live HTTP ${response.status}`);
    const doc = unwrapJson(await response.json(), String(this.env.DATA_WRAP_KEY || "").trim());
    return this.save(marketRows(doc, new Date(now).toISOString())) ? BUSY_MS : QUIET_MS;
  }

  async alarm() {
    let wait = BUSY_MS;
    try { wait = await this.record(); } catch (e) { console.warn(`market store: ${String(e.message || e).slice(0, 140)}`); }
    await this.ctx.storage.setAlarm(Date.now() + wait);
  }

  /** Any request keeps the recorder going; with `a`, `b` and `start` it also answers that match's rows. */
  async fetch(request) {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + 1000);
    const q = new URL(request.url).searchParams;
    if (q.has("exit_at")) return Response.json(this.readExitWindow(q.get("a"), q.get("b"), q.get("start"), q.get("exit_at")));
    return Response.json(q.has("a") ? this.read(q.get("a"), q.get("b"), q.get("start")) : []);
  }
}
