import test from "node:test";
import assert from "node:assert/strict";
import {
  softTag, newsKind, mentionsSide, filterFixtureNews, newsQueries,
  parseSearchArtlist, parseWebSearch, parseRss, buildMatchNews,
} from "@cricket/engine/match-news.js";

test("softTag whitelist: out / injured / doubtful / rested / returns / named", () => {
  assert.equal(softTag("Behrendorff out for the season after surgery"), "out");
  assert.equal(softTag("Mahli Beardman quad injury"), "injured");
  assert.equal(softTag("Player doubtful for opener"), "doubtful");
  assert.equal(softTag("Star batter rested for Shield"), "rested");
  assert.equal(softTag("Davies returns from finger injury"), "returns");
  assert.equal(softTag("Full squad named for BBL"), "named");
  assert.equal(softTag("Random cricket scorecard"), null);
});

test("newsKind buckets squad / availability / preview", () => {
  assert.equal(newsKind("BBL|16 every club squad list"), "squad");
  assert.equal(newsKind("Bartlett out for six weeks after knee surgery"), "availability");
  assert.equal(newsKind("Renegades v Scorchers match preview"), "preview");
});

test("mentionsSide: full name or long tokens", () => {
  assert.equal(mentionsSide("Melbourne Renegades name Bairstow", "Melbourne Renegades"), true);
  assert.equal(mentionsSide("Perth Scorchers injury list", "Perth Scorchers"), true);
  assert.equal(mentionsSide("India beat Australia", "Melbourne Renegades"), false);
});

test("filterFixtureNews keeps matching sides and soft-tags", () => {
  const items = filterFixtureNews([
    { title: "Melbourne Renegades: Bairstow available, Peake out", url: "https://ex.test/1", snippet: "ankle" },
    { title: "Unrelated football transfer", url: "https://ex.test/2" },
    { title: "Perth Scorchers squad for Chennai opener", url: "https://ex.test/3" },
  ], { a: "Melbourne Renegades", b: "Perth Scorchers" });
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "availability");
  assert.ok(items[0].softTag);
  assert.equal(items[1].kind, "squad");
});

test("newsQueries covers squad, availability, preview", () => {
  const q = newsQueries("Alpha", "Beta", "Big Bash");
  assert.ok(q.some((x) => /Alpha squad/.test(x)));
  assert.ok(q.some((x) => /injury/.test(x)));
  assert.ok(q.some((x) => /Alpha vs Beta preview/.test(x)));
  assert.ok(q.some((x) => /Big Bash squad/.test(x)));
});

test("parseSearchArtlist and parseWebSearch tolerate shapes", () => {
  assert.equal(parseSearchArtlist({ articles: [{ title: "T", url: "https://x.test/a" }] }).length, 1);
  assert.equal(parseWebSearch({ items: [{ title: "T", link: "https://x.test/b", snippet: "s" }] })[0].url, "https://x.test/b");
  assert.deepEqual(parseSearchArtlist({}), []);
});

test("parseRss extracts items", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Alpha injury update]]></title><link>https://rss.test/1</link><pubDate>Mon, 01 Dec 2026 00:00:00 GMT</pubDate><description>out</description></item>
    <item><title>Skip</title><link></link></item>
  </channel></rss>`;
  const rows = parseRss(xml);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, "https://rss.test/1");
});

test("buildMatchNews merges, filters, groups byKind", () => {
  const body = buildMatchNews([
    [{ title: "Alpha squad named", url: "https://n.test/s", published: "2026-12-10" }],
    [{ title: "Beta star injured", url: "https://n.test/a", published: "2026-12-11" }],
    [{ title: "Noise", url: "https://n.test/z" }],
  ], { a: "Alpha", b: "Beta" });
  assert.equal(body.items.length, 2);
  assert.equal(body.byKind.squad.length, 1);
  assert.equal(body.byKind.availability.length, 1);
  assert.equal(body.byKind.preview.length, 0);
});
