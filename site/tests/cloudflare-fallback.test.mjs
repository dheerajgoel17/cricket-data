import assert from "node:assert/strict";
import { test } from "node:test";
import { CARD_V } from "@cricket/engine/card-path.js";
import worker from "../cloudflare/worker.js";
import wwwRedirect from "../cloudflare/www-redirect.js";

test("the www alias redirects to the canonical host and preserves the URL", () => {
  const response = wwwRedirect.fetch(new Request("https://www.fancy.cash/fixture/example?tab=props"));
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://fancy.cash/fixture/example?tab=props");
});

/** The assets layer with `not_found_handling: "none"`: a file that exists is served, anything else is a 404. */
function assets(files) {
  return { fetch: (req) => {
    const body = files[new URL(req.url).pathname];
    return Promise.resolve(body === undefined ? new Response("Not found", { status: 404 }) : new Response(body, { headers: { "content-type": "text/html" } }));
  } };
}

test("fallback protects site data and keeps shared player links usable", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  const key = "test-only";
  const origin = "https://fallback.example";
  const cardRequests = [];
  const env = {
    DATA_WRAP_KEY: key,
    ASSETS: assets({ "/data/index.json": "{}", "/data/meta.json": "{}", "/data-manifest.json": JSON.stringify({ "index.json": "123" }) }),
    CARDS: { getByName: () => ({ fetch: (url) => {
      cardRequests.push(new URL(url));
      return new Response("jpeg", { headers: { "Content-Type": "image/jpeg" } });
    } }) },
  };
  const browser = { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin" };
  const fetch = (path, headers = browser, bindings = env) => worker.fetch(new Request(origin + path, { headers }), bindings);
  try {
    delete process.env.DATA_WRAP_KEY;
    assert.equal((await fetch("/data/index.json")).status, 503);
    process.env.DATA_WRAP_KEY = key;
    assert.equal((await fetch("/data/index.json")).status, 403);
    assert.equal((await fetch("/data/meta.json")).status, 200);
    const gate = await fetch("/api/gate");
    assert.equal(gate.status, 200);
    assert.equal(gate.headers.get("x-cd-k"), key);
    const cookie = gate.headers.get("set-cookie").split(";")[0];
    const data = await fetch("/data/index.json?v=123", { ...browser, cookie });
    assert.equal(data.status, 200);
    assert.equal(data.headers.get("cache-control"), "private, max-age=31536000, immutable");
    assert.equal((await fetch("/data/index.json", { ...browser, cookie: cookie + "a" })).status, 403);
    // Google's renderer reads the data without the cookie, and it stays out of search results
    const google = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/130.0.0.0" };
    const read = await fetch("/data/index.json", google);
    assert.equal(read.status, 200);
    assert.match(read.headers.get("x-robots-tag"), /noindex/);
    assert.equal((await fetch("/api/gate", google)).headers.get("x-robots-tag"), "noindex");
    assert.equal((await fetch("/api/unknown")).status, 404);
    assert.equal((await fetch("/card/v9/pid/1/runs/20.5.jpg")).status, 404);
    const card = await fetch(`/card/v${CARD_V}/player/1/runs/20.5.jpg`);
    assert.equal(card.headers.get("content-type"), "image/jpeg");
    assert.equal(cardRequests.at(-1).searchParams.get("vcard"), CARD_V);
    await fetch("/api/og?f=match&fm=team_runs%3A2&sc=1&poster=1");
    assert.equal(cardRequests.at(-1).searchParams.get("fm"), "team_runs:2");
    assert.equal(cardRequests.at(-1).searchParams.has("vcard"), false);
    await fetch("/api/og?p=1&stat=runs&line=20.5&poster=1");
    assert.equal(cardRequests.at(-1).searchParams.get("vposter"), "2");
    assert.equal((await fetch("/api/card", browser, { ...env, CARD_API_KEY: "test-bot" })).status, 401);
    const share = await fetch("/share/player/1/runs/20.5", { ...browser, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" });
    assert.equal(share.headers.get("location"), "/player/1?stat=runs&line=20.5");
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a missing asset is a real uncacheable 404, a page route still gets the app shell", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  try {
    const env = { DATA_WRAP_KEY: "test-only", ASSETS: assets({ "/": "<html>shell</html>" }) };
    const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: { "user-agent": "Mozilla/5.0 Chrome/120.0" } }), env);
    for (const path of ["/assets/Chunk-abc123.js", "/assets/x.css?v=1", "/books/none.png", "/favicon.ico", "/.well-known/x"]) {
      const res = await get(path);
      assert.equal(res.status, 404, path);
      assert.equal(res.headers.get("cache-control"), "no-store", path);
      assert.doesNotMatch(await res.text(), /shell/, path);
    }
    for (const path of ["/props", "/fancy", "/tips", "/leagues", "/player/123?stat=runs", "/fixture/9"]) {
      const res = await get(path);
      assert.equal(res.status, 200, path);
      assert.equal(await res.text(), "<html>shell</html>");
      assert.equal(res.headers.get("cache-control"), "public, max-age=0, must-revalidate");
    }
    assert.equal((await worker.fetch(new Request("https://fallback.example/assets/a.js", { method: "POST" }), env)).status, 404);
    for (const path of ["/no-such-page", "/player/abc", "/props/extra"]) {
      const res = await get(path);
      assert.equal(res.status, 404, path);
      assert.equal(res.headers.get("cache-control"), "no-store", path);
      assert.equal(await res.text(), "<html>shell</html>", path); // the app still loads and shows its not-found screen
    }
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a hashed data URL is immutable only when it names this deploy's bytes", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  try {
    const env = { DATA_WRAP_KEY: "test-only", ASSETS: assets({ "/data/index.json": "{}", "/data-manifest.json": JSON.stringify({ "index.json": "new1" }) }) };
    const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin", "x-cd-k": "test-only" } }), env);
    assert.equal((await get("/data/index.json?v=new1")).headers.get("cache-control"), "private, max-age=31536000, immutable");
    assert.equal((await get("/data/index.json?v=old0")).headers.get("cache-control"), "no-store");
    assert.equal((await get("/data/index.json")).headers.get("cache-control"), "private, max-age=120");
    const missing = await get("/data/gone.json?v=new1");
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    const none = { DATA_WRAP_KEY: "test-only", ASSETS: assets({ "/data/index.json": "{}" }) };
    const res = await worker.fetch(new Request("https://fallback.example/data/index.json?v=new1", { headers: { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin", "x-cd-k": "test-only" } }), none);
    assert.equal(res.headers.get("cache-control"), "no-store");
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a feed answered from the edge cache never carries a long browser lifetime", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  const stored = new Map();
  const realCaches = globalThis.caches;
  // the edge returns its stored copy with the zone's 4-hour browser lifetime, an Age and a Last-Modified
  globalThis.caches = { default: {
    match: async (key) => (stored.has(key) ? new Response(stored.get(key), { headers: { "Cache-Control": "public, max-age=14400", Age: "6", "Last-Modified": "Thu, 26 Nov 2026 05:31:11 GMT" } }) : undefined),
    put: async (key, res) => { stored.set(key, await res.text()); },
  } };
  const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: () => ({ fetch: () => new Response("{}", { headers: { "Cache-Control": "public, s-maxage=15" } }) }) } };
  const browser = { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin" };
  const ctx = { waitUntil: (p) => p };
  const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: browser }), env, ctx);
  try {
    for (const [path, ttl] of [["/api/live", 3], ["/api/inplay", 60], ["/api/state", 10]]) {
      const first = await get(path);
      assert.equal(first.headers.get("cache-control"), `public, max-age=${ttl}`, path);
      await Promise.resolve(); await new Promise((r) => setTimeout(r, 0));
      const hit = await get(path);
      assert.equal(hit.status, 200);
      assert.equal(hit.headers.get("cache-control"), `public, max-age=${Math.max(1, ttl - 6)}`, `${path} on a cache hit`);
      assert.equal(hit.headers.get("last-modified"), null);
    }
  } finally {
    globalThis.caches = realCaches;
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a feed is answered by the Worker itself when its Durable Object cannot answer (free-tier allowance spent), not by a 1101", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  let asked = 0;
  const env = { DATA_WRAP_KEY: "test-only", SNAPSHOTS: { getByName: () => ({ fetch: () => { asked++; throw new Error("Exceeded allowed duration in Durable Objects free tier."); } }) } };
  const browser = { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin" };
  const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: browser }), env, { waitUntil: (p) => p });
  try {
    const first = await get("/api/inplay");
    assert.equal(first.status, 200);
    assert.match(first.headers.get("content-type") || "", /json/);
    const body = await first.text();
    const again = await get("/api/inplay");
    assert.equal(again.status, 200);
    assert.equal(await again.text(), body, "the second reader inside the lifetime gets the same prepared response");
    assert.equal(asked, 2, "the object is still tried first on every read");
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});

