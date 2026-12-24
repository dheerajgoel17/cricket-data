// Push notifications: the registration endpoint (validation, ownership, rate limit), what is said from hand-made data, and the sender's once-only / off-means-off rules.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import handler, { PER_MINUTE } from "../api/push.js";
import { PUSH_DEFAULTS, PUSH_IDS, alertsFor, cleanRegistration, comingLines, isQuiet, messagesFor } from "../packages/engine/push.js";
import { MAX_PER_RUN, accessToken, fcmMessage, run, sendOne } from "../scripts/push-send.mjs";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const TOKEN = "d".repeat(20) + ":APA91b" + "x".repeat(100), SECRET = "ab".repeat(32);
const line = { pid: "p1", stat: "runs", line: 24.5, fmt: "T20", idx: 7 };
const body = (over = {}) => ({ action: "register", token: TOKEN, secret: SECRET, platform: "android", prefs: { ...PUSH_DEFAULTS }, quiet: null, watch: { lines: [line], players: [], teams: ["Alpha"] }, ...over });

function fakeSupabase() {
  const rows = new Map(), calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url), method = init.method || "GET", id = u.searchParams.get("id")?.slice(3);
    calls.push({ method, url: String(url), headers: init.headers });
    const ok = (json, headers = {}) => ({ ok: true, status: 200, json: async () => json, headers: new Headers(headers) });
    if (method === "DELETE") { rows.delete(id); return ok([]); }
    if (method === "POST") { for (const r of JSON.parse(init.body)) rows.set(r.id, r); return ok([]); }
    if (u.searchParams.get("select") === "id") return ok([], { "content-range": `0-0/${rows.size}` });
    return ok(rows.has(id) ? [{ secret_hash: rows.get(id).secret_hash }] : []);
  };
  return { rows, calls, fetchImpl };
}

let ipSeq = 0;
async function call(db, payload, { method = "POST", ip = `10.0.0.${++ipSeq}` } = {}) {
  let status = 0, out = null;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { out = o; return res; } };
  await handler({ method, headers: { "x-forwarded-for": ip }, body: typeof payload === "string" ? payload : JSON.stringify(payload) }, res, { fetchImpl: db.fetchImpl });
  return { status, out };
}

test("registration keeps only known fields and refuses anything else", () => {
  const got = cleanRegistration({ ...body(), email: "a@b.c", watch: { lines: [{ ...line, extra: 1 }] } });
  assert.deepEqual(got.watch, { lines: [line], players: [], teams: [] });
  assert.ok(!("email" in got));
  for (const bad of [{ token: "short" }, { token: TOKEN + " " }, { secret: "xyz" }, { platform: "ios" }, { prefs: { results: true } }, { quiet: { from: 0, to: 1500 } }, { quiet: { from: 60, to: 60 } },
    { watch: { lines: Array(201).fill(line) } }, { watch: { lines: [{ ...line, fmt: "T5" }] } }, { watch: { teams: [""] } }]) assert.equal(cleanRegistration(body(bad)), null, JSON.stringify(bad).slice(0, 60));
});

test("endpoint: registers, changes only with the same secret, removes, and returns nothing stored", async () => {
  process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_SERVICE_KEY = "service";
  const db = fakeSupabase();
  assert.deepEqual(await call(db, body()), { status: 200, out: { ok: true } });
  assert.equal(db.rows.size, 1);
  const [row] = db.rows.values();
  assert.equal(row.token, TOKEN);
  assert.ok(!JSON.stringify(row).includes(SECRET), "the secret is stored hashed");
  assert.equal((await call(db, body({ secret: "cd".repeat(32) }))).status, 403);
  assert.equal((await call(db, { action: "remove", token: TOKEN, secret: "cd".repeat(32) })).status, 403);
  assert.equal(db.rows.size, 1);
  assert.deepEqual((await call(db, { action: "remove", token: TOKEN, secret: SECRET })).out, { ok: true });
  assert.equal(db.rows.size, 0);
  assert.equal((await call(db, body(), { method: "GET" })).status, 405);
  assert.equal((await call(db, "{not json")).status, 400);
  assert.equal((await call(db, { action: "send", token: TOKEN, secret: SECRET })).status, 400);
  assert.equal((await call(db, "x".repeat(40_000))).status, 400);
});

