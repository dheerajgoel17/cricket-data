// Small shared helpers (pure, no DOM).
export const FORMATS = ["T20", "ODI", "Test", "Hundred", "T10", "O60", "FC"];
/** Two innings a side over days: a Test or a first-class match (by name or by index in `FORMATS`). They share the rules, never the numbers. */
export const isMultiDay = (fmt) => { const name = typeof fmt === "number" ? FORMATS[fmt] : fmt; return name === "Test" || name === "FC"; };
export const fmtIndex = (name) => FORMATS.findIndex((f) => f.toLowerCase() === String(name).toLowerCase());

/** The live source's own short match key: the trailing token of its id or link (`aus-vs-nz-...-117Z` → `117Z`); a bare `117Z` stays. */
export const sourceMatchKey = (x) => String(x || "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "").split("-").pop() || "";

/** Whether two ids (a short source key, our long schedule link slug, or a link) name the same match. Empty never matches. */
export const sameSourceMatchId = (a, b) => {
  const x = String(a || ""), y = String(b || "");
  return !!x && !!y && (x === y || sourceMatchKey(x) === sourceMatchKey(y));
};

/** Site format names. T10/O60/O40/FC stay distinct from T20/ODI/Test. The pipeline calls a multi-day match MULTI. */
export function canonFmt(f) {
  const s = String(f || "");
  if (!s) return "";
  if (s === "MULTI" || /^test$/i.test(s)) return "Test";
  const t = s.toLowerCase();
  if (/\bt10\b/.test(t) || (/\b10[- ]overs?\b/.test(t) && !/t20/.test(t))) return "T10";
  if (t === "hundred" || /\bthe hundred\b|\b100[- ]?balls?\b/.test(t)) return "Hundred";
  if (/\b60[- ]overs?\b/.test(t) || t === "o60") return "O60";
  if (/\b40[- ]overs?\b/.test(t) || t === "o40") return "O40";
  if (/t20|twenty20/i.test(s)) return "T20";
  if (/odi|one.?day|list a|50[- ]over/i.test(s)) return "ODI";
  if (t === "fc" || /first.?class/.test(t)) return "FC";
  return FORMATS.includes(s) ? s : s;
}

/** Playing name vs registry surname (Chamari Athapaththu is AC Jayangani). */
export const SURNAME_ALIAS = {
  athapaththu: ["jayangani"],
  jayangani: ["athapaththu"],
};

export const surnamesEq = (a, b) => a === b || (SURNAME_ALIAS[a] || []).includes(b);

/** A side the books and the schedule name differently ("Auckland Aces" / "Auckland"), reduced to one team key. Kept equal to `SAME_SIDE` in src/value_bets/archive.py. */
export const SAME_SIDE = { aucklandaces: "auckland", canterburykings: "canterbury", wellingtonfirebirds: "wellington", otagovolts: "otago", northerndistricts: "northernbrave", boland: "rocks", bolandrocks: "rocks", flexbrandsknights: "knights", southwesterndistricts: "gardenroutebadgers", easterns: "easternstorm", centraldistricts: "centralstags", central: "centralstags", eagles: "mashonalandeagles", tuskers: "matabelelandtuskers", uae: "unitedarabemirates", uaeu19: "unitedarabemiratesu19", englandlions: "englanda", banglatigers: "unitedtigers", delhibulls: "uaebulls", royalchamps: "royaldesertchampions", keralam: "kerala", westernaustraliawarriors: "westernaustralia", southaustraliaredbacks: "southaustralia", tasmaniatigers: "tasmania", tasmaniantigers: "tasmania", newsouthwalesblues: "newsouthwales", queenslandbulls: "queensland", northwest: "northwestdragons", northwestcricket: "northwestdragons", peshawarwhites: "peshawarregionwhites", peshawarblues: "peshawarregionblues", sialkotblues: "sialkotregionblues", pdc: "puducherry", pondicherry: "puducherry", sascorpions: "southaustralia", southaustraliascorpions: "southaustralia", africa: "southafrica", limpopo: "limpopoimpalas", centraldistrictsstags: "centralstags", northerndistrictsknights: "northernbrave", centralhinds: "centralstags", aucklandhearts: "auckland", otagosparks: "otago", wellingtonblaze: "wellington", canterburymagicians: "canterbury", peyperknights: "knights", vkbknights: "knights", bolandpaarlrocks: "rocks", dpworldlions: "lions", fidelitytitans: "titans", hollywoodbetsdolphins: "dolphins", warriorseasterncape: "warriors", southaustralianscorpions: "southaustralia", scorpionssa: "southaustralia", southaustralian: "southaustralia", nsw: "newsouthwales", nswbreakers: "newsouthwales", newsouthwalesbreakers: "newsouthwales", queenslandfire: "queensland" };

const WOMEN_NAME = /\((?:w|wom|women)\)|\bwomen\b|\bwom\b|\sw(?=\s+vs\s|$)/i;
/** Nicknames only a women's side goes by, as keys of the name as written. Kept equal to `WOMEN_ONLY` in src/cricket_site/sides.py. */
export const WOMEN_ONLY = new Set(["aucklandhearts", "canterburymagicians", "wellingtonblaze", "otagosparks", "centralhinds", "actmeteors", "nswbreakers", "newsouthwalesbreakers", "queenslandfire", "sascorpions", "southaustraliascorpions", "southaustralianscorpions", "scorpionssa", "theblaze", "centralsparks"]);
/** Is a side of `name` (one side, or "A vs B") one that only a women's team goes by? */
const womenOnly = (name) => String(name).split(/\s+vs?\.?\s+/i).some((s) => WOMEN_ONLY.has(s.toLowerCase().replace(/[^a-z0-9]/g, "")));
const WOMEN_COMP = /\bwomen|\bfemale\b|\bladies\b|\bwbbl\b|\bwpl\b|\bwcpl\b|\bhallyburton\b/i;
const MEN_COMP = /\bmen(?:['’]?s)?\b/i;

/**
 * The gender a row states: a fixture, price line, live card or in-play offer. "female" from its own `gender`, a marked name or a women's competition; "male" from its own
 * `gender` or a competition that says Men's; else "". Plenty of books mark neither, so "" is never read as men's.
 */
export function genderOf(row) {
  if (row?.gender) return row.gender;
  const names = [row?.match, row?.home, row?.away, row?.a, row?.b, ...(row?.teams || []).map((t) => t?.name)];
  if (names.some((n) => n && (WOMEN_NAME.test(n) || womenOnly(n)))) return "female";
  const comp = `${row?.competition || ""} ${row?.league || ""} ${row?.series || ""}`;
  return WOMEN_COMP.test(comp) === MEN_COMP.test(comp) ? "" : MEN_COMP.test(comp) ? "male" : "female";
}

/** Men's and women's sides share names and can play on the same day: two rows that each state a gender must state the same one. */
export const genderClash = (x, y) => { const a = genderOf(x), b = genderOf(y); return !!a && !!b && a !== b; };

/** The women's-side tags a team name can carry; the same fold as WOMEN in src/cricket_site/sides.py so a book's "(Wom)" names the same side as "Women". */
export const WOMEN_TAG = /\(\s*(?:w|wom|women)\s*\)|\bwomen(?:['’]?s)?\b|\bladies\b|\bwom$|\sw$/gi;

export function norm(s) {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function lev(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export const round = (x, d = 2) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
export const pct = (x, d = 1) => (x == null ? null : round(x * 100, d));

export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * Linear-interpolation percentile of `a` (`p` in 0..1). Same as `median` at 0.5. Null on an empty list.
 * p10 / p50 / p90 of innings totals sit here so Ground stats and the engine share one definition.
 */
export function percentile(a, p) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo);
}

/** `{ p10, p50, p90, n }` of `a`, each percentile rounded. Null on an empty list. */
export function pctiles(a, d = 1) {
  if (!a.length) return null;
  const at = (p) => round(percentile(a, p), d) ?? 0;
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9), n: a.length };
}

export function todayISO(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

/** Which `sc/NNN.json` holds a match (FNV-1a, the same sum as `sheet.bucket`). */
export function sheetBucket(id, shards) {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(String(id))) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h % shards;
}
