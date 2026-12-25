/**
 * Toast: adapted from Enzo Manuel Mangano's Toast (github.com/enzomanuelmangano/demos, `.legacy/src/animations/toast`), used with the author's permission for our own app.
 * Kept from the original: the stack with the newest in front and older ones scaled behind it, the swipe to dismiss, the slide-in from below.
 * Changed for the app: one `toast()` call (no hook needed), a tested pure queue with dedupe and auto-dismiss (`lib/toast-queue.ts`), a solid card surface (no blur, no shadow),
 * springs from `spring.settle`, tokens for every size and colour, and an overlay under the root layout (no native modal).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { usePathname } from "expo-router";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { dropToast, dueToasts, nextExpiry, pushToast, type ToastInput, type ToastItem } from "@/lib/toast-queue";
import { DOCK_PATHS, useAboveDock, useScreenInsets } from "@/ui/insets";
import { Text } from "@/ui/text";
import { color, duration, radius, space, spring, t } from "@/ui/tokens";
import { easeOutCubic } from "@/ui/curves";

const STEP = 10, SHRINK = 0.05, SWIPE = 50;

let show: (input: ToastInput) => void = () => {};
/** Show a toast from anywhere (the provider must be mounted once, in the root layout). The same key (the title unless given) is shown once, not stacked. */
export const toast = (input: ToastInput | string) => show(typeof input === "string" ? { title: input } : input);

const Ctx = createContext(toast);
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastItem[]>([]);
  const [leaving, setLeaving] = useState<number[]>([]);
  const seq = useRef(0);
  // just over whatever is at the foot of the screen: the dock (and the live pill on it) where there is one, else only the system's own inset
  const docked = DOCK_PATHS.has(usePathname());
  const above = useAboveDock();
  const bottom = useScreenInsets(docked).bottom + (docked ? above : 0);

  const add = useCallback((input: ToastInput) => {
    seq.current += 1;
    const id = seq.current;
    setList((cur) => pushToast(cur, input, Date.now(), id));
  }, []);
  useEffect(() => { show = add; return () => { show = () => {}; }; }, [add]);

  // one timer for the whole queue: wake at the next expiry and mark what is due as leaving (the toast animates out, then `gone` removes it)
  useEffect(() => {
    const at = nextExpiry(list);
    if (at === null) return;
    const t = setTimeout(() => setLeaving((cur) => [...new Set([...cur, ...dueToasts(list, Date.now())])]), Math.max(0, at - Date.now()));
    return () => clearTimeout(t);
  }, [list]);

  const gone = useCallback((id: number) => {
    setList((cur) => dropToast(cur, id));
    setLeaving((cur) => cur.filter((x) => x !== id));
  }, []);
  const dismiss = useCallback((id: number) => setLeaving((cur) => (cur.includes(id) ? cur : [...cur, id])), []);

  const live = useMemo(() => list.filter((t) => !leaving.includes(t.id)), [list, leaving]);
  return (
    <Ctx.Provider value={toast}>
      {children}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.overlay, { paddingBottom: bottom + space.stack }]}>
        {list.map((t) => <ToastView key={t.id} item={t} depth={live.indexOf(t)} leaving={leaving.includes(t.id)} onDismiss={dismiss} onGone={gone} />)}
      </View>
    </Ctx.Provider>
  );
}

function ToastView({ item, depth, leaving, onDismiss, onGone }: { item: ToastItem; depth: number; leaving: boolean; onDismiss: (id: number) => void; onGone: (id: number) => void }) {
  const { width } = useWindowDimensions();
  const calm = useReducedMotion();
  const enter = useSharedValue(0); // 0 below the screen edge, 1 in place
  const d = useSharedValue(Math.max(depth, 0)); // how far back in the stack
  const x = useSharedValue(0);
  const held = useSharedValue(false);
  const out = useSharedValue(0);

  useEffect(() => { enter.value = calm ? withTiming(1, { duration: duration.fast }) : withSpring(1, spring.settle); }, [enter, calm]);
  useEffect(() => { if (depth >= 0) d.value = calm ? depth : withSpring(depth, spring.settle); }, [depth, d, calm]);
  useEffect(() => {
    if (leaving) out.value = withTiming(1, { duration: duration.base, easing: easeOutCubic }, (fin) => { if (fin) runOnJS(onGone)(item.id); });
  }, [leaving, out, item.id, onGone]);

  const pan = Gesture.Pan()
    .enabled(depth === 0 && !leaving)
    .activeOffsetX([-8, 8])
    .onBegin(() => { held.value = true; })
    .onUpdate((e) => { x.value = e.translationX; })
    .onEnd((e) => {
      if (Math.abs(e.translationX) > SWIPE || Math.abs(e.velocityX) > 800) {
        x.value = withTiming(Math.sign(e.translationX || 1) * width, { duration: duration.base, easing: easeOutCubic }, (fin) => { if (fin) runOnJS(onGone)(item.id); });
        runOnJS(onDismiss)(item.id);
      } else x.value = withSpring(0, spring.settle);
    })
    .onFinalize(() => { held.value = false; });

  const style = useAnimatedStyle(() => {
    const scale = (1 - d.value * SHRINK) * (held.value ? 0.98 : 1);
    return {
      opacity: (1 - Math.min(1, Math.max(0, d.value - 1))) * (1 - out.value) * enter.value,
      transform: [{ translateY: (1 - enter.value) * 80 - d.value * STEP + out.value * 24 }, { translateX: x.value }, { scale }],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.card, style, { zIndex: 100 - Math.max(depth, 0) }]}>
        <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
        {item.subtitle ? <Text style={styles.subtitle} numberOfLines={2}>{item.subtitle}</Text> : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  overlay: { justifyContent: "flex-end", alignItems: "center", paddingHorizontal: space.gutter },
  card: { position: "absolute", bottom: 0, maxWidth: 420, minWidth: 140, backgroundColor: color.popover, borderRadius: radius.card, paddingHorizontal: space.gutter, paddingVertical: space.stack, borderWidth: StyleSheet.hairlineWidth, borderColor: color.border },
  title: { ...t.bodyLabel, color: color.foreground, textAlign: "center" },
  subtitle: { ...t.callout, color: color["muted-foreground"], textAlign: "center" },
});
