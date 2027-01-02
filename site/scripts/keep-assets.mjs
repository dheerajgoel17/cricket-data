/**
 * Keeps earlier builds' page files in the new deploy, so a tab opened before an update can still load the page it asks for (the file names carry a content hash).
 * `node scripts/keep-assets.mjs <dist/assets> <history dir>`: copies in what recent builds had and this one lacks, and records this build's files. A file no build
 * has produced for `DAYS` is dropped. A missing or damaged history only means nothing older is carried over.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const DAYS = 7;

export function keepAssets(dist, store, now = Date.now()) {
  mkdirSync(store, { recursive: true });
  const ledger = join(store, "seen.json");
  let seen = {};
  try { seen = JSON.parse(readFileSync(ledger, "utf8")); } catch { /* first run */ }
  const built = readdirSync(dist);
  let carried = 0;
  for (const [name, at] of Object.entries(seen)) {
    if (built.includes(name)) continue;
    const old = join(store, "files", name);
    if (now - at > DAYS * 86400e3 || !existsSync(old)) { rmSync(old, { force: true }); delete seen[name]; continue; }
    copyFileSync(old, join(dist, name));
    carried += 1;
  }
  mkdirSync(join(store, "files"), { recursive: true });
  for (const name of built) { copyFileSync(join(dist, name), join(store, "files", name)); seen[name] = now; }
  writeFileSync(ledger, JSON.stringify(seen));
  return { built: built.length, carried };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const [dist, store] = process.argv.slice(2);
  console.log(`keep-assets: ${JSON.stringify(keepAssets(dist, store))}`);
}
