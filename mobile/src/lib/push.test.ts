import { Platform } from "react-native";
import { PUSH_IDS } from "@cricket/engine/push.js";
import { appPathFromData, onNewToken, quietBody, toUtcMinute, watchFromKeys, DEFAULT_SETTINGS } from "@/lib/push-core";
import { enable, readRegistration, saveSettings, sync } from "@/lib/push";

const mockNative: any = { // eslint-disable-line @typescript-eslint/no-explicit-any

  AndroidImportance: { DEFAULT: 3 },
  granted: true,
  getPermissionsAsync: jest.fn(async (): Promise<unknown> => ({ granted: mockNative.granted, canAskAgain: false })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: mockNative.granted })),
  setNotificationChannelAsync: jest.fn(async () => null),
  getDevicePushTokenAsync: jest.fn(async () => ({ data: "t".repeat(64) })),
  unregisterForNotificationsAsync: jest.fn(async () => {}),
};
jest.mock("expo-notifications", () => mockNative);
jest.mock("expo", () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock("expo-crypto", () => ({ getRandomBytes: (n: number) => new Uint8Array(n).fill(171) }));
jest.mock("@/lib/config", () => ({ SITE_URL: "https://site.test", USER_AGENT: "FancyCash/test" }));
jest.mock("@/lib/storage", () => {
  const { createStorage, memoryAdapter } = jest.requireActual("@cricket/storage");
  return { storage: createStorage(memoryAdapter()) };
});

const sent: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let status = 200;
const watch = async () => ({ lines: [{ pid: "p1", stat: "runs", line: 24.5, fmt: "T20", idx: 0 }], players: [], teams: [] });

beforeAll(() => {
  jest.replaceProperty(Platform, "OS", "android");
  global.fetch = jest.fn(async (_url, init) => { sent.push(JSON.parse(String(init?.body))); return { status } as Response; }) as typeof fetch;
});

test("saved keys become ids and names; what the data does not know is left out", () => {
  const ids = ["000000a0", "000000a1"];
  const keys = ["prop:@000000a0:runs:24.5:0", "player:@000000a1", "team:0", "prop:@ffffffff:runs:1.5:0", "junk"];
  // keys saved by position name no one for sure: they are never read as whoever holds that number now
  const w = watchFromKeys([...keys, "prop:0:wickets:1.5:0", "player:0"], { at: (pid) => ids.indexOf(pid), team: (i) => ["Alpha"][i] });
  expect(w).toEqual({ lines: [{ pid: "000000a0", stat: "runs", line: 24.5, fmt: "T20", idx: 0 }], players: ["000000a1"], teams: ["Alpha"] });
});

test("quiet hours go to the server as UTC minutes, or not at all", () => {
  expect(toUtcMinute(60, -330)).toBe(1170); // 01:00 at UTC+5:30
  expect(quietBody(DEFAULT_SETTINGS.quiet)).toBeNull();
  expect(quietBody({ on: true, from: 1320, to: 420 }, 0)).toEqual({ from: 1320, to: 420 });
});

test("a tap opens only the app's own screens", () => {
  for (const url of ["/saved", "/fixture/2026-12-24-a-v-b", "/player/7?stat=runs&line=24.5&fmt=0&pid=p1", "/player/0a1b2c3d?stat=runs"]) expect(appPathFromData({ url })).toBe(url);
  for (const url of ["https://example.com", "//x", "/auth/callback", "/fixture/../saved/x", 4, undefined]) expect(appPathFromData({ url })).toBeNull();
});

test("nothing is registered while off; on registers once; switches and the master off reach the server", async () => {
  expect(await sync(watch)).toBe(true);
  expect(sent).toHaveLength(0);
  expect(await enable()).toBe("on");
  await sync(watch);
  await sync(watch);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ action: "register", platform: "android", secret: "ab".repeat(32) });
  expect(Object.keys(sent[0].prefs)).toEqual(PUSH_IDS);
  saveSettings({ prefs: { ...DEFAULT_SETTINGS.prefs, results: false } });
  await sync(async () => { throw new Error("offline list"); }); // the switch still goes, with the list last sent
  expect(sent[1].prefs.results).toBe(false);
  expect(sent[1].watch.lines).toHaveLength(1);
  saveSettings({ on: false });
  status = 502;
  expect(await sync(watch)).toBe(false);
  expect(readRegistration()).not.toBeNull(); // kept, to be tried again
  status = 200;
  expect(await sync(watch)).toBe(true);
  expect(sent.at(-1).action).toBe("remove");
  expect(readRegistration()).toBeNull();
  expect(mockNative.unregisterForNotificationsAsync).toHaveBeenCalled();
});

test("a refused permission leaves the switch off", async () => {
  mockNative.granted = false;
  expect(await enable()).toBe("denied");
  const n = sent.length;
  await sync(watch);
  expect(sent).toHaveLength(n);
});

test("the token listener starts a sync only for a token it has not seen, so asking for the token cannot loop", () => {
  const run = jest.fn();
  let current = "a";
  const listen = onNewToken(undefined, () => { run(); listen({ data: current }); }); // the sync asks for the token, which fires the listener again
  listen({ data: "a" });
  expect(run).toHaveBeenCalledTimes(1);
  current = "b";
  listen({ data: "b" });
  expect(run).toHaveBeenCalledTimes(2);
  const known = onNewToken("a", run);
  known({ data: "a" });
  expect(run).toHaveBeenCalledTimes(2);
});
