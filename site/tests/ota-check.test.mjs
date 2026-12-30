import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, releaseCommit } from "../../scripts/ota-check.mjs";

test("a screen or engine change ships over the air", () => {
  assert.equal(classify(["mobile/src/ui/chips.tsx", "site/packages/engine/live.js"]).kind, "ota");
});
test("a dependency, plugin, font or icon change needs a new build", () => {
  assert.equal(classify(["mobile/src/ui/chips.tsx", "mobile/package.json"]).kind, "build");
  assert.equal(classify(["mobile/app.json"]).kind, "build");
  assert.equal(classify(["mobile/assets/fonts/Satoshi-Bold.ttf"]).kind, "build");
  assert.equal(classify(["mobile/assets/images/icon.png"]).kind, "build");
});
test("web-only and docs changes are not an app change", () => {
  assert.equal(classify(["site/src/pages/Player.tsx", "docs/SITE.md"]).kind, "none");
});
test("the release commit is the oldest of the newest run of one version", () => {
  assert.equal(releaseCommit([["d", "0.4.0"], ["c", "0.4.0"], ["b", "0.3.0"], ["a", "0.4.0"]]), "c");
  assert.equal(releaseCommit([["b", "0.1.0"], ["a", "0.1.0"]]), "a");
  assert.equal(releaseCommit([]), undefined);
});

test("--since-release catches a native change already on the published branch, until the version goes up", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ota-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("../../scripts/ota-check.mjs", import.meta.url));
  const git = (...args) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: dir, encoding: "utf8" });
  const commit = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
    git("add", "-A");
    git("commit", "-q", "-m", path);
  };
  const version = (v) => commit("mobile/app.json", JSON.stringify({ expo: { version: v } }));
  const says = () => execFileSync(process.execPath, [script, "--since-release"], { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  version("1.0.0");
  commit("mobile/src/a.ts", "a");
  assert.match(says(), /OTA-SAFE/);
  commit("mobile/package.json", "{}");
  commit("mobile/src/b.ts", "b"); // the native change is no longer the last commit
  assert.match(says(), /NEEDS A NEW BUILD\nnative:\n {2}mobile\/package\.json/);
  version("1.1.0");
  commit("mobile/src/c.ts", "c");
  assert.match(says(), /set version 1\.1\.0\nOTA-SAFE/);
});
