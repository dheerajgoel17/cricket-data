// Match Preview discovery: free news/search hits → links + soft tags. Pure. Never settlement / Not in XI / invented XI.
// Numbers stay in the stats engine; this only classifies titles and filters to a fixture's sides.

const AVAIL_RE = /\b(injur(?:y|ed)|ruled\s+out|sidelined|doubt(?:ful)?|rested|unavailable|miss(?:es|ing)?|out\s+for|quad|hamstring|fitness|returns?|available|fit\s+again|surgery|strain)\b/i;
const SQUAD_RE = /\b(squad|playing\s*xi|team\s*sheet|line[- ]?up|named|contracted|signings?|ins?\s*and\s*outs?|overseas|marquee)\b/i;
const PREVIEW_RE = /\b(preview|team\s*news|how\s+to\s+watch|match\s+centre|all\s+you\s+need)\b/i;
const SERIES_WORDS = [
  ["WBBL", /\b(?:wbbl|women(?: s)? big bash(?: league)?)\b/],
  ["BBL", /\b(?:bbl|big bash(?: league)?)\b/],
  ["WPL", /\b(?:wpl|women(?: s)? premier league)\b/],
  ["IPL", /\b(?:ipl|indian premier league)\b/],
  ["The Hundred", /\b(?:the hundred|hundred)\b/],
  ["SA20", /\bsa20\b/],
  ["PSL", /\b(?:psl|pakistan super league)\b/],
  ["WCPL", /\b(?:wcpl|women(?: s)? caribbean premier league)\b/],
  ["CPL", /\b(?:cpl|caribbean premier league)\b/],
  ["ILT20", /\b(?:ilt20|international league t20)\b/],
  ["BPL", /\b(?:bpl|bangladesh premier league)\b/],
  ["MLC", /\b(?:mlc|major league cricket)\b/],
];
const NATIONAL = new Set("afghanistan australia bangladesh canada england india ireland namibia nepal netherlands oman pakistan scotland thailand usa zimbabwe".split(" ").concat(["new zealand", "south africa", "sri lanka", "united arab emirates", "united states", "west indies"]));
const SHARED_NICKS = new Set("kings royals warriors giants knights stars thunder riders strikers challengers lions tigers titans".split(" "));
const GENERIC = new Set(["women", "men", "girls", "boys", "team", "united", "city", "cricket", "club", "juniors"]);
const seasonless = (s) => String(s || "").trim().replace(/\s+20\d{2}(?:[-/]\d{2,4})?$/, "").trim();
const phraseIn = (blob, label) => !!label && ` ${blob} `.includes(` ${label} `);
const newsWords = (s) => norm(s).replace(/\b(?:under|u) (\d{2})\b/g, "u$1").replace(/\b(women|men|girls|boys) s\b/g, "$1")
  .replace(/\b(women|girls|boys) (u[0-9]{2})\b/g, "$2 $1");
const sideWords = (s) => newsWords(s).replace(/ w$/, " women");
const leagueHint = (s) => SERIES_WORDS.find(([, re]) => re.test(newsWords(s)))?.[0] || "";
const hasGroup = (b) => /\b(?:women|girls|boys|u\d{2}|[aw])\b$/.test(b);
const unqualified = (b, term) => new RegExp(`(?:^| )${term}(?! (?:women|girls|boys|u[0-9]{2}|a|w)(?: |$))(?= |$)`).test(b);

/** Soft tag from headline/snippet text. Null when nothing matches the whitelist. */
export function softTag(text) {
  const t = String(text || "");
  if (/\b(ruled\s+out|sidelined|unavailable|out\s+for|surgery)\b/i.test(t)) return "out";
  if (/\b(returns?|fit\s+again|available)\b/i.test(t)) return "returns"; // before injury: "returns from injury"
  if (/\binjur/i.test(t) || /\b(quad|hamstring|strain)\b/i.test(t)) return "injured";
  if (/\bdoubt/i.test(t)) return "doubtful";
  if (/\brested\b/i.test(t)) return "rested";
  if (/\b(named|squad|playing\s*xi|line[- ]?up)\b/i.test(t)) return "named";
  return null;
}

