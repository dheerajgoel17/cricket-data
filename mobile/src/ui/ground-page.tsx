/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRefresh } from "@/ui/refresh";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { sameFixture } from "@cricket/engine/lines.js";
import { selectMatches } from "@cricket/engine/markets.js";
import { groundPhaseHeat } from "@cricket/engine/phase-splits.js";
import { FORMATS } from "@cricket/engine/util.js";
import { matchDateLabel } from "@site/lib/format";
import {
  defaultGroundMatchPhase, genderFilterLabel, GROUND_SMALL, groundGames, GROUND_MATCH_PHASES, groundSummary, MARKET_CHIPS,
  partitionGroundMatches, seriesName, tourDatesAtGround, tourStatusAtGround, venueParts,
  type GenderFilter, type GroundMatchPhase,
} from "@site/lib/ground";
import { fetchVenueWx, groundClock } from "@site/lib/venue-wx";
import { groundMatchFilters } from "@/lib/ground-filters";
import { useStore } from "@/lib/use-store";
import { useMatchColumns } from "@/lib/use-match-columns";
import { groundPath, openFixture, push } from "@/lib/nav";
import { fixturesQuery, linesQuery, liveQuery } from "@/lib/queries";
import { fixtureState, liveMatchFor, type RailItem } from "@/lib/rail";
import { useScreenNow } from "@/lib/use-screen-now";
import { Chips } from "@/ui/chips";
import { Metric } from "@/ui/data-table";
import { EmptyState } from "@/ui/empty-state";
import { FixtureCard } from "@/ui/fixture-card";
import { useScreenInsets } from "@/ui/insets";
import { Appear, Working } from "@/ui/motion";
import { PageHeader } from "@/ui/page-header";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { Press } from "@/ui/press";
import { LineTabs } from "@/ui/line-tabs";
import { TeamBadge } from "@/ui/team-badge";
import { Text } from "@/ui/text";
import { Bleed } from "@/ui/bleed";
import { cap, color, font, num, radius, space, type, fs, surface, rhythm, t, state, icon } from "@/ui/tokens";
import { TabFade } from "@/ui/tab-fade";
import { FactRows, InsightCard, PhaseBars, RangeRow, SplitBar } from "@/ui/insight-cards";
import { MatchMarkets } from "@/ui/match-markets";

/** Past games listed before "Show more": a busy ground has hundreds, and each is a card. */
const PAGE = 8;

/**
 * The site's ground page (`site/src/components/app/fixture-ground.tsx`): the ground and its weather, the series here (when opened from a match), the games played and
 * scheduled there by format and gender, then Markets (match runs, sixes … from the games at this ground). The rules are `site/src/lib/ground.ts`, shared with the site.
 */
