/** One message of the sponsor's. `*…*` marks the words in its accent colour. */
export interface SponsorCopy {
  id: string;
  /** Rotating lines, the first one also the resting line; at most 25 characters each, the room the phone strip has. */
  lines: readonly [string, string, string];
  /** One plain sentence or two under the headline, and what a screen reader hears. */
  sub: string;
  cta: string;
  /** Pages this message is about: preferred there, still used elsewhere. */
  fits?: RegExp;
}

/**
 * Every claim is from the sponsor's own docs (overview, markets, referral program; read 2026-12-23). No promise of winning, no player named, no fee claim (its pages disagree).
 * The welcome credit is paid as fee rebates, so a message that names it says so.
 */
export const SPONSOR_COPY: readonly SponsorCopy[] = [
  { id: "offer", lines: ["Up to *$10* in credits", "*$5* at sign-up", "Paid back as fee rebates"], sub: "$5 at sign-up, $5 after your first trade. Paid back as fee rebates.", cta: "Get started" },
  { id: "first_trade", lines: ["First trade? *$5* credit", "Plus *$5* for signing up", "Paid back as fee rebates"], sub: "New users get up to $10 in trading credits, paid back as fee rebates.", cta: "Get started" },
  { id: "cricket", lines: ["Built *just* for cricket", "IPL, Tests, The Hundred", "Cricket, start to finish"], sub: "A prediction exchange made for cricket and nothing else.", cta: "Take a look" },
  { id: "no_house", lines: ["Trade fans, *not the house*", "No bookmaker’s price", "The crowd sets the odds"], sub: "You trade with other users, and they set the price.", cta: "See prices" },
  { id: "yes_no", lines: ["*Yes* or *No*. That’s it.", "Right pays *$1* a share", "Wrong pays nothing"], sub: "A share costs 1¢ to 99¢. Right pays $1, wrong pays nothing.", cta: "See markets" },
  { id: "fifty", lines: ["Will he get to *50*?", "Say *Yes*. Or say *No*.", "Trade the player"], sub: "Player runs and wickets, traded as Yes or No.", cta: "See markets", fits: /^\/(props|player)\b/ },
  { id: "player_call", lines: ["You know the player", "Now *trade* the player", "Runs. Wickets. Yes or No."], sub: "Markets on what a player does, not only on who wins.", cta: "See markets", fits: /^\/(props|player)\b/ },
  { id: "this_over", lines: ["How many *this over*?", "Make your call *live*", "Over by over"], sub: "Over, session and match markets while play is on.", cta: "Trade live", fits: /^\/(fancy|fixture)\b/ },
  { id: "exit", lines: ["Changed your mind?", "*Sell* before it ends", "No need to sit it out"], sub: "Close a position at the market price before the result.", cta: "Try it", fits: /^\/(fancy|fixture)\b/ },
  { id: "own_tip", lines: ["Got a *better* tip?", "Back your own read", "Trade your own view"], sub: "Turn your own read of the game into a Yes or No trade.", cta: "Make a call", fits: /^\/tips\b/ },
  { id: "tournaments", lines: ["IPL to *Test cricket*", "Big Bash. The Hundred.", "World Cup. PSL."], sub: "Markets across cricket’s big tournaments and series.", cta: "See markets", fits: /^\/(leagues|league|team|venue)\b/ },
];

const KEY = "sponsor-copy-seen";
let seen: Record<string, number> | null = null;
const counts = () => {
  if (!seen) { try { seen = JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as Record<string, number>; } catch { seen = {}; } }
  return (seen ??= {});
};
/** Both say how the credit is paid, so they never share a screen. */
const CREDIT = ["offer", "first_trade"];
/** Which message each placement holds, so two ads on one screen never say the same thing. */
const held = new Map<string, string>();

/** The next message for a placement: not one another placement holds, then the least seen this visit, then one about this page, then chance. */
export function nextCopy(slot: string, pathname: string): SponsorCopy {
  const others = new Set([...held].filter(([s]) => s !== slot).map(([, id]) => id)), n = counts();
  if (CREDIT.some((id) => others.has(id))) CREDIT.forEach((id) => others.add(id));
  const [best] = SPONSOR_COPY
    .map((c) => ({ c, rank: [others.has(c.id) ? 1 : 0, n[c.id] ?? 0, c.fits?.test(pathname) ? 0 : 1, Math.random()] }))
    .sort((a, b) => { const i = a.rank.findIndex((v, k) => v !== b.rank[k]); return i < 0 ? 0 : a.rank[i]! - b.rank[i]!; });
  held.set(slot, best!.c.id);
  return best!.c;
}

/** Counted only once really on screen: a placement hidden at this width uses no message up. */
export function markCopySeen(id: string) {
  const n = counts();
  n[id] = (n[id] ?? 0) + 1;
  try { sessionStorage.setItem(KEY, JSON.stringify(n)); } catch { /* storage blocked: kept for this load */ }
}

/** For tests. */
export function resetCopy() { seen = null; held.clear(); }
