// The Match Fancy edge as plain functions of the data (no DOM, no clock of its own): one definition for the site (Match Fancy tab, /fancy cards) and for the server step that picks
// the pre-match edges worth announcing (site/scripts/fancy-alerts.mjs). Every number is the history of the two sides over a line the books list, through `sideEdge` (stats.js).
import { fancyByLine, fancyFor, fancyHeadline, fixtureBooks, lineProb, overProb, sameFixture } from "./lines.js";
import { liveRows, parseLiveOu, liveMarketSide } from "./inplay-lines.js";
import { MATCH_MARKETS, TEAM_TOTAL_MARKETS, baseKey, inningsRunsMarket, inningsRunsReport, isBf, marketReport, oversLabel, oversN, selectMatches, teamFowReport, teamOversReport, teamTotalReport, venueIndices } from "./markets.js";
import { MIN_EDGE_GAMES, shrunkProb, sideEdge } from "./stats.js";
import { FORMATS, isMultiDay } from "./util.js";
import { teamKey } from "./live.js";
import { historyEdge } from "./windows.js";

/** A multi-day match's day rows: the whole day, then each of its sessions (the books quote both). */
const DAY_KEYS = [1, 2, 3, 4, 5].flatMap((n) => [[`day_${n}_runs`, `Day ${n} runs`],
  ...[1, 2, 3].map((s) => [`day_${n}_s${s}_runs`, `Day ${n} · ${["1st", "2nd", "3rd"][s - 1]} session`])]);

/** [market key, short label] of the whole-match and team-total markets the Match Fancy tab shows, in its order (a key a book prices that is not here is not scored). */
export const MATCH_KEYS = [["match_runs", "Total runs"], ["first_innings_runs", "1st innings"], ...DAY_KEYS, ["first_over", "1st over"], ["overs_5", "5 overs"], ["overs_6", "6 overs"], ["overs_10", "10 overs"], ["overs_15", "15 overs"],
  ["match_sixes", "Sixes"], ["match_fours", "Fours"], ["match_boundaries", "Boundaries"], ["match_wickets", "Wickets"], ["match_50s", "50s"], ["match_30s", "30s"],
  ["match_extras", "Extras"], ["match_runouts", "Run outs"], ["match_ducks", "Ducks"], ["match_100s", "100s"],
  ["match_double_digits", "Double-digit scores"], ["match_single_digits", "Single-digit scores"],
  ["highest_over", "Highest runs in an over"], ["max_wickets", "Most wickets"], ["max_conceded", "Most runs conceded"], ["max_balls", "Most balls faced"],
  ["match_overs", "Total overs"], ["match_maidens", "Maidens"], ["max_pship", "Highest partnership"], ["match_bowl_100s", "Bowlers conceding 100"],
  ["match_bat_50balls", "Players facing 50+ balls"], ["match_keeper_dismissals", "Wicketkeeper dismissals"], ["top_score", "Top score"], ["top_batter", "Top batter"]];
const BF_KEYS = new Set(["team_total_runs", "overs_1", "overs_5", "overs_6", "overs_10", "overs_15", "team_total_sixes", "team_total_fours"]);
/** Each side line a book can tag "void if the side bowls first" has a market of its own beside the plain one (`<key>_bf`, shown with the BAT_FIRST_TAG). */
const withBf = (list) => list.flatMap(([k, lab]) => (BF_KEYS.has(k) ? [[k, lab], [`${k}_bf`, lab]] : [[k, lab]]));
export const TEAM_KEYS = withBf([["team_total_runs", "Runs"], ["overs_1", "1st over"], ["overs_5", "5 overs"], ["overs_6", "6 overs"], ["overs_10", "10 overs"], ["overs_15", "15 overs"],
  ["team_total_sixes", "Sixes"], ["team_total_fours", "Fours"], ["team_total_boundaries", "Boundaries"], ["team_total_wickets", "Wickets lost"],
  ["team_total_extras", "Extras"], ["team_total_runouts", "Run outs"], ["team_total_ducks", "Ducks"], ["team_total_highest_over", "Highest runs in an over"], ["top_batter", "Top batter"],
  ["fow1", "1st wkt runs"]]);
/** Add the explicit sessions a book prices for these sides, without inventing generic innings totals. */
export function teamFancyKeys(doc, fixture) {
  const known = new Set(TEAM_KEYS.map(([key]) => key));
  const extra = new Map();
  for (const row of doc?.fancy || []) {
    if (row.scope !== "team" || !/^overs_[1-9][0-9]{0,2}$/.test(row.key || "")) continue;
    const key = row.bat_first ? `${row.key}_bf` : row.key;
    if (!known.has(key) && !extra.has(key) && sameFixture(row, fixture, doc)) extra.set(key, oversLabel(oversN(key)));
  }
  return [...TEAM_KEYS, ...[...extra].sort(([a], [b]) => oversN(a) - oversN(b) || a.localeCompare(b))];
}

