// Refresh configured public RSS once per Site build. Publish only bounded article metadata.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseRss } from "../packages/engine/match-news.js";

const DAY = 86_400_000;
const MAX_XML = 512_000;
const MAX_ITEMS = 80;
const MAX_FEEDS = 8;
const iso = (ms) => new Date(ms).toISOString();

function httpsUrl(value, upgrade = false) {
  try {
    const u = new URL(value);
    if (upgrade && u.protocol === "http:") u.protocol = "https:";
    return u.protocol === "https:" && !u.username && !u.password && u.href.length < 1600 ? u.href : "";
  } catch { return ""; }
}

function clean(x) {
  const url = httpsUrl(x?.url, true), title = String(x?.title || "").trim().slice(0, 220);
  if (!url || !title) return null;
  const t = Date.parse(x.published || ""), image = httpsUrl(x.image, true);
  return { url, title, published: Number.isFinite(t) ? iso(t) : null,
    snippet: String(x.snippet || "").trim().slice(0, 220), ...(image ? { image } : {}) };
}

async function limitedBody(r) {
  const reader = r.body?.getReader();
  if (!reader) return "";
  const dec = new TextDecoder();
  let bytes = 0, text = "";
  for (;;) {
    const p = await reader.read();
    if (p.done) return text + dec.decode();
    bytes += p.value.byteLength;
    if (bytes > MAX_XML) { await reader.cancel(); throw new Error("oversize RSS"); }
    text += dec.decode(p.value, { stream: true });
  }
}

export async function refreshNewsSnapshot(rawUrls, cached, read = fetch, now = Date.now()) {
  const urls = [...new Set(String(rawUrls || "").split(/[\s,]+/).map((url) => httpsUrl(url, true)).filter(Boolean))].slice(0, MAX_FEEDS);
  const paired = await Promise.all(urls.map(async (url) => {
    const key = createHash("sha256").update(url).digest("hex");
    const old = cached?.feeds?.[key];
    try {
      const r = await read(url, { signal: AbortSignal.timeout(10_000),
        headers: { accept: "application/rss+xml, application/xml, text/xml" } });
      const items = r.ok ? parseRss(await limitedBody(r)).map(clean).filter(Boolean).slice(0, MAX_ITEMS) : [];
      if (items.length) return [key, { fetchedAt: iso(now), items }, true];
    } catch { /* preserve bounded last-good on transient errors */ }
    const t = Date.parse(old?.fetchedAt || "");
    const kept = Number.isFinite(t) && now - t <= 7 * DAY && t <= now && Array.isArray(old.items);
    return [key, kept ? { fetchedAt: old.fetchedAt, items: old.items.map(clean).filter(Boolean).slice(0, MAX_ITEMS) } : null, false];
  }));
  const feeds = Object.fromEntries(paired.filter(([, state]) => state).map(([key, state]) => [key, state]));
  const seen = new Set();
  const items = Object.values(feeds).flatMap((s) => s.items).filter((x) => {
    const t = Date.parse(x.published || "");
    if (Number.isFinite(t) && (now - t > 30 * DAY || t - now > DAY)) return false;
    if (seen.has(x.url)) return false;
    seen.add(x.url);
    return true;
  }).sort((a, b) => (b.published || "").localeCompare(a.published || "")).slice(0, MAX_ITEMS);
  return { state: { feeds }, publication: { version: 1,
    asOf: Object.values(feeds).map((s) => s.fetchedAt).sort().at(-1) || null,
    items }, refreshed: paired.filter(([, , fresh]) => fresh).length, configured: urls.length };
}

async function main() {
  const [cachePath, publishPath] = process.argv.slice(2);
  let old;
  try { old = JSON.parse(await readFile(cachePath, "utf8")); } catch { /* cold cache */ }
  const r = await refreshNewsSnapshot(process.env.NEWS_RSS_URL, old);
  for (const [path, body] of [[cachePath, r.state], [publishPath, r.publication]]) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(body));
  }
  console.log(`News snapshot: ${r.refreshed}/${r.configured} feeds refreshed, ${r.publication.items.length} links retained.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
