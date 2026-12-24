/**
 * Which update the installed app needs, as pure functions (the reading and the prompts are `update-store.ts` and `ui/update.tsx`).
 * Everything fails open: a release file that is missing, unreadable or wrong asks for nothing.
 */
export type Release = { latest: string; min: string; url: string; notes: string };
export type BuildKind = "none" | "optional" | "required";

/** "0.3.0" (a leading "v" allowed) as numbers; null for anything else. */
function parts(v: unknown): number[] | null {
  const m = typeof v === "string" ? /^v?(\d+(?:\.\d+){0,3})$/.exec(v.trim()) : null;
  return m ? m[1].split(".").map(Number) : null;
}

/** -1, 0 or 1 as `a` is older than, the same as or newer than `b` (missing places are zero); null when either is not a version. */
export function compareVersions(a: unknown, b: unknown): -1 | 0 | 1 | null {
  const x = parts(a), y = parts(b);
  if (!x || !y) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/**
 * This platform's entry of the published file (`config/app_release.json`); null without a usable `latest` and an https download link (with nothing to download there is nothing to ask).
 * A `min` that is not a version, or is above `latest` (a typo that would lock out every install, the newest included), is dropped.
 */
export function parseRelease(doc: unknown, platform: string): Release | null {
  const e = (doc as Record<string, any> | null | undefined)?.[platform];
  if (!e || !parts(e.latest) || typeof e.url !== "string" || !/^https:\/\/\S+$/i.test(e.url)) return null;
  const c = compareVersions(e.min, e.latest);
  return { latest: e.latest.trim(), min: c === null || c > 0 ? "" : e.min.trim(), url: e.url, notes: typeof e.notes === "string" ? e.notes.trim() : "" };
}

/** Required below `min`, optional below `latest`, otherwise nothing. */
export function buildKind(installed: unknown, release: Release | null): BuildKind {
  if (!release) return "none";
  if (compareVersions(installed, release.min) === -1) return "required";
  return compareVersions(installed, release.latest) === -1 ? "optional" : "none";
}

/** The optional prompt is offered once per published version: "Not now" holds until a newer one is out. */
export const shouldPrompt = (kind: BuildKind, release: Release | null, dismissed: string | undefined): boolean => kind === "optional" && !!release && dismissed !== release.latest;

/** Coming back to the app asks again only after a while: half an hour after an answer, a minute after a failure (offline). */
export const RECHECK_MS = 30 * 60_000;
export const RETRY_MS = 60_000;
export const isDue = (last: { at: number; ok: boolean } | null, now: number): boolean => !last || now - last.at >= (last.ok ? RECHECK_MS : RETRY_MS) || now < last.at;
