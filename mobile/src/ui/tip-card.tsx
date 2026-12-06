import { memo, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { Text } from "@/ui/text";
import { Ionicons } from "@expo/vector-icons";
import { color, control, d, dStrong, duration, icon, metric, radius, space, surface, t, tint, cap } from "@/ui/tokens";
import Svg, { Line, Polyline } from "react-native-svg";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { ReText } from "@/ui/count-up";
import { pointX, pointY, scrubIndex } from "@/lib/curve";
import { Chips } from "@/ui/chips";
import { HScroll } from "@/ui/h-scroll";
import { CHIP_SLOP } from "@/ui/platform";
import { tipExitNote, tipPosted, tipStake, tipTitle, tipType } from "@cricket/engine/tip-label.js";
import { Press } from "@/ui/press";
import { push } from "@/lib/nav";
import { SourceMark } from "@/ui/source-mark";

export type TipRow = {
  id: string;
  source: "telegram" | "twitter";
  tipster_key: string;
  tipster_name?: string;
  tipster_avatar?: string;
  posted_at: string;
  text?: string;
  kind?: string;
  side?: string;
  line?: number | null;
  player_id?: string | null;
  player_name?: string;
  stat?: string;
  team?: string;
  market?: string;
  odds?: number | null;
  action?: string;
  units?: number | null;
  status: string;
  result_value?: number | null;
  pnl_u?: number | null;
  match_key?: string;
  exit_of?: string;
  exit_odds?: number | null;
  exit_how?: "exit" | "green";
};

const STATUS: Record<string, string> = {
  position_entry: "Added to position",
  exit: "Closed",
  open: "Open", won: "Won", lost: "Lost", push: "Push", void: "Void", unsettled: "Unsettled", unparseable: "Text only",
};

function when(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function TipsterFace({
  name,
  avatar,
  source,
  size = 36,
}: {
  name: string;
  avatar?: string;
  source?: "telegram" | "twitter" | string;
  size?: number;
}) {
  const badge = Math.max(14, Math.round(size * 0.38));
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={{ width: size, height: size }} contentFit="cover" recyclingKey={avatar} cachePolicy="memory-disk" />
        ) : (
          <Text style={styles.initials}>{initials(name)}</Text>
        )}
      </View>
      {source ? (
        <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2, right: -2, bottom: -2 }]}>
          <SourceMark source={source} size={Math.round(badge * 0.55)} tint={color.foreground} />
        </View>
      ) : null}
    </View>
  );
}

const SETTLED = ["won", "lost", "push"];
export const units = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;

export type TipsterAgg = { tipster_key: string; tipster_name: string; avatar?: string; source?: string; won: number; lost: number; settled: number; pnl_u: number };

/** Record of one tipster, or of all of them: W–L, hit rate (won ÷ won + lost) and units. Twin of the site's `summarize`. */
export function summarize(rows: TipsterAgg[]) {
  const t0 = rows.reduce((a, r) => ({ won: a.won + r.won, lost: a.lost + r.lost, settled: a.settled + r.settled, pnl: a.pnl + (r.pnl_u || 0) }), { won: 0, lost: 0, settled: 0, pnl: 0 });
  return { ...t0, hit: t0.won + t0.lost ? t0.won / (t0.won + t0.lost) : null };
}
const pnlColor = (n: number) => (n > 0 ? color.primary : n < 0 ? color.miss : color["muted-foreground"]);

/** Cumulative units after each settled tip, oldest first (the feed is newest first). Twin of the site's `pnlSeries`; the feed's own `curve` is preferred. */
export function pnlSeries(tips: TipRow[]): number[] {
  let run = 0;
  return tips.filter((x) => SETTLED.includes(x.status) && x.pnl_u != null).reverse().map((x) => (run += Number(x.pnl_u)));
}

