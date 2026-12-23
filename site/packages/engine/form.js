// A team's recent results in one format. Pure functions over the store, unit-tested; every value comes from matches.json.

const IR = 1, IW = 2; // innings array layout: [team, runs, wickets, ...] (see markets.js / src/cricket_site/parse.py)
const score = (inns) => (inns.length ? inns.map((i) => `${i[IR]}/${i[IW]}`).join(" & ") : null);

/**
 * The last `n` results of `team` in format `fmt`, oldest first: { m, date, opp, result, event, own, theirs }.
 * result: W / L, T (tie or eliminator), D (draw), NR (no result). Formats are never mixed. Scraped (provisional) matches without a known
 * winner are skipped: they tell us nothing about the result.
 */
export function teamForm(store, team, fmt, n = 5) {
  const M = store.M, out = [];
  for (let m = store.n - 1; m >= 0 && out.length < n; m--) {
    if (M.f[m] !== fmt || (M.a[m] !== team && M.b[m] !== team)) continue;
    if (M.pv[m] && M.w[m] < 0) continue;
    const r = M.r[m];
    const result = r === 0 ? (M.w[m] === team ? "W" : "L") : r === 1 ? "T" : r === 3 ? "D" : "NR";
    const opp = M.a[m] === team ? M.b[m] : M.a[m];
    const inns = M.inn[m] || [];
    out.push({ m, date: M.d[m], opp, result, event: M.e[m], own: score(inns.filter((i) => i[0] === team)), theirs: score(inns.filter((i) => i[0] === opp)) });
  }
  return out.reverse();
}

const arm = () => ({ n: 0, won: 0, winPct: null });
const pctOf = (won, n) => (n ? Math.round((1000 * won) / n) / 10 : null);

/**
 * The team page's Overview figures over its last `n` results in one format (`games` is that `teamForm`): won / lost / other, the win rate of the decided ones, and the same split by batting first or chasing.
 * `firsts` / `conceded` are the first innings totals the team made batting first and let in when it bowled first, oldest first ({ m, runs, opp, date }), with their averages. A total counts only in a match valid
 * for summary markets (`q === 1`: a rain-shortened or void game says nothing about a normal total); a result always counts.
 */
export function teamRecord(store, team, fmt, n = 20) {
  const M = store.M, games = teamForm(store, team, fmt, n);
  const first = arm(), chase = arm(), firsts = [], conceded = [];
  let won = 0, lost = 0;
  for (const g of games) {
    const { m } = g, i0 = M.inn[m]?.[0];
    if (g.result === "W" || g.result === "L") {
      const w = g.result === "W" ? 1 : 0;
      won += w; lost += 1 - w;
      if (M.fi[m] >= 0) { const a = M.fi[m] === team ? first : chase; a.n++; a.won += w; }
    }
    if (M.q[m] === 1 && i0) (i0[0] === team ? firsts : conceded).push({ m, runs: i0[IR] || 0, opp: g.opp, date: g.date });
  }
  for (const a of [first, chase]) a.winPct = pctOf(a.won, a.n);
  const avg = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x.runs, 0) / xs.length) : null);
  return { n: games.length, games, won, lost, other: games.length - won - lost, winPct: pctOf(won, won + lost), first, chase, firsts, conceded, firstAvg: avg(firsts), concededAvg: avg(conceded) };
}