export const FANCY_INNS = [0, 1, 2]; // 0 = the whole match (or the side's match total); 1 / 2 = that side's own 1st / 2nd innings (a Test)
/** Each side's last matches a market is scored on, and the last matches at the ground. */
export const WINDOW = 20, GROUND_WINDOW = 10;
/** Fewest matches at the ground the "at the ground" figure says anything about. */
export const GROUND_MIN = 3;

/** What to announce (an alert is stricter than the site's list, which shows every edge from ten played games): at least `MIN_EDGE` and at most `MAX_EDGE` (an edge that large nearly always means a stale line or rules the history was not scored on), from `MIN_GAMES` played, `PER_MATCH` at most. */
export const ALERT = { MIN_EDGE: 0.15, MAX_EDGE: 0.6, MIN_GAMES: 15, PER_MATCH: 3 };

/** The side a row shows: the better edge; with no edge at all (under ten games) the side the history went more often, never "over" by default. */
const pickSide = (eo, eu, so, su) => {
  if (eo != null || eu != null) return (eu ?? -9) > (eo ?? -9) ? "under" : "over";
  const rate = (s, sd) => (s && s.over + s.under ? s[sd] / (s.over + s.under) : 0);
  return rate(su, "under") > rate(so, "over") ? "under" : "over";
};

/**
 * What a row may claim: "value" (a side with a positive edge), "alt" (positive, but another line of the same market leads: `onePick`), "none" (scored, no
 * positive edge), "thin" (under `MIN_EDGE_GAMES` played matches held, so no edge was worked out: our data, not the side's history) or "unrated"
 * (enough matches, but no market price to set them against).
 */
export function fancyVerdict(r) {
  if (r.edge != null) return r.edge > 0 ? (r.alt ? "alt" : "value") : "none";
  return r.played >= MIN_EDGE_GAMES ? "unrated" : "thin";
}
/** The words a row shows in place of a side, by verdict. */
export const VERDICT_LABEL = { alt: "Other line", none: "No edge", thin: "Limited data", unrated: "Not rated" };

/**
 * One side per market: a plain line and its "If bats first" twin are separate bets whose sides can point opposite ways, so only the better positive
 * edge of the pair leads and the other is marked `alt`. A market is one side (or the match), one innings, pre-match or in play. Returns new rows.
 */
export function onePick(rows) {
  const market = (r) => `${r.scope}|${r.inn || 0}|${r.live ? 1 : 0}|${String(r.key).replace(/_bf$/, "")}`;
  const lead = new Map();
  for (const r of rows) if (r.key && !r.pick && r.edge > 0 && !(lead.get(market(r))?.edge >= r.edge)) lead.set(market(r), r);
  return rows.map((r) => {
    const alt = !!r.key && !r.pick && r.edge > 0 && lead.get(market(r)) !== r;
    return alt === !!r.alt ? r : { ...r, alt };
  });
}

/** Row order: picks by edge, then the rest by edge (an `alt` ranks as no edge), unscored last. */
export const byPick = (x, y) => (y.alt ? 0 : y.edge ?? -9) - (x.alt ? 0 : x.edge ?? -9);

/**
 * A list split into the rows shown and the ones folded behind "N more lines": pre-match scored rows with no side to show. In-play, toss, result and void rows
 * are never folded (in-play rows must stay above pre-match ones), and a list with nothing else to show is left whole.
 */
export function foldFancy(rows) {
  const folds = (r) => !r.live && !r.pick && !r.bare && !r.outcome && r.kind !== "toss" && r.standing?.state !== "void" && fancyVerdict(r) !== "value";
  const shown = rows.filter((r) => !folds(r));
  return shown.length ? { shown, folded: rows.filter(folds) } : { shown: rows, folded: [] };
}

/** The few markets a match card previews: a void line is settled, so it drops out while another market is still open; `foldFancy` then leaves the picks (or everything, when there are none). */
export function previewFancy(rows, n) {
  const open = rows.filter((r) => r.standing?.state !== "void");
  return foldFancy(open.length ? open : rows).shown.slice(0, n);
}

/**
 * The no-vig over chance of a split headline: over and under quoted on different lines (`fancyHeadline`), so there is no same-line pair to
 * de-vig. Pair each book's own two prices when it quotes both, else the two headline prices; null when a side is missing (a one-sided offer
 * has no prior). The lines are a gap apart, so this is the closest the quotes get to one two-way market, not a claim about the gap itself.
 */
