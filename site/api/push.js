// POST /api/push — the app registers its push token with its notification switches and saved lines, or removes itself. {action: "register" | "remove", token, secret, ...}.
// It cannot send anything and never returns a stored value: the answer is {ok} or an error word. A row can only be changed or removed by whoever holds the device's own secret.
// Rate limited per address and capped in total. Off (503) until SUPABASE_URL and SUPABASE_SERVICE_KEY are set. Sending is scripts/push-send.mjs.
import { createHash, timingSafeEqual } from "node:crypto";
import { cleanRegistration } from "@cricket/engine/push.js";

export const MAX_BODY = 32_768, MAX_DEVICES = 20_000, PER_MINUTE = 20;
const UA = "cricket-props-hub-push/0.1 (server)";
const hits = new Map();

function limited(ip, now = Date.now()) {
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 4000) hits.clear();
  return arr.length > PER_MINUTE;
}

const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  res.setHeader("Cache-Control", "no-store");
  const out = (status, body) => res.status(status).json(body);
  if (req.method !== "POST") return out(405, { error: "POST only" });
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  if (limited(ip)) return out(429, { error: "rate limit" });
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), key = String(process.env.SUPABASE_SERVICE_KEY || "").trim();
  if (!base || !key) return out(503, { error: "not configured" });
  let body = req.body;
  try {
    if (typeof body === "string") body = body.length <= MAX_BODY ? JSON.parse(body) : null;
    else if (JSON.stringify(body ?? null).length > MAX_BODY) body = null;
  } catch { body = null; }
  const remove = body?.action === "remove";
  // a removal needs only the token and the secret; the rest of the check is shared so both refuse the same junk
  const reg = body && (remove || body.action === "register") ? cleanRegistration(remove ? { token: body.token, secret: body.secret, platform: "android", prefs: { match_start: false, saved_lines: false, line_moves: false, results: false } } : body) : null;
  if (!reg) return out(400, { error: "bad request" });
  const id = sha(reg.token), secretHash = sha(reg.secret);
  const db = async (path, init = {}) => {
    const r = await fetchImpl(`${base}/rest/v1/${path}`, { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", "User-Agent": UA, ...init.headers }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  };
  try {
    const [row] = await (await db(`push_devices?id=eq.${id}&select=secret_hash`)).json();
    if (row && !same(row.secret_hash, secretHash)) return out(403, { error: "refused" });
    if (remove) {
      if (row) await db(`push_devices?id=eq.${id}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      return out(200, { ok: true });
    }
    if (!row) {
      const count = Number((await db("push_devices?select=id&limit=1", { headers: { Prefer: "count=exact" } })).headers.get("content-range")?.split("/")[1]);
      if (count >= MAX_DEVICES) return out(503, { error: "full" });
    }
    const { token, platform, prefs, quiet_from, quiet_to, watch } = reg;
    await db("push_devices?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify([{ id, token, secret_hash: secretHash, platform, prefs, quiet_from, quiet_to, watch, updated_at: new Date().toISOString() }]) });
    return out(200, { ok: true });
  } catch (e) {
    console.error(`push: ${String(e?.message || e).slice(0, 80)}`); // never the token or the body
    return out(502, { error: "unavailable" });
  }
}
