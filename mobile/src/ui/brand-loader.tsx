/**
 * The app's one loader: four green bars rising in turn, a small form chart. It stands wherever something is on its way: a page, a list, a score.
 * Reanimated CSS animations, so it runs on the UI thread while JavaScript does the scoring; a still chart with reduce motion.
 */
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { color } from "@/ui/tokens";

const MS = 1100;
const RISE = { animationName: { "0%": { transform: [{ scaleY: 0.35 }] }, "40%": { transform: [{ scaleY: 1 }] }, "80%": { transform: [{ scaleY: 0.35 }] }, "100%": { transform: [{ scaleY: 0.35 }] } }, animationDuration: `${MS}ms`, animationTimingFunction: "ease-in-out", animationIterationCount: "infinite" } as const;

/** Each bar's height (of the chart) and its place in the turn. */
const BARS = [[0.8, 0], [1, 150], [0.7, 300], [0.9, 450]] as const;

export function BrandLoader({ size = 40 }: { size?: number }) {
  const calm = useReducedMotion();
  const gap = size * 0.12, w = (size - gap * (BARS.length - 1)) / BARS.length;
  return (
    <View style={{ width: size, height: size, flexDirection: "row", alignItems: "flex-end", gap }} accessibilityRole="progressbar">
      {BARS.map(([h, delay]) => (
        <Animated.View key={delay} style={[{ width: w, height: size * h, borderRadius: w / 3, backgroundColor: color.primary, transformOrigin: "bottom" }, calm ? null : { ...RISE, animationDelay: `${delay - MS}ms` }] as never} />
      ))}
    </View>
  );
}
