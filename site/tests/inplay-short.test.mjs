import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { UI_HOLD_MS, agedHeldLine, shortInplay, withAgedHeld } from "@cricket/engine/inplay-lines.js";

const NOW = Date.parse("2026-12-17T05:30:00Z");

/** A busy held-heavy snapshot in the stored shape: 7,546 lines, 148 offered, 7,349 aged held (like the INF-3 audit sample). */
function busySnapshot() {
  const matches = Array.from({ length: 13 }, (_, m) => ({ home: `Home ${m}`, away: `Away ${m}`, league: `League ${m}`, kickoff: new Date(NOW - 3600e3).toISOString(), lines: [] }));
  const put = (i, line) => matches[i % matches.length].lines.push(line);
  const heldAt = new Date(NOW - UI_HOLD_MS - 60_000).toISOString(), freshAt = new Date(NOW - 5 * 60e3).toISOString();
  for (let i = 0; i < 148; i++) put(i, { book: "BookA", kind: "ou", market: `Offered ${i}`, line: 10.5 + i / 10, over: 1.9, under: 1.9 });
  for (let i = 0; i < 5990; i++) put(i, { book: "BookA", kind: "ou", market: `Aged over ${i}`, line: 20.5 + i / 10, over: 1.9, under: 1.9, held: true, heldAt });
  for (let i = 0; i < 1160; i++) put(i, { book: "BookA", kind: "pick", market: `Aged pick ${i}`, outcomes: [{ label: "Yes", price: 1.9 }, { label: "No", price: 1.9 }], held: true, heldAt });
  for (let i = 0; i < 199; i++) put(i, { book: "BookA", kind: "player_runs", player: `Aged Player ${i}`, line: 15.5 + i / 10, over: 1.9, under: 1.9, held: true, heldAt });
  for (let i = 0; i < 49; i++) put(i, { book: "BookA", kind: "ou", market: `Fresh ${i}`, line: 30.5 + i / 10, over: 1.9, under: 1.9, held: true, heldAt: freshAt });
  const doc = { asOf: new Date(NOW).toISOString(), source: "inplay", matches };
  return { doc, offered: 148, aged: 7349, fresh: 49 };
}

const ids = (doc) => doc.matches.flatMap((m) => (m.lines || []).map((l) => [m.home, m.away, l.kind, l.player || l.market || l.team, l.line, l.book, l.heldAt || ""].join("|"))).sort();

test("shortInplay drops only held lines past UI_HOLD_MS and leaves the snapshot it is given intact", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const old = new Date(now - UI_HOLD_MS).toISOString(); // the same boundary as keepLiveRow: >= UI_HOLD_MS is gone
  const doc = { asOf: new Date(now).toISOString(), source: "inplay", matches: [{ home: "A", away: "B", lines: [
    { kind: "ou", market: "aged", line: 1.5, held: true, heldAt: old },
    { kind: "ou", market: "fresh", line: 2.5, held: true, heldAt: new Date(now - UI_HOLD_MS + 1000).toISOString() },
    { kind: "ou", market: "offered", line: 3.5 },
    { kind: "ou", market: "no heldAt", line: 4.5, held: true },
    { kind: "player_runs", player: "P", line: 20.5, held: true, heldAt: new Date(now - UI_HOLD_MS - 1000).toISOString() },
  ] }] };
  const before = JSON.stringify(doc);
  const short = shortInplay(doc);
  assert.deepEqual(short.matches[0].lines.map((l) => l.market || l.player), ["fresh", "offered", "no heldAt"]);
  assert.equal(agedHeldLine({ held: true, heldAt: old }, now), true);
  assert.equal(agedHeldLine({ held: true, heldAt: new Date(now - UI_HOLD_MS + 1).toISOString() }, now), false);
  assert.equal(JSON.stringify(doc), before, "the stored snapshot is not mutated");
  assert.equal(shortInplay(doc, now - UI_HOLD_MS).matches[0].lines.length, 5, "the as-of time, not the clock, decides");
});

