import test from "node:test";
import assert from "node:assert/strict";
import { formatTemp, formatWind, usesFahrenheit } from "@cricket/engine/units.js";

test("temperature: Fahrenheit in the US, Celsius in India, either source unit", () => {
  assert.equal(formatTemp("28°C", "US"), "82°F");
  assert.equal(formatTemp("28°C", "IN"), "28°C");
  assert.equal(formatTemp("82 F", "IN"), "28°C");
  assert.equal(formatTemp("0°C", "US"), "32°F");
  assert.equal(formatTemp("28", "AU"), "28°C");
  assert.equal(formatTemp("n/a", "US"), "n/a");
  assert.equal(usesFahrenheit("us"), true);
  assert.equal(usesFahrenheit(null), false);
});

test("wind: mph in US/GB, km/h elsewhere", () => {
  assert.equal(formatWind("16 km/h", "US"), "10 mph");
  assert.equal(formatWind("16 km/h", "GB"), "10 mph");
  assert.equal(formatWind("16 km/h", "IN"), "16 km/h");
});
