import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { color } from "@/ui/tokens";
import { pulseRings, ringKeyframes, type PulseRing } from "@/ui/live-pulse-rings";

/**
 * The LIVE mark: a steady dot with rings that keep spreading out from it and fading (an "on air" light).
 * Adapted from "Online Pulse" by Solarin Johnson (https://github.com/Solarin-Johnson/my-app, components/OnlinePulse.tsx; the repository has no licence file, used on the owner's
 * decision, credit as asked by rnui.dev): the idea and the motion are his: several rings, each one step behind the last, each scaling out while fading, looping.
 * His version is `react-native-ease` views with a radial-gradient fill, sized 50-120 and green; ours is React Native's native driver (transform and opacity, nothing per frame
 * in JavaScript and no layout pass: a list of live matches has many of these, always moving), flat-colour rings (no gradient, no shadow: cheap on Android), a 6 px dot in `color.destructive` and our own tokens.
 * With the phone's reduce motion on, the dot alone. Timings live in `live-pulse-rings.ts` (tested).
 */
export function LiveDot({ solid, size = 6, levels = 2, stepMs = 800, scale = 2.8, peak = 0.55 }: { solid?: boolean; size?: number; levels?: number; stepMs?: number; scale?: number; peak?: number }) {
  const calm = useReducedMotion();
  const fill = { width: size, height: size, borderRadius: size / 2, backgroundColor: solid ? color.foreground : color.destructive };
  return (
    <View style={{ width: size, height: size }}>
      {calm ? null : pulseRings(levels, stepMs).map((r, i) => <Ring key={i} fill={fill} {...r} peak={peak} scale={scale} />)}
      <View style={fill} />
    </View>
  );
}

function Ring({ fill, delayMs, durationMs, peak, scale }: PulseRing & { fill: object; peak: number; scale: number }) {
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.sequence([Animated.delay(delayMs), Animated.loop(Animated.timing(p, { toValue: 1, duration: durationMs, easing: Easing.out(Easing.quad), useNativeDriver: true }))]);
    run.start();
    return () => run.stop();
  }, [p, delayMs, durationMs]);
  const { from, to } = ringKeyframes(peak, scale);
  const along = (a: number, b: number) => p.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return <Animated.View style={[fill, styles.ring, { opacity: along(from.opacity, to.opacity), transform: [{ scale: along(from.transform[0]!.scale, to.transform[0]!.scale) }] }]} />;
}

const styles = StyleSheet.create({ ring: { position: "absolute", left: 0, top: 0 } });
