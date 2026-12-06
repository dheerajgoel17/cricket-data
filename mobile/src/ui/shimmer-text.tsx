import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import { Text } from "@/ui/text";
import { color, t } from "@/ui/tokens";
import { BANDS, REST_MS, bandWidth, sweepMs, sweepRange } from "@/ui/shimmer-band";

/**
 * A caption with light sweeping across its letters: the label of something that is working ("Scoring the day's lines…").
 * Adapted from "AI Shimmer" by Blazej Kustra (MIT, https://github.com/blazejkustra/react-native-effects, example/src/screens/AiShimmerScreen.tsx and components/ShimmerSweep.tsx), used
 * with the author's credit. Theirs: the idea and the look, a soft band of light that travels across the "generating" state on a loop, a broad shoulder with a bright core, restrained to
 * two tones, wrapping seamlessly each cycle. Ours: his version paints the band with a WebGPU fragment shader over skeleton lines; this one has no shader and no mask. The text is drawn
 * three times (muted, then a mid and a bright copy), each copy inside a clipping window that slides across while the copy slides the opposite way, so the letters stay put and only the
 * window moves: one shared value on the UI thread, transform only, nothing per frame in JavaScript. Colours are our tokens. Maths in `shimmer-band.ts`.
 * With the phone's reduce motion on (or before the text is measured) it is the plain muted caption. One line; the copies are hidden from screen readers.
 */
export function ShimmerText({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const calm = useReducedMotion();
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => { const next = Math.round(e.nativeEvent.layout.width); if (next !== w) setW(next); };
  const base = [t.footnoteLabel, styles.base, style];
  const live = !calm && w > 0;
  return (
    <View style={styles.box} onLayout={onLayout}>
      <Text numberOfLines={1} style={base}>{children}</Text>
      {live ? <Bands w={w} style={base}>{children}</Bands> : null}
    </View>
  );
}

const TONE = { mid: color["text-soft"], bright: color.foreground } as const;

/** The windows for a measured text, all driven by one shared value (the shoulder's left edge); the core is centred in the shoulder. */
function Bands({ w, style, children }: { w: number; style: StyleProp<TextStyle>; children: string }) {
  const widest = bandWidth(w, BANDS[0].frac), { from, to } = sweepRange(w, widest), ms = sweepMs(w, widest);
  const p = useSharedValue(from);
  useEffect(() => {
    p.value = from;
    p.value = withRepeat(withDelay(REST_MS, withTiming(to, { duration: ms, easing: Easing.linear })), -1, false);
    return () => cancelAnimation(p);
  }, [p, from, to, ms]);
  return <>{BANDS.map((b) => <Band key={b.tone} p={p} w={w} bw={bandWidth(w, b.frac)} lead={Math.round((widest - bandWidth(w, b.frac)) / 2)} tone={b.tone} style={style}>{children}</Band>)}</>;
}

function Band({ p, w, bw, lead, tone, style, children }: { p: SharedValue<number>; w: number; bw: number; lead: number; tone: keyof typeof TONE; style: StyleProp<TextStyle>; children: string }) {
  const window = useAnimatedStyle(() => ({ transform: [{ translateX: p.value + lead }] }));
  const inner = useAnimatedStyle(() => ({ transform: [{ translateX: -(p.value + lead) }] }));
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.window, { width: bw }, window]}>
      <Animated.View style={[styles.copy, { width: w }, inner]}>
        <Text numberOfLines={1} style={[style, { color: TONE[tone] }]}>{children}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "flex-start", maxWidth: "100%" },
  base: { color: color["muted-foreground"] },
  window: { position: "absolute", left: 0, top: 0, bottom: 0, overflow: "hidden" },
  copy: { position: "absolute", left: 0, top: 0, bottom: 0 },
});
