import assert from "node:assert/strict";
import test from "node:test";
import { database, retrying } from "../scripts/push-send.mjs";

const dropped = () => Promise.reject(new TypeError("fetch failed"));
const ok = () => Promise.resolve(new Response("[]", { status: 200 }));
const script = (...steps) => {
  const calls = [];
  return { calls, fetchImpl: (url, init) => { calls.push(init.method || "GET"); return steps[Math.min(calls.length, steps.length) - 1](); } };
};

test("a dropped connection or a server error is tried again", async () => {
  const net = script(dropped, () => Promise.resolve(new Response("", { status: 503 })), ok);
  assert.equal((await retrying("https://db.test", {}, { fetchImpl: net.fetchImpl, wait: 0 })).status, 200);
  assert.equal(net.calls.length, 3);
});

test("it gives up after three tries", async () => {
  const net = script(dropped);
  await assert.rejects(retrying("https://db.test", {}, { fetchImpl: net.fetchImpl, wait: 0 }), /fetch failed/);
  assert.equal(net.calls.length, 3);
});

test("reads are repeated, a claim is not", async () => {
  const read = script(dropped, ok), claim = script(dropped, ok);
  assert.deepEqual(await database({ base: "https://db.test", key: "k", wait: 0, fetchImpl: read.fetchImpl }).devices(), []);
  await assert.rejects(database({ base: "https://db.test", key: "k", wait: 0, fetchImpl: claim.fetchImpl }).claim("d", ["a"]), /fetch failed/);
  assert.deepEqual([read.calls.length, claim.calls.length], [2, 1]);
});
