/* eslint-disable @typescript-eslint/no-explicit-any */
import { SearchField } from "@/ui/search-field";
import { useDeferredValue, useMemo, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text, TextInput } from "@/ui/text";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { norm } from "@cricket/engine/util.js";
import { dayKey, dayLabel } from "@site/lib/format";
import { useStore } from "@/lib/use-store";
import { playerLabel } from "@/lib/player-label";
import { fixturePath, goBack, push } from "@/lib/nav";
import { fixturesQuery } from "@/lib/queries";
import { parseSavedKey, useRecents } from "@/lib/saved";
import { leaguesOf } from "@/lib/search-leagues";
import { EmptyState } from "@/ui/empty-state";
import { useScreenInsets } from "@/ui/insets";
import { ListRow, Section } from "@/ui/list";
import { PlayerAvatar } from "@/ui/player-avatar";
import { LeagueBadge, TeamBadge } from "@/ui/team-badge";
import { Working } from "@/ui/motion";
import { PageAtmosphere } from "@/ui/page-atmosphere";
import { color, font, space, type, radius, rhythm, w } from "@/ui/tokens";
import { TabFade } from "@/ui/tab-fade";
import { hitSlopFor } from "@/ui/platform";

const GO: [string, string][] = [["Player props", "/props"], ["Fancy lines", "/fancy"], ["Fixtures", "/"], ["Leagues", "/leagues"]];

/** Search players (typo tolerant, the engine's resolver), teams, matches and leagues. Two letters start it; with an empty field it offers the tabs and the players opened lately. */
export default function Search() {
  const inset = useScreenInsets(false);
  const stats = useStore(), fx = useQuery(fixturesQuery);
  const { recents } = useRecents();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [text, setText] = useState(q ?? "");
  const query = useDeferredValue(text);
  const store: any = stats.data?.store, rz: any = stats.data?.rz, names = stats.data?.names;
  const label = (i: number) => playerLabel(store, names, i);

  const found = useMemo(() => {
    const t = query.trim();
    if (!rz || t.length < 2) return null;
    const q = norm(t), now = Date.now(), gap = (f: any) => Math.abs((Date.parse(f.start) || now) - now);
    const team = rz.team(t);
    const games = (fx.data || []).filter((f: any) => f.id && (norm(f.a).includes(q) || norm(f.b).includes(q) || norm(f.series || "").includes(q))).sort((x: any, y: any) => gap(x) - gap(y)).slice(0, 4);
    return {
      matches: games as any[],
      teams: team ? [team] : [],
      players: rz.players(t, {}, 6) as any[],
      leagues: leaguesOf(rz, store, fx.data, t),
      grounds: (rz.venues?.(t, 4) ?? []) as { idx: number; name: string }[],
    };
  }, [query, rz, fx.data, store]);
  const seen = useMemo(() => (store ? recents.map((k) => parseSavedKey(k)).flatMap((k) => (k?.kind === "player" && k.pid ? [store.P.id.indexOf(k.pid) as number] : [])).filter((i) => i >= 0).slice(0, 5) : []), [recents, store]);

  const open = (path: string) => { Keyboard.dismiss(); push(path); };
  const go = (path: string) => { Keyboard.dismiss(); router.navigate(path as never); };
  const none = found && !found.matches.length && !found.teams.length && !found.players.length && !found.leagues.length && !found.grounds.length;
  const team = (i: number) => store.teamName(store.P.tm[i]);

  return (
    <PageAtmosphere style={{ paddingTop: inset.top }}>
      <View style={styles.bar}>
        <SearchField style={styles.fieldFlex} value={text} onChangeText={setText} autoFocus placeholder="Search players, teams, matches" label="Search" />
        <Press accessibilityRole="button" accessibilityLabel="Cancel search" onPress={goBack} hitSlop={hitSlopFor(52, 20)}><Text style={styles.cancel}>Cancel</Text></Press>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.body, { paddingBottom: inset.bottom + 24 }]}>
        {query.trim().length >= 2 && !rz ? (
          <Working label="Loading search…" fill />
        ) : !found ? (
          <>
            {store && seen.length ? (
              <Section title="Recently viewed">
                {seen.map((i, n) => <ListRow key={i} first={n === 0} left={<PlayerAvatar pid={store.P.id[i]} team={team(i)} size={40} name={label(i)} />} title={label(i)} sub={team(i)} onPress={() => open(store.playerPath(i))} />)}
              </Section>
            ) : null}
            <Section title="Go to">
              {GO.map(([label, path], n) => <ListRow key={path} first={n === 0} title={label} onPress={() => go(path)} />)}
            </Section>
          </>
        ) : none ? (
          <EmptyState art="search" title="No matches" body={`No player, team, match, league or ground matches “${query.trim()}”.`} />
        ) : (
          <>
            {found.matches.length ? (
              <Section title="Matches">
                {found.matches.map((f: any, n: number) => <ListRow key={f.id} first={n === 0} left={<TeamBadge name={f.a} size={40} />} title={`${f.a} v ${f.b}`} sub={`${dayLabel(dayKey(f))} · ${f.series || f.fmt || ""}`} onPress={() => open(fixturePath(f.id))} />)}
              </Section>
            ) : null}
            {found.players.length ? (
              <Section title="Players">
                {found.players.map((p: any, n: number) => <ListRow key={p.idx} first={n === 0} left={<PlayerAvatar pid={store.P.id[p.idx]} team={store.teamName(p.team)} size={40} name={label(p.idx)} />} title={label(p.idx)} sub={store.teamName(p.team)} onPress={() => open(store.playerPath(p.idx))} />)}
              </Section>
            ) : null}
            {found.teams.length ? (
              <Section title="Teams">
                {found.teams.map((t: any, n: number) => <ListRow key={t.idx} first={n === 0} left={<TeamBadge name={t.name} size={40} />} title={t.name} sub="Team" onPress={() => open(`/team/${t.idx}`)} />)}
              </Section>
            ) : null}
            {found.grounds.length ? (
              <Section title="Grounds">
                {found.grounds.map((v, n) => <ListRow key={v.idx} first={n === 0} title={v.name} sub="Ground" onPress={() => open(`/venue/${v.idx}`)} />)}
              </Section>
            ) : null}
            {found.leagues.length ? (
              <Section title="Leagues">
                {found.leagues.map((l, n) => <ListRow key={l.e != null ? `e${l.e}` : `k${l.key}`} first={n === 0} left={<LeagueBadge name={l.name} size={40} />} title={l.name} sub={l.e == null ? "Upcoming tournament" : undefined} onPress={() => open(l.e != null ? `/league/${l.e}` : `/league/${encodeURIComponent(l.key ?? "")}`)} />)}
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
      <TabFade withTabBar={false} />
    </PageAtmosphere>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  fieldFlex: { flex: 1 },
  cancel: { ...type.body, color: color.primary },
  body: { gap: rhythm.between, paddingHorizontal: rhythm.inline, paddingTop: rhythm.top },
});
