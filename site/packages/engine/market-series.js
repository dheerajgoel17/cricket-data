// The saved price rows of one match as the fixture page's two graphs read them: the favourite's match odds (back / lay) and each session / run line (by its overs).
// Pure (the route api/market.js reads the rows and serves this). Never smooths or invents a point: a change is a point, a repeat was never stored.
import { favIndex, favSide, pricePoints } from "./live.js";
import { isMultiDay } from "./util.js";

export { favIndex };
const num = (x) => { const n = Number(x); return Number.isFinite(n) && String(x ?? "").trim() !== "" ? n : null; };
const MAX = 900;

/** At most `max` points, the first and last always kept (the newest price is the one the page shows). */
export function thin(list, max = MAX) {
  if (list.length <= max) return list;
  const step = (list.length - 1) / (max - 1), out = [];
  for (let i = 0; i < max; i++) out.push(list[Math.round(i * step)]);
  return out;
}

/** A session / run line group per innings and overs, in order: `{ inn, overs, points: [{ t, a, b }] }` (a, b the two numbers the source shows; 0 is "not on offer", never a price). */
function groups(rows, a, b, overs) {
  const by = new Map();
  for (const r of rows) {
    const x = num(r[a]) || null, y = num(r[b]) || null;
    if (x == null && y == null) continue;
    const inn = num(r.cur_inn) || 1, o = String(r[overs] || ""), key = `${inn}|${o}`;
    if (!by.has(key)) by.set(key, { inn, overs: o, points: [] });
    const list = by.get(key).points, last = list.at(-1);
    if (!last || last.a !== x || last.b !== y) list.push({ t: Date.parse(r.at), a: x, b: y, runs: num(r.runs), wkts: num(r.wkts), over: num(r.overs), inn: num(r.cur_inn) });
  }
  return [...by.values()].map((g) => ({ ...g, points: thin(g.points) })).sort(byOvers);
}

const byOvers = (p, q) => p.inn - q.inn || (Number(p.overs) || 0) - (Number(q.overs) || 0);

/**
 * The order of the line chips: the sessions still being played in the innings in progress first (lowest overs, the one on now, then the ones to come), then the finished ones in
 * innings and overs order, so the one that has just ended goes last. `now` is `{ inn, over }` of the innings in progress; without it the order is innings then overs.
 */
export function liveFirst(list, now) {
  const sorted = [...list].sort(byOvers);
  if (!now) return sorted;
  const open = (g) => g.inn === now.inn && (Number(g.overs) || 0) > (now.over ?? 0);
  return [...sorted.filter(open), ...sorted.filter((g) => !open(g))];
}

const selectionIds = ["home", "draw", "away"];
function threeWay(board) {
  if (!Array.isArray(board) || board.length !== selectionIds.length) return null;
  const lanes = selectionIds.map((id) => board.find((lane) => lane?.id === id));
  return lanes.every((lane) => lane && num(lane.back) > 1 && num(lane.lay) > 1) ? lanes : null;
}

/** Use current labels when available, otherwise the last recorded board, including for a finished match. */
export function selectionBoard(points, liveBoard) {
  const live = threeWay(liveBoard);
  if (live) return live;
  for (let i = (points?.length || 0) - 1; i >= 0; i--) {
    const saved = threeWay(points[i].match3);
    if (saved) return saved;
  }
  return null;
}

export function shapeSeries(rows) {
  const list = [...(rows || [])].filter((r) => Date.parse(r.at)).sort((p, q) => Date.parse(p.at) - Date.parse(q.at));
  const match = [];
  for (const r of list) {
    const back = num(r.back) ?? pricePoints(r.back_raw), lay = num(r.lay) ?? pricePoints(r.lay_raw);
    const match3 = threeWay(r.match3);
    if ((back == null || lay == null) && !match3) continue;
    // the favourite is served as the row's own side name: a short label ("SA") cannot be told from the sides' names, which is all the live match carries
    const sides = [{ name: r.home }, { name: r.away }], side = favSide({ name: r.fav_name, abbr: r.fav_abbr }, sides);
    const last = match.at(-1), fav = side >= 0 ? sides[side].name : r.fav_name || r.fav_abbr || "";
    const change3 = match3 && (!last?.match3 || match3.some((lane, i) => lane.back !== last.match3[i].back || lane.lay !== last.match3[i].lay));
    if (!last || last.back !== back || last.lay !== lay || last.fav !== fav || change3) {
      match.push({ t: Date.parse(r.at), back, lay, fav, ...(match3 ? { match3 } : {}), runs: num(r.runs), wkts: num(r.wkts), over: num(r.overs), inn: num(r.cur_inn) });
    }
  }
  const latest = list.at(-1) || null;
  const now = latest && num(latest.cur_inn) ? { inn: num(latest.cur_inn), over: num(latest.overs) } : null;
  return {
    asOf: latest ? new Date(latest.at).toISOString() : null,
    fav: latest?.fav_abbr || latest?.fav_name ? { abbr: latest.fav_abbr || "", name: latest.fav_name || "" } : null,
    match: thin(match),
    session: liveFirst(groups(list, "session_a", "session_b", "session_overs"), now),
    lambi: liveFirst(groups(list, "lambi_a", "lambi_b", "lambi_overs"), now),
  };
}

