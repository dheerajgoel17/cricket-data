// POST /api/tips-ingest — token-gated upsert of tipster tips (pollers / manual). Idempotent on tip id.
// Authorization: Bearer <TIPS_INGEST_TOKEN>. Off (503) until the token is set. Service role writes to tipsters + tips.
// Batches tipster + tip upserts (one request each) so Cloudflare Worker subrequest limits are not blown on backfills.
import { timingSafeEqual } from "node:crypto";
import { cashoutOdds, exitSelection, extractOdds, isExitAdvice, isPositionUpdate, isUnpricedExit, lossRemoval, parseTipText, profitShift, tipMarketText } from "@cricket/engine/tips-parse.js";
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

async function upsertRows(db, table, rows, onConflict, resolution = "merge-duplicates") {
  if (!rows.length) return;
  const r = await fetch(`${db.base}/rest/v1/${table}?on_conflict=${onConflict}`, {
    method: "POST",
    headers: {
      apikey: db.key,
      Authorization: `Bearer ${db.key}`,
      "Content-Type": "application/json",
      Prefer: `resolution=${resolution},return=minimal`,
      "User-Agent": UA,
    },
    body: JSON.stringify(rows),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`${table} upsert HTTP ${r.status}: ${t.slice(0, 160)}`);
  }
}

function cashoutRow({ id, source, tipster_key, posted_at, text, url, odds }, parent_id = null) {
  return { id, source, tipster_key, posted_at, text, url, odds, parent_id, status: "unsettled" };
}

/** An exit posted as a quote has no reply link ("Exited @ 4.2" above the quoted "NZ Backed @ 4.3"): the tipster's own earlier entry that the quoted lines read as, or "". */
async function quotedParent(db, update) {
  const fold = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const priced = (pick) => (pick?.intent === "tip" && pick.odds ? pick : null);
  // A quoted entry can carry chatter after its price ("INDIA LAID AT 1.44 2 STAKES Got the start..."), so the line cut at that price is read too.
  const quoted = update.text.split("\n").slice(1).map((line) => line.trim().replace(/\s+take your predictions\b.*$/i, ""))
    .map((line) => priced(parseTipText(line)) || priced(parseTipText(/^.*?(?:\bat\b|@)\s*\d+(?:\.\d+)?/i.exec(line)?.[0] || ""))).find(Boolean);
  if (!quoted || !Number.isFinite(Date.parse(update.posted_at))) return "";
  const since = new Date(Date.parse(update.posted_at) - 4 * 86400000).toISOString();
  const query = new URLSearchParams({ tipster_key: `eq.${update.tipster_key}`, source: `eq.${update.source}`, kind: "in.(prop,fancy)", parent_id: "is.null",
    posted_at: `lt.${new Date(update.posted_at).toISOString()}`, status: "in.(open,unsettled)", order: "posted_at.desc", limit: "30",
    select: "id,market,team,player_name,stat,side,line,odds,action,posted_at" });
  query.append("posted_at", `gte.${since}`);
  const r = await fetch(`${db.base}/rest/v1/tips?${query}`, { headers: { apikey: db.key, Authorization: `Bearer ${db.key}` } });
  if (!r.ok) throw new Error(`read quoted entry HTTP ${r.status}`);
  const rows = (await r.json()).filter((row) => row.market === (quoted.market || "") && row.side === quoted.side && row.line === quoted.line && row.odds === quoted.odds
    && (row.action || "back") === (quoted.action || "back") && fold(row.team) === fold(quoted.team) && fold(row.player_name) === fold(quoted.player_name));
  return rows[0]?.id || "";
}

/** What a trade risks: a lay's liability where it is stored (a later stake fix can leave units behind), else its units. */
export function layLiability(parent) {
  const liability = Number(parent?.liability_u);
  return parent?.action === "lay" && Number.isFinite(liability) && liability > 0 ? liability : parent.units;
}

