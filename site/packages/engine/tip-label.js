// How a tip reads on a card, in one place for the site and the app: the pick as a short title ("PAK A 1st inns fours over 19.5"), and the tipster's own words
// ("PAK A 20 Over Runs 214 Yes") so a normalised line never stands alone. Pure; no DOM.

const STAT = { runs: "runs", fours: "fours", sixes: "sixes", wickets: "wickets", runs_conceded: "runs conceded", balls: "balls", balls_bowled: "balls bowled", catches: "catches" };
const TEAM_STAT = { team_total_runs: "runs", team_total_fours: "fours", team_total_sixes: "sixes" };
const MATCH = {
  first_innings_top_score: "First innings highest batter score",
  match_top_score: "Highest batter score in the match",
  match_total_boundaries: "Match boundaries",
  match_total_boundary_free_overs: "Overs without a boundary",
  match_total_fours: "Match fours",
  match_total_first_over_runs: "First-over runs (both innings)",
  match_total_sixes: "Match sixes",
  match_total_runs: "Match total runs",
  match_total_overs: "Overs bowled in the match",
  match_total_dismissals: "Dismissals in the match",
  match_total_six_hitters: "Six hitters in the match",
  match_total_impact_overs: "Match impact overs",
  match_total_highest_over: "Highest over in the match",
  match_total_bowler_runs: "Most runs by one bowler",
  match_total_bowler_dots: "Most dot balls by one bowler",
};
const INNINGS = { 1: "1st inns", 2: "2nd inns" };

const upper = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const num = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

/** The pick as one short line, or null when the tip has no readable pick (the card then shows the post's text). A lay reads as what it bets on: "SA A to lose", never "SA A to win". An exit entry names the pick it closed. */
export function tipTitle(t) {
  if (t?.exit_of) {
    const pick = tipTitle({ ...t, exit_of: undefined });
    return pick ? `${t.exit_how === "green" ? "Green-up" : "Exit"} · ${pick}` : t.exit_how === "green" ? "Green-up" : "Exit";
  }
  if (t?.kind === "parlay") return t.legs?.length ? `${t.legs?.length}-leg parlay` : "Parlay";
  if (t?.market === "team_most_fours") return `${t.team || "Team"} most fours`;
  if (!t || t.line == null || !t.side) return null;
  const end = `${t.side} ${num(Number(t.line))}`;
  if (t.kind === "prop") return upper(`${t.player_name || "Player"} ${end}${t.stat ? ` ${STAT[t.stat] || t.stat}` : ""}`);
  if (t.kind !== "fancy") return null;
  const market = String(t.market || "");
  const auction = /^ipl_auction_(20\d{2})_winning_bid$/.exec(market);
  if (auction) return `${t.player_name || "Player"} · IPL ${auction[1]} winning bid ${t.side} ${auctionINR(t.line)}`;
  const topAuction = /^ipl_auction_(20\d{2})_most_expensive$/.exec(market);
  if (topAuction) return `${t.player_name || "Player"} · IPL ${topAuction[1]} most expensive player`;
  const lay = t.action === "lay";
  if (market === "match_winner_super_over") return `${t.team || "Team"} to ${lay ? "lose" : "win"} (incl. Super Over)`;
  if (market === "match_winner") return `${t.team || "Team"} to ${lay ? "lose" : "win"}`;
  if (market === "match_draw") return lay ? "No draw" : "Draw";
  if (MATCH[market]) return `${MATCH[market]} ${end}`;
  const day = /^day_([1-5])_runs$/.exec(market);
  if (day) return `Day ${day[1]} runs ${end}`;
  const team = t.team || "Team";
  const inn = INNINGS[t.inn] ? `${INNINGS[t.inn]} ` : "";
  const teamStat = TEAM_STAT[market.replace(/_bf$/, "")];  // a bat-first line counts the same thing as the plain one
  if (teamStat) return upper(`${team} ${inn}${teamStat} ${end}`);
  const fall = /^fow_(\d+)$/.exec(market);
  if (fall) return upper(`${team} score at ${fall[1]}th wicket ${end}`);
  const session = /^overs_(\d+)(?:_bf)?$/.exec(market);
  if (session) return upper(`${team} ${inn}${session[1]} over runs ${end}`);
  return upper(`${t.team || market.replace(/_/g, " ") || "Total"} ${end}`);
}

const auctionINR = (value) => {
  if (!Number.isSafeInteger(value)) return "–";
  const [unit, factor] = value >= 10_000_000 ? ["crore", 10_000_000] : ["lakh", 100_000];
  return `₹${String(value / factor)} ${unit}`;
};

export function tipResult(tip) {
  if (tip?.result_value == null) return "–";
  return /^ipl_auction_20\d{2}_(?:winning_bid|most_expensive)$/.test(tip.market || "") ? auctionINR(tip.result_value) : String(tip.result_value);
}

