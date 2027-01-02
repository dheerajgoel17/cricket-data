/* eslint-disable @typescript-eslint/no-explicit-any */
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import { useIsFocused } from "expo-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { liveForFixture, liveOnHome } from "@cricket/engine/live.js";
import { moveLabel, sameFixture, tickerMoves } from "@cricket/engine/lines.js";
import { fmtOdds, oddsMove } from "@cricket/engine/market-series.js";
import { fmtIndex } from "@cricket/engine/util.js";
import { fixturesQuery, linesQuery, liveQuery, oddsOpenQuery } from "@/lib/queries";
import { storeQuery } from "@/lib/data";
import { push } from "@/lib/nav";
import { Text } from "@/ui/text";
import { HScroll } from "@/ui/h-scroll";
import { statLabel } from "@/ui/line-move";
import { color, num, space, t } from "@/ui/tokens";

/** `line`: a book moved the line. `price`: the over price moved at the same line. `odds`: a live match's odds since they were first logged (`player` is the side). */
export type TickerMove = { what: "line" | "price" | "odds"; fixture?: string; line?: number; t: "line" | "fancy"; pid?: string; player?: string; stat?: string; key?: string; team?: string; inn?: number; fmt?: string; match: string; start_utc: string; from: number; to: number };

const MATCHES = 4; // live matches whose odds are asked for
const MIN = 5; // too few moves is no tape
const SPEED = 40; // points per second
export const TAPE_HEIGHT = 36;

const Entry = memo(function Entry({ m, onPress }: { m: TickerMove; onPress: (m: TickerMove) => void }) {
  const up = m.to > m.from, odds = m.what !== "line", show = (n: number) => (odds ? fmtOdds(n) : String(n));
  const name = m.what === "odds" ? `${m.player} to win` : moveLabel({ ...m, open: m.from, line: m.to }, statLabel);
  const at = m.what === "price" ? ` over ${m.line}` : "";
  const delta = odds ? Math.abs(m.to - m.from).toFixed(2) : String(Math.round(Math.abs(m.to - m.from) * 10) / 10);
  return (
    <Pressable onPress={() => onPress(m)} accessibilityRole="link" accessibilityLabel={`${name}${at}, ${m.match}: ${odds ? "price" : "line"} moved ${up ? "up" : "down"} from ${show(m.from)} to ${show(m.to)}`} style={styles.entry}>
      {m.what === "odds" ? <View style={styles.dot} /> : null}
      <Text style={styles.name} maxFontSizeMultiplier={1.1}>{name}{at}</Text>
      <Text style={styles.from} maxFontSizeMultiplier={1.1}>{odds ? "@ " : ""}{show(m.from)} → <Text style={styles.to}>{show(m.to)}</Text></Text>
      <Text style={[styles.delta, { color: up ? color.primary : color.miss }]} maxFontSizeMultiplier={1.1}>{up ? "▲" : "▼"} {delta}</Text>
    </Pressable>
  );
});

/**
 * The moving strip itself: two copies of the run, slid by React Native's native driver and wrapped at one copy's width. A held finger stops it; with reduced motion it is a row to scroll.
 * Not Reanimated: that redoes the layout on every frame it moves, and this moves for as long as the screen is open. The entries are gesture-handler pressables, which find a
 * slid entry where it is drawn (React Native's own would look where it was laid out).
 */
function Strip({ moves, onPress, running }: { moves: TickerMove[]; onPress: (m: TickerMove) => void; running: boolean }) {
  const calm = useReducedMotion();
  const [x] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const [held, setHeld] = useState(false);
  const at = useRef(0);
  const move = running && !calm && !held && width > 0;
  useEffect(() => {
    if (!move) return;
    let live = true;
    const run = (from: number) => Animated.timing(x, { toValue: width, duration: ((width - from) / SPEED) * 1000, easing: Easing.linear, useNativeDriver: true });
    const from = at.current % width;
    x.setValue(from);
    run(from).start(({ finished }) => {
      if (!finished || !live) return;
      x.setValue(0);
      Animated.loop(run(0)).start();
    });
    return () => { live = false; x.stopAnimation((v) => { at.current = v; }); };
  }, [move, width, x]);
  const shift = useMemo(() => Animated.multiply(x, -1), [x]);
  if (calm) return <HScroll>{moves.map((m, i) => <Entry key={i} m={m} onPress={onPress} />)}</HScroll>;
  return (
    <View style={styles.clip} onTouchStart={() => setHeld(true)} onTouchEnd={() => setHeld(false)} onTouchCancel={() => setHeld(false)}>
      <Animated.View style={[styles.run, { transform: [{ translateX: shift }] }]}>
        <View style={styles.copy} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {moves.map((m, i) => <Entry key={i} m={m} onPress={onPress} />)}
        </View>
        <View style={styles.copy} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {moves.map((m, i) => <Entry key={i} m={m} onPress={onPress} />)}
        </View>
      </Animated.View>
    </View>
  );
}

