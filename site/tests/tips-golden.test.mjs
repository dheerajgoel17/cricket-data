// The golden tips corpus (tests/fixtures/tips_golden.json) through the JS reader; tests/value_bets/test_tips_golden.py runs the same cases in Python.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { normalizeIngestTip } from "@cricket/engine/tips.js";
import { parseTipText, tipMarketText } from "@cricket/engine/tips-parse.js";
import { tipsterSetting, tipstersWith } from "@cricket/engine/tipster-settings.js";

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const { cases } = read("../../tests/fixtures/tips_golden.json");
const config = read("../../config/tipsters.json");
const fields = (pick) => (pick ? { market: pick.market || null, side: pick.side, line: pick.line, odds: pick.odds } : null);

test("golden cases read the same in the JS reader as in Python", () => {
  for (const c of cases) {
    if (c.sheet_row) {
      const { tip } = normalizeIngestTip({ id: "sheet:golden", source: "sheet", tipster_key: c.tipster, tipster_name: "", posted_at: "2026-11-05T07:45:00Z", text: "", pick: c.pick }, c.pick);
      assert.deepEqual(fields(tip), c.expect, c.sheet_row.BET);
    } else {
      const pick = parseTipText(tipMarketText(c.text, c.tipster));
      assert.deepEqual(pick?.intent === "tip" ? fields(pick) : null, c.expect, c.text);
    }
  }
});

test("every tipster in the settings file has a golden case, and the settings read by key", () => {
  const covered = new Set(cases.map((c) => c.tipster));
  for (const t of config.tipsters) assert.ok(covered.has(t.tipster_key), t.tipster_key);
  for (const t of config.tipsters) for (const [name, value] of Object.entries(t)) assert.deepEqual(tipsterSetting(t.tipster_key, name), value);
  assert.equal(tipsterSetting("nobody", "terse_runline"), undefined);
  assert.deepEqual(tipstersWith("boundary_rewrite"), config.tipsters.filter((t) => t.boundary_rewrite).map((t) => t.tipster_key));
});
