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
    expect(screen.getByText("Draw")).toBeInTheDocument();
    card({ market: "match_total_impact_overs", team: "", side: "over", line: 13 });
    expect(screen.getByText("Match impact overs over 13")).toBeInTheDocument();
  });
});
