import { ChipRow, FilterBar } from "@/components/app/filter-bar";
import { FilterSheet } from "@/components/app/filter-sheet";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { LineTrail } from "@/components/app/market-panel";
import { useLinesLive } from "@/hooks/useLinesLive";
import { InPlayBadge } from "@/components/app/live-spot";
import { playerLines } from "@cricket/engine/inplay-lines.js";
import { FilterButton } from "@/components/app/chip";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { playerRef } from "@cricket/engine/player-ref.js";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { InformationCircleIcon, ArrowUpOnSquareIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SCOPE_LABEL, TEST_KEEP_MS, bookFormatFor, bookLinesFor, bookScopesFor, bookStatsFor, keepMsFor, sameFixture, scopeTag, teamKey } from "@cricket/engine/lines.js";
import { BookTable } from "@/components/app/book-table";
import { LadderRow, SideBook, pricedFromBooks } from "@/components/app/line-ladder";
import { SPLITS } from "@cricket/engine/props.js";
import { STATS } from "@cricket/engine/rules.js";
import { sideEdge } from "@cricket/engine/stats.js";
import { FORMATS, fmtIndex, isMultiDay } from "@cricket/engine/util.js";
import { barState, gameOfMatch, windowRate, windowRates } from "@cricket/engine/windows.js";
import { profileParts, MIN_TONE_GAMES, rateText } from "@cricket/engine/props-view.js";
import { loadJson, useData } from "@/lib/data";
import { useIsMobile } from "@/hooks/use-mobile";
import { freshState, linesQuery, stateQuery } from "@/lib/queries";
import { abbr, fixtureStart, num, odds, pc, shortDate } from "@/lib/format";
import { setTitle } from "@/lib/title";
import { pushRecentPlayer } from "@/lib/saved";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { HeaderActions, useHeaderFlush } from "@/lib/header-slot";

const CHIP_CLEAR: Record<string, Record<string, string>> = {
  Opposition: { opp: "" }, Venue: { venue: "" }, "Venue type": { vt: "" }, Innings: { inn: "" },
  "Batting position": { pos: "" }, Dates: { since: "", until: "" }, "Last N": { last: "" },
  Competition: { comp: "" }, Level: { lvl: "" },
};
import { useFixtures, useRunPlan } from "@/hooks/useEngine";
import { useLiveDoc } from "@/hooks/useLive";
import { useLiveHot } from "@/lib/live-polling";
import { liveForFixture, lineNotIn, linePlayerTeam, lineStanding, playerFixtureAt } from "@cricket/engine/live.js";
import { opponentSquad } from "@cricket/engine/preview.js";
import { sameVenue } from "@cricket/engine/markets.js";
import { matchPhase, matchSide, pickPricedMatch, teamIndexByName } from "@cricket/engine/next-match.js";
import { bookVariant } from "@/lib/books";
import { MatchupRates, NextFilters, NextMatch, UnpricedNote } from "@/components/app/next-match";
import { Field, HOME_AWAY, NativeSelect } from "@/components/app/forms";
import { TeamBadge } from "@/components/app/badges";
import { ChartBars } from "@/components/app/chart";
import { HitRateCurve } from "@/components/app/hit-rate-curve";
import { HeroWash } from "@/components/app/hero-wash";
import { AnimatedHeight } from "@/components/app/animated-height";
import { PillGroup } from "@/components/app/pill-group";
import { PropStar, StarButton } from "@/components/app/star";
import { PlayerName, isHexPlayerId, resolvePlayerLabel } from "@/components/app/player-name";
import { PlayerPortrait } from "@/components/app/portrait";
import { sendShare, sendShareImage, sharePlayerUrl } from "@/lib/share";
import { shareText } from "@cricket/engine/share-text.js";
import { Crumbs, DataTable, DetailSplit, StickyPanel, TABLE_BLEED, TABLE_HEAD } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { SponsorFeed } from "@/components/app/sponsor-banner";
import { LadderTable, SplitTables } from "@/components/app/result";
import { PlayerSkeleton } from "@/components/app/skeletons";
import { LineStepper } from "@/components/app/line-stepper";
import { DismissalMix, OutcomeDonut } from "@/components/app/viz";
import { bowlKindProfile, howOutProfile } from "@cricket/engine/how-out.js";
import { PlayerPhaseHeat, PlayerPhaseRecord } from "@/components/app/phase-heat";
import { PlayerHeadToHead, PlayerMatchupSplits } from "@/components/app/matchup-splits";
import { Tick, TrendArrow } from "@/components/app/tick";
import { AnimatedNumber } from "@/components/app/animated-number";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EASE, T_ENTER } from "@/lib/motion";
import { useKept } from "@/lib/use-kept";

const CLEAR_HISTORY = { opp: "", venue: "", vt: "", inn: "", pos: "", since: "", until: "", last: "", comp: "", lvl: "" };

const FILTER_SKIP = new Set(["Player", "Stat", "Format", "Line", "Side", "Test innings"]); // those are on screen already (the Scope switch for the last)
const band = (p: number | null) => (p == null ? "" : p >= 0.6 ? "hi" : p >= 0.4 ? "mid" : "lo");
const bandText = { hi: "text-primary", mid: "text-amber", lo: "text-miss", "": "" } as const;
const STAT_OPTIONS: [string, string][] = Object.entries(STATS).map(([k, v]: any) => [k, v.label]);
/** Flat sections: the page is the container (no card, ring or fill); only chips, filters and controls keep a surface. Lists are separated by hairlines. */
const CARD = "";

/** The URL's query string as it is right now (the chart keeps line / side in the URL with replaceState, so the router's copy can be stale). */
const liveQ = () => Object.fromEntries(new URLSearchParams(location.search));

function Metric({ k, v, tone, className, text }: { k: string; v: ReactNode; tone?: "up" | "down"; className?: string; text?: boolean }) {
  return (
    <div className={cn("grid min-w-0 gap-hair", className)}>
      <span className="label-cap text-callout leading-tight text-muted-foreground">{k}</span>
      <b className={cn(text ? "line-clamp-2 break-words font-condensed text-[1.375rem] font-label leading-tight" : "break-words font-condensed text-[1.375rem] font-label leading-none tabular-nums", tone === "up" && "text-primary", tone === "down" && "text-miss")}>{v}</b>
    </div>
  );
}

/** A value with a small trend arrow: green up when it beats the line, red down when it does not (no arrow when there is nothing to compare). */
function Arrow({ up, children }: { up: boolean | null; children: ReactNode }) {
  return <span className="inline-flex items-center gap-hair">{up == null ? null : <TrendArrow up={up} />}{children}</span>;
}

