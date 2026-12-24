/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRefresh } from "@/ui/refresh";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { pc } from "@site/lib/format";
import { useStore } from "@/lib/use-store";
import { useLater } from "@/lib/use-later";
import { fixturesQuery } from "@/lib/queries";
import { leagueData, upcomingLeagues } from "@/lib/league";
import { dayLabel } from "@/lib/format";
import { DataTable } from "@/ui/data-table";
import { EmptyState, ErrorState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { ListRow } from "@/ui/list";
import { Appear, Working } from "@/ui/motion";
import { PageHeader } from "@/ui/page-header";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { LineTabs } from "@/ui/line-tabs";
import { LeagueBadge, TeamBadge } from "@/ui/team-badge";
import { TournamentStats } from "@/ui/tournament-stats";
import { UpcomingLeague } from "@/ui/upcoming-league";
import { color, space, type, radius, surface, rhythm } from "@/ui/tokens";
import { TabFade } from "@/ui/tab-fade";

/** One competition: its season's stats, the summary markets, each side's record and the latest results (the site's `LeaguePage`); a tournament only the
 * schedule has yet shows its fixtures. Its link is an event index, or a fixture series key (`seriesKey`) while the data has no event for it. */
export default function League() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const raw = id ?? "";
  const e = Number(raw);
  const inset = useScreenInsets(false);
  const refresh = useRefresh();
  const stats = useStore();
  const store: any = stats.data?.store;
  const matchesReady = stats.matchesReady;
  const [tab, setTab] = useState("stats");
  const [season, setSeason] = useState("");
  const known = !!store && Number.isInteger(e) && e >= 0 && e < store.events.length;
  // the table work mounts after the first frame (header + loader paint first), as a transition so touches stay live
  const bodyReady = useLater(known && matchesReady);
  const data = useMemo(() => (known && matchesReady && bodyReady ? leagueData(store, e) : null), [store, e, known, matchesReady, bodyReady]);
  const fx = useQuery(fixturesQuery);
  const param = useMemo(() => { try { return decodeURIComponent(raw); } catch { return raw; } }, [raw]);
  // a series key is not an event index: look it up in the schedule (a tournament that has not started)
  const upcoming = useMemo(() => (store && !known && fx.data ? upcomingLeagues(store, fx.data).find((x) => x.key === raw || x.key === param) ?? null : null), [store, known, fx.data, raw, param]);
  const upFixtures = upcoming?.fixtures ?? [];
  const upFirst = upFixtures[0] ? new Date(String(upFixtures[0].start).length > 10 ? upFixtures[0].start : `${upFixtures[0].start}T12:00:00Z`) : null;
  const begun = !!upFirst && upFirst.getTime() <= Date.now();
  const name = known ? store.events[e] : upcoming?.name ?? "Competition";
  const subtitle = data ? `${data.ms.length} matches · ${[...new Set([data.seasons[data.seasons.length - 1], data.seasons[0]])].join("–")}`
    : upcoming ? `${upFixtures.length} ${upFixtures.length === 1 ? "fixture" : "fixtures"}${upFirst ? ` · ${begun ? "started" : "starts"} ${dayLabel(upFirst)}` : ""}` : undefined;

  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      <PageHeader title={name} subtitle={subtitle} />
      {!store ? (
        stats.isError ? <ErrorState title="Could not load history" onRetry={() => void stats.refetch()} /> : <Working label="Loading…" fill />
      ) : known ? (
        stats.isError && !matchesReady ? <ErrorState title="Could not load history" onRetry={() => void stats.refetch()} />
          : !matchesReady || !bodyReady ? <Working label="Loading matches…" fill /> : !data ? <EmptyState title="Unknown competition" body="This competition is not in the stats data." /> : (
          <ScrollView refreshControl={refresh} contentContainerStyle={[styles.body, { paddingBottom: inset.bottom + 24 }]} showsVerticalScrollIndicator={false}>
            <View style={styles.hero}>
              <LeagueBadge name={name} size={56} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.sub}>{data.fmtName} · {data.tt.size} teams</Text>
              </View>
            </View>
            <View style={styles.bleedRow}><LineTabs items={[["stats", "Stats"], ["markets", "Markets"], ["teams", "Teams"], ["results", "Results"]]} value={tab} onChange={setTab} label="Sections" /></View>
            <Appear key={tab} style={{ gap: rhythm.between }}>
            {tab === "stats" ? <TournamentStats eventIdx={e} season={season} onSeason={setSeason} /> : null}
            {tab === "markets" ? (
              <View style={{ gap: space.snug }}>
                <DataTable bleed columns={["Market", "Median", "Mean", "Matches"]} flex={[2, 1, 1, 1]} rows={data.markets.map((m) => [m.label, m.median, m.mean, String(m.n)])} />
                <Text style={styles.note}>{data.fmtName} matches that count for summary markets (void games excluded).</Text>
              </View>
            ) : null}
            {tab === "teams" ? (
              <DataTable bleed columns={["Team", "P", "W", "L", "Win %"]} flex={[2.4, 0.7, 0.7, 0.7, 1]}
                rows={data.teams.map(([t, r]) => [store.teamName(t), String(r.n), String(r.w), String(r.l), pc(r.n ? r.w / r.n : null)])} />
            ) : null}
            {tab === "results" ? (
              <View style={styles.box}>
                {data.results.map((r, n) => (
                  <ListRow key={r.m} first={n === 0} chevron={false} left={<TeamBadge name={r.match.split(" v ")[0]} size={36} />} title={r.match}
                    sub={`${r.date} · ${r.score} · ${r.winner === "–" ? "no result" : `${r.winner} won`}`} />
                ))}
              </View>
            ) : null}
            </Appear>
          </ScrollView>
        )
      ) : fx.isError && !fx.data ? (
        <ErrorState title="Could not load the schedule" onRetry={() => void fx.refetch()} />
      ) : !fx.data ? (
        <Working label="Loading schedule…" fill />
      ) : !upcoming ? (
        <EmptyState title="Unknown competition" body="This competition is not in the stats data or the schedule." />
      ) : (
        <ScrollView refreshControl={refresh} contentContainerStyle={[styles.body, { paddingBottom: inset.bottom + 24 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <LeagueBadge name={name} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.sub}>{upcoming.tag === "live" ? "Under way" : begun ? "Scheduled" : "Upcoming"} · {upFixtures.length} {upFixtures.length === 1 ? "fixture" : "fixtures"}</Text>
              {upFirst ? <Text style={styles.note}>{begun ? "Started" : "Starts"} {dayLabel(upFirst)}</Text> : null}
            </View>
          </View>
          <UpcomingLeague league={upcoming} />
        </ScrollView>
      )}
      <TabFade withTabBar={false} />
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  body: { gap: rhythm.between, paddingHorizontal: rhythm.inline, paddingTop: rhythm.top },
  hero: { flexDirection: "row", alignItems: "center", gap: space.stack },
  bleedRow: { marginHorizontal: -rhythm.inline },
  name: { ...type.title, color: color.foreground },
  sub: { ...type.callout, color: color["muted-foreground"] },
  note: { ...type.footnote, color: color["muted-foreground"] },
  empty: { ...type.callout, color: color["muted-foreground"], padding: space.gutter },
  box: { ...surface.card, overflow: "hidden" },
});
