// The Fancy.cash logo as plain geometry, drawn by the web (`Logo`), the app (`ui/brand.tsx`), the share cards (`brand-draw.js`) and the icon script.
// Mark: three rising stumps and a flying bail on a 64-unit tile. Wordmark: our own lettering in the same round-ended strokes, so no font is needed.

export const MARK_SIZE = 64;
export const MARK_TILE_RX = 15;
/** Three stumps, shortest first. */
export const STUMPS = [
  { x: 12, y: 36, width: 9, height: 19, rx: 4.5, fill: "#1d8a62" },
  { x: 26, y: 29, width: 9, height: 26, rx: 4.5, fill: "#2fd692" },
  { x: 40, y: 22, width: 9, height: 33, rx: 4.5, fill: "#9af7cd" },
];
export const BAIL = { x: 35, y: 11, width: 17, height: 5, rx: 2.5, fill: "#9af7cd", angle: -18, cx: 43.5, cy: 13.5 };

/** Centre lines of each letter, to be stroked at `WORD_STROKE` with round ends and joins; x-height 13 to 29, ascender 6, descender 39. */
const GLYPHS = {
  f: { w: 13, d: "M3 29V12A6 6 0 0 1 9 6H10.5M3 14H10" },
  a: { w: 16, d: "M16 21A8 8 0 1 1 0 21A8 8 0 1 1 16 21M16 13V29" },
  n: { w: 14, d: "M0 29V13M0 20A7 7 0 0 1 14 20V29" },
  c: { w: 13.7, d: "M13.66 15.34A8 8 0 1 0 13.66 26.66" },
  y: { w: 14, d: "M0 13V22A7 7 0 0 0 14 22M14 13V32A7 7 0 0 1 7 39H5" },
  s: { w: 11.5, d: "M10.5 14.6C9.3 13.6 7.7 13 5.8 13C2.8 13 .7 14.6 .7 17C.7 22.4 11.5 19.8 11.5 25C11.5 27.5 9.2 29 6 29C3.7 29 1.6 28.2 0 26.8" },
  h: { w: 14, d: "M0 29V6M0 20A7 7 0 0 1 14 20V29" },
};
export const WORD_STROKE = 6;
const GAP = 10, PAD = 3;

/** Letters placed along the line: `x` is the offset, `accent` marks ".cash". The dot is the one filled circle. */
export const WORD = (() => {
  const letters = [];
  const dot = { cx: 0, cy: 28, r: 4 };
  let x = PAD, accent = false;
  for (const ch of "fancy.cash") {
    if (ch === ".") { dot.cx = x + 0.8; x += 1.6 + GAP; accent = true; continue; }
    const g = GLYPHS[ch];
    letters.push({ x, d: g.d, accent });
    x += g.w + (ch === "f" ? GAP - 2 : GAP);
  }
  return { letters, dot, width: x - GAP + PAD };
})();

/** The wordmark's box in its own units: the ink from the top of the f to the foot of the y. */
export const WORD_BOX = { x: 0, y: 3, width: WORD.width, height: 39 };
/** Middle of the x-height, the line a mark beside the word is centred on. */
export const WORD_MIDDLE = 21;

/** Wordmark inks: `dark` for dark grounds, `light` for light ones. */
export const WORD_COLORS = {
  dark: { ink: "#ffffff", accent: "#2fd692", dot: "#9af7cd" },
  light: { ink: "#111113", accent: "#157a55", dot: "#1d8a62" },
};

/** Lockup proportions, all relative to the mark's height: the wordmark's unit, the space between, and (stacked) the space under the mark. */
export const LOCKUP = { unit: 0.0172, gap: 0.24, stackUnit: 0.007, stackGap: 0.2 };

export const MARK_TILE = "#1a1a1c";
export const LOGO_VARIANTS = ["full", "mark", "wordmark", "stacked"];

/**
 * Where each part sits, in mark units. `full`: mark then word on one line; `mark`: icon only; `wordmark`: lettering only (cropped to its ink);
 * `stacked`: word centred under the mark. `mark` / `word` are null when the variant leaves them out.
 */
export function logoLayout(variant = "full") {
  if (variant === "mark") return { width: MARK_SIZE, height: MARK_SIZE, mark: { x: 0, y: 0 }, word: null };
  if (variant === "wordmark") return { width: WORD_BOX.width, height: WORD_BOX.height, mark: null, word: { x: 0, y: -WORD_BOX.y, scale: 1 } };
  if (variant === "stacked") {
    const scale = LOCKUP.stackUnit * MARK_SIZE, width = Math.max(MARK_SIZE, WORD_BOX.width * scale), top = MARK_SIZE * (1 + LOCKUP.stackGap);
    return { width, height: top + WORD_BOX.height * scale, mark: { x: (width - MARK_SIZE) / 2, y: 0 }, word: { x: (width - WORD_BOX.width * scale) / 2, y: top - WORD_BOX.y * scale, scale } };
  }
  const scale = LOCKUP.unit * MARK_SIZE, x = MARK_SIZE * (1 + LOCKUP.gap);
  return { width: x + WORD_BOX.width * scale, height: MARK_SIZE, mark: { x: 0, y: 0 }, word: { x, y: MARK_SIZE / 2 - WORD_MIDDLE * scale, scale } };
}

/** The logo as an SVG string, for places with no component tree (the pre-rendered start page, exported files). */
export function logoSvg(variant = "full", { ink = "currentColor", accent = WORD_COLORS.dark.accent, dot = WORD_COLORS.dark.dot, attrs = "" } = {}) {
  const l = logoLayout(variant), n = (v) => +v.toFixed(3);
  const rect = (r, extra = "") => `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${r.rx}" fill="${r.fill}"${extra}/>`;
  const mark = l.mark ? `<g transform="translate(${n(l.mark.x)} ${n(l.mark.y)})"><rect width="${MARK_SIZE}" height="${MARK_SIZE}" rx="${MARK_TILE_RX}" fill="${MARK_TILE}"/>${STUMPS.map((r) => rect(r)).join("")}${rect(BAIL, ` transform="rotate(${BAIL.angle} ${BAIL.cx} ${BAIL.cy})"`)}</g>` : "";
  const word = l.word ? `<g transform="translate(${n(l.word.x)} ${n(l.word.y)}) scale(${n(l.word.scale)})" fill="none" stroke-width="${WORD_STROKE}" stroke-linecap="round" stroke-linejoin="round">${WORD.letters.map((g) => `<path transform="translate(${n(g.x)} 0)" stroke="${g.accent ? accent : ink}" d="${g.d}"/>`).join("")}<circle cx="${n(WORD.dot.cx)}" cy="${WORD.dot.cy}" r="${WORD.dot.r}" fill="${dot}"/></g>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(l.width)} ${n(l.height)}"${attrs ? ` ${attrs}` : ""}>${mark}${word}</svg>`;
}
