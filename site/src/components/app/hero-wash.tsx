import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { entityAccent, stableAccent } from "@cricket/engine/entity-accents.js";
import { usePageWash } from "@/lib/header-slot";
import { useData } from "@/lib/data";
import { flagUrl, teamLogos } from "@/lib/assets";
import { crestColor } from "@/lib/crest-color";

const DEFAULT_H = 220;

/**
 * Entity tint behind a scroll hero (app `EntityHeroWash` twin). Lives in document flow so it scrolls away with identity —
 * never a fixed screen wash. Pass `side` (a team name) for the side's own colour (`useSideAccent`), or `accent` for a fixed one; neither: brand primary.
 */
export function HeroWash({
  accent,
  side,
  wash = true,
  height = DEFAULT_H,
  page,
  className,
  children,
  style,
}: {
  accent?: string | null;
  /** A team name: the page takes that side's colour (curated, else its crest or flag, else a fixed tone for the name). */
  side?: string | null;
  wash?: boolean;
  height?: number;
  /** Tint the whole top of the page (behind the header and the sticky chips) instead of a block under them. */
  page?: boolean;
  className?: string;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const sideHex = useSideAccent(side);
  const hex = !wash ? null : side ? sideHex : accent || "var(--primary)"; // a side whose crest is still being read stays neutral, never a flash of the wrong colour
  usePageWash(page ? hex : null);
  return (
    <div className={cn("relative", className)} style={style}>
      {hex && !page ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-0"
          style={{
            height,
            background: `linear-gradient(to bottom, color-mix(in srgb, ${hex} 35%, transparent), color-mix(in srgb, ${hex} 8%, transparent), transparent)`,
          }}
        />
      ) : null}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/** Curated side accent, or null when unmapped. */
export function sideAccent(name?: string | null) {
  return name ? entityAccent(name) : null;
}

/**
 * The colour of a side's page, always from the side itself: the curated kit colour (engine/entity-accents.js), else the dominant colour of its crest or flag
 * (`crestColor`), else a fixed tone for the name (`stableAccent`). Null for no side, and while a crest is being read.
 */
export function useSideAccent(name?: string | null) {
  const { photos } = useData();
  const curated = name ? entityAccent(name) : null;
  const ready = Object.keys(photos).length > 0; // the photo map arrives after the first paint; without it a crest cannot be found yet
  const [read, setRead] = useState<{ name: string; hex: string | null } | null>(null);
  useEffect(() => {
    if (!name || curated || !ready) return;
    let live = true;
    const urls = [...teamLogos(photos, name), flagUrl(name, 80)].filter(Boolean) as string[];
    void crestColor(name, urls).then((hex) => { if (live) setRead({ name, hex }); });
    return () => { live = false; };
  }, [name, curated, ready, photos]);
  if (!name) return null;
  if (curated) return curated;
  return read?.name === name ? read.hex ?? stableAccent(name) : null;
}
