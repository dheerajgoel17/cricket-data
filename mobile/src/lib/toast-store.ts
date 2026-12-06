/** The app's one transient message ("Saved", "Removed"): a single slot, newest wins, gone after `TOAST_MS`. Pure and framework-free so the timing is tested; `ui/toast.tsx` draws it. */
export const TOAST_MS = 2200;

export type ToastMessage = { id: number; text: string };

let current: ToastMessage | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export function showToast(text: string): void {
  if (timer) clearTimeout(timer);
  current = { id: ++seq, text };
  timer = setTimeout(hideToast, TOAST_MS);
  emit();
}

export function hideToast(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (current) { current = null; emit(); }
}

export const getToast = (): ToastMessage | null => current;

export function subscribeToast(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
