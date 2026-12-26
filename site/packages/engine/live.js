// Live score snapshots from Source A: the home list + schedule page (match list, URLs, scores), the match page (current pair, partnership, rates) and the scorecard page (every innings).
// Pure: no fetch, no DOM. Numbers here are "so far", never settlement — VOID rules still apply after the innings qualifies.
import { bblMayNameTwelve, iplMayUseImpactPlayer } from "./competition-rules.js";
import { NO_IDENTITY } from "./identity.js";
import { inningsRunsMarket } from "./markets.js";
import { SAME_START_MS } from "./meeting.js";
import { BOOK_WINDOW_MS as LINE_BOOK_WINDOW, TEST_KEEP_MS, bookTimeFits, keepMsFor, sameFmt, sameMatchWindow, sameMatchWindowFor } from "./lines.js";
import { SAME_SIDE, norm, surnamesEq, isMultiDay, sourceMatchKey, sameSourceMatchId, genderClash, genderOf, WOMEN_TAG } from "./util.js";

export const LIVE_TTL_MS = 15_000;
export const LIVE_SCORE_TTL_MS = 3_000;

export function liveScorePollMs(doc) {
  return doc?.matches?.some((match) => match.status === "live") ? LIVE_SCORE_TTL_MS : LIVE_TTL_MS;
}
export const BOOK_WINDOW_MS = LINE_BOOK_WINDOW;
/** A Test is priced and played over several days; the books keep it for 6 days and so must the live feed. */
export const TEST_WINDOW_MS = TEST_KEEP_MS;

export function matchWindow(fmt) {
  return sameMatchWindow(fmt);
}

/** How long after its start a fixture counts the time since the start on the clock: 4 hours, 6 days for a Test. The clock alone says "Started", never "Live": play is on only when the live feed or the schedule says so. */
export function clockStartedMs(fmt) {
  return fmt === "Test" || fmt === "FC" ? TEST_WINDOW_MS : 4 * 3600e3;
}

/**
 * The longest a match runs from its start, delays and breaks included: 6 hours for a T20 / T10 / Hundred, 10 for a one-day or other overs game (two hours past a
 * full 50-over day, for rain), 5 days for a first-class game and 6 for a Test (a reserve day). A match past it is over, whatever a stuck page or list still says.
 */
export function maxPlayMs(fmt) {
  // a first-class game is over five days after its start, a Test six (a reserve day). 15 Dec 2026: a four-day game of 10 Dec was still "in play" on the 15th
  if (isMultiDay(fmt)) return (/test/i.test(String(fmt || "")) ? 6 : 5) * 24 * 3600e3;
  return /^(T20|T10|Hundred)$/i.test(String(fmt || "")) ? 6 * 3600e3 : 10 * 3600e3;
}

/**
 * Whether a match is past its longest length (`maxPlayMs`) at `now`. The one clock cap for every format and every row: the live feed's (listed by the source, our
 * schedule's gap and Live rows) and the match-state writer's. Takes a feed row (`start`, `fmt`), a schedule row (`start_utc`, `format`) or a state row (`start_utc`, `fmt`).
 * 16 Dec 2026: three one-day Plate games the source's list still showed in play stayed "live" for hours after their pages froze, because the cap applied to multi-day games only.
 */
export function isPastMaxLength(row, now = Date.now()) {
  const start = Date.parse(row?.start ?? row?.start_utc ?? "");
  return Number.isFinite(start) && now - start > maxPlayMs(row?.fmt ?? row?.format);
}

/** A card for such a match: shown as over, without a live badge or a mid-match line its stuck page gave it. A result line is kept. */
export function closeOverdue(card) {
  if (card?.status !== "live") return card;
  return { ...card, status: "final", session: "", summary: isResultLine(card.summary) ? card.summary : "" };
}

/**
 * Whether a gap / our-CSV-only row belongs in `/api/live` (every format).
 * Off Source A's home live strip alone is not enough to drop a match: if `/schedule` or a search
 * still finds it, or its match/scorecard page still updates, we keep it and use those updates.
 * We take it off our charts only when it is on neither Source A list and the match page is silent
 * (or not found). When the page proves live or final, publish whatever it carries (totals,
 * scorecard, result). A `guessed` Completed-without-result row still needs a page read first.
 */
export function gapShown(m, got) {
  if (!m) return false;
  if (m.guessed) return !!got?.live;
  if (!got?.live) return false;
  const status = buildMatch(m, got.live, got.card).status;
  return status === "live" || status === "final";
}

/** Short badge the source puts on a card: Stumps, Lunch, Rain delay — not the Live pulse. */
export function sessionLabel(s) {
  const t = String(s || "");
  if (/\bstumps\b|close of (?:play|day)|end of (?:the )?day/i.test(t)) return "Stumps";
  if (/\blunch\b/i.test(t)) return "Lunch";
  if (/\btea\b/i.test(t)) return "Tea";
  if (/\bdinner\b/i.test(t)) return "Dinner";
  if (/\bdrinks\b/i.test(t)) return "Drinks";
  if (/innings break/i.test(t)) return "Innings break";
  if (/team break/i.test(t)) return "Team break";
  if (/\brain\b|wet outfield/i.test(t)) return "Rain delay";
  if (/bad light/i.test(t)) return "Bad light";
  if (/bad weather/i.test(t)) return "Weather";
  if (/\btoss\b.*\bdelay(?:ed)?\b|\bdelay(?:ed)?\b.*\btoss\b/i.test(t)) return "Toss delay";
  if (/\bground\b.*\bdelay(?:ed)?\b|\bdelay(?:ed)?\b.*\bground\b/i.test(t)) return "Ground delay";
  if (/\bscore paused\b/i.test(t)) return "Score paused"; // our own badge for a live score the source stopped updating (feed.js SCORE_PAUSED_MS), not a break in play
  if (/\bpaused\b|match delayed|play (?:stopped|suspended)/i.test(t)) return "Paused";
  if (/\bdelay(?:ed)?\b|\b(?:play|match) (?:interrupted|halted|on hold)\b/i.test(t)) return "Delayed";
  return "";
}

/** Source says the toss is done (won / elected / opt to bat|bowl), before the first ball. Not a toss delay. */
export function isTossComplete(s) {
  const t = String(s || "");
  if (!t || isSessionLine(t)) return false;
  return /\bwon the toss\b|\belected to\b|\bopt(?:ed)? to (?:bat|bowl)\b/i.test(t);
}

/** Session kind plus an optional Test day number from "Stumps - Day 3". */
export function sessionMeta(s) {
  const label = sessionLabel(s);
  if (!label) return null;
  const m = /\bday\s*(\d+)\b/i.exec(String(s || ""));
  const day = m ? Number(m[1]) : null;
  return { label, day: Number.isFinite(day) && day > 0 ? day : null };
}

/** Card/header badge: "Stumps · Day 3" when the source names the day; else the short sessionLabel. */
export function sessionBadge(s) {
  const meta = sessionMeta(s);
  if (!meta) return "";
  return meta.label === "Stumps" && meta.day ? `Stumps · Day ${meta.day}` : meta.label;
}

/**
 * After Stumps · Day N, the next dig is due at the day-1 kick-off clock + N days
 * (Day 1 start → after Day 3 stumps, Day 4 = start + 3 days). Null when day is unknown.
 */
export function nextTestDayStart(startIso, day) {
  const t = Date.parse(startIso);
  if (!Number.isFinite(t) || !Number.isFinite(day) || day < 1) return null;
  return new Date(t + day * 864e5);
}

const p2 = (n) => String(n).padStart(2, "0");

/**
 * Status line while a Test is at stumps with a known day: "Day 4 begins in 11h", or a mm:ss timer under one hour.
 * Empty when not Stumps, day unknown, or the next dig's clock has passed.
 */
export function nextTestDayLine(startIso, summary, now = Date.now()) {
  const meta = sessionMeta(summary);
  if (!meta || meta.label !== "Stumps" || meta.day == null) return "";
  const next = nextTestDayStart(startIso, meta.day);
  if (!next) return "";
  const ms = next.getTime() - now;
  if (ms <= 0) return "";
  const nextDay = meta.day + 1;
  const s = Math.floor(ms / 1000);
  if (s >= 86400) {
    const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24;
    return `Day ${nextDay} begins in ${d}d ${p2(h)}h`;
  }
  if (s >= 3600) return `Day ${nextDay} begins in ${Math.floor(s / 3600)}h`;
  return `Day ${nextDay} begins in ${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`;
}

/** Lunch, tea, stumps, rain delay, paused — a session break, not the end of the match. */
export function isSessionLine(s) {
  return !!sessionLabel(s);
}

