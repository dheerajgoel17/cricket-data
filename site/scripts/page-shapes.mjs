// Saves a trimmed copy of the source's page state (home, schedule, one live match and its scorecard) in the shape of tests/fixtures/source_state, to refresh those
// stored captures by hand after the source changes how it keys its pages. Writes files only (nothing is sent or committed): hosts become https://src.test, lists keep
// their first few items, and only the keys the readers use (getFixture, getSV3, getSC4) are kept. Run by hand (docs/OPERATIONS.md, "Live scores: page shapes").
//   LIVE_SOURCE_BASE=… node scripts/page-shapes.mjs [--out dir] [--items 3]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { cardPageUrl, pageState, parseSchedule } from "../packages/engine/live.js";

export const READ_KEYS = /\/(?:fixture\/getFixture|v3\/getSV3|v3\/getSC4)(?=$|[?|])/;
const HOST = /https?:\/\/[^/"\s|?]+/g;

/** The state a test needs from one page: the readers' keys, every host replaced, every list cut to `items`. Pure. */
export function trimState(state, items = 3) {
  const scrub = (v) => (typeof v === "string" ? v.replace(HOST, "https://src.test")
    : Array.isArray(v) ? v.slice(0, items).map(scrub)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x)])) : v);
  return Object.fromEntries(Object.entries(state || {}).filter(([k]) => READ_KEYS.test(k)).map(([k, v]) => [k.replace(HOST, "https://src.test"), scrub(v)]));
}

/** Every key of a page as a shape (host dropped, ids in a query kept as `?key=…`), for the log: shows a new suffix without saving anything. */
export const keyShapes = (state) => Object.keys(state || {}).map((k) => k.replace(HOST, "").replace(/\?key=[^&|]+/, "?key=…")).sort();

async function main() {
  const { values: opt } = parseArgs({ options: { out: { type: "string", default: "page-shapes" }, items: { type: "string", default: "3" } } });
  const base = String(process.env.LIVE_SOURCE_BASE || "").replace(/\/+$/, "");
  if (!base) throw new Error("set LIVE_SOURCE_BASE");
  const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
  const get = async (url) => { const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.text(); };
  const pages = { home: await get(`${base}/`), schedule: await get(`${base}/schedule`) };
  const live = [...parseSchedule(pages.home, base), ...parseSchedule(pages.schedule, base)].find((m) => m.status === "live" && m.url);
  if (live) { pages.match = await get(live.url); pages.scorecard = await get(cardPageUrl(live.url)); }
  mkdirSync(opt.out, { recursive: true });
  for (const [name, html] of Object.entries(pages)) {
    const state = pageState(html);
    console.log(`${name}: ${keyShapes(state).filter((k) => READ_KEYS.test(k)).join("  ") || "(no reader key)"}`);
    writeFileSync(join(opt.out, `${name}.json`), `${JSON.stringify(trimState(state, Number(opt.items) || 3), null, 1)}\n`);
  }
  if (!live) console.log("no live match listed: match and scorecard not saved");
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(`page-shapes failed: ${e.message}`); process.exit(1); });
