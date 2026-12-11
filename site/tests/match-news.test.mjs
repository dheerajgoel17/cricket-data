import test from "node:test";
import assert from "node:assert/strict";
import {
  softTag, newsKind, mentionsSide, filterFixtureNews, newsQueries,
  parseSearchArtlist, parseWebSearch, parseRss, rssItemImage, safeImageUrl, buildMatchNews,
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

test("mentionsSide: full name or nickname (Scorchers), not city-only Perth", () => {
  assert.equal(mentionsSide("Melbourne Renegades name Bairstow", "Melbourne Renegades"), true);
  assert.equal(mentionsSide("Scorchers name Marsh for opener", "Perth Scorchers"), true, "nickname alone");
  assert.equal(mentionsSide("reaction to play in Perth", "Perth Scorchers"), false, "city alone is not the club");
  assert.equal(mentionsSide("India beat Australia", "Melbourne Renegades"), false);
});

test("filterFixtureNews keeps matching sides and soft-tags", () => {
  const items = filterFixtureNews([
    { title: "Melbourne Renegades: Bairstow available, Peake out", url: "https://ex.test/1", snippet: "ankle", image: "http://cdn.test/a.jpg" },
    { title: "Unrelated football transfer", url: "https://ex.test/2" },
    { title: "Perth Scorchers squad for Chennai opener", url: "https://ex.test/3" },
  ], { a: "Melbourne Renegades", b: "Perth Scorchers" });
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, "availability");
  assert.ok(items[0].softTag);
  assert.equal(items[0].image, "https://cdn.test/a.jpg", "http image upgraded");
  assert.equal(items[1].kind, "squad");
});

test("safeImageUrl and rssItemImage", () => {
  assert.equal(safeImageUrl("https://cdn.test/x.png"), "https://cdn.test/x.png");
  assert.equal(safeImageUrl("http://cdn.test/x.png"), "https://cdn.test/x.png");
  assert.equal(safeImageUrl("javascript:alert(1)"), "");
  assert.equal(rssItemImage(`<media:thumbnail url="https://cdn.test/t.jpg" />`), "https://cdn.test/t.jpg");
  assert.equal(rssItemImage(`<enclosure type="image/jpeg" url="https://cdn.test/e.jpg" />`), "https://cdn.test/e.jpg");
  assert.equal(rssItemImage(`<description><![CDATA[<img src="https://cdn.test/i.jpg" />]]></description>`), "https://cdn.test/i.jpg");
});

test("newsQueries are compact nicknames + BBL", () => {
  const q = newsQueries("Perth Scorchers", "Sydney Sixers", "Big Bash League");
  assert.ok(q.length <= 2);
  assert.ok(q.some((x) => /Scorchers/.test(x) && /Sixers/.test(x) && /BBL/.test(x)));
  assert.ok(q.some((x) => /squad OR injury/.test(x)));
});

test("parseSearchArtlist and parseWebSearch tolerate shapes", () => {
  assert.equal(parseSearchArtlist({ articles: [{ title: "T", url: "https://x.test/a" }] }).length, 1);
  assert.equal(parseSearchArtlist({ articles: [{ title: "T", url: "https://x.test/a", socialimage: "https://cdn.test/s.jpg" }] })[0].image, "https://cdn.test/s.jpg");
  assert.equal(parseWebSearch({ items: [{ title: "T", link: "https://x.test/b", snippet: "s" }] })[0].url, "https://x.test/b");
  assert.equal(parseWebSearch({
    items: [{ title: "T", link: "https://x.test/b", pagemap: { cse_image: [{ src: "https://cdn.test/c.jpg" }] } }],
  })[0].image, "https://cdn.test/c.jpg");
  assert.deepEqual(parseSearchArtlist({}), []);
});

test("parseRss extracts items and images", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Alpha injury update]]></title><link>https://rss.test/1</link><pubDate>Mon, 01 Dec 2026 00:00:00 GMT</pubDate><description>out</description><media:content url="https://cdn.test/m.jpg" medium="image"/></item>
    <item><title>Skip</title><link></link></item>
  </channel></rss>`;
  const rows = parseRss(xml);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, "https://rss.test/1");
  assert.equal(rows[0].image, "https://cdn.test/m.jpg");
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

test("newsLocale: edition follows the league, then the sides, default India", async () => {
  const { newsLocale } = await import("@cricket/engine/match-news.js");
  assert.equal(newsLocale("Perth Scorchers", "Melbourne Renegades", "Big Bash League").gl, "AU");
  assert.equal(newsLocale("Mumbai Indians", "Chennai Super Kings", "Indian Premier League").ceid, "IN:en");
  assert.equal(newsLocale("Oval Invincibles", "London Spirit", "The Hundred").hl, "en-GB");
  assert.equal(newsLocale("Karachi Kings", "Lahore Qalandars", "Pakistan Super League").gl, "PK");
  assert.equal(newsLocale("Durban's Super Giants", "Paarl Royals", "SA20").gl, "ZA");
  assert.equal(newsLocale("Sri Lanka", "Zimbabwe", "").gl, "IN");
  assert.equal(newsLocale("Wellington", "Auckland", "Super Smash").gl, "NZ");
  assert.equal(newsLocale("Foo", "Bar", "").gl, "IN");
});
