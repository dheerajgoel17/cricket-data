// GET /api/tips — tipster feed + tipster aggregates. Service role read (RLS blocks anon). Empty without SUPABASE_*.
// Query: tipster=, status=, source=, from=, to= (ISO times: posted in [from, to)), limit= (default 100, max 300). `first` is the earliest settled post, for the page's month filter; `curve` is the units of the last 100 settled tips (oldest first) of the tipster and window, whatever the status.
import { classifyTipIntent } from "@cricket/engine/tips-parse.js";
import { dedupeTips, tipsterAggregates } from "@cricket/engine/tips.js";
import { wireSync } from "@cricket/engine/wrap-node.js";

const UA = "cricket-props-hub-tips/0.1 (server)";
const FETCH_MS = 8000;
const CASHOUT_STATUSES = ["won", "lost", "push"];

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

function isoOrNull(v) {
  const t = Date.parse(String(v || ""));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function isTip(row) {
  if (row?.kind === "parlay") return row.status !== "unparseable";
  return ["prop", "fancy"].includes(row?.kind) && ["over", "under"].includes(row.side)
    && Number.isFinite(row.line) && row.status !== "unparseable" && classifyTipIntent(row.text, row) === "tip";
}

function cashoutPositions(tips) {
  // A structured add-on links to an earlier entry. The same recorded close identifies one cash-out.
  const closed = tips.filter((t) => CASHOUT_STATUSES.includes(t.status) && t.result_value === null &&
    t.settled_at && t.match_key && Number.isFinite(t.pnl_u));
  const byId = new Map(closed.map((t) => [t.id, t]));
  const changes = new Map();
  for (const entry of closed) {
    const parent = byId.get(entry.parent_id);
    if (!parent || parent.id === entry.id || parent.parent_id || parent.tipster_key !== entry.tipster_key ||
        parent.settled_at !== entry.settled_at || parent.match_key !== entry.match_key ||
        parent.kind !== entry.kind || parent.market !== entry.market || parent.team !== entry.team ||
        parent.side !== entry.side || parent.line !== entry.line || parent.inn !== entry.inn ||
        parent.player_id !== entry.player_id || parent.player_name !== entry.player_name || parent.stat !== entry.stat) continue;
    const pnl = Math.round(((changes.get(parent.id)?.pnl_u ?? parent.pnl_u) + entry.pnl_u) * 10000) / 10000;
    changes.set(parent.id, { status: pnl > 0 ? "won" : pnl < 0 ? "lost" : "push", pnl_u: pnl });
    changes.set(entry.id, { status: "position_entry", pnl_u: null });
  }
  return changes;
}

export async function loadTips(query = {}, client = db()) {
  if (!client) return empty({ error: "tips feed is off" });
  const limit = clampLimit(query.limit);
  const from = isoOrNull(query.from), to = isoOrNull(query.to);
  const inWindow = (t) => { const at = Date.parse(t.posted_at); return !Number.isFinite(at) || ((!from || at >= Date.parse(from)) && (!to || at < Date.parse(to))); };
  const qs = ["select=*,tipsters(avatar)", "order=posted_at.desc,id", "kind=in.(prop,fancy,parlay)"];
  if (query.tipster) qs.push(`tipster_key=eq.${encodeURIComponent(String(query.tipster))}`);
  const status = String(query.status || "");
  const statusFilter = [...CASHOUT_STATUSES, "position_entry"].includes(status)
    ? "status=in.(won,lost,push)" : `status=eq.${encodeURIComponent(status)}`;
  if (from) qs.push(`posted_at=gte.${encodeURIComponent(from)}`);
  if (to) qs.push(`posted_at=lt.${encodeURIComponent(to)}`);
  qs.push(status ? statusFilter : "status=neq.unparseable");
  if (query.source === "telegram" || query.source === "twitter") qs.push(`source=eq.${query.source}`);

  const headers = { apikey: client.key, Authorization: `Bearer ${client.key}`, Accept: "application/json", "User-Agent": UA };
  const read = (path) => fetch(`${client.base}/rest/v1/${path}`, { headers, signal: AbortSignal.timeout(FETCH_MS) });
  // The wider record window covers linked entries even when only one fits on the feed page.
  const aggQs = "select=id,parent_id,posted_at,tipster_key,tipster_name,status,pnl_u,result_value,settled_at,match_key,kind,market,team,side,line,inn,player_id,player_name,stat,text,units,odds,action&status=in.(won,lost,push,void)&order=posted_at.desc,id&limit=2000";
  const [ar, faces, ur] = await Promise.all([read(`tips?${aggQs}`), read("tipsters?select=tipster_key,avatar,sources"),
    read("tips?select=*,tipsters(avatar)&parent_id=not.is.null&order=posted_at.desc&limit=300")]);
  const settled = ar.ok ? await ar.json() : [];
  const settledTips = dedupeTips(Array.isArray(settled) ? settled.filter(isTip) : []);  // one bet posted on two channels counts once
  const positions = cashoutPositions(settledTips);
  const project = (t) => positions.has(t.id) ? { ...t, ...positions.get(t.id) } : t;
  const rawTips = [];
  const pageSize = Math.max(100, limit);
  for (let offset = 0; rawTips.length < limit; offset += pageSize) {
    const r = await read(`tips?${qs.join("&")}&limit=${pageSize}&offset=${offset}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    if (!Array.isArray(rows)) break;
    rawTips.push(...rows.filter(isTip).map(project).filter((t) => (!status || t.status === status) && inWindow(t)));
    if (rows.length < pageSize) break;
  }
  const withFace = (row) => {
    const { tipsters: join, ...rest } = row || {};
    const avatar = join && typeof join === "object" ? String(join.avatar || "") : "";
    return avatar ? { ...rest, tipster_avatar: avatar } : rest;
  };
  // An exit or green-up the tipster posted is its own entry on the feed (with the result it locked in), and the pick it closed says how it was closed.
  const updates = ur.ok ? await ur.json() : [];
  const exits = (Array.isArray(updates) ? updates : []).filter((u) => !["prop", "fancy", "parlay"].includes(u.kind)).flatMap((u) => {
    const parent = settledTips.find((p) => p.id === u.parent_id);
    if (!parent || parent.result_value !== null || Date.parse(parent.settled_at) !== Date.parse(u.posted_at) || !Number.isFinite(parent.pnl_u) || !(u.odds >= 1.01)) return [];
    const how = /green/i.test(u.text || "") ? "green" : "exit";
    const { id, source, tipster_key, posted_at, text, url, odds, tipsters } = u;
    const { tipster_name } = parent;  // the update row only carries the tipster's key
    const { match_key, kind, market, team, side, line, inn, player_id, player_name, stat, action, units, pnl_u } = parent;
    return [{ entry: withFace({ id, source, tipster_key, tipster_name, posted_at, text, url, odds, tipsters, match_key, kind, market, team, side, line, inn, player_id,
      player_name, stat, action, units, pnl_u, status: "exit", exit_of: parent.id, exit_how: how }), parent: parent.id, odds, how }];
  });
  const closedBy = new Map(exits.map((e) => [e.parent, { exit_odds: e.odds, exit_how: e.how }]));
  const picks = dedupeTips(rawTips).slice(0, limit).map((row) => (closedBy.has(row.id) ? { ...withFace(row), ...closedBy.get(row.id) } : withFace(row)));
  const cutoff = picks.length >= limit ? Date.parse(picks[picks.length - 1].posted_at) : -Infinity;
  const extra = status ? [] : exits.map((e) => e.entry).filter((e) => inWindow(e) && Date.parse(e.posted_at) >= cutoff
    && (!query.tipster || e.tipster_key === String(query.tipster)) && (!["telegram", "twitter"].includes(query.source) || e.source === query.source));
  const tips = extra.length ? [...picks, ...extra].sort((a, b) => Date.parse(b.posted_at) - Date.parse(a.posted_at) || String(a.id).localeCompare(String(b.id))) : picks;

  const tipsterRows = faces.ok ? await faces.json() : [];
  const byKey = new Map((Array.isArray(tipsterRows) ? tipsterRows : []).map((t) => [t.tipster_key, t]));
  const inRecord = settledTips.map(project).filter(inWindow);
  // The curve is the record, not the list: the last 100 settled tips of the chosen tipster and window, whatever status the feed is showing.
  const curve = inRecord
    .filter((t) => ["won", "lost", "push"].includes(t.status) && Number.isFinite(t.pnl_u) && (!query.tipster || t.tipster_key === String(query.tipster)))
    .sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at))
    .slice(-100).map((t) => t.pnl_u);
  const tipsters = tipsterAggregates(inRecord).map((a) => {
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
    curve,
    first: settledTips.map((t) => t.posted_at).filter(Boolean).sort()[0] || "",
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
