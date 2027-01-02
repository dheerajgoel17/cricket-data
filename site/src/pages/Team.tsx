/* eslint-disable @typescript-eslint/no-explicit-any */
/** `/team/:id`: the side's colour and crest, then Overview (next match, record, totals, leaders), Results, Squad and Markets, one format at a time. */
import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { teamForm, teamRecord } from "@cricket/engine/form.js";
import { selectMatches } from "@cricket/engine/markets.js";
import { squadLeaders } from "@cricket/engine/squad.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { abbr, shortDate } from "@/lib/format";
import { MARKET_CHIPS } from "@/lib/ground";
import { setTitle } from "@/lib/title";
import { useHeaderFlush } from "@/lib/header-slot";
import { useFixtures } from "@/hooks/useEngine";
import { PlayerBadge, TeamBadge } from "@/components/app/badges";
import { FilterButton } from "@/components/app/chip";
import { EmptyState } from "@/components/app/empty-state";
import { SponsorFeed } from "@/components/app/sponsor-banner";
import { EntityHero } from "@/components/app/entity-hero";
import { ChipRow, FilterBar } from "@/components/app/filter-bar";
import { FixtureCard } from "@/components/app/fixture-card";
import { Field, HOME_AWAY, LiveForm, NativeSelect, useQ } from "@/components/app/forms";
import { HeroWash } from "@/components/app/hero-wash";
import { InsightCard, RankRows, RateRows } from "@/components/app/insight-cards";
import { MatchMarkets } from "@/components/app/match-markets";
import { ValueBars } from "@/components/app/mini-bars";
import { Crumbs, GroupCard, Section } from "@/components/app/page";
import { PillGroup } from "@/components/app/pill-group";
import { PillTabs } from "@/components/app/pill-tabs";
import { PlayerName } from "@/components/app/player-name";
import { FormChips, FormGames } from "@/components/app/recent-form";
import { GroundSkeleton } from "@/components/app/skeletons";
import { Squad, TEAM_WINDOW, useSquadFigures } from "@/components/app/squad";
import { StarButton } from "@/components/app/star";

const TABS: [string, string][] = [["overview", "Overview"], ["results", "Results"], ["squad", "Squad"], ["markets", "Markets"]];
const CHIPS: [string, string][] = [...MARKET_CHIPS, ["match_30s", "30s"], ["max_conceded", "Most conceded by a bowler"]];
const RESULTS = 30;
/** Totals shown as bars: more, and the date under each no longer fits a phone. */
const BARS = 8;
const matchCount = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

function Leaders({ teamIdx, fmt }: { teamIdx: number; fmt: string }) {
  const { store } = useData();
  const figures = useSquadFigures(teamIdx, fmt).data;
  if (!figures) return null;
  const card = (title: string, key: "runs" | "wkts", sub: (f: any) => string) => {
    const rows = squadLeaders(figures, key) as any[];
    return rows.length ? (
      <InsightCard title={title} aside={`Last ${TEAM_WINDOW} ${fmt}`}>
        <RankRows rows={rows.map((f) => ({ key: f.p, to: `${store.playerPath(f.p)}?fmt=${FORMATS.indexOf(fmt)}`, media: <PlayerBadge idx={f.p} size="md" />, title: <PlayerName idx={f.p} />, sub: sub(f), value: f[key] }))} />
      </InsightCard>
    ) : null;
  };
  return <>{card("Most runs", "runs", (f) => `best ${f.hs}`)}{card("Most wickets", "wkts", (f) => (f.econ == null ? "" : `econ ${f.econ.toFixed(1)}`))}</>;
}

