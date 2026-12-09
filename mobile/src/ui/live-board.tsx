/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { ReduceMotion, useReducedMotion, ZoomIn } from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { ballKind, ballsToOvers, expectsNextBall, liveBoard, liveCard, namesMatch, ongoingOverBalls, oversToBalls, teamKey } from "@cricket/engine/live.js";
import { resolveBookPlayer } from "@site/lib/book-player";
import { abbr } from "@site/lib/format";
import { INNINGS_BALLS, shortDismissal, shortName } from "@site/lib/scorecard-names";
import { teamColor, teamColors } from "@site/lib/team-colors";
import { storeQuery } from "@/lib/data";
import { push } from "@/lib/nav";
import { useLater } from "@/lib/use-later";
import { teamTint } from "@/lib/team-tint";
import { Accordion } from "@/ui/accordion";
import { Bleed } from "@/ui/bleed";
import { BatIcon } from "@/ui/cricket-icons";
import { Working } from "@/ui/motion";
import { PlayerAvatar } from "@/ui/player-avatar";
import { Press } from "@/ui/press";
import { Segmented } from "@/ui/segmented";
import { TeamBadge } from "@/ui/team-badge";
import { Text } from "@/ui/text";
import { cap, color, font, num, radius, space, tint, type, fs, t, d, w, icon } from "@/ui/tokens";

type Side = [string, number];

/** Read-only peek — fixture page already runs useStore; do not start a second store load from scorecard links. */
const useStorePeek = () => useQuery({ ...storeQuery, enabled: false }).data;

/** The batters and the bowler are lines 18 points apart, so their targets grow by half that and no more (they would overlap): a dense strip, not 48. */
const NAME_SLOP = { top: 8, bottom: 8, left: 6, right: 6 };

/** Resolve names against the fixture sides and reuse the result for the portrait, link and wicket row. */
function useScorecardPlayers(sides?: Side[]) {
  const stats = useStorePeek();
  const rz = stats?.rz, store = stats?.store;
  return useMemo(() => {
    const cache = new Map<string, ReturnType<typeof resolveBookPlayer>>();
    const known = (sides || []).map(([name]) => name);
    const teamIdx = (name: string) => sides?.find(([side]) => side === name)?.[1] ?? -1;
    return (name: string, team?: string) => {
      if (!rz || !store?.P) return null;
      const key = JSON.stringify([name, team]);
      if (!cache.has(key)) {
        const choices = team ? [team, ...known.filter((side) => side !== team)] : known;
        cache.set(key, resolveBookPlayer(name, choices, rz, store, teamIdx));
      }
      return cache.get(key) ?? null;
    };
  }, [rz, store, sides]);
}

function Who({ name, idx, short, strike, style }: { name: string; idx?: number; short?: boolean; strike?: boolean; style?: object }) {
  const text = (short ? shortName(name) : name) + (strike ? "*" : "");
  const label = <Text style={[styles.name, strike && { color: color.primary }, style]} numberOfLines={1}>{text}</Text>;
  return idx != null ? <Press scale={0.97} hitSlop={NAME_SLOP} onPress={() => push(`/player/${idx}`)} accessibilityRole="link" accessibilityLabel={name}>{label}</Press> : label;
}

const ov = (p: any) => {
  const n = ballsToOvers(p?.ballsBowled);
  return n == null ? null : Number.isInteger(n) ? n.toFixed(1) : String(n);
};
const fmtOv = (o: number | null | undefined) => (o == null ? "—" : Number.isInteger(o) ? o.toFixed(1) : String(o));
const innScore = (inn: any) => (inn?.runs == null ? "" : `${inn.runs}${inn.wkts != null ? `/${inn.wkts}` : ""}${inn.overs != null ? ` ${fmtOv(inn.overs)} ov` : ""}`);

/**
 * One delivery chip, coloured by what happened (`ballKind` in the engine; twin of the site's `Ball`): dot = hollow "•"; 1 / 2 / 3 / 5 = neutral;
 * four = green tint; six = solid green; wicket = solid red; wide and no-ball = amber tint; bye and leg bye = muted; penalty runs = amber outline;
 * retired / dead ball = grey outline. The words are the accessible label.
 */
