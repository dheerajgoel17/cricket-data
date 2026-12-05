/**
 * The source's polled record (short field names): read first for a live match, with the match page we scrape as the fallback (feed.js).
 * `overlayRecord` brings the page's record up to date with it, and refuses whenever the two cannot be told to be the same moment of the same
 * innings, so anything not understood (a format, an innings change, a new name) stays with the page. `site/scripts/score-feed-compare.mjs`
 * measures the two side by side.
 *
 * The match page embeds the same short record and adds readable fields worked out from it, so `parseScoreFeed(sv)` against `parsePageScore(sv)`
 * checks the decoding on one snapshot, with no timing noise. Teams and players are the source's keys; names come from the page.
 */
import { idMaps, isResultLine, oversToBalls, pageState, parseCardRows, stateAt, strikeRate } from "./live.js";

const num = (x) => { const n = parseInt(String(x ?? "").replace(/[^\d-]/g, ""), 10); return Number.isFinite(n) ? n : 0; };
const text = (x) => String(x || "").replace(/<[^>]*>/g, "").replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "").replace(/\s+/g, " ").trim();
const NO_SCORE = { runs: null, wkts: null, overs: null };

/** Runs, wickets and overs; the toss-time 0/0 (0.0) is not a score. */
function score(runs, wkts, overs) {
  const s = { runs: num(runs), wkts: num(wkts), overs: Number(overs) || 0 };
  return s.runs || s.wkts || s.overs ? s : { ...NO_SCORE };
}