test("endpoint: rate limited per address, and off without the database settings", async () => {
  const db = fakeSupabase();
  let last;
  for (let i = 0; i <= PER_MINUTE; i++) last = await call(db, body(), { ip: "192.0.2.1" });
  assert.equal(last.status, 429);
  delete process.env.SUPABASE_SERVICE_KEY;
  assert.equal((await call(db, body())).status, 503);
});

const doc = { lines: [
  { pid: "p1", player: "A. One", stat: "runs", line: 24.5, fmt: "T20", match: "Alpha vs Beta", start_utc: "2026-12-24T14:00:00Z", books: [{ source: "bet365", over: 1.8, under: 1.9 }, { source: "smarkets", over: 1.95 }] },
  { pid: "p2", player: "B. Two", stat: "runs", line: 31.5, fmt: "T20", match: "Alpha vs Beta", start_utc: "2026-12-24T14:00:00Z", books: [{ source: "bet365", over: 1.8 }] },
  { pid: "p1", player: "A. One", stat: "runs", line: 24.5, fmt: "T20", match: "Alpha vs Gamma", start_utc: "2027-01-10T14:00:00Z", books: [{ source: "bet365", over: 1.8 }] },
] };
const teams = (a, b) => [{ name: a, display: "101/2" }, { name: b }];
const live = [
  { status: "final", fmt: "T20", start: "2026-12-24T04:00:00Z", teams: teams("Alpha", "Delta"), lines: [{ pid: "p1", stat: "runs", line: 26.5, value: 25, state: "final", verdict: "missed" }] },
  { status: "live", fmt: "T20", start: "2026-12-24T09:30:00Z", teams: teams("Alpha", "Epsilon"), lines: [] },
];
const fixtures = [{ id: "2026-12-24-alpha-v-delta", a: "Alpha", b: "Delta", fmt: "T20", start: "2026-12-24T04:00:00Z" }];
const items = (watch, prefs = PUSH_DEFAULTS) => alertsFor({ watch, prefs }, { coming: comingLines(doc, NOW), doc, live, fixtures, now: NOW });

test("what is said comes from the data: listed, moved, settled and under way", () => {
  const got = items({ lines: [line, { ...line, pid: "p2" }], teams: ["Alpha"] });
  const by = Object.fromEntries(got.map((i) => [i.category, i]));
  assert.equal(by.saved_lines.line, "A. One over 24.5 runs · Alpha v Beta · 1.95 (Smarkets)"); // the best over, this coming match only (the one in January is too far off)
  assert.equal(by.line_moves.line, "B. Two runs: 24.5 → 31.5 · Alpha v Beta");
  // settled against the SAVED line: 25 clears 24.5, although the book's line that day was 26.5
  assert.equal(by.results.line, "A. One over 24.5 runs: cleared with 25 · Alpha v Delta");
  assert.equal(by.results.path, "/fixture/2026-12-24-alpha-v-delta");
  assert.equal(by.match_start.line, "Alpha v Epsilon · T20");
  assert.equal(by.saved_lines.path, "/player/7?stat=runs&line=24.5&fmt=0&pid=p1");
  assert.equal(got.length, 4);
});

test("a followed match is told when it starts and when it ends, with nothing saved", () => {
  const final = { ...live[0], summary: "Alpha won by 4 runs" };
  const on = { ...fixtures[0], id: "2026-12-24-alpha-v-epsilon", b: "Epsilon", start: live[1].start };
  const got = alertsFor({ watch: { fixtures: [fixtures[0].id, on.id] }, prefs: PUSH_DEFAULTS }, { coming: comingLines(doc, NOW), doc, live: [final, live[1]], fixtures: [...fixtures, on], now: NOW });
  assert.deepEqual(got.map((i) => [i.category, i.line]), [["results", "Alpha v Delta · Alpha won by 4 runs"], ["match_start", "Alpha v Epsilon · T20"]]);
  assert.equal(messagesFor(got)[0].title, "Match finished");
  assert.deepEqual(cleanRegistration(body({ watch: { fixtures: [on.id] } })).watch.fixtures, [on.id]);
  assert.equal(cleanRegistration(body({ watch: { fixtures: ["../x y"] } })), null);
});

