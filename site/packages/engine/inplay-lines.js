// In-play lines: what the price feed lists once a match has started, as plain functions (no fetch, no DOM). The feed is one JSON of matches with quotes;
// a quote is `{ group_name, label, side, line, handicap, odds_dec, n2 }`. Every market it lists is kept (names seen on a started match, probed from a workflow run):
//   "<player> Innings Runs"        player_runs: Over / Under a line on that batter's runs in his current innings
//   "<team> 1st Inns Runs"         team_runs: Over / Under a line on that side's innings total (1st .. 4th)
//   any other Over / Under line    ou: the market's own name ("Runs in First 20 Overs", "Runs at Fall of 3rd Wicket", "Wickets Lost for 100 Runs", the next over's runs ...)
//   everything else                pick: the market's name and its outcomes with their prices (top batter, method of dismissal, milestones, match winner, ...)
// A price is decimal, back only, exactly as listed. Props takes live player markets. Match Fancy takes the other displayed markets;
// the ones our overs tape can judge (`keepLiveOu`: runs over a stretch of overs, in one over, at the fall of a numbered wicket) are also scored and open a market page.
import { genderClash, genderOf, isMultiDay } from "./util.js";
import { namesMatch, teamKey } from "./live.js";

/** The scope of a line (as `lines.js` `lineScope`): 0 the whole match, 1 or 2 the batter's own side's innings of a Test. */
const lineScope = (l) => l?.inn || 0;
const PLAYER = /^(.+?)\s+Innings Runs$/i;
const TEAM = /^(.+?)\s+(1st|2nd|3rd|4th)\s+Inns(?:ings)?\s+Runs$/i;
/** The price feed's book, as the site publishes it (the same name its pre-match lines carry). */
export const FEED_BOOK = "bet365";
/** Most lines kept for one match, and outcomes for one pick market. */
export const MAX_LINES = 160, MAX_OUTCOMES = 12;

const sideOf = (q) => {
  const s = String(q.side || q.label || "").trim().toLowerCase();
  return s.startsWith("over") ? "over" : s.startsWith("under") ? "under" : null;
};
const price = (v) => (Number.isFinite(+v) && +v > 1 ? Math.round(+v * 1000) / 1000 : null);
const KIND_ORDER = { team_runs: 0, player_runs: 1, ou: 2, pick: 3 };
/** Match winner style markets are not props or fancy: left out whichever book lists them. */
export const SKIP_MARKET = /^(match winner|match odds|match betting|2-way match|draw no bet|double chance|to win the match|team to lead)/i;

/** Markets nothing on our live feed can settle (one over or delivery, the fall of a wicket, wickets lost, how a wicket falls, who is next, odd / even): never shown, whatever else the name says. */
const NOT_SETTLEABLE = /fall of|wickets?\b|dismissal|how out|\bdeliver|\bballs?\b|next (?:over|batt|bowl|wicket)|\b(?:in|of|for|off)\s+(?:the\s+)?over\s+\d|\b(?:odd|even)\b|single over/i;
/** Runs over a stretch of overs: "Runs in First 20 Overs", "Overs 0-10 ...", "6 Over Runs", "Powerplay". A single over ("Runs in over 3") is not one. */
const OVER_RANGE = /\b(?:first|1st|opening)\s+\d+\s+overs?\b|\bovers?\s+\d+\s*-\s*\d+|\b\d+\s*-\s*\d+\s+overs?\b|\b\d+\s+overs?\s+(?:runs?|session)|\bpowerplay\b/i;
const SINGLE_OVER_RUNS = /^(?<side>.+?)\s+runs?\s+in\s+(?:the\s+)?over\s+(\d+)\b/i;
const FALL_RUNS = /^(?<side>.+?)\s+runs?\s+at\s+(?:the\s+)?fall\s+of\s+(?:wicket\s+(\d+)|(\d+)(?:st|nd|rd|th)\s+wicket)\b/i;
const NON_RUNS = /\b(?:odd|even|deliver\w*|balls?|wickets?\s+lost)\b/i;
/** Names that are not a first-N-overs run total however many overs they mention: a count of something else, a wicket's stand, one over ("Only 10 Over"), or a stretch that does not start at the beginning. */
const NOT_OVER_TOTAL = /boundar|\bfours?\b|\bsix(?:es)?\b|\bwkts?\b|p(?:artner)?ship|\bcaught\b|\bwides?\b|\bextras?\b|\bdots?\b|\bonly\b|\b\d+\s+to\s+\d+\b|\bovers?\s+(?:[2-9]|[1-9]\d+)\s*-\s*\d+/i;
/** One ball: it is over before a snapshot a minute old reaches the page. */
const ONE_BALL = /\bdeliver(?:y|ies)\b|\b(?:\d+(?:st|nd|rd|th)|next)\s+ball\b|\bball\s+\d|\b\d+\.\d\s+ball\b/i;

const BATTER_TOTAL = /^(.+?)\s+(balls(?: faced)?|boundaries)$/i;
/** Feed I / Feed K house style: "{player} · Fours|Sixes|Wickets|Points". */
const PLAYER_DOT_STAT = /^(.+?) · (Fours|Sixes|Wickets|Points)$/i;
const DOT_STAT = { Fours: "fours", Sixes: "sixes", Wickets: "wickets", Points: "points" };
const NON_BATTER = /\b(?:total|team|match|innings?|overs?|wickets?|wkts?|p(?:artner)?ship|first|next|only|combined|most)\b|[0-9/]/i;
const DISMISSAL_METHOD = /\b(?:dismissal[ -]method|method of dismissal)\b/i;
const WICKET_CAUGHT = /^(.+?\s+\d+(?:st|nd|rd|th))\s+(?:wkt|wicket)\s+caught out$/i;
const EXPLICIT_CAUGHT = /^(.+?)\s+(?:to be |will be )?caught(?: out)?$/i;
/** VBET-style "2nd Inning S Luus" / "1st Innings A Dercksen" baked into the player field. */
const PLAYER_INN_PREFIX = /^(?:([12])(?:st|nd)|1st|2nd)\s+innings?\s+(.+)$/i;

/** Strip a leading 1st/2nd innings tag from a player spelling; `{ player, inn }` with `inn` null when none. */
export function cleanPlayerScope(name) {
  const m = PLAYER_INN_PREFIX.exec(String(name || "").trim());
  if (!m) return { player: String(name || "").trim(), inn: null };
  const ord = (m[1] || m[0]).toString();
  return { player: m[2].trim(), inn: /^2/.test(ord) ? 2 : 1 };
}

function propName(market, sides) {
  const batter = market.kind === "ou"
    ? (PLAYER_DOT_STAT.exec(market.market) || BATTER_TOTAL.exec(market.market))
    : market.kind === "pick" ? EXPLICIT_CAUGHT.exec(market.market) : null;
  const name = batter?.[1].trim();
  return name && !NON_BATTER.test(name) && !sides.some((side) => sameTeam(side, name)) ? name : null;
}

const batterStat = (market) => {
  if (market.kind === "pick") return "caught";
  const dot = PLAYER_DOT_STAT.exec(market.market || "");
  if (dot) return DOT_STAT[dot[2]] || "boundaries";
  return /\bballs(?: faced)?$/i.test(market.market || "") ? "balls" : "boundaries";
};

/** Display genuine binary quotes for a caught dismissal, including a single wicket's 0.5 line. */
function displayMarket(l) {
  const name = String(l?.market || "").trim();
  const method = DISMISSAL_METHOD.exec(name), wicket = l.kind === "ou" && WICKET_CAUGHT.exec(name);
  const caught = l.kind === "pick" && EXPLICIT_CAUGHT.exec(name);
  if (!method && !wicket && !caught) return l;
  let yes, no;
  if (wicket && l.line === 0.5) {
    yes = l.over; no = l.under;
  } else if (l.kind === "pick" && l.outcomes?.every((o) => /^(caught|not caught|yes|no)$/i.test(o.label?.trim()))) {
    yes = l.outcomes.find((o) => /^(caught|yes)$/i.test(o.label.trim()))?.price;
    no = l.outcomes.find((o) => /^(not caught|no)$/i.test(o.label.trim()))?.price;
    if (method && !(yes > 1 && no > 1)) return null;
  }
  const outcomes = [{ label: "Yes", price: yes }, { label: "No", price: no }].filter((o) => o.price > 1);
  if (!outcomes.length) return null;
  const subject = wicket?.[1] || caught?.[1] || name.slice(0, method.index).trim();
  const title = /\d(?:st|nd|rd|th)$/i.test(subject) ? subject + " Wicket" : subject;
  return { ...l, kind: "pick", market: [title, "Caught"].filter(Boolean).join(" "), outcomes };
}

