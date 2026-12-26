/* eslint-disable @typescript-eslint/no-explicit-any */
import { AdSlot } from "@/components/app/ad-slot";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { track } from "@/lib/analytics";
import { isDesignHost } from "@/lib/design-host";
import { footPath, orangeAt, railPath, placeNote, SPONSOR, stripPath } from "@/lib/sponsor";
import { holdCopy, markCopySeen, nextCopy, type SponsorCopy } from "@/lib/sponsor-copy";
import { fixtureCopies } from "@/lib/sponsor-fixtures";
import { homeTeam } from "@/lib/priority";
import { useDataMaybe } from "@/lib/data";
import { useNow } from "@/lib/clock";
import { useGeoState } from "@/lib/useCountry";
import { cn } from "@/lib/utils";
import { SponsorMarket } from "./sponsor-market";
import { TipRunIcon, TipRunLogo } from "./tiprun-logo";
import "./sponsor-banner.css";

/** A line with its `*…*` words in the accent colour. */
const Line = ({ text }: { text: string }) => <span>{text.split("*").map((t, i) => (i % 2 ? <span key={i} className="sp-accent">{t}</span> : t))}</span>;

/** The message as rotating lines; a screen reader gets it once, whole. The key restarts the loop when the message changes. */
const Frames = ({ copy, say, className }: { copy: SponsorCopy; say?: boolean; className?: string }) => (
  <span key={copy.id} className={cn("sp-display sp-head", className)}>
    <span className="sr-only">{copy.lines[0].replaceAll("*", "")}{say ? ` ${copy.sub}` : ""}</span>
    <span aria-hidden className="sp-frames">{copy.lines.map((l) => <Line key={l} text={l} />)}</span>
  </span>
);

/** The schedule every page already reads; `settled` once it is in, could not be read, or there is no data here (a preview). */
function useSchedule() {
  const store = useDataMaybe()?.store;
  const q = useQuery({ queryKey: ["fixtures"], queryFn: () => store!.loadFixtures() as Promise<any[]>, enabled: !!store });
  return { fixtures: q.data, settled: !store || !q.isPending };
}

/** The line an ad adds where the viewer cannot sign up. */
const usePlaceNote = () => placeNote(useGeoState().geo);

/** The message a placement carries: a new one on every page, or the one given (the design catalogue). */
function useCopy(slot: string, fixed?: SponsorCopy): SponsorCopy {
  const { pathname } = useLocation();
  const { fixtures } = useSchedule(), open = !usePlaceNote();
  const today = new Date(useNow(60_000)).toLocaleDateString("en-CA"); // past midnight "tomorrow" is today
  // the strip leaves the page's own match to the card inside the page
  const copy = useMemo(() => fixed ?? nextCopy(slot, pathname, fixtureCopies(fixtures ?? [], pathname, { home: homeTeam() }).filter((c) => slot !== "phone_strip" || !c.here), open), [slot, pathname, fixed, fixtures, today, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (fixed ? undefined : holdCopy(slot, copy.id)), [slot, copy, fixed]);
  return copy;
}

/** The card's look on this page, or the one given (the design catalogue). */
function useLook(fixed?: "orange" | "dark") {
  const { pathname } = useLocation();
  return (fixed ? fixed === "orange" : orangeAt(pathname)) ? "sp-orange" : "";
}

const link = (slot: string, copy: SponsorCopy) => ({ href: SPONSOR.href, target: "_blank", rel: "noopener noreferrer sponsored", onClick: () => track("ad_click", { slot, source: SPONSOR.id, copy: copy.id }) });

const seen = new Set<string>();
/** One `ad_view` per placement and message per page load, when at least half of it is on screen: clicks alone cannot say which message works. */
function useAdView(slot: string, copy: string) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      markCopySeen(copy);
      const key = `${slot}:${copy}`;
      if (seen.has(key)) return;
      seen.add(key);
      track("ad_view", { slot, source: SPONSOR.id, copy });
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [slot, copy]);
  return ref;
}

const Terms = () => { const note = usePlaceNote(); return <><a href={SPONSOR.terms} target="_blank" rel="noopener noreferrer nofollow" className="relative z-10 underline underline-offset-2">TipRun’s terms apply</a>{note ? `. ${note}` : ""}</>; };

