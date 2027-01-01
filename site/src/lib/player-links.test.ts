import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// A player's address is `/player/<permanent id>`. A position in the data (`idx`) moves between builds, so a link or a saved key built from one opens
// someone else later. This reads the sources of the website and the app for either.
const root = join(import.meta.dirname, "../../..");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));
const sources = [...files(join(root, "site/src")), ...files(join(root, "mobile/src"))];

describe("player links", () => {
  it("are built from the id (`store.playerPath`, or a row's `pid`), never from a position", () => {
    // `r.pid || r.idx` is allowed: a row with an id never reaches its position, and one without has no link to open
    const allowed = /^\/player\/\$\{(r\.pid(?: \|\| r\.idx)?|ref\.pid|pid|m\.pid|tip\.player_id|encodeURIComponent\(tip\.player_id as string\))\}/;
    const bad = sources.flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((line, n) =>
      [...line.matchAll(/["'`]\/player\/(?:\$\{|["'`]\s*\+)[^?"'`\n]*/g)].filter((m) => !allowed.test(m[0].slice(1))).map(() => `${relative(root, f)}:${n + 1}`)));
    expect(bad).toEqual([]);
  });

  it("saved keys are made by @cricket/storage only", () => {
    const bad = sources.filter((f) => /`(player|prop):\$\{/.test(readFileSync(f, "utf8"))).map((f) => relative(root, f));
    expect(bad).toEqual([]);
  });
});
