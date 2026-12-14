import test from "node:test";
import assert from "node:assert/strict";
import { fancyCardHtml, pageCardHtml, propCardHtml } from "../cloudflare/card-html.js";
import { Cards } from "../cloudflare/cards.js";

const prop = { kind: "prop", name: "Harry Brook", team: "England", opp: "India", fmt: "T20", stat: "Runs", line: 24.5, price: 1.83, book: "bet365", source: "bet365", initials: "HB",
  photos: ["https://img.example/face.png"], kitPhotos: ["https://img.example/kit.png"], l5: { hits: 3, played: 5, p: 0.6 }, last5: [{ value: 30, vs: "India" }, { value: 10, vs: "New Zealand" }, { value: 24.5, vs: "Pakistan" }, { value: 40, vs: "Oman" }, { value: 5, vs: "Nepal" }] };

test("the player Share PNG renders the full poster with recent form and a single book's logo", async () => {
  const screenshots = [];
  const cards = new Cards({ storage: { get: async () => null, put: async () => {}, setAlarm: async () => {} } }, {
    BROWSER: { quickAction: async (action, options) => {
      screenshots.push(options);
      return new Response("png", { headers: { "Content-Type": "image/png" } });
    } },
  });
  cards.data = async () => ({
    index: { players: { id: ["1111aaaa"], nm: ["Harry Brook"], tm: [0] }, teams: [{ n: "England" }] },
    photos: {},
    fixtures: [],
    lines: { lines: [{ pid: "1111aaaa", stat: "runs", line: 24.5, fmt: "T20", team: "England", match: "England v India", books: [{ source: "bet365", over: 1.83, under: 1.95 }] }] },
  });
  cards.css = async () => "";
  cards.store = Promise.resolve({
    playerRows: async () => ({ bat: [30, 40, 11, 12, 37, 20].map((r) => ({ fmt: 0, r, date: "2026-11-03", opp: 1, v: 0 })) }),
    teamName: () => "India",
    venueName: () => "Oval",
  });
  const response = await cards.fetch(new Request("https://site.example/api/og?p=0&stat=runs&line=24.5&poster=1"));
  assert.equal(response.headers.get("content-type"), "image/png");
  const [shot] = screenshots;
  assert.deepEqual(shot.viewport, { width: 1080, height: 1350 });
  assert.equal(shot.waitForSelector.selector, "body[data-ready]");
  assert.match(shot.html, /Last 6 innings/);
  assert.match(shot.html, /BOOKS AT 24\.5/);
  assert.match(shot.html, /\/books\/bet365\.svg/);
  assert.match(shot.html, />1\.83<\/b>/);
});

test("the Cloudflare prop card carries the line, price, book logo, hit count and the last five from the same fields as the canvas card", () => {
  const html = propCardHtml(prop, { origin: "https://site.example", css: "https://site.example/assets/index-x.css" });
  assert.match(html, /OVER 24\.5/);
  assert.match(html, /1\.83/);
  assert.match(html, /3\/5/);
  assert.match(html, /<img src="https:\/\/site\.example\/books\/bet365\.svg"/);
  assert.match(html, /href="https:\/\/site\.example\/assets\/index-x\.css"/); // Satoshi + Barlow Condensed come from the site's own stylesheet
  assert.match(html, /face\.png/);
  assert.equal((html.match(/class="col"/g) || []).length, 5);
  assert.match(html, /NZ|NEW/i);
});

test("a prop card without form or photo still draws: initials in place of the portrait, no chart, no sticker", () => {
  const html = propCardHtml({ ...prop, photos: [], kitPhotos: [], l5: undefined, last5: undefined }, {});
  assert.match(html, /HB/);
  assert.doesNotMatch(html, /LAST 5 INNINGS/);
  assert.doesNotMatch(html, /class="sticker"/);
});

test("page cards use the page subject and official mark instead of the social metadata copy", () => {
  const fixture = pageCardHtml({ kind: "fixture", a: "Australia", b: "New Zealand", venue: "Perth", series: "Test series" });
  assert.match(fixture, /<h1[^>]*>Australia<\/h1>/);
  assert.match(fixture, />New Zealand<\/div>/);
  assert.match(fixture, />Perth<\/p>/);
  assert.match(fixture, /<svg[^>]+aria-hidden="true"/);
  assert.doesNotMatch(fixture, /stats, props and listed lines/);
  assert.match(pageCardHtml({ kind: "venue", name: "Oval & Park" }), />Oval &amp; Park<\/h1>/);
  assert.match(fixture, /class="abs match-crest"[^>]*><span class="n g">AUS<\/span>/); // no crest: the side's initials, so the right half is never empty
  const live = pageCardHtml({ kind: "fixture", a: "Australia", b: "New Zealand", venue: "Perth", when: "Thu 29 Oct, 8:00 PM IST", phase: "live", aPhotos: ["https://img.test/a.png"], bPhotos: [] });
  assert.match(live, /<img src="https:\/\/img\.test\/a\.png"/);
  assert.match(live, /<span class="n g">NZ<\/span>/);
  assert.match(live, />Live now<\/div>/);
  assert.equal(live.match(/Live now/g).length, 1); // the badge, not the line under the teams too
  assert.match(live, />Perth<\/p>/);
  const soon = pageCardHtml({ kind: "fixture", a: "Australia", b: "New Zealand", venue: "Perth", when: "Thu 29 Oct, 8:00 PM IST", phase: "upcoming" });
  assert.match(soon, />Thu 29 Oct, 8:00 PM IST  ·  Perth<\/p>/);
  assert.doesNotMatch(soon, /class="abs match-state/);
  const done = pageCardHtml({ kind: "fixture", a: "Australia", b: "New Zealand", venue: "Perth", phase: "final", result: "Australia won by 6 runs" });
  assert.match(done, />Result<\/div>/);
  assert.match(done, />Australia won by 6 runs  ·  Perth<\/p>/);
  const player = pageCardHtml({ ...prop, kind: "player" });
  assert.match(player, />Harry Brook<\/h1>/);
  assert.match(player, /kit\.png/);
  assert.doesNotMatch(player, /LAST 5 INNINGS/);
});

test("the fancy card shows both sides' lines with the better one outlined, the hit count and the fair price", () => {
  const ff = { label: "Sixes", team: null, fmt: "T20", a: "India", b: "New Zealand", line: 19.5, overLine: 19.5, underLine: 19.5, over: 1.83, under: 1.83, overBook: "bet365", underBook: "bet365", overStem: "bet365", underStem: "bet365",
    side: "over", hits: 6, played: 10, fair: 1.82, at: { over: 5, under: 3, n: 8 }, last: [{ v: 20, s: "hit" }, { v: 12, s: "miss" }, { v: 19.5, s: "push" }] };
  const html = fancyCardHtml(ff, { origin: "https://site.example", aLogo: "https://img.example/a.png" });
  assert.match(html, /6\/10/);
  assert.match(html, /1\.82/);
  assert.match(html, /5\/8/);
  assert.match(html, /inset 0 0 0 3px #27da8e/); // the over tile
  assert.equal((html.match(/inset 0 0 0 3px #27da8e/g) || []).length, 1);
});
