/* eslint-disable @typescript-eslint/no-explicit-any */
import { ChipRow, FilterBar } from "@/components/app/filter-bar";
import { StatusLabel } from "@/components/app/status-label";
import { FilterButton } from "@/components/app/chip";
import { Fragment, useCallback, useMemo, useState, type MouseEvent, type ReactNode, useRef } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDownIcon, ChevronUpDownIcon } from "@heroicons/react/24/outline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatedHeight } from "./animated-height";
import { DateStripSkeleton, RowsSkeleton } from "./skeletons";
import { LIVE_TTL_MS, displayStanding, liveForFixture, lineNotIn, linePlayerTeam, lineStanding, scorecardRank, teamKey } from "@cricket/engine/live.js";
import { booksOf, groupByChip, isHeld, isLiveLine, lineKey, liveThresholdKey, nbFit, patchHotQuotes, prematchLines, propQuoteRows, quoteHistory, scoreLine, seedRow, withPropQuotes } from "@cricket/engine/hot-rows.js";
import { isDualLiveProp, partitionPropRows, propOpened, rowHeldAt, savedPropMarkets, splitPaused } from "@cricket/engine/inplay-lines.js";
import { LINE_PHASES, pickLinePhase, type LinePhase, opensInplay } from "@/lib/line-phase";
import { Tick } from "./tick";
import { bookLinesFor, bookQuotes, keepMsFor, lineScope, sameFixture, scopeTag } from "@cricket/engine/lines.js";
import { runPlan } from "@cricket/engine/plan.js";
import { STATS } from "@cricket/engine/rules.js";
import { edgeTag, expectedLabel, modelProbLabel, modelSide, nbFitTag, propSideLabel, propStatLabel, sideRate, rowStatLabel, rateText, MIN_TONE_GAMES } from "@cricket/engine/props-view.js";
import { resolvePlayerLabel } from "@cricket/engine/player-label.js";
import { fmtIndex, isMultiDay } from "@cricket/engine/util.js";
import { sameVenue } from "@cricket/engine/markets.js";
import { barState, gameOfMatch, windowRate } from "@cricket/engine/windows.js";
import { fixtureState } from "@/hooks/useEngine";
import { useLiveHot } from "@/lib/live-polling";
import { useLiveDoc } from "@/hooks/useLive";
import { useRail } from "@/hooks/useRail";
import { arrangeFixtures, homeTeam } from "@/lib/priority";
import { useFixtures } from "@/hooks/useEngine";
import { loadJson, useData } from "@/lib/data";
import { EmptyState } from "./empty-state";
import { EMPTY_PHASE } from "./home-phase-bar";
import { anyAge, byShard, hotDay, hotDayCells, hotDayLabels, hotLines, hotOrder, matchChipId, norm, otherHotCount, pool, prioritizeHotGroups } from "@/lib/hot-lines";
import { lineHomePhase, type HomePhase } from "@/lib/home-phase";
import { abbr, odds, shortVenue } from "@/lib/format";
import { useLinesLive } from "@/hooks/useLinesLive";
import { feedSpots } from "@/lib/sponsor";
import { cn } from "@/lib/utils";
import { SponsorFeed, useFeedAds } from "@/components/app/sponsor-banner";
import { Button } from "@/components/ui/button";
import { BookBadge } from "./book-badge";
import { BookTable, SubLines, type SubLine } from "./book-table";
import { TeamFlag } from "./badges";
import { motion, useReducedMotion } from "motion/react";
import { DateStrip } from "@/components/app/date-strip";
import { PillGroup } from "./pill-group";
import { MiniBars, MiniBarsSlot, SCAN_FIGURE_GAP, SCAN_ROW_GRID, ScanFigure } from "./mini-bars";
import { rateTone } from "@/lib/rate-tone";
import { ResultStamp, sideStamp } from "./result-stamp";
import { MatchChip } from "./fixture-card";
import { ScreenerFilters } from "./screener-filters";
import { PropStar } from "./star";
import { resolveBookPlayer } from "@/lib/book-player";
import { PlayerName } from "./player-name";
import { BatterSpot, InPlayBadge, LineMove } from "./live-spot";
import { PausedFold } from "./paused-fold";
import { PlayerAvatar } from "./portrait";
import { DEFAULTS, activeFilters, clearFilter, enoughHistory, narrow, options, order, parseScreener, screenerParams, type Screener } from "@/lib/screener";
import { T_ENTER } from "@/lib/motion";
import { useKept } from "@/lib/use-kept";

const MAX_ROWS = 30;
type Win = "season" | "h2h" | "ven" | "l5" | "l10";
const WINS: [Win, string][] = [["season", String(new Date().getFullYear())], ["h2h", "H2H"], ["ven", "Venue"], ["l5", "L5"], ["l10", "L10"]];
const WIN_LABEL = Object.fromEntries(WINS) as Record<Win, string>;
const SHARDS_AT_ONCE = 8; // after the first file, player files fetched at a time: several at once (they are latency-bound)
const FRESH_SCORED = 12; // with the published history: lines it has no record of that are still scored on the page (the soonest to start)
const PUBLISH_MS = 300; // rows already scored are shown at most this often while the rest are still coming

/** One book's own line and over price for the row's player and stat (`bookQuotes`); `best` marks the friendliest one when 2+ books quote. */
type Quote = { source: string; name: string; line: number; over: number | null; under: number | null; best: boolean; live?: boolean; opened?: number; underAt?: { line: number; price: number }; underOnly?: boolean; moved?: { from: number; to: number; at: string; n: number } };
interface Row { subLines?: SubLine[]; gender: number | null; comp: string; day: number; idx: number; pid: string; inn: number; name: string; bookName: string; settled?: number | null; stored?: number | null; voided?: boolean; team: string; opp: string; stat: string; line: number; fmt: string; match: string; start: string; over: number; under: number; quotes: Quote[]; prior: number | null; l5: any; l10: any; season: any; h2h: any; ven: any; venue: string; edge: number | null; side?: "over" | "under"; last: { v: number | null; s: string }[]; max: number; expected?: number; model_prob?: number }
type HistorySeed = { v: number; build: string; generated_at_utc: string; rows: Record<string, any> };

/**
 * The bookmaker player lines of one day (`day`: 0 today, 1 tomorrow) or, with `teams`, of one match, each scored from the player's own history by the engine: L10 hit rate, this
 * year's, vs today's opponent, and the model's edge on the better side (`modelSide`, `engine/props-view.js`): the hit rate of the window shown pulled toward the market's no-vig chance, for the over and for the under.
 * Only those lines are scored (each costs a player file), the files come several at a time, and the rows are in `data` as they finish (`scoring` says more are coming).
 */
