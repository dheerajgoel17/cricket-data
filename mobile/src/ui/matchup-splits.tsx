/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { batterMatchupRows, bowlerHandRows, matchupHeatValue, MIN_SAMPLE, splitCoverage } from "@cricket/engine/matchups.js";
import { FORMATS } from "@cricket/engine/util.js";
import { heatGridRows, rateStep, type HeatRow } from "@site/lib/heat";
import { Text } from "@/ui/text";
import { EmptyState } from "@/ui/empty-state";
import { Button } from "@/ui/button";
import { DataTable } from "@/ui/data-table";
import { push } from "@/lib/nav";
import { playerLabel } from "@/lib/player-label";
import { useStore } from "@/lib/use-store";
import { color, radius, space, surface, tint, cap, t, d } from "@/ui/tokens";

const COVERAGE = "Style / hand from player profiles — not ball-tracking.";

const CELL: Record<string, [string, string]> = {
  "2": [tint.primary(0.45), color.primary],
  "1": [tint.primary(0.2), color.primary],
  "0": [tint.amber(0.25), color.amber],
  "-1": [tint.miss(0.2), color.miss],
  "-2": [tint.miss(0.45), color.miss],
};

function cellTone(p: number | null): [string, string] {
  const s = rateStep(p);
  if (s == null) return [color.muted, color["muted-foreground"]];
  return CELL[String(s)] || [color.muted, color["muted-foreground"]];
}

