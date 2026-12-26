import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  articleSlug, articleText, checkDraft, inputsHash, matchFacts, matchTier, needsWrite, parseDraft, renderStory, selectMajor, splitTitle, venueFacts, userPrompt, creditedSources, isWeaker,
} from "@cricket/engine/match-article.js";
import { picksKey, picksSection } from "@cricket/engine/match-picks.js";
import { parseBlogDocument, markdownToHtml } from "@cricket/engine/blog.js";
import { hostFilter } from "../scripts/forbidden-hosts.mjs";
import { chat, gatherSources, providers, resolveRedirect, run, writeArticle } from "../scripts/match-preview.mjs";

const NOW = Date.parse("2026-12-22T08:00:00Z");
const fx = (o = {}) => ({ id: "2026-12-22-india-v-sri-lanka", a: "India", b: "Sri Lanka", a_ix: 0, b_ix: 1, fmt: "T20", gender: "male", series: "Sri Lanka tour of India 2026", venue: "Barsapara Stadium, Guwahati", start: "2026-12-22T13:30Z", status: "Upcoming", ...o });

test("major matches: full-member sides in a tour, or a major league; never juniors, A sides or placeholders", () => {
  assert.equal(matchTier(fx()), "international");
  assert.equal(matchTier(fx({ a: "South Africa Women", b: "India Women", fmt: "ODI", series: "India Women tour of South Africa 2026" })), "international");
  assert.equal(matchTier(fx({ a: "Sydney Sixers", b: "Melbourne Renegades", series: "Big Bash League 2026-27" })), "league");
  assert.equal(matchTier(fx({ a: "India U19-Women", b: "Thailand U19-Women", series: "Women’s U19 Asia Cup 2026" })), "");
  assert.equal(matchTier(fx({ a: "India A", b: "Sri Lanka A" })), "");
  assert.equal(matchTier(fx({ a: "Thailand", b: "Philippines", series: "Philippines tour of Thailand 2026" })), "");
  assert.equal(matchTier(fx({ a: "Mumbai", b: "Hyderabad", fmt: "ODI", series: "VHT Elite 2026-27" })), "");
  assert.equal(matchTier(fx({ a: "Team 1 (TBC)", b: "Team 2 (TBC)", series: "Big Bash League" })), "");
  assert.equal(matchTier(fx({ fmt: "Unknown" })), "");
});

test("selection: upcoming only, inside the window, internationals first, capped", () => {
  const list = [
    fx({ id: "league", a: "Sydney Sixers", b: "Melbourne Renegades", series: "Big Bash League 2026-27", start: "2026-12-22T08:15Z" }),
    fx(),
    fx({ id: "live", status: "Live" }),
    fx({ id: "past", start: "2026-12-22T07:00Z" }),
    fx({ id: "far", start: "2026-12-25T07:00Z" }),
    fx({ id: "minor", a: "Larkana Bulls", b: "AJK Jaguars", series: "National T20 Silver 2026" }),
  ];
  assert.deepEqual(selectMajor(list, NOW).map((f) => f.id), ["2026-12-22-india-v-sri-lanka", "league"]);
  assert.deepEqual(selectMajor(list, NOW, { max: 1 }).map((f) => f.id), ["2026-12-22-india-v-sri-lanka"]);
});

// A tiny store: teams 0 India, 1 Sri Lanka; format 0 = T20; one venue. Matches oldest first (index 0 oldest).
function store() {
  const M = { f: [], v: [], inn: [], r: [], w: [], a: [], b: [], d: [], e: [], pv: [] };
  // [a, b, first-innings team, first runs, second runs, winner]
  const rows = [[0, 1, 0, 180, 150, 0], [1, 0, 1, 160, 161, 0], [0, 1, 0, 200, 170, 0], [1, 0, 1, 140, 141, 0], [0, 1, 0, 190, 191, 1], [1, 0, 0, 170, 120, 0]];
  rows.forEach(([a, b, f, r1, r2, w], i) => {
    M.f.push(0); M.v.push(0); M.a.push(a); M.b.push(b); M.r.push(0); M.w.push(w); M.d.push(`2026-0${i + 1}-01`); M.e.push(0); M.pv.push(0);
    M.inn.push([[f, r1, 5], [f === 0 ? 1 : 0, r2, 8]]);
  });
  return { M, n: rows.length, venues: ["Barsapara Stadium, Guwahati"], teams: [{ n: "India", g: 0 }, { n: "Sri Lanka", g: 0 }], teamName: (i) => ["India", "Sri Lanka"][i] };
}

