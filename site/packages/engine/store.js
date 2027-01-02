// Loads the generated data files and joins player rows to their match. Works in the browser and in node tests:
// pass `fetchJson(relativePath)`; the default uses fetch().
import { teamInningNo } from "./filters.js";
import { ballCoverage, headToHeadRows } from "./matchups.js";
import { phaseRecordRows, phaseWindows } from "./phase-splits.js";
import { FORMATS, norm, sheetBucket } from "./util.js";
import { unwrap } from "./wrap.js";

/** Optional matches.json columns: each is its own file under data/, so only the views that read it fetch it. */
export const MATCH_COLUMN_FILES = { ov: "matches-ov.json", fow: "matches-fow.json", fowb: "matches-fowb.json" };

/** An innings row of the slim match file holds its batting side and nothing else. Reading any other figure throws, so no view can show a zero for one that is not loaded. */
const SIDE_ONLY = Object.create(Array.prototype);
for (let k = 1; k < 32; k++) Object.defineProperty(SIDE_ONLY, k, { get() { throw new Error("innings figures are not loaded: await store.ready before reading them"); } });

/** `matches-core.json` (build.py `split_matches`) in the shape of matches.json, each innings cut to its batting side. */
function fromCore({ it, ...M }) {
  M.inn = it.map((sides, m) => sides.map((s) => Object.setPrototypeOf([s === 0 ? M.a[m] : s === 1 ? M.b[m] : -1 - s], SIDE_ONLY)));
  return M;
}

/** The rest of each innings (`matches-inn.json`) joined onto a slim table; false when the two are not parts of one build. */
function addInnings(M, doc) {
  if (!M.stamp) return true; // already whole
  if (doc?.stamp !== M.stamp) return false;
  let k = 0;
  M.inn = M.inn.map((rows) => rows.map(([side]) => {
    const row = [side];
    for (const col of doc.cols) row.push(col[k]);
    row.push(...doc.tops[k++]);
    return row;
  }));
  delete M.stamp;
  return true;
}

/**
 * @param {{ base?: string, fetchJson?: (p: string) => Promise<any>, urlFor?: (url: string) => string, wrapKey?: string, deferMatches?: boolean, lazyMatches?: boolean }} [opts]
 * `urlFor`: maps each file's URL before it is fetched (the site adds a content version, so the browser can keep the file for good).
 * `deferMatches`: return once the index is in and keep `matches.json` on `store.ready`. The home rail only needs fixtures;
 * player, team and fancy pages wait for `ready` (it attaches `M` and `n`).
 */
export async function createStore({ base = "data/", fetchJson, urlFor, wrapKey, deferMatches = false, lazyMatches = false } = {}) {
  const get = fetchJson || (async (p) => {
    const r = await fetch(urlFor ? urlFor(base + p) : base + p, { credentials: "same-origin" });
    if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
    return await unwrap(await r.json(), wrapKey);
  });
  // Start matches with the index so home can paint sooner, but if meta/index fail first the floating
  // matches promise must not become an unhandledRejection (og card load with no data origin).
  const matchesP = lazyMatches && deferMatches ? null : get("matches.json");
  let meta, index;
  try {
    [meta, index] = await Promise.all([get("meta.json"), get("index.json")]);
  } catch (e) {
    matchesP?.catch(() => {});
    throw e;
  }
  const store = new Store(meta, index, deferMatches ? null : await matchesP, get);
  const attach = (doc) => {
    store.M = doc;
    store.n = doc.id.length;
    return store;
  };
  if (matchesP) store.ready = matchesP.then(attach);
  else {
    // The site reads the same table in two parts (build.py `split_matches`): smaller together, and the player page needs only the first.
    // A build without them has matches.json alone, which is what every other reader of the data takes.
    let part, history, view;
    const core = () => part ||= get("matches-core.json").then(fromCore);
    const whole = () => get("matches.json").then(attach);
    const both = () => Promise.all([core(), get("matches-inn.json")]).then(([M, doc]) => (addInnings(M, doc) ? attach(M) : whole()), whole);
    Object.defineProperty(store, "ready", { get: () => history ||= both() });
    // A view of this store over the first part, for a page that reads only each innings' side. The store's own `M` stays absent until the whole table is in.
    store.slim = () => history || (view ||= core().then((M) => {
      store.columns = M; // the resolver's activity counts need only the match columns
      return Object.assign(Object.create(store), { M, n: M.id.length, _columns: new Map() });
    }, () => store.ready));
  }
  if (!deferMatches) await store.ready;
  return store;
}

