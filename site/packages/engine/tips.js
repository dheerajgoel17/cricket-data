/**
 * Tip pick helpers: normalize → line shape, grade over/under to won/lost/push/void, tipster aggregates.
 * PnL: back units = stake; lay units = liability (stake held = liability / (odds - 1)).
 */
import { lineVerdict } from "./live.js";
import { classifyTipIntent } from "./tips-parse.js";

/** Map over/under + cleared/missed/push → won/lost/push. */
export function tipSideOutcome(side, verdict) {
  if (!verdict || verdict === "push") return "push";
  const over = String(side || "over").toLowerCase() === "over";
  if (verdict === "cleared") return over ? "won" : "lost";
  if (verdict === "missed") return over ? "lost" : "won";
  return "push";
}

/**
 * Paper P&L in units.
 * @param {string} status
 * @param {number|null|undefined} odds
 * @param {{ action?: string, units?: number }=} opts
 */
export function tipPnlU(status, odds, opts = {}) {
  const action = opts.action === "lay" ? "lay" : "back";
  const units = Number(opts.units);
  const u = Number.isFinite(units) && units > 0 ? units : 1;
  const o = Number(odds);
  const oddsOk = Number.isFinite(o) && o >= 1.01;

  if (status === "push" || status === "void") return 0;

  if (action === "lay") {
    // units = liability; stake held = liability / (odds - 1)
    const stake = oddsOk ? u / (o - 1) : u;
    if (status === "won") return Math.round(stake * 10000) / 10000;
    if (status === "lost") return Math.round(-u * 10000) / 10000;
    return 0;
  }

  // back: units = stake
  if (status === "won") {
    return oddsOk ? Math.round(u * (o - 1) * 10000) / 10000 : 0;
  }
  if (status === "lost") return Math.round(-u * 10000) / 10000;
  return 0;
}

/**
 * Grade a structured tip against a final result value.
 * @returns {{ status: string, result_value: number|null, pnl_u: number } | null}
 */
export function gradeTip(tip, value, { voided = false } = {}) {
  if (voided) return { status: "void", result_value: value ?? null, pnl_u: 0 };
  if (tip?.status === "unparseable" || !tip?.kind || tip.line == null || !tip.side) {
    return null;
  }
  if (value == null) return null;
  const verdict = lineVerdict(value, tip.line, "final");
  const status = tipSideOutcome(tip.side, verdict);
  return {
    status,
    result_value: value,
    pnl_u: tipPnlU(status, tip.odds, { action: tip.action, units: tip.units }),
  };
}

/** Book-line shaped object for settleLines / lineStanding. */
export function tipAsLine(tip) {
  if (!tip || tip.kind !== "prop" || tip.line == null) return null;
  return {
    pid: tip.player_id || tip.pid || "",
    player: tip.player_name || tip.player || "",
    book_name: tip.player_name || "",
    team: tip.team || "",
    stat: tip.stat || "runs",
    line: tip.line,
    ...(tip.inn ? { inn: tip.inn } : {}),
    match: tip.match_key || (tip.match_a && tip.match_b ? `${tip.match_a} vs ${tip.match_b}` : ""),
    start_utc: tip.start_utc || null,
  };
}

/**
 * Tipster track record from settled tips only.
 * @param {Array<{ tipster_key: string, tipster_name?: string, status: string, pnl_u?: number|null }>} tips
 */
export function tipsterAggregates(tips) {
  const by = new Map();
  for (const t of tips || []) {
    if (!t?.tipster_key) continue;
    if (!["won", "lost", "push", "void"].includes(t.status)) continue;
    let row = by.get(t.tipster_key);
    if (!row) {
      row = { tipster_key: t.tipster_key, tipster_name: t.tipster_name || t.tipster_key, won: 0, lost: 0, push: 0, void: 0, settled: 0, pnl_u: 0 };
      by.set(t.tipster_key, row);
    }
    row[t.status] += 1;
    row.settled += 1;
    if (typeof t.pnl_u === "number") row.pnl_u = Math.round((row.pnl_u + t.pnl_u) * 10000) / 10000;
    if (t.tipster_name) row.tipster_name = t.tipster_name;
  }
  return [...by.values()].sort((a, b) => b.settled - a.settled || a.tipster_key.localeCompare(b.tipster_key));
}

