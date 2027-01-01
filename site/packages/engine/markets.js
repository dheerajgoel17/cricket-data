// Match-level "fancy" markets for team and venue pages. Computed from the per-innings aggregates in matches.json.
import { summarize, fairOdds, suggestLines } from "./stats.js";
import { FORMATS, norm, round } from "./util.js";

// innings array layout (see src/cricket_site/parse.py INN_FIELDS). tops start at ITOP; `ov` is a parallel column.
const [IT, IR, IW, IB, IF4, IF6, I30, I50, I100, I10, ISD, IDK, IHO, IMC, ITS, IEX, IRO, IMW, IMB, IMD, IB100, IB50, IMP, IWK, ITOP] = Array.from({ length: 25 }, (_, i) => i);
const sum = (inn, k) => inn.reduce((s, x) => s + (x[k] || 0), 0);
const known = (inn, k) => inn.length && inn.every((x) => x[k] != null);

export const MATCH_MARKETS = {
  match_runs: { label: "Match total runs", get: (s, m) => sum(s.M.inn[m], IR) },
  match_wickets: { label: "Match wickets", get: (s, m) => sum(s.M.inn[m], IW) },
  match_fours: { label: "Match fours", get: (s, m) => sum(s.M.inn[m], IF4) },
  match_sixes: { label: "Match sixes", get: (s, m) => sum(s.M.inn[m], IF6) },
  match_boundaries: { label: "Match boundaries (4s + 6s)", get: (s, m) => sum(s.M.inn[m], IF4) + sum(s.M.inn[m], IF6) },
  first_innings_runs: { label: "1st innings score", get: (s, m) => s.M.inn[m][0]?.[IR] ?? 0 },
  first_over: { label: "1st over runs", get: (s, m) => oversScore(s.M.ov?.[m]?.[0], s.M.inn[m][0], 1) },
  match_30s: { label: "Match 30s (30-49)", get: (s, m) => sum(s.M.inn[m], I30) },
  match_50s: { label: "Match 50s (50-99)", get: (s, m) => sum(s.M.inn[m], I50) },
  match_100s: { label: "Match 100s", get: (s, m) => sum(s.M.inn[m], I100) },
  match_double_digits: { label: "Double-digit scores (10+)", get: (s, m) => sum(s.M.inn[m], I10) },
  match_single_digits: { label: "Single-digit scores (1-9, no ducks)", get: (s, m) => sum(s.M.inn[m], ISD) },
  match_ducks: { label: "Ducks", get: (s, m) => (known(s.M.inn[m], IDK) ? sum(s.M.inn[m], IDK) : null) },
  match_extras: { label: "Match extras", get: (s, m) => (known(s.M.inn[m], IEX) ? sum(s.M.inn[m], IEX) : null) },
  match_runouts: { label: "Match run outs", get: (s, m) => (known(s.M.inn[m], IRO) ? sum(s.M.inn[m], IRO) : null) },
  highest_over: { label: "Highest runs in an over", get: (s, m) => (s.M.pv[m] && !s.M.ho[m] ? null : s.M.ho[m]) },
  max_conceded: { label: "Most runs conceded by a bowler", get: (s, m) => (s.M.pv[m] && !s.M.mc[m] ? null : s.M.mc[m]) },
  max_wickets: { label: "Most wickets by a bowler", get: (s, m) => (s.M.pv[m] && !s.M.mw[m] ? null : s.M.mw[m]) },
  top_score: { label: "Top batter's score", get: (s, m) => s.M.ts[m] },
  max_balls: { label: "Most balls faced in an innings", get: (s, m) => (known(s.M.inn[m], IMB) ? Math.max(...s.M.inn[m].map((i) => i[IMB])) : null) },
  match_overs: { label: "Total overs of the match", get: (s, m) => {
    const inns = s.M.inn[m];
    if (!inns.length || inns.some((i) => i[IB] == null)) return null;
    return Math.floor(sum(inns, IB) / (FORMATS[s.M.f[m]] === "Hundred" ? 5 : 6));
  } },
  match_maidens: { label: "Maidens", get: (s, m) => (known(s.M.inn[m], IMD) ? sum(s.M.inn[m], IMD) : null) },
  max_pship: { label: "Highest partnership", get: (s, m) => (known(s.M.inn[m], IMP) ? Math.max(...s.M.inn[m].map((i) => i[IMP])) : null) },
  match_bowl_100s: { label: "Bowlers conceding 100", get: (s, m) => (known(s.M.inn[m], IB100) ? sum(s.M.inn[m], IB100) : null) },
  match_bat_50balls: { label: "Players facing 50+ balls", get: (s, m) => (known(s.M.inn[m], IB50) ? sum(s.M.inn[m], IB50) : null) },
  match_keeper_dismissals: { label: "Wicketkeeper dismissals (stumpings)", get: (s, m) => (known(s.M.inn[m], IWK) ? sum(s.M.inn[m], IWK) : null) },
};