export function useHotRows(archive?: any, teams?: [string, string], day = 0, inns: "all" | "first" | "second" = "all", phase?: HomePhase, live?: any, preferSeeds = false, fixture?: { start?: string; fmt?: string; gender?: string }) {
  const { store, rz, matchesReady, names, loadHistory } = useData();
  const qc = useQueryClient();
  const lines = useLinesLive();
  const fixtures = useFixtures(); // each match's ground, for the venue window
  const canSeed = !archive && !teams && inns === "all";
  const seed = useQuery({
    queryKey: ["hot-rows-seed"],
    enabled: canSeed,
    staleTime: 10 * 60_000,
    queryFn: async () => await loadJson("/data/hot-rows.json") as HistorySeed | null,
  });
  const doc = { data: archive ?? lines.data }; // `archive`: the book doc with an archived match added, for that match's own page
  const seedDoc = canSeed && seed.data?.v === 1 && seed.data.build === store.meta.built_at ? seed.data : null;
  const today = new Date().toDateString();
  const { start, fmt, gender } = fixture ?? {};
  const hotScope = useMemo(() => teams ? { teams, archive: !!archive, start, fmt, gender } : { day }, [archive, day, fmt, gender, start, teams]);
  const scope = JSON.stringify([today, inns, hotScope, phase]);
  const scopedLines = useMemo(() => {
    const all = doc.data?.lines || [];
    return phase ? all.filter((l: any) => lineHomePhase({ start: l.start_utc, fmt: l.fmt, match: l.match }, live) === phase) : all;
  }, [doc.data?.lines, phase, live]);
  const phaseKey = phase ? [...new Set(scopedLines.map((l: any) => `${l.match}|${l.start_utc}|${l.fmt}`))].sort().join(";") : "";
  const scopeKey = ["hot-props", scope] as const;
  // books generation only — live_sig must not rebuild history; quotes/live rows are patched after (see merge below).
  // Do not put fixtures.isLoading in the key: flipping true→false used to open a new cache entry and flash HomePropsSkeleton on remount.
  const key = [...scopeKey, doc.data?.generated_at_utc, archive ? doc.data?.lines?.length : null, canSeed ? seed.data?.generated_at_utc : null, phaseKey, preferSeeds];
  // a match nobody priced before the start loads its (empty) archive too: its in-play lines are in that doc and are shown all the same
  const liveLines = useMemo(() => hotLines(scopedLines.filter(isLiveLine), hotScope, Date.now()), [hotScope, scopedLines]);
  const liveKey = useMemo(() => liveThresholdKey(liveLines), [liveLines]);
  const rows = useQuery({
    queryKey: key,
    placeholderData: (previous, query) => query?.queryKey[1] === scope ? previous : undefined,
    enabled: !!doc.data && !fixtures.isLoading && (canSeed ? seed.isFetched : matchesReady !== false),
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async (): Promise<Row[]> => {
      const now = Date.now();
      // an archived match is read whatever its age: only that match's lines, none of the day filters
      const todays = { lines: hotLines(prematchLines(scopedLines), hotScope, now) };
      // one row per player, stat and match: a series has several matches between the same sides, each priced on its own. A live line is a row of its own beside the pre-match one: that stays (it is the bet we settle) and the live line is added once it is passed
      const isLive = (l: any) => !!l.books?.some((x: any) => x.live);
      const keys = new Map<string, any>();
      for (const l of todays.lines) keys.set(`${l.pid}|${l.stat}|${l.fmt}|${matchChipId(l.match, l.start_utc, l.fmt)}|${lineScope(l)}|${isLive(l) ? "live" : ""}`, l); // a Test's first-innings line is a row of its own beside the match line; two stamps of one limited-overs fixture share a row
      const year = String(new Date().getFullYear());
      const out: Row[] = [];
      const score = async (l: any) => {
        const idx = store.P.id.indexOf(l.pid);
        const inn = lineScope(l);
        const chip = matchChipId(l.match, l.start_utc, l.fmt);
        const b = bookLinesFor({ lines: todays.lines.filter((x: any) => matchChipId(x.match, x.start_utc, x.fmt) === chip && isLive(x) === isLive(l)) }, l.pid, l.stat, l.fmt, now, anyAge(hotScope) ? Infinity : keepMsFor(l.fmt), inn);
        if (idx < 0 || !b) return;
        const main = b.main, over = Math.max(...main.books.map((x: any) => x.over || 0)), under = Math.max(...main.books.map((x: any) => x.under || 0));
        const r: any = await runPlan(store, rz, { kind: "player_prop", stat: l.stat, line: main.line, side: "over", filters: { format: l.fmt, team_innings: inn || null, innings: inns === "all" ? null : inns }, split_by: [] }, { playerIdx: idx });
        const entries: any[] = r?.ok ? r.chart?.entries || [] : [];
        if (!entries.length) return;
        const [a, c] = String(b.match).split(/\s+vs\s+/i);
        const opp = norm(l.team) === norm(a) ? c : a;
        const l5 = windowRate(entries, 5, main.line), l10 = windowRate(entries, 10, main.line);
        const season = windowRate(entries.filter((e) => String(e.date).startsWith(year)), 0, main.line);
        const h2h = windowRate(entries.filter((e) => norm(e.opp) === norm(opp)), 0, main.line);
        const fixture = (fixtures.data || []).find((f: any) => sameFixture({ match: b.match, start_utc: b.start_utc, fmt: l.fmt }, f));
        const venue = String(fixture?.venue || "");
        const gender = fixture?.gender === "female" ? 1 : fixture?.gender === "male" ? 0 : null;
        const ven = windowRate(venue ? entries.filter((e) => sameVenue(e.venueName, venue)) : [], 0, main.line); // his games at the match's ground (the data spells a ground several ways)
        const last = entries.slice(-10).map((e) => ({ v: e.value as number | null, s: barState(e, main.line) as string }));
        // once the match itself is in the data, its result is his game of that day against this side
        const settled: number | null | undefined = gameOfMatch(entries.filter((e) => norm(e.opp) === norm(opp)), b.start_utc)?.value;
        out.push({ gender, comp: String(b.competition || l.competition || ""), day: hotDay(b.start_utc, l.fmt, now), idx, pid: l.pid, inn, name: resolvePlayerLabel(store.playerName(idx), { bookName: l.book_name, catalogName: names?.[l.pid] }), bookName: l.book_name || "", team: l.team, opp, stat: l.stat, line: main.line, fmt: l.fmt, match: b.match, start: b.start_utc, over, under, quotes: bookQuotes(b.lines), l5, l10, season, h2h, ven, venue,
          prior: main.prob ?? null, edge: null, last, settled, stored: l.result ?? null, max: Math.max(main.line * 1.5, ...last.map((x) => x.v ?? 0), 1), ...nbFit(main.expected != null || main.model_prob != null ? main : l) }); // `result`: the archive file's stored result for this player and stat
      };
      // Started matches' files go first, and that first file is fetched alone so its rows can show before the rest of the day's files.
      // Later files come several at a time. A few plans run at once, giving the main thread back in between. Rows are published as they land.
      const yieldToMain = () => new Promise<void>((r) => { const s = (globalThis as any).scheduler; if (s?.yield) s.yield().then(r); else setTimeout(r, 0); });
      // Keep a complete snapshot visible while its replacement is scored. Only the
      // first load of a scope streams partial rows as player files arrive.
      const refreshing = qc.getQueriesData<Row[]>({ queryKey: scopeKey }).some(([, data]) => data !== undefined);
      let published = 0;
      const publish = () => {
        if (refreshing || !out.length || (published && Date.now() - published < PUBLISH_MS)) return;
        published = Date.now();
        qc.setQueryData(key, [...out]);
      };
      const history = seedDoc?.rows;
      const byChip = history ? groupByChip(todays.lines) : null;
      const todo = [];
      for (const l of keys.values()) {
        const r = byChip && history && seedRow({ store, l, b: booksOf(l, byChip, now), rec: history[lineKey(l)], names });
        if (!r) { todo.push(l); continue; }
        const fixture = (fixtures.data || []).find((f: any) => sameFixture({ match: r.match, start_utc: r.start, fmt: l.fmt }, f));
        out.push({ ...r, day: hotDay(r.start, l.fmt, now), gender: fixture?.gender === "female" ? 1 : fixture?.gender === "male" ? 0 : null } as Row);
      }
      // With the published history the lines it skipped (no scorable history when it was built: new players, thin samples) are not scored again here: that would load most player files (several MB) to find nothing. Only a line it knows whose main line has moved, and the few soonest lines it has never seen (priced since the build), are scored on the page.
      if (history) {
        const known = todo.filter((l) => history[lineKey(l)]);
        const fresh = todo.filter((l) => !history[lineKey(l)]).sort((x, y) => String(x.start_utc).localeCompare(String(y.start_utc))).slice(0, FRESH_SCORED);
        todo.length = 0;
        todo.push(...known, ...fresh);
      }
      if (!todo.length || (preferSeeds && seedDoc)) return out;
      publish();
      await (loadHistory?.() ?? store.ready);
      const groups = prioritizeHotGroups(byShard(todo, (pid) => store.P.id.indexOf(pid), (i) => store.shardOf(i)), now);
      const scoreGroup = async (g: { shard: number; lines: any[] }) => {
        await store.shard(g.shard).catch(() => {}); // a file that does not load costs its own rows (the plan answers "not ok" for them), not the page
        for (let i = 0; i < g.lines.length; i += 4) { await Promise.all(g.lines.slice(i, i + 4).map(score)); publish(); await yieldToMain(); }
      };
      if (groups[0]) await scoreGroup(groups[0]);
      await pool(groups.slice(1), SHARDS_AT_ONCE, scoreGroup);
      return out;
    },
  });
  const liveExtra = useQuery({
    queryKey: ["hot-props-live", scope, doc.data?.generated_at_utc, liveKey],
    enabled: liveLines.length > 0 && !fixtures.isLoading && (!preferSeeds || !seedDoc) && (matchesReady !== false || !!phase),
    staleTime: LIVE_TTL_MS,
    gcTime: 5 * 60_000,
    queryFn: async (): Promise<Row[]> => {

      const now = Date.now(), year = String(new Date().getFullYear());
      await (loadHistory?.() ?? store.ready);
      const byChip = groupByChip(liveLines);
      const out: Row[] = [];
      for (const [, l] of new Map(liveLines.map((l: any) => [lineKey(l), l]))) {
        const idx = store.P.id.indexOf(l.pid);
        if (idx < 0) continue;
        await store.shard(store.shardOf(idx)).catch(() => {});
        const r = await scoreLine({ store, rz, l, byChip, fixtures: fixtures.data || [], now, year, innings: inns === "all" ? null : inns });
        if (!r) continue;
        const fixture = (fixtures.data || []).find((f: any) => sameFixture({ match: r.match, start_utc: r.start, fmt: l.fmt }, f));
        out.push({ ...r, day: hotDay(r.start, l.fmt, now), gender: fixture?.gender === "female" ? 1 : fixture?.gender === "male" ? 0 : null } as Row);
      }
      return out;
    },
  });
  const data = useMemo((): Row[] => {
    return patchHotQuotes([...(rows.data || []), ...(liveExtra.data || [])], doc.data?.lines || []) as Row[];
  }, [rows.data, liveExtra.data, doc.data?.lines]);
  const otherDay = useMemo(() => (teams ? 0 : otherHotCount(doc.data?.lines || [], day)), [doc.data, teams, day]); // other days' lines, only counted: the day switch stays when this day has none
  // while the bookmaker file is still loading the query is idle (not "loading"): treat that as loading too, so the empty message never flashes
  const scoring = (rows.isFetching && !rows.isPlaceholderData) || (liveExtra.isFetching && !liveExtra.isPlaceholderData);
  return { ...rows, data, isLoading: !data.length && (rows.isLoading || (canSeed && seed.isPending) || (!rows.isError && !doc.data)), scoring, otherDay, doc: doc.data };
}

