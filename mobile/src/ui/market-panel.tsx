/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useQuery } from "@tanstack/react-query";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { ClipPath, Defs, Line, Path, Rect, Circle } from "react-native-svg";
import { Text } from "@/ui/text";
import { Segmented } from "@/ui/segmented";
import { Chips } from "@/ui/chips";
import { easeOutCubic } from "@/ui/curves";
import { marketQuery } from "@/lib/queries";
import { lineSeries, oddsViews, pair, stepPath, timeAt, valueAt, type Series, type Tone } from "@/lib/market";
import { cap, color, d, dStrong, figure, fs, metric, space, surface, tint, duration } from "@/ui/tokens";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const TONE: Record<Tone, string> = { back: color.primary, lay: color.miss, low: color.primary, high: color.amber };
const H = 96, PAD = 6;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * A step graph of one or two series against time, drawn for the phone: the figure big above the curve, dashed rails at the top and bottom of the range, the curve revealed left to right, and a finger
 * held on it reads any moment (a cursor, a dot on each line, the figures and the time; a tick as it passes each change). No smoothing and no invented point: a change is a point.
 */
function MoveChart({ series, decimals = 2, title, label, controls }: { series: Series[]; decimals?: number; title: string; label: string; controls?: React.ReactNode }) {
  const calm = useReducedMotion();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const reveal = useSharedValue(calm ? 1 : 0);
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const sig = `${all.length}:${t1}:${series.map((s) => s.id).join()}`;
  useEffect(() => { reveal.value = calm ? 1 : 0; if (!calm) reveal.value = withTiming(1, { duration: duration.slow, easing: easeOutCubic }); }, [sig, calm, reveal]);
  const clip = useAnimatedProps(() => ({ width: w * reveal.value }));
  if (!all.length) return null;
  const lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y));
  const span = hi - lo || Math.max(Math.abs(hi) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * w);
  const y = (v: number) => H - PAD - ((v - lo) / span) * (H - PAD * 2);
  const fmt = (v: number) => v.toFixed(decimals);
  const when = at ?? t1;
  const shown = (s: Series) => (at == null ? s.points.at(-1)!.y : valueAt(s.points, at));
  const tick = () => { void Haptics.selectionAsync(); };
  const read = (px: number, first = false) => {
    const t = timeAt(w ? px / w : 1, t0, t1);
    setAt((prev) => {
      const moved = series.some((s) => valueAt(s.points, t) !== valueAt(s.points, prev ?? t1));
      if (moved && !first) tick();
      return t;
    });
  };
  const scrub = Gesture.Pan().minDistance(0).activeOffsetX([-4, 4]).failOffsetY([-12, 12])
    .onBegin((e) => { runOnJS(read)(e.x, true); })
    .onUpdate((e) => { runOnJS(read)(e.x); })
    .onFinalize(() => { runOnJS(setAt)(null); });
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  return (
    <View style={styles.card} accessibilityRole="image" accessibilityLabel={`${label}: ${summary}`}>
      {controls ? <View style={styles.controls}>{controls}</View> : null}
      <View style={styles.head}>
        <Text style={styles.cap} numberOfLines={1}>{title}</Text>
        <Text style={styles.time}>{at == null ? `Now · ${clock(t1)}` : clock(when)}</Text>
      </View>
      {series.length === 1 ? <Text style={[styles.big, { color: TONE[series[0].tone] }]}>{fmt(shown(series[0]))}</Text> : null}
      <GestureDetector gesture={scrub}>
        <View style={styles.plot} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}>
          {w > 0 ? (
            <Svg width={w} height={H}>
              <Defs><ClipPath id="reveal"><AnimatedRect x={0} y={0} height={H} animatedProps={clip} /></ClipPath></Defs>
              {[lo, hi].map((v, i) => <Line key={i} x1={0} x2={w} y1={y(v)} y2={y(v)} stroke={tint.white(0.3)} strokeWidth={1} strokeDasharray="3 3" />)}
              {series.map((s) => <Path key={s.id} d={stepPath(s.points, x, y, t1)} fill="none" stroke={TONE[s.tone]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath="url(#reveal)" />)}
              {at != null ? <>
                <Line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke={tint.white(0.4)} strokeWidth={1} />
                {series.map((s) => <Circle key={s.id} cx={x(at)} cy={y(valueAt(s.points, at))} r={4} fill={TONE[s.tone]} />)}
              </> : null}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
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

/** What is on offer now, as the source writes it: the favourite's back and lay, and the session / run line with the overs it is for. Raw figures. */
export function OddsStrip({ markets }: { markets: any }) {
  if (!markets) return null;
  const m = markets.match, session = pair(markets.session), lambi = pair(markets.lambi);
  const cell = (k: string, v: string) => <View key={k} style={styles.cell}><Text style={styles.cap}>{k}</Text><Text style={styles.cellFig}>{v}</Text></View>;
  const cells = [
    ...(m ? [cell(`${markets.fav?.abbr || markets.fav?.name || "Fav"} back`, m.back != null ? m.back.toFixed(2) : m.back_raw), cell("Lay", m.lay != null ? m.lay.toFixed(2) : m.lay_raw)] : []),
    ...(session ? [cell(`Session${markets.session_overs ? ` · ${markets.session_overs} ov` : ""}`, session)] : []),
    ...(lambi ? [cell(`Run line${markets.lambi_overs ? ` · ${markets.lambi_overs} ov` : ""}`, lambi)] : []),
  ];
  return cells.length ? <View style={styles.strip} accessibilityLabel="Match odds and lines on offer">{cells}</View> : null;
}

function OddsGraph({ points, teams, fallback }: { points: any[]; teams: any[]; fallback: [string, string] }) {
  const o = useMemo(() => oddsViews(points, teams, fallback), [points, teams, fallback]);
  const [pick, setPick] = useState("");
  const view = o.views[pick] ? pick : o.home;
  const series = o.views[view];
  const items: [string, string][] = [["a", o.names[0]], ["b", o.names[1]], ["both", "Both"]];
  return (
    <MoveChart series={series} title={view === "both" || !o.switchable ? "Back odds" : `${series[0].label} · back odds`} label={view === "both" ? "Match odds movement, both sides back" : "Match odds movement"}
      controls={o.switchable ? <Segmented label="Side" items={items} value={view} onChange={setPick} height={32} /> : undefined} />
  );
}

/**
 * Under the scoreboard on the fixture page: what is on offer now, then match odds and each session / run line as step graphs (the source's own prices, logged when they change).
 * Nothing when the match has no logged prices.
 */
export function MarketPanel({ fx, match }: { fx: any; match: any }) {
  const names = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = names.length === 2 ? names : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const q = useQuery(marketQuery(a, b, start, match?.status === "live"));
  const data = q.data;
  const lines = useMemo(() => [...(data?.session || []).map((g: any) => ({ id: `s${g.overs}`, name: `Session ${g.overs} ov`, g })), ...(data?.lambi || []).map((g: any) => ({ id: `l${g.overs}`, name: `Run line ${g.overs} ov`, g }))], [data]);
  const [pick, setPick] = useState("");
  const chosen = lines.find((l) => l.id === pick) || lines[0];
  const hasOdds = (data?.match || []).length > 0;
  const now = match?.markets || null;
  const fallback = useMemo<[string, string]>(() => [a, b], [a, b]);
  if (!hasOdds && !lines.length && !now) return null;
  return (
    <View style={styles.panel} accessibilityLabel="Match odds and line movement">
      <OddsStrip markets={now} />
      {hasOdds ? <OddsGraph points={data.match} teams={match?.teams || []} fallback={fallback} /> : null}
      {chosen ? <MoveChart series={lineSeries(chosen.g)} decimals={0} title={chosen.name} label={`${chosen.name} movement`}
        controls={lines.length > 1 ? <Chips sub items={lines.map((l) => [l.id, l.name] as [string, string])} value={chosen.id} onChange={setPick} /> : undefined} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  strip: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: space.stack, rowGap: space.snug, paddingVertical: space.snug },
  cell: { gap: 2 },
  cellFig: { ...figure, color: color.foreground },
  card: { ...surface.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline, overflow: "hidden", paddingTop: space.gutter },
  controls: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.snug, paddingHorizontal: space.gutter },
  cap: { ...cap, color: color["muted-foreground"] },
  time: { ...d.caption, color: color["muted-foreground"] },
  big: { ...dStrong.title, fontSize: fs.display, lineHeight: fs.display + 4, paddingHorizontal: space.gutter },
  plot: { height: H, marginHorizontal: space.gutter, marginTop: space.snug },
  stats: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, marginTop: space.snug, paddingVertical: space.snug },
  stat: { flex: 1, gap: 2, paddingHorizontal: space.gutter },
  statRule: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  metric,
});