// Team-specific markets: the innings of the team batting first only.
const first = (k) => (s, m) => s.M.inn[m][0][k];
export const TEAM_MARKETS = {
  team_runs: { label: "Team total (batting first)", get: first(IR) },
  team_wickets: { label: "Wickets lost (batting first)", get: first(IW) },
  team_fours: { label: "Team fours (batting first)", get: first(IF4) },
  team_sixes: { label: "Team sixes (batting first)", get: first(IF6) },
  team_30s: { label: "Team 30s (batting first)", get: first(I30) },
  team_50s: { label: "Team 50s (batting first)", get: first(I50) },
  team_double_digits: { label: "Team double-digit scores (batting first)", get: first(I10) },
  team_single_digits: { label: "Team single-digit scores (batting first)", get: first(ISD) },
  team_ducks: { label: "Team ducks (batting first)", get: first(IDK) },
  team_top_score: { label: "Team top batter's score (batting first)", get: first(ITS) },
  team_highest_over: { label: "Team highest runs in an over (batting first)", get: first(IHO) },
};

// A team's own innings in the match, whichever side batted first: the basis of the books' "Team total" markets (the TEAM_MARKETS above are
// batting-first only). Test and multi-innings matches add the team's innings together.
export const TEAM_TOTAL_MARKETS = {
  team_total_runs: { label: "Team total runs", keys: [IR] },
  team_total_wickets: { label: "Team wickets lost", keys: [IW] },
  team_total_fours: { label: "Team fours", keys: [IF4] },
  team_total_sixes: { label: "Team sixes", keys: [IF6] },
  team_total_boundaries: { label: "Team boundaries (4s + 6s)", keys: [IF4, IF6] },
  team_total_extras: { label: "Team extras", keys: [IEX] },
  team_total_runouts: { label: "Team run outs", keys: [IRO] },
  team_total_ducks: { label: "Team ducks", keys: [IDK] },
  team_total_highest_over: { label: "Team highest runs in an over", keys: [IHO] },
};

/** Session / first-N-overs keys the books quote (`overs_6`, `overs_10`, …). `first_over` is the match's opening over. */
export const OVERS_KEY = /^overs_(\d+)$/;
/** A side line that only stands if that side bats first (the book voids it once the side bowls first) is its own market: the key plus this suffix (`team_total_runs_bf`), never mixed with the same line that stands either way. */
export const BF_SUFFIX = "_bf";
export const isBf = (key) => String(key || "").endsWith(BF_SUFFIX);
export const baseKey = (key) => (isBf(key) ? String(key).slice(0, -BF_SUFFIX.length) : key);
export const oversN = (key) => { const k = baseKey(key); return k === "first_over" ? 1 : +(OVERS_KEY.exec(k) || [])[1] || 0; };
export const oversLabel = (n) => (n === 1 ? "1st over" : `${n} overs`);

