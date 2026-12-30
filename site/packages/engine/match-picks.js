// The "Our lines to watch" section of a match-preview article: the pre-match lines of the match where the history beats the price, scored by the same code as the Props and
// Match Fancy tables (`scoreLine` / `modelSide`, `collectOverview`). Nothing here is written by the model and nothing is invented. Pure but for the store's own loading.
import { ALERT, collectOverview, fancyInputs } from "./fancy-edge.js";
import { groupByChip, isLiveLine, lineKey, scoreLine } from "./hot-rows.js";
import { bookName, sameFixture } from "./lines.js";
import { modelSide, propSideLabel, propStatLabel } from "./props-view.js";
import { Resolver } from "./resolve.js";

export const PICKS_HEADING = "Our lines to watch";
const PER_KIND = 3;
/** An article names a line only from this edge: under it the history and the price say much the same. */
const MIN_EDGE = 0.05;

/** An edge worth printing: positive, and not so large that the line is likely stale (the alert's own ceiling). */
const usable = (edge) => edge != null && edge >= MIN_EDGE && edge <= ALERT.MAX_EDGE;
const best = (rows) => rows.sort((a, b) => b.edge - a.edge).slice(0, PER_KIND);

/** The player lines: one per player, the side the last ten games favour at the best price on the main line. */
async function playerPicks(store, fx, doc, now) {
  const lines = (doc?.lines || []).filter((l) => !isLiveLine(l) && l.fmt === fx.fmt && l.books?.length && sameFixture(l, fx, doc));
  const byChip = groupByChip(lines), rz = new Resolver(store), year = String(new Date(now).getUTCFullYear());
  const byPlayer = new Map();
  for (const l of new Map(lines.map((x) => [lineKey(x), x])).values()) {
    const i = store.P.id.indexOf(l.pid);
    if (i < 0) continue;
    await store.shard(store.shardOf(i));
    const r = await scoreLine({ store, rz, l, byChip, fixtures: [fx], now, year });
    if (!r) continue;
    const m = modelSide(r.l10, r.prior, r.over, r.under);
    if (!usable(m.edge) || (byPlayer.get(r.pid)?.edge ?? 0) >= m.edge) continue;
    const under = m.side === "under", price = under ? r.under : r.over;
    const book = r.quotes.find((q) => q.line === r.line && (under ? q.under : q.over) === price)?.name || "";
    byPlayer.set(r.pid, { edge: m.edge, label: `${r.name}, ${propStatLabel(r.stat).toLowerCase()}${r.inn ? ` (innings ${r.inn})` : ""}`, side: propSideLabel(r.stat, under) === "U" ? "under" : "over", line: r.line, price, book, hits: under ? r.l10.played - r.l10.hits : r.l10.hits, played: r.l10.played });
  }
  return best([...byPlayer.values()]);
}

/** The match and team lines, from the Match Fancy rows. */
async function teamPicks(store, fx, doc) {
  const startMs = Date.parse(fx.start);
  if (!(fx.a_ix >= 0) || !(fx.b_ix >= 0)) return [];
  await store.loadColumns?.(["ov", "fow", "fowb"]);
  const rows = collectOverview({ store, doc, fxInfo: { a: fx.a, b: fx.b, fmt: fx.fmt, startMs }, ...fancyInputs(store, fx, now) });
  return best(rows.filter((r) => !r.alt && !r.live && usable(r.edge) && r.played >= ALERT.MIN_GAMES).map((r) => {
    const over = r.side === "over";
    return { edge: r.edge, label: `${r.scope < 0 ? "Match" : r.team}: ${r.label.replace(/^[A-Z]{1,3} · /, "").replaceAll(" · ", ", ").toLowerCase()}${r.innScope ? ` (${r.innScope})` : ""}`, side: r.side, line: over ? r.overLine : r.underLine, price: over ? r.over : r.under, book: bookName(over ? r.overBook : r.underBook) || "", hits: r.hits, played: r.played };
  }));
}

/** `{players, teams}` for a fixture from the published lines file (`lines.json`). */
export async function matchPicks(store, fx, doc, now = Date.now()) {
  return { players: await playerPicks(store, fx, doc, now), teams: await teamPicks(store, fx, doc) };
}

export const hasPicks = (p) => !!(p && (p.players.length || p.teams.length));
/** Changes when a pick does (the line or side), not when only its price moves. */
export const picksKey = (p) => [...(p?.players || []), ...(p?.teams || [])].map((x) => `${x.label}|${x.side}|${x.line}`).sort().join(";");

const esc = (s) => String(s).replace(/([\\`*_\[\]])/g, "\\$1");
const row = (x) => `- **${esc(x.label)}: ${x.side} ${x.line}** at ${x.price.toFixed(2)}${x.book ? ` (${esc(x.book)})` : ""}. Landed in ${x.hits} of the last ${x.played}; model edge +${Math.round(x.edge * 100)}%.`;

/** The Markdown section, "" when there is no pick. */
export function picksSection(picks, { fixtureId, now }) {
  if (!hasPicks(picks)) return "";
  const out = [`## ${PICKS_HEADING}`, ""];
  if (picks.players.length) out.push("**Player lines**", "", ...picks.players.map(row), "");
  if (picks.teams.length) out.push("**Match and team lines**", "", ...picks.teams.map(row), "");
  out.push(`[See every line for this match](/fixture/${fixtureId})`, "",
    `*Prices as of ${new Date(now).toISOString().slice(11, 16)} UTC and will move. The edge compares past results with the price; it is not a promise. 18+ only.*`);
  return out.join("\n");
}
