import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { LIMITS, MANIFEST_JOBS, MIN, evaluate, liveCheck, manifestChecks, manifestSlot, priceChecks, siteCheck, tipsCheck, track } from "../../status/checks.js";
import { adminPage, publicPage } from "../../status/page.js";
import { createStatus } from "../../status/worker.js";

const T = Date.parse("2026-12-14T10:00:00Z");
const iso = (ms) => new Date(ms).toISOString();
const ago = (min) => iso(T - min * MIN);
const feed = (over) => ({ status: "ok", rows: 10, listed: 4, events: 3, ...over });
const odds = (sources, age = 30) => ({ generated_at_utc: ago(age), sources });

test("a feed with no prices is failing, and the listed count says whether its answer was empty", () => {
  const got = priceChecks(odds({
    good: feed({ books: ["Some Book"] }),
    empty: feed({ rows: 0, listed: 0, events: 0 }),
    silent: feed({ rows: 0, listed: 12, events: 0 }),
    down: { status: "error", reason: "HTTPError: HTTP Error 301" },
    off: { status: "skipped", reason: "not set" },
  }), T);
  assert.deepEqual(got.feeds.map((f) => [f.id, f.level, f.why]), [
    ["good", "ok", ""],
    ["empty", "down", "Empty answer: it listed no matches"],
    ["silent", "down", "No prices, though it listed 12 matches"],
    ["down", "down", "HTTPError: HTTP Error 301"],
    ["off", "off", "not set"],
  ]);
  assert.equal(got.feeds[0].name, "Some Book");
  assert.equal(got.level, "delayed"); // 3 of the 4 that are on
});

test("prices: one feed of four failing is not public, half is, all is down; a late run is delayed and a very late one down", () => {
  const ok = feed(), bad = { status: "error", reason: "x" };
  const level = (sources, age) => priceChecks(odds(sources, age), T).level;
  assert.equal(level({ a: ok, b: ok, c: ok, d: bad }), "ok");
  assert.equal(level({ a: ok, b: bad }), "delayed");
  assert.equal(level({ a: bad, b: bad }), "down");
  assert.equal(level({ a: ok }, LIMITS.runLateMin), "ok");
  assert.equal(level({ a: ok }, LIMITS.runLateMin + 1), "delayed");
  assert.equal(level({ a: ok }, LIMITS.runDownMin + 1), "down");
  assert.equal(priceChecks(null, T).level, "nodata"); // not reading the file says nothing about the prices
});

test("the site is delayed when its build is over 3 hours old, down when it cannot be read, unknown when not set up", () => {
  assert.equal(siteCheck({ meta: { built_at: ago(120) } }, T).level, "ok");
  assert.equal(siteCheck({ meta: { built_at: ago(181) } }, T).level, "delayed");
  assert.equal(siteCheck({ error: "HTTP 502" }, T).level, "down");
  assert.equal(siteCheck(null, T).level, "nodata");
});

const card = (id, over = {}) => ({ id, status: "live", session: "", summary: "", teams: [{ display: "120/3 (14.2 ov)" }, {}], thisOver: ["1", "4"], lines: [], ...over });
const feedBody = (...matches) => ({ body: { asOf: iso(T), matches } });

test("a card in play that has not moved for 10 minutes counts; a break, a finished match and a card that moved do not", () => {
  const first = feedBody(card("priced", { lines: [{}] }), card("break", { session: "Stumps", lines: [{}] }), card("done", { status: "final" }));
  const a = liveCheck(first, {}, T);
  assert.equal(a.level, "ok");
  assert.deepEqual(Object.keys(a.marks), ["priced"]);
  assert.equal(liveCheck(first, a.marks, T + 9 * MIN).level, "ok");
  const late = liveCheck(first, a.marks, T + 10 * MIN);
  assert.equal(late.level, "delayed");
  assert.deepEqual(late.cards.map((c) => [c.id, c.still, c.priced]), [["priced", 10, true]]);
  const moved = feedBody(card("priced", { lines: [{}], thisOver: ["1", "4", "0"] }));
  assert.equal(liveCheck(moved, a.marks, T + 10 * MIN).level, "ok");
});

