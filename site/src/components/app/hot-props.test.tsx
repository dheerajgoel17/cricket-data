/* eslint-disable @typescript-eslint/no-explicit-any */
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ doc: null as any, store: null as any, seed: null as any, plans: [] as any[], filters: [] as any[] }));
vi.mock("@/lib/feeds", () => ({ loadLines: async () => env.doc, loadLive: async () => null, loadRail: async () => null, loadArchive: async () => null, loadState: async () => null }));
vi.mock("@/lib/data", () => ({ useData: () => ({ store: env.store, rz: {}, identity: {} }), loadJson: async () => env.seed }));
vi.mock("@cricket/engine/plan.js", () => ({
  runPlan: async (_s: any, _r: any, _p: any, hints: any) => {
    env.plans.push(hints.playerIdx);
    env.filters.push(_p.filters);
    try { await env.store.shard(env.store.shardOf(hints.playerIdx)); } catch (e: any) { return { ok: false, error: `Could not run that query: ${e.message}` }; } // as the engine does for a player file that will not load
    return { ok: true, chart: { entries: Array.from({ length: 10 }, (_, k) => ({ value: 10 + k * 3, date: `2026-0${(k % 9) + 1}-10`, opp: "Somebody" })) }, summary: { pOver: 0.6, n: 10 } };
  },
}));

import { useHotRows } from "./hot-props";
import { lineKey } from "@cricket/engine/hot-rows.js";

const at = (d: number, h: number) => new Date(2026, 9, d, h).toISOString();
const NOW = new Date(2026, 9, 28, 12).getTime();
const line = (pid: string, start: string, match = "India vs Pakistan") => ({ pid, match, start_utc: start, team: "India", stat: "runs", fmt: "T20", line: 20.5, books: [{ over: 1.9, under: 1.9 }] });

/** A store whose player files are fetched by hand: `requested` is the files asked for so far, `land(n)` lets file n arrive (also before it is asked for), `fail(n)` makes it fail. */
function fakeStore(players: number, nshard: number) {
  const requested: number[] = [], fate = new Map<number, "land" | "fail">(), pending = new Map<number, [() => void, (e: Error) => void]>(), shards = new Map<number, Promise<unknown>>();
  const finish = (n: number) => { const how = fate.get(n); if (how && pending.has(n)) how === "land" ? pending.get(n)![0]() : pending.get(n)![1](new Error("HTTP 500")); };
  return {
    P: { id: Array.from({ length: players }, (_, i) => `id${i}`) }, nshard,
    meta: { built_at: "test-build" },
    shardOf: (i: number) => i % nshard, playerName: (i: number) => `Player ${i}`,
    shard(n: number) {
      if (!shards.has(n)) { requested.push(n); shards.set(n, new Promise((res, rej) => pending.set(n, [() => res({}), rej]))); finish(n); }
      return shards.get(n)!;
    },
    requested, land: (n: number) => { fate.set(n, "land"); finish(n); }, fail: (n: number) => { fate.set(n, "fail"); finish(n); },
  };
}

function run(day = 0, teams?: [string, string], inns: "all" | "first" | "second" = "all") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  return { ...renderHook((p: { day: number }) => useHotRows(undefined, teams, p.day, inns), { wrapper, initialProps: { day } }), client };
}
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(2000); });
const landAll = () => { for (let n = 0; n < 12; n++) env.store.land(n); };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
  env.plans = [];
  env.filters = [];
  env.seed = null;
  // 60 players over 12 files; today has players 0-35 (three to a file), tomorrow 36-37, and a third day 22 more lines scored only when that day is asked
  env.store = fakeStore(60, 12);
  env.doc = { generated_at_utc: "2026-10-28T05:00:00Z", events: [], fancy: [], lines: [
    ...Array.from({ length: 36 }, (_, i) => line(`id${i}`, at(28, 19))),
    line("id36", at(29, 9)), line("id37", at(29, 9)),
    ...Array.from({ length: 22 }, (_, i) => line(`id${38 + i}`, at(31, 9))),
  ] };
});
afterEach(() => { vi.useRealTimers(); });

