// The latest apply_match_state skips unchanged rows. Two ways that could go wrong without any error: a column it writes is left out of the comparison (its changes would be
// dropped for 5 minutes), or the heartbeat drifts past the age at which the site stops believing the table.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const dir = "../../supabase/migrations/";
const latest = readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith(".sql")).sort()
  .map((f) => read(dir + f)).filter((sql) => /create (or replace )?function public\.apply_match_state/.test(sql)).at(-1);
const names = (list) => list.split(",").map((c) => c.trim().replace(/^\w\./, ""));

test("every column the writer sets is compared before a row is skipped", () => {
  const set = latest.match(/do update set([\s\S]*?);/)[1];
  const written = [...set.matchAll(/(\w+) = excluded\./g)].map((m) => m[1]);
  const [, held, sent] = latest.match(/and \((s\.[^)]*)\)\s+is not distinct from \((n\.[^)]*)\)/);
  assert.deepEqual(names(held), written);
  assert.deepEqual(names(sent), written);
  assert.match(set, /updated_at = now\(\)/);
});

test("an unchanged row is still written well inside the site's freshness limit", () => {
  const heartbeat = Number(latest.match(/interval '(\d+) minutes'/)[1]);
  const [, a, b] = read("../src/lib/queries.ts").match(/STATE_MAX_AGE_MS = (\d+) \* ([\d_]+);/);
  const maxAge = (Number(a) * Number(b.replace(/_/g, ""))) / 60_000;
  assert.ok(heartbeat > 0 && heartbeat <= maxAge / 4, `${heartbeat} min heartbeat against a ${maxAge} min limit`);
});
