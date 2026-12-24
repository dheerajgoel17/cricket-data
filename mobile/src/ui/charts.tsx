/* eslint-disable @typescript-eslint/no-explicit-any */
/*
 * Scrubbing credit: the crosshair (a dashed vertical line snapped to the bar's centre, a dashed horizontal line that follows
 * the finger with its value label, both fading in and out on the UI thread) is adapted from William Candillon's Coinbase Pro
 * chart, wcandillon/can-it-be-done-in-react-native (MIT), reanimated-2/src/Coinbase (Chart, Label, Line, CoinbasePro).
 * Theirs: the gesture-to-crosshair idea, the snap formula and the finger-y-to-value mapping (now in chart-scrub.ts).
 * Ours: bars instead of candles, the O/U line, tokens, the dim-the-others effect, the readout chip, haptics, gesture
 * handler 3 and Reanimated 4 APIs.
 *
 * Reworked 2026-12-06: slimmer bars, values above them, O/U pill. The group-stack and Steddy charts were reviewed for look only (no code taken).
 *
 * Bar morph credit: a bar that changes height glides to its new value on a critically damped spring (the settle preset), as in the
 * Miles bar chart by Enzo Manuel Mangano (Reactiive), enzomanuelmangano/demos, custom licence (see its LICENSE.md), rnui.dev. Theirs:
 * the spring-to-the-new-value idea (`withSpring` on the bar's progress). Ours: the bar's flat tones, hit/miss colours, grow-in, scrub dimming.
 * Chart Counter (Thomino, rnui.dev; no licence file) was reviewed and not used: it is a JS-state number tween, and `CountUp` already does that on the UI thread.
 */
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, Line, Pattern, Rect } from "react-native-svg";
import { CountUp, ReText } from "@/ui/count-up";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { barState } from "@cricket/engine/windows.js";
import { howOutSlices, UNKNOWN_KIND } from "@cricket/engine/how-out.js";
import { abbr, shortDate as shortDateRaw } from "@site/lib/format";
import { color, font, space, type, fs, tint, duration, spring, w } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";
import { barCenter, barPct, clampTipX, formatReadout, scrubIndex, valueAtY } from "@/ui/chart-scrub";

/** "06/09" as "6/9": the labels under the bars are short enough to show whole, as in the reference app. */
const shortDate = (d: string) => String(shortDateRaw(d)).replace(/\b0(\d)/g, "$1");

const HIT = color.hit, MISS = color.miss, AMBER = color.amber;
// each bar is one flat colour: no gradient, square corners
const TONE: Record<string, string> = { hit: color.hit, miss: color.miss, push: color.amber };
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** A ring segment that draws itself from nothing to its length on the UI thread. */
function Arc({ r, start, dash, total, stroke, delay = 0, round }: { r: number; start: number; dash: number; total: number; stroke: string; delay?: number; round?: boolean }) {
  const g = useSharedValue(0);
  const calm = useReducedMotion();
  useEffect(() => { g.value = calm ? 1 : withDelay(delay, withTiming(1, { duration: duration.slow, easing: easeOutCubic })); }, [g, delay, calm]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [dash * g.value, total] }));
  return <AnimatedCircle cx={24} cy={24} r={r} fill="none" stroke={stroke} strokeWidth={4} strokeLinecap={round ? "round" : "butt"} animatedProps={props} transform={`rotate(${start} 24 24)`} />;
}