const checkedSets = new WeakMap();
/** The scraped matches whose ball-by-ball passed the scorecard check (`bb`), as a set. */
function checkedBalls(M) {
  let set = checkedSets.get(M);
  if (!set) checkedSets.set(M, (set = new Set(M.bb || [])));
  return set;
}

export class Store {
  constructor(meta, index, M, get) {
    this.meta = meta;
    this.index = index;
    this.M = M;
    this.P = index.players;
    this.get = get;
    this.shards = new Map();
    this.nshard = index.nshard;
    this.teams = index.teams;
    this.venues = index.venues;
    this.events = index.events;
    this.n = M?.id?.length || 0;
    this.ready = Promise.resolve(this);
    this.fixtures = null;
    this._columns = new Map();
    this._families = new Map();
    this._eventNorm = this.events.map(norm);
  }

  /**
   * Load the optional matches.json columns `names` (`ov`, `fow`, `fowb`) from their own files and attach them to `M` under the same names.
   * Called by the views that read a column (`useMatchColumns` / the mobile twin); a build that still carries it inline (an older data build) needs no request.
   * The files keep the columnar shape of matches.json (`{ ov: [...] }`); a view that never asks never downloads them.
   */
  async loadColumns(...names) {
    if (!this.M) await this.ready;
    const pending = [];
    for (const name of names.flat()) {
      const file = MATCH_COLUMN_FILES[name];
      if (!file || this.M[name]) continue;
      let p = this._columns.get(name);
      if (!p) {
        p = this.get(file).then((doc) => {
          if (doc && Array.isArray(doc[name])) this.M[name] = doc[name];
          if (doc?.tgo) this.M.tgo = doc.tgo; // rain-cut chase lengths ride with the over tapes
        }).catch(() => {
          // A build with no file for this column (an older/minimal data build) just leaves it absent: the views already show their no-data state.
          // A failed read is not kept (the next ask tries again).
          if (this._columns.get(name) === p) this._columns.delete(name);
        });
        this._columns.set(name, p);
      }
      pending.push(p);
    }
    await Promise.all(pending);
  }

  /** Optional player-shard families a view can load: `mw` batter vs pace/spin, `pt` partnerships, `ph` phase runs, `bw` bowler vs hand. */
  static PLAYER_FAMILIES = ["mw", "pt", "ph", "bw"];

  /** One family of one shard, from its own file (`p/NN-mw.json`); merged onto the shard so playerRows/pairRows read it as before. */
  async _shardFamily(n, name) {
    const d = await this.shard(n);
    if (d[name]) return d;
    const key = `${n}:${name}`;
    let p = this._families.get(key);
    if (!p) {
      p = this.get(`p/${String(n).padStart(2, "0")}-${name}.json`).then((doc) => {
        if (doc && doc[name]) d[name] = doc[name];
      }).catch(() => {
        // A build with no such family (an older/minimal data build) leaves it absent; the view's no-data path shows.
        if (this._families.get(key) === p) this._families.delete(key);
      });
      this._families.set(key, p);
    }
    await p;
    return d;
  }

