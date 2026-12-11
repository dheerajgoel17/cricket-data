// Match Preview discovery: free news/search hits → links + soft tags. Pure. Never settlement / Not in XI / invented XI.
// Numbers stay in the stats engine; this only classifies titles and filters to a fixture's sides.

const AVAIL_RE = /\b(injur(?:y|ed)|ruled\s+out|sidelined|doubt(?:ful)?|rested|unavailable|miss(?:es|ing)?|out\s+for|quad|hamstring|fitness|returns?|available|fit\s+again|surgery|strain)\b/i;
const SQUAD_RE = /\b(squad|playing\s*xi|team\s*sheet|line[- ]?up|named|contracted|signings?|ins?\s*and\s*outs?|overseas|marquee)\b/i;
const PREVIEW_RE = /\b(preview|team\s*news|how\s+to\s+watch|match\s+centre|all\s+you\s+need)\b/i;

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

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when blob mentions a side (full name or a distinctive token ≥4 chars). */
export function mentionsSide(blob, side) {
  const b = norm(blob), sideN = norm(side);
  if (!b || !sideN) return false;
  if (b.includes(sideN)) return true;
  const toks = sideN.split(" ").filter((w) => w.length >= 4);
  return toks.length > 0 && toks.every((w) => b.includes(w));
}

/**
 * Keep items that mention side A or B (or series when both sides miss). Caps and dedupes by URL.
 * `items`: { title, url, published?, snippet? }[].
 */
export function filterFixtureNews(items, { a, b, series, limit = 24 } = {}) {
  const out = [], seen = new Set();
  for (const raw of items || []) {
    const title = String(raw.title || "").trim();
    const url = String(raw.url || "").trim();
    if (!title || !url || seen.has(url)) continue;
    const blob = `${title} ${raw.snippet || ""}`;
    const hit = mentionsSide(blob, a) || mentionsSide(blob, b) || (series && mentionsSide(blob, series));
    if (!hit) continue;
    seen.add(url);
    const text = blob;
    out.push({
      title,
      url,
      published: raw.published || null,
      snippet: raw.snippet ? String(raw.snippet).slice(0, 280) : "",
      softTag: softTag(text),
      kind: newsKind(text),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Queries for a fixture (caller fills the search API). */
export function newsQueries(a, b, series = "") {
  const sides = [a, b].map((x) => String(x || "").trim()).filter(Boolean);
  const q = [];
  for (const t of sides) {
    q.push(`${t} squad`);
    q.push(`${t} injury OR availability OR out`);
  }
  if (sides.length === 2) q.push(`${sides[0]} vs ${sides[1]} preview`);
  if (series) q.push(`${series} squad`);
  return q;
}

/** DOC artlist JSON → raw items. Tolerates missing fields. */
export function parseSearchArtlist(doc) {
  const rows = doc?.articles || doc?.Articles || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    title: r.title || r.Title || "",
    url: r.url || r.URL || r.seendateurl || "",
    published: r.seendate || r.SeenDate || r.date || null,
    snippet: r.domain || r.source || "",
  })).filter((x) => x.title && x.url);
}

/** Google-style CSE / web search JSON → raw items. */
export function parseWebSearch(doc) {
  const rows = doc?.items || doc?.results || [];
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({
    title: r.title || "",
    url: r.link || r.url || "",
    published: r.pagemap?.metatags?.[0]?.["article:published_time"] || null,
    snippet: r.snippet || r.description || "",
  })).filter((x) => x.title && x.url);
}

/** Minimal RSS 2.0 item extract (title, link, pubDate, description). */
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
    const title = tag("title"), url = tag("link") || tag("guid");
    if (!title || !url) continue;
    items.push({ title, url, published: tag("pubDate") || null, snippet: tag("description").slice(0, 280) });
  }
  return items;
}

/** Merge raw lists, filter to fixture, sort newest-ish first when published parses. */
export function buildMatchNews(rawLists, fixture) {
  const merged = [];
  const seen = new Set();
  for (const list of rawLists || []) {
    for (const it of list || []) {
      const url = String(it.url || "").trim();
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
