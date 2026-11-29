import { Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { Text } from "@/ui/text";
import { Ionicons } from "@expo/vector-icons";
import { color, d, dStrong, icon, radius, space, surface, t, tint, cap, fs } from "@/ui/tokens";
import { Badge } from "@/ui/badge";
import Svg, { Line, Polyline } from "react-native-svg";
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

const SETTLED = ["won", "lost", "push"];
export const units = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(2)}u`;

export type TipsterAgg = { tipster_key: string; tipster_name: string; avatar?: string; source?: string; won: number; lost: number; settled: number; pnl_u: number };

/** Record of one tipster, or of all of them: W–L, hit rate (won ÷ won + lost) and units. Twin of the site's `summarize`. */
export function summarize(rows: TipsterAgg[]) {
  const t0 = rows.reduce((a, r) => ({ won: a.won + r.won, lost: a.lost + r.lost, settled: a.settled + r.settled, pnl: a.pnl + (r.pnl_u || 0) }), { won: 0, lost: 0, settled: 0, pnl: 0 });
  return { ...t0, hit: t0.won + t0.lost ? t0.won / (t0.won + t0.lost) : null };
}
const pnlColor = (n: number) => (n > 0 ? color.primary : n < 0 ? color.miss : color["muted-foreground"]);

/** Status mark: Open, Won (tick), Lost (cross), Push / Void / Text only (muted). */
export function TipStatus({ status }: { status: string }) {
  const label = STATUS[status] || status;
  if (status === "won") return <View style={[styles.status, { backgroundColor: tint.primary(0.15) }]}><Ionicons name="checkmark" size={icon.xs} color={color.primary} /><Text style={[styles.statusText, { color: color.primary }]}>{label}</Text></View>;
  if (status === "lost") return <View style={[styles.status, { backgroundColor: tint.miss(0.15) }]}><Ionicons name="close" size={icon.xs} color={color.miss} /><Text style={[styles.statusText, { color: color.miss }]}>{label}</Text></View>;
  if (status === "open") return <Badge variant="outline">{label}</Badge>;
  return <Badge variant="secondary">{label}</Badge>;
}

/** One tipster tip: who and when, the pick with its price, and (once settled) the result and units. Twin of the site's `TipCard`. */
export function TipCard({ tip }: { tip: TipRow }) {
  const line = pickLine(tip);
  const name = tip.tipster_name || tip.tipster_key;
  const settled = SETTLED.includes(tip.status);
  const pnl = tip.pnl_u != null && settled ? Number(tip.pnl_u) : null;
  const stake = `${tip.action === "lay" ? "Lay" : "Back"} ${tip.units != null && Number.isFinite(Number(tip.units)) ? Number(tip.units) : 1}u`;
  const body = (
    <View style={styles.card}>
      <View style={styles.head}>
        <TipsterFace name={name} avatar={tip.tipster_avatar} source={tip.source} size={32} />
        <View style={styles.who}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.when} numberOfLines={1}>{tip.source === "twitter" ? "X" : "Telegram"} · {when(tip.posted_at)}</Text>
        </View>
        <TipStatus status={tip.status} />
      </View>
      {line ? (
        <View style={styles.pick}>
          <View style={styles.pickText}>
            <Text style={styles.line}>{line.charAt(0).toUpperCase() + line.slice(1)}</Text>
            <Text style={styles.when} numberOfLines={1}><Text style={styles.stake}>{stake}</Text>{tip.match_key ? ` · ${tip.match_key}` : ""}</Text>
          </View>
          {tip.odds != null ? (
            <View style={styles.odds}>
              <Text style={styles.oddsCap}>Odds</Text>
              <Text style={styles.oddsValue}>{Number(tip.odds).toFixed(2)}</Text>
            </View>
          ) : null}
        </View>
      ) : tip.text ? (
        <Text style={styles.text} numberOfLines={3}>{tip.text}</Text>
      ) : null}
      {settled && (tip.result_value != null || pnl != null) ? (
        <View style={styles.result}>
          <Text style={styles.when}>{tip.result_value != null ? <>Result <Text style={styles.stake}>{tip.result_value}</Text></> : "Settled"}</Text>
          {pnl != null ? <Text style={[styles.pnl, { color: pnlColor(pnl) }]}>{units(pnl)}</Text> : null}
        </View>
      ) : null}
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

/** Tipster record card for the Tips rail: face, name, W–L, hit rate and units. No key = "All tipsters". Twin of the site's `TipsterCard`. */
export function TipsterCard({ a, selected, onSelect }: { a: TipsterAgg; selected: boolean; onSelect: () => void }) {
  const name = a.tipster_name || a.tipster_key || "All tipsters";
  const s = summarize([a]);
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected }} onPress={onSelect} style={[styles.tipster, selected && styles.tipsterOn]}>
      <View style={styles.tipsterHead}>
        {a.tipster_key ? <TipsterFace name={name} avatar={a.avatar} source={a.source} size={28} /> : null}
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
      </View>
      {s.settled ? (
        <View style={styles.tipsterStats}>
          <Text style={styles.record}>{s.won}–{s.lost}<Text style={styles.when}>{s.hit != null ? `  ${Math.round(s.hit * 100)}%` : ""}</Text></Text>
          <Text style={[styles.unit, { color: pnlColor(s.pnl) }]}>{units(s.pnl)}</Text>
        </View>
      ) : (
        <Text style={styles.when}>No settled tips yet</Text>
      )}
    </Pressable>
  );
}

/** Settled / Hit rate / Units tiles for the chosen tipster (or all). Twin of the site's `StatTile` row. */
export function TipsRecord({ rows }: { rows: TipsterAgg[] }) {
  const s = summarize(rows);
  const tiles: [string, string, string, string?][] = [
    ["Settled", String(s.settled), `${s.won}–${s.lost}`],
    ["Hit rate", s.hit != null ? `${Math.round(s.hit * 100)}%` : "–", "of decided"],
    ["Units", units(s.pnl), "flat stakes", pnlColor(s.pnl)],
  ];
  return (
    <View style={styles.tiles} accessibilityLabel="Record">
      {tiles.map(([k, v, sub, c]) => (
        <View key={k} style={styles.tile}>
          <Text style={styles.cap}>{k}</Text>
          <Text style={[styles.tileValue, c ? { color: c } : null]} numberOfLines={1}>{v}</Text>
          <Text style={styles.when}>{sub}</Text>
        </View>
      ))}
    </View>
  );
}

/** Cumulative units after each settled tip, oldest first (the feed is newest first). Twin of the site's `pnlSeries`. */
export function pnlSeries(tips: TipRow[]): number[] {
  let run = 0;
  return tips.filter((x) => SETTLED.includes(x.status) && x.pnl_u != null).reverse().map((x) => (run += Number(x.pnl_u)));
}

/** Units curve with a dashed zero line. Twin of the site's `PnlCurve`; needs two settled tips. */
export function PnlCurve({ series }: { series: number[] }) {
  if (series.length < 2) return null;
  const pts = [0, ...series];
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const end = series[series.length - 1];
  const y = (v: number) => 36 - ((v - lo) / span) * 32;
  return (
    <View style={styles.pnlCard} accessibilityRole="image" accessibilityLabel={`Units over the last ${series.length} settled tips, now ${units(end)}`}>
      <View style={styles.pnlHead}>
        <Text style={styles.cap}>P&L</Text>
        <Text style={[styles.unit, { color: pnlColor(end) }]}>{units(end)}<Text style={styles.when}>  last {series.length} settled</Text></Text>
      </View>
      <Svg width="100%" height={64} viewBox="0 0 100 40" preserveAspectRatio="none">
        <Line x1="0" x2="100" y1={y(0)} y2={y(0)} stroke={color["muted-foreground"]} strokeOpacity={0.4} strokeDasharray="2 2" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <Polyline fill="none" stroke={end >= 0 ? color.primary : color.miss} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={pts.map((v, i) => `${(i / (pts.length - 1)) * 100},${y(v)}`).join(" ")} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  pnlCard: { ...surface.card, padding: space.inset, gap: space.snug },
  pnlHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  card: { ...surface.card, padding: space.inset, gap: space.snug },
  head: { flexDirection: "row", alignItems: "center", gap: space.snug },
  who: { flex: 1, minWidth: 0 },
  face: { overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.muted, borderWidth: StyleSheet.hairlineWidth, borderColor: color.border },
  initials: { ...t.caption, color: color.foreground, fontWeight: "600" },
  badge: { position: "absolute", alignItems: "center", justifyContent: "center", backgroundColor: color.card, borderWidth: StyleSheet.hairlineWidth, borderColor: color.background },
  name: { ...t.calloutStrong, flexShrink: 1 },
  when: { ...t.footnote, color: color["muted-foreground"] },
  stake: { ...t.footnoteLabel, color: color.foreground },
  status: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 999, paddingHorizontal: space.snug, paddingVertical: 2 },
  statusText: { ...t.captionStrong },
  pick: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: space.snug },
  pickText: { flex: 1, minWidth: 0, gap: 2 },
  line: { ...t.bodyStrong, fontSize: fs.title, lineHeight: fs.title + 4 },
  odds: { alignItems: "flex-end" },
  oddsCap: { ...cap, color: color["muted-foreground"] },
  oddsValue: { ...dStrong.title, fontSize: fs.stat, lineHeight: fs.stat + 2 },
  text: { ...t.callout, color: color["muted-foreground"], backgroundColor: tint.white(0.04), borderRadius: radius.control, padding: space.snug },
  result: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, paddingTop: space.snug },
  pnl: { ...dStrong.body },
  tipster: { width: 160, ...surface.card, padding: space.snug, gap: space.snug, borderWidth: 1, borderColor: color.hairline },
  tipsterOn: { borderColor: color.primary, backgroundColor: tint.primary(0.1) },
  tipsterHead: { flexDirection: "row", alignItems: "center", gap: space.snug },
  tipsterStats: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  record: { ...d.body },
  unit: { ...d.callout },
  tiles: { flexDirection: "row", gap: space.snug },
  tile: { flex: 1, ...surface.card, padding: space.snug, gap: 2 },
  cap: { ...cap, color: color["muted-foreground"] },
  tileValue: { ...dStrong.title },
});
