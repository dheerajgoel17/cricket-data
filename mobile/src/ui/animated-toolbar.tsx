import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { HOLD_MS, ICON_SCALE, OPEN_SCALE, pillWidth, rowWidth, slotAt, slotRight } from "@/ui/toolbar-slots";
import { easeOutCubic } from "@/ui/curves";
import { ROUND, RoundButton } from "@/ui/round-button";
import { Text } from "@/ui/text";
import { color, duration, space, spring, t } from "@/ui/tokens";

/**
 * A row of round header buttons that opens into a labelled pill under a held finger.
 * Adapted from "Animated Toolbar" by Aashu Dubey (https://github.com/Aashu-Dubey/react-native-animation-samples, `src/samples/custom_toolbar`, MIT), used with the author's credit:
 * the idea and the motion are his — hold (200 ms), then scrub along the toolbar and the button under the finger grows to a pill with its title, scaled 1.2 with the icon scaled back
 * 0.8, the title fading in over 250 ms, a haptic as the finger moves to the next button. Ours: a horizontal row of the app's `RoundButton`s (the page header's actions, same as before),
 * the pill grows leftwards from its slot so the other buttons and the title stay put, `spring.settle` / `duration.base` / `easeOutCubic` instead of his literals, lifting the finger on a
 * button runs its action, and the pure maths is in `toolbar-slots.ts`. His list scrolling and iOS rubber-banding are left out (two buttons).
 * A plain tap is still the button's own press; the hold only takes over after `HOLD_MS`, and the tap that ends a scrub is swallowed. Static with reduced motion.
 */
export type ToolbarItem = { key: string; label: string; icon: ReactNode; onPress: () => void; active?: boolean; haptic?: boolean };

export function AnimatedToolbar({ items }: { items: ToolbarItem[] }) {
  const calm = useReducedMotion();
  const n = items.length;
  const [open, setOpen] = useState(-1);
  const at = useSharedValue(-1); // the slot under the finger, -1 when none
  const right = useSharedValue(0); // right edge of the open pill
  const wide = useSharedValue(ROUND); // its width
  const lift = useSharedValue(0); // 0 closed .. 1 open (scale, title opacity)
  const swallow = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(items);
  live.current = items;

  const move = (i: number) => { setOpen(i); if (i >= 0) void Haptics.selectionAsync(); };
  const done = (i: number) => {
    swallow.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { swallow.current = false; }, 150); // the release's own tap lands just after the gesture ends
    const it = live.current[i];
    if (it) it.onPress();
  };

  useEffect(() => {
    if (open < 0) { wide.value = withSpring(ROUND, spring.settle); lift.value = withTiming(0, { duration: duration.base }); return; }
    const r = slotRight(open, ROUND, space.tight);
    const first = lift.value === 0;
    right.value = first ? r : withTiming(r, { duration: duration.base, easing: easeOutCubic });
    wide.value = withSpring(pillWidth(items[open]?.label ?? "", ROUND), spring.settle);
    lift.value = withTiming(1, { duration: duration.base, easing: easeOutCubic });
  }, [open, items, right, wide, lift]);

  const pan = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
    .onStart((e) => { const i = slotAt(e.x, n, ROUND, space.tight); at.value = i; runOnJS(move)(i); })
    .onUpdate((e) => { const i = slotAt(e.x, n, ROUND, space.tight); if (i !== at.value) { at.value = i; runOnJS(move)(i); } })
    .onEnd((_e, ok) => { if (ok && at.value >= 0) runOnJS(done)(at.value); })
    .onFinalize(() => { at.value = -1; runOnJS(move)(-1); });

  const pill = useAnimatedStyle(() => ({
    opacity: lift.value,
    width: wide.value,
    transform: [{ translateX: right.value - wide.value }, { scale: 1 + (OPEN_SCALE - 1) * lift.value }],
  }));
  const glyph = useAnimatedStyle(() => ({ transform: [{ scale: 1 - (1 - ICON_SCALE) * lift.value }] }));
  const title = useAnimatedStyle(() => ({ opacity: lift.value }));

  const row = (
    <View style={[styles.row, { width: rowWidth(n, ROUND, space.tight) }]}>
      {items.map((it) => (
        <RoundButton key={it.key} label={it.label} active={it.active} haptic={it.haptic} onPress={() => { if (!swallow.current) it.onPress(); }}>{it.icon}</RoundButton>
      ))}
      {calm ? null : (
        <Animated.View pointerEvents="none" style={[styles.pill, pill]}>
          <Animated.View style={glyph}>{items[Math.max(open, 0)]?.icon}</Animated.View>
          <Animated.View style={title}><Text numberOfLines={1} style={styles.title}>{items[Math.max(open, 0)]?.label}</Text></Animated.View>
        </Animated.View>
      )}
    </View>
  );
  return calm ? row : <GestureDetector gesture={pan}>{row}</GestureDetector>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.tight, height: ROUND },
  // The pill sits over the row from its left edge; the animated translateX puts its right edge on the open slot.
  pill: { position: "absolute", left: 0, top: 0, height: ROUND, borderRadius: ROUND / 2, backgroundColor: color.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.tight, paddingHorizontal: space.snug, transformOrigin: "right center" },
  title: { ...t.calloutLabel, color: color["primary-foreground"] },
});
