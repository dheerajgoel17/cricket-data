import { quickActions, requestQuick, subscribeQuick, takeQuick } from "@/lib/quick-actions";
import { TABS } from "@/lib/tabs";

describe("quick actions", () => {
  it("Fixtures jumps to In play / Pre-match, Player props to today, other tabs have none", () => {
    expect(quickActions("index").map((a) => a.intent)).toEqual([{ kind: "phase", phase: "live" }, { kind: "phase", phase: "pre" }]);
    expect(quickActions("props").map((a) => a.intent)).toEqual([{ kind: "day", day: "0" }]);
    expect(quickActions("tips")).toEqual([]);
  });
  it("only names tabs that exist, with unique ids per tab", () => {
    for (const name of ["index", "props"]) {
      expect(TABS.some((t) => t.name === name)).toBe(true);
      const ids = quickActions(name).map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it("a mounted screen hears the request; one that mounts later takes it once", () => {
    const heard: unknown[] = [];
    const off = subscribeQuick("index", (i) => heard.push(i));
    requestQuick("index", { kind: "phase", phase: "pre" });
    expect(heard).toEqual([{ kind: "phase", phase: "pre" }]);
    off();
    requestQuick("props", { kind: "day", day: "0" });
    expect(takeQuick("props")).toEqual({ kind: "day", day: "0" });
    expect(takeQuick("props")).toBeUndefined();
  });
});
