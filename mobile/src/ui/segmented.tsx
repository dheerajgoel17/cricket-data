import { useEffect, useState } from "react";
import { elevation } from "@/ui/platform";
import { useChoice } from "@/lib/use-choice";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import { AnimatedText } from "@/ui/text";
import { color, type, tint, spring, w } from "@/ui/tokens";
import { workletEmphasis, workletSegmentAt, workletThumbAt } from "@/ui/tab-strip-math";
import { GlassFill, useGlass } from "@/ui/glass";

export interface SegmentedProps<T extends string> {
  items: [id: T, label: string][];
  value: T;
  onChange: (id: T) => void;
  /** What it picks, for screen readers. */
  label: string;
  /** Width in points; the full width of the parent when left out (unless `fit`). */
  width?: number;
  height?: number;
  /** Hug the labels (site PillGroup segmented `w-fit`) instead of stretching to the parent — use beside Filters. */
  fit?: boolean;
}

/**
 * A segmented control drawn like iOS's: a dark track, a raised thumb that springs to the chosen segment on the UI thread. The thumb can also be dragged (it follows the finger, then
 * snaps to the nearest segment on release), and each label's emphasis follows the thumb as it passes. Same control on iOS, Android and the browser preview; on iOS 26 the thumb is system glass.
 * The sliding thumb with drag is the idea of Enzo Manuel Mangano's Custom Segmented Control (animate-with-reanimated via rnui.dev; no licence file upstream, code is ours).
 */
export function Segmented<T extends string>({ items, value: valueProp, onChange: onChangeProp, label, width, height = 36, fit }: SegmentedProps<T>) {
  const [value, onChange] = useChoice(valueProp, onChangeProp);
  const [w, setW] = useState(0);
  const index = Math.max(0, items.findIndex(([id]) => id === value));
  const x = useSharedValue(index);
  const calm = useReducedMotion();
  const glass = useGlass();
  const n = items.length;
  useEffect(() => { x.value = calm ? index : withSpring(index, spring.settle); }, [index, x, calm]);
  const seg = w ? (w - 4) / n : 0;
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }] }));
  const pick = (i: number) => { const id = items[i]?.[0]; if (id !== undefined && id !== value) { void Haptics.selectionAsync(); onChange(id); } };
  const width_ = w;
  const drag = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .onUpdate((e) => { x.value = workletThumbAt(e.x, width_, n, 2); })
    .onEnd((e) => {
      const i = workletSegmentAt(e.x, width_, n, 2);
      x.value = withSpring(i, spring.settle);
      runOnJS(pick)(i);
    });
  // fit: equal segment widths so the thumb lines up (labels like In-play / Pre-match differ in length).
  const fitW = fit && width == null ? n * 84 + 4 : undefined;
  const trackSize = fit
    ? ({ alignSelf: "flex-start" as const, height, width: width ?? fitW })
    : ({ width: width ?? ("100%" as const), height });
  return (
    <GestureDetector gesture={drag}>
      <View style={[styles.track, trackSize]} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="tablist" accessibilityLabel={label}>
        {seg ? <Animated.View pointerEvents="none" style={[styles.thumb, glass ? styles.thumbGlass : styles.thumbSolid, { width: seg }, thumb]}><GlassFill radius={999} interactive /></Animated.View> : null}
        {items.map(([id, text], i) => (
          <Pressable key={id} onPress={() => pick(i)} accessibilityRole="tab" accessibilityState={{ selected: id === value }} style={fit ? styles.hitFit : styles.hit}>
            <Label text={text} on={id === value} at={i} x={x} />
          </Pressable>
        ))}
      </View>
    </GestureDetector>
  );
}

/** A segment's label: the weight switches with the choice, the brightness follows the thumb's position on the UI thread. */
function Label({ text, on, at, x }: { text: string; on: boolean; at: number; x: SharedValue<number> }) {
  const ink = useAnimatedStyle(() => ({ opacity: 0.62 + 0.38 * workletEmphasis(x.value, at) }));
  return <AnimatedText style={[styles.text, on && styles.textOn, ink]} numberOfLines={1}>{text}</AnimatedText>;
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", backgroundColor: color["segment-track"], borderRadius: 999, padding: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: tint.white(0.16) },
  thumb: { position: "absolute", top: 2, bottom: 2, left: 2, borderRadius: 999 },
  thumbSolid: { backgroundColor: color["segment-thumb"], ...elevation.thumb },
  thumbGlass: { overflow: "hidden" }, // iOS 26: the system glass is the thumb
  hit: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  hitFit: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  text: { ...type.callout, ...w.copy, color: color.foreground },
  textOn: { ...w.label },
});
