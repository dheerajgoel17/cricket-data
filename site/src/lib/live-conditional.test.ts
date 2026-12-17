import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const body = (asOf: string, score: string) => ({ asOf, source: "live", matches: [{ id: "m1", status: "live", score }] });
const live = (doc: unknown, status = 200, etag?: string) => {
  const headers = { "content-type": "application/json", ...(etag ? { etag } : {}) };
  return new Response(JSON.stringify(doc), { status, headers });
};
const notModified = (etag: string) => new Response(null, { status: 304, headers: { etag } });

type Reply = Response | Error;
function stub(replies: Reply[]) {
  const calls: { url: string; headers: Headers }[] = [];
  let i = 0;
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, headers: new Headers(init?.headers) });
    if (url.includes("board_scores.json")) return new Response("", { status: 404 });
    const reply = replies[i++];
    if (!reply) throw new Error("unexpected extra request");
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return calls;
}
async function fresh() { vi.resetModules(); return import("./feeds"); }

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("loadLive conditional snapshots", () => {
  it("sends the previous ETag and reuses the kept body after 304", async () => {
    const calls = stub([live(body("t1", "10/1"), 200, '"v1"'), notModified('"v1"')]);
    const { loadLive } = await fresh();
    const first = await loadLive();
    const second = await loadLive();
    const api = calls.filter((c) => c.url === "/api/live");
    expect(api).toHaveLength(2);
    expect(api[0].headers.has("if-none-match")).toBe(false);
    expect(api[1].headers.get("if-none-match")).toBe('"v1"');
    expect(second).toEqual(first);
    expect(second?.matches[0].score).toBe("10/1");
  });

  it("takes a changed snapshot, sends its new ETag next, and never treats a gap as 304", async () => {
    const calls = stub([live(body("t1", "10/1"), 200, '"v1"'), live(body("t2", "11/1"), 200, '"v2"'), notModified('"v2"')]);
    const { loadLive } = await fresh();
    await loadLive();
    const changed = await loadLive();
    expect(calls.filter((c) => c.url === "/api/live")[1].headers.get("if-none-match")).toBe('"v1"');
    expect(changed?.matches[0].score).toBe("11/1");
    await loadLive();
    expect(calls.filter((c) => c.url === "/api/live")[2].headers.get("if-none-match")).toBe('"v2"');
  });

  it("clears the validator on a request error, so the next poll is a full 200", async () => {
    const calls = stub([live(body("t1", "10/1"), 200, '"v1"'), new Error("offline"), live(body("t2", "10/2"), 200, '"v2"')]);
    const { loadLive } = await fresh();
    await loadLive();
    expect(await loadLive()).toBeNull();
    const recovered = await loadLive();
    const api = calls.filter((c) => c.url === "/api/live");
    expect(api[2].headers.has("if-none-match")).toBe(false);
    expect(recovered?.matches[0].score).toBe("10/2");
  });

  it("clears the validator when the browser reconnects", async () => {
    const calls = stub([live(body("t1", "10/1"), 200, '"v1"'), live(body("t2", "10/2"), 200, '"v2"')]);
    const { loadLive } = await fresh();
    await loadLive();
    window.dispatchEvent(new Event("online"));
    await loadLive();
    const api = calls.filter((c) => c.url === "/api/live");
    expect(api[1].headers.has("if-none-match")).toBe(false);
  });

  it("refuses to use a 304 when it has no body to keep, and retries full next time", async () => {
    const calls = stub([notModified('"ghost"'), live(body("t1", "10/1"), 200, '"v1"')]);
    const { loadLive } = await fresh();
    expect(await loadLive()).toBeNull();
    await loadLive();
    const api = calls.filter((c) => c.url === "/api/live");
    expect(api[0].headers.has("if-none-match")).toBe(false);
    expect(api[1].headers.has("if-none-match")).toBe(false);
  });
});
