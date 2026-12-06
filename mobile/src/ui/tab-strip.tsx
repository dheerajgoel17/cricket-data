import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { HScroll } from "@/ui/h-scroll";
import { centerOffset, edgeFade } from "@/ui/tab-strip-math";
import { color, radius, spring, tint } from "@/ui/tokens";

/**
 * The one scrolling tab strip under `CapsuleTabs` and `Chips`: a single accent pill that springs from the old tab to the new one (its position and width on the UI thread; the first
 * placement and Reduce Motion are instant), and the strip scrolls so the chosen tab sits in the middle of the view, also when it was chosen from outside. Tabs report their box with
 * `onTab`; the pill sits behind them, so a tab draws only its label (and a count). The slide-between-pills idea follows Enzo Manuel Mangano's Fluid Tab Interaction (rnui.dev; no licence
 * file upstream, code is ours).
 */
export function TabStrip({ active, pill = true, contentStyle, label, children }: { active: string; pill?: boolean; contentStyle?: StyleProp<ViewStyle>; label?: string; children: (onTab: (id: string) => (e: LayoutChangeEvent) => void) => ReactNode }) {
  const calm = useReducedMotion();
  const ref = useRef<ScrollViewInstance>(null);
  const [boxes, setBoxes] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const [size, setSize] = useState({ view: 0, content: 0 });
  const x = useSharedValue(0), w = useSharedValue(0), scrollX = useSharedValue(0), view = useSharedValue(0), content = useSharedValue(0);
  const placed = useRef(false);
  const at = boxes[active];
  useEffect(() => {
    if (!at) return;
    if (!placed.current || calm) { x.value = at.x; w.value = at.w; } else { x.value = withSpring(at.x, spring.settle); w.value = withSpring(at.w, spring.settle); }
    if (size.view && size.content > size.view) ref.current?.scrollTo({ x: centerOffset(at.x, at.w, size.view, size.content), animated: placed.current && !calm });
    placed.current = true;
  }, [at?.x, at?.w, size.view, size.content, calm, x, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = useAnimatedStyle(() => ({ opacity: edgeFade(scrollX.value, view.value, content.value).left }));
  const right = useAnimatedStyle(() => ({ opacity: edgeFade(scrollX.value, view.value, content.value).right }));
  const glide = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }] }));
  const onTab = useCallback((id: string) => (e: LayoutChangeEvent) => {
    const { x: bx, y: by, width: bw, height: bh } = e.nativeEvent.layout;
    setBoxes((b) => (b[id]?.x === bx && b[id]?.w === bw && b[id]?.y === by && b[id]?.h === bh ? b : { ...b, [id]: { x: bx, y: by, w: bw, h: bh } }));
  }, []);
  return (
    <View>
      <HScroll ref={ref} contentContainerStyle={contentStyle} accessibilityRole="tablist" accessibilityLabel={label} scrollEventThrottle={16} onScroll={(e) => { scrollX.value = e.nativeEvent.contentOffset.x; }}
        onLayout={(e) => { view.value = e.nativeEvent.layout.width; setSize((s) => ({ ...s, view: e.nativeEvent.layout.width })); }} onContentSizeChange={(cw) => { content.value = cw; setSize((s) => ({ ...s, content: cw })); }}>
        {pill && at ? <Animated.View pointerEvents="none" style={[styles.pill, { top: at.y, height: at.h }, glide]} /> : null}
        {children(onTab)}
      </HScroll>
      <Animated.View pointerEvents="none" style={[styles.edge, styles.edgeLeft, left]}><LinearGradient colors={[tint.hex(color.background, 0.8), tint.hex(color.background, 0)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} /></Animated.View>
      <Animated.View pointerEvents="none" style={[styles.edge, styles.edgeRight, right]}><LinearGradient colors={[tint.hex(color.background, 0), tint.hex(color.background, 0.8)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} /></Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // top and height come from the chosen tab's box
  edge: { position: "absolute", top: 0, bottom: 0, width: 22 },
  edgeLeft: { left: 0 },
  edgeRight: { right: 0 },
  pill: { position: "absolute", left: 0, borderRadius: radius.chip, backgroundColor: color.primary },
});

/** A tab that reports its box to the strip (for the pill and the centring). */
export function StripItem({ id, onTab, children }: { id: string; onTab: (id: string) => (e: LayoutChangeEvent) => void; children: ReactNode }) {
  return <View onLayout={onTab(id)}>{children}</View>;
}