describe("useHotRows batting innings", () => {
  it("scores from all games by default, and only from games his side batted first or chased when asked", async () => {
    let r = run(0);
    await flush(); landAll(); await settle();
    expect(env.filters.every((f) => f.innings === null)).toBe(true);
    r.unmount();
    env.filters = []; env.plans = []; env.store = fakeStore(60, 12);
    r = run(0, undefined, "first");
    await flush(); landAll(); await settle();
    expect(env.filters).toHaveLength(36);
    expect(env.filters.every((f) => f.innings === "first" && f.format === "T20")).toBe(true);
    r.unmount();
    env.filters = []; env.store = fakeStore(60, 12);
    r = run(0, undefined, "second");
    await flush(); landAll(); await settle();
    expect(env.filters.every((f) => f.innings === "second")).toBe(true);
  });
});

describe("useHotRows", () => {
  it("uses published history without requesting a player file and keeps current odds", async () => {
    const l = env.doc.lines[0];
    env.doc.lines = [l];
    env.seed = { v: 1, build: "test-build", generated_at_utc: "test", rows: {
      [lineKey(l)]: { idx: 0, line: l.line, l10: { played: 8, hits: 5 }, last: [], max: 30, opp: "Pakistan", venue: "" },
    } };
    const { result } = run();
    await settle();
    expect(result.current.data?.[0]).toMatchObject({ pid: "id0", over: 1.9, l10: { played: 8, hits: 5 } });
    expect(env.store.requested).toEqual([]);
    expect(env.plans).toEqual([]);
  });
  it("with published history, does not load player files for lines the history skipped (beyond the few soonest unseen)", async () => {
    const known = env.doc.lines[0];
    env.doc.lines = env.doc.lines.slice(0, 30); // 30 priced lines: one has a record, 29 are unknown to the history
    env.seed = { v: 1, build: "test-build", generated_at_utc: "test", rows: {
      [lineKey(known)]: { idx: 0, line: known.line, l10: { played: 8, hits: 5 }, last: [], max: 30, opp: "Pakistan", venue: "" },
    } };
    const { result } = run();
    await flush(); landAll(); await settle();
    expect(env.plans.length).toBeLessThanOrEqual(12); // never the 29 unseen lines
    expect(result.current.data?.some((r) => r.pid === "id0")).toBe(true);
  });
  it("asks for the player files the selected day's lines need, the first file alone and then several at once", async () => {
    const { result } = run(0);
    await flush();
    expect(env.store.requested).toEqual([0]); // the first file, so its rows can show before the rest
    env.store.land(0);
    await flush();
    expect(env.store.requested).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]); // that file landed: the next eight start together
    landAll();
    await settle();
    expect([...env.store.requested].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(result.current.data).toHaveLength(36);
    expect(result.current.scoring).toBe(false);
  });

  it("runs the engine for no line of another day (it runs once per line, so this is where the time went)", async () => {
    const { result } = run(0);
    await flush();
    landAll();
    await settle();
    expect([...env.plans].sort((a, b) => a - b)).toEqual(Array.from({ length: 36 }, (_, i) => i)); // today's 36 players and nobody else
    expect(result.current.data!.every((r) => r.day === 0)).toBe(true);
  });

  it("scores tomorrow only when asked, as a query of its own, and still counts today's lines so the day switch stays", async () => {
    const { result, rerender } = run(0);
    await flush();
    landAll();
    await settle();
    expect(env.plans).toHaveLength(36);
    rerender({ day: 1 });
    await flush();
    expect(result.current.data!.map((r) => r.idx)).toEqual([36]); // tomorrow's first file is on screen before its other file
    expect(result.current.scoring).toBe(true);
    await settle();
    expect(result.current.data!.map((r) => r.idx).sort((a, b) => a - b)).toEqual([36, 37]);
    expect(result.current.otherDay).toBe(58); // today's 36 plus the third day's 22, counted so the day switch stays
  });

  it("puts the first file's rows on screen while the other files are still on their way", async () => {
    const { result } = run(0);
    await flush();
    expect(result.current.isLoading).toBe(true);
    env.store.land(0); // three rows from the first file; the other eleven are not in yet
    await settle();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.scoring).toBe(true);
    expect(result.current.data!.map((r) => r.idx).sort((a, b) => a - b)).toEqual([0, 12, 24]);
    landAll();
    await settle();
    expect(result.current.data).toHaveLength(36);
    expect(result.current.scoring).toBe(false);
  });

  it("patches quote moves on a live_sig tick without rebuilding history", async () => {
    env.store = fakeStore(2, 2);
    env.doc = { ...env.doc, lines: [line("id0", at(28, 19))] };
    const { result, client } = run(0);
    await flush();
    env.store.land(0);
    await settle();
    expect(result.current.data?.map((r) => r.over)).toEqual([1.9]);

    const updated = { ...env.doc.lines[0], books: [{ over: 2.1, under: 1.8 }] };
    act(() => client.setQueryData(["lines"], { ...env.doc, live_sig: "next", lines: [updated] }));
    await settle();
    expect(env.store.requested).toEqual([0]); // history not scored again
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data?.map((r) => r.over)).toEqual([2.1]); // quote patched in place
  });

  it("scores only a new live-priced line when live_sig adds one", async () => {
    env.store = fakeStore(2, 2);
    env.doc = { ...env.doc, lines: [line("id0", at(28, 19))] };
    const { result, client } = run(0);
    await flush();
    env.store.land(0);
    await settle();
    expect(result.current.data?.map((r) => r.over)).toEqual([1.9]);

    const live = { ...line("id1", at(28, 19)), books: [{ over: 2.1, under: 1.8, live: true }] };
    act(() => client.setQueryData(["lines"], { ...env.doc, live_sig: "next", lines: [env.doc.lines[0], live] }));
    await settle();
    expect(env.store.requested).toEqual([0, 1]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.data?.map((r) => r.over)).toEqual([1.9]); // previous row stays while the live one scores

    env.store.land(1);
    await settle();
    expect(result.current.data?.map((r) => r.over).sort()).toEqual([1.9, 2.1]);
    act(() => client.setQueryData(["lines"], { ...env.doc, lines: [env.doc.lines[0]] }));
    await settle();
    expect(result.current.data?.map((r) => r.over)).toEqual([1.9]);
  });

  it("a fixture page scores just its own match", async () => {
    env.doc.lines.push(line("id20", at(28, 19), "England vs Australia"), line("id21", at(28, 19), "England vs Australia"));
    const { result } = run(0, ["England", "Australia"]);
    await flush();
    landAll();
    await settle();
    expect([...env.plans].sort()).toEqual([20, 21]);
    expect(result.current.data).toHaveLength(2);
  });

  it("loses only the rows of a file that will not load", async () => {
    const { result } = run(0);
    await flush();
    env.store.fail(2);
    for (let n = 0; n < 12; n++) if (n !== 2) env.store.land(n);
    await settle();
    expect(result.current.isError).toBe(false);
    expect(result.current.data!.map((r) => r.idx)).not.toContain(2);
    expect(result.current.data).toHaveLength(33); // file 2 held players 2, 14 and 26
  });
});

