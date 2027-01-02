import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.js";

test("a manifest read that never finishes does not hang the requests after it", async () => {
  let reads = 0;
  const env = {
    DATA_WRAP_KEY: "test-only",
    ASSETS: {
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path !== "/data-manifest.json") return Promise.resolve(new Response("{}"));
        reads += 1;
        if (reads === 1) return new Promise(() => {}); // what a cancelled request leaves behind
        return Promise.resolve(Response.json({ "index.json": "abc" }));
      },
    },
  };
  process.env.DATA_WRAP_KEY = "test-only";
  const ask = () => worker.fetch(new Request("https://example.test/data/index.json?v=abc", { headers: { "user-agent": "Mozilla/5.0 Chrome/120.0", "sec-fetch-site": "same-origin", "x-cd-k": "test-only" } }), env, { waitUntil() {} });
  void ask();
  await new Promise((r) => setTimeout(r, 10));
  const second = await Promise.race([ask(), new Promise((r) => setTimeout(() => r(null), 1000))]);
  assert.ok(second, "the second request hung");
  assert.match(second.headers.get("cache-control"), /immutable/);
  assert.match((await ask()).headers.get("cache-control"), /immutable/);
  assert.equal(reads, 2);
});
