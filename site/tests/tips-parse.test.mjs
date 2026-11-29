import assert from "node:assert/strict";
import test from "node:test";
import { classifyTipIntent, parseOddsWords, parseTipText, tipIdTelegram, tipIdTwitter } from "@cricket/engine/tips-parse.js";

test("prop over with stat and odds", () => {
  const p = parseTipText("Virat Kohli Over 24.5 runs @ 1.85");
  assert.equal(p.kind, "prop");
  assert.equal(p.side, "over");
  assert.equal(p.line, 24.5);
  assert.equal(p.player_name, "Virat Kohli");
  assert.equal(p.stat, "runs");
  assert.equal(p.odds, 1.85);
  assert.equal(p.action, "back");
  assert.equal(p.units, 1);
  assert.equal(p.intent, "tip");
});

test("prop under short form", () => {
  const p = parseTipText("Kohli u 30.5");
  assert.equal(p.kind, "prop");
  assert.equal(p.side, "under");
  assert.equal(p.line, 30.5);
  assert.equal(p.stat, "runs");
  assert.equal(p.units, 1);
  assert.equal(p.odds, 1.85); // default when odds omitted
});

test("fancy team total", () => {
  const p = parseTipText("India under 165.5 @ 1.90");
  assert.equal(p.kind, "fancy");
  assert.equal(p.side, "under");
  assert.equal(p.line, 165.5);
  assert.equal(p.team, "India");
  assert.equal(p.odds, 1.9);
});

test("lay five units at one point fifty", () => {
  const p = parseTipText("Lay 5 units Kohli Over 24.5 runs at one point fifty");
  assert.equal(p.action, "lay");
  assert.equal(p.units, 5);
  assert.equal(p.liability_u, 5);
  assert.equal(p.odds, 1.5);
  assert.equal(p.kind, "prop");
  assert.equal(p.intent, "tip");
});

test("odds words", () => {
  assert.equal(parseOddsWords("one point fifty"), 1.5);
  assert.equal(parseOddsWords("2 point 5"), 2.5);
});

test("personal win without tip is commentary", () => {
  const p = parseTipText("Won personally today lads booked 3u");
  assert.equal(p.intent, "commentary");
  assert.equal(p.kind, undefined);
  assert.equal(classifyTipIntent("Won personally", null), "commentary");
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
