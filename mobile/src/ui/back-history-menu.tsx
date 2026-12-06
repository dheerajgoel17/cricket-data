/**
 * The pages behind the current one, listed under the round back button when it is held. The trail logic (visited paths, cut back on a revisit, step back n pages) is adapted from
 * "Custom back-history menu" by Solarin Johnson (github.com/Solarin-Johnson/my-app, `components/custom-back/index.tsx`; no licence file upstream, credited on the owner's decision).
 * Theirs: that trail idea and the long-press-to-open, tap-an-entry-to-jump behaviour. Ours: the panel is the app's `TabPopover` (Ritesh's popover motion, `Glass`, `spring.settle`),
 * the registry is `lib/back-history.ts` (bounded, tab roots reset it, titles come from `PageHeader`), and the jump is `router.dismiss(n)`. One host at the root draws it over the screen.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "expo-router";
import { backEntries, getMenu, jumpBack, setMenu, subscribeMenu, visit, type BackEntry } from "@/lib/back-history";
import { TabPopover, type PopoverItem } from "@/ui/tab-popover";

type Row = PopoverItem & BackEntry;

/** Mount once in the root layout, after the stack: tracks the page on screen and draws the menu while it is open. */
export function BackHistoryHost() {
  const path = usePathname();
  const menu = useSyncExternalStore(subscribeMenu, getMenu, getMenu);
  useEffect(() => { visit(path); setMenu(null); }, [path]);
  const close = useCallback(() => setMenu(null), []);
  if (!menu) return null;
  const rows: Row[] = backEntries(path).map((e) => ({ ...e, id: e.path, label: e.title, icon: "chevron-back" }));
  if (!rows.length) return null;
  return <TabPopover actions={rows} anchorX={menu.x} top={menu.y} label="Close earlier pages" onPick={(r) => jumpBack(r.steps)} onClose={close} />;
}
