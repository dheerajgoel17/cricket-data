/**
 * Curated side → accent hex for hero-bound washes (web HeroWash / app EntityHeroWash).
 * Keys match `teamKey` folding (SAME_SIDE + women strip). Unknown sides return null; UI may fall back to brand primary.
 */
import { SAME_SIDE } from "./util.js";

/** Same fold as `teamKey` in lines.js / live.js — keep equal so kit side names resolve. */
export function accentKey(n) {
  const k = String(n || "")
    .toLowerCase()
    .replace(/\(w\)|women'?s?|\sw$/g, "")
    .replace(/[^a-z0-9]/g, "");
  return SAME_SIDE[k] || k;
}

/** Mid-saturation kit-ish accents (washes apply alpha in UI). Never true black. */
const ACCENTS = {
  // Internationals
  india: "#1B4F9C",
  australia: "#F2B705", // kit gold (the baggy green is too close to the brand green to read as a team colour)
  england: "#1A2B5C",
  newzealand: "#3B4350", // black caps: a lifted slate (pure black would not tint)
  southafrica: "#007A4D",
  pakistan: "#01411C",
  srilanka: "#0A5C8A",
  bangladesh: "#006A4E",
  westindies: "#7B002C",
  afghanistan: "#C8102E",
  ireland: "#169B62",
  scotland: "#0065BD",
  netherlands: "#C44D00",
  zimbabwe: "#C8102E",
  namibia: "#003580",
  unitedarabemirates: "#C8102E",
  usa: "#0A3161",
  nepal: "#DC143C",
  oman: "#C8102E",
  // IPL
  mumbaiindians: "#004BA0",
  chennaisuperkings: "#B8860B",
  royalchallengersbangalore: "#C8102E",
  royalchallengersbengaluru: "#C8102E",
  kolkataknightriders: "#3A225D",
  delhicapitals: "#004C93",
  rajasthanroyals: "#254AA5",
  sunrisershyderabad: "#D35400",
  punjabkings: "#C8102E",
  gujarattitans: "#1C3A5F",
  lucknowsupergiants: "#6B2D8B",
  // BBL / major franchises
  sydneysixers: "#E6007E",
  sydneythunder: "#7AC143",
  melbournestars: "#00A9E0",
  melbournerenegades: "#C8102E",
  perthscorchers: "#F15A22",
  adelaidestrikers: "#0077C8",
  hobarthurricanes: "#6C2C91",
  brisbaneheat: "#00A9CE",
  // SA20 / PSL samples
  sunriserseasterncape: "#D35400",
  joburgsuperkings: "#B8860B",
  micapetown: "#004BA0",
  paarlroyals: "#254AA5",
  pretoriacapitals: "#004C93",
  islamabadunited: "#C8102E",
  lahoreqalandars: "#006A4E",
  karachikings: "#004BA0",
  peshawarzalmi: "#F5A524",
  multansultans: "#007A4D",
  quettagladiators: "#6B2D8B",
};

/**
 * Franchise families: one owner running a team under another city's name, which wears the parent's colours. Keys are folded like ACCENTS; only owner-confirmed
 * pairs belong here (a "Royals" or "Kings" elsewhere is not the same franchise). A team's own entry in ACCENTS always wins.
 */
const FRANCHISE = {
  abudhabiknightriders: "kolkataknightriders", losangelesknightriders: "kolkataknightriders", trinbagoknightriders: "kolkataknightriders",
  texassuperkings: "chennaisuperkings",
  miemirates: "mumbaiindians", milondon: "mumbaiindians", minewyork: "mumbaiindians",
  barbadosroyals: "rajasthanroyals",
  dubaicapitals: "delhicapitals",
  sunrisersleeds: "sunrisershyderabad",
  durbanssupergiants: "lucknowsupergiants", manchestersupergiants: "lucknowsupergiants",
};

/** A trailing tag that makes a side's second team: "Australia A", "India U19", "Bangladesh Sixes". It wears the national side's colour. */
const TAG = /\s+(a|u-?\d{2}|emerging|sixes|champions|legends|masters|select|academy|development)$/i;

/**
 * Curated accent hex for a side display name, or null when unmapped. In order: the team's own colour, then its franchise's (MI Emirates wears Mumbai Indians'),
 * then a tagged second side's national colour ("India U19 Women" wears India's). The UI goes on to the crest or flag, then to a fixed tone (`stableAccent`).
 */
export function entityAccent(name) {
  const k = accentKey(name);
  if (ACCENTS[k]) return ACCENTS[k];
  if (FRANCHISE[k]) return ACCENTS[FRANCHISE[k]] || null;
  const bare = String(name || "").replace(/\s*\(w\)\s*$/i, "").replace(/\s+women'?s?$/i, "").replace(TAG, "");
  const b = accentKey(bare);
  return b !== k && ACCENTS[b] ? ACCENTS[b] : null;
}

/**
 * The colour a crest or flag is known by, from its RGBA pixels (canvas ImageData.data, any array of 4n numbers): pixels are binned by hue (20 degrees, red wraps)
 * and weighted by saturation squared times brightness, so a vivid area beats a washed one; transparent, white, grey and near-black pixels carry no identity and are
 * skipped. Returns "#RRGGBB" (the weighted mean of the winning bin), or null when under 2% of the opaque pixels are coloured.
 */
export function dominantColor(rgba) {
  const bins = new Map();
  let opaque = 0, coloured = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    opaque++;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const v = max / 255, s = max === 0 ? 0 : d / max;
    if (v < 0.18 || s < 0.25) continue;
    coloured++;
    let h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
    const key = Math.floor(((h + 10) % 360) / 20);
    const w = s * s * v;
    const e = bins.get(key) || { w: 0, r: 0, g: 0, b: 0 };
    e.w += w; e.r += r * w; e.g += g * w; e.b += b * w;
    bins.set(key, e);
  }
  if (!opaque || coloured < opaque * 0.02) return null;
  let best = null;
  for (const e of bins.values()) if (!best || e.w > best.w) best = e;
  return best && best.w > 0 ? hex([best.r, best.g, best.b].map((x) => Math.round(x / best.w))) : null;
}

const hex = (c) => "#" + c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();

/**
 * The last resort for a side with no curated colour and no crest or flag (a club, a region): one fixed mid-tone per name, so its page has its own tint and keeps it
 * between visits. djb2 over the folded key picks the hue. This is not a kit colour and is never presented as one.
 */
export function stableAccent(name) {
  const k = accentKey(name);
  if (!k) return null;
  let h = 5381;
  for (let i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0;
  const hue = h % 360, s = 0.55, l = 0.4;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const t = (n + hue / 30) % 12; return l - a * Math.max(-1, Math.min(t - 3, 9 - t, 1)); };
  return hex([f(0), f(8), f(4)].map((x) => Math.round(x * 255)));
}

/** The turf of a ground page (`HeroWash page`): a ground has no kit colour, so every one is the same grass. */
export const GROUND_ACCENT = "#1f7a45";
