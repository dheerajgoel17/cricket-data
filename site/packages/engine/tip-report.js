// Tipster reports for the blog: one week or one month of settled tips as a record, a form guide and a picks table.
// Pure; no DOM. Every number is counted from the settled tips handed in (never from a model); the sentences are built from those counts.
// Windows are calendar weeks (Monday to Sunday) and months in India Standard Time, so a report reads the same wherever it is opened.
// Units are the feed's flat paper units: a back's stake, a lay's liability (see tips.js). Pushes and voids never count as a win or a loss.
import { tipMatch, tipPosted, tipTitle } from "./tip-label.js";

const IST_MS = 330 * 60_000;
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n) => String(n).padStart(2, "0");
const r2 = (n) => Math.round(n * 100) / 100;
const r4 = (n) => Math.round(n * 10000) / 10000;

/** The India date ("2026-12-14") of an instant. */
const istDate = (ms) => {
  const d = new Date(ms + IST_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
/** The instant an India calendar day starts. */
const istStart = (y, m, d) => Date.UTC(y, m, d) - IST_MS;
const parseDate = (key) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || "");
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
};
const dayLabel = (ms) => { const d = new Date(ms + IST_MS); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

/** The Monday (an India date key) of the week an instant falls in. */
export function weekKeyOf(ms) {
  const dow = (new Date(ms + IST_MS).getUTCDay() + 6) % 7;
  return istDate(ms - dow * DAY);
}
export const monthKeyOf = (ms) => istDate(ms).slice(0, 7);

/** ISO week number of a Monday key. */
function isoWeek(key) {
  const p = parseDate(key);
  const thursday = new Date(Date.UTC(p.y, p.m, p.d + 3));
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / DAY / 7) + 1;
}

/**
 * The window a report covers. kind "week": key is the Monday ("2026-12-14"); kind "month": key is "2026-11".
 * @returns {null | { kind, key, from, to, fromMs, toMs, label, title, prevKey, nextKey }}
 */
export function reportWindow(kind, key) {
  if (kind === "week") {
    const p = parseDate(key);
    if (!p) return null;
    const fromMs = istStart(p.y, p.m, p.d);
    if (weekKeyOf(fromMs) !== key) return null; // not a Monday
    const toMs = fromMs + 7 * DAY;
    const last = new Date(toMs - DAY + IST_MS);
    const first = new Date(fromMs + IST_MS);
    const sameMonth = first.getUTCMonth() === last.getUTCMonth();
    const label = `${first.getUTCDate()}${sameMonth ? "" : ` ${MONTHS[first.getUTCMonth()]}`}–${last.getUTCDate()} ${MONTHS[last.getUTCMonth()]} ${last.getUTCFullYear()}`;
    return {
      kind, key, fromMs, toMs, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), label,
      title: `Tipster report: week ${isoWeek(key)}, ${label}`,
      prevKey: istDate(fromMs - 7 * DAY), nextKey: istDate(toMs),
    };
  }
  if (kind === "month") {
    const m = /^(\d{4})-(\d{2})$/.exec(key || "");
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
    const y = Number(m[1]), mo = Number(m[2]) - 1;
    const fromMs = istStart(y, mo, 1), toMs = istStart(y, mo + 1, 1);
    const label = `${MONTHS_LONG[mo]} ${y}`;
    return {
      kind, key, fromMs, toMs, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), label,
      title: `Tipster report: ${label}`,
      prevKey: istDate(fromMs - DAY).slice(0, 7), nextKey: istDate(toMs).slice(0, 7),
    };
  }
  return null;
}

/** The key of the report that is running at `now`. */
export const currentKey = (kind, now = Date.now()) => (kind === "week" ? weekKeyOf(now) : monthKeyOf(now));

/** Every report from the one that is running back to the first settled tip, newest first. */
export function reportKeys(kind, first, now = Date.now()) {
  const start = Date.parse(first || "");
  const out = [];
  let key = currentKey(kind, now);
  for (let i = 0; i < 120; i++) {
    out.push(key);
    const w = reportWindow(kind, key);
    if (!w || !Number.isFinite(start) || w.fromMs <= start) break;
    key = w.prevKey;
  }
  return out;
}

