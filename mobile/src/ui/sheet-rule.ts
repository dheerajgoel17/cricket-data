/** Drag distance (points) or downward fling speed (points / s) past which a pulled-down sheet closes instead of springing back. */
export const SHEET_CLOSE_DISTANCE = 96;
export const SHEET_CLOSE_VELOCITY = 900;
/** The one rule for letting go of a dragged sheet: close on a long pull or a quick downward flick, otherwise it returns. */
export function shouldCloseSheet(dy: number, vy: number): boolean {
  "worklet";
  return dy > SHEET_CLOSE_DISTANCE || (dy > 16 && vy > SHEET_CLOSE_VELOCITY);
}
