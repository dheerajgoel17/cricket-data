/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Text } from "@/ui/text";
import { Segmented } from "@/ui/segmented";
import { Chips } from "@/ui/chips";
import { marketQuery, trailQuery } from "@/lib/queries";
import { trailPoints } from "@cricket/engine/inplay-trail.js";
import { lineSeries, oddsViews, pair, type Series, type Tone } from "@/lib/market";
import { heldAt } from "@cricket/engine/smooth-line.js";
import { fmtOdds, sessionShown, withNow } from "@cricket/engine/market-series.js";
import { LinePlot } from "@/ui/line-plot";
import { cap, color, d, dStrong, figure, fs, metric, space, surface } from "@/ui/tokens";

const TONE: Record<Tone, string> = { back: color.primary, lay: color.miss, low: color.primary, high: color.amber };
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/** Odds and line movement: the figure big above the one line chart (`LinePlot`), the time of the moment read, and for two lines a stat row. */
function MoveChart({ series, decimals = 2, title, label, controls }: { series: Series[]; decimals?: number; title: string; label: string; controls?: React.ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const plot = useMemo(() => series.map((s) => ({ id: s.id, color: TONE[s.tone], points: s.points })), [series]);
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y)), t1 = Math.max(...all.map((p) => p.t));
  const fmt = (v: number) => v.toFixed(decimals);
  const shown = (s: Series) => (at == null ? s.points.at(-1)!.y : heldAt(s.points, at));
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  return (
    <View style={styles.card}>
      {controls ? <View style={styles.controls}>{controls}</View> : null}
      <View style={styles.head}>
        <Text style={styles.cap} numberOfLines={1}>{title}</Text>
        <Text style={styles.time}>{at == null ? `Now · ${clock(t1)}` : clock(at)}</Text>
      </View>
      {series.length === 1 ? <Text style={[styles.big, { color: TONE[series[0].tone] }]}>{fmt(shown(series[0]))}</Text> : null}
      <View style={styles.plot}><LinePlot series={plot} rails={[lo, hi]} at={at} onAt={setAt} label={`${label}: ${summary}`} /></View>
      {series.length > 1 ? (
        <View style={styles.stats}>
          {series.map((s, i) => (
            <View key={s.id} style={[styles.stat, i > 0 && styles.statRule]}>
              <Text style={styles.cap} numberOfLines={1}>{s.label}</Text>
              <Text style={[styles.metric, { color: TONE[s.tone] }]}>{fmt(shown(s))}</Text>
            </View>
          ))}
        </View>
      ) : <View style={{ height: space.snug }} />}
    </View>
  );
}

/** What is on offer now, as the source writes it: the favourite's back and lay (2-way), or home / Draw / away back and lay (`match3`, Test/FC), plus the session / run line with the overs it is for. Raw figures. */
export function OddsStrip({ markets }: { markets: any }) {
  if (!markets) return null;
  const m3 = Array.isArray(markets.match3) && markets.match3.length === 3 ? markets.match3 : null;
  const m = markets.match, session = pair(markets.session), lambi = pair(markets.lambi);
  const odds = (v: number | null | undefined, raw: string | undefined) => (v != null ? fmtOdds(v) : raw || "–");
  const cell = (k: string, v: string) => <View key={k} style={styles.cell}><Text style={styles.cap}>{k}</Text><Text style={styles.cellFig}>{v}</Text></View>;
  const three = (r: any) => (
    <View key={r.id} style={styles.cell}>
      <Text style={styles.cap}>{r.abbr || r.name}</Text>
      <View style={styles.pair}>
        <Text style={[styles.cellFig, { color: color.primary }]}>{odds(r.back, r.back_raw)}</Text>
        <Text style={[styles.cellFig, { color: color.miss }]}>{odds(r.lay, r.lay_raw)}</Text>
      </View>
    </View>
  );
  const cells = [
    ...(m3 ? m3.map(three) : m ? [cell(`${markets.fav?.abbr || markets.fav?.name || "Fav"} back`, odds(m.back, m.back_raw)), cell("Lay", odds(m.lay, m.lay_raw))] : []),
    ...(session ? [cell(`Session${markets.session_overs ? ` · ${markets.session_overs} ov` : ""}`, session)] : []),
    ...(lambi ? [cell(`Run line${markets.lambi_overs ? ` · ${markets.lambi_overs} ov` : ""}`, lambi)] : []),
  ];
  return cells.length ? <View style={styles.strip} accessibilityLabel="Match odds and lines on offer">{cells}</View> : null;
}

