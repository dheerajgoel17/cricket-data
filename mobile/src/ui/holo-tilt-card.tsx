import { useRef, type MutableRefObject, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { HOLD_MS, PERSPECTIVE, SHEEN_SPAN, sheenAlpha, sheenShift, tilt } from "@/ui/holo-tilt";
import { radius, spring, tint } from "@/ui/tokens";

/**
 * A card that leans toward a held finger and catches a diagonal sheen, then springs flat on release.
 * Adapted from "Threads Holo Ticket" by Enzo Manuel Mangano (https://github.com/enzomanuelmangano/demos, .legacy/src/animations/threads-holo-ticket), used with the author's credit:
 * the holographic sheen that slides across the card is his idea; his version paints it with Skia, a luminance mask and the device gyroscope, ours is an `expo-linear-gradient`
 * band driven by the touch point (no Skia, no blur, no sensors), with `spring.settle` and our tint tokens. Maths lives in `holo-tilt.ts`.
 * The pan activates only after a hold (`HOLD_MS`), so the live-card rail keeps its horizontal swipe and a tap still opens the match; `armed` is set while a hold is
 * in progress so the card's tap handler can ignore the release that ends it. With reduced motion on, the children render untouched.
 */
export function HoloTilt({ enabled = true, armed, children }: { enabled?: boolean; armed?: MutableRefObject<boolean>; children: ReactNode }) {
  const calm = useReducedMotion();
  const w = useSharedValue(0), h = useSharedValue(0);
  const x = useSharedValue(0), y = useSharedValue(0);
  const held = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hold = (on: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    if (on) { if (armed) armed.current = true; void Haptics.selectionAsync(); }
    else timer.current = setTimeout(() => { if (armed) armed.current = false; }, 120); // the release's own tap lands just after the gesture ends
  };

  const pan = Gesture.Pan()
    .activateAfterLongPress(HOLD_MS)
    .onStart((e) => { x.value = e.x; y.value = e.y; held.value = withSpring(1, spring.settle); runOnJS(hold)(true); })
    .onUpdate((e) => { x.value = e.x; y.value = e.y; })
    .onFinalize(() => { held.value = withSpring(0, spring.settle); runOnJS(hold)(false); });

  const lean = useAnimatedStyle(() => {
    const t = tilt(x.value, y.value, w.value, h.value);
    return { transform: [{ perspective: PERSPECTIVE }, { rotateX: `${t.rx * held.value}deg` }, { rotateY: `${t.ry * held.value}deg` }] };
  });
  const glint = useAnimatedStyle(() => ({
    opacity: sheenAlpha(x.value, y.value, w.value, h.value, held.value),
    transform: [{ translateX: sheenShift(x.value, w.value) }],
  }));

  if (!enabled || calm) return <>{children}</>;
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.lean, lean]} onLayout={(e) => { w.value = e.nativeEvent.layout.width; h.value = e.nativeEvent.layout.height; x.value = w.value / 2; y.value = h.value / 2; }}>
        {children}
        <View style={styles.clip} pointerEvents="none">
          <Animated.View style={[styles.band, { width: `${SHEEN_SPAN * 100}%`, left: `${-(SHEEN_SPAN - 1) * 50}%` }, glint]}>
            <LinearGradient
              colors={[tint.white(0), tint.amber(0.2), tint.primary(0.16), tint.white(0.12), tint.white(0)]}
              locations={[0, 0.35, 0.5, 0.65, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  lean: { flexGrow: 1 },
  clip: { ...StyleSheet.absoluteFill, borderRadius: radius.card, overflow: "hidden" },
  band: { position: "absolute", top: 0, bottom: 0 },
});
