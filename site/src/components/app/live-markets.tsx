/* eslint-disable @typescript-eslint/no-explicit-any */
import { liveOuFace } from "@cricket/engine/fancy-edge.js";
import { liveMarketSide, liveMarketTitle, liveOutcomesLine } from "@cricket/engine/inplay-lines.js";
import { teamKey } from "@cricket/engine/live.js";
import { bookName } from "@cricket/engine/lines.js";
import { abbr } from "@/lib/format";
import { CompactFancyItem } from "./fancy-lines";

/** "AND · Over 1 runs": the side first, as the scored rows read; no prefix on a match-level market. */
const titled = (title: string, team?: string | null) => (team ? `${abbr(team)} · ${title}` : title);

/** The book's own name for the live market and the book it came from ("South Africa 50 Over Runs · bet365"), so the line can be checked against the book. */
export const liveBookLine = (m: any) => (m?.kind === "ou" && m.market ? [m.market, m.book ? bookName(m.book) : ""].filter(Boolean).join(" · ") : undefined);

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
    line: m.line,
    overLine: m.line,
    underLine: m.line,
    over: m.over,
    under: m.under,
    side,
    edge: null,
    last: [],
  };
}

/**
 * Match Fancy `liveRows`: CompactFancyItem with `live` (In play line).
 * Prefer `scored` from `scoreLiveOuRow` (Edge + L10 from the overs tape). Unscored fallback has no book logo.
 * `onOpen` opens that session's market page.
 */
export function LiveMarketRow({ m, scored, sides, teams, test, onOpen }: { m: any; scored?: any | null; sides?: string[]; teams?: [string, number][]; test?: boolean; onOpen?: (r: any) => void }) {
  const sub = liveBookLine(m);
  if (scored) return <CompactFancyItem r={scored} sub={sub} onOpen={onOpen && scored.key ? () => onOpen(scored) : undefined} />;
  if (m.kind === "ou") {
    const row = ouRow(m, sides, teams, !!test);
    return <CompactFancyItem r={row} sub={sub} onOpen={onOpen && row.key ? () => onOpen(row) : undefined} />;
  }
  return (
    <CompactFancyItem
      r={{
        label: titled(liveMarketTitle(m.market, sides || [], liveMarketSide(m.market, sides || [])), liveMarketSide(m.market, sides || [])),
        bare: true,
        team: liveMarketSide(m.market, sides || []),
        live: true,
        held: !!m.held,
        pick: true,
        line: 0,
        over: null,
        under: null,
        side: "over",
        edge: null,
        last: [],
      }}
      sub={liveOutcomesLine(m.outcomes)}
    />
  );
}