test("a busy held-heavy snapshot loses at least 70% of its gzip size and keeps every offered row", () => {
  const { doc, offered, aged, fresh } = busySnapshot();
  assert.equal(doc.matches.reduce((n, m) => n + m.lines.length, 0), 7546);
  assert.equal(offered, 148);
  assert.equal(aged, 7349);
  assert.equal(fresh, 49);
  const short = shortInplay(doc);
  const shortLines = short.matches.reduce((n, m) => n + m.lines.length, 0);
  assert.equal(shortLines, offered + fresh);
  const have = new Set(ids(short));
  for (const m of doc.matches) for (const l of m.lines) if (!l.held || (l.heldAt && NOW - Date.parse(l.heldAt) < UI_HOLD_MS)) assert.ok(have.has([m.home, m.away, l.kind, l.player || l.market || l.team, l.line, l.book, l.heldAt || ""].join("|")));
  const fullGz = gzipSync(JSON.stringify(doc)).length, shortGz = gzipSync(JSON.stringify(short)).length;
  assert.ok(shortGz <= fullGz * 0.3, `gzip ${fullGz} -> ${shortGz} must fall by at least 70%`);
});

test("withAgedHeld restores the aged held rows a new client reads slowly, and never an old offered price or an ended match", () => {
  const full = busySnapshot().doc;
  const short = shortInplay(full);
  const restored = withAgedHeld(short, full);
  assert.deepEqual(ids(restored), ids(full)); // every table row is back, none added
  // a full copy from minutes ago: only its held lines may fill gaps; its old offered line is not resurrected
  const old = { ...full, matches: full.matches.map((m, i) => i ? m : { ...m, lines: [...m.lines, { kind: "ou", market: "moved before", line: 99.5, book: "BookA", over: 9, under: 1.01 }] }).concat([{ home: "Ended", away: "Match", lines: [{ kind: "ou", market: "gone", line: 1.5, held: true, heldAt: new Date(NOW - UI_HOLD_MS - 1000).toISOString() }] }]) };
  const merged = withAgedHeld(short, old);
  assert.ok(!merged.matches.some((m) => m.home === "Ended"));
  assert.ok(!ids(merged).some((id) => id.includes("moved before")));
  assert.deepEqual(ids(merged), ids(full));
  assert.equal(withAgedHeld(short, null), short);
});

test("the route keeps the full body for old clients, serves the short view for ?v=2, and leaves the stored row unchanged", async () => {
  const { doc } = busySnapshot();
  const asOf = new Date(Date.now() - 5000).toISOString();
  const delta = Date.parse(asOf) - NOW;
  for (const m of doc.matches) for (const l of m.lines) if (l.held) l.heldAt = new Date(Date.parse(l.heldAt) + delta).toISOString();
  doc.asOf = asOf;
  const row = { as_of: asOf, body: doc };
  const storedBefore = JSON.stringify(row);
  let asks = 0;
  const server = createServer((req, res) => { asks++; res.setHeader("content-type", "application/json"); res.end(JSON.stringify([row])); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { default: handler } = await import("../api/inplay.js");
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_ANON_KEY, w: process.env.DATA_WRAP_KEY };
  delete process.env.DATA_WRAP_KEY;
  process.env.SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.SUPABASE_ANON_KEY = "anon-key";
  const call = async (query = {}) => {
    let out;
    const res = { setHeader() {}, status(c) { return { json(b) { out = { status: c, body: b }; } }; } };
    await handler({ method: "GET", query }, res);
    return out;
  };
  try {
    const old = await call();
    assert.equal(old.status, 200);
    assert.equal(old.body.matches.reduce((n, m) => n + m.lines.length, 0), 7546);
    const short = await call({ v: "2" });
    assert.equal(short.status, 200);
    assert.equal(short.body.matches.reduce((n, m) => n + m.lines.length, 0), 197);
    assert.deepEqual(short.body.matches.map((m) => [m.home, m.away]), old.body.matches.map((m) => [m.home, m.away]));
    const unknown = await call({ v: "3" });
    assert.equal(unknown.body.matches.reduce((n, m) => n + m.lines.length, 0), 7546, "an unknown view is not a silent short view");
    assert.equal(asks, 1, "one Supabase read serves all views");
    assert.equal(JSON.stringify(row), storedBefore, "the stored row is not modified by serving it");
  } finally {
    server.close();
    for (const [k, v] of [["SUPABASE_URL", saved.u], ["SUPABASE_ANON_KEY", saved.k], ["DATA_WRAP_KEY", saved.w]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
