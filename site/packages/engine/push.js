// Push notifications for the app, as plain functions of the data (no I/O, no clock reads of their own): what a device may register (`cleanRegistration`), what there is to
// tell it (`alertsFor`) and how that is worded (`messagesFor`). The server side is api/push.js (registration) and scripts/push-send.mjs (sender); the app imports the
// category list from here too. Every number in a message is one the book file or the live feed's settled lines carry. Stats wording only, no "bet" or "tip" language.
import { bookName, sameFmt, teamKey } from "./lines.js";
import { lineBelongs, lineVerdict, liveForFixture, liveOnHome } from "./live.js";
import { EVENT_CHANNEL, EVENT_IDS, matchFacts } from "./match-events.js";
import { STATS } from "./rules.js";
import { FORMATS } from "./util.js";

/** The categories a person can switch, in the order the settings screen lists them. The id is also the Android notification channel. */
export const PUSH_CATEGORIES = [
  { id: "match_start", label: "Match start", hint: "A match you follow, or one with a saved line, player or team, is under way" },
  { id: "saved_lines", label: "Saved lines listed", hint: "A book lists a line you saved for a coming match" },
  { id: "line_moves", label: "Line moves", hint: "The listed line is no longer the one you saved" },
  { id: "results", label: "Results", hint: "A saved line is settled, or a match you follow ends" },
];
export const PUSH_IDS = PUSH_CATEGORIES.map((c) => c.id);
export const PUSH_DEFAULTS = Object.freeze(Object.fromEntries(PUSH_IDS.map((id) => [id, true])));
export const MAX_LINES = 200, MAX_PLAYERS = 100, MAX_TEAMS = 40, MAX_FIXTURES = 50;
/** How far ahead a listed or moved line is announced, and how long after its start a match is still announced as under way. */
export const AHEAD_MS = 48 * 3600e3, START_MS = 2 * 3600e3;
/** Lines named in one message; the rest are counted. */
const NAMED = 3;

const FIXTURE = /^[A-Za-z0-9._~-]{1,120}$/; // the built fixtures.json ids (date and the two sides)
const ID = /^[A-Za-z0-9_-]{1,40}$/, STAT = /^[a-z_]{1,30}$/;
const int = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
const list = (x, max) => (x === undefined ? [] : Array.isArray(x) && x.length <= max ? x : null);

/** A registration body as the server stores it, or null when anything in it is off. Unknown fields are dropped. */
export function cleanRegistration(body) {
  if (!body || typeof body !== "object") return null;
  const { token, secret, platform, prefs, quiet = null, watch = {} } = body;
  if (typeof token !== "string" || !/^[A-Za-z0-9_:-]{32,4096}$/.test(token)) return null;
  if (typeof secret !== "string" || !/^[a-f0-9]{32,128}$/.test(secret)) return null;
  if (platform !== "android") return null;
  if (!prefs || PUSH_IDS.some((id) => typeof prefs[id] !== "boolean")) return null;
  if (quiet !== null && !(int(quiet?.from, 1439) && int(quiet?.to, 1439) && quiet.from !== quiet.to)) return null;
  const lines = list(watch?.lines, MAX_LINES), players = list(watch?.players, MAX_PLAYERS), teams = list(watch?.teams, MAX_TEAMS);
  const fixtures = list(watch?.fixtures, MAX_FIXTURES);
  if (!lines || !players || !teams || !fixtures) return null;
  if (fixtures.some((f) => typeof f !== "string" || !FIXTURE.test(f))) return null;
  if (lines.some((l) => !(ID.test(l?.pid) && STAT.test(l.stat) && typeof l.line === "number" && l.line >= 0 && l.line <= 1000 && FORMATS.includes(l.fmt) && int(l.idx, 1e6)))) return null;
  if (players.some((p) => !ID.test(p)) || teams.some((t) => typeof t !== "string" || !t.trim() || t.length > 60)) return null;
  // what each followed match is to be told about (`at`: when that was last chosen); a match without an entry gets its start and result, as before the choice existed
  const events = {};
  for (const [f, v] of Object.entries(watch?.events || {}).slice(0, MAX_FIXTURES)) {
    if (!fixtures.includes(f) || !int(v?.at, 1e14) || !Array.isArray(v.kinds)) return null;
    events[f] = { at: v.at, kinds: EVENT_IDS.filter((k) => v.kinds.includes(k)) };
  }
  return {
    token, secret, platform,
    prefs: Object.fromEntries(PUSH_IDS.map((id) => [id, prefs[id]])),
    quiet_from: quiet ? quiet.from : null, quiet_to: quiet ? quiet.to : null,
    watch: { lines: lines.map(({ pid, stat, line, fmt, idx }) => ({ pid, stat, line, fmt, idx })), players, teams, ...(fixtures.length ? { fixtures } : {}), ...(Object.keys(events).length ? { events } : {}) },
  };
}

