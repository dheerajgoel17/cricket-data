// A player is addressed by a permanent id (8 hex, `index.players.id`), never by a position in the data.
// A position (`idx`) is only an array index inside ONE build: ids are sorted before numbering, so a new player shifts those after them, and a position written
// into a link or a saved key soon points at someone else.
export const isPid = (s) => /^[0-9a-f]{8}$/.test(String(s ?? ""));

/**
 * What a `/player/<param>` address points at, given the ids of this build. `queryPid` (`?pid=`) wins over the path.
 * -> `{ pid, idx, moved }` (idx -1: not in this data; `moved`: the address should be rewritten to `/player/<pid>`),
 *    `{ legacy: n }` for an old position-only address, which can't be trusted to still mean the same person, else null.
 */
export function playerRef(param, queryPid, ids) {
  const pid = isPid(queryPid) ? queryPid : isPid(param) ? param : null;
  if (pid) return { pid, idx: ids.indexOf(pid), moved: param !== pid };
  return /^\d{1,6}$/.test(String(param ?? "")) ? { legacy: Number(param) } : null;
}
