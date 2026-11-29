/**
 * Deterministic tip text → structured pick. No LLM. Unparseable returns null (caller skips / stores unparseable).
 * Recognises prop/fancy lines, back/lay, units (default 1; lay units = liability), and post intent
 * (tip | result_update | commentary) so personal wins without a prior tip are not tracked.
 */

const STAT_MAP = {
  run: "runs", runs: "runs",
  wicket: "wickets", wickets: "wickets", wkt: "wickets", wkts: "wickets",
  four: "fours", fours: "fours", "4s": "fours", "4": "fours",
  six: "sixes", sixes: "sixes", "6s": "sixes", "6": "sixes",
  catch: "catches", catches: "catches", caught: "catches",
  stump: "stumpings", stumping: "stumpings", stumpings: "stumpings",
};

const WORD_NUM = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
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

/** "one point fifty" / "1 point 5" → 1.5 */
export function parseOddsWords(raw) {
  const t = String(raw || "").toLowerCase();
  const m = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s*point\s*(fifty|five|zero|\d{1,2})\b/.exec(t);
  if (!m) return null;
  const whole = WORD_NUM[m[1]] != null ? WORD_NUM[m[1]] : Number(m[1]);
  let frac = m[2];
  if (frac === "fifty" || frac === "five") frac = "5";
  if (frac === "zero") frac = "0";
  const n = Number(`${whole}.${frac}`);
  return Number.isFinite(n) && n >= 1.01 ? n : null;
}

function extractOdds(raw) {
  const words = parseOddsWords(raw);
  if (words != null) return words;
  const oddsM = /(?:@|at|odds)\s*(\d+(?:\.\d+)?)/i.exec(raw);
  const oddsN = oddsM ? Number(oddsM[1]) : NaN;
  return Number.isFinite(oddsN) && oddsN >= 1.01 ? oddsN : undefined;
}

function extractAction(raw) {
  if (/\b(laying|lays|lay)\b/i.test(raw)) return "lay";
  if (/\b(backing|backs|back)\b/i.test(raw)) return "back";
  return "back";
}

/**
 * Stake/liability size. "5u", "5 units", "5 points" (size), "lay 5 at". Default 1.
 * Avoid treating the odds number as units when it follows @ / at / odds.
 */
function extractUnits(raw) {
  const t = String(raw || "");
  const patterns = [
    /\b(\d+(?:\.\d+)?)\s*(?:units?|u)\b/i,
    /\b(\d+(?:\.\d+)?)\s*points?\b/i,
    /\b(?:lay|lays|laying|back|backs|backing)\s+(\d+(?:\.\d+)?)\b/i,
    /\b(\d+(?:\.\d+)?)\s*(?:unit|u)\s+(?:lay|back|at|@)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 1000) continue;
    // Skip if this number is clearly the odds (e.g. "@ 1.50" captured wrongly).
    const around = t.slice(Math.max(0, m.index - 8), m.index + m[0].length + 8);
    if (/(?:@|odds)\s*\d/i.test(around) && n < 5 && String(m[1]).includes(".")) continue;
    return Math.round(n * 10000) / 10000;
  }
  const wordU = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:units?|u|points?)\b/i.exec(t);
  if (wordU && WORD_NUM[wordU[1].toLowerCase()] != null) return WORD_NUM[wordU[1].toLowerCase()];
  return 1;
}

const RESULTISH = /\b(won|wins|winning|lost|loss|lose|losing|done|booked|cashed?\s*out|green(?:ed|ing)?\s*up|profit|personally|my\s+pnl|banked)\b/i;
const GREENISH = /\b(green(?:ed|ing)?\s*up|cash(?:ed|ing)?\s*out|reduce(?:d|s)?\s+(?:stake|liability|units?)|hedge(?:d|s)?)\b/i;

/**
 * Classify post: tip (track), result_update (settle/patch existing only), commentary (skip).
 * @param {string} raw
 * @param {object|null} pick
 */
export function classifyTipIntent(raw, pick) {
  const t = String(raw || "");
  const hasPick = !!(pick && pick.kind && pick.side != null && pick.line != null);
  if (hasPick && !RESULTISH.test(t)) return "tip";
  if (hasPick && RESULTISH.test(t) && /\b(over|under|lay|back|@|odds)\b/i.test(t)) return "tip";
  if (GREENISH.test(t) && hasPick) return "result_update";
  if (RESULTISH.test(t) && !hasPick) return "commentary";
  if (hasPick) return "tip";
  return "commentary";
}

/**
 * @param {string} text
 * @returns {null | object}
 */
export function parseTipText(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return null;

  const vs = /\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+v(?:s\.?|ersus)?\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b/i.exec(raw);
  const match_a = vs ? cleanName(vs[1]) : undefined;
  const match_b = vs ? cleanName(vs[2]) : undefined;

  // Missing odds → default 1.85 (tipster posts often omit price).
  const oddsOk = extractOdds(raw) ?? 1.85;
  const action = extractAction(raw);
  const units = extractUnits(raw);
  const matchBits = match_a && match_b ? { match_a, match_b } : {};
  const stakeBits = {
    action,
    units,
    odds: oddsOk,
    ...(action === "lay" ? { liability_u: units } : {}),
  };

  const prop = /([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)(?:\s+\b(runs?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?/i.exec(raw);
  let pick = null;
  if (prop) {
    const side = normSide(prop[2]);
    const line = Number(prop[3]);
    const hasStat = !!prop[4];
    const player_name = cleanName(prop[1]);
    const fancyName = /\b(total|team|innings|fancy|session|overs?)\b/i.test(player_name);
    if (side && Number.isFinite(line) && player_name && !fancyName) {
      if (!hasStat && line >= 50) {
        pick = { kind: "fancy", side, line, team: player_name, market: player_name, ...stakeBits, ...matchBits };
      } else {
        pick = { kind: "prop", side, line, player_name, stat: normStat(prop[4]) || "runs", ...stakeBits, ...matchBits };
      }
    }
  }

  if (!pick) {
    const fancy = /\b(?:total|team\s*runs?|innings|fancy|session)\b\s+(?:([A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+)?\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)/i.exec(raw);
    if (fancy) {
      const side = normSide(fancy[2]);
      const line = Number(fancy[3]);
      const team = cleanName(fancy[1] || "");
      if (side && Number.isFinite(line)) {
        const teamOk = team && !/^(total|innings|fancy|session|team)$/i.test(team) ? team : "";
        pick = {
          kind: "fancy",
          side,
          line,
          team: teamOk,
          market: teamOk || "total",
          ...stakeBits,
          ...matchBits,
        };
      }
    }
  }

  // Lay/back without over/under line still gets stake bits for greening patches (no kind).
  const intent = classifyTipIntent(raw, pick);
  if (!pick) {
    // Only tag result/green chatter; plain chat stays null (poller skips either way).
    if (intent === "result_update" || (intent === "commentary" && RESULTISH.test(raw))) {
      return { intent, action, units, odds: oddsOk, ...(action === "lay" ? { liability_u: units } : {}), ...matchBits };
    }
    return null;
  }
  return { ...pick, intent };
}

export function tipIdTelegram(chatKey, msgId) {
  return `tg:${String(chatKey)}:${String(msgId)}`;
}

export function tipIdTwitter(statusId) {
  return `x:${String(statusId)}`;
}