test("venue figures: count, average first innings, share won by the side batting first (hand-computed)", () => {
  // first innings 180,160,200,140,190,170 -> 1040/6 = 173.33 -> 173; bat-first winners: m0 yes, m1 (SL batted first, India won) no, m2 yes, m3 no, m4 (India first, SL won) no, m5 yes -> 3/6 = 50
  assert.deepEqual(venueFacts(store(), "Barsapara Stadium, Guwahati", 0), { matches: 6, avgFirstInnings: 173, batFirstWinPct: 50, decided: 6 });
  assert.equal(venueFacts(store(), "Somewhere Else", 0), null);
  const s = store(); s.n = 4;
  assert.equal(venueFacts(s, "Barsapara Stadium, Guwahati", 0), null, "under five matches says nothing");
});

test("match facts: form, head-to-head and venue all come from the store", () => {
  const f = matchFacts(store(), fx());
  assert.equal(f.fixture.startIst, "2026-12-22 19:00");
  const india = f.form.find((x) => x.team === "India");
  assert.equal(india.last.played, 5);
  assert.equal(f.headToHead.played, 6);
  assert.equal(f.headToHead.IndiaWins + f.headToHead["Sri LankaWins"] + f.headToHead.other, 6);
  assert.equal(f.venue.matches, 6);
});

const sources = [
  { url: "https://news.example/a", headline: "Pitch at Barsapara likely to help batters", outlet: "Example Sport", text: "The curator expects a flat surface at Barsapara with some dew in the evening, and a first-innings par near 190 on the last two matches here. Sanju Samson is expected to open." },
  { url: "https://other.example/b", headline: "India v Sri Lanka prediction", outlet: "Other News", text: "Our preview picks India to win the first T20I at Guwahati because of their depth in batting, and Sri Lanka lack a settled opening pair." },
];
const facts = { fixture: { a: "India", b: "Sri Lanka", startIst: "2026-12-22 19:00" }, form: [{ team: "India", last: { wins: 4, played: 5 } }], headToHead: null, venue: { matches: 6, avgFirstInnings: 173 } };
const draft = () => ({
  title: "India v Sri Lanka, 1st T20I: preview", excerpt: "Dew and a flat pitch at Guwahati.", keyPoints: ["Dew is expected in the evening", "India won 4 of their last 5"],
  sections: [
    { key: "overview", paragraphs: ["India open the series against Sri Lanka in Guwahati."], sources: [] },
    { key: "venue", paragraphs: ["One report expects a flat surface with some dew late on."], sources: ["S1"] },
    { key: "form", paragraphs: ["India won 4 of their last 5 T20 games."], sources: [] },
    { key: "predictions", paragraphs: ["Another preview leans to India for their batting depth."], sources: ["S2"] },
  ],
  quote: null,
});

test("a clean draft passes and keeps its sections in reading order", () => {
  const r = checkDraft(draft(), { facts, sources });
  assert.equal(r.ok, true);
  assert.deepEqual(r.article.sections.map((s) => s.key), ["overview", "venue", "form", "predictions"]);
  assert.equal(r.dropped.length, 0);
});

test("a sentence with a number from nowhere is dropped, not the section", () => {
  const d = draft();
  d.sections[1].paragraphs = ["One report expects a flat surface with some dew late on. The par score is 215 here."];
  const r = checkDraft(d, { facts, sources });
  assert.equal(r.ok, true);
  assert.deepEqual(r.article.sections[1].paragraphs, ["One report expects a flat surface with some dew late on."]);
  assert.deepEqual(r.dropped.map((x) => x.why), ["unverified number"]);
});

