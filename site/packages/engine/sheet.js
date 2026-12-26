// A finished match's full scorecard: the builder's compact sheet (`cricket_site/sheet.py`, published as `sc/NNN.json`) drawn onto the
// saved totals-only card, in the shape the live card has (`parseCardRows` in live.js).
import { matchIndexForFixture, storeScorecard } from "./innings-charts.js";
import { teamKey } from "./lines.js";

const NOT_OUT = new Set(["not out", "retired hurt", "retired not out"]);

/** One sheet innings as the page's card innings; the saved innings keeps its number, side and totals. */
function inningsFrom(s, inn, bowlTeam) {
  const bpo = s.bpo || 6;
  const batters = s.bat.map(([name, how, runs, balls, fours, sixes]) => ({
    name, team: inn.team, runs, balls, fours, sixes, sr: balls ? (100 * runs) / balls : null,
    ...(how ? { out: !NOT_OUT.has(how), dismissal: how } : {}), // unknown stays unknown, never "not out"
  }));
  const bowlers = s.bowl.map(([name, balls, maidens, conceded, wickets]) => ({
    name, team: bowlTeam, overs: Math.floor(balls / bpo) + (balls % bpo) / 10, maidens, conceded, wickets, econ: balls ? (bpo * conceded) / balls : null,
  }));
  const fow = s.bat.filter((row) => row[6] != null)
    .map((row) => ({ name: row[0], runs: row[6], balls: row[7] }))
    .sort((x, y) => x.runs - y.runs || (x.balls ?? 0) - (y.balls ?? 0))
    .map((w, k) => ({ ...w, wkts: k + 1 }));
  const side = (i, runs, balls) => ({ name: s.bat[i]?.[0] || "", runs, balls });
  const partnerships = s.p.map(([i, ra, ba, j, rb, bb, runs, balls]) => ({ a: side(i, ra, ba), b: side(j, rb, bb), runs, balls }));
  let extras = null;
  if (Array.isArray(s.x)) {
    const [byes, legByes, wides, noBalls, penalty] = s.x;
    extras = { byes, legByes, wides, noBalls, penalty, total: byes + legByes + wides + noBalls + penalty };
  } else if (s.x != null) extras = { total: s.x };
  return { ...inn, batters, bowlers, fow, partnerships, yetToBat: s.y || [], ...(extras ? { extras } : {}) };
}

/**
 * `base` (a finished card) with every innings the sheet has: the same runs, and the same side or else the same wickets (the store may
 * name a side differently). An innings the sheet does not match is left as it was; null when none matched.
 */
export function withSheet(base, sheet) {
  if (!base?.card?.length || !sheet?.length) return null;
  const used = new Set();
  const card = base.card.map((inn) => {
    const at = sheet[(inn.n || 0) - 1];
    const fits = (s) => !!s && !used.has(s) && (inn.runs == null || s.r === inn.runs);
    const s = [at, ...sheet].find((x) => fits(x) && teamKey(x.t) === teamKey(inn.team)) || (fits(at) && at.w === inn.wkts ? at : null);
    if (!s) return inn;
    used.add(s);
    const bowlTeam = base.card.find((x) => teamKey(x.team) !== teamKey(inn.team))?.team || "";
    return inningsFrom(s, inn, bowlTeam);
  });
  return used.size ? { ...base, card, cardSource: "sheet" } : null;
}

/**
 * The full scorecard of a finished match for its own page: the build's sheet, else (a saved card with totals only) the rows of its
 * competition file. Null leaves `base` as it is.
 */
export async function finishedScorecard(store, fx, base) {
  const m = matchIndexForFixture(store, fx);
  if (m < 0 || !base?.card?.length) return null;
  let sheet = null;
  try { sheet = await store.matchSheet?.(m); } catch { /* the rows below */ }
  const full = withSheet(base, sheet);
  if (full) return full;
  return base.card.some((i) => i.batters?.length || i.bowlers?.length) ? null : storeScorecard(store, fx, base);
}