/**
 * The logged series brought up to the live match's own prices (the ones the odds strip shows) at time `t`. The log is read every couple of minutes, the live body every few
 * seconds: without this the graph's end trails the strip. Returns `data` unchanged for a finished match or one without prices; nothing here is stored.
 */
export function withNow(data, match, t) {
  const mk = match?.markets;
  if (!mk || match.status === "final") return data;
  const cur = (match.innings || []).filter((i) => i.runs != null).at(-1);
  const base = data || { asOf: null, fav: null, match: [], session: [], lambi: [] };
  const at = (points) => Math.max(t || 0, points.at(-1)?.t || 0);
  const state = { runs: cur?.runs ?? null, wkts: cur?.wkts ?? null, over: cur?.overs ?? null, inn: cur?.n ?? null };
  const odds = base.match || [], m = mk.match;
  const match3 = threeWay(mk.match3);
  const priced = (m?.back != null && m?.lay != null) || !!match3;
  const now = cur?.n ? { inn: cur.n, over: Number(cur.overs) || 0 } : null;
  const line = (list, offer, overs) => {
    const x = num(offer?.a) || null, y = num(offer?.b) || null;
    if (x == null && y == null) return liveFirst(list || [], now);
    const inn = cur?.n || 1, o = String(overs || ""), found = (list || []).find((g) => g.inn === inn && g.overs === o);
    const g = found || { inn, overs: o, points: [] };
    const next = { ...g, points: [...g.points, { t: at(g.points), a: x, b: y, ...state }] };
    return liveFirst([...(list || []).filter((q) => q !== found), next], now);
  };
  return {
    ...base,
    match: priced ? [...odds, { t: at(odds), back: m?.back ?? null, lay: m?.lay ?? null, fav: mk.fav?.name || mk.fav?.abbr || "", ...(match3 ? { match3 } : {}), ...state }] : odds,
    session: line(base.session, mk.session, mk.session_overs),
    lambi: line(base.lambi, mk.lambi, mk.lambi_overs),
  };
}

const r2 = (x) => Math.round(x * 100) / 100;

/**
 * The match odds as each side's own back and lay. The source gives one side's pair (the favourite's); the other side follows from the exchange identity: laying a side at L is
 * backing the other at L / (L - 1), and backing a side at B is laying the other at B / (B - 1) (no commission, no margin; two-way market). A Test or first-class match (`fmt`) can be drawn, so it is not two-way: laying the favourite
 * is the other side OR the draw, no side's price follows, and this is null (`favRun` is what to show). `points` are `match` points (`fav` is
 * the label the source used at that time, so a favourite that changes sides is followed; a point whose label names neither side is left out, never given to the last one). Null when the favourite cannot be told from the two sides.
 * `{ a: [{ t, back, lay }], b: [...] }`, the favourite's figures as read, the other's worked out (rounded to 2 places).
 */
export function sideSeries(points, teams, fmt) {
  if (isMultiDay(fmt)) return null;
  let cur = -1;
  for (const p of points || []) if ((cur = favIndex(p.fav, teams)) >= 0) break;
  if (cur < 0) return null;
  const a = [], b = [];
  for (const p of points) {
    const i = favIndex(p.fav, teams);
    if (i >= 0) cur = i;
    else if (p.fav) continue;
    if (!(p.back > 1 && p.lay > 1)) continue;
    const fav = { t: p.t, back: p.back, lay: p.lay }, other = { t: p.t, back: r2(p.lay / (p.lay - 1)), lay: r2(p.back / (p.back - 1)) };
    (cur === 0 ? a : b).push(fav);
    (cur === 0 ? b : a).push(other);
  }
  return { a, b };
}

/**
 * The current favourite's own back since they became favourite, as read: `{ name, points: [{ t, back }] }` (`name` the source's label, "" if it never gave one). Nothing is worked out, so it
 * holds for a match that can be drawn (where the draw itself can be the favourite). Earlier favourites are left out rather than joined into one line.
 */