/** Day-scoped run keys (`day_2_runs`, or `day_3_s1_runs` for a session): a multi-day match's runs on that day /
 * session, both innings. The day (and session) is in the key rather than a field, so the archive, the line key and
 * the books' rows need no new scope. */
export const DAY_KEY = /^day_([1-5])_(?:s([1-3])_)?runs$/;
export const dayN = (key) => +(DAY_KEY.exec(key == null ? "" : String(key)) || [])[1] || 0;
export const sessionOf = (key) => +(DAY_KEY.exec(key == null ? "" : String(key)) || [])[2] || 0;
export const dayLabel = (n) => `Day ${n} runs`;
export const sessionLabel = (n, s) => `Day ${n} · ${["1st", "2nd", "3rd"][s - 1]} session`;

/**
 * Per-match runs on day `n`, off `dd` (matches.json: `[[day, runs, wickets, balls, session], ...]`; both innings of
 * that day together, session 0 the whole day). A match with no row for that day is left out — never read as zero.
 */
export function dayValues(store, ms, n) {
  const DD = store.M.dd || [];
  return ms.flatMap((m) => {
    const rows = (DD[m] || []).filter((r) => r[0] === n && !(r[4] || 0));
    return rows.length ? [rows.reduce((t, r) => t + (r[1] || 0), 0)] : [];
  });
}

/** Per-match runs in session `s` of day `n`; a match without that session row is left out, never read as zero. */
export function sessionValues(store, ms, n, s) {
  const DD = store.M.dd || [];
  return ms.flatMap((m) => {
    const rows = (DD[m] || []).filter((r) => r[0] === n && (r[4] || 0) === s);
    return rows.length ? [rows.reduce((t, r) => t + (r[1] || 0), 0)] : [];
  });
}

/** Same shape as `marketReport`, for a day- or session-scoped market. */
export function dayReport(store, ms, n, line = null, s = 0) {
  const values = s ? sessionValues(store, ms, n, s) : dayValues(store, ms, n);
  const sum_ = summarize(values, line);
  const lines = n === 1 && !s ? ladderAround(sum_.median, 10) : suggestLines(values, 1, 5);
  return { key: s ? `day_${n}_s${s}_runs` : `day_${n}_runs`, label: s ? sessionLabel(n, s) : dayLabel(n), n: values.length, summary: sum_, ladder: lines.map((l) => summarize(values, l)), values };
}

export function inningsRunsMarket(key) {
  const m = /^(over_runs|fall_runs)_(\d+)$/.exec(key || "");
  if (!m) return null;
  const over = m[1] === "over_runs", n = Number(m[2]);
  if (!(n > 0 && (over || n <= 10))) return null;
  return { over, n, label: over ? `Over ${n} runs` : `Runs at fall of wicket ${n}` };
}

/** Per-match runs for a completed over or a recorded wicket, from the selected side's named innings. */
export function inningsRunsReport(store, ms, team, key, line = null, inn = 0) {
  const { over, n, label } = inningsRunsMarket(key);
  const values = ms.flatMap((m) => {
    const innings = store.M.inn[m].map((row, i) => ({ row, i })).filter(({ row }) => row[IT] === team);
    const selected = innings[(inn || 1) - 1];
    if (!selected) return [];
    const tape = (over ? store.M.ov : store.M.fow)?.[m]?.[selected.i];
    const end = tape?.[n - 1];
    const start = over && n > 1 ? tape?.[n - 2] : 0;
    return end != null && start != null && end >= start ? [end - start] : [];
  });
  return { key, label, n: values.length, summary: summarize(values, line), ladder: suggestLines(values, 1, 5).map((l) => summarize(values, l)), values };
}

/**
 * Cumulative runs after `n` completed overs. If the innings ended earlier (all out / declared) *and* we have a
 * partial tape, the innings total stands. An empty / missing tape is unknown (null) — never the full innings
 * total (that was reading 300+ "1st over" scores when `ov` was absent). Incomplete innings short of `n` are null.
 */