/** A graph quote is an estimate, not a fill. Never read a post-exit or wrong-side price. */
export function estimateExit(parent, at, rows) {
  if (!["match_draw", "match_winner"].includes(parent.market) || !["lay", "back"].includes(parent.action)
      || !Number.isFinite(parent.odds) || parent.odds <= 1 || !Number.isFinite(parent.units) || parent.units <= 0) return null;
  const end = Date.parse(at);
  if (!Number.isFinite(end)) return null;
  const fold = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const pair = [fold(parent.match_a), fold(parent.match_b)].sort().join("|");
  const target = fold(parent.team);
  const offers = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const time = Date.parse(r.at), home = fold(r.home), away = fold(r.away);
    if (!Number.isFinite(time) || time > end || time < end - 45_000 || !home || !away ||
        [home, away].sort().join("|") !== pair || !Array.isArray(r.match3) || r.match3.length !== 3) continue;
    const id = parent.market === "match_draw" ? "draw" : target === home ? "home" : target === away ? "away" : "";
    const lanes = r.match3.filter((lane) => lane?.id === id);
    if (lanes.length !== 1) continue;
    const bid = Number(lanes[0].back), ask = Number(lanes[0].lay);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || !(bid > 1 && ask >= bid)) continue;
    const odds = parent.action === "lay" ? bid : ask;
    const pnl = parent.action === "lay" ? layLiability(parent) / (parent.odds - 1) * (1 - parent.odds / odds)
      : parent.units * (parent.odds / odds - 1);
    offers.push({ odds, pnl_u: Math.round(pnl * 10000) / 10000, at: r.at, time });
  }
  if (offers.some((o) => o.pnl_u < 0) && offers.some((o) => o.pnl_u > 0)) return null;
  return offers.sort((a, b) => Math.abs(a.pnl_u) - Math.abs(b.pnl_u) || b.time - a.time)[0] || null;
}