test("one stuck card nobody priced does not mark live scores late; half of the cards do", () => {
  const stuck = card("ghost", { teams: [{}, {}], thisOver: [], stale: true });
  const one = liveCheck(feedBody(stuck, card("x"), card("y")), {}, T);
  assert.equal(one.level, "ok");
  assert.deepEqual(one.cards.map((c) => [c.id, c.scored]), [["ghost", false]]); // still shown to the admin
  assert.equal(liveCheck(feedBody(stuck), {}, T).level, "ok");
  assert.equal(liveCheck(feedBody(stuck, card("z", { stale: true }), card("x")), {}, T).level, "delayed");
  assert.equal(liveCheck({ body: { stale: true, matches: [] } }, {}, T).level, "down");
  assert.equal(liveCheck({ error: "Timed out" }, {}, T).level, "down");
});

const read = (key, over = {}) => ({ key, status: "ok", tried_at: T - MIN, ok_at: T - MIN, failing_since: null, posts: 0, ...over });

test("a tips read with no new posts is good; a failing one counts after 30 minutes without a good read", () => {
  const one = (over) => tipsCheck([read("telegram:a", over)], T).sources[0];
  assert.deepEqual([one().level, one().why], ["ok", "Read, no new posts"]);
  const fresh = one({ status: "http_403", ok_at: T - 20 * MIN, failing_since: T - 15 * MIN });
  assert.deepEqual([fresh.level, fresh.why], ["ok", "Read failed: http_403"]); // within the grace, but said
  assert.equal(one({ status: "http_403", ok_at: T - 31 * MIN, failing_since: T - 26 * MIN }).level, "down");
  assert.equal(one({ status: "URLError", ok_at: null, failing_since: T - 5 * MIN }).level, "nodata");
  assert.equal(one({ status: "off" }).level, "off");
  assert.equal(one({ tried_at: T - 40 * MIN, ok_at: T - 40 * MIN }).level, "down"); // the poll itself stopped
});

test("tips: some sources failing is delayed, all is down, and a source no longer polled is forgotten", () => {
  const bad = read("telegram:b", { status: "http_500", ok_at: T - 60 * MIN, failing_since: T - 55 * MIN });
  assert.equal(tipsCheck([read("telegram:a"), bad], T).level, "delayed");
  assert.equal(tipsCheck([bad], T).level, "down");
  assert.equal(tipsCheck([], T).level, "nodata");
  const gone = read("twitter:old", { tried_at: T - 25 * 60 * MIN, ok_at: T - 25 * 60 * MIN });
  assert.deepEqual(tipsCheck([read("telegram:a"), gone], T).sources.map((s) => s.key), ["tips:telegram:a"]);
});

test("an incident opens after two failing checks, dated from the first, and closes after two good ones", () => {
  let s, event;
  const step = (level, at) => ({ next: s, event } = track(s, level, at));
  step("ok", T);
  step("down", T + 5 * MIN);
  assert.deepEqual([s.shown, event], ["ok", null]); // one bad read is not an incident
  step("down", T + 10 * MIN);
  assert.deepEqual([s.shown, event], ["down", { type: "open", at: T + 5 * MIN, level: "down" }]);
  step("ok", T + 15 * MIN);
  assert.deepEqual([s.shown, event], ["down", null]);
  step("delayed", T + 20 * MIN);
  step("ok", T + 25 * MIN);
  step("ok", T + 30 * MIN);
  assert.deepEqual([s.shown, event], ["ok", { type: "close", at: T + 25 * MIN }]);
});

test("an incident keeps its worst level, unknown checks do not close it, and switching off does", () => {
  let s, event;
  const step = (level, at = T) => ({ next: s, event } = track(s, level, at));
  step("delayed");
  step("delayed");
  step("down");
  assert.deepEqual([s.open, event.type], ["down", "worse"]);
  step("nodata");
  step("nodata");
  assert.deepEqual([s.shown, s.open], ["down", "down"]);
  step("nodata");
  assert.deepEqual([s.shown, s.open, event], ["nodata", "down", null]);
  step("off", T + MIN);
  assert.deepEqual([s.shown, s.open, event], ["off", null, { type: "close", at: T + MIN }]);
});

