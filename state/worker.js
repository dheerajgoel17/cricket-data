// The match-state writer, as a Cloudflare Worker on a one-minute Cron Trigger (GitHub's own cron slips by minutes and cannot be relied on). Each run reads the live feed with the
// same code the site uses (site/packages/engine/feed.js) and writes the match-state table through apply_match_state (site/packages/engine/state-sync.js).
// Worker secrets (never in this file): LIVE_SOURCE_BASE, SUPABASE_URL, SUPABASE_ANON_KEY (the public key) and STATE_WRITE_TOKEN (a random token; the database stores only its hash).
// The same run also posts the channel alerts (site/packages/engine/alert-post.js) when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set (optional SITE_URL adds a link); without them it posts nothing.
import { postAlerts } from "../site/packages/engine/alert-post.js";
import { FANCY_ALERTS_URL, NEW_ALERTS_URL } from "../site/packages/engine/alerts.js";
import { createFeed } from "../site/packages/engine/feed.js";
import { NO_IDENTITY } from "../site/packages/engine/identity.js";
import { syncState } from "../site/packages/engine/state-sync.js";

const UA = "Mozilla/5.0 (compatible; cricket-props-hub/0.2; +https://github.com/dheerajgoel17/cricket-data)";
const HTML_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const FETCH_MS = 8000;

const get = (ua, accept) => async (url, as) => {
  const r = await fetch(url, { headers: { "user-agent": ua, accept }, signal: AbortSignal.timeout(FETCH_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return as === "json" ? r.json() : r.text();
};
const json = get(UA, "application/json"), text = get(UA, "*/*"), html = get(HTML_UA, "text/html");

/** What to do with the alerts: "post" (the schedule; only with the bot token and the channel set), "preview" (build the messages that would go out, send and mark nothing; needs no bot) or "off". */
export const alertMode = (env, want = "post") => (want === "preview" ? "preview" : want === "post" && env?.TELEGRAM_BOT_TOKEN && env?.TELEGRAM_CHAT_ID ? "post" : "off");

// CPU: a run used to build a fresh feed, so every minute re-read and re-parsed every match page (a finished match is only due every 10 minutes, an upcoming one every 2) and matched every
// book line to every match, ending past the plan's CPU limit ("Exceeded CPU Time Limits"). The feed now lives as long as the isolate (its page cache keeps those intervals), a cold run reads at
// most `STATE_READ_BUDGET` matches (live ones always; the rest roll over to the next minutes), and the per-line settling is only done when the alerts will read it.
// Requests: the free plan allows 50 a run, and reading every live match each run went past it on a busy day, so the database write was refused and nothing was written. A run now asks
// for at most `STATE_MAX_CARDS` matches, two pages each (the match sheet is not needed here), and takes the live ones in turn; 16 leaves room for the table and the alerts.
const READ_BUDGET = 24, MAX_CARDS = 16;
const feeds = new Map();
export const resetFeeds = () => feeds.clear();
function feedFor(env, base, settle) {
  const k = `${base}|${settle}`;
  if (!feeds.has(k)) feeds.set(k, createFeed({ base: () => base, getJson: (u) => json(u, "json"), getText: (u) => text(u), getHtml: (u) => html(u), loadIdentity: async () => NO_IDENTITY, cardBudgetMs: Infinity, shareInflight: false, readBudget: Number(env.STATE_READ_BUDGET) || READ_BUDGET, maxCards: Number(env.STATE_MAX_CARDS) || MAX_CARDS, details: false, settle }));
  return feeds.get(k);
}

/** The site Worker already collects the feed for its visitors: with its object bound (`SNAPSHOTS`) the writer reads that answer and asks the source nothing. Null when it cannot. */
async function fromSite(env) {
  if (!env.SNAPSHOTS) return null;
  try {
    const r = await env.SNAPSHOTS.getByName("/api/live").fetch("https://live.invalid/api/live");
    const doc = r.ok ? await r.json() : null;
    return doc?.matches?.length ? doc.matches : null; // a wrapped or failed body has no matches: collect here instead
  } catch { return null; }
}

export async function run(env, { alerts = "post" } = {}) {
  for (const k of ["LIVE_SOURCE_BASE", "SUPABASE_URL", "SUPABASE_ANON_KEY", "STATE_WRITE_TOKEN"]) if (!env?.[k]) throw new Error(`${k} is not set`);
  const base = String(env.LIVE_SOURCE_BASE).replace(/\/+$/, ""), mode = alertMode(env, alerts);
  const shared = mode === "off" ? await fromSite(env) : null; // the alerts need the books file a feed of our own settled against
  const feed = shared ? null : feedFor(env, base, mode !== "off");
  const matches = shared || (await feed.snapshot()).matches;
  const db = { base: String(env.SUPABASE_URL).replace(/\/+$/, ""), key: env.SUPABASE_ANON_KEY, token: env.STATE_WRITE_TOKEN };
  // the two are independent: a Telegram or alert-file problem never stops the state table, and the other way round
  const [state, posted] = await Promise.allSettled([
    syncState({ matches, ...db }),
    mode === "off" ? Promise.resolve({ off: true }) : Promise.all([NEW_ALERTS_URL, FANCY_ALERTS_URL].map((u) => json(u, "json").catch(() => ({})))).then(([propsDoc, fancyDoc]) =>
      postAlerts({ matches, booksDoc: feed.books() || {}, propsDoc, fancyDoc, telegram: { token: env.TELEGRAM_BOT_TOKEN, chat: env.TELEGRAM_CHAT_ID }, db, siteUrl: env.SITE_URL || "", mode })),
  ]);
  if (state.status === "rejected") throw state.reason;
  return { ...state.value, from: shared ? "site" : "source", alerts: posted.status === "fulfilled" ? posted.value : { error: String(posted.reason?.message || posted.reason).slice(0, 120) } };
}

/** Constant-time string compare (the manual trigger below is guarded by the write token). */
const same = (a, b) => {
  const enc = new TextEncoder(), x = enc.encode(String(a)), y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
};

export default {
  /**
   * By hand: GET with the header x-state-key equal to the write token runs one sync now and says what happened (for checking and for an uptime monitor). Anything else is a 404.
   * The alerts are only previewed (the messages that would go out are in the answer, nothing is sent or marked); `?alerts=post` sends them now, `?alerts=off` skips them.
   */
  async fetch(request, env) {
    if (!env?.STATE_WRITE_TOKEN || !same(request.headers.get("x-state-key") || "", env.STATE_WRITE_TOKEN)) return new Response("not found", { status: 404 });
    const t0 = Date.now(), want = new URL(request.url).searchParams.get("alerts") || "preview";
    try { return Response.json({ ok: true, ms: Date.now() - t0, ...(await run(env, { alerts: want })) }); }
    catch (e) { return Response.json({ ok: false, ms: Date.now() - t0, error: String(e.message || e).slice(0, 160) }, { status: 500 }); }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env).then((out) => console.log(JSON.stringify({ ok: true, ...out })), (e) => { console.error(`match-state run failed: ${String(e.message || e).slice(0, 120)}`); throw e; }));
  },
};
