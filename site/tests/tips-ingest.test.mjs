import assert from "node:assert/strict";
import test from "node:test";
import { keyOk, ingestTips, estimateExit, layLiability } from "../api/tips-ingest.js";

test("keyOk is length-safe", () => {
  assert.equal(keyOk("abc", "abc"), true);
  assert.equal(keyOk("ab", "abc"), false);
  assert.equal(keyOk("", "x"), false);
});

test("ingestTips refuses without supabase", async () => {
  const out = await ingestTips([{ id: "1" }], null);
  assert.equal(out.status, 503);
});

test("ingestTips rejects bad rows", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const orig = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => "" });
  try {
    const out = await ingestTips([{ id: "tg:c:1", source: "telegram", tipster_key: "a", posted_at: "2026-11-29T00:00:00Z", text: "Kohli Over 24.5 runs" }], db);
    assert.equal(out.status, 200);
    assert.deepEqual(out.accepted, ["tg:c:1"]);
  } finally {
    global.fetch = orig;
  }
});

test("a priced full cash-out closes only the linked earlier pick", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (options.method === "PATCH") return { ok: true, json: async () => [{ id: "tg:c:1" }] };
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ kind: "fancy", action: "lay", odds: 1.30, units: 5,
      text: "Laid Team A Over 150.5 with 5u at 1.30", posted_at: "2026-11-29T00:00:00Z" }] };
  };
  try {
    const update = { id: "tg:c:2", parent_id: "tg:c:1", source: "telegram", tipster_key: "a",
      posted_at: "2026-11-29T01:00:00Z", text: "Green out at 1.34" };
    const result = await ingestTips([update, { ...update, id: "tg:c:3", parent_id: "tg:other:1" },
      { ...update, id: "tg:c:4", parent_id: "" }], db);
    assert.deepEqual(result.accepted, ["tg:c:2"]);
    assert.equal(result.skipped.length, 2);
    assert.equal(new URL(calls[1].url).searchParams.get("tipster_key"), "eq.a");
    assert.match(new URL(calls[1].url).searchParams.get("or"), /^\(status\.in\.\(open,unsettled\),and\(status\.in\.\(won,lost,push\),settled_at\.gt\./);
    assert.equal(JSON.parse(calls[2].body)[0].parent_id, "tg:c:1");
    assert.equal(JSON.parse(calls[2].body)[0].status, "unsettled");
    assert.deepEqual(JSON.parse(calls[3].body), {
      status: "won", pnl_u: 0.4975, result_value: null, settled_at: update.posted_at,
    });
    assert.deepEqual(JSON.parse(calls[4].body).map((row) => row.parent_id), [null, null]);
  } finally {
    global.fetch = original;
  }
});

test("an exit that quotes the entry it closes (no reply link) closes that entry", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  const entry = { id: "x:1", kind: "fancy", market: "match_winner", team: "NZ", player_name: "", stat: "", side: "over", line: 0.5, odds: 4.3, action: "back", units: 1,
    text: "NZ Backed @ 4.3", posted_at: "2026-12-09T02:05:13Z" };
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (options.method === "PATCH") return { ok: true, json: async () => [{ id: "x:1" }] };
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [entry] };
  };
  try {
    const update = { id: "x:2", parent_id: "", source: "twitter", tipster_key: "tc", posted_at: "2026-12-09T02:48:49Z",
      text: "Exited @ 4.2\n\nNZ Backed @ 4.3 Take your predictions at https://example.test #AUSvNZ" };
    const other = { ...update, id: "x:3", text: "Exited @ 4.2\n\nIND Backed @ 1.5" };
    const result = await ingestTips([update], db);
    assert.deepEqual(result.accepted, ["x:2"]);
    const patch = calls.find((c) => c.method === "PATCH");
    assert.equal(new URL(patch.url).searchParams.get("id"), "eq.x:1");
    assert.deepEqual(JSON.parse(patch.body), { status: "won", pnl_u: 0.0238, result_value: null, settled_at: update.posted_at });
    calls.length = 0;
    const none = await ingestTips([other], db);  // a quote that matches no open entry stays an unresolved update
    assert.deepEqual(none.accepted, []);
  } finally {
    global.fetch = original;
  }
});