/** Is `now` inside the device's quiet hours? `from` and `to` are minutes of the UTC day (the app converts its local times), and may run over midnight. */
export function isQuiet(from, to, now) {
  if (from == null || to == null) return false;
  const d = new Date(now), m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return from < to ? m >= from && m < to : m >= from || m < to;
}

const statWord = (stat) => (STATS[stat]?.label || stat.replace(/_/g, " ")).toLowerCase();
const day = (iso) => String(iso || "").slice(0, 10);
const vs = (match) => String(match || "").replace(/\s+vs\s+/i, " v ");
const matchId = (match, start) => `${String(match || "").split(/\s+vs\s+/i).map(teamKey).sort().join("-")}|${day(start)}`;
const bestOver = (rows) => rows.flatMap((r) => r.books || []).reduce((b, x) => (x?.over > 1 && (!b || x.over > b.over) ? x : b), null);
const playerPath = (s) => `/player/${s.idx}?stat=${s.stat}&line=${s.line}&fmt=${FORMATS.indexOf(s.fmt)}&pid=${encodeURIComponent(s.pid)}`;

/** The book file's player lines of coming matches within `AHEAD_MS`, grouped by player, stat and match. */
export function comingLines(doc, now) {
  const out = new Map();
  for (const l of doc?.lines || []) {
    const t = Date.parse(l.start_utc);
    if (!l.pid || !(t > now && t - now <= AHEAD_MS)) continue;
    const k = `${l.pid}|${l.stat}`;
    const by = out.get(k) || out.set(k, new Map()).get(k);
    const m = matchId(l.match, l.start_utc);
    (by.get(m) || by.set(m, []).get(m)).push(l);
  }
  return out;
}

/** The fixture page for a live-feed match, else the saved list. */
function fixturePathOf(m, fixtures) {
  const f = (fixtures || []).find((x) => liveForFixture({ matches: [m] }, x));
  return f?.id ? `/fixture/${encodeURIComponent(f.id)}` : "/saved";
}

/** The followed matches that carry their own choice of events and are on the feed: `[{fixture, choice, match, id}]`. */
function chosenEvents({ watch }, live, fixtures) {
  const events = watch?.events || {};
  return (fixtures || []).filter((f) => events[f.id]).flatMap((f) => live.filter((m) => liveForFixture({ matches: [m] }, f)).slice(0, 1)
    .map((match) => ({ fixture: f, choice: events[f.id], match, id: matchId((match.teams || []).map((t) => t.name).join(" vs "), match.start) })));
}

/**
 * For choices made after a match had started: one mark per match and event. The first run that claims a mark keeps quiet about what is already true
 * (three wickets down, an old fifty), so only what happens from then on is told.
 */
