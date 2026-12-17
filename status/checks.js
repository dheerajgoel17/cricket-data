// What the status page calls working, in one place: pure functions from what was read to each check's level, and from levels to incidents (tests: site/tests/status.test.mjs).
// Levels: "ok", "delayed", "down", "nodata" (could not tell) and "off" (not set up). None of this says a score or a price is *correct*, only that it is there and moving.
export const MIN = 60e3;
export const LIMITS = {
  runLateMin: 150, // the value-bets run is hourly: two missed runs
  runDownMin: 360,
  siteLateMin: 180, // the site is rebuilt hourly
  liveStillMin: 10, // a card in play, not in a break, whose score has not changed
  tipsLateMin: 30, // the full poll reads every source each 5 minutes
  confirm: 2, // checks in a row before an incident opens or closes
  blind: 3, // unreadable checks in a row before the last known level is dropped
};
export const COMPONENTS = [["site", "Website and data"], ["live", "Live scores"], ["prices", "Prices"], ["tips", "Tips"]];
const RANK = { ok: 0, delayed: 1, down: 2 };
const FORGOTTEN = 24 * 60 * MIN; // a tip source no poll has tried for this long, while others were, has left the config

// The production scheduled jobs whose run manifests the status page shows. `crons` are the workflows' own schedule strings
// (site/tests/status.test.mjs checks they agree); `via` is an existing check whose freshness signal is reused rather than duplicated.
export const MANIFEST_JOBS = [
  { id: "site", name: "Site", file: "site.yml", crons: ["50 * * * *"], lateMin: 180, downMin: 360, via: ["site:data", "Website and data"] },
  { id: "value-bets", name: "Value bets", file: "value-bets.yml", crons: ["30 * * * *", "0 7 * * 0"], lateMin: 150, downMin: 360, via: ["run:value-bets", "Prices"] },
  { id: "scraper-update", name: "Scraper update", file: "scraper-update.yml", crons: ["7,37 * * * *", "17 3 * * *"], lateMin: 60, downMin: 240 },
  { id: "inplay", name: "In-play snapshot", file: "inplay.yml", crons: ["* * * * *"], lateMin: 5, downMin: 15 },
  { id: "tips-poll", name: "Tips poll", file: "tips-poll.yml", crons: ["*/5 * * * *"], lateMin: 30, downMin: 90, via: ["c:tips", "Tips"] },
  { id: "daily-update", name: "Daily update", file: "daily-update.yml", crons: ["30 5 * * *"], lateMin: 180, downMin: 720 },
  { id: "balls-update", name: "Ball-by-ball update", file: "balls-update.yml", crons: ["47 */2 * * *"], lateMin: 120, downMin: 480 },
  { id: "weekly-heal", name: "Weekly full re-sync", file: "weekly-heal.yml", crons: ["15 6 * * 0"], lateMin: 180, downMin: 1440 },
];

// A tiny cron reader for those schedules only: minute, hour, day, month and weekday sets; lists, "*" and "*/n". No ranges.
const cronField = (text, min, max) => {
  const out = new Set();
  for (const part of text.split(",")) {
    const m = /^(?:\*\/([1-9]\d*)|(\*)|(\d+))$/.exec(part);
    if (!m) throw new Error(`unsupported cron field "${text}"`);
    if (m[3] != null) {
      const v = Number(m[3]);
      if (v < min || v > max) throw new Error(`cron value ${v} out of range`);
      out.add(v);
    } else for (let v = min; v <= max; v += m[1] ? Number(m[1]) : 1) out.add(v);
  }
  return out;
};
const parseManifestCron = (cron) => {
  const f = String(cron).trim().split(/\s+/);
  if (f.length !== 5) throw new Error(`unsupported cron "${cron}"`);
  const dows = cronField(f[4], 0, 7);
  if (dows.delete(7)) dows.add(0);
  return { minutes: cronField(f[0], 0, 59), hours: cronField(f[1], 0, 23), days: cronField(f[2], 1, 31), months: cronField(f[3], 1, 12), dows };
};
const MANIFEST_CRONS = new Map(MANIFEST_JOBS.map((j) => [j.id, j.crons.map(parseManifestCron)]));
const cronMatches = (c, d) => c.minutes.has(d.getUTCMinutes()) && c.hours.has(d.getUTCHours()) && c.days.has(d.getUTCDate()) && c.months.has(d.getUTCMonth() + 1) && c.dows.has(d.getUTCDay());
const slotBefore = (crons, now) => {
  let t = Math.floor(now / MIN) * MIN;
  for (let i = 0; i < 8 * 24 * 60; i++, t -= MIN) if (crons.some((c) => cronMatches(c, new Date(t)))) return t;
  return null;
};
const slotAfter = (crons, now) => {
  let t = Math.floor(now / MIN) * MIN + MIN;
  for (let i = 0; i < 8 * 24 * 60; i++, t += MIN) if (crons.some((c) => cronMatches(c, new Date(t)))) return t;
  return null;
};
/** The latest scheduled slot for `job` at or before `at`, in ms since epoch. */
export const manifestSlot = (job, at) => {
  const crons = MANIFEST_CRONS.get(typeof job === "string" ? job : job?.id);
  return crons ? slotBefore(crons, at) : null;
};
/** Scheduled slots of the job in (after, until], capped at 99 and looking back at most 30 days. */
const missedSlots = (id, after, until) => {
  if (after == null || until <= after) return 0;
  const crons = MANIFEST_CRONS.get(id), from = Math.max(Math.floor(after / MIN) * MIN + MIN, until - 30 * 24 * 60 * MIN);
  let n = 0;
  for (let t = from; t <= until; t += MIN) if (crons.some((c) => cronMatches(c, new Date(t))) && ++n >= 99) return 99;
  return n;
};

