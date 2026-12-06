import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/ui/button";
import { RoundButton, ROUND } from "@/ui/round-button";
import { Text } from "@/ui/text";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { shouldCloseSheet } from "@/ui/sheet-rule";
import { color, icon, radius, space, t, tint } from "@/ui/tokens";

/**
 * The invisible drag zone along the top edge of the panel (the grabber's place). It is only as tall as the panel's top padding, so it never covers a control; a full-height sheet starts with its
 * header straight away, so there it is a thin strip that stops short of the close button on the right. The content below keeps its own scrolling and taps.
 */
const DRAG_ZONE_FULL = 14, CLOSE_CLEARANCE = 72;

/**
 * Sheet stacking: a sheet opened from inside another sheet's content tells the sheet under it (through this context, which crosses the native Modal) to recede — it scales back and
 * dims — and wears no scrim of its own, so the dim is not doubled. Closing it brings the sheet under back. Look after the rnui catalogue's stacked sheets.
 */
const SheetUnder = createContext<{ push: () => void; pop: () => void } | null>(null);

/** The dimmed backdrop behind a sheet; pressing it closes the sheet. `clear` keeps the press target without the scrim (a sheet stacked on another). */
export function SheetBackdrop({ onClose, label = "Close", clear }: { onClose: () => void; label?: string; clear?: boolean }) {
  return <Pressable style={[styles.backdrop, clear && styles.backdropClear]} onPress={onClose} accessibilityRole="button" accessibilityLabel={label} />;
}

/** The small bar at the top of a sheet that says it can be dragged away. */
export function Grabber({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.grabber, style]} accessibilityElementsHidden />;
}

/**
 * The app's one bottom sheet (filters, More, any pick-from-a-list panel): a slide-up modal with the shared backdrop, the sheet radius and the home indicator's room at the bottom.
 * `full` takes the height under the status bar (the screener); `style` overrides the panel (a tinted surface, a different inset). Never build a `Modal` + backdrop by hand.
 */
export function Sheet({ visible, onClose, label = "Close", full, style, children }: { visible: boolean; onClose: () => void; label?: string; full?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const drag = useSharedValue(0);
  const parent = useContext(SheetUnder);
  const under = useSharedValue(0);
  const me = useMemo(() => ({ push: () => under.set(withSpring(1, { damping: 22, stiffness: 220 })), pop: () => under.set(withSpring(0, { damping: 22, stiffness: 220 })) }), [under]);
  useEffect(() => {
    if (!visible || !parent) return;
    parent.push();
    return parent.pop;
  }, [visible, parent]);
  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetX([-24, 24])
    .onUpdate((e) => { drag.set(Math.max(0, e.translationY)); })
    .onEnd((e) => {
      if (shouldCloseSheet(e.translationY, e.velocityY)) runOnJS(onClose)();
      drag.set(withTiming(0, { duration: 180 }));
    });
  const lift = useAnimatedStyle(() => ({
    opacity: interpolate(under.get(), [0, 1], [1, 0.55]),
    transform: [{ translateY: drag.get() }, { scale: interpolate(under.get(), [0, 1], [1, 0.94]) }],
  }));
  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <SheetBackdrop onClose={onClose} label={label} clear={!!parent} />
        <Animated.View style={[styles.panel, styles.origin, full ? styles.full : styles.bottom, { paddingBottom: Math.max(insets.bottom, space.stack) }, style, lift]} accessibilityViewIsModal>
          {full ? null : <Grabber />}
          <SheetUnder.Provider value={me}>{children}</SheetUnder.Provider>
          <GestureDetector gesture={pan}><View collapsable={false} style={full ? styles.dragZoneFull : styles.dragZone} /></GestureDetector>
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
  origin: { transformOrigin: "50% 0%" },
  grabber: { alignSelf: "center", width: 56, height: 4, borderRadius: 2, backgroundColor: tint.white(0.3), marginVertical: space.snug },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: color.card, borderCurve: "continuous", borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"], paddingHorizontal: space.gutter, paddingTop: space.snug, gap: space.snug },
  dragZone: { position: "absolute", top: 0, left: 0, right: 0, height: 32 },
  dragZoneFull: { position: "absolute", top: 0, left: 0, right: CLOSE_CLEARANCE, height: DRAG_ZONE_FULL },
  bottom: {},
  full: { top: 48, paddingHorizontal: 0, paddingTop: 0, gap: 0 },
});