test("a quoted entry with chatter after its price is still found, and an exit on the other side is not priced by guess", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  const entry = { id: "x:1", kind: "fancy", market: "match_winner", action: "lay", side: "under", line: 0.5, team: "India", odds: 1.44, units: 1,
    status: "open", posted_at: "2026-12-13T13:32:53Z", text: "INDIA LAID AT 1.44" };
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (options.method === "PATCH") return { ok: true, json: async () => [{ id: "x:1" }] };
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [entry] };
  };
  try {
    const update = { id: "x:2", parent_id: "", source: "twitter", tipster_key: "tc", posted_at: "2026-12-13T15:16:22Z",
      text: "GREENING UP AT 1.25 LANKA\u2705\n\nThank You Boys\n\nINDIA LAID AT 1.44 2 STAKES Got the start. 3 overs of Bumrah out of way. #INDvsSL" };
    await ingestTips([update], db);
    const patch = calls.find((c) => c.method === "PATCH");
    assert.equal(new URL(patch.url).searchParams.get("id"), "eq.x:1");
    // the other side is named and nothing verified which fixture it is: the entry is set aside, never graded on the result
    assert.deepEqual(JSON.parse(patch.body), { status: "unsettled", pnl_u: null, result_value: null, settled_at: null });
  } finally {
    global.fetch = original;
  }
});

test("tipster upserts keep uniform keys when only some tipsters have an avatar", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const bodies = [];
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/tipsters")) bodies.push(JSON.parse(options.body));
    return { ok: true, text: async () => "", json: async () => [] };
  };
  try {
    const row = (key, extra = {}) => ({ id: `tg:${key}:1`, source: "telegram", tipster_key: key, posted_at: "2026-11-29T00:00:00Z",
      text: "Kohli Over 24.5 runs", ...extra });
    const out = await ingestTips([row("a", { avatar: "https://example.invalid/a.jpg" }), row("b"), row("c", { avatar: "https://example.invalid/c.jpg" })], db);
    assert.equal(out.status, 200);
    assert.ok(bodies.length >= 2);
    for (const body of bodies) {
      const shapes = new Set(body.map((tipster) => Object.keys(tipster).sort().join(",")));
      assert.equal(shapes.size, 1, "every row in one bulk upsert carries the same keys");
    }
    assert.deepEqual(bodies.flat().map((t) => t.tipster_key).sort(), ["a", "b", "c"]);
  } finally {
    global.fetch = original;
  }
});

test("each bet on a slip screenshot is saved although its text reads like a recap", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const orig = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => "" });
  try {
    const text = "Select Match: All Show Details 1St Innings - Eastern Storm Stakes Total Fours Over 11.5 Odds:1.9";
    const base = { source: "telegram", tipster_key: "a", posted_at: "2026-11-06T17:39:00Z", text };
    const pick = { kind: "fancy", team: "Eastern Storm", market: "team_total_fours", inn: 1, side: "over", line: 11.5, units: 1, odds: 1.9, intent: "tip" };
    const out = await ingestTips([{ ...base, id: "tg:c:9", pick }, { ...base, id: "tg:c:9#2", pick: { ...pick, line: 10.5 } }], db);
    assert.deepEqual(out.accepted, ["tg:c:9", "tg:c:9#2"]);
    assert.equal(out.skipped.length, 0);
  } finally {
    global.fetch = orig;
  }
});

test("a Telegram reply to an X preview uses the verified exit selection", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const patches = [];
  global.fetch = async (url, options = {}) => {
    if (options.method === "PATCH") {
      patches.push(JSON.parse(options.body));
      return { ok: true, json: async () => [{ id: "x:2126928118577496228" }] };
    }
    if (options.method === "POST") return { ok: true };
    assert.equal(new URL(url).searchParams.get("source"), "in.(telegram,twitter)");
    return { ok: true, json: async () => [{ kind: "fancy", market: "match_winner", team: "Adelaide Girls",
      action: "lay", odds: 1.44, units: 2, text: "Adelaide Girls LAID AT 1.44\n2 STAKES", posted_at: "2026-11-29T00:00:00Z" }] };
  };
  try {
    const update = { id: "tg:c:2", parent_id: "x:2126928118577496228", source: "telegram", tipster_key: "a",
      posted_at: "2026-11-29T01:00:00Z" };
    const result = await ingestTips([{ ...update, text: "Greening up at 1.22 Hobart" },
      { ...update, id: "tg:c:3", text: "Greening up at 1.40" },
      { ...update, id: "tg:c:4", text: "Greening up at 1.55 Adelaide Girls" }], db);
    assert.deepEqual(result.accepted, ["tg:c:4"]);
    assert.deepEqual(patches.map((patch) => [patch.status, patch.pnl_u]),
      [["unsettled", null], ["unsettled", null], ["won", 0.3226]]);
    const matched = await ingestTips([{ ...update, id: "tg:c:5", text: "Greening up at 1.22 Hobart",
      opponent_quote: "Hobart" }], db);
    assert.deepEqual(matched.accepted, ["tg:c:5"]);
    assert.equal(patches.at(-1).pnl_u, 3.3651);
  } finally {
    global.fetch = original;
  }
});