/**
 * Each job's manifest -> its freshness row (admin only: these never become tracked checks, incidents or alerts).
 * `rows` are the D1 run_manifests rows; `existing` maps an existing check key to its result, which is the level used where the page already has the signal.
 * The latest due slot is the expected watermark; last_success_at is the last successful one. A slot is called missed once it is `lateMin` old.
 */
export function manifestChecks(rows, now, existing = {}) {
  const byJob = new Map((Array.isArray(rows) ? rows : []).map((r) => [r?.job, r]));
  return MANIFEST_JOBS.map((spec) => {
    const r = byJob.get(spec.id), expected = manifestSlot(spec.id, now);
    const out = { key: `job:${spec.id}`, job: spec.id, name: spec.name, expectedAt: expected == null ? null : new Date(expected).toISOString(), via: spec.via ? spec.via[1] : null };
    if (!r) return { ...out, level: "nodata", why: "No run manifest yet", lastSuccessAt: null, missed: null, at: null };
    const last = r.last_success_at == null ? null : Number.isFinite(Number(r.last_success_at)) ? Number(r.last_success_at) : null;
    const at = r.at == null ? null : Number.isFinite(Number(r.at)) ? Number(r.at) : null;
    const missed = last == null ? null : missedSlots(spec.id, last, now - spec.lateMin * MIN);
    const age = last == null ? null : (now - last) / MIN;
    const firstDue = last == null ? null : slotAfter(MANIFEST_CRONS.get(spec.id), last);
    const overdue = firstDue == null ? 0 : now - firstDue;
    let level = last == null ? "down" : missed > 0 ? (overdue > spec.downMin * MIN ? "down" : "delayed") : "ok";
    const why = `${last == null ? "No successful run recorded" : missed > 0 ? `${missed} scheduled ${missed === 1 ? "run" : "runs"} missed` : `Last success ${ago(age)} ago`}${r.status !== "success" ? `; last attempt ${r.status}${r.failure_class ? ` (${r.failure_class})` : ""}` : ""}`;
    const from = spec.via && existing[spec.via[0]];
    if (from?.level) level = from.level; // no second check for a job the page already follows (Website and data, Prices, Tips)
    return {
      ...out, level, why, lastSuccessAt: last == null ? null : new Date(last).toISOString(), missed,
      at: at == null ? null : new Date(at).toISOString(), status: r.status || null, failureClass: r.failure_class || null,
      runId: r.run_id || null, attempt: r.attempt ?? null, inputHash: r.input_hash || null, outputHash: r.output_hash || null,
    };
  });
}

