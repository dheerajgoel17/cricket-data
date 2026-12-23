/* eslint-disable @typescript-eslint/no-explicit-any */
import { FilterButton } from "@/components/app/chip";
import { ScrollRow } from "@/components/app/scroll-row";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpOnSquareIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { fancyShareText } from "@cricket/engine/share-text.js";
import { sendShare, shareFancyUrl } from "@/lib/share";
import { fancyRowPath } from "@/lib/fancy-path";
import { fancySplitNote } from "@/lib/fancy-split";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { displayStanding, fancyStanding } from "@cricket/engine/live.js";
import { StandingMark, Tick, type Standing } from "./tick";
import { fancyByLine, fancyFor, fancyHeadline } from "@cricket/engine/lines.js";
import { BookBadge } from "./book-badge";
import { LineStepper } from "./line-stepper";
import { BookTable } from "./book-table";
import { LadderRow, type LadderPriced } from "./line-ladder";
import { DetailSplit, StickyFilterBand, StickyPanel, TABLE_HEAD } from "./page";
import { askedSessionChip, FANCY_INNS, MATCH_KEYS as MATCH_KEY_LIST, TEAM_KEYS as TEAM_KEY_LIST, teamFancyKeys, BAT_FIRST_TAG, batFirstBooked, buildOverview as buildOverviewRows, collectOverview as collectOverviewRows, fancyFm, fancySample as sampleMs, firstInnsMs as firstInns, innTag, liveOnScope, liveOuQuotes, liveSessionChips, parseFm as parseFmRaw, peerFancyFm as peerFm, scoreLiveRow, scoreMarket as score } from "@cricket/engine/fancy-edge.js";
import { MATCH_MARKETS, TEAM_TOTAL_MARKETS, dayN, inningsRunsMarket, oversLabel, oversN, sessionOf, topBatters, venueIndices } from "@cricket/engine/markets.js";
import { FORMATS, isMultiDay } from "@cricket/engine/util.js";
import { useLiveMatch } from "@/hooks/useLive";
import { useData } from "@/lib/data";
import { useMatchColumns } from "@/hooks/useMatchColumns";
import { useLinesLive } from "@/hooks/useLinesLive";
import { HeaderActions, useHeaderFlush } from "@/lib/header-slot";
import { abbr, fixtureStart, num, odds, pc, shortVenue } from "@/lib/format";
import { LINE_PHASES, pickLinePhase, type LinePhase } from "@/lib/line-phase";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";
import { ActiveChip } from "./chip";
import { FancyFilters } from "./fancy-filters";
import { AnimatedHeight } from "./animated-height";
import { AnimatedNumber } from "./animated-number";
import { PlayerBadge, TeamBadge } from "./badges";
import { TeamSpot } from "./live-spot";
import { liveFancyRow } from "./live-markets";
import { isDualLiveFancy, liveRows, partitionFancyRows, sessionId, totalId } from "@cricket/engine/inplay-lines.js";
import { LineTrail } from "./market-panel";
import { ValueBars } from "./mini-bars";
import { FancyLines } from "./fancy-lines";
import { Crumbs } from "./page";
import { EmptyState } from "./empty-state";
import { PillGroup } from "./pill-group";
import { FancySkeleton } from "./skeletons";
import { EASE, T_ENTER } from "@/lib/motion";

export { FancyLines, OverviewRow } from "./fancy-lines";

// the markets the tab lists, with their short labels, are the engine's (the server step scores the same ones)
export const MATCH_KEYS = MATCH_KEY_LIST as [string, string][];
export const TEAM_KEYS = TEAM_KEY_LIST as [string, string][];
export { fancyFm };
export const parseFm = parseFmRaw as (fm: string) => { key: string; inn: number };
const WINDOWS = [5, 10, 20, 30];
const HERE_MIN = 3;
const DIFFERS = 0.3; // how far (as a share of matches) the ground's hit rate must sit from the teams' form to be called out
// the engine is plain JS: give its results the loose shape this view reads
const scoreMarket = score as (store: any, ms: number[], scope: number, k: string, line?: number | null, inn?: number) => any;
const firstInnsMs = firstInns as (store: any, ms: number[], scope: number) => number[];
const topList = topBatters as (store: any, ms: number[], o: { team?: number | null; scope: string }) => { n: number; rows: any[] };
const fancyLines = fancyFor as (doc: any, fixture: any, key: string, team?: string | null, inn?: number) => { line: number; over: number; under: number; source: string; bat_first?: boolean }[];
type BookLine = LadderPriced;
const byLine = fancyByLine as (entries: ReturnType<typeof fancyLines>) => BookLine[];
const stepOf = (key: string) => (/runs$|score$|^overs_/.test(key) ? 5 : 1);
const pct1 = (r: number | null | undefined) => (r == null ? "–" : `${(r * 100).toFixed(1)}%`);
/** Book line closest to evens (same idea as player-prop `main`); falls back to the first two-sided, then any. */
const mainBookLine = (book: BookLine[]) => {
  const two = book.filter((l) => l.over != null && l.under != null);
  const pool = two.length ? two : book.filter((l) => l.over != null);
  if (!pool.length) return book[0] ?? null;
  return pool.reduce((best, l) => {
    const p = l.over && l.under ? (1 / l.over) / (1 / l.over + 1 / l.under) : 0.5;
    const bp = best.over && best.under ? (1 / best.over) / (1 / best.over + 1 / best.under) : 0.5;
    return Math.abs(p - 0.5) < Math.abs(bp - 0.5) - 1e-9 ? l : best;
  });
};