/** Bucket for Preview strips. */
export function newsKind(text) {
  const t = String(text || "");
  if (AVAIL_RE.test(t) && !SQUAD_RE.test(t)) return "availability";
  if (SQUAD_RE.test(t)) return "squad";
  if (PREVIEW_RE.test(t)) return "preview";
  if (AVAIL_RE.test(t)) return "availability";
  return "preview";
}

export function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Short club nickname (last word) for search queries — e.g. Perth Scorchers → Scorchers. */
export function shortLabel(side) {
  const toks = String(side || "").trim().split(/\s+/).filter(Boolean);
  return toks[toks.length - 1] || String(side || "").trim();
}

/** Match whole identities; a gender, age category, city or substring is not a club nickname. */
export function mentionsSide(blob, side) {
  const b = newsWords(blob), sideN = sideWords(side);
  if (!b || !sideN || GENERIC.has(sideN)) return false;
  if (phraseIn(b, sideN)) return hasGroup(sideN) || unqualified(b, sideN);
  const qualifier = sideN.match(/ (women|girls|boys|u\d{2})$/)?.[1];
  if (qualifier) {
    const base = sideN.slice(0, -(qualifier.length + 1));
    return phraseIn(b, `${qualifier} ${base}`) || (qualifier === "women" && phraseIn(b, `${base} w`));
  }
  if (hasGroup(sideN) || NATIONAL.has(sideN)) return false;
  const tokens = sideN.split(" ");
  const nick = tokens.at(-1);
  return tokens.length >= 2 && nick.length >= 5 && !GENERIC.has(nick) && !SHARED_NICKS.has(nick) && unqualified(b, nick);
}

/** Require this league, not merely another named cricket league in the same headline. */
export function mentionsSeries(blob, series) {
  const b = newsWords(blob), s = newsWords(seasonless(series));
  if (!b || !s) return false;
  const league = leagueHint(s);
  if (league) return leagueHint(b) === league;
  return s.split(" ").length >= 2 && phraseIn(b, s);
}

/** External news links can appear in user-facing anchors; don't pass unsafe schemes or credentials through. */
export function safeNewsUrl(raw) {
  const v = String(raw || "").trim();
  if (!/^https?:\/\//i.test(v) || /[\u0000-\u001f\u007f]/.test(v)) return "";
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password ? v : "";
  } catch {
    return "";
  }
}

/** Keep https (or upgrade http) image URLs only — decorative for Preview cards, never settlement. */
export function safeImageUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https:\/\//i.test(s)) return s;
  if (/^http:\/\//i.test(s)) return `https://${s.slice(7)}`;
  return "";
}

/**
 * Keep items that mention side A or B, or (league + squad/availability/preview keywords). Caps and dedupes by URL.
 */
