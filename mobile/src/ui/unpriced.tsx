import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { Rise } from "@/ui/motion";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { color, icon, radius, space, state, surface, t, type } from "@/ui/tokens";

/**
 * A stat no book has priced for this match: said as a state of the market, not a warning, with the way on beside it: the stats a book does price, one tap away.
 * The dashed tag is the price that is not there.
 */
export function Unpriced({ label, priced, onPick }: { label: string; /** `[stat key, label]` of what the books price. */ priced: [string, string][]; onPick: (stat: string) => void }) {
  return (
    <Rise style={styles.card}>
      <View style={styles.head}>
        <View style={styles.tag} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Ionicons name="pricetag-outline" size={icon.md} color={color["muted-foreground"]} />
        </View>
        <View style={styles.words}>
          <Text style={styles.title}>No odds for {label} yet</Text>
          <Text style={styles.body}>Hit rates and fair prices here come from past games.</Text>
        </View>
      </View>
      {priced.length ? (
        <View style={styles.row}>
          <Text style={styles.lead}>Priced now</Text>
          {priced.slice(0, 4).map(([key, name]) => (
            <Press key={key} accessibilityRole="button" accessibilityLabel={`Show ${name}`} onPress={() => { void Haptics.selectionAsync(); onPick(key); }} style={({ pressed }) => [styles.chip, pressed && state.pressed]}>
              <Text style={styles.chipText}>{name}</Text>
              <Ionicons name="arrow-forward" size={icon.xs} color={color.primary} />
            </Press>
          ))}
        </View>
      ) : null}
    </Rise>
  );
}

const styles = StyleSheet.create({
  card: { ...surface.card, padding: space.inset, gap: space.stack },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug },
  tag: { width: 44, height: 44, borderRadius: radius.control, borderWidth: 1, borderStyle: "dashed", borderColor: color.border, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, gap: space.hair },
  title: { ...t.bodyLabel, color: color.foreground },
  body: { ...type.footnote, color: color["muted-foreground"] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.snug },
  lead: { ...t.footnoteLabel, color: color["muted-foreground"] },
  chip: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: space.tight, paddingHorizontal: space.snug, borderRadius: radius.chip, backgroundColor: color.secondary },
  chipText: { ...t.footnoteLabel, color: color.foreground },
});
