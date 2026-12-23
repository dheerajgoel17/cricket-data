/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TabsContent } from "@/components/ui/tabs";
import { MATCH_MARKETS, marketReport, selectMatches } from "@cricket/engine/markets.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { num, pc } from "@/lib/format";
import { setTitle } from "@/lib/title";
import { DirectorySearch, useQ } from "@/components/app/forms";
import { EntityHero } from "@/components/app/entity-hero";
import { PillTabs } from "@/components/app/pill-tabs";
import { LeagueBadge } from "@/components/app/badges";
import { Crumbs, DataTable, DirectoryList, Muted, PageTitle } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { TournamentStats } from "@/components/app/tournament-stats";

export function CompetitionsPage() {
  setTitle("Cricket competitions");
  const { store } = useData();
  const [q, setQ] = useQ();
  const [text, setText] = useState(q.q || "");
  const all = useMemo(() => { const cnt = new Map<number, number>(); for (let m = 0; m < store.n; m++) { const e = store.M.e[m]; if (e) cnt.set(e, (cnt.get(e) || 0) + 1); } return [...cnt.entries()].filter(([, c]) => c >= 8).sort((a, b) => b[1] - a[1]); }, [store]);
  const t = text.trim().toLowerCase();
  const rows = all.filter(([e]) => !t || store.events[e].toLowerCase().includes(t)).slice(0, 80);
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], ["Competitions"]]} />
      <PageTitle>Competitions</PageTitle>
      <DirectorySearch label="Search competitions" value={text} onChange={(value) => { setText(value); setQ({ q: value }); }} />
      {rows.length ? <DirectoryList label="Competitions" rows={rows.map(([e, c]) => ({ key: e, to: `/league/${e}`, media: <LeagueBadge name={store.events[e]} size="md" />, title: store.events[e], end: `${c} matches` }))} /> : <EmptyState compact title="No competitions found" body="Try a different search." />}
    </div>
  );
}

export function LeaguePage() {
  const { store } = useData();
  const { id } = useParams();
  const e = Number(id);
  const [q, setQ] = useQ();
  const valid = e >= 0 && e < store.events.length;
  const data = useMemo(() => {
    if (!valid) return null;
    const ms: number[] = []; for (let m = 0; m < store.n; m++) if (store.M.e[m] === e) ms.push(m);
    const fc = [0, 0, 0, 0]; for (const m of ms) fc[store.M.f[m]]++;
    const fmt = fc.indexOf(Math.max(...fc)), fmtName = FORMATS[fmt];
    const vm = selectMatches(store, { fmt, event: [e] });
    const seasons = [...new Set(ms.map((m) => store.M.d[m].slice(0, 4)))].sort().reverse();
    const tt = new Map<number, any>();
    for (const m of ms) for (const t of [store.M.a[m], store.M.b[m]]) { const r = tt.get(t) || { n: 0, w: 0, l: 0 }; r.n++; if (store.M.w[m] === t) r.w++; else if (store.M.w[m] >= 0) r.l++; tt.set(t, r); }
    const teams = [...tt.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40);
    const mk = ["match_runs", "match_sixes", "match_fours", "match_50s", "highest_over", "top_score"].map((k) => { const r = marketReport(store, vm, k); return [(MATCH_MARKETS as any)[k].label, num(r.summary.median), num(r.summary.mean), r.n]; });
    const recent = ms.slice(-15).reverse().map((m) => { const inn = store.M.inn[m]; const sc = (i: number) => (inn[i] ? `${inn[i][1]}/${inn[i][2]}` : "–"); return [store.M.d[m], `${store.teamName(store.M.a[m], true)} v ${store.teamName(store.M.b[m], true)}`, store.venueName(store.M.v[m]), inn.length ? `${sc(0)} · ${sc(1)}` : "–", store.M.w[m] >= 0 ? store.teamName(store.M.w[m], true) : "–"]; });
    return { ms, fmtName, seasons, tt, teams, mk, recent };
  }, [store, e, valid]);
  setTitle(valid ? `${store.events[e]}: stats, top run-scorers, wicket-takers and totals` : "Competition stats");
  if (!valid || !data) return <EmptyState title="Unknown competition" body="That league is not in the data." />;
  const tab = ["stats", "overview", "teams", "results"].includes(q.tab) ? q.tab : "stats";
  const name = store.events[e];
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], ["Competitions", "/competitions"], [name]]} />
      <EntityHero badge={<LeagueBadge name={name} size="xl" />} name={name} sub={`${data.ms.length} matches · ${data.seasons[data.seasons.length - 1]}–${data.seasons[0]}`} meta={[data.fmtName, `${data.tt.size} teams`]} />
      <PillTabs layoutId="lg-tab" scrollable tabs={[["stats", "Stats"], ["overview", "Markets"], ["teams", "Teams"], ["results", "Results"]]} value={tab} onChange={(t) => setQ({ tab: t })}>
        <TabsContent value="stats"><TournamentStats eventIdx={e} season={q.season} onSeason={(k) => setQ({ season: k })} /></TabsContent>
        <TabsContent value="overview" className="flex flex-col gap-snug"><DataTable bleed columns={["Market", "Median", "Mean", "Matches"]} rows={data.mk} /><Muted>{data.fmtName} matches that count for summary markets (void games excluded).</Muted></TabsContent>
        <TabsContent value="teams"><DataTable bleed columns={["Team", "Played", "Won", "Lost", "Win %"]} rows={data.teams.map(([t, r]: any) => [<Link key={t} className="text-primary" to={`/team/${t}?fmt=${data.fmtName}`}>{store.teamName(t)}</Link>, r.n, r.w, r.l, pc(r.n ? r.w / r.n : null)])} /></TabsContent>
        <TabsContent value="results"><DataTable bleed columns={["Date", "Match", "Venue", "Innings runs", "Winner"]} rows={data.recent} /></TabsContent>
      </PillTabs>
    </div>
  );
}