const ageMin = (iso, now) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? (now - t) / MIN : null; };
const ago = (min) => (min < 120 ? `${Math.round(min)} min` : min < 2880 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`);

/** The odds run and each feed it read, from value_bets_latest.json. A feed that answered with no prices is failing; `listed` says whether its answer was empty. */
export function priceChecks(doc, now) {
  if (!doc?.sources) return { level: "nodata", run: { key: "run:value-bets", name: "Value-bets run", level: "nodata", why: "Its output could not be read" }, feeds: [], read: false };
  const age = ageMin(doc.generated_at_utc, now);
  const feeds = Object.entries(doc.sources).map(([id, s]) => {
    const prices = Number.isFinite(s?.rows) ? s.rows : null, listed = Number.isFinite(s?.listed) ? s.listed : null;
    const level = s?.status === "skipped" ? "off" : s?.status === "ok" && prices > 0 ? "ok" : "down";
    let why = "";
    if (s?.status !== "ok") why = s?.reason || (level === "off" ? "Not set up" : "Failed");
    else if (!prices) why = listed === 0 ? "Empty answer: it listed no matches" : listed > 0 ? `No prices, though it listed ${listed} matches` : "Answered with no prices";
    else if (s.stopped) why = `Stopped early: ${s.stopped}`;
    return { key: `feed:${id}`, name: (s?.books || []).join(" · ") || id, id, level, why: String(why).slice(0, 240), listed, readMatches: Number.isFinite(s?.events) ? s.events : null, prices, lastOk: s?.last_ok_utc || null };
  });
  const late = age == null || age > LIMITS.runLateMin;
  const run = { key: "run:value-bets", name: "Value-bets run", level: late ? "delayed" : "ok", why: age == null ? "No run time in its output" : `Last run ${ago(age)} ago`, at: doc.generated_at_utc || null };
  const on = feeds.filter((f) => f.level !== "off"), failing = on.filter((f) => f.level !== "ok").length;
  const level = age == null || age > LIMITS.runDownMin || (on.length && failing === on.length) ? "down" : late || (failing && failing * 2 >= on.length) ? "delayed" : "ok";
  return { level, run, feeds, read: true };
}

/** `got` is `{meta}` (data/meta.json), `{error}`, or null when the site's address is not set. */
export function siteCheck(got, now) {
  const check = { key: "site:data", name: "Website data" };
  if (!got) return { ...check, level: "nodata", why: "SITE_URL is not set" };
  if (got.error) return { ...check, level: "down", why: got.error };
  const age = ageMin(got.meta?.built_at, now);
  if (age == null) return { ...check, level: "down", why: "No build time in the site's data" };
  return { ...check, level: age > LIMITS.siteLateMin ? "delayed" : "ok", why: `Built ${ago(age)} ago`, at: got.meta.built_at };
}

/**
 * `got` is `{body}` (/api/live), `{error}`, or null. `marks` remembers each card in play: what it showed and since when. A card in a break (stumps, lunch, rain) is left alone.
 * One stuck card nobody priced does not mark live scores late on its own: a priced one does, and so does half of the cards in play (two or more).
 */
export function liveCheck(got, marks, now) {
  const check = { key: "live:scores", name: "Live scores" };
  if (!got) return { ...check, level: "nodata", why: "SITE_URL is not set", cards: [], marks: {} };
  if (got.error) return { ...check, level: "down", why: got.error, cards: [], marks: marks || {} };
  const { body } = got;
  if (body?.stale || body?.error || !Array.isArray(body?.matches)) return { ...check, level: "down", why: "The live feed is serving an old or empty answer", cards: [], marks: marks || {} };
  // the feed read a source list page that plainly holds matches and got none off it (its format changed): live scores are down, whatever else it still shows
  if (Array.isArray(body.unread) && body.unread.length) return { ...check, level: "down", why: `The source's ${body.unread.join(" and ")} page lists matches but none could be read`, cards: [], marks: marks || {} };
  const next = {}, playing = [];
  for (const m of body.matches) {
    if (m?.status !== "live" || m.session) continue;
    const print = [m.summary, ...(m.teams || []).map((t) => t?.display), ...(m.thisOver || [])].join("|").slice(0, 200);
    const since = marks?.[m.id]?.print === print ? marks[m.id].since : now;
    next[m.id] = { print, since };
    const still = Math.floor((now - since) / MIN);
    playing.push({ id: String(m.id), priced: !!(m.lines?.length || m.inplayPriced), stale: !!m.stale, scored: (m.teams || []).some((t) => t?.display), still, problem: !!m.stale || still >= LIMITS.liveStillMin });
  }
  const cards = playing.filter((c) => c.problem);
  const level = cards.some((c) => c.priced) || (cards.length >= 2 && cards.length * 2 >= playing.length) ? "delayed" : "ok";
  return { ...check, level, why: cards.length ? `${cards.length} of ${playing.length} cards in play not updating` : `${playing.length} in play`, cards, marks: next };
}