/** A real result, not lunch / stumps / a rain delay. */
export function isResultLine(s) {
  const t = String(s || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (/\b(?:abandoned|no result)\b/.test(t)) return true;
  if (!t || isSessionLine(t)) return false;
  // the source also writes "X Won (DLS Method)", "X Won in Super Over" and "X won on boundary count"; "won the toss" is not a result
  return /\bwon\s*(?:by\b|in\b|on\b|\()|\bmatch (drawn|tied|abandoned)\b|\bdrawn\b|\bno result\b|\babandoned\b|\btied\b/.test(t);
}

// The rail asks for a side's key once per fixture per live match (tens of thousands of calls a build): the answer for a name never changes, so it is kept.
const teamKeys = new Map();
export function teamKey(n) {
  const s = String(n || "");
  let key = teamKeys.get(s);
  if (key !== undefined) return key;
  const k = s
    .toLowerCase()
    .replace(WOMEN_TAG, "")
    .replace(/under-?19s?/g, "u19")
    .replace(/[^a-z0-9]/g, "");
  key = SAME_SIDE[k] || k;
  if (teamKeys.size > 5000) teamKeys.clear();
  teamKeys.set(s, key);
  return key;
}

/**
 * Which side (0 or 1) a label names, from the two sides' names and short forms. Exact first (any case), then the same team key (aliases, "Women"), then a short form: a
 * prefix of the name or its initials. A step that fits both sides, or short forms that point at different sides, give -1: never a guess.
 */
export function favIndex(fav, teams) {
  const f = String(fav ?? "").trim().toLowerCase(), pair = (teams || []).slice(0, 2);
  const keys = pair.map((t) => [t?.abbr, t?.name].map((x) => String(x ?? "").trim().toLowerCase()).filter(Boolean));
  if (!f || keys.length !== 2) return -1;
  const one = (hit) => (hit[0] !== hit[1] ? (hit[0] ? 0 : 1) : -1);
  for (const test of [(k) => k.includes(f), (k) => k.some((x) => teamKey(x) === teamKey(f))]) {
    const hit = keys.map(test);
    if (hit[0] || hit[1]) return one(hit);
  }
  const initials = (x) => x.split(/[\s-]+/).map((w) => w[0]).join("");
  return one(keys.map((k) => k.some((x) => x.startsWith(f) || f.startsWith(x) || (/[\s-]/.test(x) && initials(x) === f))));
}

/** The side the favourite `{ name, abbr }` is: by its name, else by its short form. */
export const favSide = (fav, teams) => {
  const i = favIndex(fav?.name, teams);
  return i >= 0 ? i : favIndex(fav?.abbr, teams);
};

/**
 * The favourite named exactly as the published match names that side, so nothing downstream matches labels. The price and the record's own two teams come from one record,
 * so the side is found there first, then carried to the published team (the schedule may spell it otherwise: if only the other side matches, it is the one left).
 */
function placeFav(markets, record, teams, same) {
  if (!markets?.fav) return markets ?? null;
  let side = -1;
  const i = favSide(markets.fav, record);
  if (i >= 0) {
    const mine = teams.findIndex((t) => same(record[i], t)), other = teams.findIndex((t) => same(record[1 - i], t));
    side = mine >= 0 ? mine : other >= 0 ? 1 - other : -1;
  }
  if (side < 0) side = favSide(markets.fav, teams);
  return side < 0 ? markets : { ...markets, fav: { ...markets.fav, name: teams[side].name } };
}

/** "HC Brook" / "Harry Brook" / "harry brook" — last name plus first initial. Ambiguous surnames stay unmatched. */
export function namesMatch(a, b) {
  const ta = norm(a).split(" ").filter(Boolean), tb = norm(b).split(" ").filter(Boolean);
  if (!ta.length || !tb.length) return false;
  if (ta.join(" ") === tb.join(" ")) return true;
  const sa = ta[ta.length - 1], sb = tb[tb.length - 1];
  if (!surnamesEq(sa, sb)) return false;
  const init = (toks) => toks.slice(0, -1).map((t) => t[0]).join("");
  const ia = init(ta), ib = init(tb);
  if (!ia || !ib) return (ta[0][0] || "") === (tb[0][0] || "");
  if (ia[0] === ib[0]) return true;
  // playing name vs registry surname (Chamari / AC Jayangani): a later initial may be the playing given
  if (sa === sb) return false;
  const blob = (toks) => toks.slice(0, -1).map((t) => (t.length <= 4 ? t : t[0])).join("");
  return blob(ta).includes(ib[0]) || blob(tb).includes(ia[0]);
}

export function oversToBalls(o) {
  const n = Number(o);
  if (!Number.isFinite(n) || n < 0) return null;
  const whole = Math.floor(n + 1e-9), balls = Math.round((n - whole) * 10);
  return whole * 6 + balls;
}

/** Inverse of oversToBalls: 21 balls -> 3.3. */
export function ballsToOvers(b) {
  const n = Number(b);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n / 6) + (n % 6) / 10;
}

/** Score strings: "145/4 (16.2 ov)", "113 & 516", "187/9 (65 ov, target 313)". */
export function parseScore(s) {
  const display = String(s || "").trim();
  if (!display) return { display: "", runs: null, wkts: null, overs: null };
  const last = display.split("&").pop().trim();
  const m = last.match(/^(\d+)(?:\/(\d+))?(?:\s*\(([\d.]+)\s*ov)?/);
  if (!m) return { display, runs: null, wkts: null, overs: null };
  return { display, runs: +m[1], wkts: m[2] != null ? +m[2] : null, overs: m[3] != null ? +m[3] : null };
}

function blankInn(n, team) {
  return { n, team: team || "", batters: [], bowlers: [], yetToBat: [], fow: [], extras: null, runs: null, wkts: null, overs: null };
}

/** Source A / Source B extras order: b, lb, w, nb, pen. */
function extrasOf(parts) {
  const [byes, legByes, wides, noBalls, penalty] = parts.map((x) => nInt(x));
  const total = byes + legByes + wides + noBalls + penalty;
  if (!total && parts.every((x) => !nInt(x))) return null;
  return { byes, legByes, wides, noBalls, penalty, total };
}

export function hasCard(match) {
  return (match?.card || []).some((i) => (i.batters || []).length || (i.bowlers || []).length);
}

/** Innings tables for the scorecard accordion. Prefers a parsed card; otherwise a thin view from so-far players. */
export function liveCard(match) {
  if (hasCard(match)) return match.card;
  const players = match?.players || [];
  if (!players.length) return [];
  const inn0 = (match.innings || [])[0];
  const batTeam = inn0?.team || players.find((p) => p.runs != null)?.team || "";
  const inn = { ...blankInn(1, batTeam), runs: inn0?.runs ?? null, wkts: inn0?.wkts ?? null, overs: inn0?.overs ?? null };
  for (const p of players) {
    if (p.runs != null) {
      inn.batters.push({
        id: p.id, name: p.name, team: p.team, runs: p.runs, balls: p.balls, fours: p.fours, sixes: p.sixes,
        sr: p.sr ?? strikeRate(p.runs, p.balls), out: !!p.out, dismissal: p.out ? (p.dismissal || "out") : "not out",
      });
    }
    if (p.wickets != null || p.conceded != null) {
      inn.bowlers.push({
        id: p.id, name: p.name, team: p.team, wickets: p.wickets, conceded: p.conceded, ballsBowled: p.ballsBowled,
        maidens: p.maidens ?? 0, overs: ballsToOvers(p.ballsBowled), econ: p.econ ?? null,
      });
    }
  }
  return inn.batters.length || inn.bowlers.length ? [inn] : [];
}

/** How far ahead of kick-off we still treat a priced match as “near” for scorecard cadence notes (XIs often land hours before the toss). */
export const CARD_AHEAD_MS = 6 * 60 * 60e3;

/**
 * How far ahead we fetch match + match-details pages for Preview: named squad (`tb`), form (`tf`), H2H (`hth`)
 * often appear weeks before the toss (same payload the source’s Match Updates page shows). Scorecard stays empty until closer.
 */
export const SHEET_AHEAD_MS = 21 * 24 * 60 * 60e3;

/** Rows worth the page fetches: live ones, finished in the keep window, plus priced upcoming within SHEET_AHEAD_MS. */
export function wantsCard(match, now = Date.now()) {
  if (match?.status === "live") return true;
  const t = match?.start ? Date.parse(match.start) : NaN;
  if (match?.status === "final") return Number.isFinite(t) && now - t < keepMsFor(match.fmt); // a finished match keeps its scorecard: the props on it are decided by those numbers
  return match?.status === "upcoming" && Number.isFinite(t) && t - now < SHEET_AHEAD_MS && now - t < BOOK_WINDOW_MS;
}

/**
 * Which rows get their page fetches: every one that `wantsCard`, with no cap (a domestic day has 20+ live and 30+ upcoming). Order is live, finished, upcoming, so the live
 * cards are read first and a finished match comes before an upcoming one: its props are decided by its scorecard.
 * A held finished match costs no fetch (feed.js `loadCard`). The user-facing response never waits for the slow ones (`CARD_BUDGET_MS` in feed.js).
 */
export function cardFetchList(rows, now = Date.now()) {
  const rank = { live: 0, final: 1, upcoming: 2 };
  return (rows || []).filter((m) => m.url && wantsCard(m, now)).sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
}

/** Source A format labels ("T20I", "List A", "Youth ODI", "One Day", "First Class", "Multi Day") -> the site's formats. */
export function formatOf(label) {
  const t = String(label || "").toLowerCase();
  if (/\bt10\b/.test(t) || (/\b10[- ]overs?\b/.test(t) && !/t20/.test(t))) return "T10";
  if (t.includes("hundred") || (/\b100\b/.test(t) && /ball/.test(t))) return "Hundred";
  if (/\b60[- ]overs?\b/.test(t)) return "O60";
  if (/\b40[- ]overs?\b/.test(t)) return "O40";
  if (/\bt20/.test(t)) return "T20";
  if (/\bodi\b|list a|one[ -]day|50[- ]over/.test(t)) return "ODI";
  if (/\btest\b|first[ -]class|multi[ -]day/.test(t)) return "Test";
  return "";
}

/** Matches the books actually price: player lines, event markets, or fancy. Unpriced games stay out. */
export function bookFixtures(doc) {
  const seen = new Map();
  for (const l of [...(doc?.events || []), ...(doc?.lines || []), ...(doc?.fancy || [])]) {
    const [a, b] = String(l.match).split(/\s+vs\s+/i);
    if (!b || !l.start_utc) continue;
    const k = `${l.match}|${l.start_utc}`;
    const cur = seen.get(k), fmt = l.fmt || "";
    const gender = genderOf(l);
    if (!cur) seen.set(k, { a: teamKey(a), b: teamKey(b), t: Date.parse(l.start_utc), fmt, ...(gender ? { gender } : {}) });
    else { if (!cur.fmt && fmt) cur.fmt = fmt; if (!cur.gender && gender) cur.gender = gender; }
  }
  return [...seen.values()];
}

export function fixtureInBooks(books, fixture) {
  if (!books?.length || !fixture) return false;
  const a = teamKey(fixture.a), b = teamKey(fixture.b), t = fixture.start ? Date.parse(fixture.start) : NaN;
  if (!a || !b) return false;
  return books.some((m) => ((m.a === a && m.b === b) || (m.a === b && m.b === a))
    && sameFmt(fixture.fmt, m.fmt) && !genderClash(fixture, m)
    && (!Number.isFinite(t) || bookTimeFits(m.t, t, fixture.fmt, m.fmt)));
}

/** A comma-separated file with quoted fields (`"a,b"`, `""` for a quote) as one object per row, keyed by the header line. */
export function parseFixtureCsv(text) {
  const rows = [];
  let row = [], cur = "", quoted = false;
  const end = () => { row.push(cur); cur = ""; if (row.length > 1 || row[0]) rows.push(row); row = []; };
  const t = String(text || "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; end(); }
    else cur += c;
  }
  if (cur || row.length) end();
  const [head = [], ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

/** How far ahead of its start a match may honestly read "live" with no score: the toss, or a delay before the first ball. */
export const LIVE_EARLY_MS = 3 * 3600e3;

/**
 * A match cannot be in play before it starts, whatever matched it: a "live" card well ahead of its start with no score on it is upcoming. One with a score
 * is kept (a source may restamp a Test's start to its next day while it is being played).
 */
export function notBeforeStart(card, now = Date.now()) {
  if (card?.status !== "live" || !(Date.parse(card.start) - now > LIVE_EARLY_MS) || (card.teams || []).some((t) => t?.display)) return card;
  return { ...card, status: "upcoming", session: "" };
}

/**
 * Priced matches that began in the keep window (24 hours, 6 days for a Test) and are not on the source's schedule page. The page lists live and upcoming games only, so a finished
 * match drops off it soon after the end and its scorecard with it, though the match page itself is still served. A Test at close of play is treated the same way. The rows
 * come from our own schedule file (team names, start and the match page's own path), so that page can still be read and the props on the match settled from the real numbers.
 */
export function unlistedRows(listed, books, schedule, base = "", now = Date.now()) {
  const out = [];
  for (const b of books || []) {
    if (!Number.isFinite(b.t) || b.t > now) continue;
    const there = (listed || []).some((m) => {
      const n = (m.teams || []).map((x) => teamKey(x.name));
      return n.includes(b.a) && n.includes(b.b) && sameFmt(m.fmt, b.fmt) && !genderClash(m, b)
        && (!m.start || Math.abs(Date.parse(m.start) - b.t) < sameMatchWindowFor(m.fmt, b.fmt));
    });
    if (there) continue;
    // our schedule's own start must have passed: a book's time having passed says nothing about a match we list for a later day
    const f = (schedule || []).find((r) => r.url && r.start_utc && sameFmt(r.format, b.fmt) && !genderClash(r, b)
      && Date.parse(r.start_utc) <= now && bookTimeFits(b.t, Date.parse(r.start_utc), r.format, b.fmt)
      && ((teamKey(r.team_a) === b.a && teamKey(r.team_b) === b.b) || (teamKey(r.team_a) === b.b && teamKey(r.team_b) === b.a)));
    if (!f || out.some((m) => sameSourceMatchId(m.id, f.match_id))) continue;
    if (now - b.t > keepMsFor(f.format || b.fmt)) continue;
    // "Completed" in our file is a guess when it has no result line (a Test that has dropped off the source's page is still being played): only the match page then calls it over
    const result = f.result || "";
    const betweenDays = (f.format === "Test" || f.format === "FC") && f.status === "Completed" && !result;
    const summary = result || (betweenDays ? "Close of play" : "");
    // a one-day match marked Completed with no result: in play until its longest length has passed, then over (14 Dec 2026: six games dropped off the source mid-match
    // and their pages stopped at an old over, so they read "live" at the same score for the rest of the day)
    // the same holds when our file still says Live: the scraper does not always move a match on, and a game cannot be in play past its longest length
    const overdue = !result && isPastMaxLength(f, now);
    // "live" from a Completed row with no result is a guess: shown only once the match page has been read (right after a restart a finished game came back "live" with no score)
    const guessed = f.status === "Completed" && !result && !overdue;
    // our file's "Upcoming" says nothing about play: the match page decides (on, delayed or over), it is not presumed live
    out.push({ id: f.match_id, status: (f.status === "Completed" && result) || overdue ? "final" : f.status === "Upcoming" && !isMultiDay(f.format) ? "upcoming" : "live", ...(overdue ? { overdue: true } : {}), ...(guessed ? { guessed: true } : {}), ...(f.gender ? { gender: f.gender } : {}), fmt: f.format, start: new Date(f.start_utc).toISOString(),
      summary, note: "", session: sessionLabel(summary) || (betweenDays ? "Stumps" : ""),
      url: `${base}${f.url}`, teams: [{ name: f.team_a, abbr: f.team_a }, { name: f.team_b, abbr: f.team_b }], innings: [], players: [] });
  }
  return out;
}

/** How long before its start a match the source's lists no longer carry is asked of its page: the toss is about half an hour ahead. */
const TOSS_LEAD_MS = 45 * 60e3;

/**
 * Matches our own schedule file marks `Live` (or `Started`, after the source's lists dropped it) that nothing else here lists: the
 * source's home list and schedule page leave first-class games out, so a day of them had no row at all.
 * The schedule word alone is not evidence (it can be an hour old), so the feed keeps one only when its own match page says play is on.
 */
export function scheduledLive(rows, schedule, base = "", now = Date.now()) {
  const ids = new Set((rows || []).flatMap((m) => [String(m.id || ""), sourceMatchKey(m.id)]).filter(Boolean));
  const out = [];
  for (const f of schedule || []) {
    const t = Date.parse(f.start_utc || "");
    // a match our schedule carries as Started (no longer on the source's lists, no result) is asked too: its page alone says at stumps, in play or over
    // an `Upcoming` row the lists no longer carry around its start is asked too (the source drops a match at the toss); its page alone says it is in play
    const unstarted = f.status === "Upcoming";
    const asked = unstarted || f.status === "Live" || f.status === "Started";
    if (!asked || !f.url || !f.match_id || !f.team_a || !f.team_b || !Number.isFinite(t) || t > now + (unstarted ? TOSS_LEAD_MS : 0) || isPastMaxLength(f, now)) continue; // our Live word is not moved on for every match: past its longest length a match is over
    const there = ids.has(String(f.match_id)) || ids.has(sourceMatchKey(f.match_id)) || (rows || []).some((m) => {
      const n = (m.teams || []).map((x) => teamKey(x.name));
      return n.includes(teamKey(f.team_a)) && n.includes(teamKey(f.team_b)) && !genderClash(f, m) && (!m.start || Math.abs(Date.parse(m.start) - t) < sameMatchWindowFor(f.format, m.fmt === "Test" && f.format === "FC" ? "FC" : m.fmt));
    });
    if (there) continue;
    ids.add(String(f.match_id)); ids.add(sourceMatchKey(f.match_id));
    out.push({ id: f.match_id, status: unstarted ? "upcoming" : "live", ...(f.gender ? { gender: f.gender } : {}), fmt: f.format, start: new Date(t).toISOString(), summary: "", note: "", session: "",
      url: `${base}${f.url}`, teams: [{ name: f.team_a, abbr: f.team_a }, { name: f.team_b, abbr: f.team_b }], innings: [], players: [] });
  }
  return out;
}

/**
 * A match whose id in our schedule is not the id the source links it by now: the source re-issues an id (".../x-v-y-match-updates-15CI" in our file, "...-15MN" on its home
 * page), and the old page is a 404, so the match showed "yet to bat" all day. The page is found by its name: the same path without the id, in the source's own pages.
 * Unchanged when no page links it, when it is linked by the same id, or when the name is linked by more than one id (unsure: refuse).
 */
export function relinkByName(url, ...pages) {
  const m = /^(.*\/)([^/?#]+)-([A-Za-z0-9]+)$/.exec(String(url || "").replace(/\/+$/, ""));
  if (!m) return url;
  const [, dir, slug, id] = m;
  const found = new Set();
  const re = new RegExp(`/${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-([A-Za-z0-9]+)(?=["'/?#\\s<])`, "g");
  for (const page of pages) for (const hit of String(page || "").matchAll(re)) found.add(hit[1]);
  return found.size === 1 && !found.has(id) ? `${dir}${slug}-${[...found][0]}` : url;
}

export function pricedLive(matches, books) {
  if (!books?.length) return [];
  return (matches || []).filter((m) => {
    const names = (m.teams || []).map((x) => teamKey(x.name));
    const t = m.start ? Date.parse(m.start) : NaN;
    return books.some((b) => names.includes(b.a) && names.includes(b.b) && sameFmt(m.fmt, b.fmt) && !genderClash(m, b)
      && (!Number.isFinite(t) || Math.abs(t - b.t) < sameMatchWindowFor(m.fmt, b.fmt)));
  });
}

function unescapeState(s) {
  return String(s || "").replace(/&q;/g, '"').replace(/&a;/g, "&").replace(/&s;/g, "'").replace(/&l;/g, "<").replace(/&g;/g, ">");
}

const statePath = (k) => String(k).split("?", 1)[0].split("|", 1)[0];
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v != null && (typeof v !== "object" || Object.keys(v).length > 0));

/**
 * The page's embedded state is keyed by endpoint URL; the host part is not ours to know, so keys are matched by their trailing path.
 * A query (`?key=…`) or pipe-params payload (`|{"type":…}`) on the key is dropped first — the source adds those without notice.
 * A page can hold several keys for one path (one fixture list per `|{"type":…}` payload). They are taken in a fixed order, never the page's: a non-empty value first, then
 * a key in the current shape (with a query or payload) before a bare one, then the key's own sort order. Without `merge` the first is the answer; with `merge` every list
 * is joined in that order, and an item listed twice (the same `mf` / `matchFkey` / `id` / `link`) is kept once, as first listed.
 */
export function stateAt(state, suffix, { merge = false } = {}) {
  const rank = (k) => (filled(state[k]) ? 0 : 2) + (statePath(k) === k ? 1 : 0);
  const keys = Object.keys(state || {}).filter((k) => statePath(k).endsWith(suffix)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  const lists = merge ? keys.filter((k) => Array.isArray(state[k])) : [];
  if (lists.length < 2) return keys.length ? state[lists[0] ?? keys[0]] : undefined;
  const seen = new Set(), out = [];
  for (const k of lists) {
    for (const item of state[k]) {
      const id = item && typeof item === "object" ? item.mf ?? item.matchFkey ?? item.id ?? item.link : undefined;
      const sig = id != null && id !== "" ? `id:${id}` : JSON.stringify(item);
      if (!seen.has(sig)) { seen.add(sig); out.push(item); }
    }
  }
  return out;
}

/**
 * Whether a list page (home, schedule) plainly holds matches, whatever we can read of it: a fixture list in its state (any key naming getFixture, in any shape) that is not
 * empty, or links to match cards in its HTML. A page that does while `parseSchedule` reads no match off it has changed its format: that read is reported, not taken as "no matches".
 */
export function pageListsMatches(html) {
  const state = pageState(html);
  return Object.keys(state || {}).some((k) => /getFixture/i.test(k) && filled(state[k])) || /match-card-wrapper|href="\/cricket-live-score\//.test(String(html || ""));
}

export function pageState(html) {
  const m = String(html || "").match(/<script id="app-root-state"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  try { return JSON.parse(unescapeState(m[1])); } catch { return null; }
}

/** Source A writes "119-2"; the site displays "119/2 (17.3 ov)". Toss-time 0/0 (0.0 ov) is not a score. */
function scoreOf(score, overs) {
  const raw = String(score || "").trim().replace(/^(\d+)-(\d+)$/, "$1/$2");
  if (!raw) return parseScore("");
  const ov = String(overs || "").replace(/[^\d.]/g, "");
  const parsed = parseScore(ov ? `${raw} (${ov} ov)` : raw);
  if ((parsed.runs || 0) === 0 && (parsed.wkts || 0) === 0 && !(parsed.overs > 0)) return parseScore("");
  return parsed;
}

function rowScore(row, n) {
  const s = row[`s${n}`] || row[n === 1 ? "team1Score1" : "team2Score1"] || (n === 1 ? row.score1 : row.score2) || "";
  const o = row[`o${n}`] || row[n === 1 ? "team1Over1" : "team2Over1"] || (n === 1 ? row.over1 : row.over2) || "";
  return scoreOf(s, o);
}

/** A side's score on a schedule row: its first innings, and in a multi-day match the second one too ("152 & 112/10 (35.5 ov)"). */
function sideScore(row, n) {
  const first = rowScore(row, n), second = scoreOf(row[`s${n + 2}`], row[`o${n + 2}`]);
  if (!first.display || !second.display) return second.display ? second : first;
  return { ...second, display: `${first.display.replace(/\s*\(.*$/, "").replace(/\/10$/, "")} & ${second.display}` }; // an all-out innings is just its runs
}

function nInt(x) {
  const v = parseInt(String(x ?? "").replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(v) ? v : 0;
}

function nFloat(x) {
  const s = String(x ?? "").replace(/[^\d.-]/g, "");
  if (!s || s === "-" || s === "." || s === "-.") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** runs / balls × 100, two decimals. 20 off 12 is 166.67. */
export function strikeRate(runs, balls) {
  if (runs == null || balls == null || balls <= 0) return null;
  return Math.round((runs / balls) * 10000) / 100;
}

/**
 * Broadcast-style ball chip from Source A overinfo ("nb", "1lb", "wd", "W", "4").
 * Extras become WD / NB / LB / B / PEN with an optional run prefix (1LB, 2NB).
 */
export function formatBall(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^w(icket|kt)?$/i.test(s)) return "W";
  if (/^ret(ired)?(\s*(hurt|out))?$/i.test(s)) return "RET";
  if (/^(dead|db)(\s*ball)?$/i.test(s)) return "DB";
  const done = s.match(/^(\d*)(WD|NB|LB|B|PEN|W)$/i);
  if (done) return `${done[1]}${done[2].toUpperCase()}`;
  const m = s.match(/^(\d*)\s*[-.]?\s*(wd|wide|nb|no[\s-]?balls?|lb|leg[\s-]?byes?|b|byes?|pen(?:alty)?)$/i);
  if (m) {
    const n = m[1] || "";
    const kind = m[2].toLowerCase();
    const tag = /^(wd|wide)$/.test(kind) ? "WD"
      : /^(nb|no)/.test(kind) ? "NB"
      : /^(lb|leg)/.test(kind) ? "LB"
      : /^(b|bye)/.test(kind) ? "B"
      : "PEN";
    return `${n}${tag}`;
  }
  return s;
}

/**
 * What a delivery chip means, for colouring and for screen readers. `raw` is a source ball ("0", "4", "W", "1W", "WD", "5WD", "nb", "2LB", "4B", "5PEN", "NB+W" …).
 * `kind`: dot | runs | four | six | wicket | wide | noball | bye | legbye | penalty | retired | dead | other | none.
 * `runs` is the number on the chip (a wide / no-ball chip counts its penalty run: "5NB" = no-ball + 4). `legal` is false for a delivery that
 * does not use up a ball of the over (wide, no-ball, penalty runs, retired, dead ball). A wicket on a wide / no-ball ("NB+W", "WD+W") stays a wicket, not legal.
 * `label` is the chip text (a dot shows "•"), `spoken` the words.
 */
export function ballKind(raw) {
  const text = formatBall(raw);
  if (!text) return { kind: "none", runs: 0, legal: false, label: "", spoken: "" };
  const parts = text.toUpperCase().split(/[+/\s]+/).filter(Boolean).map((p) => formatBall(p).toUpperCase());
  const digits = (p) => Number((p.match(/^\d+/) || [0])[0]);
  const wicket = parts.some((p) => /^\d*W$/.test(p));
  const extra = (t) => parts.find((p) => new RegExp(`^\\d*${t}$`).test(p));
  const nb = extra("NB"), wd = extra("WD"), lb = extra("LB"), by = extra("B"), pen = extra("PEN");
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const out = (kind, runs, legal, spoken, label = text) => ({ kind, runs, legal, label, spoken });
  if (wicket) {
    const runs = parts.reduce((n, p) => n + (/^\d*W$/.test(p) ? digits(p) : /^\d+$/.test(p) ? Number(p) : 0), 0);
    return out("wicket", runs, !nb && !wd, `wicket${nb ? " on a no ball" : wd ? " on a wide" : ""}${runs ? ` and ${plural(runs, "run")}` : ""}`);
  }
  if (nb) return out("noball", digits(nb) || 1, false, `no ball${digits(nb) > 1 ? ` and ${plural(digits(nb) - 1, "run")}` : ""}`);
  if (wd) return out("wide", digits(wd) || 1, false, digits(wd) > 1 ? plural(digits(wd), "wide") : "wide");
  if (lb) return out("legbye", digits(lb) || 1, true, plural(digits(lb) || 1, "leg bye"));
  if (by) return out("bye", digits(by) || 1, true, plural(digits(by) || 1, "bye"));
  if (pen) return out("penalty", digits(pen) || 5, false, plural(digits(pen) || 5, "penalty run"));
  if (parts[0] === "RET") return out("retired", 0, false, "retired");
  if (parts[0] === "DB") return out("dead", 0, false, "dead ball");
  if (/^\d$/.test(text)) {
    const n = Number(text);
    return n === 0 ? out("dot", 0, true, "dot ball", "•") : n === 4 ? out("four", 4, true, "four") : n === 6 ? out("six", 6, true, "six") : out("runs", n, true, plural(n, "run"));
  }
  return out("other", 0, true, text);
}

/** Deliveries in a list of ball chips that count toward the over (not wides, no-balls, penalty runs …): an over is done at 6. */
export const legalBalls = (balls) => (balls || []).filter((b) => ballKind(b).legal).length;

function overBalls(over) {
  return (over?.overinfo || []).map((x) => formatBall(x)).filter(Boolean);
}

/** Balls in the over in progress (last group / thisOver) — not a flat “last N” across overs. */
export function ongoingOverBalls(matchOrBoard) {
  const thisOver = matchOrBoard?.thisOver;
  if (Array.isArray(thisOver) && thisOver.length) return thisOver.map(formatBall);
  const overs = matchOrBoard?.overs;
  if (Array.isArray(overs) && overs.length) {
    const last = overs[overs.length - 1];
    return (last?.balls || []).map(formatBall);
  }
  return [];
}

/**
 * Whether the live strip should pulse a "next ball" slot after the current over's chips.
 * False once the over has 6 legal deliveries, on an innings break, when the batting side is all out or has declared,
 * or when nobody is left at the crease after a wicket. Short pauses (drinks / lunch / tea / rain / stumps) still await the next ball.
 */
export function expectsNextBall(match, balls) {
  const list = balls ?? ongoingOverBalls(match);
  if (!list.length || legalBalls(list) >= 6) return false;
  const blurb = liveBlurb(match) || match?.summary || match?.session || "";
  if (sessionLabel(blurb) === "Innings break") return false;
  if (/\ball[\s-]?out\b|\bdeclar/i.test(String(blurb))) return false;
  const bat = (match?.teams || []).find((t) => t.batting);
  if (bat != null && Number(bat.wkts) >= 10) return false;
  const board = liveBoard(match);
  if (board && !board.batters.length && board.lastWicket) return false;
  return true;
}

/** Over number from Source A's `over: "Over 17"` (or a numeric `n`). */
export function overNum(o) {
  if (o == null) return null;
  if (typeof o.n === "number" && Number.isFinite(o.n)) return o.n;
  const m = String(o.over ?? o.n ?? "").match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * Source A lastovers as over groups with over numbers. Delivery-wise; do not flatten across the over break.
 * `batOvers` (e.g. 40.2) fills missing numbers so the last group is the current over.
 */
export function parseOvers(lastovers, batOvers) {
  const raw = (lastovers || []).map((o) => {
    const balls = overBalls(o);
    if (!balls.length) return null;
    return { n: overNum(o), balls };
  }).filter(Boolean);
  if (!raw.length) return [];
  if (raw.every((o) => o.n != null)) return raw;
  const cur = batOvers != null && Number.isFinite(batOvers) ? Math.floor(batOvers) + 1 : raw.length;
  return raw.map((o, i) => (o.n != null ? o : { ...o, n: cur - (raw.length - 1 - i) }));
}

/** Merge over tapes by over number (later snapshot wins a shared over). Keeps the full innings as polls only send a recent window. */
export function mergeOversTape(prev, next) {
  const map = new Map();
  for (const o of prev || []) if (o?.balls?.length && o.n != null) map.set(o.n, o.balls);
  for (const o of next || []) if (o?.balls?.length && o.n != null) map.set(o.n, o.balls);
  if (!map.size) return next?.length ? next : (prev || []);
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([n, balls]) => ({ n, balls }));
}

/**
 * Guarantee every over group has `n` for the UI. Source A sends `over: "Over 8"`; an older /api/live body may omit `n`.
 * Falls back from batting overs (40.2 → current over 41) when labels are missing.
 */
export function ensureOverNumbers(overs, batOvers) {
  const list = (overs || []).filter((o) => o?.balls?.length);
  if (!list.length) return [];
  if (list.every((o) => o.n != null && Number.isFinite(o.n))) return list;
  const cur = batOvers != null && Number.isFinite(+batOvers) ? Math.floor(+batOvers) + 1 : list.length;
  return list.map((o, i) => ({ ...o, n: o.n != null && Number.isFinite(o.n) ? o.n : cur - (list.length - 1 - i) }));
}

/** Source A schedule page (the schedule page, robots Allow). Every live and upcoming game in one HTML response: URL, format, start, team scores (the page is cached ~5 min). */
export function parseSchedule(html, base = "") {
  const rows = stateAt(pageState(html), "/fixture/getFixture", { merge: true });
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const a = row.team1 || row.t1SName, b = row.team2 || row.t2SName;
    if (!a || !b) return [];
    const t1 = sideScore(row, 1), t2 = sideScore(row, 2);
    const scored = !!t1.display || !!t2.display;
    const fmt = formatOf(row.fo || row.formats);
    const summary = row.result || [row.statusText, row.comment1].find(isSessionLine) || row.statusText || row.comment1 || "";
    const winner = [row.winningTeam, row.w].some((x) => x != null && x !== "" && x !== -1 && x !== "-1");
    const session = isSessionLine(summary);
    // a finished match: a result line, a winner, or status 2 — except a Test at close of play, or any format on a session break (stumps / rain / paused)
    const done = (!!row.result && !session) || winner || isResultLine(summary) || (row.status === 2 && !session && !isMultiDay(fmt));
    // `bf` is the side that batted first; once both have a score the other one is in.
    const first = String(row.bf || "") === String(row.t1f || row.team1fkey || "") ? 0 : 1;
    const bat = t1.display && t2.display ? 1 - first : t1.display ? 0 : t2.display ? 1 : -1;
    const link = row.link || "";
    const blurb = summary || (isMultiDay(fmt) && !done && scored && row.status === 2 ? "Close of play" : "");
    // session interruption (toss/rain delay) is live even while source status is still 0; toss-complete text with status 1 is live before the first ball
    const liveWord = scored || session || (isTossComplete(summary) && Number(row.status) === 1) || /^live$/i.test(summary.trim());
    return [{
      id: String(row.mf || row.matchFkey || row.id || ""),
      // the schedule's own bare "Live" is play on, even before the first score shows: otherwise the row ranks as upcoming and a busy day's card cap never reads its page
      status: done ? "final" : liveWord ? "live" : "upcoming",
      fmt,
      start: row.t ? new Date(row.t).toISOString() : "",
      summary: blurb,
      note: "",
      url: link.startsWith("/") ? `${base}${link}` : link,
      teams: [
        { name: a, abbr: row.t1SName || a, batting: bat === 0, ...t1 },
        { name: b, abbr: row.t2SName || b, batting: bat === 1, ...t2 },
      ],
      innings: [],
      players: [],
      session: done ? "" : sessionLabel(blurb),
    }];
  });
}

/** Union of the source's home list and schedule page. Same id: prefer live / scored / a session line. */
export function mergeSchedule(a, b) {
  const out = [];
  const ix = new Map();
  const score = (m) => (m?.status === "live" ? 2 : m?.status === "final" ? 1 : 0) + ((m?.teams || []).some((t) => t.display) ? 2 : 0) + (m?.summary ? 1 : 0);
  for (const m of [...(a || []), ...(b || [])]) {
    const k = m?.id || m?.url;
    if (!k) { out.push(m); continue; }
    const i = ix.get(k);
    if (i == null) { ix.set(k, out.length); out.push(m); continue; }
    const prev = out[i];
    // a match one list already calls finished is finished: the other list can lag behind with "in play" (and the same scores, so the score alone would tie)
    const [best, other] = prev.status === "final" && m.status !== "final" ? [prev, m] : m.status === "final" && prev.status !== "final" ? [m, prev]
      : score(m) >= score(prev) ? [m, prev] : [prev, m];
    out[i] = best.status === "live" && other.status === "live" && !best.session && other.session
      ? { ...best, summary: other.summary, session: other.session }
      : best;
  }
  return out;
}

/** Source A match summary page (`getSV3` in the same app-root-state). Current batters + bowler, not a full card. */
export function parseMatchPage(html) {
  return parseMatchRecord(stateAt(pageState(html), "/v3/getSV3"));
}

/** The source's price in points ("48" is 1.48, "10.5" is 1.105: it also quotes half points) as a decimal price, 3 places; null when it is not a price. */
export const pricePoints = (x) => { const t = String(x ?? "").trim(), n = Number(t); return t && Number.isFinite(n) && n > 0 && n < 100 ? Math.round((1 + n / 100) * 1000) / 1000 : null; };

/** A figure already written as decimal odds (Test 3-way board: "20", "1.74"); null when it is not a price above 1. */
export const priceDecimal = (x) => { const t = String(x ?? "").trim(), n = Number(t); return t && Number.isFinite(n) && n > 1 ? Math.round(n * 1000) / 1000 : null; };

/**
 * The prices the match page carries next to the score, kept as the source writes them ("48" "50" = back 1.48, lay 1.50 on the side `rt`).
 * `rate` / `rate2` are the back and lay of ONE side (the favourite, named by `rt`); the other side's price is not given; it is worked out for the graph only, in `sideSeries` (market-series.js), never stored.
 * A multi-day (Test/FC) board also carries the other side (`rT` / `rT2` on `rt2`) and the draw (`rD` / `rD2`) as decimal odds — not points. Those become `match3` (home / Draw / away, team1 then Draw then team2).
 * `session` / `lambi` (+ `*2`, and the overs they are for) are one session line and one innings run line, "--" when none is offered. Null when there is nothing.
 * A 2-way price counts as a decimal when it is 0-100 points (half points too: 1.105); anything else stays raw. A 3-way board's figures are decimal odds as written.
 */
export function parseMarkets(sv) {
  if (!sv || typeof sv !== "object") return null;
  const raw = (x) => { const t = String(x ?? "").trim(); return t && !/^-+$/.test(t) ? t : ""; };
  const pair = (a, b) => (raw(a) || raw(b) ? { a: raw(a), b: raw(b) } : null);
  const runner = (back, lay, meta, toPrice) => {
    const b = raw(back), l = raw(lay);
    if (!(Number(b) > 0 && Number(l) > 0)) return null;
    return { ...meta, back_raw: b, lay_raw: l, back: toPrice(b), lay: toPrice(l) };
  };
  const match3 = (() => {
    const draw = runner(sv.rD, sv.rD2, { id: "draw", key: "", abbr: "DRAW", name: "Draw" }, priceDecimal);
    const fav = runner(sv.rate, sv.rate2, { key: raw(sv.rtKey), abbr: raw(sv.rtShort), name: raw(sv.rt) }, priceDecimal);
    const other = runner(sv.rT, sv.rT2, { key: raw(sv.rt2Key), abbr: raw(sv.rt2short), name: raw(sv.rt2) }, priceDecimal);
    if (!draw || !fav || !other) return null;
    const t1 = raw(sv.t1f) || raw(sv.team1Fkey), favIsHome = t1 ? fav.key === t1 : other.key !== (raw(sv.t2f) || raw(sv.team2Fkey));
    const home = favIsHome ? fav : other, away = favIsHome ? other : fav;
    return [
      { id: "home", key: home.key, abbr: home.abbr, name: home.name, back_raw: home.back_raw, lay_raw: home.lay_raw, back: home.back, lay: home.lay },
      { id: "draw", key: "", abbr: "DRAW", name: "Draw", back_raw: draw.back_raw, lay_raw: draw.lay_raw, back: draw.back, lay: draw.lay },
      { id: "away", key: away.key, abbr: away.abbr, name: away.name, back_raw: away.back_raw, lay_raw: away.lay_raw, back: away.back, lay: away.lay },
    ];
  })();
  const back = raw(sv.rate), lay = raw(sv.rate2);
  const priced = Number(back) > 0 && Number(lay) > 0;
  const toPrice = match3 ? priceDecimal : pricePoints;
  const out = {
    fav: priced ? { key: raw(sv.rtKey), abbr: raw(sv.rtShort), name: raw(sv.rt) } : null,
    match: priced ? { back_raw: back, lay_raw: lay, back: toPrice(back), lay: toPrice(lay) } : null,
    match3,
    session: pair(sv.session, sv.session2), session_overs: raw(sv.session_overs),
    lambi: pair(sv.lambi, sv.lambi2), lambi_overs: raw(sv.lambi_overs),
  };
  return out.match || out.match3 || out.session || out.lambi ? out : null;
}

/** The match page's own record, however it was brought up to date (score-feed.js). */
export function parseMatchRecord(sv) {
  if (!sv || typeof sv !== "object") return null;
  const aName = sv.team1_f_n || sv.rt || sv.team1, bName = sv.team2_f_n || sv.team2;
  if (!aName || !bName) return null;
  const t1 = scoreOf(sv.score1, sv.over1), t2 = scoreOf(sv.score2, sv.over2);
  // team1 / score1 / the two batters are the side batting. `rt` looks like it says so but is empty or the bowling side in some matches.
  const bat = aName, batIsA = true, bowl = bName;
  const strike = Number(sv.os1) === 1 ? 1 : Number(sv.os2) === 1 ? 2 : 0; // os1 / os2: on strike. (`st` is a series-type code, not a batter index)
  const players = [];
  const addBat = (name, runs, balls, fours, sixes, out, onStrike, sr, photo) => {
    if (!name) return;
    const r = nInt(runs), b = nInt(balls);
    players.push({
      id: name, name, team: bat, runs: r, balls: b, fours: nInt(fours), sixes: nInt(sixes),
      sr: nFloat(sr) ?? strikeRate(r, b), wickets: null, conceded: null, ballsBowled: null, out: !!out, strike: !!onStrike,
      photo: photo || "",
    });
  };
  addBat(sv.player_full_name1 || sv.pname1, sv.run1, sv.ball1, sv.four1, sv.six1, false, strike === 1, sv.sr1, sv.b1image);
  addBat(sv.player_full_name2 || sv.pname2, sv.run2, sv.ball2, sv.four2, sv.six2, false, strike === 2, sv.sr2, sv.b2image);
  if (sv.lwname1) addBat(sv.lwname1, sv.lwrun1, sv.lwball1, 0, 0, true, false, null, "");
  if (sv.bowler_full_name || sv.bname) {
    const [wkts, conc] = String(sv.bwr || "").split("-");
    const ballsBowled = oversToBalls(sv.bover) || 0;
    players.push({
      id: sv.bowler_full_name || sv.bname, name: sv.bowler_full_name || sv.bname, team: bowl,
      runs: null, balls: null, fours: null, sixes: null, wickets: nInt(wkts), conceded: nInt(conc),
      ballsBowled, econ: nFloat(sv.beco) ?? (ballsBowled ? Math.round((nInt(conc) / (ballsBowled / 6)) * 100) / 100 : null),
      out: false, current: true, photo: sv.b3image || "",
    });
  }
  const inn = batIsA ? t1 : t2;
  const overs = parseOvers(sv.lastovers, inn.overs);
  const thisOver = overs.length ? overs[overs.length - 1].balls : [];

  const crr = nFloat(sv.crr), rrr = nFloat(sv.rrr);
  const text = (x) => String(x || "").replace(/<[^>]*>/g, "").replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, "").replace(/\s+/g, " ").trim();
  // `status` is the schedule's own code (0 not started, 1 in play, 2 finished); `B` is the line the page shows under the score ("Sri Lanka won by 8 wickets")
  // status 2 at stumps / lunch is a session break, not the end of a Test — buildMatch then keeps it live when the row is a Test with no result
  const comment = text(sv.comment1), statusText = text(sv.B);
  const result = [statusText, comment].find(isResultLine);
  const interruption = [comment, statusText].find(isSessionLine);
  const tossDone = isTossComplete(comment) || isTossComplete(statusText);
  const done = !!result || (Number(sv.status) === 2 && !interruption);
  // interruption (any source status) or toss-complete with status 1: live before the first real score
  const liveWord = !!(t1.display || t2.display || interruption || (tossDone && Number(sv.status) === 1));
  return {
    id: String(sv.mf || ""),
    status: done ? "final" : liveWord ? "live" : "upcoming",
    start: "",
    summary: result || interruption || comment || (done ? statusText : ""),
    note: "",
    toss: [comment, statusText].find(isTossComplete) || "",
    session: done ? "" : sessionLabel(interruption),
    url: "",
    teams: [
      { name: aName, abbr: sv.team1short || sv.team1 || "", batting: batIsA, ...t1 },
      { name: bName, abbr: sv.team2short || sv.team2 || "", batting: !batIsA, ...t2 },
    ],
    innings: inn.runs == null ? [] : [{ n: Number(sv.inning) || 1, team: bat, headline: "Batting", fours: nInt(sv.four1) + nInt(sv.four2), sixes: nInt(sv.six1) + nInt(sv.six2), runs: inn.runs, wkts: inn.wkts, overs: inn.overs }],
    players,
    partnership: sv.partnerruns == null && sv.partnerballs == null ? null : { runs: nInt(sv.partnerruns), balls: nInt(sv.partnerballs) },
    crr,
    rrr,
    thisOver,
    overs,
    markets: parseMarkets(sv),
  };
}

/** Source A match-scorecard page (`getSC4` in app-root-state). We fetch the HTML; never `$LIVE_SOURCE_BASE/api`. */
export function cardPageUrl(url) {
  const u = String(url || "").replace(/\/+$/, "");
  if (!u) return "";
  return /match-scorecard/i.test(u) ? u : `${u}/match-scorecard`;
}

/** Source A match-details page (`getIV4`: named squad `tb`, playing XI `tp`). Same HTML/robots path style as the scorecard. */
export function detailsPageUrl(url) {
  const u = String(url || "").replace(/\/+$/, "");
  if (!u) return "";
  return /match-details/i.test(u) ? u : `${u}/match-details`;
}

const ROLE_OF = { 1: "bat", 2: "bowl", 3: "ar" };

/**
 * Packed player list from getIV4 (`tb` / `tp`): `id.pts.role....-id2.../otherSide...`. Sides split on `/`; players on `-`.
 * Returns `[{id, name, role}]` using `names` (source id → name). Empty string / lone `/` → [].
 */
export function parsePackedSide(pack, names = {}) {
  const out = [];
  for (const row of String(pack || "").split("-")) {
    if (!row) continue;
    const bits = row.split(".");
    const id = bits[0];
    if (!id) continue;
    const role = ROLE_OF[bits[2]] || null;
    out.push({ id, name: names[id] || id, role });
  }
  return out;
}

/**
 * Source form string `tf` (e.g. `W1L2D1L1-W1D3W1`): runs of result letter (W, L, D draw, T tie, N no result) + count per side, newest first in the string.
 * Returns oldest→newest (e.g. `["L","L","L","L","W"]`) so FormChips can underline the latest on the right.
 */
export function parseIvForm(tf) {
  const raw = String(tf || "").trim();
  if (!raw) return [];
  return raw.split("-").map((side) => {
    const runs = [];
    for (const m of String(side).matchAll(/(NR|[WLDTN])(\d+)/gi)) {
      const letter = m[1].toUpperCase().replace(/^N$/, "NR"), n = Math.min(10, Number(m[2]) || 0);
      for (let i = 0; i < n; i++) runs.push(letter);
    }
    return runs.reverse();
  });
}

/**
 * Source H2H `hth` (e.g. `4L:3-4N:7`) with team keys from `t` (`4L-4N`).
 * Returns `[{ key, team, wins }]`.
 */
export function parseIvH2h(hth, teamKeys = [], teams = {}) {
  const out = [];
  for (const part of String(hth || "").split("-")) {
    const m = part.match(/^([^:]+):(\d+)$/);
    if (!m) continue;
    const key = m[1];
    out.push({ key, team: teams[key] || key, wins: Number(m[2]) || 0 });
  }
  if (!out.length && teamKeys.length) {
    for (const key of teamKeys) out.push({ key, team: teams[key] || key, wins: 0 });
  }
  return out;
}

/**
 * Match page or match-details: getIV4 named squads (`tb`), playing XI (`tp`), form (`tf`), H2H (`hth`), broadcast (`b`).
 * Team order follows getIV4 `t` matched to the mapping's team names. getIV4 is keyed with `?key=…`.
 */
export function parseDetailsPage(html) {
  const state = pageState(html);
  if (!state) return null;
  const ivDoc = Object.entries(state).find(([k]) => /\/v3\/getIV4/i.test(k))?.[1];
  if (!ivDoc || typeof ivDoc !== "object") return null;
  const names = {}, teams = {};
  for (const v of Object.values(state)) {
    if (!v || typeof v !== "object") continue;
    for (const p of Array.isArray(v.p) ? v.p : []) if (p?.f_key && p.n) names[p.f_key] = p.n;
    for (const t of Array.isArray(v.t) ? v.t : []) if (t?.f_key && t.n) teams[t.f_key] = t.n;
  }
  const teamKeys = String(ivDoc.t || "").split("-").filter(Boolean);
  const teamName = (i) => teams[teamKeys[i]] || teamKeys[i] || "";
  const packSides = (raw, kind) => {
    const s = String(raw || "").trim();
    if (!s || s === "/") return [];
    const [a = "", b = ""] = s.split("/");
    const out = [];
    const push = (pack, i) => {
      const players = parsePackedSide(pack, names);
      if (!players.length) return;
      const team = teamName(i) || (i === 0 ? "A" : "B");
      out.push({ team, key: teamKey(team), players, complete: players.length >= 11, kind });
    };
    push(a, 0);
    push(b, 1);
    return out;
  };
  const formRuns = parseIvForm(ivDoc.tf);
  const form = teamKeys.map((k, i) => ({
    key: teamKey(teams[k] || k),
    team: teams[k] || k,
    results: formRuns[i] || [],
  }));
  const h2h = parseIvH2h(ivDoc.hth, teamKeys, teams).map((r) => ({
    ...r,
    key: teamKey(r.team),
  }));
  const weather = ivDoc.wU && typeof ivDoc.wU === "object" ? {
    temp: ivDoc.wU.crT || "",
    summary: ivDoc.wU.wC || "",
    wind: ivDoc.wU.wS || "",
    rain: ivDoc.wU.rP || "",
    humidity: ivDoc.wU.hum || "",
    low: ivDoc.wU.mnT || "",
    high: ivDoc.wU.mxT || "",
  } : null;
  return {
    xi: packSides(ivDoc.tp, "confirmed"),
    named: packSides(ivDoc.tb, "named"),
    names,
    teamKeys,
    form,
    h2h,
    broadcast: String(ivDoc.b || "").trim() || "",
    series: String(ivDoc.vsp?.t || "").trim() || "",
    weather,
  };
}

/**
 * Prefer confirmed XI (card or details `tp`); else the named squad from details `tb`. One entry per side.
 */
export function mergeMatchSquads(cardSquads, details) {
  const by = new Map();
  for (const s of cardSquads || []) if (s?.key) by.set(s.key, { ...s, kind: s.kind || "confirmed" });
  for (const s of details?.xi || []) {
    if (!s?.key) continue;
    const cur = by.get(s.key);
    if (!cur || (s.players?.length || 0) >= (cur.players?.length || 0)) by.set(s.key, s);
  }
  for (const s of details?.named || []) {
    if (!s?.key || by.has(s.key)) continue; // confirmed already wins
    by.set(s.key, s);
  }
  return [...by.values()];
}

const OUT_HOW = { 1: "bowled", 2: "caught", 3: "caught and bowled", 4: "run out", 5: "lbw", 8: "stumped" };

function howOut(code, bowler, fielders) {
  const b = bowler || "", f = (fielders || []).filter(Boolean).join("/");
  if (!code) return "not out";
  if (code === 1) return b ? `b ${b}` : "bowled";
  if (code === 2) return b && f ? `c ${f} b ${b}` : (b ? `c b ${b}` : "caught");
  if (code === 3) return b ? `c & b ${b}` : "caught and bowled";
  if (code === 4) return f ? `run out (${f})` : "run out";
  if (code === 5) return b ? `lbw b ${b}` : "lbw";
  if (code === 8) return b && f ? `st ${f} b ${b}` : (b ? `st b ${b}` : "stumped");
  return OUT_HOW[code] || "out";
}

export function idMaps(state) {
  const names = {}, teams = {};
  for (const v of Object.values(state || {})) {
    if (!v || typeof v !== "object") continue;
    for (const p of Array.isArray(v.p) ? v.p : []) {
      if (p && p.f_key && p.n) names[p.f_key] = p.n;
    }
    for (const t of Array.isArray(v.t) ? v.t : []) {
      if (t && t.f_key && t.n) teams[t.f_key] = t.n;
    }
  }
  return { names, teams };
}

/**
 * A wicket cannot fall after the innings ended: its runs are at most the innings total and its balls at most the balls bowled. The source sometimes
 * writes a fall with the two fields crossed (a run-out: "280 runs at ball 223" in a 223/6 after 280 balls); when the crossed values fit, swap them back.
 */
/**
 * Wickets fall in order, so the ball of each fall is at least the one before it. When the source gives a later wicket an earlier ball (76/5 at over 11.1 after 58/4 at 12.1),
 * one of the two is wrong and there is no telling which: both lose their over (null) rather than show a wrong one. Every kept over is checked, not only the neighbour, so a
 * gap left by a dropped over does not let a later wicket slip past an earlier one. Runs and the order stay.
 */
export function dropOutOfOrderBalls(fow) {
  const kept = [];
  for (let i = 0; i < fow.length; i++) {
    const b = fow[i];
    if (b.balls == null) continue;
    let bad = false;
    while (kept.length && fow[kept[kept.length - 1]].balls > b.balls) { fow[kept.pop()].balls = null; bad = true; }
    if (bad) b.balls = null; else kept.push(i);
  }
  return fow;
}

/**
 * One innings with its falls of wicket made sound, whatever built it (a fresh parse, a card page kept from earlier polls, a carried innings): a fall past the innings total is not a
 * wicket (a "960" in a 168 all out) and is dropped, a crossed fall is put back (`fixFall`), and overs that go backwards are removed (`dropOutOfOrderBalls`). Wickets are renumbered in order.
 * Returns the same innings when nothing is wrong.
 */
export function sanitizeFalls(inn) {
  if (!inn?.fow?.length) return inn;
  const total = inn.runs, balls = inn.overs != null ? oversToBalls(inn.overs) : null;
  const fow = inn.fow.map((w) => fixFall({ ...w }, total, balls)).filter((w) => total == null || w.runs == null || w.runs <= total);
  fow.forEach((w, k) => { w.wkts = k + 1; });
  dropOutOfOrderBalls(fow);
  return JSON.stringify(fow) === JSON.stringify(inn.fow) ? inn : { ...inn, fow };
}

export function fixFall(w, totalRuns, totalBalls) {
  if (w.runs != null && w.balls != null && totalRuns != null && totalBalls != null
    && (w.runs > totalRuns || w.balls > totalBalls) && w.balls <= totalRuns && w.runs <= totalBalls) {
    [w.runs, w.balls] = [w.balls, w.runs];
  }
  return w;
}

function cardBatter(row, names, team) {
  const f = String(row || "").split("/")[0].split(".");
  const id = f[0], name = names[id] || id;
  if (f.length < 5) return { id, name, team, dnb: true };
  const runs = nInt(f[1]), balls = nInt(f[2]), fours = nInt(f[3]), sixes = nInt(f[4]);
  const code = f.length >= 8 ? nInt(f[7]) : 0;
  const rest = f.slice(8).filter(Boolean);
  let bowler = "", fielders = [];
  if (code === 4) fielders = rest;
  else if (code === 2 || code === 8) { bowler = rest[0] || ""; fielders = rest.slice(1, 2); }
  else bowler = rest[0] || "";
  const bowlerName = names[bowler] || bowler, fielderNames = fielders.map((x) => names[x] || x);
  return {
    id, name, team, runs, balls, fours, sixes, sr: strikeRate(runs, balls), out: !!code,
    dismissal: howOut(code, bowlerName, fielderNames),
    how: code, bowlerId: bowler, fielderIds: fielders,
    fowRuns: f.length > 5 ? nInt(f[5]) : null, fowBalls: f.length > 6 ? nInt(f[6]) : null,
  };
}

/** Catches and stumpings from how-out, keyed by the source's player id. A caught-and-bowled is the bowler's catch. */
function fieldingFromCard(inns) {
  const byId = new Map(), teamOf = new Map();
  const add = (id, key, team) => {
    if (!id) return;
    const cur = byId.get(id) || { catches: 0, stumpings: 0 };
    cur[key] += 1;
    byId.set(id, cur);
    if (team && !teamOf.has(id)) teamOf.set(id, team);
  };
  for (const inn of inns || []) {
    const bowlTeam = inn.bowlers?.[0]?.team || "";
    for (const p of inn.batters || []) {
      if (p.how === 2) add(p.fielderIds?.[0], "catches", bowlTeam);
      else if (p.how === 3) add(p.bowlerId, "catches", bowlTeam);
      else if (p.how === 8) add(p.fielderIds?.[0], "stumpings", bowlTeam);
    }
  }
  return { byId, teamOf };
}

function cardBowler(row, names, team) {
  const f = String(row || "").split("/")[0].split(".");
  const id = f[0], conceded = nInt(f[1]), ballsBowled = nInt(f[2]), maidens = nInt(f[3]), wickets = nInt(f[4]);
  return {
    id, name: names[id] || id, team, conceded, ballsBowled, maidens, wickets,
    overs: ballsToOvers(ballsBowled), econ: ballsBowled ? Math.round((conceded / (ballsBowled / 6)) * 100) / 100 : null,
  };
}

/** Full Source A scorecard: batting (how-out, R, B, 4s, 6s, SR), extras, FOW, yet-to-bat, bowling (O, M, R, W, Econ). */
export function parseCardPage(html) {
  const state = pageState(html);
  return parseCardRows(stateAt(state, "/v3/getSC4"), idMaps(state));
}

/** `p` rows of a scorecard innings: `idA.runs.balls.idB.runs.balls.total.balls` (the total also counts extras). A row naming an unknown batter is left out. */
function partnershipsOf(rows, names) {
  return (Array.isArray(rows) ? rows : []).map((raw) => {
    const f = String(raw || "").split(".");
    if (f.length < 8 || !names[f[0]] || !names[f[3]]) return null;
    const bat = (i) => ({ name: names[f[i]], runs: nInt(f[i + 1]), balls: nInt(f[i + 2]) });
    return { a: bat(0), b: bat(3), runs: nInt(f[6]), balls: nInt(f[7]) };
  }).filter(Boolean);
}

/** Scorecard rows (one per innings) with the key -> name maps they need. */
export function parseCardRows(rows, { names, teams }) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const teamName = (id) => teams[id] || id || "";
  const ids = rows.map((r) => r.c).filter(Boolean);
  const otherId = (id) => ids.find((x) => x !== id) || Object.keys(teams).find((x) => x !== id) || "";
  const card = rows.map((row, i) => {
    const batId = row.c || "", bowlId = otherId(batId);
    const batTeam = teamName(batId), bowlTeam = teamName(bowlId);
    const tot = String(row.d || "").match(/^(\d+)\/(\d+)\((\d+)/);
    const balls = tot ? +tot[3] : null;
    const batters = [], yetToBat = [], fow = [], xi = []; // xi: the side's eleven as the source lists them, with the source's own player ids
    for (const raw of row.b || []) {
      const p = cardBatter(raw, names, batTeam);
      if (p.dnb) { if (names[p.id]) { yetToBat.push(p.name); xi.push({ id: p.id, name: p.name }); } continue; }
      batters.push(p);
      xi.push({ id: p.id, name: p.name });
      if (p.out && p.fowRuns != null) fow.push({ name: p.name, runs: p.fowRuns, balls: p.fowBalls, wkts: fow.length + 1 });
    }
    if (tot) for (const w of fow) fixFall(w, +tot[1], balls);
    fow.sort((x, y) => x.runs - y.runs || (x.balls ?? 0) - (y.balls ?? 0)).forEach((w, k) => { w.wkts = k + 1; }); // the card lists batters in order, wickets fell in another
    dropOutOfOrderBalls(fow);
    const extras = extrasOf(String(row.e || "").split("."));
    return {
      n: i + 1, team: batTeam, batters, bowlers: (row.a || []).map((raw) => cardBowler(raw, names, bowlTeam)),
      yetToBat, xi, fow, extras, partnerships: partnershipsOf(row.p, names), runs: tot ? +tot[1] : null, wkts: tot ? +tot[2] : null, overs: balls != null ? ballsToOvers(balls) : null,
    };
  });
  const shown = card.filter((i) => i.batters.length || i.bowlers.length || i.runs != null || i.yetToBat.length); // before the first ball a card is the batting XI, all yet to bat
  const { byId: field, teamOf } = fieldingFromCard(shown);
  const credit = (id) => field.get(id) || { catches: 0, stumpings: 0 };
  const players = [];
  for (const inn of shown) {
    for (const p of inn.batters) players.push({ id: p.id, name: p.name, team: p.team, runs: p.runs, balls: p.balls, fours: p.fours, sixes: p.sixes, sr: p.sr, wickets: null, conceded: null, ballsBowled: null, out: p.out, dismissal: p.dismissal, ...credit(p.id) });
    for (const p of inn.bowlers) players.push({ id: p.id, name: p.name, team: p.team, runs: null, balls: null, fours: null, sixes: null, wickets: p.wickets, conceded: p.conceded, ballsBowled: p.ballsBowled, maidens: p.maidens, econ: p.econ, out: false, ...credit(p.id) });
  }
  const seen = new Set(players.map((p) => p.id).filter(Boolean));
  for (const [id, f] of field) {
    if (!id || seen.has(id) || !names[id]) continue;
    players.push({ id, name: names[id], team: teamOf.get(id) || "", runs: null, balls: null, fours: null, sixes: null, wickets: null, conceded: null, ballsBowled: null, out: false, ...f });
  }
  const teamList = [...new Set(card.map((i) => i.team).filter(Boolean))];
  for (const n of Object.values(teams)) if (n && !teamList.includes(n)) teamList.push(n);
  return {
    id: "", status: "live", start: "", summary: "", note: "", url: "",
    teams: teamList.slice(0, 2).map((name) => ({ name, abbr: name, batting: false, display: "", runs: null, wkts: null, overs: null })),
    innings: shown.filter((i) => i.runs != null).map((i) => ({
      n: i.n, team: i.team, headline: "Batting",
      fours: i.batters.reduce((a, p) => a + (p.fours || 0), 0), sixes: i.batters.reduce((a, p) => a + (p.sixes || 0), 0),
      runs: i.runs, wkts: i.wkts, overs: i.overs, extras: i.extras?.total ?? null,
      runouts: i.batters.filter((p) => p.how === 4).length,
      maxWickets: i.bowlers.reduce((a, b) => Math.max(a, b.wickets || 0), 0),
    })),
    players, card: shown,
  };
}

/** Not-out batters and the current bowler from the match page, copied onto the scorecard rows (strike, current bowler, photo, the page's fresher numbers). Rows the card lacks are appended. */
function flagLive(players, flags) {
  const out = players.map((p) => ({ ...p }));
  for (const f of flags) {
    if (f.out) continue; // dismissed batters are already in the card in full
    const bat = f.runs != null;
    const hit = out.find((p) => (bat ? p.runs != null && !p.out : p.wickets != null) && namesMatch(p.name, f.name));
    if (hit) Object.assign(hit, { ...f, id: hit.id, team: hit.team, maidens: hit.maidens ?? f.maidens, catches: hit.catches, stumpings: hit.stumpings });
    else if (!(bat && out.some((p) => p.runs != null && p.out && namesMatch(p.name, f.name)))) out.push(f); // the card has him out: trust it
  }
  return out;
}

/** True when the batting side or the overs clock moved back: a new innings, so the ball tape must not keep the previous innings' overs. */
function oversTapeReset(prior, teams) {
  if (!prior?.overs?.length) return true;
  const bat = (teams || []).find((t) => t.batting);
  const was = (prior.teams || []).find((t) => t.batting);
  if (!bat || !was) return false;
  if (!(teamKey(bat.name) === teamKey(was.name) || (!!bat.abbr && teamKey(bat.abbr) === teamKey(was.abbr)))) return true;
  return bat.overs != null && was.overs != null && bat.overs < was.overs - 0.05;
}

/** The previous row's innings that are over: every innings before the latest one (the latest is being batted, and its fresh score is the live page's). Empty when there is no previous row. */
function carriedInnings(prior, live) {
  const was = (prior?.innings || []).filter((i) => i.runs != null);
  const top = Math.max(0, ...was.map((i) => Number(i.n) || 0), ...(live?.innings || []).map((i) => Number(i.n) || 0));
  return was.filter((i) => (Number(i.n) || 0) < top);
}

/**
 * One live row from the three Source A pages. `row` is the schedule entry (id, URL, format, start; scores up to ~5 min old), `live` the match page
 * (fresh scores, current pair, partnership, run rates), `card` the scorecard (every innings). Either page may be null: the row then keeps what it has.
 * `prior` is the previous published row for this match: its over tape is merged in, because each match-page poll only carries a recent window of deliveries.
 * `details` is the match-details parse (`parseDetailsPage`): named squads and playing XI when the card has not listed them yet.
 */
const FULL_OVERS = { T20: 20, ODI: 50, T10: 10 };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The result the scores alone settle, for a match the source still shows in play after it ended ("" when they settle nothing): a chase passed, the side batting
 * last all out or out of overs short of the total, or (multi-day) the last innings all out or the fourth-innings chase passed. A tie, a super over, or a
 * rain-revised target is left to the source. `innings` is the card's list ({ n, team, runs, wkts, overs }); `teams` gives a first innings the card lacks.
 */
export function resultFromScores(fmt, innings, teams = []) {
  const inns = (innings || []).filter((i) => i && i.runs != null && i.team).sort((a, b) => a.n - b.n);
  const multiDay = fmt === "Test" || fmt === "FC";
  const allOut = (i) => Number(i?.wkts) >= 10;
  if (!multiDay) {
    if (inns.some((i) => i.n > 2)) return ""; // a super over: the source says who won it
    const second = inns.find((i) => i.n === 2);
    if (!second || second.wkts == null) return "";
    const other = (teams || []).find((t) => t?.name && teamKey(t.name) !== teamKey(second.team));
    const first = inns.find((i) => i.n === 1 && teamKey(i.team) !== teamKey(second.team)) || (other?.runs != null ? { team: other.name, runs: other.runs } : null);
    if (!first) return "";
    if (second.runs > first.runs && !allOut(second)) return `${second.team} won by ${plural(10 - Number(second.wkts), "wicket")}`;
    const full = FULL_OVERS[fmt] && Number(second.overs) >= FULL_OVERS[fmt];
    if ((allOut(second) || full) && second.runs < first.runs) return `${first.team} won by ${plural(first.runs - second.runs, "run")}`;
    return "";
  }
  if (inns.length < 3 || inns.length > 4 || inns.some((i, k) => i.n !== k + 1)) return "";
  const total = (team) => inns.filter((i) => teamKey(i.team) === teamKey(team)).reduce((n, i) => n + i.runs, 0);
  const last = inns[inns.length - 1], rival = inns.find((i) => teamKey(i.team) !== teamKey(last.team))?.team;
  if (!rival) return "";
  const mine = total(last.team), theirs = total(rival);
  if (inns.length === 3) {
    // the side with two innings is all out short of the other's one: an innings win (follow-on or not)
    const twice = inns.filter((i) => teamKey(i.team) === teamKey(last.team)).length === 2;
    return twice && allOut(last) && mine < theirs ? `${rival} won by an innings and ${plural(theirs - mine, "run")}` : "";
  }
  if (mine > theirs && !allOut(last)) return `${last.team} won by ${plural(10 - Number(last.wkts ?? 10), "wicket")}`;
  if (allOut(last) && mine < theirs) return `${rival} won by ${plural(theirs - mine, "run")}`;
  return "";
}

export function buildMatch(row, live, card, prior = null, details = null) {
  const same = (a, b) => teamKey(a.name) === teamKey(b.name) || (!!a.abbr && teamKey(a.abbr) === teamKey(b.abbr));
  const teams = (row.teams || []).map((t) => {
    const o = (live?.teams || []).find((x) => same(x, t));
    if (!o) return t;
    return { ...t, ...(o.display ? { display: o.display, runs: o.runs, wkts: o.wkts, overs: o.overs } : {}), batting: o.batting };
  });
  // The scorecard page is the one that lists every innings; when a poll cannot read it, the innings already over (the previous row's, never the one being batted) are carried, so a side's first innings does not
  // vanish from the card for a poll ("Yet to bat" for a side that made 446) and come back on the next.
  const haveCard = !!card?.innings?.length;
  const innings = haveCard ? [...card.innings] : carriedInnings(prior, live);
  for (const i of live?.innings || []) if (haveCard ? !innings.some((x) => teamKey(x.team) === teamKey(i.team)) : !innings.some((x) => x.n === i.n && teamKey(x.team) === teamKey(i.team))) innings.push(i); // a scorecard page cached a beat behind
  const cardPlayers = card?.players || [];
  // Pages give a side one innings; a side that has batted twice, or batted with no score shown, gets its line from the card ("152 & 112/10 (35.5 ov)")
  const ovText = (o) => (o == null ? "" : ` (${Number.isInteger(o) ? o.toFixed(1) : o} ov)`);
  const lined = teams.map((t) => {
    const mine = (haveCard ? card.innings : innings).filter((i) => teamKey(i.team) === teamKey(t.name) && i.runs != null);
    if (!mine.length || (mine.length === 1 && (t.display || !mine[0].runs))) return t;
    const last = mine[mine.length - 1];
    const display = [...mine.slice(0, -1).map((i) => (i.wkts != null && i.wkts < 10 ? `${i.runs}/${i.wkts}` : `${i.runs}`)), `${last.runs}${last.wkts != null ? `/${last.wkts}` : ""}${ovText(last.overs)}`].join(" & ");
    return { ...t, display, runs: last.runs, wkts: last.wkts, overs: last.overs };
  });
  const scored = lined.some((t) => t.display);
  const multiDay = row.fmt === "Test" || row.fmt === "FC";
  const session = isSessionLine(live?.summary) || isSessionLine(row.summary);
  const tossDone = isTossComplete(live?.summary) || isTossComplete(row.summary);
  // the source can leave a finished match in play for an hour with no result line: when the scores settle it, it is over (not after a rain revision, which only the source knows)
  const revised = [live?.summary, row.summary].some((t) => /\b(?:DLS|D\/L|VJD)\b|revised|reduced/i.test(String(t || "")) || Number(String(t || "").match(/need\D*?(\d+)\s*runs?/i)?.[1]) > 0);
  const byScores = !session && !revised && !isResultLine(live?.summary) && !isResultLine(row.summary) ? resultFromScores(row.fmt, innings, lined) : "";
  const over = isResultLine(live?.summary) || isResultLine(row.summary) || !!byScores || ((row.status === "final" || live?.status === "final") && !multiDay && !session);
  // keep schedule/match-page live (bare Live, session delay, toss done) even with no totals yet
  const status = over ? "final" : scored || session || tossDone || live?.status === "live" || row.status === "live" ? "live" : "upcoming";
  const rawLive = String(live?.summary || "").trim();
  const rawRow = String(row.summary || "").trim();
  const raw = (over ? [rawLive, rawRow, byScores].find(isResultLine) : [rawLive, rawRow].find(isSessionLine) || [rawLive, rawRow].find(isTossComplete))
    || (rawLive && !/^live$/i.test(rawLive) ? rawLive : rawRow);
  const summary = raw && !/^live$/i.test(raw) ? raw
    : (status === "live" && multiDay && (live?.status === "final" || row.status === "final") ? "Close of play" : raw);
  const badge = over ? "" : sessionLabel(summary) || (status === "live" && multiDay && (live?.status === "final" || row.status === "final" || /close of play/i.test(summary)) ? "Stumps" : "");
  const freshOvers = live?.overs || [];
  const overs = oversTapeReset(prior, lined) ? freshOvers : mergeOversTape(prior?.overs, freshOvers);
  const built = {
    ...row,
    status,
    summary,
    session: badge,
    teams: lined,
    innings,
    players: cardPlayers.length ? flagLive(cardPlayers, live?.players || []) : (live?.players || []),
    card: (card?.card || []).map(sanitizeFalls), // a card kept from earlier polls was built before the checks existed
    partnership: live?.partnership ?? null,
    crr: live?.crr ?? null,
    rrr: live?.rrr ?? null,
    thisOver: live?.thisOver || [],
    overs,
    markets: placeFav(live?.markets, live?.teams, lined, same),
  };
  // the source's toss line gives way to session and result lines, so it is kept once seen
  const toss = live?.toss || prior?.toss || [row.summary, live?.summary].find(isTossComplete) || "";
  if (toss) built.toss = toss;
  // Card XI first (also drives Not in XI via playingXI); details `tp` fills a side the card lacks; `tb` is the named squad until then.
  built.squads = mergeMatchSquads(matchSquads(built), details);
  // Match-sheet extras from getIV4 (same payload the source's Match Updates page uses for form / H2H / broadcast).
  if (details?.form?.length) built.sheetForm = details.form;
  if (details?.h2h?.length) built.sheetH2h = details.h2h;
  if (details?.broadcast) built.broadcast = details.broadcast;
  if (details?.weather) built.weather = details.weather;
  if (details?.series && !built.series) built.series = details.series;
  return built;
}

/** Use the exact scheduled match's final archive only when the current feed has no authoritative scorecard. */
export function fixtureScoreMatch(match, archivedFinal) {
  if (!archivedFinal?.archivedSummary || (match?.status === "final" && hasCard(match))) return match;
  return archivedFinal;
}

export function liveForFixture(doc, fixture) {
  const matches = doc?.matches || [];
  const a = teamKey(fixture?.a), b = teamKey(fixture?.b);
  if (!a || !b) return null;
  const t = fixture?.start ? Date.parse(fixture.start) : NaN;
  let fits = [];
  for (const m of matches) {
    const names = (m.teams || []).map((x) => teamKey(x.name));
    if (!(names.includes(a) && names.includes(b)) || genderClash(fixture, m)) continue;
    if (!sameFmt(fixture.fmt, m.fmt)) continue; // bilateral tour: live ODI/T20 must not paint a later Test (or the other way round)
    const mt = m.start ? Date.parse(m.start) : NaN;
    // Missing start on either side: still allow a live hit (books sometimes omit kick-off). Outside the window: never — next game of the tour.
    if (Number.isFinite(t) && Number.isFinite(mt) && Math.abs(mt - t) >= sameMatchWindowFor(fixture.fmt, m.fmt)) continue;
    fits.push(m);
  }
  // Two limited-overs sides can meet twice in a day: a card starting over 90 minutes further from this fixture than another is the other meeting, even when it is the one live.
  if (!isMultiDay(fixture?.fmt)) {
    const gap = (m) => Math.abs(Date.parse(m.start) - t);
    const best = Math.min(Infinity, ...fits.map(gap).filter(Number.isFinite));
    fits = fits.filter((m) => !(gap(m) > best + SAME_START_MS));
  }
  return fits.find((m) => m.status === "live") || fits[0] || null;
}

/** Team totals present (board supplement or Source A card). */
export function teamTotalsPresent(match) {
  return (match?.teams || []).some((t) => t?.runs != null || String(t?.display || "").trim()) || hasCard(match);
}

/**
 * Home shows a live match once the source has live evidence for it: a side's score on the card, a completed toss
 * ("India opt to Bowl") before the first ball, or a named session break (Stumps, Lunch, Tea, Drinks, Rain delay,
 * Innings break). A bare scoreless Live stays in /api/live, search and its fixture page. Our own `Score paused` badge
 * is not a source session.
 */
export function liveOnHome(hit) {
  return hit?.status === "live" && !hit.scorePaused && (!!hit.session || isTossComplete(hit.summary) || (hit.teams || []).some((t) => String(t?.display || "").trim() !== ""));
}

/**
 * Merge hourly board-score rows into a /api/live body for priced gaps Source A did not score.
 * Source A wins when it already has team totals; board rows only fill holes (never replace).
 */
export function mergeBoardLive(liveDoc, boardDoc) {
  const live = liveDoc && typeof liveDoc === "object" ? liveDoc : { matches: [] };
  const board = boardDoc?.matches || [];
  if (!board.length) return live;
  const out = [...(live.matches || [])];
  for (const b of board) {
    const names = (b.teams || []).map((x) => teamKey(x.name)).filter(Boolean);
    if (names.length < 2 || !teamTotalsPresent(b)) continue;
    const bt = b.start ? Date.parse(b.start) : NaN;
    const covered = out.some((m) => {
      const mn = (m.teams || []).map((x) => teamKey(x.name));
      if (!(names.every((k) => mn.includes(k)))) return false;
      if (!sameFmt(b.fmt, m.fmt)) return false;
      const mt = m.start ? Date.parse(m.start) : NaN;
      if (Number.isFinite(bt) && Number.isFinite(mt) && Math.abs(mt - bt) >= sameMatchWindowFor(b.fmt, m.fmt)) return false;
      return teamTotalsPresent(m);
    });
    if (!covered) out.push({ ...b, source: b.source || "board" });
  }
  return { ...live, matches: out, ...(boardDoc?.generated_at_utc ? { boardAsOf: boardDoc.generated_at_utc } : {}) };
}

export function teamScore(match, teamName) {
  const k = teamKey(teamName);
  return (match?.teams || []).find((t) => teamKey(t.name) === k || teamKey(t.abbr) === k) || null;
}

/** What the card prints for a side: one innings as runs/wkts, a Test as "152 & 112". Overs stay a separate span. */
export function scoreLabel(s) {
  if (!s?.display) return "";
  const innings = String(s.display).replace(/\s*\(.*$/, "").replace(/\s*,\s*target.*$/i, "").trim();
  if (/&/.test(innings)) return innings;
  if (s.runs != null && s.wkts != null) return `${s.runs}/${s.wkts}`;
  if (s.runs != null) return String(s.runs);
  return innings;
}

/** One side's total as the scoreboard prints it: the live record's own, else the saved card's innings (a finished match whose schedule row aged off). */
export function fixtureSideScore(match, teamName) {
  const score = teamScore(match, teamName);
  if (score?.display) return score;
  const teamInnings = liveCard(match).filter((i) => i.runs != null && teamKey(i.team) === teamKey(teamName));
  if (!teamInnings.length) return null;
  const display = teamInnings.map((i) => (i.wkts == null ? String(i.runs) : `${i.runs}/${i.wkts}`)).join(" & ");
  return { display, overs: teamInnings.length === 1 ? teamInnings[0].overs : null };
}

/** The score part of a fixture page's title: "India 120/3 v Australia 45/1". A side yet to bat has no number; empty until a side has a total. */
export function fixtureScoreTitle(fixture, match) {
  if (!fixture?.a || !fixture?.b) return "";
  const a = fixtureSideScore(match, fixture.a), b = fixtureSideScore(match, fixture.b);
  if (!a?.display && !b?.display) return "";
  const side = (name, s) => (s?.display ? `${name} ${scoreLabel(s)}` : name);
  return `${side(fixture.a, a)} v ${side(fixture.b, b)}`;
}

/** The status line Source A gives: "IND need 179 runs in 115 balls", "OMA opt to Bowl", "Stumps - Day 3". Bare "Live" says nothing the badge doesn't. */
export function liveBlurb(match) {
  const blurbs = [match?.summary, match?.note];
  if (match?.status !== "final") {
    const session = blurbs.find(isSessionLine) || match?.session;
    if (session) return session;
  }
  for (const x of blurbs) {
    const t = String(x || "").trim();
    if (t && !/^live$/i.test(t)) return t;
  }
  return "";
}

const BAT_STATS = new Set(["runs", "balls", "fours", "sixes", "boundaries"]);
const BOWL_STATS = new Set(["wickets", "runs_conceded", "balls_bowled"]);

const nameSet = (x) => [].concat(x || []).map(norm).filter(Boolean);

/** Same person: one source id, or the same name on the same side (a bat row and a bowl row; the match page may have used the name as id). */
function onePerson(rows) {
  if (rows.length <= 1) return rows;
  const ids = [...new Set(rows.map((p) => p.id).filter(Boolean))];
  if (ids.length === 1) return rows;
  return [...new Set(rows.map((p) => `${norm(p.name)}|${teamKey(p.team || "")}`))].length === 1 ? rows : [];
}

/** Sum batting and bowling; fielding is already the match total copied onto each role row, so it is taken once. */
function mergePointsRows(rows) {
  const out = { name: rows[0].name, team: rows[0].team, id: rows[0].id || "", out: false, catches: null, stumpings: null };
  for (const p of rows) {
    if (p.id) out.id = p.id;
    if (p.team) out.team = p.team;
    if (p.runs != null) {
      out.runs = (out.runs || 0) + p.runs;
      out.balls = (out.balls || 0) + (p.balls || 0);
      out.fours = (out.fours || 0) + (p.fours || 0);
      out.sixes = (out.sixes || 0) + (p.sixes || 0);
      if (p.out) out.out = true;
    }
    if (p.wickets != null) {
      out.wickets = (out.wickets || 0) + p.wickets;
      out.conceded = (out.conceded || 0) + (p.conceded || 0);
      out.ballsBowled = (out.ballsBowled || 0) + (p.ballsBowled || 0);
    }
    if (p.catches != null) out.catches = p.catches;
    if (p.stumpings != null) out.stumpings = p.stumpings;
  }
  return out;
}

function takeRows(rows, stat) {
  if (rows.length === 1) return rows[0];
  if (stat === "points") {
    const same = onePerson(rows);
    return same.length ? mergePointsRows(same) : null;
  }
  return null;
}

/**
 * The player's row for this stat: a scorecard has one row per role, so an all-rounder's batting and bowling rows are told apart by the stat.
 * Points merge those rows (runs + wickets + fielding). With the source's own id for him (`sourceId`, from the identity table) the row is found by that id and no name is consulted. Otherwise names decide, and a row that
 * belongs to a different player the table knows (`isLinked(row id)`, only asked once he is linked himself) is never taken for him. Ambiguous names stay unmatched.
 * @param {string | string[]} [commonName] the name(s) the books use for him
 * @param {((sourceId: string) => boolean) | null} [isLinked]
 */
export function livePlayer(match, name, stat, commonName = "", sourceId = "", isLinked = null) {
  const role = BAT_STATS.has(stat) ? "runs" : BOWL_STATS.has(stat) ? "wickets" : null;
  let rows = (match?.players || []).filter((p) => !role || p[role] != null);
  if (sourceId) {
    const byId = rows.filter((p) => p.id === sourceId);
    if (byId.length) {
      // Points need both roles. The match page sometimes stamps the printed name as id on the other row, so pull that in too.
      if (stat === "points") {
        const names = new Set(byId.map((p) => norm(p.name)));
        const team = teamKey(byId[0].team || "");
        const extra = rows.filter((p) => names.has(norm(p.name)) && teamKey(p.team || "") === team);
        return takeRows(extra.length ? extra : byId, stat);
      }
      return takeRows(byId, stat); // two rows with his id: a Test's two innings, or bat + bowl
    }
    if (isLinked) rows = rows.filter((p) => !isLinked(p.id));
  }
  // The books call a player what the live source calls him ("Kusal Mendis"); the data has initials ("BKG Mendis"), and "K" would match every Mendis with a K.
  // So the books' own name (the line's, else the identity table's), when there is one, is tried first and exactly.
  const books = nameSet(commonName);
  const exact = books.length ? rows.filter((p) => books.includes(norm(p.name))) : [];
  if (exact.length) return takeRows(exact, stat);
  const hits = rows.filter((p) => namesMatch(p.name, name));
  return takeRows(hits, stat);
}

const abbreviatedPlayerName = (s) => /^(?:[A-Z]\.?){1,3}\s/.test(String(s || "").trim()) || /^[a-z]\s/i.test(String(s || "").trim());

/** A UI/history row cannot choose among simultaneous namesakes. Exact names beat initials. */
export function uniquePlayerName(rows, name, sourceId = "") {
  const n = norm(name);
  if (!n) return null;
  const candidates = rows || [];
  if (sourceId) {
    const linked = candidates.filter((p) => p.id === sourceId);
    if (linked.length) return linked.length === 1 ? linked[0] : null;
  }
  const compatible = sourceId ? candidates.filter((p) => !p.id) : candidates;
  const exact = compatible.filter((p) => norm(p.name) === n);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const hits = compatible.filter((p) => (abbreviatedPlayerName(name) || abbreviatedPlayerName(p.name)) && namesMatch(p.name, name));
  return hits.length === 1 ? hits[0] : null;
}

function withSr(p) {
  if (!p || p.sr != null) return p;
  const sr = strikeRate(p.runs, p.balls);
  return sr == null ? p : { ...p, sr };
}

function withEcon(p) {
  if (!p || p.econ != null || !p.ballsBowled) return p;
  return { ...p, econ: Math.round((p.conceded / (p.ballsBowled / 6)) * 100) / 100 };
}

/**
 * The stand at the crease. The source's `partnerruns` / `partnerballs` is that stand while a side bats first, and a signed
 * chase margin once they chase (negative runs and balls, which are not a partnership). A figure that is negative or bigger
 * than this innings is dropped. With no wicket down the stand is the innings itself. After a wicket it is the innings minus
 * the last fall.
 */
export function livePartnership(match, bat, falls) {
  const innRuns = bat?.runs;
  const innBalls = bat?.overs != null ? oversToBalls(bat.overs) : null;
  const pr = match?.partnership;
  const fits = pr && pr.runs >= 0 && pr.balls >= 0 && (innRuns == null || pr.runs <= innRuns) && (innBalls == null || pr.balls <= innBalls);
  if (fits) return { runs: pr.runs, balls: pr.balls };
  if (bat?.runs == null) return null;
  if ((bat.wkts || 0) === 0) return { runs: bat.runs, balls: innBalls ?? 0 };
  const last = falls?.length ? falls[falls.length - 1] : null;
  if (!last || last.runs == null || last.balls == null || innBalls == null) return null;
  const runs = bat.runs - last.runs, balls = innBalls - last.balls;
  return runs >= 0 && balls >= 0 ? { runs, balls } : null;
}

/** Compact scoreboard: the batting side's not-out pair, last wicket, current bowler. A finished innings' not-out batters never show as the pair. */
export function liveBoard(match) {
  const players = match?.players || [];
  if (!players.length) return null;
  const bat = (match.teams || []).find((t) => t.batting);
  const onBat = (team) => !bat || teamKey(team) === teamKey(bat.name) || (!!bat.abbr && teamKey(team) === teamKey(bat.abbr));
  // A Test side that bats twice still has its first-innings survivor as !out in `players`. Drop those
  // names unless they are also not out in the side's current card innings (same dig again).
  const turns = (match.card || []).filter((i) => onBat(i.team) && (i.batters || []).length);
  const current = turns.length ? turns[turns.length - 1] : null;
  const currentNotOut = (current?.batters || []).filter((p) => !p.out);
  const priorOnly = [];
  for (const inn of turns.slice(0, -1)) {
    for (const p of inn.batters || []) {
      if (!p.out && !currentNotOut.some((c) => namesMatch(c.name, p.name))) priorOnly.push(p.name);
    }
  }
  const raw = players.filter((p) => p.runs != null && !p.out && onBat(p.team) && !priorOnly.some((n) => namesMatch(n, p.name))).map(withSr);
  const strike = raw.find((p) => p.strike);
  const batters = strike ? [strike, ...raw.filter((p) => p !== strike)] : raw;
  const outs = players.filter((p) => p.out && p.runs != null && onBat(p.team)).map(withSr);
  const falls = [...(match.card || [])].reverse().find((i) => i.fow?.length && onBat(i.team))?.fow || [];
  const last = falls.length ? falls[falls.length - 1] : null; // fall of wickets is chronological; the batters list is in batting order
  const lastWicket = (last && outs.find((p) => namesMatch(p.name, last.name))) || (outs.length ? outs[outs.length - 1] : null);
  const bowling = players.filter((p) => p.wickets != null || p.conceded != null);
  const bowler = withEcon(bowling.find((p) => p.current) || (bowling.length === 1 ? bowling[0] : null));
  if (!batters.length && !outs.length && !bowler) return null;
  const rawOvers = Array.isArray(match.overs) && match.overs.length
    ? match.overs
    : (Array.isArray(match.thisOver) && match.thisOver.length ? [{ balls: match.thisOver }] : []);
  const overs = ensureOverNumbers(rawOvers, bat?.overs);
  return {
    batters,
    lastWicket,
    bowler,
    partnership: livePartnership(match, bat, falls),
    crr: Number.isFinite(match.crr) ? match.crr : null,
    rrr: Number.isFinite(match.rrr) ? match.rrr : null,
    thisOver: Array.isArray(match.thisOver) ? match.thisOver.map(formatBall) : [],
    overs,
  };
}

/**
 * Where a player stands on the scorecard, for ordering a live match's prop rows (smaller comes first): the batters at the crease (striker first), then the bowler bowling now, then the
 * rest of the batting order (latest innings first, yet to bat last), then the rest of the bowling order. A player the card does not list ranks null (after everyone listed).
 * Returns `(name) => number | null`, or null when there is no card to read.
 */
export function scorecardRank(match) {
  const board = liveBoard(match), card = [...(match?.card || [])].reverse();
  if (!board && !card.length) return null;
  const seen = [], add = (name, base) => { if (name && !seen.some((s) => namesMatch(s.name, name))) seen.push({ name, rank: base + seen.length }); };
  (board?.batters || []).forEach((p) => add(p.name, 0));
  if (board?.bowler) add(board.bowler.name, 10);
  for (const inn of card) { for (const p of inn.batters || []) add(p.name, 100); for (const n of inn.yetToBat || []) add(typeof n === "string" ? n : n?.name, 100); }
  for (const inn of card) for (const p of inn.bowlers || []) add(p.name, 1000);
  return (name) => seen.find((s) => namesMatch(s.name, name))?.rank ?? null;
}

/** True when this player is on now: not-out at the crease, or the current bowler. Used for the Live badge on prop rows (not for in-play priced lines). */
export function onNow(match, name) {
  if (!match || !name) return false;
  const board = liveBoard(match);
  if (!board) return false;
  if ((board.batters || []).some((p) => namesMatch(p.name, name))) return true;
  return !!(board.bowler && namesMatch(board.bowler.name, name));
}

const STAT_FIELD = { runs: "runs", balls: "balls", fours: "fours", sixes: "sixes", wickets: "wickets", runs_conceded: "conceded", balls_bowled: "ballsBowled" };

/** Live so-far for a priced line. Points = runs + 20×wickets + 10×catches + 25×stumpings; a missing credit is 0 so far (the total can still rise). */
export function liveStat(player, stat) {
  if (!player) return null;
  if (stat === "points") {
    const r = player.runs, w = player.wickets, ct = player.catches, st = player.stumpings;
    if (r == null && w == null && !ct && !st) return null;
    return (r || 0) + 20 * (w || 0) + 10 * (ct || 0) + 25 * (st || 0);
  }
  if (stat === "boundaries") return Number.isFinite(player.fours) && Number.isFinite(player.sixes) ? player.fours + player.sixes : null;
  const k = STAT_FIELD[stat];
  if (!k || player[k] == null) return null;
  return player[k];
}

const MAX_OVERS = { T20: 20, ODI: 50, T10: 10, O60: 60 };

/** Overs a side's innings now has when weather cut a one-day match, from the source's own words: "reduced to 45 overs (per side)", "45 overs a side", "Target 190 in 40 overs" (that one is
 * the chase's only). `{ match, chase }` in overs, each null when the text names none or names no fewer than the format's length. A Test or the Hundred has none. */
export function reducedOvers(match) {
  const full = MAX_OVERS[match?.fmt];
  const out = { match: null, chase: null };
  if (!full) return out;
  const text = [match.summary, match.note, match.session, match.status_text].filter((t) => typeof t === "string").join(" \n ");
  const fewer = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < full ? n : null; };
  const side = text.match(/\breduced to (\d{1,2}) overs?\b/i) || text.match(/\b(\d{1,2}) overs? (?:per|a|each) side\b/i) || text.match(/\b(\d{1,2})[- ]overs?(?:-| )a[- ]side\b/i);
  out.match = side ? fewer(side[1]) : null;
  // Only a target names the chase's length: "need 50 runs in 10 overs" counts what is left, not the limit.
  const chase = text.match(/\btarget (?:of )?\d{1,3}(?: runs)? (?:in|from) (\d{1,2}) overs?\b/i);
  out.chase = chase ? fewer(chase[1]) : null;
  return out;
}

/** The overs innings `n` (1 or 2) of a one-day match may last: the format's length, or fewer when the source says weather cut it. Null for a Test. */
export function inningsLimit(match, n = 1) {
  const full = match?.fmt === "Hundred" ? 20 : MAX_OVERS[match?.fmt];
  if (full == null) return null;
  const cut = reducedOvers(match);
  return (n >= 2 ? cut.chase ?? cut.match : cut.match) ?? full;
}

/** The most balls one bowler may bowl: a fifth of the innings' overs, rounded up when it does not divide (a 45-over innings: 9 overs). */
function spellBalls(match, n) {
  const max = inningsLimit(match, n);
  return max == null || match?.fmt === "Hundred" ? null : Math.ceil(max / 5) * 6;
}

/** Has this side's innings ended? All out, its overs used, the other side now batting, or the match over. */
function inningsOver(match, team) {
  if (match?.status === "final") return true;
  const inns = match?.innings || [];
  const mine = [...inns].reverse().find((i) => teamKey(i.team) === teamKey(team));
  if (!mine) return false;
  const max = MAX_OVERS[match.fmt] ? inningsLimit(match, mine.n) : null;
  return mine.wkts === 10 || (max != null && mine.overs != null && mine.overs >= max) || inns.some((i) => i.n > mine.n);
}

/**
 * Can this so-far number still move? "out": the batter is dismissed; "final": the innings or the spell is over (batter not out when it ended, bowler's quota used
 * or the batting side finished); "live": it can still change. One innings a side only, so Tests stay "live" until the match ends.
 */
export function liveState(match, player, stat) {
  if (!match || !player) return "live";
  if (match.status === "final") return "final";
  if (!["T20", "ODI", "Hundred", "T10", "O60"].includes(match.fmt)) return "live";
  if (BAT_STATS.has(stat)) return player.out ? "out" : inningsOver(match, player.team) ? "final" : "live";
  if (BOWL_STATS.has(stat)) {
    const opp = (match.teams || []).find((t) => teamKey(t.name) !== teamKey(player.team))?.name;
    const oppInn = [...(match.innings || [])].reverse().find((i) => teamKey(i.team) === teamKey(opp));
    const quota = MAX_OVERS[match.fmt] ? spellBalls(match, oppInn?.n || 1) : null;
    return (quota != null && (player.ballsBowled || 0) >= quota) || (opp && inningsOver(match, opp)) ? "final" : "live";
  }
  return "live";
}

/**
 * What a so-far number already says about an over line. Counts only go up, so passing the line is final the moment it happens: "cleared". A miss (or a push on
 * a whole-number line) is only known once the count can no longer move (`state` "out" or "final"). Otherwise null: still to play for.
 */
export function lineVerdict(value, line, state = "live") {
  if (value == null || line == null) return null;
  if (value > line) return "cleared";
  if (state === "live") return null;
  return value < line ? "missed" : "push";
}

/**
 * Standing shown on a table row.
 * Dual live (pre-match also exists): strip Cleared/Missed — the live row is price-only; pre-match settles.
 * Solo live (no pre-match): keep verdict (caller must compute it against `opened`, not the walked line).
 * @param {{ v: number | null, state: string, verdict: "cleared" | "missed" | "push" | null } | null | undefined} standing
 * @param {boolean} live
 * @param {{ dual?: boolean }} [opts] `dual` defaults true when live (strip); pass `{ dual: false }` for live-only grading
 */
export function displayStanding(standing, live, opts = {}) {
  if (!standing || !live) return standing ?? null;
  const dual = opts.dual !== false;
  if (!dual || standing.verdict == null) return standing;
  return { ...standing, verdict: null };
}

/**
 * Has this card innings actually started? The source often pre-lists the next side's XI (yet-to-bat / xi, no batters, null totals) while the current innings is still on;
 * that stub must not count as "begun" or a first-innings line settles Missed while the batter is still at the crease.
 */
function cardInningsBegun(inn) {
  return !!inn && ((inn.batters || []).length > 0 || inn.runs != null || inn.wkts != null || inn.overs != null);
}

/**
 * A Test batter's innings of his own side's `inn`-th turn (1 = first, 2 = second) off the card, as `{p, state}` (his row in it, and "live" / "out" / "final") or null when the side has not had that turn or he did
 * not bat in it. The card lists the match's innings in batting order, so the side's turns are the entries with its name. The innings is over, and what he made in it
 * cannot move, once a later card innings has begun (batters or totals, not an XI-only stub), the side is all out, or the match is over; before that it is "out" when he is dismissed and "live" when he is not.
 */
function inningsRow(match, l, idn, books, sid) {
  const card = match?.card || [];
  const turn = card.filter((i) => teamKey(i.team) === teamKey(l.team))[l.inn - 1];
  if (!turn) return null;
  const p = livePlayer({ players: (turn.batters || []).map((b) => ({ ...b, team: turn.team })) }, l.player, l.stat, books, sid, idn.isLinked);
  if (!p) return null;
  const over = match.status === "final" || turn.wkts === 10 || card.some((i) => i.n > turn.n && cardInningsBegun(i));
  return { p, state: over ? "final" : p.out ? "out" : "live" };
}

const ONE_INNINGS = new Set(["T20", "ODI", "Hundred", "T10", "O60"]);

/**
 * His card innings when a limited-overs side lists him in yet-to-bat (the whole XI is listed before the innings starts), else null. That is a zero so far from
 * the first ball of the side's innings: there is no batter row until he faces one. A Test's two turns are not this simple (one turn's yet-to-bat beside an
 * earlier turn's runs); those lines keep their per-innings rows.
 */
function yetToBatTurn(match, l, idn, books, sid) {
  if (l.inn || !ONE_INNINGS.has(match?.fmt) || !["live", "final"].includes(match?.status)) return null;
  const team = l.team || linePlayerTeam(match, l, idn);
  const turn = (match?.card || []).find((i) => teamKey(i.team) === teamKey(team));
  const names = (turn?.yetToBat || []).map((n) => (typeof n === "string" ? n : n?.name)).filter(Boolean);
  if (!names.length) return null;
  const known = sid ? (turn.xi || []).filter((p) => p.id === sid).map((p) => p.name) : [];
  const asked = [...new Set([l.player, ...books, ...known].filter(Boolean))];
  return asked.some((n) => names.some((x) => namesMatch(x, n))) ? turn : null;
}

/** One priced line read off the match's card, by the player's id through the identity table (names only for a player it does not know): `{value, state, verdict}`; a player the named XI rules out is `{value: null, notInXI: true}`; null when he has no row. `l`: {pid, player, book_name, team, stat, line, inn?}; with `inn` it is the Test innings's own number. */
function readLine(match, l, idn) {
  const sid = idn.sourceOf(l.pid), books = [l.book_name, ...idn.bookNames(l.pid)].filter(Boolean);
  const actualTeam = l.inn ? linePlayerTeam(match, l, idn) : "";
  const got = l.inn ? inningsRow(match, actualTeam ? { ...l, team: actualTeam } : l, idn, books, sid) : null;
  const p = l.inn ? got?.p : livePlayer(match, l.player, l.stat, books, sid, idn.isLinked), value = liveStat(p, l.stat);
  if (value != null) { const state = l.inn ? got.state : liveState(match, p, l.stat); return { value, state, verdict: lineVerdict(value, l.line, state) }; }
  const yet = yetToBatTurn(match, l, idn, books, sid);
  if (yet) return inningsOver(match, l.team || yet.team) ? { value: null, state: "void", verdict: null } : { value: 0, state: "live", verdict: null };
  return notInXI(match, l.player, l.team, sid, books, idn.isLinked) ? { value: null, state: "live", verdict: null, notInXI: true } : null;
}

/** Is this book row (a player line or a fancy line: `match` "A vs B" and `start_utc`) one of this match's: the same two sides, same format, and a start within 14 hours (6 days for a Test)? */
export function lineBelongs(match, l) {
  const sides = new Set((match?.teams || []).map((t) => teamKey(t.name)));
  if (sides.size !== 2) return false;
  const [a, b] = String(l?.match).split(/\s+vs\s+/i);
  if (!b || !sides.has(teamKey(a)) || !sides.has(teamKey(b))) return false;
  if (!sameFmt(match?.fmt, l.fmt) || genderClash(match, l)) return false;
  const t = match?.start ? Date.parse(match.start) : NaN;
  return !(Number.isFinite(t) && l.start_utc && Math.abs(Date.parse(l.start_utc) - t) >= sameMatchWindowFor(match?.fmt, l.fmt));
}

const sideIndexes = new WeakMap(); // a book file's `lines` array -> side key -> positions of the lines naming that side (built once per file, not per match per snapshot)

/** The lines that could belong to `match` (those naming one of its two sides), in file order; `lineBelongs` still decides. Cuts matches x lines tests to matches x (lines of its own sides). */
function candidateLines(match, lines) {
  if (!Array.isArray(lines)) return [];
  let idx = sideIndexes.get(lines);
  if (!idx) {
    idx = new Map();
    lines.forEach((l, i) => {
      const [a, b] = String(l?.match).split(/\s+vs\s+/i);
      for (const k of new Set([teamKey(a), teamKey(b)])) (idx.get(k) || idx.set(k, []).get(k)).push(i);
    });
    sideIndexes.set(lines, idx);
  }
  const keys = [...new Set((match?.teams || []).map((t) => teamKey(t.name)))];
  if (keys.length !== 2) return [];
  const pos = [...new Set(keys.flatMap((k) => idx.get(k) || []))].sort((x, y) => x - y);
  return pos.map((i) => lines[i]);
}

/**
 * Where every line the books priced for this match stands, settled on the server so the browser does no name matching of its own: one entry per priced line,
 * `{pid, stat, line, value, state, verdict}` with `state` and `verdict` as `liveState` and `lineVerdict` give them (and `inn` on a Test's first- or second-innings line, whose
 * value is what he made in that innings of his side's, not the match total). A player the match's XI rules out is
 * `{notInXI: true, value: null}`: the bet is void, nothing was counted. A line whose player has no row yet has no entry. `lines` are the book file's player lines;
 * the match is the one with the same two sides and a start within 14 hours (6 days for a Test). Still "so far" while the match is on: only `state: "final"` in a `status: "final"`
 * match is a result (a Test's innings line is one as soon as that innings is over).
 */
export function settleLines(match, lines, idn = NO_IDENTITY) {
  const out = [];
  for (const l of candidateLines(match, lines)) {
    if (!l.pid || !lineBelongs(match, l)) continue;
    const got = readLine(match, l, idn);
    if (got) out.push({ pid: l.pid, stat: l.stat, line: l.line, ...(l.inn ? { inn: l.inn } : {}), ...got });
  }
  return out;
}

const settledEntry = (match, l) => (match?.lines || []).find((x) => x.pid === l.pid && x.stat === l.stat && x.line === l.line && (x.inn || 0) === (l.inn || 0));

/**
 * What the page shows for a priced line, `{v, state, verdict}` or null. In order: the server's settled entry on the live match (`match.lines`); the result stored in the
 * match's archive file (`stored`); the browser's own reading of the card, kept for a live body from before the server settled lines and for a player it could not place;
 * and the player's game as the data records it (`settled`).
 * @param {{pid: string, player: string, book_name?: string, team?: string, stat: string, line: number, inn?: number}} l
 * @param {{stored?: number | null, settled?: number | null}} [known] `stored`: the archive file's result for him; `settled`: his game as the data records it
 */
export function lineStanding(match, l, idn = NO_IDENTITY, known = {}) {
  const { stored = null, settled = null } = known;
  const s = settledEntry(match, l);
  if (s?.value != null) return { v: s.value, state: s.state, verdict: s.verdict ?? null };
  const done = (v) => ({ v, state: "final", verdict: lineVerdict(v, l.line, "final") });
  if (stored != null) return done(stored);
  const own = readLine(match, l, idn);
  if (own?.value != null) return { v: own.value, state: own.state, verdict: own.verdict };
  if (own?.state === "void") return { v: null, state: "void", verdict: null };
  return settled != null ? done(settled) : null;
}

/** Is the line's player ruled out of the XI? The server's word when it settled him; otherwise the browser's own reading of the card. */
export function lineNotIn(match, l, idn = NO_IDENTITY) {
  const s = settledEntry(match, l);
  if (s && !s.notInXI) return false;
  // Recheck saved exclusions against current roster rules and participation evidence.
  return notInXI(match, l.player, l.team, idn.sourceOf(l.pid), [l.book_name, ...idn.bookNames(l.pid)].filter(Boolean), idn.isLinked);
}

function sessionSoFar(inn, n) {
  if (!inn || !(n > 0) || inn.runs == null || inn.overs == null) return null;
  return inn.overs <= n ? inn.runs : null; // past n the live total is no longer the session score; all out before n still has overs < n
}

function oversNof(key) {
  if (key === "first_over") return 1;
  const m = /^overs_(\d+)(?:_bf)?$/.exec(key || "");
  return m ? +m[1] : 0;
}

/** The fall-of-wicket records of one innings: the scorecard's `card` row first (the live `innings` rows do not carry `fow`), then a fallback for older bodies and tests. Null when the fall data is missing or incomplete. */
function cardFow(match, inn) {
  const cards = match.card || [];
  const c = cards.find((x) => x.n === inn.n && teamKey(x.team) === teamKey(inn.team)) || cards.find((x) => teamKey(x.team) === teamKey(inn.team));
  const fow = Array.isArray(c?.fow) ? c.fow : Array.isArray(inn.fow) ? inn.fow : null;
  if (fow == null) return null;
  const wk = c?.wkts ?? inn.wkts;
  return wk != null && fow.length !== wk ? null : fow; // a partial fall list cannot be trusted to delimit every stand
}

/** So-far for a fancy market. `inn` 1 or 2 is that side's own first or second innings (a Test); 0 sums every innings they have batted. */
export function liveMarket(match, key, team, inn = 0) {
  if (!match) return null;
  key = String(key).replace(/_bf$/, ""); // a bat-first line is the same count as the plain one
  const all = match.innings || [];
  const src = team ? all.filter((i) => teamKey(i.team) === teamKey(team)) : all;
  const rows = inn > 0 ? src.slice(inn - 1, inn) : src;
  const nOvers = oversNof(key);
  if (!rows.length && !["top_score", "max_wickets"].includes(key) && !nOvers) return null;
  const sum = (k) => rows.reduce((a, i) => a + (i[k] || 0), 0);
  if (nOvers) {
    const row = key === "first_over" ? (team ? src : all).find((i) => i.n === 1) : (inn > 0 ? rows[0] : src[0]);
    return sessionSoFar(row, nOvers);
  }
  if (key === "match_runs" || key === "team_total_runs") return sum("runs");
  if (key === "first_innings_runs") return (team ? src : all).find((i) => i.n === 1)?.runs ?? null;
  if (key === "match_sixes" || key === "team_total_sixes") return sum("sixes");
  if (key === "match_fours" || key === "team_total_fours") return sum("fours");
  if (key === "match_boundaries" || key === "team_total_boundaries") return sum("fours") + sum("sixes");
  if (key === "match_wickets" || key === "team_total_wickets") return sum("wkts");
  if (key === "match_extras" || key === "team_total_extras") return rows.some((i) => i.extras == null) ? null : sum("extras");
  if (key === "match_runouts" || key === "team_total_runouts") return sum("runouts");
  if (key === "team_total_highest_over") return null; // the live card has no over tape
  if (key === "top_score") {
    const xs = (match.players || []).map((p) => p.runs).filter((x) => x != null);
    return xs.length ? Math.max(...xs) : null;
  }
  if (key === "max_wickets") {
    const xs = (match.players || []).map((p) => p.wickets).filter((x) => x != null);
    return xs.length ? Math.max(...xs) : (rows.length ? Math.max(0, ...rows.map((i) => i.maxWickets || 0)) : null);
  }
  if (key === "match_50s") return (match.players || []).filter((p) => (p.runs || 0) >= 50 && (p.runs || 0) < 100).length;
  if (key === "match_30s") return (match.players || []).filter((p) => (p.runs || 0) >= 30 && (p.runs || 0) < 50).length;
  if (key === "match_ducks" || key === "team_total_ducks") {
    const ps = (match.players || []).filter((p) => p.out && (p.runs || 0) === 0);
    return team ? ps.filter((p) => teamKey(p.team) === teamKey(team)).length : ps.length;
  }
  if (key === "match_100s") return (match.players || []).filter((p) => (p.runs || 0) >= 100).length;
  if (key === "match_double_digits") return (match.players || []).filter((p) => (p.runs || 0) >= 10).length;
  if (key === "match_single_digits") return (match.players || []).filter((p) => (p.runs || 0) >= 1 && (p.runs || 0) <= 9).length;
  if (key === "match_bat_50balls") return (match.players || []).filter((p) => (p.balls || 0) >= 50).length;
  // Only stumpings: a catch's card credit names the fielder but not whether he was the keeper. The fielding credit is
  // repeated on each innings row of the same player, so sum it once per player id.
  if (key === "match_keeper_dismissals") {
    const by = new Map();
    for (const p of match.players || []) if (Number.isFinite(p.stumpings)) by.set(p.id || p.name, p.stumpings);
    return [...by.values()].reduce((a, b) => a + b, 0);
  }
  if (key === "match_bowl_100s") return (match.players || []).filter((p) => (p.conceded || 0) >= 100).length;
  if (key === "max_conceded") {
    const xs = (match.players || []).map((p) => p.conceded).filter((x) => x != null);
    return xs.length ? Math.max(...xs) : null;
  }
  if (key === "max_balls") {
    const xs = (match.players || []).map((p) => p.balls).filter((x) => x != null);
    return xs.length ? Math.max(...xs) : null;
  }
  if (key === "match_maidens") {
    const bs = (match.players || []).filter((p) => p.maidens != null);
    return bs.length ? bs.reduce((a, p) => a + p.maidens, 0) : null;
  }
  // Completed overs only: 65.2 overs bowled is 65 overs for a "total overs" line.
  if (key === "match_overs") return all.length && all.every((i) => i.overs != null) ? all.reduce((a, i) => a + Math.floor(i.overs), 0) : null;
  // The highest stand of the match: each wicket's score less the one before it, and the unbroken stand from the last wicket to the innings total.
  if (key === "max_pship") {
    let best = null;
    for (const i of all) {
      const fow = cardFow(match, i);
      if (fow == null || i.runs == null) return null;
      let prev = 0;
      for (const w of fow) {
        if (w.runs == null) return null;
        best = best == null ? w.runs - prev : Math.max(best, w.runs - prev);
        prev = w.runs;
      }
      best = best == null ? i.runs - prev : Math.max(best, i.runs - prev);
    }
    return best;
  }
  // A side's score when its first wicket fell, in its own first innings (the market is per side).
  if (key === "fow1") {
    const i = src[0];
    if (!i) return null;
    const fow = cardFow(match, i);
    if (fow == null) return null;
    if (fow.length) return fow[0].runs != null ? fow[0].runs : null;
    // An innings that ended without a wicket counts its final total (the tip settler's rule); before that the fall is not known.
    return i.wkts === 0 && fancyState(match, { key, team }) === "final" ? i.runs : null;
  }
  return null;
}

/**
 * Can this fancy so-far still move? A side's own 1st/2nd innings is final once that turn is over (the other side has begun, they are all out, or the overs are used);
 * a limited-overs team total is final with that innings; a Test match total and a whole-match market stay live until the match ends.
 */
export function fancyState(match, { key, team, inn = 0 } = {}) {
  if (!match) return "live";
  if (match.status === "final") return "final";
  const inns = match.innings || [];
  const nOvers = oversNof(key);
  if (nOvers) {
    const src = team ? inns.filter((i) => teamKey(i.team) === teamKey(team)) : inns;
    const row = key === "first_over" ? src.find((i) => i.n === 1) : src[(inn > 0 ? inn : 1) - 1];
    if (!row) return "live";
    if ((row.wkts || 0) >= 10 || (row.overs != null && row.overs >= nOvers) || inns.some((i) => i.n > row.n)) return "final";
    return "live";
  }
  if (inn > 0 && team) {
    const src = inns.filter((i) => teamKey(i.team) === teamKey(team));
    const row = src[inn - 1];
    if (!row) return "live";
    if (src.length > inn || inns.some((i) => i.n > row.n)) return "final";
    const max = MAX_OVERS[match.fmt] ? inningsLimit(match, row.n) : null;
    if (row.wkts === 10 || (max != null && row.overs != null && row.overs >= max)) return "final";
    return "live";
  }
  if (key === "first_innings_runs") {
    const first = inns.find((i) => i.n === 1);
    if (!first) return "live";
    const max = MAX_OVERS[match.fmt] ? inningsLimit(match, 1) : null;
    if (inns.some((i) => i.n > 1) || first.wkts === 10 || (max != null && first.overs != null && first.overs >= max)) return "final";
    return "live";
  }
  if (key === "fow1" && team) {
    const row = inns.find((i) => teamKey(i.team) === teamKey(team));
    if (!row) return "live";
    if (inns.some((i) => i.n > row.n) || (row.wkts || 0) >= 10) return "final";
    const max = MAX_OVERS[match.fmt] ? inningsLimit(match, row.n) : null;
    if (max != null && row.overs != null && row.overs >= max) return "final";
    return "live";
  }
  if (team && String(key || "").startsWith("team_total_")) {
    if (!MAX_OVERS[match.fmt]) return "live";
    return inningsOver(match, team) ? "final" : "live";
  }
  return "live";
}

/** Who batted first, from the live card. Null until an innings has started. */
function battingFirst(match) {
  const inns = match?.innings || [];
  const first = inns.find((i) => i.n === 1) || inns[0];
  return first?.team || null;
}

function inningsRunsStanding(match, team, inn, { over, n }) {
  if (!team) return null;
  const ours = (i) => teamKey(i.team) === teamKey(team);
  const innings = (match.innings || []).filter((i) => i.runs != null || i.overs != null);
  const row = innings.filter(ours)[inn - 1];
  if (!row) return null;
  const max = inningsLimit(match, row.n);
  const ended = match.status === "final" || row.wkts >= 10 || (max != null && row.overs >= max) || innings.some((i) => i.n > row.n);
  if (!over) {
    const card = (match.card || []).find((i) => i.n === row.n && ours(i));
    const falls = card?.fow;
    // The source renumbers its falls, so a partial list cannot identify the Nth wicket.
    if (falls?.length === card?.wkts && falls?.[n - 1]?.runs != null) return { v: falls[n - 1].runs, state: "final" };
    return !ended && row.wkts != null && row.wkts < n && row.runs != null ? { v: row.runs, state: "live" } : null;
  }
  // The recent over tape belongs to the latest innings only.
  if (row !== innings[innings.length - 1] || row.overs == null) return null;
  const group = (match.overs || []).find((o) => o.n === n);
  const balls = (group?.balls || []).map(ballKind);
  if (!balls.length || balls.some((b) => b.kind === "other" || b.kind === "none" || (b.kind === "wicket" && /[+ /]/.test(b.label)))) return null;
  const legal = balls.filter((b) => b.legal).length;
  const completed = row.overs >= n;
  const expected = completed ? (match.fmt === "Hundred" ? 5 : 6) : Math.round((row.overs % 1) * 10);
  if (legal !== expected || (!completed && (ended || Math.floor(row.overs) !== n - 1))) return null;
  return { v: balls.reduce((runs, b) => runs + b.runs, 0), state: completed ? "final" : "live" };
}

/**
 * Where a fancy market stands on the live snapshot, `{v, state, verdict}` or null: the same shape `lineStanding` gives a player prop, from the innings totals
 * (`liveMarket`) and `lineVerdict`. Overlay this at view time from the 15 s poll; do not bake it into the scored history.
 * A fancy side run line tagged `bat_first` (first N overs, or the full innings) voids once that side is bowling first; premium fours / sixes are not tagged and stay live for both.
 */
export function fancyStanding(match, row) {
  if (!match || !row?.key) return null;
  const batFirst = !!(row.batFirst ?? row.bat_first) || /_bf$/.test(row.key);
  if (batFirst && row.team && !(row.inn > 0)) {
    const first = battingFirst(match);
    if (first && teamKey(first) !== teamKey(row.team)) return { v: null, state: "void", verdict: null };
  }
  const special = inningsRunsMarket(row.key);
  if (special) {
    const scored = inningsRunsStanding(match, row.team, row.inn || 1, special);
    return scored ? { ...scored, verdict: scored.state === "final" ? lineVerdict(scored.v, row.line, scored.state) : null } : null;
  }
  const v = liveMarket(match, row.key, row.team, row.inn || 0);
  if (v == null) return null;
  const state = fancyState(match, row);
  return { v, state, verdict: lineVerdict(v, row.line, state) };
}

/**
 * Each side's XI as far as the card shows it: the batters and yet-to-bat of an innings the side has batted in (the card lists all eleven, even before the first
 * ball). `complete` once eleven names are there. A side that has not batted yet is not known, so nobody on it is called out of the XI.
 */
export function playingXI(match) {
  const out = new Map();
  for (const inn of match?.card || []) {
    if (match?.archivedSummary && !inn.xi?.length) continue;
    const list = inn.xi?.length ? inn.xi : [...(inn.batters || []).map((p) => ({ id: p.id, name: p.name })), ...(inn.yetToBat || []).map((n) => ({ id: "", name: n }))];
    const k = teamKey(inn.team);
    if (list.length && (!out.has(k) || list.length > out.get(k).names.length)) out.set(k, { names: list.map((x) => x.name), ids: new Set(list.map((x) => x.id).filter(Boolean)), complete: list.length >= 11 });
  }
  return out;
}

/**
 * Confirmed XIs from the live card for the Preview tab (and anything else that wants the list as rows). A side listed as eleven yet-to-bat
 * before the first ball is included; a side that has not appeared on the card is absent — the source only gives that XI through an app API we do not call.
 * Returns `[{ team, key, players: [{id,name}], complete, kind: "confirmed" }]`.
 */
export function matchSquads(match) {
  const out = [];
  for (const [k, xi] of playingXI(match) || []) {
    const inn = (match?.card || []).find((x) => teamKey(x.team) === k);
    const team = inn?.team
      || (match?.teams || []).find((t) => teamKey(t.name) === k || teamKey(t.abbr) === k)?.name
      || k;
    const fromCard = (inn?.xi || []).map((p) => ({ id: p.id || "", name: typeof p === "string" ? p : (p.name || "") })).filter((p) => p.name);
    const fromNames = (xi.names || []).map((name) => ({ id: "", name })).filter((p) => p.name);
    out.push({
      team, key: k,
      players: fromCard.length ? fromCard : fromNames,
      complete: !!xi.complete,
      kind: "confirmed",
    });
  }
  return out;
}

const surname = (n) => norm(n).split(" ").filter(Boolean).pop() || "";

/**
 * A fixture's own scorecard or confirmed roster overrides stale club tags, but never guess from an
 * unconfirmed named squad or an ambiguous name. A real scorecard row takes precedence over a roster.
 */
export function fixturePlayerTeam(match, name, sourceId = "", commonName = "", isLinked = null) {
  if (!match) return "";
  const teams = new Map((match.teams || []).map((t) => [teamKey(t.name), t.name]));
  const aliases = new Set([norm(name), ...nameSet(commonName)].filter(Boolean));
  const sideOf = (rows) => {
    const candidates = rows.filter((r) => teams.has(teamKey(r.team)));
    const exactId = sourceId ? candidates.filter((r) => r.id === sourceId) : [];
    const hits = exactId.length ? exactId : candidates.filter((r) => aliases.has(norm(r.name)) && !(sourceId && r.id && isLinked?.(r.id)));
    const sides = new Set(hits.map((r) => teamKey(r.team)));
    return { found: hits.length > 0, team: sides.size === 1 ? teams.get([...sides][0]) : "" };
  };
  const direct = sideOf((match.players || []).filter((p) => p.runs != null || p.wickets != null || p.catches > 0 || p.stumpings > 0));
  if (direct.found) return direct.team;
  const card = sideOf((match.card || []).flatMap((i) => [
    ...(i.batters || []).map((p) => ({ ...p, team: i.team })),
    ...(i.bowlers || []),
    ...(i.xi || []).map((p) => ({ ...p, team: i.team })),
  ]));
  if (card.found) return card.team;
  return sideOf((match.squads || []).filter((s) => s.kind === "confirmed").flatMap((s) =>
    (s.players || []).map((p) => ({ ...p, team: s.team })),
  )).team;
}

export function linePlayerTeam(match, l, idn = NO_IDENTITY) {
  return fixturePlayerTeam(match, l.player, idn.sourceOf(l.pid), [l.book_name, ...idn.bookNames(l.pid)].filter(Boolean), idn.isLinked);
}

/** A dated player deep link may outlive the quote. Use a unique scorecard that confirms him. */
export function playerFixtureAt(doc, start, fmt, l, idn = NO_IDENTITY) {
  const wanted = Date.parse(start || "");
  if (!Number.isFinite(wanted)) return null;
  const hits = [];
  for (const match of doc?.matches || []) {
    const played = Date.parse(match.start || "");
    if (!Number.isFinite(played) || Math.abs(played - wanted) >= 2 * 3600e3 || !sameFmt(fmt, match.fmt)) continue;
    if (match.teams?.length !== 2) continue;
    const team = linePlayerTeam(match, l, idn);
    if (team) hits.push({ match, team });
  }
  return hits.length === 1 ? hits[0] : null;
}

/**
 * True only when the side's XI is fully known and the player is not in it. With the source's own id for the player the answer is exact. Without one it goes by name,
 * and a name is not enough to say "not in": the source gives the common name ("Kusal Mendis") where the data has initials ("BKG Mendis"), so anyone in the XI
 * who shares his surname might be him, and he is left unmarked. (Better a missed mark than a wrong one.)
 * @param {string | string[]} [commonName] the name(s) the books use for him
 */
export function notInXI(match, name, team, sourceId = "", commonName = "", isLinked = null) {
  const xi = playingXI(match).get(teamKey(team));
  if (!xi?.complete || (bblMayNameTwelve(match) && xi.names.length < 12)) return false;
  // An IPL XI without separate substitute activation evidence is not a list of all participants.
  if (iplMayUseImpactPlayer(match)) return false;
  if (fixturePlayerTeam(match, name, sourceId, commonName, isLinked)) return false;
  if (sourceId && xi.ids.size) return !xi.ids.has(sourceId);
  if (nameSet(commonName).some((c) => xi.names.some((n) => norm(n) === c))) return false;
  if (xi.names.some((n) => namesMatch(n, name))) return false;
  const sur = surname(name);
  return !xi.names.some((n) => surname(n) === sur);
}
