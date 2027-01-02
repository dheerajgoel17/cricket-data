/**
 * Deterministic tip text → structured pick. No LLM. Unparseable returns null (caller skips / stores unparseable).
 * Recognises prop/fancy lines, back/lay, units (default 1; lay units = liability), and post intent
 * (tip | result_update | commentary) so personal wins without a prior tip are not tracked.
 */
import { tipsterSetting } from "./tipster-settings.js";

const STAT_MAP = {
  run: "runs", runs: "runs",
  wicket: "wickets", wickets: "wickets", wkt: "wickets", wkts: "wickets",
  four: "fours", fours: "fours", "4s": "fours", "4": "fours",
  six: "sixes", sixes: "sixes", "6s": "sixes", "6": "sixes",
  ball: "balls", balls: "balls",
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
  const m = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s*point\s*(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -]+(one|two|three|four|five|six|seven|eight|nine))?|(zero|one|two|three|four|five|six|seven|eight|nine|\d{1,2}))\b/.exec(t);
  if (!m) return null;
  const whole = WORD_NUM[m[1]] != null ? WORD_NUM[m[1]] : Number(m[1]);
  const frac = m[2] ? WORD_NUM[m[2]] + (WORD_NUM[m[3]] || 0) : WORD_NUM[m[4]] ?? m[4];
  const n = Number(`${whole}.${frac}`);
  return Number.isFinite(n) && n >= 1.01 ? n : null;
}

/** A rate in paisa is the profit on one unit: "75 paisa" is decimal 1.75, never 75. */
function paisaOdds(raw) {
  const m = /(?<![\d.])(\d{1,3})\s*(?:paisa|paise)\b/i.exec(String(raw || ""));
  return m && Number(m[1]) ? (100 + Number(m[1])) / 100 : null;
}