/** "105/10(38.1" */
function feedScore(raw) {
  const m = String(raw || "").match(/^(\d+)\/(\d+)\(([\d.]+)/);
  return m ? score(m[1], m[2], m[3]) : { ...NO_SCORE };
}

export function matchKey(url) {
  return String(url || "").replace(/\/+$/, "").split("-").pop() || "";
}

export function isMultiDay(fmt) {
  return /test|^fc$|first.?class/i.test(String(fmt || ""));
}

/** The scores of the innings so far, in order: `j`, `k`, and in a multi-day match `J`, `K`. */
function inningsList(doc) {
  const all = [doc.j, doc.k, doc.J, doc.K], last = all.reduce((n, x, i) => (x ? i : n), -1);
  return all.slice(0, last + 1);
}

/** `p` = the two batters' keys; `q` / `s` = each one's "runs.balls"; `r` / `t` = "fours.sixes.…". A "*" on the key or the "runs.balls" marks the strike. */
function feedBatters(doc) {
  const keys = String(doc.p || "").split(".");
  return [[keys[0], doc.q, doc.r], [keys[1], doc.s, doc.t]].filter(([key, line]) => key && line).map(([key, line, hit]) => {
    const [runs, balls] = String(line).split("."), [fours, sixes] = String(hit || "").split(".");
    return { key: key.replace("*", ""), runs: num(runs), balls: num(balls), fours: num(fours), sixes: num(sixes), strike: `${key}${line}`.includes("*") };
  });
}

/** `b` = the bowler's key, `c` = "conceded.balls.wickets.dots". */
function feedBowler(doc) {
  if (!doc.b || !doc.c) return null;
  const [conceded, balls, wickets] = String(doc.c).split(".");
  return { key: doc.b, conceded: num(conceded), balls: num(balls), wickets: num(wickets) };
}

/** `x` = the last wicket, "key.runs.balls.total at the fall.balls at the fall.…". With none down the stand is the whole innings. */
function feedPartnership(doc, now) {
  if (now.runs == null) return null;
  const x = String(doc.x || "").split(".");
  if (now.wkts && x.length < 5) return null;
  const [runs, balls] = now.wkts ? [num(x[3]), num(x[4])] : [0, 0];
  return { runs: now.runs - runs, balls: (oversToBalls(now.overs) || 0) - balls };
}

/** One ball's code as the page writes it: a lone wicket is "W", byes and leg byes put the runs first ("lb1" -> "1lb", "by2" -> "2b"). */
const ball = (u) => String(u).replace(/^w$/, "W").replace(/^lb(\d+)$/, "$1lb").replace(/^by(\d+)$/, "$1b").replace(/^(\d+)\+(\d+)$/, (_, a, b) => String(+a + +b));

/** True when `a` is the start of `b`. */
const starts = (b, a) => a.length <= b.length && a.every((x, i) => x === b[i]);

/**
 * `rb` lists recent overs ball by ball; `l` / `m` / `n` ("over:ball.ball…") hold the last three. Either can be a ball behind the other, so the longer
 * wins when one is the start of the other. Otherwise `l` / `m` / `n` win: `rb` can keep a corrected ball (a four listed twice, the over's total then
 * not adding up to the score).
 * `A` is the over being bowled, often a ball ahead of `rb`; it counts while the innings' `overs` shows that over unfinished.
 */
function feedOvers(doc, overs) {
  const byOver = new Map((Array.isArray(doc.rb) ? doc.rb : []).map((o) => [num(o.o), (o.b || []).map((b) => ball(b.u))]));
  for (const raw of [doc.l, doc.m, doc.n]) {
    const [over, balls] = String(raw || "").split(":");
    if (!balls) continue;
    const short = balls.split(".").map(ball), long = byOver.get(num(over));
    byOver.set(num(over), long && starts(long, short) ? long : short);
  }
  const [done, part] = String(overs ?? "").split(".");
  if (part && Number(part) && doc.A) {
    const live = String(doc.A).split(".").map(ball), listed = byOver.get(Number(done) + 1);
    byOver.set(Number(done) + 1, listed && starts(listed, live) ? listed : live);
  }
  return [...byOver].sort((x, y) => x[0] - y[0]).map(([over, balls]) => ({ over, balls }));
}

/**
 * Which of the two keys in `a` is batting. Their order does not say: each over in `rb` names its batting side (`bt`) and innings (`i`, 0 or 1),
 * so at the break, with no ball of the chase yet, it is the other side. Null when a score exists and no over names anyone.
 */
function battingKey(doc, keys, innings, now) {
  const last = (Array.isArray(doc.rb) ? doc.rb : []).filter((o) => keys.includes(String(o.bt))).at(-1);
  if (!last) return now.runs == null && innings === 1 ? keys[0] : null;
  return num(last.i) === innings - 1 ? String(last.bt) : keys.find((k) => k !== String(last.bt));
}

/**
 * `a` = the two sides' keys (see `battingKey`), `B` = the line under the score (a result, a stoppage, or the last ball's code). The other side's
 * score is the innings before; in a multi-day match that can be the same side's (a follow-on), so it is not given there.
 */
export function parseScoreFeed(doc) {
  if (!doc || typeof doc !== "object") return null;
  const keys = String(doc.a || "").split(".");
  if (!keys[0] || !keys[1] || typeof doc.j !== "string") return null;
  const list = inningsList(doc), innings = list.length;
  if (!innings) return null;
  const now = feedScore(list[innings - 1]);
  const bat = battingKey(doc, keys, innings, now);
  if (!bat) return null;
  const bowl = keys.find((k) => k !== bat);
  const before = innings > 1 && !isMultiDay(doc.fo) ? feedScore(list[innings - 2]) : NO_SCORE;
  const status = text(doc.B);
  return {
    innings,
    teams: [{ key: bat, ...now }, { key: bowl, ...before }],
    batters: feedBatters(doc),
    bowler: feedBowler(doc),
    partnership: feedPartnership(doc, now),
    overs: feedOvers(doc, now.overs),
    status,
    result: isResultLine(status) ? status : "",
  };
}

/** The same shape from the readable fields the match page adds to the record. */
export function parsePageScore(sv) {
  if (!sv?.team1Fkey || !sv.team2Fkey) return null;
  const side = (n) => {
    const [runs, wkts] = String(sv[`score${n}`] || "").split("-");
    return runs === "" ? { ...NO_SCORE } : score(runs, wkts, String(sv[`over${n}`] || "").replace(/[^\d.]/g, ""));
  };
  const now = side(1);
  const batters = [1, 2].filter((n) => sv[`p${n}f`]).map((n) => ({
    key: sv[`p${n}f`], runs: num(sv[`run${n}`]), balls: num(sv[`ball${n}`]), fours: num(sv[`four${n}`]), sixes: num(sv[`six${n}`]),
    // some pages leave the strike out of their words: the mark in the record is then all there is
    strike: sv.os1 == null && sv.os2 == null ? feedBatters(sv)[n - 1]?.strike === true : Number(sv[`os${n}`]) === 1,
  }));
  const [wickets, conceded] = String(sv.bwr || "").split("-");
  const status = text(sv.B);
  return {
    innings: Number(sv.inning) || 1,
    teams: [{ key: sv.team1Fkey, ...now }, { key: sv.team2Fkey, ...(isMultiDay(sv.fo) ? NO_SCORE : side(2)) }],
    batters,
    bowler: sv.b && sv.bwr ? { key: sv.b, conceded: num(conceded), balls: oversToBalls(sv.bover) || 0, wickets: num(wickets) } : null,
    partnership: sv.partnerruns == null || now.runs == null ? null : { runs: num(sv.partnerruns), balls: num(sv.partnerballs) },
    overs: (Array.isArray(sv.lastovers) ? sv.lastovers : []).map((o) => ({ over: num(o.over), balls: (o.overinfo || []).map(ball) })),
    status,
    result: isResultLine(status) ? status : "",
  };
}

/** The short record a match page carries, or null. */
export function pageRecord(html) {
  return stateAt(pageState(html), "/v3/getSV3") || null;
}

/** Fields on which two readings of one snapshot disagree. Overs are compared where both list them (each keeps its own window). */
export function diffScores(feed, page) {
  const out = [];
  const same = (field, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field, feed: a, page: b }); };
  if (!feed || !page) { same("parsed", !!feed, !!page); return out; }
  same("innings", feed.innings, page.innings);
  // before any score the order of the sides means nothing
  const sides = (t) => (t.every((x) => x.runs == null) ? [...t].sort((a, b) => a.key.localeCompare(b.key)) : t);
  same("teams", sides(feed.teams), sides(page.teams));
  same("batters", feed.batters, page.batters);
  same("bowler", feed.bowler, page.bowler);
  same("partnership", feed.partnership, page.partnership);
  same("result", feed.result, page.result);
  for (const o of feed.overs) {
    const other = page.overs.find((x) => x.over === o.over);
    if (other) same(`over ${o.over}`, o.balls, other.balls);
  }
  return out;
}

