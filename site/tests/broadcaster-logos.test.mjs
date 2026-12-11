import test from "node:test";
import assert from "node:assert/strict";
import { pickFromIptv, pickFromTvLogos, iconFromHtml, nextRetry, pngAlpha, resolveBroadcaster, logoApiUrl, brandfetchUrl, validateImage } from "../packages/engine/broadcaster-logos.js";

const star = { name: "Star Sports", aliases: ["star sports 1"], regions: ["IN"], url: "https://www.hotstar.com/in/sports" };
const sky = { name: "Sky Sports", aliases: [], regions: ["GB", "IE"], url: "https://www.skysports.com/cricket" };
const channels = [
  { id: "SkySports.mx", name: "Sky Sports", alt_names: [], country: "MX" },
  { id: "SkySports.uk", name: "Sky Sports", alt_names: [], country: "GB", website: "https://www.skysports.com/" },
  { id: "StarSports.in", name: "Star Sports", alt_names: [], country: "IN" },
];
const logos = [
  { channel: "SkySports.mx", url: "https://x.test/mx.png", format: "PNG", width: 800, tags: [], in_use: true },
  { channel: "SkySports.uk", url: "https://x.test/uk.jpg", format: "JPEG", width: 900, tags: [], in_use: true },
  { channel: "SkySports.uk", url: "https://x.test/uk-white.png", format: "PNG", width: 900, tags: ["white"], in_use: true },
  { channel: "SkySports.uk", url: "https://x.test/uk.svg", format: "SVG", width: 500, tags: [], in_use: true },
  { channel: "StarSports.in", url: "https://x.test/star.png", format: "PNG", width: 600, tags: [], in_use: true },
];

test("channel list: name AND country; the other country's logo is never taken; JPEG and tagged variants lose", () => {
  assert.equal(pickFromIptv(sky, { channels, logos }).url, "https://x.test/uk.svg");
  assert.equal(pickFromIptv(sky, { channels, logos }).country, "GB");
  assert.equal(pickFromIptv(star, { channels, logos }).url, "https://x.test/star.png");
  assert.equal(pickFromIptv({ ...sky, regions: ["AU"] }, { channels, logos }), null);
});

test("with no regions known, matches must agree on one country, else ambiguous", () => {
  assert.equal(pickFromIptv({ name: "Sky Sports", regions: [] }, { channels, logos }), null);
  assert.equal(pickFromIptv({ name: "Star Sports", regions: [] }, { channels, logos }).country, "IN");
});

test("tv-logos: only the folder of the broadcaster's own country, named for it, country suffix must match", () => {
  const paths = ["countries/india/star-sports-in.png", "countries/pakistan/star-sports-pk.png", "countries/india/star-sports-1-hindi-in.png", "countries/united-kingdom/sky-sports-gb.png", "countries/india/hd/star-sports-in.png"];
  const p = pickFromTvLogos(star, paths);
  assert.equal(p.url, "https://cdn.jsdelivr.net/gh/tv-logo/tv-logos@main/countries/india/star-sports-in.png");
  assert.equal(pickFromTvLogos(star, ["countries/pakistan/star-sports-pk.png"]), null);
  assert.equal(pickFromTvLogos({ name: "Star Sports", regions: ["IN"] }, ["countries/india/star-sports-pk.png"]), null);
});

test("site icon: svg beats apple-touch beats sized icon; .ico and mask icons are skipped; relative links resolve", () => {
  const html = `<link rel="icon" href="/favicon.ico"><link rel="mask-icon" href="/m.svg"><link rel="icon" sizes="32x32" href="/a.png"><link rel="apple-touch-icon" sizes="180x180" href="/t.png">`;
  assert.equal(iconFromHtml(html, "https://s.test/p"), "https://s.test/t.png");
  assert.equal(iconFromHtml(html + `<link rel="icon" type="image/svg+xml" href="/i.svg">`, "https://s.test/p"), "https://s.test/i.svg");
  assert.equal(iconFromHtml("<p>none</p>", "https://s.test/"), null);
});

