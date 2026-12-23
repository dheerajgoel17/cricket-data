/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Singular ground page: `/fixture/:id/ground` (tour chip + back to match) and
 * `/venue/:id` (venues list entry). Hero, weather, format chips + gender Filters
 * sheet, then stats cards, FixtureCards and the shared `MatchMarkets` explorer.
 */
import { FilterButton } from "@/components/app/chip";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { ChevronLeftIcon, ChevronRightIcon, CloudIcon, MapPinIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { selectMatches } from "@cricket/engine/markets.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { useFixtures } from "@/hooks/useEngine";
import { useNow } from "@/lib/clock";
import { useMatchColumns } from "@/hooks/useMatchColumns";
import { matchDateLabel } from "@/lib/format";
import { defaultGroundMatchPhase, filterGames, genderFilterLabel, GROUND_SMALL, groundGames, GROUND_MATCH_PHASES, groundSummary, majorityFormat, partitionGroundMatches, seriesName, tourDatesAtGround, tourStatusAtGround, venueParts, type GenderFilter, type GroundMatchPhase, type TourStatus } from "@/lib/ground";
import { setTitle } from "@/lib/title";
import { fetchVenueWx, groundClock } from "@/lib/venue-wx";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ActiveChip } from "@/components/app/chip";
import { FixtureCard } from "@/components/app/fixture-card";
import { TeamBadge } from "@/components/app/badges";
import { Section, StatStrip, StickyFilterBand } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { PillGroup } from "@/components/app/pill-group";
import { cn } from "@/lib/utils";
import { GroundSkeleton } from "@/components/app/skeletons";
import { GroundGenderSheet } from "@/components/app/ground-filters";
import { GROUND_ACCENT } from "@cricket/engine/entity-accents.js";
import { groundPhaseHeat } from "@cricket/engine/phase-splits.js";
import { useHeaderFlush } from "@/lib/header-slot";
import { TabsContent } from "@/components/ui/tabs";
import { EntityHero } from "@/components/app/entity-hero";
import { useQ } from "@/components/app/forms";
import { GroundMark } from "@/components/app/ground-mark";
import { HeroWash } from "@/components/app/hero-wash";
import { FactRows, InsightCard, PhaseBars, RangeRow, SplitBar } from "@/components/app/insight-cards";
import { MatchMarkets } from "@/components/app/match-markets";
import { PillTabs } from "@/components/app/pill-tabs";

export { fixtureHasGround, genderFilterLabel, tourDatesAtGround, tourStatusAtGround } from "@/lib/ground";
export type { GenderFilter } from "@/lib/ground";

function TourStatusMark({ status }: { status: TourStatus }) {
  if (status === "In progress") {
    return (
      <span className="inline-flex shrink-0 items-center gap-tight label-cap text-caption font-label text-miss" role="status">
        <span aria-hidden className="relative grid size-1.5 place-items-center">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-miss/60 motion-reduce:animate-none" />
          <span className="relative size-1.5 rounded-full bg-miss" />
        </span>
        Live
      </span>
    );
  }
  if (status === "Completed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-hair label-cap text-caption text-muted-foreground">
        <CheckCircleIcon aria-hidden className="size-3.5" />Done
      </span>
    );
  }
  return <span className="shrink-0 label-cap text-caption text-muted-foreground">Upcoming</span>;
}

function useVenueGround(venue?: string) {
  const { store } = useData();
  const { data: fixtures, isLoading } = useFixtures();
  const g = useMemo(() => groundGames(store, fixtures, venue), [store, fixtures, venue]);
  return { ...g, isLoading };
}

const num0 = (n: number | null | undefined) => (n == null ? "—" : String(Math.round(n)));
const num1 = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(1));