/** Hit-rate ring: green from 60%, amber from 40%, red below; grey on a sample too thin to judge. */
function Gauge({ p, n, caption }: { p: number | null; n: number; caption: string }) {
  const arc = p == null ? 0 : Math.max(0, Math.min(1, p));
  const tone = n < MIN_TONE_GAMES ? "var(--muted-foreground)" : arc >= 0.6 ? "var(--primary)" : arc >= 0.4 ? "var(--amber)" : "var(--miss)";
  const ring = (stroke: string, dash: string) => <circle cx="24" cy="24" r="19" fill="none" stroke={stroke} strokeWidth="4" strokeDasharray={dash} strokeLinecap="round" transform="rotate(135 24 24)" />;
  return (
    <div className="grid shrink-0 justify-items-center gap-hair">
      <svg viewBox="0 0 48 48" className="size-16 lg:size-20" role="img" aria-label={`${caption} ${p == null ? "none" : rateText(arc, n)}`}>
        {ring("var(--border)", "89.6 29.9")}<motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{ring(tone, `${(89.6 * arc).toFixed(1)} 200`)}</motion.g>
        <text x="24" y="28" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">{p == null ? "–" : rateText(arc, n)}</text>
      </svg>
      <span className="text-caption text-muted-foreground">{caption}</span>
    </div>
  );
}

/** `/player/<player id>`. An older address holds a position in the data, which moves between builds, so it is never shown as the player it once named. */
export function PlayerPage() {
  const { store } = useData();
  const { id } = useParams();
  const { search, state } = useLocation();
  const query = new URLSearchParams(search);
  const ref = playerRef(id, query.get("pid"), store.P.id);
  query.delete("pid");
  const tail = String(query) ? `?${query}` : "";
  if (ref && "legacy" in ref) return <OldPlayerLink at={ref.legacy as number} tail={tail} />;
  if (!ref || (ref.idx as number) < 0) return <EmptyState titleAs="h1" title="Unknown player" body="This player is not in the stats data." />;
  if (ref.moved) return <Navigate replace state={state} to={`/player/${ref.pid}${tail}`} />;
  return <PlayerScreen key={ref.idx as number} idx={ref.idx as number} />;
}

function OldPlayerLink({ at, tail }: { at: number; tail: string }) {
  const { store } = useData();
  const pid: string | undefined = store.P.id[at];
  return (
    <EmptyState titleAs="h1" art="search" title="This is an old player link"
      body={<>Player links have changed, and this one no longer says for sure who it meant.{pid ? <> Its number now belongs to <PlayerName idx={at} always />, so check the name before you go on.</> : null} You can also search for the player.</>}
      action={pid ? <Button asChild><Link to={`/player/${pid}${tail}`}>Open <PlayerName idx={at} always /></Link></Button> : undefined} />
  );
}

/** Compact identity hero: photo, name, match-side team, profile, star. Share lives in HeaderActions; desktop nav is Crumbs. `team` is the side for this match (kit + crest + label); `teamIx` is that side's team page. */
function PlayerHeader({ idx, name, team, teamIx, test, fmts }: { idx: number; name: string; team: string; teamIx: number; test?: boolean; fmts: [number, string][] }) {
  const { store } = useData();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: () => loadJson("/data/profiles.json"), staleTime: 60 * 60_000 });
  const profile = profileParts(profiles.data, store.P.id[idx]).join(" · ");
  return (
    <section className="flex items-end justify-between gap-snug">
      <div className="grid min-w-0 flex-1 content-start gap-tight pt-snug">
        <h1 className="large-title"><PlayerName idx={idx} always fallback={name} /></h1>
        <p className="text-body leading-snug text-muted-foreground"><span className="block truncate">{team}</span>{profile && <span className="block">{profile}</span>}</p>
        <div className="flex items-center gap-snug pt-snug">
          <Link to={`/team/${teamIx}`} aria-label={`${team} page`} className="grid min-h-(--touch) place-items-center active:opacity-70"><TeamBadge name={team} size="xl" /></Link>
          <StarButton kind="player" idx={idx} className="size-(--touch)" />
        </div>
      </div>
      <PlayerPortrait idx={idx} team={team} test={test} className="w-36 self-end lg:w-28" />
    </section>
  );
}