test("a switched-off category says nothing; all off says nothing", () => {
  for (const id of PUSH_IDS) assert.ok(!items({ lines: [line, { ...line, pid: "p2" }], teams: ["Alpha"] }, { ...PUSH_DEFAULTS, [id]: false }).some((i) => i.category === id), id);
  assert.deepEqual(items({ lines: [line], teams: ["Alpha"] }, Object.fromEntries(PUSH_IDS.map((id) => [id, false]))), []);
});

test("quiet hours run over midnight", () => {
  const at = (h) => Date.parse(`2026-12-24T${h}:00Z`);
  assert.equal(isQuiet(1320, 420, at("23:00")), true);
  assert.equal(isQuiet(1320, 420, at("06:59")), true);
  assert.equal(isQuiet(1320, 420, at("07:00")), false);
  assert.equal(isQuiet(null, null, at("23:00")), false);
});

test("messages group one category and match, and name at most three lines", () => {
  const [m] = messagesFor([1, 2, 3, 4].map((n) => ({ category: "results", group: "g", key: `k${n}`, path: "/fixture/x", line: `L${n}` })));
  assert.equal(m.title, "4 saved line results");
  assert.equal(m.body, "L1\nL2\nL3\nand 1 more");
  assert.equal(m.path, "/fixture/x");
  assert.equal(fcmMessage("t", m).message.data.channelId, "results");
});

function fakeDb(devices) {
  const told = new Set(), log = [];
  return { told, log, devices: async () => devices, told_: told, prune: async () => {},
    told: async () => 0,
    claim: async (id, keys) => { const fresh = keys.filter((k) => !told.has(`${id}|${k}`)); fresh.forEach((k) => told.add(`${id}|${k}`)); return new Set(fresh); },
    release: async (id, keys) => keys.forEach((k) => told.delete(`${id}|${k}`)),
    forget: async (id) => log.push(`forget ${id}`) };
}
const device = (over = {}) => ({ id: "d1", token: TOKEN, prefs: { ...PUSH_DEFAULTS }, quiet_from: null, quiet_to: null, watch: { lines: [line], teams: [] }, ...over });
const go = (db, send) => run({ db, send, doc, live, fixtures, now: NOW });

test("sender: tells a fact once, hands it back on a failed send, forgets a dead token, keeps quiet", async () => {
  const sent = [], db = fakeDb([device()]);
  await go(db, async (t, m) => { sent.push(m.category); return "retry"; });
  const first = sent.length;
  assert.ok(first > 0 && first <= MAX_PER_RUN);
  await go(db, async (t, m) => { sent.push(m.category); return "ok"; });
  assert.equal(sent.length, first * 2, "a failed send is tried again");
  await go(db, async () => assert.fail("already told"));
  const dead = fakeDb([device()]);
  assert.equal((await go(dead, async () => "gone")).removed, 1);
  assert.deepEqual(dead.log, ["forget d1"]);
  assert.equal((await go(fakeDb([device({ quiet_from: 0, quiet_to: 1439 })]), async () => assert.fail("quiet"))).quiet, 1);
  assert.equal((await go(fakeDb([device({ prefs: Object.fromEntries(PUSH_IDS.map((id) => [id, false])) })]), async () => assert.fail("off"))).messages, 0);
});

test("FCM: a signed sign-in request, and dead tokens told apart from trouble", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  let sentBody = "";
  const got = await accessToken({ client_email: "svc@p.test", private_key: privateKey, token_uri: "https://auth.test/token" }, { now: NOW, fetchImpl: async (u, init) => { sentBody = init.body; return { ok: true, json: async () => ({ access_token: "abc" }) }; } });
  assert.equal(got, "abc");
  const [h, c, s] = new URLSearchParams(sentBody).get("assertion").split(".");
  assert.ok(createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, s, "base64url"));
  const m = { category: "results", tag: "t", title: "T", body: "B", path: "/saved" };
  const reply = (status, error) => ({ project: "p", bearer: "b", fetchImpl: async () => ({ ok: status === 200, status, json: async () => ({ error }) }) });
  assert.equal(await sendOne(reply(200), "t", m), "ok");
  assert.equal(await sendOne(reply(404, { details: [{ errorCode: "UNREGISTERED" }] }), "t", m), "gone");
  assert.equal(await sendOne(reply(400, { message: "Invalid value at data" }), "t", m), "retry");
  assert.equal(await sendOne(reply(503, {}), "t", m), "retry");
  await assert.rejects(sendOne(reply(401, {}), "t", m), /refused/);
});
