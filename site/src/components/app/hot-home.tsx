/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fragment, useEffect, useMemo, useState } from "react";
import { feedSpots } from "@/lib/sponsor";
import { SponsorFeed, useFeedAds } from "@/components/app/sponsor-banner";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { modelSide, sideRate } from "@cricket/engine/props-view.js";
import { sameFixture } from "@cricket/engine/lines.js";
import { liveForFixture, lineNotIn, lineStanding } from "@cricket/engine/live.js";
import { useFancyCards } from "@/hooks/useFancyCards";
import { fixtureState } from "@/hooks/useEngine";
import { useHomeRail } from "@/hooks/useHomeRail";
import { useLiveDoc } from "@/hooks/useLive";
import { useData } from "@/lib/data";
import { EmptyState } from "./empty-state";
import { EMPTY_PHASE } from "./home-phase-bar";
import { MatchChip } from "./fixture-card";
import { OverviewRow } from "./fancy-lines";
import { HomeMixDenseTable } from "./home-mix-table";
import { PropRow, useHotRows } from "./hot-props";
import { PillGroup } from "./pill-group";
import { Section } from "./page";
import { HOME_TOP, mixHomeRows } from "@/lib/hot-lines";
import { fancyRowPath } from "@/lib/fancy-path";
import { lineHomePhase, phaseOf, type HomePhase } from "@/lib/home-phase";
import { HomePropsSkeleton } from "./skeletons";
import { useKept } from "@/lib/use-kept";

type MixItem =
  | { kind: "player"; key: string; live: boolean; edge: number | null; p: number; r: any }
  | { kind: "fancy"; key: string; live: boolean; edge: number | null; p: number; r: any; f: any };

type FxBlock = { f: any; items: MixItem[] };

/**
 * Home below the rail: fixture chips, then Top-`HOME_TOP` interleaved props + fancy.
 * Compact scan list below `lg`; one dense mixed table from `lg` (not separate PropLines / FancyLines).
 * Fixture pages keep full PropLines / FancyLines.
 */