export function lateMarks(device, { live = [], fixtures = [] }) {
  return chosenEvents(device, live, fixtures).filter((c) => c.choice.at >= Date.parse(c.match.start))
    .flatMap((c) => c.choice.kinds.map((kind) => ({ key: `mark|${c.id}|${kind}`, group: c.id, kind })));
}

/**
 * What there is to tell one device, as items `{category, key, group, line, path}`. `key` names the fact, so it is told once; items sharing a `group` go in one message.
 * `coming` is `comingLines(doc, now)`, `live` the matches of /api/live, `fixtures` the built fixtures.json. Only categories the device has on are looked at.
 */
export function alertsFor({ watch, prefs }, { coming, doc, live = [], fixtures = [], now }) {
  const out = [], lines = watch?.lines || [];
  const picked = chosenEvents({ watch }, live, fixtures);
  for (const c of picked) {
    for (const x of matchFacts(c.match, c.id)) {
      if (c.choice.kinds.includes(x.kind)) out.push({ category: EVENT_CHANNEL.id, kind: x.kind, key: x.key, group: c.id, path: fixturePathOf(c.match, [c.fixture]), title: x.title, line: x.line, match: (c.match.teams || []).map((t) => t.name).join(" v ") });
    }
  }
  // a match with its own choice is told about only through it, not again as a saved player's or team's
  const own = new Set(picked.map((c) => c.id));
  if (prefs?.saved_lines || prefs?.line_moves) {
    for (const s of lines) {
      for (const [m, all] of coming.get(`${s.pid}|${s.stat}`) || []) {
        const rows = all.filter((l) => sameFmt(l.fmt, s.fmt));
        if (!rows.length) continue;
        const same = rows.filter((l) => l.line === s.line), head = rows[0], where = `${head.player} ${statWord(s.stat)}`;
        if (same.length) {
          if (!prefs.saved_lines) continue;
          const best = bestOver(same);
          out.push({ category: "saved_lines", key: `listed|${s.pid}|${s.stat}|${s.line}|${m}`, group: m, path: playerPath(s),
            line: `${head.player} over ${s.line} ${statWord(s.stat)} · ${vs(head.match)}${best ? ` · ${Number(best.over).toFixed(2)} (${bookName(best.source)})` : ""}` });
        } else if (prefs.line_moves && !["Test", "FC"].includes(s.fmt)) { // a Test lists a line per innings, so another number there is not a move
          // the number most books list, then the one nearest the saved line: an alternative line is not the line
          const to = [...rows].sort((a, b) => (b.books?.length || 0) - (a.books?.length || 0) || Math.abs(a.line - s.line) - Math.abs(b.line - s.line))[0].line;
          out.push({ category: "line_moves", key: `move|${s.pid}|${s.stat}|${s.line}|${to}|${m}`, group: m, path: playerPath({ ...s, line: to }), line: `${where}: ${s.line} → ${to} · ${vs(head.match)}` });
        }
      }
    }
  }
  if (prefs?.results) {
    for (const m of live) {
      if (m.status !== "final") continue;
      const names = (m.teams || []).map((t) => t.name), match = names.join(" v "), id = matchId(names.join(" vs "), m.start);
      for (const s of lines) {
        if (!sameFmt(m.fmt, s.fmt)) continue;
        const mine = (m.lines || []).filter((x) => x.pid === s.pid && x.stat === s.stat);
        if (!mine.length) continue;
        const hit = mine.find((x) => !x.inn) || (mine.filter((x) => x.line === s.line).length === 1 ? mine.find((x) => x.line === s.line) : null);
        if (!hit) continue;
        const name = (doc?.lines || []).find((l) => l.pid === s.pid)?.player || "Saved line";
        const verdict = hit.notInXI ? "not in the XI" : hit.state === "final" && hit.value != null ? lineVerdict(hit.value, s.line, "final") : null;
        if (!verdict) continue;
        out.push({ category: "results", key: `result|${s.pid}|${s.stat}|${s.line}|${id}`, group: id, path: fixturePathOf(m, fixtures),
          line: hit.notInXI ? `${name} over ${s.line} ${statWord(s.stat)}: not in the XI · ${match}` : `${name} over ${s.line} ${statWord(s.stat)}: ${verdict} with ${hit.value} · ${match}` });
      }
    }
  }
  // the matches followed one by one (the bell on the match page), found on the feed by the schedule's row
  const chosen = new Set((watch?.fixtures || []).filter((f) => !watch?.events?.[f]));
  const mine = chosen.size ? fixtures.filter((f) => chosen.has(f.id)) : [];
  const isFollowed = (m) => mine.some((f) => liveForFixture({ matches: [m] }, f));
  if (prefs?.results) {
    for (const m of live) {
      if (m.status !== "final" || !m.summary || !isFollowed(m)) continue;
      const names = (m.teams || []).map((t) => t.name), id = matchId(names.join(" vs "), m.start);
      if (own.has(id)) continue;
      out.push({ category: "results", key: `final|${id}`, group: id, path: fixturePathOf(m, fixtures), title: "Match finished", line: `${names.join(" v ")} · ${m.summary}` });
    }
  }
  if (prefs?.match_start) {
    const teams = new Set((watch?.teams || []).map(teamKey)), pids = new Set([...(watch?.players || []), ...lines.map((l) => l.pid)]);
    for (const m of live) {
      const since = now - Date.parse(m.start);
      // under way on the feed's evidence (`liveOnHome`), never on the clock alone
      if (m.status !== "live" || !liveOnHome(m) || !(since >= 0 && since <= START_MS)) continue;
      const names = (m.teams || []).map((t) => t.name);
      const followed = isFollowed(m) || names.some((n) => teams.has(teamKey(n))) || (doc?.lines || []).some((l) => pids.has(l.pid) && lineBelongs(m, l));
      if (!followed) continue;
      const id = matchId(names.join(" vs "), m.start);
      if (own.has(id)) continue;
      out.push({ category: "match_start", key: `start|${id}`, group: id, path: fixturePathOf(m, fixtures), line: [names.join(" v "), m.fmt].filter(Boolean).join(" · ") });
    }
  }
  return out;
}