const NOISE = /\s*(?:\bbet\s+)?available\s+at\b.*$/i;

/**
 * What the tipster wrote, trimmed to the pick: the first lines of the post up to the "Available at …" line or the hashtags, with links and marks removed. Empty for a slip's
 * screen text or when it only repeats the title. At most 90 characters.
 */
export function tipPosted(t) {
  if (t?.kind === "parlay" && t.legs?.length) return t.legs.map(tipTitle).filter(Boolean).join(" · ");
  const raw = String(t?.text || "");
  if (!raw || /select match|show details|stakes\s+(?:total|\d)|\d{1,2} [a-z]{3} \d{4},? \d{1,2}:\d{2}\s+(?:open|won|lost)/i.test(raw)) return "";
  const head = raw.split(/\n\s*(?:available at\b|bet available|#)/i)[0];
  const line = head.replace(/https?:\/\/\S+/g, " ").replace(NOISE, "").replace(/[✅🔻✴️❌✅️•]/gu, " ").replace(/\s+/g, " ").trim();
  if (!line || line.length < 4) return "";
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9.]/g, "");
  if (norm(line) === norm(tipTitle(t) || "")) return "";
  return line.length > 90 ? `${line.slice(0, 89).trimEnd()}…` : line;
}

/** "Back 1u" / "Lay 2u": units are the stake for a back and the liability for a lay. */
export function tipStake(t) {
  const u = t?.units != null && Number.isFinite(Number(t.units)) && Number(t.units) > 0 ? Number(t.units) : 1;
  return `${t?.action === "lay" ? "Lay" : "Back"} ${num(u)}u`;
}

/** The slip's Type line: Back, Lay, or Exit for the entry that closed an earlier pick. */
export function tipType(t) {
  return t?.exit_of ? "Exit" : t?.action === "lay" ? "Lay" : "Back";
}

/** "exited at 1.37" / "greened up at 1.43": how an earlier pick was closed, shown with its result so the close is never hidden. */
export function tipExitNote(t) {
  const removed = Number(t?.loss_removed_odds);
  if (Number.isFinite(removed) && removed >= 1.01) return `loss removed: ${t.loss_removed_team} at ${removed.toFixed(2)}`;
  const o = Number(t?.exit_odds);
  return Number.isFinite(o) && o >= 1.01 ? `${t.exit_how === "green" ? "greened up" : "exited"} at ${o.toFixed(2)}${t.exit_price_estimated ? " (estimated)" : ""}` : "";
}

/** What an open tip stands to make on each result, as [label, units]. A lay's size is its liability. With a loss
 * removed, the tip's side losing is 0 and the hedge that covered it comes off the winning side. */
export function tipPayoffs(t) {
  const odds = Number(t?.odds), lay = t?.action === "lay";
  const size = Number((lay && t?.liability_u) || t?.units || 1);
  if (t?.status !== "open" || t?.kind === "parlay" || !(odds >= 1.01) || !(size > 0)) return [];
  const win = lay ? size / (odds - 1) : size * (odds - 1);
  const quote = Number(t.loss_removed_odds);
  if (!(quote >= 1.01)) return [["If it wins", win], ["If it loses", -size]];
  const cost = lay ? size * (quote - 1) : size / (quote - 1);
  const [ours, theirs] = lay ? [t.loss_removed_team, t.team] : [t.team, t.loss_removed_team];
  return [[`If ${ours} win`, win - cost], [`If ${theirs} win`, 0]];
}

/** A tip's history, newest first, with only the steps the feed carries. `at` is the entry's time as the card writes it. */
export function tipSteps(t, at) {
  const price = t?.odds != null ? Number(t.odds).toFixed(2) : "–";
  const out = [{ name: "Entry", detail: [at, `${tipType(t)} at ${price}`, tipStake(t).replace(/^(Back|Lay) /, "")].filter(Boolean).join(" · ") }];
  const note = tipExitNote(t);
  if (note) out.unshift(Number(t.loss_removed_odds) >= 1.01
    ? { name: "Loss removed", detail: `${t.loss_removed_team} at ${Number(t.loss_removed_odds).toFixed(2)}` }
    : { name: t.exit_how === "green" ? "Green-up" : "Exit", detail: note });
  if (["won", "lost", "push"].includes(t?.status)) out.unshift({ name: "Result", detail: tipResult(t) });
  return out;
}

/** A tip's match as the card names it. Tipsters write "Africa" for South Africa; "West Africa" and "Africa A" are other sides. The saved tip keeps the poster's words. */
export function tipMatch(t) {
  return String(t?.match_key || "").replace(/(^|\bvs?\.?\s+|🆚\s*)(?:s(?:th)?\.?\s*)?africa(?=\s*(?:$|·|🆚|\bvs?\b))/giu, "$1South Africa");
}