export function filterFixtureNews(items, { a, b, series, limit = 24 } = {}) {
  const out = [], seen = new Set();
  for (const raw of items || []) {
    const title = String(raw.title || "").trim();
    const url = safeNewsUrl(raw.url);
    if (!title || !url || seen.has(url)) continue;
    const blob = `${title} ${raw.snippet || ""}`;
    const fixtureLeague = leagueHint(series), articleLeague = leagueHint(title);
    const wrongLeague = fixtureLeague && articleLeague && fixtureLeague !== articleLeague;
    const sideHit = !wrongLeague && (mentionsSide(blob, a) || mentionsSide(blob, b));
    const seriesHit = mentionsSeries(title, series) && (sideHit || SQUAD_RE.test(blob) || AVAIL_RE.test(blob) || PREVIEW_RE.test(blob) || /\bsquad|preview|injury|team news\b/i.test(blob));
    if (!sideHit && !seriesHit) continue;
    seen.add(url);
    const image = safeImageUrl(raw.image);
    out.push({
      title,
      url,
      published: raw.published || null,
      snippet: raw.snippet ? String(raw.snippet).slice(0, 280) : "",
      softTag: softTag(blob),
      kind: newsKind(blob),
      ...(image ? { image } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Use full national/women/youth labels, and never issue a query for a generic token or bare season. */
export function newsQueries(a, b, series = "") {
  const label = seasonless(series);
  const league = leagueHint(label);
  const safeSide = (side) => {
    const key = sideWords(side);
    if (!key || GENERIC.has(key)) return "";
    const nick = shortLabel(side);
    const club = league && !["WBBL", "WPL", "WCPL"].includes(league) && !hasGroup(key) && !NATIONAL.has(key);
    return club && nick.length >= 5 && !GENERIC.has(newsWords(nick)) && !SHARED_NICKS.has(newsWords(nick)) ? nick : `"${key}"`;
  };
  const sides = [...new Set([safeSide(a), safeSide(b)].filter(Boolean))];
  if (!sides.length) return league ? [`${league} squad`] : [];
  const scope = league || "cricket";
  return [`(${sides.join(" OR ")}) ${scope}`, `(${sides.join(" OR ")}) ${scope} (squad OR injury OR preview OR out OR available)`];
}

const LOCALES = {
  AU: { hl: "en-AU", gl: "AU", ceid: "AU:en" }, IN: { hl: "en-IN", gl: "IN", ceid: "IN:en" }, GB: { hl: "en-GB", gl: "GB", ceid: "GB:en" },
  PK: { hl: "en-PK", gl: "PK", ceid: "PK:en" }, ZA: { hl: "en-ZA", gl: "ZA", ceid: "ZA:en" }, NZ: { hl: "en-NZ", gl: "NZ", ceid: "NZ:en" },
  BD: { hl: "en-BD", gl: "BD", ceid: "BD:en" }, US: { hl: "en-US", gl: "US", ceid: "US:en" },
};
// competition first (a franchise league is local news), then the sides (a national team's home press); Sri Lanka has no edition of its own, so it reads the Indian one
const SERIES_REGION = [
  [/big bash|bbl|wbbl|sheffield|marsh|australia/i, "AU"], [/ipl|wpl|ranji|vijay|syed mushtaq|india/i, "IN"], [/the hundred|blast|county|royal london|england/i, "GB"],
  [/psl|pakistan|champions cup/i, "PK"], [/sa20|csa|south africa|proteas/i, "ZA"], [/super smash|plunket|ford trophy|new zealand|black caps/i, "NZ"],
  [/bpl|bangladesh/i, "BD"], [/lpl|sri lanka|lanka/i, "IN"], [/cpl|caribbean|west indies|mlc|major league cricket/i, "US"],
];
/** Google-News-style edition for a fixture: `{hl, gl, ceid}` for the template's `{hl}` `{gl}` `{ceid}` placeholders. Default is the Indian edition. */
export function newsLocale(a, b, series = "") {
  for (const blob of [series, `${a} ${b}`]) for (const [re, c] of SERIES_REGION) if (re.test(blob || "")) return LOCALES[c];
  return LOCALES.IN;
}

/** DOC artlist JSON → raw items. Tolerates missing fields. */
export function parseSearchArtlist(doc) {
  if (!doc || typeof doc !== "object") return [];
  const rows = doc.articles || doc.Articles || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const image = safeImageUrl(r.socialimage || r.socialImage || r.image || r.Image || "");
    return {
      title: r.title || r.Title || "",
      url: r.url || r.URL || r.seendateurl || "",
      published: r.seendate || r.SeenDate || r.date || null,
      snippet: r.domain || r.source || "",
      ...(image ? { image } : {}),
    };
  }).filter((x) => x.title && x.url);
}

/** Google-style CSE / web search JSON → raw items. */
export function parseWebSearch(doc) {
  const rows = doc?.items || doc?.results || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const meta = r.pagemap?.metatags?.[0] || {};
    const image = safeImageUrl(
      r.pagemap?.cse_image?.[0]?.src
      || meta["og:image"]
      || meta.og_image
      || "",
    );
    return {
      title: r.title || "",
      url: r.link || r.url || "",
      published: meta["article:published_time"] || null,
      snippet: r.snippet || r.description || "",
      ...(image ? { image } : {}),
    };
  }).filter((x) => x.title && x.url);
}

/** First usable image URL from an RSS item chunk (media:*, enclosure, img in description). */
export function rssItemImage(chunk) {
  const c = String(chunk || "");
  const media = c.match(/<(?:media:content|media:thumbnail)\b[^>]*\burl=["']([^"']+)["']/i);
  if (media) { const u = safeImageUrl(media[1]); if (u) return u; }
  const enc = c.match(/<enclosure\b[^>]*\btype=["']image\/[^"']*["'][^>]*\burl=["']([^"']+)["']/i)
    || c.match(/<enclosure\b[^>]*\burl=["']([^"']+)["'][^>]*\btype=["']image\/[^"']*["']/i);
  if (enc) { const u = safeImageUrl(enc[1]); if (u) return u; }
  const img = c.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
  if (img) { const u = safeImageUrl(img[1]); if (u) return u; }
  return "";
}

/** Minimal RSS 2.0 item extract (title, link, pubDate, description, image when present). */
export function parseRss(xml) {
  const text = String(xml || "");
  const items = [];
  const blocks = text.split(/<item[\s>]/i).slice(1);
  for (const block of blocks) {
    const chunk = block.split(/<\/item>/i)[0] || "";
    const tag = (name) => {
      const m = chunk.match(new RegExp(`<${name}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${name}>|<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i"));
      return m ? String(m[1] ?? m[2] ?? "").replace(/<[^>]+>/g, "").trim() : "";
    };
    const title = tag("title");
    const xmlLink = tag("link") || tag("guid");
    const url = safeNewsUrl(xmlLink.replace(/&amp;/gi, "&"));
    if (!title || !url) continue;
    const image = rssItemImage(chunk);
    const descRaw = (chunk.match(/<description[^>]*><!\[CDATA\[([\s\S]*?)\]\]><\/description>|<description[^>]*>([\s\S]*?)<\/description>/i) || []);
    const descHtml = String(descRaw[1] ?? descRaw[2] ?? "");
    items.push({
      title,
      url,
      published: tag("pubDate") || null,
      snippet: tag("description").slice(0, 280) || descHtml.replace(/<[^>]+>/g, "").trim().slice(0, 280),
      ...(image ? { image } : {}),
    });
  }
  return items;
}

/** Merge raw lists, filter to fixture, sort newest-ish first when published parses. */
export function buildMatchNews(rawLists, fixture) {
  const merged = [];
  const seen = new Set();
  for (const list of rawLists || []) {
    for (const it of list || []) {
      const url = safeNewsUrl(it.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      merged.push(it);
    }
  }
  const items = filterFixtureNews(merged, fixture);
  items.sort((x, y) => {
    const tx = Date.parse(x.published || ""), ty = Date.parse(y.published || "");
    if (Number.isFinite(ty) && Number.isFinite(tx)) return ty - tx;
    if (Number.isFinite(ty)) return 1;
    if (Number.isFinite(tx)) return -1;
    return 0;
  });
  return {
    asOf: new Date().toISOString(),
    a: fixture?.a || "",
    b: fixture?.b || "",
    series: fixture?.series || "",
    items,
    byKind: {
      squad: items.filter((i) => i.kind === "squad"),
      availability: items.filter((i) => i.kind === "availability"),
      preview: items.filter((i) => i.kind === "preview"),
    },
  };
}
