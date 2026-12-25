// Notifications: permission, the FCM token and the registration with `/api/push`. Android only for now (an iPhone build would need Apple's push set up first), and every call
// into the native module is guarded, so a build without Firebase's config, an older installed app or the browser just says "not available". Docs: docs/MOBILE.md "Notifications".
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import { requireOptionalNativeModule } from "expo";
import { EVENT_CHANNEL } from "@cricket/engine/match-events.js";
import { MAX_FIXTURES, PUSH_CATEGORIES } from "@cricket/engine/push.js";
import { SITE_URL, USER_AGENT } from "@/lib/config";
import { DEFAULT_SETTINGS, NO_WATCH, quietBody, type PushSettings, type Watch } from "@/lib/push-core";
import { storage } from "@/lib/storage";

type Lib = typeof import("expo-notifications");

const FOLLOW = "push-follow-v1", SETTINGS = "push-settings-v1", REG = "push-reg-v1", SECRET = "push-secret-v1", WATCH = "push-watch-v1", OFFERED = "push-offered-v1";
/** The server forgets a device it has not heard from in months, so an unchanged registration is sent again weekly. */
const REFRESH_MS = 7 * 864e5;

type Registration = { token: string; sent: string; at: number };

let lib: Lib | null | undefined;
/** The native module, or null (not Android, or a binary built without it). */
export function notifications(): Lib | null {
  if (Platform.OS !== "android") return null;
  // asked of the native side first, as `frost.tsx` does: requiring the package in a binary without it is reported as a crash, not thrown to us
  if (lib === undefined) lib = requireOptionalNativeModule("ExpoPushTokenManager") ? (require("expo-notifications") as Lib) : null; // eslint-disable-line @typescript-eslint/no-require-imports
  return lib;
}

export const readSettings = () => storage.get(SETTINGS, DEFAULT_SETTINGS) as PushSettings;
export const subscribeSettings = (fn: () => void) => storage.subscribe(SETTINGS, fn);
export const readRegistration = () => storage.get(REG, null) as Registration | null;
export const subscribeRegistration = (fn: () => void) => storage.subscribe(REG, fn);
export function saveSettings(next: Partial<PushSettings>) { storage.set(SETTINGS, { ...readSettings(), ...next }); }

/** Matches followed one by one (the bell on a match page), kept on the phone; one that started over a week ago is dropped. */
/** `kinds`: what the bell picked for it, `at`: when. A match followed before the choice existed has neither. */
export type Followed = { id: string; start: string; kinds?: string[]; at?: number };
const NONE: Followed[] = [];
export const readFollowed = () => storage.get(FOLLOW, NONE) as Followed[];
export const subscribeFollowed = (fn: () => void) => storage.subscribe(FOLLOW, fn);
const followedIds = (now = Date.now()) => readFollowed().filter((f) => !(now - Date.parse(f.start) > 8 * 864e5)).map((f) => f.id);
export function setFollowed(match: Followed, on: boolean) {
  const keep = new Set(followedIds());
  const rest = readFollowed().filter((f) => f.id !== match.id && keep.has(f.id));
  storage.set(FOLLOW, on ? [...rest, match].slice(-MAX_FIXTURES) : rest);
}

const followedEvents = (ids: string[]) => Object.fromEntries(readFollowed().filter((f) => f.kinds && ids.includes(f.id)).map((f) => [f.id, { at: f.at ?? 0, kinds: f.kinds! }]));

export const offered = () => storage.get(OFFERED, false) as boolean;
export const markOffered = () => storage.set(OFFERED, true);

export type Permission = "granted" | "ask" | "denied";
export async function permission(): Promise<Permission | null> {
  const n = notifications();
  if (!n) return null;
  const p = await n.getPermissionsAsync();
  return p.granted ? "granted" : p.canAskAgain ? "ask" : "denied";
}