describe("useHotRows on the page of a match priced only in play", () => {
  it("shows the in-play player line although the (empty) archive doc was loaded", async () => {
    const l = { ...line("id0", at(28, 9)), books: [{ source: "BookK", over: 1.85, under: 1.85, live: true }] };
    env.doc.lines = [l];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const doc = env.doc;
    const r = renderHook(() => useHotRows(doc, ["India", "Pakistan"]), { wrapper });
    await flush(); landAll(); await settle();
    expect(r.result.current.data.map((x: any) => [x.pid, x.line])).toEqual([["id0", 20.5]]);
  });
});

describe("useHotRows on the page of a match whose sides also play a women's match that day", () => {
  // 27 Dec 2026: Auckland v Northern Brave, women then men. Both pairs read as the same two side keys, so only the gender keeps them apart.
  const men = { ...line("id0", at(28, 15), "Auckland Aces vs Northern Districts Knights"), team: "Auckland Aces" };
  const women = { ...line("id1", at(28, 11), "Auckland Hearts (Wom) vs Northern Brave (Wom)"), team: "Auckland Hearts (Wom)" };

  it.each([["male", "id0"], ["female", "id1"]])("lists only the %s match's lines", async (gender, pid) => {
    env.doc.lines = [women, men];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const start = gender === "male" ? men.start_utc : women.start_utc;
    const r = renderHook(() => useHotRows(undefined, ["Auckland", "Northern Brave"], 0, "all", undefined, undefined, false, { start, fmt: "T20", gender }), { wrapper });
    await flush(); landAll(); await settle();
    expect(r.result.current.data.map((x: any) => x.pid)).toEqual([pid]);
  });
});
