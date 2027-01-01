/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as Localization from "expo-localization";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { broadcastersFor } from "@cricket/engine/broadcasters.js";
import { lineupRuleNotice } from "@cricket/engine/competition-rules.js";
import { teamForm } from "@cricket/engine/form.js";
import { teamKey } from "@cricket/engine/live.js";
import { matchSquads, squadProfileIndex } from "@cricket/engine/preview.js";
import { formatTemp, formatWind } from "@cricket/engine/units.js";
import { FORMATS } from "@cricket/engine/util.js";
import { teamColor, teamColors } from "@site/lib/team-colors";
import { shortDate } from "@site/lib/format";
import { matchNewsQuery } from "@/lib/queries";
import { push } from "@/lib/nav";
import { useStore } from "@/lib/use-store";
import { teamTint } from "@/lib/team-tint";
import { Accordion } from "@/ui/accordion";
import { Chips } from "@/ui/chips";
import { EmptyState } from "@/ui/empty-state";
import { PlayerFace } from "@/ui/player-avatar";
import { Press } from "@/ui/press";
import { FormChips, FormGames } from "@/ui/recent-form";
import { StatusLabel } from "@/ui/status-label";
import { TeamBadge } from "@/ui/team-badge";
import { Text } from "@/ui/text";
import { Working } from "@/ui/motion";
import { color, icon, num, radius, rhythm, space, t, type } from "@/ui/tokens";

const SOFT: Record<string, string> = { out: "Out", injured: "Injured", doubtful: "Doubtful", rested: "Rested", returns: "Returns", named: "Named" };
const KIND_LABEL: Record<string, string> = { availability: "Availability", squad: "Squad", preview: "Preview" };
const ROLE_LABEL: Record<string, string> = { bat: "Batter", bowl: "Bowler", ar: "All Rounder", wk: "WK" };

const newsWhen = (raw: string) => {
  const iso = /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "";
  if (iso) return shortDate(iso);
  const at = Date.parse(raw);
  return Number.isFinite(at) ? shortDate(new Date(at).toISOString().slice(0, 10)) : raw;
};

/** Opens a page inside the app (Custom Tabs on Android, Safari view on iOS), so back returns to the match. */
const open = (url: string) => { void WebBrowser.openBrowserAsync(url, { toolbarColor: color.background }); };

function Head({ title }: { title: string }) {
  return <Text style={styles.heading} accessibilityRole="header">{title}</Text>;
}

/** Head-to-head wins with a two-colour split, in the sides' club colours. */
function H2h({ rows, a, b }: { rows: any[]; a: string; b: string }) {
  const of = (name: string) => rows.find((r) => r.key === teamKey(name) || teamKey(r.team) === teamKey(name));
  const x = of(a), y = of(b);
  if (!x && !y) return null;
  const [ca, cb] = (teamColor(a) === teamColor(b) ? teamColors(a, b) : [teamColor(a), teamColor(b)]).map((c) => teamTint(c, 1));
  const aw = x?.wins ?? 0, bw = y?.wins ?? 0;
  return (
    <View style={styles.h2h} accessible accessibilityLabel={`Head to head: ${a} ${aw} wins, ${b} ${bw} wins`}>
      <View style={styles.h2hRow}>
        <TeamBadge name={a} size={24} />
        <Text style={[styles.name, styles.fill]} numberOfLines={1}>{a}</Text>
        <Text style={styles.score}>{aw}</Text>
        <Text style={styles.meta}>–</Text>
        <Text style={styles.score}>{bw}</Text>
        <Text style={[styles.name, styles.fill, styles.right]} numberOfLines={1}>{b}</Text>
        <TeamBadge name={b} size={24} />
      </View>
      {aw + bw > 0 ? (
        <View style={styles.split}>
          <View style={{ flex: aw, backgroundColor: ca }} />
          <View style={{ flex: bw, backgroundColor: cb }} />
        </View>
      ) : null}
    </View>
  );
}

