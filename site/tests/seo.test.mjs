import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { headTags, journalPosts, pages, render, relatedPosts, scheduledEnd } from "../scripts/seo.mjs";
import { ROUTES, UNLISTED, fullTitle, pageMeta, clipDesc, shareMetas, THEME, CARD_W, CARD_H } from "../src/lib/seo.js";

const TPL = "<html><head><!--seo-head--></head><body><div id=\"root\"><!--seo-body--></div></body></html>";
const BLOG_TPL = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fx = [{ id: "2026-10-29-afghanistan-v-zimbabwe", a: "Afghanistan", b: "Zimbabwe", start: "2026-10-29T14:30Z", venue: "Sharjah Cricket Stadium, Sharjah", status: "Upcoming" }];
const index = { players: { id: ["0a1b2c3d", "9b6e1b3f"], nm: ["A Name", "Harry Brook"] }, teams: [{ n: "India", g: 0 }, { n: "India", g: 1 }], events: ["Global T20 Canada 2026"], venues: ["Sharjah Cricket Stadium, Sharjah"] };
const SITE = "https://fancy.cash";

test("titles carry the brand once, and a page that names itself gets a description built from the name", () => {
  assert.equal(fullTitle("About"), "About | Fancy.cash");
  assert.equal(fullTitle("Fancy.cash: free cricket"), "Fancy.cash: free cricket");
  assert.equal(pageMeta("/player/1").noindex, true); // an old link by position
  assert.match(pageMeta("/player/9b6e1b3f", "Harry Brook: stats, hit rates and form | Fancy.cash").description, /^Harry Brook: hit rates over any line, recent form and listed lines/);
  assert.equal(pageMeta("/about", "x").description, ROUTES.about.description);
  assert.equal(pageMeta("/privacy-policy", "x").description, UNLISTED["privacy-policy"].description);
  assert.equal(pageMeta("/privacy-policy").noindex, true);
  assert.equal(pageMeta("/terms-of-use").noindex, true);
  assert.equal(pageMeta("/docs").noindex, true);
  assert.equal(pageMeta("/privacy").noindex, true);
  assert.equal(pageMeta("/design-system").noindex, true);
  assert.equal(pageMeta("/design-system", "x").description, UNLISTED["design-system"].description);
});

test("share tags cover Facebook, X, LinkedIn, WhatsApp, Discord and Slack: image size, alt, large-card, theme colour", () => {
  assert.equal(CARD_W, 1200);
  assert.equal(CARD_H, 630);
  assert.equal(THEME, "#27da8e");
  assert.ok(clipDesc("a".repeat(50)).length === 50);
  assert.ok(clipDesc("word ".repeat(80)).length <= 180);
  const tags = shareMetas({ title: "Harry Brook: runs over 24.5 at 1.90 | Fancy.cash", description: "Harry Brook (England), runs over 24.5, listed 1.90 at Smarkets in England vs India. Hit rates and form on Fancy.cash.", url: "https://fancy.cash/share/player/0/runs/24.5", image: "https://fancy.cash/card/v17/player/0/runs/24.5.jpg", alt: "Harry Brook: runs over 24.5 at 1.90" });
  const get = (k) => tags.find((t) => t[1] === k)?.[2];
  assert.equal(get("og:image:width"), "1200");
  assert.equal(get("og:image:height"), "630");
  assert.equal(get("og:image:type"), "image/jpeg");
  assert.equal(get("og:image:alt"), "Harry Brook: runs over 24.5 at 1.90");
  assert.equal(get("twitter:card"), "summary_large_image");
  assert.equal(get("twitter:image"), get("og:image"));
  assert.equal(get("theme-color"), THEME);
  assert.ok(get("og:description").length <= 180);
});

