import test from "node:test";
import assert from "node:assert/strict";
import { groundRows, sameVenue, venueIndices } from "@cricket/engine/markets.js";

const venues = ["The County Ground, Derby", "County Ground, Bristol", "The County Ground, Hove", "Senwes Park, Potchefstroom", "JB Marks Oval, Potchefstroom", "Gymkhana Club Ground, Nairobi", "Gymkhana Club Ground, Dar-es-Salaam", "Buffalo Park, East London", "Buffalo Park, KuGumpo City"];

test("grounds that share a name are told apart by the town", () => {
  assert.deepEqual(venueIndices({ venues }, "County Ground, Hove"), [2]);
  assert.deepEqual(venueIndices({ venues }, "Gymkhana Club Ground, Nairobi Kenya"), [5]);
  assert.deepEqual(venueIndices({ venues }, "County Ground"), []);
  assert.equal(sameVenue("The County Ground, Derby", "County Ground, Bristol"), false);
  // one ground, whatever town or province its name carries
  assert.deepEqual(venueIndices({ venues }, "Buffalo Park, Eastern Cape"), [7, 8]);
  assert.deepEqual(venueIndices({ venues }, "Sedgars Park, Potchefstroom"), [3, 4]);
});

test("the directory lists a ground once, under its current name, with all its matches", () => {
  const counts = [2, 3, 4, 47, 39, 7, 1, 5, 6];
  const rows = groundRows(venues, counts, [3, 4, 0]);
  assert.deepEqual(rows, [["JB Marks Oval, Potchefstroom", 4, 86], ["The County Ground, Derby", 0, 2]]);
});

test("register aliases find a canonical ground from an old spelling", () => {
  const store = {
    venues: ["M Chinnaswamy Stadium, Bengaluru"],
    index: { venueAliases: { "M Chinnaswamy Stadium, Bengaluru": ["M Chinnaswamy Stadium, Bangalore"] } },
  };
  assert.deepEqual(venueIndices(store, "M Chinnaswamy Stadium, Bangalore"), [0]);
  assert.deepEqual(venueIndices(store, "Unknown Ground"), []);
});
