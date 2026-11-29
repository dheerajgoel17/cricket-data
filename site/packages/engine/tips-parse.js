/**
 * Deterministic tip text → structured pick. No LLM. Unparseable returns null (caller stores status unparseable).
 * Recognises common tipster phrasing: "Player Over 24.5 runs @ 1.85", "IND total under 165.5", "Kohli o 30.5".
 */

const STAT_MAP = {
  run: "runs", runs: "runs",
  wicket: "wickets", wickets: "wickets", wkt: "wickets", wkts: "wickets",
  four: "fours", fours: "fours", "4s": "fours", "4": "fours",
  six: "sixes", sixes: "sixes", "6s": "sixes", "6": "sixes",
  catch: "catches", catches: "catches", caught: "catches",
  stump: "stumpings", stumping: "stumpings", stumpings: "stumpings",
};

function normSide(s) {
  const t = String(s || "").toLowerCase();
  if (t === "o" || t === "over") return "over";
  if (t === "u" || t === "under") return "under";
  return null;
}

function normStat(s) {
  if (!s) return null;
  const raw = String(s).toLowerCase();
  return STAT_MAP[raw] || null;
}

function cleanName(s) {
  return String(s || "").replace(/\s+/g, " ").replace(/^[\s:.\-–—]+|[\s:.\-–—]+$/g, "").trim();
}

/**
 * @param {string} text
 * @returns {null | { kind: "prop"|"fancy", side: "over"|"under", line: number, odds?: number, player_name?: string, stat?: string, team?: string, market?: string, match_a?: string, match_b?: string }}
 */
export function parseTipText(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;

  const vs = /\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+v(?:s\.?|ersus)?\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b/i.exec(raw);
  const match_a = vs ? cleanName(vs[1]) : undefined;
  const match_b = vs ? cleanName(vs[2]) : undefined;

  const oddsM = /(?:@|at)\s*(\d+(?:\.\d+)?)/i.exec(raw);
  const oddsN = oddsM ? Number(oddsM[1]) : NaN;
  const oddsOk = Number.isFinite(oddsN) && oddsN >= 1.01 ? oddsN : undefined;
  const matchBits = match_a && match_b ? { match_a, match_b } : {};
  const oddsBits = oddsOk != null ? { odds: oddsOk } : {};

  // Prop: "Virat Kohli Over 24.5 runs" / "Kohli o 30.5"
  // Without an explicit stat, lines ≥ 50 are treated as team/match totals (fancy), not player props.
  const prop = /([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)(?:\s+\b(runs?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?/i.exec(raw);
  if (prop) {
    const side = normSide(prop[2]);
    const line = Number(prop[3]);
    const hasStat = !!prop[4];
    const player_name = cleanName(prop[1]);
    const fancyName = /\b(total|team|innings|fancy|session|overs?)\b/i.test(player_name);
    if (side && Number.isFinite(line) && player_name && !fancyName) {
      if (!hasStat && line >= 50) {
        return { kind: "fancy", side, line, team: player_name, market: player_name, ...oddsBits, ...matchBits };
      }
      return { kind: "prop", side, line, player_name, stat: normStat(prop[4]) || "runs", ...oddsBits, ...matchBits };
    }
  }

  // Fancy: "total over 320.5" / explicit fancy hints
  const fancy = /\b(?:total|team\s*runs?|innings|fancy|session)\b\s+(?:([A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+)?\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)/i.exec(raw);
  if (fancy) {
    const side = normSide(fancy[2]);
    const line = Number(fancy[3]);
    const team = cleanName(fancy[1] || "");
    if (side && Number.isFinite(line)) {
      const teamOk = team && !/^(total|innings|fancy|session|team)$/i.test(team) ? team : "";
      return {
        kind: "fancy",
        side,
        line,
        team: teamOk,
        market: teamOk || "total",
        ...oddsBits,
        ...matchBits,
      };
    }
  }

  return null;
}

export function tipIdTelegram(chatKey, msgId) {
  return `tg:${String(chatKey)}:${String(msgId)}`;
}

export function tipIdTwitter(statusId) {
  return `x:${String(statusId)}`;
}
