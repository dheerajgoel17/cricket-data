/* eslint-disable @typescript-eslint/no-explicit-any */
import { FrostTarget } from "@/ui/frost";
import { useRefresh } from "@/ui/refresh";
import { useMemo, useState, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import Animated from "react-native-reanimated";
import { useLocalSearchParams } from "expo-router";
import { FORMATS } from "@cricket/engine/util.js";
import { selectMatches } from "@cricket/engine/markets.js";
import { useStore } from "@/lib/use-store";
import { useLater } from "@/lib/use-later";
import { Chips, ChipsEdge, filterBar } from "@/ui/chips";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { SquadList } from "@/ui/squad-list";
import { MatchMarkets } from "@/ui/match-markets";
import { TeamOverview, TeamResults } from "@/ui/team-overview";
import { useScreenInsets } from "@/ui/insets";
import { Appear, Working } from "@/ui/motion";
import { PageHeader } from "@/ui/page-header";
import { LineTabs } from "@/ui/line-tabs";
import { StarButton } from "@/ui/star";
import { TeamBadge } from "@/ui/team-badge";
import { PageAtmosphere, useEntityAccent } from "@/ui/page-atmosphere";
import { ChromeScrim, useCollapseOnScroll, useHeaderSubFx, useHeaderTitleFx } from "@/ui/blur-bar";
import { color, font, space, type, rhythm, HEADER_HEIGHT } from "@/ui/tokens";
import { TabFade } from "@/ui/tab-fade";

const HEADER_H = HEADER_HEIGHT;

/** A team, as the site's team page: Overview (next match, record, totals, leaders), Results, Squad and Markets, one format at a time. */
export default function Team() {
  const { idx } = useLocalSearchParams<{ idx: string }>();
  const i = Number(idx);
  const inset = useScreenInsets(false);
  const refresh = useRefresh(inset.top + 56);
  const stats = useStore();
  const store: any = stats.data?.store;
  const matchesReady = stats.matchesReady;
  const known = !!store && Number.isInteger(i) && i >= 0 && i < store.teams.length;
  const bodyReady = useLater(known && matchesReady); // header + loader paint first; the grid and format scan mount as a transition
  const valid = known && matchesReady && bodyReady;
  // the formats it has played (needs matches.json), and the one it has played most: only these are offered, as on the site
  const played = useMemo(() => {
    const c = FORMATS.map(() => 0);
    if (valid && store.M) for (let m = 0; m < store.n; m++) if (store.M.a[m] === i || store.M.b[m] === i) c[store.M.f[m]]++;
    return c;
  }, [store, i, valid]);
  const total = played.reduce((a: number, b: number) => a + b, 0);
  const offered = useMemo(() => FORMATS.filter((_f: string, k: number) => played[k] > 0), [played]);
  const main = played.some((n: number) => n > 0) ? FORMATS[played.indexOf(Math.max(...played))] : "T20";
  const [fmtAsked, setFmt] = useState<string>();
  const fmt = fmtAsked && (!offered.length || offered.includes(fmtAsked)) ? fmtAsked : main;
  const [tab, setTab] = useState("overview");
  const ms: number[] = useMemo(() => (valid && store.M && tab === "markets" ? selectMatches(store, { fmt: FORMATS.indexOf(fmt), team: i, gender: store.genderOfTeam(i), opp: null, venueType: null, since: null, until: null, lastN: 0 }) as number[] : []), [store, valid, tab, fmt, i]);
  const name = known ? store.teamName(i) : "Team";
  const accent = useEntityAccent(known ? store.teams[i].n : null); // only a side with a curated colour themes the page: an invented one looked wrong
  const target = useRef(null);
  const chromePad = inset.top + HEADER_H;
  const { onScroll, y } = useCollapseOnScroll();
  const titleFx = useHeaderTitleFx(y), subFx = useHeaderSubFx(y); // the hero names the team; the bar names it once the hero has scrolled away

  return (
    <PageAtmosphere accent={accent}>
      {stats.isError && !matchesReady ? (
        <View style={{ paddingTop: chromePad }}><ErrorState title="Could not load history" onRetry={() => void stats.refetch()} /></View>
      ) : !store ? (
        <View style={{ paddingTop: chromePad }}><Working label="Loading…" fill /></View>
      ) : !known ? (
        <View style={{ paddingTop: chromePad }}><EmptyState title="Unknown team" body="This team is not in the stats data." /></View>
      ) : !matchesReady || !bodyReady ? (
        <View style={{ paddingTop: chromePad }}><Working label="Loading matches…" fill /></View>
      ) : (
        <FrostTarget ref={target} style={{ flex: 1 }}>
        <Animated.ScrollView refreshControl={refresh} onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[styles.body, { paddingTop: chromePad, paddingBottom: inset.bottom + 24 }]} showsVerticalScrollIndicator={false}>
          {/* Wash underlaps clear PageHeader at rest (player EntityHeroWash twin). */}
          <View
            style={[styles.heroBand, { marginTop: -chromePad, paddingTop: chromePad + space.stack }]}
          >
            <View style={styles.hero}>
              <TeamBadge name={store.teams[i].n} size={56} />
              <View style={styles.heroText}>
                <Text style={styles.name} numberOfLines={2}>{name}</Text>
                <Text style={styles.sub}>{store.teams[i].g ? "Women's cricket" : "Men's cricket"}{played.some((n: number) => n > 0) ? ` · ${total} ${total === 1 ? "match" : "matches"}` : ""}</Text>
              </View>
            </View>
          </View>
          {/* Section tabs and the format bar sit flush (one chrome block, as on Player props); the page gap is only between that block and what it filters. */}
          <View style={styles.bleedRow}>
            <LineTabs items={[["overview", "Overview"], ["results", "Results"], ["squad", "Squad"], ["markets", "Markets"]]} value={tab} onChange={setTab} label="Sections" />
            {offered.length > 1 ? <View style={filterBar.row}><ChipsEdge><Chips flush items={(offered.length ? offered : FORMATS).map((f: string) => [f, f] as [string, string])} value={fmt} onChange={setFmt} /></ChipsEdge></View> : null}
          </View>
          <Appear key={`${tab}|${fmt}`} style={{ gap: rhythm.between }}>
          {tab === "overview" ? (
            <TeamOverview store={store} teamIdx={i} fmt={fmt} onResults={() => setTab("results")} />
          ) : tab === "results" ? (
            <TeamResults store={store} teamIdx={i} fmt={fmt} />
          ) : tab === "squad" ? (
            <SquadList teamIdx={i} fmt={fmt} />
          ) : (
            <MatchMarkets store={store} ms={ms} fmt={fmt} team={i} where="for this side" />
          )}
          </Appear>
        </Animated.ScrollView>
        </FrostTarget>
      )}
      <View style={[styles.chrome, { paddingTop: inset.top }]}>
        <ChromeScrim y={y} target={target} />
        <PageHeader title={name} titleStyle={titleFx} subtitleStyle={subFx} subtitle={known ? (store.teams[i].g ? "Women's cricket" : "Men's cricket") : undefined} right={known ? <StarButton idx={i} kind="team" /> : undefined} />
      </View>
      <TabFade withTabBar={false} />
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  body: { gap: rhythm.between, paddingHorizontal: rhythm.inline },
  heroBand: { marginHorizontal: -space.gutter, paddingHorizontal: space.gutter, paddingBottom: space.snug },
  hero: { flexDirection: "row", alignItems: "center", gap: space.stack },
  bleedRow: { marginHorizontal: -rhythm.inline },
  heroText: { flex: 1, gap: space.hair },
  name: { ...type.display, color: color.foreground },
  sub: { ...type.footnote, color: color["muted-foreground"] },
  chrome: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
});
