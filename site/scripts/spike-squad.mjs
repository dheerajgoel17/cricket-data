#!/usr/bin/env node
/**
 * Local spike: what Source A match-details / scorecard expose for named squad + XI.
 * Usage: LIVE_SOURCE_BASE=… node site/scripts/spike-squad.mjs [match-path…]
 * Prints field presence only — no hostnames. Exit 0 even when empty (source down).
 */
import { detailsPageUrl, cardPageUrl, parseDetailsPage, parseCardPage, pageState } from "../packages/engine/live.js";
import { parseSquadPage } from "../packages/engine/preview.js";

const base = String(process.env.LIVE_SOURCE_BASE || "").replace(/\/+$/, "");
if (!base) {
  console.error("Set LIVE_SOURCE_BASE (no trailing slash).");
  process.exit(2);
}

const paths = process.argv.slice(2);
if (!paths.length) {
  console.error("Pass one or more match page paths (from the schedule), e.g. /cricket-live-score/…");
  process.exit(2);
}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function html(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

for (const p of paths) {
  const matchUrl = p.startsWith("http") ? p : `${base}${p.startsWith("/") ? p : `/${p}`}`;
  const row = { path: p.replace(base, "") || p };
  try {
    const [detailsHtml, cardHtml] = await Promise.all([
      html(detailsPageUrl(matchUrl)),
      html(cardPageUrl(matchUrl)),
    ]);
    const details = parseDetailsPage(detailsHtml);
    const card = parseCardPage(cardHtml);
    const seriesSquad = parseSquadPage(detailsHtml, pageState, null);
    row.details = {
      namedSides: details?.named?.length || 0,
      xiSides: details?.xi?.length || 0,
      namedPlayers: (details?.named || []).map((s) => s.players?.length || 0),
      xiPlayers: (details?.xi || []).map((s) => s.players?.length || 0),
      nameMap: Object.keys(details?.names || {}).length,
    };
    row.card = {
      innings: card?.innings?.length || 0,
      players: card?.players?.length || 0,
    };
    row.seriesSquadBlocks = seriesSquad.length;
    row.ok = true;
  } catch (e) {
    row.ok = false;
    row.error = String(e?.message || e);
  }
  console.log(JSON.stringify(row));
}

console.error("Spike done. Expect: match-level tb/tp when the source has them; tournament availability is not on these pages.");
