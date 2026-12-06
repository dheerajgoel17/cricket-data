import { useCallback, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming, type SharedValue } from "react-native-reanimated";
import { Press } from "@/ui/press";
import { easeOutExpo } from "@/ui/curves";
import { BEHIND_SCALE, CARD_HEIGHT, OPEN_HEIGHT, PEEK, closes, dragOffset, roleOf, scaleOf, slideTarget, stackHeight, stackTop } from "@/ui/wallet-layout";
import { color, duration, spring, surface } from "@/ui/tokens";

/**
 * An overlapping card stack that opens like Apple Wallet: cards rest piled with a strip of each showing; tap one and it slides to the top and grows to show its details while the
 * cards above it fade behind and the ones below drop off the bottom; tap it again or drag it down to put it back.
 * Adapted from the Apple Wallet screen of Maxim Kachurin (https://github.com/maxim-kachurin/react-native-production-lab, src/screens/apple-wallet-screen, listed on rnui.dev). The repository
 * has no licence file; the project owner decided to use it with this credit. His is the idea and the choreography (the stack offsets, the open card going to the scroll offset, the
 * cards above scaled to 0.9 and faded, the ones below dropped past the bottom edge, close by tap or by a downward drag with the card following the finger, a delay before the cards return).
 * Ours: one shared component with no details scroll view, no payment-card or pass variants, no iOS overscroll spread; tokens for colours and radii, `spring.settle` and `duration`
 * in place of his tuned spring literals, Android first (hairline edge, no shadow, no blur), and the numbers in `wallet-layout.ts`, tested. Built for tens of cards, not hundreds
 * (every card is mounted); the list is the Saved lines page.
 */
export type WalletItem = { id: string };

type Shared = { selected: SharedValue<number>; anchor: SharedValue<number>; drag: SharedValue<number>; viewport: SharedValue<number>; scrollY: SharedValue<number> };

function Card<T extends WalletItem>({ item, index, expanded, face, details, open, close, sv }: { item: T; index: number; expanded: number; face: ReactNode; details: ReactNode; open: (i: number) => void; close: () => void; sv: Shared }) {
  const top = stackTop(index);
  const slide = useSharedValue(0);
  const scale = useSharedValue(1);
  const height = useSharedValue(CARD_HEIGHT);
  const { selected, anchor, drag, viewport } = sv;

  useAnimatedReaction(() => selected.value, (now, before) => {
    if (before === null) return; // first run, nothing has moved
    if (now !== -1) {
      const role = roleOf(index, now);
      const to = slideTarget(role, top, anchor.value, viewport.value);
      if (role === "selected") {
        slide.value = withSpring(to, spring.settle);
        height.value = withTiming(expanded, { duration: duration.base, easing: easeOutExpo });
      } else {
        slide.value = withTiming(to, { duration: duration.base, easing: easeOutExpo });
        if (role === "above") scale.value = withTiming(scaleOf(role), { duration: duration.base });
      }
    } else if (before === index) {
      // the card was dragged: carry that distance into its own slide so it springs home from where the finger left it
      slide.value = slide.value + drag.value;
      drag.value = 0;
      slide.value = withSpring(0, spring.settle);
      height.value = withTiming(CARD_HEIGHT, { duration: duration.base, easing: easeOutExpo });
    } else {
      // cards above come back first, the ones below a beat later
      slide.value = withDelay(before > index ? 0 : duration.fast, withTiming(0, { duration: duration.base, easing: easeOutExpo }));
      scale.value = withTiming(1, { duration: duration.base });
    }
  });

  const style = useAnimatedStyle(() => ({
    height: height.value,
    opacity: interpolate(scale.value, [BEHIND_SCALE, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: slide.value + (selected.value === index ? drag.value : 0) }, { scale: scale.value }],
  }));
  const more = useAnimatedStyle(() => ({ opacity: interpolate(height.value, [CARD_HEIGHT, expanded], [0, 1], Extrapolation.CLAMP) }));

  return (
    <Animated.View style={[styles.card, { top }, style]}>
      <Press scale={1} accessibilityRole="button" accessibilityHint="Opens the card, tap again to close it" onPress={() => (sv.selected.value === -1 ? open(index) : sv.selected.value === index ? close() : undefined)} style={styles.face}>
        {face}
      </Press>
      {details ? <Animated.View style={[styles.details, more]} pointerEvents="box-none">{details}</Animated.View> : null}
    </Animated.View>
  );
}

/**
 * `renderCard` draws the card's face (`CARD_HEIGHT` tall; the top `PEEK` is what shows while stacked), `renderDetails` what appears under it once opened (omit for cards that do not open).
 * `close` in `renderDetails` puts the card back, for an action that removes it.
 */
export function WalletStack<T extends WalletItem>({ data, renderCard, renderDetails, inset = { top: 0, bottom: 0 } }: { data: readonly T[]; renderCard: (item: T, index: number) => ReactNode; renderDetails?: (item: T, api: { close: () => void }) => ReactNode; inset?: { top?: number; bottom?: number } }) {
  const selected = useSharedValue(-1);
  const anchor = useSharedValue(0);
  const drag = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const viewport = useSharedValue(0);
  const [isOpen, setOpen] = useState(false);
  const expanded = renderDetails ? OPEN_HEIGHT : CARD_HEIGHT;
  const onScroll = useAnimatedScrollHandler((e) => { scrollY.value = e.contentOffset.y; });
  useAnimatedReaction(() => selected.value !== -1, (now, before) => { if (before !== null && now !== before) runOnJS(setOpen)(now); });

  const open = useCallback((i: number) => {
    anchor.value = scrollY.value;
    drag.value = 0;
    selected.value = i;
    void Haptics.selectionAsync();
  }, [anchor, drag, scrollY, selected]);
  const close = useCallback(() => { selected.value = -1; }, [selected]);

  const pull = Gesture.Pan()
    .enabled(isOpen && expanded > CARD_HEIGHT)
    .activeOffsetY([8, 10000])
    .failOffsetX([-24, 24])
    .onUpdate((e) => { drag.value = dragOffset(e.translationY); })
    .onEnd((e) => {
      if (closes(e.translationY, viewport.value)) selected.value = -1;
      else drag.value = withSpring(0, spring.settle);
    });

  const sv: Shared = { selected, anchor, drag, viewport, scrollY };
  return (
    <GestureDetector gesture={pull}>
      <View style={styles.root} onLayout={(e) => { viewport.value = e.nativeEvent.layout.height; }}>
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          scrollEnabled={!isOpen}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          contentContainerStyle={{ height: (inset.top ?? 0) + stackHeight(data.length) + (expanded - CARD_HEIGHT) + (inset.bottom ?? 0), paddingTop: inset.top }}>
          <View style={styles.stack}>
            {data.map((item, i) => (
              <Card key={item.id} item={item} index={i} expanded={expanded} face={renderCard(item, i)} details={renderDetails?.(item, { close })} open={open} close={close} sv={sv} />
            ))}
          </View>
        </Animated.ScrollView>
      </View>
    </GestureDetector>
  );
}


const styles = StyleSheet.create({
  root: { flex: 1 },
  stack: { flex: 1 },
  card: { position: "absolute", left: 0, right: 0, overflow: "hidden", ...surface.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  face: { height: CARD_HEIGHT },
  details: { position: "absolute", left: 0, right: 0, top: CARD_HEIGHT, bottom: 0 },
});
