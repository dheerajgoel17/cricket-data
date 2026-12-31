import test from "node:test";
import assert from "node:assert/strict";
import { loadFixture } from "./helpers.mjs";
import { availabilityTag, headToHead, opponentSquad, parseSquadPage, squadProfileIndex, xiFrequency } from "@cricket/engine/preview.js";
import { pageState, stateAt } from "@cricket/engine/live.js";

test("availabilityTag: regular / rotation / rare / missed_last from XI counts only", () => {
  assert.equal(availabilityTag(10, 10, true, true), "regular");
  assert.equal(availabilityTag(9, 10, true, true), "regular");
  assert.equal(availabilityTag(5, 10, true, true), "rotation");
  assert.equal(availabilityTag(2, 10, false, true), "rare");
  assert.equal(availabilityTag(6, 10, false, true), "missed_last");
  assert.equal(availabilityTag(6, 10, false, false), "rotation", "unreliable newest XI: do not claim missed_last");
});

test("xiFrequency: Alpha regulars appear in every T20 XI of the fixture", async () => {
  const { store, idx } = await loadFixture();
  const alpha = store.teams.findIndex((t) => t.n === "Alpha");
  const { games, players } = await xiFrequency(store, alpha, 0, 10);
  assert.equal(games.length, 10);
  const brook = players.find((p) => p.p === idx("HC Brook"));
  assert.ok(brook, "Brook is named for Alpha");
  assert.equal(brook.inXi, 10);
  assert.equal(brook.tag, "regular");
  assert.ok(players.every((p) => p.inXi > 0));
  assert.ok(players.every((p, i) => i === 0 || players[i - 1].inXi >= p.inXi), "sorted by XI count");
});

test("headToHead: Alpha v Beta in T20, oldest first, never mixes formats", async () => {
  const { store } = await loadFixture();
  const alpha = store.teams.findIndex((t) => t.n === "Alpha");
  const beta = store.teams.findIndex((t) => t.n === "Beta");
  const h2h = headToHead(store, alpha, beta, 0, 5);
  assert.equal(h2h.length, 5);
  assert.deepEqual(h2h.map((x) => x.resultA), ["W", "W", "W", "W", "W"]);
  assert.deepEqual(h2h.map((x) => x.date), [...h2h.map((x) => x.date)].sort());
  assert.equal(headToHead(store, alpha, beta, 3, 5).length, 0, "no Hundred meetings");
});

test("parseSquadPage: copies named squads from page state, invents nothing", () => {
  const payload = {
    "https://src.test/team/getSquad": [
      { team: "Hobart Hurricanes", players: [{ f_key: "1", n: "A" }, { f_key: "2", n: "B" }] },
      { teamName: "Melbourne Stars", p: [{ id: "3", name: "C" }] },
    ],
  };
  const html = `<script id="app-root-state">${JSON.stringify(payload).replace(/"/g, "&q;")}</script>`;
  const sq = parseSquadPage(html, pageState, stateAt);
  assert.equal(sq.length, 2);
  assert.equal(sq[0].team, "Hobart Hurricanes");
  assert.deepEqual(sq[0].players.map((p) => p.name), ["A", "B"]);
  assert.equal(sq[0].kind, "named");
  assert.equal(sq[1].team, "Melbourne Stars");
  assert.deepEqual(parseSquadPage("<html></html>", pageState, stateAt), []);
});

test("XI links prefer verified source identity and full names over initial-only matches", () => {
  const store = { P: { id: ["sikander", "shawaal", "sadia"], g: [0, 1, 1],
    nm: ["Sikander Zulfiqar", "S Zulfiqar", "S Zulfiqar"] } };
  const labels = { shawaal: "Shawaal Zulfiqar", sadia: "Sadia Zulfiqar" };
  const none = {};
  const named = { name: "Shawaal Zulfiqar", id: "source-shawaal" };
  assert.equal(squadProfileIndex(store, named, none, 1, labels), 1);
  assert.equal(squadProfileIndex(store, named, none, 1), null, "two initials are ambiguous");
  assert.equal(squadProfileIndex(store, { name: "S Zulfiqar" }, none, 1, labels), null);
  assert.equal(squadProfileIndex(store, named, { pidOf: () => "shawaal" }, 1), 1);
  assert.equal(squadProfileIndex(store, named, { pidOf: () => "sikander" }, 1, labels), null);
  assert.equal(squadProfileIndex(store, named, { sourceOf: () => "other-person" }, 1, labels), null);
});

test("the next opponent's sheet gives verified profile rows, and nothing when the sheet does not name them", () => {
  const store = { P: { id: ["a1", "b1", "b2", "w1"], g: [0, 0, 0, 1], nm: ["A Batter", "B Bowler", "B Seamer", "B Bowler"] } };
  const identity = { pidOf: (sid) => ({ s1: "b1", s2: "b2" })[sid] };
  const match = { squads: [
    { team: "Blues", key: "blues", kind: "named", players: [{ id: "s1", name: "B Bowler" }, { id: "s2", name: "B Seamer" }, { id: "s9", name: "New Cap" }] },
    { team: "Reds", key: "reds", kind: "confirmed", players: [{ id: "", name: "A Batter" }] },
  ] };
  assert.deepEqual(opponentSquad(store, match, "Blues", identity, 0), { team: "Blues", confirmed: false, ids: new Set([1, 2]) }); // the unknown player is left out
  assert.deepEqual(opponentSquad(store, match, "Reds", identity, 0), { team: "Reds", confirmed: true, ids: new Set([0]) });
  assert.equal(opponentSquad(store, match, "Greens", identity, 0), null);
  assert.equal(opponentSquad(store, null, "Blues", identity, 0), null);
  assert.equal(opponentSquad(store, { squads: [] }, "Blues", identity, 0), null);
});
