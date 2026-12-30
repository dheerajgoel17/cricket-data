#!/usr/bin/env node
// Says whether a change can reach installed apps over the air (expo-updates) or needs a new APK.
//   node scripts/ota-check.mjs [base-ref]      (default origin/main; compares the current branch with it)
//   node scripts/ota-check.mjs --since-release (what the publish workflow asks: compares HEAD with the commit that set the app's current version)
// OTA-safe: JavaScript and bundled assets (mobile/src, site/packages/engine|storage|tokens, other images). Needs a build: anything native.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Paths whose change alters the native app (or its fingerprint), so the runtime version changes and an OTA update is not delivered to old builds. */
const NATIVE = [
  /^mobile\/package(-lock)?\.json$/, // dependencies: a JS-only package is safe in practice, but a native one is not; treated as a build until a human says otherwise
  /^mobile\/app\.(json|config\.js)$/,
  /^mobile\/assets\/fonts\//,
  /^mobile\/assets\/images\/(icon|android-icon|splash|favicon)/,
  /^mobile\/(android|ios)\//,
  /^mobile\/(metro|babel)\.config\.js$/,
];
const BUNDLED = [/^mobile\/src\//, /^mobile\/assets\//, /^site\/packages\/(engine|storage|tokens)\//, /^site\/src\/lib\/(priority|home-phase)\.ts$/];

export function classify(paths) {
  const native = paths.filter((p) => NATIVE.some((r) => r.test(p)));
  const bundled = paths.filter((p) => !native.includes(p) && BUNDLED.some((r) => r.test(p)));
  return { kind: native.length ? "build" : bundled.length ? "ota" : "none", native, bundled };
}

/**
 * The commit that gave the app the version it has now, from `[sha, version]` pairs of the commits that touched app.json, newest first. An update only reaches builds of its own version, and those
 * were made from that commit or later, so anything native since then may be missing from an installed app. Not a comparison with main: the workflow publishes main, which never differs from itself.
 */
export function releaseCommit(history) {
  const older = history.findIndex(([, version]) => version !== history[0][1]);
  return history[(older < 0 ? history.length : older) - 1]?.[0];
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const lines = (...args) => git(...args).split("\n").filter(Boolean);

/** What changed since the current version was set. Throws where it cannot tell, so that nothing is published on a guess. */
function sinceRelease() {
  if (git("rev-parse", "--is-shallow-repository").trim() !== "false") throw new Error("a shallow clone does not show when the version was set: fetch the full history");
  const versionAt = (sha) => JSON.parse(git("show", `${sha}:mobile/app.json`)).expo.version;
  const history = lines("log", "--first-parent", "--format=%H", "--", ":/mobile/app.json").map((sha) => [sha, versionAt(sha)]);
  const base = releaseCommit(history);
  if (!base) throw new Error("mobile/app.json has no history here");
  console.log(`compared with ${base.slice(0, 9)}, which set version ${history[0][1]}`);
  return lines("diff", "--name-only", "--no-renames", base, "HEAD");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] || "origin/main";
  const paths = arg === "--since-release" ? sinceRelease() : lines("diff", "--name-only", "--no-renames", `${arg}...HEAD`);
  const r = classify(paths);
  const label = { build: "NEEDS A NEW BUILD", ota: "OTA-SAFE (JavaScript / assets only)", none: "no app change" }[r.kind];
  console.log(label);
  if (r.native.length) console.log("native:\n  " + r.native.join("\n  "));
  if (r.bundled.length) console.log(`bundled (${r.bundled.length} files)`);
  process.exit(0);
}