export function oversScore(ov, inn, n) {
  if (!(n > 0)) return null;
  const tape = Array.isArray(ov) ? ov : [];
  if (tape.length >= n) return tape[n - 1];
  if (!tape.length) return null;
  if (inn && ((inn[IW] || 0) >= 10 || inn.declared)) return inn[IR] ?? null;
  return null;
}

export const ALL_MARKETS = { ...MATCH_MARKETS, ...TEAM_MARKETS };

/**
 * Matches that pass the filters AND are valid for summary markets (exchange void rules, see rules.js).
 * filters: { fmt (required), gender, team, opp, venue, since, until, intl, event[], lastN, teamFirst (only matches the team batted first), anyQ (every match with innings: see below) }
 *
 * A scraped match (`pv`) is kept when it qualified (`q === 1`): Afghanistan men's games never land in Base,
 * so dropping every provisional row made Match Fancy stop at the last Base game of the other side.
 * Totals-only scrapes stay out (`q` is -1) so empty innings are never read as zero fours.
 */
export function selectMatches(store, f) {
  const M = store.M;
  const out = [];
  const venues = f.venue == null ? null : Array.isArray(f.venue) ? f.venue : [f.venue];
  for (let m = 0; m < (f.end ?? store.n); m++) { // `end`: only the matches before this one (the data is in date order)
    if (M.f[m] !== f.fmt || (f.anyQ ? M.q[m] === -1 : M.q[m] !== 1)) continue; // `anyQ`: an innings-level read (the in-play history) takes every match that has innings, not only those valid for summary markets
    if (f.gender != null && M.g[m] !== f.gender) continue;
    if (f.since && M.d[m] < f.since) continue;
    if (f.until && M.d[m] > f.until) continue;
    if (f.intl != null && M.i[m] !== f.intl) continue;
    if (f.event && !f.event.includes(M.e[m])) continue;
    if (venues && !venues.includes(M.v[m])) continue;
    if (f.team != null) {
      if (M.a[m] !== f.team && M.b[m] !== f.team) continue;
      if (f.opp != null && (M.a[m] === f.team ? M.b[m] : M.a[m]) !== f.opp) continue;
      if (f.teamFirst && M.fi[m] !== f.team) continue;
      if (f.venueType) {
        if (store.venueType(m, f.team) !== f.venueType) continue;
      }
    } else if (f.opp != null) continue;
    out.push(m);
  }
  return f.lastN > 0 ? out.slice(-f.lastN) : out;
}

/**
 * The store's venue indexes for a fixture's venue name ("Sharjah Cricket Stadium, Sharjah"): the data holds one ground under several spellings (with or without the city,
 * "Cricket Association Stadium") or under a former name. [] when the fixture has no venue or the data has no such ground.
 */
