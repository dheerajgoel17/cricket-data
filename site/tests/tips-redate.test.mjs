import assert from "node:assert/strict";
import test from "node:test";
import { ingestTips } from "../api/tips-ingest.js";
import { loadTips } from "../api/tips.js";

const db = { base: "https://example.invalid", key: "k" };

// The tips table as far as these two routes use it: the filters they send, insert-if-absent and patch.
function table() {
  const rows = new Map();
  const list = (value) => value.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, ""));
  const test = (row, column, filter) => {
    const dot = filter.indexOf("."), op = filter.slice(0, dot), value = filter.slice(dot + 1), have = row[column] ?? null;
    if (op === "eq") return String(have ?? "") === value;
    if (op === "neq") return String(have ?? "") !== value;
    if (op === "in") return list(value).includes(String(have));
    if (op === "is") return have === null;
    if (op === "not") return !test(row, column, value);
    const [a, b] = [Date.parse(have), Date.parse(value)];
    return op === "gte" ? a >= b : a < b;
  };
  const fetch = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    let found = pathname.endsWith("/tips") ? [...rows.values()] : [];
    for (const [column, filter] of searchParams) {
      if (!["select", "order", "limit", "offset", "on_conflict"].includes(column)) found = found.filter((row) => test(row, column, filter));
    }
    if (options.method === "PATCH") found.forEach((row) => Object.assign(row, JSON.parse(options.body)));
    if (options.method === "POST" && pathname.endsWith("/tips")) {
      for (const row of JSON.parse(options.body)) if (!rows.has(row.id)) rows.set(row.id, { parent_id: null, ...row });
    }
    return { ok: true, text: async () => "", json: async () => structuredClone(found) };
  };
  return { rows, fetch };
}

// "Total fours o24.5 @ 1.85, 1u" as the sheet reader sends it: the date is in the id, the digest is of the cells.
const id = (day) => `sheet:edgegod:202612${day}:7eb19c6b2eee`;
const row = (day, ...listed) => ({
  id: id(day), source: "sheet", tipster_key: "edgegod", tipster_name: "EdgeGod", posted_at: `2026-12-${day}T12:00:00Z`,
  text: "OTG vs CANT\nTotal fours o24.5 @ 1.85 · 1u", match_a: "OTG", match_b: "CANT",
  ...(listed.length ? { sheet_days: listed.map((d) => `202612${d}`) } : {}),
  pick: { intent: "tip", kind: "fancy", market: "match_total_fours", team: "", side: "over", line: 24.5, inn: 0, odds: 1.85, units: 1, action: "back" },
});

async function feed(run) {
  const tips = table(), original = global.fetch;
  global.fetch = tips.fetch;
  // What the settler writes: 1u at 1.85 wins 0.85 and loses 1.
  const grade = (day, status) => Object.assign(tips.rows.get(id(day)), { status, pnl_u: status === "won" ? 0.85 : -1, result_value: status === "won" ? 28 : 20 });
  const counted = async () => {
    const window = { from: "2026-12-01T00:00:00Z", to: "2027-01-01T00:00:00Z" };
    const { record } = await loadTips({ record: "1", ...window }, db);
    const [total] = (await loadTips(window, db)).tipsters;
    const units = Math.round(record.reduce((sum, t) => sum + t.pnl_u, 0) * 10000) / 10000;
    assert.deepEqual([total?.settled ?? 0, total?.pnl_u ?? 0], [record.length, units]); // the tipster totals agree with the record
    return [record.map((t) => t.id).sort(), units];
  };
  try {
    await run({ rows: tips.rows, send: (...sent) => ingestTips(sent, db), grade, counted });
  } finally {
    global.fetch = original;
  }
}

test("a re-dated sheet row counts once, under the date the sheet lists now", () => feed(async ({ rows, send, grade, counted }) => {
  await send(row("27", "27"));
  grade("27", "won");
  assert.deepEqual(await counted(), [[id("27")], 0.85]);
  const out = await send(row("26", "26"));
  assert.deepEqual(out.retired, [id("27")]);
  grade("26", "won");
  assert.deepEqual(await counted(), [[id("26")], 0.85]); // not 2 bets and +1.70
  const old = rows.get(id("27"));
  assert.deepEqual([old.kind, old.status, old.market, old.pnl_u], ["", "unsettled", "match_total_fours", 0.85]); // kept, not deleted
  assert.equal((await send(row("26", "26"))).retired, undefined); // sending it again changes nothing
}));

test("the same bet listed on two days is two bets, in one poll or in two", async () => {
  for (const polls of [[[row("26", "26", "27"), row("27", "26", "27")]], [[row("26", "26")], [row("27", "26", "27")]]]) {
    await feed(async ({ send, grade, counted }) => {
      for (const sent of polls) assert.equal((await send(...sent)).retired, undefined);
      grade("26", "won");
      grade("27", "lost");
      assert.deepEqual(await counted(), [[id("26"), id("27")], -0.15]); // +0.85 - 1
    });
  }
});

test("a date put back shows the row again, to be graded anew, and hides the other", () => feed(async ({ rows, send, grade, counted }) => {
  await send(row("27", "27"));
  grade("27", "won");
  await send(row("26", "26"));
  grade("26", "won");
  assert.deepEqual((await send(row("27", "27"))).retired, [id("26")]);
  const back = rows.get(id("27"));
  assert.deepEqual([back.kind, back.status, back.pnl_u, back.settled_at], ["fancy", "open", null, null]);
  grade("27", "lost");
  assert.deepEqual(await counted(), [[id("27")], -1]);
}));

test("the same cells further apart, or from a poller that does not list dates, retire nothing", () => feed(async ({ send, grade, counted }) => {
  await send(row("22", "22"));
  grade("22", "won");
  assert.equal((await send(row("26", "26"))).retired, undefined); // 4 days: the old row left the sheet, the bet stays
  grade("26", "won");
  assert.equal((await send(row("25"))).retired, undefined);
  grade("25", "lost");
  assert.deepEqual(await counted(), [[id("22"), id("25"), id("26")], 0.7]); // 0.85 - 1 + 0.85
}));
