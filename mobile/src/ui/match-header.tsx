import { StyleSheet, View } from "react-native";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { liveBoard, oversToBalls, scoreLabel, teamKey } from "@cricket/engine/live.js";
import { abbr, shortVenue } from "@site/lib/format";
import { teamColors } from "@site/lib/team-colors";
import { cardModel } from "@/lib/card";
import { countdown, dayLabel, localTime, seriesName } from "@/lib/format";
import type { RailItem } from "@/lib/rail";
import { teamTint } from "@/lib/team-tint";
import { useScreenNow } from "@/lib/use-screen-now";
import { BallIcon, BatIcon } from "@/ui/cricket-icons";
import { StatusLabel } from "@/ui/status-label";
import { TeamBadge } from "@/ui/team-badge";
import { Tick } from "@/ui/tick";
import { cap, color, font, num, numLg, space, type, fs, radius, t, w, state, icon, tint } from "@/ui/tokens";
import { hitSlopFor, TOUCH } from "@/ui/platform";

type Score = { display?: string; runs?: number | null; wkts?: number | null; overs?: number | null } | null | undefined;
const CREST = 96;

/** Run rate of a single innings ("4.95"); none for a Test's "152 & 112" or before a ball is bowled (the site's `runRate`). */
function runRate(s: Score) {
  if (s?.runs == null || s.overs == null || /&/.test(s.display || "")) return null;
  const balls = oversToBalls(s.overs);
  return balls ? (s.runs / (balls / 6)).toFixed(2) : null;
}

/**
 * One half of the split band (twin of the site's `SideBlock`): team colour, the crest big and cropped off the outer edge; on the inner side the code and overs, the large
 * score (bat mark beside it while batting, ball mark while bowling; "Yet to bat" for a side that has not) and the run rate. Three fixed rows, so both halves line up.
 */