test("a draw lay in a three-way market requires a quote on the draw", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const patches = [];
  global.fetch = async (url, options = {}) => {
    if (options.method === "PATCH") {
      patches.push(JSON.parse(options.body));
      return { ok: true, json: async () => [{ id: "tg:c:1" }] };
    }
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ kind: "fancy", market: "match_draw", team: "",
      action: "lay", odds: 2.4, units: 1, text: "Draw laid @ 2.4", posted_at: "2026-11-29T00:00:00Z" }] };
  };
  try {
    const update = { id: "tg:c:2", parent_id: "tg:c:1", source: "telegram", tipster_key: "a",
      posted_at: "2026-11-29T01:00:00Z" };
    const result = await ingestTips([{ ...update, text: "Greening up at 1.34 India" },
      { ...update, id: "tg:c:3", text: "Greening up at 3.0 the draw" }], db);
    assert.deepEqual(result.accepted, ["tg:c:3"]);
    assert.deepEqual(patches.map((patch) => [patch.status, patch.pnl_u]), [["unsettled", null], ["won", 0.1429]]);
  } finally {
    global.fetch = original;
  }
});

test("a profit shift opens a back staked with the profit its trade booked", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const posted = [];
  const rows = {
    "tg:c:2": { id: "tg:c:2", parent_id: "x:100" },
    "x:100": { id: "x:100", market: "match_winner", status: "won", pnl_u: 1.2, match_a: "", match_b: "", start_utc: null },
  };
  global.fetch = async (url, options = {}) => {
    if (options.method === "POST") { posted.push(JSON.parse(options.body)); return { ok: true }; }
    const id = new URL(url).searchParams.get("id").replace("eq.", "");
    return { ok: true, json: async () => (rows[id] ? [rows[id]] : []) };
  };
  try {
    const item = { id: "tg:c:3", source: "telegram", tipster_key: "t", posted_at: "2026-12-01T15:11:00Z", parent_id: "tg:c:2",
      text: "Shifted all profits on ENG A at 2.4\n\nZero liability" };
    const out = await ingestTips([item], db);
    assert.deepEqual(out.accepted, ["tg:c:3"]);
    const tip = posted.flat().find((row) => row.id === "tg:c:3");
    assert.equal(tip.team, "ENG A");
    assert.equal(tip.market, "match_winner");
    assert.equal(tip.odds, 2.4);
    assert.equal(tip.units, 1.2);
    assert.equal(tip.action, "back");
    rows["x:100"].pnl_u = null;
    const again = await ingestTips([{ ...item, id: "tg:c:4" }], db);
    assert.deepEqual(again.skipped, [{ id: "tg:c:4", intent: "unresolved_profit_shift" }]);
  } finally {
    global.fetch = original;
  }
});

test("an exit that spells the entry's own side differently still closes it", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const patches = [];
  global.fetch = async (url, options = {}) => {
    if (options.method === "PATCH") { patches.push(JSON.parse(options.body)); return { ok: true, json: async () => [{ id: "x:2127730400726491215" }] }; }
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ kind: "fancy", market: "match_winner", team: "AFRICA A", action: "lay", odds: 1.43,
      units: 0.86, text: "AFRICA A LAID AT 1.43\n2 STAKEA", posted_at: "2026-12-01T11:44:20Z" }] };
  };
  try {
    const update = { id: "tg:c:10285", parent_id: "x:2127730400726491215", source: "telegram", tipster_key: "a",
      posted_at: "2026-12-01T11:51:36Z", text: "EXITED AT 1.37 SA A\n\nWill see later.\n\nOne wkt here could fuck us up" };
    assert.deepEqual((await ingestTips([update], db)).accepted, []);
    const closed = await ingestTips([{ ...update, same_quote: "SA A" }], db);
    assert.deepEqual(closed.accepted, ["tg:c:10285"]);
    assert.equal(patches.at(-1).pnl_u, -0.0876);
  } finally {
    global.fetch = original;
  }
});