test("a number that is in a source, but not one this section cites, is not allowed", () => {
  const d = draft();
  d.sections[3].paragraphs = ["Another preview leans to India, and the ground par is near 190."]; // 190 is only in S1
  const r = checkDraft(d, { facts, sources });
  assert.deepEqual(r.dropped.map((x) => x.why), ["unverified number"]);
  assert.equal(r.article.sections.some((s) => s.key === "predictions"), false, "nothing is left of the section");
});

test("copied runs and betting talk are dropped", () => {
  const d = draft();
  d.sections[1].paragraphs = ["The curator expects a flat surface at Barsapara with some dew in the evening.", "Back them at good odds.", "A flat track is on the cards."];
  const r = checkDraft(d, { facts, sources });
  assert.deepEqual(r.dropped.map((x) => x.why).sort(), ["betting talk", "copied run"]);
  assert.deepEqual(r.article.sections.find((s) => s.key === "venue").paragraphs, ["A flat track is on the cards."]);
});

test("a press section with no cited source is dropped; unknown sections too; no overview fails", () => {
  const d = draft();
  d.sections[1].sources = [];
  d.sections.push({ key: "weather", paragraphs: ["Rain."], sources: ["S1"] });
  const r = checkDraft(d, { facts, sources });
  assert.equal(r.article.sections.some((s) => s.key === "venue" || s.key === "weather"), false);
  const none = draft(); none.sections.shift();
  assert.equal(checkDraft(none, { facts, sources }).ok, false);
  assert.equal(checkDraft(null, { facts, sources }).ok, false);
});

test("one short quote is kept only when it is word for word in the source it names", () => {
  const d = draft(); d.quote = { text: "a flat surface at Barsapara", source: "S1" };
  assert.deepEqual(checkDraft(d, { facts, sources }).article.quote, { text: "a flat surface at Barsapara", source: "S1" });
  d.quote = { text: "a bouncy greentop awaits", source: "S1" };
  assert.equal(checkDraft(d, { facts, sources }).article.quote, null);
  d.quote = { text: "The curator expects a flat surface at Barsapara with some dew in the evening and more", source: "S1" };
  assert.equal(checkDraft(d, { facts, sources }).article.quote, null, "15 words or more is not a short quote");
});

test("parseDraft finds the JSON in a fenced or chatty reply", () => {
  assert.deepEqual(parseDraft('Sure!\n```json\n{"a": 1}\n```'), { a: 1 });
  assert.equal(parseDraft("no json"), null);
  assert.equal(parseDraft("{broken"), null);
});