function Overview({ teamIdx, fmt, next }: { teamIdx: number; fmt: string; next: any }) {
  const { store } = useData();
  const r = useMemo(() => teamRecord(store, teamIdx, FORMATS.indexOf(fmt), TEAM_WINDOW) as any, [store, teamIdx, fmt]);
  const nextCard = next ? <Section title="Next match"><FixtureCard f={next} /></Section> : null;
  if (!r.n) return <>{nextCard}<EmptyState title={`No ${fmt} results yet`} body="Choose another format to see this side's record." /><SponsorFeed chart slot="team_page" /></>;
  const arm = (label: string, a: any) => ({ label, pct: a.winPct, sub: `${a.won} of ${a.n}` });
  const bars = r.firsts.slice(-BARS);
  return (
    <>
      {nextCard}
      <div className="grid gap-stack lg:grid-cols-2">
        {r.winPct != null ? (
          <InsightCard title={`Last ${r.n} ${fmt}`} aside={`${r.won} won · ${r.lost} lost${r.other ? ` · ${r.other} other` : ""}`} value={`${Math.round(r.winPct)}%`} unit="won" to={`/team/${teamIdx}?fmt=${fmt}&tab=results`} toLabel="All results">
            <FormChips results={r.games.slice(-8).map((g: any) => g.result)} />
          </InsightCard>
        ) : null}
        {r.first.n + r.chase.n ? (
          <InsightCard title="Won batting first or chasing" aside={`Last ${r.n}`}>
            <RateRows rows={[arm("Batting first", r.first), arm("Chasing", r.chase)]} />
          </InsightCard>
        ) : null}
        <SponsorFeed chart slot="team_page" />
        {bars.length > 1 ? (
          <InsightCard title="Totals batting first" aside={matchCount(r.firsts.length)} value={r.firstAvg} unit="average" note={[r.firsts.length > BARS ? `Bars show the last ${BARS}.` : "", r.concededAvg == null ? "" : `Lets in ${r.concededAvg} on average when it bowls first (${matchCount(r.conceded.length)}).`].filter(Boolean).join(" ") || undefined} className="lg:col-span-2">
            <ValueBars values={bars.map((x: any) => x.runs)} line={r.firstAvg} labels={bars.map((x: any) => ({ text: abbr(store.teamName(x.opp)), date: shortDate(x.date) }))} />
          </InsightCard>
        ) : null}
        <Leaders teamIdx={teamIdx} fmt={fmt} />
      </div>
    </>
  );
}

