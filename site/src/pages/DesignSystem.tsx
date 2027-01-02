import { DesignDocsShell, DesignHome } from "@/components/design-system/chrome";
import { BrandLoader } from "@/components/app/brand-loader";
import { Logo, type LogoVariant } from "@/components/app/logo";
import { PausedFold } from "@/components/app/paused-fold";
import { InPlayBadge, LineMove } from "@/components/app/live-spot";
import { DocsArticle, slugify, type TocItem } from "@/components/design-system/docs-article";
import { DocPanel, PreviewFrame } from "@/components/design-system/example-stage";
import { Link, useLocation } from "react-router-dom";
import { DesignReference, TypographyReference, referenceSections } from "@/components/design-system/reference";
import { MotionDemos } from "@/components/design-system/motion-demos";
import { RowDensityDemos } from "@/components/design-system/row-density-demos";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeftIcon,
  BookmarkIcon,
  ChartBarIcon,
  InformationCircleIcon,
  MagnifyingGlassIcon,
  StarIcon,
} from "@heroicons/react/24/outline";
import tokens from "@cricket/tokens/tokens.json";
import { LeagueBadge, PlayerFace, TeamBadge, TeamFlag } from "@/components/app/badges";
import { BroadcasterBadge } from "@/components/app/broadcaster-badge";
import { FormChips } from "@/components/app/recent-form";
import { BookTable } from "@/components/app/book-table";
import { ActiveChip, Chip, FilterButton, RowEndLink } from "@/components/app/chip";
import { ChipRow, FilterBar } from "@/components/app/filter-bar";
import { GroundMark } from "@/components/app/ground-mark";
import { SiteFooter } from "@/components/app/site-footer";
import { InsightCard, RangeRow, RateRows, SplitBar } from "@/components/app/insight-cards";
import { EmptyState } from "@/components/app/empty-state";
import { FancyFilters } from "@/components/app/fancy-filters";
import { Field, LiveForm, NativeSelect } from "@/components/app/forms";
import { HeroWash, sideAccent } from "@/components/app/hero-wash";
import { LadderRow, pricedFromBooks } from "@/components/app/line-ladder";
import { MatchInfoRow, MatchScoreboard } from "@/components/app/match-scoreboard";
import { MoveChart, OddsGraph, OddsStrip } from "@/components/app/market-panel";
import { LineTape } from "@/components/app/line-ticker";
import { SPONSOR_COPY } from "@/lib/sponsor-copy";
import { SponsorCard, SponsorMatchCard, SponsorStripBar, SponsorTowerCard } from "@/components/app/sponsor-banner";
import { Note } from "@/components/app/note";
import { BlogCover, BlogDataTable, BlogKeyPoints, BlogReportList, BlogSectionHeading, BlogTipCallout } from "@/components/app/blog-editorial";
import { Card } from "@/components/ui/card";
import { StatusLabel } from "@/components/app/status-label";
import { AnimatedHeight } from "@/components/app/animated-height";
import { ChartBars } from "@/components/app/chart";
import { WinProbPlot } from "@/components/app/win-prob";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CardGrid, Crumbs, DataTable, DetailSplit, Muted, OddsText, PageTitle, Panel, StatGridCards, StatTile, StickyFilterBand, StickyPanel, TABLE_HEAD } from "@/components/app/page";
import { MatchupSplitsDemo } from "@/components/app/matchup-splits";
import { PhaseRecordDemo } from "@/components/app/phase-heat";
import { hotDayCells } from "@/lib/hot-lines";
import { Ball, LiveBoard } from "@/components/app/live-board";
import { DateStrip } from "@/components/app/date-strip";
import { PillGroup } from "@/components/app/pill-group";
import { PillTabs } from "@/components/app/pill-tabs";
import { DateStripSkeleton, RowsSkeleton } from "@/components/app/skeletons";
import { PnlCurve, TipCard, TipsHero, TipsterLabel } from "@/components/app/tip-card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setTitle, syncMeta } from "@/lib/title";
import { cn } from "@/lib/utils";
import { EASE } from "@/lib/motion";
import { InningsChartsPanel, type InnChart } from "@/components/app/innings-charts";
import { StackedBars } from "@/components/app/compare-bars";
import { HitRing, PriceList, StatCell } from "@/components/app/player-panels";
import { GameLog, LiftChart, SplitBars } from "@/components/app/player-charts";
import { DismissalMix } from "@/components/app/viz";
import { HitRateCurve } from "@/components/app/hit-rate-curve";

const BOOK_DEMO = [
  { source: "book_a", over: 1.9, under: 1.95 },
  { source: "book_b", over: 1.85, under: 2.05 },
  { source: "book_c", over: 2.0, under: 1.88 },
];
const LADDER_DEMO = [
  { line: 24.5, books: BOOK_DEMO },
  { line: 25.5, books: [{ source: "book_a", over: 2.1, under: 1.75 }, { source: "book_b", over: 2.05, under: 1.8 }] },
  { line: 26.5, books: [{ source: "book_a", over: 2.4, under: 1.55 }, { source: "book_c", over: 2.35, under: 1.6 }] },
];

/** Synthetic form chart for the catalogue — hit / miss / DNP / void / push. */
const CHART_DEMO = [
  { date: "2026-05-01", opp: "Mumbai Indians", value: 43 },
  { date: "2026-05-05", opp: "Chennai Super Kings", value: 12 },
  { date: "2026-05-09", opp: "Delhi Capitals", value: null },
  { date: "2026-05-13", opp: "Gujarat Titans", value: null, void: true },
  { date: "2026-05-17", opp: "Punjab Kings", value: 28.5 },
  { date: "2026-05-21", opp: "Rajasthan Royals", value: 35 },
  { date: "2026-05-25", opp: "Kolkata Knight Riders", value: 22 },
  { date: "2026-05-29", opp: "Sunrisers Hyderabad", value: 51 },
];

const INNINGS_DEMO: InnChart = {
  i: 0,
  team: "Alpha",
  teamIx: 0,
  bars: [
    { over: 1, runs: 9, cum: 9 }, { over: 2, runs: 12, cum: 21 }, { over: 3, runs: 6, cum: 27 }, { over: 4, runs: 3, cum: 30 },
    { over: 5, runs: 0, cum: 30 }, { over: 6, runs: 0, cum: 30 }, { over: 7, runs: 0, cum: 30 }, { over: 8, runs: 0, cum: 30 },
    { over: 9, runs: 0, cum: 30 }, { over: 10, runs: 0, cum: 30 }, { over: 11, runs: 0, cum: 30 }, { over: 12, runs: 0, cum: 30 },
    { over: 13, runs: 0, cum: 30 }, { over: 14, runs: 0, cum: 30 }, { over: 15, runs: 0, cum: 30 }, { over: 16, runs: 0, cum: 30 },
    { over: 17, runs: 0, cum: 30 }, { over: 18, runs: 0, cum: 30 }, { over: 19, runs: 0, cum: 30 }, { over: 20, runs: 0, cum: 30 },
  ],
  worm: Array.from({ length: 20 }, (_, i) => ({ over: i + 1, runs: [9, 21, 27, 30][Math.min(i, 3)] })),
  marks: [
    { wicket: 1, runs: 10, over: 1.1, exact: true },
    { wicket: 2, runs: 30, over: 4.0, exact: true },
  ],
  exactMarks: true,
  approxMarks: false,
};

const LOGO_VARIANTS: readonly LogoVariant[] = ["full", "mark", "wordmark", "stacked"];
const GROUPS: readonly { title: string; sections: readonly (readonly [string, string])[] }[] = [
  { title: "Foundations", sections: [["type", "Typography"], ["color", "Colour"], ["space", "Space & size"], ["motion", "Motion"]] },
  { title: "Components", sections: [["components", "Overview"], ["buttons", "Buttons"], ["chips", "Chips & tabs"], ["feedback", "Empty & notes"], ["data", "Data & metrics"], ["rows", "Prop & fancy rows"], ["forms", "Forms"], ["icons", "Icons"]] },
  { title: "Reference", sections: referenceSections },
  { title: "Guidance", sections: [["rules", "Usage rules"]] },
] as const;
const productPreviewColors = Object.fromEntries(Object.entries(tokens.color).map(([name, value]) => [`--${name}`, value])) as CSSProperties;

const PAGE_BLURB: Record<string, string> = {
  type: "Satoshi for UI. Barlow Condensed for scoreboard figures.",
  color: "Elevated canvas (#0C0C0E), semantic tokens, and optional entity hero washes.",
  space: "Stack gaps and layout sizes used across web and app.",
  motion: "Curves, springs, and timings used in the product.",
  components: "Browse product components with live previews.",
  buttons: "Actions and status badges for CTAs and metadata.",
  chips: "Filters, segments, and tab twins for scoped choices.",
  feedback: "Empty, loading, and explanatory notes for every list state.",
  data: "Titles, metrics, charts, dense tables, badges, and priced ladders.",
  rows: "PropLines + FancyLines: density=auto on every web page (props dense from 54rem of row width, fancy from lg). App stays compact.",
  tips: "Tipster feed cards and tipster record cards for the Tips tab (web + app twin).",
  forms: "Live filters with disabled and invalid states.",
  icons: "Heroicons jobs used in product chrome.",
  rules: "Hard constraints for contributors.",
  search: "Search tokens, components, screens, and patterns.",
};