/** The static banner, in the sponsor's own look, always labelled as an ad with its age limit and the risk. */
export function SponsorCard({ slot, className, copy: fixed, look: given }: { slot: string; className?: string; copy?: SponsorCopy; look?: "orange" | "dark" }) {
  const copy = useCopy(slot, fixed), look = useLook(given);
  return (
    <aside ref={useAdView(slot, copy.id)} aria-label="Sponsored by TipRun" className={cn("tiprun-panel flex flex-col gap-snug p-inset", look, className)}>
      <div className="flex items-center justify-between gap-snug">
        <TipRunLogo />
        <span className="sp-muted shrink-0 text-caption">Sponsored · 18+</span>
      </div>
      <div className="flex flex-col gap-snug md:flex-row md:items-center md:justify-between md:gap-section">
        <div className="flex min-w-0 flex-col gap-tight">
          <p className="sp-display sp-head text-title leading-tight"><Line text={copy.lines[0]} /></p>
          <p className="text-footnote">{copy.sub}</p>
        </div>
        <a {...link(slot, copy)} className="sp-cta flex min-h-control shrink-0 items-center justify-center px-section text-callout outline-none focus-visible:ring-2 focus-visible:ring-ring">{copy.cta}</a>
      </div>
      <p className="sp-muted text-caption">Real-money trading: you can lose what you put in. <Terms />.</p>
    </aside>
  );
}

/** Animated, the size of a match card: the second card in Home's match rail, and the card inside phone lists (`SponsorFeed`). `chart` adds the example trading screen. The whole card is the link. */
export function SponsorMatchCard({ slot, copy: fixed, look: given, chart }: { slot: string; copy?: SponsorCopy; look?: "orange" | "dark"; chart?: boolean }) {
  const copy = useCopy(slot, fixed), look = useLook(given);
  return (
    <aside ref={useAdView(slot, copy.id)} aria-label="Sponsored by TipRun" className={cn("tiprun-panel relative flex h-full flex-col justify-between gap-snug p-inset", look)}>
      <div className="flex items-center justify-between gap-snug">
        <TipRunLogo />
        <span className="sp-muted shrink-0 text-caption">Sponsored · 18+</span>
      </div>
      <div className="flex flex-col gap-tight">
        <Frames copy={copy} className={chart ? "text-display leading-tight" : "text-title leading-tight"} />
        {chart ? <div className="sp-feed-market flex h-52 flex-col py-tight"><SponsorMarket key={copy.id} /></div> : null}
        <div className="flex items-center justify-between gap-snug">
          <span className="text-footnote">{copy.sub}</span>
          <a {...link(slot, copy)} className="sp-cta sp-shine shrink-0 px-snug py-tight text-footnote outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">{copy.cta}</a>
        </div>
        <p className="sp-muted text-caption">You can lose what you put in. <Terms />.</p>
      </div>
    </aside>
  );
}

/** Animated, one slim row: a pill the size of the floating phone dock. */
export function SponsorStripBar({ slot, onClose, copy: fixed }: { slot: string; onClose?: () => void; copy?: SponsorCopy }) {
  const copy = useCopy(slot, fixed), note = usePlaceNote();
  return (
    <aside ref={useAdView(slot, copy.id)} aria-label="Sponsored by TipRun" className="tiprun-panel sp-bar relative flex w-full items-center gap-snug">
      <TipRunIcon />
      <span className="flex min-w-0 flex-1 flex-col py-tight">
        <Frames copy={copy} say className="truncate text-callout leading-tight" />
        <span className="sp-muted text-caption">TipRun · Ad · 18+ · Risk of loss{note && !fixed ? ` · ${note}` : ""}</span>
      </span>
      <a {...link(slot, copy)} aria-label={note ? "Visit TipRun" : "Get started with TipRun"} className="sp-cta sp-shine shrink-0 px-snug py-tight text-footnote outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">{note && !fixed ? "Visit" : "Join"}</a>
      {onClose ? <button type="button" aria-label="Close ad" onClick={onClose} className="relative z-10 grid size-control shrink-0 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"><XMarkIcon className="size-4" aria-hidden /></button> : null}
    </aside>
  );
}

/** Animated, tall and narrow: the desktop side column, as tall as its place, with an example trading screen taking the room between the message and the button. The whole card is the link. */
export function SponsorTowerCard({ slot, copy: fixed }: { slot: string; copy?: SponsorCopy }) {
  const copy = useCopy(slot, fixed);
  return (
    <aside ref={useAdView(slot, copy.id)} aria-label="Sponsored by TipRun" className="tiprun-panel relative flex h-full flex-col gap-stack p-inset">
      <div className="flex flex-col items-start gap-snug">
        <span className="sp-muted text-caption">Sponsored · 18+</span>
        <TipRunLogo />
      </div>
      <div className="flex flex-col gap-snug">
        <Frames copy={copy} className="text-display leading-tight" />
        <span className="text-footnote">{copy.sub}</span>
      </div>
      <SponsorMarket key={copy.id} />
      <a {...link(slot, copy)} className="sp-cta sp-shine mt-auto flex min-h-control items-center justify-center text-callout outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">{copy.cta}</a>
      <p className="sp-muted text-caption">Real-money trading: you can lose what you put in. <Terms />.</p>
    </aside>
  );
}

/** The ads show in every country. They wait for the schedule and the viewer's place, so a message is not swapped a moment after it shows. */
export const useSponsor = () => { const { settled } = useSchedule(), place = useGeoState(); return settled && place.settled; };