/** Normalize an ingest body into a tips row (without DB timestamps). */
export function normalizeIngestTip(body, parsed) {
  const id = String(body?.id || "").trim();
  const source = body?.source === "twitter" ? "twitter"
    : body?.source === "telegram" ? "telegram"
    : body?.source === "sheet" ? "sheet" : "";
  const tipster_key = String(body?.tipster_key || "").trim();
  const tipster_name = String(body?.tipster_name || tipster_key).trim();
  const posted_at = body?.posted_at ? new Date(body.posted_at).toISOString() : "";
  if (!id || !source || !tipster_key || !posted_at || Number.isNaN(Date.parse(posted_at))) {
    return { error: "id, source, tipster_key and posted_at are required" };
  }
  const pick = parsed || body?.pick || null;
  const auction = /^ipl_auction_(20\d{2})_winning_bid$/.exec(String(pick?.market || ""));
  if (/\bplayer\s+auction\s+winning\s+bid\b/i.test(String(body?.text || "")) && !auction) {
    return { skip: true, intent: "commentary", tip: null };
  }
  if (auction && (pick?.kind !== "fancy" || body?.parent_id || !pick?.player_name ||
      !["over", "under"].includes(pick.side) || !Number.isSafeInteger(pick.line) || pick.line <= 0 ||
      pick.line > 1e9 || !Number.isFinite(pick.odds) || pick.odds < 1.01 ||
      body?.match_key !== `IPL ${auction[1]} Player Auction`)) {
    return { error: "auction bid requires player, season, integer INR amount and quoted decimal odds" };
  }
  // The poller's own reading says what a post is; a slip screenshot's text reads like a recap to the text check, though each bet on it is a pick.
  const intent = pick?.intent !== "tip" && classifyTipIntent(body?.text, pick) === "result_update"
    ? "result_update" : pick?.intent || body?.intent || "";
  // Commentary / result-only without a structured tip must not become open tips.
  if (intent === "commentary" || intent === "result_update") {
    return { skip: true, intent, tip: null };
  }
  const text = String(body?.text || "").slice(0, 4000);
  const url = String(body?.url || "").slice(0, 1000);
  const match_a = String(body?.match_a || pick?.match_a || "").slice(0, 120);
  const match_b = String(body?.match_b || pick?.match_b || "").slice(0, 120);
  const match_key = String(body?.match_key || (match_a && match_b ? `${match_a} vs ${match_b}` : "")).slice(0, 240);
  const start_utc = body?.start_utc ? new Date(body.start_utc).toISOString() : pick?.start_utc || null;
  const kind = ["prop", "fancy", "parlay"].includes(pick?.kind) ? pick.kind : "";
  let legs;
  // A slip that shows one price for the whole ticket need not price its legs.
  const ticketPriced = kind === "parlay" && Number.isFinite(pick.odds) && pick.odds >= 1.01;
  if (kind === "parlay") {
    if (!Array.isArray(pick.legs) || pick.legs.length < 2 || pick.legs.length > 12 ||
        !pick.legs.every((leg) => ["prop", "fancy"].includes(leg?.kind) && leg.action !== "lay" &&
          (leg.odds == null ? ticketPriced : Number.isFinite(leg.odds) && leg.odds >= 1.01) &&
          (leg.match_a && leg.match_b || leg.team || leg.player_name || leg.player_id))) {
      return { error: "parlay requires 2–12 identified back legs with decimal odds" };
    }
    legs = pick.legs.map((leg) => normalizeIngestTip({
      id, source, tipster_key, posted_at, text: leg.text,
    }, { ...leg, intent: "tip" }).tip);
    if (legs.some((leg) => leg.status !== "open")) return { error: "invalid parlay leg" };
    legs = legs.map(({ kind, side, line, team, market, inn, player_id, player_name, stat, match_a, match_b, start_utc, odds, text }, i) =>
      ({ kind, side, line, team, market, inn, player_id, player_name, stat, match_a, match_b, start_utc, odds: pick.legs[i].odds == null ? null : odds, text }));
  }
  const side = pick?.side === "over" || pick?.side === "under" ? pick.side : "";
  const line = pick?.line != null && Number.isFinite(Number(pick.line)) ? Number(pick.line) : null;
  const action = !legs && (pick?.action === "lay" || body?.action === "lay") ? "lay" : "back";
  const unitsRaw = pick?.units != null ? Number(pick.units) : body?.units != null ? Number(body.units) : 1;
  const units = Number.isFinite(unitsRaw) && unitsRaw > 0 ? Math.round(unitsRaw * 10000) / 10000 : 1;
  const status = legs || (kind && side && line != null) ? "open" : "unparseable";
  const parent_id = body?.parent_id ? String(body.parent_id).slice(0, 200) : null;
  const rawTradeLeg = body?.trade_leg;
  const tradeLeg = rawTradeLeg && typeof rawTradeLeg === "object" &&
    ["loss_cut", "bookset", "exit"].includes(rawTradeLeg.type) &&
    Array.isArray(rawTradeLeg.evidence) && rawTradeLeg.evidence.length &&
    rawTradeLeg.evidence.every((tag) => ["caption", "screenshot", "sheet", "scorecard"].includes(tag))
    ? { type: rawTradeLeg.type, evidence: [...new Set(rawTradeLeg.evidence)].slice(0, 4) } : null;
  return {
    tip: {
      id,
      source,
      tipster_key,
      tipster_name,
      posted_at,
      text,
      url,
      match_key,
      match_a,
      match_b,
      start_utc: start_utc && !Number.isNaN(Date.parse(start_utc)) ? start_utc : null,
      kind,
      side,
      line,
      player_id: pick?.pid || pick?.player_id || body?.player_id || null,
      player_name: String(pick?.player_name || body?.player_name || "").slice(0, 120),
      stat: String(pick?.stat || "").slice(0, 40),
      team: String(pick?.team || "").slice(0, 120),
      inn: Number.isFinite(Number(pick?.inn)) ? Number(pick.inn) : 0,
      market: String(pick?.market || "").slice(0, 120),
      ...(legs ? { legs } : {}),
      odds: (() => {
        if (legs) return ticketPriced ? pick.odds : Number(legs.reduce((odds, leg) => odds * leg.odds, 1).toPrecision(15));
        const raw = pick?.odds != null ? Number(pick.odds) : body?.odds != null ? Number(body.odds) : 1.85;
        return Number.isFinite(raw) && raw >= 1.01 ? raw : 1.85;
      })(),
      action,
      units,
      liability_u: action === "lay" ? units : null,
      parent_id,
      ...(tradeLeg ? { trade_leg: tradeLeg } : {}),
      status,
    },
  };
}