const PAGE_WHEN: Record<string, string> = {
  type: "Pick Satoshi for names and UI copy; Barlow Condensed only for scores, odds, hit rates, and label-cap rails.",
  color: "Use semantic tokens (primary, miss, amber, dnp). Canvas is elevated #0C0C0E — never true black. Headers sit on the same canvas (app PageAtmosphere / BlurBar merge). Entity tint is a wash at the top of the page over a near-neutral canvas (HeroWash / EntityHeroWash) — never a fixed screen wash.",
  space: "Space siblings with parent gap tokens; do not add ad-hoc margins between blocks.",
  motion: "Reuse tokens.motion and the selection spring; honour prefers-reduced-motion.",
  buttons: "One primary action per region. Prefer h-control rounded-full for product CTAs. Match / row status marks use StatusLabel tones — never fork LIVE colours at the call site.",
  chips: "Chip / PillGroup for filters; PillTabs when panels switch with the selection.",
  feedback: "Every empty, unknown, or error list uses EmptyState — never a bare spinner or blank panel.",
  data: "StatTile for glances; ChartBars for line history; DataTable + TABLE_HEAD for dense stats; StickyFilterBand + flush header; DetailSplit + StickyPanel + CardGrid for desktop boards; MatchScoreboard + live strip; TeamBadge sizes; LadderRow + BookTable / SideBook for priced lines; Player look-back L5…ALL (app WindowPills hairline twin).",
  rows: "Breakpoint density, not page chrome. PropLines + FancyLines share SCAN_ROW_GRID / ScanFigure.",
  tips: "Reuse TipCard / TipsHero — no page-local tip row forks. Stats framing only (past data, not advice).",
  forms: "LiveForm for filters that apply as you change them; pair Field with NativeSelect or Input.",
  icons: "Heroicons only under components/app, components/ui, and pages — never Lucide.",
  rules: "Follow these before adding a component, page, or token.",
};

const PAGE_SOURCE: Record<string, string> = {
  type: "packages/tokens/tokens.json",
  color: "packages/tokens/tokens.json",
  space: "packages/tokens/tokens.json",
  motion: "packages/tokens/tokens.json",
  buttons: "components/ui/button.tsx · status-label.tsx",
  chips: "components/app/pill-group.tsx",
  feedback: "components/app/empty-state.tsx",
  data: "components/app/page.tsx · chart.tsx · match-scoreboard.tsx · live-board.tsx · badges.tsx · line-ladder.tsx · book-table.tsx",
  rows: "components/design-system/row-density-demos.tsx → hot-props PropLines · fancy-lines FancyLines",
  tips: "components/app/tip-card.tsx · mobile/src/ui/tip-card.tsx",
  forms: "components/app/forms.tsx",
  icons: "@heroicons/react/24/outline",
};

const PAGE_TOC: Record<string, TocItem[]> = {
  type: [
    { id: "satoshi", label: "Satoshi" },
    { id: "barlow-condensed", label: "Barlow Condensed" },
    { id: "type-scale", label: "Type scale" },
  ],
  space: [
    { id: slugify("Spacing scale"), label: "Spacing scale" },
    { id: "layout-sizes", label: "Layout sizes" },
  ],
  motion: [
    { id: slugify("ease-out entrance"), label: "ease-out" },
    { id: slugify("ease-in-out toggle"), label: "ease-in-out" },
    { id: slugify("ease-drawer peek"), label: "ease-drawer" },
    { id: slugify("Selection spring"), label: "Selection spring" },
    { id: "product-timings", label: "Timings" },
  ],
  buttons: [
    { id: slugify("Variants"), label: "Variants" },
    { id: slugify("Loading"), label: "Loading" },
    { id: slugify("Badge"), label: "Badge" },
    { id: slugify("StatusLabel"), label: "StatusLabel" },
    { id: slugify("LineMove"), label: "LineMove" },
  ],
  chips: [
    { id: slugify("Chip + ActiveChip"), label: "Chip" },
    { id: slugify("PillGroup — default"), label: "PillGroup" },
    { id: slugify("PillGroup — segmented"), label: "Segmented" },
    { id: slugify("PillGroup — sub"), label: "Sub" },
    { id: slugify("StatusLabel — marks"), label: "StatusLabel" },
    { id: slugify("Ball chips"), label: "Ball chips" },
    { id: slugify("DateStrip"), label: "DateStrip" },
    { id: slugify("PillTabs"), label: "PillTabs" },
  ],
  feedback: [
    { id: slugify("EmptyState"), label: "EmptyState" },
    { id: slugify("Loading skeleton"), label: "Skeleton" },
    { id: slugify("Unknown / error"), label: "Error" },
    { id: slugify("Note"), label: "Note" },
  ],
  data: [
    { id: slugify("PageTitle + Crumbs"), label: "PageTitle" },
    { id: slugify("SiteFooter"), label: "SiteFooter" },
    { id: slugify("iOS controls"), label: "iOS controls" },
    { id: slugify("StatTile + Panel"), label: "StatTile" },
    { id: slugify("Matchup splits"), label: "Matchup splits" },
    { id: slugify("ChartBars"), label: "ChartBars" },
    { id: slugify("WinProbPlot"), label: "WinProbPlot" },
    { id: `datatable-bleed-${TABLE_HEAD.includes("footnote") ? "table-head" : "head"}`, label: "DataTable" },
    { id: slugify("Manhattan + Worm"), label: "Manhattan + Worm" },
    { id: slugify("StackedBars"), label: "StackedBars" },
    { id: slugify("Player panels"), label: "Player panels" },
    { id: slugify("Player charts"), label: "Player charts" },
    { id: slugify("DismissalMix"), label: "DismissalMix" },
    { id: slugify("Umpire summary strip"), label: "Umpire strip" },
    { id: slugify("HitRateCurve"), label: "HitRateCurve" },
    { id: slugify("StickyFilterBand + flush header"), label: "StickyFilterBand" },
    { id: slugify("DetailSplit + StickyPanel"), label: "DetailSplit" },
    { id: slugify("CardGrid"), label: "CardGrid" },
    { id: slugify("MatchScoreboard"), label: "MatchScoreboard" },
    { id: slugify("MarketPanel"), label: "MarketPanel" },
    { id: slugify("MatchPreview"), label: "MatchPreview" },
    { id: slugify("TeamBadge sizes"), label: "Badges" },
    { id: slugify("BookTable"), label: "BookTable" },
    { id: slugify("LadderRow"), label: "LadderRow" },
  ],
  rows: [
    { id: slugify("Compact — narrow column"), label: "Compact" },
    { id: slugify("Dense — 54rem and up"), label: "Dense" },
    { id: slugify("Settled — compact"), label: "Settled" },
  ],
  tips: [
    { id: slugify("TipCard"), label: "TipCard" },
    { id: slugify("TipsHero"), label: "TipsHero" },
    { id: slugify("PnlCurve"), label: "PnlCurve" },
  ],
  forms: [
    { id: slugify("FilterSheet"), label: "FilterSheet" },
    { id: slugify("LiveForm"), label: "LiveForm" },
    { id: slugify("Disabled"), label: "Disabled" },
    { id: slugify("Invalid"), label: "Invalid" },
  ],
  icons: [{ id: slugify("Heroicons in product code"), label: "Heroicons" }],
  rules: [
    { id: "hard-rules", label: "Hard rules" },
    { id: "changelog", label: "Changelog" },
  ],
};

const WEIGHTS = [
  [`Light · ${tokens.weight["weight-editorial"]}`, "font-editorial"],
  [`Regular · ${tokens.weight["weight-copy"]}`, "font-copy"],
  [`Medium · ${tokens.weight["weight-label"]}`, "font-label"],
  [`Bold · ${tokens.weight["weight-emphasis"]}`, "font-emphasis"],
  [`Black · ${tokens.weight["weight-brand"]}`, "font-display-heavy"],
] as const;

const focusLink = "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const COMPONENT_CARDS: readonly { id: string; title: string; detail: string; preview: ReactNode }[] = [
  { id: "buttons", title: "Buttons", detail: "Primary actions and badges", preview: <Button size="sm">Default</Button> },
  { id: "chips", title: "Chips & tabs", detail: "Filters and segmented controls", preview: <span className="inline-flex h-8 items-center rounded-full bg-primary px-snug text-footnote font-label text-primary-foreground">T20</span> },
  { id: "feedback", title: "Empty & notes", detail: "EmptyState, skeletons, Note", preview: <span className="text-footnote text-muted-foreground">Nothing saved yet</span> },
  { id: "data", title: "Data & metrics", detail: "StatTile, Panel, StickyFilterBand, DetailSplit, CardGrid", preview: <span className="font-condensed text-title tabular-nums text-primary">1.61</span> },
  { id: "rows", title: "Prop & Fancy lines", detail: "Breakpoint auto density", preview: <span className="text-footnote font-label text-muted-foreground">O 24.5 · Edge</span> },
  { id: "tips", title: "Tips feed", detail: "TipCard + record hero", preview: <span className="text-footnote font-label text-muted-foreground">Over 24.5 · Open</span> },
  { id: "forms", title: "Forms", detail: "LiveForm, Field, NativeSelect", preview: <span className="rounded border border-hairline px-snug py-hair text-footnote">Format ▾</span> },
  { id: "icons", title: "Icons", detail: "Heroicons in product jobs", preview: <StarIcon className="size-5" aria-hidden /> },
];