/** One Android channel per category, so each can also be silenced in the phone's settings. Android shows its permission prompt only once a channel exists. */
export async function ensureChannels(n: Lib) {
  for (const c of PUSH_CATEGORIES) await n.setNotificationChannelAsync(c.id, { name: c.label, description: c.hint, importance: n.AndroidImportance.DEFAULT });
  // a wicket is news now or not at all: it pops up, the rest wait in the tray
  await n.setNotificationChannelAsync(EVENT_CHANNEL.id, { name: EVENT_CHANNEL.label, description: EVENT_CHANNEL.hint, importance: n.AndroidImportance.HIGH });
}

function secret(): string {
  let s = storage.get(SECRET, "") as string;
  if (!s) {
    s = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
    storage.set(SECRET, s);
  }
  return s;
}

async function post(body: object): Promise<number> {
  const r = await fetch(`${SITE_URL}/api/push`, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT }, body: JSON.stringify(body) });
  return r.status;
}

async function remove(token: string) {
  const status = await post({ action: "remove", token, secret: secret() });
  // 403: the row is not ours to change (the secret was lost); deleting the token below is what stops it
  if (status !== 200 && status !== 403) throw new Error(`remove ${status}`);
}

/** Takes this phone off the server, then throws the token away, so nothing sent to it can arrive. A removal that fails is kept and tried again at the next sync. */
async function drop(n: Lib) {
  const reg = readRegistration();
  if (!reg) return;
  try { await remove(reg.token); storage.remove(REG); } finally { await n.unregisterForNotificationsAsync().catch(() => {}); }
}

async function syncOnce(watch: () => Promise<Watch>) {
  const n = notifications();
  if (!n || !SITE_URL) return;
  const s = readSettings();
  if (!s.on || (await permission()) !== "granted") return drop(n);
  await ensureChannels(n);
  let token = String((await n.getDevicePushTokenAsync()).data);
  const old = readRegistration();
  if (old && old.token !== token) await remove(old.token).catch(() => {});
  let saved: Watch;
  // a switch turned off must reach the server even when the saved list cannot be read just now
  try { saved = await watch(); storage.set(WATCH, saved); } catch { saved = storage.get(WATCH, NO_WATCH) as Watch; }
  const fixtures = followedIds();
  saved = { ...saved, fixtures, events: followedEvents(fixtures) };
  const body = () => ({ action: "register", token, secret: secret(), platform: "android", prefs: s.prefs, quiet: quietBody(s.quiet), watch: saved });
  if (old && old.sent === JSON.stringify(body()) && Date.now() - old.at < REFRESH_MS) return;
  let status = await post(body());
  if (status === 403) { // a token the server holds under another secret: take a new one
    await n.unregisterForNotificationsAsync();
    token = String((await n.getDevicePushTokenAsync()).data);
    status = await post(body());
  }
  if (status !== 200) throw new Error(`register ${status}`);
  storage.set(REG, { token, sent: JSON.stringify(body()), at: Date.now() });
}

let chain: Promise<unknown> = Promise.resolve();
/** Brings the server in line with the switches and the saved list. One at a time; false when it could not finish (it is tried again the next time the app is opened). */
export function sync(watch: () => Promise<Watch>): Promise<boolean> {
  const run = chain.then(() => syncOnce(watch)).then(() => true, () => false);
  chain = run;
  return run;
}

export type Enabled = "on" | "denied" | "unavailable";
/** The person asked for notifications: the system prompt (only now), then the token. The master switch goes on only when both work. */
export async function enable(): Promise<Enabled> {
  const n = notifications();
  if (!n) return "unavailable";
  markOffered();
  try {
    await ensureChannels(n);
    if (!(await n.requestPermissionsAsync()).granted) return "denied";
    await n.getDevicePushTokenAsync(); // throws in a build without Firebase's config
  } catch {
    return "unavailable";
  }
  saveSettings({ on: true });
  return "on";
}