/** What the ground does to a match, for the active format and gender (the same sample as Markets), one question a card: who wins, how many runs, in which phase, and from what. */
function GroundStats({ store, venueIndexes, fmt, gender, fx }: { store: any; venueIndexes: number[]; fmt: string; gender: GenderFilter; fx?: FromFx }) {
  const fmtName = FORMATS.includes(fmt) ? fmt : "T20";
  const ms = useGroundSample(store, venueIndexes, fmtName, gender);
  const ready = useMatchColumns(["ov"]);
  const s = useMemo(() => (ready ? groundSummary(store, ms, fmtName) : null), [store, ms, fmtName, ready]);
  const phases = useMemo(() => (ready ? groundPhaseHeat(store, ms, fmtName, fx) : null) as { cols: string[]; rows: { label: string; values: (number | null)[] }[] } | null, [store, ms, fmtName, fx, ready]);
  if (!ready || !s) return null;
  if (!s.counted) return <EmptyState compact title="No ground stats yet" body={`No full ${fmtName} matches at this ground for these filters.`} />;
  const hi = s.highestFirst, n = `${s.counted} ${fmtName}`;
  const scale = Math.max(s.firstPct?.p90 ?? 0, s.secondPct?.p90 ?? 0, s.avgFirst ?? 0, s.avgSecond ?? 0) * 1.1 || 1;
  const facts: [string, ReactNode][] = [["Fours an innings", num1(s.foursPerInns)], ["Sixes an innings", num1(s.sixesPerInns)]];
  if (s.boundaryRunPct != null) facts.push(["Runs from boundaries", `${num0(s.boundaryRunPct)}%`]);
  facts.push(["Extras a match", num1(s.avgExtras)]);
  return (
    <section aria-label="Ground stats" className="flex flex-col gap-stack">
      <div className="grid gap-stack lg:grid-cols-2">
        {s.defendWinPct != null && s.chaseWinPct != null ? (
          <InsightCard title="Who wins here" aside={`${s.decided} decided`}>
            <SplitBar a={{ label: "Batting first", pct: s.defendWinPct }} b={{ label: "Chasing", pct: s.chaseWinPct }} />
          </InsightCard>
        ) : null}
        <InsightCard title="Runs an innings" aside={n} note="The green band holds 8 innings in 10; the white mark is the average.">
          {s.avgFirst != null && s.firstPct ? <RangeRow label="1st innings" low={s.firstPct.p10} high={s.firstPct.p90} avg={s.avgFirst} max={scale} /> : null}
          {s.avgSecond != null && s.secondPct ? <RangeRow label="2nd innings" low={s.secondPct.p10} high={s.secondPct.p90} avg={s.avgSecond} max={scale} /> : null}
        </InsightCard>
        {phases && phases.rows.some((r) => r.values.some((v) => v != null)) ? (
          <InsightCard title="Runs by phase" aside={n}>
            <PhaseBars cols={phases.cols.map((c) => (c === "PP" ? "Powerplay" : c))} rows={phases.rows.map((r) => ({ ...r, label: r.label.replace("inns avg", "innings") }))} />
          </InsightCard>
        ) : null}
        <InsightCard title="Highest first innings" aside={n} value={hi ? hi.runs : "—"} unit={hi ? matchDateLabel(hi.date) : undefined}>
          {hi ? <p className="text-footnote text-muted-foreground">{hi.a} v {hi.b}</p> : null}
          <FactRows rows={facts} />
        </InsightCard>
      </div>
      {s.counted < GROUND_SMALL ? <p className="text-footnote text-amber" role="status">Small sample ({s.counted} matches): treat these with caution.</p> : null}
    </section>
  );
}

/** The match markets over the same sample. */
function GroundMarkets({ store, venueIndexes, fmt, gender }: { store: any; venueIndexes: number[]; fmt: string; gender: GenderFilter }) {
  const ms = useGroundSample(store, venueIndexes, fmt, gender);
  return <MatchMarkets ms={ms} fmt={fmt} where="at this ground for these filters" />;
}

function useGroundSample(store: any, venueIndexes: number[], fmt: string, gender: GenderFilter) {
  return useMemo(() => selectMatches(store, {
    fmt: FORMATS.indexOf(fmt), venue: venueIndexes, gender: gender === "female" ? 1 : gender === "male" ? 0 : null,
  }) as number[], [store, venueIndexes, fmt, gender]);
}

/** Past games listed before Show more (embedded Ground chip stays short; full page a bit longer). */
const MATCH_PAGE_EMBED = 4;
const MATCH_PAGE_FULL = 8;