const DEFAULT_ODDS = 1.85;
// The words of a post without what a channel adds: links, #hashtags, @mentions and the "Available at <book>" footer.
const canonText = (t) => String(t?.text || "").toLowerCase().replace(/\b(?:available (?:at|on)|take your predictions at)\b[\s\S]*$/, " ").replace(/https?:\/\/\S+/g, " ").replace(/[#@]\w+/g, " ").replace(/[^a-z0-9.]+/g, " ").trim();
const gradeRank = (t) => (["won", "lost", "push"].includes(t.status) ? 2 : t.status === "void" ? 1 : 0);
const SAME_POST_MS = 12 * 3600 * 1000;
/** Words that make a second post a second bet ("add more", "again"), not the first one repeated. */
const MORE_STAKE = /\b(?:add(?:ed|ing)?|again|double|reload|top\s+up|(?:one|some|bit)\s+more|more\s+(?:stake|units?)|another\s+(?:bet|entry|unit))\b/;
/**
 * The same words, or one post is the other with words around it: a footer, more hashtags, a lead-in ("They are in the zone to accelerate Hyderabad 287 Yes")
 * or a result line ("Done in 18 overs, thank you boys, MUMBAI 200 YES"). Either way the same bet posted again, unless the extra words add stake.
 */
const sameWords = (a, b) => {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (!long.includes(short) || (short.length < 10 && !/\d/.test(short))) return false;
  const rest = long.replace(short, " ");
  if (/^[\s/|\-–—]*one more line[\s/|\-–—]*$/i.test(rest)) return true; // the same short pick followed by its continuation note
  return !MORE_STAKE.test(rest);
};
/** The words of a post with its numbers taken out: a post and its cross-post a moment later that differ only in the line ("61 Yes" on X, "62 Yes" on Telegram). */
const wordsNoNumbers = (t) => canonText(t).replace(/\d+(?:\.\d+)?/g, "#");
const RELINE_MS = 2 * 60 * 1000;

// A cross-post can default to Back on one source and carry Lay on the other.
// Treat only matching, same-fixture whole-number Not slips at evens as equivalent.
const CROSS_POST_MS = 90 * 1000;
const pickKey = (t) => [t.tipster_key, t.kind, t.market, t.team, t.player_name, t.stat, t.side, t.line, t.inn || 0].join("|");
// Exact aliases for the fixture labels used by the two feeds, not fuzzy matching.
const exchangeFixtureKey = (label) => {
  const name = typeof label === "string" ? label.trim().toLowerCase().replace(/\s+/g, " ") : "";
  return ["saw vs indw", "south africa women vs india women"].includes(name)
    ? "south africa women vs india women" : label;
};
function exchangeCopyKey(t) {
  const words = canonText(t);
  const at = Date.parse(t.posted_at);
  const units = Number(t.units);
  if (!t.tipster_key || !t.match_key || t.parent_id || !Number.isFinite(at) || t.kind !== "fancy" || t.side !== "under" ||
      Number(t.odds) !== 2 || !Number.isFinite(units) || units <= 0 || !Number.isInteger(Number(t.line) + 0.5) ||
      !["telegram", "twitter", "sheet"].includes(t.source) || !["back", "lay"].includes(t.action) ||
      /\b(?:add|more|exit|out|void|cashout|green)\b/.test(words) ||
      !new RegExp("\\b" + (Number(t.line) + 0.5) + "\\s+not\\b").test(words)) return "";
  return [pickKey(t), exchangeFixtureKey(t.match_key), units, words].join("|");
}

/**
 * One bet posted twice on the same channel family (Telegram and X, or a re-post) is one tip: the same tipster and pick, the same words (ignoring links, hashtags and a trailing footer), within 12 hours.
 * A sheet row and a channel post of the same pick are one tip from 20 December (India) on, whatever their words (`sheetCopies`); before that day they stay two (owner rulings, 2026-12-21 and 2027-01-01).
 * A graded copy (won / lost / push) is kept over a void one, and a void one over an ungraded one; among those, the copy an exit or add replies to, then the lowest price a copy states for itself (not the 1.85 default; owner ruling, 2027-01-01), else the earliest.
 * A cross-post a moment later that changes only the line is the same bet too. Rows are never deleted; the feed and the record just count the bet once.
 * Returns the rows in their order.
 */
export function dedupeTips(tips) {
  const rows = Array.isArray(tips) ? tips : [];
  const parents = new Set(rows.map((t) => t?.parent_id).filter(Boolean));  // a copy with an exit or add under it carries the whole position
  const groups = new Map();
  for (const t of rows) {
    if (!t?.tipster_key || t.kind === "parlay" || !t.side || t.line == null || !canonText(t) || !Number.isFinite(Date.parse(t.posted_at))) continue;
    // The word rules below stay inside one source: the sheet rewords every pick, so `sheetCopies` matches it by fixture instead.
    const source = t.source === "sheet" ? "sheet" : "other";
    const key = [pickKey(t), t.action || "back", source].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const drop = new Set();
  for (const list of groups.values()) {
    const clusters = [];
    for (const t of [...list].sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at))) {
      const words = canonText(t);
      const home = clusters.find((c) => Date.parse(t.posted_at) - Date.parse(c[0].posted_at) <= SAME_POST_MS &&
        sameWords(words, canonText(c[0])) && !(fromRules(t) && addsStake(t) && !addsStake(c[0])));  // "More on X" quoting X is more money, not X again
      if (home) home.push(t); else clusters.push([t]);
    }
    for (const c of clusters) {
      if (c.length < 2) continue;
      const best = Math.max(...c.map(gradeRank));
      const graded = c.filter((t) => gradeRank(t) === best);
      // A corrected sheet cell gets a new row id while the old row stays. Both may carry a non-default price, so the
      // generic "has its own price" preference below would keep the stale one. For an all-sheet tie prefer the copy
      // ingested last (created_at), the sheet's current wording; mixed sheet/Telegram pairs keep the usual precedence.
      const sheetGraded = graded.filter((t) => t.source === "sheet");
      const newestSheet = sheetGraded.length > 1
        ? [...sheetGraded].sort((a, b) => (Date.parse(b.created_at || "") || 0) - (Date.parse(a.created_at || "") || 0)
            || Date.parse(b.posted_at) - Date.parse(a.posted_at))[0]
        : null;
      const priced = graded.filter((t) => Number.isFinite(Number(t.odds)) && Number(t.odds) !== DEFAULT_ODDS)
        .sort((a, b) => fromRules(a) && fromRules(b) ? Number(a.odds) - Number(b.odds) : 0);  // an earlier pair keeps the copy it counted
      const keep = graded.find((t) => parents.has(t.id)) || newestSheet || priced[0] || graded[0];
      for (const t of c) if (t !== keep) drop.add(t);
    }
  }
  // EdgeGod's sheet has no row key, so a corrected odds/stake cell is a new row id while the old row stays. Same sheet day,
  // fixture, pick and side are one position; keep the copy ingested last (created_at), which is the sheet's current wording.
  // The fixture day is part of the key: the same teams meeting on another date are another match, not this correction.
  const sheetRows = new Map();
  for (const t of rows) {
    if (!t || drop.has(t) || t.source !== "sheet" || !t.tipster_key || t.kind === "parlay" || !t.side || t.line == null) continue;
    const day = String(t.start_utc || t.posted_at || "").slice(0, 10);
    const key = [t.match_key || "", day, pickKey(t), t.action || "back"].join("|");
    if (!sheetRows.has(key)) sheetRows.set(key, []);
    sheetRows.get(key).push(t);
  }
  for (const list of sheetRows.values()) {
    if (list.length < 2) continue;
    const at = (t) => Date.parse(t.created_at || "") || 0;
    const keep = [...list].sort((a, b) => at(b) - at(a) || Date.parse(b.posted_at) - Date.parse(a.posted_at))[0];
    for (const t of list) if (t !== keep) drop.add(t);
  }
  // The same post on X and Telegram a moment apart with only the line changed: one bet, kept once (the later copy, a corrected line, unless the other is graded and it is not).
  const relined = new Map();
  for (const t of rows) {
    if (!t || drop.has(t) || !t.tipster_key || t.kind === "parlay" || t.parent_id || !t.side || t.line == null || !wordsNoNumbers(t).includes("#")) continue;
    const key = [t.tipster_key, t.kind, t.market, t.team, t.player_name, t.stat, t.side, t.inn || 0, t.action || "back", wordsNoNumbers(t)].join("|");
    if (!relined.has(key)) relined.set(key, []);
    relined.get(key).push(t);
  }
  for (const list of relined.values()) {
    const sorted = [...list].sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at));
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1], b = sorted[i];
      if (drop.has(a) || drop.has(b) || a.source === b.source || (a.source === "sheet") !== (b.source === "sheet") ||
          Number(a.line) === Number(b.line) || Date.parse(b.posted_at) - Date.parse(a.posted_at) > RELINE_MS) continue;
      const keep = parents.has(a.id) && !parents.has(b.id) ? a : gradeRank(a) > gradeRank(b) ? a : b;
      drop.add(keep === a ? b : a);
    }
  }
  const copies = new Map();
  for (const t of rows) {
    if (!t || drop.has(t)) continue;
    const key = exchangeCopyKey(t);
    if (!key) continue;
    if (!copies.has(key)) copies.set(key, []);
    copies.get(key).push(t);
  }
  for (const group of copies.values()) {
    for (const a of group) {
      if (drop.has(a)) continue;
      const b = group.find((t) => t !== a && !drop.has(t) && t.source !== a.source && (t.source === "sheet") === (a.source === "sheet") && t.action !== a.action &&
        Math.abs(Date.parse(t.posted_at) - Date.parse(a.posted_at)) <= CROSS_POST_MS &&
        (!t.start_utc || !a.start_utc || Date.parse(t.start_utc) === Date.parse(a.start_utc)) &&
        (gradeRank(t) !== gradeRank(a) || t.status === a.status));
      if (!b) continue;
      const keep = gradeRank(a) === gradeRank(b) ? (a.action === "lay" ? a : b) : (gradeRank(a) > gradeRank(b) ? a : b);
      drop.add(keep === a ? b : a);
    }
  }
  for (const t of sheetCopies(rows.filter((row) => row && !drop.has(row)), parents)) drop.add(t);
  return rows.filter((t) => !drop.has(t));
}

