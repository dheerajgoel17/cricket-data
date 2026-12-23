import test from "node:test";
import assert from "node:assert/strict";
import { sameFixture } from "../packages/engine/lines.js";

const at = (match, start) => ({ match, start_utc: start, fmt: "T20" });
const fx = (gender, start) => ({ a: "Auckland", b: "Northern Brave", fmt: "T20", gender, start });
const men = at("Auckland Aces vs Northern Districts Knights", "2026-12-27T03:15:00Z");
const women = at("Auckland Hearts (Wom) vs Northern Brave (Wom)", "2026-12-27T00:30:00Z");

test("a New Zealand double header keeps the men's and women's lines apart", () => {
  const m = fx("male", "2026-12-27T03:15Z"), w = fx("female", "2026-12-27T00:30Z");
  assert.ok(sameFixture(men, m) && sameFixture(women, w));
  assert.ok(!sameFixture(women, m));
  assert.ok(!sameFixture(men, w));
});
