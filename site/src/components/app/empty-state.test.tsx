import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/components/layout/GlobalSearch", () => ({ openSearch: vi.fn() }));
import { openSearch } from "@/components/layout/GlobalSearch";
import { NotFoundState } from "./empty-state";

afterEach(cleanup);

describe("NotFoundState", () => {
  it("says what is missing, names the page, and offers search and today's matches", () => {
    render(<MemoryRouter><NotFoundState title="Player not found" body="We can't find this player." /></MemoryRouter>);
    expect(screen.getByText("Player not found")).toBeTruthy();
    expect(document.title).toContain("Player not found");
    expect(screen.getByRole("link", { name: /Today's matches/ }).getAttribute("href")).toBe("/");
    fireEvent.click(screen.getByRole("button", { name: /Search/ }));
    expect(openSearch).toHaveBeenCalledOnce();
  });
});