function splitLineProb(lo, lu) {
  if (!lo || !lu || lo.line === lu.line) return null;
  const unders = new Map((lu.books || []).filter((b) => b.under > 1).map((b) => [b.source, b.under]));
  const ps = (lo.books || []).filter((b) => b.over > 1).map((b) => (unders.has(b.source) ? overProb(b.over, unders.get(b.source)) : null)).filter((p) => p != null);
  return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : overProb(lo.over, lu.under);
}

/** A market scored over matches `ms` at `line`: `scope` -1 is the whole match, a team index that side's total (a session of overs, or one innings with `inn`). */
export function scoreMarket(store, ms, scope, k, line, inn = 0) {
  const n = oversN(k), b = baseKey(k);
  if (inningsRunsMarket(k)) return inningsRunsReport(store, ms, scope, k, line, inn);
  if (n && scope >= 0) return teamOversReport(store, ms, scope, n, line, inn);
  if (b === "fow1" && scope >= 0) return teamFowReport(store, ms, scope, line);
  return scope < 0 ? marketReport(store, ms, b, line) : teamTotalReport(store, ms, scope, b, line, inn);
}
/** True when every book line of a team's match total is one that voids if that side bowls first: then only the matches where it batted first count. */
export const batFirstBooked = (entries, inn, scope) => inn === 0 && scope >= 0 && entries.length > 0 && entries.every((e) => e.bat_first);
export const firstInnsMs = (store, ms, scope) => ms.filter((m) => store.M.fi[m] === scope);

/**
 * One market's row: the book's available over and under lines (`fancyHeadline` — over@4.5 with under@3.5 when that is how the books list them, so the UI never needs a dash for a side that exists elsewhere),
 * each side's edge, the better side, the same line at the ground, and the last ten results. When several books quote the same line at the same price, `overBook` / `underBook` name one face book; the rest stay in `books` for the +N accordion.
 * Null when the books list nothing or no match is scored.
 */
export function marketRow({ store, doc, fxInfo, ms, scope, teamName, key: k, ground, inn = 0, live = null, batFirstOf }) {
  const booked = fancyFor(doc, fxInfo, k, teamName, inn, live);
  const all = fancyByLine(booked);
  // the first line both sides are priced on; else (an exchange quotes Yes and No on lines a gap apart) the first over line and the first under line, each on its own
  const { over: lo, under: lu } = fancyHeadline(all), b = lo ?? lu;
  if (!b) return null;
  const batFirst = isBf(k) ? inn === 0 && scope >= 0 && booked.length > 0 : batFirstBooked(booked, inn, scope);
  const own = batFirst ? batFirstOf?.(scope) : null;
  const sample = batFirst ? own?.ms ?? firstInnsMs(store, ms, scope) : ms;
  const groundSample = batFirst ? own?.ground ?? (ground && firstInnsMs(store, ground, scope)) : ground;
  const run = (line) => scoreMarket(store, sample, scope, k, line, inn);
  const so = lo ? run(lo.line).summary : null, su = lu ? run(lu.line).summary : null, base = so ?? su;
  if (!base || (!base.n && !(scope >= 0 && /^overs_/.test(k)))) return null;
  const olp = lo ? lineProb(lo.books) : null, ulp = lu ? lineProb(lu.books) : null;
  const split = olp == null && ulp == null && lo && lu && lo.line !== lu.line ? splitLineProb(lo, lu) : null;
  const po = olp ?? split, pu = ulp != null ? 1 - ulp : split != null ? 1 - split : null;
  const eo = lo && so ? sideEdge(so.over, so.over + so.under, po, lo.over) : null;
  const eu = lu && su ? sideEdge(su.under, su.over + su.under, pu, lu.under) : null;
  const side = pickSide(eo, eu, so, su);
  // one face book per side: first book that matches the best price (same line + same odds → any one; the rest sit in books for +N)
  const src = (l, sd) => (l && l[sd] != null ? l.books.find((x) => x[sd] === l[sd])?.source : undefined);
  const shownBooks = [...new Map([...(lo?.books ?? []), ...(lu?.books ?? [])].map((x) => [x.source, x])).values()];
  // the shown side's own line: a split headline has two, so the bars, the ground count and `line` follow the side chosen above
  const shownLine = (side === "over" ? lo?.line : lu?.line) ?? b.line;
  const rep = run(shownLine);
  // the same line scored on the matches at the ground alone: how the market has gone there (a ground can sit far from the sides' form)
  const gs = groundSample && groundSample.length >= GROUND_MIN ? scoreMarket(store, groundSample, scope, k, shownLine, inn).summary : null;
  const at = gs && gs.n >= GROUND_MIN ? { n: gs.n, over: gs.over, under: gs.under, side: gs.under > gs.over ? "under" : "over" } : null;
  const mine = side === "over" ? so : su, hits = mine?.n ? (side === "over" ? mine.over : mine.under) : 0, played = mine?.n ? mine.over + mine.under : 0;
  return { key: k, inn, scope, team: teamName, batFirst, line: shownLine, overLine: lo?.line ?? null, underLine: lu?.line ?? null, over: lo?.over ?? null, under: lu?.under ?? null, books: shownBooks,
    overBook: src(lo, "over"), underBook: src(lu, "under"), live: shownBooks.some((x) => x.live), held: shownBooks.some((x) => x.live) && shownBooks.every((x) => !x.live || x.held), ...(shownBooks.some((x) => x.heldAt) ? { heldAt: shownBooks.map((x) => x.heldAt || "").sort().at(-1) } : {}), opened: shownBooks.find((x) => x.opened != null)?.opened ?? null, moved: shownBooks.find((x) => x.moved)?.moved ?? null, side, edge: side === "over" ? eo : eu, hits, played, chance: played ? shrunkProb(hits, played, side === "over" ? po : pu) : null,
    at, last: (rep.values || []).slice(-10).map((v) => ({ v, s: v > shownLine ? "hit" : v < shownLine ? "miss" : "push" })) };
}

