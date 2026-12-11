import { useEffect, useState } from "react";
import { dominantColor, onDark } from "@cricket/engine/logo-color.js";

const cache = new Map<string, string | null>();

/** Brand colour read from a crest image (null until read, and when the image has none or blocks reads). Cached per URL; one 32 px canvas read. */
export function useLogoColor(url?: string): string | null {
  const [c, setC] = useState<string | null>(() => (url ? cache.get(url) ?? null : null));
  useEffect(() => {
    if (!url) return setC(null);
    if (cache.has(url)) return setC(cache.get(url) ?? null);
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      let out: string | null = null;
      try {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 32;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx?.drawImage(img, 0, 0, 32, 32);
        const hex = ctx ? dominantColor(ctx.getImageData(0, 0, 32, 32).data) : null;
        out = hex ? onDark(hex) : null;
      } catch { out = null; }
      cache.set(url, out);
      if (live) setC(out);
    };
    img.onerror = () => { cache.set(url, null); };
    img.src = url;
    return () => { live = false; };
  }, [url]);
  return c;
}
