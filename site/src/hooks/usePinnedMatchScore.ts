import { useEffect, useState, type RefObject } from "react";

export type PinScore = { a: string; b: string; aScore: string | null; bScore: string | null; badge: string; livePulse: boolean; session: boolean };

export function usePinnedMatchScore(
  boardRef: RefObject<HTMLDivElement | null>,
  onPin: ((score: PinScore | null) => void) | undefined,
  { a, b, aScore, bScore, badge, livePulse, session }: PinScore,
) {
  const [pinned, setPinned] = useState(false);
  const enabled = !!onPin;
  useEffect(() => {
    const board = boardRef.current;
    if (!enabled || !board || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPinned(!entry.isIntersecting);
    }, { root: null, threshold: 0, rootMargin: "-56px 0px 0px 0px" }); // header-h (3.5rem); IO accepts only px/%
    observer.observe(board);
    return () => observer.disconnect();
  }, [boardRef, enabled]);

  // Live scores and countdowns re-render the detailed board. Update the sticky
  // strip in place; clearing it while reinstalling an observer changes layout.
  useEffect(() => {
    onPin?.(pinned ? { a, b, aScore, bScore, badge, livePulse, session } : null);
  }, [onPin, pinned, a, b, aScore, bScore, badge, livePulse, session]);
  useEffect(() => () => onPin?.(null), [onPin]);
}