/**
 * Score one Match Fancy `liveRows` OU market against the sides' history (same `scoreMarket` / `sideEdge` as `marketRow`).
 * Returns a CompactFancyItem-shaped row with Edge + L10 when the tape has enough games; null when the name cannot be parsed or there is no sample.
 * `teams` is [[name, teamIndex], ...]; `sides` are the two fixture names for parsing.
 */
export function scoreLiveOuRow({ store, m, sides, teams, fmt, gender, lastN = WINDOW, ground = null, test = false, cut }) {
  if (!store || m?.kind !== "ou" || !(m.line > 0)) return null;
  const parsed = parseLiveOu(m.market, sides);
  if (!parsed) return null;
  const teamEntry = parsed.team != null ? (teams || []).find(([name]) => name === parsed.team || teamKey(name) === teamKey(parsed.team)) : null;
  const scope = teamEntry ? teamEntry[1] : -1;
  if (parsed.team && !(scope >= 0)) return null;
  const ms = fancySample(store, { fmt, gender, teams: teams || [], scope, lastN, cut });
  if (!ms.length) return null;
  const k = parsed.key, inn = parsed.inn, line = m.line;
  const books = [{ source: m.book || "live", over: m.over, under: m.under, live: true }];
  const run = (ln) => scoreMarket(store, ms, scope, k, ln, inn);
  const under = m.underLine ?? line;
  const so = m.over > 1 ? run(line).summary : null, su = m.under > 1 ? run(under).summary : null, base = so ?? su;
  if (!base || !base.n) return null;
  const po = m.over > 1 ? lineProb(books) : null, pu = m.under > 1 && lineProb(books) != null ? 1 - lineProb(books) : null;
  const eo = m.over > 1 && so ? sideEdge(so.over, so.over + so.under, po, m.over) : null;
  const eu = m.under > 1 && su ? sideEdge(su.under, su.over + su.under, pu, m.under) : null;
  const side = pickSide(eo, eu, so, su);
  const at_ = side === "under" ? under : line;
  const rep = run(at_);
  const gs = ground && ground.length >= GROUND_MIN ? scoreMarket(store, ground, scope, k, at_, inn).summary : null;
  const at = gs && gs.n >= GROUND_MIN ? { n: gs.n, over: gs.over, under: gs.under, side: gs.under > gs.over ? "under" : "over" } : null;
  const mine = side === "over" ? so : su, hits = mine?.n ? (side === "over" ? mine.over : mine.under) : 0, played = mine?.n ? mine.over + mine.under : 0;
  const teamName = teamEntry ? teamEntry[0] : parsed.team;
  const r = {
    key: k, inn, scope, team: teamName, batFirst: false, line: at_, overLine: line, underLine: under,
    over: m.over > 1 ? m.over : null, under: m.under > 1 ? m.under : null, books, overBook: m.book, underBook: m.book,
    live: true, held: !!m.held, ...(m.heldAt ? { heldAt: m.heldAt } : {}), opened: null, side, edge: side === "over" ? eo : eu, hits, played,
    chance: shrunkProb(hits, played, side === "over" ? po : pu),
    at, last: (rep.values || []).slice(-10).map((v) => ({ v, s: v > at_ ? "hit" : v < at_ ? "miss" : "push" })),
  };
  return withLabel(r, () => inningsRunsMarket(k)?.label ?? oversLabel(parsed.n), !!teamName, test);
}

