/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link } from "react-router-dom";
import { ballKind, ballsToOvers, expectsNextBall, liveBoard, liveCard, namesMatch, teamKey, ongoingOverBalls, oversToBalls } from "@cricket/engine/live.js";
import { BatIcon } from "@/components/app/cricket-icons";
import { PillGroup } from "@/components/app/pill-group";
import { PlayerFace, TeamBadge } from "@/components/app/badges";
import { PlayerAvatar, PlayerPortrait } from "@/components/app/portrait";
import { DataTable, FactRows, GroupCard, Section } from "@/components/app/page";
import { abbr } from "@/lib/format";
import { shortDismissal, shortName } from "@/lib/scorecard-names";
import { teamColor, teamColors } from "@/lib/team-colors";
import { resolveCardPlayer } from "@/lib/book-player";
import { useData } from "@/lib/data";
import { cn } from "@/lib/utils";
import { useKept } from "@/lib/use-kept";

type Side = [string, number];

/** The match a scoreboard is drawing, for the source ids behind its names. */
const MatchCtx = createContext<any>(null);

function usePlayerIdx(name: string, team?: string, sides?: Side[]) {
  const { rz, store, identity } = useData();
  const match = useContext(MatchCtx);
  return useMemo(() => {
    // the batter's own side first, then the other: the same ranking the book lines use, so a namesake of another team cannot take the name
    const names = [team, ...(sides || []).map(([n]) => n).filter((n) => n !== team)].filter(Boolean) as string[];
    const teamIdx = (n: string) => sides?.find(([x]) => x === n)?.[1] ?? -1;
    return resolveCardPlayer(name, names, match, identity, rz, store, teamIdx)?.idx ?? null; // a debutant or unknown name stays plain text
  }, [rz, store, identity, match, name, team, sides]);
}

function Who({ name, team, sides, strike, short, plain, className }: { name: string; team?: string; sides?: Side[]; strike?: boolean; short?: boolean; /** No underline: a name inside a list row. */ plain?: boolean; className?: string }) {
  const { store } = useData();
  const idx = usePlayerIdx(name, team, sides);
  const text = short ? shortName(name) : name;
  const label = <>{text}{strike ? <span className="text-primary">*</span> : null}</>;
  const cls = cn("truncate font-label", strike && "text-primary", className);
  return idx != null ? <Link to={store.playerPath(idx)} title={short ? name : undefined} className={cn(cls, plain ? "transition-colors hover:text-primary active:opacity-70" : "py-hair underline decoration-white/25 underline-offset-4 transition-colors hover:decoration-primary active:opacity-70")}>{label}</Link> : <span title={short ? name : undefined} className={cls}>{label}</span>;
}

/** Desktop strip portrait: the player in his team's shirt, no circle or background, so the figure can stand on the strip's bottom edge (`PlayerPortrait`); the helmet when the name is unknown. */
function Kit({ name, team, sides }: { name: string; team?: string; sides?: Side[] }) {
  const idx = usePlayerIdx(name, team, sides);
  return idx != null ? <PlayerPortrait idx={idx} team={team} className="w-16" /> : <PlayerFace idx={null} size="xl" />;
}

/** Scorecard-row avatar: the round face in the team's shirt (`PlayerAvatar`); the helmet when the name is unknown. */
function RowKit({ name, team, sides }: { name: string; team?: string; sides?: Side[] }) {
  const idx = usePlayerIdx(name, team, sides);
  return idx != null ? <PlayerAvatar idx={idx} team={team} className="size-10" /> : <PlayerFace idx={null} size="md" />;
}

