// The live feed as a function of its inputs, with no runtime in it (no fs, no process.env): `createFeed` is run by the Vercel function api/live.js (every request, cached
// ~15 s) and by the Cloudflare Worker that writes the match-state table (every minute). Both read the same source pages with the same rules, so they agree.
import { bookFixtures, buildMatch, isPastMaxLength, SHEET_AHEAD_MS, cardFetchList, cardPageUrl, closeOverdue, detailsPageUrl, gapShown, LIVE_TTL_MS, mergeSchedule, notBeforeStart, pageState, parseDetailsPage, parseFixtureCsv, parseMatchPage, parseMatchRecord, parseSchedule, parseCardPage, pricedLive, relinkByName, scheduledLive, settleLines, teamKey, unlistedRows } from "./live.js";

import { pageListsMatches } from "./live.js";
import { inplayOffers } from "./inplay-lines.js";
import { genderClash, sameSourceMatchId, sourceMatchKey } from "./util.js";
import { cardFromRows, matchKey, overlayRecord, pageNames, pageRecord } from "./score-feed.js";

export const BOOKS_URL = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/value_bets/out/book_lines.json";
export const SCHEDULE_URL = "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/data/fixtures/upcoming.csv"; // our own schedule: the match pages of games the source's schedule no longer list
const FINAL_TTL_MS = 10 * 60e3; // a finished match does not change: its pages are read once in ten minutes, not every 15 seconds
const UPCOMING_TTL_MS = 2 * 60e3; // an upcoming match's card (XIs, named squad) changes slowly: read once in two minutes
export const OTHER_LIVE_TTL_MS = 20e3; // a live match nobody priced is shown too, but read less often than a priced one
const STALE_LIVE_MS = 5 * 60e3; // a live card that could not be read this round is shown from the last good read for up to this long, marked `stale`
/** A live score that has not moved for this long, with no break named, is shown as paused: the source has stopped updating it (14 Dec 2026: Delhi v Goa read
 * 153/3 after 35 overs for over an hour after the game had ended, with a Live badge). A break the source names (rain, drinks, innings break) keeps its own badge. */
export const SCORE_PAUSED_MS = 20 * 60e3;
export const SCORE_PAUSED = "Score paused";
const LIVE_BOOK_START_MS = 90 * 60e3;
/** Page reads are paced so a day with 25 live and 30+ upcoming neither floods the source nor passes a runtime's subrequest limit. Every match is still read: live ones each round, the rest oldest-read first. */
export const READ_BUDGET = 60; // matches read per snapshot (up to 3 page fetches each); live ones always, the others fill what is left and roll to the next round
export const PAGE_KEEP_MS = 15e3; // with the polled record read first, a live match's two pages are read again this often
export const POLL_BUDGET = 12; // live matches read from the polled record per snapshot, priced ones first; a match costs up to four fetches that round, and a runtime limits them
export const POOL = 8; // page reads in flight at once
export const PAGE_MS = 3000; // one page read; a slower one counts as failed and the last good read is kept
export const LIVE_WAIT_MS = 4000; // the response waits this long, at most, for the live cards; late ones land in the cache for the next snapshot
/** How long a user-facing snapshot waits for cards that are not live. The match-state writer passes Infinity and reads every card. */
export const CARD_BUDGET_MS = 700;

/**
 * `base()` is the source's address (throws when it is not configured); `getJson` / `getText` / `getHtml` fetch a URL (and throw on a bad status); `loadIdentity()` gives the
 * player-identity index (a function, because where the table lives differs by runtime). Returns `snapshot()`: the body of /api/live, cached for ttlMs, one read in flight at a time.
 */