test("retry backs off from a day to a 30 day ceiling", () => {
  const t0 = Date.UTC(2026, 11, 11);
  const d = (n) => (Date.parse(nextRetry(n, t0)) - t0) / 864e5;
  assert.deepEqual([1, 2, 3, 4, 9].map(d), [1, 2, 4, 8, 30]);
});

test("png alpha is read from the header", () => {
  const png = (ct) => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47]); b[25] = ct; return b; };
  assert.equal(pngAlpha(png(6)), true); assert.equal(pngAlpha(png(2)), false); assert.equal(pngAlpha(new Uint8Array(4)), null);
});

const img = (type, body = new Uint8Array(64), headers = {}) => ({ ok: true, url: "", headers: { get: (k) => (k === "content-type" ? type : headers[k] || null) }, arrayBuffer: async () => body.buffer, text: async () => "" });
const png6 = () => { const b = new Uint8Array(64); b.set([0x89, 0x50, 0x4e, 0x47]); b[25] = 6; return b; };

test("validation: images only; a fallback tile, a page, an opaque PNG and a scripted SVG are refused", async () => {
  assert.equal((await validateImage("https://a.test/x.png", async () => img("image/png", png6()))).ok, true);
  assert.equal((await validateImage("https://a.test/x", async () => img("text/html"))).ok, false);
  assert.equal((await validateImage("https://a.test/x.svg", async () => img("image/svg+xml", new Uint8Array(8), { "x-logo-fallback": "tile" }))).ok, false);
  assert.equal((await validateImage("https://a.test/x.svg", async () => img("image/svg+xml", new TextEncoder().encode("<svg><script>1</script></svg>")))).ok, false);
  assert.equal((await validateImage("http://a.test/x.png", async () => img("image/png"))).ok, false);
  assert.equal((await validateImage("https://a.test/x.png", async () => { throw new Error("net"); })).ok, false);
});

test("resolve: falls through the sources in order and says where it came from", async () => {
  const opaque = new Uint8Array(64); opaque.set([0x89, 0x50, 0x4e, 0x47]); opaque[25] = 2;
  const get = async (u) => (u.startsWith("https://x.test/star") ? img("image/png", opaque) : u === logoApiUrl("hotstar.com") ? img("image/svg+xml", new TextEncoder().encode("<svg/>")) : { ok: false, headers: { get: () => null } });
  const r = await resolveBroadcaster(star, { iptv: { channels, logos }, tvPaths: [], get });
  assert.deepEqual([r.status, r.logo_source], ["resolved", "logoapi"]); // the opaque channel-list PNG was refused
  const g2 = async (u) => (u === "https://x.test/uk.svg" ? img("image/svg+xml", new TextEncoder().encode("<svg/>")) : { ok: false, headers: { get: () => null } });
  const r2 = await resolveBroadcaster(sky, { iptv: { channels, logos }, tvPaths: [], get: g2 });
  assert.deepEqual([r2.logo_source, r2.logo_country], ["iptv-org", "GB"]);
  const none = await resolveBroadcaster({ name: "Nobody", regions: ["IN"] }, { iptv: { channels, logos }, tvPaths: [], get: async () => ({ ok: false, headers: { get: () => null } }) });
  assert.equal(none.status, "unresolved");
});