test("a feed that leaves the odds file closes its incident; a file that cannot be read keeps it", () => {
  const read2 = (prices, was, at) => evaluate({ prices, site: null, live: null, tips: [] }, was, at);
  const both = odds({ a: feed(), b: { status: "error", reason: "x" } });
  let { state } = read2(both, null, T);
  ({ state } = read2(both, state, T + 5 * MIN));
  assert.equal(state.tracks["feed:b"].open, "down");
  const blind = read2(null, state, T + 10 * MIN);
  assert.equal(blind.state.tracks["feed:b"].open, "down");
  assert.deepEqual(blind.events, []);
  const gone = read2(odds({ a: feed() }), state, T + 10 * MIN);
  assert.deepEqual(gone.events, [{ type: "close", at: T + 10 * MIN, key: "feed:b" }]);
  assert.equal(gone.state.tracks["feed:b"], undefined);
});

/** D1's calls over an in-memory SQLite, so the Worker's SQL really runs. */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const prepare = (sql) => {
    const make = (args) => ({
      bind: (...a) => make(a),
      run: async () => db.prepare(sql).run(...args),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
    });
    return make([]);
  };
  return { prepare, batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}

function setup({ sources, live = feedBody(), env = {} } = {}) {
  const clock = { at: T }, calls = [];
  const world = { sources: sources || { good: feed(), secretbook: { status: "error", reason: "HTTPError: private detail", books: ["Secret <Book>"] } }, live };
  const fetchImpl = async (url, init) => {
    calls.push({ url, agent: init.headers["user-agent"] });
    if (url.includes("raw.githubusercontent.com")) return Response.json({ generated_at_utc: iso(clock.at - 10 * MIN), sources: world.sources });
    if (url.endsWith("/data/meta.json")) return Response.json({ built_at: iso(clock.at - 10 * MIN) });
    if (url.endsWith("/api/live")) return world.live.error ? new Response("no", { status: 502 }) : Response.json(world.live.body);
    return new Response("", { status: 404 });
  };
  const worker = createStatus({ fetchImpl, now: () => clock.at });
  const e = { DB: fakeD1(), GITHUB_REPO: "own/repo", SITE_URL: "https://site.invalid/", ADMIN_PASSWORD: "open sesame", BEAT_TOKEN: "beat-token", ...env };
  const get = (path, headers = {}) => worker.fetch(new Request(`https://status.invalid${path}`, { headers }), e);
  const beat = (body, token = "beat-token") => worker.fetch(new Request("https://status.invalid/beat", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), e);
  const admin = () => get("/admin", { Authorization: `Basic ${btoa("me:open sesame")}` });
  const round = async (min) => { clock.at = T + min * MIN; return worker.tick(e, clock.at); };
  return { worker, env: e, clock, world, calls, get, beat, admin, round };
}

test("the checks read the site by name and record an incident the public page tells without feed names", async () => {
  const s = setup({ sources: { secretbook: { status: "error", reason: "HTTPError: private detail", books: ["Secret Book"] } } });
  await s.round(0);
  await s.round(5);
  assert.deepEqual([...new Set(s.calls.map((c) => c.agent))], ["cricket-data-status/1"]);
  assert.ok(s.calls.some((c) => c.url === "https://site.invalid/api/live")); // no doubled slash
  const res = await s.get("/");
  const page = await res.text();
  assert.equal(res.status, 200);
  assert.match(page, /Something is down/);
  assert.match(page, /Prices down/);
  assert.doesNotMatch(page, /Secret|secretbook|private detail|HTTPError|site\.invalid/);
});