export function HotHome({ phase, onPhase }: { phase?: HomePhase; onPhase?: (p: HomePhase) => void } = {}) {
  const nav = useNavigate();
  const live = useLiveDoc();
  const { identity } = useData();
  const { fixtures } = useHomeRail();
  const [preferSeeds, setPreferSeeds] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    if (!preferSeeds) return;
    const engage = () => setPreferSeeds(false);
    const events = ["scroll", "pointerdown", "keydown"];
    events.forEach((event) => window.addEventListener(event, engage, { passive: true, once: true }));
    return () => events.forEach((event) => window.removeEventListener(event, engage));
  }, [preferSeeds]);
  // Today + tomorrow: home chips include tomorrow's fixtures (e.g. WBBL); scoring only day 0 left those chips fancy-only.
  const today = useHotRows(undefined, undefined, 0, "all", phase, live.data, preferSeeds);
  const tomorrow = useHotRows(undefined, undefined, 1, "all", phase, live.data, preferSeeds);
  const data = useMemo(() => [...(today.data || []), ...(tomorrow.data || [])], [today.data, tomorrow.data]);
  const isLoading = today.isLoading;
  const { cards, ready } = useFancyCards(phase, preferSeeds);
  const matchOf = (r: any) => { const [a, b] = String(r.match).split(/\s+vs\s+/i); return liveForFixture(live.data, { a, b, start: r.start, fmt: r.fmt }); };
  const asLine = (r: any) => ({ pid: r.pid, player: r.name, book_name: r.bookName, team: r.team, stat: r.stat, line: r.line, inn: r.inn });
  const soFarOf = (r: any) => lineStanding(matchOf(r), asLine(r), identity, { stored: r.stored, settled: r.settled });
  const outOf = (r: any) => lineNotIn(matchOf(r), asLine(r), identity);
  const stateOf = (f: any) => fixtureState(f, liveForFixture(live.data, f)?.status);

  const props = useMemo(() => data.map((r) => ({ ...r, ...modelSide(r.l10, r.prior, r.over, r.under) })).filter((r) => r.l10.played >= 6 && !outOf(r) && (!phase || lineHomePhase(r, live.data) === phase)), [data, live.data, identity, phase]);

  const fancyById = useMemo(() => {
    const m = new Map<string, { r: any; f: any }[]>();
    for (const { f, rows } of cards) {
      if (phase && phaseOf(stateOf(f)) !== phase) continue;
      m.set(f.id, rows.filter((r: any) => !r.alt).map((r: any) => ({ r, f })));
    }
    return m;
  }, [cards, live.data, phase]);

  const blocks = useMemo(() => {
    const priced = fixtures.filter((f) => !f.noProps && (!phase || phaseOf(stateOf(f)) === phase));
    const out: FxBlock[] = [];
    for (const f of priced) {
      const liveNow = stateOf(f) === "live";
      const players = props.filter((r) => sameFixture({ match: r.match, start_utc: r.start, fmt: r.fmt }, f));
      const fancy = fancyById.get(f.id) || [];
      const items = mixHomeRows<MixItem>([
        ...players.map((r) => ({ kind: "player" as const, key: `p:${r.idx}:${r.stat}:${r.start}:${r.inn}`, live: liveNow, edge: r.edge ?? null, p: sideRate(r.l10.p, r.side) ?? 0, r })),
        ...fancy.map(({ r, f: fx }) => ({ kind: "fancy" as const, key: `f:${fx.id}:${r.id || r.key}:${r.inn || 0}`, live: liveNow, edge: r.edge ?? null, p: r.played ? r.hits / r.played : 0, r, f: fx })),
      ], HOME_TOP);
      if (items.length) out.push({ f, items });
    }
    return out;
  }, [fixtures, props, fancyById, live.data, phase]);

  const [pick, setPick] = useKept("home-fx", "");
  const sel = blocks.some((b) => b.f.id === pick) ? pick : (blocks[0]?.f.id || "");
  const block = blocks.find((b) => b.f.id === sel) || null;

  const ads = useFeedAds() ? feedSpots(block?.items.length ?? 0, 5, 12) : [];
  const loading = !blocks.length && (isLoading || tomorrow.isLoading || today.scoring || tomorrow.scoring || !ready);
  return (
    <Section title="Props" count={blocks.reduce((n, b) => n + b.items.length, 0)} label="Props" className="gap-stack">
      {loading ? <HomePropsSkeleton /> : blocks.length ? (
        <div className="flex flex-col gap-stack">
          <PillGroup
            layoutId="home-fx"
            label="Fixture"
            value={sel}
            onChange={setPick}
            items={blocks.map(({ f }) => [f.id, <MatchChip key={f.id} f={f} />] as [string, React.ReactNode])}
          />
          {block ? (
            <>
              <ul className="-mx-gutter lg:hidden">
                {block.items.map((item, i) => <Fragment key={item.key}>{item.kind === "player"
                  ? <PropRow r={item.r} win="l10" wl="L10" soFar={soFarOf(item.r)} out={false} hideMatch />
                  : (
                    <li className="border-t border-hairline">
                      <OverviewRow
                        r={item.r}
                        onOpen={() => nav(fancyRowPath(item.f.id, item.r))}
                      />
                    </li>
                  )}
                  {ads.includes(i) ? <li className="px-gutter py-snug"><SponsorFeed slot={`home_feed_${ads.indexOf(i) + 1}`} /></li> : null}
                </Fragment>)}
              </ul>
              <div className="hidden lg:block">
                <HomeMixDenseTable
                  items={block.items}
                  soFarOf={soFarOf}
                  outOf={outOf}
                  onOpenFancy={(item) => nav(fancyRowPath(item.f.id, item.r))}
                />
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <EmptyState
          art={phase === "live" ? "match" : "rows"}
          action={phase && phase !== "pre" && onPhase ? <Button variant="secondary" className="h-control rounded-full px-inset text-callout" onClick={() => onPhase("pre")}>See pre-match</Button> : undefined}
          title={phase ? EMPTY_PHASE[phase].title : "No priced lines yet"}
          body={phase ? EMPTY_PHASE[phase].body : "Player props and fancy for today's fixtures show up here once the books list them."}
        />
      )}
    </Section>
  );
}
