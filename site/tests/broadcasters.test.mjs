import test from "node:test";
import assert from "node:assert/strict";
import { broadcastersFor, channelNames, findBroadcaster, BROADCASTERS } from "../packages/engine/broadcasters.js";

test("channel text is split on commas, slashes, and / & and de-duplicated", () => {
  assert.deepEqual(channelNames("Star Sports 1, JioHotstar / Willow and Star Sports 1"), ["Star Sports 1", "JioHotstar", "Willow"]);
  assert.deepEqual(channelNames(""), []);
});

test("a source name finds its broadcaster by alias, longest first", () => {
  assert.equal(findBroadcaster("Star Sports 1 HD").id, "star-sports");
  assert.equal(findBroadcaster("Disney+ Hotstar").id, "jiohotstar");
  assert.equal(findBroadcaster("Sky Sport NZ").id, "sky-sport-nz");
  assert.equal(findBroadcaster("Sky Sports Cricket").id, "sky-sports");
  assert.equal(findBroadcaster("Network"), null);
});

test("only broadcasters available in the viewer's country render; unknown country shows all known", () => {
  const raw = "Star Sports, Willow, Sky Sports";
  assert.deepEqual(broadcastersFor(raw, "IN").map((b) => b.id), ["star-sports"]);
  assert.deepEqual(broadcastersFor(raw, "us").map((b) => b.id), ["willow"]);
  assert.deepEqual(broadcastersFor(raw, "GB").map((b) => b.id), ["sky-sports"]);
  assert.deepEqual(broadcastersFor(raw, "").map((b) => b.id), ["star-sports", "willow", "sky-sports"]);
  assert.deepEqual(broadcastersFor(raw, "JP"), []);
  assert.deepEqual(broadcastersFor("Mystery Channel", "IN"), []);
});

test("the table is sane: unique ids, https links, upper-case regions", () => {
  assert.equal(new Set(BROADCASTERS.map((b) => b.id)).size, BROADCASTERS.length);
  for (const b of BROADCASTERS) { assert.match(b.url, /^https:\/\//); assert.ok(b.regions.every((r) => /^[A-Z]{2}$/.test(r))); }
});
