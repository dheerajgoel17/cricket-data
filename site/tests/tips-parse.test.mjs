import assert from "node:assert/strict";
import test from "node:test";
import { parseTipText, tipIdTelegram, tipIdTwitter } from "@cricket/engine/tips-parse.js";

test("prop over with stat and odds", () => {
  const p = parseTipText("Virat Kohli Over 24.5 runs @ 1.85");
  assert.deepEqual(p, { kind: "prop", side: "over", line: 24.5, player_name: "Virat Kohli", stat: "runs", odds: 1.85 });
});

test("prop under short form", () => {
  const p = parseTipText("Kohli u 30.5");
  assert.equal(p.kind, "prop");
  assert.equal(p.side, "under");
  assert.equal(p.line, 30.5);
  assert.equal(p.stat, "runs");
});

test("fancy team total", () => {
  const p = parseTipText("India under 165.5 @ 1.90");
  assert.equal(p.kind, "fancy");
  assert.equal(p.side, "under");
  assert.equal(p.line, 165.5);
  assert.equal(p.team, "India");
  assert.equal(p.odds, 1.9);
});

test("match sides extracted", () => {
  const p = parseTipText("IND vs AUS — Rohit Over 22.5 runs");
  assert.equal(p.match_a, "IND");
  assert.equal(p.match_b, "AUS");
  assert.equal(p.player_name, "Rohit");
});

test("unparseable text", () => {
  assert.equal(parseTipText("good luck today lads"), null);
  assert.equal(parseTipText(""), null);
});

test("tip ids", () => {
  assert.equal(tipIdTelegram("chan", 12), "tg:chan:12");
  assert.equal(tipIdTwitter("99"), "x:99");
});
