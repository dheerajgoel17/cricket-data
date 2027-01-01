import { isUnpricedExit } from "@cricket/engine/tips-parse.js";
// GET /api/tips — tipster feed + tipster aggregates. Service role read (RLS blocks anon). Empty without SUPABASE_*.
// Query: tipster=, status=, source=, from=, to= (ISO times: posted in [from, to)), limit= (default 100, max 300). `first` is the earliest settled post, for the page's month filter; `curve` is the units of the last 100 settled tips (oldest first) of the tipster and window, whatever the status.
import { classifyTipIntent, isRecapPost } from "@cricket/engine/tips-parse.js";
import { addOnPositions, dedupeTips, tipsterAggregates } from "@cricket/engine/tips.js";
import { wireSync } from "@cricket/engine/wrap-node.js";
import { tipsterSetting } from "@cricket/engine/tipster-settings.js";
import { tipPosted } from "@cricket/engine/tip-label.js";

const UA = "cricket-props-hub-tips/0.1 (server)";
const FETCH_MS = 8000;
const CASHOUT_STATUSES = ["won", "lost", "push"];
const COPY_DAYS = 3;  // how far past a record window to look for the other copy of a pick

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
  const reviewedPrivate = Boolean(tipsterSetting(row?.tipster_key, "private_transcript")) && row?.text === "";
  if (row?.kind === "parlay") return row.status !== "unparseable";
  const auction = /^ipl_auction_(20\d{2})_(winning_bid|most_expensive)$/.exec(String(row?.market || ""));
  if (auction) {
    const [, season, kind] = auction;
    return row.kind === "fancy" && row.match_key === `IPL ${season} Player Auction` &&
      row.player_name && ["over", "under"].includes(row.side) &&
      (kind === "most_expensive" ? row.line === 0.5 : Number.isSafeInteger(row.line) && row.line > 0) &&
      row.status !== "unparseable";
  }
  const settled = ["won", "lost", "push", "void"].includes(row?.status);
  return ["prop", "fancy"].includes(row?.kind) && ["over", "under"].includes(row.side)
    && Number.isFinite(row.line) && row.status !== "unparseable"
    && (reviewedPrivate || classifyTipIntent(row.text, row) === "tip" || (settled && isRecapPost(row.text)));
}

