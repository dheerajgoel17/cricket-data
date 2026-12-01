import { describe, expect, it } from "vitest";
import { resolveBookPlayer } from "./book-player";

// players: 0 = Yasir Ali (Bangladesh A all-rounder), 1 = Yasir Ali Chowdhury (Bangladesh), 2 = Yasir Ali (Spain), 3 = Quinton de Kock (South Africa)
const P = { id: ["bdA", "ban", "esp", "qdk"], nm: ["Yasir Ali", "Yasir Ali Chowdhury", "Yasir Ali", "Quinton de Kock"], tm: [10, 1, 20, 0] };
const TEAMS: Record<string, number> = { "South Africa": 0, Bangladesh: 1 };
const teamIdx = (t: string) => TEAMS[t] ?? -1;
// a resolver that returns every "Yasir Ali" namesake with the scores the real one gives (the exact spelling first), de Kock for his name
const rz = {
  players: (text: string, opts: Record<string, unknown> = {}) => {
    const bias = (i: number) => (opts.team != null && P.tm[i] === opts.team ? 3 : 0);
    if (/yasir/i.test(text)) return [{ idx: 0, score: 15 + bias(0) }, { idx: 2, score: 14 + bias(2) }, { idx: 1, score: 13 + bias(1) }].sort((a, b) => b.score - a.score);
    if (/kock/i.test(text)) return [{ idx: 3, score: 16 + bias(3) }];
    return [];
  },
};

describe("resolveBookPlayer", () => {
  it("files a namesake under his own side, whichever side is listed first (Yasir Ali is the Bangladesh batter, not Bangladesh A's all-rounder)", () => {
    for (const sides of [["South Africa", "Bangladesh"], ["Bangladesh", "South Africa"]]) {
      const r = resolveBookPlayer("Yasir Ali", sides, rz, { P }, teamIdx);
      expect(r).toMatchObject({ pid: "ban", name: "Yasir Ali Chowdhury", team: "Bangladesh", idx: 1 });
    }
  });

  it("links an ordinary name to the side it plays for", () => {
    expect(resolveBookPlayer("Quinton de Kock", ["South Africa", "Bangladesh"], rz, { P }, teamIdx)).toMatchObject({ pid: "qdk", team: "South Africa" });
    expect(resolveBookPlayer("Quinton de Kock", ["Bangladesh", "South Africa"], rz, { P }, teamIdx)).toMatchObject({ pid: "qdk", team: "South Africa" });
  });

  it("is null when no name clears the resolver's bar", () => {
    expect(resolveBookPlayer("Nobody Atall", ["South Africa", "Bangladesh"], rz, { P }, teamIdx)).toBeNull();
  });
});
