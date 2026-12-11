// Brand colour of a crest: the most common vivid colour in its pixels. Pure over RGBA bytes (a canvas read in the browser).
// Transparent, near-white, near-black and grey pixels are ignored; bins are 5 bits of hue-ish RGB, weighted by saturation.

const toHex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** `data`: Uint8ClampedArray RGBA. Returns "#rrggbb" or null when the image has no vivid colour. */
export function dominantColor(data) {
  const bins = new Map();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 200) continue;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx > 235 && mn > 215) continue; // white
    if (mx < 40) continue; // black
    const sat = mx ? (mx - mn) / mx : 0;
    if (sat < 0.35) continue; // grey / silver / washed out
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = bins.get(k) || { w: 0, r: 0, g: 0, b: 0 };
    e.w += sat; e.r += r * sat; e.g += g * sat; e.b += b * sat;
    bins.set(k, e);
  }
  let best = null;
  for (const e of bins.values()) if (!best || e.w > best.w) best = e;
  return best ? toHex(best.r / best.w, best.g / best.w, best.b / best.w) : null;
}

/** Lift a colour that would sink into the dark theme (relative luminance under ~0.12) toward white; leaves bright ones alone. */
export function onDark(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.3) return hex;
  const t = Math.min(0.5, (0.3 - lum) * 1.6);
  return toHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t);
}

/** Squared-free RGB distance, 0..441. */
export function colorDistance(a, b) {
  const [p, q] = [a, b].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