test("the story: frontmatter parses, credits list only cited sources, every section is attributed", () => {
  const r = checkDraft(draft(), { facts, sources });
  const hash = inputsHash(sources);
  const md = renderStory({ fx: fx({ tier: "international" }), article: r.article, sources, hash, now: NOW });
  const doc = parseBlogDocument(md);
  assert.equal(doc.slug, "india-vs-sri-lanka-t20-preview-2026-12-22");
  assert.equal(doc.category, "Match preview");
  assert.equal(doc.previewInputs, hash);
  assert.equal(doc.previewFixture, "2026-12-22-india-v-sri-lanka");
  assert.match(doc.body, /## Sources and credits/);
  assert.match(doc.body, /\[Pitch at Barsapara likely to help batters\]\(https:\/\/news\.example\/a\) \(Example Sport\)/);
  assert.match(doc.body, /\*From: Example Sport\.\*/);
  assert.ok(markdownToHtml(doc.body).includes("<h2"));
  // a source nobody cited is not credited
  const only = draft(); only.sections = only.sections.filter((s) => s.key !== "predictions");
  const md2 = renderStory({ fx: fx(), article: checkDraft(only, { facts, sources }).article, sources, hash, now: NOW });
  assert.equal(md2.includes("other.example"), false);
});

test("a quote is shown once, with its outlet", () => {
  const d = draft(); d.quote = { text: "a flat surface at Barsapara", source: "S1" };
  const md = renderStory({ fx: fx(), article: checkDraft(d, { facts, sources }).article, sources, hash: "h", now: NOW });
  assert.equal((md.match(/> "a flat surface at Barsapara"/g) || []).length, 1);
});

test("updates: rewritten only when the press changed, never once the match has started", () => {
  const start = Date.parse("2026-12-22T13:30Z");
  assert.equal(needsWrite("", "h1", start, NOW), true);
  assert.equal(needsWrite("h1", "h1", start, NOW), false);
  assert.equal(needsWrite("h1", "h2", start, NOW), true);
  assert.equal(needsWrite("h1", "h2", start, start + 1), false);
  const a = inputsHash(sources), b = inputsHash([...sources].reverse());
  assert.equal(a, b, "order does not matter");
  assert.notEqual(a, inputsHash([{ ...sources[0], text: `${sources[0].text} Samson is out.` }, sources[1]]));
});

test("titles, page text and slugs", () => {
  assert.deepEqual(splitTitle("India v Sri Lanka preview - The Hindu", "https://x.example/a"), { headline: "India v Sri Lanka preview", outlet: "The Hindu" });
  assert.equal(splitTitle("Plain headline", "https://www.cricket-site.example/a").outlet, "Cricket-site");
  const html = '<html><head><meta property="og:description" content="Dew &amp; a flat pitch"></head><body><nav><p>menu menu menu menu menu menu menu menu menu</p></nav><p>The curator said the strip will be flat and fast with a little grass.</p><p>short</p><script>var x=1;</script></body></html>';
  assert.equal(articleText(html), "Dew & a flat pitch\nThe curator said the strip will be flat and fast with a little grass.");
  assert.equal(articleSlug(fx()), "india-vs-sri-lanka-t20-preview-2026-12-22");
  assert.match(userPrompt(facts, sources), /"id":"S2"/);
});

// ---- the script -------------------------------------------------------------------------------------------------------------------------------------

const reply = (obj) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) } }] }) });

test("model: the repo's one key (DEPLOY_API_KEY), an OpenAI-style call with no reasoning and JSON output", async () => {
  assert.deepEqual(providers({}), []);
  assert.deepEqual(providers({ GROQ_API_KEY: "g", AI_GATEWAY_API_KEY: "a" }), [], "the deleted keys are not read");
  const env = { DEPLOY_API_KEY: " k1 ", PREVIEW_DEPLOY_MODEL: "m-x" };
  assert.deepEqual(providers(env).map((p) => [p.name, p.key, p.model]), [["deploy", "k1", "m-x"]]);
  let sent;
  const out = await chat([{ role: "user", content: "x" }], { env, fetchImpl: async (url, init) => { sent = { url, init }; return reply({ ok: 1 }); } });
  assert.equal(out, '{"ok":1}');
  const body = JSON.parse(sent.init.body);
  assert.equal(sent.init.headers.authorization, "Bearer k1");
  assert.deepEqual([body.model, body.reasoning_effort, body.response_format], ["m-x", "none", { type: "json_object" }]);
  await assert.rejects(chat([], { env: {} }), /no model key/);
  await assert.rejects(chat([], { env, fetchImpl: async () => ({ ok: false, status: 503 }) }), /HTTP 503/);
});

test("a rejected first draft is retried once with the reasons, and the second is used", async () => {
  const calls = [];
  const ask = async (messages) => { calls.push(messages.length); return JSON.stringify(calls.length === 1 ? { title: "x" } : draft()); };
  const r = await writeArticle(facts, sources, { ask });
  assert.equal(r.ok, true);
  assert.deepEqual(calls, [2, 4]);
  const bad = await writeArticle(facts, sources, { ask: async () => "nope" });
  assert.equal(bad.ok, false);
});

test("redirect links: the publisher's address is read from the lookup, and any failure gives ''", async () => {
  const link = "https://search.example/rss/articles/CBMiXYZ?oc=5";
  const inner = JSON.stringify(["garturlres", "https://publisher.example/story", 1]);
  const fetchImpl = async (url, init) => url.includes("batchexecute")
    ? { text: async () => `)]}'\n\n${JSON.stringify([["wrb.fr", "Fbv4je", inner]])}` }
    : { text: async () => '<c-wiz data-n-a-sg="SIG" data-n-a-ts="123"></c-wiz>' };
  assert.equal(await resolveRedirect(link, fetchImpl), "https://publisher.example/story");
  assert.equal(await resolveRedirect(link, async () => { throw new Error("429"); }), "");
  assert.equal(await resolveRedirect("https://publisher.example/story", fetchImpl), "");
});