export function extractOdds(raw) {
  raw = String(raw || "").replace(/https?:\/\/\S+|#\w+/gi, "");
  const paisa = paisaOdds(raw);
  if (paisa != null) return paisa;
  const words = parseOddsWords(raw);
  if (words != null) return words;
  if (/(?:@\s*|\bat\s+|\bodds\s*:?\s*)evens?\b/i.test(raw)) return 2;
  const oddsM = /(?:@\s*|\bat\s+|\bodds\s*:?\s*)(\d+(?:\.\d+)?)(?!\w|[.\/]\d)/i.exec(raw);
  const oddsN = oddsM ? Number(oddsM[1]) : NaN;
  return Number.isFinite(oddsN) && oddsN >= 1.01 ? oddsN : undefined;
}

const EXCHANGE_WORDS = ["yes", "no", "not"];

/** Exchange Yes/No at N: Yes wins on N or more (over N-0.5), No on N-1 or fewer (under N-0.5). */
function half(sideWord, line) {
  return EXCHANGE_WORDS.includes(String(sideWord).toLowerCase()) && Number.isInteger(line) ? line - 0.5 : line;
}

function extractAction(raw) {
  if (/\b(laying|lays|laid|lay)\b/i.test(raw)) return "lay";
  if (/\b(backing|backs|back)\b/i.test(raw)) return "back";
  return "back";
}

/**
 * Stake/liability size. "5u", "5 units", "5 points" (size), "lay 5 at". Default 1.
 * Avoid treating the odds number as units when it follows @ / at / odds.
 */
const UNIT_AMOUNT = 10000;
const NUM = "\\d{1,3}(?:,\\d{2,3})+|\\d{4,7}";
const AMOUNT = new RegExp(
  `(?:(?:₹|\\brs\\.?|\\binr)\\s*(?<a>${NUM})\\b)|(?:\\b(?<b>${NUM})\\s*(?:₹|/-|\\brs\\b|\\binr\\b))|(?:\\b(?:stake|amount|bet|invest\\w*)\\s*[:\\-]?\\s*(?<c>${NUM})\\b)`, "i");

// "Low" is sizing only in a stake instruction, not in match commentary.
const LOW_STAKE = /(?:^\W*(?:low[ \t]+stakes?|(?:take|taking)[ \t]+(?:\d+(?:\.\d+)?[ \t]+)?low(?:[ \t]+here)?(?:[ \t]+also)?)|\b(?:over|under|yes|not|no)[ \t]+\d+(?:\.\d+)?[ \t]+low(?:[ \t]+stakes?)?)[ \t]*[!.]*[ \t]*$/i;

// Sizing said in words; the same list as the Python reader (tests/fixtures/stake_cases.json runs both).
const STAKE_WORDS = { "very small": 0.2, tiny: 0.2, small: 0.5, big: 2, double: 2, heavy: 2 };
const STAKE_NOUN = /(?:\b(very\s+small|tiny|small|big|double|heavy)\s+(?:stakes?|bets?|plays?|limit|units?|one|position|entry)\b|(?:^|\s)(very\s+small|small|big|double)\s*[!.]*\s*$)/i;
const TINY = /\b(?:play|take|bet|lena|khelna)\s+(?:very\s+small|tiny)\b|^\W*(?:very\s+small|tiny)(?:\s+(?:here|one|stakes?))?\W*$/im;
const SMALL = new RegExp(
  "\\bkam\\s+se\\s+(?:lena|le\\b|khelna|khelo|lagana)|\\bkam\\s+se\\W*$" +
  "|\\bbada\\s+(?:mat|na|nahi)\\s+(?:khelna|khelo|lena|lagana|lagao)" +
  "|\\b(?:don'?t|do\\s+not|not)\\s+(?:play|go|bet)\\s+(?:very\\s+)?(?:big|heavy|high)\\b" +
  "|\\bplay(?:ing)?\\s+(?:it\\s+)?(?:with\\s+(?:less|small)|less|small|lite|light)\\b(?!\\s+(?:than|runs?|overs?|wickets?|boundar))" +
  "|\\btake\\s+(?:it\\s+)?(?:with\\s+)?(?:less|small)\\s+(?:here|stakes?|amount)\\b" +
  "|\\bwith\\s+(?:less|small|low)\\s+(?:stakes?|amount)\\b|\\b(?:less\\s+stakes?|stake\\s+(?:less|small))\\b" +
  "|\\b(?:lena|lagana|khelna)\\s+small\\b|\\bsmall\\s+(?:lena|khelna|lagana)\\b", "im");
const STAKE_LINE = /^\W*(small|big|heavy|double)(?:\s+(?:here|one|stakes?))?\W*$/im;
const GOING_BIG = /\b(?:go|going)\s+(?:big|heavy)\s+(?:here|on\s+(?:this|it))\b|^\W*(?:go|going)\s+(?:big|heavy)\W*$/im;
const MORE_UNITS = /^\W*(?:add(?:ing)?\s+)?(\d(?:\.\d+)?)\s+more(?:\s+here)?\W*$/im; // "0.5 More": that much again on the position
const MAX_AMOUNT_UNITS = 10; // a bigger figure on a post is a balance or a return on a slip, not a stake

function extractUnits(raw, stakeText = raw) {
  const t = String(raw || "");
  const patterns = [
    /\b(\d+(?:\.\d+)?)\s*(?:units?|u)\b/i,
    /\b(\d+(?:\.\d+)?)\s+stake[sa]?\b/i,
    /\b(\d+(?:\.\d+)?)\s*points?\b/i,
    /\b(?:lay|lays|laid|laying|back|backs|backing)\s+(\d+(?:\.\d+)?)\b/i,
    /\b(\d+(?:\.\d+)?)\s*(?:unit|u)\s+(?:lay|back|at|@)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 1000) continue;
    // Skip if this number is clearly the odds (e.g. "@ 1.50" captured wrongly).
    const numberAt = m.index + m[0].indexOf(m[1]);
    const beforeNumber = t.slice(Math.max(0, numberAt - 12), numberAt);
    if (/(?:@|\bodds)\s*$/i.test(beforeNumber) && n < 5 && String(m[1]).includes(".")) continue;
    return Math.round(n * 10000) / 10000;
  }
  const lines = String(stakeText);
  const more = MORE_UNITS.exec(lines);
  if (more && Number(more[1]) > 0 && Number(more[1]) <= 5) return Number(more[1]);
  const amount = AMOUNT.exec(t)?.groups;
  if (amount) {  // 1 unit is 10,000, so 12,500 is 1.25 units
    const value = Number((amount.a || amount.b || amount.c).replace(/,/g, "")) / UNIT_AMOUNT;
    const season = amount.c && /^(?:19|20)\d{2}$/.test(amount.c); // "Bbl bet 2026" is the season, not 0.2026 units
    if (value > 0 && value <= MAX_AMOUNT_UNITS && !season) return Math.round(value * 10000) / 10000;
  }
  if (/\bhalf\s+stakes?\b/i.test(t)) return 0.5;
  const wordU = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:full\s+)?(?:units?|u|points?|stakes?)\b/i.exec(t);
  if (wordU && WORD_NUM[wordU[1].toLowerCase()] != null) return WORD_NUM[wordU[1].toLowerCase()];
  if (TINY.test(lines)) return 0.2;
  if (SMALL.test(lines)) return 0.5; // before the size words, so "don't go big" is not read as big
  const noun = STAKE_NOUN.exec(t.replace(/\s+/g, " "));
  if (noun) return STAKE_WORDS[(noun[1] || noun[2]).toLowerCase().replace(/\s+/g, " ")];
  const alone = STAKE_LINE.exec(lines);
  if (alone) return STAKE_WORDS[alone[1].toLowerCase()];
  if (GOING_BIG.test(lines)) return 2;
  if (lines.split(/\r?\n/).some((line) => LOW_STAKE.test(line))) return 0.5;
  return 1;
}

