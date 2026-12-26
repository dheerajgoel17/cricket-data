/** Catalogue of banner slots: sizes and which paths mount them.
 * Keep in sync with `ad_slots` rows in Supabase when remounting.
 * A path not listed here mounts no ads and loads no ad script. */

export type AdSlotId = string;

export type AdSlotDef = {
  id: AdSlotId;
  label: string;
  sizeNote: string;
  /** Path patterns this slot is mounted on (for the admin UI and docs). */
  paths: RegExp[];
};

/** The in-content TipRun places, shared with AdSense (`Shared` in sponsor-banner); never admin, sign-in or design-system pages. */
export const AD_SLOTS: AdSlotDef[] = [
  {
    id: "tiprun_places",
    label: "TipRun places (in content)",
    sizeNote: "Full-bleed strip, about 1.75 × row height, square corners (GIF/PNG/WebP).",
    paths: [/^\/(?!(?:admin|auth|design-system)(?:\/|$))/],
  },
];

export const adSlotById = (id: string) => AD_SLOTS.find((s) => s.id === id);

/** Which catalogue slot a path should mount (if any). */
export function slotForPath(pathname: string): AdSlotId | null {
  for (const s of AD_SLOTS) if (s.paths.some((r) => r.test(pathname))) return s.id;
  return null;
}

export const CREATIVE_BUCKET = "ad-creatives";
export const CREATIVE_MAX_BYTES = 2_097_152;
export const CREATIVE_MIME = ["image/gif", "image/png", "image/webp", "image/jpeg"] as const;