test("sources: stale press is dropped, readable ones come first, redirects resolve", async () => {
  const news = async (q) => {
    assert.match(q.terms, /playing XI/);
    return { items: [
      { title: "Old India v Sri Lanka story - Past News", url: "https://p.example/old", published: "2026-11-01T00:00:00Z", kind: "preview" },
      { title: "India women v Sri Lanka women preview - Other News", url: "https://o.example/w", published: "2026-12-21T09:00:00Z", kind: "preview" },
      { title: "Unrelated survey of India's audience - Poll News", url: "https://q.example/s", published: "2026-12-21T09:00:00Z", kind: "preview" },
      { title: "India v Sri Lanka T20I preview - Search News", url: "https://search.example/rss/articles/AAA", published: "2026-12-21T10:00:00Z", kind: "preview" },
      { title: "India v Sri Lanka playing XI - Read News", url: "https://read.example/xi", published: "2026-12-21T12:00:00Z", kind: "squad" },
    ] };
  };
  const fetchImpl = async (url) => url.includes("read.example")
    ? { ok: true, headers: { get: () => "text/html" }, text: async () => "<p>The expected XI for the first match has one change from the last series at the top.</p>" }
    : { ok: false, text: async () => "" };
  const got = await gatherSources(fx(), { news, fetchImpl, now: NOW });
  assert.deepEqual(got.map((s) => s.outlet), ["Read News", "Search News"]);
  assert.match(got[0].text, /expected XI/);
  assert.equal(got[1].text, "");
  assert.equal(got.length, 2, "old, women's and one-sided press are out");
});

test("run: writes a story for a major match, skips unchanged ones, never touches a started match", async () => {
  const out = await mkdtemp(join(tmpdir(), "preview-"));
  const s = store();
  const files = {
    "meta.json": { built_at: "x" }, "index.json": { players: { id: [], nm: [], g: [] }, teams: s.teams, venues: s.venues, events: [], nshard: 1 },
    "matches.json": s.M, "fixtures.json": [fx(), fx({ id: "started", a: "Sydney Sixers", b: "Melbourne Renegades", series: "Big Bash League 2026-27", start: "2026-12-22T07:00Z" })],
  };
  s.M.id = s.M.f.map((_, i) => `m${i}`);
  const read = async (p) => { if (!(p in files)) throw new Error(`no ${p}`); return files[p]; };
  const ask = async () => JSON.stringify(draft());
  const gather = async () => sources;
  const first = await run({ out, now: NOW, deps: { read, ask, gather } });
  assert.deepEqual(first.map((r) => r.status), ["written"]);
  assert.deepEqual(await readdir(out), ["india-vs-sri-lanka-t20-preview-2026-12-22.md"]);
  const again = await run({ out, now: NOW, deps: { read, ask, gather } });
  assert.deepEqual(again.map((r) => r.status), ["unchanged"]);
  const changed = await run({ out, now: NOW, deps: { read, ask, gather: async () => [{ ...sources[0], text: `${sources[0].text} Update: Samson is a doubt.` }, sources[1]] } });
  assert.deepEqual(changed.map((r) => r.status), ["written"]);
  const thin = await run({ out, now: NOW, deps: { read, ask, gather: async () => [sources[0]] } });
  assert.deepEqual(thin.map((r) => r.status), ["skipped"]);
  const after = await run({ out, now: Date.parse("2026-12-22T14:00:00Z"), deps: { read, ask, gather } });
  assert.deepEqual(after, [], "nothing is selected once the match has started");
  assert.match(await readFile(join(out, "india-vs-sri-lanka-t20-preview-2026-12-22.md"), "utf8"), /Samson is a doubt|previewInputs/);
});