const TITLES = {
  match_start: ["Match under way", "matches under way"],
  saved_lines: ["Saved line listed", "saved lines listed"],
  line_moves: ["Line moved", "lines moved"],
  results: ["Saved line result", "saved line results"],
  [EVENT_CHANNEL.id]: ["Match update", "match updates"],
};

function wording(g) {
  const more = g.length > NAMED ? [`and ${g.length - NAMED} more`] : [];
  // several events of one match go under its name, each line what happened (the latest ones named)
  if (g[0].category === EVENT_CHANNEL.id && g.length > 1) return { title: g[0].match, body: [...g.slice(-NAMED).map((i) => i.title), ...more].join("\n") };
  return {
    title: g.every((i) => i.title) ? g[0].title : g.length === 1 ? TITLES[g[0].category][0] : `${g.length} ${TITLES[g[0].category][1]}`,
    body: [...g.slice(0, NAMED).map((i) => i.line), ...more].join("\n"),
  };
}

/** Items as messages `{category, tag, title, body, path, keys}`, one per category and match, results first. */
export function messagesFor(items) {
  const groups = new Map();
  for (const i of items) (groups.get(`${i.category}|${i.group}`) || groups.set(`${i.category}|${i.group}`, []).get(`${i.category}|${i.group}`)).push(i);
  const rank = [EVENT_CHANNEL.id, "results", "match_start", "line_moves", "saved_lines"];
  return [...groups].map(([tag, g]) => ({
    category: g[0].category, tag, keys: g.map((i) => i.key),
    ...wording(g),
    path: g.every((i) => i.path === g[0].path) ? g[0].path : "/saved",
  })).sort((a, b) => rank.indexOf(a.category) - rank.indexOf(b.category));
}