test("an exit read after the pick was graded on the result still closes it, never one graded after a later exit", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  let seen;
  global.fetch = async (url, options = {}) => {
    if (options.method === "PATCH") { seen = new URL(url).searchParams.get("or"); return { ok: true, json: async () => [{ id: "x:1" }] }; }
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ kind: "fancy", market: "match_winner", team: "A", action: "back", odds: 2, units: 1,
      text: "A BACK AT 2", posted_at: "2026-12-01T10:00:00Z" }] };
  };
  try {
    await ingestTips([{ id: "tg:c:9", parent_id: "x:1000000000000000000", source: "telegram", tipster_key: "a",
      posted_at: "2026-12-01T11:51:36Z", text: "EXITED AT 2.5 A" }], db);
    assert.ok(seen.includes("settled_at.gt.2026-12-01T11:51:36.000Z"), seen);
  } finally {
    global.fetch = original;
  }
});


test("a direct unpriced exit closes the original without a fictional P&L", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    if (options.method === "PATCH") return { ok: true, json: async () => [{ id: "tg:c:1" }] };
    if (options.method === "POST") return { ok: true };
    return { ok: true, json: async () => [{ id: "tg:c:1", status: "open", result_value: null }] };
  };
  try {
    const update = { id: "tg:c:2", parent_id: "tg:c:1", source: "telegram", tipster_key: "a",
      posted_at: "2026-12-09T09:58:42Z", text: "Exited this position" };
    assert.deepEqual((await ingestTips([update], db)).accepted, [update.id]);
    const patch = calls.find((c) => c.method === "PATCH");
    assert.equal(new URL(patch.url).searchParams.get("id"), "eq.tg:c:1");
    assert.deepEqual(JSON.parse(patch.body), { status: "unsettled", pnl_u: null, result_value: null, settled_at: update.posted_at });
    calls.length = 0;
    assert.deepEqual((await ingestTips([{ ...update, text: "Bangladesh over 193.5\nCover this bet and exit it" }], db)).accepted, []);
    assert.deepEqual((await ingestTips([{ ...update, parent_id: "", text: "Exited this position" }], db)).accepted, []);
    assert.equal(calls.length, 0);
  } finally {
    global.fetch = original;
  }
});


test("estimated exit uses the appropriate side and only fresh quotes at or before the message", () => {
  const parent = { action: "lay", market: "match_draw", odds: 2.32, units: 1, match_a: "South Africa Women", match_b: "India Women" };
  const q = (at, back, lay) => ({ at: "2026-12-09T09:58:" + at + "Z", home: parent.match_a, away: parent.match_b,
    match3: [{ id: "home", back: 8, lay: 8.2 }, { id: "draw", back, lay }, { id: "away", back: 2.4, lay: 2.42 }] });
  const rows = [q("37", 2.10, 2.12), q("36", 2.14, 2.18), q("43", 2.31, 2.34)];
  const at = "2026-12-09T09:58:42Z";
  assert.deepEqual([estimateExit(parent, at, rows).odds, estimateExit(parent, at, rows).pnl_u], [2.14, -0.0637]);
  assert.equal(estimateExit({ ...parent, action: "back" }, at, rows).odds, 2.18);
  assert.equal(estimateExit(parent, at, [q("43", 2.31, 2.34)]), null);
  assert.equal(estimateExit(parent, at, [...rows, q("40", 2.34, 2.36)]), null);
});

