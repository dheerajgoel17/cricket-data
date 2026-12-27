/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpOnSquareIcon, ChevronLeftIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { matchShareText } from "@cricket/engine/share-text.js";
import { matchIndexForFixture } from "@cricket/engine/innings-charts.js";
import { sendShare, shareFixtureUrl } from "@/lib/share";
import { fancyMarketPath } from "@/lib/fancy-path";
import { track } from "@/lib/analytics";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { STATS } from "@cricket/engine/rules.js";
import { FORMATS } from "@cricket/engine/util.js";
import { useData } from "@/lib/data";
import { collectGrid } from "@/lib/grid";
import { fixtureScoreTitle, fixtureSideScore, liveBlurb, liveBoard, nextTestDayLine, sessionBadge, sessionLabel, teamKey, scoreLabel } from "@cricket/engine/live.js";
import { playState } from "@/lib/play-state";
import { dayKey, dayLabel, fixtureStart, fixtureWhen, localTime } from "@/lib/format";
import { formatCountdown, useNow } from "@/lib/clock";
import { fixturePageTitle, setTitle } from "@/lib/title";
import { HeaderActions, useHeaderFlush } from "@/lib/header-slot";
import { fixtureBooks } from "@cricket/engine/lines.js";
import { savedRows } from "@cricket/engine/inplay-lines.js";
import { SavedInplay, useSavedInplay } from "@/components/app/saved-inplay";
import { LineMovesStrip } from "@/components/app/line-moves";
import { fixtureState, useFixtureBooks, useFixtures, usePricedFixtures } from "@/hooks/useEngine";
import { useLiveMatch } from "@/hooks/useLive";
import { usePinnedMatchScore, type PinScore } from "@/hooks/usePinnedMatchScore";
import { Field, NativeSelect, useQ } from "@/components/app/forms";
import { PillGroup } from "@/components/app/pill-group";
import { GridFilterBar } from "@/components/app/grid-filters";
import { HotProps } from "@/components/app/hot-props";
import { SponsorBanner, SponsorFeed } from "@/components/app/sponsor-banner";
import { MatchFancy } from "@/components/app/match-fancy";
import { TrendCards } from "@/components/app/grid";
import { OddEven } from "@/pages/OddEven";
import { Toss } from "@/pages/Toss";
import { TeamBadge, usePreloadTeams } from "@/components/app/badges";
import { NO_SCORE } from "@/components/app/fixture-card";
import { CompactMatchStrip, LineScore, MatchInfoRow, MatchScoreboard } from "@/components/app/match-scoreboard";
import { LiveBoard, ScorecardBody, hasCard } from "@/components/app/live-board";
import { MarketPanel, MovementPanel } from "@/components/app/market-panel";
import { tossLine } from "@/lib/toss-line";
import { FixtureInningsCharts } from "@/components/app/innings-charts";
import { FixtureWinProb } from "@/components/app/win-prob";
import { INNINGS_BALLS } from "@/lib/scorecard-names";
import { MatchPreview } from "@/components/app/match-preview";
import { FixtureGroundPanel, FixtureVenue, fixtureHasGround } from "@/components/app/fixture-ground";
import { AnimatedHeight } from "@/components/app/animated-height";
import { ListSkeleton, MatchHeaderSkeleton, RowsSkeleton } from "@/components/app/skeletons";
import { Crumbs, DataTable, Muted, PageTitle, StickyFilterBand } from "@/components/app/page";
import { EmptyState } from "@/components/app/empty-state";
import { abbr } from "@/lib/format";

const STAT_OPTIONS: [string, string][] = Object.entries(STATS).map(([k, v]: any) => [k, v.label]);
const HITS: [number, string][] = [[0.5, "50%+"], [0.6, "60%+"], [0.7, "70%+"], [0.8, "80%+"]];
const fmtOf = (f: any) => (FORMATS.includes(f?.fmt) ? f.fmt : "T20");

const TABS: [string, string][] = [["props", "Props"], ["fancy", "Match Fancy"], ["scorecard", "Scorecard"], ["odds", "Odds graph"], ["preview", "Preview"], ["innings", "Innings"], ["ground", "Ground"], ["toss", "Toss"], ["oddeven", "Odd / Even"]];

