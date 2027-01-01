import test from "node:test";
import assert from "node:assert/strict";
import { archiveFixture, sameFixture } from "../packages/engine/lines.js";
import { bookFixtures, fixtureInBooks, lineBelongs, liveForFixture } from "../packages/engine/live.js";
import { liveMerge, liveRows } from "../packages/engine/inplay-lines.js";
import { genderOf } from "../packages/engine/util.js";

const T = "2026-12-21T03:00:00Z";
const fx = (gender, a = "Manipur", b = "Nagaland") => ({ a, b, fmt: "ODI", gender, start: T });
const men = fx("male"), women = fx("female", "Manipur Women", "Nagaland Women");
const line = (match, competition) => ({ match, competition, start_utc: T, fmt: "ODI" });
const marked = line("Manipur (W) vs Nagaland (W)", "");
const byComp = line("Manipur vs Nagaland", "Senior Women's One Day Trophy");
const plain = line("Manipur vs Nagaland", "");
const mens = line("Manipur vs Nagaland", "ACT Premier Men's 1st Grade");

test("a row states its gender by a marked name or a competition, else nothing", () => {
  assert.equal(genderOf(marked), "female");
  assert.equal(genderOf(byComp), "female");
  assert.equal(genderOf(line("Central Hinds (Wom) vs Otago Sparks (Wom)", "")), "female");
  assert.equal(genderOf({ home: "India W", away: "England W" }), "female");
  assert.equal(genderOf(mens), "male");
  assert.equal(genderOf(plain), "");
  assert.equal(genderOf(line("A vs B", "Men's and Women's Cup")), "");
});

test("a women's line never prices the men's fixture of the same sides, and a Men's one never the women's", () => {
  for (const l of [marked, byComp]) {
    assert.ok(sameFixture(l, women));
    assert.ok(!sameFixture(l, men));
  }
  assert.ok(sameFixture(mens, men) && !sameFixture(mens, women));
  assert.ok(sameFixture(plain, men) && sameFixture(plain, women)); // unmarked: books leave women's matches unmarked
});

test("live cards, settlement and the rail keep them apart too", () => {
  const card = (gender) => ({ id: gender, status: "live", gender, fmt: "ODI", start: T, teams: [{ name: "Manipur" }, { name: "Nagaland" }] });
  assert.equal(liveForFixture({ matches: [card("female"), card("male")] }, men).id, "male");
  assert.equal(liveForFixture({ matches: [card("male"), card("female")] }, women).id, "female");
  assert.ok(!lineBelongs(card("male"), byComp) && lineBelongs(card("female"), byComp));
  const books = bookFixtures({ lines: [byComp] });
  assert.ok(fixtureInBooks(books, women) && !fixtureInBooks(books, men));
});

test("a stored match with women's lines rebuilds as a women's fixture", () => {
  const f = archiveFixture({ id: "2026-12-21-manipur-v-nagaland", match: "Manipur vs Nagaland", competition: "", start_utc: T, lines: [byComp] }, null, Date.parse(T));
  assert.equal(f.gender, "female");
  assert.ok(sameFixture(byComp, f));
});

test("a women's in-play offer does not reach the men's match", () => {
  const offer = { home: "Manipur", away: "Nagaland", league: "Senior Women's One Day Trophy", kickoff: T, lines: [{ kind: "total", market: "Total fours", team: "", line: 20.5, over: 1.9, under: 1.9, book: "x" }] };
  const doc = { lines: [], fancy: [{ ...plain, home: "Manipur", away: "Nagaland", key: "match_fours" }] };
  const merged = liveMerge(doc, { matches: [offer] }, null, [men, women]);
  assert.equal(liveRows(merged, men).length, 0);
  assert.ok((merged.live || []).every((m) => m.gender === "female"));
});

test("a women's-only nickname says the gender a book leaves out", () => {
  for (const match of ["Auckland Hearts vs Canterbury Magicians", "ACT Meteors vs NSW Breakers", "Scorpions (SA) vs Giants"]) assert.equal(genderOf({ match }), "female", match);
  assert.equal(genderOf({ home: "Otago Sparks", away: "Wellington Blaze" }), "female");
  for (const match of ["Northern Brave vs Central Stags", "Tasmanian Tigers vs Victoria", "Welsh Fire vs Oval Invincibles", "Brampton Blazers vs Surrey Jaguars"]) assert.equal(genderOf({ match }), "", match);
  assert.equal(genderOf({ match: "Auckland Hearts vs Canterbury Magicians", gender: "male" }), "male"); // a row's own gender still comes first here
});
