import * as Updates from "expo-updates";

/**
 * Over-the-air updates: ask the update server whether a newer JavaScript bundle exists for this build's runtime and download it in the background. It takes over on the next launch,
 * or at once when the person asks (`restartIntoUpdate`); never a reload under their finger. "off" in development, on the web and in a build made without an update URL.
 * A change that touched native code has another runtime version and is never offered to this build (it needs a new APK).
 */
export type OtaResult = "off" | "ready" | "latest" | "failed";

export async function fetchOta(): Promise<OtaResult> {
  if (__DEV__ || !Updates.isEnabled) return "off";
  try {
    const r = await Updates.checkForUpdateAsync();
    if (!r.isAvailable && !r.isRollBackToEmbedded) return "latest";
    const f = await Updates.fetchUpdateAsync();
    return f.isNew || f.isRollBackToEmbedded ? "ready" : "latest";
  } catch {
    return "failed"; // offline or the server is down: the app keeps the bundle it has
  }
}

export const restartIntoUpdate = () => Updates.reloadAsync();
