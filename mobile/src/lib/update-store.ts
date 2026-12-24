import { useSyncExternalStore } from "react";
import { Linking, Platform } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { fetchOta, restartIntoUpdate, type OtaResult } from "@/lib/ota";
import { API_TIMEOUT_MS, fetchWithin } from "@/lib/net";
import { raw } from "@/lib/storage";
import { buildKind, compareVersions, isDue, parseRelease, type BuildKind, type Release } from "@/lib/update-version";
import { toast } from "@/ui/toast";

/**
 * The app's one view of updates, shared by the prompts and the "Check for updates" row (`ui/update.tsx`).
 * The published versions are a file in the repository (`config/app_release.json`, read at view time like the Home rail's settings); `EXPO_PUBLIC_RELEASE_URL` points somewhere else.
 * Nothing about a required update is stored on the device: a launch that cannot read the file behaves as usual.
 */
const RELEASE_URL = process.env.EXPO_PUBLIC_RELEASE_URL || "https://raw.githubusercontent.com/dheerajgoel17/cricket-data/main/config/app_release.json";
const DISMISSED = "update.dismissed";

/** The installed build's version: the native runtime version is the app version (app.config.js); a build without updates has only the config's. */
export const INSTALLED = compareVersions(Updates.runtimeVersion, "0") === null ? (Constants.expoConfig?.version ?? "") : (Updates.runtimeVersion as string);

export type UpdateState = {
  kind: BuildKind;
  release: Release | null;
  dismissed: string | undefined;
  /** A downloaded JavaScript update is waiting for a restart. */
  otaReady: boolean;
  checking: boolean;
  /** What the last asked-for check found, for the row. */
  checked: "latest" | "failed" | null;
};

let state: UpdateState = { kind: "none", release: null, dismissed: undefined, otaReady: false, checking: false, checked: null };
const listeners = new Set<() => void>();
const set = (next: Partial<UpdateState>) => { state = { ...state, ...next }; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useUpdate = () => useSyncExternalStore(subscribe, () => state, () => state);

let lastBuild: { at: number; ok: boolean } | null = null;
let lastOta: { at: number; ok: boolean } | null = null;
let buildRun: Promise<boolean> | null = null;
let otaRun: Promise<OtaResult> | null = null;

/** Read the published versions; false when they could not be read (what was known stays). */
export function checkBuild(): Promise<boolean> {
  if (Platform.OS === "web") return Promise.resolve(true);
  buildRun ??= (async () => {
    let ok = false;
    try {
      const doc = await fetchWithin(RELEASE_URL, { headers: { "cache-control": "no-cache" } }, API_TIMEOUT_MS, async (r) => (r.ok ? r.json() : null));
      if (doc) {
        const release = parseRelease(doc, Platform.OS);
        set({ release, kind: buildKind(INSTALLED, release), dismissed: raw.get(DISMISSED) });
        ok = true;
      }
    } catch { /* offline, or not the file: carry on */ }
    lastBuild = { at: Date.now(), ok };
    buildRun = null;
    return ok;
  })();
  return buildRun;
}

export function checkOta(): Promise<OtaResult> {
  otaRun ??= (async () => {
    const r = await fetchOta();
    lastOta = { at: Date.now(), ok: r !== "failed" };
    otaRun = null;
    if (r === "ready" && !state.otaReady) {
      set({ otaReady: true });
      toast({ title: "Update ready", subtitle: "It applies the next time the app opens", ms: 4000 });
    }
    return r;
  })();
  return otaRun;
}

/** Coming back to the app: ask again for whatever is due. */
export function checkDue(now = Date.now()) {
  if (isDue(lastBuild, now)) void checkBuild();
  if (isDue(lastOta, now)) void checkOta();
}

/** The "Check for updates" row. What it finds is shown in the row, so the optional prompt is not also raised for it. */
export async function checkNow() {
  if (state.checking) return;
  set({ checking: true, checked: null });
  const [read, ota] = await Promise.all([checkBuild(), checkOta()]);
  if (state.kind === "optional") dismissUpdate();
  set({ checking: false, checked: !read || ota === "failed" ? "failed" : "latest" });
}

export function dismissUpdate() {
  if (!state.release) return;
  raw.set(DISMISSED, state.release.latest);
  set({ dismissed: state.release.latest });
}

export function download() {
  if (!state.release) return;
  Linking.openURL(state.release.url).catch(() => toast("Could not open the download page"));
}

export function restart() {
  restartIntoUpdate().catch(() => toast({ title: "Could not restart", subtitle: "The update applies the next time the app opens" }));
}