/** The player's avatar (silhouette when the name is unknown), resolved the same way as `Who`. */
function Face({ name, team, sides, size = "md", className }: { name: string; team?: string; sides?: Side[]; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  return <PlayerFace idx={usePlayerIdx(name, team, sides)} size={size} className={className} />;
}

function ov(p: any) {
  const n = ballsToOvers(p?.ballsBowled);
  if (n == null) return null;
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

/**
 * One delivery chip, coloured by what happened (`ballKind` in the engine decides): dot = hollow "•"; 1 / 2 / 3 / 5 = neutral; four = green tint;
 * six = solid green; wicket = solid red; wide and no-ball = amber tint (they do not use a ball of the over); bye and leg bye = muted;
 * penalty runs = amber outline; retired / dead ball = grey outline. The words are the accessible name.
 */
const BALL_LOOK: Record<string, string> = {
  dot: "text-muted-foreground ring-1 ring-inset ring-hairline",
  runs: "bg-secondary text-foreground",
  four: "bg-primary/20 text-primary",
  six: "bg-primary text-primary-foreground",
  wicket: "bg-miss text-primary-foreground",
  wide: "bg-amber/20 text-amber",
  noball: "bg-amber/20 text-amber",
  bye: "bg-muted text-foreground",
  legbye: "bg-muted text-foreground",
  penalty: "text-amber ring-1 ring-inset ring-amber/60",
  retired: "text-muted-foreground ring-1 ring-inset ring-hairline",
  dead: "text-muted-foreground ring-1 ring-inset ring-hairline",
  other: "bg-secondary text-foreground",
};

export function Ball({ b, small }: { b: string; small?: boolean }) {
  const { kind, label, spoken } = ballKind(b);
  if (kind === "none") return null;
  const long = label.length > 1;
  return (
    <span
      role="img"
      aria-label={spoken}
      title={spoken}
      className={cn(
        "grid shrink-0 place-items-center font-emphasis tabular-nums whitespace-nowrap",
        small ? "h-5 text-[0.6875rem]" : "h-6 text-caption",
        long ? (small ? "min-w-5 rounded-full px-tight" : "min-w-6 rounded-full px-snug") : (small ? "size-5 rounded-full" : "size-6 rounded-full"),
        BALL_LOOK[kind],
      )}
    >
      {label}
    </span>
  );
}

/**
 * The over in progress: a ball that arrives pops in, and while another delivery is due a dashed slot pulses after the
 * last one — "the next result is coming". Hidden on innings break / all out / declared (`expectsNextBall`); drinks and other short pauses still show it. Balls on screen at mount do not animate; reduced motion keeps the slot, still.
 */
function OverBalls({ balls, awaiting }: { balls: string[]; awaiting: boolean }) {
  const calm = useReducedMotion();
  const seen = useRef(balls.length);
  useEffect(() => { seen.current = balls.length; }, [balls.length]);
  return (
    <div className="flex flex-wrap items-center gap-hair" role="group" aria-label={`This over: ${balls.map((b) => ballKind(b).spoken).filter(Boolean).join(", ")}`}>
      {balls.map((b, i) => (
        <motion.span key={i} className="inline-flex" initial={calm || i < seen.current ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 520, damping: 22 }}>
          <Ball b={b} small />
        </motion.span>
      ))}
      {awaiting ? (
        <span role="img" aria-label="Next ball" className="relative grid size-5 shrink-0 place-items-center">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full border border-muted-foreground/50 motion-reduce:animate-none" />
          <span aria-hidden className="size-5 animate-pulse rounded-full border border-dashed border-muted-foreground/70 motion-reduce:animate-none" />
        </span>
      ) : null}
    </div>
  );
}

/** "Ball by ball" fixed on the left; overs scroll beside it (oldest left → current on the right). Left fade sits between the label and the tape so earlier overs stay obvious. */
function Overs({ overs }: { overs: { n?: number | null; balls: string[] }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fadeLeft, setFadeLeft] = useState(false);
  const groups = (overs || []).filter((o) => o.balls.length);
  const sig = groups.map((o) => `${o.n ?? ""}:${o.balls.join(",")}`).join("|");
  const syncFade = () => {
    const el = ref.current;
    if (!el) return;
    setFadeLeft(el.scrollLeft > 2);
  };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = el.scrollWidth;
    syncFade();
  }, [sig]);
  if (!groups.length) return null;
  return (
    <div className="flex min-w-0 items-center gap-snug" aria-label={`Ball by ball: ${groups.map((o) => `${o.n != null ? `over ${o.n} ` : ""}${o.balls.map((b) => ballKind(b).spoken).filter(Boolean).join(" ")}`).join("; ")}. Scroll left for earlier overs.`}>
      <span className="label-cap shrink-0 text-footnote text-muted-foreground">Ball by ball</span>
      <div className="relative min-w-0 flex-1">
        {fadeLeft ? <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-background to-transparent" /> : null}
        <div
          ref={ref}
          onScroll={syncFade}
          className="flex flex-nowrap items-center gap-snug overflow-x-auto overscroll-x-contain [scrollbar-width:none] [-webkit-overflow-scrolling:touch] [&::-webkit-scrollbar]:hidden"
        >
          {groups.map((o, i) => (
            <span key={o.n ?? i} className="flex shrink-0 items-center gap-snug">
              {i > 0 && <span role="separator" aria-hidden className="h-5 w-px shrink-0 bg-muted-foreground/40" />}
              <span className="shrink-0 text-callout font-label tabular-nums text-muted-foreground" title={o.n != null ? `Over ${o.n}` : undefined}>{o.n != null ? o.n : "·"}</span>
              <span className="flex flex-nowrap items-center gap-hair">
                {o.balls.map((b, j) => <Ball key={`${b}-${j}`} b={b} />)}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function innScore(inn: any) {
  if (inn?.runs == null) return "";
  const w = inn.wkts != null ? `/${inn.wkts}` : "";
  const o = inn.overs != null ? ` ${Number.isInteger(inn.overs) ? inn.overs.toFixed(1) : inn.overs} ov` : "";
  return `${inn.runs}${w}${o}`;
}

function extrasText(e: any) {
  if (!e) return "";
  const bits = ([["b", e.byes], ["lb", e.legByes], ["w", e.wides], ["nb", e.noBalls], ["pen", e.penalty]] as [string, number][]).filter(([, v]) => v);
  return bits.length ? bits.map(([k, v]) => `${k} ${v}`).join(", ") : "";
}

function fmtOv(o: number | null | undefined) {
  if (o == null) return "—";
  return Number.isInteger(o) ? o.toFixed(1) : String(o);
}

/** Is there a scorecard to show (a batter, a bowler or a total on any innings)? */
export const hasCard = (match: any) => cardInns(match).length > 0;

function cardInns(match: any) {
  return liveCard(match).filter((inn: any) => (inn.batters || []).length || (inn.bowlers || []).length || inn.runs != null);
}

const ORD = ["1st", "2nd", "3rd", "4th"];
const innId = (i: any) => `${i.n}-${i.team}`;

/** "NZ" for a one-innings-a-side match, "NZ 2nd" once a side has batted twice (Tests). */
export function innLabel(card: any[], k: number) {
  const team = card[k].team, nth = card.slice(0, k + 1).filter((i) => i.team === team).length;
  return card.some((i, j) => j !== k && i.team === team) ? `${abbr(team)} ${ORD[nth - 1] ?? `${nth}th`}` : abbr(team);
}

/**
 * The innings as a track: a red marker where each wicket fell (position = balls / the innings length), the grey fill is how far the innings has got.
 * Tied to the rows under it by the wicket numbers; the track is decoration for the eye, the rows carry the words.
 */
function WicketTrack({ fow, ballsSoFar, limitBalls }: { fow: any[]; ballsSoFar: number | null; limitBalls?: number | null }) {
  const last = Math.max(0, ...fow.map((w) => w.balls ?? 0));
  const total = Math.max(limitBalls || 0, ballsSoFar || 0, last, 1);
  const at = (balls: number) => `${Math.min(100, (balls / total) * 100)}%`;
  const label = `Wickets fell at ${fow.map((w) => (w.balls != null ? `${fmtOv(ballsToOvers(w.balls))} overs` : "an unknown over")).join(", ")}`;
  return (
    <div role="img" aria-label={label} className="flex flex-col gap-hair pb-snug pt-tight">
      <div className="relative h-3">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-secondary" />
        {ballsSoFar ? <span aria-hidden className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/40" style={{ width: at(ballsSoFar) }} /> : null}
        {fow.map((w) => (w.balls != null ? <span key={`${w.wkts}-${w.name}`} aria-hidden title={`Wkt ${w.wkts}`} className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-miss ring-2 ring-card" style={{ left: at(w.balls) }} /> : null))}
      </div>
      <div className="flex justify-between text-footnote tabular-nums text-muted-foreground"><span>0</span><span>{limitBalls ? `${fmtOv(ballsToOvers(limitBalls))} ov` : ""}</span></div>
    </div>
  );
}

/** Table cells take the card's own side padding; the name column gets the spare width. */
const EDGE_CELLS = "[&_td:first-child]:w-full [&_td:first-child]:max-w-0 [&_td]:px-tight [&_td]:py-hair [&_th]:px-tight [&_td:first-child]:pl-gutter [&_td:last-child]:pr-gutter [&_th:first-child]:pl-gutter [&_th:last-child]:pr-gutter";

/** One stand: each batter's share at the ends, the total (extras included) between them, and a bar split by the two shares. */
function Stand({ p, team, teams, colour }: { p: any; team: string; teams?: Side[]; colour: string }) {
  const both = Math.max(1, p.a.runs + p.b.runs);
  const end = (x: any, right?: boolean) => (
    <span className={cn("min-w-0", right && "text-right")}>
      <Who name={x.name} team={team} sides={teams} short plain className="block truncate text-callout" />
      <span className="block text-footnote tabular-nums text-muted-foreground">{x.runs} ({x.balls})</span>
    </span>
  );
  return (
    <li className="flex flex-col gap-tight px-gutter py-snug">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-snug">
        {end(p.a)}
        <span className="text-center"><b className="font-condensed text-title font-emphasis tabular-nums">{p.runs}</b><span className="ml-hair text-footnote tabular-nums text-muted-foreground">({p.balls})</span></span>
        {end(p.b, true)}
      </div>
      <div className="flex h-1 gap-hair overflow-hidden rounded-full bg-muted" aria-hidden>
        <span style={{ width: `${(p.a.runs / both) * 100}%`, backgroundColor: colour }} />
        <span className="bg-muted-foreground/50" style={{ width: `${(p.b.runs / both) * 100}%` }} />
      </div>
    </li>
  );
}

/**
 * Full scorecard, phone first, built from the page's own pieces (`Section` headings over `Panel` cards): an innings tab row (several innings, `PillGroup`) → a team-colour band
 * (crest · team · score · overs · run rate) → Batting and Bowling as `DataTable`s with aligned columns (batting: avatar · name and dismissal · R · B · 4s · 6s · SR, extras
 * and total as rows; the not-out batter carries the bat mark, 50+ turns primary; bowling: O · M · R · W · Econ) → Fall of wickets (a track of the innings with a red marker per wicket, then slim rows: wicket · batter · score · over · stand) → Partnerships → Yet to bat → Match info (toss, ground, series; shown even before the first ball).
 * No partnership / last-wkt / CRR strip here — that stays on the live strip above. So-far only, never settlement.
 */
function ScorecardView({ match, teams, limitBalls, info = [] }: { match: any; teams?: Side[]; /** Match facts (toss, ground, series …) for the card at the end. */ info?: [string, ReactNode][]; /** The innings length in balls (T20 120, ODI 300 …): the fall-of-wickets track runs to it. Unknown: it runs to the overs so far. */ limitBalls?: number | null }) {
  const [pick, setPick] = useKept<string | undefined>(`scorecard:${match?.a ?? ""}`, undefined);
  const card = cardInns(match);
  const facts = info.length ? <Section title="Match info"><GroupCard><FactRows rows={info} /></GroupCard></Section> : null;
  if (!card.length) return facts;
  const at = pick && card.some((i: any) => innId(i) === pick) ? card.findIndex((i: any) => innId(i) === pick) : card.length - 1;
  const inn = card[at];
  const balls = inn.overs != null ? oversToBalls(inn.overs) : null;
  const rr = inn.runs != null && balls ? (inn.runs / (balls / 6)).toFixed(2) : null;
  const onStrike = (name: string) => (match?.players || []).some((p: any) => p.strike && namesMatch(p.name, name));
  const yet = (inn.yetToBat || []).filter((n: string) => n && !/^[A-Z0-9]{1,4}$/.test(n));
  const multi = card.length > 1;
  const tabs: [string, ReactNode][] = card.map((i: any, j: number) => {
    const score = innScore(i) || "—";
    return [innId(i), <span key={innId(i)} className="min-w-0 truncate">{innLabel(card, j)} · {score}</span>];
  });
  // the band takes the innings team's colour; two known sides never share one (same rule as the scoreboard)
  const two = teams && teams.length === 2 ? teamColors(teams[0][0], teams[1][0]) : null;
  const k = teams?.findIndex(([n]) => teamKey(n) === teamKey(inn.team)) ?? -1;
  const colour = two && k >= 0 ? two[k] : teamColor(inn.team || "");
  const extras = extrasText(inn.extras);
  const bowlTeam = teams?.find(([n]) => teamKey(n) !== teamKey(inn.team))?.[0]; // the side bowling in this innings
  return (
    <div className="flex flex-col gap-stack">
      {multi ? (
        <PillGroup segmented layoutId="scorecard-side" label="Innings" value={innId(inn)} onChange={setPick} items={tabs} className="w-full" itemClassName="min-w-0 flex-1 justify-center" />
      ) : null}

      <Section title="Batting">
      <GroupCard>
      <div className="flex items-center justify-between gap-snug px-gutter py-snug text-white" style={{ backgroundColor: `color-mix(in srgb, ${colour} 55%, #101014)` }}>
        <span className="flex min-w-0 items-center gap-snug">
          <TeamBadge name={inn.team || ""} size="sm" className="size-7" />
          <span className="min-w-0 truncate text-body font-emphasis">{inn.team || `Innings ${inn.n}`}</span>
        </span>
        <span className="flex shrink-0 items-baseline gap-snug">
          <span className="font-condensed text-title font-emphasis tabular-nums">{inn.runs != null ? `${inn.runs}${inn.wkts != null ? `/${inn.wkts}` : ""}` : "—"}</span>
          <span className="text-footnote tabular-nums text-white/70">{inn.overs != null ? `${fmtOv(inn.overs)} ov` : ""}{rr ? ` · RR ${rr}` : ""}</span>
        </span>
      </div>

      {!!inn.batters?.length && (
          <div className={cn(EDGE_CELLS, "[&_td]:align-top")}>
            <DataTable
              columns={["Batter", "R", "B", "4s", "6s", "SR"]}
              rows={[
                ...inn.batters.map((p: any) => {
                  const out = !!p.out || (p.dismissal && !/not out/i.test(p.dismissal));
                  const statusKnown = !match?.archivedSummary || p.dismissal != null; // a stored card knows how most batters got out
                  const runs = p.runs ?? 0;
                  return [
                    <span key="n" className="flex items-center gap-snug">
                      <RowKit name={p.name} team={p.team || inn.team} sides={teams} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-tight text-callout font-label leading-snug">
                          <Who name={p.name} team={p.team || inn.team} sides={teams} strike={onStrike(p.name)} short plain />
                          {statusKnown && !out ? <BatIcon role="img" aria-label="Not out" className="size-3.5 shrink-0 text-primary" /> : null}
                        </span>
                        <span title={p.dismissal || undefined} className={cn("block truncate text-footnote leading-snug", out ? "text-muted-foreground" : "text-primary")}>{statusKnown ? (shortDismissal(p.dismissal) || (out ? "out" : "not out")) : "—"}</span>
                      </span>
                    </span>,
                    <b key="r" className={cn("font-condensed text-body font-emphasis", runs >= 50 ? "text-primary" : "text-foreground")}>{runs}</b>,
                    p.balls ?? 0,
                    p.fours ?? 0,
                    p.sixes ?? 0,
                    p.sr != null ? Number(p.sr).toFixed(1) : "—",
                  ];
                }),
                ...(inn.extras ? [[<span key="e" className="text-callout text-muted-foreground">Extras{extras ? <span className="text-footnote"> ({extras})</span> : null}</span>, inn.extras.total, "", "", "", ""]] : []),
                ...(inn.runs != null ? [[<span key="t" className="text-body font-emphasis">Total<span className="ml-snug text-footnote font-normal text-muted-foreground">{inn.wkts != null ? `${inn.wkts} wkts` : ""}{inn.overs != null ? ` · ${fmtOv(inn.overs)} ov` : ""}</span></span>, <b key="tr" className="font-condensed text-body font-emphasis">{inn.runs}</b>, "", "", "", ""]] : []),
              ]}
            />
          </div>
      )}
      </GroupCard>
      </Section>

      {!!inn.bowlers?.length && (
        <Section title="Bowling">
          <GroupCard className={EDGE_CELLS}>
            <DataTable
              columns={["Bowler", "O", "M", "R", "W", "Econ"]}
              rows={inn.bowlers.map((p: any) => [
                <span key="n" className="flex items-center gap-snug"><RowKit name={p.name} team={p.team || bowlTeam} sides={teams} /><Who name={p.name} team={p.team} sides={teams} short plain className="text-callout" /></span>,
                fmtOv(p.overs),
                p.maidens ?? (match?.archivedSummary ? "—" : 0),
                p.conceded ?? 0,
                <b key="w" className={cn("font-emphasis", (p.wickets ?? 0) > 0 ? "text-primary" : "text-foreground")}>{p.wickets ?? 0}</b>,
                p.econ != null ? Number(p.econ).toFixed(2) : "—",
              ])}
            />
          </GroupCard>
        </Section>
      )}

      {!!inn.fow?.length && (
        <Section title="Fall of wickets">
          <GroupCard>
          <div className="px-gutter pt-snug"><WicketTrack fow={inn.fow} ballsSoFar={balls} limitBalls={limitBalls} /></div>
          <div className={cn("border-t border-hairline", EDGE_CELLS)}>
            <DataTable
              columns={["Batter out", "Score", "Over", "Stand"]}
              rows={inn.fow.map((w: any, i: number) => [
                <span key="n" className="flex items-center gap-snug">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-miss text-caption font-emphasis tabular-nums text-primary-foreground" aria-label={`Wicket ${w.wkts}`}>{w.wkts}</span>
                  <Who name={w.name} team={inn.team} sides={teams} short plain className="text-callout" />
                </span>,
                <b key="s" className="font-condensed text-body font-emphasis text-foreground">{w.runs}/{w.wkts}</b>,
                w.balls != null ? fmtOv(ballsToOvers(w.balls)) : "–",
                Math.max(0, (w.runs ?? 0) - (inn.fow[i - 1]?.runs ?? 0)), // the stand that ended with this wicket
              ])}
            />
          </div>
          </GroupCard>
        </Section>
      )}

      {!!inn.partnerships?.length && (
        <Section title="Partnerships">
          <GroupCard>
            <ul className="divide-y divide-hairline">
              {inn.partnerships.map((p: any) => <Stand key={`${p.a.name}-${p.b.name}`} p={p} team={inn.team} teams={teams} colour={colour} />)}
            </ul>
          </GroupCard>
        </Section>
      )}

      {!!yet.length && (
        <Section title="Yet to bat">
          <GroupCard>
            <p className="px-gutter py-snug text-callout text-muted-foreground">
              {yet.map((n: string, i: number) => (
                <Fragment key={n}>{i > 0 && " · "}<Who name={n} team={inn.team} sides={teams} short plain className="font-copy" /></Fragment>
              ))}
            </p>
          </GroupCard>
        </Section>
      )}

      {facts}
    </div>
  );
}

/** Current players and deliveries under the fixture scoreboard (bowler + balls | batters). */
function LiveView({ match, teams, order }: { match: any; teams?: Side[]; /** [left, right] team names of the band above: each column sits under the side it describes. */ order?: [string, string] }) {
  const board = liveBoard(match);
  if (!board || (!board.batters.length && !board.bowler && !board.overs.length)) return null;
  const bw = board.bowler;
  const balls = ongoingOverBalls(board);
  const batters = (board.batters || []).slice(0, 2);
  const batTeam = batters[0]?.team;
  // batters under the batting side, bowler under the fielding side; unknown → bowler left (the old layout)
  const batLeft = !!(batTeam && order && teamKey(batTeam) === teamKey(order[0]));
  const tape = balls.length ? <OverBalls balls={balls} awaiting={expectsNextBall(match, balls)} /> : !!board.overs.length ? <Overs overs={board.overs} /> : null;
  // desktop: the portrait stands on the strip's bottom edge, the text sits mid-height, the over's balls go to the bowler's right
  const bowl = bw ? (
    <div className="grid min-w-0 gap-snug lg:flex lg:items-end lg:gap-inset">
      <span className="hidden shrink-0 lg:inline-flex" aria-hidden="true"><Kit name={bw.name} team={bw.team} sides={teams} /></span>
      <div className="grid min-w-0 gap-snug lg:flex lg:flex-1 lg:items-center lg:justify-between lg:gap-inset lg:self-center lg:py-inset">
        <div className="flex min-w-0 items-baseline justify-between gap-snug lg:grid lg:justify-start lg:gap-hair">
          <Who name={bw.name} team={bw.team} sides={teams} short className="min-w-0 truncate text-callout" />
          <span className="shrink-0 font-condensed text-callout font-emphasis tabular-nums text-muted-foreground lg:text-body">
            {[ov(bw) ?? "–", bw.conceded ?? 0, bw.wickets ?? 0].join("-")}
          </span>
        </div>
        {tape ? <div className="min-w-0 lg:shrink-0">{tape}</div> : null}
      </div>
    </div>
  ) : (
    <>
      <span className="text-footnote text-muted-foreground">—</span>
      {tape}
    </>
  );
  const bat = batters.length ? batters.map((p: any) => (
    <div key={p.name} className="flex min-w-0 items-baseline gap-snug lg:items-end lg:gap-inset">
      <span className={cn("size-1.5 shrink-0 rounded-full lg:self-center", p.strike ? "bg-foreground" : "bg-transparent")} aria-hidden />
      <span className="hidden shrink-0 lg:inline-flex" aria-hidden="true"><Kit name={p.name} team={p.team} sides={teams} /></span>
      <div className="flex min-w-0 flex-1 items-baseline justify-between gap-snug lg:grid lg:justify-start lg:gap-hair lg:self-center lg:py-inset">
        <Who name={p.name} team={p.team} sides={teams} short className="min-w-0 truncate text-callout" />
        <span className="shrink-0 font-condensed text-callout tabular-nums lg:text-body">
          <b className="font-emphasis text-foreground">{p.runs ?? 0}</b>
          {" "}
          <span className="text-muted-foreground">{p.balls ?? 0}</span>
        </span>
      </div>
    </div>
  )) : (
    <span className="text-footnote text-muted-foreground">—</span>
  );
  return (
    <section aria-label="Live scoreboard" className="grid grid-cols-2 overflow-hidden bg-card">
      <div className={cn("grid min-w-0 content-start gap-tight border-r border-hairline py-snug pl-gutter pr-inset lg:gap-snug lg:pb-0 lg:pt-inset", batLeft && "lg:grid-cols-2 lg:gap-inset")}>{batLeft ? bat : bowl}</div>
      <div className={cn("grid min-w-0 content-start gap-tight py-snug pl-inset pr-gutter lg:gap-snug lg:pb-0 lg:pt-inset", !batLeft && "lg:grid-cols-2 lg:gap-inset")}>{batLeft ? bowl : bat}</div>
    </section>
  );
}

export function ScorecardBody(props: Parameters<typeof ScorecardView>[0]) {
  return <MatchCtx.Provider value={props.match}><ScorecardView {...props} /></MatchCtx.Provider>;
}

export function LiveBoard(props: Parameters<typeof LiveView>[0]) {
  return <MatchCtx.Provider value={props.match}><LiveView {...props} /></MatchCtx.Provider>;
}