test("the admin page asks for the password, shows each feed, and escapes what it shows", async () => {
  const s = setup();
  await s.round(0);
  await s.round(5);
  const closed = await s.get("/admin");
  assert.equal(closed.status, 401);
  assert.match(closed.headers.get("www-authenticate"), /^Basic /);
  assert.equal((await s.get("/admin", { Authorization: `Basic ${btoa("me:guess")}` })).status, 401);
  const open = await s.admin();
  assert.equal(open.status, 200);
  assert.equal(open.headers.get("cache-control"), "no-store");
  const page = await open.text();
  assert.match(page, /Secret &lt;Book&gt;/);
  assert.match(page, /private detail/);
  assert.match(page, /Admin view, 1 to look at/);
  assert.ok(page.indexOf("Secret &lt;Book&gt;") < page.indexOf(">good<")); // the failing feed is listed first
  assert.doesNotMatch(page, /<Book>/);
  assert.equal((await setup({ env: { ADMIN_PASSWORD: "" } }).admin()).status, 404); // no password set: no admin view
});

test("the poll's beat needs its token, and a failing source opens an incident once the grace is over", async () => {
  const s = setup({ sources: { good: feed() } });
  assert.equal((await s.beat({ tips: [] }, "wrong")).status, 401);
  assert.equal((await s.beat({ tips: [{ key: "email:x", status: "ok" }] })).status, 400);
  assert.equal((await setup({ env: { BEAT_TOKEN: "" } }).beat({ tips: [] })).status, 404);
  const send = async (min, status) => { s.clock.at = T + min * MIN; return s.beat({ tips: [{ key: "telegram:a", status, posts: 0 }] }); };
  assert.equal((await send(0, "ok")).status, 200);
  for (let min = 0; min <= 30; min += 5) { if (min) await send(min, "http_403"); await s.round(min); }
  assert.equal((await s.round(30)).state.components.tips, "ok");
  await send(35, "http_403"); await s.round(35);
  await send(40, "http_403");
  assert.equal((await s.round(40)).state.components.tips, "down");
  assert.match(await (await s.get("/")).text(), /Tips down/);
  assert.match(await (await s.admin()).text(), /Read failed: http_403/);
  await send(45, "ok"); await s.round(45);
  await send(50, "ok");
  assert.equal((await s.round(50)).state.components.tips, "ok");
  const [row] = (await s.env.DB.prepare("SELECT started_at, ended_at FROM incidents WHERE key = 'c:tips'").all()).results;
  assert.deepEqual([row.started_at, row.ended_at], [T + 35 * MIN, T + 45 * MIN]);
});

test("a failed read of the site is down with no host in what is kept, and no address means unknown, not down", async () => {
  const s = setup({ live: { error: true } });
  await s.round(0);
  const { state } = await s.round(5);
  assert.equal(state.components.live, "down");
  assert.equal(state.checks.find((c) => c.key === "live:scores").why, "HTTP 502");
  const none = setup({ env: { SITE_URL: "" } });
  await none.round(0);
  const got = await none.round(5);
  assert.deepEqual([got.state.components.site, got.state.components.live], ["nodata", "nodata"]);
  assert.ok(!none.calls.some((c) => c.url.includes("api/live")));
});

test("a page whose checks have stopped says so instead of showing the last state", () => {
  const { state } = evaluate({ prices: odds({ a: feed() }), site: { meta: { built_at: ago(5) } }, live: feedBody(), tips: [read("telegram:a")] }, null, T);
  assert.match(publicPage({ state: { ...state, components: { site: "ok", live: "ok", prices: "ok", tips: "ok" } }, incidents: [] }, T + 5 * MIN), /Everything is working/);
  const stopped = publicPage({ state, incidents: [] }, T + 16 * MIN);
  assert.match(stopped, /Checks have stopped/);
  assert.doesNotMatch(stopped, />Working</);
  assert.match(publicPage({ state: null, incidents: [] }, T), /Waiting for the first check/);
  assert.match(adminPage({ state: null, incidents: [] }, T), /No feed has been read yet/);
});