const Spark = ({ r }: { r: Row }) => <MiniBars last={r.last} line={r.line} max={r.max} />;

/** List card: face + name, hero OVER line (condensed), book price, model edge. */
type SoFar = { v: number; state: "live" | "out" | "final" | "void"; verdict: "cleared" | "missed" | "push" | null };

/**
 * Face Over and Under prices under a props row. Extras sit behind `BookTable` (+N books).
 * `marks={false}`: prices only — no bookmaker logos.
 * `detailOnly`: skip when the dense Over/Under column already covers the same single-line odds
 * (only render for split O/U lines or +N other books).
 */
export function BookQuotes({ quotes, className, rowLine, marks = true, detailOnly = false }: { quotes: Quote[]; className?: string; rowLine?: number; marks?: boolean; detailOnly?: boolean }) {
  if (!quotes.length) return null;
  const overQ = quotes.reduce<Quote | null>((best, q) => {
    if (q.over == null) return best;
    if (!best || (q.over > (best.over ?? 0)) || (q.over === best.over && q.line < best.line)) return q;
    return best;
  }, null);
  const underQ = quotes.reduce<Quote | null>((best, q) => {
    const price = q.underAt?.price ?? q.under;
    const line = q.underAt?.line ?? q.line;
    if (price == null) return best;
    const bestPrice = best ? (best.underAt?.price ?? best.under) : null;
    const bestLine = best ? (best.underAt?.line ?? best.line) : Infinity;
    if (bestPrice == null || price > bestPrice || (price === bestPrice && line > bestLine)) return q;
    return best;
  }, null);
  const overLine = overQ?.line;
  const underLine = underQ ? (underQ.underAt?.line ?? underQ.line) : undefined;
  const underPrice = underQ ? (underQ.underAt?.price ?? underQ.under) : null;
  const shown = [overQ?.source, underQ?.source];
  const books = quotes.map((q) => ({ source: q.source, over: q.over, under: q.underAt?.price ?? q.under }));
  const splitLine = overLine != null && underLine != null && overLine !== underLine;
  const lineOff = rowLine != null && ((overLine != null && overLine !== rowLine) || (underLine != null && underLine !== rowLine));
  const extra = books.filter((b) => !shown.includes(b.source)).length > 0;
  if (detailOnly && !splitLine && !lineOff && !extra) return null;
  return (
    <div className={cn("flex flex-col gap-hair text-callout tabular-nums text-muted-foreground", className)} onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-x-tight gap-y-hair">
        {overQ?.over != null && (
          <span className="inline-flex min-w-0 items-center gap-hair whitespace-nowrap font-condensed">
            <span className="text-muted-foreground">O{splitLine || (rowLine != null && overLine !== rowLine) ? ` ${overLine}` : ""}</span>
            <Tick quiet arrow={marks} value={overQ.over} className={cn("text-body font-emphasis text-foreground", !marks && "px-0")}>{odds(overQ.over)}</Tick>
            {marks ? <BookBadge source={overQ.source} className="min-w-0 truncate" /> : null}
          </span>
        )}
        {underPrice != null && (
          <span className="inline-flex min-w-0 items-center gap-hair whitespace-nowrap font-condensed">
            <span className="text-muted-foreground">U{splitLine || (rowLine != null && underLine !== rowLine) ? ` ${underLine}` : ""}</span>
            <Tick quiet arrow={marks} value={underPrice} className={cn("text-body font-emphasis text-foreground", !marks && "px-0")}>{odds(underPrice)}</Tick>
            {marks ? <BookBadge source={underQ!.source} className="min-w-0 truncate" /> : null}
          </span>
        )}
      </div>
      <BookTable books={books} shown={shown} />
    </div>
  );
}

