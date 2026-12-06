import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent, type ScrollViewInstance, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { Masked } from "@/ui/masked";
import { LinearGradient } from "expo-linear-gradient";
import { HScroll } from "@/ui/h-scroll";
import { centerOffset } from "@/ui/tab-strip-math";
import { color, radius, space, spring, tint } from "@/ui/tokens";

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
  const x = useSharedValue(0), w = useSharedValue(0);
  const placed = useRef(false);
  const at = boxes[active];
  useEffect(() => {
    if (!at) return;
    if (!placed.current || calm) { x.value = at.x; w.value = at.w; } else { x.value = withSpring(at.x, spring.settle); w.value = withSpring(at.w, spring.settle); }
    if (size.view && size.content > size.view) ref.current?.scrollTo({ x: centerOffset(at.x, at.w, size.view, size.content), animated: placed.current && !calm });
    placed.current = true;
  }, [at?.x, at?.w, size.view, size.content, calm, x, w]); // eslint-disable-line react-hooks/exhaustive-deps
  const glide = useAnimatedStyle(() => ({ width: w.value, transform: [{ translateX: x.value }] }));
  const onTab = useCallback((id: string) => (e: LayoutChangeEvent) => {
    const { x: bx, y: by, width: bw, height: bh } = e.nativeEvent.layout;
    setBoxes((b) => (b[id]?.x === bx && b[id]?.w === bw && b[id]?.y === by && b[id]?.h === bh ? b : { ...b, [id]: { x: bx, y: by, w: bw, h: bh } }));
  }, []);
  return (
    <Masked style={styles.mask} maskElement={<View style={styles.maskRow}><LinearGradient colors={[tint.black(0), tint.black(1)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.maskEdge} /><View style={styles.maskMid} /><LinearGradient colors={[tint.black(1), tint.black(0)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.maskEdge} /></View>}>
      <HScroll ref={ref} contentContainerStyle={contentStyle} accessibilityRole="tablist" accessibilityLabel={label}
        onLayout={(e) => setSize((s) => ({ ...s, view: e.nativeEvent.layout.width }))} onContentSizeChange={(cw) => setSize((s) => ({ ...s, content: cw }))}>
        {pill && at ? <Animated.View pointerEvents="none" style={[styles.pill, { top: at.y, height: at.h }, glide]} /> : null}
        {children(onTab)}
      </HScroll>
    </Masked>
  );
}

const styles = StyleSheet.create({
  // top and height come from the chosen tab's box
  // the strip is masked, so its ends dissolve whatever sits behind it (a page wash, a solid bar); the fade is as wide as the page gutter, so at rest (and at the far end) it only covers empty padding
  mask: { alignSelf: "stretch" },
  maskRow: { flex: 1, flexDirection: "row" },
  maskEdge: { width: space.gutter },
  maskMid: { flex: 1, backgroundColor: tint.black(1) },
  pill: { position: "absolute", left: 0, borderRadius: radius.chip, backgroundColor: color.primary },
});

/** A tab that reports its box to the strip (for the pill and the centring). */
export function StripItem({ id, onTab, children }: { id: string; onTab: (id: string) => (e: LayoutChangeEvent) => void; children: ReactNode }) {
  return <View onLayout={onTab(id)}>{children}</View>;
}
