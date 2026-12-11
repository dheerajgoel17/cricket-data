import test from "node:test";
import assert from "node:assert/strict";
import { dominantColor, onDark, colorDistance } from "@cricket/engine/logo-color.js";

const px = (rgba, n) => Array.from({ length: n }, () => rgba).flat();

test("dominantColor: picks the vivid colour, ignoring transparent, white and grey", () => {
  const data = new Uint8ClampedArray([...px([255, 255, 255, 255], 50), ...px([128, 128, 128, 255], 50), ...px([10, 10, 10, 0], 50), ...px([212, 118, 10, 255], 20), ...px([30, 60, 200, 255], 5)]);
  const c = dominantColor(data);
  assert.ok(c && colorDistance(c, "#d4760a") < 40, c);
});

test("dominantColor: no vivid pixels → null", () => {
  assert.equal(dominantColor(new Uint8ClampedArray(px([200, 200, 200, 255], 20))), null);
});

test("onDark lifts a navy, keeps an orange", () => {
  assert.notEqual(onDark("#0a1a3a"), "#0a1a3a");
  assert.equal(onDark("#d4760a"), "#d4760a");
});
