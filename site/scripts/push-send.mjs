// Sends the app's push notifications (Firebase Cloud Messaging, HTTP v1). Run by .github/workflows/push.yml every minute; docs/OPERATIONS.md "App notifications".
// What to say is engine/push.js, from the book file in this checkout and the site's /api/live and fixtures.json; the devices and what each has been told are in Supabase.
//   SUPABASE_URL, SUPABASE_SERVICE_KEY, SITE_URL, FCM_SERVICE_ACCOUNT (the service account's JSON), DATA_WRAP_KEY (if the site wraps its data)
//   node scripts/push-send.mjs [--lines ../value_bets/out/book_lines.json] [--dry-run]
// Tokens, keys and message text are never logged: only counts.
import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { unwrapJson } from "../api/load-data.js";
import { alertsFor, comingLines, isQuiet, lateMarks, messagesFor } from "../packages/engine/push.js";

export const MAX_PER_RUN = 3, MAX_PER_DAY = 40;
/** The day cap for a phone that picked events on a match: two T20s of wickets alone pass the ordinary one. */
export const MAX_PER_DAY_EVENTS = 300;
/** A device that has not opened the app for this long is forgotten (the app registers again each week it is used). */
export const STALE_DAYS = 120;
const KEEP_SENT_DAYS = 30, PAGE = 1000, UA = "cricket-props-hub-push/0.1 (server)";
const TTL_S = { match_start: 3600, line_moves: 6 * 3600, saved_lines: 6 * 3600, results: 24 * 3600, match_events: 15 * 60 };
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");

/** fetch for calls that are safe to repeat (reads, deletes, the sign-in): one dropped connection must not fail the run.
 * Never for a claim or a send, where a repeat could lose or double a message. */
export async function retrying(url, init = {}, { fetchImpl = fetch, tries = 3, wait = 1000, timeout = 20_000 } = {}) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeout) });
      if (r.status < 500 || i >= tries) return r;
    } catch (e) {
      if (i >= tries) throw e;
    }
    await new Promise((done) => setTimeout(done, wait * i));
  }
}

/** An OAuth access token for FCM from the service account's key (a signed JWT exchanged at the account's token address). */
export async function accessToken(account, { fetchImpl = fetch, now = Date.now() } = {}) {
  const iat = Math.floor(now / 1000), uri = account.token_uri || "https://oauth2.googleapis.com/token";
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: uri, iat, exp: iat + 3600 })}`;
  const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(account.private_key, "base64url")}`;
  const r = await retrying(uri, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString() }, { fetchImpl });
  if (!r.ok) throw new Error(`FCM sign-in failed: HTTP ${r.status}`);
  return (await r.json()).access_token;
}

/** A data-only message: the app's notification library draws it, on the category's channel, and hands `body` back on a tap. */
export function fcmMessage(token, m) {
  return { message: { token, android: { priority: "HIGH", ttl: `${TTL_S[m.category] || 3600}s` }, data: { title: m.title, message: m.body, channelId: m.category, tag: m.tag, body: JSON.stringify({ url: m.path, category: m.category }) } } };
}