export function PropProgress({ r, soFar, out }: { r: Row; soFar: SoFar | null; out: boolean }) {
  if (out) return null;
  const quote = r.quotes.find((q) => q.live);
  // Score unavailable / so-far sit on identity — only same-spot history under the line.
  return quote && (!soFar || soFar.state === "live") ? <BatterSpot r={r} /> : null;
}

const propHref = (r: Row) => r.stat === "caught" ? "/player/" + r.idx : propLineHref(r);

const rowKey = (r: Row) => [r.pid || r.name, r.line, r.stat, r.fmt, r.start, r.inn, Number(r.quotes.some((q) => q.live))].join("|");

/** Shared: avatar · name · flag · In play / Suspended. On the In-play phase tab, only Suspended (the tab covers “in play”). */
export function PropLineIdentity({ r, out, linkClass, onNameClick, linePhase }: { r: Row; out: boolean; linkClass?: string; onNameClick?: (e: MouseEvent) => void; linePhase?: LinePhase }) {
  const inPlay = !out && r.quotes.some((q: Quote) => q.live);
  const heldAt = rowHeldAt(r);
  const moved = out ? undefined : r.quotes.find((q: Quote) => q.moved && q.line === r.line)?.moved;
  const badge = inPlay && (linePhase === "inplay" ? heldAt != null : true) ? <InPlayBadge held={heldAt != null} heldAt={heldAt} /> : null;
  return (
    <span className="flex min-w-0 items-center gap-tight text-body font-emphasis leading-snug">
      {r.idx >= 0 ? <Link to={propHref(r)} className={cn("truncate", linkClass)} onClick={onNameClick}><PlayerName idx={r.idx} fallback={r.name} /></Link> : <span className="truncate">{r.name}</span>}
      {r.team && <TeamFlag name={r.team} />}
      {badge}
      {!inPlay && moved ? <LineMove from={moved.from} line={r.line} /> : null}
    </span>
  );
}

/** Graph slot: MiniBars, or Not in XI / Score unavailable in its place. */
export function PropBarsSlot({ r, soFar, out }: { r: Row; soFar: SoFar | null; out: boolean }) {
  if (out) {
    return <MiniBarsSlot><StatusLabel tone="muted" surface="outline">Not in XI</StatusLabel></MiniBarsSlot>;
  }
  if (soFar?.state === "void") return <MiniBarsSlot><StatusLabel tone="muted" surface="outline">Void</StatusLabel></MiniBarsSlot>;
  const inPlay = r.quotes.some((q: Quote) => q.live);
  if (inPlay && !r.last.length && !soFar) {
    return <MiniBarsSlot className="text-caption text-muted-foreground">History unavailable</MiniBarsSlot>;
  }
  if (inPlay && (soFar == null || soFar.v == null)) {
    return <MiniBarsSlot className="label-cap text-caption font-label text-muted-foreground">Score unavailable</MiniBarsSlot>;
  }
  return r.last.length ? <Spark r={r} /> : <MiniBarsSlot />; // a saved quote with no history: no empty axis
}

/** Shared line copy — one line, market title truncates (O/U · line · label · lean price). Hit/Miss from soFar (already displayStanding'd). */
export function PropLineMeta({ r, soFar, out, density }: { r: Row; soFar: SoFar | null; out: boolean; density?: "compact" | "dense" }) {
  const label = rowStatLabel(r.stat);
  const binary = r.stat === "caught";
  const scope = scopeTag(r.fmt, r.inn);
  const under = r.side === "under";
  const stamp = !out ? sideStamp(r.side, soFar?.verdict ?? null) : null;
  if (out) {
    return (
      <span className="flex min-w-0 items-baseline gap-tight font-condensed text-callout tabular-nums text-muted-foreground">
        <span className="shrink-0">{r.line}</span>
        <span className="label-cap min-w-0 truncate text-footnote">{label}</span>
      </span>
    );
  }
  const price = under ? r.under : r.over;
  return (
    <>
      <span className={cn("flex min-w-0 items-center gap-x-tight text-callout font-sans font-label leading-snug text-foreground", rowHeldAt(r) != null && !stamp && "opacity-60")}>
        {!binary && <span className={cn("shrink-0", under ? "text-miss" : "text-primary")}>{propSideLabel(r.stat, under)}</span>}
        {!binary && <span className="shrink-0 tabular-nums">{r.line}</span>}
        <span className="min-w-0 truncate">{label}{scope ? ` · ${scope}` : ""}</span>
        {binary ? (density !== "dense" && <span className="shrink-0 font-condensed tabular-nums text-muted-foreground">{[r.over > 1 && "Yes " + odds(r.over), r.under > 1 && "No " + odds(r.under)].filter(Boolean).join(" · ")}</span>)
          : price > 1 ? <span className="shrink-0 font-condensed tabular-nums text-muted-foreground">{odds(price)}</span> : null}
        {stamp ? <ResultStamp kind={stamp} /> : null}
      </span>
      {density !== "dense" && !out ? <NbFitMark expected={r.expected} modelProb={r.model_prob} /> : null}
    </>
  );
}