export function favRun(points, teams) {
  const priced = (points || []).filter((p) => p.back > 1);
  const who = (label) => { const i = favIndex(label, teams); return i >= 0 ? i : String(label).trim().toLowerCase(); };
  const name = [...priced].reverse().find((p) => p.fav)?.fav || "";
  let from = 0, held = "";
  priced.forEach((p, n) => {
    if (!p.fav) return;
    if (name && who(p.fav) === who(name) && held !== who(name)) from = n;
    held = who(p.fav);
  });
  return { name, points: priced.slice(from).map((p) => ({ t: p.t, back: p.back })) };
}

const isDrawFav = (label) => /^draw$/i.test(String(label || "").trim());

/**
 * A Test / FC selection uses its own quoted back price. Legacy rows carry only the favourite;
 * use that price only if its label is this selection. Never infer a missing price.
 */
export function selectionRun(points, teams, sel) {
  const hit = (label) => (sel === "draw" ? isDrawFav(label) : favIndex(label, teams) === sel);
  const id = sel === "draw" ? "draw" : sel === 0 ? "home" : "away", out = [];
  for (const p of points || []) {
    const board = threeWay(p.match3);
    const back = board ? num(board.find((lane) => lane.id === id)?.back) : p.fav && hit(p.fav) ? p.back : null;
    if (back > 1 && out.at(-1)?.back !== back) out.push({ t: p.t, back });
  }
  return out;
}

/** A decimal price as shown: two places, three when the source quoted a half point (1.105). */
export const fmtOdds = (v) => { const s = Number(v).toFixed(3); return s.endsWith("0") ? Number(v).toFixed(2) : s; };

export const SUSPENDED_HIDE_MS = 10 * 60e3;

/**
 * The strip's markets with a suspended session line taken off. A session line of 0 / 0 is "not on offer": it stays while it may come back, and is hidden once it has been off
 * for `idleMs` (the time its last priced point was logged, `groups` from `shapeSeries`, or the page saw it on offer, `offered` from `offeredNow`; never priced here counts as long ago).
 * Any priced figure shows it again at once.
 */
export function sessionShown(markets, groups, now = Date.now(), idleMs = SUSPENDED_HIDE_MS, offered = null) {
  const s = markets?.session;
  if (!s || [s.a, s.b].some((v) => Number(v) > 0)) return markets;
  const g = (groups || []).filter((x) => String(x.overs) === String(markets.session_overs)).at(-1);
  const last = Math.max(g?.points?.at(-1)?.t ?? 0, offered?.overs === String(markets.session_overs) ? offered.t : 0);
  return now - last > idleMs ? { ...markets, session: null, session_overs: "" } : markets;
}

/**
 * When the page itself last saw the session line on offer, from the live card it already polls (the saved history is only re-read while the graph is open). `was` is the previous answer;
 * a line that has just gone off was on offer until `now`.
 */
export function offeredNow(was, markets, now = Date.now()) {
  const s = markets?.session, overs = String(markets?.session_overs ?? "");
  const on = !!s && [s.a, s.b].some((v) => Number(v) > 0);
  return on || (was?.on && was.overs === overs) ? { overs, t: now, on } : was;
}

/** A series cut to its first and latest match odds: all the tape needs. */
export const briefSeries = (s) => ({ ...s, match: s.match.length > 2 ? [s.match[0], s.match.at(-1)] : s.match, session: [], lambi: [] });

/**
 * Where a live match's odds stood when they were first logged and where they are now, for the side that is favourite now: `{ name, from, to }`, or null when there is no move to show (one price
 * only, or an earlier price of this side that is not known: a match that can be drawn whose favourite changed, with no three-way board).
 */
export function oddsMove(series, match) {
  const data = withNow(series, match, Date.now()), points = data?.match || [], teams = match?.teams || [], last = points.at(-1);
  if (points.length < 2) return null;
  const label = [...points].reverse().find((p) => p.fav)?.fav || "";
  let run = [], name = "";
  const board = selectionBoard(points, match?.markets?.match3);
  if (board) {
    const fav = [...board].sort((a, b) => a.back - b.back)[0], i = ["home", "away"].indexOf(fav.id);
    name = fav.name || fav.abbr;
    run = selectionRun(points, [board[0], board[2]], i < 0 ? "draw" : i);
  } else {
    const i = favIndex(label, teams), sides = sideSeries(points, teams, match?.fmt);
    if (sides && i >= 0) { name = teams[i].name; run = i === 0 ? sides.a : sides.b; }
    else { const r = favRun(points, teams); name = r.name; if (r.points[0]?.t === points[0].t) run = r.points; }
  }
  const from = run[0]?.back, to = run.at(-1)?.back;
  return name && from > 1 && to > 1 && from !== to && last ? { name, from, to } : null;
}
