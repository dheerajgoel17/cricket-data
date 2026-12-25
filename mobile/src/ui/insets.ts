import { useSyncExternalStore } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_HEIGHT } from "@/ui/tokens";

export const TAB_DOCK_MARGIN = 10;

/** Screens that draw the floating dock. */
export const DOCK_PATHS = new Set(["/", "/props", "/fancy", "/leagues", "/tips"]);

// what floats above the dock (the live match pill), so a toast can clear it
let above = 0;
const listeners = new Set<() => void>();
export const setAboveDock = (height: number) => { above = height; listeners.forEach((f) => f()); };
export const useAboveDock = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => above, () => above);

/** Keep the last row above the floating dock and the system home indicator. */
export function useScreenInsets(withTabBar = true) {
  const i = useSafeAreaInsets();
  return { top: i.top, bottom: withTabBar ? TAB_BAR_HEIGHT + Math.max(TAB_DOCK_MARGIN, i.bottom) : i.bottom };
}
