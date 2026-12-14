// Keeps the history of each in-play line (engine/inplay-trail.js) in the Supabase table inplay_trail, one row per match, written only when a line moves. Nothing is ever deleted. The hourly job files the moves with the match's saved lines (value_bets/inplay_archive.py).
import { stepTrail, trailPair } from "../packages/engine/inplay-trail.js";
import { sameStart } from "../packages/engine/meeting.js";
import { dbHeaders } from "./inplay-log.mjs";

const RECENT_MS = 7 * 864e5;

export function trailStore({ base, key, fetchImpl = fetch }) {
  const call = async (path, init = {}) => {
    const r = await fetchImpl(`${base}/rest/v1/${path}`, { ...init, headers: { ...dbHeaders(key), ...init.headers }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`line history HTTP ${r.status}`);
    return r;
  };
  return {
    load: async (pairs, since) => (await call(`inplay_trail?select=match_key,pair,kickoff,updated_at,body&pair=in.(${encodeURIComponent(pairs.map((p) => `"${p}"`).join(","))})&updated_at=gte.${encodeURIComponent(since)}`)).json(),
    save: (rows) => call("inplay_trail?on_conflict=match_key", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) }),
  };
}

/** `(matches, at)` -> the matches with each market's chosen line stamped, after the moved ones are saved. A match's history is read once per run. */
export function createTrailer(store, scores = null) {
  const rows = [], loaded = new Set();
  // the history of these sides that starts about when this match does, the nearest if two do: two meetings in a day are two histories
  const rowFor = (m, pair) => {
    const t = Date.parse(m.kickoff), gap = (r) => Math.abs(Date.parse(r.kickoff) - t) || 0;
    return rows.filter((r) => r.pair === pair && sameStart(Date.parse(r.kickoff), t)).sort((a, b) => gap(a) - gap(b))[0];
  };
  return async (matches, at, roundScores = null) => {
    const need = [...new Set(matches.map((m) => trailPair(m.home, m.away)))].filter((p) => !loaded.has(p));
    if (need.length) {
      rows.push(...await store.load(need, new Date(Date.parse(at) - RECENT_MS).toISOString()));
      for (const p of need) loaded.add(p);
    }
    const moved = new Set();
    // the scores are asked for only in a round where a line moved
    const steps = matches.map((m) => stepTrail(rowFor(m, trailPair(m.home, m.away))?.body?.markets || {}, m, Date.parse(at)));
    const scoreSource = roundScores || scores;
    const liveDoc = scoreSource && steps.some((s) => s.changed) ? await scoreSource().catch(() => null) : null;
    const out = matches.map((m) => {
      const pair = trailPair(m.home, m.away);
      let row = rowFor(m, pair);
      const step = stepTrail(row?.body?.markets || {}, m, Date.parse(at), liveDoc);
      if (step.changed) {
        if (!row) rows.push(row = { match_key: `${pair}@${m.kickoff || at}`, pair, kickoff: m.kickoff || null });
        row.body = { home: m.home, away: m.away, markets: step.markets };
        row.updated_at = at;
        moved.add(row);
      }
      return { ...m, lines: step.lines };
    });
    if (moved.size) await store.save([...moved]);
    return out;
  };
}
