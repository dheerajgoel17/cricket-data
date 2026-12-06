import type { HomePhase } from "@site/lib/home-phase";
import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

type Icon = ComponentProps<typeof Ionicons>["name"];

/** What a quick action asks a screen to do. Only moves the view onto data the screen already has: no new data, nothing invented. */
export type QuickIntent = { kind: "phase"; phase: HomePhase } | { kind: "day"; day: string };
export type QuickAction = { id: string; label: string; icon: Icon; intent: QuickIntent };

/** The long-press actions per bottom tab (tab route name). A tab not listed has none and long-press does nothing. Fixtures: the phase tabs; Player props: the day strip's "today" (day "0"). */
const ACTIONS: Record<string, QuickAction[]> = {
  index: [
    { id: "live", label: "In play", icon: "radio-outline", intent: { kind: "phase", phase: "live" } },
    { id: "pre", label: "Pre-match", icon: "time-outline", intent: { kind: "phase", phase: "pre" } },
  ],
  props: [{ id: "today", label: "Today", icon: "today-outline", intent: { kind: "day", day: "0" } }],
};

export const quickActions = (tab: string): QuickAction[] => ACTIONS[tab] ?? [];

/**
 * One pending quick action per tab, handed from the tab bar to the screen. A screen that is already mounted hears it through `subscribeQuick`; one that is not (a lazy tab not opened yet)
 * reads it with `takeQuick` when it mounts. `takeQuick` clears it, so it applies once.
 */
const pending = new Map<string, QuickIntent>();
const listeners = new Map<string, Set<(i: QuickIntent) => void>>();

export function requestQuick(tab: string, intent: QuickIntent): void {
  pending.set(tab, intent);
  listeners.get(tab)?.forEach((l) => l(intent));
}

export function takeQuick(tab: string): QuickIntent | undefined {
  const i = pending.get(tab);
  pending.delete(tab);
  return i;
}

export function subscribeQuick(tab: string, l: (i: QuickIntent) => void): () => void {
  const set = listeners.get(tab) ?? new Set();
  listeners.set(tab, set.add(l));
  return () => { set.delete(l); };
}
