/**
 * The toast queue as pure functions (the view is `ui/toast.tsx`). Index 0 is the newest toast, the one in front; older ones sit behind it.
 * A toast with the same key as one already showing is not stacked twice: it replaces it, in front, with a fresh timer.
 */
export type ToastItem = { id: number; key: string; title: string; subtitle?: string; expires: number };
export type ToastInput = { title: string; subtitle?: string; key?: string; ms?: number };

export const TOAST_MAX = 3;
export const TOAST_MS = 2500;

export function pushToast(list: readonly ToastItem[], input: ToastInput, now: number, id: number): ToastItem[] {
  const key = input.key ?? input.title;
  const item: ToastItem = { id, key, title: input.title, subtitle: input.subtitle, expires: now + (input.ms ?? TOAST_MS) };
  return [item, ...list.filter((t) => t.key !== key)].slice(0, TOAST_MAX);
}

export const dropToast = (list: readonly ToastItem[], id: number): ToastItem[] => list.filter((t) => t.id !== id);

/** Ids whose time is up at `now`. */
export const dueToasts = (list: readonly ToastItem[], now: number): number[] => list.filter((t) => t.expires <= now).map((t) => t.id);

/** When to look at the queue next (ms timestamp), or null when it is empty. */
export const nextExpiry = (list: readonly ToastItem[]): number | null => (list.length ? Math.min(...list.map((t) => t.expires)) : null);
