/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { FilterButton } from "@/components/app/chip";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { MATCH_MARKETS, marketReport, selectMatches, venueIndices } from "@cricket/engine/markets.js";
import { STATS } from "@cricket/engine/rules.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { num, odds, pc } from "@/lib/format";
import { setTitle } from "@/lib/title";
import { useHeaderFlush } from "@/lib/header-slot";
import { useFixtures, useRunPlan } from "@/hooks/useEngine";
import { currentOrNext, hasStarted } from "@/lib/next-fixture";
import { DirectorySearch, Field, HOME_AWAY, LiveForm, NativeSelect, useQ } from "@/components/app/forms";
import { EntityHero } from "@/components/app/entity-hero";
import { HeroWash } from "@/components/app/hero-wash";
import { PillTabs } from "@/components/app/pill-tabs";
import { PillGroup } from "@/components/app/pill-group";
import { Squad } from "@/components/app/squad";
import { LeagueBadge, TeamBadge } from "@/components/app/badges";
import { StarButton } from "@/components/app/star";
import { Crumbs, DataTable, DetailSplit, DirectoryList, Section, Muted, OddsText, PageTitle, Panel, StickyFilterBand } from "@/components/app/page";
import { PlayerName } from "@/components/app/player-name";
import { EmptyState, NotFoundState } from "@/components/app/empty-state";
import { ResultView } from "@/components/app/result";
import { ListSkeleton } from "@/components/app/skeletons";
import { FixtureCard } from "@/components/app/fixture-card";
import { TournamentStats } from "@/components/app/tournament-stats";

const MARKETS: [string, string][] = [["", "all markets"], ["match_sixes", "match sixes"], ["match_fours", "match fours"], ["match_runs", "match runs"], ["match_30s", "30s"], ["match_50s", "50s"], ["highest_over", "highest runs in an over"], ["max_conceded", "most conceded by a bowler"], ["top_score", "top score"]];

function TeamBattingLeaders({ result, format }: { result: any; format: string }) {
  if (!result.ok || !result.rows.length) return <EmptyState title="No batting leaders for this format" body={result.error || "Choose another format to see the leaderboard."} />;
  return (
    <section className="flex flex-col gap-snug" aria-labelledby="team-batting-leaders">
      <div className="flex flex-col gap-hair">
        <h2 id="team-batting-leaders" className="label-cap text-footnote text-muted-foreground">Top batters</h2>
        <Muted>{result.sample.n} {format} matches where the team batted first.</Muted>
      </div>
      <DataTable bleed columns={["Batter", "Sole", "Tied", "Sole %", "Fair odds"]} rows={result.rows.map((row: any) => [
        <Link key={row.player} to={`/player/${row.player}?fmt=${FORMATS.indexOf(format)}`} className="font-label hover:text-primary focus-visible:outline-ring">
          <PlayerName idx={row.player} always fallback={row.name} />
        </Link>,
        row.sole, row.tied, pc(row.pSole), <OddsText>{odds(row.fairSole)}</OddsText>,
      ])} />
      <Muted>Fair odds use outright top scores. Ties are counted separately.</Muted>
    </section>
  );
}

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
  if (!valid || !data) return <NotFoundState title="Competition not found" body="We can't find this competition. Search for a team or ground, or see today's matches." />;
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

const matchCount = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

