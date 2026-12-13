import test from "node:test";
import assert from "node:assert/strict";
import { refreshNewsSnapshot } from "../scripts/news-snapshot.mjs";

const RSS = title => `<rss><channel><item><title>${title}</title><link>https://example.com/match</link><description>Preview</description><pubDate>2026-12-12T12:00Z</pubDate></item></channel></rss>`;
const now = Date.parse("2026-12-13T06:50Z");
const url = "https://example.com/feed.xml";
const ok = async () => new Response(RSS("Perth Scorchers match preview").replace("https://example.com/match", "http://example.com/match"));
const failure = async () => new Response("throttled", { status: 429 });
const html = async () => new Response("<html>unusable</html>");

test("configured feed refreshes once, stores metadata and transparently retains the last successful fetch", async () => {
  let attempts = 0;
  const loaded = await refreshNewsSnapshot(`${url} ${url} https://username:pass@example.com/feed.xml`, null, async () => { attempts++; return ok(); }, now);
  assert.equal(attempts, 1);
  assert.equal(loaded.refreshed, 1);
  assert.equal(loaded.publication.items[0].url, "https://example.com/match");
  assert.equal(JSON.stringify(loaded).includes("/feed.xml"), false);
  for (const read of [failure, html, async () => new Response("x".repeat(512_001))]) {
    const stale = await refreshNewsSnapshot(url, loaded.state, read, now + 10_000);
    assert.equal(stale.refreshed, 0);
    assert.deepEqual(stale.publication, loaded.publication);
  }
  const expired = await refreshNewsSnapshot(url, loaded.state, failure, now + 8 * 86_400_000);
  assert.deepEqual(expired.publication.items, []);
  assert.deepEqual((await refreshNewsSnapshot("", loaded.state, ok, now)).publication.items, []);
});

test("snapshot drops unsafe article links and deduplicates bounded safe items", async () => {
  const unsafe = RSS("Perth Scorchers match preview").replace("https://example.com/match", "javascript:alert(1)");
  assert.deepEqual((await refreshNewsSnapshot(url, null, async () => new Response(unsafe), now)).publication.items, []);
  const duplicate = await refreshNewsSnapshot(`${url} https://example.org/feed`, null, ok, now);
  assert.equal(duplicate.configured, 2);
  assert.equal(duplicate.publication.items.length, 1);
});

test("existing news endpoint can serve stored fixture links without the source being configured per request", async () => {
  const { loadMatchNews } = await import("../api/match-news.js");
  const published = new Date().toISOString();
  const read = async () => new Response(RSS("Perth Scorchers match preview").replace("2026-12-12T12:00Z", published));
  const r = await refreshNewsSnapshot(url, null, read, Date.now());
  const items = r.publication.items;
  const result = await loadMatchNews({ a: "Perth Scorchers", b: "Brisbane Heat", series: "Big Bash League" },
    { readSnapshot: async () => ({ ...r.publication, items }) });
  assert.equal(result.items[0]?.title, "Perth Scorchers match preview");
  assert.equal(result.rssAsOf, r.publication.asOf);
});