  /**
   * A player's records against named opponents in one format (official ball-by-ball, career): `vs` as batter, `vb` as bowler, each with how many of
   * his innings the ball-by-ball covers, the side he has more balls on first. A side with nothing covered loads no file; a side with no records is left out.
   */
  async headToHead(pidx, fmt) {
    const f = FORMATS.indexOf(fmt), n = this.shardOf(pidx);
    const { bat, bowl } = await this.playerRows(pidx);
    const sides = await Promise.all([["vs", bat], ["vb", bowl]].map(async ([side, list]) => {
      const cover = ballCoverage(list, f);
      return { side, cover, rows: cover.covered ? headToHeadRows((await this._shardFamily(n, side))[side], pidx, f) : [] };
    }));
    const balls = (s) => s.rows.reduce((sum, r) => sum + r.balls, 0);
    return sides.filter((s) => s.rows.length).sort((x, y) => balls(y) - balls(x));
  }

  /** A player's career record by phase in one format, one entry per side with its coverage, the side he has more balls on first. Empty for a Test. */
  async phaseRecords(pidx, fmt) {
    const f = FORMATS.indexOf(fmt);
    if (!phaseWindows(fmt)) return [];
    const { bat, bowl } = await this.playerRows(pidx);
    const covers = [ballCoverage(bat, f), ballCoverage(bowl, f)];
    if (!covers.some((c) => c.covered)) return [];
    const cols = (await this._shardFamily(this.shardOf(pidx), "phs")).phs;
    const balls = (s) => s.rows.reduce((sum, r) => sum + r.balls, 0);
    return covers.map((cover, side) => ({ side, cover, rows: cover.covered ? phaseRecordRows(cols, pidx, f, side) : [] }))
      .filter((s) => s.rows.length).sort((x, y) => balls(y) - balls(x));
  }

  /** Load the optional player families (`mw`, `pt`, `ph`, `bw`) this view reads for one player. */
  async loadPlayerFamilies(pidx, names = Store.PLAYER_FAMILIES) {
    await Promise.all(names.map((name) => this._shardFamily(this.shardOf(pidx), name)));
    return this;
  }

  teamName(i, short = false) {
    const t = this.teams[i];
    if (!t) return "?";
    return t.g && !short ? `${t.n} (W)` : t.n;
  }
  venueName(i) { return this.venues[i]; }
  playerName(i) { return this.P.nm[i]; }
  /** The address of a player's page: by permanent id, never by position (`player-ref.js`). */
  playerPath(i) { return `/player/${this.P.id[i] ?? i}`; }
  genderOfTeam(i) { return this.teams[i]?.g ?? 0; }

  /** home / away / neutral for team `t` in match `m`; null when the host is unknown. */
  venueType(m, t) {
    const h = this.M.h[m];
    if (h === -1) return "neutral";
    if (h === -2 || h == null) return null;
    const host = this.index.hosts[h];
    if (this.teams[t].n === host) return "home";
    const other = this.M.a[m] === t ? this.M.b[m] : this.M.a[m];
    return this.teams[other].n === host ? "away" : "neutral";
  }

  /** true when `t` batted first in match m, null if unknown (provisional data has no innings). */
  battedFirst(m, t) {
    const fi = this.M.fi[m];
    return fi < 0 ? null : fi === t;
  }

  matchMeta(m) {
    const M = this.M;
    return { m, id: M.id[m], date: M.d[m], fmt: M.f[m], g: M.g[m], intl: M.i[m], e: M.e[m], v: M.v[m], a: M.a[m],
      b: M.b[m], w: M.w[m], r: M.r[m], pv: M.pv[m], q: M.q[m] };
  }

  shardOf(pidx) {
    const id = this.P.id[pidx];
    const n = parseInt(id, 16);
    return Number.isNaN(n) ? 0 : n % this.nshard;
  }

  async shard(n) {
    if (!this.shards.has(n)) {
      const p = this.get(`p/${String(n).padStart(2, "0")}.json`);
      this.shards.set(n, p);
      p.catch(() => { if (this.shards.get(n) === p) this.shards.delete(n); }); // a failed read is not kept: the next ask tries again
    }
    return this.shards.get(n);
  }

