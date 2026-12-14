import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchField } from "./GlobalSearch";

describe("SearchField", () => {
  it("stays on one line: short hint below xl, full hint only from xl", () => {
    render(<SearchField onOpen={vi.fn()} className="flex" />);
    const pill = screen.getByRole("button", { name: "Search" });
    expect(pill.className).toContain("whitespace-nowrap");
    expect(screen.getByText("Search").className).toContain("xl:hidden");
    expect(screen.getByText("Search players, teams, matches, grounds").className).toContain("hidden xl:inline");
  });
});
