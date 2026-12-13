// The source's own prices (match back/lay, one session line, one innings run line) as a change log, so the fixture graphs are kept and a price can be read as it was at a
// time (never a later one). Pure: the writer is the site Worker's store (site/cloudflare/market-store.js).
import { pairOf } from "./inplay-log.js";

/** The match's key: the two sides, sorted, and its kickoff ("india|australia@2026-12-06T09:30:00.000Z"); a match with no start is keyed by the day it was seen. */
export function marketMatchKey(m, at) {
  const t = Date.parse(m.start);
  return `${pairOf(m.teams?.[0]?.name, m.teams?.[1]?.name)}@${Number.isFinite(t) ? new Date(t).toISOString() : `seen ${String(at).slice(0, 10)}`}`;
}

/** What identifies the offer: a repeated read of the same prices writes nothing. */
export function marketSig(mk) {
  const fields = [mk.match, mk.fav?.key || mk.fav?.abbr || "", mk.session, mk.session_overs, mk.lambi, mk.lambi_overs];
  // Keep the legacy hash for two-way boards; any independently moving three-way lane is a new point.
  if (Array.isArray(mk.match3) && mk.match3.length === 3) fields.push(mk.match3);
  const text = JSON.stringify(fields);
  let h = 0x811c9dc5, g = 0;
  for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0; g = (Math.imul(g, 31) + text.charCodeAt(i)) >>> 0; }
  return `${h.toString(36)}.${g.toString(36)}`; // short: the table keeps every row for good
}

/** The innings in progress (the last one with a score): `{ n, team, runs, wkts, overs }` or null. */
function currentInnings(m) {
  const list = (m.innings || []).filter((i) => i.runs != null);
  return list.at(-1) || null;
}

/**
 * The rows for one round: every upcoming or live match in the `/api/live` body that carries prices, with its score state. `asOf` is the body's own time.
 * Each row keeps the source's raw strings and the decimal only where the source's notation makes it unambiguous.
 */
export function marketRows(liveDoc, at) {
  const out = [];
  for (const m of liveDoc?.matches || []) {
    const mk = m.markets;
    if (m.status === "final" || !mk || !m.teams || m.teams.length !== 2) continue;
    const cur = currentInnings(m), bat = m.teams.find((t) => t.batting);
    out.push({
      at, source_at: liveDoc.asOf || liveDoc.as_of || null,
      match_key: marketMatchKey(m, at), match_id: m.id ? String(m.id) : null, pair: pairOf(m.teams[0].name, m.teams[1].name), home: m.teams[0].name, away: m.teams[1].name,
      kickoff: Number.isFinite(Date.parse(m.start)) ? new Date(m.start).toISOString() : null, fmt: m.fmt || null,
      fav_key: mk.fav?.key || null, fav_abbr: mk.fav?.abbr || null, fav_name: mk.fav?.name || null,
      back_raw: mk.match?.back_raw ?? null, lay_raw: mk.match?.lay_raw ?? null, back: mk.match?.back ?? null, lay: mk.match?.lay ?? null,
      match3: mk.match3 ?? null,
      session_a: mk.session?.a || null, session_b: mk.session?.b || null, session_overs: mk.session_overs || null,
      lambi_a: mk.lambi?.a || null, lambi_b: mk.lambi?.b || null, lambi_overs: mk.lambi_overs || null,
      cur_inn: cur?.n ?? null, bat_team: bat?.name ?? cur?.team ?? null, runs: cur?.runs ?? null, wkts: cur?.wkts ?? null, overs: cur?.overs ?? null,
      badge: m.session || null, ctx: { sig: marketSig(mk) },
    });
  }
  return out;
}

/** Which of the round's rows changed since the last one written for the same match. `last`: match key -> signature (advanced by `commit`). */
export function planMarkets(last, rows) {
  const fresh = rows.filter((r) => last.get(r.match_key) !== r.ctx.sig);
  return { rows: fresh, unchanged: rows.length - fresh.length, commit: (n) => fresh.slice(0, n).forEach((r) => last.set(r.match_key, r.ctx.sig)) };
}
