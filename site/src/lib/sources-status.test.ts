import { describe, expect, it } from "vitest";
import { agoLabel, sourceRows } from "./sources-status";

describe("sourceRows", () => {
  const sources = {
    feedk: { status: "ok", rows: 182, events: 4, books: ["BookK"], last_ok_utc: "2026-12-04T15:00:00Z" },
    feedg: { status: "error", reason: "HTTPError: HTTP Error 402", books: ["BookG Fancy"], last_ok_utc: "2026-12-04T10:00:00Z" },
    feedh: { status: "skipped", reason: "FEEDH_URL not set" },
    smarkets: { status: "ok", rows: 0 },
    feedi: { status: "ok", rows: 9, stopped: "HTTP 403" },
  };
  const rows = sourceRows(sources);

  it("puts failing sources first, then off, then working, each by name", () => {
    expect(rows.map((r) => r.key)).toEqual(["feedg", "smarkets", "feedh", "feedk", "feedi"]);
  });
  it("names a source by its published book, else by its key", () => {
    expect(rows.find((r) => r.key === "feedg")?.label).toBe("BookG Fancy");
    expect(rows.find((r) => r.key === "smarkets")?.label).toBe("smarkets");
  });
  it("shows an ok source with no prices as failing, and an early stop as a note", () => {
    expect(rows.find((r) => r.key === "smarkets")).toMatchObject({ state: "error", detail: "Answered with no prices" });
    expect(rows.find((r) => r.key === "feedi")).toMatchObject({ state: "ok", detail: "Stopped early: HTTP 403" });
  });
  it("carries the error and since when it last priced", () => {
    expect(rows[0]).toMatchObject({ state: "error", detail: "HTTPError: HTTP Error 402", lastOk: "2026-12-04T10:00:00Z" });
  });
  it("is empty for no file", () => {
    expect(sourceRows(null)).toEqual([]);
  });
});

describe("agoLabel", () => {
  const now = Date.parse("2026-12-04T15:00:00Z");
  it("says minutes, hours, days", () => {
    expect(agoLabel("2026-12-04T14:59:50Z", now)).toBe("just now");
    expect(agoLabel("2026-12-04T14:30:00Z", now)).toBe("30 min ago");
    expect(agoLabel("2026-12-04T10:00:00Z", now)).toBe("5 h ago");
    expect(agoLabel("2026-11-30T15:00:00Z", now)).toBe("4 d ago");
    expect(agoLabel("nope", now)).toBe("");
  });
});
