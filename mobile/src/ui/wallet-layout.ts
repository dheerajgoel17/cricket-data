/**
 * Layout maths for `WalletStack` (the overlapping card stack): where each card sits resting, where it goes when one card is opened, and when a drag closes it.
 * Pure numbers, no React; the component feeds them to the UI thread. Numbers are the app's own; the idea (cards stacked by a fixed peek, the opened card sliding to the
 * top, the others fading above and dropping below) is from Maxim Kachurin's Apple Wallet screen, see `wallet-stack.tsx`.
 */
export type CardRole = "idle" | "selected" | "above" | "below";

/** Height of a resting card and how much of each card shows above the next one. */
export const CARD_HEIGHT = 96;
export const PEEK = 44;
/** The opened card grows to this height (its details show in the extra). */
export const OPEN_HEIGHT = 232;
/** Cards pushed below the screen keep this much showing so they read as still there. */
export const BELOW_PEEK = 40;
/** Cards behind the opened one shrink to this scale and fade out. */
export const BEHIND_SCALE = 0.9;
/** A drag down past this share of the viewport height closes the opened card. */
export const CLOSE_RATIO = 0.11;

/** Top edge of card `index` in the resting stack. */
export const stackTop = (index: number, peek = PEEK) => { "worklet"; return index * peek; };

/** Height of the scroll content for `count` cards: the last card shows in full, the rest only their peek. */
export const stackHeight = (count: number, card = CARD_HEIGHT, peek = PEEK) => (count > 0 ? card + peek * (count - 1) : 0);

/** What a card is doing while `selected` (index, -1 for none) is open. */
export const roleOf = (index: number, selected: number): CardRole => { "worklet"; return selected < 0 ? "idle" : index === selected ? "selected" : index < selected ? "above" : "below"; };

/**
 * How far a card is moved off its resting spot. The opened card and the ones above it go to the top of what is on screen (`anchor` is the scroll offset when it opened),
 * the ones below drop to the bottom edge of the viewport; a resting card does not move.
 */
export function slideTarget(role: CardRole, top: number, anchor: number, viewport: number): number {
  "worklet";
  if (role === "idle") return 0;
  if (role === "below") return anchor + viewport - top - BELOW_PEEK;
  return anchor - top;
}

export const scaleOf = (role: CardRole) => { "worklet"; return role === "above" ? BEHIND_SCALE : 1; };

/** True when a downward drag of `dy` points should close the opened card. */
export const closes = (dy: number, viewport: number) => { "worklet"; return dy > viewport * CLOSE_RATIO; };

/** The opened card follows the finger down only (never up), so a drag back up is ignored. */
export const dragOffset = (dy: number) => { "worklet"; return dy > 0 ? dy : 0; };