const scoreId = (runs, wkts, overs) => `${runs}/${wkts ?? 0}(${Number(overs || 0).toFixed(1)})`;

/** The same value for one match as our own `/api/live` shows it: the score of the side marked batting. */
export function siteStateId(match) {
  const t = (match?.teams || []).find((x) => x.batting);
  return t?.runs == null ? "" : scoreId(t.runs, t.wkts, t.overs);
}

/** Everything a viewer would see move: one value per delivery, wide or wicket. */
export function stateId(s) {
  if (!s) return "";
  const t = s.teams[0];
  return t.runs == null ? "" : scoreId(t.runs, t.wkts, t.overs);
}

/**
 * How far ahead one reader sees a new state. States already there on a reader's first look are left out (their age is unknown).
 * `lagMs` > 0: the feed had it first.
 */
export function lagTracker() {
  const seen = { feed: new Map(), page: new Map() }, started = new Set(), lags = [];
  return {
    see(side, id, at) {
      if (!id) return null;
      const first = !started.has(side);
      started.add(side);
      if (seen[side].has(id)) return null;
      seen[side].set(id, first ? null : at);
      const f = seen.feed.get(id), p = seen.page.get(id);
      if (f == null || p == null) return null;
      const lag = { id, lagMs: p - f };
      lags.push(lag);
      return lag;
    },
    lags: () => lags,
    unmatched: () => ({ feed: [...seen.feed.keys()].filter((k) => !seen.page.has(k)), page: [...seen.page.keys()].filter((k) => !seen.feed.has(k)) }),
  };
}

