// POST /api/tips-ingest — token-gated upsert of tipster tips (pollers / manual). Idempotent on tip id.
// Authorization: Bearer <TIPS_INGEST_TOKEN>. Off (503) until the token is set. Service role writes to tipsters + tips.
import { timingSafeEqual } from "node:crypto";
import { parseTipText } from "@cricket/engine/tips-parse.js";
import { normalizeIngestTip } from "@cricket/engine/tips.js";

const UA = "cricket-props-hub-tips-ingest/0.1 (server)";

export function keyOk(given, want) {
  const a = Buffer.from(String(given || "")), b = Buffer.from(String(want || ""));
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** Cloudflare Worker shim only has res.status().json() — never res.end / statusCode. */
function fail(res, code, msg) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.status(code).json({ error: msg });
}

function sb() {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_KEY || "").trim();
  return base && key ? { base, key } : null;
}

async function upsertTipster(db, tip, avatar = "") {
  const now = new Date().toISOString();
  const row = {
    tipster_key: tip.tipster_key,
    name: tip.tipster_name,
    sources: [tip.source],
    last_seen_at: now,
  };
  const face = String(avatar || "").trim().slice(0, 500);
  if (face) row.avatar = face;
  const r = await fetch(`${db.base}/rest/v1/tipsters?on_conflict=tipster_key`, {
    method: "POST",
    headers: {
      apikey: db.key,
      Authorization: `Bearer ${db.key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
      "User-Agent": UA,
    },
    body: JSON.stringify(row),
  });
  if (!r.ok) throw new Error(`tipster upsert HTTP ${r.status}`);
}

async function upsertTip(db, tip) {
  const now = new Date().toISOString();
  const body = { ...tip, updated_at: now };
  const r = await fetch(`${db.base}/rest/v1/tips?on_conflict=id`, {
    method: "POST",
    headers: {
      apikey: db.key,
      Authorization: `Bearer ${db.key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
      "User-Agent": UA,
    },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`tip upsert HTTP ${r.status}: ${t.slice(0, 120)}`);
  }
}

function one(raw) {
  const parsed = raw?.pick || parseTipText(raw?.text || "");
  return normalizeIngestTip(raw, parsed);
}

export async function ingestTips(items, db = sb()) {
  if (!db) return { error: "tips ingest is off", status: 503 };
  const list = Array.isArray(items) ? items : items ? [items] : [];
  if (!list.length) return { error: "body must be a tip or { tips: [] }", status: 400 };
  const accepted = [];
  const rejected = [];
  const skipped = [];
  for (const raw of list) {
    const out = one(raw);
    if (out.skip) {
      skipped.push({ id: raw?.id, intent: out.intent });
      continue;
    }
    if (out.error || !out.tip) {
      rejected.push({ id: raw?.id, error: out.error || "invalid" });
      continue;
    }
    // Do not store unparseable commentary as open tips — still accept structured unparseable only if caller forced pick.
    if (out.tip.status === "unparseable" && !raw?.pick) {
      skipped.push({ id: raw?.id, intent: "unparseable" });
      continue;
    }
    await upsertTipster(db, out.tip, raw?.avatar || raw?.tipster_avatar || "");
    await upsertTip(db, out.tip);
    accepted.push(out.tip.id);
  }
  return { ok: true, accepted, rejected, skipped, status: 200 };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return fail(res, 405, "POST only");
  const want = (process.env.TIPS_INGEST_TOKEN || "").trim();
  if (!want) return fail(res, 503, "tips ingest is off");
  const bearer = /^Bearer\s+(.+)$/i.exec(String(req.headers?.authorization || ""))?.[1];
  if (!keyOk(bearer, want)) return fail(res, 401, "bad key");
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { return fail(res, 400, "invalid json"); }
  }
  const items = Array.isArray(body?.tips) ? body.tips : Array.isArray(body) ? body : body;
  try {
    const out = await ingestTips(items);
    if (out.error) return res.status(out.status || 400).json({ error: out.error, rejected: out.rejected, skipped: out.skipped });
    return res.status(200).json({ ok: true, accepted: out.accepted, rejected: out.rejected, skipped: out.skipped });
  } catch (e) {
    return fail(res, 502, String(e.message || "upsert failed").slice(0, 160));
  }
}