/** Whether the window is of this width. A placement hidden at this width is not mounted, so it keeps no message from one on screen. */
const useWidth = (query: string) => useSyncExternalStore(
  (on) => { const m = window.matchMedia?.(query); m?.addEventListener("change", on); return () => m?.removeEventListener("change", on); },
  () => window.matchMedia?.(query).matches ?? false, () => false);
const PHONE = "(max-width: 1023px)", NO_RAIL = "(max-width: 1399px)", RAIL = "(min-width: 1400px)";

/** Whether the ads inside phone lists and pages show here: a phone or tablet. */
export const useFeedAds = () => { const sponsor = useSponsor(), phone = useWidth(PHONE); return sponsor && phone && !isDesignHost(); };

/** An in-content TipRun place is shared with AdSense: each mount is a coin toss, and TipRun stays wherever Google fills nothing. Only for places in the page flow (never the strip, the side columns or the match rail). */
function Shared({ children }: { children: ReactNode }) {
  const [network] = useState(() => Math.random() < 0.5);
  return network ? <AdSlot slotId="tiprun_places" fallback={children} /> : <>{children}</>;
}

/** Phones and tablets: an ad between the parts of a page or the rows of a list (`feedSpots` says after which). `chart` is the tall one with the example trading screen. Nothing, and no gap, on a desktop. */
export function SponsorFeed({ slot, chart, className }: { slot: string; chart?: boolean; className?: string }) {
  return useFeedAds() ? <div className={className}><Shared><SponsorMatchCard slot={slot} chart={chart} /></Shared></div> : null;
}

/** The ad at the foot of the phone pages that have none inside their content (`footPath`). */
export function SponsorFoot() {
  const { pathname } = useLocation();
  return footPath(pathname) ? <SponsorFeed chart slot="page_foot" className="pt-section" /> : null;
}

/** In the blog, at every width: a card between the parts of a page. */
export function SponsorStory({ slot, look = "dark" }: { slot: string; look?: "orange" | "dark" }) {
  return useSponsor() ? <div className="mx-auto w-full max-w-xl"><Shared><SponsorMatchCard slot={slot} look={look} /></Shared></div> : null;
}

const STORY_SIDE = "(min-width: 1280px)";

/** The column beside a blog story, from 1280 px (the story keeps its full measure there); it stays in view while the story scrolls. */
export function SponsorStorySide() {
  const wide = useWidth(STORY_SIDE);
  return useSponsor() && wide ? (
    <div className="hidden w-64 shrink-0 self-stretch xl:block">
      <div className="sticky top-section h-[min(42rem,calc(100dvh-2*var(--space-section)))]"><SponsorTowerCard slot="blog_side" /></div>
    </div>
  ) : null;
}

/** The side column right of a desktop inside page, from 1400 px (narrower, the props table has no room left for the player names); it stays in view while the page scrolls. */
export function SponsorRail() {
  const { pathname } = useLocation();
  const narrow = useWidth(NO_RAIL);
  if (!(useSponsor() && railPath(pathname)) || narrow) return null;
  return (
    <div data-rail className="hidden w-64 shrink-0 border-l border-hairline p-snug min-[1400px]:block">
      <div className="sticky top-[calc(var(--header-h)+var(--space-snug))] h-[calc(100dvh-var(--header-h)-2*var(--space-snug))]"><SponsorTowerCard slot="side_rail" /></div>
    </div>
  );
}

/** The static banner on a page, from `lg` to 1400 px (phones have the strip, wider screens the side column). */
export function SponsorBanner({ slot }: { slot: string }) {
  const phone = useWidth(PHONE), rail = useWidth(RAIL);
  return useSponsor() && !phone && !rail ? <Shared><SponsorCard slot={slot} className="max-lg:hidden min-[1400px]:hidden" /></Shared> : null;
}

const CLOSED = "sponsor-strip-closed";
const wasClosed = () => { try { return sessionStorage.getItem(CLOSED) === "1"; } catch { return false; } };

/** Phones and tablets: the pill above the floating bottom bar, or beside its button once it folds (must stay the element right before `IosTabBar`: the CSS reads its state). Closing it lasts for the visit. Its height goes to `--phone-ad-h`, which Shell adds to the foot of the page. */
export function SponsorStrip({ always }: { always?: boolean }) {
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(wasClosed);
  const on = useSponsor() && !closed && (always || stripPath(pathname)) && !isDesignHost();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current, root = document.documentElement;
    if (!on || !el || typeof ResizeObserver === "undefined") return;
    const sync = () => root.style.setProperty("--phone-ad-h", `calc(${el.offsetHeight}px + 0.5rem)`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--phone-ad-h"); };
  }, [on]);
  if (!on) return null;
  const close = () => { setClosed(true); try { sessionStorage.setItem(CLOSED, "1"); } catch { /* storage blocked: closed until the next load */ } };
  return <div ref={box} className="phone-strip lg:hidden"><SponsorStripBar slot="phone_strip" onClose={close} /></div>;
}