test("every page gets its own title, description, canonical link and structured data", () => {
  const list = pages({ site: SITE, index, fixtures: fx, sitemap: ["/", "/player/9b6e1b3f", "/team/1", "/league/0", "/player/ffffffff", "/player/1", "/venue/0"] });
  const by = Object.fromEntries(list);
  const f = render(TPL, by["fixture/2026-10-29-afghanistan-v-zimbabwe"]);
  assert.match(f, /<title>Afghanistan v Zimbabwe: stats, props and listed lines \| Fancy.cash<\/title>/);
  assert.match(f, /og:url" content="https:\/\/fancy.cash\/share\/fixture\/2026-10-29-afghanistan-v-zimbabwe"/);
  assert.match(f, /og:image:type" content="image\/jpeg"/);
  assert.match(f, /rel="canonical" href="https:\/\/fancy.cash\/fixture\/2026-10-29-afghanistan-v-zimbabwe"/);
  assert.match(f, /"@type":"SportsEvent"/);
  const event = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(f)[1]);
  assert.equal(event.performer.length, 2);
  assert.ok(event.description && event.image.startsWith(SITE) && event.endDate);
  assert.equal(event.offers, undefined); // no tickets are sold here
  assert.match(f, /Sharjah Cricket Stadium/);
  assert.match(f, /<h1>Afghanistan v Zimbabwe/);
  assert.match(render(TPL, by["player/9b6e1b3f"]), /<title>Harry Brook: stats, hit rates and form/);
  assert.match(render(TPL, by["player/9b6e1b3f"]), /og:url" content="https:\/\/fancy.cash\/share\/player\/9b6e1b3f"/);
  assert.match(render(TPL, by["team/1"]), /India Women: stats and player grid/); // the women's side keeps its name
  assert.ok(by["league/0"] && !by["player/ffffffff"] && !by["player/1"]); // a player the data does not know, or a position, gets no page
  assert.match(render(TPL, by["venue/0"]), /<title>Sharjah Cricket Stadium, Sharjah: ground stats/);
  assert.ok(!by.saved && !by.privacy && !by.docs);
  // the legal and contact pages have their own title and text, not the home page's
  for (const [path, h1] of [["privacy-policy", "Privacy policy"], ["terms-of-use", "Terms of use"], ["contact", "Contact"]]) {
    const html = render(TPL, by[path]);
    assert.match(html, new RegExp(`<title>${h1} \\| Fancy.cash</title>`), path);
    assert.match(html, new RegExp(`<h1>${h1}</h1>`), path);
    assert.match(html, /<meta name="robots" content="noindex, follow"/, path);
  }
  assert.doesNotMatch(render(TPL, by[""]), /href="\/privacy|href="\/docs|href="\/terms/);
});

test("Fancy.cash Blog pre-renders the reports without seed stories", () => {
  const by = Object.fromEntries(pages({ site: SITE, index, fixtures: [], sitemap: [] }));
  const indexHtml = render(BLOG_TPL, by.blog);
  assert.match(indexHtml, /<title>Fancy\.cash Blog: cricket stories and analysis<\/title>/);
  assert.match(indexHtml, /<html lang="en" class="dark">/);
  assert.match(indexHtml, /<meta name="color-scheme" content="dark"/);
  assert.match(indexHtml, /<meta name="theme-color" content="#27da8e"/);
  assert.match(indexHtml, /<link rel="canonical" href="https:\/\/fancy\.cash\/blog"/);
  assert.doesNotMatch(indexHtml, /href="\/blog\/reading-a-cricket-chase"/);
  assert.match(indexHtml, /href="\/blog\/tipster-report-week"/);
  assert.ok(!by["blog/reading-a-cricket-chase"] && !by["blog/reading-player-form"] && !by["blog/ground-context-in-cricket"]);
  const report = render(BLOG_TPL, by["blog/tipster-report-month"]);
  assert.match(report, /<html lang="en" class="dark">/);
  assert.match(report, /<title>Monthly tipster report \| Fancy\.cash<\/title>/);
  assert.match(report, /<meta property="og:image" content="https:\/\/fancy\.cash\/blog\/covers\/tipster-month\.webp"/);
  assert.match(report, /<meta property="og:type" content="article"/);
  assert.ok(by["blog/tipster-report-week"]);
  assert.ok(!by["blog/not-a-story"]);
});

test("archived tipster report URLs from the sitemap get a pre-rendered page", () => {
  const sm = ["/blog/tipster-report-week", "//fancy.cash/blog/tipster-report-week-2026-12-14", "/blog/tipster-report-month-2026-11", "/blog/tipster-report-month-2026-12", "/blog/not-a-story"];
  const by = Object.fromEntries(pages({ site: SITE, index, fixtures: [], sitemap: sm }));
  const week = render(BLOG_TPL, by["blog/tipster-report-week-2026-12-14"]);
  assert.match(week, /<title>Weekly tipster report: 14–20 Dec 2026 \| Fancy\.cash<\/title>/);
  assert.match(week, /<link rel="canonical" href="https:\/\/fancy\.cash\/blog\/tipster-report-week-2026-12-14"/);
  assert.match(week, /<meta property="og:image" content="https:\/\/fancy\.cash\/blog\/covers\/tipster-week\.webp"/);
  assert.match(render(BLOG_TPL, by["blog/tipster-report-month-2026-12"]), /Monthly tipster report: December 2026/);
  assert.ok(by["blog/tipster-report-week"]);
  assert.ok(!by["blog/not-a-story"]);
});

test("the home page has no canonical link (the app shell also serves unknown paths) but has the site data", () => {
  const home = render(TPL, Object.fromEntries(pages({ site: SITE, index, fixtures: [], sitemap: [] }))[""]);
  assert.doesNotMatch(home, /rel="canonical"/);
  assert.match(home, /"@type":"WebSite"/);
  assert.match(home, /og:image" content="https:\/\/fancy.cash\/og.png"/);
});

test("rendered homepage exposes the same AdSense publisher as ads.txt", () => {
  const template = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ads = readFileSync(new URL("../public/ads.txt", import.meta.url), "utf8");
  const publisher = ads.match(/^google\.com, (pub-\d+), DIRECT,/m)?.[1];
  assert.ok(publisher);
  const [home] = pages({ site: SITE, index, fixtures: [], sitemap: [] });
  const head = render(template, home[1]).split("</head>")[0];
  assert.ok(head.includes(`<meta name="google-adsense-account" content="ca-${publisher}"`));
});

test("markup in a name cannot break out of the tags, and a template without the markers is an error", () => {
  const t = headTags({ title: 'Bad "name" <script>', description: "d <b>", jsonld: [{ n: "</script><script>alert(1)" }] });
  assert.doesNotMatch(t, /<script>alert|<b>|"name" </);
  assert.throws(() => render("<html></html>", { title: "x", description: "y" }), /seo markers/);
});

test("wrapped fixtures.json is unwrapped for SEO, and a wrap with no key does not crash the Vercel build", async () => {
  const { build, unwrapJson } = await import("../scripts/seo.mjs");
  const { wrap } = await import("@cricket/engine/wrap.js");
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const d = mkdtempSync(join(tmpdir(), "seo-wrap-"));
  mkdirSync(join(d, "data"));
  writeFileSync(join(d, "index.html"), TPL);
  const wrapped = await wrap(fx, "ci-test-key");
  writeFileSync(join(d, "data/fixtures.json"), JSON.stringify(wrapped));
  writeFileSync(join(d, "data/index.json"), JSON.stringify(index));
  assert.deepEqual(unwrapJson(wrapped, "ci-test-key"), fx);
  const n = build(d, SITE, "ci-test-key");
  assert.ok(n > Object.keys(ROUTES).length, "fixture pages are written after unwrap");
  const d2 = mkdtempSync(join(tmpdir(), "seo-wrap2-"));
  mkdirSync(join(d2, "data"));
  writeFileSync(join(d2, "index.html"), TPL);
  writeFileSync(join(d2, "data/fixtures.json"), JSON.stringify(wrapped));
  writeFileSync(join(d2, "data/index.json"), JSON.stringify(index));
  assert.equal(build(d2, SITE, ""), Object.keys(ROUTES).length + journalPosts().length + 5, "no key: skip wrapped fixtures rather than throw"); // 2 tipster reports and the privacy, terms and contact pages
});

test("the site address is SITE_URL, else the one in the sitemap the data build wrote", async () => {
  const { siteOf } = await import("../scripts/seo.mjs");
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const d = mkdtempSync(join(tmpdir(), "seo-"));
  assert.equal(siteOf(d, ""), "");
  writeFileSync(join(d, "sitemap.xml"), '<urlset><url><loc>https://fancy.cash/</loc></url><url><loc>https://fancy.cash/players</loc></url></urlset>');
  assert.equal(siteOf(d, ""), "https://fancy.cash");
  assert.equal(siteOf(d, "https://other.test/"), "https://other.test");
});

test("a blog story names its publisher as author, its real cover size and related stories", () => {
  const list = pages({ site: "https://fancy.cash", index: {}, fixtures: [], sitemap: [] });
  const posts = journalPosts();
  const post = posts.find((p) => p.cover);
  const html = render(BLOG_TPL, Object.fromEntries(list)[`blog/${post.slug}`]);
  assert.match(html, /"author":\{"@type":"Organization"/);
  assert.match(html, /<meta property="og:image:width" content="1672"/);
  assert.match(html, /<meta property="article:published_time"/);
  assert.match(html, /<nav aria-label="Related stories">/);
  assert.ok(relatedPosts(post, posts).every((r) => r.slug !== post.slug));
});

test("a match's scheduled end is a date, by format", () => {
  const at = (fmt, gender = "male", start = "2026-12-26T23:00:00Z") => scheduledEnd({ fmt, gender, start });
  assert.equal(at("T20"), "2026-12-27");
  assert.equal(at("ODI", "male", "2026-12-26T09:00:00Z"), "2026-12-26");
  assert.equal(at("Test", "male", "2026-12-26T00:00:00Z"), "2026-12-30");
  assert.equal(at("Test", "female", "2026-12-26T00:00:00Z"), "2026-12-29");
  assert.equal(at("FC"), undefined);
  assert.equal(at("T20", "male", ""), undefined);
});