test("a sentence leaning on a dropped one goes with it, and filler about silent sources goes", () => {
  const d = draft();
  d.sections[1].paragraphs = ["The par score is 215 here. It also suggests some dew. One report expects a flat surface."];
  d.sections[3].paragraphs = ["No source gives a view on the toss. Another preview leans to India for their batting depth."];
  const r = checkDraft(d, { facts, sources });
  assert.deepEqual(r.dropped.map((x) => x.why), ["unverified number", "orphaned", "filler"]);
  assert.deepEqual(r.article.sections[1].paragraphs, ["One report expects a flat surface."]);
});

test("a draft with no press section is not published", () => {
  const d = draft();
  d.sections = d.sections.filter((s) => s.key === "overview" || s.key === "form");
  assert.equal(checkDraft(d, { facts, sources }).ok, false);
});

test("a thinner story never replaces a fuller one, and credited sources are read back", () => {
  const story = (n, words) => `---\nslug: "x"\n---\n\n${Array.from({ length: n }, (_, i) => `## S${i}\n\n${"word ".repeat(words)}`).join("\n\n")}\n\n## Sources and credits\n\n- [A \\[live\\] preview](https://p.example/a) (Example Sport)\n`;
  assert.equal(isWeaker(story(2, 40), story(6, 60)), true);
  assert.equal(isWeaker(story(6, 20), story(6, 60)), true);
  assert.equal(isWeaker(story(6, 55), story(6, 60)), false);
  assert.equal(isWeaker(story(2, 10), ""), false);
  assert.deepEqual(creditedSources(story(1, 1)), [{ headline: "A [live] preview", url: "https://p.example/a", outlet: "Example Sport" }]);
});

test("our lines: rendered from the engine's picks, left out of the thinness count", () => {
  const picks = { players: [{ label: "A Batter, runs", side: "over", line: 29.5, price: 1.9, book: "bet365", hits: 7, played: 10, edge: 0.12 }], teams: [] };
  const sec = picksSection(picks, { fixtureId: "2026-12-22-india-v-sri-lanka", now: NOW });
  assert.match(sec, /\*\*A Batter, runs: over 29\.5\*\* at 1\.90 \(bet365\)\. Landed in 7 of the last 10; model edge \+12%\./);
  assert.match(sec, /\(\/fixture\/2026-12-22-india-v-sri-lanka\)/);
  assert.equal(picksSection({ players: [], teams: [] }, { fixtureId: "x", now: NOW }), "");
  const r = checkDraft(draft(), { facts, sources });
  const args = { fx: fx(), article: r.article, sources, hash: "h", now: NOW };
  const withPicks = renderStory({ ...args, picks: sec }), without = renderStory(args);
  assert.ok(withPicks.indexOf("Our lines to watch") < withPicks.indexOf("Sources and credits"));
  assert.equal(isWeaker(without, withPicks), false);
  assert.notEqual(picksKey(picks), picksKey({ players: [{ ...picks.players[0], line: 30.5 }], teams: [] }));
  assert.equal(picksKey(picks), picksKey({ players: [{ ...picks.players[0], price: 2.1 }], teams: [] }));
});

// ---- providers that may not be named ----------------------------------------------------------------------------------------------------------------

// a made-up provider, so no real one is written here
const filter = hostFilter([createHash("sha256").update("blockedfeed.example.com").digest("hex"), createHash("sha256").update("hiddenwire.com").digest("hex")]);

test("refused providers: the host, a subdomain of it, and its name as an outlet", () => {
  assert.equal(filter.host("see https://www.blockedfeed.example.com/a"), true);
  assert.equal(filter.host("HiddenWire.com says"), true);
  assert.equal(filter.host("https://nothiddenwire.com/a"), false);
  assert.equal(filter.named("Hidden Wire"), true);
  assert.equal(filter.named("HiddenWire (video)"), true);
  assert.equal(filter.named("A wire story, hidden well"), false);
  assert.equal(filter.source({ url: "https://search.example/rss/x", outlet: "Hidden Wire", headline: "India preview" }), true, "an unresolved link is caught by the outlet's name");
  assert.equal(filter.source({ url: "https://news.example/a", outlet: "Example Sport", headline: "India preview" }), false);
  assert.ok(hostFilter().host("plain words, news.example") === false, "the shipped list loads");
});

