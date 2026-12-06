/** Pure maths for a sortable `DataTable`. Sorting is the reader's choice: with no column chosen the rows keep the order they were given (in-play lines first, AGENTS.md rule 9a). */
export type SortDir = "asc" | "desc";
export type SortState = { col: number; dir: SortDir } | null;
export type SortValue = number | string | null | undefined;

/** Tap cycle on a header: a new column starts high-to-low (the numbers a reader wants first), a second tap flips it, a third clears it. */
export function nextSort(cur: SortState, col: number): SortState {
  if (!cur || cur.col !== col) return { col, dir: "desc" };
  return cur.dir === "desc" ? { col, dir: "asc" } : null;
}

/** Arrow turn in degrees for a header (0 = pointing down = high-to-low). Worklet: read on the UI thread. */
export const arrowDeg = (dir: SortDir | undefined) => { "worklet"; return dir === "asc" ? 180 : 0; };

/** Row indexes in display order. Stable; empty values (null / NaN / blank) go last whichever way it runs; strings compare by locale. */
export function sortedOrder(values: SortValue[][], sort: SortState): number[] {
  const idx = values.map((_, i) => i);
  if (!sort) return idx;
  const sgn = sort.dir === "asc" ? 1 : -1;
  const empty = (v: SortValue) => v == null || v === "" || (typeof v === "number" && Number.isNaN(v));
  return idx.sort((a, b) => {
    const x = values[a][sort.col], y = values[b][sort.col];
    const ex = empty(x), ey = empty(y);
    if (ex || ey) return ex === ey ? a - b : ex ? 1 : -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return c ? c * sgn : a - b;
  });
}

/** Which columns can be sorted: those with at least one real value. */
export const sortableCols = (values: SortValue[][], n: number) =>
  Array.from({ length: n }, (_, c) => values.some((r) => r[c] != null && r[c] !== ""));
