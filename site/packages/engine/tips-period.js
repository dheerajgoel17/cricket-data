// The Tips page's month filter, shared by the site and the app. Pure; no DOM.

/** The local-time window of a month key ("2026-11"), as the ISO times the feed takes; null for "all time" or a bad key. */
export function monthRange(key) {
  const m = /^(\d{4})-(\d{2})$/.exec(key || "");
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1;
  if (mo < 0 || mo > 11) return null;
  return { from: new Date(y, mo, 1).toISOString(), to: new Date(y, mo + 1, 1).toISOString() };
}

/** "All time" plus a chip per calendar month from the first settled tip to now (newest first, at most six); none when the record spans one month. */
export function monthChips(first, now = new Date()) {
  const start = new Date(first || "");
  if (Number.isNaN(start.getTime())) return [];
  const months = [];
  const floor = new Date(start.getFullYear(), start.getMonth(), 1);
  for (let d = new Date(now.getFullYear(), now.getMonth(), 1); d >= floor && months.length < 6; d = new Date(d.getFullYear(), d.getMonth() - 1, 1)) {
    const label = d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: "short" } : { month: "short", year: "2-digit" });
    months.push([`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label]);
  }
  return months.length > 1 ? [["all", "All time"], ...months] : [];
}

/** Running total of per-tip units, rounded to four places: the points of the units curve. */
export function cumulative(units) {
  const out = [];
  for (const u of units || []) out.push(Math.round(((out[out.length - 1] ?? 0) + Number(u)) * 10000) / 10000);
  return out;
}