const RESULTISH = /\b(won|wins|winning|lost|loss|lose|losing|done|booked|cashed?\s*out|green(?:ed|ing)?\s*up|profit|personally|my\s+pnl|banked)\b/i;
const CASHOUT = /\b(?:green(?:ed|ing)?(?:\s+(?:up|out|both\s+sides?)|(?=\s+(?:at|@|odds)))|cash(?:ed|ing)?[ -]?out|red(?:ded|ding)?\s+out|(?:full\s+)?exit(?:ed|ing)?(?:\s+(?:(?:the|my|our)\s+)?position\b|(?=\s+(?:at|@|odds)))|squar(?:e|ed|ing)[ -]+off|book(?:ed|ing)?\s+(?:(?:profit\s+)?(?:on\s+)?both\s+sides?|(?:profit|loss)(?=\s+(?:at|@|odds))))\b/i;
const ADJUSTMENT = /\b(?:partial(?:ly)?\s+(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|exit(?:ed|ing)?)|(?:book(?:ed|ing)?|hedg(?:e|ed|ing)|cover(?:ed|ing)?)\s+half|(?:cut|reduce[ds]?|trim(?:med|ming)?)\s+(?:the\s+)?(?:stake|exposure|liability)|(?:add(?:ed|ing)?|top(?:ped|ping)?\s+up)\s+\d+(?:\.\d+)?\s*(?:u|units?|points?)\b)/i;

const PLANNED_EXIT = /\b(?:will|would|plan to|looking to|look to|want to)\s+(?:look to\s+)?(?:green|exit|cash|hedge)\b/i;
const NEGATED_EXIT = /\b(?:no point|not worth|not going to|won'?t|don'?t|do not|never|will not)\s+(?:in\s+)?(?:green|cash|exit|hedge|book)/i;
const LIABILITY_OFF = /\b(?:all liability off|no liability left|free[ -]?roll)\b/i;

