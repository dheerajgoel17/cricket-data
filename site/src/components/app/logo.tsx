import { BAIL, logoLayout, MARK_SIZE, MARK_TILE, MARK_TILE_RX, STUMPS, WORD, WORD_STROKE } from "@cricket/engine/logo.js";
import { cn } from "@/lib/utils";

export type LogoVariant = "full" | "mark" | "wordmark" | "stacked";

/**
 * The Fancy.cash logo, inline SVG (engine/logo.js holds the drawing). `full` mark and name, `mark` icon only, `wordmark` name only, `stacked` name under the mark.
 * Size it by height (`h-9`); the width follows. The name takes the surrounding text colour and ".cash" the theme's green. Decorative: the caller names the link or heading.
 */
export function Logo({ variant = "full", className }: { variant?: LogoVariant; className?: string }) {
  const layout = logoLayout(variant);
  return (
    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className={cn("block h-9 w-auto shrink-0", className)} aria-hidden>
      {layout.mark && (
        <g transform={`translate(${layout.mark.x} ${layout.mark.y})`}>
          <rect width={MARK_SIZE} height={MARK_SIZE} rx={MARK_TILE_RX} fill={MARK_TILE} />
          {STUMPS.map((r) => <rect key={r.x} {...r} />)}
          <rect x={BAIL.x} y={BAIL.y} width={BAIL.width} height={BAIL.height} rx={BAIL.rx} fill={BAIL.fill} transform={`rotate(${BAIL.angle} ${BAIL.cx} ${BAIL.cy})`} />
        </g>
      )}
      {layout.word && (
        <g transform={`translate(${layout.word.x} ${layout.word.y}) scale(${layout.word.scale})`} fill="none" strokeWidth={WORD_STROKE} strokeLinecap="round" strokeLinejoin="round">
          {WORD.letters.map((g) => <path key={g.x} d={g.d} transform={`translate(${g.x} 0)`} className={g.accent ? "stroke-primary" : "stroke-current"} />)}
          <circle cx={WORD.dot.cx} cy={WORD.dot.cy} r={WORD.dot.r} className="fill-primary" />
        </g>
      )}
    </svg>
  );
}