test("the public list keeps its incidents however many feed incidents there are, and old ones drop off", async () => {
  const s = setup();
  await s.round(0);
  const add = (key, start, end) => s.env.DB.prepare("INSERT INTO incidents (key, level, started_at, ended_at, detail) VALUES (?, 'down', ?, ?, ?)").bind(key, start, end, key).run();
  await add("c:site", T - 3 * 60 * MIN, T - 2 * 60 * MIN);
  await add("c:live", T - 40 * 24 * 60 * MIN, T - 39 * 24 * 60 * MIN); // older than 30 days
  for (let i = 0; i < 120; i++) await add("feed:x", T - MIN, T);
  const page = await (await s.get("/")).text();
  assert.match(page, /Website and data down/);
  assert.doesNotMatch(page, /Live scores down|feed:x/);
});

test("a password with other alphabets works", async () => {
  const s = setup({ env: { ADMIN_PASSWORD: "pässwörd:long" } });
  const header = `Basic ${Buffer.from("me:pässwörd:long").toString("base64")}`;
  assert.equal((await s.get("/admin", { Authorization: header })).status, 200);
});

test("anything else is not found", async () => {
  const s = setup();
  assert.equal((await s.get("/nope")).status, 404);
  assert.equal((await s.get("/beat")).status, 404);
});

// ---- run manifests --------------------------------------------------------------------------------------------------------------------------------------------------------------------

const mrow = (over = {}) => ({
  job: "daily-update", status: "success", failure_class: null, at: T, expected_at: Date.parse("2026-12-14T05:30:00Z"),
  last_success_at: T, run_id: "1", attempt: 1, input_hash: "a".repeat(64), output_hash: "b".repeat(64), ...over,
});

test("a manifest's expected slot and last success turn a missed run from delayed to down", () => {
  const at = Date.parse("2026-12-14T06:00:00Z");
  const row = mrow({ at, last_success_at: at });
  const get = (now) => manifestChecks([row], now).find((x) => x.job === "daily-update");
  assert.equal(manifestSlot("daily-update", Date.parse("2026-12-14T10:00:00Z")), Date.parse("2026-12-14T05:30:00Z"));
  assert.equal(manifestSlot("weekly-heal", Date.parse("2026-12-17T10:00:00Z")), Date.parse("2026-12-13T06:15:00Z"));
  assert.equal(manifestSlot("weekly-heal", Date.parse("2026-12-13T06:20:00Z")), Date.parse("2026-12-13T06:15:00Z"));
  const ok = get(Date.parse("2026-12-15T08:29:00Z"));
  assert.equal(ok.level, "ok"); // 2 h 59 min after the slot: within lateMin
  const late = get(Date.parse("2026-12-15T08:30:00Z"));
  assert.deepEqual([late.level, late.missed], ["delayed", 1]);
  assert.equal(late.lastSuccessAt, "2026-12-14T06:00:00.000Z");
  assert.equal(late.expectedAt, "2026-12-15T05:30:00.000Z");
  assert.equal(get(Date.parse("2026-12-15T17:31:00Z")).level, "down"); // over downMin past the missed slot
  assert.match(late.why, /1 scheduled run missed/);
});

test("a manifest without a successful run is down, and no manifest is unknown, not down", () => {
  const failed = manifestChecks([mrow({ status: "failure", failure_class: "step:commit", last_success_at: null })], T).find((x) => x.job === "daily-update");
  assert.equal(failed.level, "down");
  assert.match(failed.why, /No successful run recorded; last attempt failure \(step:commit\)/);
  const empty = manifestChecks([], T);
  assert.equal(empty.length, MANIFEST_JOBS.length);
  assert.ok(empty.every((x) => x.level === "nodata" && x.why === "No run manifest yet" && x.lastSuccessAt === null));
});

test("an existing check is the freshness level where the page already has the signal", () => {
  const site = manifestChecks([mrow({ job: "site", at: T, last_success_at: T })], T, { "site:data": { level: "delayed", why: "Built 4 h ago" } }).find((x) => x.job === "site");
  assert.equal(site.level, "delayed");
  assert.equal(site.via, "Website and data");
  const checks = evaluate({ prices: null, site: null, live: null, tips: [], manifests: [mrow({ job: "scraper-update", at: T, last_success_at: T })] }, null, T).state;
  assert.ok(checks.checks.every((c) => !c.key.startsWith("job:")));
  assert.equal(checks.manifests.find((x) => x.job === "scraper-update").level, "ok");
});

