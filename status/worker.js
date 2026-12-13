// The status page: its own Cloudflare Worker with its own D1, so it stays up when the site does not (docs/OPERATIONS.md "Status page"). Every 5 minutes it reads the odds job's
// committed output, the site's data/meta.json and /api/live; the tips poll sends each source's read result to POST /beat. GET / is public, GET /admin asks for a password.
// Worker secrets (never in this file): SITE_URL, ADMIN_PASSWORD, BEAT_TOKEN. Variable (wrangler.jsonc): GITHUB_REPO. Without a secret, what needs it is closed or reads "Unknown".
import { evaluate, MIN } from "./checks.js";
import { adminPage, publicPage } from "./page.js";

const UA = "cricket-data-status/1"; // names itself: the site refuses anonymous scripts
const KEEP_MS = 30 * 24 * 60 * MIN;
const MAX_BEAT = 16_000;
const SOURCE = /^(telegram|twitter):[\w-]{1,40}$/;

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS tips_reads (key TEXT PRIMARY KEY, status TEXT NOT NULL, tried_at INTEGER NOT NULL, ok_at INTEGER, failing_since INTEGER, posts INTEGER)",
  "CREATE TABLE IF NOT EXISTS incidents (id INTEGER PRIMARY KEY, key TEXT NOT NULL, level TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER, detail TEXT)",
];

/** Constant-time string compare. */
const same = (a, b) => {
  const enc = new TextEncoder(), x = enc.encode(String(a)), y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
};

const basicPassword = (header) => {
  try {
    if (!/^Basic /i.test(header)) return "";
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
    return decoded.slice(decoded.indexOf(":") + 1);
  } catch { return ""; }
};

// no host or message from a failed read is kept, only what kind of failure it was
const failure = (e) => (e?.name === "TimeoutError" ? "Timed out" : /^HTTP \d{3}$/.test(e?.message) ? e.message : "Could not be read");

const html = (body, cache) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cache, "X-Robots-Tag": "noindex, nofollow" } });
const text = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export function createStatus({ fetchImpl = (...a) => globalThis.fetch(...a), now = () => Date.now() } = {}) {
  let ready = null;
  const database = async (env) => {
    ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { ready = null; throw e; });
    await ready;
    return env.DB;
  };

  const getJson = async (url, ms = 8000) => {
    const r = await fetchImpl(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };

  const readState = async (db) => {
    const got = await db.prepare("SELECT v FROM kv WHERE k = 'state'").first();
    try { return got ? JSON.parse(got.v) : null; } catch { return null; }
  };

  /** One round of checks. */
  async function tick(env, at = now()) {
    const db = await database(env);
    const site = String(env.SITE_URL || "").replace(/\/+$/, "");
    const [prices, meta, live, tips, was] = await Promise.all([
      getJson(`https://raw.githubusercontent.com/${env.GITHUB_REPO}/main/value_bets/out/value_bets_latest.json`).catch(() => null),
      site ? getJson(`${site}/data/meta.json`).then((m) => ({ meta: m }), (e) => ({ error: failure(e) })) : null,
      site ? getJson(`${site}/api/live`, 15000).then((body) => ({ body }), (e) => ({ error: failure(e) })) : null,
      db.prepare("SELECT * FROM tips_reads").all().then((r) => r.results),
      readState(db),
    ]);
    const { state, events } = evaluate({ prices, site: meta, live, tips }, was, at);
    const writes = events.map((e) =>
      e.type === "open" ? db.prepare("INSERT INTO incidents (key, level, started_at, detail) VALUES (?, ?, ?, ?)").bind(e.key, e.level, e.at, e.detail)
      : e.type === "worse" ? db.prepare("UPDATE incidents SET level = ? WHERE key = ? AND ended_at IS NULL").bind(e.level, e.key)
      : db.prepare("UPDATE incidents SET ended_at = ? WHERE key = ? AND ended_at IS NULL").bind(e.at, e.key));
    writes.push(db.prepare("INSERT INTO kv (k, v) VALUES ('state', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(JSON.stringify(state)));
    await db.batch(writes);
    return { state, events };
  }

  /** {tips: [{key: "telegram:name", status: "ok" | "off" | what failed, posts}]} from the poll. */
  async function beat(request, env) {
    const body = await request.text();
    if (body.length > MAX_BEAT) return text("too large", 413);
    let tips;
    try { tips = JSON.parse(body).tips; } catch { return text("not JSON", 400); }
    const good = (Array.isArray(tips) ? tips : []).slice(0, 40).filter((t) => SOURCE.test(t?.key));
    if (!good.length) return text("no sources", 400);
    const db = await database(env), at = now();
    await db.batch(good.map((t) => {
      const status = String(t.status || "").replace(/[^\w ]/g, "").slice(0, 40) || "failed", ok = status === "ok";
      return db.prepare(`INSERT INTO tips_reads (key, status, tried_at, ok_at, failing_since, posts) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET status = excluded.status, tried_at = excluded.tried_at, ok_at = COALESCE(excluded.ok_at, tips_reads.ok_at),
        failing_since = CASE WHEN excluded.failing_since IS NULL THEN NULL ELSE COALESCE(tips_reads.failing_since, excluded.failing_since) END, posts = excluded.posts`)
        .bind(t.key, status, at, ok ? at : null, ok || status === "off" ? null : at, Number.isInteger(t.posts) ? t.posts : null);
    }));
    return text("ok");
  }

  /** `keys`: which incidents to show, so that many feed incidents never push a public one off the list. */
  async function view(env, render, at, keys) {
    const db = await database(env);
    const [state, incidents] = await Promise.all([
      readState(db),
      db.prepare("SELECT key, level, started_at, ended_at, detail FROM incidents WHERE key LIKE ? AND (ended_at IS NULL OR ended_at > ?) ORDER BY started_at DESC LIMIT 100")
        .bind(keys, at - KEEP_MS).all().then((r) => r.results),
    ]);
    return render({ state, incidents }, at);
  }

  async function handle(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/beat") {
      if (!env.BEAT_TOKEN) return text("not found", 404);
      return same(request.headers.get("authorization") || "", `Bearer ${env.BEAT_TOKEN}`) ? beat(request, env) : text("unauthorized", 401);
    }
    if (request.method !== "GET") return text("not found", 404);
    if (pathname === "/") return html(await view(env, publicPage, now(), "c:%"), "public, max-age=30");
    if (pathname === "/admin" && env.ADMIN_PASSWORD) {
      if (!same(basicPassword(request.headers.get("authorization") || ""), env.ADMIN_PASSWORD)) return text("password needed", 401, { "WWW-Authenticate": 'Basic realm="status", charset="UTF-8"' });
      return html(await view(env, adminPage, now(), "%"), "no-store");
    }
    return text("not found", 404);
  }

  return {
    tick,
    async fetch(request, env) {
      try { return await handle(request, env); }
      catch (e) { console.error(`status: ${String(e?.message || e).slice(0, 160)}`); return text("status is unavailable", 500); }
    },
    scheduled(event, env, ctx) {
      const run = tick(env, Number(event?.scheduledTime) || now()).catch((e) => console.error(`status: check failed: ${String(e?.message || e).slice(0, 160)}`));
      ctx?.waitUntil?.(run);
      return run;
    },
  };
}

export default createStatus();
