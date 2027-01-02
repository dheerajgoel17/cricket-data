/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { MATCH_MARKETS, marketReport, topBatters } from "@cricket/engine/markets.js";
import { odds, pc } from "@site/lib/format";
import { MARKET_CHIPS } from "@site/lib/ground";
import { push } from "@/lib/nav";
import { Chips } from "@/ui/chips";
import { EmptyState } from "@/ui/empty-state";
import { LineBars } from "@/ui/insight-cards";
import { PlayerAvatar } from "@/ui/player-avatar";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, num, space, t, tint, type } from "@/ui/tokens";

/** More bars than this and each is thinner than its gap. */
const BARS = 40;
export const TEAM_MARKET_CHIPS: [string, string][] = [...MARKET_CHIPS, ["match_30s", "30s"], ["max_conceded", "Most conceded by a bowler"]];

/**
 * The match market explorer of the team and ground pages, twin of the site's `MatchMarkets`: market chips, Typical / Average / Low-high, one bar per match, over / under at the line, the line ladder.
 * `ms` is the page's own sample (one format). `team`: top batter means that side's innings when it batted first; without it, the whole match.
 */
export function MatchMarkets({ store, ms, fmt, team, where, chips = TEAM_MARKET_CHIPS }: { store: any; ms: number[]; fmt: string; team?: number; where: string; chips?: [string, string][] }) {
  const [market, setMarket] = useState("match_runs");
  const [picked, setPicked] = useState<{ key: string; line: number }>();
  const isTop = market === "top_batter";
  const rep: any = useMemo(() => (isTop || !ms.length ? null : (marketReport as any)(store, ms, market)), [store, ms, market, isTop]);
  const tops: any = useMemo(() => (isTop && ms.length ? topBatters(store, ms, (team == null ? { scope: "match" } : { team, scope: "team" }) as any) : null), [store, ms, isTop, team]);
  const ladder: any[] = rep?.ladder?.filter((l: any) => l.n) || [];
  const key = `${fmt}|${market}`;
  const line: number | null = (picked?.key === key ? picked.line : null) ?? ladder[Math.floor(ladder.length / 2)]?.line ?? ladder[0]?.line ?? null;
  const s = rep?.summary;
  const at = ladder.find((l) => l.line === line);
  const max = tops ? Math.max(...tops.rows.map((x: any) => x.pSole), 0.0001) : 1;
  const figure = (label: string, value: string) => (
    <View key={label} style={styles.figure}><Text style={styles.meta}>{label}</Text><Text style={styles.metric}>{value}</Text></View>
  );

  return (
    <View style={{ gap: space.stack }}>
      <View style={styles.bleed}><Chips sub items={chips} value={market} onChange={setMarket} /></View>
      {!ms.length ? (
        <EmptyState compact title="No matches" body={`Nothing in ${fmt} ${where}.`} />
      ) : isTop && tops ? (
        <View style={styles.bleed}>
          <Text style={[styles.meta, styles.pad]}>{team == null ? "Highest score in the match" : "Highest score for the side, batting first"} · {tops.n} {fmt}</Text>
          {tops.rows.map((r: any) => (
            <Press key={r.player} scale={1} onPress={() => push(store.playerPath(r.player))} accessibilityRole="link" accessibilityLabel={`${r.name}, ${(r.pSole * 100).toFixed(1)}%`} style={styles.top}>
              <View pointerEvents="none" style={[styles.share, { width: `${(r.pSole / max) * 100}%` }]} />
              <PlayerAvatar pid={store.P.id[r.player]} size={32} name={r.name} />
              <View style={styles.fill}>
                <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
                <Text style={styles.meta}>{r.sole} sole{r.tied ? ` + ${r.tied} tied` : ""} of {tops.n}</Text>
              </View>
              <View style={styles.end}>
                <Text style={[styles.name, num, { color: color.primary }]}>{(r.pSole * 100).toFixed(1)}%</Text>
                <Text style={styles.meta}>fair {odds(r.fairSole)}</Text>
              </View>
            </Press>
          ))}
          {!tops.rows.length ? <Text style={[styles.meta, styles.pad]}>Not enough matches.</Text> : null}
        </View>
      ) : rep && s && line != null && at ? (
        <>
          <View style={styles.row}>
            <Text style={styles.name}>{(MATCH_MARKETS as any)[market]?.label || market}</Text>
            <Text style={styles.meta}>{rep.n} matches · void excluded</Text>
          </View>
          <View style={styles.figures}>
            {figure("Typical", String(s.median))}
            {figure("Average", s.mean == null ? "—" : s.mean.toFixed(1))}
            {figure("Low–high", s.min == null || s.max == null ? "—" : `${s.min}–${s.max}`)}
          </View>
          <LineBars values={rep.values.slice(-BARS)} line={line} />
          {rep.n > BARS ? <Text style={styles.meta}>Bars show the last {BARS}; the figures use all {rep.n}.</Text> : null}
          <View style={styles.figures}>
            {(["over", "under"] as const).map((side) => {
              const p: number | null = at[side === "over" ? "pOver" : "pUnder"] ?? null;
              return (
                <View key={side} style={styles.side}>
                  <Text style={styles.meta}>{side === "over" ? "Over" : "Under"} {line}</Text>
                  <Text style={[styles.metric, side === "over" && { color: color.primary }]}>{p == null ? "—" : `${(p * 100).toFixed(1)}%`}</Text>
                  <Text style={styles.meta}>{at[side] != null ? `${at[side]} of ${rep.n}` : "—"} · fair {odds(at[side === "over" ? "fairOver" : "fairUnder"])}</Text>
                </View>
              );
            })}
          </View>
          {rep.n < 10 ? <Text style={[styles.meta, { color: color.amber }]}>Small sample ({rep.n} matches): treat these with caution.</Text> : null}
          <View style={styles.bleed} accessibilityLabel="Line ladder">
            <View style={styles.ladder}>{["Line", "Over", "Under"].map((h, i) => <Text key={h} style={[styles.meta, styles.fill, i > 0 && styles.right]}>{h}</Text>)}</View>
            {ladder.map((l) => (
              <Press key={l.line} scale={1} onPress={() => { void Haptics.selectionAsync(); setPicked({ key, line: l.line }); }} accessibilityRole="button" accessibilityState={{ selected: l.line === line }} style={[styles.ladder, styles.sep, l.line === line && styles.selected]}>
                <Text style={[styles.name, num, styles.fill]}>{l.line}</Text>
                <Text style={[styles.name, num, styles.fill, styles.right, { color: color.primary }]}>{pc(l.pOver)} <Text style={styles.meta}>{odds(l.fairOver)}</Text></Text>
                <Text style={[styles.name, num, styles.fill, styles.right]}>{pc(l.pUnder)} <Text style={styles.meta}>{odds(l.fairUnder)}</Text></Text>
              </Press>
            ))}
          </View>
        </>
      ) : (
        <EmptyState compact title="No sample" body={`Not enough ${fmt} matches for this market.`} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -space.gutter },
  pad: { paddingHorizontal: space.gutter, paddingVertical: space.snug },
  row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.snug },
  meta: { ...type.footnote, color: color["muted-foreground"] },
  name: { ...t.bodyLabel, color: color.foreground },
  metric: { ...type.title, ...num, color: color.foreground },
  figures: { flexDirection: "row", gap: space.snug },
  figure: { flex: 1, gap: space.hair },
  side: { flex: 1, gap: space.tight, paddingTop: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  top: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  share: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: tint.primary(0.1) },
  fill: { flex: 1, minWidth: 0 },
  end: { alignItems: "flex-end" },
  right: { textAlign: "right" },
  ladder: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: space.gutter },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  selected: { backgroundColor: tint.row },
});
