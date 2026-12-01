import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, type ScrollViewInstance } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import type { hotDayCells } from "@site/lib/hot-lines";
import { chipFillTransition } from "@/ui/chips";
import { HScroll } from "@/ui/h-scroll";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, d, radius, space, t } from "@/ui/tokens";

export function DateStrip({ cells, value, onChange }: {
  cells: ReturnType<typeof hotDayCells>;
  value: string;
  onChange: (value: string) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const positioned = useRef(false);
  const [width, setWidth] = useState(0);
  const calm = useReducedMotion();
  const cellWidth = Math.max(48, (width - 2 * space.gutter) / 7);
  const selected = cells.findIndex((cell) => cell.key === value);

  useEffect(() => {
    if (!width || selected < 0) return;
    const center = space.gutter + (selected + 0.5) * cellWidth;
    const limit = Math.max(0, cells.length * cellWidth + 2 * space.gutter - width);
    scroll.current?.scrollTo({ x: Math.max(0, Math.min(limit, center - width / 2)), animated: positioned.current && !calm });
    positioned.current = true;
  }, [width, selected, cellWidth, cells.length, calm]);

  return (
    <HScroll ref={scroll} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={styles.strip} contentContainerStyle={styles.days} accessibilityRole="tablist" accessibilityLabel="Day">
      {cells.map((cell) => {
        const on = cell.key === value;
        return (
          <Press key={cell.key} style={[styles.cell, { width: cellWidth }]}
            accessibilityRole="tab" accessibilityLabel={cell.label} accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              void Haptics.selectionAsync();
              onChange(cell.key);
            }}>
            <Text numberOfLines={1} style={[styles.weekday, on && styles.weekdayOn]}>{cell.weekday}</Text>
            <Animated.View style={[styles.pill, on && styles.pillOn, !calm && chipFillTransition]}>
              <Text style={[styles.number, on && styles.numberOn]}>{cell.day}</Text>
            </Animated.View>
            {on && <View style={styles.underline} />}
          </Press>
        );
      })}
    </HScroll>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  days: { paddingHorizontal: space.gutter },
  cell: { minHeight: 48, alignItems: "center", justifyContent: "center", gap: space.tight, paddingVertical: space.snug },
  weekday: { ...t.footnoteLabel, color: color["muted-foreground"] },
  weekdayOn: { ...t.footnoteStrong, color: color.foreground },
  pill: { minWidth: 24, minHeight: 24, paddingHorizontal: space.tight, borderRadius: radius.chip, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  pillOn: { backgroundColor: color.primary },
  number: { ...d.title, color: color["muted-foreground"] },
  numberOn: { color: color["primary-foreground"] },
  underline: { position: "absolute", bottom: 0, left: 0, right: 0, height: 2, backgroundColor: color.foreground },
});
