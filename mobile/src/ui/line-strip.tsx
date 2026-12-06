import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import * as Haptics from "expo-haptics";
import { LINE_DRAW, LINE_ITEM_W, fadeRamp, indexAt, isMajor, nearestIndex, offsetAt, perspectiveShifts, slotOffsets } from "@/ui/line-wheel";
import { color, radius } from "@/ui/tokens";

/**
 * A ticked strip you drag or fling to nudge a line; it snaps to the real lines and ticks at each one.
 * Adapted from "Adjustment Wheel" by Maxim Kachurin (https://github.com/maxim-kachurin/react-native-production-lab, src/screens/adjustment-wheel-screen; shown on rnui.dev), used with the author's credit:
 * the snapping horizontal list, the marks that bunch up and fade towards the edges (his Android build, vanilla `Animated` on the native driver, since many Reanimated-driven views stutter on low-end Android)
 * and the gated haptic tick are his; the lines, tokens and `expo-haptics` are ours. No Skia, no blur. Maths in `line-wheel.ts`.
 */
const MIN_TICK_MS = 28, MARK_W = 2, LONG = 18, SHORT = 11, EDGE = 0.25;
const OFFSETS = slotOffsets(LINE_DRAW), SHIFTS = perspectiveShifts(LINE_DRAW), FADE = fadeRamp(LINE_DRAW, EDGE);

const Mark = memo(function Mark({ index, major, at }: { index: number; major: boolean; at: Animated.AnimatedNode }) {
  const diff = Animated.subtract(at, index);
  return (
    <Animated.View style={[styles.slot, { opacity: diff.interpolate({ inputRange: FADE.input, outputRange: FADE.output, extrapolate: "clamp" }), transform: [{ translateX: diff.interpolate({ inputRange: OFFSETS, outputRange: SHIFTS, extrapolate: "clamp" }) }] }]}>
      <View style={[styles.mark, { height: major ? LONG : SHORT, backgroundColor: major ? color.foreground : color["muted-foreground"] }]} />
    </Animated.View>
  );
});

/** `options` are the lines on offer (ascending), `value` the current one; `onSelect` runs as the strip passes each line while dragging, with the line it lands on. */
export function LineWheel({ options, value, step, onSelect, label }: { options: number[]; value: number; step: number; onSelect: (line: number) => void; label: string }) {
  const [width, setWidth] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current, ref = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  const at = useMemo(() => Animated.divide(scrollX, LINE_ITEM_W), [scrollX]);
  const idx = useRef(nearestIndex(options, value)), driving = useRef(false), lastTick = useRef(0), live = useRef({ options, value, onSelect });
  live.current = { options, value, onSelect };
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);

  useEffect(() => {
    const id = scrollX.addListener(({ value: x }) => {
      const i = indexAt(x, LINE_ITEM_W, live.current.options.length);
      if (i === idx.current) return;
      idx.current = i;
      const now = Date.now();
      if (now - lastTick.current >= MIN_TICK_MS) { lastTick.current = now; void Haptics.selectionAsync(); }
      const line = live.current.options[i];
      if (driving.current && line !== live.current.value) live.current.onSelect(line);
    });
    return () => scrollX.removeListener(id);
  }, [scrollX]);

  // A change that did not come from the finger (the minus / plus buttons, the picker sheet) moves the strip to the new line.
  useEffect(() => {
    if (driving.current) return;
    const i = nearestIndex(options, value);
    if (i !== idx.current) ref.current?.scrollTo({ x: offsetAt(i, LINE_ITEM_W), animated: true });
  }, [options, value]);

  const settle = useCallback(() => { driving.current = false; }, []);
  const end = (e: NativeSyntheticEvent<NativeScrollEvent>) => { if (Math.abs(e.nativeEvent.velocity?.x ?? 0) < 0.05) settle(); };
  const pad = Math.max(0, width / 2 - LINE_ITEM_W / 2);
  const initial = offsetAt(nearestIndex(options, value), LINE_ITEM_W);
  return (
    <View style={styles.box} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: String(value) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => { const i = Math.max(0, Math.min(options.length - 1, nearestIndex(options, value) + (e.nativeEvent.actionName === "increment" ? 1 : -1))); onSelect(options[i]); }}>
      {width > 0 ? (
        <Animated.FlatList
          ref={ref as never}
          data={options}
          horizontal
          keyExtractor={(_, i) => String(i)}
          renderItem={({ index }) => <Mark index={index} major={isMajor(index, options, step)} at={at} />}
          snapToInterval={LINE_ITEM_W}
          snapToAlignment="start"
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          removeClippedSubviews={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onScrollBeginDrag={() => { driving.current = true; }}
          onScrollEndDrag={end}
          onMomentumScrollEnd={settle}
          contentOffset={{ x: initial, y: 0 }}
          contentContainerStyle={{ paddingHorizontal: pad }}
          getItemLayout={(_, i) => ({ length: LINE_ITEM_W, offset: LINE_ITEM_W * i, index: i })}
        />
      ) : null}
      <View pointerEvents="none" style={styles.centre} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: LONG + 8, justifyContent: "center" },
  slot: { width: LINE_ITEM_W, height: LONG + 8, alignItems: "center", justifyContent: "center" },
  mark: { width: MARK_W, borderRadius: radius.chip },
  centre: { position: "absolute", alignSelf: "center", bottom: 0, width: 4, height: 4, borderRadius: 2, backgroundColor: color.primary },
});