export function venueIndices(store, name) {
  const out = new Set(store.venues.flatMap((v, i) => (sameVenue(v, name) ? [i] : [])));
  const key = norm(String(name ?? ""));
  if (key) {
    for (const [canonical, aliases] of Object.entries(store.index?.venueAliases || {})) {
      if (![canonical, ...(aliases || [])].some((v) => norm(String(v)) === key)) continue;
      const i = store.venues.indexOf(canonical);
      if (i >= 0) out.add(i);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Names that different grounds share: for these the town decides (``The County Ground`` alone is Derby, Chelmsford, Taunton, Hove and Beckenham). */
const SHARED_NAMES = new Set(["county ground", "nehru stadium", "national stadium", "university oval", "gymkhana club ground", "queen s park"]);

/** One ground under two spellings of its name: the same stem, and for a shared name the same town. A shared name with no town to tell by is nobody's. */
export function sameVenue(a, b) {
  const stem = venueStem(a);
  if (!stem || stem !== venueStem(b)) return false;
  if (!SHARED_NAMES.has(stem)) return true;
  const town = (v) => norm(String(v ?? "").split(",").slice(1).join(" "));
  const x = town(a), y = town(b);
  if (!x || !y) return x === y;
  return ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `); // "Nairobi Kenya" is Nairobi
}

/** Of one ground's spellings, the one to show: its current name (not one it is only an alias of), the most played of those. */
export function currentVenue(venues, ids, counts) {
  const current = (i) => (norm(String(venues[i]).split(",")[0]) === venueStem(venues[i]) ? 1 : 0);
  return ids.slice().sort((a, b) => current(b) - current(a) || (counts[b] || 0) - (counts[a] || 0))[0] ?? -1;
}

/** A list of grounds with each listed once: ``ids`` in the order to show, ``counts`` per venue index. Rows are ``[name, index, matches]``. */
export function groundRows(venues, counts, ids) {
  const seen = new Set(), rows = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const group = venueIndices({ venues }, venues[id]);
    if (!group.includes(id)) group.push(id);
    for (const i of group) seen.add(i);
    const shown = currentVenue(venues, group, counts);
    rows.push([venues[shown], shown, group.reduce((n, i) => n + (counts[i] || 0), 0)]);
  }
  return rows;
}

const VENUE_ALIASES = new Map([
  ["optus stadium", "perth stadium"],
  ["the gabba", "brisbane cricket ground"],
  ["gabba", "brisbane cricket ground"],
  ["marvel stadium", "docklands stadium"],
  ["gmhba stadium", "kardinia park"],
  ["emirates old trafford", "old trafford"],
  ["rose bowl", "the rose bowl"],
  ["ageas bowl", "the rose bowl"],
  ["the ageas bowl", "the rose bowl"],
  ["utilita bowl", "the rose bowl"],
  ["feroz shah kotla", "arun jaitley stadium"],
  ["feroz shah kotla ground", "arun jaitley stadium"],
  ["motera stadium", "narendra modi stadium"],
  ["chinnaswamy stadium", "m chinnaswamy stadium"],
  ["carrara oval", "metricon stadium"],
  ["carrara stadium", "metricon stadium"],
  ["heritage bank stadium", "metricon stadium"],
  ["people first stadium", "metricon stadium"],
  ["kennington oval", "the oval"],
  ["lord s cricket ground", "lord s"],
  ["edgbaston cricket ground", "edgbaston"],
  ["sher e bangla national stadium", "shere bangla national stadium"],
  ["st lawrence ground canterbury", "st lawrence ground"],
  ["cricket academy", "icc academy"],
  ["high performance center oval", "high performance oval"],
  ["al amerat cricket ground ministry turf 1", "al amerat cricket ground oman cricket ministry turf 1"],
  ["al amerat cricket ground ministry turf 2", "al amerat cricket ground oman cricket ministry turf 2"],
  ["zayed cricket stadium", "sheikh zayed stadium"],
  ["the wanderers stadium", "wanderers stadium"],
  ["western australia cricket ground", "waca"],
  ["old hararians sports club", "old hararians"],
  ["university of otago oval", "university oval"],
  ["sedgars park", "jb marks oval"],
  ["senwes park", "jb marks oval"],
  ["north west cricket stadium", "jb marks oval"],
  ["the county ground", "county ground"],
  ["sharad pawar cricket academy bkc", "bandra kurla complex"],
  ["sharad pawar cricket academy ground", "bandra kurla complex"],
  // one ground: the same matches under both names in two feeds, or a published rename
  ["karwan cricket ground", "karwan sports club cricket ground"],
  ["seven districts ground", "seven districts sports club"],
  ["jsca international cricket stadium complex", "jsca international stadium complex"],
  ["grand prairie cricket stadium", "grand prairie stadium"],
  ["niranjan shah cricket stadium", "niranjan shah stadium"],
  ["saurashtra cricket stadium", "niranjan shah stadium"],
  ["dr y s rajasekhara reddy aca vdca cricket stadium", "andhra cricket visakhapatnam district cricket association stadium"],
  ["engie stadium", "sydney showground stadium"],
  ["sydney showground stadium sydney", "sydney showground stadium"],
  ["westpac stadium", "hnry stadium"],
  ["sky stadium", "hnry stadium"],
  ["zahur ahmed chowdhury stadium", "bir sreshtho flight lieutenant matiur rahman stadium"],
  ["national bank cricket arena", "national stadium"],
  ["punjab cricket stadium", "punjab cricket is bindra stadium"],
  ["beausejour stadium", "darren sammy national cricket stadium"],
  ["daren sammy national cricket stadium", "darren sammy national cricket stadium"],
  ["subrata roy sahara stadium", "maharashtra cricket stadium"],
  ["jade stadium", "ami stadium"],
]);
/** A name that says which ground only together with its town: [name, words of the town, name]. */
const TOWN_ALIASES = [
  ["vca stadium", "civil lines", "vidarbha cricket ground"], // the old Nagpur ground, not the one at Jamtha
  ["sardar patel stadium", "ahmedabad", "narendra modi stadium"],
];

/** Compare venue names without the city suffix and account for known renames. */
export function venueStem(v) {
  const [head, ...rest] = String(v ?? "").split(",");
  const name = norm(head.replace(/\bassociation\b/i, "")), town = ` ${norm(rest.join(" "))} `;
  return VENUE_ALIASES.get(name) ?? TOWN_ALIASES.find(([other, where]) => other === name && town.includes(` ${where} `))?.[2] ?? name;
}

export function marketReport(store, ms, key, line = null) {
  if (dayN(key)) return dayReport(store, ms, dayN(key), line, sessionOf(key));
  const n = oversN(key);
  if (n && !ALL_MARKETS[key]) {
    const values = ms.map((m) => oversScore(store.M.ov?.[m]?.[0], store.M.inn[m]?.[0], n)).filter((v) => v != null);
    const sum_ = summarize(values, line);
    return { key, label: oversLabel(n), n: values.length, summary: sum_, ladder: suggestLines(values, 1, 5).map((l) => summarize(values, l)), values };
  }
  const def = ALL_MARKETS[key];
  const values = ms.map((m) => def.get(store, m)).filter((v) => v != null);
  const sum_ = summarize(values, line);
  const lines = key === "match_runs" || key === "team_runs" ? ladderAround(sum_.median, 10) : suggestLines(values, 1, 5);
  return { key, label: def.label, n: values.length, summary: sum_, ladder: lines.map((l) => summarize(values, l)), values };
}

/**
 * Per-match values of a team-total market for `team` over the matches `ms`. `inn` 0 (the default) sums every innings that side batted;
 * 1 or 2 is that side's own first or second innings of the match (a Test: never the match's 3rd/4th innings number). A match where they
 * did not have that turn is left out, not read as zero.
 */
export function teamTotalValues(store, ms, team, key, inn = 0) {
  const { keys } = TEAM_TOTAL_MARKETS[key];
  const add = (i) => (keys.some((k) => i[k] == null) ? null : keys.reduce((a, k) => a + i[k], 0));
  return ms.flatMap((m) => {
    const inns = store.M.inn[m].filter((i) => i[IT] === team);
    const rows = inn > 0 ? inns.slice(inn - 1, inn) : inns;
    if (inn > 0 && !rows.length) return [];
    const vals = rows.map(add);
    if (!vals.length || vals.some((v) => v == null)) return [];
    return [vals.reduce((t, v) => t + v, 0)];
  });
}

/** Same shape as marketReport, for a team-total market. `inn` is the team's own innings (see `teamTotalValues`). */
export function teamTotalReport(store, ms, team, key, line = null, inn = 0) {
  const values = teamTotalValues(store, ms, team, key, inn);
  const sum_ = summarize(values, line);
  const lines = key === "team_total_runs" ? ladderAround(sum_.median, 10) : suggestLines(values, 1, 5);
  return { key, label: TEAM_TOTAL_MARKETS[key].label, n: values.length, summary: sum_, ladder: lines.map((l) => summarize(values, l)), values };
}

/** `fow1` for one side: its score when the first wicket fell in its own first innings. An innings that ended without a wicket counts its final total (the rule the tip settler uses). The falls are from `matches.json`'s `fow` column, the same as the history charts. */
export function teamFowReport(store, ms, team, line = null) {
  const values = [];
  for (const m of ms) {
    const inns = store.M.inn[m] || [];
    const k = inns.findIndex((i) => i[IT] === team);
    if (k < 0) continue;
    const fow = store.M.fow?.[m]?.[k];
    if (Array.isArray(fow) && fow.length) values.push(fow[0]);
    else if ((inns[k][IW] || 0) === 0) values.push(inns[k][IR]); // no wicket lost: the innings total is the fall of the 1st wicket
    // `fow` missing while wickets fell means the card has no fall data: leave the match out rather than invent a zero
  }
  const sum_ = summarize(values, line);
  return { key: "fow1", label: "1st wkt runs", n: values.length, summary: sum_, ladder: suggestLines(values, 1, 5).map((l) => summarize(values, l)), values };
}

/**
 * Per-match values of "runs after n overs" for `team`. Same innings picking as `teamTotalValues`. A match that never
 * completed n overs (and was not all out) is left out.
 */
export function teamOversValues(store, ms, team, n, inn = 0) {
  return ms.flatMap((m) => {
    const inns = store.M.inn[m].map((row, k) => ({ row, ov: store.M.ov?.[m]?.[k] || [] })).filter((x) => x.row[IT] === team);
    const x = inns[(inn > 0 ? inn : 1) - 1]; // a session is one innings; unscoped is the side's first
    if (!x) return [];
    const v = oversScore(x.ov, x.row, n);
    return v == null ? [] : [v];
  });
}

export function teamOversReport(store, ms, team, n, line = null, inn = 0) {
  const values = teamOversValues(store, ms, team, n, inn);
  const sum_ = summarize(values, line);
  return { key: `overs_${n}`, label: oversLabel(n), n: values.length, summary: sum_, ladder: suggestLines(values, 1, 5).map((l) => summarize(values, l)), values };
}

function ladderAround(med, step) {
  if (med == null) return [];
  const base = Math.round(med / step) * step + 0.5;
  return [-2, -1, 0, 1, 2].map((i) => round(base + i * step, 1));
}

/**
 * Who tops the batting card: frequency of each player scoring the highest score in (a) the whole match or
 * (b) the team's innings when batting first. Ties are reported separately (dead-heat rules differ by book).
 */
export function topBatters(store, ms, { team = null, scope = "match" } = {}) {
  const tally = new Map();
  let n = 0;
  for (const m of ms) {
    const inns = store.M.inn[m];
    let tops = [];
    if (scope === "team") {
      const i0 = inns[0];
      if (!i0 || (team != null && i0[IT] !== team)) continue;
      tops = i0.slice(ITOP);
    } else {
      const best = store.M.ts[m];
      for (const i of inns) if (i[ITS] === best) tops.push(...i.slice(ITOP));
    }
    n++;
    for (const p of tops) {
      const c = tally.get(p) || { sole: 0, tied: 0 };
      tops.length === 1 ? c.sole++ : c.tied++;
      tally.set(p, c);
    }
  }
  const rows = [...tally.entries()].map(([p, c]) => ({ player: p, name: store.playerName(p), sole: c.sole, tied: c.tied,
    pSole: round(c.sole / n, 4), fairSole: fairOdds(c.sole / n) })).sort((a, b) => b.sole + b.tied - (a.sole + a.tied));
  return { n, rows: rows.slice(0, 15) };
}
