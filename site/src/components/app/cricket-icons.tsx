import type { SVGProps } from "react";

/** Batting / bowling marks (currentColor, 24 grid). Heroicons has no cricket glyphs. Decorative (hidden from screen readers) unless given an aria-label. */
export function BatIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden={props["aria-label"] ? undefined : true} {...props}>
      <g transform="rotate(45 12 12)">
        <rect x="8.5" y="8" width="7" height="15" rx="2" />
        <rect x="11" y="0.5" width="2" height="8" rx="1" />
      </g>
    </svg>
  );
}

export function BallIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden={props["aria-label"] ? undefined : true} {...props}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M6.5 5.5c3 3.5 3 9.5 0 13M17.5 5.5c-3 3.5-3 9.5 0 13" />
    </svg>
  );
}
