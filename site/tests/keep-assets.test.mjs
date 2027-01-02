import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DAYS, keepAssets } from "../scripts/keep-assets.mjs";

const DAY = 86400e3;

test("an earlier build's page file stays in the next deploy, and is dropped after a week unused", () => {
  const root = mkdtempSync(join(tmpdir(), "assets-"));
  const store = join(root, "history");
  const build = (name) => {
    const dist = join(root, "dist");
    rmSync(dist, { recursive: true, force: true });
    mkdirSync(dist);
    writeFileSync(join(dist, name), name);
    return dist;
  };
  assert.deepEqual(keepAssets(build("Player-a.js"), store, 0), { built: 1, carried: 0 });
  let dist = build("Player-b.js");
  assert.deepEqual(keepAssets(dist, store, DAY), { built: 1, carried: 1 });
  assert.equal(readFileSync(join(dist, "Player-a.js"), "utf8"), "Player-a.js");
  dist = build("Player-b.js");
  assert.deepEqual(keepAssets(dist, store, (DAYS + 1) * DAY), { built: 1, carried: 0 });
  assert.equal(existsSync(join(dist, "Player-a.js")), false);
});
