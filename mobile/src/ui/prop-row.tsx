/* eslint-disable @typescript-eslint/no-explicit-any */
import { useQueryClient } from "@tanstack/react-query";
import { storeQuery } from "@/lib/data";
import { StatusLabel } from "@/ui/status-label";
import { memo } from "react";
import type * as React from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { useAuth } from "@/lib/auth";
import { addSaved, propKey } from "@/lib/saved";
import { toast } from "@/ui/toast";
import { SubLines } from "@/ui/book-table";
import { fmtIndex, isMultiDay } from "@cricket/engine/util.js";
import { SwipeSave } from "@/ui/swipe-save-row";
import { canSwipeSave } from "@/ui/swipe-save";
import { Press } from "@/ui/press";
import { Text } from "@/ui/text";
import { scopeTag } from "@cricket/engine/lines.js";
import { nbFitTag, propSideLabel, sideRate, rowStatLabel } from "@cricket/engine/props-view.js";
import { WIN_LABEL, type Win } from "@site/lib/screener";
import { ScanFigure, ScanFigureGap } from "@/ui/scan-figure";
import { odds } from "@site/lib/format";
import type { Quote, Row } from "@/lib/hot";
import { openPlayer, push } from "@/lib/nav";
import { MiniBars } from "@/ui/mini-bars";
import { PlayerAvatar } from "@/ui/player-avatar";
import { ResultStamp, sideStamp } from "@/ui/result-stamp";
import { TeamBadge } from "@/ui/team-badge";
import { InPlayBadge } from "@/ui/live-bits";
import { rowHeldAt } from "@cricket/engine/inplay-lines.js";
import { LineMove } from "@/ui/line-move";
import type { Standing } from "@/ui/tick";
import type { LinePhase } from "@site/lib/line-phase";
import { color, control, figure, font, space, type, t, d, w } from "@/ui/tokens";

/**
 * Compact PropLines twin (native has no dense table): avatar · name · O/U sideLetter + price · hit rate over `win` with the model edge · MiniBars.
 * Not in XI / Score unavailable replace MiniBars. Match Live stays on fixtures; In play line = in-play line/odds (hidden on In-play tab except Suspended).
 */
function PropRowView({ r, i, soFar, out, bars = true, linePhase, win = "l10" }: { r: Row; i: number; soFar: Standing | null; out: boolean; bars?: boolean; linePhase?: LinePhase; /** The window the row's `side` and `edge` were worked out on. */ win?: Win }) {
  const rate = r[win]; // counted for the over
  const hitRate = sideRate(rate?.p ?? null, r.side) as number | null;
  const winLabel = win === "season" ? String(new Date().getFullYear()) : WIN_LABEL[win];
  const label = rowStatLabel(r.stat);
  const binary = r.stat === "caught";
  const inPlay = !out && r.quotes.some((q: Quote) => q.live);
  const heldAt = rowHeldAt(r);
  const held = heldAt != null;
  const showInPlayBadge = inPlay && (linePhase === "inplay" ? held : linePhase !== "pre");
  const under = r.side === "under";
  const moved = out || inPlay ? undefined : r.quotes.find((q: Quote) => q.moved && q.line === r.line)?.moved;
  const sideLetter = propSideLabel(r.stat, under);
  const price = under ? r.under : r.over;
  const quote = binary ? [r.over > 1 && "Yes " + odds(r.over), r.under > 1 && "No " + odds(r.under)].filter(Boolean).join(" · ") : "";
  const open = r.idx >= 0 ? () => binary ? push(`/player/${r.idx}?pid=${encodeURIComponent(r.pid)}`) : openPlayer(r) : undefined;
  const scope = (scopeTag as any)(r.fmt, r.inn) as string;
  const stamp = !out ? sideStamp(r.side, soFar?.verdict ?? null) : null;
  const { user, openSignIn } = useAuth();
  const qc = useQueryClient();
  const save = () => {
    if (!user) { openSignIn(); return; }
    // saved by position, as the site does, so it is looked up in this app's own list first
    void qc.ensureQueryData(storeQuery).then(({ store }) => {
      const at = store.P.id.indexOf(r.pid);
      return at < 0 ? false : addSaved(qc, user.id, propKey(at, r.stat, r.line, fmtIndex(r.fmt)));
    }).catch(() => false).then((ok) => {
      toast(ok ? "Saved" : "Could not save. Try again.");
      void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
    });
  };
  const scoreGap = !out && inPlay && (soFar == null || (soFar.v == null && soFar.state !== "void"));
  const fitTag = !out ? nbFitTag(r.expected, r.model_prob) : "";
  return (
    <View style={i > 0 ? styles.sep : undefined}>
      <SwipeSave enabled={canSwipeSave(r.idx) && !binary && !out} onSave={save}>
      <Press
        scale={1}
        onPress={open}
        accessibilityRole={open ? "link" : undefined}
        accessibilityLabel={`${r.name}, ${binary ? label + " " + quote : sideLetter + " " + r.line + " " + label}${!binary && price > 1 ? `, ${odds(price)}` : ""}${moved ? `, line moved from ${moved.from}` : ""}${fitTag ? `, ${fitTag}` : ""}${!out && hitRate != null ? `, hit rate ${Math.round(hitRate * 100)}% ${winLabel}` : ""}${r.edge != null ? `, edge ${(r.edge * 100).toFixed(0)}` : ""}`}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <PlayerAvatar pid={r.pid} team={r.team} test={isMultiDay(r.fmt)} size={control} name={r.name} />
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
            {r.team ? <TeamBadge name={r.team} size={18} /> : null}
          </View>
          {!out ? (
            <View style={styles.priceRow}>
              <Text style={[styles.priceLine, held && !stamp && styles.stale]} numberOfLines={1}>
                {binary ? <>{label}{scope ? " · " + scope : ""}<Text style={styles.odds}> {quote}</Text></> : <>
                  <Text style={{ color: under ? color.foreground : color.primary }}>{sideLetter}</Text>
                  {" "}{r.line}{" "}{label}{scope ? " · " + scope : ""}
                  {price > 1 ? <Text style={styles.odds}> {odds(price)}</Text> : null}
                </>}
              </Text>
              {moved ? <LineMove from={moved.from} line={r.line} /> : null}
              {stamp ? <ResultStamp kind={stamp} /> : null}
              {/* on the line's row, which wraps: beside the name it cut the name short */}
              {showInPlayBadge ? <InPlayBadge held={held} heldAt={heldAt} /> : null}
            </View>
          ) : (
            <Text style={styles.outLine}>{r.line} <Text style={styles.outStat}>{label}</Text></Text>
          )}
          {fitTag ? <Text style={styles.fitLine} numberOfLines={1}>{fitTag}</Text> : null}
        </View>
        {!out && (r.last.length || rate?.played) ? <ScanFigure label={winLabel} p={hitRate} n={rate?.played ?? 0} edge={r.edge} /> : <ScanFigureGap />}
        {out ? (
          <View style={styles.statusSlot}><StatusLabel tone="muted" surface="outline">Not in XI</StatusLabel></View>
        ) : soFar?.state === "void" ? (
          <View style={styles.statusSlot}><StatusLabel tone="muted" surface="outline">Void</StatusLabel></View>
        ) : scoreGap ? (
          <View style={styles.statusSlot}><Text style={styles.statusMark}>{r.last.length ? "Score unavailable" : "History unavailable"}</Text></View>
        ) : bars && r.last.length ? (
          <MiniBars last={r.last} line={r.line} max={r.max} width={72} />
        ) : bars ? (
          <View style={styles.statusSlot} />
        ) : (
          <View />
        )}
      </Press>
      </SwipeSave>
      <SubLines lines={r.subLines} />
    </View>
  );
}

