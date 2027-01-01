import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { heldAs, positionKey, pushRecent, removeCombo, saveCombo } from "@cricket/storage";

type FilterCombo = { name: string; query: string; at: number };
import { useAuth } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { storage } from "@/lib/storage";
import { useStore } from "@/lib/use-store";

const SAVED = "cph-saved", COMBOS = "cph-combos", RECENTS = "cph-recents", MERGED = "cph-saved-merged";
const NONE: string[] = [], NO_COMBOS: FilterCombo[] = [];

function useStored<T>(key: string, empty: T): T {
  return useSyncExternalStore((fn) => storage.subscribe(key, fn), () => storage.get(key, empty), () => empty);
}

/** The loaded data's player ids (never loads the data by itself). */
const useIds = () => useStore({ enabled: false }).data?.store?.P?.id as string[] | undefined;
/** Keys by this build's position, whichever form each was stored in. */
const byPosition = (keys: string[], ids?: string[]) => [...new Set(keys.map((k) => positionKey(k, ids)).filter((k): k is string => k != null))];

export const propKey = (idx: number, stat: string, line: number, fmt: number | string) => `prop:${idx}:${stat}:${line}:${fmt}`;

export function parsePropKey(key: string) {
  const [kind, idx, stat, line, fmt] = key.split(":");
  return kind === "prop" && idx !== undefined && stat && line !== undefined && fmt !== undefined ? { idx: Number(idx), stat, line: Number(line), fmt: Number(fmt) } : null;
}

const changed = new Set<(added: boolean) => void>();
/** Told after the account's saved list was written (`added`: a save, not a removal). Notifications watch the list this way. */
export function onSavedChange(fn: (added: boolean) => void): () => void {
  changed.add(fn);
  return () => void changed.delete(fn);
}
const tell = (added: boolean) => changed.forEach((f) => f(added));

export async function fetchKeys(userId: string): Promise<string[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from("saved_items").select("key").eq("user_id", userId);
  if (error) throw error;
  return (data || []).map((r) => r.key as string);
}

/** One copy of the account's list for every star, row and screen: they read it together and a save shows on all of them. */
const savedKey = (userId: string | null) => ["saved-items", userId] as const;
const setKeys = (client: QueryClient, userId: string, fn: (keys: string[]) => string[]) => client.setQueryData<string[]>(savedKey(userId), (cur) => fn(cur ?? NONE));
/** A key already there is left alone: the table has no update rule, so an upsert that rewrites it is refused. */
const KEEP = { onConflict: "user_id,key", ignoreDuplicates: true };

/** Adds one key to the account watchlist (what `toggle` uses too); false when it could not be written. Lets a list row save a line without reading the list itself. */
export async function addSaved(client: QueryClient, userId: string, key: string): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) return false;
  const { error } = await sb.from("saved_items").upsert({ user_id: userId, key }, KEEP);
  if (!error) {
    setKeys(client, userId, (keys) => (keys.includes(key) ? keys : [...keys, key]));
    void client.invalidateQueries({ queryKey: savedKey(userId) });
    tell(true);
  }
  return !error;
}

async function mergeLocalOnce(userId: string) {
  const flag = `${MERGED}:${userId}`;
  if (storage.get(flag, false)) return;
  const sb = getSupabase();
  if (!sb) return;
  const localKeys = storage.get(SAVED, NONE) as string[];
  const localCombos = storage.get(COMBOS, NO_COMBOS) as FilterCombo[];
  if (localKeys.length) await sb.from("saved_items").upsert(localKeys.map((key) => ({ user_id: userId, key })), KEEP);
  if (localCombos.length) await sb.from("saved_combos").upsert(localCombos.map((c) => ({ user_id: userId, name: c.name, query: c.query })), { onConflict: "user_id,name" });
  storage.remove(SAVED);
  storage.remove(COMBOS);
  storage.set(flag, true);
}

