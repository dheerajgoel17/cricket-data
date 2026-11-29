// GET /api/tips — tipster feed + tipster aggregates. Service role read (RLS blocks anon). Empty without SUPABASE_*.
// Query: tipster=, status=, source=, limit= (default 100, max 300).
import { classifyTipIntent } from "@cricket/engine/tips-parse.js";
import { tipsterAggregates } from "@cricket/engine/tips.js";
import { wireSync } from "@cricket/engine/wrap-node.js";

const UA = "cricket-props-hub-tips/0.1 (server)";
const FETCH_MS = 8000;

function empty(extra = {}) {
  return { asOf: new Date().toISOString(), tips: [], tipsters: [], ...extra };
}

function db() {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = String(process.env.SUPABASE_SERVICE_KEY || "").trim();
  return base && key ? { base, key } : null;
}

function clampLimit(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x < 1) return 100;
  return Math.min(300, Math.floor(x));
}

function isTip(row) {
  return ["prop", "fancy"].includes(row?.kind) && ["over", "under"].includes(row.side)
    && Number.isFinite(row.line) && row.status !== "unparseable" && classifyTipIntent(row.text, row) === "tip";
}

export async function loadTips(query = {}, client = db()) {
  if (!client) return empty({ error: "tips feed is off" });
  const limit = clampLimit(query.limit);
  const qs = ["select=*,tipsters(avatar)", "order=posted_at.desc,id", "kind=in.(prop,fancy)"];
  if (query.tipster) qs.push(`tipster_key=eq.${encodeURIComponent(String(query.tipster))}`);
  qs.push(query.status ? `status=eq.${encodeURIComponent(String(query.status))}` : "status=neq.unparseable");
  if (query.source === "telegram" || query.source === "twitter") qs.push(`source=eq.${query.source}`);

  const headers = { apikey: client.key, Authorization: `Bearer ${client.key}`, Accept: "application/json", "User-Agent": UA };
  const rawTips = [];
  const pageSize = Math.max(100, limit);
  for (let offset = 0; rawTips.length < limit; offset += pageSize) {
    const r = await fetch(`${client.base}/rest/v1/tips?${qs.join("&")}&limit=${pageSize}&offset=${offset}`, {
      headers, signal: AbortSignal.timeout(FETCH_MS),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    if (!Array.isArray(rows)) break;
    rawTips.push(...rows.filter(isTip));
    if (rows.length < pageSize) break;
  }
  const tips = rawTips.slice(0, limit).map((row) => {
    const { tipsters: join, ...rest } = row || {};
    const avatar = join && typeof join === "object" ? String(join.avatar || "") : "";
    return avatar ? { ...rest, tipster_avatar: avatar } : rest;
  });

  // Aggregates over recent settled tips for the same tipsters (wider window).
  const aggQs = "select=tipster_key,tipster_name,status,pnl_u,kind,side,line,text&status=in.(won,lost,push,void)&order=posted_at.desc&limit=2000";
  const ar = await fetch(`${client.base}/rest/v1/tips?${aggQs}`, {
    headers: { apikey: client.key, Authorization: `Bearer ${client.key}`, Accept: "application/json", "User-Agent": UA },
    signal: AbortSignal.timeout(FETCH_MS),
  });
  const settled = ar.ok ? await ar.json() : [];
  const faces = await fetch(`${client.base}/rest/v1/tipsters?select=tipster_key,avatar,sources`, {
    headers: { apikey: client.key, Authorization: `Bearer ${client.key}`, Accept: "application/json", "User-Agent": UA },
    signal: AbortSignal.timeout(FETCH_MS),
  });
  const tipsterRows = faces.ok ? await faces.json() : [];
  const byKey = new Map((Array.isArray(tipsterRows) ? tipsterRows : []).map((t) => [t.tipster_key, t]));
  const tipsters = tipsterAggregates(Array.isArray(settled) ? settled.filter(isTip) : []).map((a) => {
    const meta = byKey.get(a.tipster_key);
    if (!meta) return a;
    const sources = Array.isArray(meta.sources) ? meta.sources : [];
    const source = sources.includes("twitter") ? "twitter" : sources.includes("telegram") ? "telegram" : "";
    return { ...a, avatar: meta.avatar || "", source };
  });
  return {
    asOf: new Date().toISOString(),
    tips,
    tipsters,
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
  if (req.method !== "GET") return res.status(405).json({ error: "GET only" });
  try {
    const body = await loadTips(req.query || {});
    return res.status(200).json(wireSync(body, process.env.DATA_WRAP_KEY));
  } catch (e) {
    const msg = e.name === "TimeoutError" ? "timeout" : String(e.message || "unavailable").slice(0, 80);
    return res.status(502).json(wireSync(empty({ error: msg }), process.env.DATA_WRAP_KEY));
  }
}