export function createFeed({ base, feedBase = () => "", getJson, getText, getHtml, loadIdentity, loadInplay = async () => null, now = () => Date.now(), booksUrl = BOOKS_URL, scheduleUrl = SCHEDULE_URL, cardBudgetMs = CARD_BUDGET_MS, ttlMs = LIVE_TTL_MS, readBudget = READ_BUDGET, maxCards = Infinity, details = true, pool = POOL, pageMs = PAGE_MS, liveWaitMs = LIVE_WAIT_MS, settle = true, shareInflight = true }) {
  let inflight = null;
  const cache = new Map(); // match page URL -> { t, pages }: the last good read of a match (any status)
  const html = new Map(); // match page URL -> { t, live, card }: the pages behind a match whose polled record is read first
  const sheets = new Map(); // live match page URL -> { t, details }: its match-details page, read once in UPCOMING_TTL_MS (squads and form change slowly; the score pages every round)
  const tried = new Map(); // match page URL -> when its pages were last asked for, whether or not they came: who is next when `maxCards` leaves some out
  const moved = new Map(); // match id -> { sig, t }: the live score as last published and when it last changed (kept as long as the feed: an isolate restart starts the clock again)
  let memo = { t: 0, body: null, books: null };

  let discovery;

  async function snapshot() {
    const t0 = now();
    if (memo.body && t0 - memo.t < ttlMs) return memo.body;
    if (shareInflight && inflight) return inflight; // a Worker that keeps this feed between requests must not await a read another request started: that promise can never settle once its request has ended
    inflight = (async () => {
      if (!discovery || t0 - discovery.t >= LIVE_TTL_MS) {
        const inputs = await Promise.all([
          getJson(booksUrl).catch(() => ({})),
          getHtml(`${base()}/`).catch(() => ""),
          getHtml(`${base()}/schedule`),
          getText(scheduleUrl).catch(() => ""),
          loadIdentity(),
          loadInplay().catch(() => null),
        ]);
        discovery = { t: now(), inputs };
      }
      const [booksDoc, homeHtml, schedule, ours, idn, inplay] = discovery.inputs;
      const homeRows = parseSchedule(homeHtml, base()), listRows = parseSchedule(schedule, base());
      const available = mergeSchedule(homeRows, listRows);
      // The home page now embeds compact top matches under desktopTopMatchesRaw instead of /fixture/getFixture rows.
      // That is a successful read even when parseSchedule finds no rows; only flag home when it visibly lists cards and neither shape gives us data.
      const top = pageState(homeHtml)?.desktopTopMatchesRaw;
      const homeTop = top && !Array.isArray(top) && typeof top === "object" ? Object.keys(top).length : 0;
      // a list page that plainly holds matches but gave us none has changed its format (15 Dec 2026, twice): said out loud and named in the body, not served as "nothing on"
      const unread = [];
      if (!homeRows.length && !homeTop && pageListsMatches(homeHtml)) unread.push("home");
      if (!listRows.length && pageListsMatches(schedule)) unread.push("schedule");
      for (const name of unread) console.error(`::error::live feed: the source's ${name} page lists matches but none could be read (its format may have changed)`);
      const mine = parseFixtureCsv(ours);
      const mineByKey = new Map(mine.flatMap((r) => [[String(r.match_id), r], [sourceMatchKey(r.match_id), r]]));
      // the source's lists state no gender: our schedule's row does, so a women's line or offer never lands on the men's card of the same two sides
      for (const m of available) { const g = (mineByKey.get(String(m.id)) || mineByKey.get(sourceMatchKey(m.id)))?.gender; if (g) m.gender = g; }
      const books = bookFixtures(booksDoc), listed = pricedLive(available, books);
      const sourceLive = available.filter((m) => m.status === "live");
      // The writer's compact `offers` is the same list as inplayOffers(matches); an older snapshot without it still uses the full matches.
      const offers = Array.isArray(inplay?.offers) ? inplay.offers : inplayOffers(inplay?.matches);
      // the one row of `rows` an in-play offer is for: both sides and a start close by; null when none or more than one
      const offered = (offer, rows) => {
        const a = teamKey(offer.home), b = teamKey(offer.away), at = Date.parse(offer.kickoff);
        if (!a || !b || a === b || !Number.isFinite(at)) return null;
        const candidates = rows.filter((m) => {
          const names = m.teams.map((t) => teamKey(t.name));
          return names.includes(a) && names.includes(b) && !genderClash(m, offer) && Math.abs(Date.parse(m.start) - at) <= LIVE_BOOK_START_MS;
        });
        return candidates.length === 1 ? candidates[0] : null;
      };
      const livePriced = new Set(offers.map((o) => offered(o, sourceLive)).filter(Boolean));
      for (const m of livePriced) if (!listed.includes(m)) listed.push(m);
      const gaps = unlistedRows(listed, books, mine, base(), now());
      // Every match in play is published, priced or not. The priced ones come first (their pages are read first and the rail keeps them in front); then the rest of the source's
      // live list, then what only our schedule marks Live. The source calls a first-class match "Test"; our schedule row says which it is, and the fixture is matched on that.
      const others = sourceLive.filter((m) => !listed.includes(m)).map((m) => (m.fmt === "Test" && mineByKey.get(String(m.id))?.format === "FC" ? { ...m, fmt: "FC" } : m))
        .filter((m) => !gaps.some((g) => sameSourceMatchId(g.id, m.id)));
      const scheduled = scheduledLive([...listed, ...gaps, ...others, ...available], mine, base(), now());
      for (const m of [...gaps, ...scheduled]) m.url = relinkByName(m.url, homeHtml, schedule); // the source may link the match by a newer id than our schedule has
      for (const m of scheduled) if (cache.get(m.url)?.pages.live?.status === "final") m.status = "final"; // our Live row is behind: its page is not asked again every round
      // a match the source's lists dropped mid-game is shown from its page (a gap or schedule row): its in-play lines count as much as a listed one's
      for (const offer of offers) {
        if (offered(offer, sourceLive)) continue;
        const m = offered(offer, [...gaps, ...scheduled].filter((x) => x.status === "live"));
        if (m) livePriced.add(m);
      }
      const unpriced = new Set([...others, ...scheduled].filter((m) => !livePriced.has(m)));
      const rows = [...listed, ...gaps, ...unpriced];
      const pages = new Map(), fresh = new Set(), fast = new Set(), polls = new Set();
      const timed = (p) => { let id; return Promise.race([p, new Promise((_, rej) => { id = setTimeout(() => rej(new Error("timeout")), pageMs); })]).finally(() => clearTimeout(id)); };
      let timedOut = 0;
      // One match's pages (match + scorecard + match-details for named squad / playing XI). A read that gives nothing leaves the last good read in the cache.
      const heldSheet = (m) => (m.status === "live" && now() - (sheets.get(m.url)?.t ?? -Infinity) < UPCOMING_TTL_MS ? sheets.get(m.url) : null);
      const readPages = async (m) => {
        const [live, card, sheet] = await Promise.all([
          timed(getHtml(m.url)).catch(() => ""),
          timed(getHtml(cardPageUrl(m.url))).catch(() => ""),
          details && !heldSheet(m) ? timed(getHtml(detailsPageUrl(m.url))).catch(() => "") : "",
        ]);
        return { t: now(), live, card, details: sheet };
      };
      // getIV4 (squads / form / H2H) is on the match page and on match-details — use either.
      const parseGot = (m, read, live, card) => {
        const sheet = parseDetailsPage(read.details) || parseDetailsPage(read.live) || sheets.get(m.url)?.details || null;
        if (read.details && m.status === "live") sheets.set(m.url, { t: now(), details: sheet });
        return { live, card, details: sheet };
      };
      // A live match with a polled record: that is read every round and laid over the pages, which are read again every PAGE_KEEP_MS, or at once when
      // the record or its scorecard rows cannot be used (another innings, a new name, a failed read). Whatever they cannot cover is a fresh page's.
      const readLive = async (m) => {
        const root = String(feedBase() || "").replace(/\/+$/, ""), key = matchKey(m.url);
        if (!root || m.status !== "live" || !key || !polls.has(m)) return null;
        const ask = (what) => timed(getJson(`${root}/${what}?key=${encodeURIComponent(key)}`)).catch(() => null);
        const held = html.get(m.url);
        let kept = held && now() - held.t < PAGE_KEEP_MS ? held : null;
        const [record, rows, read] = await Promise.all([ask("getSV3"), ask("getSC4"), kept || readPages(m)]);
        const lay = (pages) => overlayRecord(pageRecord(pages.live), record, pageNames(pages.live, pages.card));
        let pages = read, sv = lay(pages), card = cardFromRows(rows, pages.card);
        if (kept && (!sv || !card)) { pages = await readPages(m); sv = lay(pages); card = cardFromRows(rows, pages.card); } // whatever falls back is shown from a fresh page
        if (pages.live || pages.card || pages.details) html.set(m.url, pages);
        else if (held && now() - held.t < STALE_LIVE_MS) pages = held; // a page that cannot be read again is used for a few minutes, not for ever: its status would hold a finished match in play
        if (sv) fast.add(m);
        return parseGot(m, pages, sv ? parseMatchRecord(sv) : parseMatchPage(pages.live), card || parseCardPage(pages.card));
      };
      const loadCard = async (m) => {
        tried.set(m.url, t0);
        let got = await readLive(m);
        if (!got) {
          const read = await readPages(m);
          got = parseGot(m, read, parseMatchPage(read.live), parseCardPage(read.card));
        }
        if (!got.live && !got.card) return void timedOut++;
        cache.set(m.url, { t: now(), pages: got });
        pages.set(m, got);
        fresh.add(m);
      };
      const run = (items) => { let i = 0; return Promise.allSettled(Array.from({ length: Math.min(pool, items.length) }, async () => { while (i < items.length) await loadCard(items[i++]).catch(() => {}); })); };
      const urls = new Set(rows.map((m) => m.url));
      for (const u of cache.keys()) if (!urls.has(u)) cache.delete(u);
      for (const u of html.keys()) if (!urls.has(u)) html.delete(u);
      for (const u of tried.keys()) if (!urls.has(u)) tried.delete(u);
      for (const u of sheets.keys()) if (!urls.has(u)) sheets.delete(u);
      const ageOf = (m) => (cache.has(m.url) ? now() - cache.get(m.url).t : Infinity);
      const wanted = cardFetchList(rows, now());
      const liveDue = wanted.filter((m) => m.status === "live" && (!unpriced.has(m) || ageOf(m) >= OTHER_LIVE_TTL_MS));
      // the rest: a finished match once in ten minutes; an upcoming one within SHEET_AHEAD_MS (named squad / form / H2H) once in two; never-read first, then oldest-read
      // an upcoming match whose two playing XIs are both announced is not read again until it is live: nothing left to wait for (squad -> XI is the one change that mattered)
      const xiKnown = (m) => { const xi = cache.get(m.url)?.pages?.details?.xi; return m.status === "upcoming" && Array.isArray(xi) && xi.length >= 2 && xi.every((s) => s?.players?.length >= 11); };
      const due = wanted.filter((m) => m.status !== "live" && !xiKnown(m) && ageOf(m) >= (m.status === "final" ? FINAL_TTL_MS : UPCOMING_TTL_MS) && (m.status === "final" || Date.parse(m.start) - now() < SHEET_AHEAD_MS))
        .sort((a, b) => (a.status === b.status ? 0 : a.status === "final" ? -1 : 1) || ageOf(b) - ageOf(a));
      // A runtime that allows only so many requests a run (`maxCards`) takes the live matches in turn, longest unasked first, and keeps two places for the others.
      const room = maxCards - Math.min(2, due.length);
      const liveCards = liveDue.length <= room ? liveDue : [...liveDue].sort((a, b) => (tried.get(a.url) || 0) - (tried.get(b.url) || 0)).slice(0, Math.max(0, room));
      const rest = due.slice(0, Math.max(0, Math.min(readBudget, maxCards) - liveCards.length));
      // Live cards are the score on the rail: the response waits for them, but not past liveWaitMs. A finished or upcoming card is included when it arrives inside the budget.
      for (const m of liveCards.slice(0, POLL_BUDGET)) polls.add(m);
      const doneLive = run(liveCards);
      let waitId;
      if (liveWaitMs === Infinity) await doneLive; else await Promise.race([doneLive, new Promise((r) => { waitId = setTimeout(r, liveWaitMs); })]).finally(() => clearTimeout(waitId));
      const restDone = run(rest);
      if (cardBudgetMs === Infinity) await restDone;
      else await Promise.race([restDone, new Promise((r) => setTimeout(r, cardBudgetMs))]);
      // a match not read this round shows its last good read: a finished or upcoming card cannot have changed much, a live one for up to five minutes, marked `stale`
      const stale = new Set();
      for (const m of rows) {
        if (pages.has(m) || !m.url) continue;
        const k = cache.get(m.url);
        if (!k || (m.status === "live" && now() - k.t >= STALE_LIVE_MS)) continue;
        pages.set(m, k.pages);
        if (m.status === "live" && !(unpriced.has(m) && now() - k.t < OTHER_LIVE_TTL_MS)) stale.add(m);
      }
      // the public body names no source: match URLs stay on the server. Rows already on a Source A list (home or `/schedule`) stay
      // on our charts and keep reading match/scorecard pages — off the home live strip alone does not drop them. Only gap /
      // our-CSV-only rows use `gapShown`: publish when the match page proves live or final; drop only when the page is silent too.
      // Each match carries where its priced lines stand (settled with the identity table).
      // a live score that has stood still for SCORE_PAUSED_MS with no break named says so: the clock starts again whenever the score moves, a break is named or play is not on
      const pausedCheck = (m, pub) => {
        const k = String(m.id || m.url), teams = pub.teams || [];
        if (pub.status !== "live" || pub.session || !teams.some((x) => x.display)) return void moved.delete(k);
        const sig = JSON.stringify(teams.map((x) => x.display || "")), seen = moved.get(k);
        if (!seen || seen.sig !== sig) return void moved.set(k, { sig, t: now() });
        if (now() - seen.t >= SCORE_PAUSED_MS) { pub.session = SCORE_PAUSED; pub.scorePaused = true; }
      };
      const priorById = new Map((memo.body?.matches || []).map((x) => [String(x.id), x]));
      const shown = rows.filter((m) => (gaps.includes(m) || scheduled.includes(m) ? gapShown(m, pages.get(m)) : true));
      const matches = shown.map((m) => {
        const prior = priorById.get(String(m.id));
        const got = pages.get(m);
        const { url, overdue, ...built } = got ? buildMatch(m, got.live, got.card, prior, got.details) : m;
        // no match is in play past its longest length (`isPastMaxLength`), whichever list or stuck page still calls it live, a chase frozen at "need N runs" included: it is
        // shown as over with its score and no mid-match line (16 Dec 2026: three one-day games the source still listed read "live" for hours after their pages froze)
        const pub = notBeforeStart(m.overdue || isPastMaxLength(m, now()) ? closeOverdue(built) : built, now());
        if (livePriced.has(m) && pub.status === "live") pub.inplayPriced = true;
        if (stale.has(m)) pub.stale = true;
        pausedCheck(m, pub);
        return settle ? { ...pub, lines: settleLines(pub, booksDoc.lines, idn) } : pub; // a caller that never reads `lines` (the match-state writer without alerts) skips the matching
      });
      const ids = new Set(shown.map((m) => String(m.id || m.url)));
      for (const k of moved.keys()) if (!ids.has(k)) moved.delete(k);
      const reads = { live: liveCards.length, polled: fast.size, read: fresh.size, held: wanted.length - liveDue.length - due.length, skipped: liveDue.length - liveCards.length + due.length - rest.length, timedOut };
      const body = { asOf: new Date().toISOString(), source: "live", delaySec: ttlMs / 1000, linked: idn.size, reads, ...(unread.length ? { unread } : {}), matches };
      memo = { t: now(), body, books: booksDoc };
      return body;
    })().finally(() => { inflight = null; });
    return inflight;
  }

  return { snapshot, last: () => memo.body, /** the book lines file the last snapshot was settled against (the price of each line, for the alerts) */ books: () => memo.books };
}