/** An in-play over / under or pick market the page lists: all of them but match winner and single balls. Which of them can also be scored is `parseLiveOu`. */
export const shownLive = (l) => {
  const name = String(l?.market || "").trim();
  if (!name || SKIP_MARKET.test(name) || ONE_BALL.test(name) || !displayMarket(l)) return false;
  return l.kind === "ou" ? Number.isFinite(l.line) : l.kind === "pick" && !!l.outcomes?.length;
};

/** The only part of an in-play snapshot `/api/live` needs: matches with a line it can price. Just the identity fields, so it can be fetched without `matches`. */
export const inplayOffers = (matches) => (matches || [])
  .filter((o) => (o.lines || []).some((l) => l.kind === "player_runs" || l.kind === "team_runs" || shownLive(l)))
  .map(({ home, away, kickoff }) => ({ home, away, kickoff }));

const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const OVER_NO = /(?:\b(\d+(?:st|nd|rd|th))\s+over\b|\bover\s+(\d+)\b)/i;
const PLAYER_STAT = / · (?:Fours|Sixes|Wickets|Points)$/;
const ODD_EVEN = /\bodd\s*(?:\/|or)\s*even\b/i;
/**
 * The title of a live market the page cannot score, in one house style (the scored rows read "AND · Over 1 runs"): the side's name is dropped (its badge and the "AND ·" prefix say it), the book's
 * capitals and separators are tidied ("Andhra Runs In Over 2 odd or even" -> "Over 2 · Odd / Even", "2nd Over, Andhra - Total Runs Odd/Even" -> "2nd over · Odd / Even", "Andhra Top Runscorer" -> "Top runscorer").
 * `sides` are the fixture's names; `team` the side the market was matched to (its spelling in the book may differ, so the book's own word is removed too when it leads or trails the name).
 */