const PARITY = /\bodd\s*(?:\/|or)\s*even\b/i, PARITY_OVER = /(?:\b(\d+)(?:st|nd|rd|th)\s+over\b|\bover\s+(\d+)\b)/i;
/** One over's odd / even market against the side's last matches (the over tape): how often that over's runs were odd. History only, so no edge. Null when the market is not one, names no side, or there is no history. */
export function scoreLiveParityRow({ store, m, sides, teams, fmt, gender, lastN = WINDOW, cut }) {
  if (!store || m?.kind !== "pick" || !PARITY.test(m.market || "")) return null;
  const at = PARITY_OVER.exec(m.market), team = liveMarketSide(m.market, sides);
  const entry = (teams || []).find(([name]) => team && teamKey(name) === teamKey(team));
  if (!at || !entry) return null;
  const ms = fancySample(store, { fmt, gender, teams, scope: entry[1], lastN, cut });
  if (!ms.length) return null;
  const values = (scoreMarket(store, ms, entry[1], `over_runs_${Number(at[1] || at[2])}`, 0.5).values || []).filter(Number.isFinite);
  if (!values.length) return null;
  const odd = values.filter((v) => v % 2 === 1).length;
  const price = (label) => (m.outcomes || []).find((o) => String(o.label).toLowerCase() === label)?.price ?? "–";
  return {
    parity: true, pick: true, team: entry[0], live: true, held: !!m.held, ...(m.heldAt ? { heldAt: m.heldAt } : {}), line: 0, side: "over", edge: null, at: null, hits: odd, played: values.length,
    last: values.slice(-10).map((v) => ({ v, s: v % 2 === 1 ? "hit" : "miss" })), sub: `Odd ${odd} of ${values.length} · ${price("odd")} / ${price("even")}`, // short enough for a phone: odd price, then even
  };
}

/** A live market's history row, or null when we hold no history for it: Match Fancy lists only the former. */
export const scoreLiveRow = (args) => scoreLiveOuRow(args) ?? scoreLiveParityRow(args);

/** `marketRow` for each of `keys` (market keys; "top_batter" is a list, not a line), the best edge first. `inn` 1 or 2 is that side's own innings, scored only on that turn, never mixed into the match total. */
export function overviewRows({ store, doc, fxInfo, ms, scope, teamName, keys, ground, inn = 0, live = null, batFirstOf }) {
  if (!ms.length || !doc) return [];
  const rows = keys.filter((k) => k !== "top_batter").flatMap((k) => marketRow({ store, doc, fxInfo, ms, scope, teamName, key: k, ground, inn, live, batFirstOf }) ?? []);
  return onePick(rows).sort(byPick);
}

/** Whole-match markets plus each side's team totals, including a Test's own 1st/2nd innings lines, best edge first. `teams` is [[name, team index]] of the two sides. */
export function fancyOverview({ store, doc, fxInfo, ms, teams, ground, batFirstOf }) {
  // a live line is a row of its own beside the pre-match one (which stays: it is the bet we settle); with no live line in the doc every market is one row, as before
  const lanes = (doc?.fancy || []).some((l) => l.live) ? [false, true] : [null];
  const rows = lanes.flatMap((live) => [
    ...overviewRows({ store, doc, fxInfo, ms, scope: -1, teamName: null, keys: MATCH_KEYS.map(([k]) => k), ground, live }),
    ...teams.filter(([, i]) => i >= 0).flatMap(([name, i]) => FANCY_INNS.flatMap((inn) => overviewRows({ store, doc, fxInfo, ms, scope: i, teamName: name, keys: teamFancyKeys(doc, fxInfo).map(([k]) => k), ground, inn, live, batFirstOf }))),
  ]);
  return rows.sort(byPick);
}

/** The id a Match Fancy link carries for a market: "key", or "key:1" / "key:2" for a team's own 1st / 2nd innings. `parseFm` reads it back. */
export const fancyFm = (key, inn = 0) => (inn ? `${key}:${inn}` : key);
export const parseFm = (fm) => {
  const [key, raw] = String(fm || "").split(":");
  const inn = Number(raw);
  return { key, inn: inn === 1 || inn === 2 ? inn : 0 };
};

/** The over session a market link asks for, as a `[fm, label]` chip (else null). Its in-play line goes once the session closes, and the page must
 * stay on that market's history instead of moving the link's line onto another market. */
export function askedSessionChip(fm, test = false) {
  const { key, inn } = parseFm(String(fm || ""));
  const n = oversN(key);
  return n ? [String(fm), [innTag(inn, test, key), oversLabel(n)].filter(Boolean).join(" · ")] : null;
}