/** Pipeline NB mean + P(over). Distinct from the hit-rate "Model edge". Hidden when the line has no fit. */
export function NbFitMark({ expected, modelProb, className }: { expected?: number | null; modelProb?: number | null; className?: string }) {
  const tag = nbFitTag(expected, modelProb);
  if (!tag) return null;
  return <span className={cn("label-cap min-w-0 truncate text-caption text-muted-foreground", className)} title="Negative-binomial expected and P(over); not the hit-rate Model edge">{tag}</span>;
}

export function RateCell({ p, n }: { p: number | null; n?: number }) {
  return <span className={cn("whitespace-nowrap font-condensed text-body font-label tabular-nums", rateTone(p, n))}>{rateText(p, n)}{n != null && n >= MIN_TONE_GAMES && n < 10 ? <span className="font-copy text-muted-foreground"> · {n}</span> : null}</span>;
}

/** Player deep-link used by PropLines dense + Home dense mix. */
export function propLineHref(r: Row) {
  return `/player/${r.idx}?stat=${r.stat}&line=${r.line}&fmt=${fmtIndex(r.fmt)}${r.start ? `&start=${encodeURIComponent(r.start)}` : ""}${r.inn ? `&scope=${r.inn}` : ""}`;
}

/** Header without horizontal pad — callers set pl/pr so edges are not double-padded with cell px. */
const TH_BASE = "h-auto py-tight text-left label-cap text-footnote font-label whitespace-nowrap";

function ColHead({ id, label, win, onWin, align, className }: { id?: Win; label: string; win: Win; onWin: (w: Win) => void; align?: "right"; className?: string }) {
  const active = !!id && win === id;
  const cls = cn(TH_BASE, align === "right" && "text-right", active ? "text-foreground" : "text-muted-foreground", className ?? "px-snug");
  if (!id) return <th className={cls}>{label}</th>;
  return (
    <th className={cls}>
      <button type="button" className="inline-flex items-center gap-hair rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onWin(id)}>
        {label}{active ? <ChevronDownIcon className="size-3" aria-hidden /> : <ChevronUpDownIcon className="size-3 opacity-40" aria-hidden />}
      </button>
    </th>
  );
}

/** Dense table edge pads — gutter once on first/last col (no double px-snug on the page edge). */
const TD_START = "py-snug pl-gutter pr-snug";
const TD_MID = "px-snug py-snug";
const TD_END = "py-snug pl-snug pr-gutter";
const TH_LINES = "pl-[calc(var(--gutter)+var(--control)+var(--spacing-snug))] pr-snug";

function CompactPropItem({ r, win, soFar, out, linePhase }: { r: Row; win: Win; soFar: SoFar | null; out: boolean; linePhase?: LinePhase }) {
  const rate = r[win]; // counted for the over; `sideRate` turns it to the side the row shows
  return (
    <li className="relative before:absolute before:top-0 before:right-0 before:left-[calc(var(--gutter)+var(--control)+var(--spacing-snug))] before:h-px before:bg-hairline first:before:hidden">
      <div className={cn(SCAN_ROW_GRID, "text-left")}>
        <PlayerAvatar idx={r.idx} team={r.team} test={isMultiDay(r.fmt)} className="size-control" />
        <span className="grid min-w-0 gap-hair">
          <PropLineIdentity r={r} out={out} linePhase={linePhase} linkClass="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring" />
          <PropLineMeta r={r} soFar={soFar} out={out} />
        </span>
        {out || !(r.last.length || rate?.played) ? <span className={SCAN_FIGURE_GAP} aria-hidden /> : <ScanFigure label={WIN_LABEL[win]} p={sideRate(rate?.p ?? null, r.side)} n={rate?.played ?? 0} edge={r.edge} />}
        <PropBarsSlot r={r} soFar={soFar} out={out} />
      </div>
      <SubLines lines={r.subLines} className="relative z-10 px-gutter pb-snug" />
    </li>
  );
}

function CompactPropList({ rows, win, soFarOf, outOf, linePhase, ads = [] }: { rows: Row[]; win: Win; ads?: number[]; soFarOf: (r: Row) => SoFar | null; outOf: (r: Row) => boolean; linePhase?: LinePhase }) {
  return (
    <ul className="-mx-gutter">
      {rows.map((r, i) => (
        <Fragment key={rowKey(r)}>
          <CompactPropItem r={r} win={win} soFar={soFarOf(r)} out={outOf(r)} linePhase={linePhase} />
          {ads.includes(i) ? <li className="px-gutter py-snug"><SponsorFeed slot={`props_feed_${ads.indexOf(i) + 1}`} /></li> : null}
        </Fragment>
      ))}
    </ul>
  );
}