export function liveMarketTitle(market, sides = [], team = null) {
  let s = String(market || "").trim();
  if (PLAYER_STAT.test(s)) return s; // a player's own count, already worded: his name keeps its capitals
  if (ODD_EVEN.test(s)) {
    const o = OVER_NO.exec(s);
    if (o) return `${o[1] ? `${o[1]} over` : `Over ${o[2]}`} · Odd / Even`;
  }
  for (const t of [...sides, team].filter(Boolean).sort((a, b) => b.length - a.length)) s = s.replace(new RegExp(`\\b${escRe(t)}\\b`, "ig"), " ");
  s = s.replace(/\s*[,\-–:]\s*/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return String(market || "").trim();
  const words = s.split(" ").map((w, i) => (i === 0 || /[A-Z]{2,}|\d/.test(w) ? w : w.toLowerCase()));
  return words.join(" ").replace(/^./, (c) => c.toUpperCase());
}

/** The prices of a pick market in one line: "Odd" before "Even", else the shortest price first; at most three, then "+N". Names start with a capital. */
export function liveOutcomesLine(outcomes = [], max = 3) {
  const cap = (x) => String(x || "").replace(/^./, (c) => c.toUpperCase());
  const list = outcomes.filter((o) => o?.price > 1).map((o) => ({ ...o, label: cap(o.label) }));
  const oddEven = list.length === 2 && list.every((o) => /^(odd|even)$/i.test(o.label));
  list.sort((a, b) => (oddEven ? (/^odd$/i.test(a.label) ? -1 : 1) : a.price - b.price));
  const shown = list.slice(0, max).map((o) => `${o.label}${o.sub ? ` (${o.sub})` : ""} ${o.price}`);
  return shown.join(" · ") + (list.length > max ? ` · +${list.length - max}` : "");
}

/** The one fixture side a market's name mentions ("Pakistan U19 5th wkt Pship Boundaries"); null when it names none, or both. */
export function liveMarketSide(market, sides = []) {
  const s = String(market || "").toLowerCase();
  const hit = (sides || []).filter((t) => t && s.includes(String(t).toLowerCase())).sort((a, b) => b.length - a.length);
  return hit.length && hit.slice(1).every((t) => hit[0].toLowerCase().includes(t.toLowerCase())) ? hit[0] : null;
}

function inningsRunsQuote(s) {
  if (NON_RUNS.test(s) || /^over\/under\b/i.test(s)) return null;
  const over = SINGLE_OVER_RUNS.exec(s), fall = FALL_RUNS.exec(s);
  const n = Number(over?.[2] ?? fall?.[2] ?? fall?.[3]);
  if (!(Number.isSafeInteger(n) && n > 0 && (over || n <= 10))) return null;
  return { key: `${over ? "over_runs" : "fall_runs"}_${n}`, n, side: (over || fall).groups.side };
}

/** Does the name identify a tracked runs market? */
export const keepLiveOu = (market) => {
  const s = String(market || "");
  return !!inningsRunsQuote(s) || (OVER_RANGE.test(s) && !NOT_SETTLEABLE.test(s) && !NOT_OVER_TOTAL.test(s));
};

/**
 * Map a live OU market name onto a session key we can score (`overs_N`, optional side + innings).
 * `sides` are the fixture's two team names. Null when the name is not a stretch-of-overs market.
 */
export function parseLiveOu(market, sides = []) {
  const s = String(market || "");
  if (!keepLiveOu(s)) return null;
  let inn = 0;
  if (/\b2nd\s+inn/i.test(s) || /\binnings\s*[:\s#-]*2\b/i.test(s)) inn = 2;
  else if (/\b1st\s+inn/i.test(s) || /\binnings\s*[:\s#-]*1\b/i.test(s)) inn = 1;
  const team = sideNamed(s, sides);
  const special = inningsRunsQuote(s);
  if (special) {
    const side = sides.find((t) => sameTeam(t, special.side));
    if (!side || /\b(?:[34](?:rd|th)\s+inn|innings\s*[:\s#-]*[34]\b)/i.test(s)) return null;
    return { key: special.key, n: special.n, team: side, inn };
  }
  let n = 0, m;
  if (/\bpowerplay\b/i.test(s)) n = 6;
  else if ((m = /(?:first|1st|opening)\s+(\d+)\s+overs?/i.exec(s))) n = +m[1];
  else if ((m = /overs?\s+(\d+)\s*-\s*(\d+)/i.exec(s))) n = +m[2];
  else if ((m = /(\d+)\s*-\s*(\d+)\s+overs?/i.exec(s))) n = +m[2];
  else if ((m = /\b(\d+)\s*-\s*(\d+)\s+over\s+runs\b/i.exec(s))) n = +m[2];
  else if ((m = /\b(\d+)\s+overs?\s+(?:runs?|session)\b/i.exec(s))) n = +m[1];
  else if ((m = /\b(\d+)\s+over\s+runs\b/i.exec(s))) n = +m[1];
  if (!(n > 0 && n <= 100)) return null;
  return { key: `overs_${n}`, n, team, inn };
}

const SESSION_WORD = /^(?:runs?|overs?|session|powerplay|total|innings?|inns|1st|2nd|3rd|4th|first|opening|in|of|the|a|an|and)$/i;
/** The fixture side a session name belongs to. A substring hit first ("Bangladesh" in the name); else the leading words, by team key, so "England Lions 6 Over Runs" and "England Lions Runs in First 10 Overs" are both England A. */
function sideNamed(market, sides) {
  const lower = String(market || "").toLowerCase();
  const sub = (sides || []).find((t) => t && lower.includes(String(t).toLowerCase()));
  if (sub) return sub;
  const kept = String(market || "").replace(/[^a-zA-Z\s]/g, " ").split(/\s+/).filter((w) => w && !SESSION_WORD.test(w));
  for (let n = kept.length; n > 0; n--) {
    const key = teamKey(kept.slice(0, n).join(" "));
    const hit = (sides || []).find((t) => t && teamKey(t) === key);
    if (hit) return hit;
  }
  return null;
}

const MILESTONE = /milestone|to score (?:a |an |at least )?(?:\d+|fifty|half[- ]?century|hundred|century)|\b\d+\+\s*runs?\b|\b(?:half[- ]?century|century|fifty|hundred)\b/i;
const NOT_PLAYER_MILESTONE = /most runs|top (?:bat|bowl)|team|partnership|fastest|highest|first (?:wicket|innings)|total/i;
const rungOf = (s) => {
  const t = String(s || ""), m = /(\d{1,3})\s*\+/.exec(t) || /(?:score|reach|make|get|at least)\s+(?:a |an )?(\d{1,3})\b/i.exec(t) || /\b(\d{1,3})\s+runs?\b/i.exec(t);
  if (m) return +m[1];
  return /half[- ]?century|fifty/i.test(t) ? 50 : /century|hundred/i.test(t) ? 100 : null;
};
const GENERIC = /^(?:to|any|a|an|batter|batsman|player|runs?)$/i;
/**
 * A batter's milestone picks (a pick market from the feed) as `{ player, rung, line, over, under }` rows: "<player> To Score 50+" with Yes / No, or "To Score a Century" / "Batter Milestones" with the batters as outcomes
 * ("<player>", "<player> 50+"). `line` is the rung less a half (50 runs is 49.5, as the books list a half-century), `over` the Yes price, `under` the No price when there is one. Anything else gives [].
 */
export function milestoneRows(pick) {
  const name = String(pick?.market || "");
  if (!MILESTONE.test(name) || NOT_PLAYER_MILESTONE.test(name)) return [];
  const head = /^(.+?)\s+(?:milestones?|to score\b|\d+\+|(?:half[- ]?century|century|fifty|hundred)\b)/i.exec(name)?.[1]?.trim();
  const named = head && !GENERIC.test(head) && !/^(?:to|batter|batsman|player)\b/i.test(head) ? head : null;
  const rows = new Map();
  const put = (player, rung, side, p) => {
    if (!player || !Number.isFinite(rung) || rung < 5 || rung > 300) return;
    const k = `${player}|${rung}`, r = rows.get(k) || { player, rung, line: rung - 0.5, over: null, under: null };
    if (side === "no") r.under = Math.max(r.under ?? 0, p) || null; else r.over = Math.max(r.over ?? 0, p) || null;
    rows.set(k, r);
  };
  for (const o of pick.outcomes || []) {
    const label = String(o.label || "").trim(), p = o.price;
    if (/^no$/i.test(label)) { if (named) put(named, rungOf(name), "no", p); continue; }
    if (named) { if (/^yes$/i.test(label) || rungOf(label) != null) put(named, rungOf(label) ?? rungOf(name), "yes", p); continue; }
    const who = label.replace(/\s*[-–(]?\s*\d{1,3}\s*\+?\s*\)?\s*$/, "").replace(/\s+yes$/i, "").trim(), rung = rungOf(label.slice(who.length)) ?? rungOf(o.sub) ?? rungOf(name);
    if (who && !/^(?:yes|no|any other|none|field)$/i.test(who)) put(who, rung, "yes", p);
  }
  return [...rows.values()];
}

/**
 * The lines of one match's quotes, one row per market and line with the best (highest) price per side:
 * `{ kind: "player_runs", player, line, over, under }`, `{ kind: "team_runs", team, inn, line, over, under }`, `{ kind: "ou", market, line, over, under }`
 * and `{ kind: "pick", market, outcomes: [{ label, price, sub? }] }`. A line with a price on one side only is kept with the other null.
 */
export function parseQuotes(quotes) {
  const rows = new Map(), picks = new Map();
  for (const q of quotes || []) {
    const g = String(q.group_name || "").trim(), p = price(q.odds_dec);
    if (!g || p == null || SKIP_MARKET.test(g)) continue;
    const side = sideOf(q), raw = q.handicap ?? q.line, line = raw == null || raw === "" ? NaN : Number(raw);
    if (side && Number.isFinite(line)) {
      let base = null;
      const t = TEAM.exec(g), pl = t ? null : PLAYER.exec(g);
      if (t) base = { kind: "team_runs", team: t[1].trim(), inn: Number(t[2][0]) };
      else if (pl) base = { kind: "player_runs", player: pl[1].trim() };
      else base = { kind: "ou", market: g };
      const key = `${base.kind}|${base.team || base.player || base.market}|${base.inn || 0}|${line}`;
      const row = rows.get(key) || { ...base, line, over: null, under: null };
      if (row[side] == null || p > row[side]) row[side] = p;
      rows.set(key, row);
      continue;
    }
    const label = String(q.label ?? "").trim();
    if (!label) continue;
    const pick = picks.get(g) || { kind: "pick", market: g, outcomes: [] };
    const sub = String(q.n2 ?? "").trim();
    const have = pick.outcomes.find((o) => o.label === label && (o.sub || "") === sub);
    if (have) { if (p > have.price) have.price = p; } else if (pick.outcomes.length < MAX_OUTCOMES) pick.outcomes.push({ label, price: p, ...(sub ? { sub } : {}) });
    picks.set(g, pick);
  }
  return [...rows.values(), ...picks.values()]
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || String(a.market || a.team || a.player || "").localeCompare(String(b.market || b.team || b.player || "")) || (a.line ?? 0) - (b.line ?? 0))
    .slice(0, MAX_LINES);
}

/** The feed's matches that have started: `{ home, away, league, kickoff, lines }`. Matches with no line read here are dropped. */
export function parseInplayFeed(doc) {
  return (doc?.matches || []).filter((m) => m.in_play).map((m) => ({
    home: String(m.home || ""), away: String(m.away || ""), league: String(m.league || ""), kickoff: m.kickoff_utc || null, lines: parseQuotes(m.quotes),
  })).filter((m) => m.lines.length);
}

const splitMatch = (s) => String(s || "").split(/\s+vs\.?\s+/i);
const heldOf = (l) => (l.held ? { held: true, ...(l.heldAt ? { heldAt: l.heldAt } : {}) } : {});
const flat = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
const pairOf = (a, b) => [teamKey(a), teamKey(b)].filter(Boolean).sort().join("|");
const matchPair = (e) => (e.home ? pairOf(e.home, e.away) : pairOf(...splitMatch(e.match)));

/** A level the books often leave off a side's name ("Bangladesh" for "Bangladesh U19", "India" for "India A"). */
const LEVEL = /\s+(?:u-?\d{2}|a|xi|ii|women|w)$/i;
const core = (n) => teamKey(String(n || "").replace(LEVEL, ""));
/** The same side, spelled alike or one with a level the other leaves off. */
export const sameTeam = (a, b) => { const x = teamKey(a), y = teamKey(b); return !!x && !!y && (x === y || (core(a) === core(b) && (core(a) === x || core(b) === y))); };
const HOURS_3 = 3 * 3600e3;
const near = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - y) <= HOURS_3; };
/** Compare kickoffs for both exact side names and aliases, since the same teams can play more than once. */
function samePair(e, m, startOf = e.start_utc) {
  const [eh, ea] = e.home ? [e.home, e.away] : splitMatch(e.match);
  if (!near(startOf, m.kickoff) || genderClash(e, m)) return false;
  if (pairOf(eh, ea) === pairOf(m.home, m.away)) return true;
  return (sameTeam(eh, m.home) && sameTeam(ea, m.away)) || (sameTeam(eh, m.away) && sameTeam(ea, m.home));
}

const overProb = (o, u) => (o > 1 && u > 1 ? 1 / o / (1 / o + 1 / u) : null);
/** The line a market opened at: of the earlier entries (each with books), the one whose best-priced book is nearest evens, as `{ line, over, under }`; null when there is none. */
function openedOf(entries) {
  let best = null;
  for (const e of entries) {
    for (const b of e.books || [e]) {
      const p = overProb(b.over, b.under), far = p == null ? 1 : Math.abs(p - 0.5);
      if (!best || far < best.far) best = { far, line: e.line, over: b.over ?? null, under: b.under ?? null };
    }
  }
  return best ? { line: best.line, over: best.over, under: best.under } : null;
}

/** A "side total" whose side ends in a dash is a batter's runs; one whose side is a stretch of overs ("<team> Overs 0-45") is a session. Lines saved that way are still read back. */
const normalLine = (l) => {
  if (l.kind !== "team_runs") return l;
  if (/\s-$/.test(l.team || "")) return { ...l, kind: "player_runs", player: l.team.slice(0, -2).trim(), team: undefined, inn: undefined };
  return /\bovers?\b/i.test(l.team || "") ? { ...l, kind: "ou", team: undefined, inn: undefined, market: `${l.team} Runs ${l.inn === 2 ? "2nd" : "1st"} innings` } : l;
};

/** A session's identity from its parts: the market key (`overs_6`, `fall_runs_2`), the side and, only for a second turn, the innings. */
export const sessionId = (key, team, inn) => `session|${key}|${core(team)}|${inn === 2 ? 2 : 0}`;
/** A side's innings total. */
export const totalId = (team, inn) => `total|${core(team)}|${inn || 1}`;

/**
 * Which market a snapshot line is, whatever its line, price, book or the book's wording ("Runs at Fall of 2nd Wicket" and "Runs At Fall Of Wicket 2" are one):
 * a line that moves by a run is the same market. `sides` are the match's two names.
 */
export function marketId(l, sides = []) {
  // Append |1 / |2 only when scoped so unscoped trail keys stay `player|runs|name` (backward compatible).
  const scope = lineScope(l), scopeSuffix = scope ? `|${scope}` : l.whole ? "|match" : "";
  if (l.kind === "player_runs") return `player|runs|${flat(cleanPlayerScope(l.player).player)}${scopeSuffix}`;
  if (l.kind === "team_runs") return totalId(l.team, l.inn);
  if (l.kind === "pick") return `pick|${flat(l.market)}`;
  const batter = propName(l, sides);
  if (batter) return `player|${batterStat(l)}|${flat(batter)}${scopeSuffix}`;
  const s = parseLiveOu(l.market, sides);
  // "Only 6th Wkt Boundaries" is another book's "6th wkt Pship Boundaries"
  return s && (s.team || !liveMarketSide(l.market, sides)) ? sessionId(s.key, s.team, s.inn) : `ou|${flat(l.market).replace(/\bonly (\d+(?:st|nd|rd|th)) (?:wkt|wicket) boundaries\b/, "$1 wkt pship boundaries")}`;
}

/** How much closer to evens another line must be before the one a market already stands at is left for it (two books a run apart would otherwise swap it every read). */
const KEEP_EVENS = 0.08;
/**
 * The one line a market stands at, of everything quoted on it: offered quotes before held ones (else the last held), then the line priced nearest evens, then (an exchange's Yes and No
 * are two one-sided numbers) the Over one, then the one more books quote.
 * `prev`, the line it stood at, is kept while it is still quoted and nearly as close to evens.
 */
export function mainLine(quotes, prev = null) {
  const open = quotes.filter((q) => !q.held);
  const last = open.length ? null : quotes.map((q) => q.heldAt || "").sort().at(-1);
  const lines = new Map();
  for (const q of open.length ? open : quotes.filter((x) => (x.heldAt || "") === last)) {
    const p = overProb(q.over, q.under), far = p == null ? 1 : Math.abs(p - 0.5), at = lines.get(q.line) || { line: q.line, far: 1, n: 0, over: false };
    lines.set(q.line, { line: q.line, far: Math.min(at.far, far), n: at.n + 1, over: at.over || q.over > 1 });
  }
  const best = [...lines.values()].sort((a, b) => a.far - b.far || Number(b.over) - Number(a.over) || b.n - a.n || a.line - b.line)[0];
  const was = lines.get(prev);
  return was && was.far <= best.far + KEEP_EVENS ? was.line : best?.line ?? null;
}

/**
 * A match's snapshot lines with each market once: only the quotes at the line it stands at (the writer's `main` stamp when there is one, else `mainLine`), plus, for a side or session
 * with no Under there, the Under a run away (an exchange's No), which keeps its own number (`underLine`). A session or other over / under market becomes one entry with the best
 * price per side and its books in `books`; batter and side-total quotes stay one per book (they are joined later).
 * A pick listed by several books is taken from the fullest offered one; milestone picks are left as they are.
 */
export function collapseLines(lines, sides = []) {
  const markets = new Map();
  for (const raw of lines || []) {
    const l = normalLine(raw), id = marketId(l, sides);
    if (!markets.has(id)) markets.set(id, []);
    markets.get(id).push(l);
  }
  return [...markets].flatMap(([id, group]) => {
    if (group[0].kind === "pick") {
      if (milestoneRows(group[0]).length) return group;
      return [[...group].sort((a, b) => Number(!!a.held) - Number(!!b.held) || (b.outcomes?.length || 0) - (a.outcomes?.length || 0))[0]];
    }
    const stamped = group.find((l) => l.main && !l.held);
    const at = stamped ? stamped.line : mainLine(group);
    let here = group.filter((l) => l.line === at);
    if (here.some((l) => !l.held)) here = here.filter((l) => !l.held);
    if (!here.length || id.startsWith("player|")) return here;
    if (!here.some((l) => l.under > 1)) {
      const near = group.filter((l) => !(l.over > 1) && l.under > 1 && !!l.held === !!here[0].held && Math.abs(l.line - at) <= 1).sort((a, b) => Math.abs(a.line - at) - Math.abs(b.line - at))[0];
      if (near) here = here.concat(group.filter((l) => l.line === near.line && !(l.over > 1) && !!l.held === !!near.held));
    }
    if (here[0].kind !== "ou") return here;
    const top = (side) => here.reduce((best, l) => (l[side] > (best?.[side] ?? 0) ? l : best), null);
    const over = top("over"), under = top("under"), face = over || under || here[0];
    return [{ ...face, line: at, over: over?.over ?? null, under: under?.under ?? null, ...(under && under.line !== at ? { underLine: under.line } : {}), books: here.map((l) => ({ source: l.book || FEED_BOOK, line: l.line, over: l.over ?? null, under: l.under ?? null })) }];
  });
}

/** One row per batter, stat and innings: of the lines quoted on it only the one it stands at is kept. A milestone rung ("50+") is its own market and stays. */
function onePerBatter(rows) {
  const markets = new Map();
  for (const r of rows) {
    if (r.books.every((b) => b.milestone)) continue;
    const k = `${r.pid}|${r.stat}|${lineScope(r)}`;
    if (!markets.has(k)) markets.set(k, []);
    markets.get(k).push(r);
  }
  const drop = new Set();
  for (const group of markets.values()) {
    const quotes = group.flatMap((r) => r.books.map((b) => ({ ...b, line: r.line })));
    const at = quotes.find((q) => q.main && !q.held)?.line ?? mainLine(quotes);
    for (const r of group) if (r.line !== at) drop.add(r);
  }
  return rows.filter((r) => !drop.has(r)).map((r) => ({ ...r, books: r.books.map(({ main: _m, milestone: _s, ...b }) => b) }));
}

/**
 * The lines data (`{ lines, fancy }`, what the tables read) with live player props and team totals folded in alongside pre-match rows (two rows when both exist; tables then split Pre-match / In-play):
 * - a batter's innings-runs line becomes a `lines` entry (`live: true`, `opened` from `first` via `stampFirst`);
 * - player fours / sixes / wickets / points / balls / boundaries (`"{player} · Fours"` etc.) become Props rows the same way;
 * - a side's innings-total becomes a `fancy` entry (`live: true`) beside any pre-match `team_total_runs` for that side and innings;
 * - a milestone at a rung with no pre-match line at that rung becomes a props row; a rung that was priced stays pre-match only;
 * - every other line (over / under or pick, `shownLive`), and a batter who cannot be linked, goes to `live`: `[{ home, away, start_utc, fmt, markets }]`, shown as live rows.
 * Innings scope: explicit `inn` on the snapshot (or a "1st/2nd Inning(s)" prefix on the player name) wins; else current dig only for unscoped player_runs / "innings runs"; else unscoped (CMM).
 * `resolve(name, [home, away])` links a book's player name to `{ pid, name, team }` (or null). `soFarOf` / `teamRunsOf` are kept for callers but no longer gate what is shown. A match the books never priced before it started takes its fixture from `fixtures`. Returns `doc` itself when there is nothing live.
 * @param {any} doc
 * @param {any} inplay
 * @param {any} [resolve]
 * @param {any[]} [fixtures]
 * @param {((team: string, sides: string[]) => number | null) | null} [innOf]
 * @param {((name: string, sides: string[]) => number | null) | null} [_soFarOf]
 * @param {((team: string, inn: number, sides: string[], fmt: string) => number | null) | null} [_teamRunsOf]
 */
export function liveMerge(doc, inplay, resolve, fixtures = [], innOf = null, _soFarOf = null, _teamRunsOf = null) {
  const pairs = new Map();
  const pairOf = (row) => {
    if (!pairs.has(row)) pairs.set(row, matchPair(row));
    return pairs.get(row);
  };
  const started = inplay?.matches || [];
  if (!doc || !started.length) return doc;
  let lines = [...(doc.lines || [])], fancy = [...(doc.fancy || [])];
  const live = [];
  for (const m of started) {
    // the match as the books priced it before the start; else the site's own fixture for it (a match no book priced still gets its live lines)
    // a women's offer does not borrow an unmarked line while the men of both sides play at the same time: it is most likely theirs
    const female = genderOf(m) === "female";
    const menPlay = female && (fixtures || []).some((f) => f.gender === "male" && samePair({ home: f.a, away: f.b, gender: "male" }, { ...m, gender: "male" }, f.start));
    const usable = (x) => samePair(x, m) && !(menPlay && !genderOf(x));
    let ref = lines.find(usable) || fancy.find(usable);
    if (!ref) {
      const fx = (fixtures || []).find((f) => samePair({ home: f.a, away: f.b, gender: f.gender }, m, f.start));
      if (fx) ref = { match: `${fx.a} vs ${fx.b}`, home: fx.a, away: fx.b, start_utc: fx.start, fmt: fx.fmt, competition: fx.series || "", ...(fx.gender === "female" ? { gender: fx.gender } : {}), fromFixture: true };
    }
    if (!ref) continue;
    const pair = pairOf(ref), [refHome, refAway] = ref.home ? [ref.home, ref.away] : splitMatch(ref.match);
    const info = { home: refHome, away: refAway, start_utc: ref.start_utc, fmt: ref.fmt, competition: ref.competition, ...(female ? { gender: "female" } : {}) };
    const label = ref.match || `${refHome} vs ${refAway}`, markets = [], addLines = [], addFancy = [];
    // a batter the books priced before the start is linked through those lines (the same book spells him the same way: "M Taha"); anyone else through `resolve`
    const innsOf = (team) => (isMultiDay(ref.fmt) && innOf ? innOf(team || "", [refHome, refAway]) || 0 : 0);
    const sides = [refHome, refAway];
    const known = lines.filter((x) => x.pid && usable(x));
    const link = (name) => {
      const exact = known.filter((x) => [x.book_name, x.player].some((n) => flat(n) === flat(name)));
      const hits = exact.length ? exact : known.filter((x) => namesMatch(x.book_name || x.player, name) || namesMatch(x.player, name));
      const hit = hits[0];
      return hit && hits.every((x) => x.pid === hit.pid)
        ? { pid: hit.pid, name: hit.player, team: hit.team }
        : resolve?.(name, sides) || null;
    };
    /**
     * Scope for a live prop: explicit `inn` on the snapshot wins; else current dig only for unscoped
     * player_runs / "innings runs" (Book A style); else unscoped (CMM) — never invent 1st innings for fours etc.
     */
    const propInn = (l, team, cleanedInn = null) => {
      if (l.whole) return 0; // the book's whole-match line: never the current dig
      if (cleanedInn === 1 || cleanedInn === 2) return cleanedInn;
      if (Number.isFinite(l.inn) && l.inn >= 1) return l.inn;
      if (l.kind === "player_runs" || /innings runs$/i.test(l.market || "")) return innsOf(team);
      return 0;
    };
    const putProp = (l, player, stat) => {
      const cleaned = cleanPlayerScope(player);
      const who = link(cleaned.player);
      const inn = propInn(l, who?.team, cleaned.inn);
      if (!who?.pid || stat === "caught") {
        markets.push({ ...l, player: who?.name || cleaned.player, book_name: cleaned.player, pid: who?.pid, team: who?.team, stat, inn, book: l.book || FEED_BOOK });
        return;
      }
      const quote = { source: l.book || FEED_BOOK, kind: "bookmaker", over: l.over, under: l.under, live: true, ...heldOf(l), ...(l.main ? { main: true } : {}), ...(l.first != null ? { opened: l.first } : {}) };
      const at = addLines.find((x) => x.pid === who.pid && x.stat === stat && x.line === l.line && lineScope(x) === inn);
      if (at) at.books.push(quote);
      else addLines.push({ ...info, pid: who.pid, player: who.name || cleaned.player, book_name: cleaned.player, team: who.team || "", stat, ...(inn ? { inn } : {}), line: l.line, match: label, books: [quote] });
    };
    for (const l of collapseLines(m.lines, sides)) {
      if (l.kind === "player_runs") {
        const cleaned = cleanPlayerScope(l.player);
        putProp({ ...l, player: cleaned.player, ...(cleaned.inn ? { inn: cleaned.inn } : {}), kind: "ou", market: cleaned.player + " innings runs" }, cleaned.player, "runs");
      } else if (l.kind === "team_runs") {
        const team = [refHome, refAway].find((t) => sameTeam(t, l.team)) || l.team;
        const opened = l.first != null ? { line: l.first } : null;
        addFancy.push({ match: label, home: refHome, away: refAway, start_utc: ref.start_utc, fmt: ref.fmt, competition: ref.competition, key: "team_total_runs", scope: "team", team, inn: l.inn, line: l.line, over: l.over, under: l.under, source: l.book || FEED_BOOK, kind: "bookmaker", live: true, ...heldOf(l), ...(opened ? { opened: opened.line } : {}) });
      } else if (l.kind === "pick" && milestoneRows(l).length) {
        // a batter's milestone is a props row only when that rung was not priced before the start; a batter who cannot be linked keeps the market as it is listed
        let unlinked = false;
        const msInn = Number.isFinite(l.inn) && l.inn >= 1 ? l.inn : null;
        for (const ms of milestoneRows(l)) {
          const cleaned = cleanPlayerScope(ms.player);
          const who = link(cleaned.player);
          if (!who?.pid) { unlinked = true; continue; }
          const inn = cleaned.inn || msInn || innsOf(who.team);
          if (lines.some((x) => pairOf(x) === pair && x.stat === "runs" && x.pid === who.pid && lineScope(x) === inn && x.line === ms.line && !x.books?.every((b) => b.live))) continue;
          const quote = { source: l.book || FEED_BOOK, kind: "bookmaker", over: ms.over, under: ms.under, live: true, milestone: true, ...heldOf(l) }, at = addLines.find((x) => x.pid === who.pid && x.stat === "runs" && x.line === ms.line && lineScope(x) === inn);
          if (at) at.books.push(quote);
          else addLines.push({ pid: who.pid, player: who.name || cleaned.player, book_name: cleaned.player, team: who.team || "", fmt: ref.fmt, stat: "runs", ...(inn ? { inn } : {}), line: ms.line, match: label, competition: ref.competition, start_utc: ref.start_utc, books: [quote] });
        }
        if (unlinked && shownLive(l)) markets.push({ ...l, book: l.book || FEED_BOOK });
      } else if (shownLive(l)) {
        const market = displayMarket(l);
        const name = propName(market, sides);
        if (name) putProp(market, name, batterStat(market));
        else markets.push({ ...market, book: l.book || FEED_BOOK });
      }
    }
    // the match's "1st innings score" is the same bet as the side's 1st-innings total while only one side has a 1st-innings line (the one batting): it takes the live line too
    const firstSides = new Set(addFancy.filter((f) => f.inn === 1).map((f) => teamKey(f.team)));
    const firstKey = firstSides.size === 1;
    if (firstKey) {
      const was = openedOf(fancy.filter((x) => pairOf(x) === pair && x.key === "first_innings_runs"));
      for (const f of addFancy.filter((x) => x.inn === 1)) addFancy.push({ ...f, key: "first_innings_runs", scope: "match", team: null, inn: undefined, ...(was ? { opened: was.line } : {}) });
    }
    lines = lines.concat(onePerBatter(addLines));
    fancy = fancy.concat(addFancy);
    if (markets.length) live.push({ ...info, markets });
  }
  // what a cache keyed on the lines file's own timestamp must also see: which live player lines there are, and the minute they were read (a row is scored again at most once a minute while a match is on)
  const sig = lines.filter((l) => l.books?.some((b) => b.live)).map((l) => `${l.pid}|${l.stat}|${lineScope(l)}|${l.line}${l.books.every((b) => !b.live || b.held) ? "|held" : ""}`).sort().join(",") + `@${Math.floor((Date.parse(inplay?.asOf) || 0) / 60000)}`;
  return { ...doc, lines, fancy, live, live_sig: sig };
}

/**
 * The lines a player page reads: the pre-match file plus his in-play lines (`merged`, from `liveMerge`) for a stat, innings and match no pre-match line covers. A link that opened an in-play
 * line (`asked`: its stat and line, one no pre-match line stands at and nearer the in-play one) reads that in place of the pre-match lines there. Returns `pre` itself when nothing is added.
 */
export function playerLines(pre, merged, pid, asked = {}) {
  if (!pre?.lines || !merged || merged === pre) return pre;
  const add = [], drop = new Set();
  for (const l of merged.lines || []) {
    if (l.pid !== pid || !l.books?.some((b) => b.live)) continue;
    const there = pre.lines.filter((p) => p.pid === pid && p.stat === l.stat && lineScope(p) === lineScope(l) && samePair(p, { home: l.home, away: l.away, competition: l.competition, kickoff: l.start_utc }));
    if (there.length) {
      const want = asked.stat === l.stat ? asked.line : null;
      if (!Number.isFinite(want) || there.some((p) => p.line === want) || there.some((p) => Math.abs(p.line - want) < Math.abs(l.line - want))) continue;
      for (const p of there) drop.add(p);
    }
    add.push(l);
  }
  return add.length ? { ...pre, lines: [...pre.lines.filter((p) => !drop.has(p)), ...add] } : pre;
}

/** Player markets displayed as quoted when they have no scored Props row. */
export function livePropRows(doc, fixture, stat = "all") {
  const seen = new Set();
  return fixtureMarkets(doc, fixture).filter((m) => {
    const key = [m.player, m.stat, m.line, m.stat === "runs" ? "" : m.book].join("|");
    return m.player && (stat === "all" || stat === m.stat) && !seen.has(key) && !!seen.add(key);
  });
}

/** The row-table rule: a row whose line is in-play (`live`) comes before every pre-match row; the order inside each group is kept. Never reorders by anything else. */
export function inPlayFirst(rows) {
  const live = [], rest = [];
  for (const r of rows || []) (r?.live ? live : rest).push(r);
  return live.concat(rest);
}

/** How long a held (Suspended) live row stays on the In-play tab before tables drop it. Snapshot `HOLD_MS` is longer for archive/trail only. */
export const UI_HOLD_MS = 10 * 60e3;

const heldAgeMs = (heldAt, now) => {
  const t = Date.parse(heldAt);
  return Number.isFinite(t) ? now - t : 0;
};

export const propLiveBooks = (l) => (l?.books || []).filter((b) => b.live);
export const propIsLive = (l) => propLiveBooks(l).length > 0;
export const propIsHeld = (l) => { const live = propLiveBooks(l); return live.length > 0 && live.every((b) => b.held); };
/** Opening live line (`stampFirst` / book `opened`); null when unknown. */
export const propOpened = (l) => { const o = propLiveBooks(l).find((b) => b.opened != null)?.opened; return Number.isFinite(o) ? o : null; };
export const propHeldAt = (l) => propLiveBooks(l).map((b) => b.heldAt).filter(Boolean).sort().at(-1) || null;

export const samePropMarket = (a, b) => !!(a?.pid && a.pid === b?.pid && a.stat === b.stat && lineScope(a) === lineScope(b) && matchPair(a) === matchPair(b));
/** Live prop that also has a frozen pre-match row for the same batter/stat/innings/match. */
export const isDualLiveProp = (lines, liveLine) => (lines || []).some((p) => samePropMarket(p, liveLine) && !propIsLive(p));

export const sameFancyMarket = (a, b) => !!(a?.key && a.key === b?.key && (a.inn || 0) === (b.inn || 0) && teamKey(a.team || "") === teamKey(b.team || "") && matchPair(a) === matchPair(b));
export const isDualLiveFancy = (fancy, liveRow) => (fancy || []).some((f) => !f.live && sameFancyMarket(f, liveRow));

/**
 * Whether a live row stays on the In-play tab.
 * Dual (pre-match exists): drop on out/final/void, or held ≥ UI_HOLD_MS.
 * Solo (live-only): keep through out/final so the table can grade vs opened; drop only when still open and held ≥ UI_HOLD_MS.
 */
export function keepLiveRow({ dual, state, held, heldAt, now = Date.now() }) {
  const aged = held ? heldAgeMs(heldAt, now) : null;
  if (dual) {
    if (state === "out" || state === "final" || state === "void") return false;
    if (held && aged != null && aged >= UI_HOLD_MS) return false;
    return true;
  }
  if (state === "void") return false;
  if (held && (state === "live" || state == null) && aged != null && aged >= UI_HOLD_MS) return false;
  return true;
}

/**
 * Has the over, stretch of overs or wicket a live market names already gone by on the scoreboard (`match`, the live feed's)? Only then is a market no book offers
 * finished rather than paused. False whenever the name, its side or that side's innings cannot be told.
 */
export function liveMarketDone(match, market, sides = []) {
  const name = String(market || "");
  const parsed = parseLiveOu(name, sides), over = ODD_EVEN.test(name) ? OVER_NO.exec(name) : null;
  if (!match || (!parsed && !over)) return false;
  const team = parsed?.team || liveMarketSide(name, sides);
  if (!team) return false;
  const inns = match.innings || [], own = inns.filter((i) => sameTeam(i.team, team) && i.runs != null).sort((a, b) => a.n - b.n);
  const inn = parsed?.inn || (/\b2nd\s+inn/i.test(name) ? 2 : /\b1st\s+inn/i.test(name) ? 1 : 0);
  const row = inn ? own[inn - 1] : own.at(-1);
  if (!row) return false;
  if ((row.wkts || 0) >= 10 || inns.some((i) => i.n > row.n && i.runs != null)) return true;
  const fall = /^fall_runs_(\d+)$/.exec(parsed?.key || "");
  if (fall) return (row.wkts || 0) >= Number(fall[1]);
  const n = parsed?.n || Number(over[1]?.replace(/\D/g, "") || over[2]);
  return row.overs != null && row.overs >= n;
}

/** A line no book offers is shown with its last price and that price's age for this long before it is called Suspended: one missed read is not a suspension. */
export const HELD_GRACE_MS = 2 * 60e3;

/** When a row no book offers was last offered ("" when the row carries no time); null while a book offers it. */
export function rowHeldAt(row) {
  const live = (row?.quotes || []).filter((q) => q.live);
  const held = row?.held != null ? !!row.held : live.length > 0 && live.every((q) => q.held);
  return held ? row.heldAt || live.map((q) => q.heldAt || "").sort().at(-1) || "" : null;
}

/** What a row no book offers is: null (offered), `{ paused: false, age }` in the grace time ("40s", "1m"), else `{ paused: true }` (also when the time is unknown). */
export function heldState(heldAt, now = Date.now()) {
  if (heldAt == null) return null;
  const ms = now - Date.parse(heldAt);
  if (!Number.isFinite(ms) || ms >= HELD_GRACE_MS) return { paused: true, age: "" };
  const secs = Math.max(0, Math.round(ms / 1000));
  return { paused: false, age: secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m` };
}

/** A row paused past the grace time with no result yet. `state` is its standing's (`out` / `final` / `void` rows show their result, so they are not paused). */
export function isPausedRow(row, state = null, now = Date.now()) {
  if (state === "out" || state === "final" || state === "void") return false;
  return !!heldState(rowHeldAt(row), now)?.paused;
}

/**
 * `rows` as `{ open, paused }`, the order kept in each: tables list the open ones and fold the paused ones below.
 * @param {any[] | null | undefined} rows
 * @param {((row: any) => string | null | undefined) | null} [stateOf]
 * @param {number} [now]
 */
export function splitPaused(rows, stateOf = null, now = Date.now()) {
  const open = [], paused = [];
  for (const r of rows || []) (isPausedRow(r, stateOf?.(r), now) ? paused : open).push(r);
  return { open, paused };
}

/**
 * Tables' view of a merged lines doc: drop live prop/fancy rows that fail `keepLiveRow`, and unscored live markets (`doc.live`) no book has offered for `UI_HOLD_MS`
 * or whose over has gone by (`marketDone(entry, market)`). Pre-match rows unchanged.
 * `propState(line)` / `fancyState(row)` return `{ state }` from standing (or null).
 * @param {any} doc
 * @param {((line: any) => { state: string } | null) | null} [propState]
 * @param {((row: any) => { state: string } | null) | null} [fancyState]
 * @param {number} [now]
 * @param {((entry: any, market: any) => boolean) | null} [marketDone]
 */
export function filterLiveForTables(doc, propState = null, fancyState = null, now = Date.now(), marketDone = null) {
  if (!doc) return doc;
  const lines = (doc.lines || []).filter((l) => {
    if (!propIsLive(l)) return true;
    const st = propState?.(l);
    return keepLiveRow({ dual: isDualLiveProp(doc.lines, l), state: st?.state ?? null, held: propIsHeld(l), heldAt: propHeldAt(l), now });
  });
  const fancy = (doc.fancy || []).filter((f) => {
    if (!f.live) return true;
    const st = fancyState?.(f);
    return keepLiveRow({ dual: isDualLiveFancy(doc.fancy, f), state: st?.state ?? null, held: !!f.held, heldAt: f.heldAt || null, now });
  });
  if (!doc.live) return lines === doc.lines && fancy === doc.fancy ? doc : { ...doc, lines, fancy };
  const live = doc.live
    .map((e) => ({ ...e, markets: e.markets.filter((m) => !m.held || (!agedHeldLine(m, now) && !marketDone?.(e, m))) }))
    .filter((e) => e.markets.length);
  return { ...doc, lines, fancy, live };
}

/** Split scored prop rows into pre-match vs in-play (after filterLiveForTables). */
export function partitionPropRows(rows) {
  const inplay = [], pre = [];
  for (const r of rows || []) (r.quotes?.some((q) => q.live) ? inplay : pre).push(r);
  return { inplay, pre };
}

/** Split fancy overview rows the same way (`r.live`). */
export function partitionFancyRows(rows) {
  const inplay = [], pre = [];
  for (const r of rows || []) (r.live ? inplay : pre).push(r);
  return { inplay, pre };
}

/** The other live markets (over / under lines and picks) of a fixture, from `liveMerge`'s `doc.live`: the list for the two sides, either way round; [] when there are none. */
export function liveRows(doc, fixture) {
  return fixtureMarkets(doc, fixture).filter((m) => !m.player);
}

function fixtureMarkets(doc, fixture) {
  if (!fixture?.a || !fixture?.b) return [];
  const same = (m) => near(fixture.start, m.start_utc) && !genderClash(fixture, m) && ((sameTeam(m.home, fixture.a) && sameTeam(m.away, fixture.b)) || (sameTeam(m.home, fixture.b) && sameTeam(m.away, fixture.a)));
  return (doc?.live || []).find(same)?.markets || [];
}

/**
 * A saved record as the bet it opened as: its first quote (`opened`) with that number's own grade (the pipeline's; the record's when the line never moved). A line moves with the score, so the
 * latest number says little about the bet. Until the pipeline has graded the opening number, it has no result.
 */
function atOpening(record) {
  const { opened, line, over, under, outcomes, result, verdict, void: voided, at, ...who } = record;
  if (!opened) return record;
  const g = opened.line === line ? record : opened;
  return {
    ...who,
    ...Object.fromEntries(["line", "over", "under", "outcomes", "at"].filter((k) => opened[k] !== undefined).map((k) => [k, opened[k]])),
    ...(g.verdict != null ? { result: g.result, verdict: g.verdict } : {}),
    ...(g.void ? { void: true } : {}),
  };
}

const outcomeText = (x) => (x.void ? "VOID" : x.verdict == null ? "No result" : `${x.result} · ${x.verdict === "over" ? "Over" : x.verdict === "under" ? "Under" : x.verdict === "push" ? "Push" : x.verdict}`);

/**
 * A saved file's quotes, each market at the number it opened at. A market whose moves were tracked (`moves`) is one quote, its first line, carrying every line it then moved through
 * (`subLines`, each with the time, score, price and its own result); the rest are the books' first saved quotes (`atOpening`).
 */
function openings(doc, sides) {
  const tracked = new Map();
  for (const { points, ...who } of Object.values(doc?.moves || {})) {
    if (!points?.length) continue;
    const { score: _score, ...first } = points[0];
    const subLines = points.map((p) => ({ ...p, outcome: outcomeText(p), state: p.void ? "void" : p.verdict == null ? "open" : p.verdict === "push" ? "push" : "graded" }));
    tracked.set(marketId(normalLine({ ...who, line: first.line }), sides), { ...who, ...first, subLines });
  }
  const rest = (doc?.lines || []).filter((l) => !tracked.has(marketId(normalLine(l), sides))).map(atOpening);
  return [...tracked.values(), ...rest];
}

/** Saved player quotes use the same row mapping as the snapshot, each at the number it opened at. */
export function savedPropMarkets(doc, sides) {
  return openings(doc, sides).flatMap((l) => {
    if (l.kind === "player_runs" && l.player) return [{ ...l, stat: "runs" }];
    const market = displayMarket(l);
    const player = market && propName(market, sides);
    return player ? [{ ...market, player, stat: batterStat(market), ...(l.subLines ? { subLines: l.subLines } : {}) }] : [];
  });
}

const savedLabel = (l) => l.market || (l.kind === "player_runs" ? `${l.player} runs` : `${l.team} ${ordinal(l.inn)}innings runs`.trim());
const ordinal = (n) => (n === 2 ? "2nd " : n === 1 ? "1st " : "");
const price2 = (n) => Number(n).toFixed(2);

/**
 * A match's saved in-play file (`value_bets/inplay`, written and graded by the pipeline) as result rows: one per market (`marketId`), at the number it opened at (`atOpening`), the books that
 * opened there joined. The verdict is the file's for that number; nothing is graded here. Graded rows first, then by name with numbers in order ("Over 2" before "Over 10").
 */
export function savedRows(doc, sides = [], scope = "all") {
  const rows = new Map();
  for (const l of openings(doc, sides)) {
    const market = displayMarket(l);
    if (!market || ONE_BALL.test(String(l.market || ""))) continue; // ball-by-ball lines are not offered
    const player = l.kind === "player_runs" || !!propName(market, sides);
    if ((scope === "props" && !player) || (scope === "fancy" && player)) continue;
    const key = `${marketId(market, sides)}|${l.inn || 0}`, at = String(l.at || ""), line = l.line ?? null;
    let row = rows.get(key);
    // another number of the same market takes the row when it opened earlier, or with it and it is the Over one (an exchange's Yes and No are a run apart)
    const takes = !!row && line !== row.line && (at < row.seen || (at === row.seen && l.over > 1 && !row.hasOver));
    if (row && line !== row.line && !takes) continue;
    if (!row || takes) rows.set(key, (row = { key, label: savedLabel(market), team: l.team || liveMarketSide(l.market || "", sides), line, seen: at, result: null, verdict: null, void: false, quotes: [] }));
    if (at < row.seen) row.seen = at;
    if (l.over > 1) row.hasOver = true;
    if (l.verdict != null) { row.verdict = l.verdict; row.result = l.result; }
    if (l.void) row.void = true;
    if (l.subLines?.length > 1) row.subLines = l.subLines;
    const prices = market.kind === "pick" || market.outcomes ? (market.outcomes || []).map((o) => `${o.label} ${price2(o.price)}`) : [l.over > 1 ? `O ${price2(l.over)}` : "", l.under > 1 ? `U ${price2(l.under)}` : ""];
    row.quotes.push([...prices.filter(Boolean), l.book].filter(Boolean).join(" "));
  }
  const graded = (r) => (r.verdict != null || r.void ? 0 : 1);
  return [...rows.values()]
    .map(({ seen: _seen, hasOver: _over, ...r }) => ({
      ...r,
      state: r.void ? "void" : r.verdict == null ? "open" : r.verdict === "push" ? "push" : "graded",
      outcome: outcomeText(r),
      sub: [r.line != null ? `Line ${r.line}` : "", r.quotes[0], r.quotes.length > 1 ? `+${r.quotes.length - 1}` : ""].filter(Boolean).join(" · "),
    }))
    .sort((x, y) => graded(x) - graded(y) || x.label.localeCompare(y.label, undefined, { numeric: true }) || (x.line ?? 0) - (y.line ?? 0));
}

/** How long a batter's or side's first live line is remembered after the feed last listed it (a feed that drops it for a round or two does not start it over; a new innings lists it again much later). */
export const FIRST_GRACE_MS = 20 * 60e3;

/**
 * Where each live batter's / side's innings-runs line stood the first time we saw it: stamped as `first` on every such row of the match (one number per batter or side and innings). The live bar and "was" read it as
 * the line it opened at when there is no pre-match line (a batter nobody priced before the start), so the bar can turn green once he passes it however far the line has moved since. Kept by the snapshot job:
 * `prev` is the last round's `firsts` (`{ key: { line, seen } }`), a key listed again keeps its first line, a new one takes the line nearest evens of the round, one not listed for FIRST_GRACE_MS is forgotten.
 * Pure: returns `{ matches, firsts }` and leaves the input alone.
 */
export function stampFirst(matches, prev = {}, nowMs = Date.now()) {
  const firsts = {};
  for (const [k, v] of Object.entries(prev || {})) if (Number.isFinite(v?.line) && nowMs - (v.seen || 0) <= FIRST_GRACE_MS) firsts[k] = v;
  const keyOf = (m, l) => `${pairOf(m.home, m.away)}|${l.kind}|${teamKey(l.team || l.player)}|${l.inn || 0}`;
  const fresh = new Map();
  for (const m of matches || []) {
    for (const l of m.lines || []) {
      if (l.kind !== "player_runs" && l.kind !== "team_runs") continue;
      const k = keyOf(m, l);
      if (firsts[k]) { firsts[k] = { ...firsts[k], seen: nowMs }; continue; }
      const p = overProb(l.over, l.under), far = p == null ? 1 : Math.abs(p - 0.5), cur = fresh.get(k);
      if (!cur || far < cur.far) fresh.set(k, { far, line: l.line });
    }
  }
  for (const [k, v] of fresh) firsts[k] = { line: v.line, seen: nowMs };
  const out = (matches || []).map((m) => ({ ...m, lines: (m.lines || []).map((l) => (l.kind === "player_runs" || l.kind === "team_runs") && firsts[keyOf(m, l)] ? { ...l, first: firsts[keyOf(m, l)].line } : l) }));
  return { matches: out, firsts };
}

const lineId = (l) => [l.kind, l.player || "", l.team || "", l.market || "", l.inn || 0, l.line ?? "", l.book || ""].join("|");

/** How long a line no book offers any more is kept in the snapshot after it was last offered: a rain delay, and a Test's night. */
export const HOLD_MS = 20 * 3600e3;

/**
 * A line once scraped stays: when books suspend or pull a market (rain, a wicket, the session is over) its last quotes are carried into the next snapshot marked `held` (with `heldAt`, when
 * last offered), so the row stays in the tables and is graded like any other. A market any book offers again replaces what was held. Markets are told apart by kind, batter or side,
 * innings and name, never by line value, so a moved line is not kept beside the new one. `prevAt` is the time of the previous snapshot. Pure.
 */
export function holdLines(prev, next, prevAt, nowMs = Date.now()) {
  const keyOf = (l) => [l.kind, flat(l.player), teamKey(l.team || ""), l.inn || 0, flat(l.market)].join("|");
  const out = (next || []).map((m) => ({ ...m, lines: [...(m.lines || [])] }));
  const offered = out.map((m) => new Set(m.lines.map(keyOf)));
  for (const m of prev || []) {
    const i = out.findIndex((x) => samePair(x, m, x.kickoff));
    const kept = (m.lines || []).map(normalLine).filter((l) => !(i >= 0 && offered[i]?.has(keyOf(l)))).map((l) => (l.held ? l : { ...l, held: true, heldAt: prevAt }))
      .filter((l) => nowMs - Date.parse(l.heldAt) <= HOLD_MS);
    if (!kept.length) continue;
    if (i >= 0) out[i].lines.push(...kept);
    else out.push({ ...m, lines: kept });
  }
  return out;
}

/** The matches of several readers (the price feed and the books that list started matches) as one list, a match once: its lines are joined, the same line from the same book kept once. */
export function mergeMatches(...lists) {
  const all = [];
  for (const m of lists.flat()) {
    if (!pairOf(m?.home, m?.away)) continue;
    const cur = all.find((x) => samePair(x, m, x.kickoff));
    if (!cur) { all.push({ home: m.home, away: m.away, league: m.league || "", kickoff: m.kickoff || null, lines: [...(m.lines || [])] }); continue; }
    const seen = new Set(cur.lines.map(lineId));
    for (const l of m.lines || []) { const id = lineId(l); if (!seen.has(id)) { seen.add(id); cur.lines.push(l); } }
    if (!cur.league && m.league) cur.league = m.league;
  }
  return all;
}

/** A held line past the UI's retention age: tables drop it at `UI_HOLD_MS`, while the stored snapshot keeps it for `HOLD_MS` (grading / history). */
export function agedHeldLine(l, nowMs = Date.now()) {
  if (!l?.held) return false;
  const t = Date.parse(l.heldAt || "");
  return Number.isFinite(t) && nowMs - t >= UI_HOLD_MS;
}

/**
 * The opt-in short view of an in-play snapshot (`/api/inplay?v=2`): the same body with held lines older than `UI_HOLD_MS` left out.
 * The stored row is untouched; old clients keep reading the full view (no `v`). `nowMs` defaults to the snapshot's own `asOf` so a
 * response does not change with the clock while it is cached.
 */
export function shortInplay(doc, nowMs = Date.parse(doc?.asOf || "") || Date.now()) {
  if (!doc || !Array.isArray(doc.matches)) return doc;
  let dropped = false;
  const matches = doc.matches.map((m) => {
    const lines = m?.lines || [];
    const kept = lines.filter((l) => !agedHeldLine(l, nowMs));
    if (kept.length === lines.length) return m;
    dropped = true;
    return { ...m, lines: kept };
  });
  return dropped ? { ...doc, matches } : doc;
}

/**
 * The short view plus the aged held lines of the last full read (the new client's slow full poll). Matches the short feed still lists only:
 * the full copy can be minutes old and must not bring back a match that has ended. The short view's lines always win; of the full copy only
 * held lines are added, so an offered line that has since moved is never restored at its old price.
 */
export function withAgedHeld(shortDoc, fullDoc) {
  if (!shortDoc?.matches?.length || !fullDoc?.matches?.length) return shortDoc;
  let added = false;
  const matches = shortDoc.matches.map((m) => {
    const old = fullDoc.matches.find((x) => samePair(x, m, x.kickoff));
    if (!old) return m;
    const seen = new Set((m.lines || []).map(lineId));
    const extra = (old.lines || []).filter((l) => l?.held && !seen.has(lineId(l)));
    if (!extra.length) return m;
    added = true;
    return { ...m, lines: [...(m.lines || []), ...extra] };
  });
  return added ? { ...shortDoc, matches } : shortDoc;
}