/** Match ↔ team keys that are the same prop (Fours, Sixes, 1st over…). Shared overs keys map to themselves. Used so switching Match / NZ / IND keeps the market selected. */
export const MARKET_PEER = {
  match_runs: "team_total_runs", team_total_runs: "match_runs",
  first_over: "overs_1", overs_1: "first_over",
  match_sixes: "team_total_sixes", team_total_sixes: "match_sixes",
  match_fours: "team_total_fours", team_total_fours: "match_fours",
  match_boundaries: "team_total_boundaries", team_total_boundaries: "match_boundaries",
  match_wickets: "team_total_wickets", team_total_wickets: "match_wickets",
  match_extras: "team_total_extras", team_total_extras: "match_extras",
  match_runouts: "team_total_runouts", team_total_runouts: "match_runouts",
  match_ducks: "team_total_ducks", team_total_ducks: "match_ducks",
  highest_over: "team_total_highest_over", team_total_highest_over: "highest_over",
  top_batter: "top_batter",
  overs_5: "overs_5", overs_6: "overs_6", overs_10: "overs_10", overs_15: "overs_15",
};

/**
 * Best fm in `available` ([[fm, label], …]) for the market the user was on: exact match, else the peer market (Match Fours ↔ team Fours),
 * keeping a Test innings tag when the peer still has it. Null when nothing maps.
 */
export function peerFancyFm(want, available) {
  const list = available || [];
  if (!want || !list.length) return null;
  if (list.some(([f]) => f === want)) return want;
  const { key, inn } = parseFm(want), peer = MARKET_PEER[key];
  if (!peer) return null;
  const ids = list.map(([f]) => f), has = (f) => f && ids.includes(f);
  return [fancyFm(peer, inn), fancyFm(peer, 0), ...ids.filter((f) => parseFm(f).key === peer)].find(has) || null;
}

/**
 * Matches a fancy chart / overview is scored on: one side's last `lastN`, or (Match scope) the newest `lastN` among either side's last `lastN`
 * — so L10 is ten bars (industry), not the raw union of both schedules.
 */
export function fancySample(store, { fmt, gender, teams, scope, lastN, venue, batFirst = false, cut }) {
  if (batFirst && scope >= 0) return selectMatches(store, { fmt, gender, ...cut, venue: venue?.length ? venue : undefined, team: scope, teamFirst: true, lastN });
  if (venue?.length) {
    return scope < 0
      ? selectMatches(store, { fmt, gender, ...cut, venue, lastN })
      : selectMatches(store, { fmt, gender, ...cut, venue, team: scope, lastN });
  }
  const sides = (scope < 0 ? teams : teams.filter(([, i]) => i === scope)).map(([, i]) => i).filter((i) => i >= 0);
  const all = [...new Set(sides.flatMap((i) => selectMatches(store, { fmt, gender, ...cut, team: i, lastN })))].sort((a, b) => a - b);
  return scope < 0 ? all.slice(-lastN) : all;
}
/**
 * The history of an "If bats first" line: the side's own last `lastN` matches batting first (not the ones batting first among its last `lastN`,
 * which is about half as many), and its last at the ground (`here`, venue indices). `venue` narrows the main sample when the ground filter is on.
 */
export const batFirstSamples = (store, { fmt, gender, lastN = WINDOW, venue, here, cut }) => (team) => ({
  ms: fancySample(store, { fmt, gender, scope: team, lastN, venue, batFirst: true, cut }),
  ground: here?.length ? fancySample(store, { fmt, gender, scope: team, lastN: GROUND_WINDOW, venue: here, batFirst: true, cut }) : undefined,
});
/** The tag on a team line that is only valid if that side bats first (the book voids it once the side is bowling first). */
export const BAT_FIRST_TAG = "If bats first";
/** Side session / innings-runs keys: never "complete match" on a Test (pre-match unscoped ⇒ 1st; in-play-only ⇒ live card's innings). */
const TEST_SESSION_KEY = /^(team_total_runs|(?:overs|over_runs|fall_runs)_\d+)(_bf)?$/;
/** A line's innings tag (same short forms as `scopeTag`: CMM / 1st INN / 2nd INN). The first-innings score market is its own innings and needs no tag. CMM is only for whole-match markets — not a side session. */
export const innTag = (inn, test = false, key = "") => (inn === 1 ? "1st INN" : inn === 2 ? "2nd INN" : test && key && !TEST_SESSION_KEY.test(key) && key !== "first_innings_runs" ? "CMM" : "");

/**
 * The short face of one live session market. The label is the session ("6 overs"), never the book's full name, so a narrow row still says which session it is.
 * `team` is the fixture's own name when the book spells the side differently ("England Lions" → "England A"). Null when the name is not a stretch of overs.
 */