/** One match header for scheduled, live and completed fixtures. */
function MatchHeader({ f, match, live, onPin }: { f: any; match: any; live: boolean; onPin?: (pin: PinScore | null) => void }) {
  useHeaderFlush(true);
  const nav = useNavigate();
  const boardRef = useRef<HTMLDivElement>(null);
  const when = fixtureStart(f), timed = f.start.length > 10;
  const now = useNow(1000);
  const { state } = playState(f, match, now);
  const final = state === "final", on = state === "live";
  const rawBlurb = liveBlurb(match);
  const sessionSummary = rawBlurb || match?.session || "";
  const session = !final && (sessionLabel(sessionSummary) || "");
  const badge = (!final && sessionBadge(sessionSummary)) || (on ? "LIVE" : final ? "Final" : state === "delayed" ? "Delayed" : state === "started" ? "Started" : "Upcoming");
  const livePulse = on && !session;
  const nextDay = !final ? nextTestDayLine(f.start, sessionSummary, now) : "";
  const blurb = nextDay || rawBlurb || (final ? f.result || "" : state === "started" ? NO_SCORE : "");
  const sides: [string, number][] = [[f.a, f.a_ix], [f.b, f.b_ix]];
  const knownSides = sides.filter(([, i]) => i >= 0);
  const scores = sides.map(([name]) => fixtureSideScore(match, name));
  const batTeam = on && !session ? liveBoard(match)?.batters?.[0]?.team : "";
  const batNow = batTeam ? teamKey(batTeam) : "";
  const start = `${dayLabel(dayKey(f))}${timed ? `, ${localTime(when)}` : ""}`;
  const tickerMain = blurb || (state === "delayed" ? "Start delayed" : final ? "Match completed" : start);
  // Live card matches the scoreboard mock: series · scores · strip — no mid ticker (session blurb is the badge).
  const ticker = !on ? (
    <>
      <span className="font-label">{tickerMain}</span>
      {state === "upcoming" && timed && when.getTime() > now && <span className="text-muted-foreground tabular-nums">Starts in {formatCountdown(when.getTime() - now)}</span>}
      {f.venue && <FixtureVenue venue={f.venue} fixtureId={f.id} />}
    </>
  ) : null;
  const yetA = !scores[0]?.display && !!scores[1]?.display;
  const yetB = !scores[1]?.display && !!scores[0]?.display;
  usePinnedMatchScore(boardRef, onPin, {
    a: f.a, b: f.b,
    aScore: yetA ? "Yet to bat" : (scores[0]?.display ? scoreLabel(scores[0]) : "—"),
    bScore: yetB ? "Yet to bat" : (scores[1]?.display ? scoreLabel(scores[1]) : "—"),
    badge, livePulse, session: !!session,
  });
  const actions = (
    <HeaderActions>
      <div className="ml-auto flex shrink-0 items-center gap-snug">
        <button type="button" aria-label="Share" onClick={() => { track("share", { kind: "fixture" }); void sendShare(matchShareText({ a: f.a, b: f.b, when: `${dayLabel(dayKey(f))}${timed ? `, ${localTime(when)}` : ""}`, venue: f.venue, series: f.series, url: shareFixtureUrl(location.origin, f.id) }) || shareFixtureUrl(location.origin, f.id), `${f.a} v ${f.b}`, () => toast("Copied")); }}
          className="grid size-control place-items-center rounded-full bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring"><ArrowUpOnSquareIcon className="size-5" /></button>
      </div>
    </HeaderActions>
  );
  // `self-start`: parent is flex-col (stretch); without it the desktop Back hit target spans the full content width.
  const backBtn = (
    <button type="button" aria-label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} className="-ml-2 hidden w-fit items-center self-start rounded-md px-1 py-tight text-body text-primary transition-opacity active:opacity-40 lg:inline-flex"><ChevronLeftIcon className="size-5" />Back</button>
  );
  // data-flush zeros Shell pt (phone scoreboard under the bar). Desktop Back needs lg:pt-stack (Player / Fancy crumbs pattern).
  return (
    <section data-flush aria-label="Match overview" className="flex flex-col gap-tight lg:gap-snug lg:pt-stack">
      {backBtn}
      {actions}
      <div ref={boardRef} className="-mx-gutter flex min-w-0 flex-col">
        <MatchScoreboard
          a={{ name: f.a, ix: f.a_ix, score: scores[0], batting: !!batNow && batNow === teamKey(f.a), bowling: !!batNow && batNow !== teamKey(f.a) }}
          b={{ name: f.b, ix: f.b_ix, score: scores[1], batting: !!batNow && batNow === teamKey(f.b), bowling: !!batNow && batNow !== teamKey(f.b) }}
          ticker={ticker}
          info={<MatchInfoRow badge={badge} livePulse={livePulse} session={!!session} series={f.series || `${f.fmt || "T20"} · ${f.gender === "female" ? "Women" : "Men"}`} meta={f.series ? <>{f.fmt || "T20"} · {f.gender === "female" ? "Women" : "Men"}</> : null} />}
          strip={on ? <LiveBoard match={match} teams={knownSides} order={[f.a, f.b]} /> : null}
          live={on && !session}
          pending={on && !match}
        />
        <LineScore sides={[{ name: f.a, ix: f.a_ix, score: scores[0], batting: !!batNow && batNow === teamKey(f.a), bowling: !!batNow && batNow !== teamKey(f.a) }, { name: f.b, ix: f.b_ix, score: scores[1], batting: !!batNow && batNow === teamKey(f.b), bowling: !!batNow && batNow !== teamKey(f.b) }]} />
        <MarketPanel fx={f} match={match} />
      </div>
    </section>
  );
}