/** The fixture's Preview tab, twin of the site's `MatchPreview`: where to watch and the weather, team form, head to head, squads, playing conditions and press. */
export function MatchPreview({ fx, teams, fmt, match }: { fx: any; teams: [string, number][]; fmt: string; match: any }) {
  const stats = useStore().data;
  const store = stats?.store, identity = stats?.identity, names = stats?.names;
  const rule = lineupRuleNotice(fx);
  const country = Localization.getLocales()[0]?.regionCode ?? "";
  const squads = useMemo<any[]>(() => (match?.squads?.length ? match.squads : matchSquads(match)) || [], [match]);
  const [side, setSide] = useState(""), [kind, setKind] = useState("all");
  const news = useQuery(matchNewsQuery(fx.a || "", fx.b || "", fx.series || ""));

  const forms = useMemo(() => (store ? teams.map(([name, i]) => {
    const sheet = (match?.sheetForm || []).find((s: any) => s.key === teamKey(name) || teamKey(s.team) === teamKey(name));
    const games = teamForm(store, i, FORMATS.indexOf(fmt), 5);
    return { name, idx: i, games, results: (sheet?.results?.length ? sheet.results : games.map((g: any) => g.result)) as string[] };
  }) : []), [store, teams, fmt, match?.sheetForm]);

  const channels = useMemo(() => (broadcastersFor(match?.broadcast, country) as any[]).filter((c) => /^https:\/\//.test(c.url || "")), [match?.broadcast, country]);
  const w = match?.weather;
  const temp = w?.temp ? formatTemp(w.temp, country) : "";
  const weather = [w?.summary, w?.wind ? `${formatWind(w.wind, country)} wind` : "", w?.rain ? `${w.rain} rain` : ""].filter(Boolean).join(" · ");

  const active = teams.some(([n]) => n === side) ? side : teams[0]?.[0] || "";
  const squad = squads.find((s) => s.key === teamKey(active) || teamKey(s.team) === teamKey(active));
  const rows: any[] = squad?.players?.length && (squad.kind === "confirmed" || squad.kind === "named") ? squad.players : [];
  const gender = fx.gender === "female" ? 1 : fx.gender === "male" ? 0 : undefined;

  const byKind: Record<string, any[]> = news.data?.byKind || {};
  const all: any[] = news.data?.items || [];
  const kinds = [["all", "All"], ...(["availability", "squad", "preview"] as const).filter((k) => byKind[k]?.length).map((k) => [k, KIND_LABEL[k]])] as [string, string][];
  const chosen = kinds.some(([k]) => k === kind) ? kind : "all";
  const press = (chosen === "all" ? all : byKind[chosen] || []).slice(0, 8);

  return (
    <View style={styles.page}>
      {channels.length || temp ? (
        <View style={styles.watch}>
          {channels.length ? <Ionicons name="tv-outline" size={icon.md} color={color["muted-foreground"]} accessibilityLabel="Where to watch" /> : null}
          <View style={styles.channels}>
            {channels.map((c) => (
              <Press key={c.id} onPress={() => open(c.url)} accessibilityRole="link" hitSlop={12}><Text style={styles.link}>{c.name}</Text></Press>
            ))}
          </View>
          {temp ? (
            <View style={styles.temp} accessible accessibilityLabel={`Weather ${temp}${weather ? `, ${weather}` : ""}`}>
              <Ionicons name={/rain|shower|storm|drizzle|cloud|overcast|fog|mist/i.test(w?.summary || "") ? "cloud-outline" : "sunny-outline"} size={icon.sm} color={color["muted-foreground"]} />
              <Text style={styles.meta}>{temp}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {!store ? <Working label="Loading form…" /> : forms.some((f) => f.results.length || f.games.length) ? (
        <View>
          <Head title="Team form" />
          {forms.map((f) => (
            <Accordion key={f.idx} flush title={f.name} right={f.results.length ? <FormChips compact results={f.results.slice(-5)} /> : <Text style={styles.meta}>No {fmt} results</Text>}>
              <FormGames games={f.games} store={store} team={f.idx} inset />
            </Accordion>
          ))}
        </View>
      ) : null}

      {teams.length === 2 && match?.sheetH2h?.length ? (
        <View><Head title="Head to head" /><H2h rows={match.sheetH2h} a={teams[0][0]} b={teams[1][0]} /></View>
      ) : null}

      {teams.length ? (
        <View>
          <Head title={squad?.kind === "confirmed" ? "Playing XI" : "Squad"} />
          {teams.length > 1 ? <Chips sub items={teams.map(([n]) => [n, n] as [string, string])} value={active} onChange={setSide} /> : null}
          {!rows.length ? <Text style={[styles.meta, styles.pad]}>XI not announced yet, and no named match squad from the live source.</Text> : rows.map((p, i) => {
            const idx = store ? squadProfileIndex(store, p, identity!, gender, names) : null;
            const pid = idx != null ? store!.P.id[idx] : "";
            return (
              <Press key={`${p.id || p.name}-${i}`} scale={1} disabled={idx == null} onPress={() => push(store.playerPath(idx!))} accessibilityRole={idx == null ? undefined : "link"} style={[styles.player, i > 0 && styles.sep]}>
                <PlayerFace pid={pid} size={36} />
                <View style={styles.fill}>
                  <Text style={styles.name} numberOfLines={1}>{p.name || "–"}</Text>
                  {p.role ? <Text style={styles.meta} numberOfLines={1}>{ROLE_LABEL[p.role] || p.role}</Text> : null}
                </View>
                {idx != null ? <Ionicons name="chevron-forward" size={icon.sm} color={color["muted-foreground"]} /> : null}
              </Press>
            );
          })}
        </View>
      ) : null}

      {rule ? (
        <View>
          <Head title="Playing conditions" />
          <Press scale={1} onPress={() => open(rule.source)} accessibilityRole="link" style={styles.pad}>
            <Text style={styles.name}>{rule.title}</Text>
            <Text style={styles.meta}>{rule.text} Read the official rule ↗</Text>
          </Press>
        </View>
      ) : null}

      <View>
        <Head title="Press" />
        {news.isLoading ? <Working label="Reading the news…" /> : news.data?.error === "news search is off" ? (
          <EmptyState compact title="News isn’t available" body="The fixture news feed isn’t configured." />
        ) : !all.length && (news.isError || !news.data || news.data.warning) ? (
          <EmptyState compact title="News temporarily unavailable" body="The feed couldn’t be reached. Try again later." />
        ) : !all.length ? (
          <EmptyState compact title="No recent hits" body="Nothing matched these sides in the latest search window." />
        ) : (
          <>
            {kinds.length > 1 ? <Chips sub items={kinds} value={chosen} onChange={setKind} /> : null}
            {press.map((it, i) => (
              <Press key={it.url} scale={1} onPress={() => open(it.url)} accessibilityRole="link" style={[styles.news, i > 0 && styles.sep]}>
                <View style={styles.fill}>
                  <Text style={styles.name} numberOfLines={2}>{it.title}</Text>
                  <View style={styles.newsMeta}>
                    {it.published ? <Text style={styles.meta}>{newsWhen(it.published)}</Text> : null}
                    {SOFT[it.softTag] ? <StatusLabel tone="session" surface="outline">{SOFT[it.softTag]}</StatusLabel> : null}
                  </View>
                </View>
                {/^https:\/\//.test(it.image || "") ? <Image source={it.image} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" recyclingKey={it.url} /> : <Ionicons name="open-outline" size={icon.sm} color={color["muted-foreground"]} />}
              </Press>
            ))}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: rhythm.section, paddingTop: space.snug },
  heading: { ...type.heading, color: color.foreground, paddingHorizontal: space.gutter, paddingBottom: space.snug },
  pad: { paddingHorizontal: space.gutter },
  fill: { flex: 1, minWidth: 0 },
  right: { textAlign: "right" },
  name: { ...t.calloutLabel, color: color.foreground },
  meta: { ...type.footnote, color: color["muted-foreground"] },
  link: { ...t.calloutStrong, color: color.primary },
  score: { ...type.title, ...num, color: color.foreground },
  watch: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  channels: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: space.gutter, rowGap: space.snug },
  temp: { flexDirection: "row", alignItems: "center", gap: space.hair },
  h2h: { paddingHorizontal: space.gutter, gap: space.snug },
  h2hRow: { flexDirection: "row", alignItems: "center", gap: space.snug },
  split: { flexDirection: "row", height: 6, gap: 2, borderRadius: 3, overflow: "hidden", backgroundColor: color.muted },
  player: { flexDirection: "row", alignItems: "center", gap: space.snug, minHeight: 56, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  news: { flexDirection: "row", alignItems: "center", gap: space.stack, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  newsMeta: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingTop: space.hair },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
});