/** One tipster tip as a bet slip (twin of the site's `TipCard`): who and when, the pick with the tipster's own words, a perforated tear line notched at both edges, the slip lines Type / Stake / Odds / Result, and a status strip at the foot (Open amber, Won / Lost with units green / red, Push / Void neutral). Memoised and flat (no nested shadows or animated wrappers) because a long feed of them sits in a recycling list. */
export const TipCard = memo(function TipCard({ tip }: { tip: TipRow }) {
  const title = tipTitle(tip);
  const posted = tipPosted(tip);
  const name = tip.tipster_name || tip.tipster_key;
  const settled = SETTLED.includes(tip.status);
  const closing = tip.status === "exit";
  const pnl = tip.pnl_u != null && (settled || closing) ? Number(tip.pnl_u) : null;
  const decided = pnl != null && (tip.status === "won" || tip.status === "lost");
  const note = tipExitNote(tip);
  const strip = tip.status === "unparseable" ? null
    : closing && pnl != null ? { bg: tint[pnl > 0 ? "primary" : "miss"](0.15), fg: pnl > 0 ? color.primary : color.miss, label: "Closed the position", glyph: "" }
    : decided ? { bg: tint[pnl > 0 ? "primary" : "miss"](0.15), fg: pnl > 0 ? color.primary : color.miss, label: `${pnl > 0 ? "Won" : "Lost"}${note ? ` · ${note}` : ""}`, glyph: pnl > 0 ? "checkmark" : "close" }
    : tip.status === "open" ? { bg: tint.amber(0.15), fg: color.amber, label: "Open", glyph: "" }
    : { bg: color.secondary, fg: color["muted-foreground"], label: STATUS[tip.status] || tip.status, glyph: "" };
  const lines: [string, string][] = [["Type", tipType(tip)], ["Stake", tipStake(tip).replace(/^(Back|Lay) /, "")], ["Odds", tip.odds != null ? Number(tip.odds).toFixed(2) : "–"], ["Result", settled && tip.result_value != null ? String(tip.result_value) : "–"]];
  const spoken = [name, title || tip.text, title ? lines.map(([k, v]) => `${k} ${v}`).join(", ") : "", strip?.label, pnl != null && (settled || closing) ? units(pnl) : ""].filter(Boolean).join(", ");
  const body = (
    <View style={styles.slip} accessible accessibilityLabel={spoken}>
      <View style={styles.head}>
        <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size={32} />
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.when} numberOfLines={1}>{when(tip.posted_at)}{tip.match_key ? ` · ${tip.match_key}` : ""}</Text>
        </View>
      </View>
      <View style={styles.pick}>
        {title ? (
          <>
            <Text style={[t.calloutStrong, styles.foreground]} numberOfLines={2}>{title}</Text>
            {posted ? <Text style={styles.when} numberOfLines={1}>“{posted}”</Text> : null}
          </>
        ) : (
          <Text style={styles.text} numberOfLines={3}>{tip.text}</Text>
        )}
      </View>
      {title ? (
        <>
          <View style={styles.tear}>
            <Svg height={1} width="100%"><Line x1="0" x2="100%" y1={0.5} y2={0.5} stroke={color["muted-foreground"]} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="4 4" /></Svg>
            <View style={[styles.notch, { left: -8 }]} />
            <View style={[styles.notch, { right: -8 }]} />
          </View>
          <View style={styles.lines}>
            {lines.map(([k, v]) => (
              <View key={k} style={styles.line}>
                <Text style={styles.cap}>{k}</Text>
                <Text style={styles.lineValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{v}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      {strip ? (
        <View style={[styles.strip, { backgroundColor: strip.bg }]}>
          <View style={styles.stripLabel}>
            {strip.glyph ? <Ionicons name={strip.glyph as "checkmark" | "close"} size={icon.xs} color={strip.fg} /> : null}
            <Text style={[styles.stripText, { color: strip.fg }]}>{strip.label}</Text>
          </View>
          {pnl != null && (settled || closing) ? <Text style={[dStrong.callout, { color: strip.fg }]}>{units(pnl)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
  if (tip.player_id) {
    return <Press accessibilityRole="button" accessibilityLabel={spoken} onPress={() => push(`/player/${tip.player_id}`)}>{body}</Press>;
  }
  return body;
});

/** Parent filter of the Tips tab (twin of the site's parent `PillGroup`): one filled pill per tipster, the face and the name; the chosen one is filled with the accent. 44 pt / 48 dp touch targets. */
export function TipsterPills({ rows, value, onChange }: { rows: TipsterAgg[]; value: string; onChange: (key: string) => void }) {
  const all: TipsterAgg = { tipster_key: "", tipster_name: "All tipsters", won: 0, lost: 0, settled: 0, pnl_u: 0 };
  return (
    <HScroll contentContainerStyle={styles.pills} accessibilityRole="tablist" accessibilityLabel="Tipsters">
      {[all, ...rows].map((a) => {
        const on = a.tipster_key === value;
        return (
          <Press key={a.tipster_key || "all"} hitSlop={CHIP_SLOP} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onPress={() => { if (!on) { void Haptics.selectionAsync(); onChange(a.tipster_key); } }}
            style={[styles.pill, on && styles.pillOn]}>
            {a.tipster_key ? <TipsterFace name={a.tipster_name} avatar={a.avatar} size={24} /> : null}
            <Text style={[styles.pillText, { color: on ? color["primary-foreground"] : color.foreground }]} numberOfLines={1}>{a.tipster_name}</Text>
          </Press>
        );
      })}
    </HScroll>
  );
}

const DOT = 10, CURVE_H = 64, CURVE_PAD = 4, TIP_W = 76;

/**
 * The units curve with a dashed zero line (twin of the site's `PnlCurve`); needs two settled tips. Drag a finger along it: a dot follows the nearest settled tip and a label reads the
 * running units there (UI thread, no React render per frame; a light tick as the point changes).
 */
export function PnlCurve({ series }: { series: number[] }) {
  const [w, setW] = useState(0);
  const pts = useMemo(() => [0, ...series], [series]);
  const n = pts.length;
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const end = series[series.length - 1] ?? 0;
  const tone = end >= 0 ? color.primary : color.miss;
  const y = (v: number) => 36 - ((v - lo) / span) * 32;
  const labels = useMemo(() => pts.map(units), [pts]);
  const show = useSharedValue(0), dotX = useSharedValue(0), dotY = useSharedValue(0), tipX = useSharedValue(0), idx = useSharedValue(-1), text = useSharedValue("");
  const tick = () => { void Haptics.selectionAsync(); };
  const scrub = Gesture.Pan()
    .enabled(w > 0 && n > 2)
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onStart(() => { show.set(withTiming(1, { duration: duration.fast })); })
    .onUpdate((e) => {
      const i = scrubIndex(e.x, w, n);
      if (i !== idx.get()) { idx.set(i); text.set(labels[i]); runOnJS(tick)(); }
      const px = pointX(i, w, n);
      dotX.set(px);
      dotY.set(pointY(pts[i], lo, hi, CURVE_H, CURVE_PAD));
      tipX.set(Math.max(0, Math.min(w - TIP_W, px - TIP_W / 2)));
    })
    .onFinalize(() => { idx.set(-1); show.set(withTiming(0, { duration: duration.base })); });
  const dotStyle = useAnimatedStyle(() => ({ opacity: show.get(), transform: [{ translateX: dotX.get() - DOT / 2 }, { translateY: dotY.get() - DOT / 2 }] }));
  const tipStyle = useAnimatedStyle(() => ({ opacity: show.get(), transform: [{ translateX: tipX.get() }] }));
  if (series.length < 2) return null;
  return (
    <GestureDetector gesture={scrub}>
      <View style={styles.curve} onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} accessible accessibilityRole="image" accessibilityLabel={`Units over the last ${series.length} settled tips, now ${units(end)}`}>
        <Svg width="100%" height={CURVE_H} viewBox="0 0 100 40" preserveAspectRatio="none">
          <Line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke={color["muted-foreground"]} strokeOpacity={0.4} strokeDasharray="2 2" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <Polyline fill="none" stroke={tone} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={pts.map((v, i) => `${(i / (pts.length - 1)) * 100},${y(v)}`).join(" ")} />
        </Svg>
        <Animated.View pointerEvents="none" style={[styles.dot, { backgroundColor: tone }, dotStyle]} />
        <Animated.View pointerEvents="none" style={[styles.curveTip, tipStyle]}><ReText text={text} style={styles.curveTipText} /></Animated.View>
      </View>
    </GestureDetector>
  );
}

/** The head of the Tips tab (twin of the site's `TipsHero`): month sub chips, whose record it is, units as the one big figure, the curve, then Settled / W–L / Hit rate. */
export function TipsHero({ name, sum, series, periods, period, onPeriod }: { name: string; sum: ReturnType<typeof summarize>; series: number[]; periods?: [string, string][]; period?: string; onPeriod?: (v: string) => void }) {
  const cells: [string, string][] = [["Settled", String(sum.settled)], ["W–L", `${sum.won}–${sum.lost}`], ["Hit rate", sum.hit != null ? `${Math.round(sum.hit * 100)}%` : "–"]];
  return (
    <View style={styles.hero} accessibilityLabel={`${name} record`}>
      {periods && periods.length > 0 && onPeriod ? <View style={styles.heroChips}><Chips sub flush items={periods} value={period || "all"} onChange={onPeriod} /></View> : null}
      <View style={styles.heroHead}>
        <Text style={styles.cap} numberOfLines={1}>{name} · units</Text>
        <Text style={[styles.heroUnits, { color: pnlColor(sum.pnl) }]} accessibilityRole="header">{units(sum.pnl)}</Text>
        <Text style={styles.when}>Flat stakes{series.length > 1 ? ` · last ${series.length} settled` : ""}</Text>
      </View>
      {series.length > 1 ? <View style={styles.heroCurve}><PnlCurve series={series} /></View> : null}
      <View style={styles.cells}>
        {cells.map(([k, v], i) => (
          <View key={k} style={[styles.cell, i > 0 && styles.cellDivider]}>
            <Text style={styles.cap}>{k}</Text>
            <Text style={styles.cellValue} numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  curve: { height: CURVE_H },
  dot: { position: "absolute", left: 0, top: 0, width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2, borderColor: color.background },
  curveTip: { position: "absolute", left: 0, top: -space.tight, width: TIP_W, alignItems: "center", paddingVertical: 2, borderRadius: radius.control, backgroundColor: tint.hex(color.popover, 0.96), borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  curveTipText: { ...dStrong.footnote, color: color.foreground, textAlign: "center", width: "100%" },
  slip: { ...surface.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.inset, paddingTop: space.inset },
  who: { flex: 1, minWidth: 0 },
  face: { overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.muted, borderWidth: StyleSheet.hairlineWidth, borderColor: color.border },
  initials: { ...t.caption, color: color.foreground, fontWeight: "600" },
  badge: { position: "absolute", alignItems: "center", justifyContent: "center", backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.background },
  foreground: { color: color.foreground },
  name: { ...t.calloutStrong, color: color.foreground, flexShrink: 1 },
  when: { ...t.footnote, color: color["muted-foreground"] },
  pick: { gap: 2, paddingHorizontal: space.inset, paddingTop: space.snug, paddingBottom: space.inset },
  text: { ...t.callout, color: color["muted-foreground"] },
  tear: { height: 1, justifyContent: "center" },
  notch: { position: "absolute", top: -7, width: 16, height: 16, borderRadius: 8, backgroundColor: color.background, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  lines: { flexDirection: "row", gap: space.snug, paddingHorizontal: space.inset, paddingVertical: space.snug },
  line: { flex: 1, minWidth: 0, gap: 2 },
  cap: { ...cap, color: color["muted-foreground"] },
  lineValue: { ...dStrong.body, color: color.foreground },
  strip: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.inset, paddingVertical: space.snug },
  stripLabel: { flexDirection: "row", alignItems: "center", gap: 2 },
  stripText: { ...t.footnoteStrong },
  pills: { gap: space.tight, paddingHorizontal: space.gutter },
  pill: { height: control, flexDirection: "row", alignItems: "center", gap: space.tight, paddingHorizontal: space.snug, borderRadius: radius.chip, backgroundColor: color.card },
  pillOn: { backgroundColor: color.primary },
  pillText: { ...t.calloutLabel, flexShrink: 1 },
  hero: { ...surface.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  heroChips: { paddingTop: space.inset, paddingHorizontal: space.inset },
  heroHead: { gap: 2, paddingHorizontal: space.inset, paddingTop: space.inset },
  heroUnits: { ...metric },
  heroCurve: { paddingHorizontal: space.inset, paddingTop: space.snug },
  cells: { flexDirection: "row", marginTop: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  cell: { flex: 1, minWidth: 0, gap: 2, paddingHorizontal: space.inset, paddingVertical: space.snug },
  cellDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: color.hairline },
  cellValue: { ...dStrong.body, color: color.foreground },
});