/** Catalogue stage: the OddsStrip under the scoreboard and the Odds graph tab's charts (MarketPanel / MovementPanel twins). */
function MarketPanelStage() {
  const [testSection, setTestSection] = useState("");
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-lg border border-hairline bg-card">
      <OddsStrip markets={{ fav: { abbr: "NAM" }, match: { back: 1.48, lay: 1.5 }, session: { a: "52", b: "53" }, session_overs: "6", lambi: { a: "341", b: "343" }, lambi_overs: "50" }} />
      <div className="border-t border-hairline pt-snug">
        <OddsGraph teams={[{ name: "Italy", abbr: "ITA" }, { name: "Namibia", abbr: "NAM" }]} fallback={["Italy", "Namibia"]} points={[{ t: 0, back: 1.52, lay: 1.54, fav: "NAM" }, { t: 6e5, back: 1.5, lay: 1.52, fav: "NAM" }, { t: 12e5, back: 1.46, lay: 1.48, fav: "NAM" }, { t: 18e5, back: 1.48, lay: 1.5, fav: "NAM" }]} />
        <div className="border-t border-hairline">
          <MoveChart label="Session movement" title="Session 6 ov" decimals={0} series={[
            { id: "low", label: "Lay", tone: "low", points: [{ t: 0, y: 50 }, { t: 6e5, y: 52 }, { t: 12e5, y: 51 }] },
            { id: "high", label: "Back", tone: "high", points: [{ t: 0, y: 51 }, { t: 6e5, y: 53 }, { t: 12e5, y: 52 }] },
          ]} />
        </div>
      </div>
      <div className="border-t border-hairline">
        <p className="label-cap px-gutter pt-snug text-caption text-muted-foreground">Test · 3-way</p>
        <OddsStrip markets={{
          fav: { abbr: "SA-W" },
          match: { back: 20, lay: 21 },
          match3: [
            { id: "home", abbr: "SA-W", name: "South Africa Women", back: 20, lay: 21 },
            { id: "draw", abbr: "DRAW", name: "Draw", back: 2.62, lay: 2.64 },
            { id: "away", abbr: "IND-W", name: "India Women", back: 1.74, lay: 1.75 },
          ],
          session: { a: "0", b: "0" }, session_overs: "65",
        }} />
        <Accordion type="single" collapsible value={testSection} onValueChange={setTestSection} className="min-w-0 border-t border-hairline">
          <AccordionItem value="movement" className="border-0">
            <AccordionTrigger className="min-h-control gap-snug rounded-none bg-background/60 px-gutter py-tight text-callout hover:bg-surface-hover hover:no-underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&>svg]:motion-reduce:transition-none">
              <span className="flex min-w-0 items-center gap-snug">
                <ChartBarIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                {testSection ? "Hide price & runs movement" : "Price & runs movement"}
                <Badge variant="secondary">Beta</Badge>
              </span>
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-0 border-t border-hairline py-0">
              <OddsGraph
                fmt="Test"
                match3={[
                  { id: "home", abbr: "SA-W", name: "South Africa Women", back: 20, lay: 21 },
                  { id: "draw", abbr: "DRAW", name: "Draw", back: 2.62, lay: 2.64 },
                  { id: "away", abbr: "IND-W", name: "India Women", back: 1.74, lay: 1.75 },
                ]}
                teams={[{ name: "South Africa Women", abbr: "SA-W" }, { name: "India Women", abbr: "IND-W" }]}
                fallback={["South Africa Women", "India Women"]}
                points={[
                  { t: 0, back: 2.6, lay: 2.62, fav: "Draw" },
                  { t: 6e5, back: 1.8, lay: 1.82, fav: "IND-W" },
                  { t: 12e5, back: 18, lay: 19, fav: "SA-W" },
                  { t: 18e5, back: 20, lay: 21, fav: "SA-W" },
                ]}
              />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  );
}

function TypeRow({ role, sample, className }: { role: string; sample: string; className: string }) {
  return (
    <div className="grid gap-tight border-b border-hairline py-stack last:border-0 sm:grid-cols-[7rem_1fr] sm:items-baseline">
      <code className="label-cap text-footnote text-muted-foreground">{role}</code>
      <p className={cn("min-w-0 text-foreground", className)}>{sample}</p>
    </div>
  );
}

function SpaceBar({ name, rem }: { name: string; rem: string }) {
  return (
    <div className="flex items-center gap-stack">
      <code className="w-24 shrink-0 text-footnote text-muted-foreground">{name}</code>
      <div className="h-5 rounded-sm bg-primary/40" style={{ width: rem }} />
      <span className="text-footnote text-muted-foreground">{rem}</span>
    </div>
  );
}

function Swatch({ name, value }: { name: string; value: string }) {
  const isColor = value.startsWith("#") || value.startsWith("rgba") || value.startsWith("rgb");
  return (
    <div className="flex min-w-0 flex-col gap-tight overflow-hidden rounded-xl border border-hairline bg-card">
      <div className="aspect-[5/3] w-full" style={isColor ? { background: value } : { background: "var(--surface-raised)" }} aria-hidden />
      <div className="flex flex-col gap-hair px-snug py-tight">
        <span className="truncate text-callout font-label">{name}</span>
        <code className="truncate text-footnote text-muted-foreground">{value}</code>
      </div>
    </div>
  );
}

/**
 * Living design-system catalogue: tokens, type, space, motion, and product
 * component variants. Tool-style shell; noindex; not in the sitemap.
 */