// "0.5 More", "add more", "again", "More on Perth": the words of a post that puts more on a pick already out.
const addsStake = (t) => {
  const words = canonText(t);
  return MORE_STAKE.test(words) || /^(?:add(?:ing)? )?\d(?:\.\d+)? more\b|^more on\b/.test(words);
};
const samePosition = (a, b) => a.match_key === b.match_key && pickKey(a) === pickKey(b) && (a.action || "back") === (b.action || "back");
const round4 = (v) => Math.round(v * 10000) / 10000;

/**
 * More money on a position is not another tip (owner ruling, 2027-01-01): the add-on's units and P&L join its entry, and the add-on itself is not
 * counted (status `position_entry`). An add-on says it adds stake, is on the same pick of the same match with the same grade, and either replies
 * to the entry or follows it within 12 hours. Exits and cash-outs are not add-ons. Only posts from 20 December 2026 (India) are joined.
 * Returns the changes by row id; rows are not altered.
 */
export function addOnPositions(tips) {
  const graded = (Array.isArray(tips) ? tips : []).filter((t) => t?.tipster_key && fromRules(t) && t.kind !== "parlay" && t.side && t.line != null && t.match_key &&
    ["won", "lost", "push", "void"].includes(t.status)).sort((a, b) => Date.parse(a.posted_at) - Date.parse(b.posted_at));
  const byId = new Map(graded.map((t) => [t.id, t]));
  const changes = new Map();
  for (const t of graded) {
    if (t.trade_leg || !addsStake(t)) continue;
    const fits = (e) => e && e !== t && !e.parent_id && !e.trade_leg && e.tipster_key === t.tipster_key && e.status === t.status &&
      changes.get(e.id)?.status !== "position_entry" && samePosition(e, t);
    const entry = t.parent_id ? byId.get(t.parent_id) : graded.find((e) => fits(e) && Date.parse(e.posted_at) < Date.parse(t.posted_at) &&
      Date.parse(t.posted_at) - Date.parse(e.posted_at) <= SAME_POST_MS);
    if (!fits(entry)) continue;
    const held = changes.get(entry.id) || { units: Number(entry.units) || 1, pnl_u: Number(entry.pnl_u) || 0 };
    changes.set(entry.id, { units: round4(held.units + (Number(t.units) || 1)), pnl_u: round4(held.pnl_u + (Number(t.pnl_u) || 0)) });
    changes.set(t.id, { status: "position_entry", pnl_u: null });
  }
  return changes;
}