/** `reads` are the rows the tips poll sent: {key, status, tried_at, ok_at, failing_since, posts}. A read with no new posts is a good read; a failed one is not. */
export function tipsCheck(reads, now) {
  const newest = Math.max(0, ...reads.map((r) => r.tried_at));
  const sources = reads.filter((r) => newest - r.tried_at < FORGOTTEN).map((r) => {
    const base = { key: `tips:${r.key}`, name: r.key, posts: r.posts ?? null, okAt: r.ok_at ?? null, triedAt: r.tried_at };
    if (r.status === "off") return { ...base, level: "off", why: "Not set up" };
    const good = r.ok_at ?? null, since = good ?? r.failing_since ?? r.tried_at, late = (now - since) / MIN > LIMITS.tipsLateMin;
    const why = r.status === "ok" ? (late ? `No poll for ${ago((now - r.tried_at) / MIN)}` : r.posts ? `${r.posts} new posts` : "Read, no new posts") : `Read failed: ${r.status}`;
    return { ...base, level: late ? "down" : good ? "ok" : "nodata", why };
  });
  const on = sources.filter((s) => s.level !== "off" && s.level !== "nodata"), failing = on.filter((s) => s.level !== "ok").length;
  return { level: !on.length ? "nodata" : failing === on.length ? "down" : failing ? "delayed" : "ok", sources };
}

/**
 * One key's history, one check later: the level to show and what happened to its incident. An incident opens after `confirm` failing checks (dated from the first) and closes after
 * as many good ones, so one bad read is not an incident. "nodata" changes nothing for a while; "off" closes.
 */
export function track(was, level, now) {
  const s = was || { shown: "nodata", bad: 0, good: 0, blind: 0, open: null };
  if (level === "off") return { next: { shown: "off", bad: 0, good: 0, blind: 0, open: null }, event: s.open ? { type: "close", at: now } : null };
  if (level === "nodata") {
    const blind = s.blind + 1;
    return { next: { ...s, blind, bad: 0, good: 0, shown: blind >= LIMITS.blind ? "nodata" : s.shown }, event: null };
  }
  if (level === "ok") {
    const good = s.good + 1, goodAt = s.good ? s.goodAt : now, closes = s.open && good >= LIMITS.confirm;
    const open = closes ? null : s.open;
    return { next: { shown: open ? open : "ok", bad: 0, good, goodAt, blind: 0, open }, event: closes ? { type: "close", at: goodAt } : null };
  }
  const bad = s.bad + 1, badAt = s.bad ? s.badAt : now, base = { bad, badAt, good: 0, blind: 0 };
  if (!s.open) {
    if (bad < LIMITS.confirm) return { next: { ...base, shown: s.shown, open: null }, event: null };
    return { next: { ...base, shown: level, open: level }, event: { type: "open", at: badAt, level } };
  }
  const open = RANK[level] > RANK[s.open] ? level : s.open; // the incident keeps its worst level
  return { next: { ...base, shown: level, open }, event: open === s.open ? null : { type: "worse", level } };
}

/** Everything read in one round, the state before it -> the state after it, and the incident events. Component keys are "c:<name>"; only those are public. */
export function evaluate({ prices, site, live, tips, manifests = [] }, was, now) {
  const p = priceChecks(prices, now), s = siteCheck(site, now), l = liveCheck(live, was?.marks, now), t = tipsCheck(tips, now);
  const checks = [s, { key: l.key, name: l.name, level: l.level, why: l.why }, p.run, ...p.feeds, ...t.sources];
  const names = Object.fromEntries(COMPONENTS);
  const levels = { site: s.level, live: l.level, prices: p.level, tips: t.level };
  const observed = [...checks, ...Object.entries(levels).map(([k, level]) => ({ key: `c:${k}`, name: names[k], level, why: "" }))];
  const tracks = {}, events = [];
  for (const o of observed) {
    const { next, event } = track(was?.tracks?.[o.key], o.level, now);
    tracks[o.key] = next;
    if (event) events.push({ ...event, key: o.key, detail: o.why ? `${o.name}: ${o.why}` : o.name });
  }
  // A feed or tip source that has left a list we did read is switched off: its incident is closed, not left open for ever. A list we could not read keeps its history.
  for (const [key, tr] of Object.entries(was?.tracks || {})) {
    if (key in tracks) continue;
    const left = (p.read && key.startsWith("feed:")) || (t.sources.length > 0 && key.startsWith("tips:"));
    if (!left) tracks[key] = tr;
    else if (tr.open) events.push({ type: "close", at: now, key });
  }
  const components = Object.fromEntries(COMPONENTS.map(([k]) => [k, tracks[`c:${k}`].shown]));
  // Manifests are evidence only: they reuse the level of an existing check where there is one, and never add a tracked check or incident.
  const existing = { ...Object.fromEntries(checks.map((c) => [c.key, c])), ...Object.fromEntries(Object.entries(levels).map(([k, level]) => [`c:${k}`, { level }])) };
  const manifestRows = manifestChecks(manifests, now, existing);
  return { state: { checkedAt: now, components, checks, cards: l.cards, marks: l.marks, tracks, manifests: manifestRows }, events };
}