/** The Scorecard tab and route: the card, then the match facts we hold (toss from the live source, else from the match's past-data row; ground, series). */
function Scorecard({ fx, match, teams }: { fx: any; match: any; teams: [string, number][] }) {
  const { store } = useData();
  const past = useMemo(() => matchIndexForFixture(store, fx), [store, fx]);
  const toss = match?.toss || (past >= 0 ? tossLine(store, past) : "");
  const info: [string, ReactNode][] = [
    ...(toss ? [["Toss", toss] as [string, ReactNode]] : []),
    ...(fx.venue ? [["Ground", fx.venue] as [string, ReactNode]] : []),
    ...(fx.series ? [["Series", fx.series] as [string, ReactNode]] : []),
    ...(fx.start?.length > 10 ? [["Start", `${dayLabel(dayKey(fx))}, ${localTime(fixtureStart(fx))}`] as [string, ReactNode]] : []),
  ];
  return (
    <div className="flex flex-col gap-stack">
      {!hasCard(match) && <EmptyState art="match" title="No scorecard yet" body="There is no card for this match from our source yet. It shows here once play has started." />}
      <ScorecardBody match={match} teams={teams} limitBalls={INNINGS_BALLS[fx.fmt || ""]} info={info} />
    </div>
  );
}

export function FixturePage() {
  const { store } = useData();
  const nav = useNavigate();
  const { "*": raw = "" } = useParams();
  const fancyDetail = /\/fancy\/?$/.test(raw);
  const groundDetail = /\/ground\/?$/.test(raw);
  const cardDetail = /\/scorecard\/?$/.test(raw);
  const id = raw.replace(/\/(fancy|ground|scorecard)\/?$/, "");
  const [q, setQ] = useQ();
  const { fixtures: pricedFx, priced, ready } = usePricedFixtures();
  const { fx, doc, archived, isLoading } = useFixtureBooks(id);
  const live = !!fx && priced && pricedFx.some((p) => p.id === fx.id);
  const { match } = useLiveMatch(fx, { full: true });
  const books = fixtureBooks(doc, fx);
  const saved = useSavedInplay(fx?.id);
  const final = !!fx && fixtureState(fx, match?.status) === "final";
  const fmt = FORMATS.includes(q.fmt) ? q.fmt : fx ? fmtOf(fx) : "T20";
  const teams: [string, number][] = fx ? [[fx.a, fx.a_ix], [fx.b, fx.b_ix]] : [];
  const known = teams.filter(([, i]) => i >= 0);
  const hasGround = fixtureHasGround(store, fx?.venue);
  const hasInnings = useMemo(() => !!fx && matchIndexForFixture(store, fx) >= 0, [store, fx]);
  const tabs = TABS.filter(([k]) => (k === "props" ? books.props || (!!fx && (final && savedRows(saved, [fx.a, fx.b], "props").length > 0)) : k === "fancy" ? books.fancy || !!saved || (!!fx && fx.status !== "Completed") : k === "ground" ? hasGround : k === "scorecard" ? !!fx && (hasCard(match) || fixtureState(fx, match?.status) !== "upcoming") : k === "odds" ? fx?.source !== "history" && !!match && (!!match.markets || match.status !== "upcoming") : k === "preview" ? known.length > 0 : k === "innings" ? hasInnings : true));
  // old links: ?tab=markets → fancy; ?tab=form → preview (form lives on Preview now)
  const wanted = q.tab === "markets" ? "fancy" : q.tab === "form" ? "preview" : q.tab;
  const tab = tabs.some(([k]) => k === wanted) ? wanted : tabs[0][0];
  const bodyRef = useRef<HTMLDivElement>(null);
  const [pin, setPin] = useState<PinScore | null>(null);
  const reduceMotion = useReducedMotion();
  // old links opened a market with ?tab=fancy&fm=… and scrolled the chart into view; send them to the market page instead
  useEffect(() => {
    if (!fancyDetail && tab === "fancy" && q.fm) nav(fancyMarketPath(id, { fm: q.fm, sc: q.sc, mw: q.mw, mv: q.mv, ml: q.ml }), { replace: true });
  }, [fancyDetail, tab, q.fm, q.sc, q.mw, q.mv, q.ml, id, nav]);
  // switching tabs: if the page is scrolled past the top of the tab body, bring the new body into view (smoothly) instead of stranding the reader mid-way
  const switchTab = (t: string) => {
    setQ({ tab: t });
    const align = () => { const el = bodyRef.current; if (el && el.getBoundingClientRect().top < 128) el.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" }); };
    align();
    setTimeout(align, 420); // the body's height finishes animating after ~300 ms: settle exactly on its top
  };
  usePreloadTeams(fx ? [fx.a, fx.b] : []);
  setTitle(fx ? fixturePageTitle(fx, match) : "Match preview, player grid and trends");
  // Soft archive / books fetch: keep header + chrome when fx is already known from the cached schedule (Player → fixture). Full skeleton only on cold first load.
  if (isLoading && !fx) return <div className="flex flex-col gap-stack"><MatchHeaderSkeleton /><RowsSkeleton /></div>;
  if (!fx) return (
    <div className="flex flex-col items-stretch gap-snug pt-snug">
      <EmptyState titleAs="h1" art="match" title="Fixture gone" body="That match is no longer in the schedule." />
      <Button asChild variant="secondary" className="w-fit rounded-full"><Link to="/">Back to fixtures</Link></Button>
    </div>
  );
  if (fancyDetail) {
    setTitle(`Match Fancy · ${fx.a} v ${fx.b}`);
    // phone header back only (player / ground pattern) — no second in-content “Match Fancy” crumb
    return <MatchFancy fx={fx} teams={known} fmt={fmt} q={q} setQ={setQ} doc={doc} mode="detail" />;
  }
  if (cardDetail) {
    setTitle(fixturePageTitle(fx, match, "scorecard"));
    return (
      <div className="flex flex-col gap-stack">
        <button type="button" aria-label="Back" onClick={() => (history.length > 1 ? nav(-1) : nav(`/fixture/${fx.id}`))} className="hidden size-control place-items-center rounded-full bg-secondary text-primary lg:grid">
          <ChevronLeftIcon className="size-5" />
        </button>
        <PageTitle sub={[fixtureScoreTitle(fx, match), match?.session || liveBlurb(match)].filter(Boolean).join(" · ") || undefined}>Scorecard</PageTitle>
        <Scorecard fx={fx} match={match} teams={known} />
      </div>
    );
  }
  if (groundDetail) {
    return <FixtureGroundPanel venue={fx.venue} fixtureId={fx.id} from={{ a: fx.a, b: fx.b, series: fx.series, start: fx.start, status: fx.status, gender: fx.gender, fmt: fx.fmt }} />;
  }
  // Tight stack: header → sticky chrome → body. Compact sticky score appears once the detailed board scrolls away.
  return (
    <div className="flex flex-col gap-tight">
      <h1 className="sr-only">{fx.a} v {fx.b}</h1>
      <MatchHeader f={fx} match={match} live={live} onPin={setPin} />
      {!ready ? <div className="flex flex-col gap-stack"><Skeleton className="h-control w-72 rounded-full" /><RowsSkeleton /></div> : (
        <div className="flex min-w-0 flex-col gap-tight">
          <LineMovesStrip doc={doc} fx={fx} className="px-0" />
          <StickyFilterBand>
            {pin ? <CompactMatchStrip a={pin.a} b={pin.b} aScore={pin.aScore} bScore={pin.bScore} badge={pin.badge} livePulse={pin.livePulse} session={pin.session} /> : null}
            <div className="px-gutter py-snug">
              <PillGroup sub layoutId="fx-tab" label="Sections" value={tab} onChange={switchTab} items={tabs} />
            </div>
          </StickyFilterBand>
          <div ref={bodyRef} className="scroll-mt-32">
          <AnimatedHeight>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="flex min-w-0 flex-col gap-tight">
          {tab === "props" && <HotProps teams={[fx.a, fx.b]} start={fx.start} fmt={fx.fmt} gender={fx.gender} archive={archived ? doc : undefined} saved={final ? saved : null} archivedScore={match?.archivedSummary ? match : undefined} />}
          {tab === "scorecard" && <Scorecard fx={fx} match={match} teams={known} />}
          {tab === "odds" && <MovementPanel fx={fx} match={match} />}
          {tab === "preview" && <MatchPreview fx={fx} teams={known} fmt={fmt} match={match} />}
          {tab === "innings" && <FixtureInningsCharts fx={fx} />}
          {tab === "ground" && (
            <>
              {Date.parse(fx.start) > Date.now() ? null : <FixtureWinProb fx={fx} />}
              <FixtureGroundPanel embedded venue={fx.venue} fixtureId={fx.id} from={{ a: fx.a, b: fx.b, series: fx.series, start: fx.start, status: fx.status, gender: fx.gender, fmt: fx.fmt }} />
            </>
          )}
          {tab === "toss" && <Toss fx={fx} doc={doc.data} q={q} setQ={setQ} />}
          {tab === "oddeven" && <OddEven embedded fx={fx} q={q} setQ={setQ} />}
          {tab === "fancy" && <MatchFancy fx={fx} teams={known} fmt={fmt} q={q} setQ={setQ} doc={doc} mode="list" />}
          {tab === "fancy" && <SavedInplay doc={saved} sides={[fx.a, fx.b]} book={doc} />}
          {tab === "fancy" && <SponsorBanner slot="match_fancy" />}
          {tab !== "props" && <SponsorFeed chart slot="match_page" className="pt-snug" />}
              </motion.div>
            </AnimatePresence>
          </AnimatedHeight>
          </div>
        </div>)}
    </div>
  );
}

export function TrendsPage() {
  setTitle("Player trends");
  const { store } = useData();
  const [q, setQ] = useQ();
  const { data } = useFixtures();
  const fxs = (data || []).filter((f) => f.a_ix >= 0 && f.b_ix >= 0 && (f.start.length > 10 ? Date.parse(f.start) > Date.now() - 4 * 36e5 : true)).slice(0, 40);
  const sel = fxs.find((f) => f.id === q.f) || fxs[0];
  const fmt = FORMATS.includes(q.fmt) ? q.fmt : sel ? fmtOf(sel) : "T20";
  const stat = (STATS as any)[q.stat] ? q.stat : "sixes";
  const line = q.line !== undefined && q.line !== "" ? Number(q.line) : 0.5;
  const n = Number(q.n) || 10;
  const grids = useQuery({ queryKey: ["trend-grids", sel?.id, fmt, stat, n], enabled: !!sel, queryFn: async () => Promise.all([[sel.a, sel.a_ix], [sel.b, sel.b_ix]].map(async ([name, i]: any) => ({ name, team: i, g: await collectGrid(store, i, fmt, stat, n) }))) });
  return (
    <div className="flex flex-col gap-stack">
      <Crumbs items={[["Home", "/"], ["Player trends"]]} />
      <PageTitle sub="Strongest recent hit-rate streaks for the players in an upcoming match.">Player trends</PageTitle>
      {sel && <>
        <div className="flex flex-wrap gap-snug">
          <Field label="Fixture"><NativeSelect name="f" value={sel.id} onChange={(event) => setQ({ f: event.target.value })}
            options={fxs.map((f) => [f.id, `${fixtureWhen(f, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}  ${f.a} v ${f.b} (${f.fmt || "T20"})`])} className="max-w-72" /></Field>
          <Field label="Format"><NativeSelect name="fmt" value={fmt} onChange={(event) => setQ({ fmt: event.target.value })}
            options={FORMATS.map((f: string) => [f, f])} /></Field>
        </div>
        <GridFilterBar {...{ stat, line, setQ }} games={n} hit={q.hit || "0.6"} items={STAT_OPTIONS} />
      </>}
      {!sel ? <EmptyState art="match" title="No fixtures to trend" body="No upcoming matches with known teams right now." /> : (
        <div className="flex flex-col gap-snug"><h2 className="text-body font-label">{sel.a} v {sel.b}</h2>
          {grids.data ? <TrendCards grids={grids.data} line={line} minHit={Number(q.hit || 0.6)} stat={stat} /> : <ListSkeleton rows={4} />}
          <Muted>Players whose last {n} {fmt} games for their team cleared {(STATS as any)[stat].label.toLowerCase()} over {line}. Games he did not feature in are excluded.</Muted></div>)}
    </div>
  );
}
void Card;
