// The events a followed match can be alerted on, read off one /api/live match as facts that are true now (no earlier poll needed): each fact has a key that names it,
// so the sender tells it once. Numbers are the feed's own. The app imports the list for the bell's sheet; push.js turns the facts into messages.
import { isTossComplete, liveOnHome, teamKey } from "./live.js";

/** In the order the sheet lists them. `on`: ticked when a match is first followed. */
export const MATCH_EVENTS = [
  { id: "toss", label: "Toss", on: true },
  { id: "start", label: "First ball", on: true },
  { id: "wickets", label: "Wickets", on: true },
  { id: "milestones", label: "Fifties, hundreds, five-fors", on: false },
  { id: "score", label: "Score every few overs", on: false },
  { id: "innings_break", label: "Innings break", on: true },
  { id: "breaks", label: "Rain, stumps and other breaks", on: false },
  { id: "result", label: "Winner", on: true },
];
export const EVENT_IDS = MATCH_EVENTS.map((e) => e.id);
export const DEFAULT_EVENTS = MATCH_EVENTS.filter((e) => e.on).map((e) => e.id);
/** The Android channel these arrive on. */
export const EVENT_CHANNEL = { id: "match_events", label: "Match events", hint: "What you picked on a match's bell" };

const FULL_OVERS = { T10: 10, T20: 20, ODI: 50, O60: 60 };
const SCORE_STEP = { T10: 5, T20: 5, ODI: 10, O60: 10, Test: 20, FC: 20 };
const BREAKS = ["Lunch", "Tea", "Dinner", "Stumps", "Rain delay", "Bad light", "Weather", "Toss delay", "Ground delay", "Paused", "Delayed"];
const BAT = [200, 150, 100, 50], BOWL = [7, 5];

const inningsOf = (t) => String(t.display || "").split("&").length;

/** Facts `{kind, key, title, line}` of one live match; `id` names the match inside the keys. */
export function matchFacts(m, id) {
  const out = [], teams = m.teams || [], name = teams.map((t) => t.name).join(" v ");
  const add = (kind, key, title, line) => out.push({ kind, key, title, line });
  const batted = teams.filter((t) => t.display), live = m.status === "live", final = m.status === "final";
  const score = (t) => `${t.name} ${t.display}`;
  const scores = batted.map(score).join(" · ") || name;
  if (!final && isTossComplete(m.summary)) add("toss", `toss|${id}`, "Toss", `${m.summary} · ${name}`);
  if (live && liveOnHome(m) && batted.some((t) => t.runs > 0 || t.overs > 0)) add("start", `start|${id}`, "Match under way", [name, m.fmt].filter(Boolean).join(" · "));
  for (const t of teams) {
    if (!live || !t.display) continue;
    const n = inningsOf(t), card = (m.card || []).filter((i) => teamKey(i.team) === teamKey(t.name))[n - 1];
    if (t.wkts > 0) {
      const last = card?.fow?.length === t.wkts ? card.fow[card.fow.length - 1] : null; // a card a poll behind names the wicket before
      add("wickets", `wkt|${id}|${teamKey(t.name)}|${n}|${t.wkts}`, `Wicket · ${score(t)}`, last ? `${last.name} out · ${name}` : name);
    }
    const step = SCORE_STEP[m.fmt] || 5, mark = Math.floor((t.overs || 0) / step) * step;
    if (t.batting && mark > 0) add("score", `score|${id}|${teamKey(t.name)}|${n}|${mark}`, `${score(t)}`, name);
  }
  for (const inn of m.card || []) {
    for (const p of inn.batters || []) {
      const at = BAT.find((x) => p.runs >= x);
      if (at) add("milestones", `bat|${id}|${inn.n}|${p.name}|${at}`, `${at} for ${p.name}`, `${p.runs} off ${p.balls} · ${name}`);
    }
    for (const p of inn.bowlers || []) {
      const at = BOWL.find((x) => p.wickets >= x);
      if (at) add("milestones", `bowl|${id}|${inn.n}|${p.name}|${at}`, `${at} wickets for ${p.name}`, `${p.wickets}/${p.conceded} · ${name}`);
    }
  }
  // the source's own word, or a limited-overs first innings that is over with the other side still to bat
  const first = batted.length === 1 && batted[0], full = FULL_OVERS[m.fmt];
  if (live && (m.session === "Innings break" || (full && first && (first.wkts >= 10 || first.overs >= full)))) {
    add("innings_break", `ib|${id}|${batted.reduce((n, t) => n + inningsOf(t), 0)}`, "Innings break", scores);
  }
  // the overs bowled tell a second delay or the next day's stumps from the first
  if (!final && BREAKS.includes(m.session)) add("breaks", `brk|${id}|${m.session}|${teams.map((t) => t.display).join("|")}`, m.session, scores);
  if (final && m.summary) add("result", `final|${id}`, "Match finished", `${name} · ${m.summary}`);
  return out;
}
