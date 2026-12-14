import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { TipCard } from "./tip-card";

const base = {
  id: "t", source: "telegram", tipster_key: "a", tipster_name: "A", posted_at: "2026-11-29T00:00:00Z",
  text: "", status: "open", kind: "fancy", line: 0.5, odds: 2.1, units: 1, action: "back",
} as never;
const card = (over: object) => render(<MemoryRouter><TipCard tip={{ ...(base as object), ...over } as never} /></MemoryRouter>);

describe("TipCard match markets", () => {
  it("reads winner, draw and match totals without raw market keys", () => {
    card({ market: "match_winner", team: "AUS", side: "over" });
    expect(screen.getByText("AUS to win")).toBeInTheDocument();
    card({ market: "match_draw", team: "", side: "under", action: "lay" });
    expect(screen.getByText("No draw")).toBeInTheDocument();  // a lay on the draw bets that it does not happen
    card({ market: "match_total_impact_overs", team: "", side: "over", line: 13 });
    expect(screen.getByText("Match impact overs over 13")).toBeInTheDocument();
  });
});

describe("TipCard pick and wording", () => {
  it("names what a team line counts, so a fours line is not mistaken for runs", () => {
    card({ market: "team_total_fours", team: "PAK A", side: "under", line: 19.5 });
    expect(screen.getByText("PAK A fours under 19.5")).toBeInTheDocument();
  });

  it("shows the tipster's own words under the pick and keeps long text inside the card", () => {
    const long = "A very long side name that would not fit a phone ".repeat(4).trim();
    card({ market: "overs_20", team: long, side: "over", line: 213.5, text: "WAR 20 Over Runs\n\n214 Yes\n\nAvailable at the book" });
    expect(screen.getByText("“WAR 20 Over Runs 214 Yes”")).toBeInTheDocument();
    const title = screen.getByTitle(new RegExp(long.slice(0, 20)));
    expect(title.className).toMatch(/line-clamp-2/);
    expect(title.className).toMatch(/break-words/);
  });
});

describe("heroWindow", () => {
  it("says the big figure is every settled tip and how much of it the curve shows", async () => {
    const { heroWindow } = await import("./tip-card");
    expect(heroWindow({ won: 186, lost: 178, settled: 380, pnl: 33.48, hit: 0.51 }, 100)).toBe("All 380 settled (16 push or void) · curve shows the last 100");
    expect(heroWindow({ won: 3, lost: 2, settled: 5, pnl: 1, hit: 0.6 }, 5)).toBe("All 5 settled");
  });
});
