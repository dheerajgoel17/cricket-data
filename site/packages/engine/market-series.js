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

/** A session / run line group per overs, in order: `{ overs, points: [{ t, a, b }] }` (a, b the two numbers the source shows). */
function groups(rows, a, b, overs) {
  const by = new Map();
  for (const r of rows) {
    const x = num(r[a]), y = num(r[b]);
    if (x == null && y == null) continue;
    const key = String(r[overs] || "");
    if (!by.has(key)) by.set(key, []);
    const list = by.get(key), last = list.at(-1);
    if (!last || last.a !== x || last.b !== y) list.push({ t: Date.parse(r.at), a: x, b: y, runs: num(r.runs), wkts: num(r.wkts), over: num(r.overs), inn: num(r.cur_inn) });
  }
  return [...by].map(([o, points]) => ({ overs: o, points: thin(points) })).sort((p, q) => (Number(p.overs) || 0) - (Number(q.overs) || 0));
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