export function liveOuFace(market, sides = [], test = false) {
  const parsed = parseLiveOu(market, sides);
  if (!parsed) return null;
  return { key: parsed.key, n: parsed.n, inn: parsed.inn, team: parsed.team, label: inningsRunsMarket(parsed.key)?.label ?? oversLabel(parsed.n), innScope: innTag(parsed.inn, test, parsed.key) };
}

/** True when a live OU row belongs on this scope chip. `teamName` null is the match chip; a side's sessions stay on that side. */
export function liveOnScope(market, sides, teamName, scoredTeam) {
  const who = scoredTeam || liveOuFace(market, sides)?.team || liveMarketSide(market, sides);
  if (!teamName) return !who;
  return !!who && teamKey(who) === teamKey(teamName);
}

/** Book-shaped quotes for one session the books only priced after the start, so the market page can open on that line. */
export function liveOuQuotes(doc, fixture, key, team, inn = 0) {
  return liveRows(doc, fixture).flatMap((m) => {
    if (m.kind !== "ou" || !(m.line > 0)) return [];
    const face = liveOuFace(m.market, [fixture?.a, fixture?.b]);
    if (!face || face.key !== key || (face.inn || 0) !== (inn || 0)) return [];
    if (team) { if (!face.team || teamKey(face.team) !== teamKey(team)) return []; }
    else if (face.team) return [];
    return (m.books || [{ source: m.book || "live", over: m.over, under: m.under }]).map((b) => ({ line: b.line ?? m.line, over: b.over > 1 ? b.over : null, under: b.under > 1 ? b.under : null, source: b.source, live: true }));
  });
}

/** Session chips for one scope (`[fm, label]`), from the in-play list. A session only priced in play is still a market the page can open. */
export function liveSessionChips(doc, fixture, teamName) {
  const seen = new Map();
  for (const m of liveRows(doc, fixture)) {
    if (m.kind !== "ou") continue;
    const face = liveOuFace(m.market, [fixture?.a, fixture?.b], isMultiDay(fixture?.fmt));
    if (!face) continue;
    if (teamName) { if (!face.team || teamKey(face.team) !== teamKey(teamName)) continue; }
    else if (face.team) continue;
    const fm = fancyFm(face.key, face.inn);
    if (!seen.has(fm)) seen.set(fm, [fm, [face.innScope, face.label].filter(Boolean).join(" · "), face.n]);
  }
  return [...seen.values()].sort((a, b) => a[2] - b[2]).map(([fm, lab]) => [fm, lab]);
}
const abbr = (n) => { const w = String(n || "").replace(/\(W\)/i, "").trim().split(/\s+/).filter(Boolean); return (w.length > 1 ? w.map((x) => x[0]).join("") : (w[0] || "?")).slice(0, 3).toUpperCase(); };

/** A market row as the Match Fancy tab shows it: the engine's numbers (`marketRow`) plus the id the link carries and the label (the side's short name in front when `nameInLabel`). `innScope` is the short tag (CMM / 1st INN) for the meta line beside odds — same job as props `scopeTag`, not in the title. */
const withLabel = (r, label, nameInLabel, test = false) => ({
  ...r,
  id: fancyFm(`${r.scope}:${r.key}`, r.inn) + (r.live ? ":live" : ""),
  label: [nameInLabel && r.team ? abbr(r.team) : "", r.batFirst ? BAT_FIRST_TAG : "", label(r.key)].filter(Boolean).join(" · "),
  innScope: innTag(r.inn, test, r.key),
});

/** `overviewRows` of `keys` ([key, label] pairs), each with its id and label. `label` names a key the pairs do not. */
export function buildOverview({ store, doc, fxInfo, ms, scope, teamName, keys, label, ground, inn = 0, nameInLabel = false, batFirstOf }) {
  return overviewRows({ store, doc, fxInfo, ms, scope, teamName, keys: keys.map(([k]) => k), ground, inn, batFirstOf }).map((r) => withLabel(r, label, nameInLabel, isMultiDay(fxInfo?.fmt)));
}

/** `fancyOverview` with each row labelled ("Total runs", "IND · Runs"); `innScope` carries CMM / 1st INN for the meta line. */
export function collectOverview({ store, doc, fxInfo, ms, teams, ground, batFirstOf }) {
  const matchLabel = (k) => MATCH_KEYS.find(([id]) => id === k)?.[1] ?? MATCH_MARKETS[k]?.label ?? k;
  const teamLabel = (k) => TEAM_KEYS.find(([id]) => id === k)?.[1] ?? TEAM_TOTAL_MARKETS[k]?.label ?? (oversN(k) ? oversLabel(oversN(k)) : k);
  return fancyOverview({ store, doc, fxInfo, ms, teams, ground, batFirstOf }).map((r) => (r.scope < 0 ? withLabel(r, matchLabel, false, isMultiDay(fxInfo?.fmt)) : withLabel(r, teamLabel, true, isMultiDay(fxInfo?.fmt))));
}