export function GroundPage({ venue, fixtureId, from, embedded }: { venue?: string; fixtureId?: string; from?: any; /** Inside the match page\u2019s Ground tab: no header or scroll of its own. */ embedded?: boolean }) {
  const inset = useScreenInsets(false);
  const refresh = useRefresh();
  const stats = useStore(), fixtures = useQuery(fixturesQuery);
  const store: any = stats.data?.store;
  const matchesReady = stats.matchesReady;
  // History at the ground needs matches.json; schedule-only still paints once fixtures are in.
  const g = useMemo(() => (store && matchesReady ? groundGames(store, fixtures.data, venue) : null), [store, matchesReady, fixtures.data, venue]);
  const [fmt, setFmt] = useState(from?.fmt ?? ""), [gender, setGender] = useState<GenderFilter>("");
  const [section, setSection] = useState<"overview" | "matches" | "markets">("overview");
  const filters = useMemo(() => g && groundMatchFilters(g.atGround, fmt, gender), [g, fmt, gender]);
  const name = g?.label || venue || "Ground";
  const { ground, city } = venueParts(name);
  const wx = useQuery({ queryKey: ["venue-wx", name], queryFn: () => fetchVenueWx(name), staleTime: 10 * 60_000, enabled: !!venue });
  const head = embedded ? null : <PageHeader title={venue ? ground : "Ground"} subtitle={venue && city ? city : undefined} />;

  if (!venue) return <PageAtmosphere style={{ paddingTop: inset.top }}>{head}<View style={styles.pad}><EmptyState title="No venue" body="This fixture has no ground listed." /></View></PageAtmosphere>;
  if ((!g && stats.isError) || (fixtures.isError && !fixtures.data)) return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>{head}<View style={[styles.pad, styles.stack]}>
      <EmptyState title="Could not load ground" body="Try again to see the matches and market history." />
      <Press accessibilityRole="button" onPress={() => { void stats.refetch(); void fixtures.refetch(); }} style={styles.more}><Text style={styles.moreText}>Try again</Text></Press>
    </View></PageAtmosphere>
  );
  if (!store || !matchesReady || !g || !filters || fixtures.isLoading) return <PageAtmosphere style={{ paddingTop: inset.top }}>{head}<Working label="Loading…" fill /></PageAtmosphere>;
  if (!g.known) return <PageAtmosphere style={{ paddingTop: inset.top }}>{head}<View style={styles.pad}><EmptyState title="Ground not in data" body={`We could not match “${venue}” to fixtures or stats.`} /></View></PageAtmosphere>;

  const { activeFmt, formats, list, both } = filters;
  const filterRows = (
    <View style={styles.filters}>
      <Chips flush items={formats} value={activeFmt} onChange={setFmt} />
      {both ? <Chips sub flush items={[["", genderFilterLabel("")], ["male", genderFilterLabel("male")], ["female", genderFilterLabel("female")]] as [string, string][]} value={gender} onChange={(g) => setGender(g as GenderFilter)} /> : null}
    </View>
  );
  const none = <View style={styles.pad}><EmptyState compact title="No ground stats yet" body="This ground has fixtures but no past matches in the data." /></View>;
  const overview = g.primary >= 0 ? <GroundStats store={store} venueIndexes={g.venueIndices} fmt={activeFmt} gender={gender} fx={from} /> : none;
  const markets = g.primary >= 0 ? <GroundMarkets store={store} venueIndexes={g.venueIndices} fmt={activeFmt} gender={gender} /> : none;
  const matches = <GroundMatches key={`${activeFmt}|${gender}`} list={embedded && fixtureId ? list.filter((f: any) => f.id !== fixtureId) : list} preferUpcoming={!!fixtureId} />;

  if (embedded) return (
    <View style={styles.embedded}>
      {fixtureId ? (
        <Press scale={1} accessibilityRole="link" accessibilityLabel={`${ground} ground page`} onPress={() => push(groundPath(fixtureId))} style={({ pressed }) => [styles.venueRow, pressed && state.pressed]}>
          <Ionicons name="location-outline" size={icon.md} color={color["muted-foreground"]} />
          <Text style={styles.tourName} numberOfLines={1}>{ground}{city ? <Text style={styles.note}> · {city}</Text> : null}</Text>
          <View style={{ flex: 1 }} />
          {wx.data ? <Text style={styles.note}>{wx.data.temp}°</Text> : null}
          <Ionicons name="chevron-forward" size={icon.sm} color={color["muted-foreground"]} />
        </Press>
      ) : null}
      {filterRows}
      {overview}
      {markets}
      {matches}
    </View>
  );

  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      {head}
      <ScrollView refreshControl={refresh} stickyHeaderIndices={[1]} contentContainerStyle={{ paddingBottom: inset.bottom + space.section, gap: space.stack }} showsVerticalScrollIndicator={false}>
        <View style={[styles.pad, styles.stack, styles.intro]}>
          <View style={styles.hero}>
            <GroundConditions count={g.atGround.length} weather={wx.data} loading={wx.isLoading} unavailable={wx.isError} />
          </View>
          {from && fixtureId ? <TourChip from={from} fixtureId={fixtureId} atGround={g.atGround} /> : null}
        </View>
        <View style={styles.sectionBar}>
          <LineTabs<"overview" | "matches" | "markets"> label="Ground sections" value={section} onChange={setSection} items={[["overview", "Overview"], ["matches", "Matches"], ["markets", "Markets"]]} />
        </View>
        {filterRows}
        <Appear key={section}>{section === "overview" ? overview : section === "markets" ? markets : matches}</Appear>
      </ScrollView>
      <TabFade withTabBar={false} />
    </PageAtmosphere>
  );
}