test("sources on the refused list are never fetched or returned: searched, redirected, stored or video", async () => {
  const item = (title, url) => ({ title, url, published: "2026-12-21T10:00:00Z", kind: "preview" });
  const news = async () => ({ items: [
    item("India v Sri Lanka preview - Some Desk", "https://hiddenwire.com/p"),
    item("India v Sri Lanka playing XI - Hidden Wire", "https://search.example/rss/articles/AAA"),
    item("India v Sri Lanka pitch report - Quiet Desk", "https://search.example/rss/articles/BBB"),
    item("India v Sri Lanka prediction - Read News", "https://read.example/xi"),
  ] });
  const fetched = [], inner = JSON.stringify(["garturlres", "https://hiddenwire.com/story", 1]);
  const fetchImpl = async (url) => {
    fetched.push(url);
    if (url.includes("batchexecute")) return { text: async () => `)]}'\n\n${JSON.stringify([["wrb.fr", "Fbv4je", inner]])}` };
    if (url.includes("/BBB")) return { text: async () => '<c-wiz data-n-a-sg="SIG" data-n-a-ts="1"></c-wiz>' };
    return { ok: true, headers: { get: () => "text/html" }, text: async () => "<p>India and Sri Lanka meet again and the expected XI has one change at the top.</p>" };
  };
  const video = { search: async () => [{ url: "https://v.example/1", headline: "India v Sri Lanka preview", outlet: "Hidden Wire (video)" }], transcript: async () => "words" };
  const keep = [
    { url: "https://blockedfeed.example.com/s", headline: "India v Sri Lanka", outlet: "Old Desk" },
    { url: "https://kept.example/k", headline: "India v Sri Lanka", outlet: "Kept Desk" },
  ];
  const got = await gatherSources(fx(), { news, fetchImpl, now: NOW, keep, video: { ...video }, filter });
  assert.deepEqual(got.map((s) => s.outlet), ["Kept Desk", "Read News"]);
  assert.equal(fetched.some((u) => /hiddenwire|blockedfeed|\/AAA/.test(u)), false);
});

test("a sentence, key point, quote or title naming a refused provider is dropped", () => {
  const d = draft();
  d.sections[1].paragraphs = ["Hidden Wire expects a flat surface. One report expects some dew late on."];
  d.keyPoints = ["Dew is expected in the evening", "India won 4 of their last 5", "Hidden Wire likes India"];
  const r = checkDraft(d, { facts, sources, banned: filter.named });
  assert.deepEqual(r.dropped.map((x) => x.why), ["unnamable provider"]);
  assert.equal(r.article.keyPoints.length, 2);
  assert.equal(checkDraft({ ...draft(), title: "India v Sri Lanka: the Hidden Wire view" }, { facts, sources, banned: filter.named }).ok, false);
});

test("run: a stored story crediting a refused provider is rewritten without it, however thin", async () => {
  const out = await mkdtemp(join(tmpdir(), "preview-"));
  const s = store();
  s.M.id = s.M.f.map((_, i) => `m${i}`);
  const files = {
    "meta.json": { built_at: "x" }, "index.json": { players: { id: [], nm: [], g: [] }, teams: s.teams, venues: s.venues, events: [], nshard: 1 }, "matches.json": s.M, "fixtures.json": [fx()],
  };
  const read = async (p) => { if (!(p in files)) throw new Error(`no ${p}`); return files[p]; };
  const bad = { url: "https://hiddenwire.com/p", headline: "India v Sri Lanka", outlet: "Hidden Wire", text: "x" };
  const file = join(out, `${articleSlug(fx())}.md`);
  await writeFile(file, `---\nslug: "x"\n---\n\n${"## S\n\n" + "word ".repeat(900)}\n\n## Sources and credits\n\n- [India v Sri Lanka](${bad.url}) (${bad.outlet})\n`);
  const report = await run({ out, now: NOW, deps: { read, ask: async () => JSON.stringify(draft()), gather: async () => [...sources, bad], filter, video: null } });
  assert.deepEqual(report.map((r) => [r.status, r.sources]), [["written", 2]]);
  assert.equal(filter.named(await readFile(file, "utf8")), false);
});
