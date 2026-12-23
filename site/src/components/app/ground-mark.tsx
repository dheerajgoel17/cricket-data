import { cn } from "@/lib/utils";

/** Our own picture of a ground, seen from above: boundary, thirty-yard ring, mown stripes and the pitch. The ground page's crest, as a team page has the side's. */
export function GroundMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden className={cn("size-16 shrink-0 text-foreground md:size-24", className)}>
      <defs><clipPath id="ground-mark-turf"><ellipse cx="48" cy="48" rx="44" ry="40" /></clipPath></defs>
      <ellipse cx="48" cy="48" rx="44" ry="40" fill="currentColor" fillOpacity="0.1" />
      <g clipPath="url(#ground-mark-turf)" fill="currentColor" fillOpacity="0.06">
        {[4, 28, 52, 76].map((x) => <rect key={x} x={x} y="0" width="12" height="96" />)}
      </g>
      <ellipse cx="48" cy="48" rx="44" ry="40" fill="none" stroke="currentColor" strokeOpacity="0.7" strokeWidth="2" />
      <rect x="27" y="22" width="42" height="52" rx="21" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 3" />
      <rect x="44" y="36" width="8" height="24" rx="1" fill="currentColor" fillOpacity="0.85" />
    </svg>
  );
}
