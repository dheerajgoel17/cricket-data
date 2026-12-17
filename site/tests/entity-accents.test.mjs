import test from "node:test";
import assert from "node:assert/strict";
import { accentKey, dominantColor, entityAccent, stableAccent } from "@cricket/engine/entity-accents.js";

test("accentKey folds women tags and SAME_SIDE aliases like teamKey", () => {
  assert.equal(accentKey("India (W)"), "india");
  assert.equal(accentKey("India Women"), "india");
  assert.equal(accentKey("New Zealand (Wom)"), "newzealand");
  assert.equal(accentKey("UAE"), "unitedarabemirates");
  assert.equal(accentKey("Boland"), "rocks");
});

test("entityAccent returns curated hex for known sides", () => {
  assert.equal(entityAccent("India"), "#1B4F9C");
  assert.equal(entityAccent("India (W)"), "#1B4F9C");
  assert.equal(entityAccent("Mumbai Indians"), "#004BA0");
  assert.equal(entityAccent("Australia"), "#F2B705");
});

test("entityAccent is null for unknown sides (UI may brand-wash)", () => {
  assert.equal(entityAccent("Nowhere XI"), null);
  assert.equal(entityAccent(""), null);
  assert.equal(entityAccent(null), null);
});

test("no curated accent is true black", () => {
  for (const name of ["India", "Australia", "New Zealand", "England", "Pakistan"]) {
    const hex = entityAccent(name);
    assert.ok(hex && hex.toLowerCase() !== "#000000" && hex.toLowerCase() !== "#000");
  }
});

test("a tagged second side wears its national side's colour", () => {
  assert.equal(entityAccent("Australia A"), entityAccent("Australia"));
  assert.equal(entityAccent("India U19"), entityAccent("India"));
  assert.equal(entityAccent("India U19 Women"), entityAccent("India"));
  assert.equal(entityAccent("Bangladesh Sixes"), entityAccent("Bangladesh"));
  assert.equal(entityAccent("Nowhere A"), null); // the parent has no accent
  assert.equal(entityAccent("A"), null);
});

const px = (...p) => p.flatMap(([r, g, b, a = 255]) => [r, g, b, a]);

test("dominantColor: the vivid area wins, white, grey, black and transparent are skipped", () => {
  // three reds (s .85, v .784 each) beat one blue; white, grey, black and a transparent pixel add nothing
  const flag = px([200, 30, 30], [200, 30, 30], [200, 30, 30], [10, 10, 200], [255, 255, 255], [128, 128, 128], [5, 5, 5], [0, 200, 0, 0]);
  assert.equal(dominantColor(flag), "#C81E1E");
  // more green than red by area
  assert.equal(dominantColor(px([0, 120, 60], [0, 120, 60], [220, 30, 30])), "#00783C");
});

test("dominantColor: red wraps the hue circle, and a colourless image is null", () => {
  // hue 357.6 and 2.4 are both red: one bin, mean of the two
  assert.equal(dominantColor(px([255, 0, 10], [255, 10, 0])), "#FF0505");
  assert.equal(dominantColor(px([255, 255, 255], [10, 10, 10], [128, 128, 128])), null);
  assert.equal(dominantColor([]), null);
  // 1 coloured pixel in 100 opaque ones is under the 2% floor
  assert.equal(dominantColor([...px(...Array(99).fill([255, 255, 255])), ...px([200, 30, 30])]), null);
});

test("stableAccent: one fixed mid-tone per name, folded like the other lookups", () => {
  assert.equal(stableAccent("Andhra"), stableAccent("Andhra"));
  assert.equal(stableAccent("Andhra"), stableAccent("Andhra (W)"));
  assert.notEqual(stableAccent("Andhra"), stableAccent("Assam"));
  assert.match(stableAccent("Baroda"), /^#[0-9A-F]{6}$/);
  assert.equal(stableAccent(""), null);
});

test("a franchise's other teams wear the parent's colour; the team's own entry wins", () => {
  assert.equal(entityAccent("Chennai Super Kings"), "#B8860B"); // the key was misspelled once: the data's own name must resolve
  assert.equal(entityAccent("Abu Dhabi Knight Riders"), entityAccent("Kolkata Knight Riders"));
  assert.equal(entityAccent("Trinbago Knight Riders"), entityAccent("Kolkata Knight Riders"));
  assert.equal(entityAccent("Texas Super Kings"), entityAccent("Chennai Super Kings"));
  assert.equal(entityAccent("MI New York"), entityAccent("Mumbai Indians"));
  assert.equal(entityAccent("MI Cape Town"), "#004BA0"); // its own entry
  assert.equal(entityAccent("Barbados Royals"), entityAccent("Rajasthan Royals"));
  assert.equal(entityAccent("Pretoria Capitals"), "#004C93");
  assert.equal(entityAccent("Dubai Capitals"), entityAccent("Delhi Capitals"));
  assert.equal(entityAccent("Sunrisers Leeds"), entityAccent("Sunrisers Hyderabad"));
  assert.equal(entityAccent("Manchester Super Giants"), entityAccent("Lucknow Super Giants"));
});

test("same word, different owner: not a franchise", () => {
  for (const n of ["Rajshahi Royals", "Kandy Royals", "Colombo Kings", "Dhaka Capitals", "Sylhet Sunrisers"]) assert.equal(entityAccent(n), null, n);
});

test("every franchise parent exists", () => {
  for (const parent of ["Kolkata Knight Riders", "Chennai Super Kings", "Mumbai Indians", "Rajasthan Royals", "Delhi Capitals", "Sunrisers Hyderabad", "Lucknow Super Giants"]) assert.ok(entityAccent(parent), parent);
});
