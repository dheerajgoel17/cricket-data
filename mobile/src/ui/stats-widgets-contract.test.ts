import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStore } from "@cricket/engine/store.js";
import { bowlKindProfile, howOutProfile } from "@cricket/engine/how-out.js";
import { selectMatches } from "@cricket/engine/markets.js";
import { groundPhaseHeat, playerPhaseRows } from "@cricket/engine/phase-splits.js";
import { hitRateCurve } from "@cricket/engine/windows.js";
import { groundSummary, pctileBand } from "@site/lib/ground";

/**
 * Parallel merges on Dec 15 dropped these widgets from the app pages while their components stayed. The pages must keep
 * rendering them, and the committed site fixture (the app reads the same files) must hold the data each one reads.
 */
const src = (rel: string) => readFileSync(join(__dirname, "..", rel), "utf8");

describe("player page widgets", () => {
  const page = src("app/player/[idx].tsx");
  it("draws the hit-rate curve under the bars, picking the line", () => {
    expect(page).toMatch(/from "@\/ui\/hit-rate-curve"/);
    expect(page).toMatch(/<HitRateCurve entries=\{shown\} line=\{line\} side=\{side\} onPick=\{setLine\}/);
  });
  it("draws the how-out mix from bat.k or the spells' kd", () => {
    expect(page).toMatch(/import \{ ChartBars, DismissalMix \} from "@\/ui\/charts"/);
    expect(page).toMatch(/howOutProfile\(played\)/);
    expect(page).toMatch(/bowlKindProfile\(played\)/);
    expect(page).toMatch(/<DismissalMix profile=\{dismissProfile\} caption=\{dismissCaption\} \/>/);
  });
  it("draws the batter's phase runs", () => {
    expect(page).toMatch(/<PlayerPhaseHeat store=\{s\.store\} playerIdx=\{idx\} fmt=\{fmt\} \/>/);
  });
});

describe("ground page widgets", () => {
  const page = src("ui/ground-page.tsx");
  it("draws the usual range of each innings and says when there is no sample", () => {
    expect(page).toMatch(/<RangeRow label="1st innings" low=\{s\.firstPct\.p10\} high=\{s\.firstPct\.p90\}/);
    expect(page).toMatch(/<RangeRow label="2nd innings" low=\{s\.secondPct\.p10\} high=\{s\.secondPct\.p90\}/);
    expect(page).toMatch(/title="No ground stats yet"/);
    expect(page).toMatch(/s\.counted < GROUND_SMALL/);
  });
  it("draws this match's runs by phase, with the chase win probability on the match's Ground tab", () => {
    expect(page).toMatch(/groundPhaseHeat\(store, ms, fmtName, fx\)/);
    expect(page).toMatch(/<PhaseBars /);
    expect(page).toMatch(/fx=\{from\}/);
    expect(src("app/fixture/[id]/index.tsx")).toMatch(/<FixtureWinProb store=\{store\} fx=\{f\} \/>/);
  });
});

describe("the fixture holds what the widgets read", () => {
  const base = join(__dirname, "../../../site/tests/fixtures/data");
  let store: any;
  beforeAll(async () => {
    store = await createStore({ fetchJson: async (p: string) => JSON.parse(readFileSync(join(base, p), "utf8")) });
    await store.loadColumns(["ov", "fow", "fowb"]);
    for (let p = 0; p < store.P.id.length; p++) await store.loadPlayerFamilies(p);
  });

  it("a batter has how-out kinds, phase runs and a hit-rate curve", async () => {
    const { bat } = await store.playerRows(store.P.nm.indexOf("HC Brook"));
    const t20 = bat.filter((r: any) => r.f === 0);
    expect(howOutProfile(t20).recorded).toBeGreaterThan(0);
    expect(playerPhaseRows(t20, { fmt: "T20", lastN: 8 } as any).length).toBeGreaterThan(0);
    expect(hitRateCurve(t20.map((r: any) => ({ value: r.r })), 0, "over").length).toBeGreaterThan(0);
  });

  it("a bowler's spells carry kd", async () => {
    const { bowl } = await store.playerRows(store.P.nm.indexOf("B Bowl1"));
    expect(bowlKindProfile(bowl).buckets.length).toBeGreaterThan(0);
  });

  it("a ground has percentile bands and phase heat with this match's innings", () => {
    const venue = store.index.venues.findIndex((v: any) => (v?.n ?? v) === "Beta Oval");
    const ms = selectMatches(store, { fmt: 0, venue: [venue] }) as number[];
    const s = groundSummary(store, ms, "T20");
    expect(pctileBand(s.firstPct)).not.toBe("—");
    const heat = groundPhaseHeat(store, ms, "T20", { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, fmt: "T20", start: "2024-01-10T14:00:00Z" });
    expect(heat?.rows.map((r: any) => r.label)).toEqual(expect.arrayContaining(["Alpha", "Beta", "1st inns avg"]));
  });
});
