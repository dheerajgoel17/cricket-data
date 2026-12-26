import { describe, expect, it } from "vitest";
import { identityIndex } from "@cricket/engine/identity.js";
import { resolveCardPlayer } from "./book-player";

const store = { P: { id: ["tom", "thomas"], nm: ["TS Rogers", "TF Rogers"], tm: [0, 1] } };
// the name search prefers the wrong namesake
const rz = { players: () => [{ idx: 0, score: 12 }, { idx: 1, score: 10 }] };
const match = { squads: [{ players: [{ id: "204", name: "Thomas Rogers" }] }] };
const resolve = (identity: ReturnType<typeof identityIndex>, m: unknown = match) =>
  resolveCardPlayer("Thomas Rogers", ["Melbourne Stars"], m, identity, rz, store, () => -1)?.pid ?? null;

describe("scorecard player links", () => {
  it("goes by the source id, not the name", () => {
    expect(resolve(identityIndex({ s: { tom: "68Y", thomas: "204" } }))).toBe("thomas");
  });
  it("never takes a namesake tied to another source id", () => {
    expect(resolve(identityIndex({ s: { tom: "68Y" } }))).toBe("thomas");
  });
  it("falls back to the name when the card gives no id", () => {
    expect(resolve(identityIndex({ s: { thomas: "204" } }), {})).toBe("tom");
  });
});
