// A team's squad for the team page: the players who turned out in its last fixtures of a format, with the role from the profiles table (PROJECT_GUIDE 5.9). Pure, shared by the site and the app.

const GROUP = { BAT: "bat", WK: "bat", BWL: "bowl", AR: "ar" };
export const SQUAD_GROUPS = [["all", "All"], ["bat", "Bat"], ["bowl", "Bowl"], ["ar", "AR"]];

/** bat / bowl / ar for a profile role code (a keeper is a batter), or null when the profile has none. */
export const roleGroup = (code) => GROUP[code] || null;

/** Store indices of the team's regulars in a format: on the books for the team, seen since the start of its last `nFx` fixtures, most appearances first. */
export function squadPlayers(store, teamIdx, fmt, nFx = 10, max = 24) {
  const M = store.M;
  if (!M || fmt < 0) return [];
  let cutoff = null, seen = 0;
  for (let m = store.n - 1; m >= 0 && seen < nFx; m--) {
    if (M.f[m] === fmt && (M.a[m] === teamIdx || M.b[m] === teamIdx)) { cutoff = M.d[m]; seen++; }
  }
  if (cutoff == null) return [];
  const out = [];
  for (let i = 0; i < store.P.id.length; i++) if (store.P.tm[i] === teamIdx && store.P.last[i] >= cutoff && ((store.P.fm[i] >> fmt) & 1)) out.push(i);
  return out.sort((x, y) => store.P.n[y] - store.P.n[x]).slice(0, max);
}

/** Rows for the list: `{ p, pid, name, group, role }` (role = the profile's label for it, "" when unknown). */
export function squadRows(players, { idOf, nameOf, profiles }) {
  return players.map((p) => {
    const code = profiles?.p?.[idOf(p)]?.r;
    return { p, pid: idOf(p), name: nameOf(p), group: roleGroup(code), role: code ? profiles?.l?.r?.[code] || code : "" };
  });
}

/** Counts for the filter chips: `{ all, bat, bowl, ar }`. */
export function squadCounts(rows) {
  const c = { all: rows.length, bat: 0, bowl: 0, ar: 0 };
  for (const r of rows) if (r.group) c[r.group]++;
  return c;
}

export const filterSquad = (rows, group) => (group === "all" ? rows : rows.filter((r) => r.group === group));
