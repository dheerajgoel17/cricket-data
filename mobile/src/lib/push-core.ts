// The pure half of notifications (no native module, no network): what the app keeps, what it sends to `/api/push`, and which screen a tap may open.
import { MAX_LINES, MAX_PLAYERS, MAX_TEAMS, PUSH_DEFAULTS } from "@cricket/engine/push.js";
import { FORMATS } from "@cricket/engine/util.js";
import { parseSavedKey } from "@cricket/storage";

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

/** The saved keys (`@cricket/storage`) as the ids and names the server matches. A key that names no one for sure (an old one, by position) is left out. */
export function watchFromKeys(keys: string[], who: { at: (pid: string) => number; team: (idx: number) => string | undefined }): Watch {
  const w: Watch = { lines: [], players: [], teams: [] };
  for (const key of keys) {
    const [kind, i] = key.split(":");
    if (kind === "team") { const name = /^\d+$/.test(i) ? who.team(Number(i)) : undefined; if (name) w.teams.push(name.slice(0, 60)); continue; }
    const saved = parseSavedKey(key);
    if (!saved?.pid) continue;
    if (saved.kind === "player") { w.players.push(saved.pid); continue; }
    // `idx` (this build's position) only builds the link an older app opens; the server matches on the id
    const idx = who.at(saved.pid);
    if (idx >= 0 && FORMATS[saved.fmt] && Number.isFinite(saved.line)) w.lines.push({ pid: saved.pid, stat: saved.stat, line: saved.line, fmt: FORMATS[saved.fmt], idx });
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
