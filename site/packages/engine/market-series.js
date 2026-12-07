// The market_log rows of one match as the fixture page's two graphs read them: the favourite's match odds (back / lay) and each session / run line (by its overs).
// Pure (the route api/market.js reads the rows and serves this). Never smooths or invents a point: a change is a point, a repeat was never stored.
const num = (x) => { const n = Number(x); return Number.isFinite(n) && String(x ?? "").trim() !== "" ? n : null; };
const MAX = 240;

/** At most `max` points, the first and last always kept (the newest price is the one the page shows). */
export function thin(list, max = MAX) {
  if (list.length <= max) return list;
  const step = (list.length - 1) / (max - 1), out = [];
  for (let i = 0; i < max; i++) out.push(list[Math.round(i * step)]);
  return out;
}

/** A session / run line group per innings and overs, in order: `{ inn, overs, points: [{ t, a, b }] }` (a, b the two numbers the source shows; 0 is "not on offer", never a price). */
function groups(rows, a, b, overs) {
  const by = new Map();
  for (const r of rows) {
    const x = num(r[a]) || null, y = num(r[b]) || null;
    if (x == null && y == null) continue;
    const inn = num(r.cur_inn) || 1, o = String(r[overs] || ""), key = `${inn}|${o}`;
    if (!by.has(key)) by.set(key, { inn, overs: o, points: [] });
    const list = by.get(key).points, last = list.at(-1);
    if (!last || last.a !== x || last.b !== y) list.push({ t: Date.parse(r.at), a: x, b: y, runs: num(r.runs), wkts: num(r.wkts), over: num(r.overs), inn: num(r.cur_inn) });
  }
  return [...by.values()].map((g) => ({ ...g, points: thin(g.points) })).sort((p, q) => p.inn - q.inn || (Number(p.overs) || 0) - (Number(q.overs) || 0));
}

export function shapeSeries(rows) {
  const list = [...(rows || [])].filter((r) => Date.parse(r.at)).sort((p, q) => Date.parse(p.at) - Date.parse(q.at));
  const match = [];
  for (const r of list) {
    const back = num(r.back), lay = num(r.lay);
    if (back == null || lay == null) continue;
    const last = match.at(-1), fav = r.fav_abbr || r.fav_name || "";
    if (!last || last.back !== back || last.lay !== lay || last.fav !== fav) match.push({ t: Date.parse(r.at), back, lay, fav, runs: num(r.runs), wkts: num(r.wkts), over: num(r.overs), inn: num(r.cur_inn) });
  }
  const latest = list.at(-1) || null;
  return {
    asOf: latest ? new Date(latest.at).toISOString() : null,
    fav: latest?.fav_abbr || latest?.fav_name ? { abbr: latest.fav_abbr || "", name: latest.fav_name || "" } : null,
    match: thin(match),
    session: groups(list, "session_a", "session_b", "session_overs"),
    lambi: groups(list, "lambi_a", "lambi_b", "lambi_overs"),
  };
}

const r2 = (x) => Math.round(x * 100) / 100;
const lc = (x) => String(x ?? "").trim().toLowerCase();

/** Which side (0 or 1) a favourite label names: its abbr or name, any case; an exact match first, else a prefix that fits one side only ("nam" for Namibia). -1 when unsure. */
export function favIndex(fav, teams) {
  const f = lc(fav), keys = (teams || []).slice(0, 2).map((t) => [lc(t?.abbr), lc(t?.name)].filter(Boolean));
  if (!f || keys.length !== 2) return -1;
  const exact = keys.map((k) => k.includes(f));
  if (exact[0] !== exact[1]) return exact[0] ? 0 : 1;
  if (exact[0]) return -1;
  const near = keys.map((k) => k.some((x) => x.startsWith(f) || f.startsWith(x)));
  return near[0] !== near[1] ? (near[0] ? 0 : 1) : -1;
}

/**
 * The match odds as each side's own back and lay. The source gives one side's pair (the favourite's); the other side follows from the exchange identity: laying a side at L is
 * backing the other at L / (L - 1), and backing a side at B is laying the other at B / (B - 1) (no commission, no margin; two-way market). `points` are `match` points (`fav` is
 * the label the source used at that time, so a favourite that changes sides is followed). Null when the favourite cannot be told from the two sides.
 * `{ a: [{ t, back, lay }], b: [...] }`, the favourite's figures as read, the other's worked out (rounded to 2 places).
 */
export function sideSeries(points, teams) {
  let cur = -1;
  for (const p of points || []) if ((cur = favIndex(p.fav, teams)) >= 0) break;
  if (cur < 0) return null;
  const a = [], b = [];
  for (const p of points) {
    const i = favIndex(p.fav, teams);
    if (i >= 0) cur = i;
    if (!(p.back > 1 && p.lay > 1)) continue;
    const fav = { t: p.t, back: p.back, lay: p.lay }, other = { t: p.t, back: r2(p.lay / (p.lay - 1)), lay: r2(p.back / (p.back - 1)) };
    (cur === 0 ? a : b).push(fav);
    (cur === 0 ? b : a).push(other);
  }
  return { a, b };
}