const num0 = (n: number | null | undefined) => (n == null ? "–" : String(Math.round(n)));
const num1 = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(1));

function useGroundSample(store: any, venueIndexes: number[], fmt: string, gender: GenderFilter) {
  return useMemo(() => selectMatches(store, { fmt: FORMATS.indexOf(fmt), venue: venueIndexes, gender: gender === "female" ? 1 : gender === "male" ? 0 : null }) as number[], [store, venueIndexes, fmt, gender]);
}

/** What the ground does to a match, one question a card (the site's `GroundStats`): who wins, how many runs, in which phase, and from what. */
function GroundStats({ store, venueIndexes, fmt, gender, fx }: { store: any; venueIndexes: number[]; fmt: string; gender: GenderFilter; fx?: any }) {
  const fmtName = FORMATS.includes(fmt) ? fmt : "T20";
  const ms = useGroundSample(store, venueIndexes, fmtName, gender);
  const ready = useMatchColumns(store, ["ov"]);
  const s: any = useMemo(() => (ready ? groundSummary(store, ms, fmtName) : null), [store, ms, fmtName, ready]);
  const phases: any = useMemo(() => (ready ? groundPhaseHeat(store, ms, fmtName, fx) : null), [store, ms, fmtName, fx, ready]);
  if (!ready || !s) return null;
  if (!s.counted) return <View style={styles.pad}><EmptyState compact title="No ground stats yet" body={`No full ${fmtName} matches at this ground for these filters.`} /></View>;
  const hi = s.highestFirst, n = `${s.counted} ${fmtName}`;
  const scale = Math.max(s.firstPct?.p90 ?? 0, s.secondPct?.p90 ?? 0, s.avgFirst ?? 0, s.avgSecond ?? 0) * 1.1 || 1;
  const facts: [string, string][] = [["Fours an innings", num1(s.foursPerInns)], ["Sixes an innings", num1(s.sixesPerInns)]];
  if (s.boundaryRunPct != null) facts.push(["Runs from boundaries", `${num0(s.boundaryRunPct)}%`]);
  facts.push(["Extras a match", num1(s.avgExtras)]);
  return (
    <View style={[styles.pad, { gap: space.stack }]} accessibilityLabel="Ground stats">
      {s.defendWinPct != null && s.chaseWinPct != null ? (
        <InsightCard title="Who wins here" aside={`${s.decided} decided`}>
          <SplitBar a={{ label: "Batting first", pct: s.defendWinPct }} b={{ label: "Chasing", pct: s.chaseWinPct }} />
        </InsightCard>
      ) : null}
      <InsightCard title="Runs an innings" aside={n} note="The green band holds 8 innings in 10; the white mark is the average.">
        {s.avgFirst != null && s.firstPct ? <RangeRow label="1st innings" low={s.firstPct.p10} high={s.firstPct.p90} avg={s.avgFirst} max={scale} /> : null}
        {s.avgSecond != null && s.secondPct ? <RangeRow label="2nd innings" low={s.secondPct.p10} high={s.secondPct.p90} avg={s.avgSecond} max={scale} /> : null}
      </InsightCard>
      {phases?.rows.some((r: any) => r.values.some((v: any) => v != null)) ? (
        <InsightCard title="Runs by phase" aside={n}>
          <PhaseBars cols={phases.cols.map((c: string) => (c === "PP" ? "Powerplay" : c))} rows={phases.rows.map((r: any) => ({ ...r, label: r.label.replace("inns avg", "innings") }))} />
        </InsightCard>
      ) : null}
      <InsightCard title="Highest first innings" aside={n} value={hi ? hi.runs : "—"} unit={hi ? matchDateLabel(hi.date) : undefined}>
        {hi ? <Text style={styles.note}>{hi.a} v {hi.b}</Text> : null}
        <FactRows rows={facts} />
      </InsightCard>
      {s.counted < GROUND_SMALL ? <Text style={styles.warn}>Small sample ({s.counted} matches): treat these with caution.</Text> : null}
    </View>
  );
}