/**
 * Where a fixture's history stops, to hand to the samples below: before the two sides' own meeting and all that came after it (`historyEdge`, the player rows' own rule), so a match's figures never
 * count towards its own lines. Empty before the start. `teams` is the two sides' team indices.
 */
export function historyCut(store, { fmt, gender, teams, start }, now = Date.now()) {
  const edge = historyEdge(start, now);
  if (!edge) return {};
  const M = store.M, [a, b] = teams, meetings = [];
  for (let m = 0; m < store.n; m++) if (M.f[m] === fmt && M.g[m] === gender && M.d[m] <= edge.next && ((M.a[m] === a && M.b[m] === b) || (M.a[m] === b && M.b[m] === a))) meetings.push({ date: M.d[m], m });
  const own = edge.own(meetings);
  return own ? { end: own.m } : { until: edge.last };
}

/** The matches a fixture's lines are scored on: each side's last `WINDOW` in the format, and the last `GROUND_WINDOW` at the ground (the data spells one ground several ways). `f` is a schedule row. */
export function fancyInputs(store, f, now = Date.now()) {
  const fmt = FORMATS.indexOf(f.fmt), gender = f.gender === "female" ? 1 : 0;
  const cut = historyCut(store, { fmt, gender, teams: [f.a_ix, f.b_ix], start: f.start }, now);
  const ms = [...new Set([f.a_ix, f.b_ix].filter((i) => i >= 0).flatMap((i) => selectMatches(store, { fmt, gender, ...cut, team: i, lastN: WINDOW })))].sort((x, y) => x - y);
  const venue = venueIndices(store, f.venue);
  const ground = venue.length ? selectMatches(store, { fmt, gender, ...cut, venue, lastN: GROUND_WINDOW }) : undefined;
  return { ms, ground, teams: [[f.a, f.a_ix], [f.b, f.b_ix]], batFirstOf: batFirstSamples(store, { fmt, gender, here: venue, cut }) };
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;
/** "2026-11-01 13:40 IST" for a time in ms: the same spelling the pipeline's alert file uses. */
export const istLabel = (ms) => `${new Date(ms + 330 * 60e3).toISOString().slice(0, 16).replace("T", " ")} IST`;

/**
 * The pre-match fancy edges worth announcing, for `fixtures` (schedule rows) against the book file `doc`: for each match that has not started (the schedule gives a time), has both sides in
 * the data and has fancy lines listed, the market rows from `fancyOverview` whose better side clears `ALERT` (edge, played games), best edge first and `ALERT.PER_MATCH` per match.
 * Each carries a stable `alert_id` (the match, the market, the team, the innings and the side, not the line: a line that moves is the same alert) and the side's own line and best price.
 */
export function fancyEdgeAlerts({ store, doc, fixtures, now = Date.now() }) {
  const out = [];
  for (const f of fixtures || []) {
    const start = String(f?.start || "").length > 10 ? Date.parse(f.start) : NaN;
    if (!(start > now) || !(f.a_ix >= 0) || !(f.b_ix >= 0) || f.noProps || !fixtureBooks(doc, f).fancy) continue;
    const fxInfo = { a: f.a, b: f.b, fmt: f.fmt, startMs: start }, id = f.id || `${f.start}|${f.a}|${f.b}`;
    const rows = fancyOverview({ store, doc, fxInfo, ...fancyInputs(store, f, now) })
      .filter((r) => !r.alt && r.edge != null && r.edge >= ALERT.MIN_EDGE && r.edge <= ALERT.MAX_EDGE && r.played >= ALERT.MIN_GAMES);
    for (const r of rows.slice(0, ALERT.PER_MATCH)) {
      const over = r.side === "over";
      out.push({ alert_id: [id, r.key, r.team || "", r.inn, r.side].join("|"), fixture_id: f.id || null, match: `${f.a} vs ${f.b}`, format: f.fmt, series: f.series || "", start_utc: new Date(start).toISOString().replace(/\.\d+Z$/, "Z"), start_ist: istLabel(start),
        key: r.key, team: r.team, inn: r.inn, side: r.side, line: over ? r.overLine : r.underLine, best_odds: over ? r.over : r.under, best_source: over ? r.overBook : r.underBook,
        hits: r.hits, played: r.played, window: WINDOW, chance: r4(r.chance), edge: r4(r.edge), edge_pct: Math.round(r.edge * 1000) / 10, bat_first: r.batFirst });
    }
  }
  return out.sort((a, b) => b.edge - a.edge || (a.alert_id < b.alert_id ? -1 : a.alert_id > b.alert_id ? 1 : 0));
}
