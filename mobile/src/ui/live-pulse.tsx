import { StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { color } from "@/ui/tokens";
import { pulseRings, ringKeyframes } from "@/ui/live-pulse-rings";

/**
 * The LIVE mark: a steady dot with rings that keep spreading out from it and fading (an "on air" light).
 * Adapted from "Online Pulse" by Solarin Johnson (https://github.com/Solarin-Johnson/my-app, components/OnlinePulse.tsx; the repository has no licence file, used on the owner's
 * decision, credit as asked by rnui.dev): the idea and the motion are his: several rings, each one step behind the last, each scaling out while fading, looping.
 * His version is `react-native-ease` views with a radial-gradient fill, sized 50-120 and green; ours is Reanimated CSS animations (transform and opacity on the UI thread,
 * nothing per frame in JavaScript), flat-colour rings (no gradient, no shadow: cheap on Android), a 6 px dot in `color.miss` and our own tokens.
 * With the phone's reduce motion on, the dot alone. Timings live in `live-pulse-rings.ts` (tested).
 */
export function LiveDot({ solid, size = 6, levels = 2, stepMs = 800, scale = 2.8, peak = 0.55 }: { solid?: boolean; size?: number; levels?: number; stepMs?: number; scale?: number; peak?: number }) {
  const calm = useReducedMotion();
  const fill = { width: size, height: size, borderRadius: size / 2, backgroundColor: solid ? color.foreground : color.miss };
  return (
    <View style={{ width: size, height: size }}>
      {calm ? null : pulseRings(levels, stepMs).map((r, i) => <Animated.View key={i} style={[fill, styles.ring, ring(r.delayMs, r.durationMs, peak, scale)] as never} />)}
      <View style={fill} />
    </View>
  );
}

// the animation objects, made once per shape (a list holds several marks)
const cache = new Map<string, object>();
const ring = (delayMs: number, durationMs: number, peak: number, scale: number) => {
  const k = `${delayMs}|${durationMs}|${peak}|${scale}`;
  if (!cache.has(k)) cache.set(k, { animationName: ringKeyframes(peak, scale), animationDuration: `${durationMs}ms`, animationDelay: `${delayMs}ms`, animationTimingFunction: "ease-out", animationIterationCount: "infinite" });
  return cache.get(k)!;
};

const styles = StyleSheet.create({ ring: { position: "absolute", left: 0, top: 0 } });