function ballLook(kind: string): { bg: string; fg: string; ring?: string } {
  switch (kind) {
    case "dot": case "retired": case "dead": return { bg: "transparent", fg: color["muted-foreground"], ring: color.hairline };
    case "four": return { bg: tint.primary(0.2), fg: color.primary };
    case "six": return { bg: color.primary, fg: color["primary-foreground"] };
    case "wicket": return { bg: color.miss, fg: color["primary-foreground"] };
    case "wide": case "noball": return { bg: tint.amber(0.2), fg: color.amber };
    case "bye": case "legbye": return { bg: color.muted, fg: color.foreground };
    case "penalty": return { bg: "transparent", fg: color.amber, ring: tint.amber(0.6) };
    default: return { bg: color.secondary, fg: color.foreground };
  }
}

function Ball({ b }: { b: string }) {
  const { kind, label, spoken } = ballKind(b);
  if (kind === "none") return null;
  const look = ballLook(kind);
  return (
    <View accessibilityRole="image" accessibilityLabel={spoken} style={[styles.ball, label.length > 1 && styles.ballLong, { backgroundColor: look.bg }, look.ring ? { borderWidth: StyleSheet.hairlineWidth, borderColor: look.ring } : null]}>
      <Text style={[styles.ballText, { color: look.fg }]}>{label}</Text>
    </View>
  );
}

const PULSE = { animationName: { from: { opacity: 1 }, to: { opacity: 0.35 } }, animationDuration: "900ms", animationDirection: "alternate", animationIterationCount: "infinite", animationTimingFunction: "ease-in-out" } as const;
const PING = { animationName: { from: { opacity: 0.5, transform: [{ scale: 1 }] }, to: { opacity: 0, transform: [{ scale: 1.9 }] } }, animationDuration: "1400ms", animationTimingFunction: "ease-out", animationIterationCount: "infinite" } as const;
const POP = ZoomIn.duration(180).reduceMotion(ReduceMotion.System);

/**
 * The over in progress (twin of the site's `OverBalls`): a ball that arrives pops in, and while another delivery is due a dashed slot pulses — "the next result is coming".
 * Hidden on innings break / all out / declared (`expectsNextBall`); drinks and other short pauses still show it. Balls on screen at mount do not animate; reduce motion keeps the slot, still.
 */
