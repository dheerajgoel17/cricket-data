import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from "react-native-reanimated";
import { fluidLook, slideProgress } from "@/ui/fluid-carousel";

/**
 * The fluid feel for a horizontal snap rail: the neighbours of the focused card shrink, fade and drift a little as the list scrolls, all on the UI thread.
 * Adapted from William Candillon's "Fluid" carousel (https://github.com/wcandillon/can-it-be-done-in-react-native, MIT, reanimated-2/src/Fluid), used with the author's credit:
 * the idea and the shape of it are his (one shared scroll `x` from `useAnimatedScrollHandler`, each slide reading its own `progress` from it); his slides morph an SVG blob with
 * react-native-redash, ours leaves the `FixtureCard` untouched and eases its scale / opacity / drift instead (maths in `fluid-carousel.ts`). Only transform and opacity, so the
 * `HoloTilt` on the featured card (its own inner transform) still composes. With reduced motion on, every card stays at full size.
 *
 * Usage: `const fluid = useFluidScroll(); <Animated.FlatList onScroll={fluid.onScroll} scrollEventThrottle={16} .../>` and wrap each cell's content in `<FluidItem x={fluid.x} index step>`.
 */
export function useFluidScroll() {
  const x = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { x.value = e.contentOffset.x; } });
  return { x, onScroll };
}

export function FluidItem({ x, index, step, style, children }: { x: SharedValue<number>; index: number; step: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const calm = useReducedMotion();
  const look = useAnimatedStyle(() => {
    if (calm) return {};
    const l = fluidLook(slideProgress(x.value, step, index), step);
    return { opacity: l.opacity, transform: [{ translateX: l.translateX }, { scale: l.scale }] };
  });
  return <Animated.View style={[style, look]}>{children}</Animated.View>;
}