/** "ok", "gone" (the token will never work again: forget the device) or "retry". Throws when the whole run cannot send (the account is refused). */
export async function sendOne({ project, bearer, fetchImpl = fetch }, token, m) {
  const r = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, { method: "POST", headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" }, body: JSON.stringify(fcmMessage(token, m)), signal: AbortSignal.timeout(10_000) });
  if (r.ok) return "ok";
  const err = (await r.json().catch(() => null))?.error || {};
  const code = (err.details || []).map((d) => d.errorCode).find(Boolean) || "";
  if (code === "UNREGISTERED" || code === "SENDER_ID_MISMATCH" || r.status === 404 || (r.status === 400 && /registration token/i.test(err.message || ""))) return "gone";
  if (r.status === 401 || r.status === 403) throw new Error(`FCM refused the account: HTTP ${r.status}`);
  return "retry";
}

export function database({ base, key, fetchImpl = fetch, wait }) {
  const call = async (path, init = {}) => {
    const url = `${base}/rest/v1/${path}`, req = { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": UA, ...init.headers } };
    const r = init.method === "POST" ? await fetchImpl(url, { ...req, signal: AbortSignal.timeout(20_000) }) : await retrying(url, req, { fetchImpl, wait });
    if (!r.ok) throw new Error(`database HTTP ${r.status}`);
    return r;
  };
  const del = (path) => call(path, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  const before = (days, now) => new Date(now - days * 864e5).toISOString();
  return {
    async devices() {
      const out = [];
      for (let from = 0; ; from += PAGE) {
        const rows = await (await call(`push_devices?select=id,token,prefs,quiet_from,quiet_to,watch&order=id&limit=${PAGE}&offset=${from}`)).json();
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    },
    /** How many facts the device has been told in the last day. */
    async told(id, now, cap = MAX_PER_DAY) { return (await (await call(`push_sent?select=key&device=eq.${id}&key=not.like.mark*&sent_at=gte.${before(1, now)}&limit=${cap}`)).json()).length; },
    /** Marks the keys as told and returns the ones that were new, in one statement, so two runs cannot both send one. */
    async claim(id, keys) {
      const r = await call("push_sent?on_conflict=device,key&select=key", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(keys.map((k) => ({ device: id, key: k }))) });
      return new Set((await r.json()).map((x) => x.key));
    },
    release: (id, keys) => del(`push_sent?device=eq.${id}&key=in.(${encodeURIComponent(keys.map((k) => `"${k.replace(/["\\]/g, "")}"`).join(","))})`),
    forget: (id) => del(`push_devices?id=eq.${id}`),
    async prune(now) { await del(`push_sent?sent_at=lt.${before(KEEP_SENT_DAYS, now)}`); await del(`push_devices?updated_at=lt.${before(STALE_DAYS, now)}`); },
  };
}

/** One run over every device. `db` and `send` are passed in so a test can watch them; with `dryRun` nothing is claimed, sent or removed. */
export async function run({ db, send, doc, live, fixtures, now = Date.now(), dryRun = false }) {
  const coming = comingLines(doc, now), stats = { devices: 0, messages: 0, sent: 0, failed: 0, removed: 0, quiet: 0 };
  if (!dryRun) await db.prune(now);
  for (const d of await db.devices()) {
    stats.devices++;
    // quiet hours hold everything back unclaimed: what is still true when they end is told then
    if (isQuiet(d.quiet_from, d.quiet_to, now)) { stats.quiet++; continue; }
    let items = alertsFor(d, { coming, doc, live, fixtures, now });
    const marks = dryRun ? [] : lateMarks(d, { live, fixtures });
    if (marks.length) {
      // a mark claimed for the first time: what is already true of that match and event is claimed too, and not sent
      const first = await db.claim(d.id, marks.map((m) => m.key));
      const was = marks.filter((m) => first.has(m.key));
      const old = items.filter((i) => was.some((m) => m.group === i.group && m.kind === i.kind));
      if (old.length) await db.claim(d.id, old.map((i) => i.key));
      items = items.filter((i) => !old.includes(i));
    }
    if (!items.length) continue;
    if (dryRun) { stats.messages += Math.min(MAX_PER_RUN, messagesFor(items).length); continue; }
    const cap = d.watch?.events ? MAX_PER_DAY_EVENTS : MAX_PER_DAY;
    let room = cap - (await db.told(d.id, now, cap)), posted = 0;
    // one group (category and match) at a time, so nothing is claimed that this run will not send
    for (const group of messagesFor(items)) {
      if (posted >= MAX_PER_RUN || room <= 0) break;
      const fresh = await db.claim(d.id, group.keys);
      if (!fresh.size) continue;
      const [message] = messagesFor(items.filter((i) => fresh.has(i.key) && group.keys.includes(i.key)));
      stats.messages++; posted++; room -= fresh.size;
      let result;
      try { result = await send(d.token, message); } catch (e) { await db.release(d.id, [...fresh]); throw e; }
      if (result === "ok") stats.sent++;
      else if (result === "gone") { await db.forget(d.id); stats.removed++; break; }
      else { await db.release(d.id, [...fresh]); stats.failed++; }
    }
  }
  return stats;
}

async function siteJson(site, path, secret) {
  const r = await retrying(`${site}${path}`, { headers: { "User-Agent": UA, Accept: "application/json", ...(secret ? { "x-cd-k": secret } : {}) } }, { timeout: 30_000 });
  if (!r.ok) throw new Error(`site ${path} HTTP ${r.status}`);
  return unwrapJson(await r.json(), secret);
}

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const env = (k) => String(process.env[k] || "").trim();
  const base = env("SUPABASE_URL").replace(/\/+$/, ""), key = env("SUPABASE_SERVICE_KEY"), site = env("SITE_URL").replace(/\/+$/, ""), secret = env("DATA_WRAP_KEY"), dryRun = process.argv.includes("--dry-run");
  if (!base || !key || !site || (!env("FCM_SERVICE_ACCOUNT") && !dryRun)) { console.log("push: not configured, skipping"); return; }
  const doc = JSON.parse(await readFile(arg("lines") || new URL("../../value_bets/out/book_lines.json", import.meta.url), "utf8"));
  const [live, fixtures] = await Promise.all([siteJson(site, "/api/live", secret), siteJson(site, "/data/fixtures.json", secret).catch(() => [])]);
  let send = null;
  if (!dryRun) {
    let account;
    try { account = JSON.parse(env("FCM_SERVICE_ACCOUNT")); } catch { throw new Error("FCM_SERVICE_ACCOUNT is not JSON"); } // the parser's own message would quote the key
    const ctx = { project: account.project_id, bearer: await accessToken(account) };
    send = (token, m) => sendOne(ctx, token, m);
  }
  const stats = await run({ db: database({ base, key }), send, doc, live: live?.matches || [], fixtures: Array.isArray(fixtures) ? fixtures : [], dryRun });
  console.log(`push${dryRun ? " (dry run)" : ""}: ${JSON.stringify(stats)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().then(() => process.exit(0), (e) => { console.error(`push failed: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ""}`); process.exit(1); });
