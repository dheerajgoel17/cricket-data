/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useQuery } from "@tanstack/react-query";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { ClipPath, Defs, Line, LinearGradient, Path, Rect, Circle, Stop } from "react-native-svg";
import { Text } from "@/ui/text";
import { Segmented } from "@/ui/segmented";
import { Chips } from "@/ui/chips";
import { easeOutCubic } from "@/ui/curves";
import { marketQuery, trailQuery } from "@/lib/queries";
import { trailPoints } from "@cricket/engine/inplay-trail.js";
import { lineSeries, oddsViews, pair, timeAt, type Series, type Tone } from "@/lib/market";
import { areaPath, heldAt, monotonePath, snapTime, unionTimes } from "@/ui/smooth-line";
import { cap, color, d, dStrong, figure, fs, metric, space, surface, tint, duration } from "@/ui/tokens";

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const TONE: Record<Tone, string> = { back: color.primary, lay: color.miss, low: color.primary, high: color.amber };
const H = 120, TOP = 8, BOTTOM = 4;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * A smooth line graph of one or two series against time, drawn for the phone: the figure big above the curve, a gradient fill under it, faint rails at the top and bottom of the range,
 * the curve revealed left to right, and a finger held on it reads a logged moment (the cursor snaps to the nearest change, a dot on each line, the figures and the time; a tick as it passes each change).
 * Every point is a price the source showed (held until its next change); the curve between them is a monotone cubic that never overshoots (`smooth-line.ts`).
 * The finger-to-moment snap follows William Candillon's Coinbase Pro chart (wcandillon/can-it-be-done-in-react-native, MIT, see charts.tsx); the gradient-under-the-line look is common to the Coinbase and Steddy graphs.
 */
function MoveChart({ series, decimals = 2, title, label, controls }: { series: Series[]; decimals?: number; title: string; label: string; controls?: React.ReactNode }) {
  const calm = useReducedMotion();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const reveal = useSharedValue(calm ? 1 : 0);
  const all = series.flatMap((s) => s.points);
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const times = useMemo(() => unionTimes(series.map((s) => s.points)), [series]);
  const sig = `${all.length}:${t1}:${series.map((s) => s.id).join()}`;
  useEffect(() => { reveal.value = calm ? 1 : 0; if (!calm) reveal.value = withTiming(1, { duration: duration.slow, easing: easeOutCubic }); }, [sig, calm, reveal]);
  const clip = useAnimatedProps(() => ({ width: w * reveal.value }));
  if (!all.length) return null;
  const lo = Math.min(...all.map((p) => p.y)), hi = Math.max(...all.map((p) => p.y));
  const span = hi - lo || Math.max(Math.abs(hi) * 0.04, 0.02);
  const x = (t: number) => (t1 === t0 ? w : ((t - t0) / (t1 - t0)) * w);
  const y = (v: number) => TOP + (1 - (v - lo) / span) * (H - TOP - BOTTOM);
  const fmt = (v: number) => v.toFixed(decimals);
  const when = at ?? t1;
  const shown = (s: Series) => (at == null ? s.points.at(-1)!.y : heldAt(s.points, at));
  const tick = () => { void Haptics.selectionAsync(); };
  const read = (px: number, first = false) => {
    const t = snapTime(times, timeAt(w ? px / w : 1, t0, t1));
    setAt((prev) => {
      if (prev !== t && !first) tick();
      return t;
    });
  };
  const scrub = Gesture.Pan().minDistance(0).activeOffsetX([-4, 4]).failOffsetY([-12, 12])
    .onBegin((e) => { runOnJS(read)(e.x, true); })
    .onUpdate((e) => { runOnJS(read)(e.x); })
    .onFinalize(() => { runOnJS(setAt)(null); });
  const summary = series.map((s) => `${s.label} ${fmt(s.points[0].y)} to ${fmt(s.points.at(-1)!.y)}`).join(", ");
  // every series on the same logged times (held values), so each curve passes through the dot the finger reads
  const paths = w > 0 ? series.map((s) => {
    const ts = times.length === 1 ? [times[0]] : times;
    const xs = ts.map(x), ys = ts.map((t) => y(heldAt(s.points, t)));
    const line = monotonePath(xs, ys);
    return { id: s.id, tone: s.tone, line, area: areaPath(line, xs[0], xs[xs.length - 1], H - BOTTOM) };
  }) : [];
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
              <Defs>
                <ClipPath id="reveal"><AnimatedRect x={0} y={0} height={H} animatedProps={clip} /></ClipPath>
                {series.map((s) => (
                  <LinearGradient key={s.id} id={`fill-${s.id}`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={TONE[s.tone]} stopOpacity={series.length > 1 ? 0.16 : 0.28} />
                    <Stop offset="1" stopColor={TONE[s.tone]} stopOpacity={0} />
                  </LinearGradient>
                ))}
              </Defs>
              {[lo, hi].map((v, i) => <Line key={i} x1={0} x2={w} y1={y(v)} y2={y(v)} stroke={tint.white(0.12)} strokeWidth={StyleSheet.hairlineWidth} />)}
              {paths.map((p) => <Path key={`a${p.id}`} d={p.area} fill={`url(#fill-${p.id})`} clipPath="url(#reveal)" />)}
              {paths.map((p) => <Path key={p.id} d={p.line} fill="none" stroke={TONE[p.tone]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath="url(#reveal)" />)}
              {at != null ? <>
                <Line x1={x(at)} x2={x(at)} y1={0} y2={H} stroke={tint.white(0.4)} strokeWidth={1} strokeDasharray="3 3" />
                {series.map((s) => <Circle key={s.id} cx={x(at)} cy={y(heldAt(s.points, at))} r={5} fill={color.background} stroke={TONE[s.tone]} strokeWidth={2} />)}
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
 * Under the scoreboard on the fixture page: what is on offer now, then match odds and each session / run line as step graphs (the source's own prices, logged when they change).
 * Nothing when the match has no logged prices.
 */
export function MarketPanel({ fx, match }: { fx: any; match: any }) {
  const names = (match?.teams || []).map((t: any) => t.name).filter(Boolean);
  const [a, b] = names.length === 2 ? names : [fx?.a || "", fx?.b || ""];
  const start = match?.start || fx?.start || "";
  const q = useQuery(marketQuery(a, b, start, match?.status === "live"));
  const data = q.data;
  const lines = useMemo(() => {
    const named = (list: any[], id: string, name: string) => (list || []).map((g: any) => ({ id: `${id}${g.inn}-${g.overs}`, name: `${name} ${g.overs} ov${g.inn > 1 ? ` · inn ${g.inn}` : ""}`, g }));
    return [...named(data?.session, "s", "Session"), ...named(data?.lambi, "l", "Run line")];
  }, [data]);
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