test("a page with no prebuilt HTML gets its own title, or 404 when the data has no such player", async () => {
  const prior = process.env.DATA_WRAP_KEY;
  process.env.DATA_WRAP_KEY = "test-only";
  try {
    const shell = '<html><head><title>Fancy.cash: free cricket stats and data</title><meta name="robots" content="index, follow, max-image-preview:large" /><meta property="og:title" content="Fancy.cash: free cricket stats and data" /></head><body></body></html>';
    const index = { players: { id: ["0a1b2c3d", "9b6e1b3f"], nm: ["Ada One", "Bo Two"] }, teams: [{ n: "Alpha" }], venues: ["Green Park"], events: ["Test League"] };
    const env = { DATA_WRAP_KEY: "test-only", ASSETS: assets({ "/": shell, "/data/index.json": JSON.stringify(index) }) };
    const get = (path) => worker.fetch(new Request("https://fallback.example" + path, { headers: { "user-agent": "Mozilla/5.0 Chrome/120.0" } }), env);
    const known = await get("/player/9b6e1b3f");
    assert.equal(known.status, 200);
    const html = await known.text();
    assert.match(html, /<title>Bo Two: stats, hit rates and form \| Fancy\.cash<\/title>/);
    assert.match(html, /og:title" content="Bo Two: stats, hit rates and form \| Fancy\.cash"/);
    assert.match(await (await get("/venue/0")).text(), /<title>Green Park: ground stats/);
    assert.match(await (await get("/player/1")).text(), /<title>Old player link \| Fancy\.cash<\/title>/);
    const gone = await get("/player/7");
    assert.equal(gone.status, 404);
    const body = await gone.text();
    assert.match(body, /<title>Page not found \| Fancy\.cash<\/title>/);
    assert.match(body, /name="robots" content="noindex, follow"/);
    assert.equal((await get("/fixture/anything")).status, 200);
  } finally {
    if (prior === undefined) delete process.env.DATA_WRAP_KEY;
    else process.env.DATA_WRAP_KEY = prior;
  }
});