function tipCaption(text) {
  return String(text || "").split(/\n\s*(?:available at\b|#)/i, 1)[0];
}

const LOSS_REMOVED = /^loss removed\s+(?<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+(?:(?:at|@)\s*)?(?<odds>\d+\.\d+)\s*[!.✅\uFE0F]*$/i;
const LOSS_REMOVED_CONDITION = /\b(?:if|when|once|could|might|not|or|target|maybe)\b/i;

/** Announced loss-only hedge, never an equal-profit exit quote. */
export function lossRemoval(text) {
  const m = LOSS_REMOVED.exec(tipCaption(text).trim().split("\n", 1)[0].trim())?.groups;
  if (!m || LOSS_REMOVED_CONDITION.test(m.team)) return null;
  const odds = extractOdds(`@ ${m.odds}`);
  return odds != null ? { team: m.team, odds } : null;
}

export function isPositionUpdate(text) {
  const caption = tipCaption(text);
  return Boolean(lossRemoval(text)) || (!PLANNED_EXIT.test(caption) && !NEGATED_EXIT.test(caption) && (CASHOUT.test(caption) || ADJUSTMENT.test(caption) || LIABILITY_OFF.test(caption)));
}

const PROFIT_SHIFT = /^\W*shift(?:ed|ing)?\s+(?:all\s+(?:the\s+)?)?profits?\s+(?:on|to)\s+(?<team>[A-Za-z][A-Za-z0-9 .&'-]{0,40}?)\s+(?:at|@)\s*(?<odds>\d+(?:\.\d+)?)\b/i;

/** "Shifted all profits on ENG A at 2.4": a new, risk-free back of that team, staked with what the earlier trade made. */
export function profitShift(text) {
  const g = PROFIT_SHIFT.exec(tipCaption(text).split("\n", 1)[0])?.groups;
  const odds = g ? Number(g.odds) : NaN;
  return g && odds >= 1.01 ? { team: cleanName(g.team), odds } : null;
}

export function cashoutOdds(text) {
  const raw = tipCaption(text);
  if (PLANNED_EXIT.test(raw) || LIABILITY_OFF.test(raw) || ADJUSTMENT.test(raw)) return null;
  const m = CASHOUT.exec(raw);
  if (!m) return null;
  // Hedging words veto the line that names the exit, not the chatter under it ("One wkt here could ...").
  const line = raw.slice(raw.lastIndexOf("\n", m.index) + 1).split("\n", 1)[0];
  if (/\b(?:partial(?:ly)?|half|if|when|once|target|can|could|might|avoid|never|wait|not)\b|%|don't/i.test(line)) return null;
  const quote = raw.slice(m.index + m[0].length).replace(/^\s*(?:now\s+)?(?:at\s*|@\s*|odds\s+)?/i, "");
  const price = /^(\d+\.\d+)\b/.exec(quote);
  if (price && !/^\s*(?:(?:or|to)\b|[-–/])/i.test(quote.slice(price[0].length))) {
    return extractOdds(`@ ${price[1]}`) ?? null;
  }
  // Only the exit's own line can name the side: a quoted pick under it ("NZ Backed @ 2.15") is not the exit price.
  const own = raw.slice(m.index + m[0].length).split("\n", 1)[0].replace(/^[ \t]*(?:now\s+)?(?:at\s*|@\s*|odds\s+)?/i, "");
  const named = NAMED_EXIT.exec(own);
  if (named && !/^\s*(?:(?:or|to)\b|[-–/])/i.test(own.slice(named[0].length))) {
    return extractOdds(`@ ${named.groups.odds}`) ?? null;
  }
  return /^(?:[a-z]+|\d+)\s+point\s+/i.test(quote) ? parseOddsWords(quote) : null;
}

// "Green out Stars 1.12": the side named before its price, on the exit's own line.
const NAMED_EXIT = /^(?:on\s+)?(?<team>(?!(?:at|odds|now|or|to|and|here|it|this)\b)[A-Za-z][A-Za-z.'&-]*(?:\s+[A-Za-z][A-Za-z.'&-]*){0,3}?)\s+(?:at\s*|@\s*)?(?<odds>\d+\.\d+)\b/i;

/** The side an exit was taken on: "green up at 1.28 ANDHRA" or "Green out Stars 1.12". */
export function exitSelection(text) {
  const first = tipCaption(text).split("\n", 1)[0];
  const after = /(?:\bat\b|@)\s*\d+\.\d+\s+([A-Za-z0-9][A-Za-z0-9 .'-]*)/i.exec(first);
  if (after) return after[1].trim().replace(/\s+(?:boys|lads|guys|team|side)$/i, "");
  const m = CASHOUT.exec(first);
  if (!m) return null;
  const named = NAMED_EXIT.exec(first.slice(m.index + m[0].length).replace(/^\s*(?:now\s+)?/i, ""));
  return named ? named.groups.team.trim() : null;
}

const RECAP = /\b(?:cash(?:ed|out|\s+out)\b|green(?:ed|ing)?\s+up|my\s+pnl|done\s*(?:&|and)\s*dusted|(?:easy|easiest|another|session|big)\s+win|(?:won(?!['’]t\b|\s+in\s+\d+\s+out\s+of\b)|lost|booked|banked)\b|personally|what you guys (?:done|did)|you beauty|streak broken|good on (?:ya|you|u),? (?:lads|boys|guys))\b/i;
const SLIP = /\b(?:P&L|potential win\s+\d|select match:\s*all|show details|stakes[ \t]+(?:total|\d+)|\d{1,2} [a-z]{3} \d{4},? \d{1,2}:\d{2}\s+(?:open|won|lost))\b/i;
const CONDITIONAL_ENTRY = /^[^A-Za-z0-9]*(?:will|may|might|would|plan to|looking to)\s+(?:back|lay)\b/i;

/**
 * Classify post: tip (track), result_update (settle/patch existing only), commentary (skip).
 * @param {string} raw
 * @param {object|null} pick
 */
const RESULT_MARK = /[❌✅🏆]/u;

/** A reaction to an earlier pick ("Winner From Adelaide 😍✅🏆", "Horrible ❌") followed by that pick: the first line carries a result mark and no play of its own. */
export function isRecapPost(text) {
  const lines = String(text || "").split("\n").map((l) => l.trim()).filter((l) => l && !/^(?:[#@]\S+\s*)+$/.test(l));
  return lines.length >= 2 && RESULT_MARK.test(lines[0]) && !/\d/.test(lines[0]);
}

export function classifyTipIntent(raw, pick) {
  const t = String(raw || "");
  const hasPick = !!(pick && pick.kind && pick.side != null && pick.line != null);
  if (!hasPick || CONDITIONAL_ENTRY.test(t)) return "commentary";
  const caption = tipCaption(t);
  if (/^[^\n]{1,80}\bpinned\s+«/i.test(caption) ||
      /^\W*(?:void(?:ed)?(?!\s+if\b)|straight\s+loss|loss(?!\s+remov)(?=[^\n]*\d)|(?:easily\s+)?done(?=\s*[✅❌])|settled\s+(?:won|lost|void))\b/i.test(t) || isRecapPost(t) || CASHOUT.test(caption) || ADJUSTMENT.test(caption) || RECAP.test(caption) || SLIP.test(caption)) return "result_update";
  return "tip";
}

/**
 * @param {string} text
 * @returns {null | object}
 */
const DAY_HEAD = /^(?:total\s+)?(?:day\s*([1-5])|([1-5])(?:st|nd|rd|th)\s+day|(first|second|third|fourth|fifth)\s+day)\s*(?:total\s+)?(?:match\s+)?runs?$/i;
const DAY_WORDS = ["first", "second", "third", "fourth", "fifth"];

/** A Test's day total: the market on one line ("Total 1st Day Runs"), the quote on the next ("295 Runs Not"). Mirrors tips_parse.day_total. */
function dayTotal(lines) {
  for (let i = 0; i + 1 < lines.length; i++) {
    const h = DAY_HEAD.exec(lines[i]);
    const q = h && /^(\d{2,3}(?:\.\d+)?)\s*(?:runs?\s+)?(yes|not|no|over|under)\b[^A-Za-z0-9]*$/i.exec(lines[i + 1]);
    if (q) return { market: `day_${h[1] || h[2] || DAY_WORDS.indexOf(h[3].toLowerCase()) + 1}_runs`, line: Number(q[1]), side: q[2].toLowerCase() };
  }
  return null;
}

// THE BOSS whole-number team run lines ("{team} over N"); other tipsters / decimal totals stay as posted.
// Only when the words name a side: a market ("Total runs over 160") or a player ("Kohli over 100") stays as posted.
// Same word lists as tips_parse._BOSS_SIDE_WORDS / _BOSS_MARKET_WORDS (tests/value_bets/test_tips_boss_runline.py).
const BOSS_SIDE_WORDS = new Set(`
india pakistan australia england africa southafrica zealand newzealand lanka srilanka bangladesh afghanistan indies westindies
ireland zimbabwe scotland netherlands nepal oman uae usa canada namibia kuwait kong hongkong uganda png qatar bahrain singapore
malaysia italy germany jersey ind pak aus eng sa nz sl ban afg wi ire zim
women w xi a u19 club cc team
kings royals capitals titans giants strikers stars heat thunder sixers scorchers hurricanes renegades super riders knights knight
warriors tigers lions eagles panthers emirates indians sunrisers challengers qalandars zalmi united sultans gladiators invincibles
spirit rockets fire phoenix originals brave superchargers vipers bulls falcons patriots tallawahs
melbourne sydney perth adelaide brisbane hobart canberra tasmania victoria queensland nsw auckland wellington canterbury otago
northern districts mumbai chennai delhi kolkata punjab rajasthan gujarat lucknow hyderabad bangalore bengaluru karachi lahore
islamabad multan peshawar quetta barbados jamaica trinidad guyana antigua durban paarl pretoria johannesburg joburg dubai sharjah
colombo kandy galle jaffna dambulla dhaka chattogram sylhet rangpur khulna comilla barishal london birmingham manchester leeds
nottingham southampton cardiff surrey essex kent sussex somerset yorkshire lancashire warwickshire hampshire middlesex durham
`.trim().split(/\s+/));
const BOSS_MARKET_WORDS = new Set(`
total totals match innings inning inns runs run over overs wicket wickets wkt wkts four fours six sixes boundary boundaries
partnership first second 1st 2nd powerplay session extras player batter batsman bowler opening fow highest lowest most ducks
maidens wides balls dots century fifty
`.trim().split(/\s+/));
// Same list as tips_parse._DOMESTIC_SIDE_WORDS (tests/value_bets/test_tips_player_line.py).
const DOMESTIC_SIDE_WORDS = new Set(`
karnataka bengal kerala assam odisha bihar baroda goa haryana jharkhand maharashtra saurashtra vidarbha tripura puducherry
pondicherry services railways andhra uttar madhya himachal uttarakhand tamil nadu jammu kashmir sikkim manipur mizoram
meghalaya nagaland arunachal chhattisgarh chandigarh
`.trim().split(/\s+/));
const namesSide = (words) => (words.toLowerCase().match(/[a-z0-9]+/g) || []).some((t) => BOSS_SIDE_WORDS.has(t) || DOMESTIC_SIDE_WORDS.has(t));
const bossSide = (words) => {
  const tokens = words.toLowerCase().match(/[a-z0-9]+/g) || [];
  return !tokens.some((t) => BOSS_MARKET_WORDS.has(t)) && tokens.some((t) => BOSS_SIDE_WORDS.has(t));
};
export function tipMarketText(text, tipsterKey) {
  const raw = String(text || "");
  if (tipsterSetting(tipsterKey, "boundary_rewrite"))
    return raw.replace(/\b(total\s+)boundaries\s+overs?(\s+(?:not|no)\s+\d+(?:\.\d+)?\b)/gi, "$1no-boundary overs$2");
  if (!tipsterSetting(tipsterKey, "terse_runline")) return raw;
  // "<team> over 91 backed in 10 overs": the score after 10 overs, not the whole innings
  const windowed = raw.replace(/^([A-Za-z][A-Za-z0-9 .&'-]{0,40}?)[ \t]+(over|under)[ \t]+(\d{2,3})((?:[ \t]+backed\b[^\n]*?)?)[ \t]+in[ \t]+(\d{1,2})[ \t]*overs?\b([^\n]*)$/gim,
    (all, team, side, line, mid, overs, tail) => bossSide(team) ? `${team} ${overs} Over Runs ${line} ${side.toLowerCase() === "over" ? "Yes" : "No"}${mid}${tail}` : all);
  return windowed.replace(/^([A-Za-z][A-Za-z0-9 .&'-]{0,40}?)[ \t]+(over|under)[ \t]+([1-9]\d{2})([ \t]+backed with[ \t]+\d+(?:\.\d+)?[ \t]+points?)?(?=[ \t]*(?:(?:@|at\b)[ \t]*(?:\d+(?:\.\d+)?|evens?)[ \t]*)?$)/gim,
    (all, team, side, line, stake) => bossSide(team) ? team + " lambi " + line + (side.toLowerCase() === "over" ? " Yes" : " No") + (stake || "") : all);
}

export function parseTipText(text) {
  const out = parseTipFields(text);
  // "Backing Sydney Sixers To Score ...": the verb is not part of the team's name.
  if (out?.team) out.team = out.team.replace(/^(?:backing|backed)\s+(?=\S)/i, "").replace(/(?<=\S)\s+to\s+score$/i, "");
  return out;
}

function parseTipFields(text) {
  if (/\bplayer\s+auction\s+winning\s+bid\b/i.test(String(text || ""))) return null; // auction is never a cricket match prop
  if (CONDITIONAL_ENTRY.test(String(text || ""))) return null;
  const raw = String(text || "").replace(/\s+/g, " ").trim().replace(/^[^A-Za-z0-9]+/, ""); // marker emoji would defeat anchored patterns
  if (!raw) return null;

  const vs = /\b([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+(?:v(?:s\.?|ersus)?|🆚)\s+([A-Za-z][A-Za-z0-9 .&'-]{1,40})\b/i.exec(raw);
  const match_a = vs ? cleanName(vs[1]) : undefined;
  const match_b = vs ? cleanName(vs[2].replace(/\s+(?:\d+(?:st|nd|rd|th)\s+)?(?:odi|t20i?|test|match)\b.*$/i, "")) : undefined;

  // Missing odds → 2.0 for a whole-number Yes / Not / No line (rate 100), else 1.85 (tipster posts often omit price).
  const oddsOk = extractOdds(raw) ?? (/(?<![\d.])\d{2,3}(?![\d.]|,\d)\s*[|:]?\s+(?:yes|not|no|unders?|overs?)\b|\b(?:yes|not|no)\s+\d{2,3}(?![\d.]|,\d)\b/i.test(raw) ? 2.0 : 1.85);
  const action = extractAction(raw);
  const units = extractUnits(raw, text);
  const compact = /\b([A-Z]{2,12}(?:U19)?)(?:vs|v)([A-Z]{2,12}(?:U19)?)\b/.exec(text);
  const matchBits = compact ? { match_a: compact[1], match_b: compact[2] }
    : match_a && match_b ? { match_a, match_b } : {};
  const stakeBits = {
    action,
    units,
    odds: oddsOk,
    ...(action === "lay" ? { liability_u: units } : {}),
  };

  const prop = /([A-Za-z][A-Za-z .'-]{1,40}?)\s+\b(over|under|o|u)\b\s+(\d+(?:\.\d+)?)(?:\s+\b(runs?|balls?|wickets?|wkts?|fours?|4s|sixes?|6s|catches?|stump(?:ing)?s?)\b)?/i.exec(raw);
  let pick = null;
  const lines = String(text).split("\n").map((line) => line.trim().replace(/^[^A-Za-z0-9]+/, "")).filter(Boolean);
  const first = lines[0] || raw;
  const selection = lines.length > 1 && /^pre[ -]?match\s+(?:bets?|beta)\s+for\b/i.test(first) ? lines[1] : first;
  const performance = /^(?<player>[A-Za-z][A-Za-z .'-]{1,40}?)\s+(?:(?:player\s+)?performance|PP)\s+(?<side>yes|not|no|over|under)\s+(?<line>\d+(?:\.\d+)?)\b/i;
  const performanceLineFirst = /^(?<player>[A-Za-z][A-Za-z .'-]{1,40}?)\s+(?:(?:player\s+)?performance|PP)\s+(?<line>\d+(?:\.\d+)?)\s+(?<side>yes|not|no|over|under)\b/i;
  const pp = /^(?<player>[A-Za-z][A-Za-z .'-]{1,40})\s+PP\s+(?<line>\d+(?:\.\d+)?)\s+(?<side>yes|not|no|over|under)\b/i.exec(selection)?.groups
    ?? lines.map((line) => performance.exec(line) ?? performanceLineFirst.exec(line)).find(Boolean)?.groups;
  const high = /^highest\s+runs?\s+in\s+an\s+over\s+(?<line>\d+(?:\.\d+)?)\s+(?<side>yes|not|no|over|under)\b/i.exec(selection)?.groups;
  const runs = /\bstakes?\b/i.test(raw)
    ? /^(?<team>[A-Za-z][A-Za-z .'-]{1,30})\s+(?<line>\d+(?:\.\d+)?)\s+(?<side>yes|not|no|overs?|unders?)\s*[!✅]*$/i.exec(first)?.groups : null;
  const opening = lines.map((line) =>
    /^(?:the\s+)?(?:1st|first)\s+over\s+runs?\s+in\s+both\s+(?:the\s+)?innings\s*[:–—-]?\s+(?<side>over|under)\s+(?<line>\d+(?:\.\d+)?)(?![\d.,])\b/i.exec(line)
  ).find(Boolean)?.groups;
  if (opening) {
    pick = { kind: "fancy", team: "", market: "match_total_first_over_runs", inn: 0,
      side: opening.side.toLowerCase(), line: Number(opening.line), ...stakeBits, ...matchBits };
  }
  const day = dayTotal(lines);
  if (!pick && day) {
    pick = { kind: "fancy", team: "", market: day.market, inn: 0, side: ["yes", "over"].includes(day.side) ? "over" : "under",
      line: half(day.side, day.line), ...stakeBits, ...(["yes", "no", "not"].includes(day.side) && !/@|\bodds\b/i.test(raw) ? { odds: 2 } : {}), ...matchBits };
  }
  const quote = pp || high || runs;
  if (!pick && quote) {
    pick = { kind: pp ? "prop" : "fancy", side: ["yes", "over", "overs"].includes(quote.side.toLowerCase()) ? "over" : "under",
      line: half(quote.side, Number(quote.line)), ...stakeBits, ...matchBits,
      ...(pp ? { player_name: cleanName(pp.player), stat: "points" }
        : { team: runs ? cleanName(runs.team) : "", market: runs ? "team_total_runs" : "match_total_highest_over", inn: 0 }) };
  }
  const runline = /^(?:(?<team>[A-Za-z][A-Za-z0-9 .&'-]{0,35}?)\s+)?(?<market>lambi|first innings total)\s+(?<line>\d+(?:\.\d+)?)\s*[|:]?\s+(?<side>yes|no|not|over|under)\b/i.exec(raw)?.groups;
  if (!pick && runline) {
    const side = runline.side.toLowerCase();
    const evidence = !runline.team && runline.market.toLowerCase() === "lambi"
      ? /^Image market:\s*(first|second) innings - ([A-Za-z][A-Za-z .'-]{0,45}) total\s*$/im.exec(text) : null;
    const team = cleanName(runline.team ?? evidence?.[2] ?? "");
    const market = runline.market.toLowerCase() === "first innings total"
      ? (/\bpremium\b/i.test(raw) ? "first_innings_runs_premium" : "first_innings_runs")
      : team ? "team_total_runs" : "runline";
    pick = { kind: "fancy", team, market, inn: evidence ? (evidence[1].toLowerCase() === "first" ? 1 : 2) : 0,
      side: ["yes", "over"].includes(side) ? "over" : "under",
      line: half(side, Number(runline.line)), ...stakeBits, ...matchBits };
  }
  const labelledPattern = /^(?<team>[A-Za-z][A-Za-z .&'-]{0,45}?(?:\s+U19)?)\s+(?:(?<inn>[12])(?:st|nd)\s+inn(?:s|ings)?\s+)?(?:(?<overs>\d{1,2})\s*(?:over|ov)s?(?:\s+(?:runs?|total))?|(?:team\s+(?:total\s+)?|total\s+)(?<stat>runs|fours|sixes)|innings\s+total|(?<inn2>[12])(?:st|nd)\s+inn(?:s|ings)?\s+runs?)\s*[:–—-]?\s*(?:(?<side>over|under|yes|not|no|o|u)\s+(?<line>\d+(?:\.\d+)?)|(?<exchangeLine>\d+(?:\.\d+)?)\s+(?<exchangeSide>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])/i;
  const labelled = (lines.map((ln) => labelledPattern.exec(ln)).find(Boolean) ?? labelledPattern.exec(raw))?.groups;
  if (!pick && labelled && !/\b(?:vs?\.?|versus)\s/i.test(labelled.team) && !/^(?:total|match)\b/i.test(labelled.team)) {
    const overs = Number(labelled.overs || 0);
    const side = (labelled.side ?? labelled.exchangeSide).toLowerCase();
    pick = {
      kind: "fancy", team: cleanName(labelled.team),
      market: overs ? `overs_${overs}` : `team_total_${(labelled.stat || "runs").toLowerCase()}`,
      inn: Number(labelled.inn || labelled.inn2 || 0),
      side: ["over", "o", "yes"].includes(side) ? "over" : "under",
      line: half(side, Number(labelled.line ?? labelled.exchangeLine)),
      ...stakeBits, ...matchBits,
    };
  }
  const scored = /^(?:backed|laid)\s+(?<team>[A-Za-z][A-Za-z .&'-]{0,45}?)\s+to\s+score\s+(?<line>\d+(?:\.\d+)?)\s+(?<side>yes|not|no|over|under)\s+in\s+(?<overs>\d{1,2})\s+overs?(?=$|[\s✅🔻@])/i.exec(raw)?.groups;
  if (!pick && scored) {
    pick = {
      kind: "fancy", team: cleanName(scored.team), market: `overs_${Number(scored.overs)}`, inn: 0,
      side: ["yes", "over"].includes(scored.side.toLowerCase()) ? "over" : "under",
      line: half(scored.side, Number(scored.line)), ...stakeBits, ...matchBits,
    };
  }
  const won = /^(?<sel>draw|[A-Za-z][A-Za-z0-9 .&'-]{0,45}?)\s+(?<act>backed|back|laid|lay)(?:\s+(?:again|more))?\s*(?:(?:@|at\b)\s*)?(?<odds>\d+(?:\.\d+)?|evens?)(?=$|[\s✅🔻#])/i.exec(first)?.groups
    ?? /^(?<act>backed|backing|laid|laying)(?:\s+(?:again|more))?\s+(?<sel>[A-Za-z][A-Za-z0-9 .&'-]{0,45}?)(?:\s+(?:again|more))?\s+(?:(?:@|at\b)\s*)?(?<odds>\d+(?:\.\d+)?|evens?)(?=$|[\s✅🔻#])/i.exec(first)?.groups;
  if (!pick && won && !/\b(?:to\s+score|total|runs?|overs?)\b/i.test(first)) {
    const back = won.act.toLowerCase().startsWith("back");
    const draw = /^draw(?:\s+in\s+[A-Za-z .&'-]+?\s+tests?)?$/i.test(won.sel.trim());
    pick = {
      kind: "fancy", team: draw ? "" : cleanName(won.sel), inn: 0, market: draw ? "match_draw" : "match_winner",
      side: back ? "over" : "under", line: 0.5, ...stakeBits, action: back ? "back" : "lay",
      odds: paisaOdds(raw) ?? extractOdds(`@ ${won.odds}`) ?? 1.85, ...matchBits,
    };
  }
  const free = /\btotal\s+(?:match\s+)?(?:no[- ]boundar(?:y|ies)\s+overs?|boundary[- ]free\s+overs?|overs?\s+without\s+(?:a\s+)?boundar(?:y|ies))\s+(?:(?<side>over|under|yes|no|not)\s+(?<line>\d+(?:\.\d+)?)|(?<xline>\d+(?:\.\d+)?)\s+(?<xside>over|under|yes|no|not))\b/i.exec(raw)?.groups;
  if (!pick && free) {
    const side = (free.side ?? free.xside).toLowerCase();
    pick = { kind: "fancy", team: "", market: "match_total_boundary_free_overs", inn: 0,
      side: ["over", "yes"].includes(side) ? "over" : "under", line: half(side, Number(free.line ?? free.xline)), ...stakeBits, ...matchBits };
  }
  const mtotal = /\b(?:total\s+(?:match\s+)?|match\s+(?:total\s+)?)(?<stat>boundaries|fours|sixes|impact\s+overs|overs)\s*[:–—-]?\s+(?:(?<side>over|under|yes|not|no|o|u)\s+(?<line>\d+(?:\.\d+)?)|(?<xline>\d+(?:\.\d+)?)\s+(?<xside>over|under|yes|not|no|o|u))(?=$|[\s✅🔻@])/i.exec(raw)?.groups ?? /\btotal\s+(?:match\s+)?(?<stat>runs)\s+(?<xline>\d+(?:\.\d+)?)\s+(?<xside>over|under|yes|not|no)\b/i.exec(raw)?.groups;
  if (!pick && mtotal) {
    const mside = (mtotal.side ?? mtotal.xside).toLowerCase();
    pick = {
      kind: "fancy", team: "", market: `match_total_${mtotal.stat.toLowerCase().replace(/\s+/g, "_")}`, inn: 0,
      side: ["over", "o", "yes"].includes(mside) ? "over" : "under",
      line: half(mside, Number(mtotal.line ?? mtotal.xline)), ...stakeBits, ...matchBits,
    };
  }
  const dots = /\b(?:most|highest)\s+dot\s+balls?\s+by\s+(?:a|one|any)\s+bowler\s*[:–—-]?\s+(?:(?<side>over|under|yes|not|no)\s+(?<line>\d+(?:\.\d+)?)|(?<xline>\d+(?:\.\d+)?)\s+(?<xside>over|under|yes|not|no))\b/i.exec(raw)?.groups;
  if (!pick && dots) {
    const side = (dots.side ?? dots.xside).toLowerCase();
    pick = { kind: "fancy", team: "", market: "match_total_bowler_dots", inn: 0, side: ["over", "yes"].includes(side) ? "over" : "under",
      line: half(side, Number(dots.line ?? dots.xline)), ...stakeBits, ...matchBits };
  }
  if (!pick && prop) {
    const side = normSide(prop[2]);
    const line = Number(prop[3]);
    const hasStat = !!prop[4];
    const player_name = cleanName(prop[1]);
    const fancyName = /\b(total|team|innings|fancy|session|overs?)\b/i.test(player_name);
    if (side && Number.isFinite(line) && player_name && !fancyName) {
      // Under 100 with no side word is a batter's runs ("Warner under 58"): no side's full innings is that low (tips_parse._names_side).
      if (!hasStat && line >= 50 && (line >= 100 || namesSide(player_name))) {
        pick = { kind: "fancy", side, line, team: player_name, market: player_name, ...stakeBits, ...matchBits };
      } else {
        const stat = normStat(prop[4]) || "runs";
        const faces = /\s+to\s+face$/i.test(player_name) && (stat === "runs" || stat === "balls");  // "Maddy Green To Face Over 19.5 Balls": the balls she faces
        pick = { kind: "prop", side, line, player_name: faces ? player_name.replace(/\s+to\s+face$/i, "") : player_name,
          stat: faces ? "balls" : stat, ...stakeBits, ...matchBits };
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
  if (pick && (!Number.isFinite(pick.line) || (pick.odds != null && !Number.isFinite(pick.odds)))) pick = null; // a number too large for float is not a line or a price
  const intent = classifyTipIntent(text, pick);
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

export function tipIdSheet(tipsterKey, dayYmd, digest) {
  return `sheet:${String(tipsterKey)}:${String(dayYmd)}:${String(digest)}`;
}


export function isUnpricedExit(text) {
  const first = String(text || "").trim().split("\n", 1)[0];
  return /^\W*(?:fully\s+)?exited(?:\s+(?:(?:(?:this|the|my|our)\s+)?position|this bet|here|it))?\W*$/i.test(first);
}

export function isExitAdvice(text) {
  return /^\s*cover\s+this\s+bet\s+and\s+exit\s+it\W*$/im.test(String(text || ""));
}
