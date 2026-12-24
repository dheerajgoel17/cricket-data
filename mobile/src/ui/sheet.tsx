import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/ui/button";
import { RoundButton, ROUND } from "@/ui/round-button";
import { Text } from "@/ui/text";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePageTint } from "@/ui/page-tint";
import { shouldCloseSheet } from "@/ui/sheet-rule";
import { color, icon, radius, space, spring, t, tint } from "@/ui/tokens";

/**
 * Sheet stacking, after the "Stacked bottom sheet" of Enzo Manuel Mangano (github.com/enzomanuelmangano/demos, animations/stacked-bottom-sheet): a sheet opened from inside another
 * sheet's content (the context crosses the native Modal) tells the one under it its height; that one steps back 5% on a spring and lifts so a 35-point strip of it stays visible above
 * the new sheet (his `bottomHeight`: biggest height - own height + 35), and only the top sheet takes the drag. Closing the top one brings the one under back.
 */
const SheetUnder = createContext<{ push: (height: number) => void; pop: () => void } | null>(null);
const STACK_STEP = 0.05, STACK_PEEK = 35;

/** The dimmed backdrop behind a sheet; pressing it closes the sheet. `clear` keeps the press target without the scrim (a sheet stacked on another). */
export function SheetBackdrop({ onClose, label = "Close", clear }: { onClose: () => void; label?: string; clear?: boolean }) {
  return <Pressable style={[styles.backdrop, clear && styles.backdropClear]} onPress={onClose} accessibilityRole="button" accessibilityLabel={label} />;
}

/** The small bar at the top of a sheet that says it can be dragged away. */
export function Grabber({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.grabber, style]} accessibilityElementsHidden />;
}

/**
 * The app's one bottom sheet (filters, pick-from-a-list panels): a transparent modal whose panel and backdrop we animate ourselves, so it opens and closes on the shared settle spring
 * with the scrim fading and the content fading in behind it, and a pull down closes it (`shouldCloseSheet`). A sheet opened inside another one stacks (see `SheetUnder`).
 * Adapted from the "Scrollable bottom sheet" of the rnui catalogue, code by Enzo Manuel Mangano (github.com/enzomanuelmangano/demos, animations/scrollable-bottom-sheet): the spring
 * `scrollTo`, the fading backdrop and content, the drag that only goes down, the rounded continuous corners and the grabber are his; our modal, safe area, tokens and close rule.
 * `style` overrides the panel (a tinted surface, a different inset). Never build a `Modal` + backdrop by hand.
 */
export function Sheet({ visible, onClose, label = "Close", style, children }: { visible: boolean; onClose: () => void; label?: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const page = usePageTint();
  const { height: screen } = useWindowDimensions();
  const parent = useContext(SheetUnder);
  const [mounted, setMounted] = useState(visible);
  const [size, setSize] = useState(0);
  const y = useSharedValue(screen);
  const drag = useSharedValue(0);
  const active = useSharedValue(false);
  const own = useSharedValue(0);
  const childH = useSharedValue(0);
  const under = useSharedValue(0);
  const me = useMemo(() => ({
    push: (h: number) => { childH.set(h); under.set(withSpring(1, spring.settle)); },
    pop: () => under.set(withSpring(0, spring.settle)),
  }), [childH, under]);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.set(0);
      active.set(true);
      y.set(withSpring(0, spring.settle));
    } else {
      active.set(false);
      y.set(withSpring(screen, spring.settle, (done) => { if (done) runOnJS(setMounted)(false); }));
    }
  }, [visible, screen, y, drag, active]);
  useEffect(() => {
    if (!visible || !parent || !size) return;
    parent.push(size);
    return parent.pop;
  }, [visible, parent, size]);
  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-24, 24])
    .onUpdate((e) => { drag.set(Math.max(0, e.translationY)); })
    .onEnd((e) => {
      if (shouldCloseSheet(e.translationY, e.velocityY)) runOnJS(onClose)();
      else drag.set(withSpring(0, spring.settle));
    });
  const lift = useAnimatedStyle(() => {
    const u = under.get();
    const peek = u * (Math.max(childH.get() - own.get(), 0) + STACK_PEEK);
    return { transform: [{ translateY: y.get() + drag.get() - peek }, { scale: 1 - STACK_STEP * u }] };
  });
  const fade = useAnimatedStyle(() => ({ opacity: withTiming(active.get() ? 1 : 0, { duration: 150 }) }));
  const scrim = useAnimatedStyle(() => ({ opacity: withTiming(active.get() ? 1 : 0) }));
  return (
    <Modal visible={mounted} animationType="none" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, scrim]}><SheetBackdrop onClose={onClose} label={label} clear={!!parent} /></Animated.View>
        <Animated.View
          style={[styles.panel, { paddingBottom: Math.max(insets.bottom, space.stack) }, page && { backgroundColor: page.card }, style, lift]}
          onLayout={(e) => { own.set(e.nativeEvent.layout.height); setSize(Math.round(e.nativeEvent.layout.height)); }}
          accessibilityViewIsModal>
          <Grabber />
          <SheetUnder.Provider value={me}><Animated.View style={[styles.fill, fade]}>{children}</Animated.View></SheetUnder.Provider>
          <GestureDetector gesture={pan}><View collapsable={false} style={styles.dragZone} /></GestureDetector>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