/** Hit-rate ring: green from 60%, amber from 40%, red below (the site's `Gauge`). The ring draws itself and the figure counts up. */
export function Gauge({ p, caption }: { p: number | null; caption: string }) {
  const arc = p == null ? 0 : Math.max(0, Math.min(1, p));
  const tone = arc >= 0.6 ? HIT : arc >= 0.4 ? AMBER : MISS;
  return (
    <View style={styles.gauge} accessibilityRole="image" accessibilityLabel={`${caption} ${p == null ? "none" : `${Math.round(arc * 100)}%`}`}>
      <View style={{ width: 64, height: 64 }}>
        <Svg width={64} height={64} viewBox="0 0 48 48">
          <Circle cx={24} cy={24} r={19} fill="none" stroke={color.border} strokeWidth={4} strokeDasharray="89.6 29.9" strokeLinecap="round" transform="rotate(135 24 24)" />
          {arc > 0 ? <Arc r={19} start={135} dash={89.6 * arc} total={200} stroke={tone} round /> : null}
        </Svg>
        <View style={styles.center} pointerEvents="none">
          {p == null ? <Text style={styles.centerText}>–</Text> : <CountUp value={Math.round(arc * 100)} suffix="%" style={styles.centerText} />}
        </View>
      </View>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

export interface Slice { key: string; n: number; color: string }

function toneColor(tone: string) {
  if (tone === "muted") return color["muted-foreground"];
  return (color as Record<string, string>)[tone] || color.dnp;
}

function KindBars({ slices, caption }: { slices: Slice[]; caption: string }) {
  const total = slices.reduce((t, s) => t + s.n, 0) || 1;
  return (
    <View style={styles.gauge} accessibilityRole="image" accessibilityLabel={caption}>
      <View style={styles.kindTrack}>
        {slices.map((s) => <View key={s.key} style={{ height: "100%", flexGrow: s.n / total, flexBasis: 0, backgroundColor: s.color }} />)}
      </View>
      {slices.map((s) => (
        <View key={s.key} style={styles.kindRow}>
          <Text style={styles.kindKey} numberOfLines={1}>{s.key}</Text>
          <Text style={styles.kindN}>{s.n}</Text>
        </View>
      ))}
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

/** Batter how-out (or bowler-credited kinds): donut when three or more slices, bars otherwise (the site's `DismissalMix`). */
export function DismissalMix({ profile, caption }: { profile: { n: number; buckets: { key: string; n: number }[] } | null | undefined; caption: string }) {
  if (!profile?.n) return null;
  const slices = howOutSlices(profile).map((s: { key: string; n: number; tone: string }) => ({ key: s.key, n: s.n, color: toneColor(s.tone) }));
  if (!slices.length) return null;
  if (slices.length === 1 && slices[0].key === UNKNOWN_KIND) {
    return (
      <View style={styles.gauge} accessibilityRole="text" accessibilityLabel={`${UNKNOWN_KIND} ${caption}`}>
        <Text style={styles.centerText}>{UNKNOWN_KIND}</Text>
        <Text style={styles.caption}>{caption}</Text>
      </View>
    );
  }
  const total = slices.reduce((t: number, s: { n: number }) => t + s.n, 0);
  if (slices.length >= 3) return (
    <View style={styles.mix}>
      <OutcomeDonut slices={slices} center={String(total)} caption={caption} />
      <View style={styles.mixKey}>
        {slices.map((s: Slice) => (
          <View key={s.key} style={styles.kindRow}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.color }} />
            <Text style={[styles.kindKey, { flex: 1 }]} numberOfLines={1}>{s.key}</Text>
            <Text style={styles.kindN}>{s.n}</Text>
          </View>
        ))}
      </View>
    </View>
  );
  return <KindBars slices={slices} caption={caption} />;
}

/** A ring split into how his games went: cleared, missed, pushed, not counted (the site's `OutcomeDonut`). Each segment draws in after the one before. */
export function OutcomeDonut({ slices, center, caption }: { slices: Slice[]; center: string; caption: string }) {
  const live = slices.filter((s) => s.n > 0);
  const total = live.reduce((t, s) => t + s.n, 0), r = 18, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <View style={styles.gauge} accessibilityRole="image" accessibilityLabel={`${caption} ${center}`}>
      <View style={{ width: 80, height: 80 }}>
        <Svg width={80} height={80} viewBox="0 0 48 48">
          <Circle cx={24} cy={24} r={r} fill="none" stroke={color.border} strokeWidth={4} />
          {live.map((s, k) => {
            const frac = s.n / total, start = acc * 360 - 90;
            acc += frac;
            return <Arc key={s.key} r={r} start={start} dash={frac * c} total={c} stroke={s.color} delay={k * 140} />;
          })}
        </Svg>
        <View style={styles.center} pointerEvents="none"><Text style={styles.centerText}>{center}</Text></View>
      </View>
      <Text style={styles.caption}>{caption}</Text>
    </View>
  );
}

const COL = 30; // a column's width when the chart scrolls sideways (more than 20 games)
const GAP = 4, TIP_W = 112;
const BAR_MAX = 34, LABEL = 16, GRID = [0.5, 1]; // the widest a bar gets, the room above the plot for the value over the tallest bar, and where the faint rails sit (share of the axis)

/**
 * Bar chart of a player's last games against a line (the site's `ChartBars`): rounded columns with the value above each, faint rails, the line a solid amber rule with its number on a pill; no left y-axis ticks (web dropped them —
 * they stole width and sat on the oldest bar). The line carries its own value; each bar its number; each column its
 * date and opponent. Bars grow from the floor on the UI thread; DNP is a hatched stub. Drag to scrub; >20 games scroll.
 */
export function ChartBars({ entries, line, side, height = 176, onSelect }: { entries: any[]; line: number; side: string; height?: number; onSelect?: (e: any, state: string) => void }) {
  const vals = entries.filter((e) => e.value != null).map((e) => e.value as number);
  const top = Math.max(2, Math.ceil(Math.max(line + 0.5, ...vals, 1)));
  const wide = entries.length > 20;
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { if (wide) setTimeout(() => scroller.current?.scrollToEnd({ animated: false }), 0); }, [wide, entries.length]);
  const col = wide ? { width: COL } : { flex: 1 };
  const step = wide ? 1 : entries.length > 10 ? Math.ceil(entries.length / 8) : 1; // a label every few bars when the columns are narrower than a date: never more than about eight

  // scrubbing (the plot's width is measured; the bar under the finger is `active`, -1 when no finger is down)
  const [plotW, setPlotW] = useState(0);
  const active = useSharedValue(-1);
  const tip = useSharedValue("");
  const tipX = useSharedValue(0);
  const tipShow = useSharedValue(0);
  const curX = useSharedValue(0); // the snapped vertical cursor
  const curY = useSharedValue(0); // the horizontal cursor follows the finger
  const yText = useSharedValue("");
  const n = entries.length;
  const labels = entries.map((e) => formatReadout(e.value, shortDate(e.date), e.tag ?? (e.opp ? abbr(e.opp) : null)));
  const tick = () => { void Haptics.selectionAsync(); };
  const scrub = Gesture.Pan()
    .enabled(!wide && plotW > 0)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onStart(() => { tipShow.value = withTiming(1, { duration: duration.fast }); })
    .onUpdate((e) => {
      const i = scrubIndex(e.x, plotW, n, GAP);
      const cx = barCenter(i, plotW, n, GAP);
      if (i !== active.value) { active.value = i; tip.value = labels[i]; runOnJS(tick)(); }
      curX.value = cx;
      curY.value = Math.max(LABEL, Math.min(height, e.y));
      yText.value = String(valueAtY(e.y - LABEL, height - LABEL, top));
      tipX.value = clampTipX(cx, plotW, TIP_W);
    })
    .onFinalize(() => { active.value = -1; tipShow.value = withTiming(0, { duration: duration.base }); });
  const tipStyle = useAnimatedStyle(() => ({ opacity: tipShow.value, transform: [{ translateX: tipX.value }, { translateY: -6 * (1 - tipShow.value) }] }));
  const vStyle = useAnimatedStyle(() => ({ opacity: tipShow.value, transform: [{ translateX: curX.value }] }));
  const hStyle = useAnimatedStyle(() => ({ opacity: tipShow.value, transform: [{ translateY: curY.value }] }));

  return (
    <View style={styles.chart} accessibilityRole="image" accessibilityLabel={`Form chart, line ${line}`}>
      <ScrollView ref={scroller} horizontal={wide} scrollEnabled={wide} showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={wide ? { minWidth: "100%" } : { flexGrow: 1 }}>
        <View style={{ flex: wide ? undefined : 1, width: wide ? entries.length * (COL + GAP) : undefined }}>
          <GestureDetector gesture={scrub}>
            <View style={{ height }} onLayout={(e) => setPlotW(Math.round(e.nativeEvent.layout.width))}>
              <View style={styles.plotArea}>
                {GRID.map((g) => <View key={g} pointerEvents="none" style={[styles.grid, { bottom: `${g * 100}%` }]} />)}
                <View style={styles.bars}>
                  {entries.map((e, i) => {
                    const s = barState(e, line, side) as string;
                    return (
                      <Press key={`${e.m}-${i}`} scale={1} onPress={() => onSelect?.(e, s)} accessibilityRole="button" accessibilityLabel={`${e.date} v ${e.opp}: ${e.value ?? "did not play"}`} style={[styles.slot, col]}>
                        {e.value == null ? <HatchStub i={i} active={active} /> : <Bar i={i} active={active} pct={barPct(e.value, top)} tone={s === "miss" ? "miss" : s === "push" ? "push" : "hit"} value={e.value} />}
                      </Press>
                    );
                  })}
                </View>
                {/* the O/U line: a solid amber rule across the plot with its number on a pill at the right edge */}
                <View pointerEvents="none" style={[styles.line, { bottom: `${(Math.min(line, top) / top) * 100}%` }]}>
                  <View style={styles.rule} />
                  <View style={styles.linePill}><Text style={styles.linePillText}>{line}</Text></View>
                </View>
              </View>
              <Animated.View pointerEvents="none" style={[styles.curV, vStyle]}><Svg width={2} height="100%"><Line x1={1} y1={0} x2={1} y2="100%" stroke={tint.white(0.5)} strokeWidth={1} strokeDasharray="4 4" /></Svg></Animated.View>
              <Animated.View pointerEvents="none" style={[styles.curH, hStyle]}>
                <Svg width="100%" height={2}><Line x1={0} y1={1} x2="100%" y2={1} stroke={tint.white(0.35)} strokeWidth={1} strokeDasharray="4 4" /></Svg>
                <View style={styles.curHTag}><ReText text={yText} style={styles.curHText} /></View>
              </Animated.View>
              <Animated.View pointerEvents="none" style={[styles.tip, tipStyle]}><ReText text={tip} style={styles.tipText} /></Animated.View>
            </View>
          </GestureDetector>
          <View style={styles.xRow}>
            {entries.map((e, i) => (
              <View key={i} style={[styles.x, col, !wide && i === 0 && { alignItems: "flex-start" }, !wide && i === entries.length - 1 && { alignItems: "flex-end" }]}>
                {(entries.length - 1 - i) % step === 0 ? <><Text style={styles.xText} numberOfLines={1} ellipsizeMode="clip">{shortDate(e.date)}</Text>{(e.tag ?? abbr(e.opp)) ? <Text style={styles.xText} numberOfLines={1} ellipsizeMode="clip">{e.tag ?? abbr(e.opp)}</Text> : null}</> : null}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

/** One bar: a flat column (rounded top) that grows from the floor (staggered) with its value above it; dims while a finger is on another bar. */
function Bar({ i, pct, tone, value, active }: { i: number; pct: number; tone: "hit" | "miss" | "push"; value: number; active: SharedValue<number> }) {
  const g = useSharedValue(0);
  const calm = useReducedMotion();
  useEffect(() => { g.value = calm ? 1 : withDelay(Math.min(i * 14, 420), withTiming(1, { duration: duration.slow, easing: easeOutCubic })); }, [g, i, calm]);
  const h = useSharedValue(pct); // the height share: springs to a new value when the line or the data changes
  useEffect(() => { h.value = calm ? pct : withSpring(pct, spring.settle); }, [h, pct, calm]);
  const style = useAnimatedStyle(() => ({ height: `${h.value}%`, opacity: active.value < 0 || active.value === i ? 1 : 0.38 }));
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleY: g.value }] }));
  const label = useAnimatedStyle(() => ({ opacity: g.value }));
  return (
    <Animated.View style={[styles.bar, style]}>
      <Animated.View style={[styles.barFill, { backgroundColor: TONE[tone] }, fill, { transformOrigin: "bottom" } as any]} />
      <Animated.View style={[styles.barLabel, label]} pointerEvents="none"><Text style={[styles.barText, { color: tone === "miss" ? color.miss : color["muted-foreground"] }]} numberOfLines={1}>{value}</Text></Animated.View>
    </Animated.View>
  );
}

