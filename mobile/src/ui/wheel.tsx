import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "@/ui/text";
import { color, radius, type } from "@/ui/tokens";

export const WHEEL_ITEM = 44, WHEEL_ROWS = 5;

/**
 * A snapping picker wheel (the iOS date-wheel look on both platforms): `items` scroll under a fixed selection band, a light tick on every row passed, `onChange` when it settles.
 * Native scroll snapping, no JS per frame beyond the tick. Twin of the web `<select>`; shape after the wheel picker in the rnui catalogue (Enzo Manuel Mangano, "Wheel Picker").
 */
export function Wheel({ items, index, onChange, label }: { items: string[]; index: number; onChange: (i: number) => void; label: string }) {
  const ref = useRef<ScrollViewInstance>(null), last = useRef(index);
  useEffect(() => { ref.current?.scrollTo({ y: index * WHEEL_ITEM, animated: false }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (e: NativeSyntheticEvent<NativeScrollEvent>) => Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.y / WHEEL_ITEM)));
  const pad = ((WHEEL_ROWS - 1) / 2) * WHEEL_ITEM;
  return (
    <View style={styles.box} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: items[index] }}>
      <View pointerEvents="none" style={styles.band} />
      <ScrollView ref={ref} showsVerticalScrollIndicator={false} snapToInterval={WHEEL_ITEM} decelerationRate="fast" scrollEventThrottle={16} contentContainerStyle={{ paddingVertical: pad }}
        onScroll={(e) => { const i = at(e); if (i !== last.current) { last.current = i; void Haptics.selectionAsync(); } }}
        onMomentumScrollEnd={(e) => onChange(at(e))} onScrollEndDrag={(e) => onChange(at(e))}>
        {items.map((s, i) => <View key={i} style={styles.row}><Text style={[type.title, i === index ? styles.on : styles.off]}>{s}</Text></View>)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: WHEEL_ITEM * WHEEL_ROWS, justifyContent: "center" },
  band: { position: "absolute", left: 0, right: 0, top: ((WHEEL_ROWS - 1) / 2) * WHEEL_ITEM, height: WHEEL_ITEM, borderRadius: radius.control, backgroundColor: color["control-fill"] },
  row: { height: WHEEL_ITEM, alignItems: "center", justifyContent: "center" },
  on: { color: color.foreground },
  off: { color: color["muted-foreground"] },
});