export function MarketPage({ kind }: { kind: "team" | "venue" }) {
  const { store } = useData();
  const { id } = useParams();
  const idx = Number(id);
  const isTeam = kind === "team";
  useHeaderFlush(isTeam);
  const [q, setQ] = useQ();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const label = isTeam ? store.teamName(idx) : store.venueName(idx);
  const valid = Number.isInteger(idx) && idx >= 0 && idx < (isTeam ? store.teams.length : store.venues.length);
  const teamFormats = useMemo(() => {
    if (!isTeam || !valid || !store.M) return [];
    const counts = FORMATS.map(() => 0);
    for (let m = 0; m < store.n; m++) {
      if (store.M.a[m] === idx || store.M.b[m] === idx) counts[store.M.f[m]]++;
    }
    return FORMATS.map((name, i) => ({ name, count: counts[i] })).filter(({ count }) => count > 0);
  }, [isTeam, valid, idx, store]);
  const { data: fixtures } = useFixtures();
  // the match on now, else the next one: the team page opens on that match's format, and the rail shows it
  const nextFx = useMemo(() => isTeam
    ? currentOrNext(fixtures, (f: any) => f.a_ix === idx || f.b_ix === idx)
    : currentOrNext(fixtures, (f: any) => venueIndices(store, f.venue).includes(idx)), [fixtures, isTeam, idx, store]);
  const offeredFormats = teamFormats.length ? teamFormats.map(({ name }) => name) : FORMATS;
  const defaultFormat = nextFx && offeredFormats.includes(nextFx.fmt) ? nextFx.fmt : teamFormats.reduce((best, f) => f.count > best.count ? f : best, { name: "T20", count: 0 }).name;
  const fmtName = offeredFormats.includes(q.fmt) ? q.fmt : defaultFormat;
  const tab = (isTeam ? ["squad", "markets", "top"] : ["markets", "top"]).includes(q.tab) ? q.tab : isTeam ? "squad" : "markets";
  const plan = { kind: "match_market", market: q.market || null, line: q.line ? Number(q.line) : null, side: "over",
    filters: { format: fmtName, opposition: q.opp || null, venue_type: q.vt || null, since: q.since || null, until: q.until || null, last_n: q.last ? Number(q.last) : null, gender: isTeam && valid ? (store.genderOfTeam(idx) ? "female" : "male") : null } };
  const hints = isTeam ? { teamIdx: idx } : { venueIdx: idx };
  const res = useRunPlan(plan, hints, valid && tab === "markets");
  const top = useRunPlan({ ...plan, kind: "top_batter", market: null }, hints, valid && tab === "top");
  const ground = useMemo(() => {
    if (isTeam || idx < 0 || idx >= store.venues.length) return null;
    const fc = FORMATS.map(() => 0);
    for (let m = 0; m < store.n; m++) if (store.M.v[m] === idx) fc[store.M.f[m]]++;
    return { total: fc.reduce((a, b) => a + b, 0), by: FORMATS.map((f, i) => (fc[i] ? `${fc[i]} ${f}` : "")).filter(Boolean) };
  }, [store, idx, isTeam]);
  setTitle(valid ? (isTeam ? `${label}: stats and player grid` : `${label}: ground stats`) : isTeam ? "Team stats and player grid" : "Ground stats");
  if (!valid) {
    return <NotFoundState title={isTeam ? "Team not found" : "Ground not found"} body={`We can't find this ${kind}. Search by name, or see today's matches.`} />;
  }
  const activeFilters = ["opp", "vt", "market", "line", "since", "until", "last"].filter((k) => q[k]).length;
  const form = (
    <LiveForm className={filtersOpen ? undefined : "hidden"} onValues={(v) => setQ({ ...v })}>
      {!isTeam && <Field label="Format"><NativeSelect name="fmt" options={FORMATS.map((f: string) => [f, f])} defaultValue={fmtName} /></Field>}
      {isTeam && <Field label="Opposition"><Input name="opp" list="dl-teams" defaultValue={q.opp} /></Field>}
      {isTeam && <Field label="Home/away"><NativeSelect name="vt" options={HOME_AWAY} defaultValue={q.vt} /></Field>}
      <Field label="Market"><NativeSelect name="market" options={MARKETS} defaultValue={q.market} /></Field>
      <Field label="Line"><Input name="line" type="number" step="0.5" defaultValue={q.line} /></Field>
      <Field label="From"><Input name="since" type="date" defaultValue={q.since} /></Field>
      <Field label="To"><Input name="until" type="date" defaultValue={q.until} /></Field>
      <Field label="Last N"><Input name="last" type="number" min="1" defaultValue={q.last} /></Field>
    </LiveForm>);
  const tabs: [string, string][] = isTeam ? [["squad", "Squad"], ["markets", "Markets"], ["top", "Top batter"]] : [["markets", "Markets"], ["top", "Top batter"]];
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], [isTeam ? "Teams" : "Venues", `/teams?tab=${isTeam ? "teams" : "venues"}`], [label]]} />
      {isTeam ? (
        <HeroWash page side={store.teams[idx].n} className="-mx-gutter px-gutter">
          <EntityHero badge={<TeamBadge name={store.teams[idx].n} size="xl" />} name={label} sub={`${store.teams[idx].g ? "Women's cricket" : "Men's cricket"}${teamFormats.length ? ` · ${matchCount(teamFormats.reduce((n, f) => n + f.count, 0))}` : ""}`}
            save={<StarButton kind="team" idx={idx} />} />
        </HeroWash>
      ) : (
        <EntityHero name={label} sub={ground ? `${ground.total} matches` : "Ground"} meta={[fmtName, ...(ground?.by || [])]} />
      )}
      <datalist id="dl-teams">{[...new Set<string>(store.teams.map((t: any) => t.n))].map((n) => <option key={n} value={n} />)}</datalist>
      <DetailSplit className={nextFx ? undefined : "lg:grid-cols-1"}>
      <div className="flex min-w-0 flex-col gap-stack">
      <PillTabs layoutId="mk-tab" scrollable tabs={tabs} value={tab} onChange={(t) => setQ({ tab: t })}>
        {isTeam && offeredFormats.length > 1 && (
          <div className="-mx-gutter px-gutter">
            <PillGroup chips layoutId="team-format" label="Format" value={fmtName} onChange={(next) => setQ({ fmt: next })}
              items={offeredFormats.map((f: string) => [f, f])} />
          </div>
        )}
        {isTeam && <TabsContent value="squad" className="flex flex-col gap-stack"><Squad teamIdx={idx} fmt={fmtName} /></TabsContent>}
        <TabsContent value="markets" className="flex flex-col gap-stack"><div className="flex justify-end"><FilterButton label={filtersOpen ? "Hide" : "Filters"} count={activeFilters} onClick={() => setFiltersOpen((o) => !o)} /></div>{form}{res.data ? <ResultView r={res.data} /> : <ListSkeleton rows={4} />}</TabsContent>
        <TabsContent value="top" className="flex flex-col gap-stack">
          {top.data ? (isTeam ? <TeamBattingLeaders result={top.data} format={fmtName} /> : <ResultView r={top.data} />)
            : top.isError ? <EmptyState title="Could not load batting leaders" body="Try another format or reload the page." /> : <ListSkeleton rows={4} />}
        </TabsContent>
      </PillTabs>
      </div>
      {/* phone: under the tabs; from lg a sticky right rail beside them */}
      {nextFx ? (
        <aside className="lg:sticky lg:top-[calc(var(--header-h)+var(--space-stack))]">
          <Section title={hasStarted(nextFx) ? "This match" : "Next match"}>
            <div className="w-full max-w-(--fixture-card) lg:max-w-none"><FixtureCard f={nextFx} /></div>
          </Section>
        </aside>
      ) : null}
      </DetailSplit>
      {!isTeam && <div className="flex flex-col gap-hair">
        <h3 className="text-body font-label">About {label}</h3>
        <Muted>{`${label} ground stats: ${ground?.total || 0} matches in the data${ground?.by.length ? ` (${ground.by.join(", ")})` : ""}. Match markets (runs, sixes, fours, 30s, 50s, highest over, top batter) use ${fmtName} only, never mixed with another format. Every figure is computed from ball-by-ball data and shown with its sample size.`}</Muted>
      </div>}
      <Link to="/teams" className="sr-only">Teams</Link>
    </div>
  );
}
