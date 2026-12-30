/* eslint-disable @typescript-eslint/no-explicit-any */
import { modelSide, sideRate as engineSideRate } from "@cricket/engine/props-view.js";
import type { Win } from "@site/lib/screener";
import type { Row } from "@/lib/hot";

/** The row with the model's projection on it (`edge` and `side`, from the shared `modelSide`): the better of the over and the under over the window shown (the last 10 games by default), as on the site. */
export function withModelSide(r: Row, win: Win = "l10"): Row {
  let seen = projected.get(r);
  if (!seen) projected.set(r, seen = new Map());
  let out = seen.get(win);
  if (!out) {
    const { edge, side } = modelSide(r[win], r.prior, r.over, r.under) as { edge: number | null; side: "over" | "under" };
    seen.set(win, out = { ...r, edge, side });
  }
  return out;
}
// a scored row never changes, so its projection is worked out once per window: the same object keeps a memoized row from rendering again when only the live feed moved
const projected = new WeakMap<Row, Map<Win, Row>>();

/** The hit rate on the side the model leans to (what the home order uses). */
export const sideRate = (r: Row): number | null => engineSideRate(r.l10.p, r.side ?? "over");
