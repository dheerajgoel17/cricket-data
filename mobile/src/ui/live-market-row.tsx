/* eslint-disable @typescript-eslint/no-explicit-any */
import { liveOuFace } from "@cricket/engine/fancy-edge.js";
import { liveMarketSide } from "@cricket/engine/inplay-lines.js";
import { teamKey } from "@cricket/engine/live.js";
import { OverviewRow } from "@/ui/fancy-row";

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
    label: face?.label || m.market,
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
 * Match Fancy `liveRows`: same OverviewRow as scored fancy — `live` → In play line.
 * Prefer `scored` from `scoreLiveOuRow` (Edge + L10). No book logo.
 * `onOpen` opens that session's market page.
 */
export function LiveMarketRow({ m, scored, sides, teams, test, onOpen, separated }: { m: any; scored?: any | null; sides?: string[]; teams?: [string, number][]; test?: boolean; onOpen?: (r: any) => void; separated?: boolean }) {
  if (scored) return <OverviewRow separated={separated} r={scored} onOpen={onOpen && scored.key ? () => onOpen(scored) : undefined} />;
  if (m.kind === "ou") {
    const row = ouRow(m, sides, teams, !!test);
    return <OverviewRow separated={separated} r={row} onOpen={onOpen && row.key ? () => onOpen(row) : undefined} />;
  }
  return (
    <OverviewRow
      separated={separated}
      r={{
        label: m.market,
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
      sub={(m.outcomes || []).map((o: any) => `${o.label}${o.sub ? ` (${o.sub})` : ""} ${o.price}`).join(" · ")}
    />
  );
}
