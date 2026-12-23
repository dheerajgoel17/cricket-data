/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createStore } from "@cricket/engine/store.js";
import { bowlKindProfile } from "@cricket/engine/how-out.js";
import { matchInningsCharts } from "@cricket/engine/innings-charts.js";
import { selectMatches } from "@cricket/engine/markets.js";
import { groundSummary, pctileBand } from "@/lib/ground";

// The widgets the Dec 15 merges dropped, drawn from the committed site fixture (scripts/make_site_fixture.py).
const data = vi.hoisted(() => ({ store: null as any }));
vi.mock("@/lib/data", () => ({ useData: () => ({ store: data.store }), useDataMaybe: () => null }));

import { groundPhaseHeat } from "@cricket/engine/phase-splits.js";
import { PhaseBars, RateRows, SplitBar } from "./insight-cards";
import { DismissalMix } from "./viz";
import { FixtureInningsCharts } from "./innings-charts";
import { FixtureWinProb } from "./win-prob";

const base = join(import.meta.dirname, "../../../tests/fixtures/data");
Element.prototype.scrollTo = () => {};

beforeAll(async () => {
  data.store = await createStore({ fetchJson: async (p: string) => JSON.parse(readFileSync(join(base, p), "utf8")) });
  await data.store.loadColumns(["ov", "fow", "fowb"]);
  for (let p = 0; p < data.store.P.id.length; p++) await data.store.loadPlayerFamilies(p);
});

// t20_00: Alpha bat first for 30 (10 + 20), Beta chase a stated target of 31 at Beta Oval
const T20_00 = { a: "Alpha", b: "Beta", a_ix: 0, b_ix: 1, fmt: "T20", start: "2024-01-10T14:00:00Z" };
const matchOf = (id: string) => data.store.M.id.indexOf(id);

describe("stats widgets on the fixture", () => {
  it("the builder's fowb, tg, kd and ph are in the fixture", async () => {
    const m = matchOf("t20_00");
    expect(data.store.M.fowb[m][0]).toEqual([7, 21]);
    expect(data.store.M.tg[m]).toEqual([null, 31]);
    const brook = data.store.P.nm.indexOf("HC Brook"), bowler = data.store.P.nm.indexOf("B Bowl1");
    expect((await data.store.playerRows(brook)).bat.some((r: any) => r.ph)).toBe(true);
    expect((await data.store.playerRows(bowler)).bowl.some((r: any) => Array.isArray(r.kd))).toBe(true);
  });

  it("FixtureInningsCharts draws Manhattan and worm with exact fowb markers", () => {
    const charts = matchInningsCharts(data.store, matchOf("t20_00"));
    expect(charts[0].exactMarks).toBe(true);
    render(<FixtureInningsCharts fx={T20_00} />);
    const panel = screen.getByLabelText("Innings charts");
    expect(within(panel).getAllByLabelText("Alpha Manhattan").length).toBeGreaterThan(0);
  });

  it("FixtureWinProb draws the chase from the stated target", () => {
    render(<FixtureWinProb fx={T20_00} />);
    expect(screen.getByLabelText("Chase win probability")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Beta chase win probability").length).toBeGreaterThan(0);
  });

  it("PhaseBars and the p10–p90 bands read the ground's T20s", () => {
    const venue = data.store.index.venues.findIndex((v: any) => (v?.n ?? v) === "Beta Oval");
    expect(venue).toBeGreaterThanOrEqual(0);
    const ms = selectMatches(data.store, { fmt: 0, venue: [venue] }) as number[];
    expect(ms.length).toBeGreaterThan(1);
    const s = groundSummary(data.store, ms, "T20");
    expect(pctileBand(s.firstPct)).not.toBe("—");
    expect(pctileBand(s.powerplayPct)).not.toBe("—");
    const model = groundPhaseHeat(data.store, ms, "T20", T20_00) as any;
    render(<PhaseBars cols={model.cols} rows={model.rows} />);
    const heat = screen.getByRole("group", { name: "PP" });
    expect(within(heat).getByText("Alpha")).toBeInTheDocument(); // this match, first innings
    expect(within(heat).getByText("1st inns avg")).toBeInTheDocument();
    expect(within(heat).getByText("PP")).toBeInTheDocument();
  });

  it("SplitBar shows both shares; RateRows shows a dash for a side with no such match, never 0%", () => {
    render(<><SplitBar a={{ label: "Batting first", pct: 46.4 }} b={{ label: "Chasing", pct: 53.6 }} /><RateRows rows={[{ label: "First", pct: 75, sub: "3 of 4" }, { label: "Second", pct: null, sub: "0 of 0" }]} /></>);
    for (const t of ["46%", "54%", "75%", "—"]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.queryByText("0%")).toBeNull();
  });

  it("DismissalMix shows a bowler's credited kinds from kd", async () => {
    const rows = (await data.store.playerRows(data.store.P.nm.indexOf("B Bowl1"))).bowl;
    const profile = bowlKindProfile(rows);
    expect(profile.buckets.length).toBeGreaterThan(0);
    render(<DismissalMix profile={profile} caption="Wicket kinds" />);
    expect(screen.getByText("Wicket kinds")).toBeInTheDocument();
  });
});
