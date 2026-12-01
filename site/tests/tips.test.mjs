import assert from "node:assert/strict";
import test from "node:test";
import { gradeTip, normalizeIngestTip, tipPnlU, tipSideOutcome, tipsterAggregates } from "@cricket/engine/tips.js";
import { parseTipText } from "@cricket/engine/tips-parse.js";

test("side outcome and pnl (hand-computed)", () => {
  assert.equal(tipSideOutcome("over", "cleared"), "won");
  assert.equal(tipSideOutcome("over", "missed"), "lost");
  assert.equal(tipSideOutcome("under", "cleared"), "lost");
  assert.equal(tipSideOutcome("under", "missed"), "won");
  assert.equal(tipSideOutcome("over", "push"), "push");
  assert.equal(tipPnlU("won", 1.9), 0.9);
  assert.equal(tipPnlU("lost", 1.9), -1);
  assert.equal(tipPnlU("push", 1.9), 0);
  // Lay 5u liability @ 1.5 → stake held 10; win +10, lose -5
  assert.equal(tipPnlU("won", 1.5, { action: "lay", units: 5 }), 10);
  assert.equal(tipPnlU("lost", 1.5, { action: "lay", units: 5 }), -5);
  assert.equal(tipPnlU("won", 2, { action: "back", units: 3 }), 3);
});

test("gradeTip over cleared", () => {
  const g = gradeTip({ kind: "prop", side: "over", line: 24.5, odds: 1.85 }, 30);
  assert.equal(g.status, "won");
  assert.equal(g.result_value, 30);
  assert.equal(g.pnl_u, 0.85);
});

test("gradeTip under missed line (value below = under won)", () => {
  const g = gradeTip({ kind: "prop", side: "under", line: 24.5, odds: 2 }, 10);
  assert.equal(g.status, "won");
});

test("normalize ingest with parse", () => {
  const text = "Kohli Over 24.5 runs @ 1.85";
  const { tip, error } = normalizeIngestTip({
    id: "tg:c:1",
    source: "telegram",
    tipster_key: "alpha",
    tipster_name: "Alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text,
  }, parseTipText(text));
  assert.equal(error, undefined);
  assert.equal(tip.status, "open");
  assert.equal(tip.kind, "prop");
  assert.equal(tip.line, 24.5);
  assert.equal(tip.action, "back");
  assert.equal(tip.units, 1);
});

test("normalize unparseable", () => {
  const { tip } = normalizeIngestTip({
    id: "tg:c:2",
    source: "telegram",
    tipster_key: "alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text: "watch this space",
  }, null);
  assert.equal(tip.status, "unparseable");
});

test("normalize skips commentary intent", () => {
  const text = "Won personally today";
  const out = normalizeIngestTip({
    id: "tg:c:3",
    source: "telegram",
    tipster_key: "alpha",
    posted_at: "2026-11-29T10:00:00Z",
    text,
  }, parseTipText(text));
  assert.equal(out.skip, true);
  assert.equal(out.intent, "commentary");
});

test("tipster aggregates", () => {
  const rows = tipsterAggregates([
    { tipster_key: "a", tipster_name: "A", status: "won", pnl_u: 0.9 },
    { tipster_key: "a", status: "lost", pnl_u: -1 },
    { tipster_key: "a", status: "open", pnl_u: 0 },
    { tipster_key: "b", tipster_name: "B", status: "push", pnl_u: 0 },
  ]);
  assert.equal(rows.length, 2);
  const a = rows.find((r) => r.tipster_key === "a");
  assert.equal(a.won, 1);
  assert.equal(a.lost, 1);
  assert.equal(a.settled, 2);
  assert.equal(a.pnl_u, -0.1);
});

test("normalizes a parlay as one open tip and validates all legs", () => {
  const body = { id: "tg:test:1", source: "telegram", tipster_key: "test", posted_at: "2026-12-01T00:00:00Z" };
  const first = { kind: "fancy", market: "match_winner", side: "over", line: 0.5, odds: 1.5, team: "Team A" };
  const second = { ...first, team: "Team B", odds: 2 };
  const pick = { kind: "parlay", intent: "tip", units: 2, legs: [first, second] };
  const { tip } = normalizeIngestTip(body, pick);
  assert.equal(tip.kind, "parlay");
  assert.equal(tip.status, "open");
  assert.equal(tip.units, 2);
  assert.equal(tip.odds, 3);
  assert.equal(tip.line, null);
  assert.equal(tip.legs.length, 2);
  const legs = [{ ...first, odds: 1.16 }, { ...second, odds: 1.27 }, { ...second, team: "Team C", odds: 1.22 }];
  assert.equal(normalizeIngestTip(body, { ...pick, legs }).tip.odds, 1.797304);
  assert.equal(normalizeIngestTip(body, { ...pick, legs, odds: 1.82 }).tip.odds, 1.82);
  assert.ok(normalizeIngestTip(body, { ...pick, legs: [first, { ...second, action: "lay" }] }).error);
  assert.ok(normalizeIngestTip(body, { ...pick, legs: [first, { ...second, odds: null }] }).error);
});