/** One line of the Custom line tab: the same row as a prop (avatar · name · flag, line under it, a right-hand figure, MiniBars), the figure being the hit rate instead of the edge. */
export function TrendRow({ i, pid, team, name, desc, rate, fair, last, line, onPress }: { i: number; pid: string; team: string; name: string; desc: React.ReactNode; rate: number; fair: string; last: { v: number; s: "hit" | "miss" | "push" }[]; line: number; onPress: () => void }) {
  return (
    <View style={i > 0 ? styles.sep : undefined}>
      <Press scale={1} onPress={onPress} accessibilityRole="link" accessibilityLabel={`${name}, hit ${Math.round(rate * 100)}%, fair ${fair}`} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <PlayerAvatar pid={pid} team={team} size={control} name={name} />
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            <TeamBadge name={team} size={18} />
          </View>
          <Text style={styles.priceLine} numberOfLines={1}>{desc}</Text>
        </View>
        <View style={styles.edge}>
          <Text style={styles.edgeLabel} numberOfLines={1} maxFontSizeMultiplier={1}>Hit</Text>
          <Text style={[styles.edgeValue, { color: color.primary }]}>{Math.round(rate * 100)}%</Text>
        </View>
        <MiniBars last={last} line={line} width={72} />
      </Press>
    </View>
  );
}

export const pct = (p: number | null) => (p == null ? "–" : `${Math.round(p * 100)}%`);

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  pressed: { backgroundColor: color["surface-hover"] },
  main: { flex: 1, minWidth: 0, gap: space.hair },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.tight },
  name: { ...t.bodyStrong, color: color.foreground, flexShrink: 1 },
  statusSlot: { width: 72, minHeight: 36, alignItems: "center", justifyContent: "center" },
  statusMark: { ...t.captionLabel, color: color["muted-foreground"], textAlign: "center", textTransform: "uppercase", letterSpacing: 0.4 },
  stale: { opacity: 0.6 },
  priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.hair, rowGap: 2 },
  priceLine: { ...t.calloutLabel, color: color.foreground, flexShrink: 1 },
  odds: { ...w.data, fontVariant: ["tabular-nums"], color: color["muted-foreground"] },
  fitLine: { ...type.caption, textTransform: "uppercase", letterSpacing: 0.4, color: color["muted-foreground"] },
  outLine: { ...d.callout, color: color["muted-foreground"] },
  outStat: { textTransform: "uppercase", letterSpacing: 0.4 },
  edge: { width: 44, alignItems: "center", gap: space.hair, paddingHorizontal: space.tight },
  edgeLabel: { ...type.caption, textTransform: "uppercase", letterSpacing: 0.4, color: color["muted-foreground"] },
  edgeValue: { ...figure, ...w.data },
});

type PropRowProps = Parameters<typeof PropRowView>[0];
/** Re-rendered only when its row, place, or the live standing on it changed. */
export const PropRow = memo(PropRowView, (a: PropRowProps, b: PropRowProps) => a.r === b.r && a.i === b.i && a.out === b.out && a.bars === b.bars && a.linePhase === b.linePhase && a.win === b.win && JSON.stringify(a.soFar) === JSON.stringify(b.soFar));