function Half({ name, score, colour, mirror, live, pending, yet, role }: { name: string; score?: Score; colour: string; mirror?: boolean; live?: boolean; pending?: boolean; yet?: boolean; role?: "bat" | "bowl" }) {
  const total = score?.display ? scoreLabel(score) : null;
  const change = score?.runs == null ? null : score.runs + (score.wkts ?? 0) / 100;
  const rr = runRate(score);
  const figure = (total?.length ?? 0) > 9 ? styles.totalLong : styles.total;
  return (
    <View style={[styles.half, { backgroundColor: teamTint(colour) }]} accessible accessibilityLabel={`${name}${total ? ` ${total}` : yet ? ", yet to bat" : ""}`}>
      <View pointerEvents="none" style={[styles.crest, mirror ? styles.crestRight : styles.crestLeft]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <TeamBadge name={name} size={CREST} />
      </View>
      <View style={[styles.figs, mirror ? styles.figsStart : styles.figsEnd]}>
        <Text style={styles.code}>
          {abbr(name)}
          {score?.overs != null ? <Text style={styles.ovs}>  {score.overs} ov</Text> : null}
        </Text>
        <View style={styles.scoreBox}>
          {role ? (
            <View style={[styles.role, mirror ? styles.roleRight : styles.roleLeft]}>
              {role === "bat" ? <BatIcon size={18} color={color.foreground} label="Batting" /> : <BallIcon size={16} color={tint.white(0.8)} label="Bowling" />}
            </View>
          ) : null}
          {pending && !total ? (
            <View style={styles.pending} />
          ) : total ? (
            live ? <Tick arrow={false} value={change} style={figure}>{total}</Tick> : <Text style={figure}>{total}</Text>
          ) : yet ? (
            <Text style={styles.yet}>Yet to bat</Text>
          ) : (
            <Text style={[figure, styles.dim]}>—</Text>
          )}
        </View>
        <Text style={styles.rr}>{rr ? `RR ${rr}` : " "}</Text>
      </View>
    </View>
  );
}

/** Series · format on the left, the match status on the right (LIVE red caption with the on-air dot, session amber, Final / Started muted): top of the fixture header, above the colour band. */
export function MatchInfoRow({ item }: { item: RailItem }) {
  const now = useScreenNow(1000);
  const f = item.fixture, m = cardModel(item, now);
  const livePulse = m.live && !m.session;
  const badge = m.session || (m.live ? "LIVE" : m.final ? "Final" : m.delayed ? "Delayed" : m.started ? "Started" : "Upcoming");
  const tone = livePulse ? "live" as const : m.session ? "session" as const : "muted" as const;
  return (
    <View style={styles.infoRow} accessibilityRole="header">
      <Text style={styles.infoText} numberOfLines={1}><Text style={styles.infoSeries}>{seriesName(f)}</Text> · {f.fmt || "T20"} · {f.gender === "female" ? "Women" : "Men"}</Text>
      <StatusLabel tone={tone} surface="soft">{badge}</StatusLabel>
    </View>
  );
}

/**
 * Fixture header (site MatchScoreboard): the split band flush at the top, then the not-yet-live details (start, countdown, status, ground).
 * `bare`: inside the fixture flush `scoreShell` — the band is full bleed; `MatchInfoRow` sits above it at the top of the shell. Fancy detail keeps the series line on top and a rounded band.
 */
export function MatchHeader({ item, onShare, onGround, bare }: { item: RailItem; onShare?: () => void; onGround?: () => void; bare?: boolean }) {
  const now = useScreenNow(1000);
  const f = item.fixture, m = cardModel(item, now);
  const place = shortVenue(f.venue) || f.venue;
  const ms = m.when.getTime() - now;
  const a = m.sides[0], b = m.sides[1];
  const [ca, cb] = teamColors(a?.name || f.a, b?.name || f.b);
  // who is batting now comes from the live batters; the other side is fielding (only while the match is on and not on a break)
  const batTeam = m.live && !m.session ? liveBoard(item.live)?.batters?.[0]?.team : "";
  const bat = batTeam ? teamKey(batTeam) : "";
  const roleOf = (name: string) => (bat ? (teamKey(name) === bat ? "bat" as const : "bowl" as const) : undefined);
  const live = m.live && !m.session, pending = m.live && !item.live;
  const aName = a?.name || f.a, bName = b?.name || f.b;
  const showTime = !m.hasScore && !m.live && !m.final && !m.delayed && !m.started;
  const showStatus = bare ? m.final || m.delayed || m.started : !m.live || !!m.session;
  return (
    <View style={bare ? styles.bare : styles.box}>
      {bare ? null : (
        <View style={styles.top}>
          <Text style={styles.series} numberOfLines={1}>{seriesName(f)}</Text>
          <View style={styles.topRight}>
            <Text style={styles.meta}>{f.fmt || "T20"} · {f.gender === "female" ? "Women" : "Men"}</Text>
            {onShare ? (
              <Press accessibilityRole="button" accessibilityLabel="Share" onPress={() => { void Haptics.selectionAsync(); onShare(); }} style={({ pressed }) => [styles.round, pressed && state.pressed]}>
                <Ionicons name="share-outline" size={icon.md} color={color.foreground} />
              </Press>
            ) : null}
          </View>
        </View>
      )}

      <View style={[styles.board, !bare && styles.boardRounded]} accessibilityRole="summary">
        <Half name={aName} score={a?.score} colour={ca} live={live} pending={pending} yet={!a?.score?.display && !!b?.score?.display} role={roleOf(aName)} />
        <Half name={bName} score={b?.score} colour={cb} mirror live={live} pending={pending} yet={!b?.score?.display && !!a?.score?.display} role={roleOf(bName)} />
      </View>

      {(!bare || !m.live) && (
        <View style={bare ? styles.details : undefined}>
          {(bare ? showTime : !m.hasScore && !m.live && !m.final) && (
            <View style={bare ? styles.detailsTime : styles.whenRow}>
              <Text style={bare ? styles.status : styles.whenDay}>{dayLabel(m.when, now)}{m.timed ? `, ${localTime(m.when).toLowerCase()}` : ""}</Text>
              {m.timed && ms > 0 && (
                <Text style={bare ? styles.whenDay : styles.clock}>{bare ? `Starts in ${countdown(ms)}` : countdown(ms)}</Text>
              )}
            </View>
          )}
          {showStatus && <Text style={styles.status}>{m.status}</Text>}
          {place && onGround ? (
            <Press scale={1} onPress={() => { void Haptics.selectionAsync(); onGround(); }} hitSlop={hitSlopFor(TOUCH, 17)} accessibilityRole="link" accessibilityLabel={`Ground: ${f.venue}`} style={({ pressed }) => [styles.ground, pressed && state.pressed]}>
              <Ionicons name="location-outline" size={icon.sm} color={color["muted-foreground"]} />
              <Text style={styles.meta} numberOfLines={1}>{place}</Text>
              <Ionicons name="chevron-forward" size={icon.sm} color={color["muted-foreground"]} />
            </Press>
          ) : place && !m.live ? (
            <Text style={styles.meta}>{place}</Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.snug },
  bare: {},
  details: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.snug, rowGap: space.hair, paddingHorizontal: space.gutter, paddingVertical: space.snug, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  detailsTime: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.snug, rowGap: space.hair },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug },
  topRight: { flexDirection: "row", alignItems: "center", gap: space.snug, flexShrink: 0 },
  series: { ...t.footnoteLabel, color: color.foreground, flex: 1 },
  meta: { ...type.footnote, color: color["muted-foreground"] },
  round: { width: 34, height: 34, borderRadius: 17, backgroundColor: color.secondary, alignItems: "center", justifyContent: "center" },
  board: { flexDirection: "row" },
  boardRounded: { borderRadius: radius.card, overflow: "hidden" },
  half: { flex: 1, minHeight: 88, overflow: "hidden", justifyContent: "center" },
  crest: { position: "absolute", top: 0, bottom: 0, width: CREST, justifyContent: "center" },
  crestLeft: { left: -32 },
  crestRight: { right: -32 },
  figs: { paddingVertical: space.tight, paddingHorizontal: space.inset, gap: 2 },
  figsEnd: { alignItems: "flex-end" },
  figsStart: { alignItems: "flex-start" },
  code: { ...cap, color: color.foreground },
  ovs: { ...type.footnote, ...w.label, color: tint.white(0.7), textTransform: "none" },
  scoreBox: { minHeight: 32, justifyContent: "center" },
  role: { position: "absolute", top: 0, bottom: 0, justifyContent: "center" },
  roleLeft: { right: "100%", marginRight: space.snug },
  roleRight: { left: "100%", marginLeft: space.snug },
  total: { fontSize: fs.display, lineHeight: Math.round(fs.display * 1.15), letterSpacing: -0.4, ...w.dataStrong, color: color.foreground, fontVariant: ["tabular-nums"] },
  totalLong: { fontSize: fs.figure, lineHeight: Math.round(fs.figure * 1.2), letterSpacing: -0.4, ...w.dataStrong, color: color.foreground, fontVariant: ["tabular-nums"] },
  dim: { color: tint.white(0.5) },
  yet: { ...type.callout, ...w.label, color: tint.white(0.75) },
  rr: { ...type.footnote, ...w.label, color: tint.white(0.7), fontVariant: ["tabular-nums"], minHeight: 16 },
  pending: { width: 64, height: 28, borderRadius: radius.sm, backgroundColor: tint.white(0.15) },
  infoRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug, backgroundColor: color.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  infoText: { ...type.footnote, color: color["muted-foreground"], flexShrink: 1 },
  infoSeries: { ...type.footnote, ...w.label, color: tint.white(0.8) },
  whenRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.snug },
  whenDay: { ...type.callout, color: color["muted-foreground"] },
  clock: { ...numLg, fontSize: fs.figure, letterSpacing: -0.44, lineHeight: 26, color: color.foreground },
  status: { ...type.callout, color: color.foreground },
  ground: { flexDirection: "row", alignItems: "center", gap: space.hair, alignSelf: "flex-start", maxWidth: "100%" },
});
