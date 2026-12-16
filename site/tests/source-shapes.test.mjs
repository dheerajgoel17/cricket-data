import test from "node:test";
import assert from "node:assert/strict";
import { createFeed } from "@cricket/engine/feed.js";
import { NO_IDENTITY } from "@cricket/engine/identity.js";
import { pageListsMatches, parseMatchPage, parseSchedule, stateAt } from "@cricket/engine/live.js";
import { liveCheck } from "../../status/checks.js";
import { sourcePage, sourceState } from "./source-shapes.mjs";

const NOW = Date.parse("2026-12-15T19:00:00Z");

test("the stored pages read as the source writes them now: every fixture list on the home page, the match page's record", () => {
  const home = parseSchedule(sourcePage("home"), "https://src.test");
  assert.deepEqual(home.map((m) => [m.id, m.status]), [["1585", "live"], ["1221", "upcoming"], ["14QZ", "final"]], "both getFixture keys are read, a match on both once");
  assert.equal(home[0].teams[0].name, "West Indies Women");
  assert.ok(home[0].teams[0].display);
  assert.deepEqual(parseSchedule(sourcePage("schedule")).map((m) => m.id), ["1585", "1221"]);
  const live = parseMatchPage(sourcePage("match"));
  assert.equal(live.status, "live");
  assert.equal(live.teams[1].name, "Pakistan Women");
});

test("stateAt: several keys for one path are taken in a fixed order, never the page's", () => {
  const state = sourceState("home"), keys = Object.keys(state);
  const reversed = Object.fromEntries([...keys].reverse().map((k) => [k, state[k]]));
  assert.deepEqual(stateAt(reversed, "/fixture/getFixture", { merge: true }), stateAt(state, "/fixture/getFixture", { merge: true }));
  assert.deepEqual(stateAt(reversed, "/fixture/getFixture"), stateAt(state, "/fixture/getFixture"), "one value picked, the same whichever key the page wrote first");
  assert.equal(stateAt(state, "/fixture/getFixture", { merge: true }).length, 3, "a match on two lists is kept once");
  // a non-empty value before an empty one, then the current shape before a bare key
  assert.deepEqual(stateAt({ "https://a.test/v3/getSC4?key=B": [], "https://a.test/v3/getSC4?key=A": ["a"] }, "/v3/getSC4"), ["a"]);
  assert.deepEqual(stateAt({ "/v3/getSC4": ["bare"], "https://a.test/v3/getSC4?key=X": ["hit"] }, "/v3/getSC4"), ["hit"]);
  assert.deepEqual(stateAt({ "https://a.test/v3/getSC4?key=B": ["b"], "https://a.test/v3/getSC4?key=A": ["a"] }, "/v3/getSC4"), ["a"]);
  assert.deepEqual(stateAt({ "https://a.test/v3/getSC4?key=B": ["b"], "https://a.test/v3/getSC4?key=A": ["a"] }, "/v3/getSC4", { merge: true }), ["a", "b"]);
  assert.equal(stateAt({}, "/v3/getSC4"), undefined);
});

/** The stored home, schedule and match pages behind a feed; `edit` changes a page's state first. */
function feedOn(edit = (name, s) => s) {
  const page = (name) => sourcePage(name, edit(name, sourceState(name)));
  return createFeed({
    base: () => "https://src.test", getJson: async () => ({}), getText: async () => "", loadIdentity: async () => NO_IDENTITY, cardBudgetMs: Infinity, now: () => NOW,
    getHtml: async (url) => (url === "https://src.test/" ? page("home") : url.endsWith("/schedule") ? page("schedule") : url.includes("-1585") ? page("match") : ""),
  });
}

test("the feed publishes the live match off the stored pages, and says nothing is wrong", async () => {
  const body = await feedOn().snapshot();
  const m = body.matches.find((x) => x.id === "1585");
  assert.equal(m?.status, "live");
  assert.equal(m.teams[0].display, "39/2 (11.0 ov)");
  assert.equal("unread" in body, false);
});

test("a list page that plainly holds matches but reads as none is named in the body and logged as an error, not served as an empty day", async () => {
  // the key changes shape again: the lists are still there, the reader finds nothing
  const moved = (name, s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k.replace("/fixture/getFixture|", "/fixture/getFixtureList|"), v]));
  const errors = [], real = console.error;
  console.error = (line) => errors.push(String(line));
  try {
    const body = await feedOn(moved).snapshot();
    assert.deepEqual(body.unread, ["home", "schedule"]);
    assert.equal(body.matches.length, 0);
    assert.equal(errors.filter((e) => e.startsWith("::error::")).length, 2);
  } finally { console.error = real; }
  assert.equal(pageListsMatches(sourcePage("home", moved("home", sourceState("home")))), true);
  assert.equal(pageListsMatches(sourcePage("home", {})), false, "a page with no list at all is not a broken read");
  assert.equal(pageListsMatches(`<a class="match-card-wrapper" href="/x">A v B</a>`), true, "match cards in the HTML count too");
  // the status page marks live scores down while the feed says so
  const check = liveCheck({ body: { matches: [], unread: ["schedule"] } }, {}, NOW);
  assert.equal(check.level, "down");
  assert.match(check.why, /schedule page lists matches/);
  assert.equal(liveCheck({ body: { matches: [] } }, {}, NOW).level, "ok");
});

test("page-shapes: a capture keeps only the readers' keys, with no host and short lists", async () => {
  const { trimState, keyShapes } = await import("../scripts/page-shapes.mjs");
  const raw = {
    'https://data.example.org/fixture/getFixture|{"type":"0"}': [{ link: "/m/1", img: "https://img.example.org/a.png" }, { link: "/m/2" }, { link: "/m/3" }, { link: "/m/4" }],
    "https://data.example.org/v3/getSV3?key=1585": { team1_f_n: "A", logo: "https://img.example.org/b.png" },
    "https://data.example.org/v3/getSV30": { no: 1 },
    "https://data.example.org/ads/config": { token: "x" },
  };
  const out = trimState(raw, 2);
  assert.deepEqual(Object.keys(out), ['https://src.test/fixture/getFixture|{"type":"0"}', "https://src.test/v3/getSV3?key=1585"]);
  assert.equal(out['https://src.test/fixture/getFixture|{"type":"0"}'].length, 2);
  assert.ok(!JSON.stringify(out).includes("example.org"), "no host is kept");
  assert.deepEqual(keyShapes(raw), ["/ads/config", '/fixture/getFixture|{"type":"0"}', "/v3/getSV30", "/v3/getSV3?key=…"]);
  // what it saves is what the readers read
  assert.equal(parseSchedule(sourcePage("x", out)).length, 0, "these rows have no sides, but the key is found");
  assert.equal(stateAt(out, "/fixture/getFixture").length, 2);
});