export function DesignSystemPage() {
  setTitle("Design system");
  const reduce = useReducedMotion();
  const [filterPreview, setFilterPreview] = useState(false);
  const [previewWindow, setPreviewWindow] = useState(10);
  const [pill, setPill] = useState("t20");
  const [seg, setSeg] = useState("over");
  const [sub, setSub] = useState("inplay");
  const [day, setDay] = useState("0");
  const [tab, setTab] = useState("log");
  const [chipOn, setChipOn] = useState(true);
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [lineInvalid, setLineInvalid] = useState(false);
  const [ladderLine, setLadderLine] = useState(24.5);

  const { pathname, hash } = useLocation();
  const topics = GROUPS.flatMap(({ title, sections }) => Array.from(sections).map(([id, label]) => ({ id, label, group: title })));
  const topicPath = (id: string) => `/docs/${id}`;
  const legacy = pathname === "/" && topics.some((topic) => "#" + topic.id === hash);
  const current = topics.find((topic) => legacy ? "#" + topic.id === hash : topicPath(topic.id) === pathname);
  const index = current ? topics.indexOf(current) : -1;
  const search = pathname === "/search";
  const home = pathname === "/" && !current;
  const notFound = !home && !search && !current;
  const heading = current?.label ?? (search ? "Search" : home ? "Design system" : "Page not found");
  const blurb = current ? PAGE_BLURB[current.id] : search ? PAGE_BLURB.search : undefined;
  setTitle(heading);

  useEffect(() => {
    syncMeta("/design-system", pathname);
    if (hash && !legacy) document.getElementById(hash.slice(1))?.scrollIntoView?.();
    else window.scrollTo?.(0, 0);
  }, [pathname, hash, legacy]);

  const colors = Object.entries(tokens.color).filter(([, v]) => typeof v === "string" && (String(v).startsWith("#") || String(v).startsWith("rgba")));
  const spaces = Object.entries(tokens.space);
  const sizes = Object.entries(tokens.size).filter(([k]) => ["control", "gutter", "row-min", "card-radius", "chip-radius", "header-h", "touch"].includes(k));

  const tableBleedId = `datatable-bleed-${TABLE_HEAD.includes("footnote") ? "table-head" : "head"}`;

  const demos: Record<string, ReactNode> = {
    type: (
      <>
        <div className="grid gap-stack xl:grid-cols-2">
          <DocPanel id="satoshi" title="Satoshi">
            <p className="mb-stack text-callout text-muted-foreground">Regular for UI copy. Medium for controls. Bold for page titles.</p>
            <div>{WEIGHTS.map(([weight, style]) => <TypeRow key={weight} role={weight} sample="Cricket fixtures" className={cn("text-title", style)} />)}</div>
          </DocPanel>
          <DocPanel id="barlow-condensed" title="Barlow Condensed">
            <p className="mb-stack text-callout text-muted-foreground">Light for tabular figures. Medium for caps. Bold for key scores.</p>
            <div>{WEIGHTS.filter(([weight]) => !weight.startsWith("Regular")).map(([weight, style]) => <TypeRow key={weight} role={weight} sample="172/4 · 18.2 overs" className={cn("font-condensed text-metric tabular-nums", style)} />)}</div>
          </DocPanel>
        </div>
        <TypographyReference />
        <DocPanel id="type-scale" title="Type scale">
          <TypeRow role="display" sample="Harry Brook" className="text-display font-emphasis tracking-tight" />
          <TypeRow role="title" sample="Player props" className="text-title font-label tracking-tight" />
          <TypeRow role="body" sample="Hit rates over the listed line, last ten games." className="text-body" />
          <TypeRow role="callout" sample="Void when in the XI but did not bat." className="text-callout text-muted-foreground" />
          <TypeRow role="footnote" sample="n 24 · median 42 · fair 1.85" className="text-footnote text-muted-foreground" />
          <TypeRow role="caption" sample="label-cap uppercase" className="label-cap text-caption text-muted-foreground" />
          <TypeRow role="stat" sample="1.92" className="text-stat font-label tabular-nums" />
          <TypeRow role="metric" sample="O 24.5" className="text-metric font-condensed tabular-nums" />
          <TypeRow role="num-cond" sample="67 · 4/12 · fair 1.48" className="font-condensed text-title tabular-nums text-primary" />
        </DocPanel>
      </>
    ),

    color: (
      <>
        <Muted>Prefer primary for positive / selected, miss for under, amber for push / caution. Canvas is elevated dark — never true black.</Muted>
        <div className="grid grid-cols-2 gap-snug sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {colors.map(([name, value]) => <Swatch key={name} name={name} value={String(value)} />)}
        </div>
        <PreviewFrame title="Logo" description="Four variants of one drawing. full: headers. mark: icons and tight spots. wordmark: where the icon is already there. stacked: splash and square layouts. Size by height." source="components/app/logo.tsx · engine/logo.js · mobile ui/brand.tsx">
          <div className="grid w-full gap-group sm:grid-cols-2">
            {LOGO_VARIANTS.map((v) => (
              <div key={v} className="grid justify-items-center gap-snug">
                <Logo variant={v} className={v === "stacked" ? "h-24" : v === "wordmark" ? "h-7" : "h-10"} />
                <code className="text-footnote text-muted-foreground">{v}</code>
              </div>
            ))}
          </div>
        </PreviewFrame>
        <PreviewFrame title="InsightCard" description="Team and ground pages: one question a card. SplitBar for two shares of a whole, RateRows for separate rates, RangeRow for a usual range with its average.">
          <div className="grid w-full gap-stack sm:grid-cols-3">
            <InsightCard title="Who wins here" aside="Example"><SplitBar a={{ label: "Batting first", pct: 46 }} b={{ label: "Chasing", pct: 54 }} /></InsightCard>
            <InsightCard title="Won batting first or chasing" aside="Example"><RateRows rows={[{ label: "Batting first", pct: 43, sub: "3 of 7" }, { label: "Chasing", pct: 77, sub: "10 of 13" }]} /></InsightCard>
            <InsightCard title="Runs an innings" aside="Example"><RangeRow label="1st innings" low={110} high={184} avg={150} max={200} /></InsightCard>
          </div>
        </PreviewFrame>
        <PreviewFrame title="GroundMark · RowEndLink" description="Our own ground picture (the ground page's crest); and the one extra link of a page, at the end of its pill row.">
          <div className="flex items-center gap-stack"><GroundMark /><RowEndLink to="/competitions" label="All competitions">See all</RowEndLink></div>
        </PreviewFrame>
        <PreviewFrame title="HeroWash" description="Hero-bound wash in document flow (app EntityHeroWash twin). Scrolls away with identity — not a fixed screen wash. Player / team heroes only. Sticky app chrome: BlurBar merge clear at rest, useChromeScrim solid elevated after scroll (fixture + player). Unknown sides soft-brand." source="components/app/hero-wash.tsx · engine/entity-accents.js · mobile ui/blur-bar.tsx" canvasClassName="items-stretch bg-background p-0">
          <div className="grid w-full gap-stack sm:grid-cols-2">
            <HeroWash accent={sideAccent("India")} className="overflow-hidden rounded-[var(--card-radius)] border border-hairline">
              <div className="px-inset py-group"><p className="text-title font-emphasis">India</p><p className="text-callout text-muted-foreground">Curated side accent</p></div>
            </HeroWash>
            <HeroWash accent={null} className="overflow-hidden rounded-[var(--card-radius)] border border-hairline">
              <div className="px-inset py-group"><p className="text-title font-emphasis">Unknown XI</p><p className="text-callout text-muted-foreground">Brand primary wash</p></div>
            </HeroWash>
          </div>
        </PreviewFrame>
      </>
    ),

    space: (
      <>
        <PreviewFrame title="Spacing scale" description="Parent flex/grid gap — do not margin blocks yourself." source="tokens.space">
          <div className="flex w-full flex-col gap-snug">
            {spaces.map(([name, rem]) => <SpaceBar key={name} name={name.replace("space-", "")} rem={String(rem)} />)}
          </div>
        </PreviewFrame>
        <DocPanel id="layout-sizes" title="Layout sizes">
          <div className="grid grid-cols-2 gap-snug sm:grid-cols-3">
            {sizes.map(([k, v]) => (
              <div key={k} className="grid gap-hair rounded-md border border-hairline px-inset py-snug">
                <code className="text-footnote text-muted-foreground">{k}</code>
                <p className="text-callout font-label">{String(v)}</p>
              </div>
            ))}
          </div>
        </DocPanel>
      </>
    ),

    motion: <MotionDemos />,

    components: (
      <div className="grid gap-snug sm:grid-cols-2 xl:grid-cols-3">
        {COMPONENT_CARDS.map(({ id, title, detail, preview }) => (
          <Link key={id} to={topicPath(id)} className={cn("group grid overflow-hidden rounded-xl border border-hairline bg-card hover:border-primary/40 hover:bg-surface", focusLink)}>
            <div className="grid min-h-28 place-items-center border-b border-hairline bg-muted/50 p-inset">{preview}</div>
            <span className="grid gap-hair p-inset">
              <span className="text-title font-emphasis">{title}</span>
              <span className="text-callout text-muted-foreground">{detail}</span>
            </span>
          </Link>
        ))}
      </div>
    ),

    buttons: (
      <>
        <PreviewFrame title="Variants" description="Product CTAs often use h-control rounded-full." source="components/ui/button.tsx">
          <Button>Default</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
          <Button variant="secondary" className="h-control rounded-full">Pill control</Button>
        </PreviewFrame>
        <PreviewFrame title="Loading" description="Caller-managed: disable and change the label while the request runs.">
          <Button type="button" disabled={loadingBtn} onClick={() => { setLoadingBtn(true); window.setTimeout(() => setLoadingBtn(false), 1200); }}>
            {loadingBtn ? "Saving…" : "Save filter"}
          </Button>
        </PreviewFrame>
        <PreviewFrame title="Badge" description="Status chips, one size: pending = open / not decided yet, hit = won, miss = lost or in play, outline = neutral, secondary = metadata (push, void, text only)." source="components/ui/badge.tsx">
          <Badge>Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="destructive">Destructive</Badge>
          <Badge variant="miss">In play line</Badge>
          <Badge variant="hit">Hit</Badge>
          <Badge variant="pending">Open</Badge>
        </PreviewFrame>
        <PreviewFrame title="LineTape" description="The tape under the header on Fixtures, Player props and Fancy: live match odds (red dot), then moved lines and moved prices, newest first; green up, red down. It stops under the pointer, on focus and with its button; a row to scroll with reduced motion. Example moves here.">
          <div className="w-full min-w-0"><LineTape hrefOf={() => "/props"} moves={[{ what: "odds" as const, t: "line" as const, player: "Home", match: "Home v Away", start_utc: "", from: 2.01, to: 1.71 }, { what: "price" as const, t: "line" as const, player: "F Bowler", stat: "wickets", line: 1.5, match: "Home v Away", start_utc: "", from: 1.67, to: 1.83 }, ...[["A Batter", 23.5, 20.5], ["B Opener", 21.5, 22.5], ["C Keeper", 28.5, 24.5], ["D Finisher", 16.5, 17.5], ["E Captain", 26.5, 29.5]].map(([player, from, to]) => ({ what: "line" as const, t: "line" as const, player: player as string, stat: "runs", match: "Home v Away", start_utc: "", from: from as number, to: to as number }))]} /></div>
        </PreviewFrame>
        <PreviewFrame title="LineMove" description="A book moved a pre-match line (amber, arrow = direction, 'was' = the line it left). Beside the name on prop and fancy rows; LineMovesStrip lists a match's moves above its tabs." source="components/app/live-spot.tsx">
          <div className="flex flex-wrap items-center gap-snug">
            <LineMove from={16.5} line={17.5} />
            <LineMove from={4.5} line={3.5} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="StatusLabel" description="Match / row status: tone (live · inPlay · session · muted) × surface (pill · plain · dot). LIVE pill = match live. InPlayBadge copy = In play line (line/odds). Prop rows skip per-player Live." source="components/app/status-label.tsx">
          <div className="flex flex-col gap-stack">
            <div className="flex flex-wrap items-center gap-snug">
              <StatusLabel tone="live" surface="soft" />
              <StatusLabel tone="session" surface="soft">Stumps</StatusLabel>
              <StatusLabel tone="muted" surface="soft">Final</StatusLabel>
              <StatusLabel tone="muted" surface="soft">Started</StatusLabel>
            </div>
            <div className="flex flex-wrap items-center gap-snug">
              <StatusLabel tone="live" surface="dot" />
              <StatusLabel tone="live" surface="plain" />
              <StatusLabel tone="inPlay" surface="plain" />
              <StatusLabel tone="session" surface="plain">Rain delay</StatusLabel>
              <StatusLabel tone="session" surface="plain">Toss delay</StatusLabel>
              <StatusLabel tone="muted" surface="plain">Upcoming</StatusLabel>
            </div>
          </div>
        </PreviewFrame>
      </>
    ),

    chips: (
      <>
        <PreviewFrame title="Chip + ActiveChip" description="Single selectable filter; dismissible applied filter." source="components/app/chip.tsx">
          <Chip on={chipOn} onClick={() => setChipOn((v) => !v)}>Runs</Chip>
          <Chip on={!chipOn} onClick={() => setChipOn((v) => !v)}>Wickets</Chip>
          <ActiveChip label="Format" value="T20" onRemove={() => undefined} />
        </PreviewFrame>
        <PreviewFrame title="FilterBar + ChipRow" description="The control rows of every page: gutter, gaps, the button at the right and the applied filters are set here, never by the page. sticky puts it in the band under the header." source="components/app/filter-bar.tsx" canvasClassName="items-stretch">
          <div className="w-full overflow-hidden px-gutter">
            <FilterBar active={[{ key: "g", label: "Gender", value: "Men", onRemove: () => undefined }]} onClear={() => undefined}>
              <ChipRow end={<FilterButton count={1} onClick={() => undefined} />}>
                <PillGroup chips layoutId="ds-bar" label="Format" value={pill} onChange={setPill} items={[["t20", "T20"], ["odi", "ODI"], ["test", "Test"]]} />
              </ChipRow>
            </FilterBar>
          </div>
        </PreviewFrame>
        <PreviewFrame title="PillGroup — default" description="Parent filters; selected = primary fill." source="components/app/pill-group.tsx">
          <PillGroup layoutId="ds-pill" label="Format" value={pill} onChange={setPill} items={[["t20", "T20"], ["odi", "ODI"], ["test", "Test"]]} />
        </PreviewFrame>
        <PreviewFrame title="PillGroup — segmented" description="Raised thumb in a track (Over / Under).">
          <PillGroup segmented layoutId="ds-seg" label="Side" value={seg} onChange={setSeg} items={[["over", "Over"], ["under", "Under"]]} />
        </PreviewFrame>
        <PreviewFrame title="PillGroup — sub" description="Grey track, raised thumb: section and phase switches. Fixture Props / Match Fancy use this for Pre-match | In-play (`linePhase`); on the In-play tab the In play line badge is hidden (Suspended still shows)." canvasClassName="items-end bg-background">
          <div className="w-full border-b border-hairline">
            <PillGroup sub layoutId="ds-sub" label="Line phase" value={sub} onChange={setSub} items={[["inplay", "In-play"], ["pre", "Pre-match"]]} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="PausedFold" description="In-play rows no book has offered for 2 minutes, folded under the open ones (Props, Match Fancy; web and app). Before that the row keeps its dimmed price and its age." source="components/app/paused-fold.tsx" canvasClassName="items-stretch">
          <div className="flex w-full flex-col gap-snug">
            <div className="flex items-center justify-center gap-snug"><InPlayBadge held heldAt={new Date().toISOString()} /><InPlayBadge held /></div>
            <PausedFold count={3}><p className="text-center text-footnote text-muted-foreground">The paused rows show here.</p></PausedFold>
          </div>
        </PreviewFrame>
        <PreviewFrame title="StatusLabel — marks" description="The one status recipe: tone = meaning, surface = how it is drawn. Every LIVE / In play line / session / VOID / Not in XI / Hit / Miss mark is this component." source="components/app/status-label.tsx" canvasClassName="items-stretch">
          <div className="grid w-full gap-snug">
            {([
              ["plain", [["live", "Live"], ["inPlay", "In play line"], ["session", "Stumps"], ["muted", "Final"], ["hit", "Hit"], ["miss", "Miss"]]],
              ["soft", [["live", "LIVE"], ["inPlay", "In play line"], ["session", "DRINKS"], ["pending", "Open"], ["hit", "Won"], ["miss", "Lost"], ["muted", "Final"]]],
              ["outline", [["void", "VOID"], ["muted", "Not in XI"]]],
              ["dot", [["live", "Live"]]],
            ] as const).map(([surface, tones]) => (
              <div key={surface} className="flex flex-wrap items-center gap-snug">
                <span className="w-14 shrink-0 text-footnote text-muted-foreground">{surface}</span>
                {tones.map(([tone, text]) => <StatusLabel key={tone + text} tone={tone as never} surface={surface as never}>{text}</StatusLabel>)}
              </div>
            ))}
          </div>
        </PreviewFrame>
        <PreviewFrame title="Ball chips" description="Ball by ball, coloured by what happened (engine ballKind): dot, runs, four, six, wicket, wide / no-ball (amber), bye / leg bye, penalty, retired. Wides and no-balls do not use a ball of the over." source="components/app/live-board.tsx · packages/engine/live.js">
          <div className="grid w-full gap-snug">
            {([
              ["Runs", ["0", "1", "2", "3", "5"]],
              ["Boundaries", ["4", "6"]],
              ["Wicket", ["W", "1W", "NB+W"]],
              ["Wide / no-ball", ["WD", "5WD", "NB", "5NB", "7NB"]],
              ["Byes", ["B", "4B", "1LB", "4LB"]],
              ["Other", ["5PEN", "RET", "DB"]],
            ] as const).map(([name, balls]) => (
              <div key={name} className="flex flex-wrap items-center gap-snug">
                <span className="w-24 shrink-0 text-footnote text-muted-foreground">{name}</span>
                <span className="flex flex-wrap items-center gap-hair">{balls.map((b) => <Ball key={b} b={b} />)}</span>
              </div>
            ))}
          </div>
        </PreviewFrame>
        <PreviewFrame title="DateStrip" description="Day filter on Props and Fancy: weekday over two-digit date, selected = primary pill behind the number + underline on the row hairline." source="components/app/date-strip.tsx" canvasClassName="items-end bg-background">
          <div className="w-full px-gutter"><DateStrip layoutId="ds-day" label="Day" value={day} onChange={setDay} cells={hotDayCells()} /></div>
        </PreviewFrame>
        <PreviewFrame title="PillTabs" description="Section tabs: PillGroup sub over TabsContent panels. filters takes the page's sticky FilterBar." source="components/app/pill-tabs.tsx">
          <PillTabs layoutId="ds-tabs" value={tab} onChange={setTab} tabs={[["log", "Game log"], ["splits", "Splits"], ["hits", "When it hits"]]}>
            <p className="text-callout text-muted-foreground">Active panel: {tab}</p>
          </PillTabs>
        </PreviewFrame>
      </>
    ),

    feedback: (
      <>
        <PreviewFrame title="EmptyState" description="Every empty / unknown / error list." canvasClassName="items-stretch" source="components/app/empty-state.tsx">
          <div className="grid w-full gap-stack md:grid-cols-2">
            <EmptyState title="Nothing saved yet" body="Tap the star on a prop, player or team." action={<Button variant="secondary" className="h-control rounded-full">Browse props</Button>} />
            <EmptyState compact title="No matches" body="Try another format or gender filter." />
          </div>
        </PreviewFrame>
        <PreviewFrame title="BrandLoader" description="The product's own loader. Home on desktop while it is being prepared: the start page, then the props list." source="components/app/brand-loader.tsx · mobile ui/brand-loader.tsx">
          <BrandLoader />
        </PreviewFrame>
        <PreviewFrame title="Loading skeleton" description="Page-shaped placeholders — never a bare spinner on product lists." canvasClassName="items-stretch">
          <div className="w-full px-gutter"><DateStripSkeleton /><RowsSkeleton rows={3} /></div>
        </PreviewFrame>
        <PreviewFrame title="Unknown / error" description="Same EmptyState job with a retry action.">
          <EmptyState compact title="Couldn’t load props" body="Check the connection and try again." action={<Button type="button" variant="secondary" size="sm">Retry</Button>} />
        </PreviewFrame>
        <PreviewFrame title="SponsorBanner" description="A direct sponsor, in the sponsor’s own colours and type (scoped to its CSS file, never product tokens). Always marked Sponsored · 18+ with the risk. The message changes on every page; the strips below show all of them. Draws nothing where the viewer cannot sign up." canvasClassName="items-stretch" source="components/app/sponsor-banner.tsx">
          <SponsorCard slot="design_system" copy={SPONSOR_COPY[0]} look="orange" />
          <SponsorCard slot="design_system" copy={SPONSOR_COPY[2]} look="dark" />
          <div className="w-(--fixture-card)"><SponsorMatchCard slot="design_system" copy={SPONSOR_COPY[4]} look="orange" /></div>
          <div className="w-(--fixture-card)"><SponsorMatchCard slot="design_system" copy={SPONSOR_COPY[6]} look="dark" chart /></div>
          <div className="h-200 w-58"><SponsorTowerCard slot="design_system" copy={SPONSOR_COPY[7]} /></div>
          {SPONSOR_COPY.map((c) => <div key={c.id} className="w-80 max-w-full"><SponsorStripBar slot="design_system" copy={c} /></div>)}
        </PreviewFrame>
        <PreviewFrame title="Note" description="How numbers are worked out — not warnings." source="components/app/note.tsx">
          <Note title="Reading tip" items={["Fair price is 1 ÷ historical hit rate.", "Void and DNP rules stay intact across formats."]} />
        </PreviewFrame>
      </>
    ),

    data: (
      <>
        <PreviewFrame title="Blog editorial" description="Product dark tokens, article cards, tip callouts and one supporting table in report stories." source="components/app/blog-editorial.tsx · components/ui/card.tsx · components/ui/table.tsx" canvasClassName="items-stretch bg-background">
          <div className="journal w-full max-w-2xl p-4" style={productPreviewColors}>
            <BlogSectionHeading title="Tipster reports" detail="Updated with results" />
            <Card className="gap-0 overflow-hidden rounded-md py-0 shadow-none">
              <BlogCover src="/blog/covers/tipster-week.webp" alt="Weekly tipster report cover" />
              <div className="p-inset"><p className="journal-kicker">Tipster reports</p><h3 className="text-title font-emphasis">Weekly tipster report</h3></div>
            </Card>
            <BlogReportList items={[{ href: "/blog", title: "Weekly tipster report: 14–20 Dec 2026" }]} />
            <div className="journal-prose mt-4"><BlogKeyPoints items={["Wickets in hand change the shape of a chase.", "Compare the target with the overs still available."]} />
              <BlogTipCallout meta="Open · The Fancy Desk · Example match" title="Batter over 24.5 runs" detail="Posted at a listed decimal price of 2.00. The outcome has not been graded." note="The batter is expected to open." />
              <BlogDataTable head={["Day", "Story focus"]} rows={[["Monday", "Opening calls"], ["Tuesday", "Results and form"]]} />
            </div>
          </div>
        </PreviewFrame>
        <PreviewFrame title="PageTitle + Crumbs" description="Drill-in hierarchy on desktop." source="components/app/page.tsx" canvasClassName="items-stretch bg-background">
          <div className="grid w-full gap-snug">
            <Crumbs items={[["Examples"], ["Example"]]} />
            <PageTitle sub="Supporting line in callout muted.">Example page title</PageTitle>
          </div>
        </PreviewFrame>
        <PreviewFrame title="SiteFooter" description="The foot of every page: name and contact, the pages the sidebar and dock do not list (FOOTER_NAV), then what the site is. The blog passes its own columns." source="components/app/site-footer.tsx · components/layout/nav.ts" canvasClassName="items-stretch bg-background p-0 sm:p-0">
          <div className="w-full"><SiteFooter /></div>
        </PreviewFrame>
        <PreviewFrame title="iOS controls" description="Large Title, filled / tinted / plain buttons (44 pt, press scale), segmented control, filled field, switch, opaque overlay surface. Web surfaces never blur what is behind them." source="components/ui/*" canvasClassName="items-stretch bg-background">
          <div className="grid w-full gap-stack">
            <h2 className="large-title">Large Title</h2>
            <div className="flex flex-wrap items-center gap-snug">
              <Button>Filled</Button><Button variant="outline">Tinted</Button><Button variant="secondary">Gray</Button><Button variant="ghost">Plain</Button><Button variant="destructive">Destructive</Button>
            </div>
            <Tabs defaultValue="a"><TabsList className="w-full"><TabsTrigger value="a">In play</TabsTrigger><TabsTrigger value="b">Pre-match</TabsTrigger><TabsTrigger value="c">Completed</TabsTrigger></TabsList></Tabs>
            <Input placeholder="Filled field" aria-label="Filled field" />
            <div className="flex items-center gap-snug"><Switch defaultChecked aria-label="On" /><Switch aria-label="Off" /></div>
            <div className="overlay-surface rounded-2xl p-stack text-callout">Overlay surface: one opaque popover tone for menus, dialogs, sheets and toasts. No backdrop blur on the web.</div>
          </div>
        </PreviewFrame>
        <PreviewFrame title="StatTile + Panel" description="Glance figures and titled reference blocks." canvasClassName="items-stretch">
          <div className="grid w-full gap-stack">
            <StatGridCards>
              <StatTile k="Hit rate" v="62%" s="last 10" />
              <StatTile k="Fair" v={<OddsText>1.61</OddsText>} s="1 ÷ hit rate" />
              <StatTile k="Line" v="O 24.5" s="best book 1.90" />
            </StatGridCards>
            <Panel title="Panel"><Muted>Not for bleed stats tables.</Muted></Panel>
          </div>
        </PreviewFrame>
        <PreviewFrame title="Matchup splits" description="Batter vs pace/spin and bowler vs LHB/RHB as CompareBars facing each other (each bar measured against its own row), then the named records with the dot and boundary shares behind a row tap. Style/hand from player profiles — not ball-tracking." source="components/app/matchup-splits.tsx · engine/matchups.js" canvasClassName="items-stretch">
          <div className="w-full min-w-0">
            <MatchupSplitsDemo />
          </div>
        </PreviewFrame>
        <PreviewFrame title="Phase record" description="A player's powerplay / middle / death figures as CompareBars, batting and bowling, with innings per phase and how many innings the ball-by-ball covers. Player page, web and app." canvasClassName="items-stretch">
          <div className="w-full min-w-0">
            <PhaseRecordDemo />
          </div>
        </PreviewFrame>
        <PreviewFrame title="ChartBars" description="Last fixtures vs a line — hit / miss / push / DNP / void. Fancy ValueBars width recipe (flex-1, no y-axis ticks); line badge on the right. Player + ResultView." canvasClassName="items-stretch bg-card" source="components/app/chart.tsx">
          <div className="w-full min-w-0 py-snug">
            <ChartBars entries={CHART_DEMO} line={28.5} side="over" height={220} animateKey="ds-chart" label="Runs over 28.5" />
          </div>
        </PreviewFrame>
        <PreviewFrame title="WinProbPlot" description="Chase win-probability from matches.json ov/fow/tg via the backtested RRR heuristic (docs/WIN_PROB_BACKTEST.md). Fixture Ground tab. Missing target/tape → EmptyState, never zeros. App twin: ui/win-prob." canvasClassName="items-stretch bg-card" source="components/app/win-prob.tsx · engine/chase-state.js">
          <div className="w-full min-w-0 py-snug">
            <WinProbPlot
              label="Demo chase win probability"
              series={[
                { over: 1, p: 0.42 }, { over: 4, p: 0.48 }, { over: 8, p: 0.55 },
                { over: 12, p: 0.61 }, { over: 16, p: 0.58 }, { over: 20, p: 0.72 },
              ]}
            />
          </div>
        </PreviewFrame>
        <PreviewFrame
          id={tableBleedId}
          title={`DataTable bleed (${TABLE_HEAD.includes("footnote") ? "TABLE_HEAD" : "head"})`}
          description="Dense stats: phone edge bleed, label-cap + footnote headers. Product uses TABLE_BLEED (-mx-gutter)."
          canvasClassName="items-stretch bg-background"
          source="components/app/page.tsx"
        >
          <div className="w-full min-w-0">
            <DataTable bleed columns={["Line", "Over", "Fair", "Under"]} rows={[["24.5", "1.90", "1.61", "1.95"], ["25.5", "2.10", "1.85", "1.75"], ["26.5", "2.40", "2.05", "1.55"]]} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="Manhattan + Worm" description="Innings over tape from matches.json ov / fow / fowb. Manhattan = runs per completed over; worm = cumulative with exact wicket markers when fowb is present (else approximate and labelled). Fixture Innings tab; empty tape uses EmptyState, never zeros. App twin: ui/innings-charts." canvasClassName="items-stretch bg-card" source="components/app/innings-charts.tsx · engine/innings-charts.js">
          <div className="w-full min-w-0 py-snug">
            <InningsChartsPanel chart={INNINGS_DEMO} />
          </div>
        </PreviewFrame>

        <PreviewFrame title="Player charts" description="Average by split against the line, lift of other props, and the game log; each draws itself once on screen." canvasClassName="items-stretch bg-background" source="components/app/player-charts.tsx">
          <div className="grid w-full max-w-md gap-section">
            <SplitBars line={22.5} at={22.5} splits={{ venue_type: [{ label: "home", n: 12, mean: 28.4, pOver: 0.58 }, { label: "away", n: 9, mean: 19.1, pOver: 0.33 }] }} />
            <LiftChart title="When it hits" note="Hollow: usual rate. Solid: in those games." rows={[{ label: "Fours", line: 2.5, base: 0.41, cond: 0.78, lift: 0.37 }]} />
            <GameLog line={22.5} side="over" onOpen={() => {}} entries={[{ opp: "Auckland", date: "2026-12-27", value: 63 }, { opp: "Central Stags", date: "2026-12-30", value: 3 }]} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="Player panels" description="The player page's figure cell, cleared-of-played ring and price list." canvasClassName="items-stretch bg-background" source="components/app/player-panels.tsx">
          <div className="grid w-full max-w-md gap-stack">
            <div className="flex items-start gap-snug">
              <div className="grid flex-1 grid-cols-2 gap-snug"><StatCell label="L10 avg" value="24.8" /><StatCell label="Fair price" value="1.67" /></div>
              <HitRing hits={6} played={10} tone="var(--primary)" onOpen={() => {}} />
            </div>
            <PriceList line={22.5} onPick={() => {}} rows={[{ source: "bet365", line: 22.5, over: 1.85, under: 1.85 }, { source: "bet365", line: 23.5, over: 1.9, under: 1.9 }]} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="StackedBars" description="One bar per row split into its parts, the total at its end; all rows share one scale and the parts are shades of ink, never hit / miss colours. Player and squad runs by phase." canvasClassName="items-stretch bg-background" source="components/app/compare-bars.tsx">
          <div className="w-full min-w-0 py-snug">
            <StackedBars
              title="Phase runs"
              series={["PP", "Middle", "Death"]}
              rows={[
                { label: "Auckland", note: "27/12", values: [52, 11, null] },
                { label: "Lancashire", note: "26/06", values: [9, 25, 15] },
                { label: "Central Stags", note: "30/12", values: [null, 3, null] },
              ]}
            />
          </div>
        </PreviewFrame>

        <PreviewFrame title="DismissalMix" description="Batter how-out (or bowler-credited kinds) from bat.k / bowl.kd. Donut when three or more slices, bars otherwise; k=-1 is not recorded, never guessed. Player page (web + app). Maths in engine/how-out.js." canvasClassName="items-stretch bg-card" source="components/app/viz.tsx · engine/how-out.js">
          <div className="flex w-full flex-wrap items-start gap-section py-snug">
            <DismissalMix caption="How out" profile={{ n: 20, buckets: [{ key: "caught", n: 9 }, { key: "bowled", n: 5 }, { key: "lbw", n: 3 }, { key: "not out", n: 3 }] }} />
            <DismissalMix caption="How out" profile={{ n: 8, buckets: [{ key: "caught", n: 5 }, { key: "bowled", n: 3 }] }} />
            <DismissalMix caption="How out" profile={{ n: 4, unknown: 4, buckets: [{ key: "not recorded", n: 4 }] }} />
          </div>
        </PreviewFrame>

        <PreviewFrame title="Umpire summary strip" description="On-field rates for an umpire page: matches, LBW share, wides per 100, reviews sample. DRS rates stay empty (–) when the format has no reviews — never a fake 0%." source="pages/Umpire.tsx · packages/engine/umpires.js" canvasClassName="items-stretch">
          <div className="grid w-full gap-stack">
            <StatGridCards>
              <StatTile k="Matches" v="84" s="on-field · T20" />
              <StatTile k="LBW share" v="18.2%" s="of bowler wickets" />
              <StatTile k="Wides / 100" v="3.4" s="legal balls" />
              <StatTile k="Reviews" v="12" s="DRS sample" />
            </StatGridCards>
            <EmptyState compact title="No DRS sample in this format" body="Reviews only appear in T20, ODI and Test. Formats without reviews hide rates." />
          </div>
        </PreviewFrame>

        <PreviewFrame title="HitRateCurve" description="Hit rate at each half-line from the same ChartBars entries (engine hitRateCurve). Exact rates, 0–100% axis, no smoothing. Tap a point to pick that line. Player + ResultView; app twin ui/hit-rate-curve." canvasClassName="items-stretch bg-card" source="components/app/hit-rate-curve.tsx · engine/windows.js">
          <div className="w-full min-w-0 py-snug">
            <HitRateCurve entries={CHART_DEMO} line={28.5} side="over" label="Runs hit rate by line" />
          </div>
        </PreviewFrame>

        <PreviewFrame title="StickyFilterBand + flush header" description="Sticky chip/filter band under the shell header. When the band is the first surface under the bar, pair with useHeaderFlush(true) so the top bar uses bg-card and drops its hairline (Player, Match Fancy detail, Ground, Fixture tabs). Tab pages put their title in the shell via TabTitle (app AppHeader twin); /props does not flush." source="components/app/page.tsx + lib/header-slot.tsx" canvasClassName="items-stretch bg-background">
          <div className="w-full overflow-hidden rounded-lg border border-hairline">
            <div className="flex h-12 items-center gap-snug bg-card px-gutter text-callout font-label">Flush header (bg-card)</div>
            <StickyFilterBand className="static top-auto z-auto mx-0">
              <div className="flex min-w-0 items-center gap-snug border-b border-hairline px-gutter">
                <span className="text-callout font-label text-primary underline underline-offset-4">Format</span>
                <span className="text-callout text-muted-foreground">Filters</span>
              </div>
              <div className="flex flex-col gap-snug px-gutter py-snug text-footnote text-muted-foreground">Innings + prop pills share one gap-snug stack</div>
            </StickyFilterBand>
          </div>
        </PreviewFrame>
        <PreviewFrame title="DetailSplit + StickyPanel" description="Desktop detail board: asymmetric chart column + sticky Lines rail. Phone stacks. Game log stays in bottom tabs (all breakpoints)." source="components/app/page.tsx" canvasClassName="items-stretch bg-background">
          <DetailSplit className="w-full">
            <section className="flex min-w-0 flex-col gap-snug rounded-lg border border-hairline bg-card p-inset">
              <span className="label-cap text-footnote text-muted-foreground">Primary</span>
              <p className="text-body text-muted-foreground">Chart, meters, books.</p>
            </section>
            <StickyPanel label="Side rail demo" className="lg:static lg:max-h-none">
              <div className="border-b border-hairline px-gutter py-snug lg:px-inset">
                <h3 className="text-body font-emphasis">Lines</h3>
              </div>
              <div className="px-gutter py-snug lg:px-inset">
                <p className="text-callout text-muted-foreground">Sticky Lines ladder only.</p>
              </div>
            </StickyPanel>
          </DetailSplit>
        </PreviewFrame>
        <PreviewFrame title="CardGrid" description="Directory cards: 1 → 2 (md) → 3 (xl). Fancy list." source="components/app/page.tsx" canvasClassName="items-stretch bg-background">
          <CardGrid className="w-full">
            {["Match A", "Match B", "Match C"].map((label) => (
              <div key={label} className="rounded-lg border border-hairline bg-card px-inset py-snug text-body font-label">{label}</div>
            ))}
          </CardGrid>
        </PreviewFrame>
        <PreviewFrame
          title="MatchScoreboard"
          description="Fixture header: MatchInfoRow on top on canvas background (series · format, LIVE / session status) · split halves (cropped crest, score, run rate; bat mark) · live strip below (bowler O-R-W + ongoing over | batters). Desktop shows large (64 px) player photos in the team kit with the name above the score, with the shared helmet fallback."
          source="components/app/match-scoreboard.tsx · live-board.tsx"
          canvasClassName="items-stretch bg-background"
        >
          <div className="w-full min-w-0 overflow-hidden rounded-lg border border-hairline bg-card">
            <MatchScoreboard
              a={{ name: "India", ix: -1, score: { display: "210/5", runs: 210, wkts: 5, overs: 20 } }}
              b={{ name: "Australia", ix: -1, score: { display: "48/2", runs: 48, wkts: 2, overs: 5.4 } }}
              live
              info={<MatchInfoRow badge="LIVE" livePulse series="ICC T20 World Cup" meta={<>T20 · Men</>} />}
              strip={<LiveBoard
                order={["India", "Australia"]}
                match={{
                  teams: [{ name: "Australia", batting: true, overs: 5.4 }],
                  players: [
                    { name: "David Warner", team: "Australia", runs: 16, balls: 12, strike: true },
                    { name: "Glenn Maxwell", team: "Australia", runs: 24, balls: 10 },
                    { name: "Jasprit Bumrah", team: "India", ballsBowled: 16, conceded: 8, wickets: 1, current: true },
                  ],
                  overs: [{ n: 6, balls: ["W", "0", "4", "1LB"] }],
                }}
              />}
            />
          </div>
        </PreviewFrame>
        <PreviewFrame
          title="MarketPanel"
          description="Fixture page: OddsStrip below the scoreboard; the Odds graph section tab (MovementPanel, Beta badge) holds the charts, and Scorecard is its own tab. Graphs are edge-to-edge MoveChart / LinePlot with high/mean/low rail captions. A price holds until the next change; nothing is smoothed or invented."
          source="components/app/market-panel.tsx"
          canvasClassName="items-stretch bg-background"
        >
          <MarketPanelStage />
        </PreviewFrame>
        <PreviewFrame title="MatchPreview" description="Fixture prep as inset grouped cards (GroupCard) under label-cap section heads: weather (MatchWeather), form (FormChips + FormGames), H2H bar, squad Items with faces, press Items with thumbnails. Form tab removed. Soft tags are press only, never settlement." source="components/app/match-preview.tsx" canvasClassName="items-stretch bg-background">
          <div className="flex w-full max-w-lg flex-col gap-section px-gutter py-snug">
            <div className="flex items-center gap-snug text-footnote text-muted-foreground"><BroadcasterBadge b={{ id: "sky-sports", name: "Sky Sports", url: "https://www.skysports.com/cricket" }} /><span className="ml-auto">24° · Clear</span></div>
            <div className="flex flex-col gap-snug">
              <h2 className="label-cap text-footnote text-muted-foreground">Team form</h2>
              <div className="flex items-center gap-snug">
                <TeamBadge name="Melbourne Renegades" size="sm" />
                <span className="min-w-0 flex-1 truncate text-callout font-label">Melbourne Renegades</span>
                <FormChips results={["L", "L", "L", "L", "W"]} />
              </div>
            </div>
            <div className="flex flex-col gap-snug">
              <h2 className="label-cap text-footnote text-muted-foreground">Head to head</h2>
              <div className="flex items-center gap-snug">
                <span className="min-w-0 flex-1 truncate text-callout font-label">Renegades</span>
                <span className="num-cond text-metric tabular-nums">3</span>
                <span className="text-footnote text-muted-foreground">–</span>
                <span className="num-cond text-metric tabular-nums">7</span>
                <span className="min-w-0 flex-1 truncate text-right text-callout font-label">Scorchers</span>
              </div>
              <div className="flex h-1.5 gap-hair overflow-hidden rounded-full bg-muted"><span className="w-[30%] bg-primary" /><span className="flex-1 bg-muted-foreground/60" /></div>
            </div>
            <div className="flex flex-col gap-snug">
              <h2 className="label-cap text-footnote text-muted-foreground">Squads</h2>
              <div className="flex items-center gap-snug">
                <PlayerFace idx={null} size="md" />
                <div className="min-w-0 flex-1"><div className="text-body font-label">Josh Brown</div><div className="text-footnote text-muted-foreground">Batter</div></div>
              </div>
            </div>
          </div>
        </PreviewFrame>
        <PreviewFrame title="TeamBadge sizes" description="xs/sm/md initials use text-caption; lg/xl use callout/title. Flag for tight rows." source="components/app/badges.tsx">
          <div className="flex flex-wrap items-end gap-stack">
            {(["xs", "sm", "md", "lg", "xl"] as const).map((size) => (
              <div key={size} className="grid justify-items-center gap-hair">
                <TeamBadge name="India" size={size} />
                <code className="label-cap text-caption text-muted-foreground">{size}</code>
              </div>
            ))}
            <div className="grid justify-items-center gap-hair">
              <LeagueBadge name="IPL" size="md" />
              <code className="label-cap text-caption text-muted-foreground">league</code>
            </div>
            <div className="grid justify-items-center gap-hair">
              <TeamFlag name="Australia" />
              <code className="label-cap text-caption text-muted-foreground">flag</code>
            </div>
          </div>
        </PreviewFrame>
        <PreviewFrame title="BookTable" description="Extra books behind +N — face prices stay up front." source="components/app/book-table.tsx" canvasClassName="items-stretch">
          <BookTable books={BOOK_DEMO} shown={["book_a"]} className="w-full" />
        </PreviewFrame>
        <PreviewFrame title="LadderRow" description="Priced line ladder: best book per side, extras via BookTable." source="components/app/line-ladder.tsx" canvasClassName="items-stretch bg-background">
          <div className="w-full min-w-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className={cn(TABLE_HEAD, "w-[3rem]")}>Line</TableHead>
                  <TableHead className={cn(TABLE_HEAD, "min-w-0")}>Over</TableHead>
                  <TableHead className={cn(TABLE_HEAD, "min-w-0")}>Under</TableHead>
                  <TableHead className={cn(TABLE_HEAD, "w-[3.75rem]")}>Hit O</TableHead>
                  <TableHead className={cn(TABLE_HEAD, "w-[3.75rem]")}>Hit U</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {LADDER_DEMO.map(({ line, books }) => {
                  const priced = pricedFromBooks(line, books);
                  return (
                    <LadderRow
                      key={line}
                      line={line}
                      priced={priced}
                      selected={ladderLine === line}
                      onPick={() => setLadderLine(line)}
                      summary={{ pOver: 0.55, pUnder: 0.45, fairOver: 1.82, fairUnder: 2.22 }}
                    />
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </PreviewFrame>
      </>
    ),

    rows: <RowDensityDemos />,

    tips: (
      <>
        <PreviewFrame title="TipCard" description="Tipster and time, the pick with the tipster's own words; while open, a tile for what it makes on each result; then its history newest first (entry, loss removed or exit, result) and a status strip at the foot (Open amber, Won / Lost green / red with the units, Push / Void neutral). Cards in a grid row share one height. Links to the player when pid is known." source="components/app/tip-card.tsx" canvasClassName="items-stretch bg-background">
          <div className="flex w-full max-w-lg flex-col gap-snug px-gutter">
            <TipCard tip={{ id: "sample-1", source: "telegram", tipster_key: "sample_tg", tipster_name: "Sample TG", tipster_avatar: "", posted_at: "2026-11-29T10:00:00Z", kind: "prop", side: "over", line: 24.5, player_name: "Virat Kohli", stat: "runs", odds: 1.85, action: "back", units: 1, status: "open", match_key: "IND vs AUS" }} />
            <TipCard tip={{ id: "sample-2", source: "twitter", tipster_key: "sample_x", tipster_name: "Sample X", tipster_avatar: "https://unavatar.io/twitter/TradeCric", posted_at: "2026-11-28T10:00:00Z", kind: "prop", side: "under", line: 29.5, player_name: "Rohit Sharma", stat: "runs", odds: 1.5, action: "lay", units: 5, liability_u: 5, status: "won", result_value: 12, pnl_u: 10, match_key: "IND vs AUS" }} />
            <TipCard tip={{ id: "sample-removed", source: "telegram", tipster_key: "sample_tg", tipster_name: "Sample TG", posted_at: "2026-11-29T10:30:00Z", kind: "fancy", side: "under", line: 0.5, market: "match_winner", team: "Heat", odds: 1.9, action: "lay", units: 5, liability_u: 5, status: "open", loss_removed_team: "Sixers", loss_removed_odds: 1.34, match_key: "Sixers vs Heat" }} />
            <TipCard tip={{ id: "sample-add", source: "telegram", tipster_key: "sample_tg", tipster_name: "Sample TG", posted_at: "2026-11-29T11:00:00Z", kind: "fancy", side: "over", line: 0.5, market: "match_draw", odds: 8.6, action: "back", units: 1, status: "position_entry", match_key: "IND vs AUS" }} />
          </div>
        </PreviewFrame>
        <PreviewFrame title="PnlCurve" description="Cumulative units across the settled tips shown, from where they started (`from`); a captioned zero rail when the curve reaches zero, else an uncaptioned rail at the start; green when up, red when down. Drawn by LinePlot (components/app/line-plot.tsx), the one line chart: smooth line, gradient fill, labeled rails, ringed dot on touch." source="components/app/tip-card.tsx">
          <div className="w-full max-w-lg px-gutter"><PnlCurve series={[1, 0, 2.5, 2, 4, 3.2, 5.1]} /></div>
        </PreviewFrame>
        <PreviewFrame title="TipsHero" description="Head of the Tips page: whose record it is, units as the one big figure, the curve, then Settled / W–L / Hit rate. Tipsters are chosen with PillGroup chips whose labels are TipsterLabel." source="components/app/tip-card.tsx" canvasClassName="items-stretch bg-background">
          <div className="flex w-full max-w-lg flex-col gap-snug px-gutter">
            <TipsHero name="All tipsters" sum={{ won: 13, lost: 5, settled: 19, pnl: 3.5, hit: 13 / 18 }} series={[1, 0, 2.5, 2, 4, 3.2, 3.5]} />
            <span className="text-footnote text-muted-foreground"><TipsterLabel a={{ tipster_key: "sample_tg", tipster_name: "Sample TG", won: 8, lost: 3, push: 1, void: 0, settled: 12, pnl_u: 2.4 }} /></span>
          </div>
        </PreviewFrame>
      </>
    ),

    forms: (
      <>
        <PreviewFrame title="FilterSheet" description="Shared bottom sheet on smaller screens and right drawer on desktop. Apply commits the draft. Clear all resets the draft." source="components/app/filter-sheet.tsx">
          <Button type="button" variant="secondary" onClick={() => setFilterPreview(true)}>Filters · L{previewWindow}</Button>
          <FancyFilters open={filterPreview} onOpenChange={setFilterPreview} win={previewWindow} here={false} venueName="" hasVenue={false} onApply={({ win }) => setPreviewWindow(win)} />
        </PreviewFrame>
        <PreviewFrame title="LiveForm" description="Filters apply as you change them; typed fields debounce." source="components/app/forms.tsx">
          <LiveForm onValues={() => undefined} className="max-w-xl border-0 bg-transparent p-0 shadow-none">
            <Field label="Format"><NativeSelect name="fmt" options={[["T20", "T20"], ["ODI", "ODI"], ["Test", "Test"]]} /></Field>
            <Field label="Line"><Input name="line" type="number" step="0.5" defaultValue="24.5" className="w-28" /></Field>
          </LiveForm>
        </PreviewFrame>
        <PreviewFrame title="Disabled" description="Visible but out of the tab order when using native disabled.">
          <LiveForm onValues={() => undefined} className="max-w-xl border-0 bg-transparent p-0 shadow-none">
            <Field label="Format"><NativeSelect name="fmt-off" disabled options={[["T20", "T20"]]} /></Field>
            <Field label="Line"><Input name="line-off" type="number" disabled defaultValue="24.5" className="w-28" /></Field>
          </LiveForm>
        </PreviewFrame>
        <PreviewFrame title="Invalid" description="Caller sets aria-invalid and a short message.">
          <div className="grid max-w-xl gap-stack">
            <Field label="Line">
              <Input name="line-bad" type="number" step="0.5" defaultValue="0" aria-invalid={lineInvalid} aria-describedby={lineInvalid ? "line-bad-msg" : undefined} className="w-28 aria-invalid:border-destructive" onChange={(e) => setLineInvalid(Number(e.currentTarget.value) <= 0)} />
            </Field>
            {lineInvalid ? <p id="line-bad-msg" className="text-callout text-destructive">Line must be greater than 0.</p> : null}
            <Button type="button" size="sm" variant="secondary" onClick={() => setLineInvalid(true)}>Show invalid</Button>
          </div>
        </PreviewFrame>
      </>
    ),

    icons: (
      <PreviewFrame title="Heroicons in product code" description="Never Lucide under components/app, components/ui, or pages." source="@heroicons/react/24/outline" canvasClassName="items-stretch">
        <ul className="grid w-full gap-snug sm:grid-cols-2">
          {([
            [InformationCircleIcon, "Info", "Tooltips / how-it-works"],
            [BookmarkIcon, "Bookmark", "Save affordance (outline)"],
            [StarIcon, "Star", "Saved / watchlist"],
            [MagnifyingGlassIcon, "Search", "Global search trigger"],
            [ArrowLeftIcon, "Back", "Phone header drill-in"],
          ] as const).map(([Icon, name, job]) => (
            <li key={name} className="flex items-center gap-stack rounded-lg border border-hairline bg-background px-inset py-snug">
              <Icon className="size-6 shrink-0" aria-hidden />
              <span className="grid min-w-0 gap-hair">
                <span className="text-callout font-label">{name}</span>
                <span className="text-footnote text-muted-foreground">{job}</span>
              </span>
            </li>
          ))}
        </ul>
      </PreviewFrame>
    ),

    rules: (
      <>
        <DocPanel id="hard-rules" title="Hard rules">
          <ul className="grid gap-snug text-callout text-muted-foreground">
            <li>All numbers on the site come from the engine / data — never from an LLM.</li>
            <li>Named type and space roles only on GOVERNED files (design-tokens.test.ts).</li>
            <li>Empty lists use EmptyState; tables use TABLE_HEAD + optional bleed.</li>
            <li>The Blog uses the product's green and dark tokens with an editorial layout: no sidebar, a lead cricket story and a wide article column. <Link className="text-primary underline" to="/blog">View the Blog</Link>; its scoped rules and content contract live in <code className="text-foreground">docs/JOURNAL.md</code>.</li>
            <li>Web + app share jobs; native twins when DOM cannot run (Segmented, FlashList, blur).</li>
            <li>Before merge to main: centralize UI in shared components; ask before adding a variant; update the catalogue and <code className="text-foreground">docs/DESIGN_SYSTEM_CHANGELOG.md</code>.</li>
            <li>Docs: <code className="text-foreground">docs/DESIGN_SYSTEM.md</code>, <code className="text-foreground">docs/SITE.md</code>, <code className="text-foreground">.cursor/rules/design-system-centralization.mdc</code>.</li>
          </ul>
        </DocPanel>
        <DocPanel id="changelog" title="Changelog">
          <p className="text-callout text-muted-foreground">
            Component and token history lives in the repo at{" "}
            <code className="text-foreground">docs/DESIGN_SYSTEM_CHANGELOG.md</code>
            {" "}(append-only). Open that file on GitHub or locally to see what changed and which callers to re-check.
          </p>
        </DocPanel>
      </>
    ),
  };

  const brand = tokens.color.primary;
  const articleKey = current?.id ?? (search ? "search" : pathname);

  if (home) return <DesignHome brandColor={brand} groups={GROUPS} topicPath={topicPath} />;

  const prevTopic = index > 0 ? topics[index - 1] : null;
  const nextTopic = index >= 0 && index < topics.length - 1 ? topics[index + 1] : null;

  const articleBody = search
    ? <DesignReference />
    : current
      ? demos[current.id] ?? <DesignReference section={current.id} />
      : null;

  return (
    <DesignDocsShell groups={GROUPS} currentId={current?.id} topicPath={topicPath}>
      <AnimatedHeight>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={articleKey}
            initial={{ opacity: 0, y: reduce ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
            className="min-w-0 pb-section"
          >
            {notFound ? (
              <DocsArticle title="Page not found" lead="That documentation URL is not in the catalogue.">
                <div className="flex flex-wrap gap-snug">
                  <Button asChild variant="secondary" className="h-control rounded-full"><Link to="/">Design system home</Link></Button>
                  <Button asChild variant="outline" className="h-control rounded-full"><Link to="/docs/type">Foundations</Link></Button>
                </div>
              </DocsArticle>
            ) : (
              <DocsArticle
                title={heading}
                lead={blurb}
                group={current?.group ?? (search ? "Reference" : undefined)}
                source={current ? PAGE_SOURCE[current.id] : undefined}
                when={current ? PAGE_WHEN[current.id] : undefined}
                toc={current ? PAGE_TOC[current.id] ?? [] : []}
                pager={current ? {
                  prev: prevTopic ? { to: topicPath(prevTopic.id), label: prevTopic.label, group: prevTopic.group } : null,
                  next: nextTopic ? { to: topicPath(nextTopic.id), label: nextTopic.label, group: nextTopic.group } : null,
                } : undefined}
              >
                {articleBody}
              </DocsArticle>
            )}
          </motion.div>
        </AnimatePresence>
      </AnimatedHeight>
    </DesignDocsShell>
  );
}