function HeatTable({ title, cols, rows, caption }: {
  title: string;
  cols: string[];
  rows: HeatRow[];
  caption?: string;
}) {
  if (!rows.length) return null;
  return (
    <View style={styles.wrap} accessibilityLabel={title}>
      <View style={styles.table}>
        <View style={styles.head}>
          <Text style={[styles.headLab, styles.labCol]} />
          {cols.map((c) => (
            <Text key={c} style={[styles.headLab, styles.cellCol]}>{c}</Text>
          ))}
        </View>
        {rows.map((r) => (
          <View key={r.label} style={styles.row}>
            <Text style={[styles.label, styles.labCol]} numberOfLines={1}>{r.label}</Text>
            {r.cells.map((cell, j) => {
              const [bg, fg] = cellTone(cell.p);
              return (
                <View key={cols[j] || j} style={styles.cellCol}>
                  <View style={[styles.cell, { backgroundColor: bg }]}>
                    <Text style={[styles.cellText, { color: fg }]}>{cell.text}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

function rowsToHeat(rows: any[], metrics: { key: string; label: string }[]) {
  return heatGridRows(metrics.map((m) => ({
    label: m.label,
    values: rows.map((r) => matchupHeatValue(r, m.key as "sr" | "avg" | "boundary" | "dot")),
  })));
}

function sampleNote(rows: { n: number; low?: boolean }[], cover: { covered: number; total: number }, fmt: string) {
  const thin = rows.some((r) => r.low || r.n < MIN_SAMPLE);
  const n = rows.reduce((s, r) => s + (r.n || 0), 0);
  const balls = `Ball-by-ball for ${cover.covered} of ${cover.total} ${fmt} innings.`;
  return thin
    ? `${COVERAGE} Small sample (n=${n} balls; need ≥${MIN_SAMPLE} per bucket). ${balls}`
    : `${COVERAGE} n=${n} balls. ${balls}`;
}

export function PlayerMatchupSplits({ store, playerIdx, fmt }: { store: any; playerIdx: number; fmt: string }) {
  const q = useQuery({
    queryKey: ["player-matchups", playerIdx, fmt],
    queryFn: async () => {
      await store.loadPlayerFamilies(playerIdx, ["mw", "bw"]);
      const { bat, bowl } = await store.playerRows(playerIdx);
      return {
        bat: batterMatchupRows(bat, { fmt }),
        bowl: bowlerHandRows(bowl, { fmt }),
        hasMw: !!(store.index?.mw),
        batCover: splitCoverage(bat, FORMATS.indexOf(fmt)),
        bowlCover: splitCoverage(bowl, FORMATS.indexOf(fmt)),
      };
    },
    enabled: !!store && playerIdx >= 0,
    staleTime: 60 * 60_000,
  });
  if (q.isLoading || !q.data) return null;
  const bat = q.data.bat || [];
  const bowl = q.data.bowl || [];
  if (!bat.length && !bowl.length) {
    return (
      <View style={styles.section}>
        <Text style={styles.title} accessibilityRole="header">Matchups</Text>
        <EmptyState
          title={q.data.hasMw ? "No profile-backed balls" : "No matchup splits yet"}
          body={q.data.hasMw
            ? "No pace/spin or LHB/RHB sample in this format yet — unknown bowling styles are left out, never guessed."
            : "This build has no profile-backed pace/spin or hand splits. Style and hand come from player profiles, not ball-tracking."}
        />
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <Text style={styles.title} accessibilityRole="header">Matchups</Text>
        <Text style={styles.aside}>{fmt}</Text>
      </View>
      {bat.length ? (
        <View style={styles.block}>
          <Text style={styles.sub}>Batter · {bat.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</Text>
          <HeatTable title="Batter matchups" cols={bat.map((r: any) => r.short)} rows={rowsToHeat(bat, [
            { key: "sr", label: "Strike rate" },
            { key: "avg", label: "Average" },
            { key: "boundary", label: "Boundary %" },
          ])} caption={sampleNote(bat, q.data.batCover, fmt)} />
        </View>
      ) : null}
      {bowl.length ? (
        <View style={styles.block}>
          <Text style={styles.sub}>Bowler · {bowl.map((r: any) => `${r.short} ${r.n}`).join(" · ")}</Text>
          <HeatTable title="Bowler matchups" cols={bowl.map((r: any) => r.short)} rows={rowsToHeat(bowl, [
            { key: "sr", label: "Econ (r/b×100)" },
            { key: "boundary", label: "Boundary %" },
            { key: "dot", label: "Dot %" },
          ])} caption={sampleNote(bowl, q.data.bowlCover, fmt)} />
        </View>
      ) : null}
    </View>
  );
}

/** Opponents listed before "Show all". */
const PAIRS_SHOWN = 10;
const PAIR_SIDES = { vs: { label: "Bowlers faced", column: "Bowler" }, vb: { label: "Batters bowled to", column: "Batter" } } as const;
const share = (v: number | null) => (v == null ? "-" : `${Math.round(v * 100)}%`);

type PairRow = { opp: number; balls: number; runs: number; outs: number; sr: number | null; dot: number | null; boundary: number | null; low: boolean };
type PairSide = { side: keyof typeof PAIR_SIDES; cover: { covered: number; total: number }; rows: PairRow[] };

/** `sheet`: the next opponent's sheet the rows are narrowed to ("Sharks squad"); the full table below it carries the coverage note. */
function PairTable({ side, rows, cover, fmt, name, path, sheet }: PairSide & { fmt: string; name: (opp: number) => string; path: (opp: number) => string; sheet?: string }) {
  const [all, setAll] = useState(false);
  const { column } = PAIR_SIDES[side];
  const label = sheet ? `In the ${sheet}: ${PAIR_SIDES[side].label.toLowerCase()}` : PAIR_SIDES[side].label;
  const shown = all ? rows : rows.slice(0, PAIRS_SHOWN);
  return (
    <View style={styles.block} accessibilityLabel={label}>
      <Text style={styles.sub}>{label} · {rows.length}</Text>
      <DataTable bleed columns={[column, "Balls", "Runs", "Outs", "SR", "Dot", "4s+6s"]} flex={[2.2, 1, 1, 1, 1, 1, 1]}
        onRowPress={(i) => push(`${path(shown[i].opp)}?fmt=${FORMATS.indexOf(fmt)}`)}
        rows={shown.map((r) => [name(r.opp), r.balls, r.runs, r.outs, r.low || r.sr == null ? "-" : r.sr.toFixed(0), share(r.low ? null : r.dot), share(r.low ? null : r.boundary)])} />
      {rows.length > PAIRS_SHOWN ? <View style={styles.more}><Button variant="secondary" size="sm" label={all ? "Show fewer" : `Show all ${rows.length}`} onPress={() => setAll(!all)} /></View> : null}
      {sheet ? null : <Text style={styles.caption}>Ball-by-ball for {cover.covered} of {cover.total} {fmt} innings. Runs off the bat; outs are the bowler’s wickets, so no run outs. Rates from {MIN_SAMPLE} balls.</Text>}
    </View>
  );
}

/** The site's `PlayerHeadToHead`: records against named bowlers and batters in this format (career, official ball-by-ball only). */
export function PlayerHeadToHead({ store, playerIdx, fmt, facing }: { store: any; playerIdx: number; fmt: string; facing?: { team: string; confirmed: boolean; ids: Set<number> } | null }) {
  const names = useStore().data?.names;
  const q = useQuery({
    queryKey: ["player-pairs", playerIdx, fmt],
    queryFn: () => store.headToHead(playerIdx, fmt) as Promise<PairSide[]>,
    enabled: !!store?.index?.vs && playerIdx >= 0,
    staleTime: 60 * 60_000,
  });
  if (!q.data?.length) return null;
  const sheet = facing ? `${facing.team} ${facing.confirmed ? "XI" : "squad"}` : "";
  const next = facing ? q.data.map((s) => ({ ...s, rows: s.rows.filter((r) => facing.ids.has(r.opp)) })).filter((s) => s.rows.length) : [];
  const name = (opp: number) => playerLabel(store, names, opp);
  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <Text style={styles.title} accessibilityRole="header">Head to head</Text>
        <Text style={styles.aside}>{fmt} career</Text>
      </View>
      {next.map((s) => <PairTable key={`next-${s.side}-${playerIdx}-${fmt}`} {...s} fmt={fmt} name={name} path={(o) => store.playerPath(o)} sheet={sheet} />)}
      {facing && !next.length ? <Text style={styles.sub}>No balls on record against anyone in the {sheet}.</Text> : null}
      {q.data.map((s) => <PairTable key={`${s.side}-${playerIdx}-${fmt}`} {...s} fmt={fmt} name={name} path={(o) => store.playerPath(o)} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.stack },
  headRow: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.gutter },
  title: { ...cap, color: color["muted-foreground"], flex: 1 },
  aside: { ...t.footnote, color: color["muted-foreground"] },
  sub: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
  block: { gap: space.snug },
  more: { alignItems: "flex-start", paddingHorizontal: space.gutter },
  wrap: { gap: space.snug },
  table: { ...surface.card, marginHorizontal: space.gutter, paddingVertical: space.hair },
  head: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.snug, paddingVertical: space.tight, gap: space.tight },
  headLab: { ...cap, color: color["muted-foreground"] },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.snug, paddingVertical: 2, gap: space.tight },
  labCol: { flex: 1.4, minWidth: 0 },
  cellCol: { flex: 1, minWidth: 0, alignItems: "center" },
  label: { ...t.calloutLabel, color: color.foreground },
  cell: { minHeight: 32, alignSelf: "stretch", paddingHorizontal: space.tight, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  cellText: { ...d.caption },
  caption: { ...t.footnote, color: color["muted-foreground"], paddingHorizontal: space.gutter },
});