  umpireShardOf(uidx) {
    const id = this.index.umpires?.id?.[uidx];
    if (!id) return 0;
    const n = parseInt(id, 16);
    return Number.isNaN(n) ? 0 : n % this.nshard;
  }

  async umShard(n) {
    this.umShards ||= new Map();
    if (!this.umShards.has(n)) {
      const p = this.get(`um/${String(n).padStart(2, "0")}.json`);
      this.umShards.set(n, p);
      p.catch(() => { if (this.umShards.get(n) === p) this.umShards.delete(n); });
    }
    return this.umShards.get(n);
  }

  /** On-field / TV / reserve / referee stands and DRS reviews for one umpire, oldest first. Empty when the build has no `um` flag. */
  async umpireRows(uidx) {
    if (!this.index.um) return { stand: [], rev: [] };
    let d;
    try { d = await this.umShard(this.umpireShardOf(uidx)); } catch { return { stand: [], rev: [] }; }
    const stand = [], rev = [];
    const s = d?.stand || {};
    for (let k = 0; k < (s.u?.length || 0); k++) {
      if (s.u[k] !== uidx) continue;
      const m = s.m[k];
      stand.push({ m, date: this.M.d[m], fmt: this.M.f[m], g: this.M.g[m], role: s.role[k],
        wd: this.M.wd?.[m] ?? 0, nb: this.M.nb?.[m] ?? 0, bl: this.M.bl?.[m] ?? 0,
        lb: this.M.lb?.[m] ?? 0, bw: this.M.bw?.[m] ?? 0 });
    }
    const r = d?.rev || {};
    for (let k = 0; k < (r.u?.length || 0); k++) {
      if (r.u[k] !== uidx) continue;
      const m = r.m[k];
      rev.push({ m, date: this.M.d[m], fmt: this.M.f[m], d: r.d[k], uc: r.uc[k], b: r.b[k] });
    }
    const ord = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.m - y.m);
    return { stand: stand.sort(ord), rev: rev.sort(ord) };
  }

  umpireName(i) { return this.index.umpires?.nm?.[i] || "?"; }

  /** The rows of one named competition (`ev/E.json`: same columns as a player file, all its seasons), or null when the build has none for it (an older build, or the unnamed group). */
  async eventFile(e) {
    if (!this.index.ev?.includes(e)) return null;
    this.evs ||= new Map();
    if (!this.evs.has(e)) {
      const p = this.get(`ev/${e}.json`);
      this.evs.set(e, p);
      p.catch(() => { if (this.evs.get(e) === p) this.evs.delete(e); }); // a failed read is not kept: the next ask tries again
    }
    return this.evs.get(e);
  }

  /** The full scorecard of match `m` (`sc/NNN.json`), or null when the build has none for it (an older build, or a match with totals only). */
  async matchSheet(m) {
    const shards = this.index.sc, id = this.M.id?.[m];
    if (!shards || !id) return null;
    const n = sheetBucket(id, shards);
    this.sheets ||= new Map();
    if (!this.sheets.has(n)) {
      const p = this.get(`sc/${String(n).padStart(3, "0")}.json`);
      this.sheets.set(n, p);
      p.catch(() => { if (this.sheets.get(n) === p) this.sheets.delete(n); }); // a failed read is not kept: the next ask tries again
    }
    return (await this.sheets.get(n))?.[id] || null;
  }

  async progShard(n) {
    this.prog ||= new Map();
    if (!this.prog.has(n)) {
      const p = this.get(`pp/${String(n).padStart(2, "0")}.json`);
      this.prog.set(n, p);
      p.catch(() => { if (this.prog.get(n) === p) this.prog.delete(n); }); // a failed read is not kept: the next ask tries again
    }
    return this.prog.get(n);
  }

  /**
   * One player's batting progression, innings of ten balls or more: `{ m, i, b, r, x }` with `x` his runs after 10 / 20 / 30 / 50 / 75 / 100 / 150 balls faced (null where he was out or still short of it).
   * Read from the progression shard (`pp/NN.json`) only when asked, so the player files stay as they were; [] when the data has none (an older build, or he never faced ten balls).
   */
  async playerProgression(pidx) {
    if (!this.index.pp) return [];
    let d;
    try { d = await this.progShard(this.shardOf(pidx)); } catch { return []; }
    const out = [];
    for (let k = 0; k < (d?.p?.length || 0); k++) if (d.p[k] === pidx) out.push({ m: d.m[k], i: d.i[k], b: d.b[k], r: d.r[k], x: [1, 2, 3, 4, 5, 6, 7].map((n) => d[`x${n}`]?.[k] ?? null) }); // an older build has only x1-x3
    return out;
  }

  _row(m, t, extra) {
    const M = this.M;
    return { m, date: M.d[m], fmt: M.f[m], g: M.g[m], intl: M.i[m], e: M.e[m], v: M.v[m], pv: M.pv[m], q: M.q[m], bb: checkedBalls(M).has(m),
      home: this.venueType(m, t), bf: this.battedFirst(m, t), ti: teamInningNo(M.inn?.[m], t, extra?.i), ...extra };
  }

  /** Every batting innings and bowling spell of one player, joined to its match, oldest first. */
  async playerRows(pidx) {
    const d = await this.shard(this.shardOf(pidx));
    const bat = [], bowl = [];
    const b = d.bat || {};
    const ph = d.ph || {};
    const phBy = new Map();
    for (let k = 0; k < (ph.p?.length || 0); k++) {
      if (ph.p[k] !== pidx) continue;
      phBy.set(`${ph.m[k]}:${ph.i[k]}`, {
        r: [ph.r0[k], ph.r1[k], ph.r2[k]],
        b: [ph.b0[k], ph.b1[k], ph.b2[k]],
        f: [ph.f0[k], ph.f1[k], ph.f2[k]],
        s: [ph.s0[k], ph.s1[k], ph.s2[k]],
      });
    }
    const mw = d.mw || {};
    const mwBy = new Map();
    for (let k = 0; k < (mw.p?.length || 0); k++) {
      if (mw.p[k] !== pidx) continue;
      mwBy.set(`${mw.m[k]}:${mw.i[k]}`, {
        pace: [mw.pr[k], mw.pb[k], mw.po[k], mw.pf[k], mw.ps[k], mw.pd[k]],
        spin: [mw.sr[k], mw.sb[k], mw.so[k], mw.sf[k], mw.ss[k], mw.sd[k]],
      });
    }
    for (let k = 0; k < (b.p?.length || 0); k++) {
      if (b.p[k] !== pidx) continue;
      bat.push(this._row(b.m[k], b.t[k], { i: b.i[k], t: b.t[k], opp: b.q[k], o: b.o[k], r: b.r[k], b: b.b[k], f: b.f[k],
        s: b.s[k], bd: Number.isFinite(b.f[k]) && Number.isFinite(b.s[k]) ? b.f[k] + b.s[k] : null, k: b.k[k], tb: b.tb[k], mt: b.mt[k],
        ph: phBy.get(`${b.m[k]}:${b.i[k]}`) || null,
        mw: mwBy.get(`${b.m[k]}:${b.i[k]}`) || null }));
    }
    const w = d.bowl || {};
    const bw = d.bw || {};
    const bwBy = new Map();
    for (let k = 0; k < (bw.p?.length || 0); k++) {
      if (bw.p[k] !== pidx) continue;
      bwBy.set(`${bw.m[k]}:${bw.i[k]}`, {
        lhb: [bw.lr[k], bw.lb[k], bw.lo[k], bw.lf[k], bw.ls[k], bw.ld[k]],
        rhb: [bw.rr[k], bw.rb[k], bw.ro[k], bw.rf[k], bw.rs[k], bw.rd[k]],
      });
    }
    for (let k = 0; k < (w.p?.length || 0); k++) {
      if (w.p[k] !== pidx) continue;
      bowl.push(this._row(w.m[k], w.t[k], { i: w.i[k], t: w.t[k], opp: w.q[k], w: w.w[k], c: w.c[k], n: w.n[k],
        kd: w.kd?.[k] ?? null,
        bw: bwBy.get(`${w.m[k]}:${w.i[k]}`) || null }));
    }
    const fld = [];
    const f = d.fld || {};
    for (let k = 0; k < (f.p?.length || 0); k++) {
      if (f.p[k] !== pidx) continue;
      fld.push(this._row(f.m[k], f.t[k], { i: f.i[k], t: f.t[k], opp: f.q[k], ct: f.ct[k], st: f.st[k] }));
    }
    const xi = new Set();
    const x = d.xi || {};
    for (let k = 0; k < (x.p?.length || 0); k++) if (x.p[k] === pidx) xi.add(x.m[k]);
    const ord = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.m - y.m || x.i - y.i);
    return { bat: bat.sort(ord), bowl: bowl.sort(ord), fld: fld.sort(ord), xi };
  }

  /**
   * One row per match from his batting, bowling and fielding rows (the rows a points stat is read from): `pts` = runs + 20 per wicket + 10 per catch + 25 per stumping,
   * with `r`, `w`, `ct`, `st` and, as the chart's second figure, balls faced (`b`). A match he only fielded in still has a row.
   */
  pointsRows(all) {
    const by = new Map();
    const slot = (r) => {
      let x = by.get(r.m);
      if (!x) { x = this._row(r.m, r.t, { t: r.t, opp: r.opp, r: 0, b: 0, w: 0, n: 0, ct: 0, st: 0, o: null }); x.ti = null; by.set(r.m, x); }
      return x;
    };
    for (const r of all.bat || []) { const x = slot(r); x.r += r.r; x.b += r.b; if (x.o == null) x.o = r.o; }
    for (const r of all.bowl || []) { const x = slot(r); x.w += r.w; x.n += r.n; }
    for (const r of all.fld || []) { const x = slot(r); x.ct += r.ct; x.st += r.st; }
    for (const x of by.values()) x.pts = x.r + 20 * x.w + 10 * x.ct + 25 * x.st;
    return [...by.values()].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.m - y.m));
  }

  /** Partnerships between two players (any order), oldest first. */
  async pairRows(p1, p2) {
    const [a, b] = p1 < p2 ? [p1, p2] : [p2, p1];
    const d = await this._shardFamily(this.shardOf(a), "pt");
    const t = d.pt || {};
    const out = [];
    for (let k = 0; k < (t.a?.length || 0); k++) {
      if (t.a[k] !== a || t.b[k] !== b) continue;
      const m = t.m[k];
      // the batting team is whichever team both players belong to in that match: read from the innings array
      const inn = this.M.inn[m][t.i[k] - 1];
      const team = inn ? inn[0] : -1;
      out.push(this._row(m, team, { i: t.i[k], t: team, open: t.o[k], w: t.w[k], r: t.r[k], n: t.n[k], ra: t.ra[k],
        rb: t.rb[k], x: t.x[k], kd: t.kd[k], a, b, opp: inn ? (this.M.a[m] === team ? this.M.b[m] : this.M.a[m]) : -1 }));
    }
    return out.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.m - y.m || x.i - y.i));
  }

  async loadFixtures() {
    if (!this.fixtures) this.fixtures = await this.get("fixtures.json").catch(() => []);
    return this.fixtures;
  }

  freshness() {
    const me = this.meta;
    // the base data's newest date: `newest_base`, or an older build's `newest_<source>` key (never print "undefined" when neither is there)
    const base = me.newest_base ?? Object.entries(me).find(([k, v]) => /^newest_/.test(k) && !/provisional/.test(k) && typeof v === "string")?.[1] ?? null;
    return { newestBase: base, provisionalIncluded: !!me.provisional_included,
      provisionalMatches: me.provisional_matches || 0, newestProvisional: me.newest_provisional || null,
      builtAt: me.built_at };
  }
}
