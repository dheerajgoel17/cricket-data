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

/** Profile subtitle parts for a squad row: role label, batting hand code, bowling-style label (only when known — never guessed). */
export function squadProfileLine(profiles, pid) {
  const p = pid ? profiles?.p?.[pid] : null;
  if (!p) return { role: "", detail: "" };
  const l = profiles?.l || {}, parts = [];
  const role = p.r ? (l.r?.[p.r] || p.r) : "";
  if (role) parts.push(role);
  if (p.b) parts.push(p.b);
  if (p.w) parts.push(l.w?.[p.w] || p.w);
  return { role, detail: parts.join(" · ") };
}

/** Rows for the list: `{ p, pid, name, group, role, detail }` (`detail` = role · hand · style when known). */
export function squadRows(players, { idOf, nameOf, profiles }) {
  return players.map((p) => {
    const pid = idOf(p);
    const code = profiles?.p?.[pid]?.r;
    const { role, detail } = squadProfileLine(profiles, pid);
    return { p, pid, name: nameOf(p), group: roleGroup(code), role, detail };
  });
}

/** Counts for the filter chips: `{ all, bat, bowl, ar }`. */
export function squadCounts(rows) {
  const c = { all: rows.length, bat: 0, bowl: 0, ar: 0 };
  for (const r of rows) if (r.group) c[r.group]++;
  return c;
}

export const filterSquad = (rows, group) => (group === "all" ? rows : rows.filter((r) => r.group === group));
