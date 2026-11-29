import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { Text } from "@/ui/text";
import { color, space, t } from "@/ui/tokens";
import { push } from "@/lib/nav";
import { SourceMark } from "@/ui/source-mark";

export type TipRow = {
  id: string;
  source: "telegram" | "twitter";
  tipster_key: string;
  tipster_name?: string;
  tipster_avatar?: string;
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
  action?: string;
  units?: number | null;
  status: string;
  result_value?: number | null;
  pnl_u?: number | null;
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

const MATCH_MARKETS: Record<string, string> = {
  match_total_boundaries: "Match boundaries",
  match_total_fours: "Match fours",
  match_total_sixes: "Match sixes",
  match_total_impact_overs: "Match impact overs",
};

function pickLine(tip: TipRow) {
  if (tip.kind === "prop" && tip.line != null && tip.side) {
    return `${tip.player_name || "Player"} ${tip.side} ${tip.line}${tip.stat ? ` ${tip.stat}` : ""}`;
  }
  if (tip.kind === "fancy" && tip.line != null && tip.side) {
    if (tip.market === "match_winner") return `${tip.team || "Team"} to win`;
    if (tip.market === "match_draw") return "Draw";
    const label = (tip.market && MATCH_MARKETS[tip.market]) || tip.team || tip.market || "Total";
    return `${label} ${tip.side} ${tip.line}`;
  }
  return null;
}

function stakeLabel(tip: TipRow) {
  const action = tip.action === "lay" ? "Lay" : "Back";
  const u = tip.units != null && Number.isFinite(Number(tip.units)) ? Number(tip.units) : 1;
  const odds = tip.odds != null ? ` @ ${Number(tip.odds).toFixed(2)}` : "";
  return `${action} ${u}u${odds}`;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function TipsterFace({
  name,
  avatar,
  source,
  size = 36,
}: {
  name: string;
  avatar?: string;
  source?: "telegram" | "twitter" | string;
  size?: number;
}) {
  const badge = Math.max(14, Math.round(size * 0.38));
  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={{ width: size, height: size }} contentFit="cover" recyclingKey={avatar} cachePolicy="memory-disk" />
        ) : (
          <Text style={styles.initials}>{initials(name)}</Text>
        )}
      </View>
      {source ? (
        <View style={[styles.badge, { width: badge, height: badge, borderRadius: badge / 2, right: -2, bottom: -2 }]}>
          <SourceMark source={source} size={Math.round(badge * 0.55)} tint={color.foreground} />
        </View>
      ) : null}
    </View>
  );
}

export function TipCard({ tip }: { tip: TipRow }) {
  const line = pickLine(tip);
  const name = tip.tipster_name || tip.tipster_key;
  const tone =
    tip.status === "won" ? color.primary :
    tip.status === "lost" ? color.miss :
    tip.status === "open" ? color.foreground :
    color["muted-foreground"];
  const body = (
    <View style={styles.card}>
      <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size={36} />
      <View style={styles.body}>
        <View style={styles.head}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.when}>{when(tip.posted_at)}</Text>
        </View>
        {line ? (
          <Text style={styles.line}>
            {line} · {stakeLabel(tip)}
          </Text>
        ) : tip.text ? (
          <Text style={styles.text} numberOfLines={3}>{tip.text}</Text>
        ) : null}
        <View style={styles.foot}>
          <Text style={styles.meta}>{tip.source === "twitter" ? "X" : "Telegram"}</Text>
          <Text style={[styles.meta, { color: tone }]}>{STATUS[tip.status] || tip.status}</Text>
          {tip.pnl_u != null && (tip.status === "won" || tip.status === "lost" || tip.status === "push") ? (
            <Text style={styles.meta}>{tip.pnl_u > 0 ? "+" : ""}{Number(tip.pnl_u).toFixed(2)}u</Text>
          ) : null}
          {tip.result_value != null && ["won", "lost", "push"].includes(tip.status) ? <Text style={styles.meta}>Result {tip.result_value}</Text> : null}
          {tip.match_key ? <Text style={styles.meta} numberOfLines={1}>{tip.match_key}</Text> : null}
        </View>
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
  card: { flexDirection: "row", gap: space.snug, paddingVertical: space.stack, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  body: { flex: 1, minWidth: 0, gap: space.tight },
  face: { overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.muted, borderWidth: StyleSheet.hairlineWidth, borderColor: color.border },
  initials: { ...t.caption, color: color.foreground, fontWeight: "600" },
  badge: { position: "absolute", alignItems: "center", justifyContent: "center", backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.background },
  head: { flexDirection: "row", justifyContent: "space-between", gap: space.snug },
  name: { ...t.calloutStrong, flexShrink: 1 },
  when: { ...t.footnote, color: color["muted-foreground"] },
  line: { ...t.bodyStrong },
  text: { ...t.callout, color: color["muted-foreground"] },
  foot: { flexDirection: "row", flexWrap: "wrap", gap: space.tight, alignItems: "center" },
  meta: { ...t.footnote, color: color["muted-foreground"] },
});