/** A game he did not play: a short hatched stub (never counted). */
function HatchStub({ i, active }: { i: number; active: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: active.value < 0 || active.value === i ? 1 : 0.38 }));
  return (
    <Animated.View style={[styles.stub, style]}>
      <Svg width="100%" height="100%">
        <Defs><Pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><Line x1="0" y1="0" x2="0" y2="6" stroke={tint.white(0.32)} strokeWidth="2" /></Pattern></Defs>
        <Rect width="100%" height="100%" rx="4" fill={tint.hex(color.dnp, 0.18)} /><Rect width="100%" height="100%" rx="4" fill="url(#hatch)" />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  gauge: { alignItems: "center", gap: space.hair },
  mix: { flexDirection: "row", alignItems: "center", gap: space.section },
  mixKey: { flex: 1, gap: space.hair },
  caption: { ...type.caption, color: color["muted-foreground"] },
  kindTrack: { flexDirection: "row", height: 8, width: "100%", minWidth: 120, overflow: "hidden", borderRadius: 99, backgroundColor: color.border },
  kindRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug, width: "100%", minWidth: 120 },
  kindKey: { ...type.caption, color: color["muted-foreground"], flex: 1 },
  kindN: { fontSize: fs.caption, ...w.data, color: color.foreground, fontVariant: ["tabular-nums"] },
  chart: { width: "100%" },
  plotArea: { position: "absolute", left: 0, right: 0, top: LABEL, bottom: 0 },
  grid: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: tint.white(0.08) },
  line: { position: "absolute", left: 0, right: 0, height: 0, zIndex: 2, justifyContent: "center" },
  rule: { position: "absolute", left: 0, right: 0, height: 1.5, top: -0.75, backgroundColor: tint.hex(color.foreground, 0.8) },
  linePill: { position: "absolute", right: 0, top: -9, height: 18, minWidth: 28, paddingHorizontal: space.tight, borderRadius: 9, backgroundColor: color.foreground, alignItems: "center", justifyContent: "center" },
  linePillText: { fontSize: fs.caption, lineHeight: 13, ...w.dataStrong, color: color.background, fontVariant: ["tabular-nums"] },
  bars: { ...StyleSheet.absoluteFill, flexDirection: "row", alignItems: "flex-end", gap: GAP },
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  centerText: { fontSize: fs.body, lineHeight: 18, ...w.data, color: color.foreground, fontVariant: ["tabular-nums"], textAlign: "center" },
  tip: { position: "absolute", top: -4, left: 0, width: TIP_W, alignItems: "center", backgroundColor: tint.hex(color.popover, 0.96), borderRadius: 10, paddingVertical: space.hair, borderWidth: StyleSheet.hairlineWidth, borderColor: tint.white(0.18), zIndex: 5 },
  curV: { position: "absolute", top: 0, bottom: 0, left: -1, width: 2, zIndex: 3 },
  curH: { position: "absolute", left: 0, right: 0, top: -1, height: 2, zIndex: 3 },
  curHTag: { position: "absolute", right: 0, bottom: 3, backgroundColor: tint.hex(color.popover, 0.96), borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  curHText: { fontSize: fs.caption, ...w.data, color: color["muted-foreground"], fontVariant: ["tabular-nums"] },
  tipText: { fontSize: fs.callout, ...w.data, color: color.foreground, textAlign: "center", width: "100%" },
  slot: { height: "100%", justifyContent: "flex-end" },
  stub: { height: 18, width: "100%", maxWidth: BAR_MAX, alignSelf: "center" },
  bar: { width: "100%", maxWidth: BAR_MAX, alignSelf: "center" },
  barFill: { ...StyleSheet.absoluteFill, borderTopLeftRadius: 4, borderTopRightRadius: 4, borderBottomLeftRadius: 1, borderBottomRightRadius: 1 },
  barLabel: { position: "absolute", bottom: "100%", left: -8, right: -8, paddingBottom: 2, alignItems: "center" },
  barText: { fontSize: fs.caption, lineHeight: 13, textAlign: "center", ...w.dataStrong, fontVariant: ["tabular-nums"] },
  xRow: { flexDirection: "row", gap: space.hair, paddingTop: space.tight },
  x: { alignItems: "center" },
  xText: { width: 40, textAlign: "center", fontSize: fs.caption, lineHeight: 13, ...w.label, color: color["muted-foreground"] },
});