function PlayerScreen({ idx }: { idx: number }) {
  const { store, names, identity } = useData();
  const nav = useNavigate();
  const rawName = store.playerName(idx), team = store.teamName(store.P.tm[idx]);
  const [version, setVersion] = useState(0);          // bumps when the URL changes through the router (stat, format, filters)
  const q: Record<string, string> = useMemo(() => liveQ(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setVersion((v) => v + 1); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const navigateWith = (patch: Record<string, unknown>) => {
    const next = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === "") next.delete(k); else next.set(k, String(v)); }
    nav(`${location.pathname}?${next}`, { replace: true }); setVersion((v) => v + 1);
  };
  const fm = store.P.fm[idx];
  const fmts = FORMATS.map((f: string, i: number) => [i, f] as [number, string]).filter(([i]) => (fm >> i) & 1);
  const askedStat = q.stat || "";
  useEffect(() => { pushRecentPlayer(store.P.id[idx]); }, [store, idx]);

  const lines = useQuery(linesQuery);
  const merged = useLinesLive();
  const pid = store.P.id[idx];
  // while he has a line in play the page reads it too, as the tables do (`playerLines`)
  const askedLine = q.line !== undefined && q.line !== "" ? Number(q.line) : undefined;
  const doc: any = useMemo(() => playerLines(lines.data, merged.data, pid, { stat: q.stat, line: askedLine }), [lines.data, merged.data, pid, q.stat, askedLine]);
  // Data sometimes stores only an eight-hex id: book spelling → names.json → id (same helper as props rows / PlayerName).
  const bookName = (doc?.lines || []).find((l: any) => l.pid === pid && l.book_name)?.book_name as string | undefined;
  const resolved = resolvePlayerLabel(rawName, { bookName, catalogName: names?.[pid] });
  // Cold deep-link: lines may still be loading — don't put the hex id in the title/crumbs while book_name can still arrive.
  const name = isHexPlayerId(resolved) && lines.isLoading ? "Player" : resolved;
  setTitle(`${name}: stats, hit rates and form`);
  const pricedIn = doc ? fmtIndex(bookFormatFor(doc, pid, askedStat, undefined, TEST_KEEP_MS) ?? "") : -1; // a link with no format opens where a book has a line out
  const fmtVal = Number(q.fmt ?? (fmts.some(([i]) => i === pricedIn) ? pricedIn : fmts.length ? fmts[0][0] : 0));
  const keep = keepMsFor(FORMATS[fmtVal]);
  const current = useLiveDoc();
  const linked = useMemo(() => playerFixtureAt(current.data, q.start, FORMATS[fmtVal], { pid, player: name, book_name: bookName }, identity),
    [current.data, q.start, fmtVal, pid, name, bookName, identity]);
  useLiveHot(linked?.match?.status === "live");
  const scopedDoc = useMemo(() => {
    if (!linked || !doc) return doc;
    const [a, b] = linked.match.teams;
    const f = { a: a.name, b: b.name, start: linked.match.start, fmt: FORMATS[fmtVal] };
    return { ...doc, lines: (doc.lines || []).filter((line: any) => sameFixture(line, f, doc)) };
  }, [doc, linked, fmtVal]);
  // a fixture / Hot props link carries ?line= and often ?start= so a player priced on two games of this format (NZ ODI and a List A) opens on that match, not the sooner club one
  const preferLine = q.line !== undefined && q.line !== "" ? Number(q.line) : undefined;
  const prefer = useMemo(() => ({
    start: q.start || undefined,
    line: Number.isFinite(preferLine as number) ? preferLine : undefined,
    stat: askedStat || undefined,
  }), [q.start, preferLine, askedStat]);
  const pricedStats = scopedDoc ? bookStatsFor(scopedDoc, pid, FORMATS[fmtVal], undefined, keep, prefer) : [];
  const pricedSet = new Set(pricedStats);
  // Every prop category stays on the rail. Listed ones read at full weight; the rest are muted and open the same chart with no book line.
  const statItems: [string, ReactNode][] = STAT_OPTIONS.map(([k, label]) => [k, pricedSet.has(k) ? label : <span className="group-data-[state=off]:text-muted-foreground">{label}</span>]);
  const stat = pricedStats.includes(askedStat) || (STATS as any)[askedStat] ? askedStat : (pricedStats[0] || "runs"); // the stat in the link when it is a real one, else the first listed prop
  // A Test batter has three views, each its own lines and its own chart, never mixed: both innings combined (the match total, which a 72.5 line is), his side's 1st innings and its
  // 2nd. `?scope=` is 0, 1 or 2; with none, the page opens on the combined view when the books price it, else on the first scope they do price. The switch is always shown for a
  // Test batting stat (T20 and ODI have one innings a player), so a scope no book prices still charts that innings. The sheet's "batted first / chasing" filter is another thing.
  const testBat = isMultiDay(fmtVal) && (STATS as any)[stat]?.side === "bat";
  const priced: number[] = scopedDoc && testBat ? bookScopesFor(scopedDoc, pid, stat, FORMATS[fmtVal], undefined, keep, prefer) : [];
  const asked = q.scope === undefined || q.scope === "" ? null : Number(q.scope);
  const scope = !testBat ? 0 : asked != null && [0, 1, 2].includes(asked) ? asked : priced.length && !priced.includes(0) ? priced[0] : 0;
  const book = scopedDoc ? bookLinesFor(scopedDoc, pid, stat, FORMATS[fmtVal], undefined, keep, scope, prefer) : null;
  const bookDefault = !!book && (q.line === undefined || q.line === "");
  // once a match is chosen, keep its kick-off in the URL so changing the prop category does not flip the kit to the other game
  useEffect(() => {
    if (!book?.start_utc || q.start) return;
    navigateWith({ start: book.start_utc });
  }, [book?.start_utc]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = {
    kind: "player_prop", stat, line: q.line !== undefined && q.line !== "" ? Number(q.line) : bookDefault ? book.main.line : null, side: q.side || "over",
    competition: q.comp || null, split_by: SPLITS,
    filters: { format: FORMATS[fmtVal], opposition: q.opp || null, venue_type: q.vt || null, innings: q.inn || null, position: q.pos || null, since: q.since || null, until: q.until || null,
      last_n: q.last ? Number(q.last) : null, international: q.lvl === "intl" ? true : q.lvl === "club" ? false : null, team_innings: scope || null },
    venue: q.venue || null,
  };
  const res = useRunPlan(plan, { playerIdx: idx }, !lines.isLoading);
  const lastGame = res.data?.ok ? res.data.chart?.entries?.at(-1) : undefined;
  const nextMatch = useNextMatch(scopedDoc, pid, idx, FORMATS[fmtVal], team, name, lastGame, prefer, linked);
  // kit, crest and hero label follow the match side (India vs NZ → India; IPL → Sunrisers); profile team only when there is no match
  const side = matchSide(nextMatch?.team, team);
  const sideIx = teamIndexByName(store.teams, side, store.P.tm[idx]);
  // the shared link is a card for this player and, when a line is on show, this prop (stat, line and best price in the picture)
  const shareLine = q.line !== undefined && q.line !== "" ? Number(q.line) : book ? book.main.line : null;
  const sharePrice = Math.max(0, ...(book?.lines?.find((l: any) => shareLine != null && Math.abs(l.line - shareLine) < 0.01)?.books || []).map((b: any) => b[plan.side] || 0)) || null; // best price of the side on show at that line
  const share = () => {
    track("share", { kind: "player" });
    const u = sharePlayerUrl(location.origin, store.P.id[idx], stat, shareLine, plan.side);
    // the card carries the pick (over or under); the words are the numbers behind it, then the link (one string, so every app keeps both)
    const text = shareText({ entries: res.data?.ok ? res.data.chart?.entries : [], line: shareLine, side: plan.side, fmt: FORMATS[fmtVal], price: sharePrice, ground: nextMatch?.ground, opp: nextMatch?.opp, url: u }) || u;
    if (shareLine == null) { void sendShare(text, name, () => toast("Copied")); return; }
    // the shareable picture is the server's poster (same numbers as the card and the row; over or under as the play on show)
    void (async () => {
      try {
        const sideQ = plan.side === "under" ? "&side=under" : "";
        const r = await fetch(`/api/og?p=${idx}&stat=${encodeURIComponent(stat)}&line=${shareLine}${sideQ}&poster=1`, { cache: "no-store" });
        if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "")) throw new Error("poster");
        await sendShareImage({ file: await r.blob(), text, title: name, filename: `fancy-${idx}-${stat}-${shareLine}${plan.side === "under" ? "-under" : ""}.png`, copied: () => toast("Copied"), saved: () => toast("Image saved") });
      } catch {
        void sendShare(text, name, () => toast("Copied"));
      }
    })();
  };
  const loading = lines.isLoading || res.isLoading || !res.data;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>({});
  const setDraft = (patch: Record<string, string>) => setDraftFilters((prev) => ({ ...prev, ...patch }));
  const filterField = (key: string) => ({ name: key, value: draftFilters[key] || "", onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDraft({ [key]: e.target.value }) });
  useHeaderFlush(true);
  const activeFilters = (res.data?.ok ? res.data.filters || [] : []).filter(([k]: [string]) => !FILTER_SKIP.has(k)) as [string, unknown][];
  const statLabel = (STATS as any)[stat]?.label || stat;
  const clearFilters = () => navigateWith(CLEAR_HISTORY);

  return (
    <div className="flex flex-col gap-stack" data-flush>
      <HeaderActions>
        <h1 className="sr-only">{name} · {statLabel}</h1>
        <div className="min-w-0 flex-1 lg:hidden" aria-hidden>
          <p className="truncate text-body font-emphasis tracking-tight"><PlayerName idx={idx} always fallback={name} /></p>
          <p className="truncate text-footnote text-muted-foreground">{statLabel}{side ? ` · ${abbr(side)}` : ""}</p>
        </div>
        <span className="hidden flex-1 lg:block" aria-hidden />
        <button type="button" aria-label="Share" onClick={share} className="grid size-control shrink-0 place-items-center rounded-full bg-secondary text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowUpOnSquareIcon className="size-5" />
        </button>
      </HeaderActions>
      <div className="hidden pt-stack lg:block">
        <Crumbs items={[["Player props", "/props"], [name], [statLabel]]} />
      </div>
      {/* Sticky chrome stays solid elevated when stuck (shell flush). Wash is hero-bound only — scrolls away with identity (app EntityHeroWash twin). */}
      <FilterBar sticky active={activeFilters.map(([k, v], i) => ({ key: String(i), label: k || "Filter", value: String(v), onRemove: () => navigateWith(CHIP_CLEAR[k] || CLEAR_HISTORY) }))} onClear={clearFilters}>
          <div className="flex min-w-0 flex-col gap-snug px-gutter empty:hidden md:flex-row md:items-center">
            {fmts.length > 1 && (
              <PillGroup sub layoutId="pl-fmt" label="Format" value={String(fmtVal)} onChange={(v) => navigateWith({ fmt: v, line: "", scope: "", start: "" })}
                items={fmts.map(([i, f]) => [String(i), f])} />
            )}
            {testBat && (
              <PillGroup className="md:w-auto" layoutId="pl-scope" label="Innings" value={String(scope)} onChange={(v) => navigateWith({ scope: v, line: "" })}
                items={[0, 1, 2].map((n) => [String(n), SCOPE_LABEL[n]] as [string, string])} />
            )}
          </div>
          <ChipRow end={<FilterButton count={activeFilters.length} onClick={() => {
            setDraftFilters(Object.fromEntries(Object.keys(CLEAR_HISTORY).map((key) => [key, q[key] || ""])));
            setFiltersOpen(true);
          }} />}>
            <PillGroup chips layoutId="pl-stat" label="Prop" value={stat} onChange={(k) => { track("player_stat", { stat: k, offered: pricedSet.has(k) ? 1 : 0 }); navigateWith({ stat: k, line: "", side: q.side }); }} items={statItems} />
          </ChipRow>
      </FilterBar>
      <HeroWash page side={side} className="-mx-gutter px-gutter">
        <PlayerHeader {...{ idx, name, fmts }} team={side} teamIx={sideIx} test={isMultiDay(fmtVal)} />
      </HeroWash>
      {loading ? <PlayerSkeleton />
        : res.data.ok ? <Loaded key={`${stat}-${fmtVal}-${JSON.stringify(plan.filters)}-${plan.venue}-${plan.competition}-${book ? 1 : 0}`} {...{ idx, name, pid, stat, next: nextMatch, res: res.data, q, book, navigateWith, scope, fmt: FORMATS[fmtVal] }} />
        : <EmptyState title="Could not load games" body={String(res.data.error || "Try again in a moment.")} />}
      <FilterSheet open={filtersOpen} onOpenChange={setFiltersOpen} description="Choose which past matches to include in the player's history."
        canClear={Object.values(draftFilters).some(Boolean)} onClear={() => setDraftFilters(CLEAR_HISTORY)}
        onApply={() => { if (Object.entries(draftFilters).some(([key, value]) => value !== (q[key] || ""))) navigateWith(draftFilters); }}>
        {nextMatch && (nextMatch.opp || nextMatch.known) ? (
          <div className="flex flex-col gap-snug">
            <span className="text-body font-label">This match</span>
            <div className="flex flex-wrap gap-snug"><NextFilters next={nextMatch} q={draftFilters} navigateWith={setDraft} /></div>
          </div>
        ) : null}
        <datalist id="dl-teams">{[...new Set<string>(store.teams.map((t: any) => t.n))].map((n) => <option key={n} value={n} />)}</datalist>
        <datalist id="dl-venues">{store.venues.map((n: string) => <option key={n} value={n} />)}</datalist>
        <div className="grid gap-snug">
          <Field label="Opposition"><Input {...filterField("opp")} list="dl-teams" /></Field>
          <Field label="Venue"><Input {...filterField("venue")} list="dl-venues" /></Field>
        </div>
        <details className="border-t border-hairline">
          <summary className="cursor-pointer py-snug text-body font-label">More filters</summary>
          <div className="grid min-w-0 grid-cols-2 gap-snug">
            <Field label="Home/away"><NativeSelect {...filterField("vt")} options={HOME_AWAY} className="w-full" /></Field>
            <Field label="Batted first / chasing"><NativeSelect {...filterField("inn")} options={[["", "any"], ["first", "batted first"], ["second", "chasing"]]} className="w-full" /></Field>
            <Field label="Batting position"><NativeSelect {...filterField("pos")} options={[["", "any"], ["1-2", "openers"], ["1-3", "top 3"], ["4-6", "middle"], ["7-11", "lower"], ...Array.from({ length: 11 }, (_, i) => [`${i + 1}`, `No. ${i + 1}`] as [string, string])]} className="w-full" /></Field>
            <Field label="Level"><NativeSelect {...filterField("lvl")} options={[["", "all"], ["intl", "international"], ["club", "club / league"]]} className="w-full" /></Field>
            <Field label="From"><Input {...filterField("since")} type="date" /></Field>
            <Field label="To"><Input {...filterField("until")} type="date" /></Field>
            <Field label="Maximum games"><Input {...filterField("last")} type="number" min="1" /></Field>
            <Field label="Competition"><Input {...filterField("comp")} placeholder="IPL, BBL…" /></Field>
          </div>
        </details>
      </FilterSheet>
    </div>
  );
}

