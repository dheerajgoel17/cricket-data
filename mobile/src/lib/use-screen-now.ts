import { useIsFocused } from "expo-router";
import { useNow } from "@/lib/use-now";

/** `useNow` for a screen: the clock stops while the screen is not the one on top (a pushed page behind another, a tab not shown). */
export function useScreenNow(ms = 30_000): number {
  return useNow(ms, !useIsFocused());
}
