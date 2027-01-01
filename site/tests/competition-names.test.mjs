import assert from "node:assert/strict";
import test from "node:test";
import { seriesKey } from "@cricket/engine/tournament.js";
import { venueStem } from "@cricket/engine/markets.js";

test("a fixture under either feed's competition name meets the same history", () => {
  assert.equal(seriesKey("Men's CWC Challenge League A 2026-27"), seriesKey("CWC Challenge League"));
  assert.equal(seriesKey("Men's T20 World Cup Asia Sub-Regional Qualifier B 2026"), seriesKey("ICC Men's T20 World Cup Sub Regional Asia Qualifier B"));
  assert.notEqual(seriesKey("Men's T20 World Cup Asia Sub-Regional Qualifier A"), seriesKey("ICC Men's T20 World Cup Sub Regional Asia Qualifier B"));
});

test("a name that needs its town is joined only with it", () => {
  assert.equal(venueStem("VCA Stadium, Civil Lines, Nagpur"), "vidarbha cricket ground");
  assert.equal(venueStem("VCA Stadium, Jamtha, Nagpur"), "vca stadium");
  assert.equal(venueStem("Sky Stadium, Wellington"), venueStem("Hnry Stadium, Wellington"));
});