function GroundMarkets({ store, venueIndexes, fmt, gender }: { store: any; venueIndexes: number[]; fmt: string; gender: GenderFilter }) {
  const ms = useGroundSample(store, venueIndexes, FORMATS.includes(fmt) ? fmt : "T20", gender);
  return <View style={styles.pad}><MatchMarkets store={store} ms={ms} fmt={fmt} where="at this ground for these filters" chips={MARKET_CHIPS} /></View>;
}

function GroundConditions({ count, weather, loading, unavailable }: { count: number; weather?: Awaited<ReturnType<typeof fetchVenueWx>>; loading: boolean; unavailable: boolean }) {
  const now = useScreenNow(30_000);
  const local = weather?.timeZone ? groundClock(weather.timeZone, now) : weather?.localTime;
  return (
    <View style={styles.conditions}>
      <View style={styles.metrics}>
        <Metric k="Listed matches">{count}</Metric>
        <Metric k="Temperature" sub={weather?.label || (unavailable ? "Weather unavailable" : undefined)}>{loading ? "…" : weather ? `${weather.temp}°` : "–"}</Metric>
        <Metric k="Local time" sub={weather?.city || undefined}>{loading ? "…" : local || "–"}</Metric>
      </View>
    </View>
  );
}

function GroundMatches({ list, preferUpcoming }: { list: any[]; preferUpcoming?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const scores = useQuery(liveQuery), lines = useQuery(linesQuery);
  const now = useScreenNow(30_000);
  const parts = useMemo(() => partitionGroundMatches(list, now), [list, now]);
  const [phase, setPhase] = useState<GroundMatchPhase>(() => defaultGroundMatchPhase(parts, !!preferUpcoming));
  useEffect(() => {
    setPhase(defaultGroundMatchPhase(partitionGroundMatches(list, Date.now()), !!preferUpcoming));
    setShown(PAGE);
  }, [list, preferUpcoming]);
  useEffect(() => {
    if (!parts[phase].length) {
      const next = defaultGroundMatchPhase(parts, !!preferUpcoming);
      if (next !== phase) setPhase(next);
    }
  }, [parts, phase, preferUpcoming]);
  const active = parts[phase];
  const phaseItems: [GroundMatchPhase, string, number][] = GROUND_MATCH_PHASES.map(([id, label]) => [id, label, parts[id].length]);
  return (
    <View style={[styles.pad, styles.stack, styles.matchSection]}>
      <View style={styles.titleRow}><Text style={styles.h2} accessibilityRole="header">Matches at this ground</Text><Text style={styles.count}>{list.length}</Text></View>
      {!list.length ? (
        <EmptyState compact title="No matches" body="Try another format or gender filter." />
      ) : (
        <>
          <Bleed>
            <LineTabs<GroundMatchPhase>
              label="Match status"
              value={phase}
              onChange={(id) => { setPhase(id); setShown(PAGE); }}
              items={phaseItems}
            />
          </Bleed>
          {!active.length ? (
            <EmptyState
              compact
              title={phase === "resulted" ? "No results yet" : phase === "live" ? "Nothing in play" : "Nothing scheduled"}
              body={phase === "resulted" ? "Completed games at this ground will show here." : phase === "live" ? "Live or started games will show here." : "Upcoming fixtures at this ground will show here."}
            />
          ) : active.slice(0, shown).map((f) => {
            const historical = f.source === "history";
            const match = historical ? null : liveMatchFor(scores.data, lines.data, f);
            const live = match?.start && sameFixture({ match: `${f.a} vs ${f.b}`, start_utc: match.start, fmt: match.fmt }, f) ? match : null;
            const item: RailItem = { fixture: f, state: fixtureState(f, live?.status, now), live, noProps: !historical && !!f.noProps };
            return <View key={f.id || f._key || `${f.a}-${f.b}-${f.start}`} style={styles.match}>
              <Text style={styles.note}>{matchDateLabel(f.start)}</Text>
              <FixtureCard item={item} now={now} link={!historical} />
            </View>;
          })}
          {active.length > shown ? <Press accessibilityRole="button" onPress={() => setShown((n) => n + PAGE)} style={styles.more}>
            <Text style={styles.moreText}>Show more matches · {active.length - shown} left</Text>
          </Press> : null}
        </>
      )}
    </View>
  );
}

/** The series' games at this ground as one row back to the match: crests, dates here, status. */
function TourChip({ from, fixtureId, atGround }: { from: any; fixtureId: string; atGround: any[] }) {
  const now = useScreenNow(30_000);
  const series = seriesName(from);
  const same = useMemo(() => {
    const hits = atGround.filter((f) => seriesName(f) === series);
    return hits.length ? hits : from.start ? [{ ...from, source: "schedule" }] : [];
  }, [atGround, series, from]);
  const status = tourStatusAtGround(same, now), dates = tourDatesAtGround(same);
  const sub = dates ? (same.length > 1 ? `${dates} · ${same.length} here` : dates) : `${from.a} v ${from.b}`;
  const tone = status === "In progress" ? color.miss : color["muted-foreground"];
  return (
    <Press accessibilityRole="link" accessibilityLabel={`Back to ${from.a} v ${from.b}`} onPress={() => openFixture({ id: fixtureId })} style={({ pressed }) => [styles.tour, pressed && state.pressed]}>
      <View style={styles.crests}><TeamBadge name={from.a} size={28} /><View style={{ marginLeft: -8 }}><TeamBadge name={from.b} size={28} /></View></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.tourName} numberOfLines={1}>{series}</Text>
        <Text style={styles.note} numberOfLines={1}>{sub}</Text>
      </View>
      <Text style={[styles.status, { color: tone }]}>{status === "In progress" ? "Live" : status === "Completed" ? "Done" : "Upcoming"}</Text>
      <Ionicons name="chevron-forward" size={icon.sm} color={color["muted-foreground"]} />
    </Press>
  );
}

