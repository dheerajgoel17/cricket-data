import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { Minus, Plus } from "@/ui/icons";
import { lineOptions } from "@/lib/line-options";
import { PickerSheet } from "@/ui/sheet";
import { Wheel } from "@/ui/wheel";
import { LineWheel } from "@/ui/line-strip";
import { color, control, radius, tint, d, icon } from "@/ui/tokens";

/** The site's line stepper: one rounded capsule, minus at the left, the line in the middle ("O 19.5"), plus at the right. The same control on every page that has a line. */
export function LineStepper({ value, onStep, onSet, label, min = 0.5, step: unit = 0.5 }: { value: number; onStep: (delta: number) => void; /** With it, a tap on the line opens a wheel to pick any line (the stepper's own steps stay). */ onSet?: (line: number) => void; label: string; min?: number; step?: number }) {
  const [open, setOpen] = useState(false), [pick, setPick] = useState(0);
  // the strip scrolls an unbounded list, so it must not size the control: it takes the capsule's own width
  const [w, setW] = useState(0);
  const options = useMemo(() => lineOptions(value, { min, step: unit }), [value, min, unit]);
  // The drag strip keeps one list while the finger moves it (re-centred only when the line leaves it), so its index never shifts under the thumb.
  const [centre, setCentre] = useState(value);
  const strip = useMemo(() => lineOptions(centre, { min, step: unit, span: 30 }), [centre, min, unit]);
  useEffect(() => { if (!strip.includes(value)) setCentre(value); }, [strip, value]);
  const step = (d: number) => { void Haptics.selectionAsync(); onStep(d); };
  const low = value <= min;
  return (
    <View style={[styles.wrap, w ? { width: w } : null]}>
    <View style={styles.pill} onLayout={(e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))}>
      <Press accessibilityRole="button" accessibilityLabel="Lower the line" disabled={low} hitSlop={6} onPress={() => step(-0.5)} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
        <Minus size={icon.md} color={low ? tint.hex(color["muted-foreground"], 0.4) : color["muted-foreground"]} />
      </Press>
      {onSet ? (
        <Press accessibilityRole="button" accessibilityLabel={`${label} ${value}, pick a line`} hitSlop={6} onPress={() => { setPick(Math.max(0, options.indexOf(value))); setOpen(true); }}>
          <Text style={styles.value} accessibilityLiveRegion="polite">{label} {value}</Text>
        </Press>
      ) : <Text style={styles.value} accessibilityLiveRegion="polite">{label} {value}</Text>}
      <Press accessibilityRole="button" accessibilityLabel="Raise the line" hitSlop={6} onPress={() => step(0.5)} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
        <Plus size={icon.md} color={color["muted-foreground"]} />
      </Press>
      {onSet ? (
        <PickerSheet visible={open} onClose={() => setOpen(false)} title="Pick a line" action="Set line" onAction={() => { onSet(options[pick]); setOpen(false); }}>
          <Wheel items={options.map((v) => (unit % 1 ? v.toFixed(1) : String(v)))} index={pick} onChange={setPick} label="Line" />
        </PickerSheet>
      ) : null}
    </View>
    {onSet && w ? <View style={{ width: w, overflow: "hidden" }}><LineWheel options={strip} value={value} step={unit} onSelect={onSet} label={`${label} line, drag to adjust`} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "stretch", gap: 2 },
  pill: { height: control, flexDirection: "row", alignItems: "center", backgroundColor: color.card, borderRadius: radius.chip },
  btn: { width: control, height: control, alignItems: "center", justifyContent: "center", borderRadius: radius.chip },
  pressed: { backgroundColor: color["surface-raised"] },
  value: { ...d.callout, minWidth: 64, textAlign: "center", color: color.foreground },
});
