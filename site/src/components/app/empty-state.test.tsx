import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("can be the heading of a route that has no other h1", () => {
    render(<EmptyState titleAs="h1" title="Page not found" body="This address may have changed." />);
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeInTheDocument();
  });

  it("stays a paragraph inside a named section by default", () => {
    render(<EmptyState compact title="No results" />);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("No results").tagName).toBe("P");
  });

  it("draws the shape of what belongs there, except in a compact section", () => {
    const { container, rerender } = render(<EmptyState art="chart" title="No fancy lines today" />);
    expect(container.querySelector('[data-art="chart"]')).toBeInTheDocument();
    rerender(<EmptyState compact title="No results" />);
    expect(container.querySelector("[data-art]")).toBeNull();
  });
});