/**
 * The match the player page should show: the booked line still in the keep window that `prefer` (from the shared link)
 * names, else the soonest (upcoming, in play, or just finished), else the schedule's next unpriced match of his team in
 * this format. The opponent and ground are the schedule's spelling. Null when there is none. A finished listed match is
 * not replaced by the next unpriced one while Hot props still has it.
 */
function useNextMatch(doc: any, pid: string, idx: number, fmt: string, team: string, player: string, lastGame?: any, prefer?: { start?: string; line?: number; stat?: string } | null, linked?: ReturnType<typeof playerFixtureAt>) {
  const { store, identity } = useData();
  const fixtures = useFixtures();
  const live = useLiveDoc();
  const state = useQuery(stateQuery);
  return useMemo(() => {
    const now = Date.now(), fx = fixtures.data || [];
    const candidate = pickPricedMatch(doc, pid, fmt, now, prefer);
    const exactFixture = linked && { a: linked.match.teams[0].name, b: linked.match.teams[1].name, start: linked.match.start, fmt };
    const priced = exactFixture && candidate && !sameFixture(candidate, exactFixture) ? null : candidate;
    let match: string, start: string, competition: string, club = "", row: any, phase: "upcoming" | "live" | "final" = "upcoming";
    // the side he last played for in this format (his profile team is often his country, and his next club game is the one that matters)
    let lastSide = "";
    const booked = (doc?.lines || []).filter((l: any) => l.pid === pid && l.fmt === fmt && l.team && l.start_utc).sort((x: any, y: any) => Date.parse(y.start_utc) - Date.parse(x.start_utc))[0]; // the club the books file him under now, even for a match that has begun: the data may not have his club's games yet
    if (booked) lastSide = booked.team;
    else if (lastGame?.m != null) { const x = store.teamName(store.M.a[lastGame.m], true), y = store.teamName(store.M.b[lastGame.m], true); lastSide = teamKey(x) === teamKey(lastGame.opp) ? y : x; }
    if (priced) {
      match = priced.match; start = priced.start_utc; competition = priced.competition || ""; club = priced.team || "";
      row = fx.find((f: any) => sameFixture({ match, start_utc: start, fmt }, f));
      const [h, w] = String(match).split(/\s+vs\s+/i);
      // the live feed's word first (15 s), then the match-state table (a job's, minutes old but one phase for the match), then the clock
      const asked = { a: h, b: w, start, fmt };
      phase = matchPhase(start, now, liveForFixture(live.data, asked)?.status ?? liveForFixture(freshState(state.data, now), asked)?.status, fmt);
    } else if (exactFixture) {
      match = `${exactFixture.a} vs ${exactFixture.b}`; start = exactFixture.start;
      row = fx.find((f: any) => sameFixture({ match, start_utc: start, fmt }, f));
      competition = row?.series || linked.match.series || "";
      phase = matchPhase(start, now, linked.match.status, fmt);
    } else {
      const women = store.P.g[idx] === 1;
      row = fx.filter((f: any) => f.fmt === fmt && (f.gender === "female") === women && (teamKey(f.a) === teamKey(lastSide || team) || teamKey(f.b) === teamKey(lastSide || team)) && fixtureStart(f).getTime() > now).sort((x: any, y: any) => (x.start < y.start ? -1 : 1))[0];
      if (!row) return null;
      match = `${row.a} vs ${row.b}`; start = fixtureStart(row).toISOString(); competition = row.series || "";
    }
    const [a, b] = String(match).split(/\s+vs\s+/i);
    const other = (t: string) => (teamKey(t) === teamKey(a) ? b : teamKey(t) === teamKey(b) ? a : "");
    const fixtureLive = liveForFixture(live.data, { a, b, start, fmt });
    const actualSide = linked?.team || linePlayerTeam(fixtureLive, { pid, player, book_name: priced?.book_name }, identity);
    const mineRaw = actualSide || [club, lastSide, team].find((side) => other(side)) || "";
    const oppRaw = other(mineRaw);
    const listed = (t: string) => [row?.a, row?.b].find((x) => x && teamKey(x) === teamKey(t)) || t;
    const opp = listed(oppRaw);
    const mine = listed(mineRaw);
    const ground = String(row?.venue || "");
    const known = ground ? (store.venues as string[]).find((n) => sameVenue(n, ground)) : undefined; // the data spells a ground several ways
    return { match, start, competition, team: mine, opp, ground, known, priced: !!priced, phase, id: row?.id ? String(row.id) : undefined };
  }, [doc, pid, idx, fmt, team, player, lastGame, prefer, fixtures.data, live.data, state.data, store, identity, linked]);
}

