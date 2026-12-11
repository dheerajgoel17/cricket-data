/**
 * Dynamic page theme for entity pages (player, team), after Apple Music album pages: one colour re-themes the canvas, the card and control surfaces, the
 * secondary ink and the primary action. The product is dark only, so the canvas is always a deep, quiet version of the entity's colour (same hue, saturation
 * held between 30% and 55%, lightness about 14%) and every surface is the same hue a step lighter, so the page reads as one tone, never as a grey wash over a
 * colour. The ink stays white; secondary ink is white at 62% so the tint shows through it; the action turns white. Hit / miss / amber stay as they are.
 */
type Rgb = [number, number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const css = (c: Rgb) => `rgb(${c[0]} ${c[1]} ${c[2]})`;

export function parseHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Hue 0-360, saturation and lightness 0-1. */
export function toHsl([r, g, b]: Rgb): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min, l = (max + min) / 2;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}

/** Relative luminance (WCAG), 0 black to 1 white. */
export function luminance([r, g, b]: Rgb) {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** hue / saturation / lightness of the page's canvas for an accent. Yellows go olive when darkened, so they are pulled toward amber and kept quieter. */
export function tintOf(accent: Rgb): { h: number; s: number; l: number } {
  const [h0, s0, l0] = toHsl(accent);
  const warm = h0 >= 35 && h0 <= 75;
  return {
    h: warm ? 38 + (h0 - 35) * 0.25 : h0,
    s: clamp(s0 * 0.8, 0.3, 0.55) * (warm ? 0.85 : 1),
    l: l0 < 0.3 ? 0.155 : 0.135, // a dark accent (navy, maroon) needs a touch more light to read as a colour at all
  };
}

/** The CSS variables for a tinted page, or null when the accent is not a hex colour. */
export function pageTheme(hex: string): Record<string, string> | null {
  const accent = parseHex(hex);
  if (!accent) return null;
  const { h, s, l } = tintOf(accent);
  const step = (d: number, k = 0.9) => css(fromHsl(h, s * k, l + d));
  return {
    "--background": css(fromHsl(h, s, l)),
    "--card": step(0.04),
    "--muted": step(0.04),
    "--popover": step(0.08),
    "--secondary": step(0.08),
    "--accent": step(0.11),
    "--segment-thumb": step(0.2, 0.7),
    "--input": step(0.22, 0.7),
    "--muted-foreground": "rgb(255 255 255 / 0.62)",
    "--action": "rgb(255 255 255)",
    "--action-foreground": css(fromHsl(h, s, 0.08)),
  };
}