function OverBalls({ balls, awaiting }: { balls: string[]; awaiting: boolean }) {
  const calm = useReducedMotion();
  const seen = useRef(balls.length);
  useEffect(() => { seen.current = balls.length; }, [balls.length]);
  const spoken = balls.map((b) => ballKind(b).spoken).filter(Boolean).join(", ");
  return (
    <View style={styles.balls} accessible accessibilityLabel={`This over: ${spoken}${awaiting ? ". Next ball to come" : ""}`}>
      {balls.map((b: string, i: number) => (
        <Animated.View key={i} entering={calm || i < seen.current ? undefined : POP}><Ball b={b} /></Animated.View>
      ))}
      {awaiting ? (
        <View style={styles.next} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {calm ? null : <Animated.View style={[styles.nextRing, PING] as never} />}
          <Animated.View style={[styles.nextSlot, calm ? null : PULSE] as never} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Live strip under the scoreboard (twin of the site's `LiveBoard`): two columns that sit under the band's halves — the batters under the side batting, the bowler and the over's
 * balls under the side bowling (`order` = [left, right] team names of the band; unknown: bowler left). The divider is the band's seam. Edge to edge, no headers.
 */
export function LiveBoard({ match, teams, order, flat }: { match: any; teams?: Side[]; order?: [string, string]; flat?: boolean }) {
  const playerFor = useScorecardPlayers(teams);
  const board = liveBoard(match);
  if (!board || (!board.batters.length && !board.bowler && !board.overs.length)) return null;
  const bw = board.bowler;
  const balls = ongoingOverBalls(board);
  const batters = (board.batters || []).slice(0, 2);
  const batTeam = batters[0]?.team;
  const batLeft = !!(batTeam && order && teamKey(batTeam) === teamKey(order[0]));
  const bowl = (
    <>
      {bw ? (
        <View style={styles.rowBetween}>
          <Who name={bw.name} idx={playerFor(bw.name, bw.team)?.idx} short style={styles.stripName} />
          <Text style={styles.figures}>{[ov(bw) ?? "–", bw.conceded ?? 0, bw.wickets ?? 0].join("-")}</Text>
        </View>
      ) : (
        <Text style={styles.muted}>—</Text>
      )}
      {balls.length ? <OverBalls balls={balls} awaiting={expectsNextBall(match, balls)} /> : null}
    </>
  );
  const bat = batters.length ? batters.map((p: any) => (
    <View key={p.name} style={styles.rowBetween}>
      <View style={styles.batterName}>
        <View style={[styles.strikeDot, p.strike ? styles.strikeOn : null]} />
        <Who name={p.name} idx={playerFor(p.name, p.team)?.idx} short style={styles.stripName} />
      </View>
      <Text style={styles.batFigs}>
        <Text style={styles.batRuns}>{p.runs ?? 0}</Text>
        {" "}
        <Text style={styles.muted}>{p.balls ?? 0}</Text>
      </Text>
    </View>
  )) : <Text style={styles.muted}>—</Text>;
  return (
    <View style={flat ? styles.stripFlat : [styles.strip, styles.stripCard]} accessibilityLabel="Live scoreboard">
      <View style={[styles.stripCol, styles.stripLeft]}>{batLeft ? bat : bowl}</View>
      <View style={[styles.stripCol, styles.stripRight]}>{batLeft ? bowl : bat}</View>
    </View>
  );
}

const ORD = ["1st", "2nd", "3rd", "4th"];
const cardInns = (match: any) => liveCard(match).filter((inn: any) => (inn.batters || []).length || (inn.bowlers || []).length || inn.runs != null);
const innId = (i: any) => `${i.n}-${i.team}`;
const innLabel = (card: any[], k: number) => {
  const team = card[k].team, nth = card.slice(0, k + 1).filter((i) => i.team === team).length;
  return card.some((i, j) => j !== k && i.team === team) ? `${abbr(team)} ${ORD[nth - 1] ?? `${nth}th`}` : abbr(team);
};
const extrasText = (e: any) => {
  const bits = ([["b", e.byes], ["lb", e.legByes], ["w", e.wides], ["nb", e.noBalls], ["pen", e.penalty]] as [string, number][]).filter(([, v]) => v);
  return bits.length ? bits.map(([k, v]) => `${k} ${v}`).join(", ") : "";
};

const BAT = { r: 34, b: 32, f: 26, s: 26, sr: 46 }, BOWL = { o: 38, m: 26, r: 32, w: 26, e: 46 };
const Cell = ({ w, children, strong, hot }: { w: number; children: ReactNode; strong?: boolean; hot?: boolean }) => <Text style={[styles.cell, { width: w }, strong && styles.cellStrong, hot && { color: color.primary }]}>{children}</Text>;

/** The innings as a track (twin of the site's `WicketTrack`): a red marker where each wicket fell (position = balls / the innings length), the grey fill is how far it has got. */
function WicketTrack({ fow, ballsSoFar, limitBalls }: { fow: any[]; ballsSoFar: number | null; limitBalls?: number | null }) {
  const last = Math.max(0, ...fow.map((x) => x.balls ?? 0));
  const total = Math.max(limitBalls || 0, ballsSoFar || 0, last, 1);
  const pct = (b: number) => `${Math.min(100, (b / total) * 100)}%` as const;
  const label = `Wickets fell at ${fow.map((x) => (x.balls != null ? `${fmtOv(ballsToOvers(x.balls))} overs` : "an unknown over")).join(", ")}`;
  return (
    <View style={styles.trackBox} accessible accessibilityRole="image" accessibilityLabel={label}>
      <View style={styles.trackRow}>
        <View style={styles.track} />
        {ballsSoFar ? <View style={[styles.trackFill, { width: pct(ballsSoFar) }]} /> : null}
        {fow.map((x) => (x.balls != null ? <View key={`${x.wkts}-${x.name}`} style={[styles.dot, { left: pct(x.balls) }]} /> : null))}
      </View>
      <View style={styles.rowBetween}><Text style={styles.muted}>0</Text><Text style={styles.muted}>{limitBalls ? `${fmtOv(ballsToOvers(limitBalls))} ov` : ""}</Text></View>
    </View>
  );
}

/**
 * Full scorecard (twin of the site's `ScorecardBody`), edge to edge: innings tabs (several innings) → a team-colour band (crest · team · score · overs · run rate) → Batting and Bowling as
 * aligned tables (avatar · short name · dismissal by surname; R B 4s 6s SR / O M R W Econ; extras and total as rows; the not-out batter carries the bat mark, 50+ and wickets in primary) →
 * Fall of wickets (a track with a marker per wicket, then slim rows) → Yet to bat. No partnership / CRR strip (the live strip has it). So-far only, never settlement.
 */
type ScorecardBodyProps = { match: any; teams?: Side[]; limitBalls?: number | null };

const ScorecardBody = memo(function ScorecardBody({ match, teams, limitBalls }: ScorecardBodyProps) {
  const playerFor = useScorecardPlayers(teams);
  const [pick, setPick] = useState<string>();
  const card = cardInns(match);
  if (!card.length) return null;
  const at = pick && card.some((i: any) => innId(i) === pick) ? card.findIndex((i: any) => innId(i) === pick) : card.length - 1;
  const inn = card[at];
  const balls = inn.overs != null ? oversToBalls(inn.overs) : null;
  const rr = inn.runs != null && balls ? (inn.runs / (balls / 6)).toFixed(2) : null;
  const onStrike = (name: string) => (match?.players || []).some((p: any) => p.strike && namesMatch(p.name, name));
  const yet: string[] = (inn.yetToBat || []).filter((n: string) => n && !/^[A-Z0-9]{1,4}$/.test(n));
  const multi = card.length > 1;
  const tabs = card.map((i: any, j: number) => [innId(i), `${innLabel(card, j)} · ${innScore(i) || "—"}`] as [string, string]);
  // the band takes the innings team's colour; two known sides never share one (same rule as the header)
  const two = teams && teams.length === 2 ? teamColors(teams[0][0], teams[1][0]) : null;
  const k = teams?.findIndex(([n]) => teamKey(n) === teamKey(inn.team)) ?? -1;
  const colour = two && k >= 0 ? two[k] : teamColor(inn.team || "");
  const extras = inn.extras ? extrasText(inn.extras) : "";
  return (
    <View style={styles.cardBody}>
      {multi ? <View style={{ paddingBottom: space.snug }}><Segmented items={tabs} value={innId(inn)} onChange={setPick} label="Innings" /></View> : null}

      <View style={[styles.band, { backgroundColor: teamTint(colour) }]} accessibilityRole="header">
        <View style={styles.bandTeam}>
          <TeamBadge name={inn.team || ""} size={28} />
          <Text style={styles.bandName} numberOfLines={1}>{inn.team || `Innings ${inn.n}`}</Text>
        </View>
        <Text style={styles.bandScore}>
          <Text style={styles.bandTotal}>{inn.runs != null ? `${inn.runs}${inn.wkts != null ? `/${inn.wkts}` : ""}` : "—"}</Text>
          <Text style={styles.bandSub}>{inn.overs != null ? `  ${fmtOv(inn.overs)} ov` : ""}{rr ? ` · RR ${rr}` : ""}</Text>
        </Text>
      </View>

      {inn.batters?.length ? (
        <>
          <Text style={styles.sectionHead} accessibilityRole="header">Batting</Text>
          <View style={styles.table}>
            <View style={styles.th}><Text style={[styles.cap, styles.firstCol]}>Batter</Text><Cell w={BAT.r}>R</Cell><Cell w={BAT.b}>B</Cell><Cell w={BAT.f}>4s</Cell><Cell w={BAT.s}>6s</Cell><Cell w={BAT.sr}>SR</Cell></View>
            {inn.batters.map((p: any) => {
              const out = !!p.out || (p.dismissal && !/not out/i.test(p.dismissal));
              const runs = p.runs ?? 0;
              const team = p.team || inn.team;
              const player = playerFor(p.name, team);
              return (
                <View key={p.id || p.name} style={styles.tr}>
                  <View style={styles.who}>
                    <PlayerAvatar pid={player?.pid || ""} team={team} size={32} name={p.name} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.nameRow}>
                        <Who name={p.name} idx={player?.idx} short strike={onStrike(p.name)} />
                        {!out ? <BatIcon size={14} color={color.primary} label="Not out" /> : null}
                      </View>
                      <Text style={[styles.how, !out && { color: color.primary }]} numberOfLines={1}>{shortDismissal(p.dismissal) || (out ? "out" : "not out")}</Text>
                    </View>
                  </View>
                  <Cell w={BAT.r} strong hot={runs >= 50}>{runs}</Cell><Cell w={BAT.b}>{p.balls ?? 0}</Cell><Cell w={BAT.f}>{p.fours ?? 0}</Cell><Cell w={BAT.s}>{p.sixes ?? 0}</Cell><Cell w={BAT.sr}>{p.sr != null ? Number(p.sr).toFixed(1) : "—"}</Cell>
                </View>
              );
            })}
            {inn.extras ? <View style={styles.tr}><Text style={[styles.muted, styles.firstCol]}>Extras{extras ? ` (${extras})` : ""}</Text><Cell w={BAT.r} strong>{inn.extras.total}</Cell><View style={{ width: BAT.b + BAT.f + BAT.s + BAT.sr }} /></View> : null}
            {inn.runs != null ? (
              <View style={styles.tr}>
                <Text style={[styles.name, styles.firstCol]}>Total<Text style={styles.muted}>  {inn.wkts != null ? `${inn.wkts} wkts` : ""}{inn.overs != null ? ` · ${fmtOv(inn.overs)} ov` : ""}</Text></Text>
                <Cell w={BAT.r} strong>{inn.runs}</Cell><View style={{ width: BAT.b + BAT.f + BAT.s + BAT.sr }} />
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {inn.fow?.length ? (
        <>
          <Text style={styles.sectionHead} accessibilityRole="header">Fall of wickets</Text>
          <WicketTrack fow={inn.fow} ballsSoFar={balls} limitBalls={limitBalls} />
          <View style={styles.table}>
            <View style={styles.th}><Text style={[styles.cap, styles.firstCol]}>Batter out</Text><Cell w={52}>Score</Cell><Cell w={40}>Over</Cell><Cell w={46}>Stand</Cell></View>
            {inn.fow.map((x: any, i: number) => (
              <View key={`${x.wkts}-${x.name}`} style={[styles.tr, styles.trSlim]}>
                <View style={styles.who}>
                  <View style={styles.wkt} accessible accessibilityLabel={`Wicket ${x.wkts}`}><Text style={styles.wktText}>{x.wkts}</Text></View>
                  <Who name={x.name} idx={playerFor(x.name, inn.team)?.idx} short />
                </View>
                <Cell w={52} strong>{x.runs}/{x.wkts}</Cell><Cell w={40}>{x.balls != null ? fmtOv(ballsToOvers(x.balls)) : "–"}</Cell><Cell w={46}>{Math.max(0, (x.runs ?? 0) - (inn.fow[i - 1]?.runs ?? 0))}</Cell>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {yet.length ? (
        <>
          <Text style={styles.sectionHead} accessibilityRole="header">Yet to bat</Text>
          <Text style={[styles.muted, styles.yetText]}>{yet.map((n, i) => <Fragment key={n}>{i > 0 ? " · " : ""}{shortName(n)}</Fragment>)}</Text>
        </>
      ) : null}

      {inn.bowlers?.length ? (
        <>
          <Text style={styles.sectionHead} accessibilityRole="header">Bowling</Text>
          <View style={styles.table}>
            <View style={styles.th}><Text style={[styles.cap, styles.firstCol]}>Bowler</Text><Cell w={BOWL.o}>O</Cell><Cell w={BOWL.m}>M</Cell><Cell w={BOWL.r}>R</Cell><Cell w={BOWL.w}>W</Cell><Cell w={BOWL.e}>Econ</Cell></View>
            {inn.bowlers.map((p: any) => {
              const player = playerFor(p.name, p.team);
              return <View key={p.id || p.name} style={[styles.tr, styles.trSlim]}>
                <View style={styles.who}>
                  <PlayerAvatar pid={player?.pid || ""} team={p.team} size={24} name={p.name} />
                  <Who name={p.name} idx={player?.idx} short />
                </View>
                <Cell w={BOWL.o}>{fmtOv(p.overs)}</Cell><Cell w={BOWL.m}>{p.maidens ?? 0}</Cell><Cell w={BOWL.r}>{p.conceded ?? 0}</Cell><Cell w={BOWL.w} strong hot={(p.wickets ?? 0) > 0}>{p.wickets ?? 0}</Cell><Cell w={BOWL.e}>{p.econ != null ? Number(p.econ).toFixed(2) : "—"}</Cell>
              </View>;
            })}
          </View>
        </>
      ) : null}
    </View>
  );
});

function ExpandedScorecard(props: ScorecardBodyProps) {
  const ready = useLater();
  return (
    <View style={styles.fullBody}>
      {ready ? <ScorecardBody {...props} /> : <Working label="Loading scorecard" />}
    </View>
  );
}

/** Header + Hotstar live strip + Full scorecard in place (site ScorecardCard). Lives inside fixture `scoreShell`. */
export function ScorecardCard({ match, teams, header, info, markets, order, limitBalls }: {
  match: any; teams?: Side[]; header: ReactNode;
  /** Series · format · status — top of the header, above the colour band (site MatchInfoRow). */
  info?: ReactNode;
  /** MarketPanel (or render prop) — under the live strip; pass scorecard body into MarketPanel for stacked Accordion expanders. */
  markets?: ReactNode | ((scorecard: ReactNode | null) => ReactNode);
  /** [left, right] team names of the band, for the strip. */ order?: [string, string]; limitBalls?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const full = cardInns(match).length > 0;
  const board = liveBoard(match);
  const strip = !!board && (!!board.batters.length || !!board.bowler || !!board.overs.length);
  const scorecard = full ? <ExpandedScorecard match={match} teams={teams} limitBalls={limitBalls} /> : null;
  const paired = typeof markets === "function";
  const marketsNode = paired ? markets(scorecard) : markets;
  return (
    <View style={styles.cardBox} accessibilityLabel="Scorecard">
      {info}
      {header}
      {strip ? <LiveBoard match={match} teams={teams} order={order} flat /> : null}
      {marketsNode}
      {!paired && full ? (
        <>
          <Press scale={1} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.fullRow}>
            <Ionicons name="grid-outline" size={icon.md} color={color["muted-foreground"]} />
            <Text style={styles.fullText}>{open ? "Hide scorecard" : "Full scorecard"}</Text>
            <Ionicons name={open ? "chevron-up" : "chevron-down"} size={icon.sm} color={color["muted-foreground"]} />
          </Press>
          {open && scorecard}
        </>
      ) : null}
    </View>
  );
}

/** Scorecard accordion for finished / non-live matches — lives inside fixture `scoreShell` (`flush`). Form stays a web-only tab. */
export function MatchAccordions({ match, teams, noCard, limitBalls }: { match?: any; teams: Side[]; noCard?: boolean; limitBalls?: number | null }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const card = match && !noCard ? cardInns(match) : [];
  if (!card.length) return null;
  const last = card[card.length - 1];
  return (
    <Accordion flush title="Scorecard" open={open} onToggle={(next) => { setOpen(next); if (next) setOpened(true); }} right={<Text style={styles.sum} numberOfLines={1}>{last.team} {innScore(last)}</Text>}>
      {opened && <ExpandedScorecard match={match} teams={teams} limitBalls={limitBalls} />}
    </Accordion>
  );
}

const styles = StyleSheet.create({
  name: { ...t.calloutLabel, color: color.foreground },
  cap: { ...type.caption, ...cap, color: color["muted-foreground"] },
  muted: { ...type.footnote, color: color["muted-foreground"] },
  strongMuted: { ...w.label, color: color.foreground },
  cardBox: {},
  fullRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    minHeight: 44,
    paddingHorizontal: space.gutter,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hairline,
  },
  fullBody: { paddingHorizontal: space.gutter, paddingBottom: space.snug },
  fullText: { ...t.calloutLabel, color: color.foreground, flex: 1 },
  strip: {
    flexDirection: "row",
    gap: space.snug,
    paddingVertical: space.snug,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.hairline,
  },
  /** Fixture flush path — full width of scoreShell; content guttered (web twin). */
  stripFlat: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  stripCard: { marginHorizontal: space.gutter, borderRadius: radius.card, overflow: "hidden" },
  stripCol: { flex: 1, minWidth: 0, gap: space.snug, paddingVertical: space.inset },
  stripLeft: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: color.hairline, paddingLeft: space.gutter, paddingRight: space.inset },
  stripRight: { paddingLeft: space.inset, paddingRight: space.gutter },
  stripName: { ...type.callout, flexShrink: 1 },
  figures: { ...num, fontSize: fs.callout, color: color["muted-foreground"], ...w.data },
  balls: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  ball: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  ballLong: { minWidth: 28, paddingHorizontal: 6, width: undefined },
  ballText: { ...num, fontSize: 11, ...w.data },
  batterName: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1, minWidth: 0 },
  strikeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "transparent" },
  strikeOn: { backgroundColor: color.foreground },
  batFigs: { ...num, fontSize: fs.callout },
  batRuns: { ...w.dataStrong, color: color.foreground },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug },
  innTitle: { ...t.bodyStrong, color: color.foreground, flex: 1 },
  innScore: { ...num, fontSize: fs.title, color: color.foreground },
  bowlHead: { ...cap, color: color["muted-foreground"] },
  tableBleed: { paddingVertical: 0 },
  th: { flexDirection: "row", alignItems: "center", paddingVertical: space.tight, paddingRight: space.gutter },
  tr: { flexDirection: "row", alignItems: "center", gap: 0, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, paddingVertical: space.hair, paddingRight: space.gutter },
  cell: { ...num, fontSize: fs.callout, color: color["muted-foreground"], textAlign: "right" },
  cellStrong: { ...w.dataStrong, color: color.foreground },
  next: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  nextRing: { position: "absolute", width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: tint.white(0.5) },
  nextSlot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: tint.white(0.6) },
  cardBody: { paddingBottom: space.snug },
  band: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.snug, marginHorizontal: -space.gutter, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  bandTeam: { flexDirection: "row", alignItems: "center", gap: space.snug, flex: 1, minWidth: 0 },
  bandName: { ...t.bodyStrong, color: color.foreground, flexShrink: 1 },
  bandScore: { color: color.foreground },
  bandTotal: { ...num, fontSize: fs.title, ...w.dataStrong, color: color.foreground },
  bandSub: { ...type.footnote, color: tint.white(0.7), fontVariant: ["tabular-nums"] },
  sectionHead: { ...t.bodyLabel, color: color.foreground, paddingTop: space.snug, paddingBottom: space.tight },
  table: { marginHorizontal: -space.gutter, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline },
  firstCol: { flex: 1, paddingLeft: space.gutter },
  who: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.snug, paddingLeft: space.gutter },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.tight },
  how: { ...type.footnote, color: color["muted-foreground"] },
  trSlim: { minHeight: 40 },
  wkt: { width: 20, height: 20, borderRadius: 10, backgroundColor: color.miss, alignItems: "center", justifyContent: "center" },
  wktText: { ...num, fontSize: fs.caption, ...w.dataStrong, color: color["primary-foreground"] },
  yetText: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline, marginHorizontal: -space.gutter, paddingHorizontal: space.gutter, paddingVertical: space.snug },
  trackBox: { gap: 2, paddingBottom: space.snug },
  trackRow: { height: 12, justifyContent: "center" },
  track: { height: 4, borderRadius: 2, backgroundColor: color.secondary },
  trackFill: { position: "absolute", left: 0, height: 4, borderRadius: 2, backgroundColor: tint.white(0.25) },
  dot: { position: "absolute", width: 14, height: 14, borderRadius: 7, marginLeft: -7, backgroundColor: color.miss, borderWidth: 2, borderColor: color.card },
  sum: { ...d.callout, color: color["muted-foreground"], maxWidth: "60%" },
});