/** Every market the books price on these matches, scored on the same matches and ranked by the better side's edge: one row per market with the book's line(s), the edge, and the last ten results against the line (`engine/fancy-edge.js`). `inn` 1 or 2 is that side's own innings, scored only on that turn, never mixed into the match total. Live so-far is overlaid later (`fancyStanding`), not baked in here. */
export const buildOverview = buildOverviewRows as (o: { store: any; doc: any; fxInfo: any; ms: number[]; scope: number; teamName: string | null; keys: [string, string][]; label: (k: string) => string; ground?: number[]; inn?: number; nameInLabel?: boolean; bfMs?: number[]; keyMs?: Record<string, number[]> }) => any[];

/** Whole-match markets plus each side's team totals, including a Test's own 1st/2nd innings lines, ranked by edge. */
export const collectOverview = collectOverviewRows as (o: { store: any; doc: any; fxInfo: any; ms: number[]; teams: [string, number][]; ground?: number[]; bfMs?: number[]; inn2Ms?: Record<string, number[]>; keyMs?: Record<string, number[]> }) => any[];

const bookSrc = (preferred?: string, books?: { source: string }[]) => preferred || books?.[0]?.source;

type Props = { fx: any; teams: [string, number][]; fmt: string; q: Record<string, string>; setQ: (p: Record<string, unknown>) => void; doc?: any; /** `list` is the fixture tab (chips + bookmaker lines); `detail` is `/fixture/:id/fancy` (one market's chart, like a player page). */ mode?: "list" | "detail" };

/**
 * Match Fancy: whole-match and team-total markets (runs, session overs, extras, sixes, fours, boundaries, 50s, highest runs in an over, top score, top batter) over the teams' last N matches
 * in this format. A Test team's 1st/2nd innings total is its own row, scored on that turn only. The list mode shows every priced market in the props-list style; tapping a row
 * opens `/fixture/:id/fancy` with the median, a chart of every recent match against the line, over / under shares and fair prices, and a tappable line ladder. Filters
 * (window + ground) sit behind the same chip row + Filters button pattern as Player props.
 */
export function MatchFancy(props: Props) {
  // The Fancy markets read the over tape (overs_* / first_over) and fall-of-wicket runs: fetch those optional columns with this view, never on the page before it.
  const ready = useMatchColumns(["ov", "fow"]);
  if (!ready) return <FancySkeleton />;
  return <MatchFancyBody {...props} />;
}

