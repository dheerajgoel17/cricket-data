// The stake words, on the same made-up cases as tests/value_bets/test_tips_stake_words.py.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseTipText } from "@cricket/engine/tips-parse.js";

const cases = JSON.parse(fs.readFileSync(new URL("../../tests/fixtures/stake_cases.json", import.meta.url), "utf8"));

test("the stake a post states", () => {
  for (const [words, units] of cases) assert.equal(parseTipText(`Virat Kohli Over 24.5 runs @ 1.85\n\n${words}`).units, units, words);
});
