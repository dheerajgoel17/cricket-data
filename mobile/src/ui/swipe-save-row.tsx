import { useRef, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/ui/text";
import { SAVE_THRESHOLD, SAVE_W, iconShift, pastThreshold, reveal } from "@/ui/swipe-save";
import { color, icon, spring, t } from "@/ui/tokens";

/**
 * Swipe a row left to reveal Save; letting go past the threshold saves, ticks and snaps back.
 * Adapted from "Swipeable Rows" by Hewad Mubariz (https://github.com/hewad-mubariz/reactnative-50-days, swipeable-rows; shown on rnui.dev), used with the author's credit:
 * the sliding action icon and the swipe-past-the-edge feel are his; the gesture itself is Gesture Handler's `ReanimatedSwipeable` (his version hand-rolled a PanGestureHandler),
 * and the colours, spring and haptics are ours (tokens, `spring.settle`). Thresholds and parallax live in `swipe-save.ts`.
 */
function SaveAction({ translation }: { translation: SharedValue<number> }) {
  const tick = () => void Haptics.selectionAsync();
  useAnimatedReaction(() => pastThreshold(translation.value), (now, prev) => { if (prev !== null && now !== prev) runOnJS(tick)(); });
  const body = useAnimatedStyle(() => ({ opacity: reveal(translation.value), transform: [{ translateX: iconShift(translation.value) }] }));
  return (
    <Animated.View style={styles.action} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.body, body]}>
        <Ionicons name="star" size={icon.md} color={color["primary-foreground"]} />
        <Text style={styles.label} maxFontSizeMultiplier={1}>Save</Text>
      </Animated.View>
    </Animated.View>
  );
}

/** Wraps a row. `onSave` runs once per swipe past the threshold; with `enabled` off the children render untouched. */
export function SwipeSave({ enabled, onSave, children }: { enabled: boolean; onSave: () => void; children: ReactNode }) {
  const ref = useRef<SwipeableMethods>(null);
  if (!enabled) return <>{children}</>;
  return (
    <ReanimatedSwipeable
      ref={ref}
      overshootRight={false}
      rightThreshold={SAVE_THRESHOLD}
      animationOptions={spring.settle}
      childrenContainerStyle={styles.face}
      renderRightActions={(_, translation) => <SaveAction translation={translation} />}
      onSwipeableWillOpen={() => { onSave(); ref.current?.close(); }}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  action: { width: SAVE_W, backgroundColor: color.amber, justifyContent: "center", alignItems: "center", overflow: "hidden" },
  face: { backgroundColor: color.background },
  body: { alignItems: "center", gap: 2 },
  label: { ...t.captionLabel, color: color["primary-foreground"] },
});