/** Account watchlist. Logged out: empty; `toggle` opens sign-in and returns false. */
export function useSaved() {
  const ids = useIds();
  const { user, requireSignIn } = useAuth();
  const client = useQueryClient();
  const uid = user?.id ?? null;
  const { data: list = NONE } = useQuery({
    queryKey: savedKey(uid),
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => { await mergeLocalOnce(uid!); return fetchKeys(uid!); },
  });

  const toggle = useCallback((key: string) => {
    if (!requireSignIn() || !uid) return false;
    const sb = getSupabase();
    if (!sb) return false;
    const cur = client.getQueryData<string[]>(savedKey(uid)) ?? NONE;
    const held = heldAs(cur, key, ids), on = !held.length;
    setKeys(client, uid, () => (on ? [...cur, key] : cur.filter((k) => !held.includes(k))));
    const reread = () => void client.invalidateQueries({ queryKey: savedKey(uid) });
    if (on) {
      void addSaved(client, uid, key).then((ok) => { if (!ok) reread(); });
    } else {
      void sb.from("saved_items").delete().eq("user_id", uid).in("key", held).then(({ error }) => {
        reread();
        if (!error) tell(false);
      });
    }
    return on;
  }, [client, ids, requireSignIn, uid]);

  /** Removes every saved line; the list comes back if the delete fails. */
  const clearAll = useCallback(() => {
    const sb = getSupabase();
    if (!uid || !sb) return;
    const was = list;
    setKeys(client, uid, () => NONE);
    void sb.from("saved_items").delete().eq("user_id", uid).in("key", was).then(({ error }) => {
      void client.invalidateQueries({ queryKey: savedKey(uid) });
      if (!error) tell(false);
    });
  }, [client, list, uid]);

  const view = useMemo(() => byPosition(list, ids), [list, ids]);
  return { list: view, has: (k: string) => view.includes(k), toggle, clearAll };
}

export function useCombos() {
  const { user, requireSignIn } = useAuth();
  const [combos, setCombos] = useState<FilterCombo[]>(NO_COMBOS);
  const uid = user?.id ?? null;

  useEffect(() => {
    if (!uid) { setCombos(NO_COMBOS); return; }
    const sb = getSupabase();
    if (!sb) return;
    void (async () => {
      await mergeLocalOnce(uid);
      const { data } = await sb.from("saved_combos").select("name,query,created_at").eq("user_id", uid).order("created_at", { ascending: false });
      setCombos((data || []).map((r) => ({ name: r.name as string, query: r.query as string, at: r.created_at ? Date.parse(r.created_at as string) : 0 })));
    })();
  }, [uid]);

  const save = useCallback((name: string, query: string) => {
    if (!requireSignIn() || !uid) return false;
    const sb = getSupabase();
    if (!sb) return false;
    const next = saveCombo(combos, name, query) as FilterCombo[];
    const row = next.find((c: FilterCombo) => c.name === String(name || "").trim().slice(0, 40));
    if (!row) return false;
    setCombos(next);
    void sb.from("saved_combos").upsert({ user_id: uid, name: row.name, query: row.query }, { onConflict: "user_id,name" });
    return true;
  }, [combos, requireSignIn, uid]);

  const remove = useCallback((name: string) => {
    if (!requireSignIn() || !uid) return;
    const sb = getSupabase();
    if (!sb) return;
    setCombos(removeCombo(combos, name));
    void sb.from("saved_combos").delete().eq("user_id", uid).eq("name", name);
  }, [combos, requireSignIn, uid]);

  return { combos, save, remove };
}

export function useRecents() {
  const stored = useStored(RECENTS, NONE) as string[], ids = useIds();
  return { recents: useMemo(() => byPosition(stored, ids), [stored, ids]) };
}
export const pushRecentPlayer = (idx: number) => storage.set(RECENTS, pushRecent(storage.get(RECENTS, NONE), `player:${idx}`));
