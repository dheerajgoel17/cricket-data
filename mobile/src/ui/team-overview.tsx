/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { teamForm, teamRecord } from "@cricket/engine/form.js";
import { squadLeaders } from "@cricket/engine/squad.js";
import { FORMATS } from "@cricket/engine/util.js";
import { abbr } from "@site/lib/format";
import { push } from "@/lib/nav";
import { playerLabel } from "@/lib/player-label";
import { fixturesQuery } from "@/lib/queries";
import { useRail } from "@/lib/use-rail";
import { useScreenNow } from "@/lib/use-screen-now";
import { EmptyState } from "@/ui/empty-state";
import { FixtureCard } from "@/ui/fixture-card";
import { InsightCard, LineBars, RankRows, RateRows } from "@/ui/insight-cards";
import { PlayerAvatar } from "@/ui/player-avatar";
import { FormChips, FormGames } from "@/ui/recent-form";
import { TEAM_WINDOW, useSquadFigures } from "@/ui/squad-list";
import { useStore } from "@/lib/use-store";
import { space } from "@/ui/tokens";

const RESULTS = 30;
/** Totals shown as bars: more, and the label under each no longer fits a phone. */
const BARS = 8;
const matchCount = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

function Leaders({ store, teamIdx, fmt }: { store: any; teamIdx: number; fmt: string }) {
  const figures = useSquadFigures(store, teamIdx, fmt).data;
  const names = useStore().data?.names;
  if (!figures) return null;
  const card = (title: string, key: "runs" | "wkts", sub: (f: any) => string) => {
    const rows = squadLeaders(figures, key) as any[];
    return rows.length ? (
      <InsightCard title={title} aside={`Last ${TEAM_WINDOW} ${fmt}`}>
        <RankRows rows={rows.map((f) => { const name = playerLabel(store, names!, f.p); return { key: f.p, onPress: () => push(`${store.playerPath(f.p)}?fmt=${FORMATS.indexOf(fmt)}`), media: <PlayerAvatar pid={store.P.id[f.p]} team={store.teamName(teamIdx)} size={40} name={name} />, title: name, sub: sub(f), value: f[key] }; })} />
      </InsightCard>
    ) : null;
  };
  return <>{card("Most runs", "runs", (f) => `best ${f.hs}`)}{card("Most wickets", "wkts", (f) => (f.econ == null ? "" : `econ ${f.econ.toFixed(1)}`))}</>;
}

/** The team page's Overview, twin of the site's: the next match, the record, batting first against chasing, totals and the squad's leaders. */
export function TeamOverview({ store, teamIdx, fmt, onResults }: { store: any; teamIdx: number; fmt: string; onResults: () => void }) {
  const r: any = useMemo(() => teamRecord(store, teamIdx, FORMATS.indexOf(fmt), TEAM_WINDOW), [store, teamIdx, fmt]);
  const rail = useRail(), now = useScreenNow(60_000);
  const fixtures = useQuery(fixturesQuery).data;
  // the side's next priced match, else the next one on the schedule
  const next = useMemo(() => {
    const mine = (f: any) => (f.a_ix === teamIdx || f.b_ix === teamIdx) && (f.start.length > 10 ? Date.parse(f.start) > now : f.start >= new Date(now).toISOString().slice(0, 10));
    const f = (fixtures || []).filter(mine).sort((a: any, b: any) => (a.start < b.start ? -1 : 1))[0];
    return f ? rail.items.find((x) => x.fixture.id === f.id) ?? { fixture: f, state: "upcoming" as const, live: undefined, noProps: true } : null;
  }, [fixtures, rail.items, teamIdx, now]);
  const nextCard = next ? <FixtureCard item={next as never} now={now} /> : null;
  if (!r.n) return <View style={{ gap: space.stack }}>{nextCard}<EmptyState title={`No ${fmt} results yet`} body="Choose another format to see this side's record." /></View>;
  const arm = (label: string, a: any) => ({ label, pct: a.winPct, sub: `${a.won} of ${a.n}` });
  const bars = r.firsts.slice(-BARS);
  return (
    <View style={{ gap: space.stack }}>
      {nextCard}
      {r.winPct != null ? (
        <InsightCard title={`Last ${r.n} ${fmt}`} aside={`${r.won} won · ${r.lost} lost${r.other ? ` · ${r.other} other` : ""}`} value={`${Math.round(r.winPct)}%`} unit="won" onMore={onResults} moreLabel="All results">
          <FormChips results={r.games.slice(-8).map((g: any) => g.result)} />
        </InsightCard>
      ) : null}
      {r.first.n + r.chase.n ? (
        <InsightCard title="Won batting first or chasing" aside={`Last ${r.n}`}>
          <RateRows rows={[arm("Batting first", r.first), arm("Chasing", r.chase)]} />
        </InsightCard>
      ) : null}
      {bars.length > 1 ? (
        <InsightCard title="Totals batting first" aside={matchCount(r.firsts.length)} value={r.firstAvg} unit="average" note={[r.firsts.length > BARS ? `Bars show the last ${BARS}.` : "", r.concededAvg == null ? "" : `Lets in ${r.concededAvg} on average when it bowls first (${matchCount(r.conceded.length)}).`].filter(Boolean).join(" ") || undefined}>
          <LineBars values={bars.map((x: any) => x.runs)} line={r.firstAvg} labels={bars.map((x: any) => abbr(store.teamName(x.opp)))} />
        </InsightCard>
      ) : null}
      <Leaders store={store} teamIdx={teamIdx} fmt={fmt} />
    </View>
  );
}

export function TeamResults({ store, teamIdx, fmt }: { store: any; teamIdx: number; fmt: string }) {
  const games: any[] = useMemo(() => teamForm(store, teamIdx, FORMATS.indexOf(fmt), RESULTS), [store, teamIdx, fmt]);
  if (!games.length) return <EmptyState title={`No ${fmt} results yet`} body="Choose another format." />;
  return <View style={{ marginHorizontal: -space.gutter }}><FormGames games={games} store={store} team={teamIdx} inset /></View>;
}