test("text ingestion keeps an existing tip at half units without adding an advice card", async () => {
  const original = global.fetch;
  const rows = [];
  global.fetch = async (url, options = {}) => {
    if (options.method === "POST" && String(url).includes("/tips?")) rows.push(...JSON.parse(options.body));
    return { ok: true, json: async () => [], text: async () => "" };
  };
  try {
    const shared = { source: "telegram", tipster_key: "example", posted_at: "2026-12-12T00:00:00Z" };
    const result = await ingestTips([
      { ...shared, id: "tg:c:1", text: "ADKR total fours under 11.5 @ 1.96\nTaking low here also" },
      { ...shared, id: "tg:c:2", parent_id: "tg:c:1", text: "Take 11.5 low" },
    ], { base: "https://example.invalid", key: "k" });
    assert.equal(result.status, 200);
    assert.deepEqual(rows.map((row) => [row.id, row.units, row.line, row.odds]), [["tg:c:1", 0.5, 11.5, 1.96]]);
  } finally {
    global.fetch = original;
  }
});

test("loss removal retains one same-channel evidence row and never runs full cash-out", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    return { ok: true, json: async () => [{ id: "tg:channel:1", status: "open",
      team: "Otago", action: "lay", side: "under", line: 0.5, posted_at: "2026-11-29T00:00:00Z" }] };
  };
  try {
    const update = { id: "tg:channel:2", parent_id: "tg:channel:1", source: "telegram", tipster_key: "a",
      posted_at: "2026-11-29T01:00:00Z", text: "Loss removed Wellington 1.65", opponent_quote: "Wellington",
      loss_live_proof: { a: "Otago", b: "Wellington", start: "2026-11-29T00:30:00Z", as_of: "2026-11-29T01:00:30Z" } };
    const out = await ingestTips([update,
      { ...update, id: "tg:channel:3", opponent_quote: "" },
      { ...update, id: "tg:other:4" },
      { ...update, id: "tg:channel:5", text: "Loss removed Otago 1.65", opponent_quote: "Otago" },
      { ...update, id: "tg:channel:6", loss_live_proof: undefined },
    ], db);
    assert.deepEqual(out.accepted, [update.id, "tg:channel:6"]);
    assert.ok(out.skipped.some((row) => row.intent === "loss_removal_needs_timing_review"));
    assert.ok(calls.every((call) => call.method !== "PATCH"));
    const writes = calls.filter((call) => call.method === "POST" && new URL(call.url).pathname.endsWith("/tips"));
    assert.equal(writes.length, 2);
    assert.deepEqual(JSON.parse(writes[0].body), [{ id: update.id, source: "telegram", tipster_key: "a",
      posted_at: update.posted_at, text: update.text, url: "", odds: 1.65, parent_id: update.parent_id,
      status: "unsettled", market: "loss_removal_evidence", team: "Wellington",
      match_a: "Otago", match_b: "Wellington", start_utc: "2026-11-29T00:30:00.000Z" }]);
    assert.equal(JSON.parse(writes[1].body)[0].market, "loss_removal_review");
  } finally {
    global.fetch = original;
  }
});

test("a lay's exit is sized by its stored liability, not a stale units value", () => {
  assert.equal(layLiability({ action: "lay", units: 1, liability_u: 0.8 }), 0.8);
  assert.equal(layLiability({ action: "lay", units: 0.88, liability_u: null }), 0.88);
  assert.equal(layLiability({ action: "back", units: 2, liability_u: null }), 2);
});

test("a post the parser and the readers read differently is kept as text, not dropped", async () => {
  const db = { base: "https://example.invalid", key: "k" };
  const orig = global.fetch;
  const posted = [];
  global.fetch = async (url, options = {}) => {
    if (options.method === "POST" && String(url).includes("/tips")) posted.push(...JSON.parse(options.body));
    return { ok: true, text: async () => "", json: async () => [] };
  };
  try {
    const row = { id: "x:9", source: "twitter", tipster_key: "a", posted_at: "2026-12-15T03:18:26Z", text: "Amy Brook To Face Over 19.5 Balls @ 1.90",
      pick: { intent: "tip", untracked: "the parser and the readers read different bets" } };
    const out = await ingestTips([row], db);
    assert.deepEqual(out.accepted, ["x:9"]);
    const saved = posted.find((r) => r.id === "x:9");
    assert.equal(saved.status, "unparseable");
    assert.ok(!saved.kind && saved.line == null);
    const plain = await ingestTips([{ ...row, id: "x:10", text: "Good luck today", pick: { intent: "tip" } }], db);
    assert.deepEqual(plain.accepted, []);
  } finally {
    global.fetch = orig;
  }
});