function MatchFancyBody({ fx, teams, fmt, q, setQ, doc: given, mode = "list" }: Props) {
  const { store } = useData();
  const nav = useNavigate();
  const { match: liveMatch } = useLiveMatch(fx);
  const reduce = useReducedMotion();
  const lines = useLinesLive();
  const doc = { data: given ?? lines.data, isLoading: lines.isLoading }; // the fixture page passes the book doc with the archive added when the live file has let the match go
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [graph, setGraph] = useState(""); // the in-play row with no market page whose line history is open
  useHeaderFlush(mode === "detail");
  const fxInfo = useMemo(() => ({ a: fx.a, b: fx.b, fmt: fx.fmt, startMs: fixtureStart(fx).getTime() }), [fx]);
  const teamKeys = useMemo(() => teamFancyKeys(doc.data, fxInfo) as [string, string][], [doc.data, fxInfo]);
  const booked = (k: string, teamName: string | null, inn = 0) => k !== "top_batter" && fancyLines(doc.data, fxInfo, k, teamName, inn).length > 0;
  const anyBooked = (list: [string, string][], teamName: string | null) => list.some(([k]) => FANCY_INNS.some((inn) => booked(k, teamName, inn)));
  const fxSides = { a: fx.a, b: fx.b, fmt: fx.fmt };
  const liveChips = (teamName: string | null) => liveSessionChips(doc.data, fxSides, teamName) as [string, string][];
  const hasLive = (teamName: string | null) => (liveRows as (d: any, f: any) => any[])(doc.data, { a: fx.a, b: fx.b }).some((m: any) => liveOnScope(m.market, [fx.a, fx.b], teamName, null) && !!store?.M && !!(scoreLiveRow as any)({ store, m, sides: [fx.a, fx.b], teams, fmt: FORMATS.indexOf(fmt), gender: fx.gender === "female" ? 1 : 0 }));
  const wantSc = q.sc === "" || q.sc == null ? "-1" : q.sc;
  const asked = (mode === "detail" ? askedSessionChip(q.fm, isMultiDay(fx.fmt)) : null) as [string, string] | null;
  const teamScopes = teams.map(([name, i]) => [String(i), name, anyBooked(teamKeys, name) || liveChips(name).length > 0 || (mode === "list" && hasLive(name)) || (!!asked && String(i) === wantSc)] as const).filter(([, , on]) => on);
  // "Match" is offered when the whole match has something of its own, or no side does: a match whose only lines are a side's opens on that side, not on an empty view
  const matchOn = anyBooked(MATCH_KEYS, null) || liveChips(null).length > 0 || (mode === "list" && hasLive(null)) || (!!asked && wantSc === "-1");
  const scopes = [...(matchOn || !teamScopes.length ? [["-1", "Match", true] as const] : []), ...teamScopes];
  const scope = scopes.some(([v]) => v === wantSc) ? Number(wantSc) : scopes.length ? Number(scopes[0][0]) : -1;
  const team = teams.find(([, i]) => i === scope);
  const keysFor = (sc: number) => {
    const t = teams.find(([, i]) => i === sc);
    return (sc < 0 ? MATCH_KEYS : teamKeys).flatMap(([k, lab]) => (sc < 0 ? [0] : FANCY_INNS).filter((inn) => booked(k, t?.[0] ?? null, inn)).map((inn) => [fancyFm(k, inn), [innTag(inn, isMultiDay(fx.fmt), k), batFirstBooked(fancyLines(doc.data, fxInfo, k, t?.[0] ?? null, inn), inn, sc) ? BAT_FIRST_TAG : "", lab].filter(Boolean).join(" · ")] as [string, string]));
  };
  const keyList = (() => {
    const base = keysFor(scope);
    for (const chip of liveChips(scope < 0 ? null : team?.[0] ?? null)) if (!base.some(([k]) => k === chip[0])) base.push(chip);
    if (asked && String(scope) === wantSc && !base.some(([k]) => k === asked[0])) base.push(asked);
    return base;
  })();
  const wantFm = String(q.fm || "");
  const fm = keyList.some(([k]) => k === wantFm) ? wantFm : peerFm(wantFm, keyList) || keyList[0]?.[0] || "";
  const { key, inn } = parseFm(fm);
  const win = WINDOWS.includes(Number(q.mw)) ? Number(q.mw) : 10;
  const fmtIdx = FORMATS.indexOf(fmt);
  const marketLabel = (k: string) => {
    const listed = (scope < 0 ? MATCH_KEYS : teamKeys).find(([id]) => id === k)?.[1];
    if (listed) return listed;
    const n = oversN(k);
    if (n) return oversLabel(n);
    const inningsMarket = inningsRunsMarket(k);
    if (inningsMarket) return inningsMarket.label;
    if (k === "top_batter") return "Top batter";
    return ((scope < 0 ? MATCH_MARKETS : TEAM_TOTAL_MARKETS) as any)[k]?.label as string;
  };
  const setScope = (v: string) => {
    // List mode only filters the priced-lines table — never write `fm` (Fixtures redirects `?tab=fancy&fm=` to the dedicated market page).
    if (mode === "list") {
      set({ sc: v === "-1" ? "" : v, fm: "" });
      return;
    }
    const next = Number(v), nextFm = peerFm(fm, keysFor(next)) || "";
    const keep = nextFm !== "" && lineOn(nextFm, next, line);
    set({ sc: v === "-1" ? "" : v, fm: nextFm, ...(keep ? { ml: line } : {}) }, keep);
  };
  const setMarket = (v: string) => {
    const keep = lineOn(v, scope, line);
    set({ fm: v, ...(keep ? { ml: line } : {}) }, keep);
  };
  // keep the URL on the remapped market when Match ↔ team keys differ (Fours stays Fours) — detail page only
  useEffect(() => {
    if (mode === "list") return;
    if (wantFm && fm && wantFm !== fm && peerFm(wantFm, keyList) === fm) set({ fm });
  }, [wantFm, fm, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // the ground: the matches played there (the data spells one ground several ways), for the sample switch and the note under the over / under cards
  const venueIdx = useMemo(() => (venueIndices as (s: any, n: string) => number[])(store, fx.venue), [store, fx.venue]);
  const gender = fx.gender === "female" ? 1 : 0;
  const venueName = String(fx.venue || "").split(",")[0].trim();
  const here = q.mv === "1" && venueIdx.length > 0;
  const hereMatches = (n: number) => sampleMs(store, { fmt: fmtIdx, gender, teams, scope, lastN: n, venue: venueIdx }) as number[];
  const ms = useMemo(() => sampleMs(store, { fmt: fmtIdx, gender, teams, scope, lastN: win, venue: here ? venueIdx : undefined }) as number[], [store, teams, scope, fmtIdx, win, here, venueIdx]);
  // the "If bats first" rows take their own last `win` bat-first matches, not the bat-first slice of `ms`
  const bfMs = useMemo(() => sampleMs(store, { fmt: fmtIdx, gender, teams, scope, lastN: win, venue: here ? venueIdx : undefined, batFirst: true }) as number[], [store, teams, scope, fmtIdx, win, here, venueIdx]);
  // a Test's own 2nd-innings rows likewise take the last `win` matches in which that side batted twice
  const inn2Ms = useMemo(() => (scope >= 0 ? sampleMs(store, { fmt: fmtIdx, gender, teams, scope, lastN: win, venue: here ? venueIdx : undefined, ownInnings: 2 }) as number[] : []), [store, teams, scope, fmtIdx, win, here, venueIdx]);
  // day / session markets take the last `win` matches that actually had a row for that day (match scope only)
  const dayMs = useMemo(() => {
    const out: Record<string, number[]> = {};
    if (scope < 0) for (const [k] of MATCH_KEYS) if (dayN(k)) out[k] = sampleMs(store, { fmt: fmtIdx, gender, teams, scope, lastN: win, venue: here ? venueIdx : undefined, day: dayN(k), session: sessionOf(k) }) as number[];
    return out;
  }, [store, teams, scope, fmtIdx, win, here, venueIdx]);
  const bookedNow = useMemo(() => {
    if (!key || key === "top_batter") return [];
    const pre = fancyLines(doc.data, fxInfo, key, team?.[0] ?? null, inn);
    const extra = liveOuQuotes(doc.data, { a: fx.a, b: fx.b }, key, scope < 0 ? null : team?.[0] ?? null, inn);
    return [...pre, ...extra];
  }, [doc.data, fxInfo, key, team, inn, scope, fx.a, fx.b]);
  const batFirstNow = batFirstBooked(bookedNow, inn, scope);
  const scoredMs = useMemo(() => (batFirstNow ? bfMs : inn === 2 ? inn2Ms : dayN(key) ? dayMs[key] ?? [] : ms), [ms, bfMs, inn2Ms, batFirstNow, inn, dayMs, key]);
  const run = (k: string, line?: number | null, ms_ = scoredMs) => scoreMarket(store, ms_, scope, k, line, inn);

  // every market the books price, scored on the same matches and ranked by the better side's edge (like the props list ranks by hit rate)
  const overview = useMemo(() => {
    const ground = venueIdx.length ? hereMatches(10) : undefined;
    const inns = scope < 0 ? [0] : FANCY_INNS;
    const fancyDoc = doc.data?.fancy || [];
    return inns.flatMap((n) => buildOverview({ store, doc: doc.data, fxInfo, ms: n === 2 ? inn2Ms : ms, bfMs, scope, teamName: team?.[0] ?? null, keys: scope < 0 ? MATCH_KEYS : teamKeys, label: marketLabel, ground, inn: n, keyMs: dayMs }))
      .map((r: any) => {
        const dual = !!r.live && isDualLiveFancy(fancyDoc, r);
        const settleLine = r.live && !dual && r.opened != null ? r.opened : r.line;
        const raw = fancyStanding(liveMatch, { ...r, line: settleLine }) as Standing | null;
        return { ...r, venue: fx.venue, standing: displayStanding(raw, !!r.live, { dual }) };
      })
      .sort((x: any, y: any) => (y.edge ?? -9) - (x.edge ?? -9));
  }, [doc.data, ms, bfMs, inn2Ms, dayMs, fxInfo, team, scope, store, liveMatch, venueIdx, fx.venue, teamKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  const listRows = overview; // phase tabs split live vs pre; toss has its own tab (pages/Toss.tsx)
  const book = useMemo(() => byLine(bookedNow), [bookedNow]);
  const base: any = useMemo(() => (!key || key === "top_batter" ? null : run(key)), [store, scoredMs, key, scope, inn]); // eslint-disable-line react-hooks/exhaustive-deps
  const bookMain = useMemo(() => mainBookLine(book), [book]);
  // default the meter on the bookie main line (closest to evens); research ladder only when no book prices this market
  const line = q.ml !== undefined && q.ml !== "" && Number.isFinite(Number(q.ml)) ? Number(q.ml) : bookMain?.line ?? base?.ladder[2]?.line ?? base?.ladder[0]?.line ?? 0.5;
  const liveSoFar = (key && key !== "top_batter" ? fancyStanding(liveMatch, { key, team: team?.[0] ?? null, inn, line, batFirst: batFirstNow }) : null) as Standing | null;
  const rep: any = useMemo(() => (key === "top_batter" || !base ? null : run(key, line)), [base, store, scoredMs, key, scope, line]); // eslint-disable-line react-hooks/exhaustive-deps
  // ladder rows: the engine's lines around the median plus the bookmaker's own line(s), computed on the same matches
  const ladder = useMemo(() => {
    if (!rep) return [];
    const have = new Set(rep.ladder.map((l: any) => l.line));
    const extra = book.filter((b) => !have.has(b.line)).map((b) => run(key, b.line).summary);
    return [...rep.ladder, ...extra].sort((a: any, b: any) => a.line - b.line);
  }, [rep, book, store, scoredMs, key, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveList = useMemo(() => (mode === "list" ? (liveRows as (d: any, f: any) => any[])(doc.data, { a: fx.a, b: fx.b }) : []), [doc.data, fx.a, fx.b, mode]);
  // same Edge + L10 as scored fancy: overs tape vs the live OU line (no book logo — CompactFancyItem with live)
  const liveScored = useMemo(() => {
    if (!liveList.length || !store) return [] as { m: any; r: any }[];
    const ground = venueIdx.length ? hereMatches(10) : undefined;
    return liveList.map((m: any) => ({
      m,
      r: (scoreLiveRow as any)({
        store, m, sides: [fx.a, fx.b], teams, fmt: fmtIdx, gender, lastN: win, ground, test: isMultiDay(fx.fmt),
      }),
    })).filter((x) => x.r); // only markets we hold history for
  }, [liveList, store, teams, fx.a, fx.b, fx.fmt, fmtIdx, gender, win, venueIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownLive = useMemo(
    () => liveScored.filter(({ m, r }) => liveOnScope(m.market, [fx.a, fx.b], scope < 0 ? null : team?.[0] ?? null, r?.team)),
    [liveScored, scope, team, fx.a, fx.b],
  );
  // live-only markets + scored fancy; Pre-match / In-play tabs split the list
  const tableRows = useMemo(() => shownLive.map(({ m, r }) => liveFancyRow(m, r, [fx.a, fx.b], teams, isMultiDay(fx.fmt))).concat(listRows), [shownLive, listRows, teams, fx.a, fx.b, fx.fmt]);
  const parts = useMemo(() => partitionFancyRows(tableRows), [tableRows]);
  const hasInplay = parts.inplay.length > 0;
  const linePhase = pickLinePhase(hasInplay, q.phase);
  const setLinePhase = (p: LinePhase) => setQ({ phase: p });
  const phaseRows = linePhase === "inplay" ? parts.inplay : parts.pre;
  const phaseItems = (hasInplay ? LINE_PHASES : [["pre", "Pre-match"] as [LinePhase, string]]) as [string, string][];
  /** Keep the meter on `at` when that line is still priced after a scope/market switch; else fall back to the bookie main. */
  const lineOn = (fmId: string, sc: number, at: number) => {
    const { key: k, inn: i } = parseFm(fmId);
    if (!fmId || k === "top_batter") return false;
    const t = teams.find(([, ix]) => ix === sc);
    return byLine(fancyLines(doc.data, fxInfo, k, sc < 0 ? null : t?.[0] ?? null, i)).some((b) => b.line === at);
  };
  const set = (p: Record<string, unknown>, keepLine = false) => setQ({ ...p, ...(p.sc !== undefined || p.fm !== undefined ? { ml: keepLine ? (p.ml ?? q.ml ?? "") : "" } : {}) });
  const bookHere = book.find((b) => b.line === line); // every book's prices at the line being looked at
  // available over/under across lines (so under@3.5 shows beside over@4.5 instead of a dash); one face book per side, rest in +N
  const head = useMemo(() => fancyHeadline(book), [book]);
  const faceBook = (lane: typeof head.over, side: "over" | "under") => (lane && lane[side] != null ? lane.books.find((x: BookLine["books"][number]) => x[side] === lane[side]) : null);
  const overFace = faceBook(head.over, "over"), underFace = faceBook(head.under, "under");
  const splitNote = fancySplitNote(head.over?.line, head.under?.line, overFace?.source, underFace?.source);
  // Share the selected market with its scope and innings so the preview uses that market's artwork.
  const shareLine = () => {
    if (!rep) return;
    track("share", { kind: "fancy" });
    const pO = rep.summary.pOver, pU = rep.summary.pUnder;
    const lean = pO != null && pU != null && pO !== pU ? (pO > pU ? "over" : "under") : null;
    const vms = venueIdx.length ? (batFirstNow ? firstInnsMs(store, hereMatches(10), scope) : hereMatches(10)) : [];
    const url = shareFancyUrl(location.origin, fx.id, fm, scope);
    const text = fancyShareText({ a: fx.a, b: fx.b, label: [innTag(inn, isMultiDay(fx.fmt), key), batFirstNow ? BAT_FIRST_TAG : "", team ? `${team[0]} ` : "", marketLabel(key)].filter(Boolean).join(" ").replace(/\s+/g, " "), line, side: lean, price: lean ? (bookHere as any)?.[lean] : null, values: rep.values, ground: venueName, groundValues: vms.length ? run(key, line, vms).values : [], url });
    void sendShare(text || url, `${fx.a} v ${fx.b}`, () => toast("Copied"));
  };
  // how this market has gone at the ground, set against the sample on screen: a ground can sit far from the teams' form (a small, slow one)
  const ground = useMemo(() => {
    if (!rep || key === "top_batter" || venueIdx.length === 0) return null;
    const vms = batFirstNow ? firstInnsMs(store, hereMatches(10), scope) : hereMatches(10);
    if (vms.length < HERE_MIN) return null;
    const r = run(key, line, vms).summary, n = vms.length;
    const share = (hit: number, total: number) => (total ? hit / total : 0);
    return { n, under: r.under, over: r.over, max: r.max, differs: !here && Math.abs(share(r.under, n) - share(rep.summary.under, rep.n)) >= DIFFERS };
  }, [rep, key, line, venueIdx, scope, fmtIdx, store, here]); // eslint-disable-line react-hooks/exhaustive-deps
  // the date and the sides of each match under its bar (the values are the matches of `scoredMs`, oldest first)
  const barLabels = useMemo(() => scoredMs.map((m) => {
    const M = store.M, a = M.a[m], b = M.b[m];
    const d = new Date(`${M.d[m]}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    const opp = scope >= 0 ? (a === scope ? b : a) : -1;
    return { date: d, text: scope >= 0 ? `v ${abbr(store.teamName(opp, true))}` : `${abbr(store.teamName(a, true))} v ${abbr(store.teamName(b, true))}` };
  }), [scoredMs, store, scope]);
  const open = (r: Parameters<typeof fancyRowPath>[1]) => {
    track("fancy_market", { market: fancyFm(r.key, r.inn || 0) });
    nav(fancyRowPath(fx.id, r, { mw: win, mv: here ? "1" : "" }));
  };
  const activeFilters: { key: string; label: string; value: string }[] = [];
  if (win !== 10) activeFilters.push({ key: "mw", label: "Window", value: `L${win}` });
  if (here) activeFilters.push({ key: "mv", label: "Ground", value: `At ${venueName}` });
  const detailTitle = [team?.[0], innTag(inn, isMultiDay(fx.fmt), key), batFirstNow ? BAT_FIRST_TAG : "", key ? marketLabel(key) : "Match Fancy"].filter(Boolean).join(" · ");
  const groundNote = ground
    ? `${ground.differs ? "Ground differs. " : ""}At ${venueName}, last ${ground.n} ${fmt} ${scope >= 0 ? `of ${team?.[0]}` : "matches"}: ${ground.under} under ${line}, ${ground.over} over${ground.max != null ? ` · highest ${ground.max}` : ""}${here ? "" : ` (teams' form: ${rep?.summary.under} of ${rep?.n} under)`}.`
    : "";
  const faceBadge = (lane: (typeof book)[number] | null | undefined) => {
    const src = lane?.books[0]?.source;
    return src ? <BookBadge key={src} source={src} /> : null;
  };
  const fancyListPath = `/fixture/${fx.id}?tab=fancy`;
  const trailAt = { a: fx.a, b: fx.b, start: fx.start || "", live: liveMatch?.status === "live" };
  const matchPath = `/fixture/${fx.id}`;
  return (
    <div className="flex min-w-0 flex-col gap-snug" {...(mode === "detail" ? { "data-flush": true } : {})}>
      {mode === "detail" && (
        <HeaderActions>
          {/* Desktop keeps the brand mark (chips name the market); phone still gets title + match. */}
          <h1 className="sr-only">{detailTitle}</h1>
          <div className="min-w-0 flex-1 lg:hidden" aria-hidden>
            <p className="truncate text-body font-emphasis tracking-tight">{detailTitle}</p>
            <p className="truncate text-footnote text-muted-foreground">{fx.a} v {fx.b} · {fmt}</p>
          </div>
          <span className="hidden flex-1 lg:block" aria-hidden />
          <button type="button" aria-label="Share this line" onClick={shareLine} className="grid size-control shrink-0 place-items-center rounded-full bg-secondary text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ArrowUpOnSquareIcon className="size-5" />
          </button>
        </HeaderActions>
      )}
      {mode === "detail" && (
        <div className="hidden pt-stack lg:block">
          <Crumbs items={[[`${abbr(fx.a)} v ${abbr(fx.b)}`, matchPath], ["Match Fancy", fancyListPath], [key ? marketLabel(key) : "Market"]]} />
        </div>
      )}
      {mode === "detail" ? (
        <StickyFilterBand className="border-b border-hairline">
          <div className="flex min-w-0 items-center gap-snug px-gutter py-snug">
            {scopes.length > 1 ? (
              <PillGroup chips layoutId="fancy-scope" label="Scope" resetValue="-1" value={String(scope)} onChange={setScope}
                className="min-w-0 flex-1"
                items={scopes.map(([v, label]) => [v, v === "-1" ? "Match" : <span key={v} className="flex items-center gap-tight"><TeamBadge name={label} size="xs" />{abbr(label)}</span>] as [string, React.ReactNode])} />
            ) : <span className="min-w-0 flex-1" />}
            <FilterButton label={`L${win}`} count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
          </div>
          {keyList.length > 1 && (
            <div className="px-gutter py-snug">
              <PillGroup chips layoutId="fancy-market" label="Market" value={fm} onChange={setMarket} items={keyList} className="min-w-0" />
            </div>
          )}
          {activeFilters.length > 0 && (
            <ScrollRow className="flex items-center gap-snug px-gutter pb-snug" aria-label="Active filters">
              {activeFilters.map((f) => <ActiveChip key={f.key} label={f.label} value={f.value} onRemove={() => set(f.key === "mw" ? { mw: "" } : { mv: "" })} />)}
              <button type="button" onClick={() => set({ mw: "", mv: "" })} className="h-control shrink-0 px-snug text-callout font-label text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Clear all</button>
            </ScrollRow>
          )}
        </StickyFilterBand>
      ) : (
        <div className="flex flex-col gap-tight">
          {mode === "list" && (listRows.length > 0 || shownLive.length > 0) ? (
            <div className="-mx-gutter flex min-w-0 items-center gap-snug border-b border-hairline px-gutter py-tight">
              <PillGroup
                segmented
                layoutId="fancy-line-phase"
                label="Line phase"
                value={linePhase}
                onChange={(v) => setLinePhase(v as LinePhase)}
                className="min-w-0"
                items={phaseItems}
              />
              <span className="ml-auto shrink-0">
                <FilterButton label={`L${win}`} count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
              </span>
            </div>
          ) : (
            <div className="-mx-gutter flex min-w-0 items-center justify-end gap-snug px-gutter py-tight">
              <FilterButton label={`L${win}`} count={activeFilters.length} onClick={() => setFiltersOpen(true)} />
            </div>
          )}
          {scopes.length > 1 ? (
            <div className="-mx-gutter flex min-w-0 items-center gap-snug px-gutter py-tight">
              <PillGroup chips layoutId="fancy-scope" label="Scope" resetValue="-1" value={String(scope)} onChange={setScope}
                className="min-w-0 flex-1"
                items={scopes.map(([v, label]) => [v, v === "-1" ? "Match" : <span key={v} className="flex items-center gap-tight"><TeamBadge name={label} size="xs" />{abbr(label)}</span>] as [string, React.ReactNode])} />
            </div>
          ) : null}
          {activeFilters.length > 0 && (
            <ScrollRow className="-mx-gutter flex items-center gap-snug px-gutter pb-tight" aria-label="Active filters">
              {activeFilters.map((f) => <ActiveChip key={f.key} label={f.label} value={f.value} onRemove={() => set(f.key === "mw" ? { mw: "" } : { mv: "" })} />)}
              <button type="button" onClick={() => set({ mw: "", mv: "" })} className="h-control shrink-0 px-snug text-callout font-label text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">Clear all</button>
            </ScrollRow>
          )}
        </div>
      )}
      <FancyFilters open={filtersOpen} onOpenChange={setFiltersOpen} win={win} here={here} venueName={venueName} hasVenue={venueIdx.length > 0}
        onApply={({ win: w, here: h }) => set({ mw: w === 10 ? "" : String(w), mv: h ? "1" : "" })} />

      {doc.isLoading ? <FancySkeleton /> : !ms.length ? <EmptyState title="Not enough history" body={`No ${fmt} matches to base these markets on yet.`} /> : (
        <>
          {mode === "list" && overview.length === 0 && shownLive.length === 0 && (
            <EmptyState title="No bookmaker lines" body="No priced fancy markets for this scope yet." />)}
          {mode === "list" && (listRows.length > 0 || shownLive.length > 0) && (
            <section className="flex flex-col gap-snug" aria-label="Bookmaker lines">
              {!phaseRows.length ? (
                <EmptyState
                  title={linePhase === "inplay" ? "No in-play lines" : "No pre-match lines"}
                  body={linePhase === "inplay" ? "Switch to Pre-match for frozen lines, or wait for live prices." : "Switch to In-play for live quotes."}
                />
              ) : (
                <FancyLines
                  rows={phaseRows}
                  density="auto"
                  linePhase={linePhase}
                  onOpen={(r) => (r.trail && !r.key ? setGraph((g) => (g === r.id ? "" : r.id)) : open(r))}
                  standingOf={(r) => r.standing}
                  subOf={(r) => r.sub}
                  afterRow={(r) => <>
                    <TeamSpot r={r} fx={fx} teams={teams} className="px-gutter pb-snug lg:px-0 lg:pb-0" />
                    {graph === r.id ? <LineTrail {...trailAt} pick={{ id: r.trail }} title={r.label} className="px-gutter pb-snug" /> : null}
                  </>}
                />
              )}
            </section>)}

          {mode === "detail" && (
            <div className="flex min-w-0 flex-col gap-snug">
              {key && key !== "top_batter" ? <LineTrail {...trailAt} pick={{ id: key === "team_total_runs" ? totalId(team?.[0] ?? "", inn) : sessionId(key, team?.[0] ?? "", inn) }} /> : null}
              <AnimatedHeight>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={`${scope}-${fm}-${win}`} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: T_ENTER, ease: EASE }} className="flex min-w-0 flex-col gap-snug">
                  {key === "top_batter" ? <TopBatters ms={ms} scope={scope} teamName={team?.[0]} /> : rep?.n ? (
                    <DetailSplit>
                      <section className="flex min-w-0 flex-col gap-snug">
                        <div className="flex items-baseline justify-between gap-snug">
                          <div className="grid min-w-0 gap-hair">
                            <h2 className="text-body font-emphasis">Recent results</h2>
                            <p className="text-footnote text-muted-foreground">{here ? `Last ${rep.n} at ${venueName}` : `Last ${rep.n} ${fmt}`} · void excluded</p>
                          </div>
                          {groundNote ? (
                            <Popover>
                              <PopoverTrigger asChild>
                                <button type="button" aria-label="Ground note" className={cn("grid size-control shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring", ground?.differs ? "bg-amber/15 text-amber" : "bg-secondary text-muted-foreground hover:text-foreground")}>
                                  <InformationCircleIcon className="size-5" />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent side="bottom" align="end" className="grid w-72 max-w-[calc(100vw-2rem)] gap-tight text-callout">
                                <span className="font-label">At this ground</span>
                                <span className={ground?.differs ? "text-amber" : "text-muted-foreground"}>{groundNote}</span>
                              </PopoverContent>
                            </Popover>
                          ) : null}
                        </div>
                        {liveSoFar != null && <p className="text-callout text-primary"><StandingMark standing={liveSoFar} line={line} /></p>}
                        <div className="grid grid-cols-3 gap-snug">
                          {([
                            ["Typical", rep.summary.median, "Middle result in this sample (median).", (n: number) => (Number.isInteger(rep.summary.median) ? String(Math.round(n)) : n.toFixed(1))],
                            ["Average", rep.summary.mean, "Mean across the same matches.", (n: number) => n.toFixed(1)],
                            ["Low–high", null, "Lowest and highest result in the sample.", null],
                          ] as const).map(([lab, val, tip, fmtN]) => (
                            <div key={lab} className="grid min-w-0 gap-hair">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button type="button" className="label-cap inline-flex w-fit items-center gap-hair text-callout leading-tight text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                                    {lab}<InformationCircleIcon className="size-3.5 opacity-70" aria-hidden />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent side="top" align="start" className="max-w-56 text-callout text-muted-foreground">{tip}</PopoverContent>
                              </Popover>
                              {lab === "Low–high" ? (
                                <b className="font-condensed text-metric font-label leading-none tabular-nums"><AnimatedNumber value={rep.summary.min} format={(n) => String(Math.round(n))} />–<AnimatedNumber value={rep.summary.max} format={(n) => String(Math.round(n))} /></b>
                              ) : (
                                <AnimatedNumber className="font-condensed text-metric font-label leading-none tabular-nums" value={val as number} format={fmtN as (n: number) => string} />
                              )}
                            </div>
                          ))}
                        </div>
                        <ValueBars values={rep.values} line={line} labels={barLabels} />
                        <div className="flex flex-wrap items-center justify-center gap-snug lg:justify-start">
                          <LineStepper value={line} label="O/U" min={0} onStep={(d) => set({ ml: d < 0 ? Math.max(0, Math.round((line - stepOf(key)) * 2) / 2) : Math.round((line + stepOf(key)) * 2) / 2 })} />
                          {/* Jump home to the bookie main; other booked lines live in the ladder (no duplicate chip row). */}
                          {bookMain && bookMain.line !== line && (
                            <Button variant="secondary" size="sm" className="rounded-full" onClick={() => set({ ml: bookMain.line })}>
                              {faceBadge(bookMain)} main {bookMain.line}
                            </Button>
                          )}
                        </div>
                        {/* Ground-style bordered blocks: hit rates, then independent Over / Under book lanes. */}
                        <div className="overflow-hidden border border-hairline">
                          <div className="grid min-w-0 grid-cols-2 divide-x divide-hairline">
                            {(["over", "under"] as const).map((side) => {
                              const p: number | null = rep.summary[side === "over" ? "pOver" : "pUnder"], fair = rep.summary[side === "over" ? "fairOver" : "fairUnder"], hit = rep.summary[side];
                              return (
                                <div key={side} className="flex min-w-0 flex-col gap-tight px-snug py-snug">
                                  <div className="label-cap text-caption text-muted-foreground">{side} {line}</div>
                                  <AnimatedNumber className={cn("text-title font-emphasis tabular-nums", side === "over" ? "text-primary" : "text-foreground")} value={p} format={pct1} />
                                  <div className="h-1.5 overflow-hidden rounded-full bg-hairline"><motion.div className={cn("h-full w-full origin-left rounded-full", side === "over" ? "bg-primary" : "bg-foreground/70")} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: p ?? 0 }} transition={{ duration: T_ENTER, ease: EASE }} /></div>
                                  <div className="text-footnote text-muted-foreground">{hit} of {rep.n} · fair {odds(fair)}</div>
                                </div>);
                            })}
                          </div>
                          {(head.over || head.under) && (
                            <div className="border-t border-hairline" aria-label="Book prices">
                              <div className="grid grid-cols-2 divide-x divide-hairline">
                                {([
                                  ["over", head.over, overFace] as const,
                                  ["under", head.under, underFace] as const,
                                ]).map(([side, lane, face]) => {
                                  const jump = !!(lane && lane.line !== line);
                                  const body = face ? (
                                    <span className="grid justify-items-start gap-hair text-left">
                                      <span className="label-cap text-caption text-muted-foreground">{side} {lane!.line}</span>
                                      <span className="flex min-w-0 items-center gap-tight">
                                        <Tick value={face[side]} className="shrink-0 font-condensed text-title font-emphasis leading-none tabular-nums text-primary">{odds(face[side])}</Tick>
                                        <BookBadge source={face.source} className="min-w-0 truncate" />
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="grid justify-items-start gap-hair text-left">
                                      <span className="label-cap text-caption text-muted-foreground">{side}</span>
                                      <span className="text-footnote text-muted-foreground">—</span>
                                    </span>
                                  );
                                  return jump ? (
                                    <button key={side} type="button" onClick={() => set({ ml: lane!.line })} aria-label={`Use ${side} line ${lane!.line}`}
                                      className="px-snug py-snug text-left outline-none hover:bg-secondary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                                      {body}
                                    </button>
                                  ) : <div key={side} className="px-snug py-snug text-left">{body}</div>;
                                })}
                              </div>
                              {splitNote && <p className="border-t border-hairline px-snug py-tight text-footnote text-muted-foreground">{splitNote}</p>}
                              {bookHere && (
                                <div className="border-t border-hairline px-snug py-snug">
                                  <BookTable books={bookHere.books} shown={[
                                    bookHere.over != null ? bookHere.books.find((x) => x.over === bookHere.over)?.source : undefined,
                                    bookHere.under != null ? bookHere.books.find((x) => x.under === bookHere.under)?.source : undefined,
                                  ]} />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        {rep.n < 10 && <p className="text-footnote text-amber">Few matches ({rep.n}): treat these with caution.</p>}
                      </section>

                      {/* Phone: full-bleed under the chart. Desktop: asymmetric sticky rail; panel scrolls so the page does not. */}
                      <StickyPanel label="Line ladder">
                        <div className="hidden items-baseline justify-between gap-snug border-b border-hairline px-gutter py-snug lg:flex">
                          <h2 className="text-body font-emphasis">Lines</h2>
                          <span className="text-footnote text-muted-foreground">Tap a row</span>
                        </div>
                        <Table className="table-fixed">
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className={cn(TABLE_HEAD, "w-[3rem]")}>Line</TableHead>
                              <TableHead className={cn(TABLE_HEAD, "min-w-0")}>Over</TableHead>
                              <TableHead className={cn(TABLE_HEAD, "min-w-0")}>Under</TableHead>
                              <TableHead className={cn(TABLE_HEAD, "w-[3.75rem]")} title="Hit rate on the chart">Hit O</TableHead>
                              <TableHead className={cn(TABLE_HEAD, "w-[3.75rem]")} title="Hit rate on the chart">Hit U</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {ladder.map((l: any) => (
                              <LadderRow key={l.line} line={l.line} summary={l} priced={book.find((b) => b.line === l.line) ?? null}
                                selected={l.line === line} onPick={() => set({ ml: l.line })} />
                            ))}
                          </TableBody>
                        </Table>
                      </StickyPanel>
                    </DetailSplit>) : <EmptyState title={[team?.[0], marketLabel(key)].filter(Boolean).join(" · ") || "This session"} body={bookMain ? `The live line is ${bookMain.line}. Not enough completed sessions to chart it yet.` : "Not enough completed sessions to chart yet."} />}
                </motion.div>
              </AnimatePresence>
              </AnimatedHeight>
            </div>
          )}
        </>)}
    </div>
  );
}

function TopBatters({ ms, scope, teamName }: { ms: number[]; scope: number; teamName?: string }) {
  const { store } = useData();
  const reduce = useReducedMotion();
  const t = useMemo(() => (scope < 0 ? topList(store, ms, { scope: "match" }) : topList(store, ms, { team: scope, scope: "team" })), [store, ms, scope]);
  const max = Math.max(...t.rows.map((r: any) => r.pSole), 0.0001);
  return (
    <section className="overflow-hidden border-y border-hairline">
      <div className="flex flex-col gap-hair px-inset py-snug"><h2 className="text-body font-emphasis">Top batter</h2><span className="text-footnote text-muted-foreground">{scope < 0 ? `highest score in the match, last ${t.n} matches` : `${teamName} batting first, last ${t.n} matches`}</span></div>
      <ul>
        {t.rows.map((r: any, i: number) => (
          <motion.li key={r.player} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03, duration: T_ENTER, ease: EASE }} className="relative border-t border-hairline">
            <motion.span aria-hidden className="absolute inset-y-0 left-0 origin-left bg-primary/10" style={{ width: `${(r.pSole / max) * 100}%` }} initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: T_ENTER, delay: Math.min(i, 8) * 0.03, ease: EASE }} />
            <Item asChild size="sm" className="relative rounded-none border-0 px-inset py-snug transition-colors active:bg-accent">
              <Link to={`/player/${r.player}`}>
                <ItemMedia><PlayerBadge idx={r.player} size="sm" /></ItemMedia>
                <ItemContent className="min-w-0 gap-hair"><ItemTitle className="max-w-full text-body font-label"><span className="truncate">{r.name}</span></ItemTitle><ItemDescription className="text-callout">{r.sole} sole{r.tied ? ` + ${r.tied} tied` : ""} of {t.n}</ItemDescription></ItemContent>
                <ItemActions className="grid justify-items-end text-right"><AnimatedNumber className="text-body font-label tabular-nums text-primary" value={r.pSole} format={pct1} /><span className="text-footnote text-muted-foreground">fair {odds(r.fairSole)}</span></ItemActions>
              </Link>
            </Item>
          </motion.li>))}
      </ul>
      {!t.rows.length && <p className="px-inset pb-snug text-callout text-muted-foreground">Not enough matches.</p>}
    </section>
  );
}