export function TeamPage() {
  const { store, rz } = useData();
  const idx = Number(useParams().id);
  useHeaderFlush(true);
  const [q, setQ] = useQ();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const valid = Number.isInteger(idx) && idx >= 0 && idx < store.teams.length;
  const counts = useMemo(() => {
    const c = FORMATS.map(() => 0);
    if (valid && store.M) for (let m = 0; m < store.n; m++) if (store.M.a[m] === idx || store.M.b[m] === idx) c[store.M.f[m]]++;
    return c;
  }, [store, idx, valid]);
  const { data: fixtures } = useFixtures();
  const next = useMemo(() => {
    const soon = (f: { start: string }) => (f.start.length > 10 ? Date.parse(f.start) > Date.now() : f.start >= new Date().toISOString().slice(0, 10));
    return (fixtures || []).filter((f) => (f.a_ix === idx || f.b_ix === idx) && soon(f)).sort((a, b) => (a.start < b.start ? -1 : 1))[0] || null;
  }, [fixtures, idx]);
  const offered = FORMATS.filter((_: string, i: number) => counts[i] > 0) as string[];
  const fmt = offered.includes(q.fmt) ? q.fmt : offered.includes(next?.fmt ?? "") ? next!.fmt! : FORMATS[counts.indexOf(Math.max(...counts))]; // the format it plays next, else the one it plays most
  const tab = TABS.some(([k]) => k === q.tab) ? q.tab : q.tab === "top" ? "markets" : "overview";
  const gender = valid ? store.genderOfTeam(idx) : 0;
  const opp = q.opp && tab === "markets" ? rz.team(q.opp, gender) : null;
  const ms = useMemo(() => (valid && store.M && tab === "markets" ? selectMatches(store, { fmt: FORMATS.indexOf(fmt), team: idx, gender, opp: opp?.idx ?? null, venueType: q.vt || null, since: q.since || null, until: q.until || null, lastN: Number(q.last) || 0 }) as number[] : []),
    [store, valid, tab, fmt, idx, gender, opp?.idx, q.vt, q.since, q.until, q.last]);
  const label = valid ? store.teamName(idx) : "";
  setTitle(valid ? `${label}: results, squad and stats` : "Team stats");
  if (!valid) return <EmptyState title="Unknown team" body="That team is not in the data." />;
  if (!store.M) return <GroundSkeleton />;
  const total = counts.reduce((a, b) => a + b, 0);
  const active = ["opp", "vt", "since", "until", "last"].filter((k) => q[k]).length;
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], ["Teams", "/teams?tab=teams"], [label]]} />
      <HeroWash page side={store.teams[idx].n} className="-mx-gutter px-gutter">
        <EntityHero badge={<TeamBadge name={store.teams[idx].n} size="xl" eager className="md:size-24" />} name={label} sub={`${gender ? "Women's cricket" : "Men's cricket"}${total ? ` · ${matchCount(total)}` : ""}`} save={<StarButton kind="team" idx={idx} />} />
      </HeroWash>
      <PillTabs layoutId="team-tab" tabs={TABS} value={tab} onChange={(t) => setQ({ tab: t })}
        filters={offered.length > 1 || tab === "markets" ? (
          <FilterBar sticky>
            <ChipRow end={tab === "markets" ? <FilterButton label={filtersOpen ? "Hide" : "Filters"} count={active} onClick={() => setFiltersOpen((o) => !o)} /> : null}>
              <PillGroup chips layoutId="team-format" label="Format" value={fmt} onChange={(v) => setQ({ fmt: v })} items={(offered.length ? offered : [fmt]).map((f) => [f, f])} />
            </ChipRow>
          </FilterBar>
        ) : null}>
        <TabsContent value="overview" className="flex flex-col gap-stack"><Overview teamIdx={idx} fmt={fmt} next={next} /></TabsContent>
        <TabsContent value="results"><Results teamIdx={idx} fmt={fmt} /></TabsContent>
        <TabsContent value="squad"><Squad teamIdx={idx} fmt={fmt} /></TabsContent>
        <TabsContent value="markets" className="flex flex-col gap-stack">
          <LiveForm className={filtersOpen ? undefined : "hidden"} onValues={(v) => setQ({ ...v })}>
            <Field label="Opposition"><Input name="opp" list="dl-teams" defaultValue={q.opp} /></Field>
            <Field label="Home/away"><NativeSelect name="vt" options={HOME_AWAY} defaultValue={q.vt} /></Field>
            <Field label="From"><Input name="since" type="date" defaultValue={q.since} /></Field>
            <Field label="To"><Input name="until" type="date" defaultValue={q.until} /></Field>
            <Field label="Last N"><Input name="last" type="number" min="1" defaultValue={q.last} /></Field>
          </LiveForm>
          <datalist id="dl-teams">{[...new Set<string>(store.teams.map((t: any) => t.n))].map((n) => <option key={n} value={n} />)}</datalist>
          {q.opp && !opp ? <EmptyState compact title="Opposition not found" body={`No team called “${q.opp}” in the data.`} />
            : <MatchMarkets ms={ms} fmt={fmt} team={idx} chips={CHIPS} market={q.tab === "top" ? "top_batter" : q.market} line={q.line ? Number(q.line) : null} where="for these filters" />}
        </TabsContent>
      </PillTabs>
      {tab !== "overview" ? <SponsorFeed chart slot="team_page" /> : null}
    </div>
  );
}

function Results({ teamIdx, fmt }: { teamIdx: number; fmt: string }) {
  const { store } = useData();
  const games = useMemo(() => teamForm(store, teamIdx, FORMATS.indexOf(fmt), RESULTS) as any[], [store, teamIdx, fmt]);
  if (!games.length) return <EmptyState title={`No ${fmt} results yet`} body="Choose another format." />;
  return <Section title={`Last ${games.length} ${fmt} results`}><GroupCard><FormGames games={games} store={store} team={teamIdx} className="[&>li:first-child]:border-t-0" /></GroupCard></Section>;
}