async function closeUnpriced(db, update, readExitOdds) {
  const { id, parent_id, source, tipster_key, posted_at } = update;
  if (!id || !parent_id || id === parent_id || !tipster_key || !Number.isFinite(Date.parse(posted_at))) return false;
  if (source === "telegram") {
    const a = /^tg:([^:]+):\d+$/.exec(id), b = /^tg:([^:]+):\d+$/.exec(parent_id);
    if (!a || !b || a[1].toLowerCase() !== b[1].toLowerCase()) return false;
  } else if (source !== "twitter" || !/^x:\d+$/.test(id) || !/^x:\d+$/.test(parent_id)) return false;
  const q = new URLSearchParams({ id: `eq.${parent_id}`, tipster_key: `eq.${tipster_key}`, source: `eq.${source}`,
    posted_at: `lt.${new Date(posted_at).toISOString()}`, parent_id: "is.null", kind: "in.(prop,fancy)" });
  const target = `${db.base}/rest/v1/tips?${q}`;
  const headers = { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" };
  const r = await fetch(`${target}&select=*&limit=1`, { headers });
  if (!r.ok) throw new Error(`read unpriced-exit parent HTTP ${r.status}`);
  const [parent] = await r.json();
  if (!parent) return false;
  const before = Date.parse(parent.settled_at || "");
  const when = Date.parse(posted_at);
  const wasMatchGrade = ["won", "lost", "push", "void"].includes(parent.status)
    && Number.isFinite(parent.result_value) && before > when;
  const sameExit = parent.status === "unsettled" && parent.result_value == null && parent.pnl_u == null && before === when;
  if (parent.status !== "open" && !wasMatchGrade && !sameExit) return false;
  let estimate = null;
  if (!sameExit && readExitOdds && parent.match_a && parent.match_b && Number.isFinite(Date.parse(parent.start_utc))
      && extractOdds(parent.text || "") === parent.odds && ["match_draw", "match_winner"].includes(parent.market)) {
    try {
      const rows = await readExitOdds({ a: parent.match_a, b: parent.match_b, start: parent.start_utc, exit_at: posted_at });
      estimate = estimateExit(parent, posted_at, rows);
    } catch { /* no graph quote still leaves a valid, unpriced exit */ }
  }
  const evidence = estimate
    ? { ...update, odds: estimate.odds, text: `${update.text.slice(0, 3400)}\n[Estimated exit price from Fancy.cash odds history, ${estimate.at}]` }
    : { ...update, odds: null };
  await upsertRows(db, "tips", [cashoutRow(evidence, parent_id)], "id", "ignore-duplicates");
  if (sameExit) return true;
  const pnl = estimate?.pnl_u ?? null;
  const status = pnl == null ? "unsettled" : pnl > 0 ? "won" : pnl < 0 ? "lost" : "push";
  const guard = new URLSearchParams({ status: `eq.${parent.status}` });
  if (parent.updated_at) guard.set("updated_at", `eq.${parent.updated_at}`);
  const changed = await fetch(`${target}&${guard}`, { method: "PATCH", headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({ status, pnl_u: pnl, result_value: null, settled_at: posted_at }) });
  if (!changed.ok) throw new Error(`apply unpriced exit HTTP ${changed.status}`);
  return (await changed.json()).length === 1;
}

// Keep this evidence away from the full cash-out math. The match result
// determines which branch of the hedge was realized.
async function retainLossRemoval(db, update, loss) {
  const { id, parent_id, source, tipster_key, posted_at } = update;
  const child = /^tg:([^:]+):(\d+)$/.exec(id), parent = /^tg:([^:]+):(\d+)$/.exec(parent_id || "");
  const fold = (team) => String(team || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (source !== "telegram" || !child || !parent || child[1].toLowerCase() !== parent[1].toLowerCase()
      || BigInt(child[2]) <= BigInt(parent[2]) || fold(loss.team) !== fold(update.opponent_quote)) return false;
  const q = new URLSearchParams({ id: `eq.${parent_id}`, source: "eq.telegram", tipster_key: `eq.${tipster_key}`,
    kind: "eq.fancy", market: "eq.match_winner", parent_id: "is.null", posted_at: `lt.${posted_at}`,
    select: "id,posted_at,status,result_value,settled_at,action,team,side,line", limit: "1" });
  const response = await fetch(`${db.base}/rest/v1/tips?${q}`, { headers: { apikey: db.key, Authorization: `Bearer ${db.key}` } });
  if (!response.ok) throw new Error(`read loss-removal parent HTTP ${response.status}`);
  const [entry] = await response.json();
  const wasGraded = ["lost", "won"].includes(entry?.status) && Number.isFinite(entry.result_value)
    && Date.parse(entry.settled_at) > Date.parse(posted_at);
  if (!entry || entry.id !== parent_id || !entry.team || fold(entry.team) === fold(loss.team)
      || entry.line !== 0.5 || !((entry.action === "back" && entry.side === "over") || (entry.action === "lay" && entry.side === "under"))
      || (entry.status !== "open" && !wasGraded)
      || !(Date.parse(entry.posted_at) < Date.parse(posted_at))) return false;
  const proof = update.loss_live_proof || {};
  const a = String(proof.a || "").slice(0, 120), b = String(proof.b || "").slice(0, 120);
  const observed = Date.parse(proof.as_of), start = Date.parse(proof.start), posted = Date.parse(posted_at);
  const checked = Boolean(fold(a) && fold(b) && fold(a) !== fold(b) && start <= observed &&
    posted <= observed && observed - posted <= 120_000 && observed <= Date.now() + 5_000);
  const fixture = checked ? { match_a: a, match_b: b, start_utc: new Date(start).toISOString() } : {};
  await upsertRows(db, "tips", [{ ...cashoutRow({ ...update, odds: loss.odds }, parent_id), ...fixture,
    market: checked ? "loss_removal_evidence" : "loss_removal_review", team: loss.team }], "id", "ignore-duplicates");
  return checked ? "verified" : "review";
}

async function closeTip(db, update) {
  const { id, parent_id, source, tipster_key, posted_at, odds } = update;
  const shared = source === "telegram" && /^tg:[^:]+:\d+$/.test(id || "") && /^x:\d{15,22}$/.test(parent_id || "");
  if (!id || !parent_id || id === parent_id || !tipster_key || !["telegram", "twitter"].includes(source)
      || !Number.isFinite(Date.parse(posted_at)) || (source === "telegram" && !shared && id.split(":").slice(0, -1).join(":") !==
        parent_id.split(":").slice(0, -1).join(":"))) return false;
  // An exit posted before the pick was graded on the result replaces that grade: the settler can run before the exit is read.
  const filter = new URLSearchParams({ id: `eq.${parent_id}`, tipster_key: `eq.${tipster_key}`,
    source: shared ? "in.(telegram,twitter)" : `eq.${source}`,
    or: `(status.in.(open,unsettled),and(status.in.(won,lost,push),settled_at.gt.${new Date(posted_at).toISOString()}))` });
  const target = `${db.base}/rest/v1/tips?${filter}`;
  const headers = { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" };
  const r = await fetch(`${target}&select=*&limit=1`, { headers });
  if (!r.ok) throw new Error(`read cash-out parent HTTP ${r.status}`);
  const [parent] = await r.json();
  if (!parent || !["prop", "fancy"].includes(parent.kind) || !(Date.parse(parent.posted_at) < Date.parse(posted_at))
      || !Number.isFinite(parent.units) || parent.units <= 0 || parent.odds < 1.01
      || extractOdds(parent.text || "") !== parent.odds) return false;
  const firstLine = update.text.split("\n")[0];
  const side = exitSelection(update.text);
  const selection = side ? [side, side] : null;
  const fold = (name) => String(name || "").toLowerCase().replace(/^the\s+/, "").replace(/\s+(?:boys|lads|guys|team|side)$/, "").replace(/[^a-z0-9]/g, "");
  const outcomeMarket = ["match_winner", "match_draw"].includes(parent.market);
  const entrySelection = parent.market === "match_draw" ? "draw" : parent.team;
  const otherSelection = outcomeMarket && selection && fold(selection[1]) !== fold(entrySelection) && fold(selection[1]) !== fold(update.same_quote);
  const opponent = parent.market === "match_winner" && otherSelection && fold(selection[1]) === fold(update.opponent_quote);
  const ratio = parent.odds / odds;
  const size = layLiability(parent);
  // Lay the opponent to close an original lay, or back the opponent to close an original back.
  // These balance the two outcomes of the fixture that the poller verified.
  const value = parent.action === "lay"
    ? (opponent ? size * (ratio / (parent.odds - 1) - 1) : (size / (parent.odds - 1)) * (1 - ratio))
    : (opponent ? size * (parent.odds - 1 - ratio) : size * (ratio - 1));
  const pnl_u = Math.round(value * 10000) / 10000;
  const description = firstLine.split(/\d+\.\d+/)[0];
  const inconsistent = (/\bgreen(?:ed|ing)?\b/i.test(description) && pnl_u < 0) ||
    (/\bred(?:ded|ding)?\s+out\b/i.test(description) && pnl_u > 0);
  const ambiguous = (otherSelection && !opponent) || ((shared || outcomeMarket) && inconsistent);
  await upsertRows(db, "tips", [cashoutRow(update, parent_id)], "id", "ignore-duplicates");
  const result = ambiguous ? { status: "unsettled", pnl_u: null, result_value: null, settled_at: null } :
    { status: pnl_u > 0 ? "won" : pnl_u < 0 ? "lost" : "push", pnl_u, result_value: null, settled_at: posted_at };
  const patch = await fetch(target, { method: "PATCH", headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify(result) });
  if (!patch.ok) throw new Error(`apply cash-out HTTP ${patch.status}`);
  return !ambiguous && (await patch.json()).length > 0;
}

/** "Shifted all profits on ENG A at 2.4": back that team at that price, staked with the profit the earlier trade booked
 * (the shift replies to the green-up, which replies to the trade). Nothing is opened until that profit is known. */
async function openShift(db, update) {
  const shift = profitShift(update.text);
  if (!shift || !update.parent_id) return false;
  const headers = { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" };
  const read = async (id) => {
    const q = new URLSearchParams({ id: `eq.${id}`, tipster_key: `eq.${update.tipster_key}`, select: "*", limit: "1" });
    const r = await fetch(`${db.base}/rest/v1/tips?${q}`, { headers });
    if (!r.ok) throw new Error(`read shift parent HTTP ${r.status}`);
    return (await r.json())[0];
  };
  const green = await read(update.parent_id);
  const trade = green?.parent_id ? await read(green.parent_id) : null;
  if (!trade || !(trade.pnl_u > 0) || trade.market !== "match_winner" || !["won", "lost"].includes(trade.status)) return false;
  const out = normalizeIngestTip(update, { kind: "fancy", market: "match_winner", team: shift.team, inn: 0, side: "over", line: 0.5,
    action: "back", odds: shift.odds, units: trade.pnl_u, intent: "tip", match_a: trade.match_a, match_b: trade.match_b, start_utc: trade.start_utc });
  if (out.error || !out.tip) return false;
  await upsertRows(db, "tips", [{ ...out.tip, updated_at: new Date().toISOString() }], "id", "ignore-duplicates");
  return true;
}

// A sheet row's id carries its date (sheet:<tipster>:<YYYYMMDD>:<digest of its cells>), so a re-dated row arrives as a new tip.
const SHEET_ID = /^sheet:([^:]+):(\d{8}):([0-9a-f]{12})$/;
// A moved date is a correction of a few days at most; further apart, the same cells are another bet.
const REDATE_DAYS = 3;
const dayAt = (day, offset) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6) + offset)).toISOString().slice(0, 10).replaceAll("-", "");

/**
 * One bet, one counted row, after a sheet row's date is changed. `days` is every date the sheet lists the row's cells on now: a stored copy on a
 * date it no longer lists is the old one, while the same cells listed on two dates are two bets and both stay. Rows are not deleted: the old copy
 * loses its kind, which the feed, the record and the settler all leave out, and gets it back if the sheet lists that date again.
 */
async function redatedSheetRows(db, rows, now) {
  const listed = new Map(), moved = new Set();
  for (const { tip, days } of rows) {
    const [, tipster, day, digest] = SHEET_ID.exec(tip.id) || [];
    if (!day || tipster !== tip.tipster_key || !Array.isArray(days) || !days.includes(day)) continue;
    listed.set(tip.id, tip);
    for (let offset = -REDATE_DAYS; offset <= REDATE_DAYS; offset++) {
      const other = dayAt(day, offset);
      if (!days.includes(other)) moved.add(`sheet:${tipster}:${other}:${digest}`);
    }
  }
  const headers = { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" };
  const inList = (ids) => `in.(${ids.map((id) => `"${id}"`).join(",")})`;
  const at = (filter) => `${db.base}/rest/v1/tips?${new URLSearchParams({ source: "eq.sheet", ...filter })}`;
  const patch = async (filter, body) => {
    const r = await fetch(at(filter), { method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`move sheet row HTTP ${r.status}`);
  };
  const ids = [...listed.keys(), ...moved], stored = [];
  for (let i = 0; i < ids.length; i += 100) {
    const r = await fetch(at({ id: inList(ids.slice(i, i + 100)), select: "id,kind" }), { headers });
    if (!r.ok) throw new Error(`read re-dated sheet rows HTTP ${r.status}`);
    stored.push(...await r.json());
  }
  for (const row of stored) {
    if (row.kind === "" && listed.has(row.id)) {
      await patch({ id: `eq.${row.id}`, kind: "eq." }, { ...listed.get(row.id), result_value: null, pnl_u: null, settled_at: null, updated_at: now });
    }
  }
  const retired = stored.filter((row) => row.kind && moved.has(row.id)).map((row) => row.id);
  if (retired.length) await patch({ id: inList(retired) }, { kind: "", status: "unsettled", updated_at: now });
  return retired;
}

function one(raw) {
  const text = String(raw?.text || "");
  const canonical = tipMarketText(text, raw?.tipster_key);
  const parsed = raw?.pick || parseTipText(canonical);
  return normalizeIngestTip(raw, parsed);
}

export async function ingestTips(items, db = sb(), { readExitOdds } = {}) {
  if (!db) return { error: "tips ingest is off", status: 503 };
  const list = Array.isArray(items) ? items : items ? [items] : [];
  if (!list.length) return { error: "body must be a tip or { tips: [] }", status: 400 };
  const accepted = [];
  const rejected = [];
  const skipped = [];
  const tipsterByKey = new Map();
  const cashoutTipsters = new Map();
  const tips = [];
  const cashouts = [];
  const shifts = [];
  const unpricedExits = [];
  const sheetRows = [];
  const now = new Date().toISOString();

  for (const raw of list) {
    const text = String(raw?.text || "").slice(0, 4000);
    if (profitShift(text)) {
      shifts.push({ id: raw.id, source: raw.source, tipster_key: raw.tipster_key, tipster_name: raw.tipster_name,
        posted_at: raw.posted_at, parent_id: raw.parent_id, text, url: String(raw.url || "").slice(0, 1000) });
      continue;
    }
    if (isExitAdvice(text)) {
      skipped.push({ id: raw?.id, intent: "exit_advice_not_confirmation" });
      continue;
    }
    if (isUnpricedExit(text)) {
      const { id, parent_id, source, tipster_key, posted_at } = raw;
      unpricedExits.push({ id, parent_id, source, tipster_key, posted_at, text, url: String(raw.url || "").slice(0, 1000) });
      continue;
    }
    if (isPositionUpdate(text)) {
      const { id, parent_id, source, tipster_key, posted_at } = raw;
      if (!id || !tipster_key || !["telegram", "twitter"].includes(source) || !Number.isFinite(Date.parse(posted_at))) {
        rejected.push({ id, error: "id, source, tipster_key and posted_at are required" });
        continue;
      }
      cashouts.push({ id, parent_id, source, tipster_key, posted_at, text, url: String(raw.url || "").slice(0, 1000),
        odds: cashoutOdds(text), loss_live_proof: raw.loss_live_proof, opponent_quote: String(raw.opponent_quote || "").slice(0, 120), same_quote: String(raw.same_quote || "").slice(0, 120) });
      if (!cashoutTipsters.has(tipster_key)) {
        cashoutTipsters.set(tipster_key, { tipster_key, name: String(raw.tipster_name || tipster_key),
          sources: [source], last_seen_at: now });
      }
      continue;
    }
    const out = one(raw);
    if (out.skip) {
      skipped.push({ id: raw?.id, intent: out.intent });
      continue;
    }
    if (out.error || !out.tip) {
      rejected.push({ id: raw?.id, error: out.error || "invalid" });
      continue;
    }
    // A post the parser and the readers read differently is kept as text ("Text only" on the site), never graded, so it can be found and fixed.
    if (out.tip.status === "unparseable" && !raw?.pick?.untracked) {
      skipped.push({ id: raw?.id, intent: "unparseable" });
      continue;
    }
    const face = String(raw?.avatar || raw?.tipster_avatar || "").trim().slice(0, 500);
    const prev = tipsterByKey.get(out.tip.tipster_key);
    const sources = new Set([...(prev?.sources || []), out.tip.source].filter(Boolean));
    tipsterByKey.set(out.tip.tipster_key, {
      tipster_key: out.tip.tipster_key,
      name: out.tip.tipster_name,
      sources: [...sources],
      last_seen_at: now,
      ...(face || prev?.avatar ? { avatar: face || prev.avatar } : {}),
    });
    tips.push({ ...out.tip, updated_at: now });
    accepted.push(out.tip.id);
    if (out.tip.source === "sheet") sheetRows.push({ tip: out.tip, days: raw.sheet_days });
  }

  // A bulk upsert needs every row to carry the same keys. Rows with an avatar and rows without go separately,
  // so a tipster with no avatar never blanks another's and a new channel cannot fail the whole batch.
  const known = [...tipsterByKey.values()];
  await upsertRows(db, "tipsters", known.filter((row) => "avatar" in row), "tipster_key");
  await upsertRows(db, "tipsters", known.filter((row) => !("avatar" in row)), "tipster_key");
  await upsertRows(db, "tipsters", [...cashoutTipsters.values()].filter((row) => !tipsterByKey.has(row.tipster_key)),
    "tipster_key", "ignore-duplicates");
  // Keep tip batches small enough for PostgREST + Worker CPU; still 2 subrequests total for a typical poll.
  const TIP_BATCH = 40;
  for (const group of [tips.filter((tip) => !tip.legs), tips.filter((tip) => tip.legs)]) {
    for (let i = 0; i < group.length; i += TIP_BATCH) {
      await upsertRows(db, "tips", group.slice(i, i + TIP_BATCH), "id", "ignore-duplicates");
    }
  }
  const retired = await redatedSheetRows(db, sheetRows, now); // after the insert: a failed write never hides a bet with no copy left
  for (const update of unpricedExits.sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at))) {
    if (await closeUnpriced(db, update, readExitOdds)) accepted.push(update.id);
    else skipped.push({ id: update.id, intent: "unresolved_unpriced_exit" });
  }
  const unresolved = [];
  for (const update of cashouts.sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at))) {
    const loss = lossRemoval(update.text);
    if (loss) {
      const outcome = await retainLossRemoval(db, update, loss);
      if (outcome) accepted.push(update.id);
      if (outcome !== "verified") skipped.push({ id: update.id, intent: outcome === "review"
        ? "loss_removal_needs_timing_review" : "unverified_loss_removal" });
      continue;
    }
    if (!update.parent_id && update.odds != null) update.parent_id = await quotedParent(db, update);
    if (update.odds != null && await closeTip(db, update)) accepted.push(update.id);
    else {
      unresolved.push(cashoutRow(update));
      skipped.push({ id: update.id, intent: "unresolved_position_update" });
    }
  }
  for (const shift of shifts.sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at))) {
    if (await openShift(db, shift)) accepted.push(shift.id);
    else skipped.push({ id: shift.id, intent: "unresolved_profit_shift" });
  }
  for (let i = 0; i < unresolved.length; i += TIP_BATCH) {
    await upsertRows(db, "tips", unresolved.slice(i, i + TIP_BATCH), "id", "ignore-duplicates");
  }
  return { ok: true, accepted, rejected, skipped, ...(retired.length ? { retired } : {}), status: 200 };
}

export default async function handler(req, res, options) {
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
    const out = await ingestTips(items, undefined, options);
    if (out.error) return res.status(out.status || 400).json({ error: out.error, rejected: out.rejected, skipped: out.skipped });
    return res.status(200).json({ ok: true, accepted: out.accepted, rejected: out.rejected, skipped: out.skipped, ...(out.retired ? { retired: out.retired } : {}) });
  } catch (e) {
    return fail(res, 502, String(e.message || "upsert failed").slice(0, 160));
  }
}
