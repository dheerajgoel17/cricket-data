import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, withTiming, type SharedValue } from "react-native-reanimated";
import { Keyboard } from "react-native";
import { SearchField } from "@/ui/search-field";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { ROUND } from "@/ui/round-button";
import { easeOutExpo } from "@/ui/curves";
import { CANCEL_SPACE, fieldRight, fieldWidth, submitQuery } from "@/ui/search-expand";
import { push } from "@/lib/nav";
import { hitSlopFor } from "@/ui/platform";
import { color, duration, space, type } from "@/ui/tokens";

/**
 * The header's search as a field that grows out of the round button. Adapted from Konstantinos Efkarpidis' "iOS Search Bar" (MIT,
 * github.com/mrpmohiburrahman/react-native-animated-components-kostas64-konstantinos-efkarpidis, TranslateSearchIOSScreen.tsx). Theirs: one 0 to 1 progress value that drives
 * the field width and slides Cancel in, focus on open, blur on close. Ours: tokens, our curve and durations, the field anchored on the button's spot, the title fading with the
 * same progress (`progress`, owned by `AppHeader`), and a submit that opens the existing Search screen with the text instead of listing results here.
 * Mount it only while open (`AppHeader` does), so a closed header has no overlay over its button.
 */
export function HeaderSearch({ progress, bar, onClosed }: { progress: SharedValue<number>; bar: number; onClosed: () => void }) {
  const [text, setText] = useState("");
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    progress.value = withTiming(0, { duration: duration.base, easing: easeOutExpo }, (done) => { if (done) runOnJS(onClosed)(); });
  };
  const submit = () => {
    const q = submitQuery(text);
    push(q ? { pathname: "/search", params: { q } } : "/search");
    close();
  };
  const field = useAnimatedStyle(() => ({ width: fieldWidth(progress.value, bar, space.gutter, ROUND), right: fieldRight(progress.value, space.gutter) }));
  const cancel = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateX: (1 - progress.value) * CANCEL_SPACE }] }));
  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Animated.View style={[styles.field, field]}>
        <SearchField style={styles.inner} value={text} onChangeText={setText} onSubmit={submit} autoFocus placeholder="Search players, teams, matches" label="Search" />
      </Animated.View>
      <Animated.View style={[styles.cancel, cancel]}>
        <Press accessibilityRole="button" accessibilityLabel="Cancel search" onPress={close} hitSlop={hitSlopFor(ROUND, 20)}><Text style={styles.cancelText}>Cancel</Text></Press>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...(StyleSheet.absoluteFill as object), justifyContent: "center" },
  field: { position: "absolute", height: ROUND, borderRadius: ROUND / 2, overflow: "hidden", backgroundColor: color["control-fill"], borderWidth: StyleSheet.hairlineWidth, borderColor: color["control-ring"] },
  inner: { flex: 1, backgroundColor: "transparent", minWidth: 200 },
  cancel: { position: "absolute", right: space.gutter, width: CANCEL_SPACE - space.snug, alignItems: "flex-end" },
  cancelText: { ...type.body, color: color.primary },
});
