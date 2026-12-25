// The Fancy.cash logo on a canvas, the same drawing as the site's `Logo` (engine/logo.js), in the dark-ground inks. Shared by the link card and the poster.
// The lettering is stroked paths: outside a browser set `globalThis.Path2D` from the canvas library first (api/og.js).
import { BAIL, logoLayout, MARK_SIZE, MARK_TILE, MARK_TILE_RX, STUMPS, WORD, WORD_COLORS, WORD_STROKE } from "./logo.js";

export function drawBrandMark(g, x, y, size) {
  g.save(); g.translate(x, y); g.scale(size / MARK_SIZE, size / MARK_SIZE);
  g.fillStyle = MARK_TILE; g.beginPath(); g.roundRect(0, 0, MARK_SIZE, MARK_SIZE, MARK_TILE_RX); g.fill();
  for (const r of STUMPS) { g.fillStyle = r.fill; g.beginPath(); g.roundRect(r.x, r.y, r.width, r.height, r.rx); g.fill(); }
  g.translate(BAIL.cx, BAIL.cy); g.rotate((BAIL.angle * Math.PI) / 180); g.fillStyle = BAIL.fill; g.beginPath(); g.roundRect(-BAIL.width / 2, -BAIL.height / 2, BAIL.width, BAIL.height, BAIL.rx); g.fill();
  g.restore();
}

/** The full logo with the mark's top-left at (x, y) and the mark `size` tall. Returns the group's width. */
export function drawBrand(g, x, y, size) {
  const { word } = logoLayout("full"), k = size / MARK_SIZE, inks = WORD_COLORS.dark;
  drawBrandMark(g, x, y, size);
  g.save(); g.translate(x + word.x * k, y + word.y * k); g.scale(word.scale * k, word.scale * k);
  g.lineWidth = WORD_STROKE; g.lineCap = "round"; g.lineJoin = "round";
  for (const l of WORD.letters) {
    g.save(); g.translate(l.x, 0); g.strokeStyle = l.accent ? inks.accent : inks.ink; g.stroke(new globalThis.Path2D(l.d)); g.restore();
  }
  g.fillStyle = inks.dot; g.beginPath(); g.arc(WORD.dot.cx, WORD.dot.cy, WORD.dot.r, 0, Math.PI * 2); g.fill();
  g.restore();
  return brandWidth(size);
}

/** Width of the group `drawBrand` draws, so it can be right-aligned. */
export function brandWidth(size) {
  return (logoLayout("full").width * size) / MARK_SIZE;
}

/** The visible part of a logo: source logos carry transparent padding, so a crest drawn "full size" is cropped to its non-transparent pixels first. Returns {sx, sy, sw, sh} in image pixels (the whole image when it cannot be read). */
export function visibleBounds(createCanvas, img) {
  const whole = { sx: 0, sy: 0, sw: img.width, sh: img.height };
  try {
    const k = Math.min(1, 400 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    const c = createCanvas(w, h), g = c.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0 || y1 < y0) return whole;
    return { sx: x0 / k, sy: y0 / k, sw: (x1 - x0 + 1) / k, sh: (y1 - y0 + 1) / k };
  } catch { return whole; }
}