const styles = StyleSheet.create({
  embedded: { gap: space.stack },
  venueRow: { flexDirection: "row", alignItems: "center", gap: space.snug, minHeight: 48, paddingHorizontal: space.gutter, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  pad: { paddingHorizontal: space.gutter },
  stack: { gap: rhythm.between },
  intro: { paddingTop: space.tight, paddingBottom: space.stack },
  hero: { ...surface.card, padding: space.inset, gap: space.stack },
  sectionBar: { backgroundColor: color.background, paddingVertical: space.hair },
  filters: { paddingHorizontal: space.gutter, gap: space.snug },
  conditions: { gap: space.hair },
  match: { gap: rhythm.within },
  matchSection: { paddingTop: space.stack },
  metrics: { flexDirection: "row" },
  warn: { ...type.footnote, color: color.amber },
  note: { ...type.footnote, color: color["muted-foreground"] },
  tour: { ...surface.card, padding: space.snug, flexDirection: "row", alignItems: "center", gap: space.snug },
  crests: { flexDirection: "row", alignItems: "center" },
  tourName: { ...t.calloutLabel, color: color.foreground },
  status: { ...cap },
  titleRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.snug },
  h2: { ...type.heading, color: color.foreground },
  count: { ...num, fontSize: fs.body, color: color["muted-foreground"] },
  more: { ...surface.card, height: 44, alignItems: "center", justifyContent: "center" },
  moreText: { ...type.callout, color: color.foreground },
});