function GroundMatches({ list, pageSize, preferUpcoming }: { list: any[]; pageSize: number; preferUpcoming?: boolean }) {
  const now = useNow(30_000);
  const parts = useMemo(() => partitionGroundMatches(list, now), [list, now]);
  const [phase, setPhase] = useState<GroundMatchPhase>(() => defaultGroundMatchPhase(parts, !!preferUpcoming));
  const [shown, setShown] = useState(pageSize);
  // Reset tab + page when format/gender list or embed context changes (not on every clock tick).
  useEffect(() => {
    setPhase(defaultGroundMatchPhase(partitionGroundMatches(list, Date.now()), !!preferUpcoming));
    setShown(pageSize);
  }, [list, pageSize, preferUpcoming]);
  useEffect(() => {
    if (!parts[phase].length) {
      const next = defaultGroundMatchPhase(parts, !!preferUpcoming);
      if (next !== phase) setPhase(next);
    }
  }, [parts, phase, preferUpcoming]);
  const active = parts[phase];
  const phaseItems: [string, ReactNode][] = GROUND_MATCH_PHASES.map(([id, label]) => [
    id,
    <span key={id} className="inline-flex items-center gap-hair">
      {label}
      <span className="tabular-nums">{parts[id].length}</span>
    </span>,
  ]);
  return (
    <Section title="Matches" aside={<span className="text-footnote tabular-nums text-muted-foreground">{list.length}</span>}>
      {!list.length ? (
        <EmptyState compact title="No matches" body="Nothing at this ground for the filters you picked." />
      ) : (
        <>
          <div className="-mx-gutter border-b border-hairline px-gutter">
            <PillGroup
              sub
              layoutId="ground-match-phase"
              label="Match status"
              items={phaseItems}
              value={phase}
              onChange={(v) => { setPhase(v as GroundMatchPhase); setShown(pageSize); }}
            />
          </div>
          {!active.length ? (
            <EmptyState
              compact
              title={phase === "resulted" ? "No results yet" : phase === "live" ? "Nothing in play" : "Nothing scheduled"}
              body={phase === "resulted" ? "Completed games at this ground will show here." : phase === "live" ? "Live or started games will show here." : "Upcoming fixtures at this ground will show here."}
            />
          ) : (
            <>
              <ul className="grid gap-snug lg:grid-cols-2" aria-label={`${GROUND_MATCH_PHASES.find(([id]) => id === phase)?.[1] || "Matches"} at this ground`}>
                {active.slice(0, shown).map((f, i) => (
                  <li key={f.id || f._key || `${f.a}-${f.b}-${f.start}`}>
                    <FixtureCard f={f} i={Math.min(i, 6)} />
                  </li>
                ))}
              </ul>
              {active.length > shown ? (
                <Button type="button" variant="secondary" className="h-control w-full rounded-2xl text-callout shadow-none" onClick={() => setShown((n) => n + pageSize)}>
                  Show more · {active.length - shown} left
                </Button>
              ) : null}
            </>
          )}
        </>
      )}
    </Section>
  );
}

