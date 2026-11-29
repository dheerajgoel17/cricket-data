import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { color, font, space, t } from "@/ui/tokens";
import { push } from "@/lib/nav";

export type TipRow = {
  id: string;
  source: "telegram" | "twitter";
  tipster_key: string;
  tipster_name?: string;
  posted_at: string;
  text?: string;
  kind?: string;
  side?: string;
  line?: number | null;
  player_id?: string | null;
  player_name?: string;
  stat?: string;
  team?: string;
  market?: string;
  odds?: number | null;
  status: string;
  result_value?: number | null;
  match_key?: string;
};

const STATUS: Record<string, string> = {
  open: "Open", won: "Won", lost: "Lost", push: "Push", void: "Void", unsettled: "Unsettled", unparseable: "Text only",
};

function when(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function pickLine(tip: TipRow) {
  if (tip.kind === "prop" && tip.line != null && tip.side) {
    return `${tip.player_name || "Player"} ${tip.side} ${tip.line}${tip.stat ? ` ${tip.stat}` : ""}`;
  }
  if (tip.kind === "fancy" && tip.line != null && tip.side) {
    return `${tip.team || tip.market || "Total"} ${tip.side} ${tip.line}`;
  }
  return null;
}

export function TipCard({ tip }: { tip: TipRow }) {
  const line = pickLine(tip);
  const tone =
    tip.status === "won" ? color.primary :
    tip.status === "lost" ? color.miss :
    tip.status === "open" ? color.foreground :
    color["muted-foreground"];
  const body = (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.name} numberOfLines={1}>{tip.tipster_name || tip.tipster_key}</Text>
        <Text style={styles.when}>{when(tip.posted_at)}</Text>
      </View>
      {line ? (
        <Text style={styles.line}>
          {line}{tip.odds != null ? ` · ${Number(tip.odds).toFixed(2)}` : ""}
        </Text>
      ) : tip.text ? (
        <Text style={styles.text} numberOfLines={3}>{tip.text}</Text>
      ) : null}
      <View style={styles.foot}>
        <Text style={styles.meta}>{tip.source === "twitter" ? "X" : "Telegram"}</Text>
        <Text style={[styles.meta, { color: tone }]}>{STATUS[tip.status] || tip.status}</Text>
        {tip.match_key ? <Text style={styles.meta} numberOfLines={1}>{tip.match_key}</Text> : null}
      </View>
    </View>
  );
  if (tip.player_id) {
    return (
      <Pressable accessibilityRole="button" onPress={() => push(`/player/${tip.player_id}`)}>
        {body}
      </Pressable>
    );
  }
  return body;
}

const styles = StyleSheet.create({
  card: { gap: space.tight, paddingVertical: space.stack, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border },
  head: { flexDirection: "row", justifyContent: "space-between", gap: space.snug },
  name: { ...t.callout, fontFamily: font.bold, flexShrink: 1 },
  when: { ...t.footnote, color: color["muted-foreground"] },
  line: { ...t.body, fontFamily: font.bold },
  text: { ...t.callout, color: color["muted-foreground"] },
  foot: { flexDirection: "row", flexWrap: "wrap", gap: space.tight },
  meta: { ...t.footnote, color: color["muted-foreground"] },
});