test("each manifest job's cron strings are its workflow's own, and the workflow posts a manifest", () => {
  for (const j of MANIFEST_JOBS) {
    const text = readFileSync(new URL(`../../.github/workflows/${j.file}`, import.meta.url), "utf8");
    for (const cron of j.crons) assert.ok(text.includes(`cron: "${cron}"`), `${j.file}: ${cron}`);
    assert.match(text, /name: Run manifest/);
    assert.ok(text.includes("scripts/run_manifest.py") && text.includes(`--job ${j.id} `), `${j.file} posts its manifest`);
  }
});

test("manifests are stored, shown on admin with hashes and the failure class, and never open an incident", async () => {
  const s = setup({ sources: { good: feed() } });
  const post = (over = {}, token = "beat-token") => s.worker.fetch(new Request("https://status.invalid/manifest", {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ job: "daily-update", status: "success", at: iso(T), run_id: "42", attempt: 1, input_hash: "a".repeat(64), output_hash: "b".repeat(64), ...over }),
  }), s.env);
  assert.equal((await post({}, "wrong")).status, 401);
  assert.equal((await post({ job: "unknown" })).status, 400);
  assert.equal((await post({ status: "wat" })).status, 400);
  assert.equal((await post({ input_hash: "nope" })).status, 400);
  assert.equal((await post()).status, 200);
  assert.equal((await s.round(5)).state.manifests.find((x) => x.job === "daily-update").level, "ok");
  let page = await (await s.admin()).text();
  assert.match(page, /Job run manifests/);
  assert.match(page, /Daily update/);
  assert.match(page, /aaaaaaaaaaaa/);
  assert.match(page, /bbbbbbbbbbbb/);
  assert.match(page, /run 42 · attempt 1/);
  assert.match(page, /last success/);
  const got = await s.round(10);
  assert.ok(got.state.checks.every((c) => !c.key.startsWith("job:")));
  assert.equal((await s.env.DB.prepare("SELECT COUNT(*) AS n FROM incidents").first()).n, 0); // evidence, not a new incident

  assert.equal((await post({ status: "failure", failure_class: "step:commit", at: iso(T + MIN), run_id: "43" })).status, 200);
  const failed = (await s.round(15)).state.manifests.find((x) => x.job === "daily-update");
  assert.deepEqual([failed.status, failed.failureClass, failed.lastSuccessAt], ["failure", "step:commit", iso(T)]);
  page = await (await s.admin()).text();
  assert.match(page, /last attempt failure .*: step:commit/);
  // an older run arriving late does not replace the newer attempt
  assert.equal((await post({ status: "success", at: iso(T - 24 * 60 * MIN), run_id: "44" })).status, 200);
  const stored = await s.env.DB.prepare("SELECT status, last_success_at FROM run_manifests WHERE job = 'daily-update'").first();
  assert.deepEqual([stored.status, stored.last_success_at], ["failure", T]);
  // no token configured: the endpoint does not exist
  const off = setup({ env: { BEAT_TOKEN: "" } });
  assert.equal((await off.worker.fetch(new Request("https://status.invalid/manifest", { method: "POST", body: "{}" }), off.env)).status, 404);
});

test("the admin page still works before any manifest has been received", async () => {
  const s = setup();
  await s.round(0);
  const body = await (await s.admin()).text();
  assert.match(body, /Job run manifests/);
  assert.match(body, /No run manifest yet/);
  assert.equal((await s.round(5)).state.manifests.length, MANIFEST_JOBS.length);
  assert.equal(manifestChecks(undefined, T).length, MANIFEST_JOBS.length);
  // the public page did not grow job names
  assert.doesNotMatch(await (await s.get("/")).text(), /Daily update|Scraper update|Job run manifests/);
});