/** The tape under the header on Home, Player props and Fancy: live match odds first, then the pre-match lines and prices the books moved. Twin of the site's `LineTicker`. */
export function LineTape() {
  const focused = useIsFocused();
  const lines = useQuery({ ...linesQuery, subscribed: focused }), live = useQuery({ ...liveQuery, subscribed: focused }), fixtures = useQuery({ ...fixturesQuery, subscribed: focused });
  const [now] = useState(() => Date.now());
  const on = useMemo(() => (live.data?.matches || []).filter((m: any) => m.status === "live" && liveOnHome(m) && (m.markets?.match?.back > 1 || m.markets?.match3) && m.teams?.length === 2).slice(0, MATCHES), [live.data]);
  const opened = useQueries({ queries: on.map((m: any) => oddsOpenQuery(m.teams[0].name, m.teams[1].name, m.start || "", m.id || "")) });
  const stamp = opened.map((q) => q.dataUpdatedAt).join();
  const odds = useMemo<TickerMove[]>(() => on.flatMap((m: any, i: number) => {
    const mv = oddsMove(opened[i]?.data, m), f = mv && (fixtures.data || []).find((x: any) => x.id && (liveForFixture(live.data, x) as any)?.id === m.id);
    return mv && f ? [{ what: "odds" as const, t: "line" as const, player: mv.name, match: `${f.a} vs ${f.b}`, start_utc: f.start, from: mv.from, to: mv.to, fixture: f.id }] : [];
  }), [on, stamp, fixtures.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const pre = useMemo(() => tickerMoves(lines.data, now) as TickerMove[], [lines.data, now]);
  const moves = useMemo(() => [...odds, ...pre], [odds, pre]);
  // a peek only: the tape never loads the stats store itself
  const store = useQuery({ ...storeQuery, enabled: false }).data?.store;
  const open = (m: TickerMove) => {
    if (m.fixture) return push(`/fixture/${m.fixture}`);
    const i = m.t === "line" ? (store?.P?.id || []).indexOf(m.pid) : -1;
    if (i >= 0) return push(`/player/${m.pid}?stat=${m.stat}&line=${m.what === "line" ? m.to : m.line}&fmt=${fmtIndex(m.fmt as any)}&start=${encodeURIComponent(m.start_utc)}${m.inn ? `&scope=${m.inn}` : ""}`);
    const f = (fixtures.data || []).find((x: any) => x.id && sameFixture(m, x, lines.data));
    if (f) push(`/fixture/${f.id}${m.t === "fancy" ? "?tab=fancy" : ""}`);
  };
  if (moves.length < MIN) return null;
  return (
    <View style={styles.bar} accessibilityLabel="Line moves">
      <Strip moves={moves} onPress={open} running={focused} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: TAPE_HEIGHT, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.hairline },
  clip: { flex: 1, overflow: "hidden", flexDirection: "row" },
  run: { flexDirection: "row", position: "absolute", top: 0, bottom: 0, left: 0 },
  copy: { flexDirection: "row" },
  entry: { flexDirection: "row", alignItems: "center", gap: space.snug, paddingHorizontal: space.inset, height: TAPE_HEIGHT },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.miss },
  name: { ...t.footnoteLabel, color: color.foreground, textTransform: "capitalize" },
  from: { ...t.footnote, ...num, color: color["muted-foreground"] },
  to: { color: color.foreground },
  delta: { ...t.footnote, ...num },
});
