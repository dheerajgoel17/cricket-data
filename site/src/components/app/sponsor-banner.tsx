import { useEffect, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useLocation } from "react-router-dom";
import { track } from "@/lib/analytics";
import { isDesignHost } from "@/lib/design-host";
import { railPath, SPONSOR, sponsorAllowed, stripPath } from "@/lib/sponsor";
import { useGeo } from "@/lib/useCountry";
import { cn } from "@/lib/utils";
import { TipRunIcon, TipRunLogo } from "./tiprun-logo";
import "./sponsor-banner.css";

/** The offer as rotating lines; a screen reader gets it once, whole. */
const Frames = ({ className }: { className?: string }) => (
  <span className={cn("sp-display sp-head", className)}>
    <span className="sr-only">Get up to $10 in trading credits: $5 at sign-up, $5 after your first trade.</span>
    <span aria-hidden className="sp-frames">
      <span>Get up to <span className="sp-accent">$10</span> in credits</span>
      <span><span className="sp-accent">$5</span> credit at sign-up</span>
      <span><span className="sp-accent">$5</span> after your first trade</span>
    </span>
  </span>
);

const link = (slot: string) => ({ href: SPONSOR.href, target: "_blank", rel: "noopener noreferrer sponsored", onClick: () => track("ad_click", { slot, source: SPONSOR.id }) });

const seen = new Set<string>();
/** One `ad_view` per placement per page load, when at least half of it is on screen: clicks alone cannot say which creative works. */
function useAdView(slot: string) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen.has(slot) || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting || seen.has(slot)) return;
      seen.add(slot);
      track("ad_view", { slot, source: SPONSOR.id });
      io.disconnect();
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [slot]);
  return ref;
}

const Terms = () => <a href={SPONSOR.terms} target="_blank" rel="noopener noreferrer nofollow" className="relative z-10 underline underline-offset-2">TipRun’s terms apply</a>;

/** The static banner, in the sponsor's own look, always labelled as an ad with its age limit and the offer's real terms. */
export function SponsorCard({ slot, className }: { slot: string; className?: string }) {
  return (
    <aside ref={useAdView(slot)} aria-label="Sponsored by TipRun" className={cn("tiprun-panel flex flex-col gap-snug p-inset", className)}>
      <div className="flex items-center justify-between gap-snug">
        <TipRunLogo />
        <span className="sp-muted shrink-0 text-caption">Sponsored · 18+</span>
      </div>
      <div className="flex flex-col gap-snug md:flex-row md:items-center md:justify-between md:gap-section">
        <div className="flex min-w-0 flex-col gap-tight">
          <p className="sp-display sp-head text-title leading-tight">Get up to <span className="sp-accent">$10</span> in trading credits</p>
          <p className="text-footnote">$5 at sign-up, $5 after your first trade.</p>
        </div>
        <a {...link(slot)} className="sp-cta flex min-h-control shrink-0 items-center justify-center px-section text-callout outline-none focus-visible:ring-2 focus-visible:ring-ring">Get started</a>
      </div>
      <p className="sp-muted text-caption">Real-money trading: you can lose what you put in. <Terms />.</p>
    </aside>
  );
}

/** Animated, the size of a match card: the second card in Home's match rail. The whole card is the link. */
export function SponsorMatchCard({ slot }: { slot: string }) {
  return (
    <aside ref={useAdView(slot)} aria-label="Sponsored by TipRun" className="tiprun-panel relative flex h-full flex-col justify-between gap-snug p-inset">
      <div className="flex items-center justify-between gap-snug">
        <TipRunLogo />
        <span className="sp-muted shrink-0 text-caption">Sponsored · 18+</span>
      </div>
      <div className="flex flex-col gap-tight">
        <Frames className="text-title leading-tight" />
        <div className="flex items-center justify-between gap-snug">
          <span className="text-footnote">$5 at sign-up, $5 after your first trade</span>
          <a {...link(slot)} className="sp-cta sp-shine shrink-0 px-snug py-tight text-footnote outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">Get started</a>
        </div>
        <p className="sp-muted text-caption">You can lose what you put in. <Terms />.</p>
      </div>
    </aside>
  );
}

/** Animated, one slim row: edge to edge, no border. */
export function SponsorStripBar({ slot, onClose }: { slot: string; onClose?: () => void }) {
  return (
    <aside ref={useAdView(slot)} aria-label="Sponsored by TipRun" className="tiprun-panel sp-bar relative flex w-full items-center gap-snug">
      <TipRunIcon />
      <span className="flex min-w-0 flex-1 flex-col py-tight">
        <Frames className="truncate text-callout leading-tight" />
        <span className="sp-muted text-caption">TipRun · Sponsored · 18+ · Risk of loss</span>
      </span>
      <a {...link(slot)} aria-label="Get started with TipRun" className="sp-cta sp-shine shrink-0 px-snug py-tight text-footnote outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">Join</a>
      {onClose ? <button type="button" aria-label="Close ad" onClick={onClose} className="relative z-10 grid size-control shrink-0 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring"><XMarkIcon className="size-4" aria-hidden /></button> : null}
    </aside>
  );
}

/** Animated, tall and narrow: the desktop side column. The whole card is the link. */
export function SponsorTowerCard({ slot }: { slot: string }) {
  return (
    <aside ref={useAdView(slot)} aria-label="Sponsored by TipRun" className="tiprun-panel relative flex flex-col gap-section p-inset">
      <div className="flex flex-col items-start gap-snug">
        <span className="sp-muted text-caption">Sponsored · 18+</span>
        <TipRunLogo />
      </div>
      <div className="flex flex-col gap-snug">
        <Frames className="text-display leading-tight" />
        <span className="text-footnote">$5 at sign-up, $5 after your first trade</span>
      </div>
      <a {...link(slot)} className="sp-cta sp-shine flex min-h-control items-center justify-center text-callout outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring">Get started</a>
      <p className="sp-muted text-caption">Real-money trading: you can lose what you put in. <Terms />.</p>
    </aside>
  );
}

export const useSponsor = () => sponsorAllowed(useGeo());

/** The side column right of a desktop inside page, from 1400 px (narrower, the props table has no room left for the player names); it stays in view while the page scrolls. No column at all where the sponsor is not shown. */
export function SponsorRail() {
  const { pathname } = useLocation();
  if (!(useSponsor() && railPath(pathname))) return null;
  return (
    <div data-rail className="hidden w-64 shrink-0 border-l border-hairline p-snug min-[1400px]:block">
      <div className="sticky top-[calc(var(--header-h)+var(--space-snug))]"><SponsorTowerCard slot="side_rail" /></div>
    </div>
  );
}

/** The static banner on a page, from `lg` to 1400 px (phones have the strip, wider screens the side column): nothing, and no reserved space, where the viewer cannot sign up or their place is unknown. */
export function SponsorBanner({ slot }: { slot: string }) {
  return useSponsor() ? <SponsorCard slot={slot} className="max-lg:hidden min-[1400px]:hidden" /> : null;
}

const CLOSED = "sponsor-strip-closed";
const wasClosed = () => { try { return sessionStorage.getItem(CLOSED) === "1"; } catch { return false; } };

/** Phones and tablets: the strip above the bottom bar. Closing it lasts for the visit. Its height goes to `--phone-ad-h`, which Shell adds to the foot of the page. */
export function SponsorStrip() {
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(wasClosed);
  const on = useSponsor() && !closed && stripPath(pathname) && !isDesignHost();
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