const balls = (s) => oversToBalls(s.teams[0].overs) || 0;

/** True when the decoding of the page's own record matches what the page says in words: the proof, on every read, that this match's record is understood. */
function understood(sv) {
  const mine = parseScoreFeed(sv), theirs = parsePageScore(sv);
  return !!mine && !!theirs && !diffScores(mine, theirs).some((d) => ["parsed", "innings", "teams", "batters", "bowler"].includes(d.field));
}

/** "X need 65 runs in 257 balls" at a score `runs` runs and `faced` balls further on. */
function chaseLine(line, runs, faced) {
  return String(line || "").replace(/(need\D*?)(\d+)(\s*runs?)/i, (_, a, n, b) => `${a}${Math.max(0, n - runs)}${b}`).replace(/(\bin\D*?)(\d+)(\s*balls?)/i, (_, a, n, b) => `${a}${Math.max(0, n - faced)}${b}`);
}

/**
 * The page's record brought up to date from the polled one, or null when the page should be shown as it is: the page's record is not understood,
 * the two are not on the same innings with the same side batting, the polled one is behind, or it names a player the page gave no name for.
 * Team names, earlier innings and everything else slow stay the page's.
 */
export function overlayRecord(sv, doc, names = {}) {
  if (!sv || !doc || !understood(sv)) return null;
  const was = parseScoreFeed(sv), now = parseScoreFeed(doc);
  if (!now || now.innings !== was.innings || now.teams[0].key !== sv.team1Fkey) return null;
  const t = now.teams[0];
  if (t.runs == null || balls(now) < balls(was) || (balls(now) === balls(was) && t.runs < (was.teams[0].runs || 0))) return null;
  const known = { ...names };
  for (const [key, name] of [[sv.p1f, sv.player_full_name1 || sv.pname1], [sv.p2f, sv.player_full_name2 || sv.pname2], [sv.b, sv.bowler_full_name || sv.bname]]) if (key && name) known[key] ||= name;
  if (now.batters.some((p) => !known[p.key]) || (now.bowler && !known[now.bowler.key])) return null;
  const photoOf = new Map([[sv.p1f, sv.b1image], [sv.p2f, sv.b2image], [sv.b, sv.b3image]]);
  const faced = balls(now), out = {
    ...sv, B: doc.B, score1: `${t.runs}-${t.wkts}`, over1: t.overs.toFixed(1), lastovers: now.overs.map((o) => ({ over: `Over ${o.over}`, overinfo: o.balls })),
    crr: faced ? ((t.runs * 6) / faced).toFixed(2) : sv.crr, comment1: chaseLine(sv.comment1, t.runs - (was.teams[0].runs || 0), faced - balls(was)),
    partnerruns: now.partnership?.runs ?? sv.partnerruns, partnerballs: now.partnership?.balls ?? sv.partnerballs,
  };
  const left = Number(String(out.comment1).replace(/<[^>]*>/g, "").match(/\bin\s*(\d+)\s*balls?/i)?.[1]), need = Number(String(out.comment1).replace(/<[^>]*>/g, "").match(/need\s*(\d+)\s*runs?/i)?.[1]);
  if (left && Number.isFinite(need)) out.rrr = ((need * 6) / left).toFixed(2);
  [0, 1].forEach((i) => {
    const p = now.batters[i], n = i + 1, name = p ? known[p.key] : "";
    Object.assign(out, {
      [`p${n}f`]: p?.key || "", [`player_full_name${n}`]: name, [`pname${n}`]: name, [`run${n}`]: p ? String(p.runs) : "", [`ball${n}`]: p ? `(${p.balls})` : "",
      [`four${n}`]: p ? String(p.fours) : "", [`six${n}`]: p ? String(p.sixes) : "", [`sr${n}`]: p ? strikeRate(p.runs, p.balls) : "", [`os${n}`]: p?.strike ? 1 : 0, [`b${n}image`]: (p && photoOf.get(p.key)) || "",
    });
  });
  const bowler = now.bowler;
  Object.assign(out, { b: bowler?.key || "", bowler_full_name: bowler ? known[bowler.key] : "", bname: bowler ? known[bowler.key] : "", bwr: bowler ? `${bowler.wickets}-${bowler.conceded}` : "",
    bover: bowler ? `${Math.floor(bowler.balls / 6)}.${bowler.balls % 6}` : "", beco: bowler?.balls ? ((bowler.conceded * 6) / bowler.balls).toFixed(2) : "", b3image: (bowler && photoOf.get(bowler.key)) || "" });
  const x = String(doc.x || "").split(".");
  if (x[0] && x[0] !== String(sv.x || "").split(".")[0]) Object.assign(out, { lwname1: known[x[0]] || "", lwrun1: x[1], lwball1: `(${x[2]})` });
  return out;
}

