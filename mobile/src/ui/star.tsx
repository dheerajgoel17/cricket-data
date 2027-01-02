import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/lib/auth";
import { playerKey, propKey, useSaved } from "@/lib/saved";
import { toast } from "@/ui/toast";
import { Press } from "@/ui/press";
import { color, control, duration, state } from "@/ui/tokens";
import { bounce } from "@/ui/curves";

/** The star: when it fills it squeezes, pops past full size and settles (UI thread), with a light tap on the way in and a softer one on the way out. */
export function Star({ on, size }: { on: boolean; size: number }) {
  const k = useSharedValue(1);
  const calm = useReducedMotion();
  const first = useSharedValue(true);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: k.value }] }));
  useEffect(() => {
    if (first.value) { first.value = false; return; }
    if (calm) { k.value = 1; return; }
    k.value = on ? withSequence(withTiming(0.7, { duration: duration.instant }), withSpring(1.28, bounce.in), withSpring(1, bounce.settle)) : withSequence(withTiming(0.85, { duration: duration.instant }), withSpring(1, bounce.settle));
  }, [on, k, first, calm]);
  return <Animated.View style={pop}><Ionicons name={on ? "star" : "star-outline"} size={size} color={on ? color.amber : color.foreground} /></Animated.View>;
}

/** Save a player or a team (account): whether it is saved and the toggle with its toast and haptic. `key` is null until the player's id is known. Logged out: `press` opens sign-in. */
export function useSaveToggle(key: string | null) {
  const { has, toggle } = useSaved();
  const { user, openSignIn } = useAuth();
  const on = key != null && has(key);
  const press = () => {
    if (!user) { openSignIn(); return; }
    if (!key) return;
    const now = toggle(key);
    toast(now ? "Saved" : "Removed");
    void (now ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
  };
  return { on, press };
}

/** Save a team (account). Logged out: opens sign-in. A player is saved from the player page's toolbar. */
export function StarButton({ idx, size = 40 }: { idx: number; size?: number }) {
  const { on, press } = useSaveToggle(`team:${idx}`);
  return (
    <Press accessibilityRole="button" accessibilityLabel={on ? "Remove from watchlist" : "Save"} accessibilityState={{ selected: on }} onPress={press}
      style={({ pressed }) => [styles.round, { width: size, height: size, borderRadius: size / 2 }, pressed && state.pressed]}>
      <Star on={on} size={19} />
    </Press>
  );
}

/** Watchlist star for one priced line. Logged out: opens sign-in. */
export function PropStar({ pid, stat, line, fmt }: { pid: string; stat: string; line: number; fmt: number }) {
  const { has, toggle } = useSaved();
  const { user, openSignIn } = useAuth();
  const key = pid ? propKey(pid, stat, line, fmt) : null;
  const on = key != null && has(key);
  return (
    <Press accessibilityRole="button" accessibilityLabel={on ? "Remove from watchlist" : "Add to watchlist"} accessibilityState={{ selected: on }}
      onPress={() => {
        if (!user) { openSignIn(); return; }
        if (!key) return;
        const now = toggle(key);
        toast(now ? "Saved" : "Removed");
        void (now ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success) : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      }}
      style={({ pressed }) => [styles.prop, pressed && state.pressed]}>
      <Star on={on} size={18} />
    </Press>
  );
}

const styles = StyleSheet.create({
  round: { backgroundColor: color["control-fill"], borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"], alignItems: "center", justifyContent: "center" },
  prop: { width: control, height: control, borderRadius: control / 2, alignItems: "center", justifyContent: "center" },
});
