/** Pure sizing for `ExpandableFab` (tested in `expandable-fab-layout.test.ts`): the closed circle and the open panel, and the corner radius between them. */
export const FAB_SIZE = 56;
export const FAB_ROW = 52;
export const FAB_PAD = 8;
export const FAB_PANEL_WIDTH = 220;

/** Open panel size for `count` action rows, capped to `maxWidth` so it never overflows a narrow screen. */
export function panelSize(count: number, maxWidth: number) {
  const rows = Math.max(0, Math.floor(count));
  return { width: Math.min(FAB_PANEL_WIDTH, Math.max(FAB_SIZE, maxWidth)), height: FAB_PAD * 2 + rows * FAB_ROW };
}

/** Width / height / radius at progress `p` (0 closed, 1 open); the radius eases from a full circle to `openRadius`. */
export function blend(p: number, open: { width: number; height: number }, openRadius: number) {
  "worklet"; // called inside an animated style on the UI thread
  const k = Math.min(1, Math.max(0, p));
  return { width: FAB_SIZE + (open.width - FAB_SIZE) * k, height: FAB_SIZE + (open.height - FAB_SIZE) * k, radius: FAB_SIZE / 2 + (openRadius - FAB_SIZE / 2) * k };
}

/** Plain text for the system share sheet: one line per saved line, "Player · Stat line". */
export function shareText(rows: { name: string; stat: string; line: number }[]) {
  return rows.length ? "Saved lines\n" + rows.map((r) => `${r.name} · ${r.stat} ${r.line}`).join("\n") : "";
}
