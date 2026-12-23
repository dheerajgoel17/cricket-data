import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useLocation } from "react-router-dom";

const kept = new Map<string, unknown>();

/**
 * `useState` for a chip / tab selection that Back restores: the value is remembered against the history entry, so returning to a page shows what was picked
 * there, while opening the page afresh starts from `initial`. For selections that do not belong in the URL (`useQ` is for those that do).
 */
export function useKept<T>(name: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const { key, pathname } = useLocation();
  const id = `${key}|${pathname}|${name}`;
  const [held, setHeld] = useState<{ id: string; value: T }>(() => ({ id, value: kept.has(id) ? (kept.get(id) as T) : initial instanceof Function ? initial() : initial }));
  // a page that stays mounted while the entry changes: Back takes that entry's own value, anything else (a query replace, a push) carries the one on screen
  if (held.id !== id) setHeld({ id, value: kept.has(id) ? (kept.get(id) as T) : held.value });
  useEffect(() => { kept.set(held.id, held.value); }, [held]);
  const set: Dispatch<SetStateAction<T>> = (next) => setHeld((h) => ({ id: h.id, value: next instanceof Function ? next(h.value) : next }));
  return [held.value, set];
}
