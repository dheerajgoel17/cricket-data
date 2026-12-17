import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetLive } from "./live-version";
import { loadLive } from "./feeds";

const BODY = (id: string, asOf = "2026-12-17T05:30:00Z") => ({ asOf, source: "live", matches: [{ id, status: "live" }] });
type Resp = { status: number; ok: boolean; headers: { get: (k: string) => string | null }; json: () => Promise<unknown> };
const response = (status: number, body: unknown, etag: string | null = null): Resp => ({ status, ok: status >= 200 && status < 300, headers: { get: (k) => (k.toLowerCase() === "etag" ? etag : null) }, json: async () => body });

describe("loadLive keeps the last good snapshot across a 304", () => {
  let live: Resp[] = [];
  let calls: { url: string; headers: Record<string, string> }[] = [];
  beforeEach(() => {
    forgetLive();
    live = [];
    calls = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { headers?: Record<string, string> } = {}) => {
      if (url.includes("/api/live")) { calls.push({ url, headers: init.headers || {} }); const next = live.shift(); if (!next) throw new Error("no response queued"); return next; }
      return response(200, null); // board_scores.json
    }));
  });

  it("sends If-None-Match after a good body and reuses it without parsing on 304", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), response(304, null, '"live-1-a"')];
    expect((await loadLive())?.matches[0].id).toBe("a");
    expect(calls[0].headers["if-none-match"]).toBeUndefined();
    expect((await loadLive())?.matches[0].id).toBe("a");
    expect(calls[1].headers["if-none-match"]).toBe('"live-1-a"');
  });

  it("a changed body is a 200 with a new ETag, then its 304 keeps the new snapshot", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), response(200, BODY("b"), '"live-1-b"'), response(304, null, '"live-1-b"')];
    expect((await loadLive())?.matches[0].id).toBe("a");
    expect((await loadLive())?.matches[0].id).toBe("b");
    expect((await loadLive())?.matches[0].id).toBe("b");
    expect(calls[1].headers["if-none-match"]).toBe('"live-1-a"');
    expect(calls[2].headers["if-none-match"]).toBe('"live-1-b"');
  });

  it("a version gap (a 304 naming another ETag) asks immediately for a full snapshot and never shows the old body", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), response(304, null, '"live-1-other"'), response(200, BODY("c"), '"live-1-c"')];
    await loadLive();
    expect((await loadLive())?.matches[0].id).toBe("c");
    expect(calls).toHaveLength(3);
    expect(calls[1].headers["if-none-match"]).toBe('"live-1-a"');
    expect(calls[2].headers["if-none-match"]).toBeUndefined();
  });

  it("an error forgets the validator: the next poll is a full snapshot", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), response(502, { error: "down" }), response(200, BODY("b"), '"live-1-b"')];
    await loadLive();
    expect(await loadLive()).toBeNull();
    expect((await loadLive())?.matches[0].id).toBe("b");
    expect(calls[2].headers["if-none-match"]).toBeUndefined();
  });

  it("a thrown fetch forgets the validator too", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), undefined as never, response(200, BODY("b"), '"live-1-b"')];
    await loadLive();
    expect(await loadLive()).toBeNull();
    expect((await loadLive())?.matches[0].id).toBe("b");
    expect(calls[2].headers["if-none-match"]).toBeUndefined();
  });

  it("a reconnect event forces a full snapshot", async () => {
    live = [response(200, BODY("a"), '"live-1-a"'), response(200, BODY("a"), '"live-1-a"')];
    await loadLive();
    window.dispatchEvent(new Event("online"));
    await loadLive();
    expect(calls[1].headers["if-none-match"]).toBeUndefined();
  });

  it("a response with no ETag (an old server) is used as before and asks unconditionally next time", async () => {
    live = [response(200, BODY("a")), response(200, BODY("a"))];
    await loadLive();
    await loadLive();
    expect(calls[1].headers["if-none-match"]).toBeUndefined();
  });
});
