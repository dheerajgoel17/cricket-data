// The React side of notifications: the settings as state, and the sync with the saved list behind them.
import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { storeQuery } from "@/lib/data";
import { enable, readRegistration, readSettings, saveSettings, subscribeRegistration, subscribeSettings, sync } from "@/lib/push";
import { DEFAULT_SETTINGS, NO_WATCH, watchFromKeys, type PushSettings, type Watch } from "@/lib/push-core";
import { fetchKeys } from "@/lib/saved";
import { positionKey } from "@cricket/storage";

async function loadWatch(client: QueryClient, uid: string | null): Promise<Watch> {
  if (!uid) return NO_WATCH;
  const keys = await fetchKeys(uid);
  if (!keys.length) return NO_WATCH;
  const { store } = (await client.ensureQueryData(storeQuery)) as any;
  // a line saved by permanent id is watched like one saved by position
  const here = keys.map((k) => positionKey(k, store.P.id)).filter((k): k is string => k != null);
  return watchFromKeys(here, { pid: (i) => store.P.id[i], team: (i) => (store.teams[i] ? store.teamName(i) : undefined) });
}

export function usePushSync() {
  const client = useQueryClient();
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  // until the sign-in is read back nobody is "signed out": syncing then would empty the watched list
  return useCallback(async () => (loading ? true : sync(() => loadWatch(client, uid))), [client, uid, loading]);
}

export function usePush() {
  const settings = useSyncExternalStore(subscribeSettings, readSettings, () => DEFAULT_SETTINGS);
  const registered = useSyncExternalStore(subscribeRegistration, readRegistration, () => null) !== null;
  const run = usePushSync();
  const change = useCallback(async (next: Partial<PushSettings>) => { saveSettings(next); return run(); }, [run]);
  const turnOn = useCallback(async () => {
    const r = await enable();
    if (r === "on") void run();
    return r;
  }, [run]);
  return { settings, registered, change, turnOn, sync: run };
}
