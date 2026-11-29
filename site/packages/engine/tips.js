/**
 * Tip pick helpers: normalize → line shape, grade over/under to won/lost/push/void, tipster aggregates.
 * Verdicts mirror lineVerdict + side mapping used by the ledger (flat 1u when odds present).
 */
import { lineVerdict } from "./live.js";

/** Map over/under + cleared/missed/push → won/lost/push. */
export function tipSideOutcome(side, verdict) {
  if (!verdict || verdict === "push") return "push";
  const over = String(side || "over").toLowerCase() === "over";
  if (verdict === "cleared") return over ? "won" : "lost";
  if (verdict === "missed") return over ? "lost" : "won";
  return "push";
}

/** Flat 1u paper P&L. */
export function tipPnlU(status, odds) {
  if (status === "won") {
    const o = Number(odds);
    return Number.isFinite(o) && o >= 1.01 ? Math.round((o - 1) * 10000) / 10000 : 0;
  }
  if (status === "lost") return -1;
  return 0;
}

/**
 * Grade a structured tip against a final result value.
 * @returns {{ status: string, result_value: number|null, pnl_u: number } | null}
 */
export function gradeTip(tip, value, { voided = false } = {}) {
  if (voided) return { status: "void", result_value: value ?? null, pnl_u: 0 };
  if (tip?.status === "unparseable" || !tip?.kind || tip.line == null || !tip.side) {
    return null;
  }
  if (value == null) return null;
  const verdict = lineVerdict(value, tip.line, "final");
  const status = tipSideOutcome(tip.side, verdict);
  return { status, result_value: value, pnl_u: tipPnlU(status, tip.odds) };
}

/** Book-line shaped object for settleLines / lineStanding. */
export function tipAsLine(tip) {
  if (!tip || tip.kind !== "prop" || tip.line == null) return null;
  return {
    pid: tip.player_id || tip.pid || "",
    player: tip.player_name || tip.player || "",
    book_name: tip.player_name || "",
    team: tip.team || "",
    stat: tip.stat || "runs",
    line: tip.line,
    ...(tip.inn ? { inn: tip.inn } : {}),
    match: tip.match_key || (tip.match_a && tip.match_b ? `${tip.match_a} vs ${tip.match_b}` : ""),
    start_utc: tip.start_utc || null,
  };
}

/**
 * Tipster track record from settled tips only.
 * @param {Array<{ tipster_key: string, tipster_name?: string, status: string, pnl_u?: number|null }>} tips
 */
export function tipsterAggregates(tips) {
  const by = new Map();
  for (const t of tips || []) {
    if (!t?.tipster_key) continue;
    if (!["won", "lost", "push", "void"].includes(t.status)) continue;
    let row = by.get(t.tipster_key);
    if (!row) {
      row = { tipster_key: t.tipster_key, tipster_name: t.tipster_name || t.tipster_key, won: 0, lost: 0, push: 0, void: 0, settled: 0, pnl_u: 0 };
      by.set(t.tipster_key, row);
    }
    row[t.status] += 1;
    row.settled += 1;
    if (typeof t.pnl_u === "number") row.pnl_u = Math.round((row.pnl_u + t.pnl_u) * 10000) / 10000;
    if (t.tipster_name) row.tipster_name = t.tipster_name;
  }
  return [...by.values()].sort((a, b) => b.settled - a.settled || a.tipster_key.localeCompare(b.tipster_key));
}

/** Normalize an ingest body into a tips row (without DB timestamps). */
export function normalizeIngestTip(body, parsed) {
  const id = String(body?.id || "").trim();
  const source = body?.source === "twitter" ? "twitter" : body?.source === "telegram" ? "telegram" : "";
  const tipster_key = String(body?.tipster_key || "").trim();
  const tipster_name = String(body?.tipster_name || tipster_key).trim();
  const posted_at = body?.posted_at ? new Date(body.posted_at).toISOString() : "";
  if (!id || !source || !tipster_key || !posted_at || Number.isNaN(Date.parse(posted_at))) {
    return { error: "id, source, tipster_key and posted_at are required" };
  }
  const pick = parsed || body?.pick || null;
  const text = String(body?.text || "").slice(0, 4000);
  const url = String(body?.url || "").slice(0, 1000);
  const match_a = String(body?.match_a || pick?.match_a || "").slice(0, 120);
  const match_b = String(body?.match_b || pick?.match_b || "").slice(0, 120);
  const match_key = String(body?.match_key || (match_a && match_b ? `${match_a} vs ${match_b}` : "")).slice(0, 240);
  const start_utc = body?.start_utc ? new Date(body.start_utc).toISOString() : pick?.start_utc || null;
  const kind = pick?.kind === "prop" || pick?.kind === "fancy" ? pick.kind : "";
  const side = pick?.side === "over" || pick?.side === "under" ? pick.side : "";
  const line = pick?.line != null && Number.isFinite(Number(pick.line)) ? Number(pick.line) : null;
  const status = kind && side && line != null ? "open" : "unparseable";
  return {
    tip: {
      id,
      source,
      tipster_key,
      tipster_name,
      posted_at,
      text,
      url,
      match_key,
      match_a,
      match_b,
      start_utc: start_utc && !Number.isNaN(Date.parse(start_utc)) ? start_utc : null,
      kind,
      side,
      line,
      player_id: pick?.pid || pick?.player_id || body?.player_id || null,
      player_name: String(pick?.player_name || body?.player_name || "").slice(0, 120),
      stat: String(pick?.stat || "").slice(0, 40),
      team: String(pick?.team || "").slice(0, 120),
      inn: Number.isFinite(Number(pick?.inn)) ? Number(pick.inn) : 0,
      market: String(pick?.market || "").slice(0, 120),
      odds: pick?.odds != null && Number.isFinite(Number(pick.odds)) ? Number(pick.odds) : (body?.odds != null && Number.isFinite(Number(body.odds)) ? Number(body.odds) : null),
      status,
    },
  };
}