function Loaded({ idx, name, pid, stat, next, res, q, book, navigateWith, scope, fmt }: any) {
  const { store, identity } = useData();
  const live = useLiveDoc();
  const c = res.chart;
  const entries: any[] = c ? c.entries : [];
  const [line, setLine] = useState<number>(c ? c.line : 0.5);
  const [side, setSide] = useState<string>(c ? c.side : "over");
  const [win, setWin] = useKept<number>("player-window", entries.length >= 10 ? 10 : 0) // the last 10 games first;
  const phone = useIsMobile();
  const [tab, setTab] = useState<string>(["logs", "splits", "corr", "lines"].includes(q.tab) ? q.tab : "logs");
  const [game, setGame] = useState<{ e: any; s: string } | null>(null);
  const [logCount, setLogCount] = useState(30);
  const tabRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const keep = (patch: Record<string, unknown>) => { const next = new URLSearchParams(location.search); for (const [k, v] of Object.entries(patch)) { if (v === "" || v == null) next.delete(k); else next.set(k, String(v)); } history.replaceState(history.state, "", `${location.pathname}?${next}`); }; // the router's own state stays, or Back loses what this page was showing
  const switchTab = (t: string) => {
    setTab(t); keep({ tab: t });
    requestAnimationFrame(() => tabRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" }));
  };
  const tabItems: [string, string][] = [
    ["logs", "Game log"],
    ["splits", "Splits"],
    ...(res.corr ? [["corr", "When it hits"] as [string, string]] : []),
    ...(!book ? [["lines", "Research"] as [string, string]] : []),
  ];

  const ws = entries.length ? windowRates(entries, line, side) : [];
  const cur = ws.find((w: any) => w.n === win) || ws[ws.length - 1];
  const shown = cur ? (cur.n ? entries.slice(-cur.n) : entries) : [];
  // the ladder is only worth a table when two or more lines are offered; a book's Fancy market is another bet, not another line
  const ladderLines = book ? book.lines.filter((l: any) => l.books.some((b: any) => !/^fancy$/i.test(bookVariant(b.source) || ""))).length : 0;
  const ladder = ladderLines > 1;
  const bookAt = book ? book.lines.find((l: any) => l.line === line) : null;
  const pricedAt = bookAt ? pricedFromBooks(bookAt.line, bookAt.books) : null;
  const overFace = pricedAt?.over != null ? pricedAt.books.find((b) => b.over === pricedAt.over) : null;
  const underFace = pricedAt?.under != null ? pricedAt.books.find((b) => b.under === pricedAt.under) : null;
  const bestPrice = bookAt ? Math.max(0, ...bookAt.books.map((b: any) => b[side] || 0)) : 0;
  const prior = bookAt?.prob == null ? null : side === "over" ? bookAt.prob : 1 - bookAt.prob; // the market's no-vig chance of this side
  const edge = bookAt && cur ? sideEdge(cur.hits, cur.played, prior, bestPrice) : null;
  const active = (res.filters || []).filter(([k]: [string]) => !FILTER_SKIP.has(k));
  const logs = [...entries].reverse();
  const stepLine = (d: number) => { const v = Math.max(0.5, Math.round((line + d) * 100) / 100); setLine(v); keep({ line: v, side }); };
  const pickLine = (v: number) => { setLine(v); keep({ line: v, side }); };
  const ladderSummary = (l: number) => {
    const o = windowRate(entries, cur?.n ?? 0, l, "over"), u = windowRate(entries, cur?.n ?? 0, l, "under");
    return { pOver: o.p, pUnder: u.p, fairOver: o.p ? 1 / o.p : null, fairUnder: u.p ? 1 / u.p : null };
  };
  const mix = { hit: 0, miss: 0, push: 0, out: 0 };
  for (const e of shown) {
    const s = barState(e, line, side);
    if (s === "hit") mix.hit += 1; else if (s === "miss") mix.miss += 1; else if (s === "push") mix.push += 1; else mix.out += 1;
  }
  const mixSlices = [
    { key: "hit", n: mix.hit, color: "var(--primary)" }, { key: "miss", n: mix.miss, color: "var(--miss)" },
    { key: "push", n: mix.push, color: "var(--amber)" }, { key: "out", n: mix.out, color: "var(--dnp)" },
  ].filter((s) => s.n > 0);
  const played = shown.filter((e: any) => e.value != null);
  const statSide = (STATS as Record<string, { side?: string }>)[stat]?.side;
  const dismissProfile = statSide === "bat" ? howOutProfile(played)
    : statSide === "bowl" ? bowlKindProfile(played) : null;
  const dismissCaption = statSide === "bowl" ? "Wicket kinds" : "How out";

  // the match the graph is of: the one his line is in play on (a batter nobody priced before the start has no other), else the one on the page
  const inPlay = (useLinesLive().data?.lines || []).find((l: any) => l.pid === pid && l.stat === stat && l.fmt === fmt && l.books?.some((b: any) => b.live));
  const [ha, hb] = String(next?.match || "").split(/\s+vs\s+/i);
  const quotedLive = !!book?.lines.some((l: any) => l.books.some((b: any) => b.live));
  const [la, lb] = String(inPlay?.match || "").split(/\s+vs\s+/i);
  const trail = inPlay ? { a: la, b: lb, start: inPlay.start_utc, live: inPlay.books.some((b: any) => b.live && !b.held) } : next?.start ? { a: next.team || ha, b: next.opp || hb, start: next.start } : null;
  const liveMatch = next ? liveForFixture(live.data, { a: ha, b: hb, start: next.start, fmt }) : null;
  // the next opponent as the match sheet names it; keyed on the sheet's own text, as every poll hands a new object
  const facing = useMemo(() => opponentSquad(store, liveMatch, next?.opp, identity, store.P.g?.[idx]), [store, identity, idx, next?.opp, JSON.stringify(liveMatch?.squads)]); // eslint-disable-line react-hooks/exhaustive-deps
  const asLine = book ? { pid, player: name, book_name: book.book_name, team: book.team, stat, line, inn: book.inn } : null;
  const settled = next ? gameOfMatch(entries.filter((e) => teamKey(e.opp) === teamKey(next.opp)), next.start)?.value : undefined;
  const standing = book && next?.priced && asLine ? lineStanding(liveMatch, asLine, identity, { stored: book.result, settled }) : null;
  const out = !!(book && next?.priced && asLine && lineNotIn(liveMatch, asLine, identity));

  return (
    <div className="flex flex-col gap-section">
      {!entries.length || !cur ? (
        <>
          {!book ? <UnpricedNote statLabel={res.statLabel} /> : null}
          {next ? (
            <div className="flex flex-col gap-snug lg:max-w-xl">
              <NextMatch {...{ next, line, side, book: next.priced ? book : null, statLabel: res.statLabel, fmt, standing, out }} />
              <MatchupRates {...{ next, entries, line, side }} />
            </div>
          ) : null}
          <div className="flex flex-col items-start gap-snug" role="status">
            <EmptyState
              compact
              title={`No ${res.sample?.unit || "games"}`}
              body={active.length ? `No games match these filters (${active.map(([k, v]: [string, unknown]) => `${k ? `${k} ` : ""}${v}`).join(", ")}). Relax a filter to see a sample.` : "No games match this selection. Relax a filter to see a sample."}
            />
            {active.length > 0 && <Button variant="secondary" className="h-control rounded-full px-snug text-callout" onClick={() => navigateWith(CLEAR_HISTORY)}>Clear filters</Button>}
          </div>
        </>
      ) : (
      <>
        {/* Match Fancy shape: the chart runs the full width; the split (what the line means | the Lines rail) sits under it. Phones and tablets put the chart straight under the match, above the stat tiles, so it is on the first screen. */}
        <section className="flex min-w-0 flex-col gap-stack">
          {next ? <NextMatch {...{ next, line, side, book: next.priced ? book : null, statLabel: res.statLabel, fmt, standing, out }} /> : null}
          <div className={cn("flex items-center justify-between gap-stack pb-snug max-lg:order-1", CARD)}>
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-snug gap-y-snug">
              <Metric k={`${cur.label} avg`} v={<Arrow up={cur.mean == null ? null : cur.mean > line}><AnimatedNumber value={cur.mean} format={(n) => num(Math.round(n * 100) / 100)} /></Arrow>} />
              <Metric k={book ? "Line" : "Research line"} v={`${side === "over" ? "O" : "U"} ${line}`} />
              <Metric k="Hit rate" v={<Arrow up={cur.p == null || cur.played < MIN_TONE_GAMES ? null : cur.p >= 0.5}><AnimatedNumber value={cur.p} format={(n) => rateText(n, cur.played)} /></Arrow>} />
              <Metric k="Fair price" v={cur.p ? odds(1 / cur.p) : "–"} />
              <Metric text className="col-span-2" k="Prop" v={book ? (quotedLive && inPlay ? <span className="grid justify-items-start gap-hair"><span>{res.statLabel}</span><InPlayBadge held={inPlay.books.every((b: any) => !b.live || b.held)} heldAt={inPlay.books.map((b: any) => b.heldAt || "").sort().at(-1)} /></span> : res.statLabel) : <span className="grid gap-hair"><span>{res.statLabel}</span><span className="text-callout font-label text-muted-foreground">Not listed</span></span>} />
            </div>
            <div className="hidden shrink-0 rounded-2xl border border-hairline bg-card px-snug py-snug sm:block">
              {mixSlices.length >= 3
                ? <OutcomeDonut caption={`${cur.label} hit rate`} center={rateText(cur.p, cur.played)} slices={mixSlices} />
                : <Gauge p={cur.p} n={cur.played} caption={`${cur.label} hit rate`} />}
            </div>
          </div>
          {dismissProfile?.n ? (
            <div className={cn("pb-snug max-lg:order-1", CARD)}>
              <DismissalMix profile={dismissProfile} caption={dismissCaption} />
            </div>
          ) : null}
          {!book ? <UnpricedNote statLabel={res.statLabel} /> : null}
          <ChartBars entries={shown} line={line} side={side} height={phone ? 240 : 340} animateKey={`${win}-${shown.length}`} onSelect={(e, s) => setGame({ e, s })} label={`${res.statLabel} ${side} ${line}`} />
          <div className="empty:hidden max-lg:order-2"><HitRateCurve entries={shown} line={line} side={side} onPick={pickLine} label={`${res.statLabel} hit rate by line`} /></div>
        </section>
        <DetailSplit className={!ladder ? "lg:grid-cols-1" : undefined}>
        <section className="flex min-w-0 flex-col gap-stack">
          {/* Fancy shape: centred O/U stepper; side + star beside; booked lines live in the ladder (no Alt lines chip). */}
          <div className="flex flex-wrap items-center justify-center gap-snug lg:justify-start">
            <PillGroup segmented layoutId="pl-side" label="Side" value={side} onChange={(v) => { setSide(v); keep({ line, side: v }); }} items={[["over", "O"], ["under", "U"]]} />
            <LineStepper value={line} label="O/U" onStep={stepLine} />
            <PropStar pid={store.P.id[idx]} stat={stat} line={line} fmt={fmtIndex(fmt)} className="bg-card" />
            {book && book.main && book.main.line !== line && (
              <Button variant="secondary" size="sm" className="rounded-full" onClick={() => pickLine(book.main.line)}>main {book.main.line}</Button>
            )}
          </div>
          <div className="flex gap-tight overflow-x-auto border-y border-hairline py-tight [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="radiogroup" aria-label="Games">
            {ws.map((w: any) => {
              const on = cur.n === w.n;
              return (
                <button key={w.n} type="button" role="radio" aria-checked={on} onClick={() => setWin(w.n)}
                  className={cn("grid min-w-[3.25rem] flex-1 justify-items-center gap-hair rounded-md px-tight py-tight outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-secondary" : "hover:bg-secondary/50")}>
                  <span className="label-cap text-caption text-muted-foreground">{w.label}</span>
                  <b className={cn("font-condensed text-callout font-emphasis tabular-nums", w.played < MIN_TONE_GAMES ? "text-foreground" : bandText[band(w.p) as keyof typeof bandText])}>{rateText(w.p, w.played)}</b>
                </button>
              );
            })}
          </div>
          {mix.out > 0 || cur.played < 5 ? (
            <p className={cn("text-center text-footnote", cur.played < 5 ? "text-amber" : "text-muted-foreground")} role="status">
              {mix.out > 0 ? (
                <>
                  <b className="font-label tabular-nums">{mix.out}</b> void or not in the XI left out
                  {" · "}
                  <b className="font-label tabular-nums">{cur.played}</b> {res.sample?.unit || "games"} counted.
                  <Popover>
                    <PopoverTrigger asChild><button type="button" aria-label="About this chart" className="ml-tight inline-grid size-5 place-items-center rounded-full align-middle text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><InformationCircleIcon className="size-4" /></button></PopoverTrigger>
                    <PopoverContent side="top" className="grid w-72 max-w-[calc(100vw-2rem)] gap-tight text-callout">
                      <span><b className="font-label">{res.statLabel} {side} {line}</b>{scope ? `, ${SCOPE_LABEL[scope].toLowerCase()} only (what he made in his side's ${scope === 1 ? "first" : "second"} innings of each Test)` : ""}.</span>
                      <span>Green cleared, red missed. DNP / VOID fixtures are not counted as misses.</span>
                    </PopoverContent>
                  </Popover>
                </>
              ) : null}
              {cur.played < 5 ? <>{mix.out > 0 ? " " : ""}Too few for a steady read{active.length ? ": relax a filter" : ""}.{active.length > 0 ? <> <button type="button" className="font-label underline-offset-2 hover:underline" onClick={() => navigateWith(CLEAR_HISTORY)}>Clear filters</button></> : null}</> : null}
            </p>
          ) : null}
          {/* Ground-style bordered blocks: hit-rate meters, then Over / Under book lanes. */}
          <div className="overflow-hidden border border-hairline">
            <div className="grid min-w-0 grid-cols-2 divide-x divide-hairline">
              {(["over", "under"] as const).map((lane) => {
                const hist = windowRate(entries, cur.n, line, lane);
                const p = hist.p, fair = p ? 1 / p : null;
                return (
                  <button key={lane} type="button" onClick={() => { setSide(lane); keep({ line, side: lane }); }}
                    className={cn("flex min-w-0 flex-col gap-tight px-snug py-snug text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", side === lane ? "bg-secondary/40" : "hover:bg-secondary/20")}>
                    <div className="label-cap text-caption text-muted-foreground">{lane} {line}</div>
                    <b className={cn("text-title font-emphasis tabular-nums", lane === "over" ? "text-primary" : "text-foreground")}>{p == null || hist.played < MIN_TONE_GAMES ? rateText(p, hist.played) : `${(p * 100).toFixed(1)}%`}</b>
                    <div className="h-1.5 overflow-hidden rounded-full bg-hairline"><div className={cn("h-full rounded-full", lane === "over" ? "bg-primary" : "bg-foreground/70")} style={{ width: `${(p ?? 0) * 100}%` }} /></div>
                    <div className="text-footnote text-muted-foreground">{hist.played < MIN_TONE_GAMES ? "" : `${hist.hits} of ${hist.played} · `}fair {odds(fair)}</div>
                  </button>
                );
              })}
            </div>
            {(pricedAt || (book && !bookAt)) && (
              <div className="border-t border-hairline" aria-label="Book prices">
                {pricedAt ? (
                  <>
                    <div className="grid grid-cols-2 divide-x divide-hairline">
                      {(["over", "under"] as const).map((lane) => (
                        <div key={lane} className="grid justify-items-start gap-hair px-snug py-snug text-left">
                          <span className="label-cap text-caption text-muted-foreground">{lane} {line}</span>
                          <SideBook priced={pricedAt} side={lane} />
                        </div>
                      ))}
                    </div>
                    {pricedAt.books.some((b) => b.source !== overFace?.source && b.source !== underFace?.source) ? (
                      <div className="border-t border-hairline px-snug py-snug">
                        <BookTable books={pricedAt.books} shown={[overFace?.source, underFace?.source]} />
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="px-snug py-snug text-callout text-muted-foreground">{quotedLive ? "The line has moved to" : "The books price"} {book.main.line}, not {line}. <Button variant="link" className="h-auto p-0 text-callout" onClick={() => pickLine(book.main.line)}>Use {book.main.line}</Button></p>
                )}
              </div>
            )}
            {trail ? <LineTrail a={trail.a} b={trail.b} start={trail.start} live={trail.live ?? liveMatch?.status === "live"} pick={{ player: name, stat }} className="px-gutter py-snug empty:hidden" /> : null}
            {next ? <div className="border-t border-hairline"><MatchupRates inline {...{ next, entries, line, side }} /></div> : null}
          </div>
        </section>

        {ladder && (
          <StickyPanel label="Line ladder">
            <div className="hidden items-baseline justify-between gap-snug border-b border-hairline px-gutter py-snug lg:flex">
              <h2 className="text-body font-emphasis">Lines{scopeTag(fmt, scope) ? ` · ${scopeTag(fmt, scope)}` : ""}</h2>
              <span className="flex items-center gap-snug text-footnote text-muted-foreground">
                {edge != null && <span className={cn("font-label tabular-nums", edge >= 0 ? "text-primary" : "text-miss")}>{edge >= 0 ? "+" : ""}{Math.round(edge * 100)}%</span>}
                <span>Tap a row</span>
              </span>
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
                {book.lines.map((l: any) => (
                  <LadderRow key={l.line} line={l.line} summary={ladderSummary(l.line)}
                    priced={pricedFromBooks(l.line, l.books)} selected={l.line === line} onPick={() => pickLine(l.line)} />
                ))}
              </TableBody>
            </Table>
          </StickyPanel>
        )}
      </DetailSplit>
      </>
      )}

      <SponsorFeed chart slot="player_page" />

      <PlayerPhaseHeat store={store} playerIdx={idx} fmt={fmt} />
      <PlayerPhaseRecord store={store} playerIdx={idx} fmt={fmt} />

      <PlayerMatchupSplits store={store} playerIdx={idx} fmt={fmt} />

      <PlayerHeadToHead store={store} playerIdx={idx} fmt={fmt} facing={facing} />

      <div ref={tabRef} className="flex scroll-mt-[calc(var(--header-h)+var(--control)+var(--space-tight)*2)] flex-col gap-stack">
        <div><PillGroup sub layoutId="pl-tab" label="Sections" value={tabItems.some(([k]) => k === tab) ? tab : tabItems[0][0]} onChange={switchTab} items={tabItems} /></div>
        <AnimatedHeight>
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: T_ENTER, ease: EASE }} className="flex flex-col gap-stack">
            {tab === "lines" && !book && <LadderTable bleed ladder={res.ladder} />}
            {tab === "corr" && res.corr && (
              <div className="flex flex-col gap-snug">
                <h3 className="text-body font-label">When {res.statLabel.toLowerCase()} {res.plan.side || "over"} {c?.line ?? res.line} hits</h3>
                <p className="text-footnote text-muted-foreground">{res.corr.n} of {res.corr.of} {res.sample.unit}: how often his other props also clear in those games.</p>
                <DataTable bleed columns={["Prop", "Normal", "When it hits", "Lift"]} rows={res.corr.rows.map((x: any) => [`${x.label} over ${x.line}`, pc(x.base), pc(x.cond), `${x.lift >= 0 ? "+" : ""}${Math.round(x.lift * 100)}pp`])} />
              </div>
            )}
            {tab === "logs" && (
              <>
                <ul className={cn(TABLE_BLEED, "divide-y divide-hairline")}>
                  {logs.slice(0, logCount).map((e, i) => {
                    const s = barState(e, line, side) as string;
                    return (
                      <li key={i} className="border-t border-hairline first:border-t-0">
                        <button type="button" onClick={() => setGame({ e, s })} className="flex min-h-row w-full items-center gap-snug px-snug py-snug text-left transition-colors active:bg-accent">
                          <TeamBadge name={e.opp} size="sm" />
                          <span className="grid min-w-0 flex-1 gap-hair"><span className="truncate text-body font-label">{e.opp}</span><span className="truncate text-footnote text-muted-foreground">{e.date}{e.venueName ? ` · ${e.venueName}` : ""}</span></span>
                          <span className={cn("min-w-14 rounded-md px-snug py-tight text-center text-callout font-emphasis tabular-nums", s === "hit" ? "bg-primary/20 text-primary" : s === "miss" ? "bg-miss/20 text-foreground" : s === "push" ? "bg-amber/20 text-amber" : "bg-secondary")}>{e.value == null ? (s === "void" ? "VOID" : s === "na" ? "N/A" : "DNP") : e.value}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {logs.length > logCount ? <Button variant="secondary" className="h-control self-center rounded-full" onClick={() => setLogCount(logCount + 30)}>Show more ({logs.length - logCount} left)</Button> : null}
              </>
            )}
            {tab === "splits" && <SplitTables splits={res.splits} />}
          </motion.div>
        </AnimatedHeight>
      </div>

      <Sheet open={!!game} onOpenChange={(o) => !o && setGame(null)}>
        <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-2xl">
          {game && <><SheetHeader><SheetTitle>{name} · {shortDate(game.e.date)}</SheetTitle><SheetDescription className="sr-only">Game details</SheetDescription></SheetHeader>
            <div className="px-gutter pb-section">{[["Date", game.e.date], ["Opponent", game.e.opp], game.e.venueName ? ["Venue", game.e.venueName] : null,
              [res.statLabel, game.e.value == null ? ({ void: "VOID: in the XI, did not bat/bowl", na: "N/A: XI not recorded", dnp: "DNP: not in the XI" } as any)[game.s] : String(game.e.value)],
              game.e.value != null && c.auxLabel ? [c.auxLabel, game.e.aux ?? "–"] : null, game.e.pos ? ["Batting position", `No. ${game.e.pos}`] : null].filter(Boolean).map(([k, v]: any) => <div key={k} className="flex justify-between gap-snug border-b border-hairline py-snug text-body last:border-b-0"><span className="text-muted-foreground">{k}</span><b className="text-right font-label">{v}</b></div>)}</div></>}
        </SheetContent>
      </Sheet>
    </div>
  );
}