test("resolve: the brand-asset CDN is the last resort, needs a client id and a transparent PNG", async () => {
  const fan = { name: "FanCode", regions: ["IN"], url: "https://fancode.com/" };
  const u = brandfetchUrl("fancode.com", "abc 1");
  assert.equal(u, "https://cdn.brandfetch.io/fancode.com/w/400/theme/light/fallback/404/logo.png?c=abc%201");
  const get = async (x) => (x === u ? img("image/png", png6()) : { ok: false, headers: { get: () => null }, text: async () => "" });
  const ctx = { iptv: { channels: [], logos: [] }, tvPaths: [], get };
  const r = await resolveBroadcaster(fan, { ...ctx, brandfetchId: "abc 1" });
  assert.deepEqual([r.status, r.logo_source, r.logo_url], ["resolved", "brandfetch", u]);
  assert.equal((await resolveBroadcaster(fan, ctx)).status, "unresolved"); // no client id: skipped
  const opaque = new Uint8Array(64); opaque.set([0x89, 0x50, 0x4e, 0x47]); opaque[25] = 2;
  assert.equal((await resolveBroadcaster(fan, { ...ctx, brandfetchId: "abc 1", get: async (x) => (x === u ? img("image/png", opaque) : { ok: false, headers: { get: () => null }, text: async () => "" }) })).status, "unresolved");
  const us = brandfetchUrl("fancode.com", "abc 1", "svg"); // opaque PNG, transparent SVG of the same logo: the SVG is taken
  const rs = await resolveBroadcaster(fan, { ...ctx, brandfetchId: "abc 1", get: async (x) => (x === u ? img("image/png", opaque) : x === us ? img("image/svg+xml", new TextEncoder().encode("<svg/>")) : { ok: false, headers: { get: () => null }, text: async () => "" }) });
  assert.deepEqual([rs.status, rs.logo_url], ["resolved", us]);
  const f = async (x) => (x === logoApiUrl("fancode.com") ? img("image/svg+xml", new TextEncoder().encode("<svg/>")) : x === u ? img("image/png", png6()) : { ok: false, headers: { get: () => null } });
  assert.equal((await resolveBroadcaster(fan, { ...ctx, brandfetchId: "abc 1", get: f })).logo_source, "logoapi"); // earlier sources win
});

test("the resolver run seeds the registry and a new sheet name, resolves due rows, backs off the rest, and drops a dead stored URL", async () => {
  const { run } = await import("../scripts/resolve-broadcaster-logos.mjs");
  const db = new Map([["willow", { id: "willow", name: "Willow", regions: ["US", "CA"], status: "resolved", logo_url: "https://dead.test/w.png", verified_at: "2020-01-01T00:00:00Z", attempts: 1 }]]);
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.includes("/rest/v1/")) throw new Error(`unexpected ${u}`);
    calls.push([init.method || "GET", u.split("/rest/v1/")[1], init.body]);
    if (!init.method) return { ok: true, json: async () => [...db.values()] };
    if (init.method === "POST") { for (const r of JSON.parse(init.body)) if (!db.has(r.id)) db.set(r.id, { ...r, status: "pending", attempts: 0, next_retry_at: "2020-01-01T00:00:00Z" }); return { ok: true }; }
    const id = decodeURIComponent(/id=eq\.([^&]+)/.exec(u)[1]);
    db.set(id, { ...db.get(id), ...JSON.parse(init.body) });
    return { ok: true };
  };
  try {
    const none = async () => ({ ok: false, headers: { get: () => null } });
    const out = await run({ base: "https://db.test", key: "k", get: none, now: Date.parse("2026-12-11T00:00:00Z"), names: ["Star Sports", "Mystery Cricket TV"], sources: { iptv: { channels: [], logos: [] }, tvPaths: [] } });
    assert.ok(out.seeded >= 15 && out.unresolved >= 1 && out.dropped === 1);
    assert.equal(db.get("mystery-cricket-tv").name, "Mystery Cricket TV"); // a new name is stored as it appeared
    assert.equal(db.get("willow").status, "pending"); // its stored URL no longer loads
    assert.ok(db.get("star-sports").status === "unresolved" && Date.parse(db.get("star-sports").next_retry_at) > Date.parse("2026-12-11T00:00:00Z")); // backed off
    assert.ok(!calls.some((c) => c[0] === "DELETE"));
  } finally { globalThis.fetch = realFetch; }
});
