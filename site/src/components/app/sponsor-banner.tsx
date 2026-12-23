import { track } from "@/lib/analytics";
import { SPONSOR, sponsorAllowed } from "@/lib/sponsor";
import { useGeo } from "@/lib/useCountry";
import { cn } from "@/lib/utils";
import "./sponsor-banner.css";

/** The sponsor's mark (three stumps under a bail), as drawn on its own site. */
const Mark = () => (
  <svg viewBox="0 0 1024 1024" fill="currentColor" aria-hidden className="size-6 shrink-0">
    <path d="M980 44H44v117h936zM278 317H161v663h117zM570 148H453v832h117zM863 317H746v663h117z" />
  </svg>
);

/** The banner itself, in the sponsor's own look, always labelled as an ad with its age limit and the offer's real terms. */
export function SponsorCard({ slot, className }: { slot: string; className?: string }) {
  return (
    <aside aria-label="Advertisement" className={cn("sponsor-tiprun flex flex-col gap-snug p-inset", className)}>
      <div className="flex items-center justify-between gap-snug">
        <span role="img" aria-label="TipRun" className="flex items-center gap-snug">
          <Mark />
          <span aria-hidden className="sp-display sp-word text-title leading-none">Tip<span className="sp-accent">Run</span></span>
        </span>
        <span className="sp-muted shrink-0 text-caption">Sponsored · 18+</span>
      </div>
      <div className="flex flex-col gap-snug md:flex-row md:items-center md:justify-between md:gap-section">
        <div className="flex min-w-0 flex-col gap-tight">
          <p className="sp-display sp-head text-title leading-tight">Get up to <span className="sp-accent">$10</span> in trading credits</p>
          <p className="text-footnote">$5 at sign-up, $5 after your first trade.</p>
        </div>
        <a
          href={SPONSOR.href}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={() => track("ad_click", { slot, source: SPONSOR.id })}
          className="sp-cta flex min-h-control shrink-0 items-center justify-center px-section text-callout outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Get started
        </a>
      </div>
      <p className="sp-muted text-caption">
        Real-money trading: you can lose what you put in.{" "}
        <a href={SPONSOR.terms} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">TipRun’s terms apply</a>.
      </p>
    </aside>
  );
}

/** The direct sponsor on a page: nothing (and no reserved space) where the viewer cannot sign up or their place is unknown. */
export function SponsorBanner({ slot, className }: { slot: string; className?: string }) {
  return sponsorAllowed(useGeo()) ? <SponsorCard slot={slot} className={className} /> : null;
}
