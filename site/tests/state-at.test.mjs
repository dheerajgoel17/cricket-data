import test from "node:test";
import assert from "node:assert/strict";
import { parseMatchPage, parseSchedule, stateAt } from "@cricket/engine/live.js";

const page = (payload) => `<script id="app-root-state">${JSON.stringify(payload).replace(/"/g, "&q;")}</script>`;

test("stateAt strips ?query and |params before the path suffix", () => {
  assert.equal(stateAt({ "https://a.test/v3/getSV3?key=1585": { ok: 1 } }, "/v3/getSV3")?.ok, 1);
  assert.equal(stateAt({ 'https://a.test/fixture/getFixture|{"type":"0"}': [1] }, "/fixture/getFixture")?.[0], 1);
  assert.equal(stateAt({ "https://a.test/v3/getSV30": { ok: 1 } }, "/v3/getSV3"), undefined);
  assert.equal(stateAt(null, "/v3/getSV3"), undefined);
});

test("parseSchedule reads getFixture when the key carries a pipe-params payload", () => {
  const key = 'https://src.test/fixture/getFixture|{"type":"0","page":0,"wise":"1","lang":"en","formatType":""}';
  const row = {
    team1: "West Indies Women", team2: "Pakistan Women", t1SName: "WI-W", t2SName: "PAK-W",
    t: Date.parse("2026-12-15T18:00:00Z"), status: 1, fo: "ODI", mf: "1585",
    s1: "39-2", o1: "11.0", s2: "", o2: "", statusText: "PAK-W opt to bowl",
    link: "/cricket-live-score/pak-w-vs-wi-w-1st-odi-1585",
  };
  const [m] = parseSchedule(page({ [key]: [row] }));
  assert.equal(m.status, "live");
  assert.equal(m.teams[0].name, "West Indies Women");
  assert.ok(m.teams[0].display);
});

test("parseMatchPage reads getSV3 when the key carries ?key=", () => {
  const key = "https://src.test/v3/getSV3?key=1585";
  const m = parseMatchPage(page({ [key]: {
    team1_f_n: "West Indies Women", team2_f_n: "Pakistan Women", team1short: "WI-W", team2short: "PAK-W",
    status: 1, score1: "39-2", over1: "11.0", comment1: "PAK-W opt to bowl",
  } }));
  assert.equal(m.status, "live");
  assert.equal(m.teams[0].name, "West Indies Women");
  assert.ok(m.teams[0].display);
});
