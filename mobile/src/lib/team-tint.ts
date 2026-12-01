/**
 * The band colour for a side: the team colour (a `#rrggbb` or the `hsl(h 50% 30%)` the site's `teamColor` falls back to) mixed 55% into the page, so two team colours
 * never fight (the site's `color-mix(in srgb, colour 55%, #101014)`). React Native has no `color-mix`, so the mix is done here.
 */
const PAGE: [number, number, number] = [16, 16, 20];

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

export function parseColour(css: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(css.trim());
  if (hex) { const n = parseInt(hex[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const hsl = /^hsl\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)%[\s,]+(\d+(?:\.\d+)?)%\s*\)$/i.exec(css.trim());
  if (hsl) return hslToRgb(Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100);
  return PAGE;
}

export function teamTint(css: string, amount = 0.55): string {
  const c = parseColour(css);
  const [r, g, b] = c.map((v, i) => Math.round(v * amount + PAGE[i] * (1 - amount)));
  return `rgb(${r},${g},${b})`;
}
