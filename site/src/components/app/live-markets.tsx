/* eslint-disable @typescript-eslint/no-explicit-any */
import { liveOuFace } from "@cricket/engine/fancy-edge.js";
import { liveMarketSide, liveMarketTitle, liveOutcomesLine, marketId } from "@cricket/engine/inplay-lines.js";
import { teamKey } from "@cricket/engine/live.js";
import { abbr } from "@/lib/format";
import { CompactFancyItem } from "./fancy-lines";

/** "AND · Over 1 runs": the side first, as the scored rows read; no prefix on a match-level market. */
const titled = (title: string, team?: string | null) => (team ? `${abbr(team)} · ${title}` : title);

/** Lean the shorter decimal (nearer evens); Over when tied — unscored fallback only. */
function leanSide(over: number, under: number) {
  if (over > 1 && under > 1) return under < over ? "under" : "over";
  return over > 1 ? "over" : "under";
}

function scopeOf(team: string | null | undefined, teams?: [string, number][]) {
  if (!team || !teams) return -1;
  const hit = teams.find(([n]) => teamKey(n) === teamKey(team));
  return hit ? hit[1] : -1;
}

/** A live session row whose title is the session ("6 overs"), so the book name cannot hide it. `key` is set when the market page can open it. */
function ouRow(m: any, sides: string[] = [], teams?: [string, number][], test = false) {
  const face = liveOuFace(m.market, sides, test);
  const side = leanSide(m.over, m.under);
  const named = face?.team || liveMarketSide(m.market, sides);
  return {
    label: titled(face?.label || liveMarketTitle(m.market, sides, named), named),
    bare: true,
    team: named,
    key: face?.key,
    inn: face?.inn || 0,
    scope: scopeOf(named, teams),
    innScope: face?.innScope || "",
    live: true,
    held: !!m.held,
    heldAt: m.heldAt,
    line: m.line,
    overLine: m.line,
    underLine: m.underLine ?? m.line,
    over: m.over,
    under: m.under,
    side,
    edge: null,
    last: [],
  };
}

function pickRow(m: any, sides: string[] = []) {
  const team = liveMarketSide(m.market, sides);
  return { label: titled(liveMarketTitle(m.market, sides, team), team), bare: true, team, live: true, held: !!m.held, heldAt: m.heldAt, pick: true, line: 0, over: null, under: null, side: "over", edge: null, last: [] };
}

/**
 * A live market as a row of Match Fancy's one table, laid out as a pre-match row: the scored row (Edge + L10 from the overs tape) when there is one, else a bare row (title and price).
 * Only a pick has a line under its title (its prices). `trail` is the market's line history; a row with neither a market page nor a line is `static`.
 */
export function liveFancyRow(m: any, scored: any | null | undefined, sides: string[] = [], teams?: [string, number][], test = false) {
  const base = scored?.parity ? { ...pickRow(m, sides), ...scored, bare: false } : scored || (m.kind === "ou" ? ouRow(m, sides, teams, test) : pickRow(m, sides));
  const trail: string = marketId(m, sides);
  return { ...base, sub: m.kind === "ou" ? undefined : scored?.sub ?? liveOutcomesLine(m.outcomes), id: `live:${trail}`, trail, static: !base.key && m.kind !== "ou" };
}

/** One live market as its own row (outside the table): the same row `liveFancyRow` gives the table. */
export function LiveMarketRow({ m, scored, sides, teams, test, onOpen }: { m: any; scored?: any | null; sides?: string[]; teams?: [string, number][]; test?: boolean; onOpen?: (r: any) => void }) {
  const row = liveFancyRow(m, scored, sides, teams, !!test);
  return <CompactFancyItem r={row} sub={row.sub} onOpen={onOpen && !row.static ? () => onOpen(row) : undefined} />;
}