/**
 * The polled scorecard rows with the page's names, or null when the page's card should be used: no rows, a new player without a name (one the
 * page's own card lists without a name either does not count), or the page's card further on than these.
 */
export function cardFromRows(rows, cardHtml) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const state = pageState(cardHtml), maps = idMaps(state);
  const keysOf = (list) => list.flatMap((r) => [...(r.b || []), ...(r.a || [])].map((x) => String(x).split(/[./]/)[0]));
  const own = Array.isArray(stateAt(state, "/v3/getSC4")) ? stateAt(state, "/v3/getSC4") : [], listed = new Set(keysOf(own));
  if (rows.some((r) => !maps.teams[r.c]) || keysOf(rows).some((k) => !maps.names[k] && !listed.has(k))) return null;
  const total = (list) => list.reduce((n, r) => n + (Number(String(r.d || "").match(/\((\d+)/)?.[1]) || 0), 0);
  if (total(rows) < total(own)) return null;
  return parseCardRows(rows, maps);
}

/** Key -> name from everything the two pages list. */
export function pageNames(...htmls) {
  return Object.assign({}, ...htmls.map((h) => idMaps(pageState(h)).names));
}

const at = (list, q) => (list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : null);
const spread = (ms) => {
  const x = ms.map((v) => v / 1000).sort((a, b) => a - b);
  return { states: x.length, medianS: at(x, 0.5), p10S: at(x, 0.1), p90S: at(x, 0.9), recordFirst: x.filter((v) => v > 0.5).length, tie: x.filter((v) => Math.abs(v) <= 0.5).length, otherFirst: x.filter((v) => v < -0.5).length };
};

/**
 * The score log, summed up per match and for everything: `page` and `site` are how long after the polled record each showed the same score
 * (positive: the record was first), with failed reads and the fields the two readings disagreed on.
 */
export function summarise(rows) {
  const by = new Map(), all = { page: [], site: [], errors: {}, mismatches: {} };
  const of = (key) => by.get(key) || by.set(key, { fmt: "", page: [], site: [], errors: {}, mismatches: {} }).get(key);
  const bump = (o, k) => (o[k] = (o[k] || 0) + 1);
  for (const r of rows) {
    if (!r.key) continue;
    const m = of(r.key);
    m.fmt ||= r.fmt || "";
    if (r.lagMs != null) { const who = r.against || "page"; m[who].push(r.lagMs); all[who].push(r.lagMs); }
    if (r.error) { bump(m.errors, r.side); bump(all.errors, r.side); }
    for (const d of r.diffs || []) { const f = d.field.replace(/ \d+$/, ""); bump(m.mismatches, f); bump(all.mismatches, f); }
  }
  return [...by, ["all", all]].map(([key, m]) => ({ key, ...(m.fmt ? { fmt: m.fmt } : {}), page: spread(m.page), site: spread(m.site), errors: m.errors, mismatchKinds: m.mismatches }));
}
