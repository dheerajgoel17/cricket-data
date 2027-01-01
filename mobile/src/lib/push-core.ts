// The pure half of notifications (no native module, no network): what the app keeps, what it sends to `/api/push`, and which screen a tap may open.
import { MAX_LINES, MAX_PLAYERS, MAX_TEAMS, PUSH_DEFAULTS } from "@cricket/engine/push.js";
import { FORMATS } from "@cricket/engine/util.js";

export type PushSettings = {
  /** The master switch. Off until the person turns it on. */
  on: boolean;
  prefs: Record<string, boolean>;
  /** Quiet hours in the phone's own time, minutes after midnight. */
  quiet: { on: boolean; from: number; to: number };
};

export const DEFAULT_SETTINGS: PushSettings = { on: false, prefs: { ...PUSH_DEFAULTS }, quiet: { on: false, from: 22 * 60, to: 7 * 60 } };

/** A local minute of the day as the same moment's UTC minute (`offset` is `Date#getTimezoneOffset`): the server needs no time zone. */
export const toUtcMinute = (local: number, offset = new Date().getTimezoneOffset()) => (((local + offset) % 1440) + 1440) % 1440;

export function quietBody(q: PushSettings["quiet"], offset?: number) {
  return q.on && q.from !== q.to ? { from: toUtcMinute(q.from, offset), to: toUtcMinute(q.to, offset) } : null;
}

export const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export type Watch = { lines: { pid: string; stat: string; line: number; fmt: string; idx: number }[]; players: string[]; teams: string[]; fixtures?: string[]; events?: Record<string, { at: number; kinds: string[] }> };
export const NO_WATCH: Watch = { lines: [], players: [], teams: [] };

/** The saved keys (`prop:idx:stat:line:fmt`, `player:idx`, `team:idx`) as the ids and names the server matches. A key the stats data does not know is left out. */
export function watchFromKeys(keys: string[], who: { pid: (idx: number) => string | undefined; team: (idx: number) => string | undefined }): Watch {
  const w: Watch = { lines: [], players: [], teams: [] };
  for (const key of keys) {
    const [kind, i, stat, line, fmt] = key.split(":");
    const idx = Number(i);
    if (!Number.isInteger(idx) || idx < 0) continue;
    if (kind === "team") { const name = who.team(idx); if (name) w.teams.push(name.slice(0, 60)); continue; }
    const pid = who.pid(idx);
    if (!pid) continue;
    if (kind === "player") w.players.push(pid);
    else if (kind === "prop" && stat && FORMATS[Number(fmt)] && Number.isFinite(Number(line))) w.lines.push({ pid, stat, line: Number(line), fmt: FORMATS[Number(fmt)], idx });
  }
  // the newest saves are last in the list: they are the ones kept past the server's limit
  return { lines: w.lines.slice(-MAX_LINES), players: w.players.slice(-MAX_PLAYERS), teams: w.teams.slice(-MAX_TEAMS) };
}

/** For the push-token listener. Asking for the token fires that listener, and the sync it starts asks again: only a token not seen yet may start one, or they call each other without end. */
export function onNewToken(known: string | undefined, fn: () => void): (token: { data: unknown }) => void {
  let seen = known;
  return (token) => {
    const next = String(token.data);
    if (next === seen) return;
    seen = next;
    fn();
  };
}

const SCREENS = /^\/(saved|notifications|fixture\/[A-Za-z0-9%._~-]+(\/fancy)?|player\/(\d+|[0-9a-f]{8})(\?[A-Za-z0-9_=&.%-]*)?)$/;

/** The screen a tapped notification opens: only the app's own match, player and saved screens, whatever the message says. */
export function appPathFromData(data: unknown): string | null {
  const url = (data as { url?: unknown } | null)?.url;
  return typeof url === "string" && url.length < 300 && SCREENS.test(url) ? url : null;
}