/** Format chips + optional gender Filters button (AdjustmentsHorizontal + Men/Women/All). */
function GroundFilterBar({ fx, fmt, gender, onFmt, onGender }: {
  fx: any[]; fmt: string; gender: GenderFilter;
  onFmt: (v: string) => void; onGender: (v: GenderFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const formats = useMemo(() => {
    const c = new Map<string, number>();
    for (const f of fx) { const k = f.fmt || "T20"; c.set(k, (c.get(k) || 0) + 1); }
    return FORMATS.filter((f) => c.has(f)).map((f) => [f, c.get(f)!] as [string, number]);
  }, [fx]);
  const hasMen = fx.some((f) => f.gender !== "female");
  const hasWomen = fx.some((f) => f.gender === "female");
  const both = hasMen && hasWomen;
  const gl = genderFilterLabel(gender);
  return (
    <div className="flex flex-col gap-snug">
      <div className="-mx-gutter flex items-center gap-snug px-gutter">
        <PillGroup chips layoutId="ground-format" label="Format" value={fmt} onChange={onFmt} className="min-w-0 flex-1"
          items={formats.flatMap(([f, n]) => {
            const count = gender ? fx.filter((x) => (x.fmt || "T20") === f && (x.gender === gender || (!x.gender && gender === "male"))).length : n;
            return gender && !count ? [] : [[f, <span key={f} className="flex items-center gap-tight">{f}<span className="text-footnote">{count}</span></span>] as [string, React.ReactNode]];
          })} />
        {both ? (
          <FilterButton label={gl} count={(gender ? 1 : 0)} onClick={() => setOpen(true)} />
        ) : null}
      </div>
      {both && gender ? (
        <div className="-mx-gutter flex items-center gap-snug overflow-x-auto px-gutter [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Active filters">
          <ActiveChip label="Gender" value={gl} onRemove={() => onGender("")} />
          <button type="button" onClick={() => onGender("")} className="h-control shrink-0 px-snug text-callout font-label text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Clear all</button>
        </div>
      ) : null}
      {both ? <GroundGenderSheet open={open} onOpenChange={setOpen} gender={gender} onApply={onGender} /> : null}
    </div>
  );
}

type FromFx = { a: string; b: string; a_ix?: number; b_ix?: number; series?: string; start?: string; status?: string; gender?: string; fmt?: string };

/** Compact tour row back to the match: crests, series, dates here, status mark (MatchStatus language). */
function TourChip({ from, fixtureId, atGround, now }: { from: FromFx; fixtureId: string; atGround: any[]; now: number }) {
  const series = seriesName(from);
  const same = useMemo(() => {
    const key = series;
    const hits = atGround.filter((f) => seriesName(f) === key);
    if (hits.length) return hits;
    return from.start ? [{ ...from, source: "schedule" }] : [];
  }, [atGround, series, from]);
  const status = tourStatusAtGround(same, now);
  const dates = tourDatesAtGround(same);
  const n = same.length;
  const sub = dates
    ? (n > 1 ? `${dates} · ${n} here` : dates)
    : `${from.a} v ${from.b}`;
  return (
    <Link
      to={`/fixture/${fixtureId}`}
      className="flex w-full max-w-full items-center gap-snug rounded-2xl bg-card px-snug py-snug outline-none ring-1 ring-hairline transition-colors hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-ring active:opacity-80"
    >
      <span className="flex shrink-0 items-center -space-x-2">
        <TeamBadge name={from.a} size="sm" eager />
        <TeamBadge name={from.b} size="sm" eager />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-callout font-label leading-snug">{series}</span>
        <span className="block truncate text-caption text-muted-foreground">{sub}</span>
      </span>
      <TourStatusMark status={status} />
      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

/** The ground page, the team page's twin: hero, facts strip, then Overview / Matches / Markets for one format. Inside a match (`embedded`) the same blocks stack with no hero or tabs. */
export function FixtureGroundPanel({ venue, fixtureId, from, embedded }: {
  venue?: string; fixtureId?: string; from?: FromFx;
  /** Inside the match page's Ground chip: a short head with a link to the full page instead of the hero, no sticky filter row, the page title left alone. */
  embedded?: boolean;
}) {
  const nav = useNavigate();
  const [q, setQ] = useQ();
  useHeaderFlush(!embedded);
  const { store } = useData();
  const { primary, venueIndices, label, known, atGround, isLoading } = useVenueGround(venue);
  const majorityFmt = useMemo(() => majorityFormat(atGround), [atGround]);
  const [fmt, setFmt] = useState("");
  const preferredFmt = from?.fmt ?? "";
  const activeFmt = FORMATS.includes(fmt) ? fmt : FORMATS.includes(preferredFmt) ? preferredFmt : majorityFmt;
  const [gender, setGender] = useState<GenderFilter>("");
  const shown = useMemo(() => filterGames(atGround, activeFmt, gender), [atGround, activeFmt, gender]);
  const name = label || venue || "Ground";
  const { ground, city } = venueParts(name);
  const wxQ = useQuery({ queryKey: ["venue-wx", name], queryFn: () => fetchVenueWx(name), staleTime: 10 * 60_000, enabled: !!name });
  const wx = wxQ.data;
  const now = useNow(30_000);
  const local = wx?.timeZone ? groundClock(wx.timeZone, now) : (wx?.localTime || "");
  const fromFixture = !!fixtureId;
  if (!embedded) setTitle(`${ground}: matches at this ground`);

  if (!venue) return <EmptyState title="No venue" body="This fixture has no ground listed." />;
  if (isLoading) return <GroundSkeleton />;
  if (!known && !atGround.length) {
    return <EmptyState title="Ground not in data" body={`We could not match “${venue}” to fixtures or stats.`} />;
  }

  const back = () => {
    if (history.length > 1) nav(-1);
    else if (fromFixture) nav(`/fixture/${fixtureId}`);
    else nav("/teams?tab=venues");
  };

  const tour = from && fixtureId ? <TourChip from={from} fixtureId={fixtureId} atGround={atGround} now={now} /> : null;

  // no weather for this ground: its two main formats fill the strip, never two blanks
  const topFormats = FORMATS.map((f): [string, ReactNode] => [f, atGround.filter((g: any) => (g.fmt || "T20") === f).length]).filter(([, c]) => c).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 2);
  const filters = atGround.length ? <GroundFilterBar fx={atGround} fmt={activeFmt} gender={gender} onFmt={setFmt} onGender={setGender} /> : null;
  const stats = primary >= 0 ? <GroundStats store={store} venueIndexes={venueIndices} fmt={activeFmt} gender={gender} fx={from} /> : <EmptyState compact title="No ground stats yet" body="This ground has fixtures but no past matches in the data." />;
  const markets = primary >= 0 ? <GroundMarkets store={store} venueIndexes={venueIndices} fmt={activeFmt} gender={gender} /> : embedded ? null : <EmptyState compact title="No markets yet" body="This ground has no past matches in the data." />;
  const matches = (
    <GroundMatches
      key={`${activeFmt}|${gender}`}
      list={embedded && fixtureId ? shown.filter((f: any) => f.id !== fixtureId) : shown}
      pageSize={embedded ? MATCH_PAGE_EMBED : MATCH_PAGE_FULL}
      preferUpcoming={!!embedded || !!fixtureId}
    />
  );
  const tab = ["overview", "matches", "markets"].includes(q.tab) ? q.tab : "overview";

  return (
    <div className="flex flex-col gap-stack">
      {embedded ? (
        fixtureId ? (
          <Link to={`/fixture/${fixtureId}/ground`} className="-mx-gutter flex items-center gap-snug border-y border-hairline px-gutter py-snug outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-accent lg:mx-0 lg:px-0" aria-label={`${ground} ground page`}>
            <MapPinIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-callout font-label">{ground}{city ? <span className="font-copy text-muted-foreground"> · {city}</span> : null}</span>
            {wx ? <span className="inline-flex shrink-0 items-center gap-hair text-callout tabular-nums text-muted-foreground"><CloudIcon className="size-4" aria-hidden />{wx.temp}°{local ? ` · ${local}` : ""}</span> : null}
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        ) : null
      ) : (
        <HeroWash page accent={GROUND_ACCENT} className="-mx-gutter px-gutter">
          <div className="flex flex-col lg:gap-stack lg:pt-snug">
          <button type="button" aria-label={fromFixture ? "Back to match" : "Back to venues"} onClick={back} className="hidden size-control place-items-center rounded-full bg-secondary lg:grid">
            <ChevronLeftIcon className="size-5" />
          </button>
          <EntityHero badge={<GroundMark />} name={ground} sub={city || "Cricket ground"} />
          <StatStrip className="border-t-0 lg:border-t" cells={[
            ["Matches", atGround.length],
            ...(wx || wxQ.isLoading ? [
              [wx?.label || "Weather", wx ? `${wx.temp}°` : <Skeleton className="h-6 w-12" />],
              ["Local time", wx ? local || "—" : <Skeleton className="h-6 w-12" />],
            ] as [string, ReactNode][] : topFormats),
          ]} />
          {tour ? <div className="pt-stack lg:pt-0">{tour}</div> : null}
          </div>
        </HeroWash>
      )}

      {embedded ? filters : null}
      {embedded ? <>{stats}{markets}{matches}</> : (
        <PillTabs layoutId="ground-tab" scrollable tabs={[["overview", "Overview"], ["matches", "Matches"], ["markets", "Markets"]]} value={tab} onChange={(t) => setQ({ tab: t })}>
          {filters ? <StickyFilterBand className="px-gutter py-tight">{filters}</StickyFilterBand> : null}
          <TabsContent value="overview" className="pt-tight">{stats}</TabsContent>
          <TabsContent value="matches" className="pt-tight">{matches}</TabsContent>
          <TabsContent value="markets" className="pt-tight">{markets}</TabsContent>
        </PillTabs>
      )}
    </div>
  );
}

/** `/venue/:id` — same singular ground page without a fixture tour chip. */
export function VenueGroundPage() {
  const { store } = useData();
  const { id } = useParams();
  const idx = Number(id);
  if (!(idx >= 0 && idx < store.venues.length)) return <EmptyState title="Unknown ground" body="This ground is not in the stats data." />;
  return (
    <div className="flex flex-col gap-snug">
      <FixtureGroundPanel venue={store.venues[idx]} />
    </div>
  );
}

/** Venue line on the match header: opens the fixture's ground page (not a sheet). */
export function FixtureVenue({ venue, fixtureId }: { venue?: string; fixtureId: string }) {
  if (!venue || !fixtureId) return null;
  return (
    <Link
      to={`/fixture/${fixtureId}/ground`}
      className={cn(
        "inline-flex max-w-full items-center gap-hair text-left text-callout text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:opacity-70",
      )}
    >
      <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate underline-offset-2">{venue}</span>
      <ChevronRightIcon className="size-3.5 shrink-0 opacity-60" aria-hidden />
    </Link>
  );
}