function OddsGraph({ points, teams, fallback, fmt }: { points: any[]; teams: any[]; fallback: [string, string]; fmt?: string }) {
  const o = useMemo(() => oddsViews(points, teams, fallback, fmt), [points, teams, fallback, fmt]);
  const [pick, setPick] = useState("");
  const view = o.views[pick] ? pick : o.home;
  const series = o.views[view];
  const items: [string, string][] = [["a", o.names[0]], ["b", o.names[1]], ["both", "Both"]];
  return (
    <MoveChart series={series} title={o.title || (view === "both" || !o.switchable ? "Back odds" : `${series[0].label} · back odds`)} label={view === "both" ? "Match odds movement, both sides back" : "Match odds movement"}
      controls={o.switchable ? <Segmented label="Side" items={items} value={view} onChange={setPick} height={32} /> : undefined} />
  );
}

export type TrailPick = { id?: string; player?: string; stat?: string };

/** One in-play market's line since it first appeared (`/api/trail`), held up to now while the match is on. Nothing when it has no history. */
export function LineTrail({ a, b, start, live, pick, title = "In-play line", style }: { a: string; b: string; start: string; live: boolean; pick: TrailPick; title?: string; style?: object }) {
  const q = useQuery(trailQuery(a, b, start, live));
  const series = useMemo<Series[]>(() => {
    const points: Series["points"] = trailPoints(q.data, pick);
    const last = points[points.length - 1];
    if (!last) return [];
    return [{ id: "line", label: "Line", tone: "back", points: live && q.dataUpdatedAt > last.t ? [...points, { t: q.dataUpdatedAt, y: last.y }] : points }];
  }, [q.data, q.dataUpdatedAt, live, pick.id, pick.player, pick.stat]); // eslint-disable-line react-hooks/exhaustive-deps
  return series.length ? <View style={style}><MoveChart series={series} decimals={1} title={title} label={`${title} movement`} /></View> : null;
}

/**
 * Under the scoreboard on the fixture page: what is on offer now, then match odds and each session / run line as line graphs (the source's own prices, logged when they change).
 * Nothing when the match has no logged prices.
 */
export function MarketPanel({ fx, match }: { fx: any; match: any }) {
  const names = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = names.length === 2 ? names : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const q = useQuery(marketQuery(a, b, start, match?.status === "live"));
  const data = useMemo(() => withNow(q.data, match, q.dataUpdatedAt), [q.data, q.dataUpdatedAt, match]);
  const lines = useMemo(() => {
    const named = (list: any[], id: string, name: string) => (list || []).map((g: any) => ({ id: `${id}${g.inn}-${g.overs}`, name: `${name} ${g.overs} ov${g.inn > 1 ? ` · inn ${g.inn}` : ""}`, g }));
    return [...named(data?.session, "s", "Session"), ...named(data?.lambi, "l", "Run line")];
  }, [data]);
  const [pick, setPick] = useState("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = sessionShown(match?.markets || null, q.data?.session); // the stored groups, not `data`: that holds a line up to now, which would never let a suspended one age
  const fallback = useMemo<[string, string]>(() => [a, b], [a, b]);
  if (!hasOdds && !lines.length && !now) return null;
  return (
    <View style={styles.panel} accessibilityLabel="Match odds and line movement">
      <OddsStrip markets={now} />
      {hasOdds ? <OddsGraph points={data.match} teams={match?.teams || []} fallback={fallback} fmt={fx?.fmt || match?.fmt} /> : null}
      {chosen ? <MoveChart series={lineSeries(chosen.g)} decimals={0} title={chosen.name} label={`${chosen.name} movement`}
        controls={lines.length > 1 ? <Chips sub items={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} /> : undefined} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  strip: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: space.stack, rowGap: space.snug, paddingVertical: space.snug },
  cell: { gap: 2 },
  pair: { flexDirection: "row", alignItems: "baseline", gap: space.snug },
  cellFig: { ...figure, color: color.foreground },
  card: { ...surface.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline, overflow: "hidden", paddingTop: space.gutter },
  controls: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.snug, paddingHorizontal: space.gutter },
  cap: { ...cap, color: color["muted-foreground"] },
  time: { ...d.caption, color: color["muted-foreground"] },
  big: { ...dStrong.title, fontSize: fs.display, lineHeight: fs.display + 4, paddingHorizontal: space.gutter },
  plot: { marginHorizontal: space.gutter, marginTop: space.snug },
  stats: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, marginTop: space.snug, paddingVertical: space.snug },
  stat: { flex: 1, gap: 2, paddingHorizontal: space.gutter },
  statRule: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  metric,
});