/** 20 December in India. A sheet row and a channel post from here on are counted once; earlier ones keep the count they had. */
const SHEET_ONCE_FROM = Date.parse("2026-12-19T18:30:00Z");
// The counting rules of 2027-01-01 (lower price, add-ons) reach back to the same day and no further.
const fromRules = (t) => Date.parse(t?.posted_at) >= SHEET_ONCE_FROM;
// The sheet calls a team's T20 total "20 overs". At the same line on the same match the two are one number: a longer match's 20-over line sits nowhere near its innings line.
const TEAM_TOTALS = new Set(["overs_20", "team_total_runs", "team_total_runs_bf"]);
const fold = (v) => String(v || "").trim().toLowerCase();
/** One pick on one match, as either source records it; "" when the row does not name its match and start, so it is never merged on a guess. */
function fixturePickKey(t) {
  const start = Date.parse(t.start_utc), at = Date.parse(t.posted_at);
  if (!t.tipster_key || !t.match_key || t.kind === "parlay" || t.parent_id || !t.side || t.line == null ||
      !Number.isFinite(start) || !(at >= SHEET_ONCE_FROM)) return "";
  return [t.tipster_key, t.match_key, start, t.kind, TEAM_TOTALS.has(t.market) ? "team_total" : t.market || "", fold(t.team), fold(t.player_name),
    fold(t.stat), t.side, Number(t.line), t.inn || 0, t.action || "back"].join("|");
}

/**
 * The copies to leave out where a sheet row and a channel post are one pick. With one channel post the better copy stays: the one with an exit under it, else the graded one, else the lower odds, else the channel's.
 * With two or more the posts are the position (an entry and what was added to it), so the sheet row, which sums them, is the one left out.
 */
function sheetCopies(rows, parents) {
  const groups = new Map();
  for (const t of rows) {
    const key = fixturePickKey(t);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const odds = (t) => Number(t.odds) || Infinity;
  const better = (a, b) => parents.has(b.id) - parents.has(a.id) || gradeRank(b) - gradeRank(a) || odds(a) - odds(b) ||
    (a.source === "sheet") - (b.source === "sheet");
  const out = [];
  for (const list of groups.values()) {
    const sheet = list.filter((t) => t.source === "sheet"), channel = list.filter((t) => t.source !== "sheet");
    if (!sheet.length || !channel.length) continue;
    if (channel.length === 1) out.push(...[...sheet, ...channel].sort(better).slice(1));
    else out.push(...sheet);
  }
  return out;
}