const decided = (t) => ["won", "lost", "push"].includes(t?.status) && Number.isFinite(Number(t.pnl_u));
/** A pick belongs to the window it was posted in, and runs are read in the order the tipster posted them. */
const when = (t) => Date.parse(t.posted_at || t.settled_at || "") || 0;
const stakeOf = (t) => (Number(t.units) > 0 ? Number(t.units) : 1);
const pct = (n) => `${(n * 100).toFixed(1)}%`;
const u = (n) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;
const record = (s) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ""}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The longest run of one result in a list of "W" / "L" / "P" (pushes pass through without breaking or extending a run). */
function longest(results, side) {
  let best = 0, run = 0;
  for (const r of results) {
    if (r === "P") continue;
    run = r === side ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}
/** The run the list ends on. */
function ending(results) {
  let type = "", n = 0;
  for (let i = results.length - 1; i >= 0; i--) {
    if (results[i] === "P") continue;
    if (!type) type = results[i];
    if (results[i] !== type) break;
    n++;
  }
  return { type, n };
}
/** How many of the same result the list opens with. */
function opening(results) {
  let type = "", n = 0;
  for (const r of results) {
    if (r === "P") continue;
    if (!type) type = r;
    if (r !== type) break;
    n++;
  }
  return { type, n };
}

function tallyOf(rows) {
  const s = { won: 0, lost: 0, push: 0, settled: 0, units: 0, staked: 0 };
  for (const t of rows) {
    s[t.status] += 1;
    s.settled += 1;
    s.units += Number(t.pnl_u);
    s.staked += stakeOf(t);
  }
  s.units = r4(s.units);
  s.strike = s.won + s.lost ? s.won / (s.won + s.lost) : null;
  s.roi = s.staked ? s.units / s.staked : null;
  return s;
}

const pickOf = (t) => ({ id: t.id, tipster: t.tipster_name || t.tipster_key, tipsterKey: t.tipster_key, title: tipTitle(t) || "Pick", match: tipMatch(t), odds: t.odds != null && Number.isFinite(Number(t.odds)) ? Number(t.odds) : null, status: t.status, units: t.pnl_u != null && Number.isFinite(Number(t.pnl_u)) ? r2(Number(t.pnl_u)) : null, at: when(t), note: t.note || tipPosted(t), grading: t.result_value === null ? "position" : Number.isFinite(Number(t.result_value)) && t.result_value != null ? "result" : "unknown" });

/** What the tipster's window looks like in one line of form: a streak, a cold run, a slow start that turned, and so on. */
function formOf(s, carry) {
  const n = s.won + s.lost;
  if (n < 3) return { key: "thin", tone: "thin", label: "Too few picks to judge" };
  const end = s.end, open = s.open;
  if (end.type === "W" && end.n >= 3) return { key: "streak", tone: "hot", label: `On a streak: ${end.n} wins in a row` };
  if (end.type === "L" && end.n >= 3) return { key: "cold", tone: "cold", label: `Cold: ${end.n} losses in a row` };
  if (open.type === "L" && open.n >= 3 && s.units > 0) return { key: "slow-start", tone: "turn", label: `Off a cold start: opened 0-${open.n}, finished ${u(s.units)}` };
  if (open.type === "L" && open.n >= 3) return { key: "never-recovered", tone: "cold", label: `Cold start never fixed: opened 0-${open.n}` };
  if (open.type === "W" && open.n >= 3 && s.units < 0) return { key: "faded", tone: "cold", label: `Fast start, then faded: opened ${open.n}-0, finished ${u(s.units)}` };
  if (s.worstLoss >= 3 && end.type === "W" && end.n >= 2) return { key: "back", tone: "turn", label: `Back in form after a ${s.worstLoss}-loss run` };
  if (carry && carry.type === "L" && carry.n >= 3 && open.type === "W" && open.n >= 2) return { key: "off-cold", tone: "turn", label: "Shook off a cold run carried in" };
  if (s.units > 0) return { key: "steady", tone: "steady", label: "Steady and in profit" };
  if (s.units < 0) return { key: "red", tone: "cold", label: "In the red" };
  return { key: "level", tone: "steady", label: "Level" };
}

function storyOf(s, w, prev) {
  const bits = [];
  const unit = w.kind === "week" ? "week" : "month";
  bits.push(`${s.name} went ${record(s)} (${s.strike == null ? "no decided picks" : `${pct(s.strike)} strike rate`}) for ${u(s.units)}.`);
  const f = s.form.key;
  if (f === "streak") bits.push(`Comes into the next ${unit} on ${s.end.n} straight wins${s.bestWin > s.end.n ? `, after a best run of ${s.bestWin}` : ""}.`);
  else if (f === "cold") bits.push(`Has lost the last ${s.end.n}${s.bestWin >= 3 ? `, having won ${s.bestWin} in a row earlier` : ""}.`);
  else if (f === "slow-start") {
    const later = s.results.slice(s.open.n).filter((r) => r !== "P");
    bits.push(`Lost the first ${s.open.n}, then went ${later.filter((r) => r === "W").length}-${later.filter((r) => r === "L").length} to turn it around.`);
  } else if (f === "never-recovered") bits.push(`Lost the first ${s.open.n} and could not get back to level.`);
  else if (f === "faded") bits.push(`Won the first ${s.open.n}, then gave it back.`);
  else if (f === "back") bits.push(`Lost ${s.worstLoss} in a row at one point, and has won ${s.end.n} straight since.`);
  else if (f === "off-cold") bits.push("Carried a cold run into the window and won the first picks back.");
  if (prev && Number.isFinite(prev.units) && prev.settled) {
    const d = r2(s.units - prev.units);
    if (d !== 0) bits.push(`${d > 0 ? "Up" : "Down"} ${Math.abs(d).toFixed(2)}u on the ${unit} before (${u(prev.units)}).`);
  }
  return bits.join(" ");
}

function tipsterStats(rows, prevRows, w) {
  const by = new Map();
  for (const t of rows) {
    if (!by.has(t.tipster_key)) by.set(t.tipster_key, []);
    by.get(t.tipster_key).push(t);
  }
  const prevBy = new Map();
  for (const t of prevRows) {
    if (!prevBy.has(t.tipster_key)) prevBy.set(t.tipster_key, []);
    prevBy.get(t.tipster_key).push(t);
  }
  const out = [];
  for (const [key, list] of by) {
    const mine = [...list].sort((a, b) => when(a) - when(b) || String(a.id).localeCompare(String(b.id)));
    const base = tallyOf(mine);
    const results = mine.map((t) => (t.status === "won" ? "W" : t.status === "lost" ? "L" : "P"));
    let run = 0;
    const series = mine.map((t) => (run = r4(run + Number(t.pnl_u))));
    const prevMine = prevBy.get(key) || [];
    const prevSorted = [...prevMine].sort((a, b) => when(a) - when(b));
    const carry = ending(prevSorted.map((t) => (t.status === "won" ? "W" : t.status === "lost" ? "L" : "P")));
    const prev = prevMine.length ? tallyOf(prevMine) : null;
    const best = mine.reduce((a, t) => (Number(t.pnl_u) > Number(a?.pnl_u ?? -Infinity) ? t : a), null);
    const worst = mine.reduce((a, t) => (Number(t.pnl_u) < Number(a?.pnl_u ?? Infinity) ? t : a), null);
    const s = {
      key, name: mine.map((t) => t.tipster_name).filter(Boolean).pop() || key,
      ...base, results, series, end: ending(results), open: opening(results), bestWin: longest(results, "W"), worstLoss: longest(results, "L"),
      prevUnits: prev ? prev.units : null, vsPrev: prev ? r2(base.units - prev.units) : null,
      best: best && Number(best.pnl_u) > 0 ? pickOf(best) : null, worst: worst && Number(worst.pnl_u) < 0 ? pickOf(worst) : null,
    };
    s.form = formOf(s, carry.n ? carry : null);
    s.story = storyOf(s, w, prev);
    out.push(s);
  }
  out.sort((a, b) => b.units - a.units || b.settled - a.settled || a.key.localeCompare(b.key));
  out.forEach((s, i) => { s.rank = i + 1; });
  return out;
}

const marketLabel = (t) => String(t.market || t.stat || t.kind || "other").replace(/^match_total_/, "match ").replace(/_/g, " ");
function groupBy(rows, labelOf, order) {
  const m = new Map();
  for (const t of rows) {
    const k = labelOf(t);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(t);
  }
  return [...m].map(([label, list]) => ({ label, ...tallyOf(list) })).sort(order || ((a, b) => b.settled - a.settled || a.label.localeCompare(b.label)));
}
const BANDS = [["Under 1.70", (o) => o < 1.7], ["1.70 to 1.89", (o) => o >= 1.7 && o < 1.9], ["1.90 to 2.09", (o) => o >= 1.9 && o < 2.1], ["2.10 and over", (o) => o >= 2.1]];
const bandOf = (t) => {
  const o = Number(t.odds);
  if (!Number.isFinite(o) || o < 1.01) return "No price";
  return BANDS.find(([, f]) => f(o))[0];
};

/** Net units by India day across the window (a week) or by week (a month). */
function timeline(rows, w, now) {
  const step = w.kind === "week" ? DAY : 7 * DAY;
  const out = [];
  for (let at = w.fromMs; at < w.toMs; at += step) {
    const inside = rows.filter((t) => when(t) >= at && when(t) < Math.min(at + step, w.toMs));
    const lastDay = Math.min(at + step, w.toMs) - DAY;
    out.push({ label: w.kind === "week" ? dayLabel(at) : `${dayLabel(at)}–${dayLabel(lastDay)}`, from: new Date(at).toISOString(), units: r2(inside.reduce((n, t) => n + Number(t.pnl_u), 0)), picks: inside.length, future: at > now });
  }
  return out;
}

/**
 * One report. `tips` are the window's tips (settled or open, as the feed gives them), `prev` the window before it (settled), `now` the clock.
 * Everything in the result is counted here; `story` and `paragraphs` are sentences made from those counts.
 */
export function buildReport({ kind, key, tips = [], prev = [], now = Date.now() }) {
  const w = reportWindow(kind, key);
  if (!w) return null;
  const inWindow = (t) => { const at = Date.parse(t.posted_at || ""); return !Number.isFinite(at) || (at >= w.fromMs && at < w.toMs); };
  const all = (tips || []).filter(inWindow);
  const rows = all.filter(decided);
  const open = all.filter((t) => t.status === "open");
  const prevRows = (prev || []).filter(decided);
  const live = now < w.toMs;
  const totals = tallyOf(rows);
  const prevTotals = prevRows.length ? tallyOf(prevRows) : null;
  const tipsters = tipsterStats(rows, prevRows, w);
  const judged = tipsters.filter((s) => s.won + s.lost >= 3);
  const leader = judged.length ? judged[0] : null;
  const laggard = judged.length > 1 ? judged[judged.length - 1] : null;
  const hottest = [...tipsters].filter((s) => s.end.type === "W" && s.end.n >= 3).sort((a, b) => b.end.n - a.end.n)[0] || null;
  const coldest = [...tipsters].filter((s) => s.end.type === "L" && s.end.n >= 3).sort((a, b) => b.end.n - a.end.n)[0] || null;
  const busiest = [...tipsters].sort((a, b) => b.settled - a.settled || a.key.localeCompare(b.key))[0] || null;
  const picks = [...rows].sort((a, b) => when(b) - when(a)).map(pickOf);
  const openPicks = [...open].sort((a, b) => when(b) - when(a)).map(pickOf);
  const byUnits = [...rows].sort((a, b) => Number(b.pnl_u) - Number(a.pnl_u));
  const biggestHits = byUnits.filter((t) => Number(t.pnl_u) > 0).slice(0, 3).map(pickOf);
  const biggestMisses = [...byUnits].reverse().filter((t) => Number(t.pnl_u) < 0).slice(0, 3).map(pickOf);
  const featured = [];
  const addFeatured = (pick) => { if (pick && !featured.some((p) => p.id === pick.id)) featured.push(pick); };
  addFeatured(picks[0]);
  addFeatured(biggestHits[0]);
  addFeatured(biggestMisses[0]);
  for (const tipster of tipsters) {
    if (featured.length >= 6) break;
    addFeatured(tipster.best || tipster.worst);
  }
  for (const pick of picks) {
    if (featured.length >= 6) break;
    if (!featured.some((p) => p.match === pick.match)) addFeatured(pick);
  }
  featured.sort((a, b) => b.at - a.at);
  const profitable = tipsters.filter((s) => s.units > 0).length;
  const line = timeline(rows, w, now);

  const unitWord = kind === "week" ? "week" : "month";
  const keyPoints = [];
  const paragraphs = [];
  if (!rows.length) {
    paragraphs.push(live ? `No tips have been settled yet this ${unitWord}. This report fills in as results come in.` : `No tips were settled in this ${unitWord}.`);
  } else {
    keyPoints.push(`${plural(totals.settled, "settled pick")} from ${plural(tipsters.length, "tipster")}: ${record(totals)}, ${totals.strike == null ? "no decided picks" : `${pct(totals.strike)} strike rate`}, ${u(totals.units)} in flat units`);
    if (leader) keyPoints.push(`${leader.name} led at ${u(leader.units)} from ${plural(leader.settled, "pick")}`);
    if (hottest) keyPoints.push(`${hottest.name} is on a streak of ${hottest.end.n} wins`);
    if (coldest) keyPoints.push(`${coldest.name} has lost ${hottest && hottest.key === coldest.key ? "" : "the last "}${coldest.end.n} in a row`);
    if (keyPoints.length < 4 && laggard && laggard.units < 0) keyPoints.push(`${laggard.name} had the toughest ${unitWord} at ${u(laggard.units)}`);

    paragraphs.push(
      `${live ? `So far this ${unitWord}, ` : `Over the ${unitWord}, `}${plural(tipsters.length, "tipster")} had ${plural(totals.settled, "pick")} settled: ${record(totals)}${totals.strike == null ? "" : `, a ${pct(totals.strike)} strike rate`}, for ${u(totals.units)} in flat paper units${totals.roi == null ? "" : ` (${pct(totals.roi)} return on the units staked)`}. ${profitable} of ${tipsters.length} ${live ? `${profitable === 1 ? "is" : "are"} in profit so far` : "finished in profit"}.`,
    );
    if (prevTotals && prevTotals.settled) {
      const d = r2(totals.units - prevTotals.units);
      paragraphs.push(`The ${unitWord} before, tracked tipsters went ${record(prevTotals)} for ${u(prevTotals.units)}${live ? "" : d === 0 ? `, so this ${unitWord} was level with it` : `, so this ${unitWord} was ${d > 0 ? "better" : "worse"} by ${Math.abs(d).toFixed(2)}u`}.`);
    }
    if (leader) paragraphs.push(`${leader.name} took top spot with ${u(leader.units)} from ${record(leader)}.${laggard && laggard.key !== leader.key ? ` ${laggard.name} was at the other end on ${u(laggard.units)}.` : ""}`);
    if (open.length) paragraphs.push(`${plural(open.length, "pick")} from this ${unitWord} ${open.length === 1 ? "is" : "are"} still open and will be counted when ${open.length === 1 ? "it settles" : "they settle"}.`);
  }

  const report = {
    ...w, live, asOf: new Date(now).toISOString(),
    totals, prevTotals, openCount: open.length, tipsters, leader: leader?.key || null, laggard: laggard?.key || null, hottest: hottest?.key || null, coldest: coldest?.key || null, busiest: busiest?.key || null,
    picks, openPicks, featured, biggestHits, biggestMisses, markets: groupBy(rows, marketLabel), oddsBands: groupBy(rows, bandOf, (a, b) => String(a.label).localeCompare(String(b.label))),
    timeline: line, keyPoints, paragraphs,
    standfirst: rows.length
      ? `${live ? "Following" : "Looking back on"} the calls, matchups and turning points behind ${plural(totals.settled, "settled tip")} this ${unitWord}.`
      : open.length ? `${plural(open.length, "tip")} posted this ${unitWord} and still awaiting a result. The calls and any public post notes are below.`
        : live ? `The ${unitWord} is under way; this article will grow as tracked tips arrive and results settle.` : `No tracked tips settled in this ${unitWord}.`,
  };
  if (kind === "month") {
    const weeks = [];
    for (let at = w.fromMs; at < w.toMs; at += 7 * DAY) weeks.push(at);
    report.weekly = tipsters.map((s) => ({
      key: s.key, name: s.name,
      weeks: weeks.map((at) => {
        const part = rows.filter((t) => t.tipster_key === s.key && when(t) >= at && when(t) < at + 7 * DAY);
        return { from: new Date(at).toISOString(), picks: part.length, units: r2(part.reduce((n, t) => n + Number(t.pnl_u), 0)) };
      }),
    }));
    report.weekLabels = weeks.map((at) => `${dayLabel(at)}`);
    for (const s of tipsters) {
      const profitableWeeks = report.weekly.find((x) => x.key === s.key).weeks.filter((x) => x.units > 0).length;
      const activeWeeks = report.weekly.find((x) => x.key === s.key).weeks.filter((x) => x.picks > 0).length;
      s.profitableWeeks = profitableWeeks;
      s.activeWeeks = activeWeeks;
    }
  }
  return report;
}

/** The slugs of the blog's tipster reports: the two live ones (always the running week and month) and a permanent one per past window. */
export const REPORT_LIVE = { week: "tipster-report-week", month: "tipster-report-month" };
export const reportSlug = (kind, key) => `tipster-report-${kind}-${key}`;
/** A report slug read back: { kind, key } (key null for the live one), or null when the slug is not a report. */
export function parseReportSlug(slug) {
  const m = /^tipster-report-(week|month)(?:-(\d{4}-\d{2}(?:-\d{2})?))?$/.exec(slug || "");
  if (!m) return null;
  if (!m[2]) return { kind: m[1], key: null };
  return reportWindow(m[1], m[2]) ? { kind: m[1], key: m[2] } : null;
}
