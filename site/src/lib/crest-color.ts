import { dominantColor } from "@cricket/engine/entity-accents.js";

/**
 * The colour of a side's crest or flag, for the pages of sides with no curated accent (engine/entity-accents.js). Images are read at 48 px through a canvas
 * (the crest storage and the flag host both allow it); the first image that has a colour wins, so a white crest hands over to the flag. Answers are kept
 * for the session and in localStorage, so a page tints on first paint the next time.
 */
type Reader = (url: string) => Promise<Uint8ClampedArray | null>;

const KEY = "crest-color:v1:";
const memo = new Map<string, string | null>();

const readPixels: Reader = (url) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 48;
      const x = c.getContext("2d", { willReadFrequently: true });
      x?.drawImage(img, 0, 0, 48, 48);
      resolve(x ? x.getImageData(0, 0, 48, 48).data : null);
    } catch { resolve(null); } // a tainted canvas
  };
  img.onerror = () => resolve(null);
  img.src = url;
});

const stored = (name: string) => { try { return localStorage.getItem(KEY + name); } catch { return null; } };
const store = (name: string, hex: string | null) => { try { if (hex) localStorage.setItem(KEY + name, hex); } catch { /* private mode */ } };

export async function crestColor(name: string, urls: string[], read: Reader = readPixels): Promise<string | null> {
  if (memo.has(name)) return memo.get(name) ?? null;
  const kept = stored(name);
  if (kept) { memo.set(name, kept); return kept; }
  for (const url of urls) {
    const px = await read(url);
    const hex = px ? dominantColor(px) : null;
    if (hex) { memo.set(name, hex); store(name, hex); return hex; }
  }
  memo.set(name, null); // nothing to read: the caller falls to the stable colour; not stored, so a later crest is still tried
  return null;
}

/** For tests. */
export const forgetCrestColors = () => memo.clear();