function DensePropTable({ rows, win, onWin, bars, soFarOf, outOf, linePhase }: { rows: Row[]; win: Win; onWin: (w: Win) => void; bars: boolean; soFarOf: (r: Row) => SoFar | null; outOf: (r: Row) => boolean; linePhase?: LinePhase }) {
  const nav = useNavigate();
  const year = WINS[0][1];
  return (
    <div className="-mx-gutter overflow-x-auto">
      <table className="w-full min-w-[44rem] border-collapse text-callout">
        <thead>
          <tr className="border-b border-hairline">
            <ColHead label="Lines" win={win} onWin={onWin} className={TH_LINES} />
            {bars ? <ColHead id="l10" label="L10 chart" win={win} onWin={onWin} className="px-snug" /> : null}
            <ColHead label="Over / under" win={win} onWin={onWin} className="px-snug" />
            <ColHead id="season" label={year} win={win} onWin={onWin} className="px-snug" />
            <ColHead id="h2h" label="H2H" win={win} onWin={onWin} className="px-snug" />
            <ColHead id="ven" label="Ground" win={win} onWin={onWin} className="px-snug" />
            <ColHead label="Expected" win={win} onWin={onWin} align="right" className="pl-snug pr-snug" />
            <ColHead label="Model edge" win={win} onWin={onWin} align="right" className="pl-snug pr-snug" />
            <th className={cn(TH_BASE, "w-10 pr-gutter text-muted-foreground")}><span className="sr-only">Watchlist</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const soFar = soFarOf(r), out = outOf(r);
            const to = propHref(r);
            const ground = shortVenue(r.venue);
            const edgeTone = out || r.edge == null ? "text-muted-foreground" : r.edge > 0 ? "text-primary" : "text-miss";
            return (
              <tr key={rowKey(r)} className={cn("border-b border-hairline last:border-b-0", r.idx >= 0 && "cursor-pointer hover:bg-surface-hover")} onClick={r.idx >= 0 ? () => nav(to) : undefined}>
                <td className={TD_START}>
                  <span className="flex min-w-0 items-start gap-snug">
                    <PlayerAvatar idx={r.idx} team={r.team} test={isMultiDay(r.fmt)} className="size-control shrink-0" />
                    <span className="grid min-w-0 flex-1 gap-hair">
                      <PropLineIdentity r={r} out={out} linePhase={linePhase} linkClass="hover:underline focus-visible:underline" onNameClick={(e) => e.stopPropagation()} />
                      <PropLineMeta r={r} soFar={soFar} out={out} density="dense" />
                      <PropProgress r={r} soFar={soFar} out={out} />
                      <SubLines lines={r.subLines} />
                    </span>
                  </span>
                </td>
                {bars ? <td className={TD_MID}><PropBarsSlot r={r} soFar={soFar} out={out} /></td> : null}
                <td className={cn(TD_MID, "whitespace-nowrap font-condensed text-title font-label tabular-nums", rowHeldAt(r) != null && "opacity-60")}>{out ? "–" : <>{r.over > 1 && <Tick quiet value={r.over}>{r.stat === "caught" ? "Yes " : ""}{odds(r.over)}</Tick>}{r.under > 1 && <span className={cn("text-callout font-label text-muted-foreground", r.over > 1 && "ml-snug")}>{propSideLabel(r.stat, true)} {odds(r.under)}</span>}</>}</td>
                <td className={TD_MID}><RateCell p={r.season.p} n={r.season.played} /></td>
                <td className={TD_MID}><RateCell p={r.h2h.p} n={r.h2h.played} /></td>
                <td className={TD_MID} title={r.venue}><span className="grid min-w-0 gap-hair"><RateCell p={r.ven.p} n={r.ven.played} />{ground ? <span className="truncate text-caption text-muted-foreground">{ground}</span> : null}</span></td>
                <td className={cn(TD_MID, "text-right font-condensed text-title font-label tabular-nums", out || r.expected == null ? "text-muted-foreground" : "text-foreground")}>{out || r.expected == null ? "–" : <><span>{expectedLabel(r.expected)}</span>{r.model_prob != null ? <span className="block label-cap text-caption font-label text-muted-foreground">NB p {modelProbLabel(r.model_prob)}</span> : null}</>}</td>
                <td className={cn(TD_MID, "text-right font-condensed text-title font-label tabular-nums", edgeTone)}>{out || r.edge == null ? "–" : <><span>{`${r.edge > 0 ? "+" : ""}${(r.edge * 100).toFixed(1)}`}</span><span className="block label-cap text-caption font-label text-muted-foreground">{edgeTag(r.edge, r.side)}</span></>}</td>
                <td className={cn(TD_END, "w-10 pl-tight")}>{r.idx >= 0 && r.stat !== "caught" ? <PropStar idx={r.idx} stat={r.stat} line={r.line} fmt={fmtIndex(r.fmt)} /> : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export type PropLinesDensity = "auto" | "compact" | "dense";

/**
 * One priced-line surface: compact scan in a narrow column, dense research table from 54rem.
 * Density (`auto`) follows the width the rows have, not the screen's: with the sidebar or a side column the nine columns do not fit a 1024px window. Pages must not hardcode compact/dense by route.
 */
export function PropLines({
  rows, win = "l10", onWin, bars = true, soFarOf, outOf, density = "auto", linePhase,
  ads,
}: {
  rows: Row[];
  win?: Win;
  onWin?: (w: Win) => void;
  bars?: boolean;
  soFarOf: (r: Row) => SoFar | null;
  outOf: (r: Row) => boolean;
  density?: PropLinesDensity;
  linePhase?: LinePhase;
  /** Rows of the compact list with an ad after them (`feedSpots`). */
  ads?: number[];
}) {
  const showCompact = density === "auto" || density === "compact";
  const showDense = density === "auto" || density === "dense";
  const winChange = onWin || (() => {});
  return (
    <div className={density === "auto" ? "@container" : undefined}>
      {showCompact ? (
        <div className={density === "auto" ? "@min-[54rem]:hidden" : undefined}>
          <CompactPropList rows={rows} win={win} soFarOf={soFarOf} outOf={outOf} linePhase={linePhase} ads={ads} />
        </div>
      ) : null}
      {showDense ? (
        <div className={density === "auto" ? "hidden @min-[54rem]:block" : undefined}>
          <DensePropTable rows={rows} win={win} onWin={winChange} bars={bars} soFarOf={soFarOf} outOf={outOf} linePhase={linePhase} />
        </div>
      ) : null}
    </div>
  );
}

/** @deprecated Prefer `PropLines` with `density="compact"`. Single `<li>` for mixed lists (Home). */
export function PropRow({ r, win = "l10", wl: _wl, soFar, out, hideMatch: _hideMatch, linePhase }: { r: Row; win?: Win; wl?: string; soFar: SoFar | null; out: boolean; hideMatch?: boolean; linePhase?: LinePhase }) {
  return <CompactPropItem r={r} win={win} soFar={soFar} out={out} linePhase={linePhase} />;
}

/** @deprecated Prefer `PropLines` with `density="dense"` or `auto`. */
export function PropTable(props: { rows: Row[]; win: Win; onWin: (w: Win) => void; bars: boolean; soFarOf: (r: Row) => SoFar | null; outOf: (r: Row) => boolean }) {
  return <PropLines {...props} density="dense" />;
}

/** "Hot player props" for the selected day's matches (today by default, any of the next 10 days from Filters), in the props.cash lines-table style: stat tabs, then one ranked row per bookmaker line. */
export function HotProps({ teams, start, fmt, gender, archive, saved, archivedScore, phase, syncUrl }: { teams?: [string, string]; start?: string; fmt?: string; gender?: string; archive?: any; saved?: any; archivedScore?: any; phase?: HomePhase; syncUrl?: boolean } = {}) {
  // The screener's filters: in the URL on the Props page (a link or a refresh restores the view, and going to a player and back keeps it), plain state elsewhere (home, a fixture's own page).
  const [params, setParams] = useSearchParams();
  const [local, setLocal] = useKept<Screener>(`screener:${teams?.join() ?? ""}`, DEFAULTS);
  const urlState = !!syncUrl && !teams;
  const paramText = params.toString();
  const sc = useMemo(() => (urlState ? parseScreener(new URLSearchParams(paramText)) : local), [urlState, paramText, local]);
  const update = useCallback((patch: Partial<Screener>) => {
    const next = { ...sc, ...patch };
    if (urlState) {
      const sp = screenerParams(next);
      const phase = params.get("phase");
      if (phase) sp.set("phase", phase);
      setParams(sp, { replace: true });
    } else setLocal(next);
  }, [sc, urlState, setParams, params]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const feedAds = useFeedAds();
  const { day, stat, win, bars, team } = sc;
  const { data: all, isLoading, scoring, otherDay, doc: bookDoc } = useHotRows(archive, teams, Number(day), sc.inns, undefined, undefined, false, { start, fmt, gender });
  const onThis = (r: Row) => sameFixture({ match: r.match, start_utc: r.start, fmt: r.fmt }, { a: teams![0], b: teams![1], start, fmt }); // this match: the same two sides, a Test on any of its days, not the series' next game
  const live = useLiveDoc();
  const hot = teams && start && fmt ? liveForFixture(live.data, { a: teams[0], b: teams[1], start, fmt })?.status === "live" : (live.data?.matches || []).some((m: any) => m.status === "live");
  useLiveHot(hot);
  const { rail } = useRail();
  // a match stays 24 hours after the start (6 days for a Test), and while the live feed still lists it as being played
  const onFixture = !!teams;
  const data = useMemo(() => (all || []).filter((r) => {
    if (onFixture) return true; // a fixture's own page shows every line it has, whatever the match's age: props are never taken away
    if (phase && lineHomePhase(r, live.data) !== phase) return false;
    if (Date.parse(r.start) > Date.now() - keepMsFor(r.fmt)) return true;
    const [a, b] = String(r.match).split(/\s+vs\s+/i);
    return liveForFixture(live.data, { a, b, start: r.start, fmt: r.fmt })?.status === "live";
  }), [all, live.data, onFixture, phase]);
  const { identity, store, rz, loadHistory } = useData();
  const schedule = useFixtures();
  const quoted: Row[] = useMemo(() => {
    if (!teams) return [];
    const f = { a: teams[0], b: teams[1], start, fmt };
    const resolve = (name: string, sides: string[]) => resolveBookPlayer(name, sides, rz, store, (side) => store.teams.findIndex((t: any) => teamKey(t.n) === teamKey(side)));
    const markets = saved ? savedPropMarkets(saved, teams) : []; // a live market we hold no history for is not listed
    return propQuoteRows(markets, f, store, resolve);
  }, [bookDoc, fmt, rz, saved, start, store, teams]);
  // A saved quote carries no history of its own: each player's is loaded as it stood going into this match.
  const past = useQuery({
    queryKey: ["quote-history", start, sc.inns, schedule.data?.length || 0, quoted.map((r) => [r.idx, r.pid, r.stat, r.inn, r.line, r.opp].join("|")).join()],
    enabled: quoted.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      await (loadHistory?.() ?? store.ready);
      return quoteHistory({ store, rz, rows: quoted, fixtures: schedule.data || [], year: String(new Date().getFullYear()), innings: sc.inns === "all" ? null : sc.inns });
    },
  });
  const allRows = useMemo(() => withPropQuotes(data, quoted.map((r, i) => ({ ...r, ...past.data?.[i] }) as Row)), [data, quoted, past.data]);
  // Where a priced line stands is settled on the server (`lines` on each live match, /api/live) and an old match's results are stored in its archive file: `lineStanding`
  // shows those first and reads the card itself only as the fallback.
  const matchOf = (r: Row) => { const [a, b] = String(r.match).split(/\s+vs\s+/i); return liveForFixture(live.data, { a, b, start: r.start, fmt: r.fmt }); };
  const asLine = (r: Row, line = r.line) => ({ pid: r.pid, player: r.name, book_name: r.bookName, team: r.team, stat: r.stat, line, inn: r.inn });
  const soFarOf = (r: Row): SoFar | null => {
    if (r.voided) return { v: 0, state: "void", verdict: null };
    const live = r.quotes.some((q) => q.live);
    const [a, b] = String(r.match).split(/\s+vs\s+/i);
    const dual = live && (r.quotes.some((q) => !q.live) || isDualLiveProp(bookDoc?.lines || [], { pid: r.pid, stat: r.stat, inn: r.inn, match: r.match, home: a, away: b, start_utc: r.start }));
    const opened = propOpened({ books: r.quotes });
    const settleLine = live && !dual && opened != null ? opened : r.line;
    const st = lineStanding(matchOf(r), asLine(r, settleLine), identity, { stored: r.stored, settled: r.settled });
    return displayStanding(st, live, { dual: !!dual }) as SoFar | null;
  };

  const matchKey = sc.match;
  const matchChips = useMemo(() => {
    const m = new Map<string, { id: string; a: string; b: string; start: string; fmt?: string; series?: string }>();
    for (const r of data || []) {
      const id = matchChipId(r.match, r.start, r.fmt);
      const [a, b] = String(r.match).split(/\s+vs\s+/i);
      const prev = m.get(id);
      if (!prev || Date.parse(r.start) < Date.parse(prev.start)) m.set(id, { id, a: a || r.team, b: b || r.opp, start: r.start, fmt: r.fmt, series: r.comp });
    }
    // same order as the home rail: in play first, then the next 24 hours, then later; the viewer's own team and the bigger matches ahead within each (src/lib/priority.ts)
    const state = (f: any) => fixtureState(f, liveForFixture(live.data, f)?.status);
    return arrangeFixtures([...m.values()], state, homeTeam(), rail);
  }, [data, live.data, rail]);
  const pick = matchChips.some((c) => c.id === matchKey) ? matchKey : "all";
  const tabs = useMemo(() => {
    // the prop types with the most lines come first (runs, wickets, sixes...), ties in the order the engine lists them
    const count = new Map<string, number>();
    for (const r of allRows) count.set(r.stat, (count.get(r.stat) || 0) + 1);
    const order = [...Object.keys(STATS), "caught"];
    const have = [...count.keys()].sort((x, y) => count.get(y)! - count.get(x)! || order.indexOf(x) - order.indexOf(y));
    return [["all", "All props"], ...have.map((k) => [k, propStatLabel(k)])] as [string, string][];
  }, [allRows]);
  // the edge is worked out from the window shown, so it moves with it; rows of a match in play come first (`hotOrder`), so they follow the live feed
  const scored = useMemo(() => allRows.map((r) => {
    const match = matchOf(r);
    const line = asLine(r);
    const out = lineNotIn(match, line, identity);
    const confirmedTeam = (archivedScore && teams && onThis(r) ? linePlayerTeam(archivedScore, line, identity) : "") || linePlayerTeam(match, line, identity);
    const [a, b] = String(r.match).split(/\s+vs\s+/i);
    const opp = confirmedTeam ? (teamKey(a) === teamKey(confirmedTeam) ? b : a) : r.opp;
    return { ...r, team: confirmedTeam || r.team, opp: opp || r.opp, ...modelSide(r[win], r.prior, r.over, r.under), out, live: match?.status === "live" };
  })
    .filter((r) => (teams ? onThis(r) : r.day === Number(day) && (pick === "all" || matchChipId(r.match, r.start, r.fmt) === pick)) && (stat === "all" || r.stat === stat) && enoughHistory(r, win)),
  [allRows, stat, win, day, teams, start, fmt, live.data, identity, pick, archivedScore]); // eslint-disable-line react-hooks/exhaustive-deps
  // a match page lists its live match's players in scorecard order (crease, bowler now, batting order, bowling order)
  const ordered = useMemo(() => {
    const ranks = new Map<any, ((n: string) => number | null) | null>();
    const rank = teams ? (r: any) => { const m = matchOf(r); if (!m) return null; if (!ranks.has(m)) ranks.set(m, scorecardRank(m)); return ranks.get(m)?.(r.name) ?? null; } : null;
    const list = order(narrow(scored, sc, teams), sc, rank);
    return onFixture ? list : list.slice(0, MAX_ROWS);
  }, [scored, sc, onFixture]); // eslint-disable-line react-hooks/exhaustive-deps
  const parts = useMemo(() => partitionPropRows(ordered), [ordered]);
  const showPhase = onFixture || pick !== "all";
  const hasInplay = parts.inplay.length > 0;
  // paused lines fold under the open ones, and In-play is opened on only while a line is offered
  const inplaySplit = splitPaused(parts.inplay, (r: any) => soFarOf(r)?.state);
  const seenOpen = useRef(new Set<string>());
  const autoInplay = opensInplay(seenOpen.current, `${day}|${pick}|${start ?? ""}`, inplaySplit.open.length, parts.pre.length);
  const linePhase = pickLinePhase(hasInplay && showPhase, showPhase ? params.get("phase") : "pre", autoInplay);
  const setLinePhase = (p: LinePhase) => {
    const next = new URLSearchParams(params);
    next.set("phase", p);
    setParams(next, { replace: true });
  };
  const showInplay = showPhase ? linePhase === "inplay" : hasInplay && autoInplay;
  const rows = showInplay ? parts.inplay : parts.pre;
  const { open: openRows, paused: pausedRows } = showInplay ? inplaySplit : { open: rows, paused: [] };
  // what the filter view may offer: the values the day's rows really have
  const dayRows = useMemo(() => allRows.filter((r) => (teams ? onThis(r) : r.day === Number(day))), [allRows, teams, day, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const choices = useMemo(() => ({
    saveAndShare: urlState,
    days: teams ? [] : hotDayLabels(), matches: teams ? [] : matchChips.map((c) => ({ id: c.id, label: `${abbr(c.a)} v ${abbr(c.b)}` })),
    teams: options(dayRows as any, "team", teams), formats: teams ? [] : options(dayRows as any, "fmt"), comps: teams ? [] : options(dayRows as any, "comp"), winLabel: WIN_LABEL,
  }), [dayRows, teams, matchChips, urlState]);
  const active = activeFilters(sc, { day: (d) => hotDayLabels().find(([k]) => k === d)?.[1] ?? d, match: (id) => choices.matches.find((m) => m.id === id)?.label ?? id });
  const calm = useReducedMotion();
  const priced = useMemo(() => (data || []).filter((r) => (teams ? onThis(r) : true)), [data, teams, start]);
  if (!isLoading && !scoring && !priced.length && !otherDay && !quoted.length) return onFixture ? <EmptyState title="No player lines right now" body="No book is offering a player line for this match at the moment." /> : null;
  const waiting = !ordered.length && (isLoading || scoring); // rows are still coming in and none of those so far is in this window: not "no rows" yet
  const phaseItems = (hasInplay ? LINE_PHASES : [["pre", "Pre-match"] as [LinePhase, string]]) as [string, string][];
  const filterBtn = <FilterButton count={active.length} onClick={() => setFiltersOpen(true)} />;
  const chipsRow = (
    <FilterBar sticky={urlState} active={active.map((f) => ({ ...f, onRemove: () => update(clearFilter(sc, f.key)) }))} onClear={() => update({ ...DEFAULTS, stat: sc.stat })}>
      {showPhase ? (
        <ChipRow end={filterBtn}>
          <PillGroup segmented layoutId="hot-line-phase" label="Line phase" value={linePhase} onChange={(v) => setLinePhase(v as LinePhase)} items={phaseItems} />
        </ChipRow>
      ) : null}
      <ChipRow end={!showPhase ? filterBtn : null}>
        <PillGroup chips layoutId="hot-stat" label="Prop type" resetValue={teams ? "all" : undefined} value={stat} onChange={(v) => update({ stat: v })} items={tabs} />
      </ChipRow>
    </FilterBar>
  );
  return (
    <section aria-label="Player props" className="flex flex-col gap-snug">
      {urlState && isLoading && <DateStripSkeleton flush />}
      {urlState && !isLoading && (
        <DateStrip layoutId="hot-day" label="Day" value={day} onChange={(v) => update({ day: v, match: "all" })} cells={hotDayCells()} flush />
      )}
      {!teams && matchChips.length > 0 && (
        <PillGroup
          layoutId="hot-match"
          label="Matches"
          value={pick}
          onChange={(v) => update({ match: v })}
          className="-mx-gutter w-auto max-w-none px-gutter pt-tight"
          itemClassName="h-auto min-h-control whitespace-normal px-snug py-tight"
          items={[["all", "All"], ...matchChips.map((f) => [f.id, <MatchChip key={f.id} f={f} />] as [string, ReactNode])]}
        />
      )}
      {chipsRow}
      <ScreenerFilters open={filtersOpen} onOpenChange={setFiltersOpen} state={sc} onApply={update} choices={choices} />
      <AnimatedHeight>
        <motion.div key={`${day}-${linePhase}-${waiting ? "wait" : "rows"}`} initial={calm ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_ENTER, ease: "easeOut" }}>
        {waiting ? <RowsSkeleton /> : !rows.length ? (
          <div className="px-inset py-stack">
            <EmptyState
              title={phase ? EMPTY_PHASE[phase].title : linePhase === "inplay" ? "No in-play lines" : active.length ? "No props match these filters" : "No rows in this window"}
              body={phase ? EMPTY_PHASE[phase].body : linePhase === "inplay" ? "Live prices show here as the books list them." : active.length ? "Clear a filter to see the rest of the day's lines." : "Open Filters to widen the day, match or sample window."}
              action={active.length ? <Button variant="secondary" className="h-control rounded-full px-inset text-callout" onClick={() => update({ ...DEFAULTS, stat: sc.stat })}>Clear filters</Button>
                : linePhase === "inplay" && showPhase ? <Button variant="secondary" className="h-control rounded-full px-inset text-callout" onClick={() => setLinePhase("pre")}>See pre-match</Button> : undefined}
            />
          </div>
        ) : (
          <>
            {openRows.length ? (
              <PropLines
                rows={openRows}
                win={win}
                onWin={(w) => update({ win: w })}
                bars={bars}
                linePhase={showPhase ? linePhase : undefined}
                ads={feedAds ? feedSpots(openRows.length, 5, 12) : undefined}
                soFarOf={soFarOf}
                outOf={(r) => lineNotIn(matchOf(r), asLine(r), identity)}
              />
            ) : null}
            <PausedFold count={pausedRows.length}>
              <PropLines
                rows={pausedRows}
                win={win}
                onWin={(w) => update({ win: w })}
                bars={bars}
                linePhase={showPhase ? linePhase : undefined}
                soFarOf={soFarOf}
                outOf={(r) => lineNotIn(matchOf(r), asLine(r), identity)}
              />
            </PausedFold>
          </>
        )}
        </motion.div>
      </AnimatedHeight>
    </section>
  );
}
