import { useMemo } from "react";
import { liveStripList } from "@/lib/live-strip";
import { fixturePath, push } from "@/lib/nav";
import { useRail } from "@/lib/use-rail";
import { MiniPlayer } from "@/ui/mini-player";

/**
 * The live match strip above the dock: the first match in play with both scores (`+N` for the others); a tap expands it into a panel of every match in play (`MiniPlayer`),
 * a row opens that match, a drag down or a tap outside folds it back. Glass on iOS 26, the solid control surface elsewhere. Shows nothing when no match is in play.
 */
export function LiveStrip({ bottom }: { bottom: number }) {
  const { items } = useRail();
  const matches = useMemo(() => liveStripList(items), [items]);
  if (!matches.length) return null;
  return <MiniPlayer matches={matches} bottom={bottom} onOpen={(id) => push(fixturePath(id))} />;
}