function cashoutPositions(tips) {
  // A structured add-on links to an earlier entry. The same recorded close identifies one cash-out.
  const tradeParents = new Set(tips.filter((t) => t.trade_leg && t.parent_id).map((t) => t.parent_id));
  const closed = tips.filter((t) => CASHOUT_STATUSES.includes(t.status) && t.settled_at && t.match_key && Number.isFinite(t.pnl_u) &&
    (t.result_value === null || t.trade_leg || tradeParents.has(t.id)));
  const byId = new Map(closed.map((t) => [t.id, t]));
  const changes = new Map();
  for (const leg of tips) {
    if (leg.trade_leg && leg.parent_id && leg.status === "void" &&
        tips.some((parent) => parent.id === leg.parent_id && parent.tipster_key === leg.tipster_key && parent.status === "void")) {
      changes.set(leg.id, { status: "position_entry", pnl_u: null });
    }
  }
  for (const entry of closed) {
    if (entry.parent_id || !entry.id) continue;
    const legs = closed.filter((leg) => leg.parent_id === entry.id && leg.trade_leg && Number.isFinite(leg.pnl_u));
    if (!legs.length) continue;
    const pnl = Math.round((entry.pnl_u + legs.reduce((sum, leg) => sum + leg.pnl_u, 0)) * 10000) / 10000;
    changes.set(entry.id, { status: pnl > 0 ? "won" : pnl < 0 ? "lost" : "push", pnl_u: pnl });
    for (const leg of legs) changes.set(leg.id, { status: "position_entry", pnl_u: null });
  }
  for (const entry of closed) {
    if (entry.trade_leg) continue;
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
  const status = String(query.status || "");
  const textOnly = status === "unparseable";
  const inWindow = (t) => { const at = Date.parse(t.posted_at); return !Number.isFinite(at) || ((!from || at >= Date.parse(from)) && (!to || at < Date.parse(to))); };
  // The Text review filter is the one place unparseable rows are shown. Those rows may carry any kind (often none), so that query
  // must not repeat the structured-feed kind filter or isTip — either one filter drops the whole queue again.
  const qs = ["select=*,tipsters(avatar)", "order=posted_at.desc,id", "parent_id=is.null"];
  if (!textOnly) qs.push("kind=in.(prop,fancy,parlay)");
  if (query.tipster) qs.push(`tipster_key=eq.${encodeURIComponent(String(query.tipster))}`);
  const statusFilter = [...CASHOUT_STATUSES, "position_entry"].includes(status)
    ? "status=in.(won,lost,push)" : `status=eq.${encodeURIComponent(status)}`;
  if (from) qs.push(`posted_at=gte.${encodeURIComponent(from)}`);
  if (to) qs.push(`posted_at=lt.${encodeURIComponent(to)}`);
  qs.push(status ? statusFilter : "status=neq.unparseable");
  if (query.source === "telegram" || query.source === "twitter" || query.source === "sheet") {
    qs.push(`source=eq.${query.source}`);
  }

  const headers = { apikey: client.key, Authorization: `Bearer ${client.key}`, Accept: "application/json", "User-Agent": UA };
  const read = (path) => fetch(`${client.base}/rest/v1/${path}`, { headers, signal: AbortSignal.timeout(FETCH_MS) });
  // ?record=1&from=&to=: every settled tip of the window (and the open ones). A short public post note may accompany a pick; private transcripts stay hidden.
  if (String(query.record) === "1") {
    if (!from || !to) return empty({ error: "record needs from and to" });
    const cols = "id,parent_id,trade_leg,posted_at,created_at,source,start_utc,tipster_key,tipster_name,status,pnl_u,result_value,settled_at,match_key,kind,market,team,side,line,inn,player_id,player_name,stat,text,units,odds,action";
    // A sheet row and the channel post it repeats can be posted a day apart, so copies are counted once over a wider read and the window is cut afterwards.
    const edge = (iso, days) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();
    const win = `posted_at=gte.${encodeURIComponent(edge(from, -COPY_DAYS))}&posted_at=lt.${encodeURIComponent(edge(to, COPY_DAYS))}`;
    const rowsOf = async (filter) => {
      const rows = [];
      for (let offset = 0; offset < 10000; offset += 1000) {
        const r = await read(`tips?select=${cols}&${filter}&${win}&order=posted_at,id&limit=1000&offset=${offset}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const part = await r.json();
        if (!Array.isArray(part)) break;
        rows.push(...part);
        if (part.length < 1000) break;
      }
      return rows;
    };
    const [done, open, firstRow] = await Promise.all([
      rowsOf("status=in.(won,lost,push,void)"), rowsOf("status=eq.open&kind=in.(prop,fancy,parlay)"),
      read("tips?select=posted_at&status=in.(won,lost,push)&order=posted_at.asc&limit=1").then((r) => (r.ok ? r.json() : [])),
    ]);
    const settledTips = dedupeTips(done.filter(isTip));
    const positions = cashoutPositions(settledTips);
    const words = ({ text, url, tipsters: join, ...rest }) => { // eslint-disable-line no-unused-vars
      const note = tipsterSetting(rest.tipster_key, "private_transcript") ? "" : tipPosted({ ...rest, text });
      return note ? { ...rest, note } : rest;
    };
    return {
      asOf: new Date().toISOString(), tips: [], tipsters: [],
      record: settledTips.map((t) => (positions.has(t.id) ? { ...t, ...positions.get(t.id) } : t))
        .filter((t) => CASHOUT_STATUSES.includes(t.status) && Number.isFinite(t.pnl_u) && inWindow(t)).map(words),
      open: dedupeTips(open.filter(isTip)).filter(inWindow).map(words),
      first: Array.isArray(firstRow) && firstRow[0] ? firstRow[0].posted_at : "",
    };
  }
  // The wider record window covers linked entries even when only one fits on the feed page.
  const aggQs = "select=id,parent_id,trade_leg,posted_at,created_at,source,start_utc,tipster_key,tipster_name,status,pnl_u,result_value,settled_at,match_key,kind,market,team,side,line,inn,player_id,player_name,stat,text,units,odds,action&status=in.(won,lost,push,void)&order=posted_at.desc,id&limit=2000";
  const [ar, faces, ur] = await Promise.all([read(`tips?${aggQs}`), read("tipsters?select=tipster_key,avatar,sources"),
    read("tips?select=*,tipsters(avatar)&parent_id=not.is.null&order=posted_at.desc&limit=300")]);
  const settled = ar.ok ? await ar.json() : [];
  const graded = Array.isArray(settled) ? settled.filter(isTip) : [];
  const settledTips = dedupeTips(graded);  // one bet posted on two channels counts once
  const counted = new Set(settledTips.map((t) => t.id));
  const copies = new Set(graded.filter((t) => !counted.has(t.id)).map((t) => t.id));  // left out of the list too, whichever day its other copy is on
  const closes = cashoutPositions(settledTips);
  const closed = (t) => closes.has(t.id) ? { ...t, ...closes.get(t.id) } : t;
  const adds = addOnPositions(settledTips.map(closed));  // "0.5 More" is more on the same tip, not a second one
  const project = (t) => adds.has(t.id) ? { ...closed(t), ...adds.get(t.id) } : closed(t);
  const rawTips = [];
  const pageSize = Math.max(100, limit);
  for (let offset = 0; rawTips.length < limit; offset += pageSize) {
    const r = await read(`tips?${qs.join("&")}&limit=${pageSize}&offset=${offset}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rows = await r.json();
    if (!Array.isArray(rows)) break;
    const accept = textOnly ? (row) => row?.status === "unparseable" : isTip;
    rawTips.push(...rows.filter(accept).map(project).filter((t) => (!status || t.status === status) && inWindow(t)));
    if (rows.length < pageSize) break;
  }
  const withFace = (row) => {
    const { tipsters: join, ...rest } = row || {};
    // Private source attribution is public, but its original post and leg captions are not.
    if (tipsterSetting(rest.tipster_key, "private_transcript")) {
      delete rest.text;
      delete rest.url;
      if (Array.isArray(rest.legs)) rest.legs = rest.legs.map(({ text, url, ...leg }) => leg);
    }
    const avatar = join && typeof join === "object" ? String(join.avatar || "") : "";
    return avatar ? { ...rest, tipster_avatar: avatar } : rest;
  };
  // Keep the exit as an update to the original entry, not a second tip card.
  const updates = ur.ok ? await ur.json() : [];
  const settledById = new Map([...settledTips, ...rawTips.filter((t) => t.status === "unsettled")].map((tip) => [tip.id, tip]));
  const closedBy = new Map();
  // A verified loss removal is shown on its entry, so a follower never sees only the open position.
  const removedBy = new Map();
  const shownById = new Map(rawTips.map((tip) => [tip.id, tip]));
  for (const u of Array.isArray(updates) ? updates : []) {
    if (u.market === "loss_removal_evidence" && u.odds >= 1.01 && u.team && !removedBy.has(u.parent_id) &&
        shownById.get(u.parent_id)?.tipster_key === u.tipster_key) removedBy.set(u.parent_id, { loss_removed_team: u.team, loss_removed_odds: u.odds });
    if (["loss_removal_evidence", "loss_removal_review"].includes(u.market) || ["prop", "fancy", "parlay"].includes(u.kind)) continue;
    const parent = settledById.get(u.parent_id);
    if (parent?.status === "unsettled" && parent.tipster_key === u.tipster_key && parent.result_value == null && parent.pnl_u == null &&
        Date.parse(parent.settled_at) === Date.parse(u.posted_at) && u.odds == null && isUnpricedExit(u.text)) {
      closedBy.set(parent.id, { status: "exit", exit_odds: null, exit_how: "exit" });
      continue;
    }
    if (!parent || parent.result_value !== null || Date.parse(parent.settled_at) !== Date.parse(u.posted_at) ||
       !Number.isFinite(parent.pnl_u) || !(u.odds >= 1.01)) continue;
    const estimated = /\[Estimated exit price from (?:Fancy\.cash odds history|owner-provided odds history),/.test(u.text || "");
    closedBy.set(parent.id, { exit_odds: u.odds, exit_how: /green/i.test(u.text || "") ? "green" : "exit",
      ...(estimated ? { exit_price_estimated: true } : {}) });
  }
  const tips = dedupeTips(rawTips.filter((t) => !copies.has(t.id))).slice(0, limit).map((row) => ({ ...withFace(row), ...closedBy.get(row.id), ...removedBy.get(row.id) }));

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
    const source = sources.includes("twitter") ? "twitter"
      : sources.includes("telegram") ? "telegram"
      : sources.includes("sheet") ? "sheet" : "";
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
