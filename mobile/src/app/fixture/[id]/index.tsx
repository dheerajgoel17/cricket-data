/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRefresh } from "@/ui/refresh";
import { PausedFold } from "@/ui/paused-fold";
import { Button } from "@/ui/button";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Share, StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import Animated, { runOnJS, useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { router, useIsFocused, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { liveForFixture, scorecardRank, teamKey } from "@cricket/engine/live.js";
import { fixtureBooks, sameFixture } from "@cricket/engine/lines.js";
import { propQuoteRows, quoteHistory, withPropQuotes } from "@cricket/engine/hot-rows.js";
import { modelSide, propStatLabel } from "@cricket/engine/props-view.js";
import { DEFAULTS, SORT_LABEL, WIN_LABEL, activeFilters, clearFilter, enoughHistory, narrow, options, order, type Screener, type Sort, type Win } from "@site/lib/screener";
import { FORMATS } from "@cricket/engine/util.js";
import { matchShareText } from "@cricket/engine/share-text.js";
import { shortVenue } from "@site/lib/format";
import { fixtureHasGround } from "@site/lib/ground";
import { shareFixtureUrl } from "@site/lib/share";
import { SITE_URL } from "@/lib/config";
import type { Row } from "@/lib/hot";
import { dayLabel, localTime, seriesName } from "@/lib/format";
import { fancyMarketPath, goBack, groundPath, push } from "@/lib/nav";
import { linesQuery, liveQuery } from "@/lib/queries";
import { useLiveHot } from "@/lib/live-polling";
import { useFixtureBooks, useSavedInplay } from "@/lib/archive";
import { fixtureState, fixtureStart, liveMatchFor, type RailItem } from "@/lib/rail";
import { useHotView } from "@/lib/use-hot";
import { useScreenNow } from "@/lib/use-screen-now";
import { makeStabilizer } from "@/lib/stable-rows";
import { useLater } from "@/lib/use-later";
import { useStore } from "@/lib/use-store";
import { useScoreMatch } from "@/lib/use-score-match";
import { BlurBar, BlurTargetView, ChromeScrim, useCollapseOnScroll } from "@/ui/blur-bar";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { CapsuleTabs } from "@/ui/capsule";
import { ActiveChip, ChoiceChip, ChoiceRow, Chips, FilterButton, ChipsEdge, filterBar } from "@/ui/chips";
import { LineTabs } from "@/ui/line-tabs";
import { Segmented } from "@/ui/segmented";
import { HScroll } from "@/ui/h-scroll";
import { EmptyState } from "@/ui/empty-state";
import { InfoButton } from "@/ui/info-button";
import { OddEven } from "@/ui/odd-even";
import { Toss } from "@/ui/toss";
import { FixtureInningsCharts } from "@/ui/innings-charts";
import { matchIndexForFixture } from "@cricket/engine/innings-charts.js";
import { useScreenInsets } from "@/ui/insets";
import { MatchAccordions, ScorecardCard } from "@/ui/live-board";
import { MatchFancy } from "@/ui/match-fancy";
import { resolveBookPlayer } from "@site/lib/book-player";
import { savedPropMarkets, savedRows } from "@cricket/engine/inplay-lines.js";
import { SavedInplay } from "@/ui/saved-inplay";
import { TeamBadge } from "@/ui/team-badge";
import { INNINGS_BALLS } from "@site/lib/scorecard-names";
import { MatchHeader, MatchInfoRow } from "@/ui/match-header";
import { MarketPanel } from "@/ui/market-panel";
import { Appear, enter, Working } from "@/ui/motion";
import { PageHeader, RoundButton } from "@/ui/page-header";
import { FilterSection, FilterSheet } from "@/ui/sheet";
import { PropRow } from "@/ui/prop-row";
import { GroundPage } from "@/ui/ground-page";
import { canFollow, MatchBell } from "@/ui/match-bell";
import { FixtureWinProb } from "@/ui/win-prob";
import { MatchPreview } from "@/ui/match-preview";
import { LineMovesStrip } from "@/ui/line-move";
import { abbr } from "@site/lib/format";
import { LINE_PHASES, opensInplay, pickLinePhase, type LinePhase } from "@site/lib/line-phase";
import { partitionPropRows, splitPaused } from "@cricket/engine/inplay-lines.js";
import { color, font, radius, space, type, rhythm, t, icon } from "@/ui/tokens";
import { TabFade } from "@/ui/tab-fade";

/** A match, as on the site's phone page: the match flat on the page (state, sides, kick-off with a live countdown or the score, the pair at the crease, ball by ball, the scorecard), then the page's sections as chips (Props / Match Fancy / Grid / Custom line) with the open one's stat chips and rows under them. */
export default function FixturePage() {
  const { id, tab: tabParam, fm: fmParam, sc: scParam, mw: mwParam, mv: mvParam } = useLocalSearchParams<{ id: string; tab?: string; fm?: string; sc?: string; mw?: string; mv?: string }>();
  // old links opened a market with ?tab=fancy&fm=…; send them to the market page
  useEffect(() => {
    if (fmParam && id) router.replace(fancyMarketPath(id, { fm: Array.isArray(fmParam) ? fmParam[0] : fmParam, sc: scParam, mw: mwParam, mv: mvParam }) as never);
  }, [fmParam, id, scParam, mwParam, mvParam]);
  const inset = useScreenInsets(false);
  const refresh = useRefresh(inset.top + 56);
  const now = useScreenNow(60_000);
  // a match page under another one keeps its data but stops re-rendering on every live poll
  const focused = useIsFocused();
  const lines = useQuery({ ...linesQuery, subscribed: focused }), live = useQuery({ ...liveQuery, subscribed: focused });
  // the schedule's row and the live book file while the match is on or to come; a finished match the feed has let go is read from its permanent archive file
  const { fx: f, doc, archived, isLoading: fxLoading } = useFixtureBooks(id);
  const stats = useStore();
  const scoreMatch = useScoreMatch(f, f ? liveMatchFor(live.data, doc, f) : undefined, stats.data?.store, stats.matchesReady);
  const item: RailItem | null = f ? { fixture: f, state: fixtureState(f, liveForFixture(live.data, f)?.status, now), live: scoreMatch, noProps: false } : null;
  useLiveHot(item?.live?.status === "live");
  const saved = useSavedInplay(f?.id ?? id);
  const final = item?.state === "final";
  const books = useMemo(() => (f ? fixtureBooks(doc, f) : { props: false, fancy: false }), [doc, f]);
  const store: any = stats.data?.store;
  const rz = stats.data?.rz;
  const hasInnings = useMemo(() => !!f && !!store?.M && matchIndexForFixture(store, f) >= 0, [f, store]);
  const known = useMemo(() => {
    const teams: [string, number][] = f ? [[f.a, f.a_ix], [f.b, f.b_ix]] : [];
    return teams.filter(([, i]) => i >= 0);
  }, [f]);
  const tabs = useMemo(() => ([["props", "Props"], ["fancy", "Match Fancy"], ["preview", "Preview"], ["innings", "Innings"], ["ground", "Ground"], ["toss", "Toss"], ["oddeven", "Odd / Even"]] as [string, string][]).filter(([k]) => (k === "props" ? books.props || (!!f && (final && savedRows(saved, [f.a, f.b], "props").length > 0)) : k === "fancy" ? books.fancy || !!saved || (!!f && f.status !== "Completed") : k === "preview" ? known.length > 0 : k === "innings" ? hasInnings : k === "ground" ? !!store && fixtureHasGround(store, f?.venue) : true)), [books, doc, f, final, saved, hasInnings, known.length, store]);
  const [tabAsked, setTab] = useState<string | undefined>(tabParam);
  useEffect(() => { setTab(tabParam); }, [id, tabParam]);
  const tab = tabs.some(([k]) => k === tabAsked) ? tabAsked! : tabs[0][0];
  const scope = useMemo(() => (f && tab === "props" ? { teams: [f.a, f.b] as [string, string], start: f.start, fmt: f.fmt, gender: f.gender, archive: archived } : undefined), [f, tab, archived]);
  const [filters, setFilters] = useState<Screener>(DEFAULTS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState({ win: DEFAULTS.win, sort: DEFAULTS.sort, team: DEFAULTS.team });
  const { rows, isLoading, scoring, error, soFarOf, outOf, matchOf } = useHotView(scope, undefined, archived ? doc : undefined, filters.inns === "all" ? undefined : filters.inns);
  const quoted = useMemo<Row[]>(() => {
    if (!f) return [];
    const resolve = store && rz ? (name: string, sides: string[]) => resolveBookPlayer(name, sides, rz, store, (side) => store.teams.findIndex((t: any) => teamKey(t.n) === teamKey(side))) : null;
    const markets = final ? savedPropMarkets(saved, [f.a, f.b]) : []; // a live market we hold no history for is not listed
    return propQuoteRows(markets, f, store, resolve);
  }, [doc, f, final, rz, saved, store]);
  // a saved quote carries no history of its own: each player's is loaded as it stood going into this match
  const past = useQuery({
    queryKey: ["quote-history", f?.id, filters.inns, quoted.map((r) => [r.idx, r.pid, r.stat, r.inn, r.line, r.opp].join("|")).join()],
    enabled: !!store && !!rz && quoted.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      await store.ready;
      return quoteHistory({ store, rz, rows: quoted, year: String(new Date().getFullYear()), innings: filters.inns === "all" ? null : filters.inns });
    },
  });
  // this match: the same two sides, a Test on any of its days, not the series' next game
  const here = useMemo(() => (f ? withPropQuotes(rows.filter((r) => sameFixture({ match: r.match, start_utc: r.start, fmt: r.fmt }, { a: f.a, b: f.b, start: f.start, fmt: f.fmt })), quoted.map((r, i) => ({ ...r, ...past.data?.[i] }) as Row)) : []), [rows, f, quoted, past.data]);
  const statKeys = useMemo(() => [...new Set(here.map((r) => r.stat))], [here]);
  const stat = statKeys.includes(filters.stat) ? filters.stat : "all";
  const propTeams = useMemo(() => options(here, "team", scope?.teams), [here, scope]);
  const active = activeFilters(filters);
  // the same row object while its side, live state and out state are unchanged, so a score tick does not redraw every PropRow (the Props tab does the same)
  const stabilize = useMemo(() => makeStabilizer<Row, Record<string, unknown>>(), []);
  const ordered = useMemo(() => {
    const { win } = filters;
    const scored = stabilize(here.filter((r) => (stat === "all" || r.stat === stat) && enoughHistory(r, win)),
      (r) => ({ ...modelSide(r[win], r.prior, r.over, r.under), live: matchOf(r)?.status === "live", out: outOf(r) })) as any[];
    // players in scorecard order (crease, bowler now, batting order, bowling order) while the match is on
    const place = scorecardRank(item?.live);
    return order(narrow(scored, filters, scope?.teams), filters, place ? (r: any) => place(r.name) : null);
  }, [here, stat, filters, matchOf, outOf, item?.live, scope, stabilize]);
  const propParts = useMemo(() => partitionPropRows(ordered), [ordered]);
  const hasInplayProps = propParts.inplay.length > 0;
  const [linePhase, setLinePhase] = useState<LinePhase | null>(null);
  const inplaySplit = splitPaused(propParts.inplay, (r: any) => (r.voided ? "void" : soFarOf(r)?.state));
  const seenOpen = useRef(new Set<string>());
  const propPhase = pickLinePhase(hasInplayProps, linePhase, opensInplay(seenOpen.current, String(f?.id), inplaySplit.open.length, propParts.pre.length));
  const shown = propPhase === "inplay" ? inplaySplit.open : propParts.pre;
  const paused: any[] = propPhase === "inplay" ? inplaySplit.paused : [];
  const phaseItems = (hasInplayProps ? LINE_PHASES : [["pre", "Pre-match"] as [LinePhase, string]]) as [string, string][];

  const fmt = f && FORMATS.includes(f.fmt) ? f.fmt : "T20";
  const target = useRef<ComponentRef<typeof View>>(null);
  const [barH, setBarH] = useState(0);
  const { onScroll, y } = useCollapseOnScroll();
  // the section tabs stay reachable: once the strip has scrolled under the header, a copy of it is pinned there
  const scroller = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const sectionsTop = useSharedValue(0);
  const [pinned, setPinned] = useState(false);
  useAnimatedReaction(() => sectionsTop.value > 0 && y.value >= sectionsTop.value - barH, (on, was) => { if (on !== was) runOnJS(setPinned)(on); }, [barH]);
  // no bell once a match is over: there is nothing left to be told
  const bell = !!f && !final && canFollow();
  const share = () => {
    if (!f) return;
    const url = shareFixtureUrl(SITE_URL, f.id);
    const when = f.start.length > 10 ? `${dayLabel(fixtureStart(f), now)}, ${localTime(fixtureStart(f))}` : dayLabel(fixtureStart(f), now);
    void Share.share({ message: matchShareText({ a: f.a, b: f.b, when, venue: shortVenue(f.venue) || f.venue || "", series: seriesName(f), url }) || url, title: `${f.a} v ${f.b}` });
  };
  // Header paints first; props / fancy / grid mount as an interruptible transition (same pattern as tab opens).
  const bodyReady = useLater(!!f && !fxLoading);
  // a match lists a hundred rows and more: mounting them in one go froze the page, so they arrive a screen or two at a time
  const [rowCap, setRowCap] = useState(16);
  useEffect(() => {
    if (!bodyReady || tab !== "props" || rowCap >= ordered.length) return;
    const id = setTimeout(() => setRowCap((n) => n + 16), 150);
    return () => clearTimeout(id);
  }, [bodyReady, tab, rowCap, ordered.length]);

  return (
    <PageAtmosphere>
      <BlurTargetView ref={target} style={styles.root}>
        <Animated.ScrollView ref={scroller} refreshControl={refresh} onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: barH, paddingBottom: inset.bottom + space.section }}>
          {fxLoading ? (
            <Working label="Loading match…" fill />
          ) : !f || !item ? (
            <View style={styles.pad}>
              <EmptyState
                title="Fixture gone"
                body="That match is no longer in the schedule."
                action={<Button variant="secondary" size="sm" label="Back to fixtures" onPress={goBack} />}
              />
            </View>
          ) : (
            <>
              {item.live?.status === "live" ? (
                <View style={styles.scoreShell}>
                  <ScorecardCard
                    match={item.live}
                    teams={known}
                    order={[f.a, f.b]}
                    limitBalls={INNINGS_BALLS[f.fmt || ""]}
                    header={<MatchHeader bare item={item} onGround={store && fixtureHasGround(store, f?.venue) ? () => push(groundPath(f.id)) : undefined} />}
                    info={<MatchInfoRow item={item} />}
                    markets={(scorecard) => <MarketPanel fx={f} match={item.live} scorecard={scorecard} />}
                  />
                </View>
              ) : (
                <Animated.View entering={enter(0)} style={styles.scoreShell}>
                  <MatchInfoRow item={item} />
                  <MatchHeader bare item={item} onGround={store && fixtureHasGround(store, f?.venue) ? () => push(groundPath(f.id)) : undefined} />
                  <MarketPanel fx={f} match={item.live} />
                  {bodyReady ? <MatchAccordions match={item.live} teams={known} limitBalls={INNINGS_BALLS[f.fmt || ""]} /> : null}
                </Animated.View>
              )}
              {!bodyReady ? <Working label="Loading…" /> : null}
              {bodyReady && f ? <LineMovesStrip doc={lines.data} fx={f} /> : null}
              {/* Underline section tabs (site PillGroup sub twin). */}
              {bodyReady ? (
                <View style={styles.sections} onLayout={(e) => { sectionsTop.value = e.nativeEvent.layout.y; }}><LineTabs label="Sections" items={tabs as [string, string][]} value={tab} onChange={setTab} /></View>
              ) : null}
              <Appear key={tab}>
              {!bodyReady ? null : tab === "props" ? (
                <>
                  {ordered.length ? (
                    <View style={filterBar.row}>
                      <View style={filterBar.chips}>
                        {/* one phase is not a choice: the switch appears once there are in-play lines */}
                        {phaseItems.length > 1 ? <Segmented label="Line phase" items={phaseItems} value={propPhase} onChange={(v) => setLinePhase(v as LinePhase)} height={32} /> : null}
                      </View>
                      <FilterButton label={WIN_LABEL[filters.win]} count={active.length} onPress={() => {
                        setDraft({ win: filters.win, sort: filters.sort, team: filters.team });
                        setFiltersOpen(true);
                      }} />
                    </View>
                  ) : null}
                  <View style={filterBar.row}>
                    <ChipsEdge>
                      <CapsuleTabs flush label="Stat" items={[["all", "All props"], ...statKeys.map((k) => [k, propStatLabel(k)] as [string, string])]} value={stat} onChange={(stat) => setFilters((s) => ({ ...s, stat }))} />
                    </ChipsEdge>
                    {!ordered.length ? (
                      <FilterButton label={WIN_LABEL[filters.win]} count={active.length} onPress={() => {
                        setDraft({ win: filters.win, sort: filters.sort, team: filters.team });
                        setFiltersOpen(true);
                      }} />
                    ) : null}
                  </View>
                  {active.length ? (
                    <HScroll contentContainerStyle={filterBar.active} accessibilityLabel="Active filters">
                      {active.map((filter) => <ActiveChip key={filter.key} label={`${filter.label} ${filter.value}`} onClear={() => setFilters((s) => clearFilter(s, filter.key))} />)}
                      <Press accessibilityRole="button" onPress={() => setFilters((s) => ({ ...s, win: DEFAULTS.win, sort: DEFAULTS.sort, team: DEFAULTS.team }))}><Text style={filterBar.clear}>Clear all</Text></Press>
                    </HScroll>
                  ) : null}
                  {isLoading && !ordered.length ? (
                    <Working label="Scoring this match's lines…" caption />
                  ) : error && !here.length ? (
                    <View style={styles.pad}><EmptyState title="Could not score lines" body="Go back and try again." /></View>
                  ) : shown.length || paused.length ? (
                    <View>
                      {shown.slice(0, rowCap).map((r, i) => <PropRow key={[r.pid || r.name, r.line, r.stat, r.fmt, r.start, r.inn, Number(r.quotes.some((q: any) => q.live))].join("|")} r={r} i={i} soFar={r.voided ? { v: 0, state: "void", verdict: null } : soFarOf(r)} out={r.out} linePhase={propPhase} win={filters.win} />)}
                      <PausedFold count={paused.length}>{paused.map((r, i) => <PropRow key={[r.pid || r.name, r.line, r.stat, r.fmt, r.start, r.inn, Number(r.quotes.some((q: any) => q.live))].join("|")} r={r} i={i} soFar={r.voided ? { v: 0, state: "void", verdict: null } : soFarOf(r)} out={r.out} linePhase={propPhase} win={filters.win} />)}</PausedFold>
                      {scoring ? <Working label="Scoring more lines…" more caption /> : null}
                    </View>
                  ) : scoring ? (
                    <Working label="Scoring this match's lines…" caption />
                  ) : (
                    <View style={styles.pad}><EmptyState title={propPhase === "inplay" ? "No in-play lines" : active.length || stat !== "all" ? "No props match these filters" : here.length ? "Not enough history" : "No props yet"} body={propPhase === "inplay" ? "Switch to Pre-match for frozen lines, or wait for live prices." : active.length || stat !== "all" ? "Change a filter to see more props." : here.length ? "Try a different hit-rate window." : "No player props are priced for this match yet."} /></View>
                  )}
                </>
              ) : tab === "fancy" ? (
                <>
                  <View style={[styles.pad, { paddingTop: 0 }]}><MatchFancy key={`${f.id}`} fx={f} teams={known} fmt={fmt} doc={doc} mode="list" /></View>
                  <SavedInplay key={`saved-${f.id}`} doc={saved} sides={[f.a, f.b]} book={doc} />
                </>
              ) : tab === "innings" ? (
                <View style={[styles.pad, { paddingTop: 0 }]}><FixtureInningsCharts key={f.id} fx={f} /></View>
              ) : tab === "ground" ? (
                <View style={{ gap: space.stack }}>
                  {Date.parse(f.start || "") > now ? null : <FixtureWinProb store={store} fx={f} />}
                  <GroundPage key={f.id} venue={f.venue} fixtureId={f.id} from={f} embedded />
                </View>
              ) : tab === "toss" ? (
                <Toss key={f.id} fx={f} doc={doc} />
              ) : tab === "oddeven" ? (
                <OddEven key={f.id} fx={f} />
              ) : tab === "preview" ? (
                <MatchPreview key={f.id} fx={f} teams={known} fmt={fmt} match={item.live} />
              ) : null}
              </Appear>
            </>
          )}
        </Animated.ScrollView>
      </BlurTargetView>

      <View
        style={styles.bar}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          setBarH((prev) => Math.max(prev, h));
        }}
      >
        <ChromeScrim y={y} target={target} />
        <BlurBar merge blurTarget={target} style={{ paddingTop: inset.top }}>
          <PageHeader title={f ? `${f.a} v ${f.b}` : "Match"} subtitle={f ? seriesName(f) : undefined} buttons={bell ? 2 : 1} right={f ? <>{bell ? <MatchBell match={{ id: f.id, start: f.start }} /> : null}<RoundButton label="Share" onPress={share}><Ionicons name="share-outline" size={icon.md} color={color.foreground} /></RoundButton></> : undefined} />
        </BlurBar>
      </View>
      {pinned && bodyReady ? (
        <View style={[styles.pinned, { top: barH }]}>
          {/* a section picked here starts at its top, not wherever the last one was left */}
          <LineTabs label="Sections" items={tabs as [string, string][]} value={tab} onChange={(next) => { scroller.current?.scrollTo({ y: sectionsTop.value - barH, animated: false }); setTab(next); }} />
        </View>
      ) : null}
      {tab === "props" ? (
        <FilterSheet visible={filtersOpen} onClose={() => setFiltersOpen(false)}
          onClear={() => setDraft({ win: DEFAULTS.win, sort: DEFAULTS.sort, team: DEFAULTS.team })}
          onApply={() => { setFilters((s) => ({ ...s, ...draft })); setFiltersOpen(false); }}
        >
          <FilterSection label="Hit-rate window">
            <ChoiceRow>{(Object.keys(WIN_LABEL) as Win[]).map((win) => <ChoiceChip key={win} label={WIN_LABEL[win]} on={draft.win === win} onPress={() => setDraft((d) => ({ ...d, win }))} />)}</ChoiceRow>
          </FilterSection>
          <FilterSection label="Sort">
            <ChoiceRow>{(Object.keys(SORT_LABEL) as Sort[]).map((sort) => <ChoiceChip key={sort} label={SORT_LABEL[sort]} on={draft.sort === sort} onPress={() => setDraft((d) => ({ ...d, sort }))} />)}</ChoiceRow>
          </FilterSection>
          {propTeams.length ? (
            <FilterSection label="Team">
              <ChoiceRow>
                <ChoiceChip label="Any team" on={draft.team === "all"} onPress={() => setDraft((d) => ({ ...d, team: "all" }))} />
                {propTeams.map((team) => <ChoiceChip key={team} label={team} on={draft.team === team} onPress={() => setDraft((d) => ({ ...d, team }))} />)}
              </ChoiceRow>
            </FilterSection>
          ) : null}
        </FilterSheet>
      ) : null}
      <TabFade withTabBar={false} />
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.background },
  bar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
  /** The scoreboard has no fill of its own (it sits on the page); the bottom rule runs full width. */
  scoreShell: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.hairline,
  },
  pad: { paddingHorizontal: space.gutter, paddingTop: space.snug },
  bleed: { marginHorizontal: -space.gutter },
  sections: { paddingTop: space.tight },
  pinned: { position: "absolute", left: 0, right: 0, zIndex: 9, backgroundColor: color.background },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.tight, paddingTop: space.group, paddingBottom: space.snug },
  title: { ...type.heading, color: color.foreground },
  empty: { ...type.callout, color: color["muted-foreground"] },
});
