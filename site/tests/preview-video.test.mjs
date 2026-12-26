import test from "node:test";
import assert from "node:assert/strict";
import { gatherSources } from "../scripts/match-preview.mjs";
import { videoConfig, videoSource } from "../scripts/preview-video.mjs";

const NOW = Date.parse("2026-12-26T00:00:00Z");
const FX = { a: "India", b: "Sri Lanka", fmt: "T20", gender: "male", start: "2026-12-27T13:30:00Z" };
const env = { PREVIEW_VIDEO_KEY: "k", PREVIEW_VIDEO_CONFIG: JSON.stringify({ url: "https://svc.test/v1/run", provider: "p", search: "/s", transcript: "/t" }) };
const hit = (id, title, postedAt = "2026-12-25T10:00:00Z") => ({ url: `https://video.test/${id}`, title, postedAt, views: 5, channel: { name: "Chan" } });
const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const service = (hits, seen = []) => async (url, opts) => {
  const { endpoint, input } = JSON.parse(opts.body);
  seen.push({ endpoint, input });
  return reply({ status: "COMPLETED", output: endpoint === "/s" ? { videos: hits } : { text: `India and Sri Lanka, talk about ${input.url}` } });
};
const press = async () => ({ items: ["one", "two"].map((n) => ({ title: `India vs Sri Lanka preview ${n} - Outlet ${n}`, url: `https://press.test/${n}`, published: "2026-12-25T00:00:00Z" })) });
const page = async () => ({ ok: true, headers: { get: () => "text/html" }, text: async () => "<p>India and Sri Lanka meet on a pitch that should help the batters tonight.</p>" });

test("the video source is off without both a key and a full config", () => {
  assert.equal(videoConfig({}), null);
  assert.equal(videoConfig({ ...env, PREVIEW_VIDEO_KEY: "" }), null);
  assert.equal(videoConfig({ ...env, PREVIEW_VIDEO_CONFIG: "{}" }), null);
  assert.equal(videoSource({ env: {} }), null);
});

test("transcripts are added beside the press; undated, old and off-topic videos are left out", async () => {
  const hits = [hit("a", "India vs Sri Lanka pitch report"), hit("b", "India vs Sri Lanka preview", null), hit("c", "India vs Sri Lanka preview", "2026-10-01T00:00:00Z"), hit("d", "India vs Sri Lanka highlights")];
  const video = videoSource({ env, fetchImpl: service(hits) });
  const got = await gatherSources(FX, { news: press, fetchImpl: page, now: NOW, video });
  assert.deepEqual(got.map((s) => s.url), ["https://press.test/one", "https://press.test/two", "https://video.test/a"]);
  assert.equal(got[2].outlet, "Chan (video)");
});

test("with fewer than two press sources no call is made", async () => {
  const seen = [];
  await gatherSources(FX, { news: async () => ({ items: [] }), fetchImpl: page, now: NOW, video: videoSource({ env, fetchImpl: service([], seen) }) });
  assert.equal(seen.length, 0);
});

test("a credited video is read again from its transcript, never from its watch page", async () => {
  const fetched = [];
  const keep = [{ url: "https://video.test/old", headline: "India vs Sri Lanka preview", outlet: "Chan (video)" }];
  const fetchImpl = async (u) => { fetched.push(u); return page(); };
  const got = await gatherSources(FX, { news: press, fetchImpl, now: NOW, keep, video: videoSource({ env, fetchImpl: service([]) }) });
  assert.ok(got.some((s) => s.url === keep[0].url && s.text.includes("talk about")));
  assert.ok(!fetched.includes(keep[0].url));
  const off = await gatherSources(FX, { news: press, fetchImpl, now: NOW, keep });
  assert.equal(off.length, 2);
  assert.ok(!fetched.includes(keep[0].url));
});

test("the run's call budget is shared, and a limit or a priced call ends it", async () => {
  const seen = [];
  const video = videoSource({ env, budget: 2, fetchImpl: service([], seen) });
  for (let i = 0; i < 4; i++) await video.transcript("https://video.test/a");
  assert.equal(seen.length, 2);
  for (const bad of [reply({}, 429), reply({}, 402), reply({ status: "COMPLETED", price: { amount: { value: 0.01 } }, output: { text: "x" } })]) {
    const v = videoSource({ env, log: () => {}, fetchImpl: async () => bad });
    assert.equal(await v.transcript("https://video.test/a"), "");
    assert.equal(v.left(), 0);
  }
});

test("an async run is polled until it completes; a network error is not fatal", async () => {
  const fetchImpl = async (url, opts) => (opts.method ? reply({ runId: "r1", status: "READY" }, 202) : reply({ status: "COMPLETED", output: { text: `from ${url}` } }));
  const v = videoSource({ env, fetchImpl, wait: async () => {} });
  assert.equal(await v.transcript("u"), "from https://svc.test/v1/runs/r1");
  const broken = videoSource({ env, log: () => {}, fetchImpl: async () => { throw new Error("down"); } });
  assert.equal(await broken.transcript("u"), "");
});