export function FilterSheet({ visible, onClose, onClear, onApply, children }: {
  visible: boolean; onClose: () => void; onClear: () => void; onApply: () => void; children: ReactNode;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} label="Close filters">
      <SheetHead title="Filters" onClose={onClose} />
      <View style={styles.filterBody}>{children}</View>
      <View style={styles.filterFoot}>
        <Button variant="secondary" flex={1} label="Clear" onPress={onClear} />
        <Button flex={2} label="Apply" onPress={onApply} />
      </View>
    </Sheet>
  );
}

/** The one sheet head: centred title, round close button on the right (a spacer of the same width on the left keeps the title centred). Every sheet uses it; never build a head by hand. */
export function SheetHead({ title, onClose, style }: { title: string; onClose: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.filterHead, style]}>
      <View style={styles.headSide} />
      <Text style={styles.filterTitle} numberOfLines={1}>{title}</Text>
      <RoundButton label="Close" onPress={onClose}><Ionicons name="close" size={icon.md} color={color.foreground} /></RoundButton>
    </View>
  );
}

/** A short pick-one sheet (a line wheel, a list): the Filters sheet's head (title, round close), the content, one full-width action. Same panel, padding and drag-to-close as every sheet. */
export function PickerSheet({ visible, onClose, title, action, onAction, children }: { visible: boolean; onClose: () => void; title: string; action: string; onAction: () => void; children: ReactNode }) {
  return (
    <Sheet visible={visible} onClose={onClose} label={`Close ${title.toLowerCase()}`}>
      <SheetHead title={title} onClose={onClose} />
      {children}
      <View style={styles.filterFoot}><Button flex={1} label={action} onPress={onAction} /></View>
    </Sheet>
  );
}

export function FilterSection({ label, children }: { label: string; children: ReactNode }) {
  return <View style={styles.filterSection}><Text style={styles.filterLabel}>{label}</Text>{children}</View>;
}

const styles = StyleSheet.create({
  filterHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headSide: { width: ROUND },
  filterTitle: { ...t.bodyLabel, color: color.foreground, textAlign: "center", flex: 1 },
  filterBody: { gap: space.stack, paddingTop: space.snug },
  filterSection: { gap: space.snug },
  filterLabel: { ...t.bodyLabel, color: color.foreground },
  filterFoot: { flexDirection: "row", gap: space.snug, marginTop: space.snug },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: color.scrim },
  backdropClear: { backgroundColor: "transparent" },
  grabber: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: tint.white(0.3), marginVertical: space.snug },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: color.card, borderCurve: "continuous", borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"], paddingHorizontal: space.gutter, paddingTop: space.snug, gap: space.snug },
  dragZone: { position: "absolute", top: 0, left: 0, right: 0, height: 32 },
  fill: { gap: space.snug },
});
